//! Chimère de la Souche (voir docs/spec/races.md, « Chimère »).
//!
//! De trois à cinq organismes de combat vétérans (`FUSE_LVL`) se rejoignent (ordre `O_FUSE`, `Order::Fuse`) et se
//! fondent dans un grand cocon (`U_CHIMERA_COCOON`) ; la Chimère qui en sort hérite d'un trait par famille sacrifiée
//! (`family`), deux ou trois sacrifiés de la même famille le renforcent (niveaux 1 à 3). Ses points de vie et ses
//! dégâts viennent de la somme des sacrifiés ; elle garde leur vétérance moyenne.
//!
//! Tout est dans `World::chimeras` (sauvegardé, format 37), un enregistrement par fusion, dans l'ordre de création :
//! - rassemblement (`P_GATHER`) : les organismes (`mates`) marchent vers le point (x, y) avec l'ordre `Order::Fuse` ;
//!   un autre ordre, la mort ou le transport en retire un ; à moins de trois, la fusion est abandonnée. Quand tous
//!   sont arrivés (ou au bout de `GATHER_MAX` avec trois arrivés au moins), ils fusionnent (`merge`) ;
//! - cocon (`P_COCOON`) : l'organisme au sol le plus proche du point devient le cocon (même identifiant : la
//!   sélection le suit), les autres s'y dissolvent ; immobile, sans arme, il mûrit sur le terreau de son joueur et
//!   s'endort ailleurs ; tué, tout est perdu ;
//! - Chimère (`P_BORN`) : le cocon devient la Chimère, avec la même part de points de vie.
//!
//! Le cocon est une chrysalide pour le reste de la simulation (`metamorphose::is_chrysalis`) : il ne reçoit pas
//! d'ordres, ne boit pas, ne se charge pas et crève sans explosion ; sa maturation (ticks) est dans
//! `UnitCold::pack_fuel`, comme celle d'une chrysalide.

use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Organismes d'une fusion, au moins et au plus ; vétérance exigée de chacun.
pub const FUSE_MIN: usize = 3;
pub const FUSE_MAX: usize = 5;
pub const FUSE_LVL: u8 = 2;
/// Distance (sous-unités) au point de rassemblement en deçà de laquelle un organisme y attend les autres (plus son
/// propre rayon).
pub const GATHER_R: i32 = 4 * TILE;
/// Délai du rassemblement (ticks : 60 s) : passé, la fusion se fait avec ceux qui sont arrivés, trois au moins.
pub const GATHER_MAX: u32 = 1200;
/// Le rassemblement est regardé toutes les GATHER_PERIOD ticks.
pub const GATHER_PERIOD: u32 = 10;
/// Incubation (ticks) : 1 min 30, plus 30 s par sacrifié au-delà de trois (2 min 30 pour cinq).
pub const COCOON_BASE: u32 = 1800;
pub const COCOON_PER: u32 = 600;
/// Part minimale des points de vie (‰) du cocon et de la Chimère.
const MIN_HP: i64 = 250;

/// Points de vie de base : 5/4 de la somme des points de vie (de base) des sacrifiés, entre HP_MIN et HP_MAX.
pub const HP_PCT: i32 = 125;
pub const HP_MIN: i32 = 2000;
pub const HP_MAX: i32 = 32000;
/// Dégâts (%) : DMG_MIN plus DMG_SLOPE par DMG_REF points de vie sacrifiés, au plus DMG_MAX (100 % vers 20 000 :
/// cinq broyeurs).
pub const DMG_MIN: i32 = 40;
pub const DMG_SLOPE: i32 = 60;
pub const DMG_REF: i32 = 20000;
pub const DMG_MAX: i32 = 120;

/// Phases d'une fusion.
pub const P_GATHER: u8 = 0;
pub const P_COCOON: u8 = 1;
pub const P_BORN: u8 = 2;

/// Traits : un par famille d'organismes sacrifiée.
pub const TRAITS: usize = 8;
pub const T_ACID: usize = 0;
pub const T_ARMOR: usize = 1;
pub const T_SPINES: usize = 2;
pub const T_VINES: usize = 3;
pub const T_CLAWS: usize = 4;
pub const T_FANGS: usize = 5;
pub const T_BLOOD: usize = 6;
pub const T_GLANDS: usize = 7;
/// Clés des traits (pièces du modèle « si:t_clé#… », « si:t_clé2#… » au niveau 2 et plus) et leurs noms.
pub const TRAIT_KEYS: [&str; TRAITS] = ["acide", "cuirasse", "piquants", "vrilles", "griffes", "crocs", "sang", "glandes"];
pub const TRAIT_NAMES: [&str; TRAITS] = ["Poche d'acide", "Cuirasse", "Piquants", "Vrilles", "Griffes fouisseuses", "Crocs", "Sang explosif", "Glandes"];
pub const MAX_TRAIT_LVL: u8 = 3;

