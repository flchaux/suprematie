//! Tests de la Chimère de la Souche (voir chimere.rs) : familles et traits, puissance tirée des sacrifiés, refus
//! (recherche, nombre, vétérance, terreau), rassemblement, cocon, naissance, effet de chaque trait, cocon tué,
//! sauvegarde.

use crate::buildings::{complete_building, place_building, rebuild_power};
use crate::chimere::{self as ch, *};
use crate::combat::damage_unit;
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_ATTACK, O_ATTACK_GROUND, O_FUSE, O_MOVE};
use crate::world::*;

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune, brouillard désactivé.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    // terrain plat, sans gisement, là où les tests posent leurs Chimères
    let (x0, y0, x1, y1) = (40, 40, 260, 160);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    w
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur 0 sur un terrain plat, un câble de `n` racines vers l'est ; renvoie (graine-mère, x, y).
fn base(w: &mut World, n: i32) -> (usize, i32, i32) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - 30, hy - 30, hx + n + 30, hy + 30);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    for k in 0..n {
        let b = place_building(w, 0, B_ROOT, hx + 3 + k, hy + 1, 0).expect("racine");
        complete_building(w, b);
    }
    rebuild_power(w);
    steps(w, 2);
    let net = w.buildings[heart].net as usize;
    w.nets[net].seve = 5000;
    w.nets[net].sels = 5000;
    w.nets[net].eau = 5000;
    (heart, hx, hy)
}

/// Organisme du joueur `p` sur la case (tx, ty), de vétérance `lvl`.
fn unit(w: &mut World, p: u8, kind: u16, tx: i32, ty: i32, lvl: u8) -> (usize, u32) {
    let id = w.spawn_unit(kind, p, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    let s = slot_of(id);
    w.units.cold[s].lvl = lvl;
    (s, id)
}

fn fuse(w: &mut World, ids: &[u32]) {
    let mut a = vec![ids.len() as i32];
    a.extend(ids.iter().map(|&i| i as i32));
    order(w, 0, O_FUSE, &a);
}

/// Événements du dernier tick d'un code donné ([a, b, c, d]).
fn events(w: &World, code: i32) -> Vec<[i32; 4]> {
    w.events.chunks(5).filter(|e| e[0] == code).map(|e| [e[1], e[2], e[3], e[4]]).collect()
}

/// Chimère toute faite du joueur 0 sur la case (tx, ty), fusion de ces espèces (vétérance 2).
fn chimera(w: &mut World, kinds: &[u16], tx: i32, ty: i32) -> (usize, u32) {
    let (s, id) = unit(w, 0, U_CHIMERA, tx, ty, 2);
    let mut c = Chimera { id, owner: 0, phase: P_BORN, ..Default::default() };
    c.kinds[..kinds.len()].copy_from_slice(kinds);
    c.traits = traits_of_kinds(kinds);
    (c.hp, c.dmg) = power_of_kinds(kinds);
    w.chimeras.push(c);
    w.units.hp[s] = w.max_hp(s);
    (s, id)
}

fn count_kind(w: &World, k: u16) -> usize {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == k).count()
}

