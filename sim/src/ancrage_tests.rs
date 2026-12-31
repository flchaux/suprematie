//! Tests de l'Arche déployée (voir ancrage.rs, transhumants::grow et docs/spec/races.md, « Arche déployée ») :
//! départ, ordre « Déployer », modules posés depuis l'Arche et construits sur sa soute, règle du camp, repli du camp
//! en convoi et redéploiement dans la même configuration, chenillards fabriqués par l'Arche, sauvegarde.

use crate::ancrage::*;
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::*;
use crate::transhumants::{GROW_PCT, START_FUEL_RESERVE};
use crate::world::*;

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

fn units(w: &World, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == kind).collect()
}

fn buildings(w: &World, kind: u16) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == kind).collect()
}

fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
}

fn spot(w: &mut World, kind: u8, x: i32, y: i32) {
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(x + dx, y + dy);
            w.map.deposit[i] = kind;
        }
    }
    w.map.spots.push(crate::map::Spot { kind, x, y, purity: 0 });
    w.wear.resize(w.map.spots.len(), 0);
}

/// Vraie partie de Transhumants (joueur 0), terrain plat autour de l'Arche ; renvoie l'Arche.
fn game() -> (World, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, 0]);
    let ark = w.unit(w.players[0].commander).unwrap();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    flatten(&mut w, ax - 60, ay - 40, ax + 60, ay + 40);
    w.place_start_buildings();
    (w, ark)
}

fn ark_id(w: &World, ark: usize) -> i32 {
    w.unit_id(ark) as i32
}

/// Ordre « Déployer » (bouton standard) sur l'Arche.
fn deploy(w: &mut World, ark: usize) {
    let id = ark_id(w, ark);
    order(w, O_DEPLOY, &[1, id]);
}

/// « Replier » : le camp de l'Arche reprend la route.
fn fold(w: &mut World, ark: usize) {
    let id = ark_id(w, ark);
    order(w, O_ARK_ANCHOR, &[0, 1, id]);
}

/// Déploie l'Arche et attend la fin ; renvoie le coin de son emprise.
fn deployed(w: &mut World, ark: usize) -> (i32, i32) {
    deploy(w, ark);
    steps(w, ANCHOR_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    (w.arks[0].bx, w.arks[0].by)
}

fn move_to(w: &mut World, ark: usize, x: i32, y: i32) {
    let id = ark_id(w, ark);
    order(w, O_MOVE, &[0, x, y, 1, id, x, y]);
}

/// Pose du module `kind` au coin (x, y), ordre donné à l'Arche.
fn build(w: &mut World, ark: usize, kind: u16, x: i32, y: i32) {
    let id = ark_id(w, ark);
    order(w, O_BUILD, &[0, kind as i32, x, y, 0, 1, id]);
}

/// Temps de construction d'un module posé (ticks).
fn grow_ticks(kind: u16) -> u32 {
    bdef(kind).build as u32 * 20 * GROW_PCT / 100
}

fn at(w: &World, b: usize) -> (i32, i32) {
    (w.buildings[b].x, w.buildings[b].y)
}

fn dock(w: &World) -> usize {
    let d = buildings(w, B_ARK_DOCK);
    assert_eq!(d.len(), 1, "une Arche déployée");
    d[0]
}

fn stock(w: &World, b: usize, it: u8) -> u16 {
    crate::drones::has(&w.buildings[b].stash, it)
}

/// Au départ, l'Arche est seule et déjà déployée : un bâtiment de 4 × 4 cases sous elle, générateur sans combustible,
/// dont la soute porte le stock de départ, le prix des cinq chenillards d'avant et la réserve d'hydrocarbure.
#[test]
fn the_ark_starts_alone_and_deployed() {
    let (w, ark) = game();
    for k in [U_CH_DRILL, U_CH_FURNACE, U_CH_HOLD, U_CH_ASSEMBLER, U_CH_GENERATOR, U_CH_WORKSHOP] {
        assert!(units(&w, k).is_empty(), "pas de chenillard {} au départ", udef(k).key);
    }
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    let d = dock(&w);
    assert_eq!(w.buildings[d].size(), (BASE, BASE));
    let (bx, by) = at(&w, d);
    assert_eq!((w.units.x[ark], w.units.y[ark]), ((bx + BASE / 2) * TILE, (by + BASE / 2) * TILE), "l'Arche au centre de son emprise");
    let kit = [U_CH_DRILL, U_CH_DRILL, U_CH_FURNACE, U_CH_HOLD, U_CH_ASSEMBLER];
    let want = |it: u8| {
        let start = START_ITEMS.iter().filter(|e| e.0 == it).map(|e| e.1).sum::<u16>();
        let crawlers = kit.iter().flat_map(|&k| udef(k).cost.iter()).filter(|e| e.0 == it).map(|e| e.1).sum::<u16>();
        start + crawlers
    };
    for it in [IRON_PLATE, COPPER_PLATE, GEAR, STEEL, CIRCUIT] {
        assert_eq!(stock(&w, d, it), want(it), "objet {it} dans la soute du camp");
    }
    assert_eq!(stock(&w, d, HYDROCARBON), START_FUEL_RESERVE);
    assert_eq!(units(&w, U_T_CART).len(), crate::transhumants::START_CARTS, "chariots offerts");
    assert!(crate::transhumants::START_CARTS > 1);
    assert_eq!(crate::drones::total(&w.units.cold[ark].hold), 0, "tout est passé dans la soute du camp");
    let mut w = w;
    steps(&mut w, 5);
    assert_eq!(crate::buildings::gen_prod(&w, &w.buildings[d]), ARK_GEN_BASE);
}

/// « Replier » remet l'Arche déployée en route (la soute du camp remonte à bord), « Déployer » la redéploie ailleurs ;
/// elle est immobile pendant le repli et le déploiement. « Déployer » sur l'Arche déployée ne la replie pas.
#[test]
fn fold_and_deploy_are_two_orders() {
    let (mut w, ark) = game();
    let iron = stock(&w, dock(&w), IRON_PLATE);
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    deploy(&mut w, ark);
    steps(&mut w, 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED, "déjà déployée : « Déployer » ne la replie pas");
    assert_eq!(buildings(&w, B_ARK_DOCK).len(), 1);
    fold(&mut w, ark);
    assert_eq!(w.arks[0].anchor, ST_LIFTING);
    assert!(buildings(&w, B_ARK_DOCK).is_empty(), "le bâtiment disparaît");
    assert_eq!(crate::drones::has(&w.units.cold[ark].hold, IRON_PLATE), iron, "le stock remonte à bord");
    steps(&mut w, LIFT_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_FREE);
    move_to(&mut w, ark, x + 20 * TILE, y);
    steps(&mut w, 400);
    assert!(w.units.x[ark] > x + 15 * TILE, "elle roule");
    deploy(&mut w, ark);
    assert_eq!(w.arks[0].anchor, ST_ANCHORING);
    let (x1, y1) = (w.units.x[ark], w.units.y[ark]);
    steps(&mut w, ANCHOR_TICKS - 10);
    assert!(buildings(&w, B_ARK_DOCK).is_empty(), "rien avant la fin du déploiement");
    assert_eq!((w.units.x[ark], w.units.y[ark]), (x1, y1), "immobile");
    steps(&mut w, 15);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    assert_eq!(stock(&w, dock(&w), IRON_PLATE), iron, "le stock redescend");
}

/// Un ordre de marche ou d'attaque ne replie pas l'Arche déployée : elle reste déployée et l'ignore.
#[test]
fn orders_do_not_fold_the_deployed_ark() {
    let (mut w, ark) = game();
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    move_to(&mut w, ark, x + 20 * TILE, y);
    steps(&mut w, 100);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED, "toujours déployée");
    assert_eq!(buildings(&w, B_ARK_DOCK).len(), 1);
    assert!(w.units.cold[ark].orders.is_empty(), "l'ordre est ignoré");
    assert_eq!((w.units.x[ark], w.units.y[ark]), (x, y), "immobile");
    // pendant le déploiement aussi
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 5);
    deploy(&mut w, ark);
    assert_eq!(w.arks[0].anchor, ST_ANCHORING);
    move_to(&mut w, ark, x + 20 * TILE, y);
    steps(&mut w, ANCHOR_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED, "le déploiement va jusqu'au bout");
}

