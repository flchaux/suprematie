//! Tests de la campagne (campagne.rs) : cartes, mise en place, règles de chaque mission, sauvegarde, report d'unités.

use crate::campagne::*;
use crate::data::*;
use crate::fixed::TILE;
use crate::units::pass_mask;
use crate::world::*;

const SEC: u32 = 20;

fn params(m: i32) -> Vec<i32> {
    let (us, them) = if m >= INDUS_FIRST as i32 { (RACE_INDUS, RACE_TRANSH) } else { (RACE_TRANSH, RACE_INDUS) };
    vec![7, 512, m << 16, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, us as i32, them as i32, 0, 1]
}

pub fn mission(m: i32) -> World {
    let mut w = World::new(&params(m));
    w.place_start_buildings();
    w
}

pub fn secs(w: &mut World, n: u32) {
    for _ in 0..n * SEC {
        w.step(&[]);
    }
}

pub fn units(w: &World, owner: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == owner && w.units.kind[s] == kind).collect()
}

pub fn ark(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

/// Déplace une unité d'un coup (cases), sans ordre.
pub fn jump(w: &mut World, s: usize, x: i32, y: i32) {
    crate::units::clear_orders(w, s);
    (w.units.x[s], w.units.y[s]) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
    (w.units.px[s], w.units.py[s]) = (w.units.x[s], w.units.y[s]);
}

/// Retire les Industriels : le test ne porte que sur la règle.
pub fn no_foes(w: &mut World) {
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == ENEMY {
            crate::transhumants::vanish(w, s);
        }
    }
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && w.buildings[b].owner == ENEMY && w.buildings[b].kind != B_DEPOT {
            crate::buildings::remove_building(w, b, false);
        }
    }
}

fn fold(w: &mut World) {
    let a = ark(w);
    if crate::ancrage::state(w, a) == crate::ancrage::ST_ANCHORED {
        crate::ancrage::lift_now(w, a);
    }
    let a = ark(w);
    assert_eq!(crate::ancrage::state(w, a), crate::ancrage::ST_FREE);
}

#[test]
fn an_ordinary_game_has_no_mission() {
    let w = World::new(&params(0));
    assert_eq!(w.campaign.mission, 0);
    assert!(info(&w).is_empty());
    assert_eq!(id_of(&params(MISSIONS as i32 + 1)), 0, "mission inconnue");
    assert_eq!(UNITS[U_FRIGATE as usize].key, "frigate");
}

#[test]
fn every_mission_starts_and_runs() {
    for m in 1..=MISSIONS as i32 {
        let mut w = mission(m);
        assert_eq!(w.campaign.mission as i32, m);
        assert_eq!(w.units.kind[ark(&w)], crate::races::commander_kind(w.players[0].race));
        assert!(w.players[1].commander == NONE, "mission {m} : pas de commandant ennemi");
        assert!(!w.campaign.goals.is_empty() && !w.campaign.marks.is_empty(), "mission {m}");
        // chacun est posé là où il peut se tenir
        for s in 0..w.units.alive.len() {
            let d = udef(w.units.kind[s]);
            if w.units.alive[s] && w.units.cold[s].carried_by == NONE && !matches!(w.units.kind[s], U_ARK | U_T_CART) {
                let (x, y) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
                assert!(w.map.passable(x, y, pass_mask(d.layer)), "mission {m} : {} en ({x}, {y})", d.key);
            }
        }
        for (k, r) in w.campaign.refs.iter().enumerate() {
            assert!(w.unit(*r).is_some() || w.building(*r).is_some(), "mission {m} : référence {k} perdue");
        }
        // des gisements près du départ
        let (sx, sy) = w.map.starts[0];
        assert!(w.map.spots.iter().filter(|s| (s.x - sx).abs() < 20 && (s.y - sy).abs() < 20).count() >= 7, "mission {m}");
        secs(&mut w, 60);
        assert_eq!((w.campaign.state, w.winner), (RUNNING, -1), "mission {m} : en cours au bout d'une minute");
    }
}

#[test]
fn a_mission_survives_a_save() {
    for m in 1..=MISSIONS as i32 {
        let mut a = mission(m);
        secs(&mut a, 35);
        let mut b = crate::save::restore(&crate::save::snapshot(&a)).unwrap();
        assert_eq!(info(&a), info(&b), "mission {m}");
        for k in 0..400 {
            assert_eq!(a.step(&[]), b.step(&[]), "mission {m}, tick {k}");
        }
    }
}