/// Effets par niveau (indice : niveau 0 à 3).
/// Dégâts (%) de l'arme d'un trait (poche d'acide, piquants, crocs).
pub const WEAPON_PCT: [i32; 4] = [100, 100, 130, 160];
/// Cuirasse : dégâts subis (%).
pub const ARMOR_PCT: [i32; 4] = [100, 80, 70, 60];
/// Crocs : vitesse (%).
pub const FANGS_SPEED: [i32; 4] = [100, 110, 120, 130];
/// Vrilles : immobilisation (ticks) de la cible mordue, au plus une fois toutes les VINE_PERIOD ticks ; au niveau 3,
/// toute une zone (VINE_AOE).
pub const VINE_TICKS: [u16; 4] = [0, 30, 45, 60];
pub const VINE_PERIOD: u32 = 60;
pub const VINE_AOE: i32 = 2 * TILE;
/// Griffes fouisseuses : multiplicateur du premier coup en surgissant.
pub const CLAW_SURGE: [i32; 4] = [3, 3, 4, 5];
/// Glandes : rayon de soin (cases).
pub const GLAND_R: [i32; 4] = [0, 5, 7, 9];
/// Sang explosif : dégâts de l'éclatement (base, plus les points de vie de base / BLOOD_DIV), % par niveau, rayon.
pub const BLOOD_DMG: i32 = 500;
pub const BLOOD_DIV: i32 = 25;
pub const BLOOD_PCT: [i32; 4] = [0, 100, 150, 200];
pub const BLOOD_R: [i32; 4] = [0, 3 * TILE, 7 * TILE / 2, 4 * TILE];

/// Raisons d'un refus (événement EV_FUSE_REFUSED).
pub const R_FEW: i32 = 1;
pub const R_MANY: i32 = 2;
pub const R_LEVEL: i32 = 3;
pub const R_TECH: i32 = 4;
pub const R_SOIL: i32 = 5;
/// Événements : fusion refusée [joueur, raison, organismes en cause, type du premier] ; fusion [x, y, phase | sacrifiés
/// << 4, joueur | orientation << 8] (phases E_…).
pub const EV_FUSE_REFUSED: i32 = 122;
pub const EV_CHIMERA: i32 = 123;
pub const E_COCOON: i32 = 0;
pub const E_BORN: i32 = 1;
pub const E_FAILED: i32 = 2;
/// Tampon de rendu : drapeau des entrées de la Chimère dans la liste des améliorations (troisième mot).
pub const VIEW_FLAG: u32 = 1 << 31;

/// Une fusion (voir le haut du fichier).
#[derive(Clone, Copy, Debug)]
pub struct Chimera {
    /// cocon ou Chimère (NONE pendant le rassemblement)
    pub id: u32,
    pub owner: u8,
    pub phase: u8,
    /// point de rassemblement (sous-unités)
    pub x: i32,
    pub y: i32,
    /// tick du début du rassemblement
    pub since: u32,
    /// rassemblement : les organismes (NONE : place vide)
    pub mates: [u32; FUSE_MAX],
    /// espèces fondues (NO_KIND : place vide)
    pub kinds: [u16; FUSE_MAX],
    /// niveau de chaque trait, deux bits par trait (trait t : bits 2t et 2t + 1)
    pub traits: u16,
    /// points de vie de base (avant vétérance et mutations)
    pub hp: i32,
    /// dégâts (%)
    pub dmg: u16,
    /// vrilles : tick à partir duquel elles peuvent de nouveau enlacer
    pub vine_at: u32,
}
impl Default for Chimera {
    fn default() -> Self {
        Chimera { id: NONE, owner: 0, phase: P_GATHER, x: 0, y: 0, since: 0, mates: [NONE; FUSE_MAX], kinds: [NO_KIND; FUSE_MAX], traits: 0, hp: 0, dmg: 100, vine_at: 0 }
    }
}
crate::ser_struct!(Chimera { id, owner, phase, x, y, since, mates, kinds, traits, hp, dmg, vine_at });

