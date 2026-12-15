//! Tests des bipèdes d'assaut des Transhumants : le Bouvier (palier 3) et le Gardian (palier 4, quatre emplacements
//! d'améliorations). Production à l'atelier, améliorations et leurs effets, épaules du Gardian (arme, gabarits).
//! Voir troupeau.rs, ameliorations/table.rs, gabarits.rs et docs/spec/races.md.

use crate::ameliorations::*;
use crate::buildings::{complete_building, factory_put, place_building};
use crate::data::*;
use crate::drones::put;
use crate::fixed::{dist, TILE};
use crate::orders::*;
use crate::world::*;

/// Les deux premiers canons de l'unité `s` (ces unités n'en ont pas plus) et leur nombre.
fn two_guns(w: &World, s: usize) -> ([u8; 2], usize) {
    let (v, n) = weapons_of(w, s);
    ([v[0], v[1]], n)
}

/// Partie à deux (joueur 0 Transhumant, joueur 1 Industriel) ; l'Arche du joueur 0 au centre d'un terrain plat, soute
/// garnie, relevés, électricité partout ; `techs` : toutes les recherches de sa race. (x, y) : le centre (cases).
fn game(techs: bool) -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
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
    w.wear.resize(w.map.spots.len(), 0);
    w.infinite_grid = true;
    w.power_dirty = true;
    let a = w.unit(w.players[0].commander).unwrap();
    (w.units.x[a], w.units.y[a]) = ((cx - 6) * TILE, (cy - 6) * TILE);
    (w.units.px[a], w.units.py[a]) = (w.units.x[a], w.units.y[a]);
    // (l'Arche ne bouge pas et ne tire pas : elle sert de soute)
    w.units.cold[a].stun = u16::MAX;
    for it in 1..=ENERGY_CELL {
        put(&mut w.units.cold[a].hold, it, 500);
    }
    w.players[0].purse[RELEVES as usize] = 5000;
    if techs {
        for (t, d) in TECHS.iter().enumerate() {
            if d.race == RACE_TRANSH {
                w.players[0].set_tech(t as u8);
            }
        }
    }
    w.step(&[]);
    (w, cx, cy)
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn unit(w: &mut World, kind: u16, p: u8, x: i32, y: i32) -> usize {
    let id = w.spawn_unit(kind, p, x * TILE, y * TILE);
    w.unit(id).unwrap()
}