#[test]
fn losing_the_commander_loses_the_mission() {
    for m in 1..=MISSIONS as i32 {
        let mut w = mission(m);
        let kind = w.units.kind[ark(&w)];
        for a in units(&w, 0, kind) {
            w.units.hp[a] = 0;
            w.dead_units.push(a as u32);
        }
        secs(&mut w, 2);
        assert_eq!((w.campaign.state, w.winner), (LOST, 1), "mission {m}");
    }
}

#[test]
fn first_camp_is_won_by_stones_modules_and_research() {
    let mut w = mission(1);
    no_foes(&mut w);
    let a = ark(&w);
    crate::ancrage::order(&mut w, a, true);
    secs(&mut w, 30);
    assert!(w.campaign.goals[0].done, "Arche déployée");
    let t = units(&w, 0, U_TRACKER)[0];
    let gift = w.players[0].purse[RELEVES as usize];
    for k in 0..4 {
        let (x, y) = (w.campaign.marks[k].x, w.campaign.marks[k].y);
        jump(&mut w, t, x, y);
        secs(&mut w, 3);
        assert_eq!(w.campaign.marks[k].state, 1, "borne en cours de lecture");
        secs(&mut w, 4);
        assert_eq!(w.campaign.marks[k].state, 2);
    }
    assert!(w.players[0].purse[RELEVES as usize] >= gift + 32);
    assert!(w.campaign.goals[2].done);
    w.players[0].set_tech(T_T_MIXED_ORE);
    let d = crate::ancrage::dock_of(&w, ark(&w)).unwrap();
    let (x, y) = (w.buildings[d].x, w.buildings[d].y);
    let mut n = 0;
    for (dx, dy) in [(4, 0), (4, 2), (-2, 0), (-2, 2), (0, -2), (2, -2), (0, 4), (2, 4)] {
        if n < 4 {
            if let Some(b) = crate::buildings::place_building(&mut w, 0, B_T_HOLD, x + dx, y + dy, 0) {
                crate::buildings::complete_building(&mut w, b);
                n += 1;
            }
        }
    }
    secs(&mut w, 2);
    assert_eq!((w.campaign.state, w.winner), (WON, 0));
}

/// Une case d'écart relie encore un module au camp (portée de liaison) ; deux cases, non.
#[test]
fn a_module_one_tile_away_counts_as_linked() {
    let mut w = mission(1);
    no_foes(&mut w);
    let a = ark(&w);
    crate::ancrage::order(&mut w, a, true);
    secs(&mut w, 30);
    let d = crate::ancrage::dock_of(&w, ark(&w)).unwrap();
    let (x, y) = (w.buildings[d].x, w.buildings[d].y);
    let mut put = |dx: i32, dy: i32| {
        let b = crate::buildings::place_building(&mut w, 0, B_T_HOLD, x + dx, y + dy, 0).unwrap();
        crate::buildings::complete_building(&mut w, b);
        secs(&mut w, 2);
        w.campaign.goals[1].have
    };
    assert_eq!(put(5, 0), 1, "à une case de l'Arche");
    assert_eq!(put(8, 0), 2, "à une case du module précédent");
    assert_eq!(put(-4, 0), 2, "à deux cases de l'Arche");
    assert_eq!(put(0, 4), 3, "collé");
}

#[test]
fn ashes_burn_what_stays_behind() {
    let mut w = mission(2);
    secs(&mut w, 170);
    assert_eq!(w.campaign.front, 0, "trois minutes de répit");
    let a = ark(&w);
    let hp = w.units.hp[a];
    w.campaign.front = 120 * 256;
    secs(&mut w, 20);
    assert!(w.campaign.front > 120 * 256);
    let left = w.unit(w.players[0].commander).map_or(0, |a| w.units.hp[a]);
    assert!(left < hp, "l'Arche brûle");
}