/// Familles : chaque organisme de combat de la Souche (sauf la murène, qui ne quitte pas l'eau) donne un trait ; deux
/// ou trois de la même famille le renforcent, jamais au-delà du niveau 3.
#[test]
fn families_give_traits_and_levels() {
    for (k, d) in UNITS.iter().enumerate() {
        let k = k as u16;
        let combat = d.race == RACE_SOUCHE && d.bio && !d.weapons.is_empty() && !d.commander && k != U_MORAY && k != U_CHIMERA;
        assert_eq!(family(k).is_some(), combat || k == U_NURSE, "{}", d.key);
    }
    assert_eq!([U_SPITTER, U_SHELL, U_DART, U_VINE, U_BURROWER, U_GNAWER, U_BURSTER, U_NURSE].map(|k| family(k).unwrap()), [T_ACID, T_ARMOR, T_SPINES, T_VINES, T_CLAWS, T_FANGS, T_BLOOD, T_GLANDS]);
    assert_eq!(family(U_QUEEN), None);
    assert_eq!(family(U_SOWER), None);
    assert_eq!(family(U_CHIMERA), None);
    let t = traits_of_kinds(&[U_SHELL, U_CRUSHER, U_DART]);
    assert_eq!((trait_level(t, T_ARMOR), trait_level(t, T_SPINES), trait_level(t, T_ACID)), (2, 1, 0));
    let t = traits_of_kinds(&[U_GNAWER; 5]);
    assert_eq!(trait_level(t, T_FANGS), 3, "plafond");
    let t = traits_of_kinds(&[U_SPITTER, U_SHELL, U_DART, U_VINE, U_BURROWER]);
    assert_eq!((0..TRAITS).filter(|&k| trait_level(t, k) == 1).count(), 5);
}

/// Points de vie et dégâts selon les sacrifiés : 5/4 des points de vie cumulés, bornés ; plus forte qu'une ruche
/// errante seulement avec cinq gros organismes.
#[test]
fn power_follows_the_sacrificed() {
    let (hp, dmg) = power_of_kinds(&[U_CRUSHER; 3]);
    assert_eq!(hp, 4200 * 3 * 5 / 4);
    assert_eq!(dmg as i32, 40 + 12600 * 60 / 20000);
    assert!(hp < udef(U_HIVE).hp, "trois broyeurs : moins qu'une ruche errante");
    let (hp5, dmg5) = power_of_kinds(&[U_CRUSHER; 5]);
    assert!(hp5 > udef(U_HIVE).hp && hp5 < udef(U_BEHEMOTH).hp, "{hp5}");
    assert!(dmg5 > dmg && (100..=110).contains(&dmg5), "{dmg5}");
    assert!(power_of_kinds(&[U_SHELL; 5]).0 < udef(U_HIVE).hp);
    assert_eq!(power_of_kinds(&[U_GNAWER; 3]), (HP_MIN, 41), "petits : plancher des points de vie");
    assert_eq!(power_of_kinds(&[U_BEHEMOTH; 5]), (HP_MAX, DMG_MAX as u16), "plafonds");
    // la Chimère : ses points de vie de base (vétérance et mutations en plus), ses dégâts
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_CRUSHER; 5], 50, 50);
    assert_eq!(w.max_hp(s), hp5 * 120 / 100, "vétérance 2 : +20 %");
    assert_eq!(ch::weapon_pct(&w, s, W_CHIM_BITE as usize), dmg5 as i32);
    w.players[0].set_tech(T_S_SCALES);
    assert_eq!(w.max_hp(s), (hp5 as i64 * 120 / 100 * 1300 / 1000) as i32, "les mutations s'appliquent");
}

