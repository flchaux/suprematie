//! Pose et retrait des bâtiments : emprise et face avant, pose avec remplacement des tapis, fantômes à
//! reconstruire, règles de pose (`can_place`), chantier (`place_building`), rotation, fin de chantier
//! (`complete_building`), retrait (`remove_building`), case libre la plus proche (`free_spot_near`).

use super::*;

#[inline]
fn needs_tick(c: BClass) -> bool {
    matches!(
        c,
        BClass::Extractor | BClass::Depot | BClass::Power | BClass::Inserter | BClass::Crafter | BClass::Lab | BClass::Factory | BClass::Turret | BClass::Shield | BClass::Silo | BClass::AntiMissile | BClass::TacLauncher | BClass::TacDefense | BClass::Orbital | BClass::Gate | BClass::Transfer | BClass::Radar | BClass::Beacon | BClass::Station | BClass::CargoPad | BClass::Router | BClass::Portal | BClass::Roboport | BClass::Nest | BClass::Organ | BClass::Repair
    )
}

#[inline]
fn in_grid(c: BClass) -> bool {
    !matches!(c, BClass::Belt | BClass::Inserter)
}

/// Dimensions d'un bâtiment selon l'orientation.
pub fn dims(kind: u16, dir: u8) -> (i32, i32) {
    let (w, h) = bdef(kind).size;
    if dir & 1 == 1 {
        (h as i32, w as i32)
    } else {
        (w as i32, h as i32)
    }
}

/// Nombre de cases devant la face avant du bâtiment, et la `k`-ième (dans l'ordre de la face).
#[inline]
pub fn front_count(w: i32, h: i32, dir: u8) -> usize {
    (if dir & 1 == 0 { h } else { w }) as usize
}
#[inline]
pub fn front_tile_k(x: i32, y: i32, w: i32, h: i32, dir: u8, k: usize) -> (i32, i32) {
    let k = k as i32;
    match dir & 3 {
        0 => (x + w, y + k),
        1 => (x + k, y + h),
        2 => (x - 1, y + k),
        _ => (x + k, y - 1),
    }
}

/// Case juste devant le bâtiment (sortie).
pub fn front_tile(x: i32, y: i32, w: i32, h: i32, dir: u8) -> (i32, i32) {
    match dir & 3 {
        0 => (x + w, y + (h - 1) / 2),
        1 => (x + (w - 1) / 2, y + h),
        2 => (x - 1, y + (h - 1) / 2),
        _ => (x + (w - 1) / 2, y - 1),
    }
}

/// Bit de la direction d'une pose : la pose peut remplacer les tapis et tapis de contrôle du joueur
/// sur son emprise (pose par le joueur, quel que soit le bâtiment ; les IA posent sans ce bit).
pub const DIR_REPLACE: u8 = 4;

/// Bâtiments qui peuvent prendre la place des tapis du joueur (pose avec le bit DIR_REPLACE) : tous.
/// Un bâtiment posé sur des tapis les démonte (coût et objets rendus) au lieu d'être refusé.
fn replaces_belts(_class: BClass) -> bool {
    true
}

/// Bâtiment (indice) remplaçable sur la case `i` par une pose du joueur `owner` d'un bâtiment `kind` : ses tapis et
/// tapis de contrôle ; pour un portail, aussi ses murs des Industriels (le portail prend la place d'un pan de mur).
fn replaceable_at(w: &World, owner: u8, i: usize, kind: u16) -> Option<usize> {
    let o = w.map.occ[i];
    if o == 0 {
        return None;
    }
    let b = (o - 1) as usize;
    let bb = &w.buildings[b];
    let wall = is_wall_gate(kind) && bb.def().class == BClass::Wall && bb.def().race == RACE_INDUS && !is_wall_gate(bb.kind);
    (bb.alive && bb.owner == owner && (wall || matches!(bb.def().class, BClass::Belt | BClass::Router))).then_some(b)
}

/// Fantômes au plus par joueur (les plus anciens sont oubliés au-delà).
const MAX_GHOSTS: usize = 300;
/// Distance de recherche d'un ingénieur inactif pour reconstruire (sous-unités).
const GHOST_RANGE: i32 = 40 * TILE;

/// Note un bâtiment détruit comme fantôme à reconstruire (type, position, direction et niveau, recette).
/// Pas pour les Transhumants : leurs modules viennent des chenillards, jamais d'un chantier (l'ordre de
/// construction les refuse) ; l'Arche, sans drones, restait sinon plantée devant un chantier à l'arrêt.
pub fn add_ghost(w: &mut World, b: usize) {
    let bb = &w.buildings[b];
    if bb.def().race == RACE_TRANSH {
        return;
    }
    let g = Ghost {
        owner: bb.owner,
        kind: bb.kind,
        x: bb.x,
        y: bb.y,
        dir: bb.dir | bb.floor << 3,
        recipe: if bb.def().class == BClass::Crafter { bb.recipe } else { RECIPE_NONE },
        taken: NONE,
    };
    let owner = g.owner;
    if w.ghosts.iter().filter(|o| o.owner == owner).count() >= MAX_GHOSTS {
        if let Some(i) = w.ghosts.iter().position(|o| o.owner == owner) {
            w.ghosts.remove(i);
        }
    }
    w.ghosts.push(g);
}

