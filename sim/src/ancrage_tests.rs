//! Tests de l'ancrage de l'Arche (voir ancrage.rs et docs/spec/races.md, « Arche ancrée ») : base posée, règle du
//! camp, repli du camp en convoi et redéploiement dans la même configuration, chenillards fabriqués par l'Arche,
//! sauvegarde.

use crate::ancrage::*;
use crate::buildings::remove_building;
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::*;
use crate::transhumants::{DEPLOY_TICKS, PACK_DEPLOYING};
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
    w.place_start_buildings();
    let ark = w.unit(w.players[0].commander).unwrap();
    let (ax, ay) = (w.units.x[ark] / TILE, w.units.y[ark] / TILE);
    flatten(&mut w, ax - 60, ay - 40, ax + 60, ay + 40);
    (w, ark)
}

fn ark_id(w: &World, ark: usize) -> i32 {
    w.unit_id(ark) as i32
}

fn anchor(w: &mut World, ark: usize, on: bool) {
    let id = ark_id(w, ark);
    order(w, O_ARK_ANCHOR, &[on as i32, 1, id]);
}

/// Ancre l'Arche et attend la fin de l'ancrage ; renvoie le coin de la base.
fn anchored(w: &mut World, ark: usize) -> (i32, i32) {
    anchor(w, ark, true);
    steps(w, ANCHOR_TICKS + 5);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    (w.arks[0].bx, w.arks[0].by)
}

/// « Déployer ici » le chenillard `s`, son module (`bw` × `bh`) au coin (x, y).
fn deploy_at(w: &mut World, s: usize, x: i32, y: i32) {
    let (bw, bh) = crate::buildings::dims(udef(w.units.kind[s]).deploys, 0);
    let id = w.unit_id(s) as i32;
    order(w, O_DEPLOY_AT, &[0, x * TILE + bw * TILE / 2, y * TILE + bh * TILE / 2, 1, id]);
}

fn at(w: &World, b: usize) -> (i32, i32) {
    (w.buildings[b].x, w.buildings[b].y)
}

/// L'Arche ancrée pose sa base : le générateur de l'Arche (700 kW, sans combustible) et l'usine de base, venue de son
/// bord ; elle ne bouge pas pendant l'ancrage.
#[test]
fn the_anchored_ark_lays_its_base() {
    let (mut w, ark) = game();
    let shop = units(&w, U_CH_WORKSHOP);
    assert_eq!(shop.len(), 1);
    assert_eq!(w.units.cold[shop[0]].carried_by, w.unit_id(ark), "l'usine de base voyage à bord");
    let (x0, y0) = (w.units.x[ark], w.units.y[ark]);
    anchor(&mut w, ark, true);
    assert_eq!(w.arks[0].anchor, ST_ANCHORING);
    steps(&mut w, ANCHOR_TICKS - 10);
    assert!(buildings(&w, B_ARK_DOCK).is_empty() && buildings(&w, B_T_WORKSHOP).is_empty(), "rien avant la fin de l'ancrage");
    steps(&mut w, 15);
    assert_eq!(w.arks[0].anchor, ST_ANCHORED);
    assert_eq!((w.units.x[ark], w.units.y[ark]), (x0, y0), "immobile");
    let (bx, by) = (w.arks[0].bx, w.arks[0].by);
    let d = buildings(&w, B_ARK_DOCK);
    let s = buildings(&w, B_T_WORKSHOP);
    assert_eq!((d.len(), s.len()), (1, 1));
    assert_eq!(at(&w, s[0]), (bx, by), "l'usine au coin de la base");
    assert_eq!(at(&w, d[0]), (bx + 3, by), "le générateur collé à sa droite");
    assert!(units(&w, U_CH_WORKSHOP).is_empty(), "le chenillard de l'usine est devenu l'atelier");
    steps(&mut w, 5);
    assert_eq!(crate::buildings::gen_prod(&w, &w.buildings[d[0]]), ARK_GEN_BASE);
    assert!(w.buildings[s[0]].net != 0 && w.buildings[s[0]].net == w.buildings[d[0]].net, "l'usine est sous tension");
}