/// Famille d'un organisme : le trait qu'il donne à la Chimère (None : il ne fusionne pas — Reine, semeur, œufs,
/// chrysalides, murène, Chimère).
pub fn family(kind: u16) -> Option<usize> {
    Some(match kind {
        U_SPITTER | U_GREAT_SPITTER | U_MEMBRANE | U_RAY | U_POUNDER | U_MEDUSA => T_ACID,
        U_SHELL | U_CRUSHER | U_LEVIATHAN | U_BEHEMOTH => T_ARMOR,
        U_DART | U_HORNET | U_ICHNEUMON => T_SPINES,
        U_VINE | U_STRANGLER => T_VINES,
        U_BURROWER | U_WORM => T_CLAWS,
        U_GNAWER => T_FANGS,
        U_BURSTER => T_BLOOD,
        U_NURSE | U_MATRON | U_HIVE => T_GLANDS,
        _ => return None,
    })
}

#[inline]
pub fn trait_level(traits: u16, t: usize) -> u8 {
    ((traits >> (2 * t)) & 3) as u8
}

/// Traits (niveaux) d'une fusion de ces espèces.
pub fn traits_of_kinds(kinds: &[u16]) -> u16 {
    let mut lv = [0u8; TRAITS];
    for &k in kinds {
        if let Some(t) = family(k) {
            lv[t] = (lv[t] + 1).min(MAX_TRAIT_LVL);
        }
    }
    lv.iter().enumerate().fold(0u16, |a, (t, &l)| a | (l as u16) << (2 * t))
}

/// Points de vie de base et dégâts (%) d'une fusion de ces espèces.
pub fn power_of_kinds(kinds: &[u16]) -> (i32, u16) {
    let sum: i32 = kinds.iter().map(|&k| udef(k).hp).sum();
    let hp = (sum * HP_PCT / 100).clamp(HP_MIN, HP_MAX);
    let dmg = (DMG_MIN + (sum as i64 * DMG_SLOPE as i64 / DMG_REF as i64) as i32).clamp(DMG_MIN, DMG_MAX);
    (hp, dmg as u16)
}

/// Enregistrement du cocon ou de la Chimère `s` (aucun : vitrine des modèles, ou autre unité).
pub fn rec(w: &World, s: usize) -> Option<&Chimera> {
    let k = w.units.kind[s];
    if k != U_CHIMERA && k != U_CHIMERA_COCOON {
        return None;
    }
    let id = w.unit_id(s);
    w.chimeras.iter().find(|c| c.id == id && c.phase != P_GATHER)
}

/// Traits de la Chimère `s` (0 : aucun).
pub fn traits(w: &World, s: usize) -> u16 {
    rec(w, s).map_or(0, |c| c.traits)
}

/// Niveau du trait `t` de la Chimère `s` (0 : elle ne l'a pas ; toujours 0 pour une autre unité).
#[inline]
pub fn level(w: &World, s: usize, t: usize) -> u8 {
    if w.units.kind[s] != U_CHIMERA {
        return 0;
    }
    trait_level(traits(w, s), t)
}

/// Points de vie de base de la Chimère `s` (ceux de sa fusion ; sans fusion, ceux de sa définition).
pub fn base_hp(w: &World, s: usize) -> i32 {
    rec(w, s).map_or(udef(w.units.kind[s]).hp, |c| c.hp)
}

/// Nombre de sacrifiés d'une fusion.
pub fn count(c: &Chimera) -> usize {
    c.kinds.iter().filter(|&&k| k != NO_KIND).count()
}

// ---------- Armes et effets des traits ----------

/// Armes de la Chimère `s` : morsure (crocs : morsure rapide), puis poche d'acide et piquants s'ils sont là.
pub fn weapons(w: &World, s: usize, v: &mut [u8]) -> usize {
    let t = traits(w, s);
    let mut n = 0;
    v[n] = if trait_level(t, T_FANGS) > 0 { W_CHIM_FANGS } else { W_CHIM_BITE };
    n += 1;
    if trait_level(t, T_ACID) > 0 {
        v[n] = W_CHIM_ACID;
        n += 1;
    }
    if trait_level(t, T_SPINES) > 0 {
        v[n] = W_CHIM_SPINES;
        n += 1;
    }
    n
}

