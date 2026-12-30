//! Ver des dunes : créature neutre du désert (voir docs/spec/faune.md, « Ver des dunes »).
//!
//! Enfoui, le ver n'est qu'une entrée de `Dunes::worms` (ni vu, ni ciblable). Il rôde sous le sable, écoute les
//! vibrations que les unités au sol laissent dans les mailles de 8 × 8 cases (`Dunes::vib`), chasse la plus forte,
//! annonce sa sortie (présage), crève le sable en frappant tout ce qui est dans le cercle, reste dehors quelques
//! secondes (il est alors une unité de la faune, `U_DUNE_WORM`, que tout le monde peut viser), puis replonge.
//! Il ne touche ni les bâtiments, ni les avions, ni les Transhumants.
//!
//! Il appartient au joueur caché de la faune (nature.rs), ajouté à la partie s'il y a au moins un ver, même sans
//! faune. Tirages : générateur à graine de la partie (`World::rng`).

use crate::data::*;
use crate::fixed::{dist2, isqrt, TILE};
use crate::world::*;

/// Côté d'une maille de vibration (cases).
pub const VCELL: i32 = 8;
/// Les vibrations s'additionnent et s'amortissent toutes les VIB_PERIOD ticks (0,5 s).
pub const VIB_PERIOD: u32 = 10;
/// Signal (somme de 3 × 3 mailles) qui met le ver en chasse ; sous LOSE, il abandonne.
pub const WAKE: u32 = 1500;
pub const LOSE: u32 = 500;
/// Rayon d'écoute (mailles, distance de Tchebychev).
pub const HEAR_R: i32 = 6;
/// Aucun ver à moins de SAFE_R cases d'un départ ; gîte à plus de HOME_CLEAR cases.
pub const SAFE_R: i32 = 48;
pub const HOME_CLEAR: i32 = 64;
/// Le ver ne surgit jamais à moins de BUILDING_CLEAR cases d'un bâtiment.
pub const BUILDING_CLEAR: i32 = 8;
/// Les vers dorment les 5 premières minutes.
pub const DORMANT_UNTIL: u32 = 6000;
/// Rôde : points tirés à moins de ROAM_R cases du gîte, à 2 cases/s ; chasse et fuite : 6 cases/s.
pub const ROAM_R: i32 = 40;
pub const PROWL_SPEED: i32 = 26;
pub const HUNT_SPEED: i32 = 77;
/// Durée maximale d'une chasse ; rayon où il cherche ses proies en arrivant (cases).
pub const HUNT_MAX: u32 = 600;
pub const PREY_R: i32 = 12;
/// Durées (ticks) : présage, remontée, sortie, plongée.
pub const WARN_TICKS: u32 = 80;
pub const RISE_TICKS: u32 = 20;
pub const SURFACE_TICKS: u32 = 120;
pub const DIVE_TICKS: u32 = 30;
/// Coups de queue, au bout de 2 s et de 4 s dehors.
pub const THRASH_AT: [u32; 2] = [40, 80];
/// Repos après une sortie : de REST_MIN à REST_MAX ticks ; après un échec, ABORT_REST ; blessé, WOUNDED_REST.
pub const REST_MIN: u32 = 400;
pub const REST_MAX: u32 = 800;
pub const ABORT_REST: u32 = 100;
/// présage retombé : il guette sous le point, à l'écoute, au plus 15 s (puis se repose)
pub const LURK_TICKS: u32 = 300;
pub const WOUNDED_REST: u32 = 2400;
pub const FLEE_TICKS: u32 = 200;
/// Remontée sans proie : toutes les 2 à 4 minutes.
pub const AMBIENT_MIN: u32 = 2400;
pub const AMBIENT_MAX: u32 = 4800;
/// Frappe : gueule (cases), cercle (cases), coups de queue (cases).
pub const MAW_R: i32 = 3;
pub const STRIKE_R: i32 = 7;
pub const THRASH_R: i32 = 6;
/// Alerte : joueurs qui ont une proie à moins de ALERT_R cases du point.
pub const ALERT_R: i32 = 13;
pub const MAW_DMG: i32 = 1600;
pub const RING_DMG: i32 = 500;
pub const THRASH_DMG: i32 = 250;
/// Une proie de SWALLOW_HP points de vie maximum ou moins est avalée par la gueule.
pub const SWALLOW_HP: i32 = 1500;
/// Unité de commandement : chaque coup plafonné à CMD_CAP % de ses points de vie maximum.
pub const CMD_CAP: i32 = 20;
/// Points de vie ; il fuit s'il en perd FLEE_DMG pendant une sortie ; il en regagne REGEN par période enfoui.
pub const WORM_HP: i32 = 20000;
pub const FLEE_DMG: i32 = WORM_HP / 4;
pub const REGEN: i32 = 25;
/// Fragments d'énergie donnés à son tueur ; délai avant qu'un autre ver naisse au gîte.
pub const BOUNTY: u32 = 3;
pub const RESPAWN: u32 = 12000;
/// Présence : région d'au moins MIN_REGION cases ; un ver par PER_WORM cases ; plafond par carte.
pub const MIN_REGION: i32 = 4000;
pub const PER_WORM: i32 = 16000;
pub const CAP_10KM: usize = 6;
pub const CAP_20KM: usize = 12;
/// Altitude (1/256 de case) à partir de laquelle un glisseur vole trop haut pour faire vibrer le sable.
pub const DRONE_ALT: i32 = 100;

