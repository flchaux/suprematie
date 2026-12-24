//! Machines jumelles : recherche des jumelles (`twins_of`), partage en dernier recours des ingrédients,
//! des produits (`share_with_twins`) et du combustible (`share_fuel`). La règle « même fabrication » est
//! dans twins.rs.

use super::*;

/// Machines jumelles qui travaillent : elles partagent ingrédients et produits une fois toutes les `TWIN_PERIOD` ticks
/// (à l'arrêt, à chacun de leurs passages).
pub(super) const TWIN_PERIOD: u32 = 10;

/// Machines jumelles de `b`, par indice croissant : bâtiments terminés du même joueur, collés à une de
/// ses faces, qui fabriquent la même chose, ou générateurs qui brûlent les mêmes combustibles (règle dans
/// twins.rs). Elles partagent leurs ingrédients ou leur combustible, et leurs produits, en dernier
/// recours (voir `share_with_twins` et `share_fuel`).
pub fn twins_of(w: &World, b: usize) -> Vec<usize> {
    let mut v = [0usize; MAX_TWINS];
    let n = twins_into(w, b, &mut v);
    v[..n].to_vec()
}

/// Au plus autant de jumelles que de cases autour du plus grand bâtiment de fabrication (5 × 5).
pub(super) const MAX_TWINS: usize = 20;

/// Jumelles de `b` rangées dans `v` (sans allocation), par indice croissant ; renvoie leur nombre.
pub(super) fn twins_into(w: &World, b: usize, v: &mut [usize; MAX_TWINS]) -> usize {
    let bb = &w.buildings[b];
    // une machine en pause ne partage pas (comme pendant une amélioration)
    if paused(bb) {
        return 0;
    }
    // ce qu'elle fabrique (règle commune avec l'aperçu de pose : voir twins.rs)
    let Some(key) = crate::twins::product_key(bb) else { return 0 };
    let (bw, bh) = bb.size();
    let mut n = 0;
    for ty in bb.y - 1..=bb.y + bh {
        for tx in bb.x - 1..=bb.x + bw {
            if !on_face(bb.x, bb.y, bw, bh, tx, ty) || !w.map.inside(tx, ty) {
                continue;
            }
            let o = w.map.occ[w.map.idx(tx, ty)];
            if o == 0 {
                continue;
            }
            let c = (o - 1) as usize;
            if c == b || v[..n].contains(&c) || n == MAX_TWINS {
                continue;
            }
            if crate::twins::twin_with(&w.buildings[c], bb.kind, bb.owner, key) && !paused(&w.buildings[c]) {
                v[n] = c;
                n += 1;
            }
        }
    }
    // Transhumants : les jumelles de tout le réseau de transfert, les plus proches d'abord (MAX_TWINS au plus)
    if crate::transfert::members(w, b).len() > 1 {
        let mut all: Vec<usize> = crate::transfert::members(w, b)
            .iter()
            .map(|&c| c as usize)
            .filter(|&c| c != b && crate::twins::twin_with(&w.buildings[c], bb.kind, bb.owner, key) && !paused(&w.buildings[c]))
            .chain(v[..n].iter().copied())
            .collect();
        all.sort_unstable();
        all.dedup();
        crate::transfert::sort_by_hops(w, b, &mut all);
        n = all.len().min(MAX_TWINS);
        v[..n].copy_from_slice(&all[..n]);
        crate::priorite::sort_by_rank(w, &mut v[..n]);
        return n;
    }
    v[..n].sort_unstable();
    // priorités (priorite.rs) : les jumelles prioritaires d'abord, l'ordre d'avant à priorité égale
    crate::priorite::sort_by_rank(w, &mut v[..n]);
    n
}

