//! Anciens : les composants du cœur de la Cité, ce qu'elle perd avec chacun, leur réparation, et la visée des bâtiments de ses
//! dalles (composants.rs, legataires/visee.rs, legataires/energie.rs).

use crate::ameliorations::{speed, unit_radar, unit_shield, unit_vision};
use crate::combat::{area_damage, damage_building, damage_unit, kind_target};
use crate::composants::*;
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::batiments::*;
use crate::legataires::visee::{AIM_SLAB, AIM_SLABS};
use crate::legataires::*;
use crate::orders::*;
use crate::world::*;

const CANON_CENTRAL: usize = 0;
const ANTIAERIEN: usize = 1;
const EMETTEUR: usize = 2;
const RADAR: usize = 3;
const MOTEURS: usize = 4;
const SOUTE: usize = 5;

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

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

/// Partie à deux joueurs sans brouillard : le joueur 0 joue les Anciens, sa Cité posée au milieu d'un terrain plat et nu, avec
/// ces bâtiments sur ses dalles, sans bulle ; elle ne tire pas et garde ses drones. Le joueur 1 joue les Industriels.
fn game(slots: &[u8]) -> (World, usize) {
    versus(RACE_INDUS, slots)
}

/// La même partie contre un joueur 1 de cette race.
fn versus(race: u8, slots: &[u8]) -> (World, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, race as i32]);
    w.place_start_buildings();
    w.fog = false;
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c] / TILE, w.units.y[c] / TILE);
    for y in cy - 45..cy + 45 {
        for x in cx - 45..cx + 45 {
            if w.map.inside(x, y) {
                let i = w.map.idx(x, y);
                w.map.height[i] = 150;
                w.map.cliff[i] = 0;
                w.map.deposit[i] = 0;
                w.map.update_pass(x, y);
            }
        }
    }
    w.map.spots.retain(|s| (s.x - cx).abs() > 46 || (s.y - cy).abs() > 46);
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.kind[s] == U_L_COLLECTOR {
            w.units.cold[s].orders.clear();
        }
    }
    set_slots(&mut w, c, slots);
    w.units.hp[c] = w.max_hp(c);
    w.units.cold[c].stance = crate::postures::STANCE_CEASE;
    w.cites[0].drone_hold = true;
    steps(&mut w, 2);
    bare(&mut w, c);
    (w, c)
}

/// Bulle percée, compte vide : rien ne la relève de sitôt.
fn bare(w: &mut World, c: usize) {
    w.units.cold[c].shield = 0;
    w.units.cold[c].shield_down = 1;
    w.players[0].purse[ENERGIE as usize] = 0;
}

fn rich(w: &mut World) {
    w.players[0].purse[MASSE as usize] = 2_000;
    w.players[0].purse[ENERGIE as usize] = 1_000_000;
}

/// Un coup de `dmg` au but sur le composant `k` du cœur.
fn hit(w: &mut World, c: usize, k: usize, dmg: i32) {
    w.hit_part = k as u8 + 1;
    damage_unit(w, c, dmg, 1);
    w.hit_part = 0;
}

/// Le composant `k` du cœur est détruit, la coque reste neuve.
fn wreck(w: &mut World, c: usize, k: usize) {
    w.units.hp[c] = 1_000_000;
    let left = life(w, c, k);
    hit(w, c, k, 2 * left);
    w.units.hp[c] = w.max_hp(c);
    assert!(down(w, c, k), "composant {k}");
}

/// Unités de la sorte `key` au joueur 1, en ligne à (`dx`, `dy`) cases de la Cité.
fn army(w: &mut World, key: &str, n: i32, dx: i32, dy: i32) -> Vec<usize> {
    let (c, kind) = (cite(w), UNITS.iter().position(|d| d.key == key).unwrap() as u16);
    (0..n).map(|i| slot_of(w.spawn_unit(kind, 1, w.units.x[c] + dx * TILE, w.units.y[c] + (dy + i) * TILE))).collect()
}

fn attack(w: &mut World, who: &[usize], target: u32) {
    let mut args = vec![0, target as i32, who.len() as i32];
    args.extend(who.iter().map(|&s| w.unit_id(s) as i32));
    order(w, O_ATTACK, 1, &args);
}

