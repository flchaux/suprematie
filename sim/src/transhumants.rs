//! Les Transhumants : industrie montée sur des chenillards (voir docs/spec/races.md).
//!
//! - Chenillard : une unité qui porte un module (foreuse, fonderie, assembleur, raffinerie, générateur,
//!   soute, laboratoire, atelier, bastion). Ordre « Déployer » (O_DEPLOY) : immobile pendant
//!   DEPLOY_TICKS, il devient le bâtiment du module, posé sous lui (une foreuse cherche un gisement à
//!   3 cases au plus). Ordre « Replier » (O_PACK) sur le bâtiment : il redevient un chenillard, immobile
//!   pendant FOLD_TICKS ; le contenu du module retourne à la réserve, sa recette et le combustible du
//!   générateur restent dans le chenillard.
//! - Pas de tapis ni de bras : les bâtiments qui se touchent forment un réseau de transfert (transfert.rs) ; un
//!   objet va à n'importe quel destinataire du réseau, comme s'ils étaient collés (transfert direct, machines
//!   jumelles) ; la soute (un dépôt, avec son propre stock) alimente les fabricants du réseau. Repliée, la soute
//!   garde son stock à bord (`UnitCold::hold` du chenillard).
//! - Raclage : la foreuse nomade extrait neuf fois plus vite qu'un extracteur sur un gisement neuf, mais l'use vite
//!   (`World::wear`, ‰) : +15 ‰ toutes les 5 s de forage, jusqu'à 875 ‰ ; il se reconstitue cinq fois
//!   moins vite quand aucune foreuse nomade n'y travaille. La fonderie et la raffinerie nomades prennent deux fois
//!   plus de ressources brutes par fabrication (`data::RAW_MULT_TRANSH`) : le campement doit migrer souvent.
//! - Fonte mixte (`T_T_MIXED_ORE`) : la foreuse nomade tire du minerai métallique de tout gisement de fer ou de cuivre
//!   (`drill_output`) ; la fonderie nomade en fait des plaques de fer ou de cuivre (`mixed_recipe`).
//! - Améliorations : celles de l'Arche, des modules et des unités sont dans ameliorations.rs ; un module garde les
//!   siennes au repli et au déploiement.
//! - Recherche par relevés : chaque carré de 8 × 8 cases de carte (2 × 2 cases de vision) que l'équipe découvre
//!   donne un relevé à chacun de ses Transhumants, chaque ennemi détruit 4 par palier ; un laboratoire nomade qui
//!   n'en a pas en tire un des environs toutes les 2 s. Une unité de recherche coûte 3 relevés par palier.
//! - Race amphibie : l'Arche, ses remorques, les chenillards et les unités sont de la couche `Layer::Hover` (terre et
//!   eau) ; un module ne se déploie que sur la terre.
//! - Chariots de convoi et soute : voir chariots.rs.

use crate::buildings;
pub use crate::chariots::{carts_of, feed_crafters, haul_ok, haul_step, hitch, CARTS_PER_HOLD, HAUL_WAIT};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

pub const PACK_DEPLOYING: u8 = 1;
/// Plan d'un déploiement (`UnitCold::timer`) : sens choisi par le joueur.
const PLAN_CHOSEN: u16 = 0x100;
/// Plan strict (camp de l'Arche) : la place prévue ou rien, pas de repli sur la place libre la plus proche.
const PLAN_STRICT: u16 = 0x200;
/// `dir` de `Order::DeployAt` : déploiement strict (voir PLAN_STRICT), seulement pour le camp de l'Arche.
pub const DEPLOY_STRICT: u8 = 0x10;
/// Drapeau de `Order::DeployAt` : redéploiement d'un camp à la fin de l'ancrage de l'Arche (la règle du camp ne
/// s'applique pas : la configuration tenait au repli ; voir ancrage.rs).
pub const DEPLOY_CAMP: u8 = 0x20;
/// Plan d'un redéploiement de camp (`timer`).
const PLAN_CAMP: u16 = 0x400;
pub const PACK_FOLDING: u8 = 2;
/// Durées du déploiement et du repli (ticks).
pub const DEPLOY_TICKS: u16 = 300;
pub const FOLD_TICKS: u16 = 200;
/// Usure des gisements (‰) : toutes les WEAR_PERIOD ticks, elle monte de WEAR_STEP sous une foreuse nomade (plafond
/// WEAR_MAX : un gisement neuf rend neuf fois un extracteur, épuisé en cinq minutes environ, 1,125 fois) et redescend
/// de WEAR_RECOVER sans foreuse (25 minutes pour se reconstituer).
pub const WEAR_PERIOD: u32 = 100;
pub const WEAR_STEP: u16 = 15;
pub const WEAR_RECOVER: u16 = 3;
pub const WEAR_MAX: u16 = 875;
/// Débit d'une foreuse nomade sur un gisement neuf, en multiple d'un extracteur (la fonderie et la raffinerie nomades
/// prennent deux fois plus de ressources brutes : `data::RAW_MULT_TRANSH`). 9 depuis le 20 décembre 2026 (6 avant) : les
/// modules coûtent une fois et demie plus cher, et la foreuse rend une fois et demie plus pour que l'économie suive (à 6,
/// les bots des Transhumants manquaient 24 jalons sur les 8 parties de contrôle, contre 9 aux anciens prix).
pub const DRILL_FRESH: u32 = 9;
/// Débit (‰ d'un extracteur, avant ses améliorations de rendement) d'une foreuse à écumoire posée sur la lave : le double
/// d'un extracteur des Industriels sur un gisement normal (`gisements::ORE_SPEED`), sans usure ni épuisement.
pub const LAVA_SKIM: u32 = 2 * crate::gisements::ORE_SPEED;
/// Relevés par palier pour une unité de recherche ; relevés par palier d'un ennemi détruit.
pub const RELEVES_PER_TIER: i32 = 3;
pub const RELEVES_PER_KILL_TIER: i32 = 4;
/// Un laboratoire nomade sans relevés en tire un toutes les LAB_TRICKLE ticks.
pub const LAB_TRICKLE: u32 = 40;
/// Événement : un chenillard n'a pas pu se déployer [joueur, x, y, type d'unité].
pub const EV_DEPLOY_FAILED: i32 = 45;
/// Événement : un chenillard commence à se déployer (1) ou un module à se replier (2), pour le bruit des
/// vérins [x, y (sous-unités), type d'unité, joueur | phase << 8].
pub const EV_PACKING: i32 = 74;
/// Butin : un Transhumant qui détruit une unité ou un bâtiment ennemi en récupère une part du coût, versée
/// à sa réserve la plus proche : [x, y (sous-unités), joueur, objets récupérés].
pub const EV_LOOT: i32 = 49;
/// Part du coût de la victime prise en butin (%), arrondie au plus proche pour chaque objet.
pub const LOOT_PCT: u32 = 25;
/// Bâtiment détruit : pillé par l'unité des Transhumants la plus proche, à cette distance au plus (cases).
pub const LOOT_RANGE: i32 = 15;
/// Hydrocarbures de réserve au départ, à bord de la soute (le réservoir du générateur est plein en plus).
pub const START_FUEL_RESERVE: u16 = 40;
/// Poteaux relais qu'un générateur nomade peut avoir plantés en même temps.
pub const POLES_PER_GEN: usize = 3;
/// Arches qu'un joueur peut avoir en même temps (la première comprise ; recherche Arche de relève).
pub const ARKS_MAX: usize = 3;
/// Module posé depuis l'Arche déployée : il se construit en GROW_PCT % du temps de fabrication de son chenillard
/// (`grow`), son prix pris petit à petit toutes les GROW_PERIOD ticks dans les réserves à NEAR_SUPPLY cases de lui.
pub const GROW_PCT: u32 = 200;
/// Chariots de convoi offerts au départ, attelés à l'Arche (un seul avant le 20 décembre 2026).
pub const START_CARTS: usize = 3;
pub const GROW_PERIOD: u32 = 10;


/// Arches en jeu du joueur `p`.
pub fn arks_of(w: &World, p: u8) -> usize {
    w.arks.iter().filter_map(|a| w.unit(a.unit)).filter(|&s| w.units.owner[s] == p && w.units.kind[s] == U_ARK).count()
}

/// Arches du joueur `p` en jeu et dans les files de ses ateliers (en cours comprise).
pub fn arks_planned(w: &World, p: u8) -> usize {
    let queued: usize = w
        .buildings
        .iter()
        .filter(|b| b.alive && b.owner == p && b.def().class == BClass::Factory)
        .flat_map(|b| b.queue.iter())
        .filter(|q| q.0 == U_ARK)
        .map(|q| q.1 as usize)
        .sum();
    arks_of(w, p) + queued
}

#[inline]
pub fn is_transh(w: &World, p: u8) -> bool {
    w.players.get(p as usize).is_some_and(|pl| pl.race == RACE_TRANSH)
}

/// Chenillard qui se replie en ce bâtiment (NO_KIND : aucun).
pub fn chenillard_of(bkind: u16) -> u16 {
    UNITS.iter().position(|u| u.deploys == bkind).map_or(NO_KIND, |i| i as u16)
}

