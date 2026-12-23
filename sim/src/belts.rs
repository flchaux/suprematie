//! Tapis roulants. Une ligne est une suite de tapis ; ses objets sont stockés comme une suite
//! d'écarts depuis l'extrémité avant. Faire avancer une ligne modifie en général un seul nombre.
//! Un objet sur un tapis n'est jamais une entité.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;
use std::collections::VecDeque;

pub const ITEM_GAP: i32 = 64; // espacement minimal : 1/4 de case

#[derive(Clone, Default)]
pub struct Line {
    pub alive: bool,
    pub tiles: Vec<u32>,
    /// (objet, écart) de l'avant vers l'arrière. L'écart du premier est sa distance à l'extrémité avant.
    pub items: VecDeque<(u8, i32)>,
    pub speed: i32,
    /// Indice du premier objet qui peut avancer (les précédents sont tassés).
    pub moving: u32,
    /// Case (indice de carte) dans laquelle la ligne débouche, ou -1.
    pub out_pos: i32,
    /// Niveau de cette case (un tapis surélevé ne livre qu'à un tapis de son niveau ou d'un niveau voisin).
    pub out_floor: u8,
    /// toutes ses cases sont dans une zone électrique alimentée (sinon la file est arrêtée)
    pub powered: bool,
    /// ticks depuis lesquels l'objet de tête attend au bout de la file sans pouvoir sortir (0 : la tête avance, ou
    /// vient de sortir) ; file à l'arrêt au-delà de `drones::tapis::BELT_STALL` (sauvegarde : version 56)
    pub stuck: u32,
}
crate::ser_struct!(Line { alive, tiles, items, speed, moving, out_pos, out_floor, powered; since 56: stuck });

/// Une file de tapis tourne-t-elle ? Il faut que chacune de ses cases soit dans une zone électrique qui
/// produit quelque chose : une zone sous-alimentée ne coupe pas les tapis, seule une zone éteinte (plus
/// aucun générateur avec du combustible) ou l'absence de zone les arrête.
pub fn line_powered(w: &World, tiles: &[u32]) -> bool {
    tiles.iter().all(|&t| {
        let n = w.buildings[t as usize].net as usize;
        n != 0 && w.nets.get(n).is_some_and(|x| x.sat > 0)
    })
}

#[derive(Default)]
pub struct Belts {
    pub lines: Vec<Line>,
    pub free: Vec<u32>,
}
crate::ser_struct!(Belts { lines, free });

pub const DIRS: [(i32, i32); 4] = [(1, 0), (0, 1), (-1, 0), (0, -1)];

