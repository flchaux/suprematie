//! Composants des grandes unités (voir composants.rs) : leurs tables, ce que chaque rôle retire à l'unité qui le perd, ce qui
//! les répare. Les dégâts localisés, la désignation, l'image et la sauvegarde sont essayés sur le vaisseau amiral :
//! legataires_composants_tests.rs.

use std::collections::BTreeSet;

use crate::ameliorations::*;
use crate::buildings::{complete_building, place_building};
use crate::combat::damage_unit;
use crate::composants::*;
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::liaisons::{EV_LINK_FAILED, R_BROKEN};
use crate::orders::{O_LOAD, O_PART, O_SPECIAL};
use crate::world::*;

/// Deux joueurs adverses de ces races, toutes les recherches, sans brouillard, sur un grand terrain plat ; (x, y) : le centre
/// (cases). Les commandants attendent dans deux coins.
fn field(races: [u8; 2]) -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, races[0] as i32, races[1] as i32]);
    w.fog = false;
    w.infinite_grid = true;
    for p in w.players.iter_mut() {
        p.researched.0.fill(u64::MAX);
    }
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 62 || (s.y - cy).abs() > 62);
    for y in cy - 60..cy + 60 {
        for x in cx - 60..cx + 60 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    for (p, (x, y)) in [(0usize, (4, 4)), (1, (w.map.w - 4, w.map.h - 4))] {
        let c = w.unit(w.players[p].commander).unwrap();
        (w.units.x[c], w.units.y[c]) = (x * TILE, y * TILE);
        (w.units.px[c], w.units.py[c]) = (x * TILE, y * TILE);
    }
    (w, cx, cy)
}

fn unit(w: &mut World, kind: u16, p: u8, x: i32, y: i32) -> usize {
    let s = slot_of(w.spawn_unit(kind, p, x * TILE, y * TILE));
    w.units.facing[s] = 0;
    s
}

/// La grande unité `kind` du joueur 0 au milieu du terrain, avec tout ce qu'elle peut porter.
fn giant(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let s = unit(w, kind, 0, x, y);
    if kind == U_SHEPHERD {
        fit(w, s, M_SHEPHERD_MORTAR);
        fit(w, s, M_SHEPHERD_BAY);
    }
    s
}

fn fit(w: &mut World, s: usize, m: u8) {
    w.units.cold[s].mods |= (m as u64) << (8 * MODS[m as usize].slot as u32);
    applied(w, Host::U(s));
}

fn order(w: &mut World, code: i32, player: i32, args: &[i32]) {
    let mut o = vec![0, code, player];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Toutes les unités qui ont des composants.
fn giants() -> Vec<u16> {
    (0..UNITS.len() as u16).filter(|&k| plan(k).is_some()).collect()
}

/// Rangs des composants de ce rôle.
fn ranks(w: &World, s: usize, role: Role) -> Vec<usize> {
    let p = plan_of(w, s).unwrap();
    (0..p.parts.len()).filter(|&k| p.role(k) == role).collect()
}

/// Le composant `k` est détruit d'un coup, sans que la coque en souffre.
fn wreck(w: &mut World, s: usize, k: usize) {
    let (hp, shield) = (w.units.hp[s], w.units.cold[s].shield);
    w.units.hp[s] = 1_000_000;
    w.units.cold[s].shield = 0;
    w.hit_part = k as u8 + 1;
    let left = life(w, s, k);
    damage_unit(w, s, 100 * left.max(1), 1);
    w.hit_part = 0;
    assert!(down(w, s, k), "{} : composant {k} détruit", udef(w.units.kind[s]).key);
    w.units.hp[s] = hp;
    if !lost(w, s, Role::Shield) {
        w.units.cold[s].shield = shield;
    }
}

fn wreck_all(w: &mut World, s: usize, role: Role) {
    for k in ranks(w, s, role) {
        wreck(w, s, k);
    }
}

/// Unités en vie de la sorte `kind` au joueur `p`.
fn count(w: &World, p: u8, kind: u16) -> usize {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).count()
}