/// Décombres : après la destruction d'un bâtiment au combat, son équipe ne peut rien reconstruire sur son emprise
/// pendant 25 s, ni de lui-même (fantôme) ni sur ordre. Un char léger parcourt une cinquantaine de cases dans ce temps,
/// plus que la portée des tourelles (14 à 26 cases) : l'attaquant qui a ouvert une brèche a le temps d'y passer avant
/// que la défense soit rebâtie.
pub const DEBRIS_TICKS: u32 = 25 * 20;
/// Réparation : un bâtiment endommagé ne se répare (ingénieur, commandant, semeur, Reine, Arche) que 5 s après son
/// dernier coup reçu. Presque toutes les armes tirent au moins une fois en 5 s : sous le feu, il ne remonte pas ; dès
/// que le tir cesse, sa réparation reprend.
pub const REPAIR_LOCK: u32 = 5 * 20;

/// Le bâtiment `b`, détruit au combat, laisse des décombres sur son emprise (voir `DEBRIS_TICKS`).
pub fn add_debris(w: &mut World, b: usize) {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let r = Debris { team: w.team_of(bb.owner), x: bb.x, y: bb.y, w: bw as u8, h: bh as u8, until: w.tick + DEBRIS_TICKS };
    w.debris.push(r);
}

/// Ticks avant que le joueur `owner` puisse poser `kind` en (x, y, dir) sans toucher de décombres de son équipe (0 :
/// rien ne l'en empêche). Les emprises de l'Arche et de la Cité qui se posent n'en tiennent pas compte : ce sont des
/// unités qui atterrissent, pas une reconstruction.
pub fn debris_left(w: &World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> u32 {
    if w.debris.is_empty() || matches!(kind, B_ARK_DOCK | B_CITE_DOCK) || kind as usize >= BUILDINGS.len() || owner as usize >= w.players.len() {
        return 0;
    }
    let team = w.team_of(owner);
    let (bw, bh) = dims(kind, dir);
    let mut left = 0;
    for r in &w.debris {
        if r.team == team && r.until > w.tick && x < r.x + r.w as i32 && r.x < x + bw && y < r.y + r.h as i32 && r.y < y + bh {
            left = left.max(r.until - w.tick);
        }
    }
    left
}

/// Ticks avant que le bâtiment `b` puisse être réparé (0 : il peut l'être ; voir `REPAIR_LOCK`).
pub fn repair_wait(w: &World, b: usize) -> u32 {
    let t = w.buildings[b].hurt_at;
    if t == 0 {
        return 0;
    }
    (t + REPAIR_LOCK).saturating_sub(w.tick)
}

/// L'ingénieur `id` a-t-il encore l'ordre de construire ce fantôme ?
fn ghost_taken_by(w: &World, id: u32, g: &Ghost) -> bool {
    let Some(s) = w.unit(id) else { return false };
    w.units.cold[s].orders.iter().any(|o| matches!(*o, Order::Build { kind, x, y, .. } if kind == g.kind && x == g.x && y == g.y))
}

/// Un ordre du joueur (même mis en file) passe avant la reconstruction automatique : le constructeur `s` lâche le
/// fantôme qu'il reconstruisait de lui-même (ordre en tête retiré, fantôme rendu à un autre constructeur au repos).
/// Appelé par `orders::give`, avant que l'ordre du joueur soit ajouté.
pub fn drop_auto_rebuild(w: &mut World, s: usize) {
    if !matches!(w.units.cold[s].orders.first(), Some(Order::Build { .. })) {
        return;
    }
    let id = w.unit_id(s);
    let Some(g) = w.ghosts.iter().position(|g| g.taken == id) else { return };
    w.ghosts[g].taken = NONE;
    let g = w.ghosts[g];
    if matches!(w.units.cold[s].orders.first(), Some(&Order::Build { kind, x, y, .. }) if kind == g.kind && x == g.x && y == g.y) {
        crate::units::pop_order(w, s);
    }
}

/// Ingénieur inactif (sans ordre, non transporté) du joueur le plus proche de (x, y), à portée.
fn idle_engineer(w: &World, owner: u8, x: i32, y: i32) -> Option<usize> {
    let mut best = None;
    let mut bd = i64::MAX;
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != owner || udef(w.units.kind[s]).build_power == 0 {
            continue;
        }
        let c = &w.units.cold[s];
        // (pas une Reine enracinée : elle ne quitte pas son poste pour reconstruire ; déracinée et envoyée à 40 cases,
        // elle mourait sur la route de l'ennemi, voir docs/spec/races.md)
        if !c.orders.is_empty() || c.carried_by != NONE || crate::essaim::rooted(w, s) {
            continue;
        }
        let d = crate::fixed::dist2(x, y, w.units.x[s], w.units.y[s]);
        // (pas un constructeur armé qui a un ennemi à portée : il ne tirerait plus en reconstruisant, voir
        // units::update_units ; il se bat d'abord)
        if d <= (GHOST_RANGE as i64) * (GHOST_RANGE as i64) && d < bd && !crate::combat::threatened(w, s) {
            bd = d;
            best = Some(s);
        }
    }
    best
}