#[test]
fn ashes_are_won_past_the_pass() {
    let mut w = mission(2);
    no_foes(&mut w);
    fold(&mut w);
    let a = ark(&w);
    jump(&mut w, a, 430, 256);
    for k in 0..8 {
        w.spawn_unit(U_CH_DRILL, 0, (415 + k * 3) * TILE, 240 * TILE);
    }
    w.units.cold[a].hold = Vec::new();
    crate::drones::put(&mut w.units.cold[a].hold, IRON_PLATE, 599);
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, RUNNING, "il manque une plaque");
    crate::drones::put(&mut w.units.cold[a].hold, IRON_PLATE, 1);
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn the_hunt_ends_when_nobody_sees_the_convoy() {
    let mut w = mission(3);
    secs(&mut w, 299);
    assert_eq!(w.campaign.gauge, 1000);
    assert_eq!(units(&w, ENEMY, U_LIGHT_TANK).len(), 12, "les barrages seuls : cinq minutes de préparation");
    secs(&mut w, 2);
    assert_eq!(units(&w, ENEMY, U_LIGHT_TANK).len(), 26);
    no_foes(&mut w);
    secs(&mut w, 30);
    assert!(w.campaign.gauge < 950);
    // loin du premier camp : la piste peut se perdre
    fold(&mut w);
    let a = ark(&w);
    jump(&mut w, a, 200, 256);
    w.campaign.gauge = 4;
    secs(&mut w, 2);
    assert_eq!((w.campaign.state, w.winner), (WON, 0));
}

#[test]
fn villages_eat_and_are_supplied() {
    let mut w = mission(4);
    no_foes(&mut w);
    secs(&mut w, 60);
    assert!((225..=235).contains(&w.campaign.vals[0]), "vingt plaques par minute : {}", w.campaign.vals[0]);
    for k in 0..3 {
        let h = w.building(w.campaign.refs[k]).unwrap();
        crate::drones::put(&mut w.buildings[h].stash, IRON_PLATE, 260);
    }
    secs(&mut w, 27);
    assert_eq!(w.campaign.state, WON);
    // un village à court perd la mission
    let mut w = mission(4);
    w.campaign.vals[1] = 1;
    secs(&mut w, 4);
    assert_eq!((w.campaign.state, w.winner), (LOST, 1));
}