/// Un module posé hors du camp (qui ne le touche pas) ne prend rien dans la soute du camp : les chariots lui portent son
/// prix, il se construit avec ce qu'ils lui apportent. Un chariot sans ordre s'en charge de lui-même.
#[test]
fn a_site_outside_the_camp_is_built_from_what_carts_bring() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    // sans chariot : il attend
    for c in crate::chariots::ark_carts(&w, ark) {
        w.units.alive[c] = false;
    }
    let iron = stock(&w, d, IRON_PLATE);
    spot(&mut w, IRON_ORE, bx - 12, by - 10);
    build(&mut w, ark, B_T_DRILL, bx - 12, by - 10);
    let f = buildings(&w, B_T_DRILL)[0];
    steps(&mut w, grow_ticks(B_T_DRILL) + 40);
    assert_eq!(w.buildings[f].build, 0, "rien sans chariot");
    assert_eq!(stock(&w, d, IRON_PLATE), iron, "la soute du camp n'est pas touchée");
    assert!(crate::chariots::site_ok(&w, f));
    // un chariot attelé à l'Arche, sans ordre, livre le chantier
    assert!(crate::chariots::hitch_at(&mut w, crate::drones::Store::U(ark)));
    let iron = stock(&w, d, IRON_PLATE);
    steps(&mut w, grow_ticks(B_T_DRILL) + 1500);
    assert!(w.buildings[f].complete(), "construit avec ce que le chariot apporte");
    let cost = bdef(B_T_DRILL).cost.iter().find(|e| e.0 == IRON_PLATE).unwrap().1;
    assert_eq!(iron - stock(&w, d, IRON_PLATE), cost, "pris une fois dans la soute du camp, par le chariot");
}

/// Le camp reprend la route : les chantiers reliés à lui sont annulés, ce qu'ils avaient reçu revient à la soute.
#[test]
fn folding_the_camp_cancels_its_sites() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let iron = stock(&w, dock(&w), IRON_PLATE);
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    steps(&mut w, grow_ticks(B_T_FURNACE) / 2);
    let f = buildings(&w, B_T_FURNACE)[0];
    assert!(w.buildings[f].build > 0 && !w.buildings[f].complete());
    fold(&mut w, ark);
    assert!(buildings(&w, B_T_FURNACE).is_empty() && units(&w, U_CH_FURNACE).is_empty(), "chantier annulé");
    assert_eq!(crate::drones::has(&w.units.cold[ark].hold, IRON_PLATE), iron, "ce qu'il avait reçu est revenu");
}

/// L'Arche déployée est le générateur du campement : elle plante des poteaux relais (porter le courant à un avant-poste),
/// qu'elle rembarque en se repliant.
#[test]
fn the_deployed_ark_plants_relay_poles() {
    let (mut w, ark) = game();
    let d = dock(&w);
    let (bx, by) = at(&w, d);
    let r = w.building_ref(d) as i32;
    order(&mut w, O_PLANT_POLE, &[r, bx + BASE + 8, by + 1]);
    let poles = buildings(&w, B_T_POLE);
    assert_eq!(poles.len(), 1, "un poteau planté");
    assert_eq!(crate::transhumants::poles_of(&w, d), poles);
    assert!(crate::transhumants::info(&w, d).contains("\"polesMax\":3"), "fiche : bouton « Planter un poteau »");
    // trop loin d'elle et de ses poteaux : refusé
    order(&mut w, O_PLANT_POLE, &[r, bx + BASE + 40, by + 1]);
    assert_eq!(buildings(&w, B_T_POLE).len(), 1);
    fold(&mut w, ark);
    assert!(buildings(&w, B_T_POLE).is_empty(), "rembarqués au repli");
}

/// Un module se pose depuis l'Arche déployée et se construit seul, petit à petit, en prenant son prix dans la soute du
/// camp au fur et à mesure ; il attend quand elle est vide.
#[test]
fn a_placed_module_is_built_bit_by_bit_from_the_ark_stock() {
    let (mut w, ark) = game();
    let d = dock(&w);
    let (bx, by) = at(&w, d);
    let iron = stock(&w, d, IRON_PLATE);
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    let f = buildings(&w, B_T_FURNACE);
    assert_eq!(f.len(), 1, "chantier posé tout de suite");
    assert!(!w.buildings[f[0]].complete());
    let cost = bdef(B_T_FURNACE).cost.iter().find(|e| e.0 == IRON_PLATE).unwrap().1;
    steps(&mut w, grow_ticks(B_T_FURNACE) / 2);
    let paid = iron - stock(&w, d, IRON_PLATE);
    assert!(paid > 0 && paid < cost, "payé petit à petit : {paid} sur {cost}");
    assert!(!w.buildings[f[0]].complete());
    steps(&mut w, grow_ticks(B_T_FURNACE) / 2 + 20);
    assert!(w.buildings[f[0]].complete(), "construit");
    assert_eq!(iron - stock(&w, d, IRON_PLATE), cost, "payé une fois");
    // soute vide : il attend
    w.buildings[d].stash.iter_mut().for_each(|n| *n = 0);
    build(&mut w, ark, B_T_ASSEMBLER, bx - 4, by);
    let a = buildings(&w, B_T_ASSEMBLER)[0];
    steps(&mut w, grow_ticks(B_T_ASSEMBLER) + 40);
    assert!(!w.buildings[a].complete() && w.buildings[a].stalled, "il attend");
    for &(it, n) in bdef(B_T_ASSEMBLER).cost {
        crate::drones::put(&mut w.buildings[d].stash, it, n);
    }
    steps(&mut w, grow_ticks(B_T_ASSEMBLER) + 40);
    assert!(w.buildings[a].complete(), "puis il repart");
}