/**
 * Reconstruction automatique (toutes les secondes) : un fantôme dont la case est libre est confié à
 * l'ingénieur inactif le plus proche ; un fantôme reconstruit reprend sa recette et disparaît ; un
 * fantôme dont la place est prise par autre chose est oublié.
 */
pub fn rebuild_ghosts(w: &mut World) {
    let mut assigned = 0;
    let mut i = 0;
    while i < w.ghosts.len() {
        let g = w.ghosts[i];
        let floor = floor_of(g.dir);
        if !w.map.inside(g.x, g.y) {
            w.ghosts.remove(i);
            continue;
        }
        let o = w.map.occ_floor(w.map.idx(g.x, g.y), floor);
        if o != 0 {
            let b = (o - 1) as usize;
            let bb = &w.buildings[b];
            if bb.kind == g.kind && bb.x == g.x && bb.y == g.y && bb.owner == g.owner {
                if !bb.complete() {
                    // chantier lâché en route (son constructeur a reçu un ordre) : un autre constructeur au repos le
                    // reprend ; un organe de la Souche pousse seul
                    let grows = bb.def().race == RACE_SOUCHE && bb.kind != B_BOREHOLE;
                    let (cx, cy) = bb.center();
                    if g.taken != NONE && ghost_taken_by(w, g.taken, &g) {
                        i += 1;
                        continue;
                    }
                    w.ghosts[i].taken = NONE;
                    if !grows && assigned < 16 {
                        let r = w.building_ref(b);
                        if let Some(s) = idle_engineer(w, g.owner, cx, cy) {
                            crate::orders::give(w, s, false, Order::Build { kind: g.kind, x: g.x, y: g.y, dir: g.dir, bid: r });
                            w.ghosts[i].taken = w.unit_id(s);
                            assigned += 1;
                        }
                    }
                    i += 1;
                    continue;
                }
                // reconstruit : sa recette d'avant
                if g.recipe != RECIPE_NONE && bb.def().class == BClass::Crafter && bb.recipe == RECIPE_NONE && w.players[g.owner as usize].has_tech(RECIPES[g.recipe as usize].tech) {
                    w.buildings[b].recipe = g.recipe;
                    w.buildings[b].wake = 0;
                }
            }
            w.ghosts.remove(i);
            continue;
        }
        if g.taken != NONE {
            if ghost_taken_by(w, g.taken, &g) {
                i += 1;
                continue;
            }
            w.ghosts[i].taken = NONE;
        }
        if assigned < 16 && can_place(w, g.owner, g.kind, g.x, g.y, g.dir) {
            let (bw, bh) = dims(g.kind, g.dir);
            let (cx, cy) = (g.x * TILE + bw * TILE / 2, g.y * TILE + bh * TILE / 2);
            if let Some(s) = idle_engineer(w, g.owner, cx, cy) {
                crate::orders::give(w, s, false, Order::Build { kind: g.kind, x: g.x, y: g.y, dir: g.dir, bid: 0 });
                w.ghosts[i].taken = w.unit_id(s);
                assigned += 1;
            }
        }
        i += 1;
    }
}