/// Dégâts (%) de l'arme `wi` de la Chimère `s` : ceux de sa fusion, renforcés par le niveau du trait qui donne l'arme.
pub fn weapon_pct(w: &World, s: usize, wi: usize) -> i32 {
    let Some(c) = rec(w, s) else { return 100 };
    let t = match wi as u8 {
        W_CHIM_FANGS => T_FANGS,
        W_CHIM_ACID => T_ACID,
        W_CHIM_SPINES => T_SPINES,
        _ => return c.dmg as i32,
    };
    c.dmg as i32 * WEAPON_PCT[trait_level(c.traits, t) as usize] / 100
}

/// Cuirasse : dégâts subis par la Chimère `s`.
pub fn armor(w: &World, s: usize, dmg: i32) -> i32 {
    dmg * ARMOR_PCT[level(w, s, T_ARMOR) as usize] / 100
}

/// Crocs : vitesse de la Chimère `s`.
pub fn speed(w: &World, s: usize, speed: i32) -> i32 {
    speed * FANGS_SPEED[level(w, s, T_FANGS) as usize] / 100
}

/// Griffes fouisseuses : multiplicateur du premier coup de la Chimère `s` qui surgit de terre.
pub fn surge(w: &World, s: usize) -> i32 {
    CLAW_SURGE[level(w, s, T_CLAWS) as usize]
}

/// La Chimère `s` garde ses distances (poche d'acide) au lieu d'aller au contact comme les autres mordeurs.
pub fn keeps_range(w: &World, s: usize) -> bool {
    level(w, s, T_ACID) > 0
}

/// Rayon de soin (cases) des glandes de la Chimère `s` (0 : aucune).
pub fn gland_reach(w: &World, s: usize) -> i32 {
    GLAND_R[level(w, s, T_GLANDS) as usize]
}

/// Capacités de chaque tick (appelée par `units::special`) : griffes fouisseuses, elle s'enterre à l'arrêt.
pub fn step(w: &mut World, s: usize) {
    if level(w, s, T_CLAWS) > 0 {
        crate::essaim::burrow_step(w, s);
    }
}

/// Vrilles : la Chimère `s` vient de mordre `t` ; elle l'enlace (au niveau 3, tout ce qui est au sol autour), au plus
/// une fois toutes les VINE_PERIOD ticks.
pub fn entangle(w: &mut World, s: usize, t: u32) {
    let l = level(w, s, T_VINES) as usize;
    if l == 0 {
        return;
    }
    let id = w.unit_id(s);
    let Some(k) = w.chimeras.iter().position(|c| c.id == id && c.phase == P_BORN) else { return };
    if w.tick < w.chimeras[k].vine_at {
        return;
    }
    let Some((tx, ty)) = crate::combat::target_point(w, t) else { return };
    w.chimeras[k].vine_at = w.tick + VINE_PERIOD;
    let team = w.team_of(w.units.owner[s]);
    let ticks = VINE_TICKS[l];
    let mut hit = Vec::new();
    if l >= MAX_TRAIT_LVL as usize {
        let units = &w.units;
        let r2 = (VINE_AOE as i64).pow(2);
        w.grid.fine.query(tx, ty, VINE_AOE + 320, |o| {
            if units.alive[o] && dist2(tx, ty, units.x[o], units.y[o]) <= r2 {
                hit.push(o);
            }
        });
    } else if let Some(u) = w.unit(t) {
        hit.push(u);
    }
    for o in hit {
        if w.team_of(w.units.owner[o]) != team && crate::combat::layer_mask(w, o) & M_LAND != 0 {
            w.units.cold[o].stun = w.units.cold[o].stun.max(ticks);
        }
    }
}

/// Mort d'un cocon ou d'une Chimère (appelée par `combat::kill_unit`, l'unité encore en place) : sang explosif, et la
/// fusion est oubliée (un cocon tué : tout est perdu).
pub fn on_death(w: &mut World, s: usize) {
    let kind = w.units.kind[s];
    if kind != U_CHIMERA && kind != U_CHIMERA_COCOON {
        return;
    }
    let id = w.unit_id(s);
    let Some(k) = w.chimeras.iter().position(|c| c.id == id && c.phase != P_GATHER) else { return };
    let c = w.chimeras.remove(k);
    let l = trait_level(c.traits, T_BLOOD) as usize;
    if kind != U_CHIMERA || l == 0 {
        return;
    }
    let (owner, x, y) = (w.units.owner[s], w.units.x[s], w.units.y[s]);
    let dmg = (BLOOD_DMG + c.hp / BLOOD_DIV) * BLOOD_PCT[l] / 100 * c.dmg as i32 / 100;
    let dmg = dmg * crate::souche::dmg_mult(w, owner, kind) / 100;
    let r = BLOOD_R[l];
    w.hit_weapon = W_BURST;
    crate::combat::area_damage(w, x, y, r, dmg, owner, M_LAND, false);
    w.hit_weapon = 255;
    w.ev(EV_EXPLOSION, x, y, r, boom(1, dmg));
    crate::essaim::spill(w, owner, x, y, r, 6 + 4 * l as i32, 160);
}