#[test]
fn the_depot_pays_and_sounds_the_alarm() {
    let mut w = mission(5);
    no_foes(&mut w);
    let hulks = |w: &World| w.wrecks.iter().filter(|k| k.alive && k.owner == 1).count();
    assert_eq!(hulks(&w), 3);
    let steel = |w: &World| crate::drones::commander_stores(w, 0).iter().map(|&s| crate::drones::Store::U(s).has(w, STEEL) as u32).sum::<u32>()
        + w.buildings.iter().filter(|b| b.alive && b.owner == 0).map(|b| crate::drones::has(&b.stash, STEEL) as u32).sum::<u32>();
    let before = steel(&w);
    for k in 0..3 {
        let r = w.campaign.refs[k] as i32;
        crate::admin::destroy(&mut w, &[r]);
    }
    secs(&mut w, 2);
    assert!(w.campaign.goals[0].done);
    assert!(steel(&w) >= before + 210, "butin : {} puis {}", before, steel(&w));
    // une unité vue près du dépôt fait monter l'alerte
    w.fog = false;
    let r = units(&w, 0, U_RIDER)[0];
    let (bx, by) = w.map.starts[1];
    w.units.hp[r] = 1_000_000;
    jump(&mut w, r, bx - 30, by);
    w.spawn_unit(U_TRANSPORT, ENEMY, (bx - 26) * TILE, by * TILE);
    secs(&mut w, 60);
    assert!(w.campaign.vals[0] >= 1, "alerte : {}", w.campaign.gauge);
    assert!(w.campaign.msgs.iter().any(|m| m.1 == 52), "une patrouille part");
    w.campaign.repaired = 3;
    secs(&mut w, 1);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn the_signal_calls_the_tripods() {
    let mut w = mission(6);
    let a = ark(&w);
    secs(&mut w, 20);
    assert_eq!(w.campaign.gauge, 0, "Arche repliée : pas de signal");
    crate::ancrage::order(&mut w, a, true);
    secs(&mut w, 60);
    assert!(w.campaign.gauge > 100);
    w.campaign.gauge = 998;
    secs(&mut w, 2);
    assert!(w.campaign.goals[2].failed, "l'option est manquée");
    let d = crate::ancrage::dock_of(&w, ark(&w)).unwrap();
    let hp = w.buildings[d].hp;
    secs(&mut w, 12);
    assert_eq!(units(&w, w.nature.owner, U_TRIPOD).len(), 2);
    assert!(w.buildings[d].hp <= hp / 2 + 100, "l'impact abîme le camp");
    w.players[0].produced[IRON_PLATE as usize] = 800;
    w.players[0].produced[STEEL as usize] = 100;
    secs(&mut w, 1);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn three_fires_burn_together() {
    let mut w = mission(7);
    let l = units(&w, 0, U_ARK);
    assert_eq!(l.len(), 3);
    let at: Vec<(i32, i32)> = w.campaign.marks.iter().map(|m| (m.x, m.y)).collect();
    for k in 0..2 {
        jump(&mut w, l[k], at[k].0, at[k].1);
        crate::ancrage::order(&mut w, l[k], true);
    }
    secs(&mut w, 20);
    assert_eq!(w.campaign.marks.iter().filter(|m| m.state == 1).count(), 2);
    assert_eq!(w.campaign.goals[0].have, 0, "deux feux ne suffisent pas");
    jump(&mut w, l[2], at[2].0, at[2].1);
    crate::ancrage::order(&mut w, l[2], true);
    secs(&mut w, 20);
    assert!(w.campaign.goals[0].have > 3, "{:?}", info(&w));
    w.campaign.goals[0].have = 178;
    secs(&mut w, 3);
    assert_eq!(w.campaign.state, WON);
}

#[test]
fn the_passage_counts_the_families() {
    let mut w = mission(8);
    no_foes(&mut w);
    let l: Vec<usize> = w.campaign.refs.iter().map(|&r| w.unit(r).unwrap()).collect();
    assert_eq!(l.len(), 12);
    // une famille ne se déploie pas
    crate::transhumants::start_deploy(&mut w, l[0]);
    secs(&mut w, 8);
    assert_eq!(w.campaign.refs.len(), 12);
    for (k, &s) in l.iter().take(8).enumerate() {
        jump(&mut w, s, 440, 230 + k as i32 * 5);
    }
    secs(&mut w, 2);
    assert_eq!(w.campaign.goals[1].have, 8);
    assert_eq!(w.campaign.state, RUNNING, "l'Arche manque");
    let a = ark(&w);
    jump(&mut w, a, 450, 256);
    secs(&mut w, 2);
    assert_eq!(w.campaign.state, WON);
    // cinq familles perdues : c'est perdu
    let mut w = mission(8);
    no_foes(&mut w);
    let lost: Vec<i32> = w.campaign.refs.iter().take(5).map(|&r| r as i32).collect();
    crate::admin::destroy(&mut w, &lost);
    secs(&mut w, 2);
    assert_eq!((w.campaign.state, w.winner), (LOST, 1));
}

/// Le convoi peut vraiment passer : l'Arche et les chenillards par la lave, les cavaliers par l'eau ou la porte.
#[test]
fn the_passage_has_its_three_roads() {
    let w = mission(8);
    let lava = |x: i32, y: i32| w.map.passable(x, y, crate::map::P_LAVA_HOVER);
    assert!((150..350).all(|x| lava(x, 160)), "la lave");
    assert!((150..350).all(|x| w.map.passable(x, 400, pass_mask(udef(U_RIDER).layer))), "le lac");
    assert!((150..350).all(|x| w.map.passable(x, 256, pass_mask(udef(U_LIGHT_TANK).layer)) || w.map.occ[w.map.idx(x, 256)] != 0), "la porte");
    assert!(!w.map.passable(250, 160, pass_mask(udef(U_RIDER).layer)));
}

#[test]
fn the_clan_keeps_its_best_units() {
    use crate::ameliorations as am;
    let mut p = params(2);
    // Arche équipée, un cavalier vétéran, un type interdit (char des Industriels), une amélioration d'un autre porteur
    p.extend([am::M_PLATE1 as i32, 0, 3, U_RIDER as i32, 4, am::M_RIDER_TWIN as i32, 0, U_LIGHT_TANK as i32, 5, 0, 0, U_TRACKER as i32, 99, am::M_RIDER_TWIN as i32, 0]);
    let plain = mission(2);
    let mut w = World::new(&p);
    w.place_start_buildings();
    assert_eq!(units(&w, 0, U_RIDER).len(), units(&plain, 0, U_RIDER).len() + 1);
    assert_eq!(units(&w, 0, U_TRACKER).len(), units(&plain, 0, U_TRACKER).len() + 1);
    assert!(units(&w, 0, U_LIGHT_TANK).is_empty());
    let vet = units(&w, 0, U_RIDER).into_iter().find(|&s| w.units.cold[s].lvl == 4).unwrap();
    assert_eq!(w.units.cold[vet].mods, am::M_RIDER_TWIN as u64);
    assert_eq!(w.units.hp[vet], w.max_hp(vet));
    let scout = units(&w, 0, U_TRACKER).into_iter().find(|&s| w.units.cold[s].lvl == MAX_LVL).unwrap();
    assert_eq!(w.units.cold[scout].mods, 0);
    let a = ark(&w);
    let slot = am::MODS[am::M_PLATE1 as usize].slot;
    assert_eq!(w.units.cold[a].mods, if slot == 0 { am::M_PLATE1 as u64 } else { 0 });
    // la victoire rend la même liste, prête pour la mission suivante
    w.campaign.goals.iter_mut().for_each(|g| (g.done, g.keep) = (true, true));
    secs(&mut w, 1);
    assert_eq!(w.campaign.state, WON);
    let k = &w.campaign.kept;
    assert_eq!(k[2], ROSTER as i32);
    assert_eq!(k.len(), 3 + 4 * ROSTER);
    assert_eq!(k[4], MAX_LVL as i32, "le plus vétéran d'abord");
}

#[test]
fn staying_at_the_first_camp_does_not_shake_off_the_hunt() {
    let mut w = mission(3);
    secs(&mut w, 360);
    assert_eq!(w.campaign.state, RUNNING, "la première colonne laisse le temps de réagir");
    // sans produire ni se replier, le camp finit par tomber
    secs(&mut w, 540);
    assert_eq!(w.campaign.state, LOST);
    assert!(w.campaign.gauge > 0);
}

#[test]
fn the_convoy_alone_does_not_get_through() {
    for y in [150, 256, 385] {
        let mut w = mission(8);
        let mut convoy: Vec<usize> = w.campaign.refs.iter().map(|&r| w.unit(r).unwrap()).collect();
        convoy.push(ark(&w));
        for s in convoy {
            for (x, y) in [(190, y), (320, y), (445, 256)] {
                let (x, y) = (x * TILE, y * TILE);
                w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
            }
        }
        secs(&mut w, 420);
        assert_eq!(w.campaign.state, LOST, "route par y = {y}");
    }
}

/// Fuite du désert après `wait` secondes au camp : l'Arche par `path`, avec ou sans l'armée de départ.
fn flee(wait: u32, escort: bool, path: &[(i32, i32)]) -> World {
    let mut w = mission(3);
    secs(&mut w, wait);
    fold(&mut w);
    let a = ark(&w);
    let army: Vec<usize> = [U_RIDER, U_HARROW, U_TRACKER].iter().flat_map(|&u| units(&w, 0, u)).filter(|_| escort).collect();
    for s in army.into_iter().chain([a]) {
        crate::units::clear_orders(&mut w, s);
        for &(x, y) in path {
            let (x, y) = (x * TILE, y * TILE);
            w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: s != a, pace: 0, wait: 0 });
        }
    }
    w
}

#[test]
fn folding_the_ark_brings_the_column() {
    let mut w = flee(20, false, &[(445, 256)]);
    secs(&mut w, 2);
    assert_eq!(units(&w, ENEMY, U_LIGHT_TANK).len(), 26, "la colonne entre dès le départ");
    assert!(w.campaign.until > 4 * 60 * SEC, "la suivante quatre minutes plus tard");
}

/// Partir tout droit avec l'Arche seule ne suffit pas, à aucun moment.
#[test]
fn the_ark_alone_does_not_cross_the_desert() {
    for wait in [0, 240, 320] {
        let mut w = flee(wait, false, &[(445, 256)]);
        secs(&mut w, 240);
        assert_eq!(w.campaign.state, LOST, "départ après {wait} s");
    }
}

/// Avec l'escorte, par le territoire des vers : ils avalent la colonne, le convoi passe.
#[test]
fn the_worms_save_the_convoy() {
    for wait in [0, 240] {
        let mut w = flee(wait, true, &[(130, 240), (200, 200), (270, 300), (340, 200), (445, 256)]);
        secs(&mut w, 400);
        assert_eq!(w.campaign.state, WON, "départ après {wait} s");
        assert!(w.campaign.goals[1].have > 0);
    }
}