/// Départ : l'Arche seule, déjà déployée ; sa soute porte le stock de départ des Industriels, le prix des cinq
/// chenillards d'avant (deux foreuses, fonderie, soute, assembleur) et la réserve d'hydrocarbure ; START_CARTS chariots
/// de convoi attelés à elle, offerts.
pub fn place_start(w: &mut World, p: usize) {
    place_start_with(w, p, true);
}

/// Le même départ ; `deployed` faux : l'Arche reste repliée (missions de campagne).
pub fn place_start_with(w: &mut World, p: usize, deployed: bool) {
    let Some(a) = w.unit(w.players[p].commander).filter(|&a| w.units.kind[a] == U_ARK) else { return };
    let kit = [U_CH_DRILL, U_CH_DRILL, U_CH_FURNACE, U_CH_HOLD, U_CH_ASSEMBLER];
    let items = START_ITEMS.iter().chain(&[(HYDROCARBON, START_FUEL_RESERVE)]).chain(kit.iter().flat_map(|&k| udef(k).cost.iter()));
    for &(it, n) in items {
        crate::drones::put(&mut w.units.cold[a].hold, it, n);
    }
    for _ in 0..START_CARTS {
        crate::chariots::spawn_cart(w, crate::drones::Store::U(a));
    }
    if deployed {
        crate::ancrage::deploy_at_start(w, a);
    }
}

/// Module que l'Arche déployée peut faire poser : ceux qui ont un chenillard (pas le poteau, planté par les
/// générateurs, ni la balise, plantée par les éclaireurs).
#[inline]
pub fn buildable(bkind: u16) -> bool {
    bdef(bkind).race == RACE_TRANSH && bkind != B_ARK_DOCK && chenillard_of(bkind) != NO_KIND
}

/// Le joueur `owner` a-t-il la recherche du chenillard du module `bkind` (raffinerie : Raffinage nomade ; bastion :
/// Bastion) ? Un module ne se pose depuis l'Arche qu'avec elle, comme son chenillard ne se fabrique qu'avec elle
/// (20 décembre 2026 ; avant, la raffinerie et le bastion se posaient dès le départ).
pub fn module_researched(w: &World, owner: u8, bkind: u16) -> bool {
    let c = chenillard_of(bkind);
    c != NO_KIND && w.players.get(owner as usize).is_some_and(|p| p.has_tech(udef(c).tech))
}

/// Le module `bkind` se pose-t-il en (bx, by) depuis une Arche déployée du joueur ? Place libre (`can_place`), règle du
/// camp (module de production : collé au camp), et sinon à NEAR_SUPPLY cases au plus d'une Arche déployée.
pub fn build_ok(w: &World, owner: u8, bkind: u16, bx: i32, by: i32, dir: u8) -> bool {
    if !buildable(bkind) || !module_researched(w, owner, bkind) || !buildings::can_place(w, owner, bkind, bx, by, dir) {
        return false;
    }
    let (bw, bh) = buildings::dims(bkind, dir);
    let (cx, cy) = (bx * TILE + bw * TILE / 2, by * TILE + bh * TILE / 2);
    let r = (NEAR_SUPPLY * TILE) as i64;
    let near = w.arks.iter().any(|a| a.anchor == crate::ancrage::ST_ANCHORED && w.unit(a.unit).is_some_and(|s| w.units.owner[s] == owner && dist2(cx, cy, w.units.x[s], w.units.y[s]) <= r * r));
    near && crate::ancrage::camp_ok(w, owner, bkind, bx, by)
}

/// Aperçu de pose d'une file de bâtiments `kind` (fantôme du client) : un module des Transhumants qui se pose depuis
/// l'Arche (`buildable`) suit `build_ok` ; le reste, dont le poteau relais (planté par un générateur, voir `plant_pole`)
/// et la balise sismique, la règle de pose commune (`buildings::can_place_line`). (Avant le 20 décembre 2026, tout
/// bâtiment de la race passait par `build_ok`, qui refuse le poteau : le fantôme du poteau restait rouge, même collé au
/// générateur ; test `a_pole_preview_follows_the_common_rule`.)
pub fn preview_line(w: &World, owner: u8, kind: u16, cells: &[(i32, i32, u8)]) -> Vec<bool> {
    if buildable(kind) {
        return cells.iter().map(|&(x, y, d)| build_ok(w, owner, kind, x, y, d & 3)).collect();
    }
    buildings::can_place_line(w, owner, kind, cells)
}

/// Ordre de pose d'un module des Transhumants (`O_BUILD` donné à une Arche) : posé en chantier s'il se pose là
/// (`build_ok`) ; il se construit ensuite seul (`grow`).
pub fn order_build(w: &mut World, owner: u8, bkind: u16, bx: i32, by: i32, dir: u8) {
    if !build_ok(w, owner, bkind, bx, by, dir & 3) {
        return;
    }
    let Some(b) = buildings::place_building(w, owner, bkind, bx, by, dir & 3) else { return };
    let bb = &mut w.buildings[b];
    // sens choisi par le joueur : l'orientation automatique ne le change plus
    bb.turn = 1;
    if let Err(p) = w.active.binary_search(&(b as u32)) {
        w.active.insert(p, b as u32);
    }
}

/// Construction d'un module posé (appelée par `update_buildings`, toutes les GROW_PERIOD ticks) : il avance d'une part
/// et prend la part de son prix qui y correspond. Relié au camp d'une Arche déployée (`ancrage::linked`) : dans les
/// réserves à NEAR_SUPPLY cases de lui (soute du camp, soutes), la plus proche d'abord ; sinon, dans ce que les chariots
/// lui ont apporté (`Building::stash`, voir `chariots::supply`). S'il manque quelque chose, il attend.
pub fn grow(w: &mut World, b: usize) {
    w.buildings[b].wake = w.tick + GROW_PERIOD;
    let kind = w.buildings[b].kind;
    if !buildable(kind) {
        return;
    }
    let def = bdef(kind);
    let owner = w.buildings[b].owner;
    let work = (def.build.max(1) as u64 * 20 * GROW_PCT as u64 / 100).max(1);
    let delta = ((GROW_PERIOD as u64 * BUILD_FULL as u64 * w.players[owner as usize].build_mult.max(1) as u64 / 100) / work).max(1) as u32;
    let bb = &w.buildings[b];
    let p2 = (bb.build + delta).min(BUILD_FULL);
    let (cx, cy) = bb.center();
    let mut need = [0u16; 4];
    for (k, &(_, n)) in def.cost.iter().enumerate() {
        let total = (n as u64 * p2 as u64).div_ceil(BUILD_FULL as u64) as u16;
        need[k] = total.saturating_sub(bb.paid[k]);
    }
    let part: Vec<(u8, u16)> = def.cost.iter().enumerate().filter(|&(k, _)| need[k] > 0).map(|(k, &(it, _))| (it, need[k])).collect();
    // relié au camp : ce que les chariots lui ont apporté d'abord (il a pu être hors du camp), le reste dans les réserves
    let paid = part.is_empty()
        || if !crate::ancrage::rule_on(w, owner) || crate::ancrage::linked(w, b) {
            let own: Vec<(u8, u16)> = part.iter().map(|&(it, n)| (it, n.min(crate::drones::has(&w.buildings[b].stash, it)))).collect();
            let rest: Vec<(u8, u16)> = part.iter().zip(&own).map(|(&(it, n), &(_, k))| (it, n - k)).filter(|&(_, n)| n > 0).collect();
            let ok = rest.is_empty() || crate::ameliorations::pay(w, owner, cx, cy, &rest);
            if ok {
                pay_site(&mut w.buildings[b].stash, &own);
            }
            ok
        } else {
            pay_site(&mut w.buildings[b].stash, &part)
        };
    if !paid {
        w.buildings[b].stalled = true;
        return;
    }
    for (k, n) in need.iter().enumerate().take(def.cost.len()) {
        w.buildings[b].paid[k] += n;
    }
    let bb = &mut w.buildings[b];
    bb.stalled = false;
    bb.hp = (bb.hp + buildings::site_hp_gain(def.hp, bb.build, p2)).min(def.hp);
    bb.build = p2;
    if p2 < BUILD_FULL {
        return;
    }
    buildings::complete_building(w, b);
    if def.class == BClass::Extractor {
        let (bx, by) = (w.buildings[b].x, w.buildings[b].y);
        let (bw, bh) = buildings::dims(kind, 0);
        w.buildings[b].link = spot_under(w, bx, by, bw, bh);
        let raw = w.buildings[b].recipe;
        w.buildings[b].recipe = drill_output(w, owner, raw);
    }
    if def.class == BClass::Factory {
        set_rally(w, b);
    }
    orient(w, b);
    for o in glued(w, b) {
        orient(w, o);
    }
}

/// Chantier hors du camp : prend `part` dans ce que les chariots lui ont apporté, tout ou rien.
fn pay_site(stash: &mut [u16], part: &[(u8, u16)]) -> bool {
    if part.iter().any(|&(it, n)| crate::drones::has(stash, it) < n) {
        return false;
    }
    for &(it, n) in part {
        crate::drones::take(stash, it, n);
    }
    true
}