fn units(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

/// Équipe une unité d'office.
fn fit(w: &mut World, s: usize, m: u8) {
    w.units.cold[s].mods |= (m as u64) << (8 * MODS[m as usize].slot as u32);
    applied(w, Host::U(s));
}

/// Cible inerte, qui ne meurt pas.
fn dummy(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let s = unit(w, kind, 1, x, y);
    w.units.cold[s].stun = u16::MAX;
    w.units.cold[s].orders.clear();
    w.units.hp[s] = 10_000_000;
    s
}

fn kit(m: [u8; 4]) -> u32 {
    m.iter().enumerate().fold(0, |v, (k, &b)| v | (b as u32) << (8 * k))
}

// ---------- données et production ----------

/// Deux bipèdes de taille intermédiaire entre le Mâtin et le Berger, l'arbre y mène sans cristal.
#[test]
fn the_walkers_sit_between_the_mastiff_and_the_shepherd() {
    let (m, d, h, s) = (udef(U_MASTIFF), udef(U_DROVER), udef(U_HERDER), udef(U_SHEPHERD));
    assert_eq!((d.key, h.key), ("drover", "herder"));
    for u in [d, h] {
        assert!(u.race == RACE_TRANSH && u.factory == FactoryKind::Land && u.layer == Layer::Hover, "{}", u.name);
        assert!(u.cost.iter().all(|c| ![REFINED_CRYSTAL, ENERGY_CELL, COMPOSITE].contains(&c.0)), "{}", u.name);
    }
    assert!(m.radius < d.radius && d.radius < h.radius && h.radius < s.radius);
    assert!(m.hp < d.hp && d.hp < h.hp && h.hp < s.hp);
    assert_eq!((d.tier, h.tier), (3, 4));
    assert_eq!((TECHS[d.tech as usize].tier, TECHS[h.tech as usize].tier), (3, 4));
    assert_eq!(TECHS[T_T_DROVER as usize].prereq, &[T_T_MASTIFF, T_T_ELECTRONICS]);
    assert_eq!(TECHS[T_T_HERDER as usize].prereq, &[T_T_DROVER, T_T_ARMOR]);
    assert!([T_T_DROVER, T_T_HERDER].iter().all(|&t| TECHS[t as usize].race == RACE_TRANSH));
}

/// L'atelier déployé produit le Bouvier puis le Gardian, chacun après sa recherche.
#[test]
fn the_workshop_builds_both_walkers_once_researched() {
    let (mut w, x, y) = game(false);
    let b = place_building(&mut w, 0, B_T_WORKSHOP, x + 4, y + 4, 0).expect("pose");
    complete_building(&mut w, b);
    let r = w.building_ref(b) as i32;
    for (kind, tech) in [(U_DROVER, T_T_DROVER), (U_HERDER, T_T_HERDER)] {
        order(&mut w, O_FACTORY_QUEUE, &[r, kind as i32, 1]);
        assert!(w.buildings[b].queue.is_empty(), "pas sans la recherche");
        w.players[0].set_tech(tech);
        order(&mut w, O_FACTORY_QUEUE, &[r, kind as i32, 1]);
        assert_eq!(w.buildings[b].queue, vec![(kind, 1)]);
        for &(it, n) in udef(kind).cost {
            factory_put(&mut w.buildings[b], it, n);
        }
        steps(&mut w, factory_ticks(kind) + 200);
        assert_eq!(units(&w, 0, kind).len(), 1, "{} sorti", udef(kind).name);
    }
}

// ---------- emplacements ----------

/// Le Bouvier a les trois emplacements d'une unité de combat, le Gardian un quatrième (épaules), qui ne porte qu'une
/// arme en plus de la sienne.
#[test]
fn the_herder_has_a_fourth_slot_for_a_shoulder_weapon() {
    assert_eq!(slots(U_DROVER).len(), 3);
    assert_eq!(slots(U_HERDER).len(), 4);
    assert_eq!(slots(U_HERDER)[SLOT_SHOULDER as usize].0, "shoulder");
    assert!(crate::gabarits::has_kits(U_DROVER) && crate::gabarits::has_kits(U_HERDER));
    let (mut w, x, y) = game(true);
    let s = unit(&mut w, U_HERDER, 0, x, y);
    let id = w.unit_id(s) as i32;
    // les quatre s'installent l'une après l'autre
    for m in [M_HERDER_REVOLVER, M_HERDER_PLATE, M_HERDER_RADAR, M_HERDER_ROCKETS] {
        order(&mut w, O_MOD_INSTALL, &[m as i32, 1, id]);
        assert_eq!(w.units.cold[s].mod_job, m, "{}", MODS[m as usize].key);
        let n = install_ticks(&w, 0, m) as u32;
        steps(&mut w, n + 2);
    }
    let mods = w.units.cold[s].mods;
    assert_eq!([at(mods, 0), at(mods, 1), at(mods, 2), at(mods, 3)], [M_HERDER_REVOLVER, M_HERDER_PLATE, M_HERDER_RADAR, M_HERDER_ROCKETS]);
    // quatre améliorations à la fois : deux armes, blindage, radar
    assert_eq!(two_guns(&w, s), ([W_HERDER_REVOLVER, W_HERDER_ROCKETS], 2));
    assert_eq!((unit_armor(&w, s, 100), unit_radar(&w, s)), (65, 50));
    // une autre arme d'épaule remplace la première
    order(&mut w, O_MOD_INSTALL, &[M_HERDER_FLAK as i32, 1, id]);
    let n = install_ticks(&w, 0, M_HERDER_FLAK) as u32;
        steps(&mut w, n + 2);
    assert_eq!(two_guns(&w, s), ([W_HERDER_REVOLVER, W_HERDER_FLAK], 2));
    // pas d'épaules sur le Bouvier
    let d = unit(&mut w, U_DROVER, 0, x + 6, y);
    let did = w.unit_id(d) as i32;
    order(&mut w, O_MOD_INSTALL, &[M_HERDER_ROCKETS as i32, 1, did]);
    assert_eq!((w.units.cold[d].mod_job, w.units.cold[d].mods), (0, 0));
    // fiche : une case par emplacement
    assert!(info(&w, Host::U(s)).contains(&format!("\"mods\":[{},{},{},{}]", M_HERDER_REVOLVER, M_HERDER_PLATE, M_HERDER_RADAR, M_HERDER_FLAK)));
    assert!(mods_json().contains("\"herderSlots\":[{\"key\":\"arm\""));
    // détruits, le mécano ramène leurs épaves ; celle du Gardian garde ses épaules
    assert!(crate::mecano::eligible(U_DROVER) && crate::mecano::eligible(U_HERDER));
    assert_eq!(own_mods(U_HERDER, w.units.cold[s].mods), w.units.cold[s].mods);
    assert_eq!(at(own_mods(U_HERDER, w.units.cold[s].mods), SLOT_SHOULDER), M_HERDER_FLAK);
}

/// Gabarits : le quatrième emplacement s'enregistre (à la fin de l'ordre), s'applique, et l'atelier sort un Gardian
/// équipé de ses épaules ; un ordre à trois emplacements reste valable.
#[test]
fn herder_kits_carry_the_shoulders() {
    let (mut w, x, y) = game(true);
    let h = U_HERDER as i32;
    order(&mut w, O_KIT_SET, &[h, 0, M_HERDER_RAIL as i32, 0, 0]);
    assert_eq!(w.players[0].kits[0].sets[0], kit([M_HERDER_RAIL, 0, 0, 0]), "ordre à trois emplacements");
    order(&mut w, O_KIT_SET, &[h, 0, M_HERDER_RAIL as i32, M_HERDER_DRIVE as i32, 0, M_HERDER_MORTAR as i32]);
    assert_eq!(w.players[0].kits[0].sets[0], kit([M_HERDER_RAIL, M_HERDER_DRIVE, 0, M_HERDER_MORTAR]));
    // le Bouvier n'a pas d'épaules : l'octet est oublié
    order(&mut w, O_KIT_SET, &[U_DROVER as i32, 0, M_DROVER_BREACH as i32, 0, 0, M_HERDER_MORTAR as i32]);
    assert_eq!(w.players[0].kits.iter().find(|k| k.kind == U_DROVER).unwrap().sets[0], kit([M_DROVER_BREACH, 0, 0, 0]));
    // équiper : l'arme d'épaule est écrite après la liste des unités
    let s = unit(&mut w, U_HERDER, 0, x, y);
    let id = w.unit_id(s) as i32;
    order(&mut w, O_KIT_APPLY, &[0, 0, 0, 1, id, M_HERDER_FLAK as i32]);
    let n = install_ticks(&w, 0, M_HERDER_FLAK) as u32;
        steps(&mut w, n + 2);
    assert_eq!(at(w.units.cold[s].mods, SLOT_SHOULDER), M_HERDER_FLAK);
    // production : l'atelier paie et installe les trois améliorations du gabarit, épaules comprises
    order(&mut w, O_KIT_ACTIVE, &[h, 1]);
    let b = place_building(&mut w, 0, B_T_WORKSHOP, x + 4, y + 4, 0).expect("pose");
    complete_building(&mut w, b);
    let r = w.building_ref(b) as i32;
    order(&mut w, O_FACTORY_QUEUE, &[r, h, 1]);
    for &(it, n) in udef(U_HERDER).cost {
        factory_put(&mut w.buildings[b], it, n);
    }
    steps(&mut w, 40);
    assert_eq!(w.buildings[b].kit, kit([M_HERDER_RAIL, M_HERDER_DRIVE, 0, M_HERDER_MORTAR]), "équipement payé au début");
    let n = factory_ticks(U_HERDER) + crate::gabarits::ticks(w.buildings[b].kit);
    steps(&mut w, n + 200);
    let out = *units(&w, 0, U_HERDER).iter().find(|&&u| u != s).expect("sorti");
    let mods = w.units.cold[out].mods;
    assert_eq!([at(mods, 0), at(mods, 1), at(mods, 3)], [M_HERDER_RAIL, M_HERDER_DRIVE, M_HERDER_MORTAR]);
    assert_eq!(two_guns(&w, out), ([W_HERDER_RAIL, W_HERDER_MORTAR], 2));
}

// ---------- effets ----------

/// Bouvier : armes, châssis et équipements.
#[test]
fn drover_upgrades_change_its_guns_frame_and_kit() {
    let (mut w, x, y) = game(true);
    let t = dummy(&mut w, U_COLOSSUS, x + 30, y);
    let tid = w.unit_id(t);
    let v = unit_speed(U_DROVER);
    let nude = unit(&mut w, U_DROVER, 0, x - 20, y);
    assert_eq!((two_guns(&w, nude), attack_range(&w, nude, tid)), (([W_DROVER, 0], 1), 22));
    for (m, wv, range) in [(M_DROVER_ROTARY, ([W_DROVER_ROTARY, 0], 1), 18), (M_DROVER_BREACH, ([W_DROVER_BREACH, 0], 1), 26), (M_DROVER_ROCKETS, ([W_DROVER, W_DROVER_ROCKETS], 2), 22)] {
        let s = unit(&mut w, U_DROVER, 0, x - 20, y + 3);
        fit(&mut w, s, m);
        // (les roquettes portent plus loin, mais il s'approche à la portée de ses canons)
        assert_eq!((two_guns(&w, s), attack_range(&w, s, tid)), (wv, range), "{}", MODS[m as usize].key);
    }
    let plate = unit(&mut w, U_DROVER, 0, x - 20, y + 6);
    fit(&mut w, plate, M_DROVER_PLATE);
    assert_eq!((speed(&w, plate), unit_armor(&w, plate, 100)), (v * 90 / 100, 65));
    let servo = unit(&mut w, U_DROVER, 0, x - 20, y + 9);
    fit(&mut w, servo, M_DROVER_SERVO);
    assert_eq!(speed(&w, servo), v * 130 / 100);
    let react = unit(&mut w, U_DROVER, 0, x - 20, y + 12);
    fit(&mut w, react, M_DROVER_REACTIVE);
    for (wi, pct) in [(5, 40), (W_HERDER_ROCKETS, 40), (71, 100)] {
        w.hit_weapon = wi;
        assert_eq!(unit_armor(&w, react, 100), pct, "arme {wi}");
    }
    let shield = unit(&mut w, U_DROVER, 0, x - 20, y + 15);
    fit(&mut w, shield, M_DROVER_SHIELD);
    assert_eq!(unit_shield(&w, shield), (5, 1500));
    let scope = unit(&mut w, U_DROVER, 0, x - 20, y + 18);
    fit(&mut w, scope, M_DROVER_SCOPE);
    assert_eq!((unit_vision(&w, scope), unit_radar(&w, scope), unit_vision(&w, nude)), (40, 40, 28));
    let rep = unit(&mut w, U_DROVER, 0, x - 20, y - 3);
    fit(&mut w, rep, M_DROVER_REPAIR);
    let max = w.max_hp(rep);
    for s in [rep, nude] {
        w.units.hp[s] = max / 2;
    }
    steps(&mut w, 100);
    assert!(w.units.hp[rep] >= max / 2 + max / 100 * 4, "il se répare");
    assert_eq!(w.units.hp[nude], max / 2);
}

/// Gardian : armes, châssis et équipements ; ses nanoréparateurs soignent ses voisins.
#[test]
fn herder_upgrades_change_its_guns_frame_and_kit() {
    let (mut w, x, y) = game(true);
    let t = dummy(&mut w, U_COLOSSUS, x + 30, y);
    let tid = w.unit_id(t);
    let plane = unit(&mut w, U_INTERCEPTOR, 1, x + 20, y + 20);
    let pid = w.unit_id(plane);
    let v = unit_speed(U_HERDER);
    let nude = unit(&mut w, U_HERDER, 0, x - 20, y);
    assert_eq!((two_guns(&w, nude), attack_range(&w, nude, tid)), (([W_HERDER, 0], 1), 28));
    for (m, wv, range) in [(M_HERDER_RAIL, ([W_HERDER_RAIL, 0], 1), 44), (M_HERDER_REVOLVER, ([W_HERDER_REVOLVER, 0], 1), 24), (M_HERDER_FLAME, ([W_HERDER_FLAME, 0], 1), 12), (M_HERDER_MORTAR, ([W_HERDER, W_HERDER_MORTAR], 2), 28)] {
        let s = unit(&mut w, U_HERDER, 0, x - 20, y + 4);
        fit(&mut w, s, m);
        // (le mortier d'épaule tire en chemin : le Gardian s'approche à la portée de ses canons)
        assert_eq!((two_guns(&w, s), attack_range(&w, s, tid)), (wv, range), "{}", MODS[m as usize].key);
    }
    // l'affût d'épaule vise les avions ; sans lui, rien ne les atteint
    let flak = unit(&mut w, U_HERDER, 0, x - 20, y + 8);
    fit(&mut w, flak, M_HERDER_FLAK);
    assert_eq!(attack_range(&w, flak, pid), 30);
    assert!(WEAPONS[W_HERDER as usize].mask & M_AIR == 0);
    let plate = unit(&mut w, U_HERDER, 0, x - 20, y + 12);
    fit(&mut w, plate, M_HERDER_PLATE);
    fit(&mut w, plate, M_HERDER_SHIELD);
    assert_eq!((speed(&w, plate), unit_armor(&w, plate, 100), unit_shield(&w, plate)), (v * 90 / 100, 65, (7, 4000)));
    let drive = unit(&mut w, U_HERDER, 0, x - 20, y + 16);
    fit(&mut w, drive, M_HERDER_DRIVE);
    fit(&mut w, drive, M_HERDER_RADAR);
    assert_eq!((speed(&w, drive), unit_radar(&w, drive), unit_vision(&w, drive)), (v * 135 / 100, 50, 40));
    let react = unit(&mut w, U_HERDER, 0, x - 20, y + 20);
    fit(&mut w, react, M_HERDER_REACTIVE);
    for (wi, pct) in [(5, 40), (W_DROVER_ROCKETS, 40), (71, 100)] {
        w.hit_weapon = wi;
        assert_eq!(unit_armor(&w, react, 100), pct, "arme {wi}");
    }
    // nanoréparateurs : lui et vos unités à moins de 7 cases, pas au-delà
    let (mut w, x, y) = game(true);
    let s = unit(&mut w, U_HERDER, 0, x, y);
    fit(&mut w, s, M_HERDER_NANITES);
    let (near, far) = (unit(&mut w, U_RIDER, 0, x + 5, y), unit(&mut w, U_RIDER, 0, x + 12, y));
    for u in [s, near, far] {
        w.units.hp[u] = 100;
    }
    steps(&mut w, 100);
    assert!(w.units.hp[s] > 100 && w.units.hp[near] > 100);
    assert_eq!(w.units.hp[far], 100);
}

/// Les armes en plus tirent en chemin : les roquettes d'épaule du Gardian touchent une cible hors de portée de ses
/// canons pendant qu'il marche vers elle.
#[test]
fn a_herder_fires_its_shoulder_rockets_on_the_way() {
    let (mut w, x, y) = game(true);
    let t = dummy(&mut w, U_COLOSSUS, x + 33, y);
    let s = unit(&mut w, U_HERDER, 0, x, y);
    fit(&mut w, s, M_HERDER_ROCKETS);
    let id = w.unit_id(t);
    w.units.cold[s].orders = vec![Order::Attack { target: id }];
    let mut first = None;
    for _ in 0..200 {
        w.step(&[]);
        if w.projectiles.iter().any(|p| p.weapon == W_HERDER_ROCKETS) {
            first = Some(dist(w.units.x[s], w.units.y[s], w.units.x[t], w.units.y[t]) / TILE);
            break;
        }
    }
    let d = first.expect("roquettes tirées");
    assert!(d > 29, "tirées de {d} cases, hors de portée des canons");
    assert!(!w.projectiles.iter().any(|p| p.weapon == W_HERDER), "pas encore les canons");
    // puis il s'approche à portée de ses canons
    steps(&mut w, 400);
    assert!(dist(w.units.x[s], w.units.y[s], w.units.x[t], w.units.y[t]) / TILE <= 28);
}
