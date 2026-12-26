//! Anciens : tourelle de garde (legataires/garde.rs) et avant-postes (legataires/avant_postes.rs) : fondation par le
//! vaisseau de colonisation, compte commun avec la Cité, collecteurs qui passent par lui, drones, améliorations, lien,
//! limite de trois, sauvegarde.

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::avant_postes::*;
use crate::legataires::collecte::Via;
use crate::legataires::{cap, core_e, CAP_ENERGIE, CAP_MASSE};
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

fn units_of(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

fn buildings_of(w: &World, kind: u16) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == kind).collect()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn cite(w: &World) -> usize {
    units_of(w, 0, U_CITE)[0]
}

/// Coin libre d'un bâtiment `kind` à `r0` cases au moins du point (x, y) (sous-unités), recherche du bâtiment faite
/// ou non (elle n'est prêtée que le temps de chercher).
fn free_spot(w: &mut World, kind: u16, x: i32, y: i32, r0: i32) -> (i32, i32) {
    let saved = w.players[0].researched;
    w.players[0].set_tech(bdef(kind).tech);
    let (x, y) = (x / TILE, y / TILE);
    let mut out = None;
    'r: for r in r0..r0 + 30 {
        for (dx, dy) in [(r, 0), (-r, 0), (0, r), (0, -r), (r, r), (-r, -r), (r, -r), (-r, r)] {
            if crate::buildings::can_place(w, 0, kind, x + dx, y + dy, 0) {
                out = Some((x + dx, y + dy));
                break 'r;
            }
        }
    }
    w.players[0].researched = saved;
    out.expect("pas de place")
}

/// Les collecteurs du joueur 0 cessent de récolter : la Cité ne reçoit plus rien.
fn idle_collectors(w: &mut World) {
    for s in units_of(w, 0, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
}

/// Un vaisseau de colonisation fonde un avant-poste au coin (x, y) ; le chantier est fini d'un coup si `done`.
fn found(w: &mut World, x: i32, y: i32, done: bool) -> usize {
    let ship = w.spawn_unit(U_L_COLON, 0, (x + 2) * TILE, (y + 2) * TILE);
    order(w, 0, crate::orders::O_L_FOUND, &[0, x, y, 1, ship as i32]);
    steps(w, 5);
    let b = *buildings_of(w, B_L_AVANT_POSTE).iter().find(|&&b| (w.buildings[b].x, w.buildings[b].y) == (x, y)).expect("l'avant-poste est fondé");
    if done {
        crate::buildings::complete_building(w, b);
    }
    b
}

fn post(w: &World, b: usize) -> &Outpost {
    let (k, j) = find(w, b).expect("état de l'avant-poste");
    &w.cites[k].outposts[j]
}

#[test]
fn a_collector_places_a_guard_turret_that_holds_a_bubble_paid_by_the_cite() {
    let mut w = game();
    let c = cite(&w);
    let col = units_of(&w, 0, U_L_COLLECTOR)[0];
    w.units.cold[col].orders.clear();
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_GARDE, cx, cy, 8) };
    let id = w.unit_id(col) as i32;
    // sans la recherche : refusée
    order(&mut w, 0, crate::orders::O_L_GUARD, &[0, x, y, 1, id]);
    steps(&mut w, 400);
    assert!(buildings_of(&w, B_L_GARDE).is_empty(), "il faut la recherche Tourelles de garde");
    w.players[0].set_tech(T_L_GARDES);
    w.players[0].purse[MASSE as usize] = 900;
    w.players[0].purse[ENERGIE as usize] = 1800;
    order(&mut w, 0, crate::orders::O_L_GUARD, &[0, x, y, 1, id]);
    steps(&mut w, 400);
    let g = *buildings_of(&w, B_L_GARDE).first().expect("posée par le collecteur");
    steps(&mut w, 20 * 22);
    assert!(w.buildings[g].complete(), "le chantier se monte seul");
    assert_eq!(crate::legataires::building_shield(&w, g), (3, 800));
    // la bulle se recharge sur le compte de la Cité
    w.buildings[g].shield = 100;
    let e = w.players[0].purse[ENERGIE as usize];
    steps(&mut w, 40);
    assert!(w.buildings[g].shield > 100, "bulle rechargée");
    assert!(w.players[0].purse[ENERGIE as usize] < e + 200, "payée par la Cité");
    // elle couvre la tourelle : un tir du dehors s'y arrête
    w.shields.clear();
    crate::combat::collect_shields(&mut w);
    assert!(w.shields.iter().any(|s| s.4 == w.building_ref(g)), "sa bulle est levée");
}