/// Un ordre donné pendant l'ancrage l'annule ; donné à l'Arche ancrée, il lève l'ancre (elle part après LIFT_TICKS).
#[test]
fn an_order_cancels_anchoring_or_lifts_the_anchor() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    anchor(&mut w, ark, true);
    steps(&mut w, 50);
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    order(&mut w, O_MOVE, &[0, x + 20 * TILE, y, 1, id, x + 20 * TILE, y]);
    assert_eq!(w.arks[0].anchor, ST_FREE, "ancrage annulé");
    steps(&mut w, 100);
    assert!(w.units.x[ark] > x, "elle roule");
    // ancrée, puis un ordre : elle lève l'ancre, immobile LIFT_TICKS
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    anchored(&mut w, ark);
    order(&mut w, O_MOVE, &[0, x + 20 * TILE, y, 1, id, x + 20 * TILE, y]);
    assert_eq!(w.arks[0].anchor, ST_LIFTING);
    assert!(buildings(&w, B_ARK_DOCK).is_empty() && buildings(&w, B_T_WORKSHOP).is_empty(), "base rembarquée");
    let shop = units(&w, U_CH_WORKSHOP);
    assert_eq!(shop.len(), 1, "{:?} {:?}", w.arks[0].aboard, w.arks[0].shop);
    assert_eq!(w.units.cold[shop[0]].carried_by, w.unit_id(ark), "l'usine remonte à bord : {:?} {:?} {:?}", w.arks[0].aboard, w.unit_id(shop[0]), w.units.cold[shop[0]].orders);
    steps(&mut w, LIFT_TICKS - 5);
    assert_eq!((w.units.x[ark], w.units.y[ark]), (x, y), "immobile pendant la levée");
    steps(&mut w, 200);
    assert_eq!(w.arks[0].anchor, ST_FREE);
    assert!(w.units.x[ark] > x + TILE, "puis elle part");
}

/// Règle du camp : un module de production ne se déploie que collé, de proche en proche, à la base d'une Arche ancrée ;
/// une foreuse (comme une soute, un générateur, un bastion) se pose où l'on veut.
#[test]
fn production_modules_must_touch_the_camp() {
    let (mut w, ark) = game();
    let f = units(&w, U_CH_FURNACE)[0];
    let a = units(&w, U_CH_ASSEMBLER)[0];
    let d = units(&w, U_CH_DRILL)[0];
    // sans Arche ancrée : la fonderie ne se déploie nulle part
    let id = w.unit_id(f) as i32;
    order(&mut w, O_DEPLOY, &[1, id]);
    steps(&mut w, DEPLOY_TICKS as u32 + 5);
    assert!(buildings(&w, B_T_FURNACE).is_empty() && w.unit(id as u32).is_some(), "fonderie hors du camp");
    let (bx, by) = anchored(&mut w, ark);
    assert!(crate::buildings::can_deploy(&w, 0, B_T_FURNACE, bx - 2, by, 0, 0), "place libre");
    assert!(camp_ok(&w, 0, B_T_FURNACE, bx - 2, by), "collée à la base");
    // collée à l'usine de base (à gauche), puis l'assembleur collé à la fonderie : de proche en proche
    deploy_at(&mut w, f, bx - 2, by);
    deploy_at(&mut w, a, bx - 4, by);
    // la foreuse, loin, sur un gisement
    spot(&mut w, IRON_ORE, bx - 30, by - 20);
    deploy_at(&mut w, d, bx - 30, by - 20);
    steps(&mut w, DEPLOY_TICKS as u32 + 400);
    assert_eq!(buildings(&w, B_T_FURNACE).iter().map(|&b| at(&w, b)).collect::<Vec<_>>(), vec![(bx - 2, by)], "base {:?} usine {:?} ark {:?}", (bx, by), buildings(&w, B_T_WORKSHOP).iter().map(|&b| at(&w, b)).collect::<Vec<_>>(), (w.units.x[ark] / TILE, w.units.y[ark] / TILE));
    assert_eq!(buildings(&w, B_T_ASSEMBLER).iter().map(|&b| at(&w, b)).collect::<Vec<_>>(), vec![(bx - 4, by)]);
    assert_eq!(buildings(&w, B_T_DRILL).len(), 1, "la foreuse est une exception");
    // un module de production loin du camp : refusé (aperçu du client compris)
    assert!(!camp_ok(&w, 0, B_T_LAB, bx - 30, by + 10));
    assert!(camp_ok(&w, 0, B_T_LAB, bx - 6, by), "collé à l'assembleur");
    assert!(camp_ok(&w, 0, B_T_HOLD, bx - 30, by + 10), "une soute se pose où l'on veut");
}

