//! Tests : portails (murs que franchit l'équipe de leur joueur, jamais l'ennemi ; ouverture des battants ; pose
//! par-dessus un pan de mur), améliorations des murs et des portails sur place (mur → blindé → réactif, toute une
//! ligne d'un coup), renvoi des tirs directs par le mur réactif, et coût nul de tout cela pour une équipe sans portail.

use crate::buildings::{can_place, clear_for_replace, complete_building, gate_lets, place_building, upgrade_spec, DIR_REPLACE, GATE_HOLD, GATE_OPEN_TICKS};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_UPGRADE, O_UPGRADE_ALL};
use crate::world::*;

/// Deux joueurs : le 0 (équipe 0) et le 1 (équipe 1, ou 0 si `allies`), toutes les recherches, zone plate.
fn world(allies: bool) -> World {
    let t1 = if allies { 0 } else { 1 };
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, t1, 0, 100, 100]);
    for pl in w.players.iter_mut() {
        pl.researched = Techs([u64::MAX; TECH_WORDS]);
    }
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 58 && s.x <= 160 && s.y >= 58 && s.y <= 160));
    for y in 60..160 {
        for x in 60..160 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.nav = crate::flow::Nav::new(&w.map);
    w
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn unit(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap_or_else(|| panic!("unité {key}")) as u16
}

fn order(w: &mut World, cmd: i32, player: i32, args: &[i32]) {
    let mut o = vec![0, cmd, player];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Enceinte carrée de murs du joueur 0, de (100, 100) à (120, 120), avec un portail au milieu du côté nord
/// (110, 100) ; renvoie le portail.
fn enclosure(w: &mut World) -> usize {
    let mut gate = 0;
    for k in 100..=120 {
        for (x, y) in [(k, 100), (k, 120), (100, k), (120, k)] {
            if w.map.occ[w.map.idx(x, y)] != 0 {
                continue;
            }
            if (x, y) == (110, 100) {
                gate = put(w, 0, B_WALL_GATE, x, y);
            } else {
                put(w, 0, B_WALL, x, y);
            }
        }
    }
    gate
}

fn go(w: &mut World, id: u32, tx: i32, ty: i32) {
    let s = slot_of(id);
    let (x, y) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
}

fn tile_of(w: &World, id: u32) -> (i32, i32) {
    let s = w.unit(id).expect("unité en vie");
    (w.units.x[s] / TILE, w.units.y[s] / TILE)
}

fn inside(t: (i32, i32)) -> bool {
    t.0 > 100 && t.0 < 120 && t.1 > 100 && t.1 < 120
}

/// Une sonde (terrestre) et un drone ingénieur (glisseur) du joueur 0 sortent de leur enceinte par le portail et
/// y rentrent ; une sonde de l'ennemi, envoyée dedans pendant que le portail est ouvert pour une sonde du
/// joueur 0 garée devant, reste dehors.
#[test]
fn a_gate_lets_its_team_through_and_never_the_enemy() {
    let mut w = world(false);
    let gate = enclosure(&mut w);
    w.step(&[]);
    let probe = w.spawn_unit(unit("sonde"), 0, 110 * TILE, 115 * TILE);
    let eng = w.spawn_unit(unit("eng1"), 0, 105 * TILE, 115 * TILE);
    go(&mut w, probe, 110, 80);
    go(&mut w, eng, 104, 85);
    let mut out = (false, false);
    for _ in 0..1200 {
        w.step(&[]);
        out.0 |= tile_of(&w, probe).1 < 90;
        out.1 |= tile_of(&w, eng).1 < 90;
        if out.0 && out.1 {
            break;
        }
    }
    assert!(out.0, "la sonde est sortie par le portail : {:?}", tile_of(&w, probe));
    assert!(out.1, "le drone ingénieur (glisseur) est sorti par le portail : {:?}", tile_of(&w, eng));
    // retour à l'intérieur
    go(&mut w, probe, 112, 112);
    for _ in 0..1200 {
        w.step(&[]);
        if inside(tile_of(&w, probe)) && w.unit(probe).is_some_and(|s| w.units.cold[s].orders.is_empty()) {
            break;
        }
    }
    assert!(inside(tile_of(&w, probe)), "la sonde est rentrée : {:?}", tile_of(&w, probe));
    // un garde du joueur 0 devant le portail le tient ouvert ; l'ennemi essaie d'entrer
    let guard = w.spawn_unit(unit("sonde"), 0, 110 * TILE + TILE / 2, 98 * TILE);
    let foe = w.spawn_unit(unit("sonde"), 1, 113 * TILE, 95 * TILE);
    go(&mut w, foe, 110, 110);
    let mut open_ticks = 0;
    for _ in 0..1500 {
        w.step(&[]);
        if w.buildings[gate].phase == GATE_OPEN_TICKS {
            open_ticks += 1;
        }
        assert!(!inside(tile_of(&w, foe)), "l'ennemi est entré : {:?}", tile_of(&w, foe));
        assert!(tile_of(&w, foe) != (110, 100), "l'ennemi est sur le portail");
    }
    assert!(w.unit(guard).is_some());
    assert!(open_ticks > 1000, "le portail est resté ouvert devant le garde : {open_ticks} ticks");
}

/// Le portail s'ouvre devant une unité de son équipe (allié compris), pas devant un ennemi, et se referme
/// GATE_HOLD ticks après son départ ; le mot auxiliaire de l'image porte l'ouverture.
#[test]
fn a_gate_opens_for_its_team_and_closes_after() {
    let mut w = world(true);
    let gate = put(&mut w, 0, B_WALL_GATE, 110, 100);
    put(&mut w, 0, B_WALL, 109, 100);
    put(&mut w, 0, B_WALL, 111, 100);
    for _ in 0..30 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[gate].phase, 0);
    // un allié (autre joueur, même équipe) l'ouvre aussi
    let ally = w.spawn_unit(unit("sonde"), 1, 110 * TILE + TILE / 2, 102 * TILE);
    for _ in 0..12 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[gate].phase, GATE_OPEN_TICKS, "ouvert devant un allié");
    assert!(w.buildings[gate].working);
    let frame = crate::render::render(&w, 100, 90, 120, 110, 2, 0, false);
    let r = w.building_ref(gate) as i32;
    let at = (0..frame.len() - 8).find(|&i| frame[i] == r && frame[i + 1] & 0xff == B_WALL_GATE as i32 && frame[i + 2] == 110 | 100 << 16).expect("portail dans l'image");
    let gw = &frame[at..at + crate::render::BUILDING_WORDS];
    assert_eq!(gw[5], GATE_OPEN_TICKS as i32, "ouverture dans le mot auxiliaire");
    assert!((gw[1] >> 20) & 1 != 0, "drapeau « en marche » : il s'ouvre");
    // l'allié s'en va : le portail se referme
    let s = slot_of(ally);
    w.units.alive[s] = false;
    w.dead_units.push(s as u32);
    for _ in 0..(GATE_HOLD as u32 + GATE_OPEN_TICKS as u32 + 4) {
        w.step(&[]);
    }
    assert_eq!(w.buildings[gate].phase, 0, "refermé");
    // un ennemi ne l'ouvre pas (monde à deux équipes)
    let mut w = world(false);
    let gate = put(&mut w, 0, B_WALL_GATE, 110, 100);
    w.spawn_unit(unit("sonde"), 1, 110 * TILE + TILE / 2, 102 * TILE);
    for _ in 0..30 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[gate].phase, 0, "fermé devant l'ennemi");
}