impl Line {
    #[inline]
    pub fn len(&self) -> i32 {
        self.tiles.len() as i32 * TILE
    }
    /// Distance depuis l'avant du centre de la case d'indice `idx` (0 = arrière).
    #[inline]
    pub fn tile_center(&self, idx: usize) -> i32 {
        (self.tiles.len() as i32 - 1 - idx as i32) * TILE + TILE / 2
    }
    /// Insère un objet à la distance `p` de l'avant, si la place le permet.
    /// Place libre en `p` (écart minimal avec les objets voisins) : indice d'insertion et position de
    /// l'objet précédent, sinon None.
    fn slot_at(&self, p: i32) -> Option<(usize, i32)> {
        if p < 0 || p > self.len() - ITEM_GAP / 2 {
            return None;
        }
        let mut pos = 0;
        let mut k = 0usize;
        // trouver le premier objet situé au-delà de p
        while k < self.items.len() {
            let np = pos + self.items[k].1;
            if np > p {
                break;
            }
            pos = np;
            k += 1;
        }
        // pos = position de l'objet k-1 (ou 0 si k == 0)
        if k > 0 && p - pos < ITEM_GAP {
            return None;
        }
        if k < self.items.len() && pos + self.items[k].1 - p < ITEM_GAP {
            return None;
        }
        Some((k, pos))
    }
    /// Un objet peut-il être posé en `p` ?
    pub fn room_at(&self, p: i32) -> bool {
        self.slot_at(p).is_some()
    }
    /// La file tourne-t-elle : alimentée, ou portée par le combustible qu'elle transporte ?
    pub fn runs(&self) -> bool {
        self.powered || self.items.iter().any(|&(it, _)| crate::buildings::is_fuel(it))
    }
    /// Ticks avant qu'un objet puisse être posé en `p` : Some(0) s'il y a la place tout de suite ; sinon
    /// le temps que l'objet qui gêne s'écarte, s'il a de quoi avancer jusque-là (la file tourne et n'est
    /// pas tassée jusqu'à lui) ; None si la file est bouchée à cet endroit : la place viendra d'ailleurs
    /// (sortie qui se libère, objet retiré), on ne sait pas quand. Le délai est celui d'une file qui
    /// avance à pleine vitesse : une file qui se tasse peut demander un nouvel essai.
    pub fn room_wait(&self, p: i32) -> Option<u32> {
        if p < 0 || p > self.len() - ITEM_GAP / 2 {
            return None;
        }
        // objets en aval de p (ou en p) : position du dernier, et de quoi il peut encore avancer (somme des
        // écarts au-delà du minimum, depuis l'avant de la file)
        let mut pos = 0;
        let mut slack = 0;
        let mut k = 0usize;
        while k < self.items.len() {
            let g = self.items[k].1;
            if pos + g > p {
                break;
            }
            slack += (g - if k == 0 { 0 } else { ITEM_GAP }).max(0);
            pos += g;
            k += 1;
        }
        // distance que l'objet gênant doit parcourir : celui d'amont doit passer p puis s'en écarter,
        // celui d'aval seulement s'en écarter
        let mut need = 0;
        if k < self.items.len() {
            let g = self.items[k].1;
            if pos + g - p < ITEM_GAP {
                need = pos + g - p + ITEM_GAP;
                slack += (g - if k == 0 { 0 } else { ITEM_GAP }).max(0);
            }
        }
        if need == 0 && k > 0 && p - pos < ITEM_GAP {
            need = ITEM_GAP - (p - pos);
        }
        if need == 0 {
            return Some(0);
        }
        if slack < need || self.speed <= 0 || !self.runs() {
            return None;
        }
        Some(((need + self.speed - 1) / self.speed) as u32)
    }
    pub fn insert_at(&mut self, item: u8, p: i32) -> bool {
        let Some((k, pos)) = self.slot_at(p) else { return false };
        if k < self.items.len() {
            let next = pos + self.items[k].1;
            self.items[k].1 = next - p;
        }
        self.items.insert(k, (item, p - pos));
        if (k as u32) < self.moving {
            self.moving = k as u32;
        }
        true
    }
    /// Retire le premier objet accepté par `want` dont la position est dans [a, b).
    pub fn take_in(&mut self, a: i32, b: i32, want: &dyn Fn(u8) -> bool) -> u8 {
        let mut pos = 0;
        for k in 0..self.items.len() {
            pos += self.items[k].1;
            if pos >= b {
                break;
            }
            if pos >= a && want(self.items[k].0) {
                let (it, g) = self.items.remove(k).unwrap_or((0, 0));
                if k < self.items.len() {
                    self.items[k].1 += g;
                }
                if (k as u32) < self.moving {
                    self.moving = k as u32;
                }
                return it;
            }
        }
        0
    }
    /// Comme `take_in`, mais seulement parmi les objets tassés (à l'arrêt derrière la sortie bouchée de la file,
    /// voir `moving`) : le surplus d'un tapis.
    pub fn take_jammed_in(&mut self, a: i32, b: i32, want: &dyn Fn(u8) -> bool) -> u8 {
        let mut pos = 0;
        for k in 0..(self.moving as usize).min(self.items.len()) {
            pos += self.items[k].1;
            if pos >= b {
                break;
            }
            if pos >= a && want(self.items[k].0) {
                let (it, g) = self.items.remove(k).unwrap_or((0, 0));
                if k < self.items.len() {
                    self.items[k].1 += g;
                }
                self.moving = k as u32;
                return it;
            }
        }
        0
    }
    /// Nombre d'objets `it` tassés à la sortie de la file (voir `moving`).
    pub fn jammed(&self, it: u8) -> u16 {
        self.items.iter().take(self.moving as usize).filter(|e| e.0 == it).count() as u16
    }
    /// Retire jusqu'à `n` objets `it` parmi ceux tassés à la sortie (voir `moving`), de la tête vers l'arrière, d'un
    /// coup (retirer la tête ne libère pas les suivants avant la fin de la prise) ; renvoie le nombre retiré.
    pub fn take_jammed_n(&mut self, it: u8, n: u16) -> u16 {
        let mut end = (self.moving as usize).min(self.items.len());
        let (mut k, mut got, mut first) = (0usize, 0u16, None);
        while k < end && got < n {
            if self.items[k].0 != it {
                k += 1;
                continue;
            }
            let g = self.items.remove(k).map_or(0, |e| e.1);
            if k < self.items.len() {
                self.items[k].1 += g;
            }
            first.get_or_insert(k);
            end -= 1;
            got += 1;
        }
        if let Some(f) = first {
            self.moving = self.moving.min(f as u32);
        }
        got
    }
    /// Vrai si un objet accepté se trouve dans [a, b).
    pub fn has_in(&self, a: i32, b: i32, want: &dyn Fn(u8) -> bool) -> bool {
        let mut pos = 0;
        for &(it, g) in &self.items {
            pos += g;
            if pos >= b {
                return false;
            }
            if pos >= a && want(it) {
                return true;
            }
        }
        false
    }
}

