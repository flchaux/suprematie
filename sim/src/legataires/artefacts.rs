//! Artefacts des Anciens (docs/spec/races.md, « Recherche et artefacts ») : ARTEFACTS artefacts enfouis par joueur
//! des Anciens, posés au premier tick par le générateur de la partie, sur la terre ferme, loin de sa Cité et les uns
//! des autres. Ils sont à lui seul : aucun autre joueur ne les voit ni ne les fouille.
//!
//! - Repérage : chaque seconde, un artefact à SEE_NAVETTE cases d'une navette de recherche du joueur, ou à SEE_CITE de
//!   sa Cité, est repéré (EV_ARTEFACT_SEEN) ; le client le montre alors au joueur (`words`).
//! - Fouille : une navette arrêtée (sans ordre) à DIG_RANGE cases au plus d'un artefact repéré le fouille ; au bout de
//!   DIG_TICKS (20 s), il est trouvé (EV_ARTEFACT) : la recherche reçoit GRANT_E d'avance (`recherche::grant`) et le
//!   cœur produit ARTEFACT_PCT % de plus (`core_e`, `Cite::relics`). Une navette qui repart perd la fouille en cours.

use super::*;

/// Artefacts par joueur des Anciens.
pub const ARTEFACTS: usize = 8;
/// Distance à la Cité de départ (cases) et entre deux artefacts, au moins.
pub const FAR_FROM_START: i32 = 30;
pub const GAP: i32 = 16;
/// Rayons de repérage (cases) : navette de recherche, Cité.
pub const SEE_NAVETTE: i32 = 20;
pub const SEE_CITE: i32 = 30;
/// Fouille : distance de la navette (cases), durée (ticks), avance de recherche gagnée (E).
pub const DIG_RANGE: i32 = 2;
pub const DIG_TICKS: u16 = 400;
pub const GRANT_E: i32 = 1500;
/// États d'un artefact.
pub const ST_HIDDEN: u8 = 0;
pub const ST_SEEN: u8 = 1;
pub const ST_FOUND: u8 = 2;
/// Événements : artefact repéré, trouvé (joueur, x, y en sous-unités).
pub const EV_ARTEFACT_SEEN: i32 = 127;
pub const EV_ARTEFACT: i32 = 128;

#[derive(Clone, Default, Debug)]
pub struct Artefact {
    /// case
    pub x: i32,
    pub y: i32,
    /// ST_…
    pub state: u8,
    /// ticks de fouille déjà faits
    pub dig: u16,
}
crate::ser_struct!(Artefact { x, y, state, dig });

/// Pose les artefacts du joueur de la Cité `s` (état `k`), s'il n'en a pas encore.
pub fn place(w: &mut World, k: usize, s: usize) {
    if w.cites[k].placed {
        return;
    }
    w.cites[k].placed = true;
    let (cx, cy) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let (mw, mh) = (w.map.w, w.map.h);
    let mut arts: Vec<Artefact> = Vec::new();
    for _ in 0..600 {
        if arts.len() >= ARTEFACTS {
            break;
        }
        let x = w.rng.range(4, mw - 4);
        let y = w.rng.range(4, mh - 4);
        let i = w.map.idx(x, y);
        if !w.map.passable(x, y, crate::map::P_LAND) || w.map.is_water(x, y) || w.map.is_lava(i) {
            continue;
        }
        let d2 = |ax: i32, ay: i32, r: i32| (ax - x) * (ax - x) + (ay - y) * (ay - y) < r * r;
        if d2(cx, cy, FAR_FROM_START) || arts.iter().any(|a| d2(a.x, a.y, GAP)) {
            continue;
        }
        arts.push(Artefact { x, y, ..Artefact::default() });
    }
    w.cites[k].arts = arts;
}

/// Une seconde de repérage et de fouille pour le joueur de la Cité `s` (état `k`).
pub fn second(w: &mut World, k: usize, s: usize) {
    place(w, k, s);
    if w.cites[k].arts.iter().all(|a| a.state == ST_FOUND) {
        return;
    }
    let p = w.units.owner[s];
    // navettes du joueur, par indice croissant : position, arrêtée
    let shuttles: Vec<(i32, i32, bool)> = (0..w.units.alive.len())
        .filter(|&u| w.units.alive[u] && w.units.owner[u] == p && w.units.kind[u] == U_L_NAVETTE)
        .map(|u| (w.units.x[u], w.units.y[u], w.units.cold[u].orders.is_empty()))
        .collect();
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let near = |ax: i32, ay: i32, x: i32, y: i32, r: i32| {
        let r = (r * TILE) as i64;
        dist2(ax * TILE + TILE / 2, ay * TILE + TILE / 2, x, y) <= r * r
    };
    let mut found = 0;
    for j in 0..w.cites[k].arts.len() {
        let a = w.cites[k].arts[j].clone();
        if a.state == ST_FOUND {
            continue;
        }
        let (px, py) = (a.x * TILE + TILE / 2, a.y * TILE + TILE / 2);
        if a.state == ST_HIDDEN && (near(a.x, a.y, cx, cy, SEE_CITE) || shuttles.iter().any(|&(x, y, _)| near(a.x, a.y, x, y, SEE_NAVETTE))) {
            w.cites[k].arts[j].state = ST_SEEN;
            w.ev(EV_ARTEFACT_SEEN, p as i32, px, py, 0);
        }
        if w.cites[k].arts[j].state != ST_SEEN {
            continue;
        }
        let digging = shuttles.iter().any(|&(x, y, idle)| idle && near(a.x, a.y, x, y, DIG_RANGE));
        let art = &mut w.cites[k].arts[j];
        if !digging {
            art.dig = 0;
            continue;
        }
        art.dig = art.dig.saturating_add(20);
        if art.dig >= DIG_TICKS {
            art.state = ST_FOUND;
            found += 1;
            w.ev(EV_ARTEFACT, p as i32, px, py, 0);
        }
    }
    if found > 0 {
        w.cites[k].relics = w.cites[k].relics.saturating_add(found);
        super::recherche::grant(w, p, GRANT_E * found as i32);
    }
}

/// Artefacts du joueur `p` que le client lui montre : par artefact repéré ou trouvé, case x, case y, état, fouille
/// (‰) ; vide pour un autre joueur que les Anciens.
pub fn words(w: &World, p: i32) -> Vec<i32> {
    let Some(s) = (p >= 0).then(|| lien::cite(w, p as u8)).flatten() else { return Vec::new() };
    let Some(k) = cite_of(w, s) else { return Vec::new() };
    let mut out = Vec::new();
    for a in w.cites[k].arts.iter().filter(|a| a.state != ST_HIDDEN) {
        out.extend_from_slice(&[a.x, a.y, a.state as i32, (a.dig as i32 * 1000 / DIG_TICKS as i32).min(1000)]);
    }
    out
}