/// Un portail se pose par-dessus un pan de son mur (pose avec remplacement) : le mur est démonté et remboursé.
/// Ni un mur ni un autre bâtiment ne remplacent un mur, ni un portail le mur d'un autre joueur.
#[test]
fn a_gate_replaces_a_wall_segment() {
    let mut w = world(true);
    put(&mut w, 0, B_WALL, 110, 100);
    let theirs = put(&mut w, 1, B_WALL, 112, 100);
    assert!(!can_place(&w, 0, B_WALL_GATE, 110, 100, 0), "sans remplacement : refusé");
    assert!(can_place(&w, 0, B_WALL_GATE, 110, 100, DIR_REPLACE), "portail sur un pan de son mur");
    assert!(!can_place(&w, 0, B_WALL, 110, 100, DIR_REPLACE), "un mur ne remplace pas un mur");
    assert!(!can_place(&w, 0, B_PYLON, 110, 100, DIR_REPLACE), "un relais ne remplace pas un mur");
    assert!(!can_place(&w, 0, B_WALL_GATE, 112, 100, DIR_REPLACE), "pas le mur d'un autre joueur");
    w.set_stock(0, IRON_PLATE, 0);
    assert!(clear_for_replace(&mut w, 0, B_WALL_GATE, 110, 100, DIR_REPLACE).is_none());
    assert_eq!(w.map.occ[w.map.idx(110, 100)], 0, "le pan de mur est démonté");
    assert_eq!(w.stock(0, IRON_PLATE), 3, "son coût est rendu");
    let g = place_building(&mut w, 0, B_WALL_GATE, 110, 100, DIR_REPLACE).expect("chantier du portail");
    assert!(w.buildings[theirs].alive);
    complete_building(&mut w, g);
    assert!(gate_lets(&w, 110, 100, 0));
}