/// Ce qui manque encore au chantier `b` (prix moins ce qu'il a payé et ce que les chariots lui ont déjà apporté) ;
/// vide pour un bâtiment terminé ou qui n'est pas un module posé.
pub fn site_need(w: &World, b: usize) -> Vec<(u8, u16)> {
    let bb = &w.buildings[b];
    if bb.complete() || !buildable(bb.kind) {
        return Vec::new();
    }
    bb.def()
        .cost
        .iter()
        .enumerate()
        .map(|(k, &(it, n))| (it, n.saturating_sub(bb.paid[k]).saturating_sub(crate::drones::has(&bb.stash, it))))
        .filter(|&(_, n)| n > 0)
        .collect()
}

/// Ordre « Déployer » sur un chenillard.
pub fn start_deploy(w: &mut World, s: usize) {
    if udef(w.units.kind[s]).deploys == NO_KIND || w.units.cold[s].pack == PACK_FOLDING {
        return;
    }
    crate::units::clear_orders(w, s);
    if w.units.cold[s].pack == PACK_DEPLOYING {
        // second ordre : annule
        w.units.cold[s].pack = 0;
    } else {
        begin_deploy(w, s, None, 0);
    }
}

/// Début d'un déploiement : fin prévue, emplacement et sens du module (le plan), que le chenillard rejoint
/// pendant l'animation pour finir exactement sur le module posé. `at` : centre du module voulu (placement
/// choisi par le joueur ; sinon, ou s'il n'est plus libre, la place libre la plus proche) ; `dir` : sens
/// choisi + 1 (0 : sens automatique), plus DEPLOY_STRICT : la place voulue ou rien (le chenillard reste replié). Plan :
/// `work` = (x + 1) | y << 16 de l'emplacement (0 : aucun, le chenillard reste sur place), `timer` = sens + 1, plus
/// PLAN_CHOSEN si le joueur l'a choisi, PLAN_STRICT pour un déploiement strict.
fn begin_deploy(w: &mut World, s: usize, at: Option<(i32, i32)>, dir: u8) {
    let strict = dir & DEPLOY_STRICT != 0;
    let camp = dir & DEPLOY_CAMP != 0;
    let dir = dir & 7;
    let end = w.tick + (if crate::ameliorations::quick(w.units.cold[s].mods & 0xffff) { DEPLOY_TICKS / 2 } else { DEPLOY_TICKS }) as u32;
    let (kind, owner) = (w.units.kind[s], w.units.owner[s]);
    let bkind = udef(kind).deploys;
    let (bw, bh) = buildings::dims(bkind, 0);
    let mods = w.units.cold[s].mods;
    let wanted = at.map(|(x, y)| (x / TILE - bw / 2, y / TILE - bh / 2)).filter(|&(bx, by)| deploy_ok(w, owner, bkind, bx, by, mods, camp));
    let plan = if strict { wanted } else { wanted.or_else(|| deploy_spot(w, owner, bkind, mods, w.units.x[s], w.units.y[s])) };
    if strict && plan.is_none() {
        // place prise ou impossible : il reste replié
        return;
    }
    let (work, timer) = match plan {
        Some((bx, by)) => {
            let cur = (((w.units.facing[s] as u32 + 8192) / 16384) & 3) as u8;
            let raw = if bdef(bkind).class == BClass::Extractor { drill_output(w, owner, lava_or_deposit(w, bx, by)) } else { 0 };
            let recipe = if bdef(bkind).class == BClass::Extractor { raw } else { w.units.cold[s].pack_recipe };
            let (d, chosen) = if dir > 0 { ((dir - 1) & 3, PLAN_CHOSEN) } else { (best_dir(w, owner, bkind, recipe, bx, by, cur), 0) };
            ((bx as u32 + 1) | (by as u32) << 16, d as u16 + 1 + chosen + if strict { PLAN_STRICT } else { 0 } + if camp { PLAN_CAMP } else { 0 })
        }
        None => (0, 0),
    };
    let c = &mut w.units.cold[s];
    c.pack = PACK_DEPLOYING;
    c.ready_tick = end;
    c.work = work;
    c.timer = timer;
    w.ev(EV_PACKING, w.units.x[s], w.units.y[s], kind as i32, owner as i32 | 1 << 8);
}

/// Pendant le déploiement : le chenillard glisse vers le centre de l'emplacement prévu et pivote vers le
/// sens du module (au plus une demi-vitesse et un quart de tour en 2 s).
fn align(w: &mut World, s: usize) {
    let c = &w.units.cold[s];
    if c.work == 0 || c.timer == 0 {
        return;
    }
    let (bx, by) = ((c.work & 0xffff) as i32 - 1, (c.work >> 16) as i32);
    let d = ((c.timer & !(PLAN_CHOSEN | PLAN_STRICT | PLAN_CAMP)) - 1) as u8 & 3;
    let bkind = udef(w.units.kind[s]).deploys;
    let (bw, bh) = buildings::dims(bkind, 0);
    let (tx, ty) = (bx * TILE + bw * TILE / 2, by * TILE + bh * TILE / 2);
    let step = (unit_speed(w.units.kind[s]) / 2).max(1);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.units.x[s] = x + (tx - x).clamp(-step, step);
    w.units.y[s] = y + (ty - y).clamp(-step, step);
    let want = buildings::bb_dir_angle(d) as u16;
    let diff = want.wrapping_sub(w.units.facing[s]) as i16 as i32;
    let turn = 400;
    w.units.facing[s] = w.units.facing[s].wrapping_add(diff.clamp(-turn, turn) as u16);
}

/// Chenillard en cours de déploiement ou de repli (appelé à chaque tick par `update_units`, avant les
/// ordres ; `ready_tick` : tick de fin). Renvoie vrai si l'unité ne doit pas agir ce tick (repli en
/// cours), ou si elle a disparu (déployée).
pub fn tick_unit(w: &mut World, s: usize) -> bool {
    // tourelle d'une Arche
    if crate::ameliorations::is_turret(w.units.kind[s]) {
        return crate::ameliorations::tick_turret(w, s);
    }
    match w.units.cold[s].pack {
        PACK_FOLDING => {
            if w.tick >= w.units.cold[s].ready_tick {
                w.units.cold[s].pack = 0;
                return false;
            }
            // un ordre donné pendant le repli attend la fin
            true
        }
        PACK_DEPLOYING => {
            if !w.units.cold[s].orders.is_empty() {
                // un nouvel ordre annule le déploiement
                w.units.cold[s].pack = 0;
                return false;
            }
            if w.tick >= w.units.cold[s].ready_tick {
                deploy(w, s);
                return !w.units.alive[s];
            }
            align(w, s);
            false
        }
        _ => false,
    }
}

/// Minerai d'une foreuse posée en (x, y) : celui du gisement, ou, sur la lave (écumoire), du fer pour commencer (elle
/// alterne ensuite fer et cuivre : `buildings::tick_extractor`).
fn lava_or_deposit(w: &World, x: i32, y: i32) -> u8 {
    let i = w.map.idx(x, y);
    if w.map.is_lava(i) {
        IRON_ORE
    } else {
        w.map.deposit[i]
    }
}

/// Emplacement du module d'un chenillard (améliorations `mods`) en (x, y) (sous-unités) : la place libre la plus
/// proche, à 3 cases au plus ; une foreuse doit couvrir un gisement (ou, avec l'écumoire, la lave).
fn deploy_spot(w: &World, owner: u8, bkind: u16, mods: u64, x: i32, y: i32) -> Option<(i32, i32)> {
    let (bw, bh) = buildings::dims(bkind, 0);
    let (bx, by) = (x / TILE - bw / 2, y / TILE - bh / 2);
    let mut best: Option<(i32, i32, i32)> = None;
    for dy in -3..=3 {
        for dx in -3..=3 {
            let d = dx * dx + dy * dy;
            if best.is_some_and(|b| b.0 <= d) {
                continue;
            }
            if deploy_ok(w, owner, bkind, bx + dx, by + dy, mods, false) {
                best = Some((d, bx + dx, by + dy));
            }
        }
    }
    best.map(|b| (b.1, b.2))
}

/// Le module `bkind` d'un chenillard (améliorations `mods`) peut-il se poser en (bx, by) ? Place libre
/// (`buildings::can_deploy`) et règle du camp de l'Arche (`ancrage::camp_ok`), sauf au redéploiement d'un camp.
pub fn deploy_ok(w: &World, owner: u8, bkind: u16, bx: i32, by: i32, mods: u64, camp: bool) -> bool {
    buildings::can_deploy(w, owner, bkind, bx, by, 0, mods) && (camp || crate::ancrage::camp_ok(w, owner, bkind, bx, by))
}

/// Déploie tout de suite le chenillard `s` en (bx, by) (usine de base de l'Arche ancrée) ; renvoie le bâtiment posé.
pub fn deploy_now(w: &mut World, s: usize, bx: i32, by: i32) -> Option<usize> {
    let id = w.unit_id(s);
    let c = &mut w.units.cold[s];
    c.work = (bx as u32 + 1) | (by as u32) << 16;
    c.timer = 1 + PLAN_STRICT + PLAN_CAMP;
    deploy(w, s);
    // (la case du chenillard peut déjà servir au mécano de l'atelier)
    if w.unit(id).is_some() {
        return None;
    }
    let o = w.map.occ[w.map.idx(bx, by)];
    (o != 0).then(|| (o - 1) as usize)
}