/// Événement (x, y, phase | rayon en cases << 4 | durée en ticks << 12, masque des joueurs alertés).
pub const EV_WORM: i32 = 110;
pub const PH_WARN: i32 = 0;
pub const PH_STRIKE: i32 = 1;
pub const PH_DIVE: i32 = 2;
pub const PH_DEATH: i32 = 3;
/// présage retombé : les proies du cercle se sont immobilisées, il ne sort pas
pub const PH_CALM: i32 = 4;

/// États d'un ver.
pub const S_PROWL: u8 = 0;
pub const S_HUNT: u8 = 1;
pub const S_WARN: u8 = 2;
pub const S_RISE: u8 = 3;
pub const S_UP: u8 = 4;
pub const S_DIVE: u8 = 5;
pub const S_REST: u8 = 6;
pub const S_FLEE: u8 = 7;
pub const S_DEAD: u8 = 8;

/// Un ver des dunes.
#[derive(Clone, Default)]
pub struct Worm {
    /// position (sous-unités) ; enfoui, c'est sa seule existence
    pub x: i32,
    pub y: i32,
    /// gîte (cases) : il rôde autour, et y renaît
    pub hx: i32,
    pub hy: i32,
    pub state: u8,
    /// tick de fin de l'état (présage, remontée, sortie, plongée, repos, fuite, mort, chasse)
    pub until: u32,
    /// tick du début de l'état
    pub since: u32,
    /// but (sous-unités) : point de rôde, maille chassée, point de frappe, direction de fuite
    pub tx: i32,
    pub ty: i32,
    pub hp: i32,
    /// unité du corps quand il est dehors (NONE : enfoui)
    pub body: u32,
    /// points de vie au début de la sortie (fuite s'il en perd FLEE_DMG)
    pub hp0: i32,
    /// dernier joueur qui l'a frappé (255 : personne)
    pub foe: u8,
    /// prochaine remontée sans proie (tick)
    pub ambient: u32,
}
crate::ser_struct!(Worm { x, y, hx, hy, state, until, since, tx, ty, hp, body, hp0, foe, ambient });

/// Vers et vibrations de la partie.
#[derive(Clone, Default)]
pub struct Dunes {
    pub worms: Vec<Worm>,
    /// vibration de chaque maille (VCELL × VCELL cases), ligne par ligne ; vide sans ver
    pub vib: Vec<u16>,
    /// unités avalées pendant ce tick (mortes sans épave) ; jamais sauvegardé (vidé à chaque tick)
    pub gulp: Vec<u32>,
}

impl crate::ser::Ser for Dunes {
    fn ser(&self, w: &mut crate::ser::W) {
        self.worms.ser(w);
        self.vib.ser(w);
    }
    fn de(r: &mut crate::ser::R) -> Self {
        Dunes { worms: crate::ser::Ser::de(r), vib: crate::ser::Ser::de(r), gulp: Vec::new() }
    }
}

// ---------- Terrain ----------

/// Case (tx, ty) de sable : à terre, biome désert effectif (pas terraformée).
pub fn sand(w: &World, tx: i32, ty: i32) -> bool {
    if tx < 0 || ty < 0 || tx >= w.map.w || ty >= w.map.h {
        return false;
    }
    let i = (ty * w.map.w + tx) as usize;
    w.map.height[i] >= w.map.water_level && crate::biomes::effective(w, i) == crate::biomes::DESERT
}

/// Case à moins de `r` cases d'un départ.
fn near_start(w: &World, tx: i32, ty: i32, r: i32) -> bool {
    w.map.starts.iter().any(|&(sx, sy)| (sx - tx).pow(2) + (sy - ty).pow(2) < r * r)
}

/// Le ver peut-il passer par ce point (sous-unités) ?
fn passable(w: &World, x: i32, y: i32) -> bool {
    let (tx, ty) = (x.div_euclid(TILE), y.div_euclid(TILE));
    sand(w, tx, ty) && !near_start(w, tx, ty, SAFE_R)
}

/// Un bâtiment à moins de `r` cases du point (sous-unités) ?
fn building_near(w: &World, x: i32, y: i32, r: i32) -> bool {
    let rr = r * TILE;
    let mut found = false;
    let bs = &w.buildings;
    w.grid.query_buildings(x, y, rr, |b| {
        if found || !bs[b].alive {
            return;
        }
        let bb = &bs[b];
        let (bw, bh) = bb.size();
        let cx = x.clamp(bb.x * TILE, (bb.x + bw) * TILE);
        let cy = y.clamp(bb.y * TILE, (bb.y + bh) * TILE);
        if dist2(cx, cy, x, y) < (rr as i64) * (rr as i64) {
            found = true;
        }
    });
    found
}

/// Point de frappe permis : sable, loin des départs et des bâtiments.
pub fn strike_allowed(w: &World, x: i32, y: i32) -> bool {
    passable(w, x, y) && !building_near(w, x, y, BUILDING_CLEAR)
}

// ---------- Présence ----------