/// Direction d'un tapis à la case (x, y) au niveau `floor`, s'il y en a un (complet).
fn belt_at(w: &World, x: i32, y: i32, floor: u8) -> Option<(usize, u8)> {
    if !w.map.inside(x, y) || floor >= crate::map::FLOORS {
        return None;
    }
    let o = w.map.occ_floor(w.map.idx(x, y), floor);
    if o == 0 {
        return None;
    }
    let b = &w.buildings[(o - 1) as usize];
    if b.def().class == BClass::Belt && b.complete() {
        Some(((o - 1) as usize, b.dir))
    } else {
        None
    }
}

/// Tapis suivant (celui dans lequel débouche ce tapis) :
/// - au même niveau, dans le même sens : tout droit ;
/// - sinon au niveau voisin, dans le même sens (ascenseur : montée ou descente automatique) ; il
///   l'emporte sur un tapis du même niveau qui croise la case (passage par-dessus un tapis) ;
/// - sinon le tapis du même niveau qui croise (alimentation par le côté), s'il n'est pas en sens opposé.
pub fn next_belt(w: &World, b: usize) -> Option<usize> {
    let bb = &w.buildings[b];
    let (dx, dy) = DIRS[bb.dir as usize];
    let (x, y) = (bb.x + dx, bb.y + dy);
    let same = belt_at(w, x, y, bb.floor);
    if let Some((nb, nd)) = same {
        if nd == bb.dir {
            return Some(nb);
        }
    }
    for g in [bb.floor + 1, bb.floor.wrapping_sub(1)] {
        if let Some((nb, nd)) = belt_at(w, x, y, g) {
            // ascenseur : seulement tout droit
            if nd == bb.dir {
                return Some(nb);
            }
        }
    }
    match same {
        Some((nb, nd)) if (nd + 2) % 4 != bb.dir => Some(nb),
        _ => None,
    }
}

/// Tapis d'un autre niveau, juste derrière et dans le même sens, qui monte ou descend vers `b`
/// (aucun tapis de son propre niveau ne le prolonge tout droit sur la case de `b` ; un tapis qui y
/// croise ne compte pas : on passe par-dessus).
fn elevator_pred(w: &World, b: usize) -> Option<usize> {
    let bb = &w.buildings[b];
    let (bx, by) = DIRS[(bb.dir as usize + 2) % 4];
    for g in [bb.floor + 1, bb.floor.wrapping_sub(1)] {
        if let Some((pb, pd)) = belt_at(w, bb.x + bx, bb.y + by, g) {
            if pd == bb.dir && belt_at(w, bb.x, bb.y, g).is_none_or(|(_, d)| d != pd) {
                return Some(pb);
            }
        }
    }
    None
}

/// Niveau visé par un tapis qui monte ou descend (sa case suivante est à un autre niveau), sinon None.
pub fn ramp_to(w: &World, b: usize) -> Option<u8> {
    let nb = next_belt(w, b)?;
    let f = w.buildings[nb].floor;
    if f != w.buildings[b].floor {
        Some(f)
    } else {
        None
    }
}

/// Prédécesseur principal : le tapis derrière s'il pointe vers celui-ci, sinon l'unique tapis latéral (virage).
fn main_pred(w: &World, b: usize) -> Option<usize> {
    let bb = &w.buildings[b];
    let d = bb.dir as usize;
    let f = bb.floor;
    let (bx, by) = DIRS[(d + 2) % 4];
    if let Some((pb, pd)) = belt_at(w, bb.x + bx, bb.y + by, f) {
        if pd as usize == d {
            return Some(pb);
        }
    }
    if let Some(p) = elevator_pred(w, b) {
        return Some(p);
    }
    let mut side = None;
    let mut count = 0;
    for sd in [(d + 1) % 4, (d + 3) % 4] {
        let (sx, sy) = DIRS[sd];
        if let Some((pb, pd)) = belt_at(w, bb.x + sx, bb.y + sy, f) {
            // le tapis latéral doit pointer vers nous (et ne pas passer au-dessus par un ascenseur)
            if (pd as usize + 2) % 4 == sd && next_belt(w, pb) == Some(b) {
                side = Some(pb);
                count += 1;
            }
        }
    }
    if count == 1 {
        // pas de tapis derrière qui pointe vers nous
        if let Some((_, pd)) = belt_at(w, bb.x + bx, bb.y + by, f) {
            if pd as usize == d {
                return None;
            }
        }
        side
    } else {
        None
    }
}