/// Indice du gisement sous l'emprise d'un bâtiment (NONE : aucun).
pub fn spot_under(w: &World, x: i32, y: i32, bw: i32, bh: i32) -> u32 {
    w.map.spots.iter().position(|s| s.kind != GEYSER && s.x >= x && s.y >= y && s.x + 2 <= x + bw && s.y + 2 <= y + bh).map_or(NONE, |i| i as u32)
}

/// Retire une unité sans mort ni épave (chenillard devenu bâtiment, tourelle rentrée à bord de l'Arche).
pub fn vanish(w: &mut World, s: usize) {
    let owner = w.units.owner[s] as usize;
    crate::units::clear_orders(w, s);
    w.units.alive[s] = false;
    w.units.free.push(s as u32);
    w.players[owner].unit_count = w.players[owner].unit_count.saturating_sub(1);
}

/// Fin du déploiement : le chenillard devient son module, ou reste chenillard s'il n'y a pas la place.
fn deploy(w: &mut World, s: usize) {
    let (kind, owner) = (w.units.kind[s], w.units.owner[s]);
    let bkind = udef(kind).deploys;
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let crawler = w.unit_id(s);
    w.units.cold[s].pack = 0;
    // le plan du début du déploiement s'il tient toujours, sinon la place libre la plus proche
    let (pw, pt) = (w.units.cold[s].work, w.units.cold[s].timer);
    let pmods = w.units.cold[s].mods;
    let camp = pt & PLAN_CAMP != 0;
    let planned = (pw != 0).then(|| ((pw & 0xffff) as i32 - 1, (pw >> 16) as i32)).filter(|&(bx, by)| deploy_ok(w, owner, bkind, bx, by, pmods, camp));
    // (plan strict : la place prévue ou rien ; il reste replié)
    let strict = pt & PLAN_STRICT != 0;
    let Some((bx, by)) = planned.or_else(|| if strict { None } else { deploy_spot(w, owner, bkind, pmods, x, y) }) else {
        if !strict {
            w.ev(EV_DEPLOY_FAILED, owner as i32, x, y, kind as i32);
        }
        return;
    };
    let Some(b) = buildings::place_module(w, owner, bkind, bx, by, 0, crate::ameliorations::own_mods(kind, pmods)) else {
        w.ev(EV_DEPLOY_FAILED, owner as i32, x, y, kind as i32);
        return;
    };
    let (hp, max) = (w.units.hp[s], w.max_hp(s).max(1));
    let (recipe, fuel) = (w.units.cold[s].pack_recipe, w.units.cold[s].pack_fuel);
    // Fonte mixte : une fonderie repliée sur les plaques au minerai de fer ou de cuivre revient au minerai métallique
    let recipe = if bkind == B_T_FURNACE { mixed_for(w, owner, recipe) } else { recipe };
    // soute : son stock replié redevient le stock du dépôt (Fonte mixte : son minerai de fer et de cuivre, métallique)
    let mut stock = std::mem::take(&mut w.units.cold[s].hold);
    if mixed_on(w, owner) {
        metal_stock(&mut stock);
    }
    let aboard = std::mem::take(&mut w.units.cold[s].aboard);
    let (mods, mod_job, mod_left) = (w.units.cold[s].mods, w.units.cold[s].mod_job, w.units.cold[s].mod_left);
    let stance = w.units.cold[s].stance & crate::postures::STANCE_MASK;
    let set = w.units.cold[s].pack_set;
    vanish(w, s);
    buildings::complete_building(w, b);
    let def = bdef(bkind);
    let bb = &mut w.buildings[b];
    // posture du module (atelier : celle de ses unités neuves ; voir postures.rs)
    if crate::postures::building_takes(bb, stance) {
        bb.stance = stance;
    }
    // (au-delà de ses emplacements, pour une soute : équipements des chariots rentrés, voir stow_carts)
    let own = crate::ameliorations::own_mods(kind, mods);
    bb.mods = own;
    bb.mod_job = mod_job;
    bb.mod_left = mod_left;
    bb.hp = ((def.hp as i64 * hp as i64 / max as i64) as i32).clamp(1, def.hp);
    if def.class == BClass::Crafter && recipe != RECIPE_NONE {
        bb.recipe = recipe;
        // recette fixée par le joueur (sinon automatique)
        bb.repeat = fuel != 0;
    }
    if def.class == BClass::Factory {
        // atelier : sa file repliée (NONE : en boucle)
        bb.repeat = aboard.iter().any(|e| e.0 == NONE);
        bb.queue = aboard.iter().filter(|e| e.0 != NONE).map(|&(k, n)| (k as u16, n as u16)).collect();
    }
    if def.class == BClass::Power {
        bb.fuel = fuel;
        w.power_dirty = true;
    }
    if def.class == BClass::Depot {
        bb.stash = stock;
    }
    if own != 0 {
        crate::ameliorations::applied(w, crate::ameliorations::Host::B(b));
    }
    // atelier : les épaves qu'il gardait à bord (son mécano est sorti avec lui : voir complete_building)
    if bkind == B_T_WORKSHOP {
        crate::mecano::unpack(w, crawler, b);
    }
    if bkind == B_T_HOLD {
        crate::chariots::unstow_carts(w, b, fuel, mods, &aboard);
    }
    if def.class == BClass::Extractor {
        let (bw, bh) = buildings::dims(bkind, 0);
        let spot = spot_under(w, bx, by, bw, bh);
        w.buildings[b].link = spot;
        // (sur la lave : pas de gisement, du fer pour commencer)
        let raw = if crate::ameliorations::on_lava(&w.buildings[b]) { IRON_ORE } else { w.buildings[b].recipe };
        w.buildings[b].recipe = drill_output(w, owner, raw);
    }
    // sens logique : celui du plan (le chenillard s'y est tourné), puis le module et ses voisins collés se
    // tournent selon leurs liaisons (à égalité, chacun garde le sien)
    if pt != 0 {
        w.buildings[b].dir = ((pt & !(PLAN_CHOSEN | PLAN_STRICT | PLAN_CAMP)) - 1) as u8 & 3;
        if def.class == BClass::Factory {
            set_rally(w, b);
        }
        // sens choisi par le joueur (placement) : l'orientation automatique ne le change plus
        if pt & PLAN_CHOSEN != 0 {
            w.buildings[b].turn = 1;
        }
    }
    orient(w, b);
    for o in glued(w, b) {
        orient(w, o);
    }
    // réglages du joueur gardés au repli (reglages.rs)
    crate::reglages::unpack_settings(w, b, set);
}

/// Modules des Transhumants du même joueur, terminés, collés à une face du bâtiment `b`, par indice croissant.
pub fn glued(w: &World, b: usize) -> Vec<usize> {
    let bb = &w.buildings[b];
    let owner = bb.owner;
    let (x, y) = (bb.x, bb.y);
    let (bw, bh) = bb.size();
    let (cx, cy) = bb.center();
    let mut near: Vec<usize> = Vec::new();
    w.grid.query_buildings(cx, cy, 5 * TILE, |o| {
        if o == b {
            return;
        }
        let ob = &w.buildings[o];
        if !ob.alive || ob.owner != owner || !ob.complete() || ob.def().race != RACE_TRANSH {
            return;
        }
        let (ow, oh) = ob.size();
        // collés par une face (pas seulement par un coin)
        let touch_x = (ob.x + ow == x || x + bw == ob.x) && ob.y < y + bh && y < ob.y + oh;
        let touch_y = (ob.y + oh == y || y + bh == ob.y) && ob.x < x + bw && x < ob.x + ow;
        if touch_x || touch_y {
            near.push(o);
        }
    });
    near.sort_unstable();
    near
}

/// Recettes qu'un assembleur des Transhumants prend de lui-même, de la plus utile à la moins utile : ce que coûtent
/// leurs modules, unités et améliorations (pas les paquets de recherche : ils cherchent avec des relevés).
const AUTO_ASSEMBLY: [&str; 6] = ["gear", "cable", "circuit", "ammo", "engine", "processor"];