/// Règle du camp : un module de production ne se pose que collé, de proche en proche, à l'Arche déployée ; une foreuse
/// (comme une soute, un générateur, un bastion) se pose où l'on veut à portée d'elle. Arche repliée : rien ne se pose.
#[test]
fn production_modules_must_touch_the_camp() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_FURNACE, bx - 12, by);
    assert!(buildings(&w, B_T_FURNACE).is_empty(), "fonderie hors du camp");
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    build(&mut w, ark, B_T_ASSEMBLER, bx - 4, by);
    assert_eq!(buildings(&w, B_T_ASSEMBLER).len(), 1, "collé à la fonderie en chantier");
    spot(&mut w, IRON_ORE, bx - 20, by - 15);
    build(&mut w, ark, B_T_DRILL, bx - 20, by - 15);
    assert_eq!(buildings(&w, B_T_DRILL).len(), 1, "la foreuse est une exception");
    spot(&mut w, IRON_ORE, bx + 45, by);
    build(&mut w, ark, B_T_DRILL, bx + 45, by);
    assert_eq!(buildings(&w, B_T_DRILL).len(), 1, "hors de portée de l'Arche");
    // (hors du camp : son chariot lui porte son prix)
    steps(&mut w, grow_ticks(B_T_DRILL) + 1500);
    assert!(buildings(&w, B_T_DRILL).iter().all(|&b| w.buildings[b].complete()));
    // repliée : plus de pose
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 5);
    build(&mut w, ark, B_T_HOLD, bx + 6, by);
    assert!(buildings(&w, B_T_HOLD).is_empty(), "sans Arche déployée");
}

/// Replier l'Arche replie tout ce qui est relié à elle ; les chenillards s'attellent derrière elle. Au déploiement
/// suivant, ils se redéploient dans la même configuration. Une foreuse hors du réseau reste en place.
#[test]
fn the_camp_folds_behind_the_ark_and_unfolds_the_same_way() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    build(&mut w, ark, B_T_ASSEMBLER, bx - 4, by);
    build(&mut w, ark, B_T_HOLD, bx, by + BASE);
    spot(&mut w, IRON_ORE, bx - 20, by - 15);
    build(&mut w, ark, B_T_DRILL, bx - 20, by - 15);
    steps(&mut w, grow_ticks(B_T_ASSEMBLER) + 100);
    let kinds = [B_T_FURNACE, B_T_ASSEMBLER, B_T_HOLD];
    assert!(kinds.iter().all(|&k| buildings(&w, k).len() == 1 && w.buildings[buildings(&w, k)[0]].complete()));
    let rel: Vec<(u16, i32, i32)> = kinds.iter().map(|&k| buildings(&w, k)[0]).map(|b| (w.buildings[b].kind, w.buildings[b].x - bx, w.buildings[b].y - by)).collect();
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    fold(&mut w, ark);
    assert!(kinds.iter().all(|&k| buildings(&w, k).is_empty()), "camp replié");
    assert_eq!(buildings(&w, B_T_DRILL).len(), 1, "la foreuse hors du réseau reste");
    for k in [U_CH_FURNACE, U_CH_ASSEMBLER, U_CH_HOLD] {
        let u = units(&w, k)[0];
        assert!(w.units.cold[u].camp[3] & CAMP_ANCHOR != 0, "{} retient sa place", udef(k).key);
        assert!(matches!(w.units.cold[u].orders.first(), Some(&Order::Tow { .. })), "{} s'attelle", udef(k).key);
    }
    steps(&mut w, LIFT_TICKS + 5);
    move_to(&mut w, ark, x + 40 * TILE, y);
    steps(&mut w, 2400);
    assert_eq!(w.arks[0].tow.len(), 3, "le camp suit l'Arche en file");
    assert!(w.units.x[ark] > x + 30 * TILE);
    let (nbx, nby) = deployed(&mut w, ark);
    assert_ne!((nbx, nby), (bx, by));
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 1200);
    for (k, dx, dy) in rel {
        let b = buildings(&w, k);
        assert_eq!(b.len(), 1, "module {k} redéployé");
        assert_eq!(at(&w, b[0]), (nbx + dx, nby + dy), "module {k} à la même place par rapport à l'Arche");
    }
    assert!(w.arks[0].tow.is_empty(), "tous dételés");
}

/// Les chenillards viennent des ateliers seuls (20 décembre 2026 ; avant, de l'Arche seule) : l'Arche, déployée ou
/// en route, n'en met pas en file ; l'atelier les fabrique comme ses unités de combat.
#[test]
fn crawlers_come_from_the_workshop_only() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    order(&mut w, O_ARK_QUEUE, &[id, U_CH_FURNACE as i32, 1]);
    assert!(w.arks[0].queue.is_empty(), "pas de chenillard à l'Arche déployée");
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_WORKSHOP, bx - 3, by);
    let s = buildings(&w, B_T_WORKSHOP)[0];
    steps(&mut w, grow_ticks(B_T_WORKSHOP) + 40);
    assert!(w.buildings[s].complete());
    let r = w.building_ref(s) as i32;
    order(&mut w, O_FACTORY_QUEUE, &[r, U_CH_DRILL as i32, 1]);
    assert_eq!(w.buildings[s].queue, vec![(U_CH_DRILL, 1)], "l'atelier fait les chenillards");
    // (la soute du camp lui passe un objet de chaque sorte par seconde : 21 plaques de fer, 21 s)
    steps(&mut w, factory_ticks(U_CH_DRILL) + 60 * 20);
    assert_eq!(units(&w, U_CH_DRILL).len(), 1, "chenillard foreuse sorti de l'atelier");
    order(&mut w, O_FACTORY_QUEUE, &[r, U_TRACKER as i32, 1]);
    assert_eq!(w.buildings[s].queue, vec![(U_TRACKER, 1)], "et les unités de combat");
    // en route non plus
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 5);
    order(&mut w, O_ARK_QUEUE, &[id, U_CH_DRILL as i32, 1]);
    assert!(w.arks[0].queue.is_empty(), "pas de chenillard à l'Arche en route");
}