// ---------- Ordre et rassemblement ----------

/// Ordre « Fusionner » pour les organismes `units` du joueur `p` (déjà vérifiés comme siens) : ceux qui ont une
/// famille fusionnent s'ils sont de trois à cinq vétérans ; sinon un événement dit pourquoi.
pub fn order(w: &mut World, p: u8, units: &[usize]) {
    let mut list: Vec<usize> = units.iter().copied().filter(|&s| family(w.units.kind[s]).is_some()).collect();
    list.sort_unstable();
    list.dedup();
    let refuse = |w: &mut World, r: i32, n: usize, first: Option<&usize>| {
        let k = first.map_or(NO_KIND, |&s| w.units.kind[s]);
        w.ev(EV_FUSE_REFUSED, p as i32, r, n as i32, k as i32);
    };
    if !w.players.get(p as usize).is_some_and(|pl| pl.has_tech(T_S_CHIMERAS)) {
        refuse(w, R_TECH, list.len(), list.first());
        return;
    }
    let (vets, green): (Vec<usize>, Vec<usize>) = list.iter().partition(|&&s| w.units.cold[s].lvl >= FUSE_LVL && w.units.cold[s].carried_by == NONE);
    if vets.len() < FUSE_MIN {
        if list.len() >= FUSE_MIN {
            refuse(w, R_LEVEL, green.len(), green.first());
        } else {
            refuse(w, R_FEW, list.len(), list.first());
        }
        return;
    }
    if vets.len() > FUSE_MAX {
        refuse(w, R_MANY, vets.len(), vets.first());
        return;
    }
    // point de rassemblement : l'organisme au sol le plus proche de leur barycentre (il est sur une case où l'on marche)
    let n = vets.len() as i64;
    let bx = (vets.iter().map(|&s| w.units.x[s] as i64).sum::<i64>() / n) as i32;
    let by = (vets.iter().map(|&s| w.units.y[s] as i64).sum::<i64>() / n) as i32;
    let anchor = vets.iter().copied().filter(|&s| crate::units::layer_of(&w.units, s) != Layer::Air).min_by_key(|&s| (dist2(bx, by, w.units.x[s], w.units.y[s]), s));
    let Some(a) = anchor.filter(|&a| crate::metamorphose::soil(w, a) != 0) else {
        refuse(w, R_SOIL, vets.len(), vets.first());
        return;
    };
    let (x, y) = (w.units.x[a], w.units.y[a]);
    let mut c = Chimera { owner: p, x, y, since: w.tick, ..Default::default() };
    for (i, &s) in vets.iter().enumerate() {
        c.mates[i] = w.unit_id(s);
        crate::units::clear_orders(w, s);
        w.units.cold[s].orders.push(Order::Fuse { x, y });
    }
    w.chimeras.push(c);
}

/// Les fusions, toutes les GATHER_PERIOD ticks (appelée par `World::step`) : rassemblements, et oubli de celles
/// dont le cocon ou la Chimère n'est plus.
pub fn update(w: &mut World) {
    if w.chimeras.is_empty() || !w.tick.is_multiple_of(GATHER_PERIOD) {
        return;
    }
    let mut k = 0;
    while k < w.chimeras.len() {
        let c = w.chimeras[k];
        let keep = match c.phase {
            P_GATHER => gather(w, k),
            p => {
                let want = if p == P_COCOON { U_CHIMERA_COCOON } else { U_CHIMERA };
                w.unit(c.id).is_some_and(|s| w.units.kind[s] == want && w.units.owner[s] == c.owner)
            }
        };
        if keep {
            k += 1;
        } else {
            w.chimeras.remove(k);
        }
    }
}

/// L'organisme `s` est-il encore dans le rassemblement `c` ?
fn mate_ok(w: &World, s: usize, c: &Chimera) -> bool {
    w.units.owner[s] == c.owner && w.units.cold[s].carried_by == NONE && matches!(w.units.cold[s].orders.first(), Some(&Order::Fuse { x, y }) if x == c.x && y == c.y)
}