/// Compte du joueur 0 : masse et énergie.
fn set_purse(w: &mut World, m: i32, e: i32) {
    w.players[0].purse[MASSE as usize] = m;
    w.players[0].purse[ENERGIE as usize] = e;
}

fn masse(w: &World) -> i32 {
    w.players[0].purse[MASSE as usize]
}

#[test]
fn a_colony_ship_founds_an_outpost_that_shares_the_account_of_the_cite() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 20) };
    let core = core_e(&w, 0);
    let b = found(&mut w, x, y, false);
    assert!(units_of(&w, 0, U_L_COLON).is_empty(), "le vaisseau devient l'avant-poste");
    assert!(!w.buildings[b].complete());
    assert_eq!((cap(&w, 0, MASSE), cap(&w, 0, ENERGIE)), (CAP_MASSE, CAP_ENERGIE), "en chantier : rien de plus");
    steps(&mut w, 20 * (FOUND_SECS + 2));
    assert!(w.buildings[b].complete(), "le chantier se monte seul");
    // en service : il relève le plafond du compte commun, et son cœur y produit
    assert_eq!((cap(&w, 0, MASSE), cap(&w, 0, ENERGIE)), (CAP_MASSE + CAP_M, CAP_ENERGIE + CAP_E));
    assert_eq!(core_e(&w, 0), core + CORE_E);
    // un vaisseau de colonisation sans la recherche ne fonde rien
    let mut w2 = game();
    let (x2, y2) = { let c2 = cite(&w2); let (cx, cy) = (w2.units.x[c2], w2.units.y[c2]); free_spot(&mut w2, B_L_AVANT_POSTE, cx, cy, 20) };
    let ship = w2.spawn_unit(U_L_COLON, 0, (x2 + 2) * TILE, (y2 + 2) * TILE);
    order(&mut w2, 0, crate::orders::O_L_FOUND, &[0, x2, y2, 1, ship as i32]);
    steps(&mut w2, 5);
    assert!(buildings_of(&w2, B_L_AVANT_POSTE).is_empty());
}

#[test]
fn a_collector_nearer_the_outpost_fills_the_account_of_the_player() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (cx, cy) = (w.units.x[c], w.units.y[c]);
    // un gisement de minerai loin de la Cité, et un avant-poste à côté
    let k = (0..w.map.spots.len())
        .find(|&k| {
            let s = w.map.spots[k];
            matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON) && dist(cx, cy, (s.x + 1) * TILE, (s.y + 1) * TILE) > 40 * TILE
        })
        .expect("un gisement loin");
    let sp = w.map.spots[k];
    let (x, y) = free_spot(&mut w, B_L_AVANT_POSTE, (sp.x + 1) * TILE, (sp.y + 1) * TILE, 3);
    let b = found(&mut w, x, y, true);
    {
        // réserve de drones pleine et drones retenus (la base ennemie est proche) : l'avant-poste ne dépense rien
        // pendant la mesure
        let (k, j) = find(&w, b).unwrap();
        w.cites[k].outposts[j].drones = DRONES as u16;
        w.cites[k].drone_hold = true;
    }
    let col = units_of(&w, 0, U_L_COLLECTOR)[0];
    idle_collectors(&mut w);
    w.map.spots[k].purity = crate::map::PURITY_NORMAL;
    w.units.cold[col].orders.push(Order::Harvest { x: sp.x, y: sp.y });
    w.units.x[col] = (sp.x + 1) * TILE;
    w.units.y[col] = (sp.y + 1) * TILE;
    set_purse(&mut w, 100, 1000);
    steps(&mut w, 60);
    let (d, via) = crate::legataires::collecte::transfer_via(&w, col).expect("il transfère");
    assert_eq!(via, Via::Post, "par l'avant-poste, plus proche que la Cité");
    assert!(d < dist(w.units.x[col], w.units.y[col], cx, cy), "trait plus court");
    let m = masse(&w);
    steps(&mut w, 20 * 20);
    assert!(masse(&w) > m, "la masse arrive au compte du joueur");
    // la Cité en vol : l'avant-poste reçoit toujours
    let cid = w.unit_id(c);
    set_purse(&mut w, 100, 2000);
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, cid as i32]);
    steps(&mut w, crate::legataires::LIFT_TICKS as u32 + 5);
    let m = masse(&w);
    steps(&mut w, 20 * 10);
    assert!(masse(&w) > m, "il reçoit même quand la Cité vole");
}