/// Chaque table suit les armes de son unité, dans leur ordre, et tous ses composants tiennent sur sa coque : un tir qui vise
/// l'un d'eux touche l'unité.
#[test]
fn every_table_fits_its_unit() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    for kind in giants() {
        let (d, p) = (udef(kind), plan(kind).unwrap());
        let s = giant(&mut w, kind, x, y);
        w.units.facing[s] = 7_000;
        let (guns, n) = weapons_of(&w, s);
        assert!(p.parts.len() <= 40, "{} : quarante au plus (view_words)", d.key);
        assert!(p.arms >= n && (n..p.arms).all(|k| p.role(k) == Role::Forge), "{} : un composant par canon", d.key);
        for k in 0..n {
            assert_eq!(p.role(k), Role::Gun, "{} : canon {k}", d.key);
            assert!(k == 0 || (guns[k] == guns[k - 1]) == (p.parts[k].kind == p.parts[k - 1].kind), "{} : même arme, même sorte ({k})", d.key);
        }
        assert!((p.arms..p.parts.len()).all(|k| p.role(k) != Role::Gun), "{} : les armes d'abord", d.key);
        for k in 0..p.parts.len() {
            let (px, py) = place(&w, s, k);
            assert_eq!(gap2(&w, s, px, py), 0, "{} : composant {k} hors de la coque", d.key);
            assert!(max(&w, s, k) > 0 && life(&w, s, k) == max(&w, s, k), "{} : composant {k} neuf", d.key);
        }
        let kinds: BTreeSet<&str> = p.kinds.iter().map(|k| k.key).collect();
        assert_eq!(kinds.len(), p.kinds.len(), "{} : clés uniques", d.key);
        assert!((0..p.kinds.len()).all(|k| p.parts.iter().any(|q| q.kind as usize == k)), "{} : chaque sorte sert", d.key);
        w.units.alive[s] = false;
    }
}

/// Poids des composants : autant que la coque pour les deux plus grands vaisseaux, le tiers pour le cœur de la Cité, la moitié pour les
/// autres grandes unités.
#[test]
fn the_parts_weigh_what_the_rules_say() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    for kind in giants() {
        let s = giant(&mut w, kind, x, y);
        let pct = total(&w, s) as i64 * 100 / w.max_hp(s) as i64;
        let due = match kind {
            U_STAR_CRUISER | U_L_AMIRAL => 99..=101,
            // (le Berger : arme d'épaule et baie d'assemblage comprises)
            U_SHEPHERD => 53..=55,
            U_CITE | U_CITE_VOL => 33..=34,
            _ => 48..=51,
        };
        assert!(due.contains(&pct), "{} : {pct} %", udef(kind).key);
        // ils montent avec la coque
        w.units.cold[s].lvl = 2;
        let up = total(&w, s) as i64 * 100 / w.max_hp(s) as i64;
        assert!((up - pct).abs() <= 1, "{} : {up} % au niveau 2", udef(kind).key);
        w.units.alive[s] = false;
    }
}

/// Chaque canon détruit se tait ; sans ses propulseurs ou ses pattes, l'unité se traîne.
#[test]
fn a_giant_loses_its_guns_and_its_legs_one_by_one() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    for kind in giants() {
        let (key, s) = (udef(kind).key, giant(&mut w, kind, x, y));
        w.units.cold[s].rack = 0;
        w.units.cold[s].rack_pause = true;
        let n = weapons_of(&w, s).1;
        for k in 0..n {
            assert_eq!(live_weapons(&w, s).1, n - k, "{key} : canons en service");
            wreck(&mut w, s, k);
        }
        assert_eq!(live_weapons(&w, s).1, 0, "{key} désarmé");
        let full = speed(&w, s);
        let mut last = full;
        for k in ranks(&w, s, Role::Drive) {
            wreck(&mut w, s, k);
            assert!(speed(&w, s) < last, "{key} ralentit");
            last = speed(&w, s);
        }
        let least = plan(kind).unwrap().crawl;
        assert!(last == full || last == full * least / 100, "{key} : {last} sur {full}");
        w.units.alive[s] = false;
    }
    assert_eq!([0, 1, 2, 3, 4].map(|n| crawl(n, 4, 25)), [100, 80, 60, 40, 25]);
    assert_eq!([1, 2, 3, 4, 5, 6].map(|n| crawl(n, 6, 25)), [85, 75, 60, 50, 35, 25]);
}

