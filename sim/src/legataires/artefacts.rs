//! Artefacts des Anciens (docs/spec/races.md, « Recherche et artefacts ») : grands vestiges posés sur la carte, clins
//! d'œil à des films, des séries et des jeux. Ce sont des bâtiments de la faune (classe Ruin), indestructibles, qui
//! bloquent le passage au sol et que tous les joueurs voient ; seuls les Anciens les étudient.
//!
//! - Pose : à la première seconde d'une Cité, si aucune Cité ne les a encore posés, PER_GAME types tirés sans remise
//!   parmi les types d'artefacts (B_ART_FIRST à B_ART_LAST), sur la terre ferme, loin des départs et les uns des
//!   autres (`place_world`). Une partie sans les Anciens n'en a donc aucun.
//! - Chaque joueur des Anciens garde son état de chaque artefact (`Cite::arts`) : plusieurs joueurs étudient le même.
//! - Repérage : chaque seconde, un artefact à SEE_NAVETTE cases d'une navette de recherche du joueur, ou à SEE_CITE de
//!   sa Cité, est repéré (EV_ARTEFACT_SEEN).
//! - Étude (ordre Study, clic droit d'une navette sur un artefact) : la navette s'approche à STUDY_RANGE cases du bord,
//!   s'arrête et projette son faisceau (UF_WORKING) ; au bout de STUDY_TICKS (80 s), l'artefact est étudié
//!   (EV_ARTEFACT) : la recherche reçoit GRANT_E d'avance (`recherche::grant`) et le cœur produit ARTEFACT_PCT % de
//!   plus (`core_e`, `Cite::relics`). Une étude interrompue est perdue. Deux navettes étudient deux fois plus vite.
//! - Exploration automatique (recherche T_L_EXPLORATION, ordre O_L_AUTO) : la navette va étudier l'artefact non étudié
//!   le plus proche, ses capteurs le devinant même non repéré ; touchée ou sous LOW_PCT % de ses points de vie, elle
//!   rentre à la Cité, et repart une fois au calme depuis CALM ticks et réparée à READY_PCT %. Un ordre du joueur
//!   arrête le mode automatique.

use super::*;

/// Artefacts posés par partie (au plus : une petite carte en prend moins). Cinq depuis le 21 décembre 2026 (dix
/// avant) : chacun compte, et la carte n'en est pas couverte.
pub const PER_GAME: usize = 5;
/// Distance aux départs (cases) et entre deux artefacts, au moins, de centre à centre.
pub const FAR_FROM_START: i32 = 30;
pub const GAP: i32 = 24;
/// Rayons de repérage (cases) : navette de recherche, Cité.
pub const SEE_NAVETTE: i32 = 20;
pub const SEE_CITE: i32 = 30;
/// Étude : distance de la navette au bord de l'artefact (cases), durée (ticks : 80 s depuis le 21 décembre 2026, 20 s
/// avant ; la navette, sans arme, reste exposée), avance de recherche gagnée (E).
pub const STUDY_RANGE: i32 = 3;
pub const STUDY_TICKS: u16 = 1600;
pub const GRANT_E: i32 = 1500;
/// États d'un artefact pour un joueur.
pub const ST_HIDDEN: u8 = 0;
pub const ST_SEEN: u8 = 1;
pub const ST_FOUND: u8 = 2;
/// Événements : artefact repéré, étudié (joueur, x, y en sous-unités).
pub const EV_ARTEFACT_SEEN: i32 = 127;
pub const EV_ARTEFACT: i32 = 128;
/// Exploration automatique (`UnitCold::auto`) : arrêtée, en route ou à l'étude, repliée vers la Cité.
pub const AUTO_OFF: u8 = 0;
pub const AUTO_ON: u8 = 1;
pub const AUTO_BACK: u8 = 2;
/// Repli : points de vie (%) sous lesquels la navette rentre, calme (ticks sans coup reçu) et points de vie (%) pour
/// repartir.
pub const LOW_PCT: i32 = 50;
pub const CALM: u32 = 200;
pub const READY_PCT: i32 = 90;

#[derive(Clone, Default, Debug)]
pub struct Artefact {
    /// case du centre de l'artefact
    pub x: i32,
    pub y: i32,
    /// ST_…
    pub state: u8,
    /// ticks d'étude déjà faits
    pub dig: u16,
    /// référence du bâtiment de l'artefact
    pub b: u32,
}
crate::ser_struct!(Artefact { x, y, state, dig; since 52: b });

/// Case du centre du bâtiment `b`.
fn center_tile(w: &World, b: usize) -> (i32, i32) {
    let (x, y) = w.buildings[b].center();
    (x / TILE, y / TILE)
}

