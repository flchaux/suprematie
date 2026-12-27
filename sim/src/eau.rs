//! Eau de la Souche (voir docs/spec/races.md, « Eau »).
//!
//! - Nappes phréatiques : sous la carte, une réserve d'eau par maille (CELL × CELL cases), invisible. Elle vient d'un
//!   bruit tiré de la graine de la carte (`ensure`, dérivé, jamais sauvegardé) : des poches riches, beaucoup de mailles
//!   sèches. Les étendues d'eau en ajoutent : PER_WATER_TILE par case d'eau de la maille.
//! - Mers (`seas`, dérivé) : une étendue d'eau qui touche le bord de la carte (la mer continue au-delà) ou qui couvre
//!   plus de 1/SEA_DIV de la carte est salée. Sans la recherche Désalinisation (`salt_ok`), un joueur n'en tire rien
//!   (`World::salt`, la part de mer de chaque maille, ne compte pas pour lui) et ne pose pas de puits sur son rivage.
//! - Forage (B_BOREHOLE) : un semeur (ou la Reine) le creuse n'importe où à terre ; il ne pousse pas seul, il faut le
//!   creuser (chantier de BOREHOLE_BUILD s). Creusé, c'est un point d'eau : sa fiche dit ce qu'un puits y tirerait, et
//!   on y construit un puits (amélioration du forage, payée par son réseau : il doit être sur le terreau), par le
//!   bouton de sa fiche ou en posant un puits dessus depuis le menu de construction (`borehole_at`, `well_on`).
//! - Puits (B_WELL) : sur un forage, ou posé directement au bord de l'eau (`near_water` ; d'un lac, ou de la mer avec
//!   la Désalinisation), sur le terreau comme tout organe. Il tire l'eau des mailles à WELL_R mailles au plus : un centième d'eau par seconde pour WELL_DIV d'eau
//!   alentour, WELL_MAX au plus, aide des semeurs comprise. Ce qu'il tire est pris aux mailles les plus riches de son
//!   disque (`World::drawn`, sauvegardé) : un puits épuise les nappes et l'eau libre autour de lui, et deux puits
//!   voisins se partagent la même eau. Il ne tire pas ce que son réseau, plein, ne pourrait pas garder.
//! - Zones partagées (`share_at`) : chaque maille de son disque est partagée à parts égales entre les puits finis (de
//!   tous les joueurs) dont le disque la contient ; le débit d'un puits est réduit d'autant. Dix puits collés sur une
//!   côte ne tirent pas plus qu'un seul : il faut les écarter (WELL_SPREAD cases d'un centre à l'autre).
//! - Usages : l'entretien des organismes (`upkeep`, voir plus bas), et les frondaisons, dont la consommation se règle
//!   de 0 à 200 % (`leaf_water`, 0 au départ) : LEAF_WATER centièmes par seconde à 100 %, +50 % de vitesse ; elles ne
//!   boivent pas tant que l'armée manque d'eau. Les œufs ne paient plus d'eau (leur prix n'en a plus).
//! - Source de base : chaque graine-mère poussée verse SOURCE centièmes d'eau par seconde à son réseau, sans jamais
//!   s'épuiser (une petite armée sans aucun puits, même sur une carte sèche).
//! - Entretien (`upkeep`, chaque seconde) : chaque organisme vivant de la Souche boit selon sa taille, 4 × (rayon / 90)²
//!   eau par minute (`thirst_of` : rongeur 4, cracheur 8,3, carapace 19,75, broyeur 38,7, léviathan 114, Béhémoth 256).
//!   Exemptés : la Reine, les semeurs (l'économie), les œufs et les chrysalides (ils ne font que mûrir), les bêtes des
//!   nids greffés. L'eau est prise dans les réseaux du joueur, par indice de réseau croissant. Quand il n'y en a pas
//!   assez, le joueur manque d'eau (`Thirst::dry` compte les secondes) ; au-delà de GRACE secondes, ses organismes se
//!   dessèchent : ils ne guérissent plus et perdent DRY_PERMIL ‰ de leurs PV par seconde, jamais sous DRY_FLOOR % (ils
//!   n'en meurent pas, `essaim::update_units`). Dès qu'une seconde est payée, le manque cesse.

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Cases par côté d'une maille de nappe.
pub const CELL: i32 = 4;
/// Mailles entre deux points du bruit des nappes.
const LATTICE: i32 = 7;
/// Niveau du bruit (0 à 255) au-dessus duquel il y a une nappe, et eau par niveau au-dessus.
const NAPPE_SEUIL: u32 = 150;
const PER_LEVEL: u32 = 70;
/// Eau d'une case d'eau libre (lac, mer) dans sa maille.
pub const PER_WATER_TILE: u32 = 400;
/// Une étendue d'eau qui ne touche pas le bord de la carte est une mer au-delà de 1/SEA_DIV de la carte (4 %).
pub const SEA_DIV: usize = 25;
/// Rayon (mailles) où un puits tire son eau, débit au plus (centièmes par seconde) et eau alentour par centième.
pub const WELL_R: i32 = 3;
pub const WELL_MAX: u32 = 60;
pub const WELL_DIV: u32 = 200;
/// Forage : temps de creusage (s) pour un ouvrier de puissance 10 ; durée de la construction du puits (s).
pub const BOREHOLE_BUILD: u16 = 30;
pub const WELL_TIME: u32 = 20;
/// Frondaison : eau (centièmes par seconde) à 100 %, et vitesse ajoutée (‰ par point de pourcentage).
pub const LEAF_WATER: u32 = 20;
pub const LEAF_BONUS: u32 = 5;
/// Source de base d'une graine-mère poussée (centièmes d'eau par seconde), qui ne s'épuise jamais.
pub const SOURCE: u32 = 80;
/// Entretien : centièmes d'eau par minute d'un organisme de rayon UPKEEP_R (le rongeur) ; il croît comme le carré du
/// rayon.
pub const UPKEEP_AT_R: u32 = 400;
pub const UPKEEP_R: u32 = 90;
/// Délai de grâce (s) d'un manque d'eau avant le dessèchement, perte de PV par seconde (‰ du maximum) et plancher (%).
pub const GRACE: u16 = 30;
pub const DRY_PERMIL: i32 = 5;
pub const DRY_FLOOR: i32 = 30;
/// Événement : la Souche d'un joueur manque d'eau (x, y d'un puits ou d'une graine-mère, joueur, raison : 0 le besoin
/// passe au-dessus de l'apport, 1 ses organismes commencent à se dessécher).
pub const EV_WATER: i32 = 94;