/// Forme d'un tapis, déduite des tapis voisins (même règle que la continuité des lignes) :
/// 0 droit, 1 virage alimenté par le côté (dir + 1) % 4, 2 virage alimenté par le côté (dir + 3) % 4.
/// Un virage : aucun tapis derrière ne pointe vers celui-ci, et un seul tapis latéral y débouche. Une
/// sortie de répartiteur tournée vers le tapis compte comme un tapis qui y débouche.
pub fn belt_shape(w: &World, b: usize) -> u8 {
    let bb = &w.buildings[b];
    let d = bb.dir as usize;
    let f = bb.floor;
    let (bx, by) = DIRS[(d + 2) % 4];
    if let Some((_, pd)) = belt_at(w, bb.x + bx, bb.y + by, f) {
        if pd as usize == d {
            return 0;
        }
    }
    // arrivée par un ascenseur ou par une sortie de répartiteur derrière : droit
    if elevator_pred(w, b).is_some() || splitter_feeds(w, b, (d + 2) % 4) {
        return 0;
    }
    let mut shape = 0;
    let mut count = 0;
    for (k, sd) in [(1u8, (d + 1) % 4), (2u8, (d + 3) % 4)] {
        let (sx, sy) = DIRS[sd];
        let side_belt = belt_at(w, bb.x + sx, bb.y + sy, f).is_some_and(|(pb, pd)| (pd as usize + 2) % 4 == sd && next_belt(w, pb) == Some(b));
        if side_belt || splitter_feeds(w, b, sd) {
            shape = k;
            count += 1;
        }
    }
    if count == 1 {
        return shape;
    }
    if count == 0 {
        return building_fed_shape(w, b);
    }
    0
}