/// Assembleur des Transhumants terminé sans recette (fin du déploiement d'un chenillard sans recette à bord ; à la
/// place des machines jumelles, voir `twins::adopt_twin_recipe`) : deux assembleurs voisins ne prennent pas d'eux-mêmes
/// la même recette. Voisins : les assembleurs collés et ceux de son réseau de transfert (bâtiments collés de proche en
/// proche, parcourus ici sans attendre le recalcul de `World::tnets`). Si l'un d'eux a une recette, il prend la
/// première recette permise d'`AUTO_ASSEMBLY` qu'aucun ne fait, en recette automatique (pas fixée par le joueur) ;
/// s'il n'en reste aucune, il reste sans recette. Sans voisin qui fabrique, il reste sans recette, comme avant.
pub fn auto_assembler_recipe(w: &mut World, b: usize) {
    // réseau du nouvel assembleur : parcours en largeur des modules collés (ou de part et d'autre d'une allée)
    let mut seen = vec![false; w.buildings.len()];
    seen[b] = true;
    let mut todo = vec![b];
    let mut taken = [false; RECIPES.len()];
    let mut any = false;
    while let Some(m) = todo.pop() {
        for o in crate::transfert::neighbours(w, m) {
            if seen[o] {
                continue;
            }
            seen[o] = true;
            todo.push(o);
            let ob = &w.buildings[o];
            if ob.def().class == BClass::Crafter && ob.def().crafter == Crafter::Assembler && ob.recipe != RECIPE_NONE {
                taken[ob.recipe as usize] = true;
                any = true;
            }
        }
    }
    if !any {
        return;
    }
    let p = &w.players[w.buildings[b].owner as usize];
    let pick = AUTO_ASSEMBLY.iter().filter_map(|k| RECIPES.iter().position(|r| r.key == *k)).find(|&r| !taken[r] && RECIPES[r].crafter == Crafter::Assembler && p.has_tech(RECIPES[r].tech));
    let Some(r) = pick else {
        return;
    };
    let bb = &mut w.buildings[b];
    bb.recipe = r as u8;
    bb.repeat = false;
    bb.wake = 0;
    buildings::wake_watchers(w, b);
}

/// Intérêt d'une case devant la face avant du module `b` (orientation automatique) : un voisin qui reçoit
/// ce que le module produit (foreuse, fabricant) attire la face avant ; une usine veut une sortie libre ;
/// les autres modules se tournent vers le côté dégagé.
fn front_score(w: &World, me: usize, owner: u8, kind: u16, recipe: u8, fx: i32, fy: i32) -> i32 {
    if !w.map.inside(fx, fy) {
        return -3;
    }
    let class = bdef(kind).class;
    let i = w.map.idx(fx, fy);
    let o = w.map.occ[i];
    if o == 0 {
        let free = w.map.passable(fx, fy, crate::units::pass_mask(Layer::Land));
        return match (class, free) {
            (BClass::Factory, true) => 4,
            (_, true) => 1,
            _ => -2,
        };
    }
    if (o - 1) as usize == me {
        return 0;
    }
    let nb = &w.buildings[(o - 1) as usize];
    if nb.owner != owner || !nb.alive {
        return -2;
    }
    let nc = nb.def().class;
    match class {
        // foreuse : son minerai va à une fonderie, une raffinerie, une soute (ou un générateur pour l'hydrocarbure)
        BClass::Extractor => {
            let raw = recipe;
            let takes = match nc {
                BClass::Depot => true,
                BClass::Crafter => matches!((nb.def().crafter, raw), (Crafter::Furnace, IRON_ORE | COPPER_ORE | SILICON | METAL_ORE) | (Crafter::Refinery, HYDROCARBON | CRYSTAL)),
                BClass::Power => raw == HYDROCARBON,
                _ => false,
            };
            if takes {
                10
            } else {
                -1
            }
        }
        // fabricant : son produit va à la soute, à l'atelier, ou à un fabricant dont la recette l'utilise
        BClass::Crafter => {
            let out = if recipe == RECIPE_NONE { 0 } else { RECIPES[recipe as usize].output.0 };
            let takes = match nc {
                BClass::Depot | BClass::Factory => true,
                BClass::Crafter => out != 0 && nb.recipe != RECIPE_NONE && RECIPES[nb.recipe as usize].inputs.iter().any(|x| x.0 == out),
                BClass::Power => out == FUEL,
                _ => false,
            };
            if takes {
                10
            } else {
                -1
            }
        }
        // atelier : les unités sortent par l'avant
        BClass::Factory => -6,
        _ => -1,
    }
}

/// Oriente un module déployé (ils sont carrés : tourner ne change pas l'emprise) dans le sens le plus
/// logique d'après ses voisins (voir `front_score`) ; à égalité, il garde son sens. Le point de
/// ralliement d'un atelier suit sa sortie.
pub fn orient(w: &mut World, b: usize) {
    let bb = &w.buildings[b];
    // `turn` = 1 : sens choisi par le joueur au placement, gardé
    if !bb.alive || bb.def().race != RACE_TRANSH || bb.turn == 1 {
        return;
    }
    let (bw, bh) = bb.size();
    if bw != bh {
        return;
    }
    let (x, y, cur) = (bb.x, bb.y, bb.dir & 3);
    let d = best_dir_at(w, b, bb.owner, bb.kind, bb.recipe, x, y, cur);
    if d == cur {
        return;
    }
    w.buildings[b].dir = d;
    if w.buildings[b].def().class == BClass::Factory {
        set_rally(w, b);
    }
    w.buildings_version = w.buildings_version.wrapping_add(1);
}

/// Point de ralliement d'un atelier : trois cases devant sa sortie.
fn set_rally(w: &mut World, b: usize) {
    w.buildings[b].rally = default_rally(&w.buildings[b]);
}

/// Ralliement par défaut d'un atelier : trois cases devant sa face de sortie.
pub fn default_rally(bb: &Building) -> (i32, i32) {
    let (bw, bh) = bb.size();
    let d = bb.dir & 3;
    let (fx, fy) = buildings::front_tile(bb.x, bb.y, bw, bh, d);
    let (dx, dy) = crate::belts::DIRS[d as usize];
    (fx * TILE + TILE / 2 + dx * TILE * 3, fy * TILE + TILE / 2 + dy * TILE * 3)
}

/// Sens le plus logique d'un module de type `kind` posé en (x, y) (voir `front_score`) ; à égalité, `cur`.
fn best_dir(w: &World, owner: u8, kind: u16, recipe: u8, x: i32, y: i32, cur: u8) -> u8 {
    best_dir_at(w, usize::MAX, owner, kind, recipe, x, y, cur)
}

#[allow(clippy::too_many_arguments)]
fn best_dir_at(w: &World, me: usize, owner: u8, kind: u16, recipe: u8, x: i32, y: i32, cur: u8) -> u8 {
    let (bw, bh) = buildings::dims(kind, 0);
    let mut best = (i32::MIN, cur);
    for d in [cur, 0, 1, 2, 3] {
        let n = buildings::front_count(bw, bh, d);
        let score: i32 = (0..n)
            .map(|k| {
                let (fx, fy) = buildings::front_tile_k(x, y, bw, bh, d, k);
                front_score(w, me, owner, kind, recipe, fx, fy)
            })
            .sum();
        if score > best.0 {
            best = (score, d);
        }
    }
    best.1
}

/// Ordre « déployer ici » : le chenillard roule jusqu'au point (x, y), puis se déploie (ses ordres suivants
/// sont abandonnés : il devient un bâtiment). Bloqué en route, il se déploie là où il est.
pub fn deploy_at(w: &mut World, s: usize, x: i32, y: i32, dir: u8) {
    let arrived = crate::units::steer(w, s, x, y, x, y, TILE / 3);
    if !arrived && w.units.cold[s].stuck <= 100 {
        return;
    }
    crate::units::clear_orders(w, s);
    begin_deploy(w, s, Some((x, y)), dir);
}