/// Le fantôme d'un poteau relais suit la règle de pose commune : vert près du générateur du camp (avant le 20 décembre
/// 2026, l'aperçu passait par la règle des modules posés depuis l'Arche, qui refuse le poteau : rouge partout).
#[test]
fn a_pole_preview_follows_the_common_rule() {
    let (w, _) = game();
    let d = dock(&w);
    let (bx, by) = at(&w, d);
    let ok = crate::transhumants::preview_line(&w, 0, B_T_POLE, &[(bx + BASE + 4, by + 1, 0)]);
    assert_eq!(ok, vec![true], "poteau à 4 cases de l'Arche déployée");
    // un module suit toujours la règle de l'Arche (portée de 30 cases)
    let far = crate::transhumants::preview_line(&w, 0, B_T_DRILL, &[(bx + 45, by, 0)]);
    assert_eq!(far, vec![false]);
}

/// Un module se pose depuis l'Arche seulement avec la recherche de son chenillard (raffinerie : Raffinage nomade).
#[test]
fn a_module_needs_the_research_of_its_crawler() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let (x, y) = (bx + BASE, by);
    assert!(!crate::transhumants::build_ok(&w, 0, B_T_REFINERY, x, y, 0), "sans Raffinage nomade");
    build(&mut w, ark, B_T_REFINERY, x, y);
    assert!(buildings(&w, B_T_REFINERY).is_empty(), "ordre refusé");
    w.players[0].researched[0] |= 1u64 << T_T_REFINING;
    assert!(crate::transhumants::build_ok(&w, 0, B_T_REFINERY, x, y, 0), "avec la recherche");
    build(&mut w, ark, B_T_REFINERY, x, y);
    assert_eq!(buildings(&w, B_T_REFINERY).len(), 1);
}

/// L'Arche déployée sert de fonderie ou d'assembleur, une recette à la fois, dans la soute du camp ; le choix tient
/// quand le camp repart et revient.
#[test]
fn the_deployed_ark_smelts_in_its_hold() {
    let (mut w, ark) = game();
    let d = dock(&w);
    crate::drones::put(&mut w.buildings[d].stash, IRON_ORE, 40);
    let plates = stock(&w, d, IRON_PLATE);
    let r = RECIPES.iter().position(|r| r.key == "iron_plate").unwrap();
    let dr = w.building_ref(d) as i32;
    order(&mut w, O_SET_RECIPE, &[dr, r as i32]);
    assert_eq!(w.arks[0].craft, r as u8 + 1);
    let need = input_need(B_T_FURNACE, RECIPES[r].inputs[0]);
    steps(&mut w, RECIPES[r].time as u32 * 3 + 60);
    let made = stock(&w, d, IRON_PLATE) - plates;
    assert!(made >= 3 * RECIPES[r].output.1 as u16, "plaques fondues : {made}");
    assert_eq!(stock(&w, d, IRON_ORE), 40 - made / RECIPES[r].output.1 as u16 * need, "minerai pris (économie gourmande)");
    // une recette de raffinerie : refusée
    let gas = RECIPES.iter().position(|r| r.crafter == Crafter::Refinery).unwrap();
    order(&mut w, O_SET_RECIPE, &[dr, gas as i32]);
    assert_eq!(w.arks[0].craft, r as u8 + 1, "ni raffinerie ni autre fabricant");
    // assembleur : une recette à la fois, elle remplace la fonte
    let gear = RECIPES.iter().position(|r| r.key == "gear").unwrap();
    order(&mut w, O_SET_RECIPE, &[dr, gear as i32]);
    let gears = stock(&w, d, GEAR);
    // (engrenages : trois fois la durée de la recette, comme l'assembleur nomade, `craft_time`)
    assert_eq!(craft_time(B_T_ASSEMBLER, gear), 3 * RECIPES[gear].time as u32);
    steps(&mut w, RECIPES[gear].time as u32 + 40);
    assert_eq!(stock(&w, d, GEAR), gears, "pas encore : un engrenage en 3 s");
    steps(&mut w, 2 * RECIPES[gear].time as u32 + 20);
    assert!(stock(&w, d, GEAR) > gears, "engrenages assemblés");
    // le camp repart et revient : elle garde sa recette
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 5);
    deployed(&mut w, ark);
    assert_eq!(w.arks[0].craft, gear as u8 + 1);
    assert!(crate::ancrage::info(&w, 0).contains(&format!("\"craft\":{gear}")), "fiche de l'Arche");
    // sauvegarde 50 : la recette est gardée ; une sauvegarde 49 n'en a pas
    let w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde lue");
    assert_eq!(w2.arks[0].craft, gear as u8 + 1);
    let w49 = crate::save::restore(&crate::save::write(&w, 49, &[])).expect("format 49");
    assert_eq!(w49.arks[0].craft, 0);
}

/// Les chariots de l'Arche déployée font la navette avec sa soute de camp : le minerai d'une foreuse lointaine y
/// arrive ; le combustible d'un générateur lointain en part (le chariot sans ordre s'en charge de lui-même).
#[test]
fn ark_carts_haul_into_the_deployed_ark() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    spot(&mut w, IRON_ORE, bx + BASE + 3, by);
    build(&mut w, ark, B_T_DRILL, bx + BASE + 3, by);
    steps(&mut w, grow_ticks(B_T_DRILL) + 1500);
    let d = buildings(&w, B_T_DRILL)[0];
    assert!(w.buildings[d].complete() && w.buildings[d].net != 0, "sous tension");
    assert!(!crate::transfert::same_net(&w, d, dock(&w)), "pas collée");
    let c = crate::chariots::ark_carts(&w, ark)[0];
    let (id, r) = (w.unit_id(c) as i32, w.building_ref(d) as i32);
    order(&mut w, O_HAUL, &[0, r, 1, id]);
    // (pas plus longtemps : rien ne fond ce minerai, et la foreuse nomade, une fois et demie plus rapide depuis le
    // 20 décembre 2026, remplissait la soute du camp en 3 000 ticks ; le chariot restait alors chargé, sans pouvoir
    // décharger ni prendre le combustible)
    steps(&mut w, 1200);
    assert!(stock(&w, dock(&w), IRON_ORE) > 0, "minerai livré à la soute du camp");
    // et elle ravitaille, depuis la soute du camp, un générateur nomade lointain
    let fuel = stock(&w, dock(&w), HYDROCARBON);
    build(&mut w, ark, B_T_GENERATOR, bx, by - 6);
    // (le chariot finit sa navette ; sans ordre, il livre le chantier hors du camp, puis porte au générateur son
    // combustible, de lui-même)
    order(&mut w, O_STOP, &[1, id]);
    steps(&mut w, grow_ticks(B_T_GENERATOR) + 3000);
    let g = buildings(&w, B_T_GENERATOR)[0];
    assert!(w.buildings[g].complete());
    assert!(w.buildings[g].fuel > 0 && stock(&w, dock(&w), HYDROCARBON) < fuel, "combustible pris dans la soute du camp");
}