/// Régions de sable (mailles VCELL × VCELL dont la case centrale est du sable, reliées par les côtés) : pour chacune,
/// ses mailles (indices croissants). Fonction pure de la carte et des biomes.
pub fn regions(w: &World) -> Vec<Vec<usize>> {
    let (cw, ch) = (w.map.w / VCELL, w.map.h / VCELL);
    let n = (cw * ch) as usize;
    let mut g = vec![false; n];
    for cy in 0..ch {
        for cx in 0..cw {
            g[(cy * cw + cx) as usize] = sand(w, cx * VCELL + VCELL / 2, cy * VCELL + VCELL / 2);
        }
    }
    let mut seen = vec![false; n];
    let mut out = Vec::new();
    for s in 0..n {
        if !g[s] || seen[s] {
            continue;
        }
        let mut stack = vec![s];
        seen[s] = true;
        let mut cells = Vec::new();
        while let Some(p) = stack.pop() {
            cells.push(p);
            let (px, py) = ((p as i32) % cw, (p as i32) / cw);
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (qx, qy) = (px + dx, py + dy);
                if qx < 0 || qy < 0 || qx >= cw || qy >= ch {
                    continue;
                }
                let q = (qy * cw + qx) as usize;
                if g[q] && !seen[q] {
                    seen[q] = true;
                    stack.push(q);
                }
            }
        }
        cells.sort_unstable();
        out.push(cells);
    }
    out
}

/// Nombre de vers de chaque région (même ordre que `regions`) : un par PER_WORM cases (au moins un à partir de
/// MIN_REGION), au plus CAP_10KM ou CAP_20KM en tout ; au-delà, distribués tour par tour, plus grande région d'abord.
pub fn worm_counts(w: &World, regions: &[Vec<usize>]) -> Vec<usize> {
    let area = |r: &Vec<usize>| r.len() as i32 * VCELL * VCELL;
    let want: Vec<usize> = regions.iter().map(|r| if area(r) < MIN_REGION { 0 } else { (area(r) / PER_WORM).max(1) as usize }).collect();
    let cap = if w.map.w >= 1024 { CAP_20KM } else { CAP_10KM };
    let mut order: Vec<usize> = (0..regions.len()).collect();
    // plus grande d'abord ; à égalité, la première trouvée
    order.sort_by_key(|&i| (std::cmp::Reverse(regions[i].len()), i));
    let mut got = vec![0usize; regions.len()];
    let mut total = 0;
    let mut round = 1;
    while total < cap && order.iter().any(|&i| want[i] >= round) {
        for &i in &order {
            if total < cap && want[i] >= round {
                got[i] += 1;
                total += 1;
            }
        }
        round += 1;
    }
    got
}

/// Place les vers d'une vraie partie (après les départs) : gîtes tirés dans chaque région, à plus de HOME_CLEAR
/// cases des départs et à plus de 40 cases l'un de l'autre. Ajoute le joueur caché de la faune s'il manque.
pub fn place_worms(w: &mut World) {
    let regions = regions(w);
    let counts = worm_counts(w, &regions);
    let cw = w.map.w / VCELL;
    let mut homes: Vec<(i32, i32)> = Vec::new();
    for (r, &n) in regions.iter().zip(&counts) {
        let cells: Vec<usize> = r
            .iter()
            .copied()
            .filter(|&c| {
                let (tx, ty) = ((c as i32 % cw) * VCELL + VCELL / 2, (c as i32 / cw) * VCELL + VCELL / 2);
                !near_start(w, tx, ty, HOME_CLEAR)
            })
            .collect();
        if cells.is_empty() {
            continue;
        }
        let mut placed = 0;
        for _try in 0..40 {
            if placed >= n {
                break;
            }
            let c = cells[w.rng.below(cells.len() as u32) as usize] as i32;
            let (tx, ty) = ((c % cw) * VCELL + VCELL / 2, (c / cw) * VCELL + VCELL / 2);
            if homes.iter().any(|&(hx, hy)| (hx - tx).pow(2) + (hy - ty).pow(2) < 40 * 40) {
                continue;
            }
            homes.push((tx, ty));
            placed += 1;
        }
    }
    if homes.is_empty() {
        return;
    }
    ensure_owner(w);
    let n = (w.map.w / VCELL * (w.map.h / VCELL)) as usize;
    w.nature.dunes.vib = vec![0; n];
    for (hx, hy) in homes {
        let ambient = DORMANT_UNTIL + AMBIENT_MIN + w.rng.below(AMBIENT_MAX - AMBIENT_MIN);
        w.nature.dunes.worms.push(new_worm(hx, hy, ambient));
    }
}

pub fn new_worm(hx: i32, hy: i32, ambient: u32) -> Worm {
    let (x, y) = (hx * TILE + TILE / 2, hy * TILE + TILE / 2);
    Worm { x, y, hx, hy, state: S_PROWL, tx: x, ty: y, hp: WORM_HP, body: NONE, foe: 255, ambient, ..Worm::default() }
}

/// Le joueur caché de la faune existe (il est ajouté s'il manque : partie sans faune, avec des vers).
pub fn ensure_owner(w: &mut World) {
    let o = w.nature.owner as usize;
    if o == w.players.len() {
        w.players.push(crate::nature::nature_player());
    }
}

