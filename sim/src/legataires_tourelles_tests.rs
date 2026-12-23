//! Anciens : chaque tourelle de la Cité tire seule, depuis sa dalle (legataires/batiments.rs, `fire`), et la Cité
//! sans tourelle ne garde qu'une arme centrale faible (docs/spec/races.md, « Armes de la Cité »).

use crate::data::*;
use crate::legataires::batiments::*;
use crate::legataires::*;
use crate::world::*;

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 3000;
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

/// Ennemi `kind` posé à `d` cases du bâtiment de la dalle `slot`, à l'opposé de la Cité (sans ordre).
fn enemy_beyond(w: &mut World, s: usize, slot: usize, d: i32, kind: u16) -> usize {
    let u = slab_unit(w, s, slot).unwrap();
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let (x, y) = (w.units.x[u], w.units.y[u]);
    let n = crate::fixed::dist(x, y, cx, cy).max(1);
    let (tx, ty) = (x + (x - cx) * d * crate::fixed::TILE / n, y + (y - cy) * d * crate::fixed::TILE / n);
    slot_of(w.spawn_unit(kind, 1, tx, ty))
}

/// Ennemi `kind` posé à `d` cases du centre de la Cité, vers +x.
fn enemy_at(w: &mut World, s: usize, d: i32, kind: u16) -> usize {
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    slot_of(w.spawn_unit(kind, 1, cx + d * crate::fixed::TILE, cy))
}

/// Un tick où les cibles restent en place et pleines de vie, la Cité pleine d'énergie ; renvoie les dégâts reçus par
/// chaque cible pendant ce tick.
fn hold_step(w: &mut World, targets: &[(usize, i32, i32)]) -> Vec<i32> {
    w.players[0].purse[ENERGIE as usize] = 3000;
    for &(t, x, y) in targets {
        w.units.x[t] = x;
        w.units.y[t] = y;
        w.units.px[t] = x;
        w.units.py[t] = y;
        w.units.cold[t].orders.clear();
        w.units.hp[t] = w.max_hp(t);
    }
    w.step(&[]);
    targets.iter().map(|&(t, _, _)| w.max_hp(t) - w.units.hp[t]).collect()
}

fn pinned(w: &World, ts: &[usize]) -> Vec<(usize, i32, i32)> {
    ts.iter().map(|&t| (t, w.units.x[t], w.units.y[t])).collect()
}

/// Projectiles tirés par l'unité `u` : point visé (le plasma à zone vise un point, pas une unité), départ, arme et
/// dégâts.
fn shots_of(w: &World, u: usize) -> Vec<((i32, i32), i32, i32, u8, i32)> {
    let id = w.unit_id(u);
    w.projectiles.iter().filter(|p| p.src == id).map(|p| ((p.tx, p.ty), p.x0, p.y0, p.weapon, p.dmg)).collect()
}

/// Le point `p` est à moins de 2 cases de l'unité `t`.
fn near(w: &World, p: (i32, i32), t: usize) -> bool {
    crate::fixed::dist(p.0, p.1, w.units.x[t], w.units.y[t]) < 2 * crate::fixed::TILE
}

#[test]
fn each_turret_fires_from_its_own_slab_at_its_own_target() {
    let mut w = game();
    let s = cite(&w);
    // dalles 2 et 3 : de part et d'autre de la Cité (vers +x et −x de son repère)
    set_slots(&mut w, s, &[VIDE, VIDE, DEFENSE, DEFENSE]);
    w.step(&[]);
    let (a, b) = (slab_unit(&w, s, 2).unwrap(), slab_unit(&w, s, 3).unwrap());
    // chaque char est à portée de sa tourelle seulement : ni de l'autre, ni du centre de la Cité
    let ta = enemy_beyond(&mut w, s, 2, 26, U_LIGHT_TANK);
    let tb = enemy_beyond(&mut w, s, 3, 26, U_LIGHT_TANK);
    let pins = pinned(&w, &[ta, tb]);
    let (mut from_a, mut from_b, mut central) = (Vec::new(), Vec::new(), 0);
    let mut hurt = [0, 0];
    for _ in 0..200 {
        let d = hold_step(&mut w, &pins);
        hurt[0] += d[0];
        hurt[1] += d[1];
        from_a.extend(shots_of(&w, a));
        from_b.extend(shots_of(&w, b));
        central += shots_of(&w, s).len();
    }
    assert!(!from_a.is_empty() && !from_b.is_empty(), "les deux tourelles tirent");
    assert!(from_a.iter().all(|f| near(&w, f.0, ta)), "la tourelle de la dalle 2 vise son char");
    assert!(from_b.iter().all(|f| near(&w, f.0, tb)), "celle de la dalle 3 vise l'autre");
    // les tirs partent de la dalle, pas du centre de la Cité
    assert!(from_a.iter().all(|f| (f.1, f.2) == (w.units.x[a], w.units.y[a])));
    assert!(from_b.iter().all(|f| (f.1, f.2) == (w.units.x[b], w.units.y[b])));
    assert_eq!(central, 0, "le centre de la Cité est hors de portée");
    assert!(hurt[0] > 0 && hurt[1] > 0, "les deux chars sont touchés");
    // la tête de chaque tourelle se tourne vers sa cible (tampon de rendu : angle de la tourelle)
    let face = |u: usize, t: usize| w.trig.atan2((w.units.y[t] - w.units.y[u]) as i64, (w.units.x[t] - w.units.x[u]) as i64);
    assert_eq!(w.units.cold[a].turret, face(a, ta));
    assert_eq!(w.units.cold[b].turret, face(b, tb));
}

