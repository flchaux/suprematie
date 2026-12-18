//! Camp de l'Arche (Transhumants) : replier d'un ordre tous les modules à portée de l'Arche, puis les redéployer
//! autour d'elle dans la même disposition, où qu'elle soit (voir docs/spec/races.md, « Camp de l'Arche »).
//!
//! Au repli, chaque chenillard retient l'emprise de son module, la position de l'Arche à ce moment, le sens du
//! module et, pour une foreuse, son minerai (`UnitCold::camp`). Au dépliage, les modules collés par une face forment
//! des groupes qui gardent exactement leur forme : un groupe qui a une foreuse se cale sur un gisement du même
//! minerai (la foreuse le couvre comme avant, les autres modules autour d'elle comme avant) ; un groupe sans
//! foreuse garde sa place par rapport à l'Arche. Un module dont la place est prise ou impossible reste replié
//! (déploiement strict, `transhumants::DEPLOY_STRICT`), comme une foreuse sans gisement du même minerai.

use crate::buildings;
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::orders::give;
use crate::transhumants::{chenillard_of, fold, ore_fits, spot_under, DEPLOY_STRICT, PACK_FOLDING};
use crate::world::*;

/// Portée du camp (cases, du centre de l'Arche au centre du module ; au dépliage, aux gisements).
pub const CAMP_RANGE: i32 = 30;

pub(crate) fn pack(x: i32, y: i32) -> i32 {
    (x & 0xffff) | y << 16
}

pub(crate) fn unpack(v: i32) -> (i32, i32) {
    (v & 0xffff, v >> 16)
}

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
    let (ax, ay) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let ark = w.unit_id(s) as i32;
    // emprise et sens de tous les modules d'abord : replier un module réoriente ses voisins collés
    let list: Vec<(usize, i32, i32, u8, i32)> = in_range(w, s)
        .into_iter()
        .map(|b| {
            let bb = &w.buildings[b];
            // foreuse : le minerai qu'elle tirait
            let ore = if bb.def().class == BClass::Extractor && bb.recipe != RECIPE_NONE { bb.recipe as i32 } else { 0 };
            (b, bb.x, bb.y, bb.dir & 3, ore)
        })
        .collect();
    for (b, bx, by, dir, ore) in list {
        if let Some(u) = fold(w, b).and_then(|id| w.unit(id)) {
            w.units.cold[u].camp = [ark, pack(bx, by), pack(ax, ay), (dir as i32 + 1) | ore << 8];
        }
    }
}

/// Un chenillard du camp, tel que replié : emprise de son module (cases), position de l'Arche au repli, sens + 1,
/// minerai (foreuse ; 0 : autre module).
struct Member {
    u: usize,
    kind: u16,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    fold_at: i32,
    dir: u8,
    ore: u8,
}

/// Deux emprises collées par une face (pas seulement par un coin), comme `transhumants::glued`.
fn touch(a: &Member, b: &Member) -> bool {
    let tx = (a.x + a.w == b.x || b.x + b.w == a.x) && a.y < b.y + b.h && b.y < a.y + a.h;
    let ty = (a.y + a.h == b.y || b.y + b.h == a.y) && a.x < b.x + b.w && b.x < a.x + a.w;
    tx || ty
}