/// Ordre « Replier » sur un module déployé : il redevient un chenillard (son identifiant ; None : pas replié).
pub fn fold(w: &mut World, b: usize) -> Option<u32> {
    let bb = &w.buildings[b];
    if !bb.alive || !bb.complete() || bb.upgrade > 0 || bb.def().race != RACE_TRANSH {
        return None;
    }
    let ukind = chenillard_of(bb.kind);
    if ukind == NO_KIND {
        return None;
    }
    let owner = bb.owner as usize;
    if w.players[owner].unit_count >= UNIT_CAP {
        return None;
    }
    let def = bb.def();
    let (cx, cy) = bb.center();
    let ratio = (bb.hp as i64 * 1000 / def.hp.max(1) as i64) as i32;
    let recipe = if def.class == BClass::Crafter { bb.recipe } else { RECIPE_NONE };
    // gardé à bord : combustible d'un générateur ; fabricant : recette fixée par le joueur (1)
    let fuel = match def.class {
        BClass::Power => bb.fuel,
        BClass::Crafter => bb.repeat as i32,
        _ => 0,
    };
    // le contenu du module est remboursé (dépôt le plus proche, sans plafond) ; le stock d'une soute
    // reste à bord du chenillard
    let mut refund: Vec<(u8, i32)> = Vec::new();
    if def.class == BClass::Crafter && recipe != RECIPE_NONE {
        let r = &RECIPES[recipe as usize];
        for (k, &(it, _)) in r.inputs.iter().enumerate() {
            refund.push((it, bb.inv[k] as i32));
        }
        refund.push((r.output.0, bb.out as i32));
    }
    if def.class == BClass::Extractor && bb.recipe != 0 && bb.recipe != RECIPE_NONE {
        refund.push((bb.recipe, bb.out as i32));
    }
    // atelier : sa file reste à bord, l'unité en cours est rendue (pas une réparation : voir mecano::stow)
    let mut list: Vec<(u32, u32)> = Vec::new();
    let fixing = bb.kind == B_T_WORKSHOP && crate::mecano::repairing(w, b).is_some();
    let bb = &w.buildings[b];
    if def.class == BClass::Factory {
        if let (true, false, Some(&(k, _))) = (bb.working, fixing, bb.queue.first()) {
            refund.extend(udef(k).cost.iter().map(|&(it, n)| (it, n as i32)));
        }
        list.extend(bb.queue.iter().map(|&(k, n)| (k as u32, n as u32)));
        if bb.repeat {
            list.push((NONE, 1));
        }
    }
    // posture du module, gardée par le chenillard (postures.rs)
    let stance = w.buildings[b].stance;
    // réglages du joueur (cadence et fragments d'énergie, priorité, pause, ralliement) : gardés par le chenillard
    let set = crate::reglages::pack_settings(w, b);
    // soute : ses chariots de convoi rentrent avec elle (nombre gardé à bord, dans `pack_fuel`)
    let mut carts = crate::chariots::Stowed { n: 0, mods: 0, routes: Vec::new() };
    if w.buildings[b].kind == B_T_HOLD {
        carts = crate::chariots::stow_carts(w, b);
        list = std::mem::take(&mut carts.routes);
    }
    let aboard = if def.class == BClass::Depot { std::mem::take(&mut w.buildings[b].stash) } else { Vec::new() };
    for (it, n) in w.buildings[b].stash.iter().enumerate() {
        if *n > 0 {
            refund.push((it as u8, *n as i32));
        }
    }
    // atelier : l'équipement payé de l'unité en cours est rendu
    let kit = std::mem::take(&mut w.buildings[b].kit);
    if kit != 0 {
        crate::gabarits::refund(w, owner as u8, cx, cy, kit);
    }
    let around = glued(w, b);
    let (mods, mod_job, mod_left) = (w.buildings[b].mods, w.buildings[b].mod_job, w.buildings[b].mod_left);
    // atelier : son mécano monte à bord, ses épaves déposées attendent le chenillard
    let shop = w.buildings[b].kind == B_T_WORKSHOP;
    if shop {
        crate::mecano::stow(w, b);
    }
    buildings::remove_building(w, b, false);
    for o in around {
        orient(w, o);
    }
    for (it, n) in refund {
        if n > 0 && (it as usize) < NUM_ITEMS {
            crate::drones::refund(w, owner as u8, cx, cy, it, n as u32);
        }
    }
    // (sur la terre ; un module posé sur la lave laisse son chenillard sur la lave, qu'il traverse)
    let m = crate::units::pass_mask(Layer::Land) | crate::map::P_LAVA;
    let (x, y) = buildings::free_spot_near(w, cx, cy, m);
    let id = w.spawn_unit(ukind, owner as u8, x, y);
    if let Some(s) = w.unit(id) {
        crate::postures::give(w, s, stance);
        let max = w.max_hp(s);
        let c = &mut w.units.cold[s];
        c.pack = PACK_FOLDING;
        c.ready_tick = w.tick + (if crate::ameliorations::quick(mods & 0xffff) { FOLD_TICKS / 2 } else { FOLD_TICKS }) as u32;
        c.pack_recipe = recipe;
        c.pack_fuel = if ukind == U_CH_HOLD { carts.n } else { fuel };
        c.hold = aboard;
        c.aboard = list;
        c.mods = mods | carts.mods;
        c.mod_job = mod_job;
        c.mod_left = mod_left;
        c.pack_set = set;
        w.units.hp[s] = ((max as i64 * ratio as i64 / 1000) as i32).clamp(1, max);
        w.ev(EV_PACKING, x, y, ukind as i32, owner as i32 | 2 << 8);
    } else {
        // (pas de chenillard : ses fragments d'énergie reviennent au joueur)
        w.players[owner].shards += ((set[0] >> 9) & 0xff) as u32;
    }
    if shop {
        crate::mecano::stowed(w, if w.unit(id).is_some() { id } else { NONE });
    }
    w.unit(id).map(|_| id)
}

/// Poteaux relais plantés par le générateur nomade ou l'Arche déployée `g` (leur `link` est sa référence), par indice
/// croissant.
pub fn poles_of(w: &World, g: usize) -> Vec<usize> {
    let r = w.building_ref(g);
    (0..w.buildings.len()).filter(|&i| w.buildings[i].alive && w.buildings[i].kind == B_T_POLE && w.buildings[i].link == r).collect()
}

/// Un poteau sur la case (x, y) serait-il relié au générateur `g` ou à l'un de ses poteaux (portée de
/// liaison du poteau, de centre à centre) ?
pub fn pole_in_reach(w: &World, g: usize, x: i32, y: i32) -> bool {
    let reach = bdef(B_T_POLE).connect as i64 * TILE as i64;
    let (px, py) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
    std::iter::once(g).chain(poles_of(w, g)).any(|b| {
        let (cx, cy) = w.buildings[b].center();
        dist2(px, py, cx, cy) <= reach * reach
    })
}

/// Le générateur nomade ou l'Arche déployée `g` plante un poteau relais sur la case (x, y) : tout de suite, sans coût,
/// s'il en a moins que sa limite (`ameliorations::poles_max` : POLES_PER_GEN, plus avec les lignes), si la case est libre
/// et à portée de lui ou d'un de ses poteaux.
pub fn plant_pole(w: &mut World, g: usize, x: i32, y: i32) -> bool {
    let gb = &w.buildings[g];
    if !gb.alive || !planter(gb.kind) || !gb.complete() {
        return false;
    }
    let owner = gb.owner;
    if poles_of(w, g).len() >= crate::ameliorations::poles_max(&w.buildings[g]) || !pole_in_reach(w, g, x, y) {
        return false;
    }
    let Some(b) = buildings::place_building(w, owner, B_T_POLE, x, y, 0) else { return false };
    buildings::complete_building(w, b);
    w.buildings[b].link = w.building_ref(g);
    true
}

/// Plante des poteaux relais : le générateur nomade, et l'Arche déployée (le générateur du campement).
pub fn planter(kind: u16) -> bool {
    kind == B_T_GENERATOR || kind == B_ARK_DOCK
}

/// Le générateur nomade ou l'Arche déployée `g` s'en va (replié, détruit ou démonté) : il rembarque ses poteaux.
pub fn pull_poles(w: &mut World, g: usize) {
    for b in poles_of(w, g) {
        buildings::remove_building(w, b, false);
    }
}

/// Vitesse (‰) d'une foreuse nomade : neuf fois un extracteur (DRILL_FRESH), moins l'usure de son gisement ; sur la lave,
/// avec l'écumoire, LAVA_SKIM (rien sans elle).
pub fn drill_speed(w: &World, b: usize) -> u32 {
    let bb = &w.buildings[b];
    if crate::ameliorations::on_lava(bb) {
        let skim = if crate::ameliorations::spec(bb) == crate::ameliorations::M_DRILL_LAVA { LAVA_SKIM } else { 0 };
        return skim * crate::ameliorations::module_speed(bb) / 100;
    }
    let spot = w.buildings[b].link;
    let wear = if spot == NONE { 0 } else { w.wear.get(spot as usize).copied().unwrap_or(0) as u32 };
    DRILL_FRESH * (1000 - crate::ameliorations::wear_felt(&w.buildings[b], wear)) * crate::ameliorations::module_speed(&w.buildings[b]) / 100
}

/// Ce que donne une foreuse nomade du joueur `p` sur un gisement `raw` : le minerai du gisement, ou, avec la Fonte
/// mixte (`T_T_MIXED_ORE`), du minerai métallique sur un gisement de fer ou de cuivre. Hydrocarbure, silicium et
/// cristal ne changent pas.
pub fn drill_output(w: &World, p: u8, raw: u8) -> u8 {
    if is_metal(raw) && w.players.get(p as usize).is_some_and(|pl| pl.has_tech(T_T_MIXED_ORE)) {
        METAL_ORE
    } else {
        raw
    }
}

/// Le gisement `deposit` convient-il à une foreuse du joueur `p` qui donnait `ore` (camp de l'Arche) : le même
/// minerai, ou, avec la Fonte mixte, n'importe quel gisement de fer ou de cuivre pour une foreuse de métal.
pub fn ore_fits(w: &World, p: u8, deposit: u8, ore: u8) -> bool {
    deposit == ore || (is_metal(deposit) && is_metal(ore) && drill_output(w, p, deposit) == METAL_ORE)
}

/// Foreuse nomade `b` : son produit suit les recherches de son joueur (Fonte mixte acquise : fer et cuivre deviennent
/// du minerai métallique, y compris ce qui attend en sortie). Appelé à chacun de ses passages et à la fin d'une recherche.
pub fn refresh_drill(w: &mut World, b: usize) {
    let bb = &w.buildings[b];
    if bb.kind != B_T_DRILL || !is_metal(bb.recipe) || bb.recipe == METAL_ORE {
        return;
    }
    let out = drill_output(w, bb.owner, bb.recipe);
    if out != bb.recipe {
        w.buildings[b].recipe = out;
        w.buildings[b].wake = 0;
        w.buildings_version = w.buildings_version.wrapping_add(1);
    }
}