/// Refus : sans la recherche, à moins de trois, à plus de cinq, sans vétérance, hors du terreau.
#[test]
fn fusion_is_refused_without_research_count_rank_or_soil() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 8);
    let ids: Vec<u32> = (0..6).map(|k| unit(&mut w, 0, U_SHELL, hx + 3 + k, hy + 3, 2).1).collect();
    fuse(&mut w, &ids[..3]);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_TECH, 3, U_SHELL as i32]]);
    assert!(w.chimeras.is_empty());
    w.players[0].set_tech(T_S_CHIMERAS);
    fuse(&mut w, &ids[..2]);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_FEW, 2, U_SHELL as i32]]);
    fuse(&mut w, &ids[..6]);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_MANY, 6, U_SHELL as i32]]);
    // une recrue parmi trois : refusé ; parmi quatre, laissée de côté
    let s0 = slot_of(ids[0]);
    w.units.cold[s0].lvl = 1;
    fuse(&mut w, &ids[..3]);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_LEVEL, 1, U_SHELL as i32]]);
    assert!(w.chimeras.is_empty());
    // la Reine et le semeur ne comptent pas
    let queen = w.players[0].commander;
    fuse(&mut w, &[queen, ids[1], ids[2]]);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_FEW, 2, U_SHELL as i32]]);
    // hors du terreau
    let far: Vec<u32> = (0..3).map(|k| unit(&mut w, 0, U_SHELL, hx + k, hy + 25, 2).1).collect();
    fuse(&mut w, &far);
    assert_eq!(events(&w, EV_FUSE_REFUSED), vec![[0, R_SOIL, 3, U_SHELL as i32]]);
    fuse(&mut w, &ids[..4]);
    assert!(events(&w, EV_FUSE_REFUSED).is_empty());
    assert_eq!(w.chimeras.len(), 1);
    assert_eq!(w.chimeras[0].mates.iter().filter(|&&m| m != NONE).count(), 3, "la recrue est laissée de côté");
    assert!(w.units.cold[s0].orders.is_empty());
}

/// Fusion complète : ils se rejoignent, se fondent dans un cocon (l'un d'eux, même identifiant), qui mûrit sur le
/// terreau puis s'ouvre sur une Chimère qui a leurs traits, leur vétérance moyenne et la puissance de leur fusion.
#[test]
fn veterans_gather_fuse_in_a_cocoon_and_a_chimera_is_born() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 10);
    w.players[0].set_tech(T_S_CHIMERAS);
    let (a, ida) = unit(&mut w, 0, U_SHELL, hx + 3, hy + 3, 2);
    let (_, idb) = unit(&mut w, 0, U_DART, hx + 9, hy + 3, 3);
    let (_, idc) = unit(&mut w, 0, U_VINE, hx + 6, hy + 2, 4);
    let n0 = w.players[0].unit_count;
    fuse(&mut w, &[ida, idb, idc]);
    assert_eq!(w.chimeras.len(), 1);
    let (px, py) = (w.chimeras[0].x, w.chimeras[0].y);
    let mut formed = None;
    for _ in 0..600 {
        w.step(&[]);
        if let Some(e) = events(&w, EV_CHIMERA).first() {
            formed = Some(*e);
            break;
        }
    }
    let e = formed.expect("cocon formé");
    assert_eq!(e[2], E_COCOON | 3 << 4);
    let c = w.chimeras[0];
    assert_eq!(c.phase, P_COCOON);
    let s = w.unit(c.id).expect("le cocon");
    assert_eq!(w.units.kind[s], U_CHIMERA_COCOON);
    assert!([ida, idb, idc].contains(&c.id), "le cocon garde l'identifiant de l'un d'eux");
    assert!(crate::fixed::dist(w.units.x[s], w.units.y[s], px, py) <= GATHER_R + 300);
    assert_eq!(w.players[0].unit_count, n0 - 2, "deux se sont dissous dans le troisième");
    assert_eq!(count_kind(&w, U_SHELL) + count_kind(&w, U_DART) + count_kind(&w, U_VINE), 0);
    assert_eq!(w.units.cold[s].lvl, 3, "vétérance moyenne");
    // le cocon ne reçoit pas d'ordres et ne bouge pas
    order(&mut w, 0, O_MOVE, &[0, (hx + 20) * TILE, (hy + 3) * TILE, 1, c.id as i32]);
    let x = w.units.x[s];
    let total = ch::duration(&w, 0, 3);
    assert_eq!(total, COCOON_BASE);
    steps(&mut w, total - 5);
    assert_eq!(w.units.kind[s], U_CHIMERA_COCOON, "pas encore");
    assert_eq!(w.units.x[s], x);
    let mut born = false;
    for _ in 0..8 {
        w.step(&[]);
        born |= events(&w, EV_CHIMERA).iter().any(|e| e[2] & 15 == E_BORN);
    }
    assert!(born);
    assert_eq!(w.units.kind[s], U_CHIMERA);
    assert_eq!(w.unit_id(s), c.id);
    let t = ch::traits(&w, s);
    assert_eq!((trait_level(t, T_ARMOR), trait_level(t, T_SPINES), trait_level(t, T_VINES), trait_level(t, T_ACID)), (1, 1, 1, 0));
    assert_eq!(ch::base_hp(&w, s), power_of_kinds(&[U_SHELL, U_DART, U_VINE]).0);
    let (wl, wn) = crate::ameliorations::weapons_of(&w, s);
    assert_eq!(&wl[..wn], &[W_CHIM_BITE, W_CHIM_SPINES]);
    assert!(ch::info(&w, s).contains("\"traits\":[0,1,1,1,0,0,0,0]"), "{}", ch::info(&w, s));
    let _ = a;
}