#[test]
fn the_outpost_builds_drones_on_the_common_account_and_fires_them() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 60) };
    let b = found(&mut w, x, y, true);
    idle_collectors(&mut w);
    set_purse(&mut w, 400, 1400);
    steps(&mut w, 20 * 45);
    assert!(post(&w, b).drones >= 1, "un drone toutes les 40 s");
    assert_eq!(masse(&w), 400 - crate::legataires::munitions::DRONE_M * post(&w, b).drones as i32, "payé par le compte du joueur");
    // sans la recherche Drones de la Cité, il tire sur l'ennemi proche
    assert!(!w.players[0].has_tech(T_L_AIGUILLES));
    let (bx, by) = w.buildings[b].center();
    let foe = w.spawn_unit(U_LIGHT_TANK, 1, bx + 10 * TILE, by);
    w.units.cold[slot_of(foe)].orders.clear();
    w.fog = false;
    let n = post(&w, b).drones;
    steps(&mut w, 30);
    assert!(post(&w, b).drones < n, "il a tiré ses drones");
}

#[test]
fn outpost_upgrades_are_paid_by_the_common_account_and_open_the_shield_and_collectors() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 30) };
    let b = found(&mut w, x, y, true);
    let r = w.building_ref(b) as i32;
    idle_collectors(&mut w);
    set_purse(&mut w, 900, 1800);
    // sans le Hangar à collecteurs, la file refuse le collecteur
    assert!(crate::legataires::queue_locked(&w, b, U_L_COLLECTOR));
    // le Bouclier II demande le Bouclier
    order(&mut w, 0, crate::orders::O_L_OUTPOST, &[ACT_UPGRADE, r, UP_BULLE2 as i32]);
    assert_eq!(post(&w, b).job, 0);
    order(&mut w, 0, crate::orders::O_L_OUTPOST, &[ACT_UPGRADE, r, UP_BULLE1 as i32]);
    assert_eq!(post(&w, b).job, UP_BULLE1);
    steps(&mut w, 20 * 32);
    assert!(has(post(&w, b), UP_BULLE1), "Bouclier fait");
    assert!(masse(&w) <= 900 - UP_COSTS[0][0].1 as i32, "payé par le compte du joueur");
    assert_eq!(crate::legataires::building_shield(&w, b), (BULLE_R[0], BULLE_HP[0]));
    steps(&mut w, 40);
    assert!(w.buildings[b].shield > 0, "la bulle se charge sur le compte");
    // annuler rend ce qui est payé
    set_purse(&mut w, 900, 1800);
    order(&mut w, 0, crate::orders::O_L_OUTPOST, &[ACT_UPGRADE, r, UP_HANGAR as i32]);
    steps(&mut w, 20 * 5);
    let m = masse(&w);
    assert!(m < 900);
    order(&mut w, 0, crate::orders::O_L_OUTPOST, &[ACT_CANCEL, r, 0]);
    assert!(masse(&w) > m, "ce qui est payé revient");
    assert_eq!(post(&w, b).job, 0);
    // Hangar à collecteurs : il fabrique un collecteur, payé sur le même compte
    order(&mut w, 0, crate::orders::O_L_OUTPOST, &[ACT_UPGRADE, r, UP_HANGAR as i32]);
    steps(&mut w, 20 * 22);
    assert!(has(post(&w, b), UP_HANGAR));
    assert!(!crate::legataires::queue_locked(&w, b, U_L_COLLECTOR));
    assert!(crate::legataires::queue_locked(&w, b, U_L_POINTE), "des collecteurs seulement");
    let n = units_of(&w, 0, U_L_COLLECTOR).len();
    let m = masse(&w);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_COLLECTOR as i32, 1]);
    steps(&mut w, 20 * 20);
    assert_eq!(units_of(&w, 0, U_L_COLLECTOR).len(), n + 1, "un collecteur de plus (16 s)");
    assert!(masse(&w) <= m - 45, "payé par le compte du joueur");
}