/// Arrivé au point de rassemblement ?
fn arrived(w: &World, s: usize, c: &Chimera) -> bool {
    let r = (GATHER_R + udef(w.units.kind[s]).radius) as i64;
    dist2(w.units.x[s], w.units.y[s], c.x, c.y) <= r * r
}

/// Un rassemblement : renvoie faux s'il est abandonné (l'enregistrement est retiré).
fn gather(w: &mut World, k: usize) -> bool {
    let c = w.chimeras[k];
    let live: Vec<usize> = c.mates.iter().filter_map(|&id| w.unit(id)).filter(|&s| mate_ok(w, s, &c)).collect();
    let here: Vec<usize> = live.iter().copied().filter(|&s| arrived(w, s, &c)).collect();
    let late = w.tick.wrapping_sub(c.since) >= GATHER_MAX;
    if here.len() >= FUSE_MIN && (here.len() == live.len() || late) {
        // les retardataires sont libérés
        for &s in live.iter().filter(|s| !here.contains(s)) {
            crate::units::clear_orders(w, s);
        }
        merge(w, k, &here);
        return true;
    }
    if live.len() < FUSE_MIN || late {
        for &s in &live {
            crate::units::clear_orders(w, s);
        }
        w.ev(EV_CHIMERA, c.x, c.y, E_FAILED | (live.len() as i32) << 4, c.owner as i32);
        return false;
    }
    let mut mates = [NONE; FUSE_MAX];
    for (i, &s) in live.iter().enumerate() {
        mates[i] = w.unit_id(s);
    }
    w.chimeras[k].mates = mates;
    true
}

/// Part des points de vie (‰) de l'unité `s`.
fn share_of(w: &World, s: usize) -> i64 {
    w.units.hp[s].max(0) as i64 * 1000 / w.max_hp(s).max(1) as i64
}

/// La fusion `k` se fait : l'organisme au sol le plus proche du point devient le cocon, les autres s'y dissolvent.
fn merge(w: &mut World, k: usize, here: &[usize]) {
    let c = w.chimeras[k];
    let owner = c.owner;
    let mut kinds = [NO_KIND; FUSE_MAX];
    for (i, &s) in here.iter().enumerate() {
        kinds[i] = w.units.kind[s];
    }
    let (hp, dmg) = power_of_kinds(&kinds[..here.len()]);
    let traits = traits_of_kinds(&kinds[..here.len()]);
    let n = here.len() as i64;
    let share = here.iter().map(|&s| share_of(w, s)).sum::<i64>() / n;
    let lvl = (here.iter().map(|&s| w.units.cold[s].lvl as u32).sum::<u32>() / n as u32) as u8;
    let host = here.iter().copied().filter(|&s| crate::units::layer_of(&w.units, s) != Layer::Air).min_by_key(|&s| (dist2(c.x, c.y, w.units.x[s], w.units.y[s]), s));
    for &s in here {
        if Some(s) == host {
            continue;
        }
        // il se dissout dans le cocon : ni mort, ni perte, ni cadavre
        let (x, y, kind) = (w.units.x[s], w.units.y[s], w.units.kind[s]);
        crate::units::clear_orders(w, s);
        w.units.alive[s] = false;
        w.units.free.push(s as u32);
        let pl = &mut w.players[owner as usize];
        pl.unit_count = pl.unit_count.saturating_sub(1);
        w.ev(crate::souche::EV_SACRIFICE, x, y, kind as i32, owner as i32);
    }
    let s = match host {
        Some(s) => s,
        None => {
            // que des volants : le cocon pousse au sol, sous le point
            let (fx, fy) = crate::buildings::free_spot_near(w, c.x, c.y, crate::units::pass_mask(Layer::Land));
            slot_of(w.spawn_unit(U_CHIMERA_COCOON, owner, fx, fy))
        }
    };
    crate::units::clear_orders(w, s);
    w.units.kind[s] = U_CHIMERA_COCOON;
    let cc = &mut w.units.cold[s];
    cc.lvl = lvl;
    cc.children = 0;
    cc.pack_fuel = 0;
    cc.wtarget = [NONE; 2];
    cc.cooldown = [0; 2];
    cc.reload.clear();
    cc.salvo_left = [0; 2];
    cc.stun = 0;
    cc.deployed = false;
    cc.turret = 0;
    cc.flags = 0;
    let max = w.max_hp(s) as i64;
    w.units.hp[s] = (max * share.clamp(MIN_HP, 1000) / 1000).max(1) as i32;
    let id = w.unit_id(s);
    let r = &mut w.chimeras[k];
    r.id = id;
    r.phase = P_COCOON;
    r.mates = [NONE; FUSE_MAX];
    r.kinds = kinds;
    r.traits = traits;
    r.hp = hp;
    r.dmg = dmg;
    let (x, y, facing) = (w.units.x[s], w.units.y[s], w.units.facing[s]);
    w.ev(EV_CHIMERA, x, y, E_COCOON | (here.len() as i32) << 4, owner as i32 | (facing as i32) << 8);
}

