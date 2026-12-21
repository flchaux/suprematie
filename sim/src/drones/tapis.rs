//! Industriels : les drones des constructeurs se servent aussi sur les tapis à l'arrêt (règle : docs/spec/economie.md,
//! « Tapis à l'arrêt »).
//!
//! - Une file de tapis est à l'arrêt quand son objet de tête attend au bout de la file depuis au moins `BELT_STALL`
//!   ticks sans pouvoir sortir (`belts::Line::stuck`) ; seuls les objets tassés derrière lui (`Line::moving`) sont
//!   offerts. Une file qui roule n'offre rien.
//! - Au début de chaque planification (`drones::plan`), `World::jams` relève ces files (case de tête, objets offerts
//!   moins ceux que des drones en vol viennent déjà chercher) ; les prises du tour les décomptent.
//! - Le drone vole jusqu'à la case de tête, s'y pose `BELT_LAND` ticks (état `ON_BELT`) puis prend les objets sur le
//!   tapis : c'est là qu'ils disparaissent de la file. S'il en reste moins (la file est repartie, un bras s'est servi),
//!   il rapporte ce qu'il a trouvé.

use crate::data::*;
use crate::fixed::dist2;
use crate::world::*;

/// Ticks (3 s) pendant lesquels l'objet de tête d'une file doit être resté bloqué pour que la file soit à l'arrêt.
pub const BELT_STALL: u32 = 60;
/// Ticks (0,8 s) pendant lesquels un drone reste posé sur le tapis avant de prendre sa charge.
pub const BELT_LAND: u16 = 16;
/// État (`Carrier::state`) d'un drone posé sur un tapis.
pub const ON_BELT: u8 = 2;

/// File à l'arrêt où les drones de son propriétaire peuvent se servir, relevée au début de `drones::plan`.
#[derive(Clone, Debug, Default)]
pub struct Jam {
    /// case de tête (indice de bâtiment) : là où le drone se pose
    pub b: u32,
    pub owner: u8,
    pub x: i32,
    pub y: i32,
    /// objets encore offerts : (objet, nombre), par objet croissant
    pub left: Vec<(u8, u16)>,
}

impl Jam {
    pub fn has(&self, it: u8) -> u16 {
        self.left.binary_search_by_key(&it, |e| e.0).map_or(0, |k| self.left[k].1)
    }
    pub fn take(&mut self, it: u8, n: u16) -> u16 {
        match self.left.binary_search_by_key(&it, |e| e.0) {
            Ok(k) => {
                let q = self.left[k].1.min(n);
                self.left[k].1 -= q;
                q
            }
            Err(_) => 0,
        }
    }
}

/// La file `l` est-elle à l'arrêt (tête bloquée depuis `BELT_STALL` ticks, objets tassés derrière elle) ?
#[inline]
pub fn stalled(l: &crate::belts::Line) -> bool {
    l.alive && l.stuck >= BELT_STALL && l.moving > 0 && !l.items.is_empty()
}

/// Case de tapis visée par un drone (`Carrier::b`), si c'en est une.
pub fn belt_target(w: &World, id: u32) -> Option<usize> {
    w.building(id).filter(|&b| w.buildings[b].def().class == BClass::Belt)
}

/// Relève les files à l'arrêt des Industriels dans `World::jams`, par case de tête croissante, moins ce que les
/// drones en route (ou posés) viennent déjà y chercher.
pub fn collect(w: &mut World) {
    let mut jams = std::mem::take(&mut w.jams);
    jams.clear();
    for l in &w.belts.lines {
        if !stalled(l) {
            continue;
        }
        let Some(&b) = l.tiles.last() else { continue };
        let bb = &w.buildings[b as usize];
        if !bb.alive || !bb.complete() || w.players.get(bb.owner as usize).is_none_or(|p| p.race != RACE_INDUS) {
            continue;
        }
        let mut left: Vec<(u8, u16)> = Vec::new();
        for &(it, _) in l.items.iter().take(l.moving as usize) {
            match left.binary_search_by_key(&it, |e| e.0) {
                Ok(k) => left[k].1 += 1,
                Err(k) => left.insert(k, (it, 1)),
            }
        }
        let (x, y) = bb.center();
        jams.push(Jam { b, owner: bb.owner, x, y, left });
    }
    if jams.is_empty() {
        w.jams = jams;
        return;
    }
    jams.sort_unstable_by_key(|j| j.b);
    // prises déjà en route vers une de ces files (ou posées dessus) : leurs objets sont encore sur le tapis
    for c in &w.carriers {
        if !c.alive || c.kind != super::DRONE || c.ready || !(c.state == 1 || c.state == ON_BELT) || c.load == 0 {
            continue;
        }
        let Some(b) = belt_target(w, c.b) else { continue };
        if let Ok(k) = jams.binary_search_by_key(&(b as u32), |j| j.b) {
            for (it, &n) in c.cargo.iter().enumerate() {
                if n > 0 {
                    jams[k].take(it as u8, n);
                }
            }
        }
    }
    w.jams = jams;
}

/// Files à l'arrêt de `p` à moins de `r` (sous-unités) de (x, y) : (distance², indice dans `World::jams`).
pub fn near(w: &World, p: u8, x: i32, y: i32, r: i32) -> impl Iterator<Item = (i64, usize)> + '_ {
    let r2 = r as i64 * r as i64;
    w.jams.iter().enumerate().filter_map(move |(k, j)| {
        let d = dist2(x, y, j.x, j.y);
        (j.owner == p && d <= r2 && j.left.iter().any(|e| e.1 > 0)).then_some((d, k))
    })
}

/// Drone posé sur la case de tapis `b` : prend sur sa file jusqu'à sa charge réservée, parmi les objets tassés à la
/// sortie, de la tête vers l'arrière. Sa charge devient ce qu'il a trouvé.
pub fn pick(w: &mut World, ci: usize, b: usize) {
    let it = (1..NUM_ITEMS).find(|&i| w.carriers[ci].cargo[i] > 0).unwrap_or(0) as u8;
    let want = w.carriers[ci].load;
    let li = w.buildings[b].line;
    let got = if it != 0 && li != NONE { w.belts.lines[li as usize].take_jammed_n(it, want) } else { 0 };
    let c = &mut w.carriers[ci];
    c.cargo = [0; NUM_ITEMS];
    if it != 0 {
        c.cargo[it as usize] = got;
    }
    c.load = got;
}