/// Points de vie perdus : la coque, chaque composant du cœur, chaque bâtiment de dalle (tout, s'il est détruit).
fn wounds(w: &World, c: usize) -> (i32, Vec<i32>, Vec<i32>) {
    let parts = (0..6).map(|k| max(w, c, k) - life(w, c, k)).collect();
    let full = udef(U_L_DALLE).hp;
    let slabs = (0..w.cites[0].slots.len()).map(|j| slab_unit(w, c, j).map_or(full, |u| full - w.units.hp[u])).collect();
    (w.max_hp(c) - w.units.hp[c], parts, slabs)
}

/// Un coup sur le cœur se partage entre le composant touché et la coque ; un coup sur l'emprise au sol aussi, et une explosion.
#[test]
fn blows_on_the_heart_are_shared() {
    let (mut w, c) = game(&[]);
    hit(&mut w, c, RADAR, 200);
    assert_eq!(wounds(&w, c), (100, vec![0, 0, 0, 100, 0, 0], vec![]));
    // un tir sur les hangars, au sol sous la Cité
    let dock = dock_of(&w, c).unwrap();
    let t = w.building_ref(dock);
    let (x, y) = (w.units.x[c] + 20 * TILE, w.units.y[c]);
    let (part, ..) = aim(&w, 1, NONE, 4, x, y, t).expect("l'emprise vaut la Cité");
    w.hit_part = part;
    damage_building(&mut w, dock, 200, 1);
    w.hit_part = 0;
    let (hull, parts, _) = wounds(&w, c);
    assert_eq!((hull, parts.iter().sum::<i32>()), (200, 200));
    // coque seule
    let id = w.unit_id(c) as i32;
    order(&mut w, O_PART, 1, &[id, AIM_HULL]);
    w.hit_part = aim(&w, 1, NONE, 4, x, y, t).unwrap().0;
    damage_building(&mut w, dock, 200, 1);
    w.hit_part = 0;
    let (hull, parts, _) = wounds(&w, c);
    assert_eq!((hull, parts.iter().sum::<i32>()), (400, 200));
    // une explosion blesse les composants qu'elle couvre, et la coque autant ; elle atteint la Cité et son emprise, et compte
    // une fois (souffle_tests.rs)
    let (x, y) = place(&w, c, EMETTEUR);
    area_damage(&mut w, x, y, 40, 100, 1, M_SURF, false);
    let (after, hurt, _) = wounds(&w, c);
    let mut want = parts;
    want[EMETTEUR] += 50;
    assert_eq!((after - hull, hurt), (50, want));
}

/// Sans émetteur : plus de bulle, pas de surcharge, et la bulle ne revient qu'après sa réparation, avec le quart de ses points.
#[test]
fn without_its_emitter_the_cite_has_no_bubble() {
    let (mut w, c) = game(&[DEFENSE]);
    w.players[0].researched.0.fill(u64::MAX);
    rich(&mut w);
    let (_, full) = unit_shield(&w, c);
    w.units.cold[c].shield = full;
    w.units.cold[c].shield_down = 0;
    steps(&mut w, 1);
    let id = w.unit_id(c);
    let up = |w: &World| w.shields.iter().any(|s| s.4 == id);
    assert!(up(&w) && full > 0);
    w.units.cold[c].shield = 1;
    wreck(&mut w, c, EMETTEUR);
    steps(&mut w, 1);
    assert!(!up(&w) && w.domes.is_empty() && unit_shield(&w, c) == (0, 0));
    // la surcharge garde son énergie
    let e = w.players[0].purse[ENERGIE as usize];
    order(&mut w, O_CITE, 0, &[CITE_SURGE, 0, 0, 0, 0]);
    assert!(w.units.cold[c].shield == 0 && w.players[0].purse[ENERGIE as usize] > e / 2, "pas de surcharge sans émetteur");
    // réparé : la bulle se recharge, et ne protège qu'au quart de ses points
    let mut waited = 0;
    while down(&w, c, EMETTEUR) {
        steps(&mut w, 20);
        waited += 1;
        assert!(waited < 60, "l'émetteur revient en moins d'une minute");
        assert!(!up(&w));
    }
    assert!(waited > 40, "et pas tout de suite : {waited} s");
    let mut low = 0;
    while !up(&w) {
        low = low.max(w.units.cold[c].shield);
        steps(&mut w, 1);
        waited += 1;
        assert!(waited < 2_000);
    }
    assert!(low > 0 && w.units.cold[c].shield >= full / 4, "{low} puis {}", w.units.cold[c].shield);
}