fn overlap(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> bool {
    a.0 < b.0 + b.2 && b.0 < a.0 + a.2 && a.1 < b.1 + b.3 && b.1 < a.1 + a.3
}

/// Redéploie le camp de l'Arche `s` autour d'elle : chaque groupe de modules collés garde sa forme (voir l'en-tête).
pub fn unfold_camp(w: &mut World, s: usize) {
    let (ax, ay) = (w.units.x[s], w.units.y[s]);
    let (acx, acy) = (ax / TILE, ay / TILE);
    let owner = w.units.owner[s];
    let r = (CAMP_RANGE * TILE) as i64;
    let list: Vec<Member> = members(w, s)
        .into_iter()
        .filter(|&u| w.units.cold[u].pack != PACK_FOLDING)
        .map(|u| {
            let [_, at, fold_at, k] = w.units.cold[u].camp;
            let kind = udef(w.units.kind[u]).deploys;
            let (x, y) = unpack(at);
            let (bw, bh) = buildings::dims(kind, 0);
            Member { u, kind, x, y, w: bw, h: bh, fold_at, dir: (k & 0xff).min(4) as u8, ore: (k >> 8) as u8 }
        })
        .collect();
    // groupes : modules collés, repliés au même moment (même position de l'Arche) ; par indice croissant
    let n = list.len();
    let mut group: Vec<usize> = (0..n).collect();
    for i in 0..n {
        for j in 0..i {
            if list[i].fold_at == list[j].fold_at && touch(&list[i], &list[j]) {
                let (gi, gj) = (group[i], group[j]);
                if gi != gj {
                    let (keep, drop) = (gi.min(gj), gi.max(gj));
                    for g in group.iter_mut() {
                        if *g == drop {
                            *g = keep;
                        }
                    }
                }
            }
        }
    }
    // emprises déjà promises (les chenillards ne sont pas encore des bâtiments) et gisements pris
    let mut placed: Vec<(i32, i32, i32, i32)> = Vec::new();
    let mut taken: Vec<u32> = Vec::new();
    for g in 0..n {
        let ms: Vec<&Member> = (0..n).filter(|&i| group[i] == g).map(|i| &list[i]).collect();
        if ms.is_empty() {
            continue;
        }
        // décalage d'un groupe sans foreuse : celui de l'Arche depuis le repli
        let (fx, fy) = unpack(ms[0].fold_at);
        let home = (acx - fx, acy - fy);
        // décalages candidats : chaque foreuse du groupe sur chaque gisement libre de son minerai à portée
        let drills = ms.iter().any(|m| m.ore != 0);
        let mut cands: Vec<(i32, i32)> = Vec::new();
        if drills {
            for m in ms.iter().filter(|m| m.ore != 0) {
                for (i, sp) in w.map.spots.iter().enumerate() {
                    if !ore_fits(w, owner, sp.kind, m.ore) || taken.contains(&(i as u32)) || dist2(ax, ay, sp.x * TILE + TILE, sp.y * TILE + TILE) > r * r {
                        continue;
                    }
                    // la foreuse couvre le gisement (2 × 2 cases) en son milieu
                    let t = (sp.x + 1 - m.w / 2 - m.x, sp.y + 1 - m.h / 2 - m.y);
                    if !cands.contains(&t) {
                        cands.push(t);
                    }
                }
            }
        } else {
            cands.push(home);
        }
        // meilleur décalage : le plus de foreuses posées, puis de modules, puis le plus près de la place d'origine
        let mut best: Option<((i32, i32, i64), (i32, i32), Vec<bool>)> = None;
        for &(tx, ty) in &cands {
            let mut ok: Vec<bool> = Vec::with_capacity(ms.len());
            let mut mine: Vec<(i32, i32, i32, i32)> = Vec::new();
            let mut spots: Vec<u32> = Vec::new();
            for m in &ms {
                let rect = (m.x + tx, m.y + ty, m.w, m.h);
                let mut good = !placed.iter().chain(&mine).any(|&p| overlap(p, rect)) && buildings::can_place(w, owner, m.kind, rect.0, rect.1, 0);
                if good && m.ore != 0 {
                    // foreuse : sur un gisement libre de son minerai
                    let sp = spot_under(w, rect.0, rect.1, m.w, m.h);
                    good = sp != NONE && ore_fits(w, owner, w.map.spots[sp as usize].kind, m.ore) && !taken.contains(&sp) && !spots.contains(&sp);
                    if good {
                        spots.push(sp);
                    }
                }
                if good {
                    mine.push(rect);
                }
                ok.push(good);
            }
            let nd = ms.iter().zip(&ok).filter(|(m, &g)| g && m.ore != 0).count() as i32;
            let nm = ok.iter().filter(|&&g| g).count() as i32;
            let far = -dist2(tx, ty, home.0, home.1);
            let score = (nd, nm, far);
            if best.as_ref().is_none_or(|b| score > b.0) {
                best = Some((score, (tx, ty), ok));
            }
        }
        // un groupe qui a des foreuses se cale sur l'une d'elles : sans foreuse posée, tout le groupe reste replié
        let Some(((nd, _, _), (tx, ty), ok)) = best else { continue };
        if drills && nd == 0 {
            continue;
        }
        for (m, good) in ms.iter().zip(ok) {
            if !good {
                continue;
            }
            let (bx, by) = (m.x + tx, m.y + ty);
            placed.push((bx, by, m.w, m.h));
            if m.ore != 0 {
                taken.push(spot_under(w, bx, by, m.w, m.h));
            }
            let (x, y) = (bx * TILE + m.w * TILE / 2, by * TILE + m.h * TILE / 2);
            w.units.cold[m.u].pack = 0;
            give(w, m.u, false, Order::DeployAt { x, y, dir: m.dir | DEPLOY_STRICT });
        }
    }
}

/// Pour la fiche de l'Arche : modules qu'elle replierait, chenillards de son camp à redéployer.
pub fn info(w: &World, s: usize) -> (usize, usize) {
    (in_range(w, s).len(), members(w, s).len())
}