/// Un cuirassé stellaire ne tire plus que de ses canons en service, à la même cadence.
#[test]
fn the_star_cruiser_fires_with_the_guns_it_has_left() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    let s = giant(&mut w, U_STAR_CRUISER, x, y);
    let tank = unit(&mut w, U_FORTRESS, 1, x + 30, y);
    w.units.cold[tank].stun = u16::MAX;
    let guns = |w: &mut World| {
        let mut seen = BTreeSet::new();
        for _ in 0..120 {
            w.units.hp[tank] = 1_000_000;
            w.step(&[]);
            seen.extend(w.projectiles.iter().filter(|p| p.owner == 0).map(|p| p.gun));
        }
        seen
    };
    assert_eq!(guns(&mut w), (0..8).collect(), "les huit batteries");
    for k in [0, 3, 6] {
        wreck(&mut w, s, k);
    }
    steps(&mut w, 60);
    assert_eq!(guns(&mut w), [1, 2, 4, 5, 7].into_iter().collect());
    wreck_all(&mut w, s, Role::Gun);
    steps(&mut w, 60);
    assert!(guns(&mut w).is_empty());
}

/// Sans sa tour ou son radar, un vaisseau ne voit plus que de ses yeux ; sans sa tête, un Colosse voit deux fois moins loin.
#[test]
fn radar_and_sight_go_with_their_parts() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    for kind in [U_STAR_CRUISER, U_HYPER, U_CARRIER, U_RAILGUN_SHIP] {
        let s = giant(&mut w, kind, x, y);
        let (radar, vision) = (unit_radar(&w, s), unit_vision(&w, s));
        assert!(radar > vision, "{}", udef(kind).key);
        wreck_all(&mut w, s, Role::Radar);
        assert_eq!((unit_radar(&w, s), unit_vision(&w, s)), (0, vision), "{}", udef(kind).key);
        w.units.alive[s] = false;
    }
    let s = giant(&mut w, U_COLOSSUS, x, y);
    let vision = unit_vision(&w, s);
    wreck_all(&mut w, s, Role::Sight);
    assert_eq!(unit_vision(&w, s), vision / 2);
}

/// Sans son émetteur, un Berger n'entraîne plus personne.
#[test]
fn a_shepherd_without_its_emitter_leads_nobody() {
    let (mut w, x, y) = field([RACE_TRANSH, RACE_INDUS]);
    let s = giant(&mut w, U_SHEPHERD, x, y);
    let dog = unit(&mut w, U_MASTIFF, 0, x + 5, y);
    steps(&mut w, 2);
    let fast = speed(&w, dog);
    assert!(fast > unit_speed(U_MASTIFF));
    wreck_all(&mut w, s, Role::Radar);
    steps(&mut w, 2);
    assert_eq!(speed(&w, dog), unit_speed(U_MASTIFF));
}

/// La bulle de la Forteresse tombe avec son générateur, et ne revient qu'une fois celui-ci réparé.
#[test]
fn the_fortress_bubble_falls_with_its_generator() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    let s = giant(&mut w, U_FORTRESS, x, y);
    w.units.cold[s].shield = unit_shield(&w, s).1;
    steps(&mut w, 2);
    assert!(w.units.cold[s].shield > 0);
    wreck_all(&mut w, s, Role::Shield);
    steps(&mut w, 400);
    assert_eq!((w.units.cold[s].shield, unit_shield(&w, s)), (0, (0, 0)));
    let full = w.max_hp(s);
    heal(&mut w, s, full * 6 / 10);
    assert!(!lost(&w, s, Role::Shield), "remis en service à mi-vie");
    steps(&mut w, 400);
    assert!(w.units.cold[s].shield > 0, "elle se recharge");
}