/// Les autres composants du cœur : canons, radar, moteurs, soute à drones.
#[test]
fn the_heart_loses_what_its_parts_did() {
    let (mut w, c) = game(&[]);
    w.players[0].researched.0.fill(u64::MAX);
    w.units.cold[c].stance = crate::postures::STANCE_FIRE;
    rich(&mut w);
    army(&mut w, "heavy_tank", 1, 14, 0);
    army(&mut w, "bomber", 1, 12, 4);
    steps(&mut w, 6);
    let busy = |w: &World| (kind_target(&w.units.cold[c], 0) != NONE, kind_target(&w.units.cold[c], 1) != NONE);
    assert_eq!(busy(&w), (true, true));
    wreck(&mut w, c, CANON_CENTRAL);
    steps(&mut w, 6);
    assert_eq!(busy(&w), (false, true));
    wreck(&mut w, c, ANTIAERIEN);
    steps(&mut w, 6);
    assert_eq!(busy(&w), (false, false));
    // le radar, pas la vue
    let sight = unit_vision(&w, c);
    assert!(unit_radar(&w, c) > 0);
    wreck(&mut w, c, RADAR);
    assert_eq!((unit_radar(&w, c), unit_vision(&w, c)), (0, sight));
    // moteurs : deux fois moins vite
    w.units.kind[c] = U_CITE_VOL;
    let v = speed(&w, c);
    wreck(&mut w, c, MOTEURS);
    assert_eq!(speed(&w, c), v / 2);
    w.units.kind[c] = U_CITE;
    // drones : ceux du stock restent, plus aucun ne se fabrique
    w.cites[0].drones = 1;
    assert_eq!(munitions::block(&w, 0, c), munitions::BLOCK_NONE);
    wreck(&mut w, c, SOUTE);
    assert_eq!(munitions::block(&w, 0, c), munitions::BLOCK_BROKEN);
    let work = w.cites[0].drone_work;
    steps(&mut w, 45);
    assert_eq!((w.cites[0].drones, w.cites[0].drone_work), (1, work));
}

/// Le cœur a beau tout perdre, la Cité garde son revenu, ses hangars et ses chantiers : le joueur peut se relever.
#[test]
fn a_ruined_heart_still_earns_and_builds() {
    let (mut w, c) = game(&[HANGARS, VIDE]);
    rich(&mut w);
    let (core, rate) = (core_ce(&w, 0), hangar_pct(&w, 0));
    (0..6).for_each(|k| wreck(&mut w, c, k));
    assert_eq!((core_ce(&w, 0), hangar_pct(&w, 0)), (core, rate));
    let dock = dock_of(&w, c).unwrap();
    let r = w.building_ref(dock) as i32;
    let count = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_L_COLLECTOR).count();
    let before = count(&w);
    order(&mut w, O_FACTORY_QUEUE, 0, &[r, U_L_COLLECTOR as i32, 1]);
    order(&mut w, O_CITE, 0, &[CITE_BUILD, 1, SAVOIR as i32, 0, 0]);
    for _ in 0..90 {
        rich(&mut w);
        w.units.cold[c].parts_down = 0x3f;
        steps(&mut w, 20);
    }
    assert_eq!((count(&w), w.cites[0].slots[1]), (before + 1, SAVOIR));
}

/// Un composant du cœur regagne 1 % par seconde, au prix de la coque (1 E pour 5 PV), et rien sans énergie.
#[test]
fn the_cite_repairs_its_heart_with_its_energy() {
    let (mut w, c) = game(&[]);
    wreck(&mut w, c, EMETTEUR);
    wreck(&mut w, c, RADAR);
    // (l'entretien d'un vaisseau amiral prend tout le revenu du cœur)
    let ship = slot_of(w.spawn_unit(U_L_AMIRAL, 0, w.units.x[c] - 40 * TILE, w.units.y[c]));
    w.players[0].purse[ENERGIE as usize] = 0;
    steps(&mut w, 600);
    assert_eq!((life(&w, c, EMETTEUR), life(&w, c, RADAR)), (0, 0), "sans énergie, rien");
    w.units.alive[ship] = false;
    w.cites[0].cursors = [0, 0, 1000, 0];
    let mut secs = 0;
    while down(&w, c, EMETTEUR) {
        rich(&mut w);
        steps(&mut w, 20);
        secs += 1;
        assert!(secs < 100);
        if down(&w, c, EMETTEUR) {
            // (9 + 4 PV par seconde : 3 E)
            assert_eq!(w.cites[0].dem[2], 3);
        }
    }
    assert!((48..=53).contains(&secs), "{secs} s jusqu'à la moitié");
    assert!(!down(&w, c, RADAR));
    while w.cites[0].dem[2] > 0 {
        rich(&mut w);
        steps(&mut w, 20);
        secs += 1;
        assert!(secs < 120);
    }
    assert!(w.units.cold[c].parts.is_empty() && secs > 95, "comme neuf : {secs} s");
    // la coque garde son prix : 20 E par seconde au plus, 100 PV
    w.units.hp[c] -= 1_000;
    rich(&mut w);
    steps(&mut w, 20);
    assert_eq!((w.cites[0].dem[2], w.units.hp[c]), (20, w.max_hp(c) - 900));
}

