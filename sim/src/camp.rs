//! Camp de l'Arche (Transhumants) : replier d'un ordre tous les modules à portée de l'Arche, puis les redéployer
//! autour d'elle dans la même disposition, où qu'elle soit (voir docs/spec/races.md, « Camp de l'Arche »).
//!
//! Au repli, chaque chenillard retient sa place : le décalage du centre de son module par rapport à l'Arche, le
//! sens du module et, pour une foreuse, le gisement qu'elle couvrait (`UnitCold::camp`). Au dépliage, chacun roule
//! jusqu'à sa place autour de la position actuelle de l'Arche et s'y déploie (`Order::DeployAt`) ; une place prise
//! ou impossible se rabat sur la place libre la plus proche (`transhumants::begin_deploy`). Une foreuse va sur le
//! gisement libre le plus proche de sa place, du même minerai si possible, à portée de l'Arche ; s'il n'y en a
//! aucun, elle reste repliée.

use crate::buildings;
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::transhumants::{chenillard_of, fold, PACK_FOLDING};
use crate::orders::give;
use crate::world::*;

/// Portée du camp (cases, du centre de l'Arche au centre du module).
pub const CAMP_RANGE: i32 = 30;

/// Modules de `owner` que l'Arche `s` replierait : modules des Transhumants terminés, repliables, à portée.
fn in_range(w: &World, s: usize) -> Vec<usize> {
    let owner = w.units.owner[s];
    let (ax, ay) = (w.units.x[s], w.units.y[s]);
    let r = (CAMP_RANGE * TILE) as i64;
    (0..w.buildings.len())
        .filter(|&b| {
            let bb = &w.buildings[b];
            if !bb.alive || bb.owner != owner || !bb.complete() || bb.upgrade > 0 || bb.def().race != RACE_TRANSH || chenillard_of(bb.kind) == NO_KIND {
                return false;
            }
            let (cx, cy) = bb.center();
            dist2(ax, ay, cx, cy) <= r * r
        })
        .collect()
}

/// Chenillards repliés avec le camp de l'Arche `s`, par indice croissant.
fn members(w: &World, s: usize) -> Vec<usize> {
    let ark = w.unit_id(s) as i32;
    let owner = w.units.owner[s];
    (0..w.units.alive.len()).filter(|&u| w.units.alive[u] && w.units.owner[u] == owner && w.units.cold[u].camp[3] != 0 && w.units.cold[u].camp[0] == ark).collect()
}

/// Replie le camp de l'Arche `s` : tous ses modules à portée deviennent des chenillards qui retiennent leur place.
pub fn fold_camp(w: &mut World, s: usize) {
    let (ax, ay) = (w.units.x[s], w.units.y[s]);
    let ark = w.unit_id(s) as i32;
    for b in in_range(w, s) {
        let bb = &w.buildings[b];
        let (cx, cy) = bb.center();
        let dir = bb.dir & 3;
        // foreuse : le minerai qu'elle tirait (son gisement)
        let ore = if bb.def().class == BClass::Extractor && bb.recipe != RECIPE_NONE { bb.recipe as i32 } else { 0 };
        if let Some(u) = fold(w, b).and_then(|id| w.unit(id)) {
            w.units.cold[u].camp = [ark, cx - ax, cy - ay, (dir as i32 + 1) | ore << 8];
        }
    }
}

/// Redéploie le camp de l'Arche `s` autour d'elle, dans la disposition du repli.
pub fn unfold_camp(w: &mut World, s: usize) {
    let (ax, ay) = (w.units.x[s], w.units.y[s]);
    let owner = w.units.owner[s];
    let r = (CAMP_RANGE * TILE) as i64;
    // gisements déjà promis à une foreuse du camp
    let mut taken: Vec<usize> = Vec::new();
    for u in members(w, s) {
        if w.units.cold[u].pack == PACK_FOLDING {
            continue;
        }
        let [_, dx, dy, k] = w.units.cold[u].camp;
        let (mut x, mut y) = (ax + dx, ay + dy);
        let bkind = udef(w.units.kind[u]).deploys;
        if bdef(bkind).class == BClass::Extractor {
            // foreuse : le gisement libre le plus proche de sa place, du même minerai d'abord
            let ore = (k >> 8) as u8;
            let (bw, bh) = buildings::dims(bkind, 0);
            let mut best: Option<(bool, i64, usize)> = None;
            for (i, sp) in w.map.spots.iter().enumerate() {
                let (sx, sy) = (sp.x * TILE + TILE, sp.y * TILE + TILE);
                if sp.kind == GEYSER || taken.contains(&i) || dist2(ax, ay, sx, sy) > r * r {
                    continue;
                }
                let key = (sp.kind != ore, dist2(x, y, sx, sy), i);
                if best.is_some_and(|b| b <= key) {
                    continue;
                }
                // l'emprise de la foreuse couvre le gisement (2 × 2 cases), coin le plus proche de lui
                if buildings::can_place(w, owner, bkind, sp.x + 1 - bw / 2, sp.y + 1 - bh / 2, 0) {
                    best = Some(key);
                }
            }
            let Some((_, _, i)) = best else { continue };
            taken.push(i);
            let sp = &w.map.spots[i];
            x = (sp.x + 1 - bw / 2) * TILE + bw * TILE / 2;
            y = (sp.y + 1 - bh / 2) * TILE + bh * TILE / 2;
        }
        let x = x.clamp(0, w.map.w * TILE - 1);
        let y = y.clamp(0, w.map.h * TILE - 1);
        w.units.cold[u].pack = 0;
        give(w, u, false, Order::DeployAt { x, y, dir: (k & 0xff).min(4) as u8 });
    }
}

/// Pour la fiche de l'Arche : modules qu'elle replierait, chenillards de son camp à redéployer.
pub fn info(w: &World, s: usize) -> (usize, usize) {
    (in_range(w, s).len(), members(w, s).len())
}