/// Fabrication à bord : elle va à la mesure des soutes qui restent, et s'arrête sans aucune.
#[test]
fn what_is_built_aboard_needs_a_bay() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    let commander = w.unit(w.players[0].commander).unwrap();
    for (kind, child) in [(U_FORTRESS, U_LINE_ROBOT), (U_MOTHERSHIP, U_GLIDER), (U_CARRIER, U_INTERCEPTOR)] {
        let s = giant(&mut w, kind, x, y);
        (w.units.x[commander], w.units.y[commander]) = ((x - 8) * TILE, y * TILE);
        // enfants sortis en 1 600 ticks
        let built = |w: &mut World| {
            for &(it, _) in udef(child).cost {
                let hold = &mut w.units.cold[commander].hold;
                let have = crate::drones::has(hold, it);
                crate::drones::put(hold, it, 900 - have.min(900));
            }
            let before = count(w, 0, child);
            let mut n = 0;
            let mut last = before;
            for _ in 0..1600 {
                w.units.cold[s].children = 0;
                w.step(&[]);
                let now = count(w, 0, child);
                n += now.saturating_sub(last);
                last = now;
            }
            n as i32
        };
        let bays = ranks(&w, s, Role::Bay);
        let all = built(&mut w);
        assert!(all >= 7, "{} : {all}", udef(kind).key);
        for &k in &bays[bays.len() / 2..] {
            wreck(&mut w, s, k);
        }
        let half = built(&mut w);
        let due = if bays.len() == 1 { 0 } else { all / 2 };
        assert!((half - due).abs() <= 1, "{} : {half} sur {all}", udef(kind).key);
        for &k in bays.iter().filter(|&&k| !down(&w, s, k)).collect::<Vec<_>>() {
            wreck(&mut w, s, k);
        }
        assert_eq!(built(&mut w), 0, "{} sans soute", udef(kind).key);
        w.units.alive[s] = false;
        for o in 0..w.units.alive.len() {
            if w.units.kind[o] == child {
                w.units.alive[o] = false;
            }
        }
    }
}

/// Un croiseur hyperespace sans moteur hyperespace ne saute plus, même s'il le perd pendant la charge ; son joueur sait pourquoi.
#[test]
fn a_hyper_cruiser_needs_its_drive_to_jump() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    let b = place_building(&mut w, 0, B_BEACON, x + 40, y, 0).expect("balise");
    complete_building(&mut w, b);
    steps(&mut w, 2);
    let s = giant(&mut w, U_HYPER, x - 20, y);
    let (id, beacon) = (w.unit_id(s) as i32, w.building_ref(b) as i32);
    let refused = |w: &World| w.events.chunks(5).any(|e| e[0] == EV_LINK_FAILED && e[2] == R_BROKEN);
    let jump = |w: &mut World| order(w, O_SPECIAL, 0, &[id, 0, 0, beacon]);
    jump(&mut w);
    assert!(matches!(w.units.cold[s].orders.first(), Some(Order::Jump { .. })) && !refused(&w), "il charge son saut");
    steps(&mut w, 100);
    wreck_all(&mut w, s, Role::Jump);
    w.step(&[]);
    assert!(w.units.cold[s].orders.is_empty() && refused(&w), "la charge s'arrête");
    jump(&mut w);
    assert!(w.units.cold[s].orders.is_empty() && refused(&w), "plus de saut");
    let full = w.max_hp(s);
    heal(&mut w, s, full);
    jump(&mut w);
    steps(&mut w, 220);
    assert!(dist(w.units.x[s], w.units.y[s], (x + 40) * TILE, y * TILE) < 10 * TILE, "réparé, il saute");
}

/// Rampe détruite : les passagers du Porte-faix descendent, et plus personne ne monte ; ceux qui attendaient leur tour
/// abandonnent.
#[test]
fn a_hauler_without_its_ramp_carries_nobody() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    let s = giant(&mut w, U_HAULER, x, y);
    let id = w.unit_id(s) as i32;
    let riders: Vec<u32> = (0..3).map(|i| w.spawn_unit(U_LINE_ROBOT, 0, (x + i) * TILE, (y + 5) * TILE)).collect();
    let board = |w: &mut World| {
        let mut args = vec![id, riders.len() as i32];
        args.extend(riders.iter().map(|&r| r as i32));
        order(w, O_LOAD, 0, &args);
    };
    board(&mut w);
    steps(&mut w, 120);
    assert_eq!(w.units.cold[s].cargo.len(), 3);
    wreck_all(&mut w, s, Role::Ramp);
    steps(&mut w, 60);
    assert!(w.units.cold[s].cargo.is_empty() && riders.iter().all(|&r| w.unit(r).is_some()), "descendus, sains et saufs");
    board(&mut w);
    steps(&mut w, 200);
    assert!(w.units.cold[s].cargo.is_empty(), "plus personne à bord");
    assert!(riders.iter().all(|&r| w.units.cold[w.unit(r).unwrap()].orders.is_empty()), "personne n'attend pour rien");
}