/// Mur → mur blindé → mur réactif, portail → portail blindé → portail réactif : amélioration sur place, payée
/// dans les dépôts, points de vie à la même proportion ; le portail amélioré laisse toujours passer son équipe.
#[test]
fn walls_and_gates_upgrade_in_place() {
    let mut w = world(false);
    put(&mut w, 0, B_DEPOT, 106, 104);
    let wall = put(&mut w, 0, B_WALL, 110, 100);
    let gate = put(&mut w, 0, B_WALL_GATE, 111, 100);
    w.buildings[wall].hp = bdef(B_WALL).hp / 2;
    for (b, chain) in [(wall, [B_WALL, B_ARMORED_WALL, B_REACTIVE_WALL]), (gate, [B_WALL_GATE, B_ARMORED_GATE, B_REACTIVE_GATE])] {
        for k in 1..3 {
            let (cost, tech, ticks) = upgrade_spec(&w.buildings[b]).expect("amélioration possible");
            // coût : différence des prix des deux modèles (KIND_UPGRADES)
            let (i, _, _) = kind_upgrade(chain[k - 1]).expect("modèle suivant");
            assert_eq!((cost, tech), (kind_upgrade_cost(i), bdef(chain[k]).tech));
            for &(it, n) in cost {
                w.set_stock(0, it, n as i32);
            }
            let r = w.building_ref(b) as i32;
            order(&mut w, O_UPGRADE, 0, &[r]);
            assert!(w.buildings[b].upgrade > 0, "{} : amélioration lancée", bdef(chain[k - 1]).key);
            for &(it, _) in cost {
                assert_eq!(w.stock(0, it), 0, "payé");
            }
            for _ in 0..ticks + 2 {
                w.step(&[]);
            }
            assert_eq!(w.buildings[b].kind, chain[k]);
            assert_eq!(w.buildings[b].upgrade, 0);
        }
        assert!(upgrade_spec(&w.buildings[b]).is_none(), "fin de l'arbre");
    }
    assert_eq!(w.buildings[wall].hp, bdef(B_REACTIVE_WALL).hp / 2, "même proportion de points de vie");
    assert_eq!(w.buildings[wall].wake, u32::MAX, "le mur se rendort");
    assert!(gate_lets(&w, 111, 100, 0) && !gate_lets(&w, 111, 100, 1));
    assert!(w.nav.gates.iter().any(|g| g.tile == w.map.idx(111, 100) as u32 && g.team == 1));
}