#[test]
fn a_bare_cite_hits_less_than_before() {
    let mut w = game();
    let s = cite(&w);
    // à 20 cases : à portée du canon et de l'antiaérien du centre
    let tank = enemy_at(&mut w, s, 20, U_LIGHT_TANK);
    let plane = slot_of(w.spawn_unit(U_INTERCEPTOR, 1, w.units.x[s] - 20 * crate::fixed::TILE, w.units.y[s]));
    let pins = pinned(&w, &[tank, plane]);
    let mut hurt = [0, 0];
    for _ in 0..400 {
        let d = hold_step(&mut w, &pins);
        hurt[0] += d[0];
        hurt[1] += d[1];
    }
    // avant : canon de 150 toutes les 2 s (75 par seconde), antiaérien de 45 toutes les 0,6 s (75 par seconde) ;
    // maintenant 40 par seconde chacun (familles d'armes comprises : ±25 %)
    assert!(hurt[0] > 0 && hurt[1] > 0, "la Cité nue tire encore au sol et en l'air");
    assert!(hurt[0] <= 40 * 20 * 5 / 4 + 120, "au sol : {} en 20 s", hurt[0]);
    assert!(hurt[1] <= 40 * 20 * 5 / 4 + 30, "en l'air : {} en 20 s", hurt[1]);
}

#[test]
fn turrets_make_the_cite_stronger_than_before() {
    let mut w = game();
    let s = cite(&w);
    // quatre tourelles : une cible au sol à portée de toutes et du centre
    set_slots(&mut w, s, &[DEFENSE; 4]);
    w.step(&[]);
    let tank = enemy_at(&mut w, s, 18, U_LIGHT_TANK);
    let pins = pinned(&w, &[tank]);
    let mut hurt = 0;
    for _ in 0..400 {
        hurt += hold_step(&mut w, &pins)[0];
    }
    // avant : trois canons de 75 par seconde (le centre et deux tourelles ; les deux autres étaient antiaériennes)
    assert!(hurt >= 3 * 75 * 20, "quatre tourelles : {hurt} en 20 s");
}

#[test]
fn a_destroyed_turret_stops_firing() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE, DEFENSE]);
    w.step(&[]);
    let u = slab_unit(&w, s, 2).unwrap();
    let tank = enemy_beyond(&mut w, s, 2, 26, U_LIGHT_TANK);
    let pins = pinned(&w, &[tank]);
    let mut hurt = 0;
    for _ in 0..100 {
        hurt += hold_step(&mut w, &pins)[0];
    }
    assert!(hurt > 0, "la tourelle tire");
    w.units.hp[u] = 0;
    w.dead_units.push(u as u32);
    for _ in 0..40 {
        hold_step(&mut w, &pins);
    }
    let mut after = 0;
    for _ in 0..200 {
        after += hold_step(&mut w, &pins)[0];
    }
    assert_eq!(w.cites[0].slots[2], VIDE);
    assert_eq!(after, 0, "détruite, elle ne tire plus (le char est hors de portée du centre)");
}