/// Le joueur `p` vient d'acquérir une recherche : avec la Fonte mixte, tout passe au minerai métallique tout de suite,
/// sans action du joueur (voir « Fonte mixte » dans docs/spec/races.md) :
/// - ses foreuses nomades déployées (`refresh_drill`) ;
/// - ses fonderies nomades sur les plaques de fer ou de cuivre (posées, en chantier, en plan, repliées) et l'Arche
///   déployée qui en fond : même plaque, au minerai métallique (`mixed_of`), recette fixée à la main comprise (elle
///   garde son verrou) ; le minerai déjà chargé compte comme minerai métallique ;
/// - le minerai de fer et de cuivre de ses soutes, de son Arche, de ses chariots et de ses soutes repliées devient du
///   minerai métallique (un pour un) : sans cela, plus aucune fonderie ne le prenait.
pub fn tech_learned(w: &mut World, p: u8, t: u8) {
    if t != T_T_MIXED_ORE {
        return;
    }
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || bb.owner != p {
            continue;
        }
        match bb.kind {
            B_T_DRILL => refresh_drill(w, b),
            B_T_FURNACE => {
                let r = mixed_of(bb.recipe);
                if r != bb.recipe {
                    let bb = &mut w.buildings[b];
                    bb.recipe = r;
                    bb.wake = 0;
                    buildings::wake_watchers(w, b);
                    w.buildings_version = w.buildings_version.wrapping_add(1);
                }
            }
            _ if bb.def().class == BClass::Depot && bb.def().race == RACE_TRANSH || bb.kind == B_ARK_DOCK => {
                metal_stock(&mut w.buildings[b].stash);
                w.buildings[b].wake = 0;
            }
            _ => {}
        }
    }
    for g in w.ghosts.iter_mut().filter(|g| g.owner == p && g.kind == B_T_FURNACE) {
        g.recipe = mixed_of(g.recipe);
    }
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != p {
            continue;
        }
        metal_stock(&mut w.units.cold[s].hold);
        if w.units.kind[s] == U_CH_FURNACE {
            w.units.cold[s].pack_recipe = mixed_of(w.units.cold[s].pack_recipe);
        }
    }
    for i in 0..w.arks.len() {
        let mine = w.unit(w.arks[i].unit).is_some_and(|s| w.units.owner[s] == p);
        let c = w.arks[i].craft;
        if mine && c != 0 {
            w.arks[i].craft = mixed_of(c - 1) + 1;
        }
    }
}

/// Le joueur `p` a-t-il la Fonte mixte ?
#[inline]
pub fn mixed_on(w: &World, p: u8) -> bool {
    w.players.get(p as usize).is_some_and(|pl| pl.has_tech(T_T_MIXED_ORE))
}

/// Recette de fonderie nomade `r` pour le joueur `p` : avec la Fonte mixte, la plaque de fer ou de cuivre vient du
/// minerai métallique (`mixed_of`), le minerai de fer et de cuivre n'existant plus pour lui ; sans elle, `r`.
pub fn mixed_for(w: &World, p: u8, r: u8) -> u8 {
    if mixed_on(w, p) {
        mixed_of(r)
    } else {
        r
    }
}

/// Passage de la soute ou de l'Arche déployée `b` d'un Transhumant qui a la Fonte mixte : le minerai de fer et de
/// cuivre arrivé depuis (chariot, soute dépliée, sauvegarde d'avant le 31 décembre 2026) devient du minerai métallique,
/// et une fonderie de son réseau encore sur les plaques au minerai de fer ou de cuivre passe au minerai métallique.
/// Rien à faire d'ordinaire : deux lectures du stock, une recette par fonderie.
pub fn mixed_sweep(w: &mut World, b: usize, near: &[usize]) {
    if !mixed_on(w, w.buildings[b].owner) {
        return;
    }
    let st = &w.buildings[b].stash;
    if crate::drones::has(st, IRON_ORE) > 0 || crate::drones::has(st, COPPER_ORE) > 0 {
        metal_stock(&mut w.buildings[b].stash);
    }
    // l'Arche déployée qui fond des plaques au minerai de fer ou de cuivre
    if w.buildings[b].kind == B_ARK_DOCK {
        let rf = w.building_ref(b);
        if let Some(a) = w.arks.iter_mut().find(|a| a.dock == rf && a.craft != 0) {
            a.craft = mixed_of(a.craft - 1) + 1;
        }
    }
    for &o in near {
        let ob = &w.buildings[o];
        if ob.kind == B_T_FURNACE {
            let r = mixed_of(ob.recipe);
            if r != ob.recipe {
                w.buildings[o].recipe = r;
                w.buildings[o].wake = 0;
                buildings::wake_watchers(w, o);
                w.buildings_version = w.buildings_version.wrapping_add(1);
            }
        }
    }
}

/// Recette au minerai métallique qui remplace la recette de fonderie `r` avec la Fonte mixte : plaque de fer ou de
/// cuivre du minerai métallique au lieu du minerai de fer ou de cuivre ; toute autre recette reste.
pub fn mixed_of(r: u8) -> u8 {
    let pos = |k: &str| RECIPES.iter().position(|x| x.key == k).map_or(RECIPE_NONE, |i| i as u8);
    if r == RECIPE_NONE {
        r
    } else if r == pos("iron_plate") {
        pos("iron_plate_mixed")
    } else if r == pos("copper_plate") {
        pos("copper_plate_mixed")
    } else {
        r
    }
}

/// Stock `v` d'un Transhumant qui vient d'acquérir la Fonte mixte : son minerai de fer et de cuivre devient du minerai
/// métallique, un pour un.
pub fn metal_stock(v: &mut Vec<u16>) {
    let n = crate::drones::take(v, IRON_ORE, u16::MAX) as u32 + crate::drones::take(v, COPPER_ORE, u16::MAX) as u32;
    crate::drones::put(v, METAL_ORE, n.min(u16::MAX as u32) as u16);
}

/// Recette d'une fonderie nomade `b` qui reçoit du minerai métallique sans recette pour lui : comme les assembleurs
/// (`auto_assembler_recipe`), deux fonderies voisines se partagent le fer et le cuivre. Voisines : les fonderies collées
/// et celles de son réseau de transfert (parcouru sans attendre le recalcul de `World::tnets`). Elle prend la plaque
/// que moins d'entre elles font (plaques de fer ou de cuivre, quel que soit leur minerai) ; à égalité, le fer.
pub fn mixed_recipe(w: &World, b: usize) -> u8 {
    let pos = |k: &str| RECIPES.iter().position(|r| r.key == k).map_or(RECIPE_NONE, |i| i as u8);
    let (iron, copper) = (pos("iron_plate_mixed"), pos("copper_plate_mixed"));
    let mut seen = vec![false; w.buildings.len()];
    seen[b] = true;
    let mut todo = vec![b];
    let (mut ni, mut nc) = (0u32, 0u32);
    while let Some(m) = todo.pop() {
        for o in crate::transfert::neighbours(w, m) {
            if seen[o] {
                continue;
            }
            seen[o] = true;
            todo.push(o);
            let ob = &w.buildings[o];
            if ob.def().class == BClass::Crafter && ob.def().crafter == Crafter::Furnace && ob.recipe != RECIPE_NONE {
                match RECIPES[ob.recipe as usize].output.0 {
                    IRON_PLATE => ni += 1,
                    COPPER_PLATE => nc += 1,
                    _ => {}
                }
            }
        }
    }
    if nc < ni {
        copper
    } else {
        iron
    }
}

/// Usure des gisements (toutes les WEAR_PERIOD ticks).
pub fn update(w: &mut World) {
    if !w.tick.is_multiple_of(WEAR_PERIOD) || !w.players.iter().any(|p| p.race == RACE_TRANSH) {
        return;
    }
    if w.wear.len() < w.map.spots.len() {
        w.wear.resize(w.map.spots.len(), 0);
    }
    // usure de ce passage : le plus fort des forages du gisement (forage propre : aucune ; percussion : double)
    let mut drilled = vec![0u16; w.wear.len()];
    for &b in &w.active {
        let bb = &w.buildings[b as usize];
        if bb.alive && bb.kind == B_T_DRILL && bb.complete() && bb.working && (bb.link as usize) < drilled.len() {
            let k = match crate::ameliorations::fit(bb) {
                crate::ameliorations::M_DRILL_CLEAN => 0,
                crate::ameliorations::M_DRILL_FAST => 2 * WEAR_STEP,
                _ => WEAR_STEP,
            };
            let d = &mut drilled[bb.link as usize];
            *d = (*d).max(k);
        }
    }
    for (i, d) in drilled.iter().enumerate() {
        let v = &mut w.wear[i];
        *v = if *d > 0 { (*v + *d).min(WEAR_MAX) } else { v.saturating_sub(WEAR_RECOVER) };
    }
}