/// Toute une ligne de murs sélectionnée s'améliore d'un coup (O_UPGRADE_ALL) : chacun payé à son tour, tant que
/// les dépôts suffisent ; un mur déjà en amélioration n'est pas annulé.
#[test]
fn a_whole_wall_line_upgrades_at_once() {
    let mut w = world(false);
    // dépôt à portée des murs (paiement de l'amélioration)
    put(&mut w, 0, B_DEPOT, 106, 104);
    let line: Vec<usize> = (0..6).map(|k| put(&mut w, 0, B_WALL, 104 + k, 100)).collect();
    let steel = bdef(B_ARMORED_WALL).cost[0];
    assert_eq!(steel.0, STEEL);
    // le premier est déjà lancé
    w.set_stock(0, STEEL, steel.1 as i32);
    let r0 = w.building_ref(line[0]) as i32;
    order(&mut w, O_UPGRADE, 0, &[r0]);
    assert!(w.buildings[line[0]].upgrade > 0);
    // de quoi en payer trois de plus
    w.set_stock(0, STEEL, 3 * steel.1 as i32);
    let mut args = vec![line.len() as i32];
    args.extend(line.iter().map(|&b| w.building_ref(b) as i32));
    order(&mut w, O_UPGRADE_ALL, 0, &args);
    let started: Vec<bool> = line.iter().map(|&b| w.buildings[b].upgrade > 0).collect();
    assert_eq!(started, vec![true, true, true, true, false, false], "le premier continue, trois de plus, faute d'acier pour les autres");
    assert_eq!(w.stock(0, STEEL), 0);
    // l'ordre d'un autre joueur ne fait rien
    w.set_stock(1, STEEL, 100);
    order(&mut w, O_UPGRADE_ALL, 1, &args);
    assert!(w.buildings[line[5]].upgrade == 0);
    for _ in 0..80 {
        w.step(&[]);
    }
    let kinds: Vec<u16> = line.iter().map(|&b| w.buildings[b].kind).collect();
    assert_eq!(kinds, vec![B_ARMORED_WALL, B_ARMORED_WALL, B_ARMORED_WALL, B_ARMORED_WALL, B_WALL, B_WALL]);
}

/// Mur réactif : un quart des dégâts d'un tir direct revient au tireur ; le mur blindé ne renvoie rien, et un
/// obus d'artillerie (tir en cloche) n'est pas renvoyé.
#[test]
fn a_reactive_wall_returns_a_quarter_of_direct_fire() {
    let hit = |wall: u16, shooter: &str| -> (i32, i32) {
        let mut w = world(false);
        let b = put(&mut w, 0, wall, 110, 100);
        let id = w.spawn_unit(unit(shooter), 1, 110 * TILE + TILE / 2, 112 * TILE);
        let r = w.building_ref(b);
        w.units.cold[slot_of(id)].orders.push(Order::Attack { target: r });
        for _ in 0..400 {
            w.step(&[]);
        }
        let s = w.unit(id).expect("tireur en vie");
        (bdef(wall).hp - w.buildings[b].hp, udef(w.units.kind[s]).hp - w.units.hp[s])
    };
    let (taken, back) = hit(B_REACTIVE_WALL, "light_tank");
    assert!(taken > 200, "le char a tiré : {taken}");
    assert!((back - taken * REFLECT_PCT / 100).abs() <= taken / 20, "renvoi d'un quart : {back} pour {taken}");
    let (taken, back) = hit(B_REACTIVE_GATE, "light_tank");
    assert!(taken > 200 && back > 0, "le portail réactif renvoie aussi : {back} pour {taken}");
    let (taken, back) = hit(B_ARMORED_WALL, "light_tank");
    assert!(taken > 200 && back == 0, "le mur blindé ne renvoie rien : {back}");
    let (taken, back) = hit(B_REACTIVE_WALL, "artillery");
    assert!(taken > 0 && back == 0, "obus : pas de renvoi ({back} pour {taken})");
}