#[test]
fn the_battery_fires_its_two_guns_from_its_slab_at_aircraft() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE, FLAK]);
    w.step(&[]);
    let u = slab_unit(&w, s, 2).unwrap();
    // à 36 cases de la Cité : hors de portée de son antiaérien central (34)
    let plane = enemy_beyond(&mut w, s, 2, 30, U_INTERCEPTOR);
    let pins = pinned(&w, &[plane]);
    let mut shots = Vec::new();
    let mut hurt = 0;
    for _ in 0..200 {
        hurt += hold_step(&mut w, &pins)[0];
        shots.extend(shots_of(&w, u));
    }
    assert!(hurt > 0 && !shots.is_empty(), "la batterie tire depuis sa dalle");
    assert!(shots.iter().all(|f| f.3 == 34), "ses antiaériens");
    // deux canons de 45 toutes les 0,6 s : 200 ticks, environ 33 tirs
    assert!(shots.len() >= 30, "deux canons : {} tirs", shots.len());
}

#[test]
fn turrets_fire_in_flight_too() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE, DEFENSE]);
    w.step(&[]);
    w.players[0].purse[ENERGIE as usize] = 3000;
    let id = w.unit_id(s) as i32;
    w.step(&[4, crate::orders::O_DEPLOY, 0, 1, id]);
    for _ in 0..80 {
        w.players[0].purse[ENERGIE as usize] = 3000;
        w.step(&[]);
    }
    assert_eq!(w.units.kind[s], U_CITE_VOL);
    let u = slab_unit(&w, s, 2).unwrap();
    let plane = enemy_beyond(&mut w, s, 2, 26, U_INTERCEPTOR);
    let pins = pinned(&w, &[plane]);
    let mut shots = 0;
    for _ in 0..100 {
        hold_step(&mut w, &pins);
        shots += shots_of(&w, u).len();
    }
    assert!(shots > 0, "la tourelle tire en vol");
}

/// Pose sur la Cité `s` l'amélioration `m` (et les paliers qu'elle remplace), sans chantier.
fn fit(w: &mut World, s: usize, m: u8) {
    use crate::ameliorations::MODS;
    let sh = 8 * MODS[m as usize].slot as u32;
    let mods = &mut w.units.cold[s].mods;
    *mods = (*mods & !(0xffu64 << sh)) | (m as u64) << sh;
}

#[test]
fn the_cite_weapon_upgrades_reach_the_turrets() {
    use crate::ameliorations::{M_CITE_ARMES1, M_CITE_ARMES2, M_CITE_ARMES3};
    let run = |m: u8| {
        let mut w = game();
        let s = cite(&w);
        if m != 0 {
            fit(&mut w, s, m);
        }
        set_slots(&mut w, s, &[VIDE, VIDE, DEFENSE]);
        w.step(&[]);
        let u = slab_unit(&w, s, 2).unwrap();
        // à 34 cases : hors de portée sans Canons à longue portée
        let tank = enemy_beyond(&mut w, s, 2, if m == M_CITE_ARMES3 { 34 } else { 26 }, U_LIGHT_TANK);
        let pins = pinned(&w, &[tank]);
        let mut shots = Vec::new();
        for _ in 0..400 {
            hold_step(&mut w, &pins);
            shots.extend(shots_of(&w, u));
        }
        shots
    };
    let base = run(0);
    assert!(!base.is_empty());
    let dmg = base[0].4;
    // Canons renforcés : +30 %
    let strong = run(M_CITE_ARMES1);
    assert_eq!(strong[0].4, dmg * CANONS_PCT / 100);
    // Cadence accélérée : un tiers de tirs en plus
    let fast = run(M_CITE_ARMES2);
    assert!(fast.len() * 100 >= base.len() * 125, "{} tirs contre {}", fast.len(), base.len());
    // Canons à longue portée : la tourelle tire à 34 cases
    let far = run(M_CITE_ARMES3);
    assert!(!far.is_empty() && far.iter().all(|f| f.3 != base[0].3), "arme à longue portée");
}

#[test]
fn each_turret_with_a_target_asks_for_weapon_energy() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE, DEFENSE, DEFENSE]);
    w.step(&[]);
    let ta = enemy_beyond(&mut w, s, 2, 26, U_LIGHT_TANK);
    let tb = enemy_beyond(&mut w, s, 3, 26, U_LIGHT_TANK);
    let pins = pinned(&w, &[ta, tb]);
    for _ in 0..60 {
        hold_step(&mut w, &pins);
    }
    // le centre n'a pas de cible : deux tourelles à 2 E par seconde
    assert_eq!(w.cites[0].dem[1], 2 * energie::ARM_E);
}