/// Pose les artefacts de la partie : PER_GAME types tirés sans remise, chacun sur la terre ferme, loin des départs
/// et des autres artefacts.
pub fn place_world(w: &mut World) {
    let owner = w.nature.owner;
    let mut kinds: Vec<u16> = (B_ART_FIRST..=B_ART_LAST).collect();
    for i in (1..kinds.len()).rev() {
        let j = w.rng.below(i as u32 + 1) as usize;
        kinds.swap(i, j);
    }
    kinds.truncate(PER_GAME);
    let starts = w.map.starts.clone();
    let mut spots: Vec<(i32, i32)> = Vec::new();
    let far = |ax: i32, ay: i32, bx: i32, by: i32, r: i32| (ax - bx) * (ax - bx) + (ay - by) * (ay - by) >= r * r;
    for &kind in &kinds {
        let (bw, bh) = (bdef(kind).size.0 as i32, bdef(kind).size.1 as i32);
        if w.map.w < bw + 6 || w.map.h < bh + 6 {
            continue;
        }
        for _ in 0..150 {
            let x = w.rng.range(2, w.map.w - bw - 3);
            let y = w.rng.range(2, w.map.h - bh - 3);
            let (cx, cy) = (x + bw / 2, y + bh / 2);
            if !starts.iter().all(|&(sx, sy)| far(cx, cy, sx, sy, FAR_FROM_START)) || !spots.iter().all(|&(ax, ay)| far(cx, cy, ax, ay, GAP)) {
                continue;
            }
            if let Some(b) = crate::buildings::place_building(w, owner, kind, x, y, 0) {
                crate::buildings::complete_building(w, b);
                w.buildings[b].working = true;
                spots.push((cx, cy));
                break;
            }
        }
    }
}

/// Liste des artefacts de la carte pour la Cité `k` : un par bâtiment d'artefact, par indice croissant. Les `relics`
/// premiers sont étudiés (sauvegarde d'avant la version 52, où les artefacts étaient propres au joueur).
fn sync(w: &mut World, k: usize) {
    let relics = w.cites[k].relics as usize;
    let mut arts = Vec::new();
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && is_artefact(w.buildings[b].kind) {
            let (x, y) = center_tile(w, b);
            arts.push(Artefact { x, y, b: w.building_ref(b), ..Artefact::default() });
        }
    }
    for a in arts.iter_mut().take(relics) {
        a.state = ST_FOUND;
    }
    w.cites[k].arts = arts;
    w.cites[k].placed = true;
}

/// Pose les artefacts de la partie s'il le faut, et la liste de la Cité `k` s'il ne l'a pas encore.
pub fn place(w: &mut World, k: usize) {
    if w.cites[k].placed {
        return;
    }
    if !w.cites.iter().any(|c| c.placed) && !w.buildings.iter().any(|b| b.alive && is_artefact(b.kind)) {
        place_world(w);
    }
    sync(w, k);
}

/// Indice de l'artefact du bâtiment `rf` dans la liste de la Cité `k`.
fn index_of(w: &World, k: usize, rf: u32) -> Option<usize> {
    w.cites[k].arts.iter().position(|a| a.b == rf)
}

/// L'artefact `rf` peut-il être étudié par le joueur `p` ? Indice de sa Cité et de l'artefact dans sa liste.
pub fn studiable(w: &World, p: u8, rf: u32) -> Option<(usize, usize)> {
    let b = w.building(rf)?;
    if !is_artefact(w.buildings[b].kind) {
        return None;
    }
    let k = cite_of(w, lien::cite(w, p)?)?;
    let j = index_of(w, k, rf)?;
    (w.cites[k].arts[j].state != ST_FOUND).then_some((k, j))
}

/// Un tick d'étude de l'artefact `rf` par la navette `s`, arrivée près de lui ; vrai si l'étude est finie.
pub fn study_tick(w: &mut World, s: usize, rf: u32) -> bool {
    let p = w.units.owner[s];
    let Some((k, j)) = studiable(w, p, rf) else { return true };
    let (px, py) = (w.cites[k].arts[j].x * TILE + TILE / 2, w.cites[k].arts[j].y * TILE + TILE / 2);
    if w.cites[k].arts[j].state == ST_HIDDEN {
        w.cites[k].arts[j].state = ST_SEEN;
        w.ev(EV_ARTEFACT_SEEN, p as i32, px, py, 0);
    }
    let art = &mut w.cites[k].arts[j];
    art.dig = art.dig.saturating_add(1);
    if art.dig < STUDY_TICKS {
        return false;
    }
    art.state = ST_FOUND;
    w.cites[k].relics = w.cites[k].relics.saturating_add(1);
    w.ev(EV_ARTEFACT, p as i32, px, py, 0);
    super::recherche::grant(w, p, GRANT_E);
    true
}

/// Artefact que la navette `u` étudie (ordre Study en tête de file).
fn studying(w: &World, u: usize) -> Option<u32> {
    match w.units.cold[u].orders.first() {
        Some(&Order::Study { target }) => Some(target),
        _ => None,
    }
}