/// Eau de l'entretien d'un joueur (sauvegardée, format 17).
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct Thirst {
    /// besoin des organismes et apport des puits et des sources (centièmes d'eau par minute), à la dernière seconde
    pub need: u32,
    pub supply: u32,
    /// reste à boire (centièmes d'eau par minute × secondes : 6 000 font une eau) ; une dette d'une seconde au plus
    pub rest: u32,
    /// secondes d'affilée sans assez d'eau (0 : l'entretien est payé)
    pub dry: u16,
}
crate::ser_struct!(Thirst { need, supply, rest, dry });

impl Thirst {
    /// Les organismes se dessèchent-ils ?
    #[inline]
    pub fn drying(&self) -> bool {
        self.dry > GRACE
    }
}

/// Entretien (centièmes d'eau par minute) d'un organisme de ce type ; 0 s'il ne boit pas.
pub fn thirst_of(kind: u16) -> u32 {
    let d = udef(kind);
    if d.race != RACE_SOUCHE || !d.bio || d.commander || kind == U_SOWER || crate::ponte::is_egg(kind) || crate::metamorphose::is_chrysalis(kind) {
        return 0;
    }
    let r = d.radius as u32;
    (r * r * UPKEEP_AT_R / (UPKEEP_R * UPKEEP_R)).max(1)
}

/// Fiche d'un organisme (JSON) : {need : centièmes d'eau par minute, dry : secondes de manque de son joueur, drying :
/// se dessèche-t-il, floor : plancher de PV (%)} ; null s'il ne boit pas.
pub fn unit_info(w: &World, s: usize) -> String {
    let need = thirst_of(w.units.kind[s]);
    let Some(p) = w.players.get(w.units.owner[s] as usize).filter(|_| need > 0) else { return "null".into() };
    format!("{{\"need\":{},\"dry\":{},\"drying\":{},\"grace\":{},\"floor\":{}}}", need, p.thirst.dry, p.thirst.drying(), GRACE, DRY_FLOOR)
}