/// Lever l'ancre replie tout ce qui est relié à la base ; les chenillards s'attellent derrière l'Arche. À l'ancrage
/// suivant, ils se redéploient dans la même configuration autour de la nouvelle base. Une foreuse hors du réseau
/// reste en place.
#[test]
fn the_camp_folds_behind_the_ark_and_unfolds_the_same_way() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    let (bx, by) = anchored(&mut w, ark);
    let f = units(&w, U_CH_FURNACE)[0];
    let a = units(&w, U_CH_ASSEMBLER)[0];
    let h = units(&w, U_CH_HOLD)[0];
    let d = units(&w, U_CH_DRILL)[0];
    deploy_at(&mut w, f, bx - 2, by);
    deploy_at(&mut w, a, bx - 4, by);
    deploy_at(&mut w, h, bx, by + 3);
    spot(&mut w, IRON_ORE, bx - 30, by - 20);
    deploy_at(&mut w, d, bx - 30, by - 20);
    steps(&mut w, DEPLOY_TICKS as u32 + 400);
    assert_eq!((buildings(&w, B_T_FURNACE).len(), buildings(&w, B_T_ASSEMBLER).len(), buildings(&w, B_T_HOLD).len()), (1, 1, 1));
    let rel: Vec<(u16, i32, i32)> = [B_T_FURNACE, B_T_ASSEMBLER, B_T_HOLD].iter().map(|&k| buildings(&w, k)[0]).map(|b| (w.buildings[b].kind, w.buildings[b].x - bx, w.buildings[b].y - by)).collect();
    // lever l'ancre : vers l'est
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    order(&mut w, O_MOVE, &[0, x + 40 * TILE, y, 1, id, x + 40 * TILE, y]);
    assert!(buildings(&w, B_T_FURNACE).is_empty() && buildings(&w, B_T_ASSEMBLER).is_empty() && buildings(&w, B_T_HOLD).is_empty(), "camp replié");
    assert_eq!(buildings(&w, B_T_DRILL).len(), 1, "la foreuse hors du réseau reste");
    for k in [U_CH_FURNACE, U_CH_ASSEMBLER, U_CH_HOLD] {
        let u = units(&w, k)[0];
        assert!(w.units.cold[u].camp[3] & CAMP_ANCHOR != 0, "{} retient sa place", udef(k).key);
        assert!(matches!(w.units.cold[u].orders.first(), Some(&Order::Tow { .. })), "{} s'attelle", udef(k).key);
    }
    steps(&mut w, 2400);
    let kinds: Vec<&str> = w.arks[0].tow.iter().filter_map(|&t| w.unit(t)).map(|u| udef(w.units.kind[u]).key).collect();
    assert_eq!(w.arks[0].tow.len(), 3, "le camp suit l'Arche en file : {kinds:?}");
    assert!(w.units.x[ark] > x + 30 * TILE);
    // ancrage plus loin : le camp se redéploie autour de la nouvelle base
    let (nbx, nby) = anchored(&mut w, ark);
    assert_ne!((nbx, nby), (bx, by));
    steps(&mut w, DEPLOY_TICKS as u32 + 1200);
    for (k, dx, dy) in rel {
        let b = buildings(&w, k);
        assert_eq!(b.len(), 1, "module {k} redéployé");
        assert_eq!(at(&w, b[0]), (nbx + dx, nby + dy), "module {k} à la même place par rapport à la base");
    }
    assert!(w.arks[0].tow.is_empty(), "tous dételés");
    assert_eq!(buildings(&w, B_T_WORKSHOP).len(), 1, "l'usine de base est redescendue");
}