/// Indice du joueur de la faune, s'il existe.
fn owner(w: &World) -> Option<u8> {
    let o = w.nature.owner;
    (w.players.get(o as usize).is_some_and(|p| p.team == crate::nature::NATURE_TEAM)).then_some(o)
}

// ---------- Vibrations ----------

/// Masse d'un type d'unité : 8 × rayon² (rayon en cases), au moins 1.
pub fn mass(kind: u16) -> i64 {
    let r = udef(kind).radius as i64;
    (r * r / 8192).max(1)
}

/// L'unité `s` est-elle une proie (au sol ou glisseur bas, pas Transhumant ni faune, pas transportée, sur la terre) ?
pub fn prey(w: &World, s: usize) -> bool {
    if !w.units.alive[s] || w.units.hp[s] <= 0 || w.units.cold[s].carried_by != NONE {
        return false;
    }
    let kind = w.units.kind[s];
    if kind == U_DUNE_WORM {
        return false;
    }
    let def = udef(kind);
    let low = match def.layer {
        Layer::Land => true,
        Layer::Hover => def.altitude < DRONE_ALT,
        _ => false,
    };
    if !low {
        return false;
    }
    let Some(p) = w.players.get(w.units.owner[s] as usize) else { return false };
    if p.team == crate::nature::NATURE_TEAM || p.race == RACE_TRANSH {
        return false;
    }
    let (tx, ty) = (w.units.x[s].div_euclid(TILE), w.units.y[s].div_euclid(TILE));
    if tx < 0 || ty < 0 || tx >= w.map.w || ty >= w.map.h {
        return false;
    }
    w.map.height[(ty * w.map.w + tx) as usize] >= w.map.water_level
}

/// Bruit que fait l'unité `s` en une période : masse × v² / 100 (v : dixièmes de case par seconde, d'après son pas
/// du dernier tick) ; moitié pour un glisseur. 0 si ce n'est pas une proie.
pub fn noise(w: &World, s: usize) -> u32 {
    if !prey(w, s) {
        return 0;
    }
    let dx = (w.units.x[s] - w.units.px[s]) as i64;
    let dy = (w.units.y[s] - w.units.py[s]) as i64;
    let step = isqrt((dx * dx + dy * dy) as u64) as i64;
    // sous-unités par tick → dixièmes de case par seconde : × 20 × 10 / 256
    let v = step * 25 / 32;
    if v == 0 {
        return 0;
    }
    let kind = w.units.kind[s];
    let mut n = mass(kind) * v * v / 100;
    if udef(kind).layer == Layer::Hover {
        n /= 2;
    }
    n.min(u16::MAX as i64) as u32
}

/// Maille de vibration du point (sous-unités).
fn cell_of(w: &World, x: i32, y: i32) -> Option<usize> {
    let (cx, cy) = (x.div_euclid(TILE * VCELL), y.div_euclid(TILE * VCELL));
    let (cw, ch) = (w.map.w / VCELL, w.map.h / VCELL);
    (cx >= 0 && cy >= 0 && cx < cw && cy < ch).then(|| (cy * cw + cx) as usize)
}

/// Amortit les mailles puis y ajoute le bruit de chaque proie sur le sable (par identifiant croissant).
fn sample(w: &mut World) {
    for v in w.nature.dunes.vib.iter_mut() {
        *v = v.saturating_sub(*v / 32 + 1);
    }
    for s in 0..w.units.alive.len() {
        let n = noise(w, s);
        if n == 0 {
            continue;
        }
        let (x, y) = (w.units.x[s], w.units.y[s]);
        if !sand(w, x.div_euclid(TILE), y.div_euclid(TILE)) {
            continue;
        }
        if let Some(c) = cell_of(w, x, y) {
            let v = &mut w.nature.dunes.vib[c];
            *v = (*v as u32 + n).min(u16::MAX as u32) as u16;
        }
    }
}

/// Signal de la maille (cx, cy) : somme des 3 × 3 mailles autour.
pub fn signal(w: &World, cx: i32, cy: i32) -> u32 {
    let (cw, ch) = (w.map.w / VCELL, w.map.h / VCELL);
    let mut s = 0;
    for y in (cy - 1).max(0)..=(cy + 1).min(ch - 1) {
        for x in (cx - 1).max(0)..=(cx + 1).min(cw - 1) {
            s += w.nature.dunes.vib[(y * cw + x) as usize] as u32;
        }
    }
    s
}

/// Maille de plus fort signal (au moins `min`) à moins de `r` mailles du point (sous-unités), dont le centre est
/// un passage permis : (centre en sous-unités, signal). À égalité, la première ligne par ligne.
fn loudest(w: &World, x: i32, y: i32, r: i32, min: u32) -> Option<(i32, i32, u32)> {
    let (cw, ch) = (w.map.w / VCELL, w.map.h / VCELL);
    let (cx, cy) = (x.div_euclid(TILE * VCELL), y.div_euclid(TILE * VCELL));
    let mut best: Option<(i32, i32, u32)> = None;
    for qy in (cy - r).max(0)..=(cy + r).min(ch - 1) {
        for qx in (cx - r).max(0)..=(cx + r).min(cw - 1) {
            let s = signal(w, qx, qy);
            if s < min || best.is_some_and(|b| b.2 >= s) {
                continue;
            }
            let (px, py) = (qx * VCELL * TILE + VCELL * TILE / 2, qy * VCELL * TILE + VCELL * TILE / 2);
            if passable(w, px, py) {
                best = Some((px, py, s));
            }
        }
    }
    best
}