/// Point d'eau d'un joueur, pour situer un message : son premier puits poussé, sinon sa première graine-mère.
fn water_point(w: &World, owner: u8) -> (i32, i32) {
    let find = |kind: u16| w.buildings.iter().find(|b| b.alive && b.owner == owner && b.kind == kind && b.complete()).map(|b| b.center());
    find(B_WELL).or_else(|| find(B_SEED_HEART)).unwrap_or_else(|| w.unit(w.players[owner as usize].commander).map_or((0, 0), |s| (w.units.x[s], w.units.y[s])))
}

/// Entretien, une fois par seconde (appelé par `essaim::update_units`) : sources des graines-mères, besoin des
/// organismes, eau prise dans les réseaux, manque et dessèchement. Renvoie, par joueur, si ses organismes se
/// dessèchent.
pub fn upkeep(w: &mut World) -> Vec<bool> {
    let np = w.players.len();
    let sec = w.tick / crate::souche::ORGAN_PERIOD;
    // sources des graines-mères (sans reste à garder : la part de chaque seconde est tirée du compte des secondes)
    let gift = ((sec + 1) * SOURCE / 100 - sec * SOURCE / 100) as i32;
    let mut supply = vec![0u32; np];
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || !bb.complete() || bb.net == 0 || !matches!(bb.kind, B_SEED_HEART | B_WELL) || (bb.owner as usize) >= np {
            continue;
        }
        let (owner, net) = (bb.owner, bb.net);
        if bb.kind == B_SEED_HEART {
            supply[owner as usize] += SOURCE * 60;
            if gift > 0 {
                crate::souche::feed_eau(w, owner, net, gift);
            }
        } else {
            // ce que le puits tire vraiment (tick_well) : partage de sa zone avec les puits voisins compris
            supply[owner as usize] += (well_rate(w, b) as u64 * crate::aide::mult_now(w, b) as u64 / 1000) as u32 * 60;
        }
    }
    // besoin des organismes, par joueur
    let mut need = vec![0u32; np];
    for s in 0..w.units.alive.len() {
        let o = w.units.owner[s] as usize;
        if w.units.alive[s] && o < np {
            need[o] += thirst_of(w.units.kind[s]);
        }
    }
    let mut drying = vec![false; np];
    for p in 0..np {
        if w.players[p].race != RACE_SOUCHE || !w.players[p].alive {
            continue;
        }
        let old = w.players[p].thirst;
        let mut t = Thirst { need: need[p], supply: supply[p], rest: old.rest + need[p], dry: old.dry };
        let due = t.rest / 6000;
        let mut paid = 0u32;
        if due > 0 {
            // dans les réseaux du joueur, par indice croissant
            for n in 1..w.nets.len() {
                if paid >= due {
                    break;
                }
                let nn = &mut w.nets[n];
                if nn.owner as usize != p || (nn.eau <= 0 && !nn.unlimited) {
                    continue;
                }
                let k = if nn.unlimited { due - paid } else { (due - paid).min(nn.eau as u32) };
                if !nn.unlimited {
                    nn.eau -= k as i32;
                }
                paid += k;
            }
            w.players[p].consumed[EAU as usize] += paid;
        }
        t.rest -= paid * 6000;
        if paid < due {
            // pas assez : la dette ne dépasse pas une seconde de besoin (l'eau revenue paie aussitôt)
            t.rest = t.rest.min(6000 + need[p]);
            t.dry = t.dry.saturating_add(1);
        } else if due > 0 || need[p] == 0 {
            t.dry = 0;
        }
        if t.need > t.supply && old.need <= old.supply || t.dry == GRACE + 1 {
            let (x, y) = water_point(w, p as u8);
            w.ev(EV_WATER, x, y, p as i32, (t.dry == GRACE + 1) as i32);
        }
        drying[p] = t.drying();
        w.players[p].thirst = t;
    }
    drying
}

/// Mailles de la carte (largeur, hauteur).
#[inline]
fn grid(w: &World) -> (i32, i32) {
    ((w.map.w + CELL - 1) / CELL, (w.map.h + CELL - 1) / CELL)
}

/// Le joueur boit-il l'eau de mer (recherche Désalinisation) ?
#[inline]
pub fn salt_ok(w: &World, owner: u8) -> bool {
    w.players.get(owner as usize).is_some_and(|p| p.has_tech(T_S_DESALINATION))
}