// ---------- Cocon ----------

/// Durée de l'incubation d'une fusion de `n` organismes pour le joueur `owner` (Mue rapide : deux fois plus courte).
pub fn duration(w: &World, owner: u8, n: usize) -> u32 {
    let d = COCOON_BASE + COCOON_PER * n.saturating_sub(FUSE_MIN) as u32;
    if w.players.get(owner as usize).is_some_and(|p| p.has_tech(T_S_QUICK_MOLT)) {
        d / 2
    } else {
        d
    }
}

/// Maturation (ticks) et durée du cocon `s` (aucune : cocon sans fusion, vitrine des modèles).
fn progress(w: &World, s: usize) -> Option<(u32, u32)> {
    let c = rec(w, s)?;
    let total = duration(w, c.owner, count(c));
    Some((w.units.cold[s].pack_fuel.clamp(0, total as i32) as u32, total))
}

/// Un tick du cocon `s` (appelé par `metamorphose::tick`) : sur son terreau, il mûrit ; ailleurs, il dort.
pub fn tick_cocoon(w: &mut World, s: usize) {
    let Some((p, total)) = progress(w, s) else { return };
    if crate::metamorphose::soil(w, s) == 0 {
        return;
    }
    w.units.cold[s].pack_fuel = (p + 1) as i32;
    if p + 1 >= total {
        emerge(w, s);
    }
}

/// Le cocon `s` s'ouvre : la Chimère en sort, sur place, avec la même part de points de vie et la vétérance moyenne
/// des sacrifiés.
fn emerge(w: &mut World, s: usize) {
    let share = share_of(w, s);
    let id = w.unit_id(s);
    let Some(k) = w.chimeras.iter().position(|c| c.id == id && c.phase == P_COCOON) else { return };
    w.chimeras[k].phase = P_BORN;
    let n = count(&w.chimeras[k]);
    w.units.kind[s] = U_CHIMERA;
    let max = w.max_hp(s) as i64;
    w.units.hp[s] = (max * share.clamp(MIN_HP, 1000) / 1000).max(1) as i32;
    let own = base_hp(w, s).max(1) as u32;
    let c = &mut w.units.cold[s];
    c.pack_fuel = 0;
    c.stuck = 0;
    // (expérience au seuil de sa vétérance, à sa propre mesure : voir combat::credit_kill)
    c.xp = c.lvl as u32 * 2 * own;
    let (x, y, facing, owner) = (w.units.x[s], w.units.y[s], w.units.facing[s], w.units.owner[s]);
    w.ev(EV_CHIMERA, x, y, E_BORN | (n as i32) << 4, owner as i32 | (facing as i32) << 8);
}

/// Tampon de rendu : maturation du cocon (‰), avec `metamorphose::STILL_BIT` s'il dort.
pub fn view(w: &World, s: usize) -> u32 {
    let Some((p, total)) = progress(w, s) else { return crate::metamorphose::STILL_BIT };
    let still = crate::metamorphose::soil(w, s) == 0;
    (p as u64 * 1000 / total.max(1) as u64) as u32 | if still { crate::metamorphose::STILL_BIT } else { 0 }
}

/// Tampon de rendu : mots d'une Chimère ou d'un cocon dans la liste des améliorations (référence, traits | sacrifiés
/// << 16, VIEW_FLAG).
pub fn view_words(w: &World, out: &mut Vec<i32>) -> i32 {
    let mut n = 0;
    for c in &w.chimeras {
        if c.phase == P_GATHER {
            continue;
        }
        if let Some(s) = w.unit(c.id) {
            if w.units.cold[s].carried_by == NONE {
                out.extend_from_slice(&[c.id as i32, c.traits as i32 | (count(c) as i32) << 16, VIEW_FLAG as i32]);
                n += 1;
            }
        }
    }
    n
}