/// L'Arche déployée et l'Arche sont un même corps : un coup porté au bâtiment blesse l'Arche.
#[test]
fn hits_on_the_deployed_ark_go_to_the_ark() {
    let (mut w, ark) = game();
    let d = dock(&w);
    let (hp, bhp) = (w.units.hp[ark], w.buildings[d].hp);
    crate::combat::damage_building(&mut w, d, 300, 1);
    assert!(w.units.hp[ark] < hp, "l'Arche est blessée");
    assert_eq!(w.buildings[d].hp, bhp, "le bâtiment ne l'est pas");
}

/// Le déploiement, le chantier et le camp attelé passent la sauvegarde ; une sauvegarde du format 42 se relit avec
/// l'Arche en route.
#[test]
fn deployment_survives_a_save() {
    let (mut w, ark) = game();
    // (la carte relue est celle de la graine, sans le terrain aplani par `game` : un chariot sans ordre, qui extrait
    // d'office au gisement le plus proche, n'y verrait pas les mêmes gisements ; ils ne servent pas ici)
    for c in crate::chariots::ark_carts(&w, ark) {
        w.units.alive[c] = false;
    }
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    steps(&mut w, grow_ticks(B_T_FURNACE) + 40);
    build(&mut w, ark, B_T_HOLD, bx, by + BASE);
    steps(&mut w, 30);
    let w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde lue");
    assert_eq!(w2.hash(), w.hash());
    // format 42 : l'ancien groupe de l'Arche (2 × 2) est retiré, l'Arche est en route
    let mut w42 = crate::save::restore(&crate::save::write(&w, 42, &[])).expect("format 42");
    assert_eq!(w42.arks[0].anchor, ST_FREE);
    assert!(buildings(&w42, B_ARK_DOCK).is_empty());
    assert!(buildings(&w42, B_T_FURNACE).len() == 1, "le reste du camp est gardé");
    steps(&mut w42, 100);
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    move_to(&mut w, ark, x + 30 * TILE, y);
    steps(&mut w, 100);
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde lue");
    assert_eq!(w2.hash(), w.hash());
    assert_eq!((w2.arks[0].anchor, w2.arks[0].bx, w2.arks[0].by), (w.arks[0].anchor, bx, by));
    steps(&mut w, 300);
    steps(&mut w2, 300);
    assert_eq!(w2.hash(), w.hash(), "même suite");
}

/// Règle du camp : un module face au camp, de l'autre côté d'une allée d'une case, en fait partie ; à deux cases, non.
#[test]
fn a_one_cell_alley_keeps_a_module_in_the_camp() {
    let (w, _) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    assert!(camp_ok(&w, 0, B_T_FURNACE, bx - 2, by), "collée");
    assert!(camp_ok(&w, 0, B_T_FURNACE, bx - 3, by), "allée d'une case");
    assert!(!camp_ok(&w, 0, B_T_FURNACE, bx - 4, by), "deux cases");
    assert!(!camp_ok(&w, 0, B_T_FURNACE, bx - 3, by - 3), "en diagonale");
}

/// Les tests et démos en réseau infini, et les autres races, ne sont pas soumis à la règle du camp.
#[test]
fn the_camp_rule_is_only_for_transhumants_with_an_ark() {
    let (mut w, _) = game();
    assert!(!camp_ok(&w, 0, B_T_FURNACE, 10, 10));
    w.infinite_grid = true;
    assert!(camp_ok(&w, 0, B_T_FURNACE, 10, 10));
    w.infinite_grid = false;
    assert!(camp_ok(&w, 1, B_T_FURNACE, 10, 10), "un Industriel");
}

/// Une soute posée hors du camp (un chantier qui est lui-même une soute) est livrée comme les autres chantiers : le
/// chariot ne la prend pas pour une soute à équilibrer.
#[test]
fn a_hold_site_outside_the_camp_is_delivered_too() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_HOLD, bx - 6, by - 14);
    let f = buildings(&w, B_T_HOLD)[0];
    assert!(crate::chariots::site_ok(&w, f));
    steps(&mut w, grow_ticks(B_T_HOLD) + 1500);
    assert!(w.buildings[f].complete(), "construite avec ce que le chariot de l'Arche apporte");
}

/// Le chariot de convoi extrait lentement le minerai brut d'un gisement (ordre Récolter, comme le robot de commandement) :
/// cale pleine, il le rapporte à son foyer (la soute du camp), puis revient. Un dépannage : deux fois plus lent qu'un
/// ingénieur.
#[test]
fn a_cart_mines_ore_slowly_and_brings_it_home() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    let c = crate::chariots::ark_carts(&w, ark)[0];
    spot(&mut w, IRON_ORE, bx + 12, by);
    let ore = stock(&w, d, IRON_ORE);
    let id = w.unit_id(c) as i32;
    order(&mut w, O_HARVEST, &[0, bx + 12, by, 1, id]);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { .. })), "le chariot accepte l'ordre");
    // 20 minerais à 8 s chacun, plus le trajet : rien à la soute avant, tout après
    let cap = crate::ameliorations::cart_cap(&w, c);
    steps(&mut w, crate::chariots::CART_HARVEST_TICKS * (cap - 1));
    assert_eq!(stock(&w, d, IRON_ORE), ore, "pas encore plein");
    assert!(crate::drones::has(&w.units.cold[c].hold, IRON_ORE) > 0, "il extrait");
    steps(&mut w, crate::chariots::CART_HARVEST_TICKS * 2 + 400);
    assert!(stock(&w, d, IRON_ORE) >= ore + cap as u16, "rapporté à la soute du camp");
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { .. })), "il y retourne");
}