/// Un organisme qui reçoit un autre ordre quitte le rassemblement ; à moins de trois, la fusion est abandonnée et
/// personne n'est perdu.
#[test]
fn a_gathering_below_three_is_abandoned() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 10);
    w.players[0].set_tech(T_S_CHIMERAS);
    let ids: Vec<u32> = (0..3).map(|k| unit(&mut w, 0, U_SHELL, hx + 3 + 4 * k, hy + 3, 2).1).collect();
    fuse(&mut w, &ids);
    order(&mut w, 0, O_MOVE, &[0, (hx + 2) * TILE, (hy + 20) * TILE, 1, ids[2] as i32]);
    let mut failed = false;
    for _ in 0..30 {
        w.step(&[]);
        failed |= events(&w, EV_CHIMERA).iter().any(|e| e[2] & 15 == E_FAILED);
    }
    assert!(failed);
    assert!(w.chimeras.is_empty());
    assert_eq!(count_kind(&w, U_SHELL), 3);
    assert!(ids[..2].iter().all(|&id| w.units.cold[slot_of(id)].orders.is_empty()), "les autres sont libérés");
}

/// Tué, le cocon emporte tout : aucune Chimère n'en sort.
#[test]
fn a_killed_cocoon_loses_everything() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 10);
    w.players[0].set_tech(T_S_CHIMERAS);
    let ids: Vec<u32> = (0..3).map(|k| unit(&mut w, 0, U_CRUSHER, hx + 4 + k * 2, hy + 4, 3).1).collect();
    fuse(&mut w, &ids);
    steps(&mut w, 200);
    assert_eq!(w.chimeras[0].phase, P_COCOON);
    let s = w.unit(w.chimeras[0].id).unwrap();
    damage_unit(&mut w, s, 1_000_000, 1);
    steps(&mut w, COCOON_BASE + 20);
    assert!(w.chimeras.is_empty());
    assert_eq!(count_kind(&w, U_CHIMERA) + count_kind(&w, U_CHIMERA_COCOON) + count_kind(&w, U_CRUSHER), 0);
}

/// Hors du terreau, le cocon dort.
#[test]
fn a_cocoon_sleeps_off_the_terreau() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 10);
    w.players[0].set_tech(T_S_CHIMERAS);
    let ids: Vec<u32> = (0..3).map(|k| unit(&mut w, 0, U_SHELL, hx + 4 + k * 2, hy + 4, 2).1).collect();
    fuse(&mut w, &ids);
    steps(&mut w, 200);
    let s = w.unit(w.chimeras[0].id).unwrap();
    let p = w.units.cold[s].pack_fuel;
    assert!(p > 0);
    // poussé hors du terreau
    w.units.x[s] = (hx + 2) * TILE;
    w.units.y[s] = (hy + 26) * TILE;
    steps(&mut w, 100);
    assert_eq!(w.units.cold[s].pack_fuel, p);
    assert!(ch::view(&w, s) & crate::metamorphose::STILL_BIT != 0);
    assert!(ch::info(&w, s).contains("\"sleep\":true"));
}