/// Libère l'emprise d'une pose avec remplacement. Un tapis du même type sur la même case est
/// simplement réorienté (renvoie son indice : rien à construire) ; sinon les tapis remplacés sont
/// démontés, leur coût et les objets qu'ils portent remboursés (renvoie None : poser le chantier).
pub fn clear_for_replace(w: &mut World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> Option<usize> {
    // tapis surélevé : jamais de remplacement (il ne doit pas toucher aux tapis du sol en dessous)
    if floor_of(dir) > 0 {
        return None;
    }
    if dir & DIR_REPLACE == 0 || !replaces_belts(bdef(kind).class) {
        return None;
    }
    let (bw, bh) = dims(kind, dir);
    let mut found: Vec<usize> = Vec::new();
    for ty in y..y + bh {
        for tx in x..x + bw {
            if !w.map.inside(tx, ty) {
                return None;
            }
            if let Some(b) = replaceable_at(w, owner, w.map.idx(tx, ty), kind) {
                if !found.contains(&b) {
                    found.push(b);
                }
            }
        }
    }
    found.sort_unstable();
    if let [b] = found[..] {
        let bb = &w.buildings[b];
        if bb.kind == kind && bb.x == x && bb.y == y && bb.complete() {
            if bb.dir != dir & 3 {
                w.buildings[b].dir = dir & 3;
                belts::rebuild_around(w, &[(x, y)]);
                wake_watchers(w, b);
                w.buildings_version = w.buildings_version.wrapping_add(1);
            }
            return Some(b);
        }
    }
    for b in found {
        let p = owner as usize;
        if w.buildings[b].def().class == BClass::Belt {
            for _ in 0..8 {
                let it = belts::take_from_belt(w, b, &|_| true);
                if it == 0 {
                    break;
                }
                crate::drones::refund_at(w, owner, b, it, 1);
            }
        }
        let def = w.buildings[b].def();
        let complete = w.buildings[b].complete();
        // fragments d'énergie installés : rendus au joueur
        w.players[p].shards += w.buildings[b].shards as u32;
        for (k, &(it, n)) in def.cost.iter().enumerate() {
            let n = if complete { n as u32 } else { w.buildings[b].paid[k] as u32 };
            crate::drones::refund_at(w, owner, b, it, n);
        }
        // chantier des Transhumants hors du camp : ce que les chariots lui ont apporté
        if !complete {
            let stash = std::mem::take(&mut w.buildings[b].stash);
            for (it, &n) in stash.iter().enumerate().skip(1) {
                crate::drones::refund_at(w, owner, b, it as u8, n as u32);
            }
        }
        remove_building(w, b, false);
    }
    None
}

/// Niveau demandé dans l'octet de direction d'une pose (bits 3-4 ; 0 : sol).
#[inline]
pub fn floor_of(dir: u8) -> u8 {
    ((dir >> 3) & 3).min(crate::map::FLOORS - 1)
}

pub fn can_place(w: &World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> bool {
    can_place_with(w, owner, kind, x, y, dir, false, false)
}

/// Le module `kind` des Transhumants, avec les améliorations `mods` (celles de son chenillard), se pose-t-il sur la
/// lave : la foreuse avec l'écumoire de lave, le générateur avec l'échangeur de lave (spécialités) ?
pub fn lava_module(kind: u16, mods: u64) -> bool {
    use crate::ameliorations::{at, M_DRILL_LAVA, M_GEN_LAVA, SLOT_SPEC};
    let spec = at(mods, SLOT_SPEC);
    (kind == B_T_DRILL && spec == M_DRILL_LAVA) || (kind == B_T_GENERATOR && spec == M_GEN_LAVA)
}

/// Pose d'un module de chenillard équipé de `mods` (voir `lava_module`) : comme `can_place`, mais l'écumoire et
/// l'échangeur de lave se posent aussi sur la lave, l'emprise entière dessus (et la foreuse, alors, sans gisement).
pub fn can_deploy(w: &World, owner: u8, kind: u16, x: i32, y: i32, dir: u8, mods: u64) -> bool {
    can_place_with(w, owner, kind, x, y, dir, false, lava_module(kind, mods))
}

/// Cases de lave sous l'emprise (x, y, bw, bh) (déjà dans la carte).
fn lava_cells(w: &World, x: i32, y: i32, bw: i32, bh: i32) -> i32 {
    if w.map.lava.is_empty() {
        return 0;
    }
    let mut n = 0;
    for ty in y..y + bh {
        for tx in x..x + bw {
            n += w.map.is_lava(w.map.idx(tx, ty)) as i32;
        }
    }
    n
}

/// Aperçu d'une file posée d'un coup : chaque emplacement est-il posable ? Une file de racines de la Souche
/// se plante sur le terreau à venir de ses racines précédentes (elles poussent de proche en proche) : une
/// case couverte par la zone d'une racine acceptée plus tôt dans la file compte comme du terreau.
pub fn can_place_line(w: &World, owner: u8, kind: u16, cells: &[(i32, i32, u8)]) -> Vec<bool> {
    let chain = kind == B_ROOT;
    let mut done: Vec<(i32, i32)> = Vec::new();
    cells
        .iter()
        .map(|&(x, y, dir)| {
            let mut ok = can_place(w, owner, kind, x, y, dir);
            // une racine collée par un côté à la précédente de la file est acceptée (la file pousse de proche en proche)
            if !ok && chain && done.iter().any(|&(px, py)| (x - px).abs() + (y - py).abs() == 1) {
                ok = can_place_with(w, owner, kind, x, y, dir, true, false);
            }
            if ok && chain {
                done.push((x, y));
            }
            ok
        })
        .collect()
}

/// `terreau` : pour une racine de la Souche plantée dans une file, le terreau est supposé (voir can_place_line) ;
/// `lava` : module équipé pour la lave (voir `can_deploy`).
#[allow(clippy::too_many_arguments)]
fn can_place_with(w: &World, owner: u8, kind: u16, x: i32, y: i32, dir: u8, terreau: bool, lava: bool) -> bool {
    if kind as usize >= BUILDINGS.len() || owner as usize >= w.players.len() {
        return false;
    }
    // puits de la Souche posé sur un de ses forages (même emprise) : il y sera construit (voir eau::well_on)
    if kind == B_WELL && crate::eau::borehole_at(w, owner, x, y).is_some() {
        return crate::eau::well_on(w, owner, x, y);
    }
    let def = bdef(kind);
    // race : sauf dans les démos et les tests (réseau partout), qui posent tout pour le même joueur
    if !w.players[owner as usize].has_tech(def.tech) || (!w.infinite_grid && !crate::races::building_ok(w, owner, kind)) {
        return false;
    }
    // un nid (ou une ruine des Anciens) n'appartient qu'à la faune, et la faune ne pose que ceux-là
    if matches!(def.class, BClass::Nest | BClass::Ruin) != (w.team_of(owner) == crate::nature::NATURE_TEAM) {
        return false;
    }
    // socle à EPPZ : il faut un EPPZ capturé
    if kind == B_EPPZ_SOCKET && w.players[owner as usize].eppz == 0 {
        return false;
    }
    let (bw, bh) = dims(kind, dir);
    if x < 1 || y < 1 || x + bw > w.map.w - 1 || y + bh > w.map.h - 1 {
        return false;
    }
    // décombres d'un bâtiment de l'équipe détruit au combat il y a moins de DEBRIS_TICKS
    if debris_left(w, owner, kind, x, y, dir) > 0 {
        return false;
    }
    // lave (voir lave.rs) : rien ne s'y pose, pas même un tapis surélevé ; sauf l'écumoire et l'échangeur de lave des
    // Transhumants (`lava`), l'emprise entière sur la lave, au sol
    let on_lava = lava_cells(w, x, y, bw, bh);
    if on_lava > 0 && !(lava && on_lava == bw * bh && floor_of(dir) == 0) {
        return false;
    }
    // tapis surélevé : seule sa case à son niveau compte (il passe au-dessus du sol, de l'eau, des falaises)
    let floor = floor_of(dir);
    if floor > 0 {
        return def.class == BClass::Belt && w.map.occ_floor(w.map.idx(x, y), floor) == 0;
    }
    let replace = dir & DIR_REPLACE != 0 && replaces_belts(def.class);
    for ty in y..y + bh {
        for tx in x..x + bw {
            let i = w.map.idx(tx, ty);
            if w.map.occ[i] != 0 {
                // pose logistique du joueur : ses tapis et tapis de contrôle peuvent être remplacés
                if replace && replaceable_at(w, owner, i, kind).is_some() {
                    continue;
                }
                return false;
            }
            if w.map.cliff[i] != 0 {
                return false;
            }
            let water = w.map.height[i] < w.map.water_level;
            // hangars de la Cité des Anciens : toute l'emprise à terre, ou toute sur l'eau (la Cité s'y pose aussi)
            let want = if kind == B_CITE_DOCK { w.map.height[w.map.idx(x, y)] < w.map.water_level } else { def.water };
            if want != water {
                return false;
            }
            // (le générateur nomade et la centrale géothermique se posent aussi sur un geyser, qu'ils couvrent en
            // entier : voir plus bas)
            if def.deposit == 0 && w.map.deposit[i] != 0 && !(matches!(kind, B_T_GENERATOR | B_GEOTHERMAL) && w.map.deposit[i] == GEYSER) {
                return false;
            }
        }
    }
    // générateur nomade ou centrale géothermique sur un geyser : ils le couvrent en entier (la turbine à vapeur s'en
    // sert, voir ameliorations::steam ; la centrale en brûle le gaz, voir gaz.rs)
    if matches!(kind, B_T_GENERATOR | B_GEOTHERMAL) && crate::map::deposit_under(&w.map, x, y, bw, bh) == GEYSER && geyser_under(w, x, y, bw, bh).is_none() {
        return false;
    }
    // Souche : rien ne pousse dans le désert ni dans les terres volcaniques (sauf terraformés), sauf la
    // graine-mère, qui terraforme autour d'elle une fois poussée (voir biomes.rs)
    if def.race == RACE_SOUCHE && !w.infinite_grid && kind != B_SEED_HEART && crate::biomes::footprint_forbidden(w, x, y, bw, bh) {
        return false;
    }
    // Souche : sur le terreau de son réseau (sauf la graine-mère)
    if def.race == RACE_SOUCHE && !w.infinite_grid && !terreau && !crate::souche::can_place(w, owner, kind, x, y, bw, bh) {
        return false;
    }
    if def.deposit != 0 && on_lava == 0 {
        // (n'importe quel gisement : pas un geyser, sauf pour l'extracteur des Industriels, qui en tire du gaz, voir gaz.rs)
        let ok = w.map.spots.iter().any(|s| ((def.deposit == 255 && (s.kind != GEYSER || kind == B_EXTRACTOR)) || s.kind == def.deposit) && s.x >= x && s.y >= y && s.x + 2 <= x + bw && s.y + 2 <= y + bh);
        if !ok {
            return false;
        }
    }
    true
}

/// Geyser entièrement couvert par l'emprise (x, y, bw, bh) : son indice dans les gisements.
pub fn geyser_under(w: &World, x: i32, y: i32, bw: i32, bh: i32) -> Option<usize> {
    w.map.spots.iter().position(|s| s.kind == GEYSER && s.x >= x && s.y >= y && s.x + 2 <= x + bw && s.y + 2 <= y + bh)
}

/// Points de vie gagnés par un chantier qui passe de l'avancement `from` à `to` (sur `BUILD_FULL`) : la part
/// de `max_hp` entre les deux, calculée sur l'avancement total pour que les arrondis ne s'accumulent pas (un
/// chantier intact garde des points de vie au moins à son avancement, ce que montre sa barre).
pub fn site_hp_gain(max_hp: i32, from: u32, to: u32) -> i32 {
    let part = |p: u32| (max_hp as i64 * p.min(BUILD_FULL) as i64 / BUILD_FULL as i64) as i32;
    part(to) - part(from)
}

pub fn place_building(w: &mut World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> Option<usize> {
    place_module(w, owner, kind, x, y, dir, 0)
}

/// Pose d'un bâtiment ; pour un module de chenillard, avec les améliorations `mods` de son chenillard (l'écumoire et
/// l'échangeur se posent sur la lave : voir `can_deploy`).
pub fn place_module(w: &mut World, owner: u8, kind: u16, x: i32, y: i32, dir: u8, mods: u64) -> Option<usize> {
    if !can_deploy(w, owner, kind, x, y, dir, mods) {
        return None;
    }
    place_checked(w, owner, kind, x, y, dir)
}

/// Sylve errante de la Souche qui s'enracine (voir sylve.rs) : son bâtiment se pose-t-il là ? Comme `can_place`, sans
/// la règle du terreau (elle en fait naître) ; pas dans les biomes interdits, ni sur la lave ni sur un gisement.
pub fn can_root(w: &World, owner: u8, kind: u16, x: i32, y: i32) -> bool {
    can_place_with(w, owner, kind, x, y, 0, true, false)
}

/// Pose du bâtiment d'une Sylve qui s'enracine (voir `can_root`).
pub fn place_rooted(w: &mut World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> Option<usize> {
    if !can_root(w, owner, kind, x, y) {
        return None;
    }
    place_checked(w, owner, kind, x, y, dir)
}

/// Pose d'un bâtiment dont l'emplacement a été vérifié.
fn place_checked(w: &mut World, owner: u8, kind: u16, x: i32, y: i32, dir: u8) -> Option<usize> {
    // puits posé sur un forage : le forage devient un puits (amélioration payée par son réseau, comme son bouton)
    if kind == B_WELL {
        if let Some(b) = crate::eau::borehole_at(w, owner, x, y) {
            return upgrade(w, b).then_some(b);
        }
    }
    // le socle reçoit un EPPZ du joueur (rendu si le chantier est annulé ou le socle démonté)
    if kind == B_EPPZ_SOCKET {
        w.players[owner as usize].eppz -= 1;
    }
    let def = bdef(kind);
    let (bw, bh) = dims(kind, dir);
    let slot = if let Some(s) = w.bfree.pop() {
        s as usize
    } else {
        w.buildings.push(Building::default());
        w.buildings.len() - 1
    };
    let gen = w.buildings[slot].gen.wrapping_add(1);
    let mut recipe = RECIPE_NONE;
    if def.class == BClass::Extractor || (def.class == BClass::Organ && def.deposit != 0) {
        recipe = crate::map::deposit_under(&w.map, x, y, bw, bh);
    }
    let (fx, fy) = front_tile(x, y, bw, bh, dir);
    let floor = floor_of(dir);
    // répartiteur : ses sorties choisies à la pose (bits 5-6 de la direction)
    let split = if kind == B_SPLITTER { ((dir >> 5) & 3).min(2) } else { 0 };
    w.buildings[slot] = Building {
        alive: true,
        gen,
        kind,
        owner,
        floor,
        split,
        dir: dir & 3,
        x,
        y,
        hp: (def.hp / 10).max(1),
        build: 0,
        recipe,
        line: NONE,
        target: NONE,
        // extracteur : son gisement (puits d'hydrocarbure qui faiblissent, voir puits.rs) ; foreuse nomade : au déploiement
        link: if def.class == BClass::Extractor && kind != B_T_DRILL { crate::puits::spot_under(&w.map, x, y, bw, bh) } else { NONE },
        rally: (fx * TILE + TILE / 2 + DIRS[(dir & 3) as usize].0 * TILE * 3, fy * TILE + TILE / 2 + DIRS[(dir & 3) as usize].1 * TILE * 3),
        enabled: true,
        stash: if crate::logistics::carrier_kind(def.class).is_some() { vec![0; 2 * NUM_ITEMS] } else { Vec::new() },
        // pureté du gisement (extracteur ; générateur nomade ou centrale géothermique sur un geyser) ; module posé sur
        // la lave : PURITY_LAVA (rendement normal)
        purity: if lava_cells(w, x, y, bw, bh) > 0 {
            crate::map::PURITY_LAVA
        } else if def.deposit != 0 || (matches!(kind, B_T_GENERATOR | B_GEOTHERMAL) && geyser_under(w, x, y, bw, bh).is_some()) { w.map.purity_under(x, y, bw, bh) as u8 } else { 0 },
        ..Building::default()
    };
    for ty in y..y + bh {
        for tx in x..x + bw {
            let i = w.map.idx(tx, ty);
            w.map.set_occ_floor(i, floor, slot as u32 + 1);
            if !def.passable && floor == 0 {
                w.map.update_pass_with(tx, ty, true);
            }
        }
    }
    if !def.passable {
        crate::flow::mark_dirty(w, x, y, bw, bh);
    }
    // une allée du réseau de transfert des Transhumants a pu se fermer
    if floor == 0 {
        crate::transfert::occ_changed(w, x, y, bw, bh);
    }
    if in_grid(def.class) {
        let team = w.team_of(owner);
        w.grid.add_building(slot as u32, x, y, bw, bh, team);
    }
    // la Souche : chaque organe pousse seul (voir souche::grow), il a donc un tick
    if needs_tick(def.class) || def.collect || def.race == RACE_SOUCHE || is_wall_gate(kind) {
        if let Err(p) = w.active.binary_search(&(slot as u32)) {
            w.active.insert(p, slot as u32);
        }
    }
    if def.race == RACE_SOUCHE {
        // racine, rhizome : plus ils sont loin d'une graine-mère, plus ils coûtent (fixé à la pose)
        if crate::souche::is_far_priced(kind) {
            let hearts = crate::souche::hearts(w, owner);
            w.buildings[slot].lot = crate::souche::far_pct(&hearts, kind, x, y, dir);
        }
        // son réseau (la réserve qui le fait pousser) au prochain calcul des zones
        w.power_dirty = true;
    }
    w.buildings_version = w.buildings_version.wrapping_add(1);
    Some(slot)
}

/// Tourne d'un quart de tour un tapis, un bras ou un tapis de contrôle terminé (ordre ROTATE), sur place
/// et sans reconstruction ; les objets du tapis restent dessus.
pub fn rotate(w: &mut World, b: usize) {
    let bb = &w.buildings[b];
    if !bb.alive || !bb.complete() || !matches!(bb.def().class, BClass::Belt | BClass::Inserter | BClass::Router) {
        return;
    }
    let (x, y, class) = (bb.x, bb.y, bb.def().class);
    let bb = &mut w.buildings[b];
    bb.dir = (bb.dir + 1) & 3;
    // un bras en plein geste le termine : il dépose l'objet tenu du côté de sa nouvelle direction
    bb.wake = 0;
    if class != BClass::Inserter {
        belts::rebuild_around(w, &[(x, y)]);
    }
    wake_watchers(w, b);
}

pub fn complete_building(w: &mut World, b: usize) {
    let bb = &mut w.buildings[b];
    bb.build = BUILD_FULL;
    bb.hp = bb.def().hp;
    bb.wake = 0;
    let def = bb.def();
    if def.shield_hp > 0 {
        bb.shield = def.shield_hp / 2;
    }
    let (x, y, owner, kind) = (bb.x, bb.y, bb.owner, bb.kind);
    // (rails et gares : le câble des voies relie des zones, voie.rs)
    if def.power_use > 0 || def.power_prod > 0 || def.supply > 0 || def.race == RACE_SOUCHE || matches!(def.class, BClass::Rail | BClass::Station) {
        w.power_dirty = true;
    }
    if def.race == RACE_SOUCHE && def.supply > 0 {
        crate::soil::pole_added(w, b);
    }
    crate::soil::eater_added(w, b);
    if def.class == BClass::Belt {
        belts::rebuild_around(w, &[(x, y)]);
    }
    // dépôt, entrepôt : ses drones et ceux des constructeurs voisins peuvent y puiser
    crate::drones::store_added(w, b);
    // fabricant sans recette collé à une machine identique : il prend sa recette (machines jumelles)
    crate::twins::adopt_twin_recipe(w, b);
    // Transhumants : les réseaux de transfert sont à recalculer ; tuyau, extracteur, centrale géothermique : les
    // réseaux de gaz
    crate::transfert::mark(w, kind);
    crate::gaz::mark(w, kind);
    w.buildings_version = w.buildings_version.wrapping_add(1);
    w.ev(EV_BUILT, owner as i32, kind as i32, x, y);
    // atelier des Transhumants : son mécano sort avec lui
    if kind == B_T_WORKSHOP {
        crate::mecano::shop_ready(w, b);
    }
    // portail : son équipe le franchit (graphe des régions, voir flow.rs)
    if is_wall_gate(kind) {
        let team = w.team_of(owner);
        crate::flow::add_gate(w, x, y, team);
    }
    // Transhumants : les jonctions avec ses voisins collés sont des passages pour son équipe
    if def.race == RACE_TRANSH {
        let (bw, bh) = w.buildings[b].size();
        crate::transfert::refresh_junctions(w, x, y, bw, bh);
    }
}

pub fn remove_building(w: &mut World, b: usize, with_wreck: bool) {
    let (x, y, kind) = (w.buildings[b].x, w.buildings[b].y, w.buildings[b].kind);
    let (bw, bh) = w.buildings[b].size();
    let def = bdef(kind);
    let floor = w.buildings[b].floor;
    // générateur nomade, Arche déployée : ses poteaux partent avec lui (replié, détruit ou démonté)
    if crate::transhumants::planter(kind) {
        crate::transhumants::pull_poles(w, b);
    }
    // atelier : son mécano et les épaves qu'il gardait sont perdus (replié : déjà à bord, voir mecano::stow)
    if kind == B_T_WORKSHOP {
        crate::mecano::shop_gone(w, b);
    }
    crate::drones::store_removed(w, b);
    if is_wall_gate(kind) {
        crate::flow::remove_gate(w, x, y);
    }
    w.buildings[b].alive = false;
    for ty in y..y + bh {
        for tx in x..x + bw {
            let i = w.map.idx(tx, ty);
            if w.map.occ_floor(i, floor) == b as u32 + 1 {
                w.map.set_occ_floor(i, floor, 0);
                if floor == 0 {
                    w.map.update_pass_with(tx, ty, false);
                }
            }
        }
    }
    if !def.passable {
        crate::flow::mark_dirty(w, x, y, bw, bh);
    }
    if floor == 0 {
        crate::transfert::occ_changed(w, x, y, bw, bh);
    }
    if in_grid(def.class) {
        w.grid.remove_building(b as u32, x, y, bw, bh);
    }
    if let Ok(p) = w.active.binary_search(&(b as u32)) {
        w.active.remove(p);
    }
    if def.class == BClass::Belt {
        belts::rebuild_around(w, &[(x, y)]);
    }
    // (rails et gares : le câble des voies relie des zones, voie.rs)
    if def.power_use > 0 || def.power_prod > 0 || def.supply > 0 || def.race == RACE_SOUCHE || matches!(def.class, BClass::Rail | BClass::Station) {
        w.power_dirty = true;
    }
    if def.race == RACE_SOUCHE && def.supply > 0 {
        crate::soil::pole_removed(w, b);
    }
    crate::soil::eater_removed(w, b);
    // un organe de la Souche ne laisse pas d'épave (il est digéré, voir souche::digest)
    if with_wreck && def.race != RACE_SOUCHE && !matches!(def.class, BClass::Belt | BClass::Inserter | BClass::Pylon | BClass::Wall | BClass::Pipe) && w.buildings[b].build > BUILD_FULL / 2 {
        let (cx, cy) = w.buildings[b].center();
        let (kind, dir) = (w.buildings[b].kind, w.buildings[b].dir & 3);
        w.spawn_wreck(cx, cy, def.cost, (bw.max(bh)) as u8, WRECK_BUILDING | kind, dir as u16 * 16384);
    }
    w.buildings[b].watchers.clear();
    w.buildings[b].queue.clear();
    crate::transfert::mark(w, kind);
    if def.race == RACE_TRANSH {
        crate::transfert::refresh_junctions(w, x, y, bw, bh);
    }
    crate::gaz::mark(w, kind);
    w.bfree.push(b as u32);
    w.buildings_version = w.buildings_version.wrapping_add(1);
}

/// Trouve une case libre (passable) près de (x, y) pour la couche donnée.
pub fn free_spot_near(w: &World, x: i32, y: i32, mask: u8) -> (i32, i32) {
    let tx = x / TILE;
    let ty = y / TILE;
    for r in 0..12i32 {
        for dy in -r..=r {
            for dx in -r..=r {
                if dx.abs() != r && dy.abs() != r {
                    continue;
                }
                if w.map.passable(tx + dx, ty + dy, mask) {
                    return ((tx + dx) * TILE + TILE / 2, (ty + dy) * TILE + TILE / 2);
                }
            }
        }
    }
    let _ = P_LAND;
    (x, y)
}