// ---------- Déplacement sous le sable ----------

enum Step {
    Moved,
    Arrived,
    Blocked,
}

/// Le ver avance vers (tx, ty) d'au plus `speed` sous-unités, seulement sur le sable (glisse le long d'un bord).
fn step_to(w: &mut World, k: usize, tx: i32, ty: i32, speed: i32) -> Step {
    let (x, y) = (w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y);
    let d = isqrt(dist2(x, y, tx, ty) as u64) as i32;
    let (nx, ny) = if d <= speed { (tx, ty) } else { (x + ((tx - x) as i64 * speed as i64 / d as i64) as i32, y + ((ty - y) as i64 * speed as i64 / d as i64) as i32) };
    for (px, py) in [(nx, ny), (nx, y), (x, ny)] {
        if (px, py) != (x, y) && passable(w, px, py) {
            let m = &mut w.nature.dunes.worms[k];
            m.x = px;
            m.y = py;
            return if (px, py) == (tx, ty) { Step::Arrived } else { Step::Moved };
        }
    }
    if d == 0 {
        Step::Arrived
    } else {
        Step::Blocked
    }
}

/// Nouveau point de rôde : du sable permis à moins de ROAM_R cases du gîte (8 essais ; sinon le gîte).
fn roam_target(w: &mut World, k: usize) -> (i32, i32) {
    let (hx, hy) = (w.nature.dunes.worms[k].hx, w.nature.dunes.worms[k].hy);
    for _ in 0..8 {
        let tx = hx + w.rng.range(-ROAM_R, ROAM_R + 1);
        let ty = hy + w.rng.range(-ROAM_R, ROAM_R + 1);
        let (px, py) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
        if passable(w, px, py) {
            return (px, py);
        }
    }
    (hx * TILE + TILE / 2, hy * TILE + TILE / 2)
}

// ---------- Tick ----------

pub fn update(w: &mut World) {
    w.nature.dunes.gulp.clear();
    if w.nature.dunes.worms.is_empty() || owner(w).is_none() {
        return;
    }
    let hear = w.tick.is_multiple_of(VIB_PERIOD);
    if hear {
        sample(w);
    }
    for k in 0..w.nature.dunes.worms.len() {
        update_worm(w, k, hear);
    }
}

fn set_state(w: &mut World, k: usize, state: u8, len: u32) {
    let tick = w.tick;
    let m = &mut w.nature.dunes.worms[k];
    m.state = state;
    m.since = tick;
    m.until = tick + len;
}

fn rest(w: &mut World, k: usize, len: u32) {
    set_state(w, k, S_REST, len);
}

fn update_worm(w: &mut World, k: usize, hear: bool) {
    let tick = w.tick;
    let buried = matches!(w.nature.dunes.worms[k].state, S_PROWL | S_HUNT | S_WARN | S_REST | S_FLEE);
    if hear && buried {
        let m = &mut w.nature.dunes.worms[k];
        m.hp = (m.hp + REGEN).min(WORM_HP);
    }
    let m = w.nature.dunes.worms[k].clone();
    match m.state {
        S_PROWL => {
            // mission du désert : la colonne peut entrer avant la cinquième minute, les vers écoutent dès le début
            if (tick >= DORMANT_UNTIL || w.campaign.mission == 3) && hear {
                if let Some((px, py, _)) = loudest(w, m.x, m.y, HEAR_R, WAKE) {
                    set_state(w, k, S_HUNT, HUNT_MAX);
                    let m = &mut w.nature.dunes.worms[k];
                    m.tx = px;
                    m.ty = py;
                    return;
                }
            }
            if tick >= m.ambient && tick >= DORMANT_UNTIL {
                let next = tick + AMBIENT_MIN + w.rng.below(AMBIENT_MAX - AMBIENT_MIN);
                w.nature.dunes.worms[k].ambient = next;
                // remontée sans proie : là où il est, s'il le peut
                if strike_allowed(w, m.x, m.y) {
                    warn(w, k, m.x, m.y);
                    return;
                }
            }
            match step_to(w, k, m.tx, m.ty, PROWL_SPEED) {
                Step::Moved => {}
                Step::Arrived | Step::Blocked => {
                    let (tx, ty) = roam_target(w, k);
                    let m = &mut w.nature.dunes.worms[k];
                    m.tx = tx;
                    m.ty = ty;
                }
            }
        }
        S_HUNT => {
            if tick >= m.until {
                rest(w, k, ABORT_REST);
                return;
            }
            if hear {
                match loudest(w, m.tx, m.ty, 2, LOSE) {
                    Some((px, py, _)) => {
                        let m = &mut w.nature.dunes.worms[k];
                        m.tx = px;
                        m.ty = py;
                    }
                    None => {
                        // la piste s'est tue
                        set_state(w, k, S_PROWL, 0);
                        return;
                    }
                }
            }
            let m = w.nature.dunes.worms[k].clone();
            let close = dist2(m.x, m.y, m.tx, m.ty) <= ((VCELL * TILE) as i64).pow(2);
            if !close {
                if let Step::Blocked = step_to(w, k, m.tx, m.ty, HUNT_SPEED) {
                    rest(w, k, ABORT_REST);
                }
                return;
            }
            // proies immobiles : il guette dessous, sans prévenir, jusqu'à ce qu'elles bougent (ou que la piste se taise)
            if still_prey(w, m.x, m.y, PREY_R) {
                return;
            }
            // en avant de la colonne, sinon sur elle
            match aim(w, m.x, m.y) {
                Some(((ax, ay), _)) if strike_allowed(w, ax, ay) => warn(w, k, ax, ay),
                Some((_, (cx, cy))) if strike_allowed(w, cx, cy) => warn(w, k, cx, cy),
                _ => rest(w, k, ABORT_REST),
            }
        }
        S_WARN => {
            if tick >= m.until {
                // il ne sort que si le mouvement continue : des proies à portée d'écoute (PREY_R), toutes immobiles,
                // le retiennent ; sans proie (colonne loin, remontée d'elle-même), il sort
                if still_prey(w, m.x, m.y, PREY_R) {
                    calm(w, k);
                } else {
                    rise(w, k);
                }
            }
        }
        S_RISE | S_UP | S_DIVE => surfaced(w, k),
        S_REST => {
            if tick >= m.until {
                set_state(w, k, S_PROWL, 0);
                let (tx, ty) = roam_target(w, k);
                let m = &mut w.nature.dunes.worms[k];
                m.tx = tx;
                m.ty = ty;
            }
        }
        S_FLEE => {
            if tick >= m.until {
                rest(w, k, WOUNDED_REST);
                return;
            }
            if let Step::Blocked | Step::Arrived = step_to(w, k, m.tx, m.ty, HUNT_SPEED) {
                rest(w, k, WOUNDED_REST);
            }
        }
        S_DEAD => {
            if tick >= m.until {
                let ambient = tick + AMBIENT_MIN + w.rng.below(AMBIENT_MAX - AMBIENT_MIN);
                w.nature.dunes.worms[k] = new_worm(m.hx, m.hy, ambient);
            }
        }
        _ => set_state(w, k, S_PROWL, 0),
    }
}