/// Un chariot sans ordre cherche la mission la plus utile : la foreuse hors du camp que rien ne sert d'abord (avant un
/// fabricant plus proche), jamais celle qu'un autre chariot sert déjà ; il en rapporte le minerai à la soute du camp.
#[test]
fn an_idle_cart_takes_the_drill_no_cart_serves() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    let carts = crate::chariots::ark_carts(&w, ark);
    assert!(!carts.is_empty(), "l'Arche a un chariot");
    for &c in &carts[1..] {
        w.units.alive[c] = false;
    }
    let c = carts[0];
    let place = |w: &mut World, kind: u16, x: i32, y: i32| {
        let b = crate::buildings::place_building(w, 0, kind, x, y, 0).expect("pose");
        crate::buildings::complete_building(w, b);
        b
    };
    // une foreuse déjà servie (un autre chariot y fait la navette), une libre plus loin, un fabricant plus près
    spot(&mut w, IRON_ORE, bx - 14, by);
    spot(&mut w, COPPER_ORE, bx + 20, by);
    let taken = place(&mut w, B_T_DRILL, bx - 14, by);
    let free = place(&mut w, B_T_DRILL, bx + 20, by);
    let f = place(&mut w, B_T_FURNACE, bx + 10, by + 10);
    w.buildings[f].out = 4;
    w.buildings[f].recipe = RECIPES.iter().position(|r| r.key == "iron_plate").unwrap() as u8;
    w.buildings[taken].out = 5;
    w.buildings[free].out = 5;
    let o = crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("second chariot");
    w.units.cold[o].orders.clear();
    let site = w.building_ref(taken);
    w.units.cold[o].orders.push(Order::Haul { site, feed: false });
    w.units.cold[c].orders.clear();
    steps(&mut w, 21);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Haul { site, feed: false }) if site == w.building_ref(free)), "la foreuse libre, pas la servie ni le fabricant : {:?}", w.units.cold[c].orders.first());
    let copper = stock(&w, d, COPPER_ORE);
    steps(&mut w, 1200);
    assert!(stock(&w, d, COPPER_ORE) > copper, "le minerai arrive à la soute du camp");
}

/// Un chariot qui extrait s'interrompt de lui-même pour livrer un chantier hors du camp qui manque de ce que la soute du
/// camp a, puis reprend son extraction au même gisement, pour le même foyer (`chariots::detour`).
#[test]
fn a_mining_cart_delivers_a_site_then_mines_again() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    let carts = crate::chariots::ark_carts(&w, ark);
    for &o in &carts[1..] {
        w.units.alive[o] = false;
    }
    let c = carts[0];
    let home = w.units.cold[c].parent;
    spot(&mut w, IRON_ORE, bx + 12, by);
    let id = w.unit_id(c) as i32;
    order(&mut w, O_HARVEST, &[0, bx + 12, by, 1, id]);
    steps(&mut w, 200);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { .. })), "il extrait");
    // un chantier hors du camp, auquel il manque des plaques que la soute du camp a
    spot(&mut w, COPPER_ORE, bx - 12, by - 10);
    build(&mut w, ark, B_T_DRILL, bx - 12, by - 10);
    let f = buildings(&w, B_T_DRILL)[0];
    assert!(crate::chariots::site_ok(&w, f));
    let iron = stock(&w, d, IRON_PLATE);
    steps(&mut w, 21);
    let site = w.building_ref(f);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Haul { site: s, feed: true }) if s == site), "il s'interrompt pour le chantier : {:?}", w.units.cold[c].orders.first());
    assert!(matches!(w.units.cold[c].orders.get(1), Some(&Order::Harvest { x, y }) if (x, y) == (bx + 12, by)), "son extraction attend derrière");
    steps(&mut w, grow_ticks(B_T_DRILL) + 1500);
    assert!(w.buildings[f].complete(), "construit avec ce que le chariot apporte");
    let cost = bdef(B_T_DRILL).cost.iter().find(|e| e.0 == IRON_PLATE).unwrap().1;
    assert_eq!(iron - stock(&w, d, IRON_PLATE), cost, "pris dans la soute du camp, par le chariot");
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { x, y }) if (x, y) == (bx + 12, by)), "il reprend l'extraction au même gisement : {:?}", w.units.cold[c].orders);
    assert_eq!(w.units.cold[c].orders.len(), 1);
    assert_eq!(w.units.cold[c].parent, home, "même foyer");
    let ore = crate::drones::has(&w.units.cold[c].hold, IRON_ORE) as u32 + stock(&w, d, IRON_ORE) as u32;
    steps(&mut w, crate::chariots::CART_HARVEST_TICKS * 3 + 200);
    assert!(crate::drones::has(&w.units.cold[c].hold, IRON_ORE) as u32 + stock(&w, d, IRON_ORE) as u32 > ore, "il extrait de nouveau");
}

/// Un seul chariot détourné à la fois par foyer, et aucun tant qu'un chariot sans ordre peut livrer le chantier : les
/// autres continuent d'extraire.
#[test]
fn only_one_mining_cart_leaves_for_a_site() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let mut carts = crate::chariots::ark_carts(&w, ark);
    while carts.len() < 3 {
        carts.push(crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("chariot"));
    }
    spot(&mut w, IRON_ORE, bx + 12, by);
    for &c in &carts[..3] {
        let id = w.unit_id(c) as i32;
        order(&mut w, O_HARVEST, &[0, bx + 12, by, 1, id]);
    }
    // un chariot sans ordre : c'est lui qui livre
    let idle = crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("chariot sans ordre");
    w.units.cold[idle].orders.clear();
    steps(&mut w, 100);
    spot(&mut w, COPPER_ORE, bx - 12, by - 10);
    build(&mut w, ark, B_T_DRILL, bx - 12, by - 10);
    steps(&mut w, 41);
    let miners = |w: &World| carts[..3].iter().filter(|&&c| matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { .. }))).count();
    assert!(matches!(w.units.cold[idle].orders.first(), Some(&Order::Haul { feed: true, .. })), "le chariot sans ordre livre");
    assert_eq!(miners(&w), 3, "les mineurs continuent tant qu'un chariot sans ordre peut livrer");
    // le chariot sans ordre perdu : un seul mineur part, même pour deux chantiers
    w.units.alive[idle] = false;
    spot(&mut w, IRON_ORE, bx + 14, by - 14);
    build(&mut w, ark, B_T_DRILL, bx + 14, by - 14);
    steps(&mut w, 41);
    assert_eq!(miners(&w), 2, "un seul mineur détourné");
    assert_eq!(carts[..3].iter().filter(|&&c| crate::chariots::detoured(&w, c)).count(), 1);
}