/// Un composant détruit le reste quand la Cité décolle et se pose.
#[test]
fn a_wrecked_part_stays_wrecked_in_flight() {
    let (mut w, c) = game(&[]);
    w.cites[0].cursors = [1000, 0, 0, 0];
    rich(&mut w);
    wreck(&mut w, c, RADAR);
    let id = w.unit_id(c) as i32;
    order(&mut w, O_DEPLOY, 0, &[1, id]);
    steps(&mut w, LIFT_TICKS as u32 + 2);
    assert_eq!(w.units.kind[c], U_CITE_VOL);
    assert!(down(&w, c, RADAR) && unit_radar(&w, c) == 0);
    assert_eq!(plan_of(&w, c).unwrap().parts.len(), 6);
}

/// Un bâtiment de dalle désigné prend tous les tirs, puis la désignation s'efface et ils retournent au cœur.
#[test]
fn an_army_destroys_the_slab_building_it_is_shown() {
    let (mut w, c) = game(&[DEFENSE, SAVOIR, HANGARS, DEFENSE]);
    let id = w.unit_id(c);
    let tanks = army(&mut w, "heavy_tank", 4, 20, -2);
    order(&mut w, O_PART, 1, &[id as i32, AIM_SLAB + 1]);
    assert_eq!(w.units.cold[c].marks, [(1, (AIM_SLAB + 1) as u8)]);
    attack(&mut w, &tanks, id);
    let mut n = 0;
    while slab_unit(&w, c, 1).is_some() {
        bare(&mut w, c);
        steps(&mut w, 1);
        n += 1;
        assert!(n < 2_000, "le laboratoire tombe");
        if slab_unit(&w, c, 1).is_some() {
            let (_, _, slabs) = wounds(&w, c);
            assert_eq!((slabs[0], slabs[2], slabs[3]), (0, 0, 0), "les autres bâtiments sont épargnés");
        }
    }
    steps(&mut w, 2);
    assert_eq!(w.cites[0].slots[1], VIDE);
    assert!(w.units.cold[c].marks.is_empty(), "désignation accomplie");
    w.units.hp[c] = w.max_hp(c);
    while wounds(&w, c).0 < 1_000 {
        bare(&mut w, c);
        steps(&mut w, 1);
        n += 1;
        assert!(n < 2_400, "l'ordre d'attaque continue sur le cœur");
    }
}

/// Une sorte de bâtiments, puis toutes les armes : le centre, les tourelles et les batteries, jamais les autres bâtiments.
#[test]
fn a_kind_then_every_weapon() {
    let (mut w, c) = game(&[DEFENSE, SAVOIR, HANGARS, DEFENSE, FLAK, REACTEUR]);
    let id = w.unit_id(c) as i32;
    let fall = |w: &mut World, code: i32| {
        order(w, O_PART, 1, &[id, code]);
        assert_eq!(w.units.cold[c].marks.len(), 1);
        for _ in 0..6_000 {
            if w.units.cold[c].marks.is_empty() {
                break;
            }
            bare(w, c);
            w.units.hp[c] = w.max_hp(c);
            steps(w, 1);
        }
        assert!(w.units.cold[c].marks.is_empty(), "{code} : accompli");
        w.cites[0].slots.clone()
    };
    let tanks = army(&mut w, "heavy_tank", 6, 20, -3);
    attack(&mut w, &tanks, id as u32);
    assert_eq!(fall(&mut w, AIM_SLABS + DEFENSE as i32), [VIDE, SAVOIR, HANGARS, VIDE, FLAK, REACTEUR]);
    assert_eq!(fall(&mut w, AIM_ARMS), [VIDE, SAVOIR, HANGARS, VIDE, VIDE, REACTEUR]);
    assert!(down(&w, c, CANON_CENTRAL) && down(&w, c, ANTIAERIEN));
    // ce qui n'existe pas, ou plus, ne se désigne pas
    for code in [AIM_SLAB, AIM_SLAB + 6, AIM_SLABS, AIM_SLABS + FORGE as i32, AIM_SLABS + KINDS as i32 + 1, AIM_ARMS, 250, 1_000] {
        order(&mut w, O_PART, 1, &[id, code]);
        assert!(w.units.cold[c].marks.is_empty(), "{code}");
    }
}