// ---------- Effets des traits ----------

/// Poche d'acide : la Chimère crache de loin, en zone, et laisse une flaque ; elle ne court pas au contact.
#[test]
fn acid_pouch_spits_in_an_area_and_leaves_a_puddle() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_SPITTER, U_GREAT_SPITTER, U_SHELL], 100, 100);
    let (wl, wn) = crate::ameliorations::weapons_of(&w, s);
    assert_eq!(&wl[..wn], &[W_CHIM_BITE, W_CHIM_ACID]);
    assert_eq!(ch::weapon_pct(&w, s, W_CHIM_ACID as usize), power_of_kinds(&[U_SPITTER, U_GREAT_SPITTER, U_SHELL]).1 as i32 * 130 / 100, "niveau 2");
    let (a, _) = unit(&mut w, 1, U_LIGHT_TANK, 120, 100, 0);
    let (b, _) = unit(&mut w, 1, U_LIGHT_TANK, 121, 100, 0);
    let x0 = w.units.x[s];
    let hp = (w.units.hp[a], w.units.hp[b]);
    steps(&mut w, 120);
    assert!(w.units.hp[a] < hp.0 && w.units.hp[b] < hp.1, "les deux chars touchés");
    assert!(w.acid.iter().any(|f| f.owner == 0), "flaque");
    assert_eq!(w.units.x[s], x0, "elle reste à distance");
}

/// Ordre d'attaque direct : avec une poche d'acide, la Chimère s'arrête à portée de crachat au lieu de courir au
/// contact. La cible est entre les deux portées (trop près pour cracher, trop loin pour mordre) : elle va la mordre.
#[test]
fn a_direct_attack_spits_from_afar_and_bites_up_close() {
    let mut w = game();
    let acid = &WEAPONS[W_CHIM_ACID as usize];
    let bite = &WEAPONS[W_CHIM_BITE as usize];
    let near = 5;
    assert!(near > bite.range + 1 && near < acid.min_range, "entre les deux portées");
    for (y, d) in [(70, 45), (130, near)] {
        let (s, id) = chimera(&mut w, &[U_SPITTER, U_GREAT_SPITTER, U_SHELL], 80, y);
        let (t, tid) = unit(&mut w, 1, U_LIGHT_TANK, 80 + d, y, 0);
        w.units.cold[t].stun = u16::MAX;
        w.units.hp[t] = 1_000_000;
        order(&mut w, 0, O_ATTACK, &[0, tid as i32, 1, id as i32]);
        steps(&mut w, 400);
        let gap = crate::fixed::dist(w.units.x[s], w.units.y[s], w.units.x[t], w.units.y[t]);
        let (lo, hi) = if d == near { (0, bite.range * TILE) } else { (acid.range * TILE * 78 / 100, acid.range * TILE * 9 / 10) };
        assert!(gap >= lo && gap <= hi, "partie à {d} cases, arrêtée à {} cases", gap / TILE);
        assert!(w.units.hp[t] < 1_000_000, "partie à {d} cases, elle touche");
    }
}

/// Tir au sol tout près : la morsure n'y sert à rien, la Chimère à poche d'acide recule pour cracher.
#[test]
fn a_close_attack_on_the_ground_backs_off_to_spit() {
    let mut w = game();
    let (s, id) = chimera(&mut w, &[U_SPITTER, U_GREAT_SPITTER, U_SHELL], 100, 100);
    let (x, y) = (w.units.x[s] + 4 * TILE, w.units.y[s]);
    order(&mut w, 0, O_ATTACK_GROUND, &[0, x, y, 1, id as i32]);
    steps(&mut w, 200);
    assert!(crate::fixed::dist(w.units.x[s], w.units.y[s], x, y) >= WEAPONS[W_CHIM_ACID as usize].min_range * TILE, "elle a reculé");
    assert!(w.acid.iter().any(|f| f.owner == 0), "elle crache sur le point");
}