/// Le répartiteur terminé posé au sol à côté du tapis `b`, du côté `side`, a-t-il une sortie tournée
/// vers ce tapis ? Il compte alors comme un tapis qui y débouche (virages, jonctions, dépôt des bâtiments).
pub fn splitter_feeds(w: &World, b: usize, side: usize) -> bool {
    let bb = &w.buildings[b];
    let (sx, sy) = DIRS[side];
    let (x, y) = (bb.x + sx, bb.y + sy);
    if bb.floor != 0 || !w.map.inside(x, y) {
        return false;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    if o == 0 {
        return false;
    }
    let s = &w.buildings[(o - 1) as usize];
    if s.kind != B_SPLITTER || !s.complete() {
        return false;
    }
    let d = s.dir as usize & 3;
    let outs = [(d + 3) % 4, d, (d + 1) % 4];
    crate::buildings::splitter_outs(s.split).iter().any(|&k| outs[k] == (side + 2) % 4)
}

/// Bâtiment au sol en (x, y) qui dépose ses produits sur les tapis de ses faces (fabricant, dépôt amélioré).
fn feeder_at(w: &World, x: i32, y: i32) -> bool {
    if !w.map.inside(x, y) {
        return false;
    }
    let o = w.map.occ[w.map.idx(x, y)];
    o != 0 && crate::buildings::feeds_belts(&w.buildings[(o - 1) as usize])
}

/// Virage alimenté par un bâtiment : un tapis au sol sans tapis qui l'alimente, posé le long de la face
/// d'un bâtiment qui dépose sur ses tapis (et pas devant une face qui le fait partir tout droit), reçoit
/// ses produits par le côté. 0 : droit ; 1 ou 2 : comme belt_shape.
fn building_fed_shape(w: &World, b: usize) -> u8 {
    let bb = &w.buildings[b];
    if bb.floor != 0 {
        return 0;
    }
    let d = bb.dir as usize;
    let (bx, by) = DIRS[(d + 2) % 4];
    if feeder_at(w, bb.x + bx, bb.y + by) {
        return 0;
    }
    let mut shape = 0;
    let mut count = 0;
    for (k, sd) in [(1u8, (d + 1) % 4), (2u8, (d + 3) % 4)] {
        let (sx, sy) = DIRS[sd];
        if feeder_at(w, bb.x + sx, bb.y + sy) {
            shape = k;
            count += 1;
        }
    }
    if count == 1 {
        shape
    } else {
        0
    }
}

/// Le tapis `t` reçoit-il les produits du bâtiment dont il touche la face `face` (direction vers
/// l'extérieur) ? Oui seulement s'il part de cette face : tout droit (arrière tourné vers le bâtiment),
/// ou virage alimenté par ce côté ; et dans les deux cas, aucun tapis ni répartiteur ne l'alimente déjà.
/// Un virage en pleine ligne dont l'arrière touche la face (sortie tournée à l'opposé, entrée par le
/// côté) ne reçoit donc rien.
pub fn takes_from_face(w: &World, t: usize, face: u8) -> bool {
    let tb = &w.buildings[t];
    let d = tb.dir as usize;
    // déjà alimenté par un tapis (derrière, côté, ascenseur) ou une sortie de répartiteur : pas un départ
    let fed = || main_pred(w, t).is_some() || [(d + 1) % 4, (d + 2) % 4, (d + 3) % 4].into_iter().any(|s| splitter_feeds(w, t, s));
    if tb.dir == face {
        return !fed();
    }
    if tb.dir == (face + 2) & 3 {
        return false;
    }
    let sd = match building_fed_shape(w, t) {
        1 => (tb.dir + 1) & 3,
        2 => (tb.dir + 3) & 3,
        _ => return false,
    };
    // le côté qui alimente le virage regarde le bâtiment ; un tapis déjà alimenté par un répartiteur ne
    // le prend pas (il est droit ou tourné vers le répartiteur, voir belt_shape)
    sd == (face + 2) & 3 && !fed()
}

/// Reconstruit les lignes autour des cases modifiées en conservant les objets.
pub fn rebuild_around(w: &mut World, changed: &[(i32, i32)]) {
    let mut lines_hit: Vec<u32> = Vec::new();
    let mut tiles: Vec<u32> = Vec::new();
    for &(cx, cy) in changed {
        for dy in -2..=2 {
            for dx in -2..=2 {
                let (x, y) = (cx + dx, cy + dy);
                if !w.map.inside(x, y) {
                    continue;
                }
                for floor in 0..crate::map::FLOORS {
                    let o = w.map.occ_floor(w.map.idx(x, y), floor);
                    if o == 0 {
                        continue;
                    }
                    let b = &w.buildings[(o - 1) as usize];
                    if b.def().class != BClass::Belt {
                        continue;
                    }
                    if b.line != NONE {
                        lines_hit.push(b.line);
                    } else if b.complete() {
                        tiles.push(o - 1);
                    }
                }
            }
        }
    }
    lines_hit.sort_unstable();
    lines_hit.dedup();
    // Dissoudre les lignes touchées en notant la position des objets
    let mut saved: Vec<(u32, i32, u8)> = Vec::new(); // (tapis, distance depuis l'avant de sa case, objet)
    for &li in &lines_hit {
        let line = std::mem::take(&mut w.belts.lines[li as usize]);
        let n = line.tiles.len() as i32;
        let mut pos = 0;
        for &(it, g) in &line.items {
            pos += g;
            let kf = (pos / TILE).min(n - 1);
            let idx = (n - 1 - kf) as usize;
            let off = pos - kf * TILE;
            saved.push((line.tiles[idx], off, it));
        }
        for &t in &line.tiles {
            let b = &mut w.buildings[t as usize];
            if b.alive && b.def().class == BClass::Belt && b.line == li {
                b.line = NONE;
                if b.complete() {
                    tiles.push(t);
                }
            }
        }
        w.belts.free.push(li);
    }
    tiles.sort_unstable();
    tiles.dedup();
    // Construire les nouvelles lignes
    let in_set = |t: usize, tiles: &Vec<u32>| tiles.binary_search(&(t as u32)).is_ok();
    let mut visited = vec![false; tiles.len()];
    let pos_of = |t: usize, tiles: &Vec<u32>| tiles.binary_search(&(t as u32)).ok();
    let mut new_lines: Vec<u32> = Vec::new();
    for pass in 0..2 {
        for i in 0..tiles.len() {
            if visited[i] {
                continue;
            }
            let t = tiles[i] as usize;
            let speed = w.buildings[t].def().speed;
            if pass == 0 {
                // départ seulement si aucun prédécesseur principal dans l'ensemble de même vitesse
                if let Some(p) = main_pred(w, t) {
                    if in_set(p, &tiles) && w.buildings[p].def().speed == speed {
                        continue;
                    }
                }
            }
            let mut chain = vec![t as u32];
            visited[i] = true;
            let mut cur = t;
            while let Some(nx) = next_belt(w, cur) {
                let Some(pi) = pos_of(nx, &tiles) else { break };
                if visited[pi] || main_pred(w, nx) != Some(cur) || w.buildings[nx].def().speed != speed {
                    break;
                }
                visited[pi] = true;
                chain.push(nx as u32);
                cur = nx;
            }
            let last_i = *chain.last().unwrap_or(&0) as usize;
            let last = &w.buildings[last_i];
            let (dx, dy) = DIRS[last.dir as usize];
            let (ox, oy) = (last.x + dx, last.y + dy);
            let out_pos = if w.map.inside(ox, oy) { w.map.idx(ox, oy) as i32 } else { -1 };
            // sortie : le tapis suivant (éventuellement par un ascenseur), sinon le même niveau
            let out_floor = next_belt(w, last_i).map(|nb| w.buildings[nb].floor).unwrap_or(last.floor);
            let li = if let Some(f) = w.belts.free.pop() {
                f
            } else {
                w.belts.lines.push(Line::default());
                (w.belts.lines.len() - 1) as u32
            };
            for (k, &tb) in chain.iter().enumerate() {
                let b = &mut w.buildings[tb as usize];
                b.line = li;
                b.line_idx = k as u16;
            }
            let powered = line_powered(w, &chain);
            w.belts.lines[li as usize] = Line { alive: true, tiles: chain, items: VecDeque::new(), speed, moving: 0, out_pos, out_floor, powered, stuck: 0 };
            new_lines.push(li);
        }
    }
    // Replacer les objets
    let mut per_line: Vec<(u32, i32, u8)> = Vec::new();
    for (t, off, it) in saved {
        let b = &w.buildings[t as usize];
        if !b.alive || b.line == NONE {
            continue;
        }
        let l = &w.belts.lines[b.line as usize];
        let n = l.tiles.len() as i32;
        let p = (n - 1 - b.line_idx as i32) * TILE + off;
        per_line.push((b.line, p, it));
    }
    per_line.sort_unstable_by_key(|a| (a.0, a.1));
    let mut last_line = NONE;
    let mut last_pos = 0;
    for (li, p, it) in per_line {
        let l = &mut w.belts.lines[li as usize];
        if li != last_line {
            last_line = li;
            last_pos = 0;
            if l.items.is_empty() {
                l.items.push_back((it, p));
                last_pos = p;
                continue;
            }
        }
        let p = p.max(last_pos + ITEM_GAP);
        if p <= l.len() - ITEM_GAP / 2 {
            l.items.push_back((it, p - last_pos));
            last_pos = p;
        }
    }
    for li in new_lines {
        w.belts.lines[li as usize].moving = 0;
    }
}

/// Fait avancer toutes les lignes.
pub fn update_belts(w: &mut World) {
    let n = w.belts.lines.len();
    for li in 0..n {
        if !w.belts.lines[li].alive {
            continue;
        }
        // alimentation de la file, revue tous les 10 ticks (une file sur dix à chaque tick)
        if (li as u32 + w.tick).is_multiple_of(10) {
            let p = line_powered(w, &w.belts.lines[li].tiles);
            w.belts.lines[li].powered = p;
        }
        // une file qui transporte du combustible est alimentée par lui : elle tourne même sans courant
        let l = &mut w.belts.lines[li];
        if l.items.is_empty() {
            if l.stuck != 0 {
                l.stuck = 0;
            }
            continue;
        }
        if !l.runs() {
            continue;
        }
        // l'objet de tête est arrivé au bout : tenter de le faire sortir ; compter le temps qu'il y attend
        let (front_item, front_gap) = w.belts.lines[li].items[0];
        if front_gap == 0 {
            let out = w.belts.lines[li].out_pos;
            let floor = w.belts.lines[li].out_floor;
            if out >= 0 && output_item(w, li as u32, out as usize, floor, front_item) {
                let l = &mut w.belts.lines[li];
                l.items.pop_front();
                l.moving = 0;
                l.stuck = 0;
            } else {
                let l = &mut w.belts.lines[li];
                l.stuck = l.stuck.saturating_add(1);
            }
        } else if w.belts.lines[li].stuck != 0 {
            w.belts.lines[li].stuck = 0;
        }
        let l = &mut w.belts.lines[li];
        let mut k = l.moving as usize;
        while k < l.items.len() {
            let min = if k == 0 { 0 } else { ITEM_GAP };
            if l.items[k].1 > min {
                let d = l.speed.min(l.items[k].1 - min);
                l.items[k].1 -= d;
                break;
            }
            k += 1;
        }
        l.moving = k as u32;
    }
}

/// Fait sortir un objet de l'extrémité d'une ligne vers la case `pos` au niveau `floor` (au-dessus du
/// sol, seuls des tapis peuvent le recevoir).
fn output_item(w: &mut World, li: u32, pos: usize, floor: u8, item: u8) -> bool {
    let o = w.map.occ_floor(pos, floor);
    if o == 0 {
        return false;
    }
    let bi = (o - 1) as usize;
    let b = &w.buildings[bi];
    if !b.complete() {
        return false;
    }
    match b.def().class {
        BClass::Belt => {
            let tl = b.line;
            if tl == NONE {
                return false;
            }
            let idx = b.line_idx as usize;
            let tline = &mut w.belts.lines[tl as usize];
            // entrée par l'arrière de la première case : au tout début de la ligne
            let p = if idx == 0 { tline.len() - ITEM_GAP / 2 } else { tline.tile_center(idx) };
            tline.insert_at(item, p)
        }
        BClass::Depot => {
            if crate::drones::store_room(b, item) == 0 {
                return false;
            }
            crate::drones::put(&mut w.buildings[bi].stash, item, 1);
            true
        }
        _ => {
            // tapis de contrôle : seulement par son arrière (la ligne avance dans sa direction)
            if let Some(&last) = w.belts.lines[li as usize].tiles.last() {
                if !crate::buildings::router_entry_ok(b, w.buildings[last as usize].dir) {
                    return false;
                }
            }
            if crate::buildings::accepts(w, bi, item) {
                crate::buildings::insert_item(w, bi, item);
                true
            } else {
                false
            }
        }
    }
}

/// Pose un objet sur la case de tapis `b` (au centre).
pub fn put_on_belt(w: &mut World, b: usize, item: u8) -> bool {
    let bb = &w.buildings[b];
    if bb.line == NONE {
        return false;
    }
    let idx = bb.line_idx as usize;
    let l = &mut w.belts.lines[bb.line as usize];
    let p = l.tile_center(idx);
    l.insert_at(item, p)
}

/// Un objet peut-il être posé sur la case de tapis `b` (au centre) ?
pub fn belt_has_room(w: &World, b: usize) -> bool {
    let bb = &w.buildings[b];
    if bb.line == NONE {
        return false;
    }
    let l = &w.belts.lines[bb.line as usize];
    l.room_at(l.tile_center(bb.line_idx as usize))
}

/// Ticks avant qu'un objet puisse être posé sur la case de tapis `b` (au centre) : Some(0) s'il y a la
/// place, None si la file est bouchée ou arrêtée (voir `Line::room_wait`).
pub fn room_wait(w: &World, b: usize) -> Option<u32> {
    let bb = &w.buildings[b];
    if bb.line == NONE {
        return None;
    }
    let l = &w.belts.lines[bb.line as usize];
    l.room_wait(l.tile_center(bb.line_idx as usize))
}

/// Prend sur la case de tapis `b` un objet accepté par `want`.
pub fn take_from_belt(w: &mut World, b: usize, want: &dyn Fn(u8) -> bool) -> u8 {
    let bb = &w.buildings[b];
    if bb.line == NONE {
        return 0;
    }
    let idx = bb.line_idx as usize;
    let l = &mut w.belts.lines[bb.line as usize];
    let n = l.tiles.len() as i32;
    let a = (n - 1 - idx as i32) * TILE;
    l.take_in(a, a + TILE, want)
}

/// Bras de surplus : prend sur la case de tapis `b` un objet accepté par `want`, seulement s'il est à l'arrêt
/// parce que la file est bouchée en aval (objet tassé, compté « à l'arrêt » dans la fiche du tapis). Une file qui
/// avance, ou arrêtée faute de courant, ne donne rien.
pub fn take_jammed(w: &mut World, b: usize, want: &dyn Fn(u8) -> bool) -> u8 {
    let bb = &w.buildings[b];
    if bb.line == NONE {
        return 0;
    }
    let idx = bb.line_idx as usize;
    let l = &mut w.belts.lines[bb.line as usize];
    let n = l.tiles.len() as i32;
    let a = (n - 1 - idx as i32) * TILE;
    l.take_jammed_in(a, a + TILE, want)
}

/// Contenu d'une case de tapis et de sa file, pour la fiche de l'interface (lecture seule).
#[derive(Debug, PartialEq, Eq)]
pub struct BeltContents {
    /// objets sur cette case, de l'avant vers l'arrière
    pub tile: Vec<u8>,
    /// objets de toute la file : (objet, nombre), par objet croissant
    pub line: Vec<(u8, u32)>,
    /// nombre de cases de la file
    pub tiles: u32,
    /// objets tassés à la sortie de la file, qui n'avancent plus (sortie bouchée)
    pub jam: u32,
    /// la file a du courant
    pub powered: bool,
}

/// Plafond du chemin de tapis renvoyé par `belt_path` (double clic de l'interface).
pub const BELT_PATH_MAX: usize = 4096;

/// Chemin de tapis auquel appartient le tapis `b` (double clic sur un tapis) : tous les tapis du même
/// propriétaire reliés à lui de proche en proche, en aval (`next_belt` : tout droit, virage, ascenseur,
/// arrivée par le côté) comme en amont (les tapis dont `next_belt` est celui-ci), sans traverser un
/// tapis de contrôle (répartiteur, trieur, débordement : ce ne sont pas des tapis, `next_belt` s'y arrête).
/// Les chantiers ne relient rien (seul `b` peut en être un). Indices de bâtiments croissants, au plus
/// `BELT_PATH_MAX` ; vide si `b` n'est pas un tapis.
pub fn belt_path(w: &World, b: usize) -> Vec<usize> {
    let Some(bb) = w.buildings.get(b) else { return Vec::new() };
    if !bb.alive || bb.def().class != BClass::Belt {
        return Vec::new();
    }
    let owner = bb.owner;
    let mut mark = vec![false; w.buildings.len()];
    mark[b] = true;
    let mut seen: Vec<usize> = vec![b];
    let mut todo: Vec<usize> = vec![b];
    let mut add = |t: usize, seen: &mut Vec<usize>, todo: &mut Vec<usize>| {
        if w.buildings[t].owner == owner && !mark[t] && seen.len() < BELT_PATH_MAX {
            mark[t] = true;
            seen.push(t);
            todo.push(t);
        }
    };
    while let Some(t) = todo.pop() {
        if let Some(n) = next_belt(w, t) {
            add(n, &mut seen, &mut todo);
        }
        // amont : tapis voisins (même niveau ou niveau voisin) qui débouchent dans celui-ci
        let tb = &w.buildings[t];
        let (x, y, f) = (tb.x, tb.y, tb.floor);
        for (dx, dy) in DIRS {
            for g in [f, f + 1, f.wrapping_sub(1)] {
                if let Some((p, _)) = belt_at(w, x + dx, y + dy, g) {
                    if next_belt(w, p) == Some(t) {
                        add(p, &mut seen, &mut todo);
                    }
                }
            }
        }
    }
    seen.sort_unstable();
    seen
}

/// Places d'une case de tapis (écart minimal entre deux objets).
pub const TILE_SLOTS: u32 = (TILE / ITEM_GAP) as u32;

/// Ce qui circule sur la case de tapis `b` et sur sa file. None si `b` n'est pas un tapis relié à une file.
pub fn belt_contents(w: &World, b: usize) -> Option<BeltContents> {
    let bb = w.buildings.get(b)?;
    if !bb.alive || bb.line == NONE {
        return None;
    }
    let l = w.belts.lines.get(bb.line as usize)?;
    let n = l.tiles.len() as i32;
    let a = (n - 1 - bb.line_idx as i32) * TILE;
    let mut counts = [0u32; 256];
    let mut tile = Vec::new();
    let mut pos = 0;
    for &(it, g) in &l.items {
        pos += g;
        counts[it as usize] += 1;
        if pos >= a && pos < a + TILE {
            tile.push(it);
        }
    }
    let line = counts.iter().enumerate().filter(|(_, &c)| c > 0).map(|(i, &c)| (i as u8, c)).collect();
    Some(BeltContents { tile, line, tiles: n as u32, jam: (l.moving as usize).min(l.items.len()) as u32, powered: l.powered })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn line_insert_take() {
        let mut l = Line { alive: true, tiles: vec![0, 1, 2, 3], items: VecDeque::new(), speed: 24, moving: 0, out_pos: -1, out_floor: 0, powered: true, stuck: 0 };
        assert!(l.insert_at(IRON_ORE, 128));
        assert!(!l.insert_at(IRON_ORE, 150));
        assert!(l.insert_at(COPPER_ORE, 400));
        assert!(l.insert_at(IRON_ORE, 300));
        assert_eq!(l.items.len(), 3);
        let it = l.take_in(256, 512, &|i| i == COPPER_ORE);
        assert_eq!(it, COPPER_ORE);
        assert_eq!(l.items.len(), 2);
        let total: i32 = l.items.iter().map(|x| x.1).sum();
        assert_eq!(total, 300);
    }
}