/// Une unité à courte portée envoyée sur la Cité va jusqu'au bâtiment désigné, de l'autre côté.
#[test]
fn an_attacker_walks_to_the_building_it_is_shown() {
    let (mut w, c) = game(&classic(18));
    // (la dalle la plus loin du côté opposé)
    let far = (0..18).max_by_key(|&j| slab_pos(&w, c, j).0).unwrap();
    let t = army(&mut w, "light_tank", 1, -22, 0)[0];
    w.units.hp[t] = 1_000_000;
    let id = w.unit_id(c);
    order(&mut w, O_PART, 1, &[id as i32, AIM_SLAB + far as i32]);
    attack(&mut w, &[t], id);
    let range = crate::units::max_range(U_LIGHT_TANK) * TILE + udef(U_L_DALLE).radius;
    let (x, y) = slab_pos(&w, c, far);
    let gap = |w: &World| dist(w.units.x[t], w.units.y[t], x, y);
    assert!(gap(&w) > range + 10 * TILE);
    for _ in 0..3_000 {
        bare(&mut w, c);
        steps(&mut w, 1);
    }
    assert!(gap(&w) <= range, "{} > {range}", gap(&w));
    assert!(slab_unit(&w, c, far).is_none_or(|u| w.units.hp[u] < udef(U_L_DALLE).hp));
}

/// Tout ce que le joueur a d'armé suit sa désignation : une tourelle au sol, les tourelles de sa propre Cité, l'escadrille de son
/// vaisseau amiral.
#[test]
fn turrets_and_wings_follow_the_designation_too() {
    let (mut w, c) = versus(RACE_LEGAT, &[SAVOIR, HANGARS, SAVOIR, SAVOIR]);
    let id = w.unit_id(c);
    let lab = slab_unit(&w, c, 2).unwrap();
    let (lab, (x, y)) = (w.unit_id(lab), slab_pos(&w, c, 2));
    // tourelle au sol, toute proche : d'elle-même elle prend le plus proche
    w.infinite_grid = true;
    w.players[1].researched.0.fill(u64::MAX);
    let t = (0..8).find_map(|d| crate::buildings::place_building(&mut w, 1, B_HEAVY_TURRET, x / TILE - 4 + d, y / TILE + 12, 0)).expect("pose");
    crate::buildings::complete_building(&mut w, t);
    // la Cité du joueur 1 en vol, deux tourelles sur ses dalles
    let mine = w.unit(w.players[1].commander).unwrap();
    set_slots(&mut w, mine, &[DEFENSE, DEFENSE]);
    w.units.cold[mine].stance = crate::postures::STANCE_CEASE;
    w.units.kind[mine] = U_CITE_VOL;
    (w.units.x[mine], w.units.y[mine]) = (w.units.x[c] + 24 * TILE, w.units.y[c]);
    let ship = slot_of(w.spawn_unit(U_L_AMIRAL, 1, w.units.x[c], w.units.y[c] - 34 * TILE));
    w.units.cold[ship].stance = crate::postures::STANCE_CEASE;
    steps(&mut w, 2);
    w.players[1].purse[ENERGIE as usize] = 1_000_000;
    attack(&mut w, &[mine, ship], id);
    let look = |w: &World| {
        let guns: Vec<u32> = (0..2).map(|j| kind_target(&w.units.cold[slab_unit(w, mine, j).unwrap()], 0)).collect();
        (w.buildings[t].target, guns, w.units.cold[ship].hangar[2].wrapping_sub(1))
    };
    let run = |w: &mut World| for _ in 0..30 {
        bare(w, c);
        for j in 0..4 {
            let u = slab_unit(w, c, j).unwrap();
            w.units.hp[u] = udef(U_L_DALLE).hp;
        }
        steps(w, 1);
    };
    run(&mut w);
    let (ground, guns, wing) = look(&w);
    assert!(ground != NONE && ground != lab, "sans désignation, pas ce laboratoire");
    assert_eq!((guns, wing), (vec![id, id], id));
    order(&mut w, O_PART, 1, &[id as i32, AIM_SLAB + 2]);
    run(&mut w);
    assert_eq!(look(&w), (lab, vec![lab, lab], lab));
}