/// Le camp repart : les chariots de l'Arche rentrent à bord (un chariot loin la rattrape, sans retarder le départ),
/// voyagent avec elle, et ressortent autour d'elle au déploiement suivant ; celui qui extrayait reprend son gisement.
#[test]
fn the_ark_carries_its_carts_and_lets_them_out_when_it_deploys() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let mut carts = crate::chariots::ark_carts(&w, ark);
    while carts.len() < 3 {
        carts.push(crate::chariots::spawn_cart(&mut w, crate::drones::Store::U(ark)).expect("chariot"));
    }
    let (miner, far) = (carts[0], carts[2]);
    spot(&mut w, IRON_ORE, bx + 20, by);
    let id = w.unit_id(miner) as i32;
    order(&mut w, O_HARVEST, &[0, bx + 20, by, 1, id]);
    // un chariot envoyé loin
    let fid = w.unit_id(far) as i32;
    let (fx, fy) = ((bx - 34) * TILE, by * TILE);
    order(&mut w, O_MOVE, &[0, fx, fy, 1, fid, fx, fy]);
    steps(&mut w, 300);
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 2);
    assert_eq!(w.arks[0].anchor, ST_FREE, "l'Arche n'attend personne");
    let aid = w.unit_id(ark);
    assert!(carts[..2].iter().all(|&c| w.units.cold[c].carried_by == aid), "les chariots proches sont à bord");
    assert_ne!(w.units.cold[far].carried_by, aid, "le chariot loin n'est pas encore arrivé");
    assert!(matches!(w.units.cold[far].orders.first(), Some(&Order::Enter { target }) if target == aid), "il la rejoint");
    assert!(matches!(w.units.cold[miner].orders.first(), Some(&Order::Harvest { .. })), "son extraction attend à bord");
    steps(&mut w, 400);
    assert_eq!(w.units.cold[far].carried_by, aid, "le chariot loin l'a rattrapée");
    assert_eq!(w.units.cold[ark].cargo.len(), 3);
    assert!(crate::render::info_unit(&w, aid).contains(&format!("\"cargoKinds\":[{0},{0},{0}]", U_T_CART)), "fiche de l'Arche : chariots à bord");
    // en route : ils voyagent avec elle
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    move_to(&mut w, ark, x + 12 * TILE, y);
    steps(&mut w, 600);
    assert!(carts.iter().all(|&c| (w.units.x[c], w.units.y[c]) == (w.units.x[ark], w.units.y[ark])));
    // déployée : ils ressortent autour d'elle, l'extracteur retourne à son gisement (à portée)
    deploy(&mut w, ark);
    steps(&mut w, ANCHOR_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    assert!(w.units.cold[ark].cargo.is_empty());
    for &c in &carts {
        assert_eq!(w.units.cold[c].carried_by, NONE, "sorti");
        assert!(crate::fixed::dist(w.units.x[c], w.units.y[c], w.units.x[ark], w.units.y[ark]) < 8 * TILE, "autour de l'Arche");
    }
    assert!(matches!(w.units.cold[miner].orders.first(), Some(&Order::Harvest { x, y }) if (x, y) == (bx + 20, by)), "il reprend son gisement");
}

/// L'Arche détruite : ses chariots à bord sortent vivants autour d'elle.
#[test]
fn carts_aboard_a_destroyed_ark_get_out_alive() {
    let (mut w, ark) = game();
    let carts = crate::chariots::ark_carts(&w, ark);
    assert!(!carts.is_empty());
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 2);
    let aid = w.unit_id(ark);
    assert!(carts.iter().all(|&c| w.units.cold[c].carried_by == aid));
    // une seconde Arche garde le joueur en vie
    w.spawn_unit(U_ARK, 0, w.units.x[ark] + 60 * TILE, w.units.y[ark]);
    w.units.hp[ark] = 0;
    w.dead_units.push(ark as u32);
    steps(&mut w, 2);
    for &c in &carts {
        assert!(w.units.alive[c] && w.units.hp[c] > 0, "vivant");
        assert_eq!(w.units.cold[c].carried_by, NONE, "sorti");
    }
}

/// Une foreuse reliée au camp par une passerelle (de l'autre côté d'une allée d'une case) se replie avec lui, et se
/// redéploie au déploiement suivant sur un gisement libre de son minerai à portée de l'Arche (sa place d'avant n'en a
/// pas).
#[test]
fn a_drill_across_an_alley_folds_with_the_camp_and_redeploys_on_a_deposit() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    // allée d'une case entre l'emprise de l'Arche (4 × 4) et la foreuse
    spot(&mut w, IRON_ORE, bx + BASE + 1, by + 1);
    let f = crate::buildings::place_building(&mut w, 0, B_T_DRILL, bx + BASE + 1, by + 1, 0).expect("pose");
    crate::buildings::complete_building(&mut w, f);
    w.tnets.dirty = true;
    steps(&mut w, 2);
    assert!(crate::ancrage::linked(&w, f), "reliée au camp par la passerelle");
    fold(&mut w, ark);
    steps(&mut w, 2);
    assert!(buildings(&w, B_T_DRILL).is_empty(), "la foreuse se replie avec le camp");
    let drills = units(&w, U_CH_DRILL);
    assert_eq!(drills.len(), 1);
    steps(&mut w, LIFT_TICKS + crate::transhumants::FOLD_TICKS as u32 + 40);
    // plus loin, un gisement de fer à portée, mais pas à la place d'avant de la foreuse
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    move_to(&mut w, ark, x - 30 * TILE, y);
    steps(&mut w, 1600);
    let (nx, ny) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    spot(&mut w, IRON_ORE, nx - 12, ny + 8);
    deploy(&mut w, ark);
    steps(&mut w, ANCHOR_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    steps(&mut w, 1200);
    let d = buildings(&w, B_T_DRILL);
    assert_eq!(d.len(), 1, "redéployée");
    let bb = &w.buildings[d[0]];
    assert_eq!(crate::transhumants::spot_under(&w, bb.x, bb.y, 2, 2), (w.map.spots.len() - 1) as u32, "sur le gisement libre");
}

/// Seul chariot de l'Arche, sans ordre (les autres retirés).
fn lone_cart(w: &mut World, ark: usize) -> usize {
    let carts = crate::chariots::ark_carts(w, ark);
    for &o in &carts[1..] {
        w.units.alive[o] = false;
    }
    let c = carts[0];
    crate::units::clear_orders(w, c);
    c
}

/// Module posé et terminé d'office au coin (x, y).
fn placed(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = crate::buildings::place_building(w, 0, kind, x, y, 0).expect("pose");
    crate::buildings::complete_building(w, b);
    b
}