/// Partage avec les machines jumelles, en dernier recours : les bras, les tapis et les voisins qui
/// livrent ou reçoivent directement passent toujours avant (voir `share_inputs` et `share_outputs`).
/// Renvoie vrai si `b` attend de remettre ses produits à une jumelle (il repasse alors bientôt).
pub(super) fn share_with_twins(w: &mut World, b: usize) -> bool {
    let working = w.buildings[b].working;
    if working && !crate::transfert::on_pass(w, w.buildings[b].owner, TWIN_PERIOD) {
        return false;
    }
    let mut twins = [0usize; MAX_TWINS];
    let n = twins_into(w, b, &mut twins);
    if n == 0 {
        return false;
    }
    share_inputs(w, b, &twins[..n]);
    w.buildings[b].def().class == BClass::Crafter && share_outputs(w, b, &twins[..n])
}

/**
 * Combustible partagé entre générateurs jumeaux, par unités de réservoir (un hydrocarbure, un quart de
 * cellule d'énergie), comme les ingrédients : une unité passe du mieux pourvu à l'autre quand l'écart
 * atteint 2 unités (le transfert réduit l'écart : pas d'aller-retour ; rien ne se perd, l'énergie est
 * déplacée).
 * - Un générateur sans fournisseur propre (`own_feed`) s'équilibre avec ses voisins : un seul tapis
 *   suffit pour un groupe de générateurs collés.
 * - Un générateur qui a ses bras, ses tapis, un extracteur, une raffinerie ou un dépôt collés se sert
 *   d'abord chez eux : il ne prend chez ses voisins que s'il lui reste moins de 2 unités.
 */
pub(super) fn share_fuel(w: &mut World, b: usize, twins: &[usize]) {
    let unit = fuel_tank(w.buildings[b].kind) / FUEL_TANK_UNITS;
    let mut b_feed: Option<bool> = None;
    for &c in twins {
        let (mine, theirs) = (w.buildings[b].fuel, w.buildings[c].fuel);
        // priorités (priorite.rs) : le moins prioritaire donne une unité au plus prioritaire qui n'en a plus que 2
        // (sans écart exigé) ; le plus prioritaire ne donne qu'en gardant 2 unités
        let (rb, rc) = (crate::priorite::rank(&w.buildings[b]), crate::priorite::rank(&w.buildings[c]));
        let (from, to, have) = if rb != rc {
            let (hi, lo) = if rb < rc { (b, c) } else { (c, b) };
            let (fh, fl) = (w.buildings[hi].fuel, w.buildings[lo].fuel);
            if fh < 2 * unit && fl >= unit && fh + unit <= tank_of(&w.buildings[hi]) && !crate::ameliorations::fuelfree(&w.buildings[hi]) && !peaker(&w.buildings[hi]) {
                w.buildings[lo].fuel -= unit;
                w.buildings[hi].fuel += unit;
                refueled(&mut w.buildings[hi]);
                if fh <= 0 {
                    w.power_dirty = true;
                }
                continue;
            }
            if fh >= fl + 2 * unit && fh - unit >= 2 * unit {
                (hi, lo, fl)
            } else {
                continue;
            }
        } else if mine >= theirs + 2 * unit {
            (b, c, theirs)
        } else if theirs >= mine + 2 * unit {
            (c, b, mine)
        } else {
            continue;
        };
        // une turbine à vapeur sur un geyser (un échangeur sur la lave) ne brûle rien : elle donne son combustible, n'en reçoit pas ; une centrale
        // d'appoint garde sa réserve pour les creux de sa zone : elle donne aux générateurs collés, n'en reçoit pas
        if crate::ameliorations::fuelfree(&w.buildings[to]) || peaker(&w.buildings[to]) {
            continue;
        }
        let fed = if to == b { *b_feed.get_or_insert_with(|| own_feed(w, b)) } else { own_feed(w, c) };
        if (fed && have >= 2 * unit) || have + unit > tank_of(&w.buildings[to]) {
            continue;
        }
        w.buildings[from].fuel -= unit;
        w.buildings[to].fuel += unit;
        refueled(&mut w.buildings[to]);
        if have <= 0 {
            // de nouveau alimenté : sa zone revient
            w.power_dirty = true;
        }
    }
}