/// La case d'indice `i` est-elle de la mer ? (Faux tant que `ensure` n'a pas tourné.)
#[inline]
pub fn is_sea(w: &World, i: usize) -> bool {
    w.sea.get(i >> 6).is_some_and(|&b| (b >> (i & 63)) & 1 != 0)
}

/// Cases de mer (un bit par case) : étendues d'eau (cases voisines par un côté) qui touchent le bord de la carte, ou
/// de plus de 1/SEA_DIV de la carte. Parcours par indice de case croissant, sans table de hachage.
pub fn seas(m: &crate::map::Map) -> Vec<u64> {
    let n = (m.w * m.h) as usize;
    let mut out = vec![0u64; n.div_ceil(64)];
    if m.water_level == 0 {
        return out;
    }
    let water = |i: usize| m.height[i] < m.water_level;
    let mut seen = vec![false; n];
    let (mut todo, mut body) = (Vec::new(), Vec::new());
    for start in 0..n {
        if seen[start] || !water(start) {
            continue;
        }
        seen[start] = true;
        todo.push(start);
        body.clear();
        let mut edge = false;
        while let Some(i) = todo.pop() {
            body.push(i);
            let (x, y) = (i as i32 % m.w, i as i32 / m.w);
            edge |= x == 0 || y == 0 || x == m.w - 1 || y == m.h - 1;
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                if m.inside(x + dx, y + dy) {
                    let j = m.idx(x + dx, y + dy);
                    if !seen[j] && water(j) {
                        seen[j] = true;
                        todo.push(j);
                    }
                }
            }
        }
        if edge || body.len() * SEA_DIV > n {
            for &i in &body {
                out[i >> 6] |= 1 << (i & 63);
            }
        }
    }
    out
}

/// Calcule la réserve d'eau de chaque maille, sa part de mer et les cases de mer s'ils ne le sont pas encore (premier
/// tick d'une partie avec la Souche, partie relue) : la fiche d'un forage la lit.
pub fn ensure(w: &mut World) {
    let (gw, gh) = grid(w);
    if w.aquifer.len() == (gw * gh) as usize || !w.players.iter().any(|p| p.race == RACE_SOUCHE) {
        return;
    }
    w.sea = seas(&w.map);
    let seed = w.params.first().copied().unwrap_or(1) as u32 ^ 0x4EA0_5EED;
    let corner = |lx: i32, ly: i32, s: u32| (crate::rng::hash3(lx, ly, s) & 255) as i32;
    // bruit de valeur, interpolé entre les points d'un réseau de LATTICE mailles, plus une octave plus fine
    let value = |gx: i32, gy: i32, step: i32, s: u32| -> i32 {
        let (lx, ly) = (gx.div_euclid(step), gy.div_euclid(step));
        let (fx, fy) = (gx.rem_euclid(step), gy.rem_euclid(step));
        let top = corner(lx, ly, s) * (step - fx) + corner(lx + 1, ly, s) * fx;
        let bot = corner(lx, ly + 1, s) * (step - fx) + corner(lx + 1, ly + 1, s) * fx;
        (top * (step - fy) + bot * fy) / (step * step)
    };
    let mut aq = vec![0u32; (gw * gh) as usize];
    let mut salt = vec![0u32; (gw * gh) as usize];
    for gy in 0..gh {
        for gx in 0..gw {
            let v = (2 * value(gx, gy, LATTICE, seed) + value(gx, gy, 3, seed ^ 0x9E37)) / 3;
            let mut r = (v as u32).saturating_sub(NAPPE_SEUIL) * PER_LEVEL;
            let mut s = 0;
            for ty in gy * CELL..((gy + 1) * CELL).min(w.map.h) {
                for tx in gx * CELL..((gx + 1) * CELL).min(w.map.w) {
                    let i = w.map.idx(tx, ty);
                    if w.map.height[i] < w.map.water_level {
                        r += PER_WATER_TILE;
                        if is_sea(w, i) {
                            s += PER_WATER_TILE;
                        }
                    }
                }
            }
            aq[(gy * gw + gx) as usize] = r;
            salt[(gy * gw + gx) as usize] = s;
        }
    }
    w.aquifer = aq;
    w.salt = salt;
}