/// Une équipe sans portail garde des buts sans équipe (même clé qu'avant les portails, partagés) ; à son premier
/// portail, ses unités terrestres en reprennent un à son nom. Après une sauvegarde, le portail reste franchissable.
#[test]
fn goals_carry_the_team_once_it_has_gates() {
    let mut w = world(false);
    let a = w.spawn_unit(unit("sonde"), 0, 90 * TILE, 90 * TILE);
    let b = w.spawn_unit(unit("sonde"), 1, 92 * TILE, 90 * TILE);
    go(&mut w, a, 140, 140);
    go(&mut w, b, 140, 140);
    w.step(&[]);
    let key = |w: &World, id: u32| w.units.cold[slot_of(id)].goal;
    assert_ne!(key(&w, a), 0);
    assert_eq!(key(&w, a), key(&w, b), "deux équipes sans portail partagent le but");
    assert_eq!(crate::flow::key_team(key(&w, a)), 0);
    put(&mut w, 0, B_WALL_GATE, 70, 140);
    w.step(&[]);
    w.step(&[]);
    assert_eq!(crate::flow::key_team(key(&w, a)), 1, "but à l'équipe 0 (+ 1)");
    assert_eq!(crate::flow::key_team(key(&w, b)), 0, "l'autre équipe n'a pas de portail");
    // sauvegarde et reprise : le portail est de nouveau relié au graphe des régions
    let bytes = crate::save::snapshot(&w);
    let mut w2 = crate::save::restore(&bytes).expect("reprise");
    assert_eq!(w2.nav.gates.len(), 1);
    assert_eq!(w2.hash(), w.hash());
    for _ in 0..50 {
        w.step(&[]);
        w2.step(&[]);
    }
    assert_eq!(w2.hash(), w.hash());
}

/// Le champ de flux d'une unité de l'équipe passe par le portail (au lieu d'un long détour) ; celui d'un ennemi
/// fait le détour par le bout du mur.
#[test]
fn flow_fields_route_the_team_through_its_gate() {
    let mut w = world(false);
    // mur vertical x = 110, y = 62..158, portail en (110, 100) ; passage libre au-delà de y = 158
    for y in 62..158 {
        if y == 100 {
            put(&mut w, 0, B_WALL_GATE, 110, y);
        } else {
            put(&mut w, 0, B_WALL, 110, y);
        }
    }
    w.step(&[]);
    let mine = w.spawn_unit(unit("sonde"), 0, 100 * TILE, 100 * TILE);
    let foe = w.spawn_unit(unit("sonde"), 1, 100 * TILE, 104 * TILE);
    go(&mut w, mine, 120, 100);
    go(&mut w, foe, 120, 104);
    let mut t_mine = 0;
    let (mut mine_max_y, mut foe_max_y) = (0, 0);
    for t in 0..600 {
        w.step(&[]);
        if t_mine == 0 && tile_of(&w, mine).0 > 115 {
            t_mine = t;
        }
        mine_max_y = mine_max_y.max(tile_of(&w, mine).1);
        let ft = tile_of(&w, foe);
        foe_max_y = foe_max_y.max(ft.1);
        assert!(ft != (110, 100), "l'ennemi est sur le portail");
        // de l'autre côté du mur, l'ennemi n'y est arrivé que par le bout (y >= 158)
        assert!(ft.0 <= 110 || foe_max_y >= 158, "l'ennemi a traversé le mur : {ft:?}");
    }
    assert!(t_mine > 0 && t_mine < 250, "par le portail en {t_mine} ticks");
    assert!(mine_max_y < 110, "tout droit par le portail, sans détour : y max {mine_max_y}");
    assert!(foe_max_y >= 158, "l'ennemi fait le détour par le bout du mur : y max {foe_max_y}");
}