/// Ses piquants décident de sa portée contre un avion, sa morsure contre un char.
#[test]
fn spines_set_the_reach_against_aircraft_only() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_DART, U_SHELL, U_SHELL], 100, 100);
    let (_, plane) = unit(&mut w, 1, U_INTERCEPTOR, 140, 100, 0);
    let (_, tank) = unit(&mut w, 1, U_LIGHT_TANK, 140, 110, 0);
    let reach = |w: &World, t: u32| crate::ameliorations::attack_range(w, s, t);
    assert_eq!(reach(&w, plane), WEAPONS[W_CHIM_SPINES as usize].range);
    assert_eq!(reach(&w, tank), WEAPONS[W_CHIM_BITE as usize].range);
}

/// Cuirasse : dégâts subis réduits, d'autant plus que le trait est fort.
#[test]
fn armor_reduces_damage_taken() {
    let mut w = game();
    let (bare, _) = chimera(&mut w, &[U_GNAWER, U_DART, U_VINE], 60, 60);
    let (one, _) = chimera(&mut w, &[U_SHELL, U_DART, U_VINE], 70, 60);
    let (three, _) = chimera(&mut w, &[U_SHELL, U_CRUSHER, U_LEVIATHAN], 80, 60);
    let loss = |w: &mut World, s: usize| {
        let h = w.units.hp[s];
        damage_unit(w, s, 1000, 1);
        h - w.units.hp[s]
    };
    let (l0, l1, l3) = (loss(&mut w, bare), loss(&mut w, one), loss(&mut w, three));
    assert_eq!(l1 * 100 / l0, 80);
    assert_eq!(l3 * 100 / l0, 60);
}

/// Piquants : la Chimère abat les avions ; sans eux, elle ne les touche pas.
#[test]
fn spines_shoot_down_aircraft() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_DART, U_SHELL, U_SHELL], 100, 100);
    let (s2, _) = chimera(&mut w, &[U_SHELL, U_SHELL, U_SHELL], 200, 100);
    let (a, _) = unit(&mut w, 1, U_INTERCEPTOR, 104, 100, 0);
    let (b, _) = unit(&mut w, 1, U_INTERCEPTOR, 204, 100, 0);
    for k in [a, b] {
        w.units.cold[k].stance = crate::postures::STANCE_CEASE;
    }
    let hp = w.units.hp[a];
    steps(&mut w, 40);
    assert!(w.units.hp[a] < hp || !w.units.alive[a], "touché");
    assert_eq!(w.units.hp[b], udef(U_INTERCEPTOR).hp, "sans piquants, l'avion passe");
    let _ = (s, s2);
}

/// Vrilles : ce que la Chimère mord est immobilisé ; au niveau 3, tout autour.
#[test]
fn vines_entangle_the_bitten() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_VINE, U_SHELL, U_SHELL], 100, 100);
    let (t, _) = unit(&mut w, 1, U_SIEGE_WALKER, 102, 100, 0);
    w.units.cold[t].stance = crate::postures::STANCE_CEASE;
    let mut held = false;
    for _ in 0..40 {
        w.step(&[]);
        held |= w.units.cold[t].stun > 0;
    }
    assert!(held, "enlacé");
    let (_, _) = (s, 0);
    // niveau 3 : un voisin de la proie aussi
    let mut w = game();
    chimera(&mut w, &[U_VINE, U_VINE, U_STRANGLER], 100, 100);
    let (t, _) = unit(&mut w, 1, U_SIEGE_WALKER, 102, 100, 0);
    let (n, _) = unit(&mut w, 1, U_LIGHT_TANK, 103, 101, 0);
    for k in [t, n] {
        w.units.cold[k].stance = crate::postures::STANCE_CEASE;
    }
    let mut both = false;
    for _ in 0..40 {
        w.step(&[]);
        both |= w.units.cold[t].stun > 0 && w.units.cold[n].stun > 0;
    }
    assert!(both, "toute une zone");
}