/// Eau déjà tirée de la maille `c`.
#[inline]
fn drawn_of(w: &World, c: u32) -> u32 {
    w.drawn.binary_search_by_key(&c, |d| d.0).map_or(0, |k| w.drawn[k].1)
}

/// Eau qui reste dans la maille `c` pour un joueur qui boit l'eau de mer (`salt`) ou non. Sans elle, la part de mer de
/// la maille ne compte pas, et l'eau déjà tirée (par tous les puits) est prise d'abord à l'eau douce.
#[inline]
pub fn remaining(w: &World, c: u32, salt: bool) -> u32 {
    let all = w.aquifer.get(c as usize).copied().unwrap_or(0);
    let usable = if salt { all } else { all.saturating_sub(w.salt.get(c as usize).copied().unwrap_or(0)) };
    usable.saturating_sub(drawn_of(w, c))
}

/// Mailles (indices croissants) du disque d'un puits centré en (x, y) (sous-unités).
fn disc(w: &World, x: i32, y: i32) -> Vec<u32> {
    let (gw, gh) = grid(w);
    let (cx, cy) = (x / (CELL * TILE), y / (CELL * TILE));
    let mut out = Vec::new();
    for gy in (cy - WELL_R).max(0)..=(cy + WELL_R).min(gh - 1) {
        for gx in (cx - WELL_R).max(0)..=(cx + WELL_R).min(gw - 1) {
            let (mx, my) = (gx * CELL * TILE + CELL * TILE / 2, gy * CELL * TILE + CELL * TILE / 2);
            if dist2(mx, my, x, y) <= (((WELL_R * CELL + CELL / 2) * TILE) as i64).pow(2) {
                out.push((gy * gw + gx) as u32);
            }
        }
    }
    out
}

/// Eau qui reste à portée d'un puits centré en (x, y) (sous-unités), eau de mer comprise ou non (`salt`).
pub fn available(w: &World, x: i32, y: i32, salt: bool) -> u32 {
    if w.aquifer.is_empty() {
        return 0;
    }
    disc(w, x, y).into_iter().map(|c| remaining(w, c, salt)).sum()
}

/// Débit (centièmes d'eau par seconde) d'un puits centré en (x, y), eau de mer comprise ou non (`salt`), sans l'aide
/// des semeurs ni le partage de sa zone avec ses voisins (`share_at`).
pub fn rate_at(w: &World, x: i32, y: i32, salt: bool) -> u32 {
    (available(w, x, y, salt) / WELL_DIV).min(WELL_MAX)
}

/// Rayon du disque d'un puits (sous-unités, d'un centre à l'autre des mailles qu'il contient).
const DISC_R: i32 = (WELL_R * CELL + CELL / 2) * TILE;
/// Écart (cases) entre deux puits au-delà duquel leurs zones ne se chevauchent plus.
pub const WELL_SPREAD: i32 = 2 * (WELL_R * CELL + CELL / 2) + CELL;

/// Part (‰) de la zone d'un puits centré en (x, y) qui lui revient : chaque maille de son disque est partagée à parts
/// égales entre lui et les puits finis (de tous les joueurs, sauf le bâtiment `own` lui-même) dont le disque la
/// contient. 1000 pour un puits seul ; deux puits au même endroit, 500 chacun.
pub fn share_at(w: &World, x: i32, y: i32, own: usize) -> u32 {
    // puits voisins : un puits fait 2 × 2 cases, une case sur deux en x et en y suffit pour le trouver
    let reach = 2 * DISC_R / TILE + CELL;
    let (tx, ty) = (x / TILE, y / TILE);
    let mut near: Vec<usize> = Vec::new();
    let mut gy = (ty - reach).max(0) & !1;
    while gy <= (ty + reach).min(w.map.h - 1) {
        let mut gx = (tx - reach).max(0) & !1;
        while gx <= (tx + reach).min(w.map.w - 1) {
            if let Some(o) = (w.map.occ[w.map.idx(gx, gy)] as usize).checked_sub(1) {
                let ob = &w.buildings[o];
                if o != own && ob.alive && ob.kind == B_WELL && ob.complete() && !near.contains(&o) {
                    near.push(o);
                }
            }
            gx += 2;
        }
        gy += 2;
    }
    if near.is_empty() {
        return 1000;
    }
    near.sort_unstable();
    let centers: Vec<(i32, i32)> = near.iter().map(|&o| w.buildings[o].center()).filter(|&(ox, oy)| dist2(ox, oy, x, y) <= (2 * DISC_R as i64).pow(2)).collect();
    let cells = disc(w, x, y);
    if centers.is_empty() || cells.is_empty() {
        return 1000;
    }
    let gw = grid(w).0;
    let r2 = (DISC_R as i64).pow(2);
    let mut sum = 0u32;
    for &c in &cells {
        let (gx, gy) = (c as i32 % gw, c as i32 / gw);
        let (mx, my) = (gx * CELL * TILE + CELL * TILE / 2, gy * CELL * TILE + CELL * TILE / 2);
        let k = 1 + centers.iter().filter(|&&(ox, oy)| dist2(mx, my, ox, oy) <= r2).count() as u32;
        sum += 1000 / k;
    }
    sum / cells.len() as u32
}