/// Ordre de déplacement groupé comme le client le donne au clic droit (`move` de packages/shared/src/orders.ts) :
/// chaque unité garde son écart au centre du groupe autour du but.
fn group_move(w: &mut World, ids: &[u32], gx: i32, gy: i32) {
    let n = ids.len() as i32;
    let (cx, cy) = ids.iter().fold((0, 0), |(a, b), &id| {
        let s = slot_of(id);
        (a + w.units.x[s], b + w.units.y[s])
    });
    let (cx, cy) = (cx / n, cy / n);
    let mut args = vec![0, gx, gy, n];
    for &id in ids {
        let s = slot_of(id);
        args.extend_from_slice(&[id as i32, gx + w.units.x[s] - cx, gy + w.units.y[s] - cy]);
    }
    order(w, crate::orders::O_MOVE, 0, &args);
}

/// Ticks qu'il faut à tout le groupe pour vérifier `done` (au plus `max`).
fn ticks_until(w: &mut World, ids: &[u32], max: u32, done: impl Fn((i32, i32)) -> bool) -> u32 {
    for t in 0..max {
        if ids.iter().all(|&id| done(tile_of(w, id))) {
            return t;
        }
        w.step(&[]);
    }
    max
}

/// Formation orientée (clic droit glissé : `moveFormation`), face au nord (angle 16 bits).
fn formation_move(w: &mut World, ids: &[u32], gx: i32, gy: i32, angle: i32) {
    let mut args = vec![4 | 8, gx, gy, angle, ids.len() as i32];
    for &id in ids {
        args.extend_from_slice(&[id as i32, gx, gy]);
    }
    order(w, crate::orders::O_MOVE, 0, &args);
}

/// Un groupe de 16 unités sort de son enceinte par le portail puis y rentre, par un clic droit (chacun garde son
/// écart au centre du groupe), en formation orientée (clic droit glissé), et vers un but tout proche de l'autre côté
/// du mur. Avant : les unités dont la place était derrière le mur y allaient tout droit, butaient dessus et s'arrêtaient
/// là (« arrivées »), et celles d'une formation lisaient le champ à côté du portail ; la moitié du groupe ne passait
/// jamais. Maintenant, chaque trajet prend moins de 20 s (400 ticks).
#[test]
fn a_group_crosses_its_gate_both_ways() {
    for key in ["light_tank", "assault_walker", "hover_tank"] {
        for mode in 0..3 {
            let mut w = world(false);
            enclosure(&mut w);
            w.step(&[]);
            let mut ids = Vec::new();
            for k in 0..16 {
                let (x, y) = (106 + (k % 4) * 2, 108 + (k / 4) * 2);
                ids.push(w.spawn_unit(unit(key), 0, x * TILE + TILE / 2, y * TILE + TILE / 2));
            }
            let mv = |w: &mut World, ids: &[u32], gx: i32, gy: i32, north: bool| match mode {
                1 => formation_move(w, ids, gx, gy, if north { 49152 } else { 16384 }),
                _ => group_move(w, ids, gx, gy),
            };
            let far = if mode == 2 { 95 } else { 85 };
            mv(&mut w, &ids, 110 * TILE, far * TILE, true);
            let out = ticks_until(&mut w, &ids, 400, |t| t.1 < 100);
            let left: Vec<_> = ids.iter().map(|&id| tile_of(&w, id)).filter(|t| t.1 >= 100).collect();
            assert!(out < 400, "{key}, mode {mode} : sortie en {out} ticks, restés dedans {left:?}");
            ticks_until(&mut w, &ids, 200, |_| false);
            mv(&mut w, &ids, 110 * TILE, 106 * TILE, false);
            let back = ticks_until(&mut w, &ids, 400, inside);
            let left: Vec<_> = ids.iter().map(|&id| tile_of(&w, id)).filter(|t| !inside(*t)).collect();
            assert!(back < 400, "{key}, mode {mode} : retour en {back} ticks, restés dehors {left:?}");
        }
    }
}