/// Une seconde de repérage, d'étude et d'exploration automatique pour le joueur de la Cité `s` (état `k`).
pub fn second(w: &mut World, k: usize, s: usize) {
    place(w, k);
    let p = w.units.owner[s];
    // navettes du joueur, par indice croissant
    let shuttles: Vec<usize> = (0..w.units.alive.len()).filter(|&u| w.units.alive[u] && w.units.owner[u] == p && w.units.kind[u] == U_L_NAVETTE).collect();
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let near = |ax: i32, ay: i32, x: i32, y: i32, r: i32| {
        let r = (r * TILE) as i64;
        dist2(ax * TILE + TILE / 2, ay * TILE + TILE / 2, x, y) <= r * r
    };
    for j in 0..w.cites[k].arts.len() {
        let a = w.cites[k].arts[j].clone();
        if a.state == ST_FOUND {
            continue;
        }
        if a.state == ST_HIDDEN && (near(a.x, a.y, cx, cy, SEE_CITE) || shuttles.iter().any(|&u| near(a.x, a.y, w.units.x[u], w.units.y[u], SEE_NAVETTE))) {
            w.cites[k].arts[j].state = ST_SEEN;
            w.ev(EV_ARTEFACT_SEEN, p as i32, a.x * TILE + TILE / 2, a.y * TILE + TILE / 2, 0);
        }
        // étude interrompue : perdue
        if a.dig > 0 && !shuttles.iter().any(|&u| studying(w, u) == Some(a.b)) {
            w.cites[k].arts[j].dig = 0;
        }
    }
    for &u in &shuttles {
        auto_second(w, k, s, u);
    }
}

/// Une seconde d'exploration automatique de la navette `u` du joueur de la Cité `s` (état `k`).
fn auto_second(w: &mut World, k: usize, s: usize, u: usize) {
    let mode = w.units.cold[u].auto;
    if mode == AUTO_OFF || w.units.cold[u].carried_by != NONE {
        return;
    }
    let (hp, max) = (w.units.hp[u], w.max_hp(u).max(1));
    let hit = w.units.cold[u].hit_tick;
    let calm = hit == 0 || w.tick.wrapping_sub(hit) >= CALM;
    let hurt = hit != 0 && w.tick.wrapping_sub(hit) < 40;
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    if mode == AUTO_ON && (hurt || hp * 100 < max * LOW_PCT) {
        w.units.cold[u].auto = AUTO_BACK;
        crate::units::clear_goal(w, u);
        let c = &mut w.units.cold[u];
        c.orders.clear();
        c.orders.push(Order::Move { x: cx, y: cy, gx: cx, gy: cy, attack: false, pace: 0, wait: 0 });
        return;
    }
    if mode == AUTO_BACK {
        if calm && hp * 100 >= max * READY_PCT {
            w.units.cold[u].auto = AUTO_ON;
        } else {
            // à la Cité : il attend sa réparation ; ailleurs, il y retourne
            if w.units.cold[u].orders.is_empty() && dist2(w.units.x[u], w.units.y[u], cx, cy) > (8 * TILE) as i64 * (8 * TILE) as i64 {
                w.units.cold[u].orders.push(Order::Move { x: cx, y: cy, gx: cx, gy: cy, attack: false, pace: 0, wait: 0 });
            }
            return;
        }
    }
    if !w.units.cold[u].orders.is_empty() {
        return;
    }
    // l'artefact non étudié le plus proche (à égalité, le premier de la liste)
    let (ux, uy) = (w.units.x[u], w.units.y[u]);
    let mut best: Option<(i64, u32)> = None;
    for a in w.cites[k].arts.iter().filter(|a| a.state != ST_FOUND) {
        let d = dist2(a.x * TILE + TILE / 2, a.y * TILE + TILE / 2, ux, uy);
        if best.is_none_or(|(bd, _)| d < bd) {
            best = Some((d, a.b));
        }
    }
    if let Some((_, target)) = best {
        w.units.cold[u].orders.push(Order::Study { target });
    }
}

/// Artefacts du joueur `p` que le client lui montre : par artefact de la carte, case x et case y du centre, état
/// (ST_…), étude (‰), référence du bâtiment ; vide pour un autre joueur que les Anciens.
pub fn words(w: &World, p: i32) -> Vec<i32> {
    let Some(s) = (p >= 0).then(|| lien::cite(w, p as u8)).flatten() else { return Vec::new() };
    let Some(k) = cite_of(w, s) else { return Vec::new() };
    let mut out = Vec::new();
    for a in &w.cites[k].arts {
        out.extend_from_slice(&[a.x, a.y, a.state as i32, (a.dig as i32 * 1000 / STUDY_TICKS as i32).min(1000), a.b as i32]);
    }
    out
}