#[test]
fn the_account_of_an_old_outpost_goes_to_the_player() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 30) };
    found(&mut w, x, y, true);
    set_purse(&mut w, 900, 1900);
    w.cites[0].outposts[0].masse = 400;
    w.cites[0].outposts[0].energie = 1200;
    let r = crate::save::restore(&crate::save::write(&w, 59, &[])).expect("format 59 relu");
    assert_eq!((r.cites[0].outposts[0].masse, r.cites[0].outposts[0].energie), (0, 0));
    assert_eq!((r.players[0].purse[MASSE as usize], r.players[0].purse[ENERGIE as usize]), (1300, 3100), "rien ne se perd");
}

#[test]
fn units_near_an_outpost_are_in_the_link_and_three_outposts_at_most() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 70) };
    let b = found(&mut w, x, y, true);
    let (bx, by) = w.buildings[b].center();
    let u = slot_of(w.spawn_unit(U_L_POINTE, 0, bx + 6 * TILE, by));
    assert!(crate::legataires::lien::inside(&w, u), "dans le lien de l'avant-poste");
    let far = slot_of(w.spawn_unit(U_L_POINTE, 0, bx + (LIEN_R + 4) * TILE, by));
    assert_eq!(crate::legataires::lien::inside(&w, far), dist(w.units.x[far], w.units.y[far], w.units.x[c], w.units.y[c]) <= crate::legataires::lien::range(&w, 0) * TILE);
    // deux de plus, puis un quatrième refusé
    for r0 in [20, 40] {
        let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, r0) };
        found(&mut w, x, y, true);
    }
    assert_eq!(count(&w, 0), MAX_POSTS);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 50) };
    let ship = w.spawn_unit(U_L_COLON, 0, (x + 2) * TILE, (y + 2) * TILE);
    order(&mut w, 0, crate::orders::O_L_FOUND, &[0, x, y, 1, ship as i32]);
    steps(&mut w, 5);
    assert_eq!(count(&w, 0), MAX_POSTS, "trois au plus");
    // les hangars refusent un vaisseau de colonisation de trop
    assert!(planned(&w, 0) > MAX_POSTS);
}

#[test]
fn outposts_survive_a_save() {
    let mut w = game();
    w.players[0].set_tech(T_L_AVANT_POSTES);
    let c = cite(&w);
    let (x, y) = { let (cx, cy) = (w.units.x[c], w.units.y[c]); free_spot(&mut w, B_L_AVANT_POSTE, cx, cy, 30) };
    let b = found(&mut w, x, y, true);
    steps(&mut w, 50);
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relue");
    assert_eq!(r.cites[0].outposts.len(), 1);
    assert_eq!(post(&r, b).drone_work, post(&w, b).drone_work);
    for _ in 0..100 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(w.hash(), r.hash(), "même suite après la relecture");
}