/// Griffes fouisseuses : immobile, elle s'enterre (camouflée) ; son premier coup en surgissant est multiplié.
#[test]
fn claws_burrow_and_surge() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_BURROWER, U_BURROWER, U_SHELL], 100, 100);
    let (s0, _) = chimera(&mut w, &[U_SHELL, U_SHELL, U_SHELL], 120, 100);
    steps(&mut w, 70);
    assert!(crate::essaim::buried(&w, s) && crate::combat::cloaked(&w, s), "enterrée");
    assert!(!w.units.cold[s0].deployed, "sans griffes, elle reste dehors");
    assert_eq!(ch::surge(&w, s), 4);
    // une proie passe : elle surgit d'un coup quadruple
    let (t, _) = unit(&mut w, 1, U_SIEGE_WALKER, 102, 100, 0);
    w.units.cold[t].stance = crate::postures::STANCE_CEASE;
    let hp = w.units.hp[t];
    let mut first = 0;
    for _ in 0..20 {
        w.step(&[]);
        if w.units.hp[t] < hp {
            first = hp - w.units.hp[t];
            break;
        }
    }
    assert!(!w.units.cold[s].deployed, "sortie");
    // le coup suivant, ordinaire
    let hp1 = w.units.hp[t];
    let mut next = 0;
    for _ in 0..60 {
        w.step(&[]);
        if w.units.hp[t] < hp1 {
            next = hp1 - w.units.hp[t];
            break;
        }
    }
    assert!(next > 0 && first >= next * 4 - 4, "{first} contre {next}");
}

/// Crocs : morsure rapide et pas plus vif.
#[test]
fn fangs_bite_fast_and_run() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_GNAWER, U_GNAWER, U_SHELL], 100, 100);
    let (s0, _) = chimera(&mut w, &[U_SHELL, U_SHELL, U_SHELL], 120, 100);
    let (wl, _) = crate::ameliorations::weapons_of(&w, s);
    assert_eq!(wl[0], W_CHIM_FANGS);
    assert!(WEAPONS[W_CHIM_FANGS as usize].cooldown < WEAPONS[W_CHIM_BITE as usize].cooldown);
    assert_eq!(crate::ameliorations::speed(&w, s), crate::ameliorations::speed(&w, s0) * 120 / 100);
}

/// Sang explosif : en mourant, elle éclate sur ce qui l'entoure et laisse une flaque.
#[test]
fn explosive_blood_bursts_on_death() {
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_BURSTER, U_SHELL, U_SHELL], 100, 100);
    let (t, _) = unit(&mut w, 1, U_LIGHT_TANK, 102, 101, 0);
    w.units.cold[t].stance = crate::postures::STANCE_CEASE;
    w.units.cold[s].stance = crate::postures::STANCE_CEASE;
    let hp = w.units.hp[t];
    damage_unit(&mut w, s, 500_000, 1);
    w.step(&[]);
    assert!(!w.units.alive[s]);
    assert!(w.units.hp[t] < hp || !w.units.alive[t], "éclaboussé");
    assert!(w.acid.iter().any(|f| f.owner == 0));
    assert!(w.chimeras.is_empty(), "la fusion est oubliée");
    // sans sang explosif : rien
    let mut w = game();
    let (s, _) = chimera(&mut w, &[U_SHELL, U_SHELL, U_SHELL], 100, 100);
    let (t, _) = unit(&mut w, 1, U_LIGHT_TANK, 102, 101, 0);
    w.units.cold[t].stance = crate::postures::STANCE_CEASE;
    w.units.cold[s].stance = crate::postures::STANCE_CEASE;
    damage_unit(&mut w, s, 500_000, 1);
    w.step(&[]);
    assert_eq!(w.units.hp[t], udef(U_LIGHT_TANK).hp);
}