/// Un bâtiment désigné hors de portée n'empêche pas une unité sans ordre de tirer sur ce qu'elle atteint.
#[test]
fn a_designation_out_of_reach_holds_nobody_back() {
    let (mut w, c) = game(&classic(18));
    let far = (0..18).max_by_key(|&j| slab_pos(&w, c, j).0).unwrap();
    let t = army(&mut w, "light_tank", 1, -22, 0)[0];
    w.units.hp[t] = 1_000_000;
    let shown = slab_unit(&w, c, far).unwrap();
    let (id, shown) = (w.unit_id(c) as i32, w.unit_id(shown));
    order(&mut w, O_PART, 1, &[id, AIM_SLAB + far as i32]);
    for _ in 0..60 {
        bare(&mut w, c);
        steps(&mut w, 1);
    }
    let target = kind_target(&w.units.cold[t], 0);
    assert!(target != NONE && target != shown);
    let (hull, parts, slabs) = wounds(&w, c);
    assert!(hull + parts.iter().sum::<i32>() + slabs.iter().sum::<i32>() > 0 && slabs[far] == 0);
}

/// Un ordre d'attaque sur un bâtiment de dalle passe avant la désignation ; une unité sans ordre suit la désignation, à sa portée.
#[test]
fn a_direct_order_comes_first() {
    let (mut w, c) = game(&[DEFENSE, SAVOIR, HANGARS]);
    let id = w.unit_id(c) as i32;
    order(&mut w, O_PART, 1, &[id, RADAR as i32]);
    let u = slab_unit(&w, c, 1).unwrap();
    let tanks = army(&mut w, "heavy_tank", 2, 20, 0);
    let target = w.unit_id(u);
    attack(&mut w, &tanks, target);
    for _ in 0..120 {
        bare(&mut w, c);
        steps(&mut w, 1);
    }
    let (hull, parts, slabs) = wounds(&w, c);
    assert!(slabs[1] > 0 && hull == 0 && parts.iter().all(|&l| l == 0), "{hull} {parts:?} {slabs:?}");
    // sans ordre : elles tirent sur ce qui est désigné, pas sur le plus proche
    for &t in &tanks {
        w.units.cold[t].orders.clear();
        crate::combat::drop_targets(&mut w.units.cold[t]);
    }
    // (les obus déjà en vol vers le laboratoire arrivent)
    steps(&mut w, 40);
    let mut slabs = wounds(&w, c).2;
    let mut n = 0;
    while !w.units.cold[c].marks.is_empty() {
        bare(&mut w, c);
        steps(&mut w, 1);
        n += 1;
        assert!(n < 400, "le radar tombe");
        // plus un obus sur les dalles : à chaque tick, leurs pertes ne font que baisser (le lien de la Cité les répare)
        let now = wounds(&w, c).2;
        assert!(now.iter().zip(&slabs).all(|(a, b)| a <= b), "tick {n} : {slabs:?} puis {now:?}");
        slabs = now;
    }
    let (_, parts, _) = wounds(&w, c);
    assert!(parts.iter().enumerate().all(|(k, &l)| (k == RADAR) == (l > 0)), "{parts:?}");
}

/// Un bâtiment désigné que son joueur démolit : la désignation s'efface.
#[test]
fn razing_a_building_ends_its_designation() {
    let (mut w, c) = game(&[DEFENSE, SAVOIR]);
    let id = w.unit_id(c) as i32;
    order(&mut w, O_PART, 1, &[id, AIM_SLAB + 1]);
    assert_eq!(w.units.cold[c].marks.len(), 1);
    order(&mut w, O_CITE, 0, &[CITE_RAZE, 1, 0, 0, 0]);
    steps(&mut w, 2);
    assert!(w.units.cold[c].marks.is_empty());
}