/// Avance du tir (cases) au plus.
pub const LEAD_MAX: i32 = 16;

/// Point visé en arrivant : centre des proies à moins de PREY_R cases, pondéré par leur bruit (par leur masse si
/// toutes sont immobiles), et ce même centre avancé de leur pas moyen pendant le présage (au plus LEAD_MAX cases) :
/// là où elles seront à la frappe si elles gardent leur allure. None : aucune proie.
pub fn aim(w: &World, x: i32, y: i32) -> Option<((i32, i32), (i32, i32))> {
    let list = preys_near(w, x, y, PREY_R);
    if list.is_empty() {
        return None;
    }
    let loud = list.iter().any(|&s| noise(w, s) > 0);
    let (mut sx, mut sy, mut vx, mut vy, mut sw) = (0i64, 0i64, 0i64, 0i64, 0i64);
    for &s in &list {
        let wt = if loud { noise(w, s) as i64 } else { mass(w.units.kind[s]) };
        sx += w.units.x[s] as i64 * wt;
        sy += w.units.y[s] as i64 * wt;
        vx += (w.units.x[s] - w.units.px[s]) as i64 * wt;
        vy += (w.units.y[s] - w.units.py[s]) as i64 * wt;
        sw += wt;
    }
    if sw == 0 {
        return None;
    }
    let (cx, cy) = ((sx / sw) as i32, (sy / sw) as i32);
    let (mut lx, mut ly) = (vx * WARN_TICKS as i64 / sw, vy * WARN_TICKS as i64 / sw);
    let d = isqrt((lx * lx + ly * ly) as u64) as i64;
    let max = (LEAD_MAX * TILE) as i64;
    if d > max {
        lx = lx * max / d;
        ly = ly * max / d;
    }
    Some(((cx + lx as i32, cy + ly as i32), (cx, cy)))
}

/// Proies à moins de `r` cases du point, par identifiant croissant.
fn preys_near(w: &World, x: i32, y: i32, r: i32) -> Vec<usize> {
    let rr = ((r * TILE) as i64).pow(2);
    let mut out = Vec::new();
    w.grid.fine.query(x, y, r * TILE, |s| {
        if dist2(w.units.x[s], w.units.y[s], x, y) <= rr && prey(w, s) {
            out.push(s);
        }
    });
    out.sort_unstable();
    out.dedup();
    out
}

/// Masque des joueurs qui ont une proie à moins de `r` cases du point.
fn players_near(w: &World, x: i32, y: i32, r: i32) -> i32 {
    preys_near(w, x, y, r).iter().fold(0, |m, &s| m | 1 << (w.units.owner[s] as i32 & 31))
}

/// Présage : le point est fixé, le sable ondule ; les joueurs menacés sont alertés.
pub fn warn(w: &mut World, k: usize, x: i32, y: i32) {
    set_state(w, k, S_WARN, WARN_TICKS);
    let m = &mut w.nature.dunes.worms[k];
    m.x = x;
    m.y = y;
    m.tx = x;
    m.ty = y;
    let mask = players_near(w, x, y, ALERT_R);
    w.ev(EV_WORM, x, y, PH_WARN | STRIKE_R << 4 | (WARN_TICKS as i32) << 12, mask);
}