/// Souche : sans couveuse, la ruche ne pond plus ; sans poches à acide, la méduse ne laisse plus de traînée.
#[test]
fn a_hive_stops_laying_and_a_medusa_stops_dripping() {
    let (mut w, x, y) = field([RACE_SOUCHE, RACE_INDUS]);
    let m = giant(&mut w, U_MEDUSA, x - 20, y);
    let fly = |w: &mut World| {
        w.acid.clear();
        let (gx, gy) = (w.units.x[m] + 6 * TILE, w.units.y[m]);
        w.units.cold[m].orders = vec![Order::Move { x: gx, y: gy, gx, gy, attack: false, pace: 0, wait: 0 }];
        steps(w, 100);
        w.acid.len()
    };
    assert!(fly(&mut w) > 0);
    wreck_all(&mut w, m, Role::Trail);
    assert_eq!(fly(&mut w), 0);

    let heart = place_building(&mut w, 0, B_SEED_HEART, x + 10, y + 10, 0).expect("graine-mère");
    complete_building(&mut w, heart);
    crate::buildings::rebuild_power(&mut w);
    steps(&mut w, 2);
    let net = w.buildings[heart].net as usize;
    let hive = giant(&mut w, U_HIVE, x, y);
    let laid = |w: &mut World| {
        (w.nets[net].seve, w.nets[net].sels, w.nets[net].eau) = (5_000, 5_000, 5_000);
        w.units.cold[hive].children = 0;
        steps(w, crate::essaim::HIVE_TICKS as u32 * 2 + 30);
        w.units.cold[hive].children
    };
    assert_eq!(laid(&mut w), 2);
    wreck_all(&mut w, hive, Role::Bay);
    assert_eq!(laid(&mut w), 0);
}

/// Un Berger sans baie ne monte plus de Mâtins.
#[test]
fn a_shepherd_needs_its_bay_to_build_mastiffs() {
    let (mut w, x, y) = field([RACE_TRANSH, RACE_INDUS]);
    let s = giant(&mut w, U_SHEPHERD, x, y);
    let ark = w.unit(w.players[0].commander).unwrap();
    (w.units.x[ark], w.units.y[ark]) = ((x - 12) * TILE, y * TILE);
    for &(it, n) in udef(U_MASTIFF).cost {
        crate::drones::put(&mut w.units.cold[ark].hold, it, n * 10);
    }
    steps(&mut w, 30);
    assert_eq!(count(&w, 0, U_MASTIFF), 1);
    wreck_all(&mut w, s, Role::Bay);
    steps(&mut w, crate::troupeau::BAY_TICKS + 40);
    assert_eq!(count(&w, 0, U_MASTIFF), 1);
}

/// Un équipement facultatif n'est un composant qu'une fois posé : sans lui, rien à viser ni à abîmer, et il ne compte pas.
#[test]
fn an_optional_part_exists_once_fitted() {
    let (mut w, x, y) = field([RACE_TRANSH, RACE_INDUS]);
    let s = unit(&mut w, U_SHEPHERD, 0, x, y);
    let id = w.unit_id(s);
    let (shoulder, bay) = (1, ranks(&w, s, Role::Bay)[0]);
    let before = total(&w, s);
    assert_eq!((max(&w, s, shoulder), max(&w, s, bay), tally(&w, s, Role::Bay)), (0, 0, (0, 0)));
    for k in [shoulder, bay] {
        order(&mut w, O_PART, 1, &[id as i32, k as i32]);
        assert!(w.units.cold[s].marks.is_empty(), "rien à viser");
        w.hit_part = k as u8 + 1;
        let hp = w.units.hp[s];
        damage_unit(&mut w, s, 1000, 1);
        w.hit_part = 0;
        assert_eq!((hp - w.units.hp[s], w.units.cold[s].parts.len()), (1000, 0), "tout pour la coque");
    }
    for n in 0..400 {
        w.tick += 40;
        let (part, ..) = aim(&w, 1, n, 5, w.units.x[s] + (n as i32 % 7 - 3) * 2000, w.units.y[s] + 9000 * (1 - 2 * (n as i32 & 1)), id).unwrap();
        assert!(![shoulder, bay].contains(&(part as usize - 1)), "aucun tir ne s'y perd");
    }
    fit(&mut w, s, M_SHEPHERD_PLASMA);
    fit(&mut w, s, M_SHEPHERD_BAY);
    assert!(total(&w, s) > before && max(&w, s, shoulder) > 0 && max(&w, s, bay) > 0);
    order(&mut w, O_PART, 1, &[id as i32, shoulder as i32]);
    assert_eq!(w.units.cold[s].marks, [(1, shoulder as u8)]);
    wreck(&mut w, s, shoulder);
    assert_eq!(live_weapons(&w, s).1, 1, "il lui reste sa décharge");
}