/// Un chariot sans ordre vide de lui-même deux foreuses collées l'une à l'autre, hors du camp (aucune soute dans leur
/// réseau de transfert, rien n'y prend leur minerai), et rapporte leur minerai à la soute du camp. Avant le
/// 30 décembre 2026, seule une foreuse isolée était servie : deux foreuses collées restaient pleines.
#[test]
fn an_idle_cart_empties_drills_no_network_serves() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    let c = lone_cart(&mut w, ark);
    spot(&mut w, COPPER_ORE, bx + 20, by);
    spot(&mut w, COPPER_ORE, bx + 22, by);
    let a = placed(&mut w, B_T_DRILL, bx + 20, by);
    let b = placed(&mut w, B_T_DRILL, bx + 22, by);
    steps(&mut w, 2);
    assert_eq!(crate::transfert::size(&w, a), 2, "les deux foreuses forment un réseau");
    assert!(!crate::ancrage::linked(&w, a), "pas relié au camp");
    w.buildings[a].out = 5;
    w.buildings[b].out = 5;
    let copper = stock(&w, d, COPPER_ORE);
    steps(&mut w, 21);
    let refs = [w.building_ref(a), w.building_ref(b)];
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Haul { site, feed: false }) if refs.contains(&site)), "il va vider une foreuse : {:?}", w.units.cold[c].orders.first());
    assert!(crate::chariots::auto_mission(&w, c));
    let aid = w.unit_id(c);
    assert!(crate::render::info_unit(&w, aid).contains(&format!("\"cartJob\":[2,{}]", B_T_DRILL)), "fiche : sa mission");
    // (sans énergie, les foreuses ne produisent plus : vidée, l'une est laissée pour l'autre)
    steps(&mut w, 3000);
    assert!(stock(&w, d, COPPER_ORE) >= copper + 10, "le minerai des deux foreuses arrive à la soute du camp");
    assert_eq!((w.buildings[a].out, w.buildings[b].out), (0, 0), "les deux vidées");
}

/// Sans rien à livrer ni à vider, un chariot sans ordre extrait au gisement libre le plus proche de son foyer ; un module
/// à vider le fait quitter le gisement. Un ordre du joueur, même mis en file, remplace la mission prise d'office ; fini,
/// le chariot en reprend une de lui-même.
#[test]
fn an_idle_cart_mines_until_something_better_comes() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = dock(&w);
    let c = lone_cart(&mut w, ark);
    spot(&mut w, IRON_ORE, bx + 30, by + 12);
    spot(&mut w, IRON_ORE, bx + 12, by - 10);
    spot(&mut w, IRON_ORE, bx + 60, by);
    steps(&mut w, 21);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Harvest { x, y }) if (x, y) == (bx + 12, by - 10)), "le gisement le plus proche : {:?}", w.units.cold[c].orders.first());
    let aid = w.unit_id(c);
    assert!(crate::render::info_unit(&w, aid).contains(&format!("\"cartJob\":[3,{IRON_ORE}]")), "fiche : il extrait");
    let iron = stock(&w, d, IRON_ORE);
    steps(&mut w, crate::chariots::CART_HARVEST_TICKS * 22 + 600);
    assert!(stock(&w, d, IRON_ORE) > iron, "il rapporte ce qu'il extrait");
    // une foreuse isolée à vider : il quitte le gisement pour elle
    spot(&mut w, COPPER_ORE, bx - 20, by);
    let f = placed(&mut w, B_T_DRILL, bx - 20, by);
    w.buildings[f].out = 5;
    steps(&mut w, 22);
    assert!(matches!(w.units.cold[c].orders.first(), Some(&Order::Haul { site, feed: false }) if site == w.building_ref(f)), "la foreuse passe avant : {:?}", w.units.cold[c].orders.first());
    // ordre du joueur mis en file : il remplace la mission
    let (mx, my) = ((bx + 6) * TILE, (by + 14) * TILE);
    order(&mut w, O_MOVE, &[1, mx, my, 1, aid as i32, mx, my]);
    assert!(matches!(w.units.cold[c].orders.as_slice(), [Order::Move { .. }]), "seul l'ordre du joueur : {:?}", w.units.cold[c].orders);
    assert!(!crate::chariots::auto_mission(&w, c));
    assert!(crate::render::info_unit(&w, aid).contains("\"cartJob\":[-1,0]"));
    for _ in 0..1200 {
        w.step(&[]);
        if !matches!(w.units.cold[c].orders.first(), Some(Order::Move { .. })) {
            break;
        }
    }
    steps(&mut w, 21);
    assert!(crate::chariots::auto_mission(&w, c), "arrivé, il reprend une mission de lui-même : {:?}", w.units.cold[c].orders);
}

/// Au repli du camp, un chariot en mission prise d'office monte à bord comme les autres et l'oublie : au camp suivant,
/// il en choisit une autre.
#[test]
fn an_automatic_mission_does_not_keep_a_cart_from_boarding() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let c = lone_cart(&mut w, ark);
    spot(&mut w, IRON_ORE, bx + 14, by);
    steps(&mut w, 21);
    assert!(crate::chariots::auto_mission(&w, c), "il extrait d'office");
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 200);
    let aid = w.unit_id(ark);
    assert_eq!(w.units.cold[c].carried_by, aid, "à bord");
    assert!(matches!(w.units.cold[c].orders.as_slice(), []), "mission oubliée : {:?}", w.units.cold[c].orders);
}

/// Au repli du camp comme au repli d'un module seul (transhumants_tests.rs), les réglages du joueur suivent les modules :
/// cadence et fragments, priorité, pause d'une fonderie, ralliement d'un atelier.
#[test]
fn camp_modules_keep_their_settings_through_a_move() {
    let (mut w, ark) = game();
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    build(&mut w, ark, B_T_FURNACE, bx - 2, by);
    build(&mut w, ark, B_T_WORKSHOP, bx, by + BASE);
    steps(&mut w, grow_ticks(B_T_WORKSHOP) + 100);
    let (f, s) = (buildings(&w, B_T_FURNACE)[0], buildings(&w, B_T_WORKSHOP)[0]);
    assert!(w.buildings[f].complete() && w.buildings[s].complete());
    w.players[0].shards = 3;
    let (rf, rs) = (w.building_ref(f) as i32, w.building_ref(s) as i32);
    order(&mut w, O_SET_CLOCK, &[rf, 200]);
    order(&mut w, O_SET_PRIORITY, &[crate::priorite::PRIO_LOW as i32, 1, rf]);
    order(&mut w, O_SET_PAUSE, &[1, 1, rf]);
    let (cx, cy) = w.buildings[s].center();
    order(&mut w, O_RALLY, &[rs, cx - 6 * TILE, cy + 9 * TILE]);
    assert_eq!((w.buildings[f].shards, w.players[0].shards), (2, 1));
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    fold(&mut w, ark);
    steps(&mut w, LIFT_TICKS + 5);
    move_to(&mut w, ark, x + 40 * TILE, y);
    steps(&mut w, 2400);
    deployed(&mut w, ark);
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 1200);
    let (f, s) = (buildings(&w, B_T_FURNACE)[0], buildings(&w, B_T_WORKSHOP)[0]);
    let fb = &w.buildings[f];
    assert!(fb.x > bx + 20, "redéployée avec le camp");
    assert_eq!((crate::buildings::clock_of(fb), fb.shards, fb.prio, fb.enabled, w.players[0].shards), (200, 2, crate::priorite::PRIO_LOW, false, 1));
    let (cx, cy) = w.buildings[s].center();
    assert_eq!(w.buildings[s].rally, (cx - 6 * TILE, cy + 9 * TILE), "le ralliement suit l'atelier");
}