/// Des proies à moins de `r` cases du point, et aucune ne bouge (aucun bruit au dernier tick) ?
pub fn still_prey(w: &World, x: i32, y: i32, r: i32) -> bool {
    let list = preys_near(w, x, y, r);
    !list.is_empty() && list.iter().all(|&s| noise(w, s) == 0)
}

/// Le présage retombe : les proies se sont figées. Il reste dessous et guette (chasse sur place, LURK_TICKS au plus) :
/// qu'une proie bouge et il prévient de nouveau ; que la piste se taise et il repart rôder.
fn calm(w: &mut World, k: usize) {
    let (x, y) = (w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y);
    let mask = players_near(w, x, y, ALERT_R);
    w.ev(EV_WORM, x, y, PH_CALM | STRIKE_R << 4, mask);
    set_state(w, k, S_HUNT, LURK_TICKS);
    let m = &mut w.nature.dunes.worms[k];
    m.tx = x;
    m.ty = y;
}

/// Il crève le sable : le corps apparaît (unité de la faune) et la frappe a lieu.
fn rise(w: &mut World, k: usize) {
    let Some(o) = owner(w) else { return };
    let (x, y, hp) = (w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y, w.nature.dunes.worms[k].hp);
    let facing = w.rng.below(65536) as u16;
    let id = w.spawn_unit(U_DUNE_WORM, o, x, y);
    let s = slot_of(id);
    w.units.hp[s] = hp.max(1);
    w.units.facing[s] = facing;
    w.units.cold[s].pack = crate::essaim::W_RISING;
    w.units.cold[s].ready_tick = w.tick + RISE_TICKS;
    set_state(w, k, S_RISE, RISE_TICKS);
    let m = &mut w.nature.dunes.worms[k];
    m.body = id;
    m.hp0 = hp;
    let mask = players_near(w, x, y, STRIKE_R);
    w.ev(EV_WORM, x, y, PH_STRIKE | STRIKE_R << 4 | (RISE_TICKS as i32) << 12, mask);
    strike(w, o, x, y, true);
}

/// Frappe autour de (x, y) : la gueule avale ou mord, le reste du cercle encaisse (`first`) ; sinon coup de queue.
fn strike(w: &mut World, o: u8, x: i32, y: i32, first: bool) {
    let r = if first { STRIKE_R } else { THRASH_R };
    let maw = ((MAW_R * TILE) as i64).pow(2);
    let list = preys_near(w, x, y, r);
    let (shooter, weapon, from) = (w.shooter, w.hit_weapon, w.hit_from);
    w.shooter = NONE;
    w.hit_weapon = 255;
    w.hit_from = (x, y);
    for s in list {
        if !w.units.alive[s] || w.units.hp[s] <= 0 {
            continue;
        }
        let kind = w.units.kind[s];
        let def = udef(kind);
        let max = w.max_hp(s);
        let inner = dist2(w.units.x[s], w.units.y[s], x, y) <= maw;
        if first && inner && !def.commander && max <= SWALLOW_HP {
            // avalé : mort sans épave
            w.units.hp[s] = 0;
            w.dead_units.push(s as u32);
            w.nature.dunes.gulp.push(w.unit_id(s));
            let (uo, ux, uy) = (w.units.owner[s], w.units.x[s], w.units.y[s]);
            w.note_attacked(uo, o, ux, uy, false, false);
            w.players[o as usize].kills += 1;
            continue;
        }
        let mut dmg = if !first {
            THRASH_DMG
        } else if inner {
            MAW_DMG
        } else {
            RING_DMG
        };
        if def.commander {
            dmg = dmg.min(max * CMD_CAP / 100);
        }
        crate::combat::damage_unit(w, s, dmg, o);
    }
    w.shooter = shooter;
    w.hit_weapon = weapon;
    w.hit_from = from;
}

/// Unité avalée ce tick (elle meurt sans épave ni explosion).
pub fn swallowed(w: &World, s: usize) -> bool {
    !w.nature.dunes.gulp.is_empty() && w.nature.dunes.gulp.contains(&w.unit_id(s))
}

/// Ver dehors (remontée, sortie, plongée) : suit son corps.
fn surfaced(w: &mut World, k: usize) {
    let tick = w.tick;
    let m = w.nature.dunes.worms[k].clone();
    let Some(s) = w.unit(m.body) else {
        // corps détruit : le ver est mort
        die(w, k);
        return;
    };
    // immobile : rien ne le déplace
    w.units.x[s] = m.x;
    w.units.y[s] = m.y;
    w.units.px[s] = m.x;
    w.units.py[s] = m.y;
    w.nature.dunes.worms[k].hp = w.units.hp[s].max(1);
    let hp = w.units.hp[s];
    match m.state {
        S_RISE => {
            if tick >= m.until {
                w.units.cold[s].pack = 0;
                set_state(w, k, S_UP, SURFACE_TICKS);
            }
        }
        S_UP => {
            if m.hp0 - hp >= FLEE_DMG {
                // blessé : il replonge aussitôt et fuit
                dive(w, k, s, true);
                return;
            }
            let t = tick - m.since;
            if THRASH_AT.contains(&t) {
                if let Some(o) = owner(w) {
                    strike(w, o, m.x, m.y, false);
                }
            }
            if tick >= m.until {
                dive(w, k, s, false);
            }
        }
        _ => {
            if tick >= m.until {
                crate::transhumants::vanish(w, s);
                let m = &mut w.nature.dunes.worms[k];
                m.body = NONE;
                if m.tx == m.x && m.ty == m.y {
                    let len = REST_MIN + w.rng.below(REST_MAX - REST_MIN);
                    rest(w, k, len);
                } else {
                    set_state(w, k, S_FLEE, FLEE_TICKS);
                }
            }
        }
    }
}