/// Tout ce qui répare une unité répare aussi ses composants, même quand sa coque est intacte.
#[test]
fn whatever_repairs_a_giant_repairs_its_parts() {
    let (mut w, x, y) = field([RACE_INDUS, RACE_INDUS]);
    // points de vie que regagne en `n` ticks son premier composant, coque intacte
    let mended = |w: &mut World, s: usize, n: u32| {
        w.hit_part = 1;
        damage_unit(w, s, 2000, 1);
        w.hit_part = 0;
        w.units.hp[s] = w.max_hp(s);
        let before = life(w, s, 0);
        steps(w, n);
        life(w, s, 0) - before
    };
    // commandant en soutien
    let s = giant(&mut w, U_MASTODON, x, y);
    let c = w.unit(w.players[0].commander).unwrap();
    assert_eq!(mended(&mut w, s, 40), 0, "personne ne répare");
    w.units.cold[s].parts.clear();
    let target = w.unit_id(s);
    (w.units.x[c], w.units.y[c]) = ((x - 7) * TILE, y * TILE);
    w.units.cold[c].orders = vec![Order::Assist { target }];
    assert!(mended(&mut w, s, 60) > 0, "commandant en soutien");
    w.units.cold[c].orders.clear();
    (w.units.x[c], w.units.y[c]) = (4 * TILE, 4 * TILE);
    w.units.alive[s] = false;
    // station de réparation
    let yard = (0..BUILDINGS.len() as u16).find(|&b| bdef(b).key == "repair_station").expect("station de réparation");
    let b = place_building(&mut w, 0, yard, x, y, 0).expect("pose");
    complete_building(&mut w, b);
    let s = giant(&mut w, U_SPIDER, x + 6, y + 2);
    assert!(mended(&mut w, s, 100) > 0, "station de réparation");
    w.units.alive[s] = false;
    // porte-avions : les appareils proches
    let ship = giant(&mut w, U_CARRIER, x - 30, y - 30);
    let s = giant(&mut w, U_DRAGON, x - 30, y - 27);
    assert!(mended(&mut w, s, 60) > 0, "porte-avions");
    w.units.alive[ship] = false;
    w.units.alive[s] = false;
    // gain de niveau : le quart de ses points de vie, à l'ennemi qu'elle détruit
    let s = giant(&mut w, U_ROACH, x + 20, y + 30);
    w.hit_part = 1;
    damage_unit(&mut w, s, 4000, 1);
    w.hit_part = 0;
    w.units.cold[s].xp = 2 * udef(U_ROACH).hp as u32;
    w.units.cold[s].stance = crate::postures::STANCE_CEASE;
    let (hp, part) = (w.units.hp[s], life(&w, s, 0));
    let foe = unit(&mut w, U_LIGHT_TANK, 1, x + 20, y + 42);
    w.shooter = w.unit_id(s);
    damage_unit(&mut w, foe, 1_000_000, 0);
    w.shooter = NONE;
    steps(&mut w, 1);
    assert_eq!(w.units.cold[s].lvl, 1);
    assert!(w.units.hp[s] > hp && life(&w, s, 0) > part + 1000, "{} {}", life(&w, s, 0), part);
}