/// Le bâtiment `bb` se sert-il de l'objet `it` (ingrédient de sa recette, lot de recherche, composant
/// de l'unité en tête de sa file, combustible d'un générateur) ?
fn uses_item(bb: &Building, it: u8) -> bool {
    match bb.def().class {
        BClass::Crafter => bb.recipe != RECIPE_NONE && RECIPES[bb.recipe as usize].inputs.iter().any(|x| x.0 == it),
        BClass::Lab => (PACK1..PACK1 + 6).contains(&it),
        BClass::Factory => bb.queue.first().is_some_and(|q| udef(q.0).cost.iter().any(|c| c.0 == it)),
        BClass::Power => fuel_for(bb, it) > 0,
        _ => false,
    }
}

/// Le bâtiment `b` a-t-il ses propres fournisseurs : un bras qui dépose dans son emprise, un tapis qui y
/// finit, un voisin collé qui lui donne directement des objets dont il se sert (extracteur, fabricant),
/// un dépôt collé pour une usine ou un générateur ? Une jumelle ne compte pas (elle ne lui donne pas ses
/// produits).
pub(crate) fn own_feed(w: &World, b: usize) -> bool {
    let bb = &w.buildings[b];
    let (bw, bh) = bb.size();
    let inside = |x: i32, y: i32| x >= bb.x && x < bb.x + bw && y >= bb.y && y < bb.y + bh;
    let r = ARM_REACH_MAX;
    for ty in bb.y - r..bb.y + bh + r {
        for tx in bb.x - r..bb.x + bw + r {
            if inside(tx, ty) || !w.map.inside(tx, ty) {
                continue;
            }
            let o = w.map.occ[w.map.idx(tx, ty)];
            if o == 0 {
                continue;
            }
            let c = (o - 1) as usize;
            let cb = &w.buildings[c];
            if !cb.alive || !cb.complete() {
                continue;
            }
            let face = on_face(bb.x, bb.y, bw, bh, tx, ty);
            let fed = match cb.def().class {
                BClass::Inserter => {
                    let (_, (dx, dy)) = arm_ends(cb);
                    inside(dx, dy)
                }
                BClass::Belt if face && cb.line != NONE => {
                    let l = &w.belts.lines[cb.line as usize];
                    l.out_floor == 0 && l.out_pos >= 0 && l.tiles.last() == Some(&(c as u32)) && inside(l.out_pos % w.map.w, l.out_pos / w.map.w)
                }
                BClass::Depot => face && cb.owner == bb.owner && matches!(bb.def().class, BClass::Factory | BClass::Power),
                BClass::Crafter if face && cb.owner == bb.owner && cb.recipe != RECIPE_NONE => uses_item(bb, RECIPES[cb.recipe as usize].output.0),
                BClass::Extractor => face && cb.owner == bb.owner && uses_item(bb, cb.recipe),
                _ => false,
            };
            if fed {
                return true;
            }
        }
    }
    // Transhumants : un fournisseur n'importe où dans le réseau de transfert (soute, foreuse, fabricant)
    crate::transfert::members(w, b).iter().any(|&c| {
        let cb = &w.buildings[c as usize];
        c as usize != b
            && match cb.def().class {
                BClass::Depot => matches!(bb.def().class, BClass::Factory | BClass::Power),
                BClass::Crafter => cb.recipe != RECIPE_NONE && uses_item(bb, RECIPES[cb.recipe as usize].output.0),
                BClass::Extractor => uses_item(bb, cb.recipe),
                _ => false,
            }
    })
}

/// Arrivée d'un ingrédient par un bras (voir `input_feeds`).
pub const FEED_ARM: u8 = 1;
/// Arrivée par un tapis qui finit dans le bâtiment.
pub const FEED_BELT: u8 = 2;
/// Arrivée directe d'un voisin collé (extracteur, fabricant) ou du réseau de transfert des Transhumants.
pub const FEED_NEAR: u8 = 4;