/// Glandes : les organismes de son joueur guérissent près d'elle, même hors du terreau.
#[test]
fn glands_heal_nearby_organisms() {
    let mut w = game();
    chimera(&mut w, &[U_NURSE, U_SHELL, U_SHELL], 100, 100);
    chimera(&mut w, &[U_SHELL, U_SHELL, U_SHELL], 200, 100);
    let (a, _) = unit(&mut w, 0, U_SHELL, 103, 100, 0);
    let (b, _) = unit(&mut w, 0, U_SHELL, 203, 100, 0);
    for k in [a, b] {
        w.units.hp[k] = 500;
    }
    steps(&mut w, 100);
    assert!(w.units.hp[a] > 500, "soigné");
    assert_eq!(w.units.hp[b], 500, "sans glandes, rien");
}

/// Sauvegarde et rechargement au milieu d'un rassemblement, d'un cocon puis d'une Chimère née : la partie reprend à
/// l'identique.
#[test]
fn a_fusion_survives_save_and_restore() {
    // (carte telle que générée : la relecture la régénère d'après les paramètres, sans les retouches de `game`)
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    for k in 0..8 {
        if let Some(b) = place_building(&mut w, 0, B_ROOT, hx + 3 + k, hy + 1, 0) {
            complete_building(&mut w, b);
        }
    }
    rebuild_power(&mut w);
    steps(&mut w, 2);
    w.players[0].set_tech(T_S_CHIMERAS);
    let ids: Vec<u32> = [U_SHELL, U_DART, U_BURSTER, U_GNAWER].iter().enumerate().map(|(k, &kind)| unit(&mut w, 0, kind, hx + 2 + 2 * k as i32, hy + 3, 2).1).collect();
    fuse(&mut w, &ids);
    steps(&mut w, 3);
    for round in 0..3 {
        let snap = crate::save::snapshot(&w);
        let mut r = crate::save::restore(&snap).expect("restauration");
        assert_eq!(r.hash(), w.hash());
        assert_eq!(r.chimeras.len(), w.chimeras.len());
        assert_eq!(format!("{:?}", r.chimeras), format!("{:?}", w.chimeras), "tour {round}");
        for _ in 0..1100 {
            assert_eq!(r.step(&[]), w.step(&[]));
        }
        assert_eq!(format!("{:?}", r.chimeras), format!("{:?}", w.chimeras));
    }
    assert_eq!(w.chimeras[0].phase, P_BORN);
    assert_eq!(count_kind(&w, U_CHIMERA), 1);
}

/// Une sauvegarde des formats 34 et 35 (d'avant les Chimères ; le 35 a les unités parasitées) se relit, sans aucune
/// fusion ; écrite au format courant, la fusion y est.
#[test]
fn an_older_save_loads_without_chimeras() {
    let mut w = game();
    chimera(&mut w, &[U_SHELL, U_DART, U_VINE], 100, 100);
    // une unité parasitée (champs du format 35, lus avant les fusions du format 37)
    let (t, _) = unit(&mut w, 1, U_LIGHT_TANK, 110, 100, 0);
    w.units.cold[t].parasite = w.tick + 300;
    w.units.cold[t].parasite_by = 1;
    for v in [34, 35] {
        let old = crate::save::write(&w, v, &[]);
        let r = crate::save::restore(&old).unwrap_or_else(|| panic!("format {v}"));
        assert!(r.chimeras.is_empty(), "format {v}");
        assert_eq!(r.units.cold[t].parasite > 0, v >= 35, "format {v}");
    }
    let new = crate::save::restore(&crate::save::snapshot(&w)).expect("format courant");
    assert_eq!(new.chimeras.len(), 1);
    assert_eq!(new.units.cold[t].parasite, w.units.cold[t].parasite);
    assert!(crate::save::VERSION >= 37, "le format courant a les Chimères");
}