/// Recherche dans un laboratoire nomade : une unité de recherche coûte 3 relevés par palier. Renvoie vrai
/// si le laboratoire peut lancer l'unité (relevés payés) ; sinon il en tire un des environs et attend.
pub fn lab_start(w: &mut World, b: usize, t: u8) -> bool {
    let owner = w.buildings[b].owner as usize;
    let need = lab_need(&w.buildings[b], t);
    if w.players[owner].purse[RELEVES as usize] >= need {
        w.players[owner].purse[RELEVES as usize] -= need;
        w.players[owner].consumed[RELEVES as usize] += need as u32;
        return true;
    }
    w.players[owner].purse[RELEVES as usize] += 1;
    w.players[owner].produced[RELEVES as usize] += 1;
    let field = crate::ameliorations::fit(&w.buildings[b]) == crate::ameliorations::M_LAB_FIELD;
    w.buildings[b].wake = w.tick + if field { LAB_TRICKLE / 2 } else { LAB_TRICKLE };
    false
}

/// Relevés d'une unité de la recherche `t` dans ce laboratoire (carnets de terrain : un de moins par palier).
pub fn lab_need(bb: &Building, t: u8) -> i32 {
    let per = if crate::ameliorations::fit(bb) == crate::ameliorations::M_LAB_FIELD { RELEVES_PER_TIER - 1 } else { RELEVES_PER_TIER };
    per * TECHS[t as usize].tier.max(1) as i32
}

/// Relevés gagnés par une équipe en explorant (une case de vision découverte sur quatre, voir combat::update_vision).
pub fn explored(w: &mut World, team: usize, n: u32) {
    if n == 0 {
        return;
    }
    for p in w.players.iter_mut() {
        if p.race == RACE_TRANSH && p.alive && p.team as usize == team {
            p.purse[RELEVES as usize] += n as i32;
            p.produced[RELEVES as usize] += n;
        }
    }
}

/// Relevés gagnés par un Transhumant qui détruit une unité ennemie de palier `tier`.
pub fn kill_credit(w: &mut World, killer: u8, tier: u8) {
    if let Some(p) = w.players.get_mut(killer as usize) {
        if p.race == RACE_TRANSH {
            let n = RELEVES_PER_KILL_TIER * tier.max(1) as i32;
            p.purse[RELEVES as usize] += n;
            p.produced[RELEVES as usize] += n as u32;
        }
    }
}

/// Butin du joueur `looter` (unité qui pille : `by`) sur une victime de `victim` détruite en (x, y) qui valait
/// `cost` : LOOT_PCT % de chaque objet (plus avec des améliorations ; arrondi au plus proche), versés à la réserve
/// du pillard la plus proche (dépôt, soute, Arche). Rien pour un autre peuple, un allié ou la faune ; ni monnaie de race, ni sève, ni sels.
fn loot(w: &mut World, looter: u8, by: usize, victim: u8, x: i32, y: i32, cost: &[(u8, u32)]) {
    if !w.players.get(looter as usize).is_some_and(|p| p.race == RACE_TRANSH) {
        return;
    }
    let vt = w.team_of(victim);
    if vt == w.team_of(looter) || vt == crate::nature::NATURE_TEAM {
        return;
    }
    let mut total = 0;
    let pct = crate::ameliorations::loot_pct(w, looter, by);
    for &(it, n) in cost {
        if crate::races::is_currency(it) || it == SEVE || it == SELS {
            continue;
        }
        let g = (n * pct + 50) / 100;
        if g > 0 {
            crate::drones::refund(w, looter, x, y, it, g);
            total += g;
        }
    }
    if total > 0 {
        w.ev(EV_LOOT, x, y, looter as i32, total as i32);
    }
}

/// Unité `s` détruite par l'unité `by` du joueur `killer` (dernier coup) : butin si c'est un Transhumant.
pub fn loot_unit(w: &mut World, killer: u8, by: usize, s: usize) {
    let cost: Vec<(u8, u32)> = udef(w.units.kind[s]).cost.iter().map(|&(it, n)| (it, n as u32)).collect();
    let (x, y, owner) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
    loot(w, killer, by, owner, x, y, &cost);
}

/// Bâtiment `b` détruit : l'unité ennemie des Transhumants la plus proche (à LOOT_RANGE cases au plus ; à
/// égalité, la plus petite) le pille ; un chantier ne rend que ce qui y a été apporté.
pub fn loot_building(w: &mut World, b: usize) {
    if !w.players.iter().any(|p| p.race == RACE_TRANSH) {
        return;
    }
    let bb = &w.buildings[b];
    let (owner, (cx, cy)) = (bb.owner, bb.center());
    let team = w.team_of(owner);
    let r = (LOOT_RANGE * TILE) as i64;
    let mut best: Option<(i64, usize)> = None;
    w.grid.coarse.query(cx, cy, LOOT_RANGE * TILE, |s| {
        let o = w.units.owner[s];
        if !w.units.alive[s] || w.team_of(o) == team || w.players[o as usize].race != RACE_TRANSH {
            return;
        }
        let d = dist2(cx, cy, w.units.x[s], w.units.y[s]);
        if d <= r * r && best.is_none_or(|(bd, bs)| (d, s) < (bd, bs)) {
            best = Some((d, s));
        }
    });
    let Some((_, s)) = best else { return };
    let complete = bb.complete();
    let cost: Vec<(u8, u32)> = bb.def().cost.iter().enumerate().map(|(k, &(it, n))| (it, if complete { n as u32 } else { bb.paid[k] as u32 })).collect();
    let looter = w.units.owner[s];
    loot(w, looter, s, owner, cx, cy, &cost);
}

/// Points de vie (‰) : blindage des chenillards et de l'Arche.
pub fn hp_mult(w: &World, owner: u8, kind: u16) -> i32 {
    let d = udef(kind);
    if d.race == RACE_TRANSH && (d.deploys != NO_KIND || d.commander || kind == U_ARK_CAR) && w.players.get(owner as usize).is_some_and(|p| p.has_tech(T_T_ARMOR)) {
        1500
    } else {
        1000
    }
}

/// Fiche d'un module : chenillard correspondant, usure du gisement, taille de son réseau de transfert (JSON, champs
/// ajoutés à la fiche).
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    let wear = if bb.kind == B_T_DRILL && bb.link != NONE { w.wear.get(bb.link as usize).copied().unwrap_or(0) as i32 } else { -1 };
    // générateur : ses poteaux (nombre, plafond, cases) pour le bouton « Planter un poteau » et la portée affichée
    let poles = if planter(bb.kind) {
        let at: Vec<String> = poles_of(w, b).iter().map(|&p| format!("[{},{}]", w.buildings[p].x, w.buildings[p].y)).collect();
        // geyser : sa pureté s'il est posé dessus (0 : ailleurs), et s'il y tourne à la vapeur ; lave : posé dessus, et s'il
        // y tourne avec l'échangeur
        format!(
            ",\"poles\":[{}],\"polesMax\":{},\"poleReach\":{},\"at\":[{},{}],\"geyser\":{},\"steam\":{},\"onLava\":{},\"lava\":{}",
            at.join(","),
            crate::ameliorations::poles_max(bb),
            bdef(B_T_POLE).connect,
            bb.x,
            bb.y,
            if crate::ameliorations::on_lava(bb) { 0 } else { bb.purity },
            crate::ameliorations::steam(bb),
            crate::ameliorations::on_lava(bb),
            crate::ameliorations::lava_heat(bb)
        )
    } else if bb.kind == B_T_DRILL {
        // foreuse : posée sur la lave (écumoire)
        format!(",\"onLava\":{}", crate::ameliorations::on_lava(bb))
    } else if bb.kind == B_T_HOLD {
        let cost: Vec<String> = udef(U_T_CART).cost.iter().map(|&(it, n)| format!("[{},{}]", it, n)).collect();
        let o = w.buildings[b].owner;
        format!(",\"carts\":{},\"cartsMax\":{},\"cartsTech\":{},\"cartCost\":[{}]", carts_of(w, b).len(), crate::chariots::carts_max(w, o), crate::chariots::carts_next_tech(w, o), cost.join(","))
    } else if bb.kind == B_T_WORKSHOP {
        // Arches du joueur : en jeu, en jeu et en file, plafond (bouton de l'Arche grisé au plafond)
        format!(",\"arks\":[{},{},{}]{}", arks_of(w, bb.owner), arks_planned(w, bb.owner), ARKS_MAX, crate::mecano::info(w, b))
    } else {
        String::new()
    };
    // (pas de chenillard : poteau, groupe de l'Arche)
    let ch = chenillard_of(bb.kind);
    let mods = crate::ameliorations::info(w, crate::ameliorations::Host::B(b));
    // réseau de transfert : nombre de bâtiments (1 : seul)
    let net = crate::transfert::size(w, b).max(1);
    // chantier hors du camp : il attend ce que les chariots lui apportent (1), sinon 0
    let outside = crate::chariots::site_ok(w, b) as i32;
    format!(
        ",\"transh\":{{\"unit\":{},\"wear\":{},\"drill\":{},\"speed\":{},\"kw\":{},\"net\":{},\"outside\":{},\"mods\":{}{}}}",
        if ch == NO_KIND { -1 } else { ch as i32 },
        wear,
        if wear >= 0 || (bb.kind == B_T_DRILL && crate::ameliorations::on_lava(bb)) { drill_speed(w, b) as i32 } else { -1 },
        crate::ameliorations::module_speed(bb),
        crate::buildings::power_prod_of(bb),
        net,
        outside,
        mods,
        poles
    )
}