/// Les chenillards viennent de l'Arche, pas des ateliers (qui font les unités de combat) ; ancrée, elle les fabrique à
/// pleine vitesse et les paie dans les soutes du camp ; en route, sans atelier embarqué, ils attendent.
#[test]
fn crawlers_come_from_the_ark_and_combat_units_from_the_workshop() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    order(&mut w, O_ARK_QUEUE, &[id, U_CH_FURNACE as i32, 1]);
    assert_eq!(w.arks[0].queue, vec![(U_CH_FURNACE, 1)]);
    let furnaces = units(&w, U_CH_FURNACE).len();
    steps(&mut w, 400);
    assert!(!w.arks[0].paid && units(&w, U_CH_FURNACE).len() == furnaces, "en route : il attend l'ancrage");
    w.units.cold[ark].hold.clear();
    let h = units(&w, U_CH_HOLD)[0];
    let iron = crate::drones::has(&w.units.cold[h].hold, IRON_PLATE);
    let (bx, by) = anchored(&mut w, ark);
    // la soute du départ (le stock de départ à bord) collée à la base
    deploy_at(&mut w, h, bx, by + 3);
    steps(&mut w, DEPLOY_TICKS as u32 + 200);
    let hb = buildings(&w, B_T_HOLD)[0];
    steps(&mut w, factory_ticks(U_CH_FURNACE) + 60);
    assert_eq!(units(&w, U_CH_FURNACE).len(), furnaces + 1, "fabriqué à pleine vitesse");
    assert!(crate::drones::has(&w.buildings[hb].stash, IRON_PLATE) < iron, "payé dans la soute du camp");
    // l'usine de base refuse les chenillards, pas les unités de combat
    let s = buildings(&w, B_T_WORKSHOP)[0];
    let r = w.building_ref(s) as i32;
    order(&mut w, O_FACTORY_QUEUE, &[r, U_CH_DRILL as i32, 1]);
    assert!(w.buildings[s].queue.is_empty(), "pas de chenillard à l'atelier");
    order(&mut w, O_FACTORY_QUEUE, &[r, U_TRACKER as i32, 1]);
    assert_eq!(w.buildings[s].queue, vec![(U_TRACKER, 1)]);
}

/// Usine de base détruite : un chenillard atelier fabriqué par l'Arche la remplace, à sa place dans la base.
#[test]
fn a_lost_base_workshop_is_remade_by_the_ark() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    let (bx, by) = anchored(&mut w, ark);
    let s = buildings(&w, B_T_WORKSHOP)[0];
    remove_building(&mut w, s, true);
    steps(&mut w, 40);
    assert!(buildings(&w, B_T_WORKSHOP).is_empty());
    for &(it, n) in udef(U_CH_WORKSHOP).cost {
        crate::drones::put(&mut w.units.cold[ark].hold, it, n);
    }
    order(&mut w, O_ARK_QUEUE, &[id, U_CH_WORKSHOP as i32, 1]);
    steps(&mut w, factory_ticks(U_CH_WORKSHOP) + 60);
    let s = buildings(&w, B_T_WORKSHOP);
    assert_eq!(s.len(), 1, "usine de base refaite");
    assert_eq!(at(&w, s[0]), (bx, by));
}

/// Générateur de l'Arche détruit : reposé ARK_GEN_DELAY plus tard, tant qu'elle reste ancrée.
#[test]
fn a_lost_ark_generator_comes_back_later() {
    let (mut w, ark) = game();
    anchored(&mut w, ark);
    let d = buildings(&w, B_ARK_DOCK)[0];
    remove_building(&mut w, d, true);
    steps(&mut w, ARK_GEN_DELAY - 40);
    assert!(buildings(&w, B_ARK_DOCK).is_empty(), "pas tout de suite");
    steps(&mut w, 80);
    assert_eq!(buildings(&w, B_ARK_DOCK).len(), 1);
}

/// L'ancrage et le camp attelé passent la sauvegarde ; une sauvegarde du format 41 a des Arches en route.
#[test]
fn anchoring_survives_a_save() {
    let (mut w, ark) = game();
    let id = ark_id(&w, ark);
    let (bx, by) = anchored(&mut w, ark);
    let f = units(&w, U_CH_FURNACE)[0];
    deploy_at(&mut w, f, bx - 2, by);
    steps(&mut w, DEPLOY_TICKS as u32 + 300);
    let (x, y) = (w.units.x[ark], w.units.y[ark]);
    order(&mut w, O_MOVE, &[0, x + 30 * TILE, y, 1, id, x + 30 * TILE, y]);
    steps(&mut w, 100);
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde lue");
    assert_eq!(w2.hash(), w.hash());
    assert_eq!((w2.arks[0].anchor, w2.arks[0].bx, w2.arks[0].by, w2.arks[0].aboard), (w.arks[0].anchor, bx, by, w.arks[0].aboard));
    steps(&mut w, 300);
    steps(&mut w2, 300);
    assert_eq!(w2.hash(), w.hash(), "même suite");
    let w41 = crate::save::restore(&crate::save::write(&w, 41, &[])).expect("format 41");
    assert_eq!(w41.arks[0].anchor, ST_FREE);
    assert_eq!(w41.arks[0].aboard, Ref::default());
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
    assert!(!w.units.cold.iter().any(|c| c.pack == PACK_DEPLOYING));
}