/// Fiche d'une unité (JSON) : pour un cocon ou une Chimère, {traits (niveaux), from (espèces fondues), hp (de base),
/// dmg (%), et pour un cocon left, total, sleep} ; pour un organisme en route vers une fusion, {gather: organismes du
/// rassemblement} ; null sinon.
pub fn info(w: &World, s: usize) -> String {
    if let Some(c) = rec(w, s) {
        let lv: Vec<String> = (0..TRAITS).map(|t| trait_level(c.traits, t).to_string()).collect();
        let from: Vec<String> = c.kinds.iter().filter(|&&k| k != NO_KIND).map(|k| k.to_string()).collect();
        let mut j = format!("{{\"traits\":[{}],\"from\":[{}],\"hp\":{},\"dmg\":{}", lv.join(","), from.join(","), c.hp, c.dmg);
        if let Some((p, total)) = progress(w, s).filter(|_| w.units.kind[s] == U_CHIMERA_COCOON) {
            j.push_str(&format!(",\"left\":{},\"total\":{},\"sleep\":{}", total - p, total, crate::metamorphose::soil(w, s) == 0));
        }
        j.push('}');
        return j;
    }
    if let Some(&Order::Fuse { x, y }) = w.units.cold[s].orders.first() {
        if let Some(c) = w.chimeras.iter().find(|c| c.phase == P_GATHER && c.x == x && c.y == y && c.owner == w.units.owner[s]) {
            return format!("{{\"gather\":{}}}", c.mates.iter().filter(|&&m| m != NONE).count());
        }
    }
    "null".into()
}

/// Démo et vitrine : une Chimère toute faite (ou son cocon, mûr à `done` %) des espèces `kinds`, au point (x, y).
pub fn spawn_demo(w: &mut World, owner: u8, kinds: &[u16], x: i32, y: i32, done: Option<u32>) -> u32 {
    let n = kinds.len().min(FUSE_MAX);
    let id = w.spawn_unit(if done.is_some() { U_CHIMERA_COCOON } else { U_CHIMERA }, owner, x, y);
    let mut c = Chimera { id, owner, phase: if done.is_some() { P_COCOON } else { P_BORN }, x, y, since: w.tick, ..Default::default() };
    c.kinds[..n].copy_from_slice(&kinds[..n]);
    c.traits = traits_of_kinds(&kinds[..n]);
    (c.hp, c.dmg) = power_of_kinds(&kinds[..n]);
    w.chimeras.push(c);
    let s = slot_of(id);
    w.units.cold[s].lvl = FUSE_LVL;
    if let Some(p) = done {
        w.units.cold[s].pack_fuel = (duration(w, owner, n) * p / 100) as i32;
    }
    w.units.hp[s] = w.max_hp(s);
    id
}

/// Données pour le client (`data_json`).
pub fn data_json() -> String {
    let traits: Vec<String> = (0..TRAITS)
        .map(|t| {
            let wi = match t {
                T_ACID => W_CHIM_ACID as i32,
                T_SPINES => W_CHIM_SPINES as i32,
                T_FANGS => W_CHIM_FANGS as i32,
                _ => -1,
            };
            format!("{{\"key\":\"{}\",\"name\":\"{}\",\"weapon\":{}}}", TRAIT_KEYS[t], TRAIT_NAMES[t], wi)
        })
        .collect();
    let fams: Vec<String> = (0..UNITS.len() as u16).filter_map(|k| family(k).map(|t| format!("[{},{}]", k, t))).collect();
    format!(
        "{{\"min\":{},\"max\":{},\"lvl\":{},\"base\":{},\"per\":{},\"hpPct\":{},\"hpMin\":{},\"hpMax\":{},\"dmgMin\":{},\"dmgSlope\":{},\"dmgRef\":{},\"dmgMax\":{},\"traits\":[{}],\"families\":[{}],\"cocoon\":{},\"chimera\":{}}}",
        FUSE_MIN, FUSE_MAX, FUSE_LVL, COCOON_BASE, COCOON_PER, HP_PCT, HP_MIN, HP_MAX, DMG_MIN, DMG_SLOPE, DMG_REF, DMG_MAX, traits.join(","), fams.join(","), U_CHIMERA_COCOON, U_CHIMERA
    )
}