/// Peut-on prendre l'objet `it` à la case (x, y) en ce moment : tapis qui en porte sur sa file, dépôt
/// qui en a, fabricant ou extracteur qui le produit ?
fn source_has(w: &World, x: i32, y: i32, it: u8) -> bool {
    if !w.map.inside(x, y) {
        return false;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    if o == 0 {
        return false;
    }
    let cb = &w.buildings[(o - 1) as usize];
    if !cb.alive || !cb.complete() {
        return false;
    }
    match cb.def().class {
        BClass::Belt => cb.line != NONE && w.belts.lines[cb.line as usize].items.iter().any(|&(i, _)| i == it),
        BClass::Crafter => cb.recipe != RECIPE_NONE && RECIPES[cb.recipe as usize].output.0 == it,
        BClass::Extractor => cb.recipe == it,
        _ => crate::drones::has(&cb.stash, it) > 0,
    }
}

/// Fiche d'un fabricant : pour chaque ingrédient de sa recette, d'où il peut en arriver en ce moment
/// (`FEED_ARM` | `FEED_BELT` | `FEED_NEAR`) : un bras qui dépose dans son emprise et dont la prise en a
/// (tapis qui en porte, dépôt qui en a, machine qui le produit), un tapis qui y finit et en porte, un
/// voisin collé ou un membre du réseau de transfert qui le produit. 0 : rien ne l'apporte (hors jumelles).
/// Lecture seule, pour l'interface.
pub fn input_feeds(w: &World, b: usize) -> Vec<u8> {
    let bb = &w.buildings[b];
    if bb.def().class != BClass::Crafter || bb.recipe == RECIPE_NONE {
        return Vec::new();
    }
    let items: Vec<u8> = RECIPES[bb.recipe as usize].inputs.iter().map(|x| x.0).collect();
    item_feeds(w, b, &items)
}

/// Laboratoire : lots de données que ses propres fournisseurs lui apportent en ce moment (bit `j` : lot `PACK1 + j`).
/// Un laboratoire nourri en lots 3 et 4 par son bras n'a aucun fournisseur de lots 1 et 2 : pour ceux-là, il se
/// comporte en jumelle sans fournisseur (voir `share_inputs`).
fn lab_feeds(w: &World, b: usize) -> u8 {
    let packs: [u8; 6] = std::array::from_fn(|j| PACK1 + j as u8);
    item_feeds(w, b, &packs).iter().enumerate().fold(0, |m, (j, &f)| if f != 0 { m | 1 << j } else { m })
}

/// Pour chaque objet de `items`, d'où il peut arriver dans le bâtiment `b` en ce moment (voir `input_feeds`).
fn item_feeds(w: &World, b: usize, items: &[u8]) -> Vec<u8> {
    let bb = &w.buildings[b];
    let mut out = vec![0u8; items.len()];
    let (bw, bh) = bb.size();
    let inside = |x: i32, y: i32| x >= bb.x && x < bb.x + bw && y >= bb.y && y < bb.y + bh;
    let r = ARM_REACH_MAX;
    for ty in bb.y - r..bb.y + bh + r {
        for tx in bb.x - r..bb.x + bw + r {
            if inside(tx, ty) || !w.map.inside(tx, ty) {
                continue;
            }
            let o = w.map.occ[w.map.idx(tx, ty)];
            if o == 0 {
                continue;
            }
            let c = (o - 1) as usize;
            let cb = &w.buildings[c];
            if !cb.alive || !cb.complete() {
                continue;
            }
            let face = on_face(bb.x, bb.y, bw, bh, tx, ty);
            for (j, &it) in items.iter().enumerate() {
                out[j] |= match cb.def().class {
                    BClass::Inserter => {
                        let ((px, py), (dx, dy)) = arm_ends(cb);
                        if inside(dx, dy) && source_has(w, px, py, it) {
                            FEED_ARM
                        } else {
                            0
                        }
                    }
                    BClass::Belt if face && cb.line != NONE => {
                        let l = &w.belts.lines[cb.line as usize];
                        let ends = l.out_floor == 0 && l.out_pos >= 0 && l.tiles.last() == Some(&(c as u32)) && inside(l.out_pos % w.map.w, l.out_pos / w.map.w);
                        if ends && l.items.iter().any(|&(i, _)| i == it) {
                            FEED_BELT
                        } else {
                            0
                        }
                    }
                    BClass::Crafter if face && cb.owner == bb.owner && cb.recipe != RECIPE_NONE && RECIPES[cb.recipe as usize].output.0 == it => FEED_NEAR,
                    BClass::Extractor if face && cb.owner == bb.owner && cb.recipe == it => FEED_NEAR,
                    _ => 0,
                };
            }
        }
    }
    // Transhumants : un fournisseur n'importe où dans le réseau de transfert
    for &c in crate::transfert::members(w, b) {
        let cb = &w.buildings[c as usize];
        if c as usize == b {
            continue;
        }
        for (j, &it) in items.iter().enumerate() {
            let gives = match cb.def().class {
                BClass::Depot => crate::drones::has(&cb.stash, it) > 0,
                BClass::Crafter => cb.recipe != RECIPE_NONE && RECIPES[cb.recipe as usize].output.0 == it,
                BClass::Extractor => cb.recipe == it,
                _ => false,
            };
            if gives {
                out[j] |= FEED_NEAR;
            }
        }
    }
    out
}

/**
 * Ingrédients partagés avec les jumelles : pour chaque ingrédient, de la mieux pourvue vers l'autre,
 * seulement quand l'écart atteint 2 (jamais d'aller-retour : le transfert réduit l'écart).
 * - Une jumelle sans fournisseur propre (`own_feed`) s'équilibre avec ses voisines, de la moitié de l'écart
 *   à chaque passage : un seul tapis suffit pour une rangée, aussi longue soit-elle.
 * - Une jumelle qui a ses bras ou ses tapis se sert d'abord chez eux : elle ne prend chez ses voisines
 *   que si elle est à l'arrêt faute de cet ingrédient, juste de quoi lancer une fabrication.
 */
fn share_inputs(w: &mut World, b: usize, twins: &[usize]) {
    // emplacements partagés : (indice dans inv ou stash, objet, quantité pour une fabrication)
    let slots: Vec<(usize, u8, u16)> = {
        let bb = &w.buildings[b];
        match bb.def().class {
            BClass::Crafter => RECIPES[bb.recipe as usize].inputs.iter().enumerate().map(|(j, &x)| (j, x.0, input_need(bb.kind, x))).collect(),
            BClass::Lab => {
                let t = w.players[bb.owner as usize].research;
                let tier = if t == 0 { 0 } else { TECHS[t as usize].tier as usize };
                (0..6).map(|j| (j, PACK1 + j as u8, (j < tier) as u16)).collect()
            }
            BClass::Factory => udef(bb.queue[0].0).cost.iter().map(|c| (c.0 as usize, c.0, c.1 * batch(bb.queue[0].0))).collect(),
            _ => return,
        }
    };
    let factory = w.buildings[b].def().class == BClass::Factory;
    let lab = w.buildings[b].def().class == BClass::Lab;
    let get = |bb: &Building, j: usize| if factory { factory_has(bb, j as u8) } else { bb.inv[j] };
    // à l'arrêt faute d'ingrédients, et pas parce que ses produits ne partent pas
    let idle = |bb: &Building| {
        !bb.working && (bb.def().class != BClass::Crafter || bb.out + RECIPES[bb.recipe as usize].output.1 as u16 <= crafter_out_cap(RECIPES[bb.recipe as usize].output.1 as u16))
    };
    // fournisseurs propres, calculés à la demande (un parcours du pourtour) : masque des emplacements nourris. Un
    // laboratoire les compte lot par lot (`lab_feeds`) : nourri en lots 3 et 4 par son bras, il partage les lots 1 et
    // 2 comme une jumelle sans fournisseur (sinon il ne prenait que les siens, et sa voisine n'en recevait jamais).
    // Les autres machines : tous les emplacements ou aucun (`own_feed`).
    let feeds = |w: &World, m: usize| if lab { lab_feeds(w, m) as u64 } else if own_feed(w, m) { u64::MAX } else { 0 };
    let fed_at = |mask: u64, j: usize| if lab { mask >> j & 1 != 0 } else { mask != 0 };
    let mut b_feed: Option<u64> = None;
    // laboratoires : distance à un laboratoire nourri de chaque lot, calculée à la demande
    let mut b_hops: [Option<Option<usize>>; 6] = [None; 6];
    for &c in twins {
        let mut c_feed: Option<u64> = None;
        let mut c_hops: [Option<Option<usize>>; 6] = [None; 6];
        let (rb, rc) = (crate::priorite::rank(&w.buildings[b]), crate::priorite::rank(&w.buildings[c]));
        for &(j, it, need) in &slots {
            let (mine, theirs) = (get(&w.buildings[b], j), get(&w.buildings[c], j));
            // priorités (priorite.rs) : entre jumelles de priorités différentes, la moins prioritaire donne à l'autre de
            // quoi lancer une fabrication dès qu'il lui en manque (sans écart exigé) ; la plus prioritaire ne donne
            // qu'en gardant deux fabrications
            if rb != rc {
                let (hi, lo, hv, lv) = if rb < rc { (b, c, mine, theirs) } else { (c, b, theirs, mine) };
                let (from, to, mut k) = if hv < need && lv > 0 {
                    (lo, hi, (need - hv).min(lv))
                } else if hv >= lv + 2 && hv > 2 * need {
                    let mask = if lo == b { *b_feed.get_or_insert_with(|| feeds(w, b)) } else { *c_feed.get_or_insert_with(|| feeds(w, c)) };
                    let fed = fed_at(mask, j);
                    let k = if !fed {
                        1
                    } else if lv < need && idle(&w.buildings[lo]) {
                        (need - lv).min((hv - lv) / 2)
                    } else {
                        0
                    };
                    (hi, lo, k.min(hv - 2 * need))
                } else {
                    continue;
                };
                if factory {
                    k = k.min(factory_room(&w.buildings[to], it));
                }
                if k == 0 {
                    continue;
                }
                if factory {
                    w.buildings[from].stash[j] -= k;
                    factory_put(&mut w.buildings[to], it, k);
                } else {
                    w.buildings[from].inv[j] -= k;
                    w.buildings[to].inv[j] += k;
                }
                w.buildings[to].wake = 0;
                continue;
            }
            let (from, to, have, gap) = if mine > theirs {
                (b, c, theirs, mine - theirs)
            } else if theirs > mine {
                (c, b, mine, theirs - mine)
            } else {
                continue;
            };
            // écart d'un seul objet : seulement le long d'une ligne de laboratoires, vers celui qui est plus loin
            // d'un laboratoire nourri (voir `feed_hops`)
            if gap < 2 {
                if !lab || have >= LAB_HOLD || !(w.buildings[from].working || have + gap > need) {
                    continue;
                }
                let hb = *b_hops[j].get_or_insert_with(|| feed_hops(w, b, j));
                let hc = *c_hops[j].get_or_insert_with(|| feed_hops(w, c, j));
                let (hf, ht) = if from == b { (hb, hc) } else { (hc, hb) };
                if !hf.is_some_and(|f| ht.is_some_and(|t| f < t)) {
                    continue;
                }
            }
            let mask = if to == b { *b_feed.get_or_insert_with(|| feeds(w, b)) } else { *c_feed.get_or_insert_with(|| feeds(w, c)) };
            let fed = fed_at(mask, j);
            let mut k = if !fed {
                // la moitié de l'écart d'un coup (un seul objet à un objet d'écart, ligne de laboratoires) : le débit
                // d'une rangée ne dépend pas de sa longueur, et la donneuse en garde toujours au moins autant
                (gap / 2).max(1)
            } else if have < need && idle(&w.buildings[to]) {
                (need - have).min(gap / 2)
            } else {
                continue;
            };
            if k == 0 {
                continue;
            }
            if factory {
                k = k.min(factory_room(&w.buildings[to], it));
                if k == 0 {
                    continue;
                }
                w.buildings[from].stash[j] -= k;
                factory_put(&mut w.buildings[to], it, k);
            } else {
                w.buildings[from].inv[j] -= k;
                w.buildings[to].inv[j] += k;
            }
            w.buildings[to].wake = 0;
        }
    }
}

/// Lots de chaque sorte qu'un laboratoire prend par ses bras et ses tapis (voir `accepts`).
pub(super) const LAB_HOLD: u16 = 2;

/**
 * Ligne de laboratoires : nombre de jumelles à traverser depuis `b` pour atteindre un laboratoire qui a ses
 * propres fournisseurs du lot `PACK1 + j` (`lab_feeds` ; 0 pour `b` lui-même), parcours en largeur de `MAX_ROW` machines au plus.
 * Un laboratoire ne prend que `LAB_HOLD` lots de chaque sorte, si bien que l'écart de 2 exigé entre jumelles
 * ne dépasserait jamais la voisine du laboratoire nourri. À un objet d'écart, un lot passe donc encore d'un
 * laboratoire à une voisine plus loin du fournisseur : il ne coule que dans ce sens (jamais d'aller-retour),
 * et seulement si la donneuse n'en a pas besoin tout de suite (elle travaille déjà, ou en a plus que sa
 * recherche n'en prend). `None` : aucun laboratoire nourri dans la ligne.
 */
fn feed_hops(w: &World, b: usize, j: usize) -> Option<usize> {
    let mut seen: Vec<(usize, usize)> = vec![(b, 0)];
    let mut v = [0usize; MAX_TWINS];
    let mut i = 0;
    while i < seen.len() {
        let (m, d) = seen[i];
        i += 1;
        if lab_feeds(w, m) >> j & 1 != 0 {
            return Some(d);
        }
        let n = twins_into(w, m, &mut v);
        for &c in &v[..n] {
            if seen.len() < MAX_ROW && !seen.iter().any(|s| s.0 == c) {
                seen.push((c, d + 1));
            }
        }
    }
    None
}

/// Sorties propres d'un fabricant pour son produit `it` : ses bras, ses tapis de sortie et les voisins
/// collés qui peuvent le recevoir (un fabricant voisin seulement si sa recette s'en sert, ce qui exclut
/// les jumelles). Renvoie (au moins une sortie, au moins une sortie prête maintenant).
fn own_outlets(w: &World, b: usize, it: u8) -> (bool, bool) {
    let mut any = false;
    for c in outlets_of(w, b) {
        let cb = &w.buildings[c];
        if cb.def().class == BClass::Crafter && !uses_item(cb, it) {
            continue;
        }
        any = true;
        if outlet_ready(w, b, c, it) {
            return (true, true);
        }
    }
    (any, false)
}

/**
 * Produits finis remis aux jumelles, en dernier recours : une machine les donne à une voisine seulement
 * si aucune de ses propres sorties (bras, tapis, voisin collé) n'est prête et qu'elle n'en a aucune ou
 * qu'elle est pleine (elle ne lancerait plus de fabrication). La voisine les prend seulement si une de
 * ses propres sorties est prête, et seulement jusqu'à garder la place d'une de ses fabrications (`twin_room`) :
 * sa production passe avant, et elle ne les rend jamais (elle a une sortie prête, la donneuse n'en a pas).
 * Renvoie vrai si `b` garde des produits qu'il voudrait remettre à une jumelle.
 */
fn share_outputs(w: &mut World, b: usize, twins: &[usize]) -> bool {
    let rec = &RECIPES[w.buildings[b].recipe as usize];
    let (it, on) = (rec.output.0, rec.output.1 as u16);
    let cap = crafter_out_cap(on);
    // donneuse : produits en attente, aucune sortie propre prête, et aucune sortie ou plus de place
    let stuck = |out: u16, (any, ready): (bool, bool)| out > 0 && !ready && (!any || out + on > cap);
    // sorties propres de `b`, calculées à la demande (un parcours du pourtour)
    let mut b_outs: Option<(bool, bool)> = None;
    if w.buildings[b].out > 0 {
        b_outs = Some(own_outlets(w, b, it));
    }
    // place d'une receveuse pour les produits d'une jumelle : son plafond moins une fabrication, qu'elle garde
    // pour la sienne
    let room = |out: u16| twin_room(on).saturating_sub(out);
    let mut waiting = false;
    for &c in twins {
        let (bo, co) = (w.buildings[b].out, w.buildings[c].out);
        let (g, r) = if b_outs.is_some_and(|o| stuck(bo, o)) {
            waiting = true;
            // receveuse : de la place et une sortie propre prête
            if room(co) == 0 || !own_outlets(w, c, it).1 {
                continue;
            }
            (b, c)
        } else if co > 0 && room(bo) > 0 && stuck(co, own_outlets(w, c, it)) && b_outs.get_or_insert_with(|| own_outlets(w, b, it)).1 {
            (c, b)
        } else {
            continue;
        };
        let k = w.buildings[g].out.min(room(w.buildings[r].out));
        w.buildings[g].out -= k;
        w.buildings[r].out += k;
        // la donneuse peut relancer une fabrication, la receveuse pose les produits sur ses sorties
        w.buildings[g].wake = 0;
        w.buildings[r].wake = 0;
        wake_watchers(w, r);
    }
    // rangée de jumelles : toujours bloquée, sans jumelle collée qui ait une sortie prête, elle remet ses produits à
    // la jumelle qui la rapproche d'une sortie prête (`relay_toward_outlet`), si celle-ci a de la place ; de
    // proche en proche, ils atteignent la machine qui a la sortie
    if b_outs.is_some_and(|o| stuck(w.buildings[b].out, o)) {
        if let Some(r) = relay_toward_outlet(w, b, it, twins) {
            if room(w.buildings[r].out) > 0 {
                let k = w.buildings[b].out.min(room(w.buildings[r].out));
                w.buildings[b].out -= k;
                w.buildings[r].out += k;
                w.buildings[b].wake = 0;
                w.buildings[r].wake = 0;
                wake_watchers(w, r);
            }
        }
    }
    waiting && b_outs.is_some_and(|o| stuck(w.buildings[b].out, o))
}

/// Produits d'une jumelle qu'une machine garde au plus en attente (`on` : produits d'une fabrication) : son
/// plafond de sortie moins une fabrication, pour que la sienne se pose toujours. Plusieurs produits passent
/// donc à chaque passage : le débit d'une rangée de jumelles ne dépend pas de sa longueur.
pub(super) fn twin_room(on: u16) -> u16 {
    crafter_out_cap(on) - on
}

/// Au plus tant de machines parcourues pour trouver une sortie le long d'une rangée de jumelles.
const MAX_ROW: usize = 64;

/**
 * Jumelle de `b` par laquelle passer pour atteindre la plus proche machine de la rangée qui a une sortie prête
 * pour `it` (en nombre de jumelles traversées ; à égalité, par indice croissant à chaque pas). Aucune : `None`.
 * Les produits ne vont que vers une machine plus proche de la sortie : jamais d'aller-retour.
 */
fn relay_toward_outlet(w: &World, b: usize, it: u8, twins: &[usize]) -> Option<usize> {
    // (machine, jumelle de `b` par laquelle on l'atteint), dans l'ordre du parcours en largeur
    let mut seen: Vec<(usize, usize)> = twins.iter().map(|&c| (c, c)).collect();
    let mut v = [0usize; MAX_TWINS];
    let mut i = 0;
    while i < seen.len() {
        let (m, first) = seen[i];
        i += 1;
        if own_outlets(w, m, it).1 {
            return Some(first);
        }
        let n = twins_into(w, m, &mut v);
        for &c in &v[..n] {
            if seen.len() < MAX_ROW && c != b && !seen.iter().any(|s| s.0 == c) {
                seen.push((c, first));
            }
        }
    }
    None
}