/// Il plonge (DIVE_TICKS) ; blessé, il fuira ensuite à l'opposé de son point de frappe.
fn dive(w: &mut World, k: usize, s: usize, wounded: bool) {
    w.units.cold[s].pack = crate::essaim::W_DIVING;
    w.units.cold[s].ready_tick = w.tick + DIVE_TICKS;
    set_state(w, k, S_DIVE, DIVE_TICKS);
    let (x, y) = (w.nature.dunes.worms[k].x, w.nature.dunes.worms[k].y);
    let (tx, ty) = if wounded {
        // fuite : 60 cases à l'opposé des unités des joueurs à moins de 24 cases (au hasard s'il n'y en a pas)
        let a = match foes_center(w, x, y, 24) {
            Some((fx, fy)) if (fx, fy) != (x, y) => w.trig.atan2((y - fy) as i64, (x - fx) as i64),
            _ => w.rng.below(65536) as u16,
        };
        (x + (w.trig.cos(a) as i64 * 60 * TILE as i64 / 16384) as i32, y + (w.trig.sin(a) as i64 * 60 * TILE as i64 / 16384) as i32)
    } else {
        (x, y)
    };
    let m = &mut w.nature.dunes.worms[k];
    m.tx = tx;
    m.ty = ty;
    w.ev(EV_WORM, x, y, PH_DIVE | STRIKE_R << 4 | (DIVE_TICKS as i32) << 12, 0);
}

/// Centre des unités des joueurs (pas de la faune) à moins de `r` cases du point.
fn foes_center(w: &World, x: i32, y: i32, r: i32) -> Option<(i32, i32)> {
    let rr = ((r * TILE) as i64).pow(2);
    let (mut sx, mut sy, mut n) = (0i64, 0i64, 0i64);
    let mut list = Vec::new();
    w.grid.fine.query(x, y, r * TILE, |s| list.push(s));
    list.sort_unstable();
    list.dedup();
    for s in list {
        if w.units.alive[s] && w.team_of(w.units.owner[s]) != crate::nature::NATURE_TEAM && dist2(w.units.x[s], w.units.y[s], x, y) <= rr {
            sx += w.units.x[s] as i64;
            sy += w.units.y[s] as i64;
            n += 1;
        }
    }
    (n > 0).then(|| ((sx / n) as i32, (sy / n) as i32))
}

/// Corps détruit : son tueur gagne des fragments d'énergie ; un autre ver naîtra au gîte.
fn die(w: &mut World, k: usize) {
    let m = w.nature.dunes.worms[k].clone();
    let foe = m.foe as usize;
    if foe < w.players.len() && w.players[foe].team != crate::nature::NATURE_TEAM && w.players[foe].alive {
        w.players[foe].shards += BOUNTY;
    }
    // (mort : la durée tient la place des fragments gagnés, le masque celle du tueur)
    w.ev(EV_WORM, m.x, m.y, PH_DEATH | STRIKE_R << 4 | (BOUNTY as i32) << 12, if foe < 32 { 1 << foe } else { 0 });
    set_state(w, k, S_DEAD, RESPAWN);
    let m = &mut w.nature.dunes.worms[k];
    m.body = NONE;
    m.hp = 0;
}

/// Un joueur frappe un corps de ver (combat::damage_unit) : il est retenu comme son dernier agresseur.
pub fn on_hit(w: &mut World, victim: u32, attacker: u8) {
    if let Some(m) = w.nature.dunes.worms.iter_mut().find(|m| m.body == victim) {
        m.foe = attacker;
    }
}

/// Présages en cours, pour les bots : (x, y, rayon, ticks restants) en sous-unités et ticks.
pub fn warnings(w: &World) -> Vec<[i32; 4]> {
    w.nature.dunes.worms.iter().filter(|m| m.state == S_WARN).map(|m| [m.x, m.y, STRIKE_R * TILE, m.until.saturating_sub(w.tick) as i32]).collect()
}

/// Mot d'état des vers et des vibrations pour le hash.
pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    let d = &w.nature.dunes;
    if d.worms.is_empty() {
        return;
    }
    for m in &d.worms {
        h.add_i32(m.x);
        h.add_i32(m.y);
        h.add(m.state as u64 | (m.until as u64) << 8 | (m.body as u64) << 40);
        h.add_i32(m.hp);
    }
    let mut s = 0u64;
    for (i, &v) in d.vib.iter().enumerate() {
        s = s.wrapping_add((v as u64).wrapping_mul(i as u64 + 1));
    }
    h.add(s);
}