/// Débit (centièmes d'eau par seconde) d'un puits au forage ou au puits `b`, partage de sa zone compris, sans l'aide
/// des semeurs ; pour un forage, ce que tirerait un puits construit dessus.
pub fn well_rate(w: &World, b: usize) -> u32 {
    let (cx, cy) = w.buildings[b].center();
    let r = rate_at(w, cx, cy, salt_ok(w, w.buildings[b].owner));
    if r == 0 {
        return 0;
    }
    r * share_at(w, cx, cy, b) / 1000
}

/// Débit d'un puits au forage ou au puits `b`, en ‰ du plus fort (WELL_MAX), sans l'aide des semeurs : sa teinte dans
/// la scène (tampon de rendu).
pub fn view(w: &World, b: usize) -> i32 {
    (well_rate(w, b) * 1000 / WELL_MAX).min(1000) as i32
}

/// Forage creusé du joueur, d'emprise posée en (x, y), sans construction de puits en cours : là où l'on pose un puits.
pub fn borehole_at(w: &World, owner: u8, x: i32, y: i32) -> Option<usize> {
    if !w.map.inside(x, y) {
        return None;
    }
    let b = (w.map.occ[w.map.idx(x, y)] as usize).checked_sub(1)?;
    let bb = &w.buildings[b];
    (bb.alive && bb.kind == B_BOREHOLE && bb.owner == owner && bb.x == x && bb.y == y && bb.complete() && bb.upgrade == 0).then_some(b)
}

/// Peut-on construire un puits sur le forage d'emprise (x, y) : creusé, dans un réseau (sur le terreau) ?
pub fn well_on(w: &World, owner: u8, x: i32, y: i32) -> bool {
    borehole_at(w, owner, x, y).is_some_and(|b| w.buildings[b].net != 0)
}

/// Une case d'eau libre que le joueur peut boire (d'un lac ; de la mer avec la Désalinisation) touche-t-elle l'emprise
/// (x, y, bw, bh) ou sa bordure ?
pub fn near_water(w: &World, owner: u8, x: i32, y: i32, bw: i32, bh: i32) -> bool {
    let salt = salt_ok(w, owner);
    (y - 1..y + bh + 1).any(|ty| {
        (x - 1..x + bw + 1).any(|tx| {
            w.map.inside(tx, ty) && {
                let i = w.map.idx(tx, ty);
                w.map.height[i] < w.map.water_level && (salt || !is_sea(w, i))
            }
        })
    })
}

/// Puits (toutes les ORGAN_PERIOD ticks, une seconde) : il tire l'eau de son disque (aide des semeurs comprise),
/// la prend aux mailles les plus riches, et la verse dans son réseau. Reste en cent-millièmes dans `progress`.
pub fn tick_well(w: &mut World, b: usize) {
    ensure(w);
    let bb = &w.buildings[b];
    if bb.net == 0 {
        w.buildings[b].working = false;
        return;
    }
    let (cx, cy) = bb.center();
    let aid = crate::aide::mult(w, b) as u64;
    let rate = well_rate(w, b) as u64 * aid / 1000;
    let bb = &mut w.buildings[b];
    let sum = bb.progress as u64 + rate * 1000;
    bb.progress = (sum % crate::soil::YIELD_UNIT) as u32;
    bb.working = rate > 0;
    let (net, owner) = (bb.net, bb.owner);
    // réseau plein : le puits ne tire pas plus que la place qui reste (l'eau reste dans la nappe)
    let room = w.nets.get(net as usize).map_or(0, |n| if n.unlimited { i32::MAX } else { (n.store - n.eau).max(0) });
    let n = ((sum / crate::soil::YIELD_UNIT) as u32).min(room as u32);
    if n == 0 {
        return;
    }
    let cells = disc(w, cx, cy);
    let salt = salt_ok(w, owner);
    for _ in 0..n {
        // la maille la plus riche (la première à égalité), eau de mer comprise avec la Désalinisation
        let Some(c) = cells.iter().copied().max_by_key(|&c| (remaining(w, c, salt), std::cmp::Reverse(c))) else { break };
        match w.drawn.binary_search_by_key(&c, |d| d.0) {
            Ok(k) => w.drawn[k].1 += 1,
            Err(k) => w.drawn.insert(k, (c, 1)),
        }
    }
    crate::souche::feed_eau(w, owner, net, n as i32);
}

/// Consommation d'eau d'une frondaison (%, 0 à 200 ; 0 tant qu'on ne l'a pas réglée : une frondaison ne boit pas
/// l'eau des œufs sans qu'on le lui demande) : `Building::lot` = pourcentage + 1.
#[inline]
pub fn leaf_pct(bb: &Building) -> u32 {
    (bb.lot as u32).saturating_sub(1).min(200)
}

/// Frondaison, pendant un passage de `period` ticks : elle boit son eau (reste en centièmes dans `cooldown`) et va
/// d'autant plus vite ; sans eau dans son réseau, elle va à son rythme. Renvoie le multiplicateur de vitesse (‰).
pub fn leaf_water(w: &mut World, b: usize, period: u32) -> u32 {
    let bb = &w.buildings[b];
    let pct = leaf_pct(bb);
    // l'armée d'abord : une frondaison ne boit pas tant que les organismes manquent d'eau
    if pct == 0 || bb.net == 0 || w.players.get(bb.owner as usize).is_some_and(|p| p.thirst.dry > 0) {
        return 1000;
    }
    let need = LEAF_WATER * pct * period / 100 / crate::souche::ORGAN_PERIOD;
    let sum = bb.cooldown as u32 + need;
    let (whole, rest) = (sum / 100, sum % 100);
    let (owner, net) = (bb.owner, bb.net);
    if whole > 0 && !crate::souche::take_all(w, owner, net, &[(EAU, whole as i32)]) {
        return 1000;
    }
    w.buildings[b].cooldown = rest as u16;
    1000 + LEAF_BONUS * pct
}

/// La frondaison `b` a-t-elle de l'eau pour son prochain passage ?
fn leaf_has_water(w: &World, b: usize) -> bool {
    let bb = &w.buildings[b];
    let n = w.nets.get(bb.net as usize).filter(|_| bb.net != 0);
    n.is_some_and(|n| n.unlimited || n.eau > 0)
}

/// Fiche (JSON, champ ajouté) : forage et puits, ce que tire (ou tirerait) le puits et l'eau alentour ; frondaison, sa
/// consommation d'eau.
pub fn info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    match bb.kind {
        B_BOREHOLE | B_WELL => {
            let (cx, cy) = bb.center();
            let aid = if bb.kind == B_WELL && bb.complete() { crate::aide::mult_now(w, b) } else { 1000 };
            let rate = well_rate(w, b) as u64 * aid as u64 / 1000;
            let share = share_at(w, cx, cy, b);
            let salt = salt_ok(w, bb.owner);
            let avail = available(w, cx, cy, salt);
            // eau de mer à portée qu'il ne peut pas tirer sans la Désalinisation
            let sea = if salt { 0 } else { available(w, cx, cy, true) - avail };
            format!(",\"well\":{{\"rate\":{},\"avail\":{},\"max\":{},\"share\":{},\"sea\":{}}}", rate, avail, WELL_MAX, share, sea)
        }
        B_LEAVES if bb.complete() => {
            let pct = leaf_pct(bb);
            format!(",\"water\":{{\"pct\":{},\"use\":{},\"bonus\":{},\"ok\":{}}}", pct, LEAF_WATER * pct / 100, LEAF_BONUS * pct, pct == 0 || leaf_has_water(w, b))
        }
        _ => String::new(),
    }
}
