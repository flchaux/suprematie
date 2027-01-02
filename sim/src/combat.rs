//! Combat : recherche de cibles par grille spatiale, tirs, projectiles, dégâts, boucliers,
//! destructions, élimination des joueurs et vision.

use crate::buildings;
use crate::data::*;
use crate::fixed::{dist, dist2, TILE};
use crate::world::*;

pub const GROUND_TARGET: u32 = 0x8000_0000;
/// Projectile spécial : rayon prolongé (laser, souffle de feu) qui suit sa source et sa cible.
pub const SPECIAL_BEAM: u8 = 3;

#[inline]
pub(crate) fn layer_mask(w: &World, s: usize) -> u8 {
    let d = udef(w.units.kind[s]);
    match crate::units::layer_of(&w.units, s) {
        Layer::Land => M_LAND,
        Layer::Hover => {
            let (x, y) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
            // (Cité des Anciens immergée : sous-marine)
            if d.race == RACE_LEGAT && crate::legataires::pouvoirs::submerged(w, s) {
                M_SUB
            } else if w.map.inside(x, y) && w.map.is_water(x, y) {
                M_NAVAL
            } else {
                M_LAND
            }
        }
        Layer::Naval => M_NAVAL,
        Layer::Sub => M_SUB,
        Layer::Air => M_AIR,
    }
}

/// Couche (masque `M_…`) d'un bâtiment : à terre ou sur l'eau.
#[inline]
fn building_mask(bb: &Building) -> u8 {
    if bb.def().water { M_NAVAL } else { M_LAND }
}

/// Couches (masque `M_…`) où se trouve la cible `t` d'un ordre d'attaque : celle de l'unité ou du bâtiment ; le sol et
/// l'eau pour un tir au sol (NONE).
pub(crate) fn target_mask(w: &World, t: u32) -> u8 {
    if let Some(u) = w.unit(t) {
        return layer_mask(w, u);
    }
    w.building(t).map_or(M_SURF, |b| building_mask(&w.buildings[b]))
}

/// Tir qui passe au-dessus des boucliers : arme antiaérienne seule, ou cible en vol (un bouclier
/// protège ce qui est au sol et sur l'eau, pas le ciel). Sauf une cible en vol sous une bulle de son équipe portée
/// en l'air (Cité en vol, bouclier mobile en vol : la bulle les suit, `airborne_shield`) : cette bulle l'arrête.
pub(crate) fn passes_over_shields(w: &World, t: u32, wd: &WeaponDef) -> bool {
    let air = w.unit(t).filter(|&s| crate::units::layer_of(&w.units, s) == Layer::Air);
    if let Some(s) = air {
        let team = w.team_of(w.units.owner[s]);
        let (x, y) = (w.units.x[s], w.units.y[s]);
        let covered = w.shields.iter().any(|&(sx, sy, r, st, rf)| st == team && airborne_shield(w, rf) && dist2(x, y, sx, sy) <= (r as i64) * (r as i64));
        return !covered;
    }
    wd.mask == M_AIR
}

/// La bulle émise par `rf` est-elle portée en l'air (son unité vole) ?
pub fn airborne_shield(w: &World, rf: u32) -> bool {
    w.unit(rf).is_some_and(|u| crate::units::layer_of(&w.units, u) == Layer::Air)
}

/// Tir venu du ciel (avion, bombe) : il heurte un bouclier même s'il part d'au-dessus de la bulle.
pub(crate) fn from_air(w: &World, src: u32, wd: &WeaponDef) -> bool {
    wd.proj == Proj::Bomb || w.unit(src).is_some_and(|s| crate::units::layer_of(&w.units, s) == Layer::Air)
}

/// Tir direct (balle, plasma, trait, rail, rayon instantané) : un mur ennemi sur sa trajectoire l'arrête.
/// Obus, missiles, bombes et torpilles passent par-dessus ; rien n'arrête un tir depuis ou vers le ciel.
fn wall_blocks(w: &World, src: u32, t: u32, wd: &WeaponDef) -> bool {
    direct_fire(wd)
        && wd.mask != M_AIR
        && !w.unit(src).is_some_and(|s| crate::units::layer_of(&w.units, s) == Layer::Air)
        && !w.unit(t).is_some_and(|s| crate::units::layer_of(&w.units, s) == Layer::Air)
}

/// Arme à tir direct (balle, plasma, ions, trait, rail, rayon instantané) : celles qu'un mur arrête.
#[inline]
fn direct_fire(wd: &WeaponDef) -> bool {
    matches!(wd.proj, Proj::Bullet | Proj::Plasma | Proj::Ion | Proj::Laser | Proj::TwinLaser | Proj::Blaster | Proj::Rail | Proj::Beam) && wd.sustain == 0
}

/// Mur ou portail réactif touché par un tir direct (`dmg` : dégâts subis) : REFLECT_PCT % reviennent à l'unité
/// ennemie qui a tiré (`owner` : joueur du mur). Obus, missiles, bombes, rayons prolongés et morsures : rien.
fn reflect(w: &mut World, dmg: i32, owner: u8) {
    if dmg * REFLECT_PCT < 100 || !WEAPONS.get(w.hit_weapon as usize).is_some_and(direct_fire) {
        return;
    }
    let Some(k) = w.unit(w.shooter) else { return };
    if w.team_of(w.units.owner[k]) == w.team_of(owner) {
        return;
    }
    let (shooter, weapon) = (w.shooter, w.hit_weapon);
    w.shooter = NONE;
    w.hit_weapon = 255;
    damage_unit(w, k, dmg * REFLECT_PCT / 100, owner);
    w.shooter = shooter;
    w.hit_weapon = weapon;
}

/// Premier mur terminé d'une autre équipe que `team` sur le segment (x0, y0) -> (x1, y1), par pas d'une
/// demi-case, hors case de départ.
fn wall_between(w: &World, team: u8, x0: i32, y0: i32, x1: i32, y1: i32) -> Option<usize> {
    let steps = (dist(x0, y0, x1, y1) / (TILE / 2)).max(1) as i64;
    let start = (x0 / TILE, y0 / TILE);
    let mut last = start;
    for k in 1..=steps {
        let x = (x0 as i64 + (x1 - x0) as i64 * k / steps) as i32;
        let y = (y0 as i64 + (y1 - y0) as i64 * k / steps) as i32;
        let tile = (x / TILE, y / TILE);
        if tile == last || !w.map.inside(tile.0, tile.1) {
            continue;
        }
        last = tile;
        let o = w.map.occ[w.map.idx(tile.0, tile.1)];
        if o == 0 {
            continue;
        }
        let b = (o - 1) as usize;
        let bb = &w.buildings[b];
        if bb.alive && bb.complete() && bb.def().class == BClass::Wall && w.team_of(bb.owner) != team {
            return Some(b);
        }
    }
    None
}

/// Équipe qui voit tout : sans grille de vision (la faune), ou partie sans brouillard de guerre.
#[inline]
fn omniscient(w: &World, team: u8) -> bool {
    !w.fog || team as usize >= w.vis.len()
}

#[inline]
fn visible(w: &World, team: u8, x: i32, y: i32, sub: bool) -> bool {
    if omniscient(w, team) {
        return true;
    }
    let vw = w.vis_w;
    let cx = (x / (4 * TILE)).clamp(0, vw - 1);
    let cy = (y / (4 * TILE)).clamp(0, vw - 1);
    let v = w.vis[team as usize][(cy * vw + cx) as usize];
    if sub {
        v & 4 != 0
    } else {
        v & 3 != 0
    }
}

/// Bits de la grille de vision (par équipe, cases de 4 × 4) : 1 vue, 2 radar, 4 détection (sonar, sonde
/// déployée), 8 exploré, 16 détection rapprochée (à quelques cases d'une unité ou d'un bâtiment),
/// 32 bulle de brouillage de cette équipe.
pub const VIS_NEAR: u8 = 16;
pub const VIS_JAM: u8 = 32;
/// Case d'une partie sans brouillard : vue, radar, détection, explorée et détection rapprochée.
pub const VIS_ALL: u8 = 1 | 2 | 4 | 8 | VIS_NEAR;

#[inline]
fn vis_at(w: &World, team: usize, x: i32, y: i32) -> u8 {
    let vw = w.vis_w;
    let cx = (x / (4 * TILE)).clamp(0, vw - 1);
    let cy = (y / (4 * TILE)).clamp(0, vw - 1);
    w.vis.get(team).map(|v| v[(cy * vw + cx) as usize]).unwrap_or(0)
}

/// Commando furtif camouflé (il n'a pas tiré depuis quelques secondes), fouisseur de la Souche enterré, unité des
/// Transhumants à l'arrêt sous son filet, mine enfouie, ou toute unité dans un nuage de fumigènes.
#[inline]
pub fn cloaked(w: &World, s: usize) -> bool {
    (w.units.kind[s] == U_COMMANDO && w.units.cold[s].reveal == 0) || crate::legataires::camouflaged(w, s) || crate::legataires::pouvoirs::veiled(w, s) || crate::legataires::pouvoirs::slab_veiled(w, s) || crate::essaim::buried(w, s) || crate::ameliorations::hidden(w, s) || crate::mine::armed(w, s) || crate::guerilla::in_smoke(w, s)
}

/// Bâtiment d'une autre équipe dont la case du centre n'est pas vue par l'équipe `team` (bit 1 de la vision) : son
/// client n'en montre que le souvenir, en fantôme (même règle que `seen(cx, cz, 1)` côté client).
#[inline]
pub fn building_unseen(w: &World, team: u8, b: usize) -> bool {
    let bb = &w.buildings[b];
    if w.team_of(bb.owner) == team || omniscient(w, team) {
        return false;
    }
    let (cx, cy) = bb.center();
    vis_at(w, team as usize, cx, cy) & 1 == 0
}

/// Bâtiment caché à l'équipe `team` : balise sismique ennemie (enfouie) qu'aucune vraie détection de l'équipe ne
/// couvre (bit 4 de la vision, comme une mine enfouie).
#[inline]
pub fn building_hidden(w: &World, team: u8, b: usize) -> bool {
    let bb = &w.buildings[b];
    if w.team_of(bb.owner) == team || omniscient(w, team) {
        return false;
    }
    let (cx, cy) = bb.center();
    // hangars d'une Cité des Anciens sous son voile : comme la Cité, vus de près ou par une détection
    if bb.kind == B_CITE_DOCK {
        return crate::legataires::cite_of_dock(w, b).is_some_and(|s| crate::legataires::pouvoirs::veiled(w, s)) && vis_at(w, team as usize, cx, cy) & (4 | VIS_NEAR) == 0;
    }
    if bb.kind != B_T_BEACON {
        return false;
    }
    vis_at(w, team as usize, cx, cy) & 4 == 0
}

/// Unité absente des radars ennemis : bombardier furtif, ou unité dans une bulle de brouillage alliée.
#[inline]
pub fn radar_stealth(w: &World, s: usize) -> bool {
    if w.units.kind[s] == U_STEALTH_BOMBER {
        return true;
    }
    let team = w.players[w.units.owner[s] as usize].team as usize;
    vis_at(w, team, w.units.x[s], w.units.y[s]) & VIS_JAM != 0
}

/// L'équipe `team` voit-elle l'unité `s` (vue, radar, détection selon sa furtivité) ?
pub fn unit_seen(w: &World, team: u8, s: usize) -> bool {
    if omniscient(w, team) {
        return true;
    }
    let (x, y) = (w.units.x[s], w.units.y[s]);
    if layer_mask(w, s) == M_SUB {
        return visible(w, team, x, y, true);
    }
    let v = vis_at(w, team as usize, x, y);
    if crate::mine::armed(w, s) {
        // mine enfouie : seule une vraie détection la voit (sonde déployée, sonar), pas la détection rapprochée
        v & 4 != 0
    } else if cloaked(w, s) {
        v & (4 | VIS_NEAR) != 0
    } else if radar_stealth(w, s) {
        v & 1 != 0
    } else {
        v & 3 != 0
    }
}

/// Cible au sol (unité, bâtiment, tir au sol) à `d2` (carré de la distance de centre à centre, en sous-unités) en
/// deçà de la portée minimale de l'arme : l'obus ou le missile, tiré en cloche, ne peut pas retomber si près.
#[inline]
pub fn too_close(wd: &WeaponDef, d2: i64) -> bool {
    wd.min_range > 0 && d2 < ((wd.min_range * TILE) as i64).pow(2)
}

/// Une unité ennemie est-elle une cible valide pour cette arme, à `range` cases (sa portée, ou plus loin pour une
/// unité au corps-à-corps qui va au contact : voir morsure.rs) ?
fn unit_target_ok(w: &World, team: u8, wi: usize, t: usize, x: i32, y: i32, range: i32) -> bool {
    if !w.units.alive[t] || w.units.hp[t] <= 0 {
        return false;
    }
    // portée et équipe d'abord : la grille grossière (`find_target_within`) propose surtout des unités trop loin ou
    // alliées, et ces tests ne lisent que les colonnes chaudes (position, sorte, propriétaire) ; les suivants lisent
    // `cold`, hors du cache (tous les tests de cette fonction sont des refus : leur ordre ne change pas le résultat)
    let (tx, ty) = (w.units.x[t], w.units.y[t]);
    let r = range * TILE + crate::ameliorations::radius(&w.units, t);
    let d2 = dist2(x, y, tx, ty);
    if d2 > (r as i64) * (r as i64) {
        return false;
    }
    // (alliés ensuite : dans une mêlée, la plupart des unités à portée en sont)
    if w.team_of(w.units.owner[t]) == team {
        return false;
    }
    if w.units.cold[t].carried_by != NONE {
        return false;
    }
    // bête calmée par une Reine de notre équipe (nid qu'elle apprivoise) : on l'épargne
    let calm = w.units.cold[t].calm;
    if calm != 0 && w.team_of(calm - 1) == team {
        return false;
    }
    // rayon du tripode : ni commandant, ni unité cachée (invasion.rs)
    if wi == W_TRIPOD as usize && !crate::invasion::prey(w, t) {
        return false;
    }
    // filaments de la méduse céleste : une petite unité seulement (essaim.rs)
    if wi == W_MEDUSA as usize && !crate::essaim::small_prey(w, t) {
        return false;
    }
    // onde du disrupteur des Anciens : un réplicateur seulement (legataires/disrupteur.rs)
    if wi == W_L_DISRUPT as usize && !crate::legataires::disrupteur::prey_unit(w.units.kind[t]) {
        return false;
    }
    let wd = &WEAPONS[wi];
    let lm = layer_mask(w, t);
    if wd.mask & lm == 0 {
        return false;
    }
    if lm != M_AIR && too_close(wd, d2) {
        return false;
    }
    let sub = lm == M_SUB;
    if sub && d2 < (15 * TILE as i64).pow(2) {
        return true;
    }
    unit_seen(w, team, t)
}

fn building_target_ok(w: &World, team: u8, wi: usize, b: usize, x: i32, y: i32, range: i32) -> bool {
    let bb = &w.buildings[b];
    // une ruine des Anciens ne se vise pas (indestructible)
    // (le rayon du tripode et les filaments de la méduse céleste ne visent aucun bâtiment)
    if !bb.alive || bb.hp <= 0 || w.team_of(bb.owner) == team || crate::buildings::untouchable(bb.kind) || wi == W_TRIPOD as usize || wi == W_MEDUSA as usize {
        return false;
    }
    // (l'onde du disrupteur des Anciens ne vise qu'une ruche de réplicateurs)
    if wi == W_L_DISRUPT as usize && !crate::legataires::disrupteur::prey_building(bb.kind) {
        return false;
    }
    // nid qu'une Reine de notre équipe apprivoise : on l'épargne
    if bb.kind == B_NEST && crate::nature::tamed_by_team(w, b, team) {
        return false;
    }
    let wd = &WEAPONS[wi];
    if wd.mask & building_mask(bb) == 0 {
        return false;
    }
    let (cx, cy) = bb.center();
    let (bw, bh) = bb.size();
    let r = range * TILE + bw.max(bh) * TILE / 2;
    let d2 = dist2(x, y, cx, cy);
    if d2 > (r as i64) * (r as i64) {
        return false;
    }
    if too_close(wd, d2) {
        return false;
    }
    visible(w, team, cx, cy, false) && !building_hidden(w, team, b)
}

pub(crate) fn target_ok(w: &World, team: u8, wi: usize, t: u32, x: i32, y: i32) -> bool {
    if t & GROUND_TARGET != 0 && t != NONE {
        let tx = ((t & 0xfff) as i32) * TILE + TILE / 2;
        let ty = (((t >> 12) & 0xfff) as i32) * TILE + TILE / 2;
        let wd = &WEAPONS[wi];
        // (les filaments de la méduse céleste ne saisissent qu'une unité)
        if wd.mask & M_SURF == 0 || wi == W_MEDUSA as usize {
            return false;
        }
        let r = wd.range * TILE;
        let d2 = dist2(x, y, tx, ty);
        return d2 <= (r as i64) * (r as i64) && !too_close(wd, d2);
    }
    target_within(w, team, wi, t, x, y, WEAPONS[wi].range)
}

/// Unité ou bâtiment `t` : cible valide de l'arme `wi` à `range` cases au lieu de sa portée.
pub(crate) fn target_within(w: &World, team: u8, wi: usize, t: u32, x: i32, y: i32, range: i32) -> bool {
    if let Some(u) = w.unit(t) {
        return unit_target_ok(w, team, wi, u, x, y, range);
    }
    if let Some(b) = w.building(t) {
        return building_target_ok(w, team, wi, b, x, y, range);
    }
    false
}

pub(crate) fn find_target(w: &World, team: u8, wi: usize, x: i32, y: i32) -> u32 {
    find_target_within(w, team, wi, x, y, WEAPONS[wi].range)
}

/// Cible la plus proche de l'arme `wi` à `range` cases au lieu de sa portée (mêmes préférences que `find_target`).
pub(crate) fn find_target_within(w: &World, team: u8, wi: usize, x: i32, y: i32, range: i32) -> u32 {
    let wd = &WEAPONS[wi];
    let r = range * TILE;
    let mut best = NONE;
    let mut best_d = i64::MAX;
    let enemies = !crate::grid::team_bit(team);
    if !wd.prefer_buildings {
        // (la plus proche seulement : une unité qui ne ferait pas mieux que la meilleure trouvée n'est pas examinée ;
        // l'examen, sans effet, ne change rien au choix, et dans une mêlée presque toutes les voisines sont des cibles)
        w.grid.coarse.query_teams(x, y, r + 1024, enemies, |o| {
            let d = dist2(x, y, w.units.x[o], w.units.y[o]);
            if d < best_d && unit_target_ok(w, team, wi, o, x, y, range) {
                best_d = d;
                best = o as u32;
            }
        });
        if best != NONE {
            return w.unit_id(best as usize);
        }
    }
    if wd.mask & M_SURF != 0 {
        let mut bb = NONE;
        let mut bd = i64::MAX;
        w.grid.query_buildings_teams(x, y, r + 4 * TILE, enemies, |b| {
            // (le plus proche seulement, comme pour les unités)
            let (cx, cy) = w.buildings[b].center();
            let mut d = dist2(x, y, cx, cy);
            if matches!(w.buildings[b].def().class, BClass::Wall | BClass::Pylon) {
                d += 1 << 40;
            }
            if (d < bd || (d == bd && (b as u32) < bb)) && building_target_ok(w, team, wi, b, x, y, range) {
                bd = d;
                bb = b as u32;
            }
        });
        if bb != NONE {
            return w.building_ref(bb as usize);
        }
    }
    if wd.prefer_buildings {
        // (la plus proche seulement, comme plus haut)
        w.grid.coarse.query_teams(x, y, r + 1024, enemies, |o| {
            let d = dist2(x, y, w.units.x[o], w.units.y[o]);
            if d < best_d && unit_target_ok(w, team, wi, o, x, y, range) {
                best_d = d;
                best = o as u32;
            }
        });
        if best != NONE {
            return w.unit_id(best as usize);
        }
    }
    NONE
}

/// Hauteur d'un tir au-dessus de la surface (1/256 de case) à l'unité `r` : son altitude si elle vole (avion,
/// glisseur porté au-dessus du sol), 0 au sol, pour un bâtiment, un point du sol ou personne. Rendu seulement
/// (`Projectile::h0`, `h1`, et la hauteur des explosions).
pub fn shot_height(w: &World, r: u32) -> i16 {
    if r & GROUND_TARGET != 0 {
        return 0;
    }
    let Some(s) = w.unit(r) else { return 0 };
    // bâtiment de dalle des Anciens : à la hauteur de sa Cité (posée, ou en vol)
    if w.units.kind[s] == U_L_DALLE {
        return crate::legataires::batiments::host_of(w, s).map_or(0, |h| unit_height(w.units.kind[h]));
    }
    if w.units.cold[s].flip { crate::legataires::modes::height(w, s).clamp(0, i16::MAX as i32) as i16 } else { unit_height(w.units.kind[s]) }
}

/// Altitude d'un type d'unité au-dessus de la surface (1/256 de case), comme le client la dessine : avions et
/// glisseurs portés ; 0 pour le reste.
pub fn unit_height(kind: u16) -> i16 {
    let d = udef(kind);
    match d.layer {
        Layer::Air | Layer::Hover => d.altitude.clamp(0, i16::MAX as i32) as i16,
        _ => 0,
    }
}

pub(crate) fn target_point(w: &World, t: u32) -> Option<(i32, i32)> {
    if t & GROUND_TARGET != 0 && t != NONE {
        return Some((((t & 0xfff) as i32) * TILE + TILE / 2, (((t >> 12) & 0xfff) as i32) * TILE + TILE / 2));
    }
    w.ref_pos(t)
}

/// Avance maximale de la visée anticipée (sous-unités) : au-delà, la prévision n'est plus fiable.
const LEAD_MAX: i32 = 8 * TILE;

/**
 * Point visé pour toucher l'unité `t` en mouvement avec un projectile de `per_tick` sous-unités par
 * tick tiré depuis (x, y) : sa position plus son déplacement du dernier tick multiplié par le temps
 * de vol (deux itérations : le temps de vol jusqu'au point prévu). Bâtiments et tir au sol : (tx, ty).
 */
fn lead_point(w: &World, t: u32, x: i32, y: i32, tx: i32, ty: i32, per_tick: i32) -> (i32, i32) {
    let Some(s) = w.unit(t) else { return (tx, ty) };
    let (vx, vy) = (w.units.x[s] - w.units.px[s], w.units.y[s] - w.units.py[s]);
    if vx == 0 && vy == 0 {
        return (tx, ty);
    }
    let (mut ax, mut ay) = (tx, ty);
    for _ in 0..2 {
        let ticks = dist(x, y, ax, ay) / per_tick.max(1);
        let lx = (vx * ticks).clamp(-LEAD_MAX, LEAD_MAX);
        let ly = (vy * ticks).clamp(-LEAD_MAX, LEAD_MAX);
        ax = tx + lx;
        ay = ty + ly;
    }
    let mx = w.map.w * TILE - 1;
    let my = w.map.h * TILE - 1;
    (ax.clamp(0, mx), ay.clamp(0, my))
}

/// Tire avec l'arme `wi` depuis (x, y) sur la cible `t`.
pub(crate) fn fire(w: &mut World, owner: u8, wi: usize, x: i32, y: i32, t: u32, dmg_mult: i32, src: u32) {
    let Some((tx, ty)) = target_point(w, t) else { return };
    let wd = &WEAPONS[wi];
    // puissance du palier du tireur (unités de combat des Industriels, data::tier_power_pct) : dégâts de l'arme arrondis à
    // l'entier le plus proche, puis les autres multiplicateurs (vétérance…) comme avant
    let base = match w.unit(src) {
        Some(s) => tier_scaled(wd.dmg, tier_power_pct(udef(w.units.kind[s]))),
        None => wd.dmg,
    };
    let dmg = base * dmg_mult / 100;
    // tir direct : un mur ennemi sur la trajectoire prend le coup à la place de la cible
    let (t, tx, ty) = match wall_blocks(w, src, t, wd).then(|| wall_between(w, w.team_of(owner), x, y, tx, ty)).flatten() {
        Some(wb) => {
            let (cx, cy) = w.buildings[wb].center();
            (w.building_ref(wb), cx, cy)
        }
        None => (t, tx, ty),
    };
    // grande unité : le tir va à l'un de ses composants (composants.rs)
    let (part, tx, ty) = crate::composants::aim(w, owner, src, wi, x, y, t).unwrap_or((0, tx, ty));
    // onde du disrupteur des Anciens : elle part du tireur et ne touche que les réplicateurs et leurs ruches
    if wi == W_L_DISRUPT as usize {
        crate::legataires::disrupteur::pulse(w, owner, x, y, dmg, src);
        return;
    }
    if wd.sustain > 0 {
        // rayon prolongé : il dure `sustain` ticks et touche à chaque tick (voir beam_tick)
        w.projectiles.push(Projectile {
            weapon: wi as u8,
            owner,
            x0: x,
            y0: y,
            tx,
            ty,
            target: t,
            t: 0,
            total: wd.sustain,
            dmg,
            aoe: wd.aoe,
            special: SPECIAL_BEAM,
            src,
            h0: shot_height(w, src),
            h1: shot_height(w, t) + crate::composants::height(w, t, part),
            gun: 0,
            face: 0,
            hp: 0,
            part,
        });
        w.ev(EV_FIRE, wi as i32, x, y, owner as i32);
        return;
    }
    if wd.proj == Proj::Bite {
        // morsure : coup direct, sans trait (le rendu montre un éclat à l'impact) ; la bulle infranchissable d'une Cité
        // l'arrête (legataires/dome.rs), les autres boucliers non
        if !w.domes.is_empty() {
            let team = w.team_of(owner);
            if !from_air(w, src, wd) && crate::legataires::dome::between(w, team, x, y, tx, ty) && shield_absorb(w, team, x, y, tx, ty, dmg, false, src, wi as u8) {
                return;
            }
        }
        w.shooter = src;
        w.hit_from = (x, y);
        w.hit_weapon = wi as u8;
        w.hit_part = part;
        if wd.aoe > 0 {
            // griffes qui balaient (béhémoth)
            area_damage(w, tx, ty, wd.aoe, dmg, owner, wd.mask, false);
            stun_area(w, owner, wi, tx, ty);
        } else {
            // (les filaments de la méduse céleste immobilisent leur proie, comme la liane)
            hit_ref(w, t, dmg, owner, wd.stun);
        }
        w.shooter = NONE;
        w.hit_from = (i32::MIN, 0);
        w.hit_part = 0;
        w.hit_weapon = 255;
        w.ev(EV_FIRE, wi as i32, tx, ty, owner as i32);
        return;
    }
    if wd.speed == 0 {
        // rayon instantané
        w.ev(EV_BEAM, x, y, tx, ty);
        let team = w.team_of(owner);
        if !passes_over_shields(w, t, wd) && shield_absorb(w, team, x, y, tx, ty, dmg, from_air(w, src, wd), src, wi as u8) {
            return;
        }
        w.shooter = src;
        w.hit_from = (x, y);
        w.hit_weapon = wi as u8;
        w.hit_part = part;
        if wd.aoe > 0 {
            area_damage(w, tx, ty, wd.aoe, dmg, owner, wd.mask, false);
        } else {
            hit_ref(w, t, dmg, owner, wd.stun);
        }
        w.shooter = NONE;
        w.hit_from = (i32::MIN, 0);
        w.hit_part = 0;
        w.hit_weapon = 255;
        return;
    }
    let per_tick = (wd.speed * TILE / 20).max(1);
    // une salve dispersée n'est pas guidée au départ : chaque projectile vise son point (une roquette ne l'est jamais)
    let homing = (wd.proj == crate::data::Proj::Missile || wd.proj == crate::data::Proj::Torpedo) && wd.spread == 0;
    // visée anticipée : un projectile non guidé vise l'endroit où sera une unité en mouvement à son arrivée
    let (tx, ty) = if homing { (tx, ty) } else { lead_point(w, t, x, y, tx, ty, per_tick) };
    let (h0, h1) = (shot_height(w, src), shot_height(w, t) + crate::composants::height(w, t, part));
    for k in 0..wd.salvo.max(1) {
        let (mut ax, mut ay) = (tx, ty);
        if wd.spread > 0 {
            ax += w.rng.range(-wd.spread, wd.spread);
            ay += w.rng.range(-wd.spread, wd.spread);
        } else if k > 0 {
            ax += w.rng.range(-96, 96);
            ay += w.rng.range(-96, 96);
        }
        let d = dist(x, y, ax, ay);
        let total = (d / per_tick).clamp(1, 600) as u16 + k as u16;
        w.projectiles.push(Projectile {
            weapon: wi as u8,
            owner,
            x0: x,
            y0: y,
            tx: ax,
            ty: ay,
            target: if homing || wd.aoe == 0 { t } else { NONE },
            t: 0,
            total,
            dmg,
            aoe: wd.aoe,
            special: 0,
            src,
            h0,
            h1,
            gun: 0,
            face: 0,
            // drone des Anciens : ses points de vie (legataires/munitions.rs)
            hp: if wi == W_DRONE { crate::legataires::munitions::DRONE_HP } else { 0 },
            part,
        });
    }
    w.ev(EV_FIRE, wi as i32, x, y, owner as i32);
}

/// Unité qui ne tire que déployée (elle se déploie seule à l'arrêt quand elle a une cible).
#[inline]
pub fn needs_deploy(kind: u16) -> bool {
    matches!(kind, U_HEAVY_ARTY | U_ROLL_DROID | U_T_ROLL_DROID | U_TOWED_GUN) || crate::ameliorations::is_turret(kind)
}

/// Mise en batterie (ticks) : une unité qui ne tire que déployée (`deployed`) se déploie seule après ce nombre de
/// ticks à l'arrêt, quand elle a une cible ou un ordre d'attaque ; elle se replie dès qu'elle repart (units::steer_paced),
/// et sa mise en batterie recommence au prochain arrêt (units::special). Artillerie : elle ne tire jamais en se
/// déplaçant. Artillerie mobile et lance-roquettes à saturation 1,5 s ; grand cracheur 1 s (il se plante sur ses
/// pattes) ; pilonneur 2 s ; artillerie lourde mobile et canon tracté 3 s (1,5 s avec la mise en batterie rapide du
/// canon tracté). 0 : unité qui tire en marchant (la tourelle mobile déployable, elle, se déploie sur ordre : voir
/// tourelle_mobile.rs).
#[inline]
pub fn battery_ticks(kind: u16) -> u16 {
    match kind {
        U_ARTILLERY | U_ROCKET_BATTERY => 30,
        U_GREAT_SPITTER => 20,
        U_POUNDER => 40,
        U_HEAVY_ARTY | U_TOWED_GUN => 60,
        _ => 0,
    }
}

/// Mise en batterie de l'unité `s` (ticks) : `battery_ticks`, moitié moins avec une amélioration de déploiement rapide.
#[inline]
pub fn battery_delay(w: &World, s: usize) -> u16 {
    let full = battery_ticks(w.units.kind[s]);
    if crate::ameliorations::quick(w.units.cold[s].mods) { full / 2 } else { full }
}

/// Blindage : Gardien touché de face (dans un cône de ±60° autour de sa direction) : -45 % ;
/// tourelle mobile déployée : -30 %.
fn armor(w: &World, s: usize, dmg: i32) -> i32 {
    let dmg = crate::ameliorations::unit_armor(w, s, dmg);
    match w.units.kind[s] {
        U_GUARDIAN if w.hit_from.0 != i32::MIN => {
            let (x, y) = (w.units.x[s], w.units.y[s]);
            let (fx, fy) = w.hit_from;
            if fx == x && fy == y {
                return dmg;
            }
            let a = w.trig.atan2((fy - y) as i64, (fx - x) as i64);
            let diff = a.wrapping_sub(w.units.facing[s]) as i16;
            // 60° = 65536 / 6
            if (diff as i32).abs() <= 65536 / 6 {
                dmg * 55 / 100
            } else {
                dmg
            }
        }
        U_DEPLOY_TURRET if w.units.cold[s].deployed => dmg * 70 / 100,
        // Reine de la Souche enracinée
        U_QUEEN if w.units.cold[s].deployed => dmg * crate::essaim::Q_ARMOR / 100,
        // Chimère : cuirasse
        U_CHIMERA => crate::chimere::armor(w, s, dmg),
        _ => dmg,
    }
}

/// La cible `t` appartient-elle au joueur que la bête épargne (`calm` : joueur + 1) ?
fn calmed(w: &World, t: u32, calm: u8) -> bool {
    let o = if let Some(u) = w.unit(t) {
        w.units.owner[u]
    } else if let Some(b) = w.building(t) {
        w.buildings[b].owner
    } else {
        return false;
    };
    o.wrapping_add(1) == calm
}

/// Recharge (ticks) du canon `i` de l'unité (rang dans `UnitDef::weapons`) : les deux premiers dans `cooldown`, les
/// suivants dans `reload`.
#[inline]
pub fn gun_cd(c: &UnitCold, i: usize) -> u16 {
    if i < 2 { c.cooldown[i] } else { c.reload.get(i - 2).copied().unwrap_or(0) }
}

#[inline]
fn set_gun_cd(c: &mut UnitCold, i: usize, v: u16) {
    if i < 2 {
        c.cooldown[i] = v;
    } else if let Some(r) = c.reload.get_mut(i - 2) {
        *r = v;
    } else if v > 0 {
        c.reload.resize(i - 1, 0);
        c.reload[i - 2] = v;
    }
}

/// Cible de la sorte d'arme `i` de l'unité (rang parmi ses armes différentes ; NONE : aucune) : les deux premières dans
/// `wtarget`, les suivantes dans `aims`.
#[inline]
pub fn kind_target(c: &UnitCold, i: usize) -> u32 {
    if i < 2 { c.wtarget[i] } else { c.aims.get(i - 2).copied().unwrap_or(NONE) }
}

#[inline]
fn set_kind_target(c: &mut UnitCold, i: usize, t: u32) {
    if i < 2 {
        c.wtarget[i] = t;
    } else if let Some(a) = c.aims.get_mut(i - 2) {
        *a = t;
    } else if t != NONE {
        c.aims.resize(i - 1, NONE);
        c.aims[i - 2] = t;
    }
}

/// Cibles de toutes les sortes d'armes de l'unité (NONE pour celles qui n'en ont pas).
#[inline]
pub fn targets(c: &UnitCold) -> impl Iterator<Item = u32> + '_ {
    c.wtarget.iter().chain(c.aims.iter()).copied()
}

/// Toutes les armes de l'unité oublient leur cible.
#[inline]
pub fn drop_targets(c: &mut UnitCold) {
    c.wtarget = [NONE; 2];
    c.aims.clear();
}

/// Armes de l'unité `s`. Elle porte un canon par entrée de `UnitDef::weapons` (`MAX_GUNS` au plus), et les canons
/// d'une même arme se suivent : ils forment une sorte d'arme. Chaque sorte choisit sa cible d'elle-même, à sa portée,
/// contre ce qu'elle peut toucher (`kind_target`, une recherche par sorte et non par canon) : l'antiaérien vise un avion
/// pendant que les canons visent un char. Chaque canon a sa recharge et tire dès qu'il est prêt et que sa sorte a une
/// cible ; les canons d'une même arme tirent en cascade (un canon ne part pas moins de `cooldown / n` ticks après un
/// autre des `n` canons de son arme), ce qui garde leur cadence mais étale leurs tirs. Aucune arme n'oblige l'unité à
/// se tourner vers sa cible.
pub fn unit_weapons(w: &mut World, s: usize, forced: u32) {
    let kind = w.units.kind[s];
    let def = udef(kind);
    // (bâtiment de dalle des Anciens : ses armes sont celles de son bâtiment, tourelle, batterie ou canon à longue portée ;
    // legataires/batiments.rs)
    if def.weapons.is_empty() && kind != U_L_DALLE {
        return;
    }
    // Reine qui apprivoise un nid : elle retient son tir
    if matches!(w.units.cold[s].orders.first(), Some(Order::Tame { .. })) {
        drop_targets(&mut w.units.cold[s]);
        return;
    }
    let owner = w.units.owner[s];
    let team = w.team_of(owner);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    // bête calmée par une Reine : elle ne s'en prend pas à ce joueur
    let calm = w.units.cold[s].calm;
    let p = &w.players[owner as usize];
    let upgraded = kind == U_COMMANDER && p.has_tech(T_CMD_CANNON);
    // Transhumants : armes selon les améliorations ; surcharge de l'Arche : cadence +50 %
    let (wl, wn) = crate::ameliorations::weapons_of(w, s);
    let boost = kind == U_ARK && w.tick & 1 == 1 && crate::ameliorations::boosted(w, s);
    // posture (postures.rs) : Halte au feu ne tire que sur la cible imposée, Riposter que sur un agresseur récent
    let stance = crate::postures::unit_stance(w, s);
    // Cité des Anciens et tourelles de ses dalles : améliorations d'armes de la Cité (cadence, dégâts)
    let cite_gun = crate::legataires::cite_gun(kind);
    let gun_mods = if cite_gun { crate::legataires::gun_mods(w, s) } else { 0 };
    let cadence = cite_gun && crate::ameliorations::has_rank(gun_mods, crate::ameliorations::M_CITE_ARMES2);
    let canons = cite_gun && crate::ameliorations::has_rank(gun_mods, crate::ameliorations::M_CITE_ARMES1);
    // (canons détruits d'une grande unité : un bit par canon, composants.rs)
    let down = w.units.cold[s].parts_down;
    // (Cité ennemie : ce que le joueur y a désigné, legataires/visee.rs)
    let forced = crate::legataires::visee::goal(w, owner, x, y, forced);
    // canons de la sorte d'arme en cours : [first, end)
    let mut end = 0;
    let mut sort = 0;
    while end < wn {
        let first = end;
        while end < wn && wl[end] == wl[first] {
            end += 1;
        }
        let i = sort.min(MAX_WEAPON_KINDS - 1);
        sort += 1;
        let mut wi = wl[first] as usize;
        if upgraded && first == 0 {
            wi = W_CMD_UP as usize;
        }
        // (Cité des Anciens et tourelles de ses dalles : leurs canons avancent à la cadence que son énergie permet ;
        // immergée, elle ne tire pas)
        let slow = cite_gun && crate::legataires::guns_held(w, s);
        let c = &mut w.units.cold[s];
        for k in first..end {
            if slow {
                break;
            }
            let mut cd = gun_cd(c, k).saturating_sub(1);
            if boost {
                cd = cd.saturating_sub(1);
            }
            set_gun_cd(c, k, cd);
        }
        if (first..end).all(|k| down >> k & 1 != 0) {
            set_kind_target(c, i, NONE);
            continue;
        }
        let cur = kind_target(c, i);
        let mut t = NONE;
        if forced != NONE && target_ok(w, team, wi, forced, x, y) {
            t = forced;
        } else if stance == crate::postures::STANCE_CEASE {
            // rien d'elle-même
        } else if cur != NONE && !(w.tick + s as u32).is_multiple_of(10) && target_ok(w, team, wi, cur, x, y) {
            t = cur;
        } else if (w.tick + s as u32).is_multiple_of(5) || cur != NONE {
            t = crate::postures::auto_target(w, stance, team, wi, x, y);
        }
        if t != forced {
            t = crate::legataires::visee::focus(w, owner, x, y, t, |t| target_ok(w, team, wi, t, x, y));
        }
        if calm != 0 && t != NONE && calmed(w, t, calm) {
            t = NONE;
        }
        // arrêtée au bord de la bulle d'une Cité ennemie, sans rien d'autre à portée : elle frappe la bulle
        // (legataires/dome.rs)
        if t == NONE && !w.domes.is_empty() && matches!(stance, crate::postures::STANCE_FIRE | crate::postures::STANCE_HOLD) {
            t = crate::legataires::dome::target(w, s, wi);
        }
        set_kind_target(&mut w.units.cold[s], i, t);
        // arme à lancée : elle accélère tant qu'elle a une cible, ralentit sans
        let spin_max = WEAPONS[wi].spin;
        if spin_max > 0 {
            let c = &mut w.units.cold[s];
            c.spin = if t == NONE { c.spin.saturating_sub(SPIN_DECAY) } else { (c.spin + 1).min(spin_max) };
        }
        if t == NONE {
            continue;
        }
        // la tourelle (rendu) suit la première arme qui a une cible
        if (0..i).all(|j| kind_target(&w.units.cold[s], j) == NONE) {
            if let Some((tx, ty)) = target_point(w, t) {
                let a = w.trig.atan2((ty - y) as i64, (tx - x) as i64);
                w.units.cold[s].turret = a;
            }
        }
        if (needs_deploy(kind) || battery_ticks(kind) > 0) && !w.units.cold[s].deployed {
            continue;
        }
        // ver-gouffre sous terre : il remonte pour mordre (sauf sur un simple ordre de déplacement, qu'il suit sans
        // se laisser détourner)
        if kind == U_WORM && w.units.cold[s].deployed {
            if matches!(w.units.cold[s].orders.first(), Some(Order::Move { attack: false, .. })) {
                set_kind_target(&mut w.units.cold[s], i, NONE);
            } else if w.units.cold[s].pack == 0 {
                crate::essaim::worm_dive(w, s, true);
            }
            continue;
        }
        let wcd = spin_cooldown(&WEAPONS[wi], w.units.cold[s].spin);
        // (Cité des Anciens : Cadence accélérée, centre et dalles)
        let wcd = if cadence { (wcd * crate::legataires::CADENCE_PCT / 100).max(1) } else { wcd };
        // tir en cascade : écart minimal entre deux canons de cette arme
        let gap = wcd / (end - first) as u16;
        for k in first..end {
            let c = &w.units.cold[s];
            if down >> k & 1 != 0 || gun_cd(c, k) != 0 || (first..end).any(|j| j != k && gun_cd(c, j) > wcd - gap) {
                continue;
            }
            // vessie de la Souche : elle se jette sur sa cible et éclate (voir kill_unit)
            if kind == U_BURSTER {
                w.units.hp[s] = 0;
                w.dead_units.push(s as u32);
                return;
            }
            set_gun_cd(&mut w.units.cold[s], k, wcd);
            w.units.cold[s].flags |= UF_FIRING;
            // vétérance : +5 % de dégâts par niveau ; mutations de la Souche
            let mut mult = 100 + 5 * w.units.cold[s].lvl as i32;
            if def.bio {
                mult = mult * crate::souche::dmg_mult(w, owner, kind) / 100;
                if crate::essaim::rooted(w, s) {
                    mult = mult * crate::essaim::Q_DMG / 100;
                }
                // fouisseur : il surgit, son premier coup frappe trois fois plus fort (ver-gouffre : son premier coup
                // une fois remonté)
                if crate::essaim::buried(w, s) {
                    w.units.cold[s].deployed = false;
                    w.units.cold[s].timer = 0;
                    // (Chimère : selon ses griffes fouisseuses)
                    mult *= if kind == U_CHIMERA { crate::chimere::surge(w, s) } else { 3 };
                } else if kind == U_WORM && w.units.cold[s].reveal > 0 {
                    w.units.cold[s].reveal = 0;
                    mult *= 3;
                }
            }
            // Cité des Anciens : Canons renforcés, centre et dalles
            if canons {
                mult = mult * crate::legataires::CANONS_PCT / 100;
            }
            if kind == U_MASTIFF {
                mult = mult * crate::troupeau::pack_mult(w, s) / 100;
            }
            // tourelle mobile déployée : dégâts doublés (tourelle_mobile.rs)
            if kind == U_DEPLOY_TURRET && w.units.cold[s].deployed {
                mult = mult * crate::tourelle_mobile::DEPLOYED_DMG_PCT / 100;
            }
            // Chimère : dégâts de sa fusion, et du trait qui donne l'arme
            if kind == U_CHIMERA {
                mult = mult * crate::chimere::weapon_pct(w, s, wi) / 100;
            }
            let me = w.unit_id(s);
            if kind == U_COMMANDO || kind == U_L_ARPENTEUR {
                // le tir trahit le commando (et l'Arpenteur des Anciens) pendant 5 s
                w.units.cold[s].reveal = 100;
            } else if crate::legataires::is_cite(kind) {
                // un tir de la Cité lève son voile pendant 10 s
                w.units.cold[s].reveal = crate::legataires::pouvoirs::VEIL_REVEAL;
            } else if kind == U_L_DALLE {
                // (celui d'une tourelle de ses dalles aussi)
                if let Some(h) = crate::legataires::batiments::host_of(w, s) {
                    w.units.cold[h].reveal = crate::legataires::pouvoirs::VEIL_REVEAL;
                }
            } else if crate::ameliorations::has_net(w, s) {
                w.units.cold[s].reveal = crate::ameliorations::NET_FIRED;
            }
            let p0 = w.projectiles.len();
            fire(w, owner, wi, x, y, t, mult, me);
            // Chimère : ses vrilles enlacent ce qu'elle mord
            if kind == U_CHIMERA && WEAPONS[wi].proj == Proj::Bite {
                crate::chimere::entangle(w, s, t);
            }
            // (rendu : le tir part de l'affût de ce canon)
            let face = w.units.facing[s];
            for p in &mut w.projectiles[p0..] {
                p.gun = k as u8;
                p.face = face;
            }
        }
    }
}

/// Recharge (ticks) d'un tir de l'arme `wd` à la lancée `spin` : `cooldown` à l'arrêt, `cooldown / SPIN_FAST` lancée
/// à plein (`WeaponDef::spin` ticks de tir), en ligne droite entre les deux. Arme sans lancée : `cooldown`.
pub fn spin_cooldown(wd: &WeaponDef, spin: u16) -> u16 {
    if wd.spin == 0 {
        return wd.cooldown;
    }
    let fast = (wd.cooldown / SPIN_FAST).max(1);
    let k = spin.min(wd.spin) as u32;
    wd.cooldown - ((wd.cooldown - fast) as u32 * k / wd.spin as u32) as u16
}

/// L'arme à lancée de l'unité `s` accélère-t-elle (sa sorte d'arme a une cible, l'unité n'est pas paralysée) ?
/// Rendu : le client fait tourner la batterie au même rythme que la lancée (mot 1 de l'unité, bit 18).
pub fn spinning_up(w: &World, s: usize) -> bool {
    let c = &w.units.cold[s];
    if c.stun > 0 {
        return false;
    }
    let ws = udef(w.units.kind[s]).weapons;
    let mut sort = 0;
    for (k, &wi) in ws.iter().enumerate() {
        if k > 0 && ws[k - 1] == wi {
            continue;
        }
        if WEAPONS[wi as usize].spin > 0 {
            return kind_target(c, sort.min(MAX_WEAPON_KINDS - 1)) != NONE;
        }
        sort += 1;
    }
    false
}

/// Arme à lancée d'une unité qui ne tire pas (paralysée, rayon de construction) : elle ralentit.
pub fn spin_down(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    c.spin = c.spin.saturating_sub(SPIN_DECAY);
}

/// Constructeur armé dont le rayon travaille (construction, réparation, recyclage) : ses armes restent
/// froides. Il ne vise rien et ne tire pas ; ses armes finissent de recharger.
pub fn hold_fire(w: &mut World, s: usize) {
    let c = &mut w.units.cold[s];
    drop_targets(c);
    c.spin = c.spin.saturating_sub(SPIN_DECAY);
    for cd in c.cooldown.iter_mut().chain(c.reload.iter_mut()) {
        *cd = cd.saturating_sub(1);
    }
}

/// L'unité `s` a-t-elle une cible pour une de ses armes ?
#[inline]
pub fn has_target(w: &World, s: usize) -> bool {
    targets(&w.units.cold[s]).any(|t| t != NONE)
}

/// Un ennemi est-il à portée d'une arme de l'unité `s` (cible en cours, ou cible qu'elle trouverait) ?
pub fn threatened(w: &World, s: usize) -> bool {
    if has_target(w, s) {
        return true;
    }
    let team = w.team_of(w.units.owner[s]);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let (wl, wn) = crate::ameliorations::live_weapons(w, s);
    wl.iter().take(wn).any(|&wi| find_target(w, team, wi as usize, x, y) != NONE)
}

pub fn building_weapon(w: &mut World, b: usize) {
    let wi = crate::ameliorations::building_weapon(&w.buildings[b]);
    if wi < 0 {
        return;
    }
    let wi = wi as usize;
    let owner = w.buildings[b].owner;
    let team = w.team_of(owner);
    let (x, y) = w.buildings[b].center();
    if w.buildings[b].cooldown > 0 {
        w.buildings[b].cooldown -= 1;
    }
    let cur = w.buildings[b].target;
    // posture (postures.rs) : Halte au feu se tait, Riposter ne tire que sur un agresseur récent
    let stance = w.buildings[b].stance & crate::postures::STANCE_MASK;
    let t = if stance == crate::postures::STANCE_CEASE {
        NONE
    } else if cur != NONE && !(w.tick + b as u32).is_multiple_of(10) && target_ok(w, team, wi, cur, x, y) {
        cur
    } else if (w.tick + b as u32).is_multiple_of(5) || cur != NONE {
        crate::postures::auto_target(w, stance, team, wi, x, y)
    } else {
        NONE
    };
    let t = crate::legataires::visee::focus(w, owner, x, y, t, |t| target_ok(w, team, wi, t, x, y));
    w.buildings[b].target = t;
    w.buildings[b].working = t != NONE;
    if t == NONE {
        w.buildings[b].wake = w.tick + 5 - (w.tick + b as u32) % 5;
        return;
    }
    if let Some((tx, ty)) = target_point(w, t) {
        w.buildings[b].turret = w.trig.atan2((ty - y) as i64, (tx - x) as i64);
    }
    // (sporange de la Souche : chaque tir coûte de la sève)
    if w.buildings[b].cooldown == 0 && crate::souche::pay_shot(w, b) {
        w.buildings[b].cooldown = WEAPONS[wi].cooldown;
        fire(w, owner, wi, x, y, t, 100, NONE);
    }
}

/// Boucliers actifs de ce tick, et unités qui ont des composants (`World::giants`).
pub fn collect_shields(w: &mut World) {
    w.shields.clear();
    w.giants.clear();
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        if crate::composants::planned(w.units.kind[s]) {
            w.giants.push(s as u32);
        }
        let d = udef(w.units.kind[s]);
        // droïde roulant : bouclier seulement une fois déployé
        let up = !is_roll_droid(w.units.kind[s]) || w.units.cold[s].deployed;
        if (d.shield_r > 0 || (d.race == RACE_TRANSH && w.units.cold[s].mods != 0)) && up && w.units.cold[s].shield > 0 && w.units.cold[s].shield_down == 0 {
            let id = w.unit_id(s);
            let r = crate::ameliorations::unit_shield(w, s).0;
            if r > 0 {
                // (droïde roulant : une petite bulle qui n'entoure que lui)
                let r = if is_roll_droid(w.units.kind[s]) { ROLL_DROID_SHIELD } else { r * TILE };
                w.shields.push((w.units.x[s], w.units.y[s], r, w.team_of(w.units.owner[s]), id));
            }
        }
    }
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if bb.alive && bb.def().class == BClass::Shield && bb.complete() && bb.working && bb.enabled && bb.shield > 0 && bb.shield_down == 0 {
            let (cx, cy) = bb.center();
            let r = bb.def().shield_r * TILE;
            let team = w.team_of(bb.owner);
            let rf = w.building_ref(b);
            w.shields.push((cx, cy, r, team, rf));
        } else if bb.alive && bb.def().race == RACE_LEGAT && matches!(bb.kind, B_L_GARDE | B_L_AVANT_POSTE) && bb.complete() {
            // Anciens : tourelle de garde, avant-poste au Bouclier ; ils se rechargent sur leur compte
            // (legataires/garde.rs, avant_postes.rs), une fois par seconde
            let (r, max) = crate::legataires::building_shield(w, b);
            let bb = &mut w.buildings[b];
            if max == 0 {
                continue;
            }
            if bb.shield_down > 0 {
                bb.shield_down -= 1;
                if bb.shield_down == 0 {
                    bb.shield = max / 4;
                }
            } else if bb.shield > 0 {
                let (cx, cy) = bb.center();
                let team = w.team_of(w.buildings[b].owner);
                let rf = w.building_ref(b);
                w.shields.push((cx, cy, r * TILE, team, rf));
            }
        } else if bb.alive && bb.mods != 0 && bb.def().class == BClass::Turret && bb.complete() {
            // bastion à bouclier (Transhumants) : il se recharge ici, sans énergie
            let (r, max) = crate::ameliorations::building_shield(bb);
            if max == 0 {
                continue;
            }
            let bb = &mut w.buildings[b];
            if bb.shield_down > 0 {
                bb.shield_down -= 1;
                if bb.shield_down == 0 {
                    bb.shield = max / 4;
                }
            } else {
                bb.shield = (bb.shield + (max / 600).max(1)).min(max);
                let (cx, cy) = bb.center();
                let team = w.team_of(w.buildings[b].owner);
                let rf = w.building_ref(b);
                w.shields.push((cx, cy, r * TILE, team, rf));
            }
        }
    }
    crate::legataires::dome::collect(w);
}

/// Un bouclier ennemi entre la source et l'impact absorbe le coup : impact dans la bulle, tiré du dehors
/// ou venu du ciel (`from_air` : un avion ou une bombe au-dessus de la bulle la heurte aussi). `src` : le tireur
/// (une bulle réfléchissante lui renvoie une part du coup, voir bouclier::reflect) ; `weapon` : son arme (bulle de la Cité
/// qui absorbe, legataires::pouvoirs::absorb).
#[allow(clippy::too_many_arguments)]
pub(crate) fn shield_absorb(w: &mut World, team: u8, x0: i32, y0: i32, tx: i32, ty: i32, dmg: i32, from_air: bool, src: u32, weapon: u8) -> bool {
    for i in 0..w.shields.len() {
        let (sx, sy, r, st, rf) = w.shields[i];
        if st == team {
            continue;
        }
        let r2 = (r as i64) * (r as i64);
        if dist2(sx, sy, tx, ty) <= r2 && (from_air || dist2(sx, sy, x0, y0) > r2) {
            let down = if let Some(u) = w.unit(rf) {
                let pause = crate::bouclier::unit_recharge(w.units.kind[u], w.units.cold[u].mods).1;
                let (ark, tick) = (w.units.kind[u] == U_ARK, w.tick);
                let c = &mut w.units.cold[u];
                // la bulle de l'Arche encaisse : l'Arche est au combat (régénération suspendue, races::commander_regen)
                if ark {
                    c.hurt_at = tick;
                }
                let taken = dmg.min(c.shield.max(0));
                c.shield -= dmg;
                let broke = if c.shield <= 0 {
                    c.shield = 0;
                    c.shield_down = pause;
                    true
                } else {
                    false
                };
                crate::bouclier::reflect(w, u, src, taken);
                // Anciens : la bulle de la Cité rend en énergie une part des tirs d'énergie qu'elle arrête
                crate::legataires::bulle::absorb(w, u, weapon, taken);
                broke
            } else if let Some(b) = w.building(rf) {
                let bb = &mut w.buildings[b];
                bb.shield -= dmg;
                if bb.shield <= 0 {
                    bb.shield = 0;
                    bb.shield_down = 200;
                    true
                } else {
                    false
                }
            } else {
                false
            };
            if down {
                w.shields[i].2 = 0;
            }
            // lieu du coup sur la bulle (affichage) : venu du ciel, au-dessus de l'impact ; sinon, là où le tir y entre
            let (ex, ey) = if from_air { (tx, ty) } else { entry_point(sx, sy, r2, x0, y0, tx, ty) };
            w.ev(EV_SHIELD_HIT, ex, ey, sx, sy);
            return true;
        }
    }
    false
}

/// Point où le segment (ox, oy) → (ix, iy) entre dans le cercle de centre (cx, cy) et de rayon au carré `r2` :
/// (ox, oy) est dehors, (ix, iy) dedans. Recherche par dichotomie, en entiers.
fn entry_point(cx: i32, cy: i32, r2: i64, ox: i32, oy: i32, ix: i32, iy: i32) -> (i32, i32) {
    let (mut ax, mut ay, mut bx, mut by) = (ox as i64, oy as i64, ix as i64, iy as i64);
    for _ in 0..20 {
        let (mx, my) = ((ax + bx) >> 1, (ay + by) >> 1);
        let (dx, dy) = (mx - cx as i64, my - cy as i64);
        if dx * dx + dy * dy > r2 {
            (ax, ay) = (mx, my);
        } else {
            (bx, by) = (mx, my);
        }
    }
    (bx as i32, by as i32)
}

pub fn damage_unit(w: &mut World, s: usize, dmg: i32, attacker: u8) {
    if !w.units.alive[s] || w.units.hp[s] <= 0 {
        return;
    }
    let mut dmg = armor(w, s, dmg);
    // un coup, même pris par le bouclier du robot de commandement, suspend la régénération du robot et de l'Arche
    // (races::commander_regen ; la bulle de l'Arche : shield_absorb) et la réparation par un mécano
    // (mecano::fix, REPAIR_LOCK)
    if dmg > 0 {
        let tick = w.tick.max(1);
        w.units.cold[s].hurt_at = tick;
    }
    // (bouclier personnel, sans bulle : unités des Anciens, rechargé dans le lien, legataires/lien.rs)
    let personal = { let d = udef(w.units.kind[s]); d.race == RACE_LEGAT && d.shield_r == 0 && d.shield_hp > 0 };
    if w.units.kind[s] == U_COMMANDER || personal {
        let c = &mut w.units.cold[s];
        if c.shield > 0 && c.shield_down == 0 {
            let a = dmg.min(c.shield);
            c.shield -= a;
            dmg -= a;
            if c.shield == 0 {
                c.shield_down = 300;
            }
        }
    }
    // forces et faiblesses : famille de l'arme contre catégorie de la cible (feu contre les organismes, ions
    // contre les blindés, balles contre l'infanterie ; mitrailleuse rotative à moitié contre un blindé)
    dmg = crate::familles::apply(w.hit_weapon, crate::familles::unit_category(w.units.kind[s]), dmg);
    let raw = dmg;
    // réplicateurs : seul le disrupteur les blesse (et il blesse à peine les autres unités)
    let mut dmg = crate::nature::replicator_damage(w, w.units.kind[s] == U_REPLICATOR, false, dmg);
    // caractères acquis (Mémoire du sang) des organismes vivants (Souche)
    if udef(w.units.kind[s]).bio {
        dmg = crate::essaim::adapt_damage(w, w.units.owner[s], attacker, dmg);
    }
    // grande unité : ses composants prennent leur part
    dmg = crate::composants::absorb(w, s, dmg);
    w.units.hp[s] -= dmg;
    if raw > 0 {
        crate::postures::note_unit_hit(w, s);
        let (o, x, y) = (w.units.owner[s], w.units.x[s], w.units.y[s]);
        w.note_attacked(o, attacker, x, y, crate::races::is_commander(w.units.kind[s]), false);
        if w.team_of(o) == crate::nature::NATURE_TEAM && w.team_of(attacker) != crate::nature::NATURE_TEAM {
            let id = w.unit_id(s);
            crate::nature::on_hit(w, x, y, id, attacker);
            if w.units.kind[s] == U_DUNE_WORM {
                crate::ver::on_hit(w, id, attacker);
            } else if w.units.kind[s] == U_TRIPOD {
                crate::invasion::on_hit(w, id, attacker);
            }
        }
    }
    if w.shooter != NONE {
        w.units.cold[s].last_hit = w.shooter;
    }
    if w.units.hp[s] <= 0 {
        w.dead_units.push(s as u32);
        if (attacker as usize) < w.players.len() {
            w.players[attacker as usize].kills += 1;
            // mordue par une horde de la faune : elle la compte (repli, voir repli.rs)
            if w.team_of(attacker) == crate::nature::NATURE_TEAM && w.team_of(w.units.owner[s]) != crate::nature::NATURE_TEAM {
                crate::repli::unit_killed(w);
            }
        }
    }
    // carapaces d'épines : une part de la morsure revient à l'agresseur
    let o = w.units.owner[s];
    if udef(w.units.kind[s]).bio && crate::essaim::spiny(w, o) {
        crate::essaim::thorns(w, dmg, o);
    } else if crate::troupeau::shocks(w, s) {
        // coque électrifiée du Mâtin : la moitié
        crate::essaim::thorns(w, dmg * 3 / 2, o);
    }
}

pub fn damage_building(w: &mut World, b: usize, dmg: i32, attacker: u8) {
    if !w.buildings[b].alive || w.buildings[b].hp <= 0 || crate::buildings::untouchable(w.buildings[b].kind) {
        return;
    }
    // Arche déployée : un même corps, les coups vont à l'Arche (voir ancrage.rs)
    if w.buildings[b].kind == B_ARK_DOCK {
        if let Some(s) = crate::ancrage::ark_of_dock(w, b) {
            damage_unit(w, s, dmg, attacker);
        }
        return;
    }
    // Cité posée des Anciens : de même, les coups portés à son emprise vont à la Cité (voir legataires.rs)
    if w.buildings[b].kind == B_CITE_DOCK {
        if let Some(s) = crate::legataires::cite_of_dock(w, b) {
            damage_unit(w, s, dmg, attacker);
        }
        return;
    }
    // forces et faiblesses : famille de l'arme contre un bâtiment (explosifs et acide plus forts ; balles, feu,
    // morsures et ions moins ; mitrailleuse rotative à moitié)
    let dmg = crate::familles::apply(w.hit_weapon, crate::familles::building_category(w.buildings[b].kind), dmg);
    let raw = dmg;
    // ruche des réplicateurs : seul le disrupteur la blesse ; un coup sans effet l'alerte quand même
    let mut dmg = crate::nature::replicator_damage(w, w.buildings[b].kind == B_HIVE, true, dmg);
    if raw > 0 {
        crate::postures::note_building_hit(w, b);
        let (cx, cy) = w.buildings[b].center();
        let o = w.buildings[b].owner;
        w.note_attacked(o, attacker, cx, cy, false, true);
        if w.team_of(o) == crate::nature::NATURE_TEAM && w.team_of(attacker) != crate::nature::NATURE_TEAM {
            // un nid durcit avec l'évolution
            if w.buildings[b].kind == B_NEST {
                dmg = crate::nature::nest_damage(w, dmg);
            }
            let r = w.building_ref(b);
            crate::nature::on_hit(w, cx, cy, r, attacker);
        }
    }
    let dmg = crate::souche::building_damage(w, b, dmg);
    // ronce de la Souche : elle déchire qui la mord
    if w.buildings[b].kind == B_BRAMBLE {
        let o = w.buildings[b].owner;
        crate::essaim::thorns(w, dmg, o);
    }
    let dmg = crate::ameliorations::building_armor(&w.buildings[b], dmg);
    // mur ou portail réactif : une part du tir direct revient au tireur
    if is_reactive_wall(w.buildings[b].kind) && w.buildings[b].complete() {
        let o = w.buildings[b].owner;
        reflect(w, dmg, o);
    }
    let tick = w.tick;
    let bb = &mut w.buildings[b];
    bb.hp -= dmg;
    // coup reçu : pas de réparation avant buildings::REPAIR_LOCK
    if dmg > 0 {
        bb.hurt_at = tick.max(1);
    }
    if bb.hp <= 0 {
        w.dead_buildings.push(b as u32);
        // un bâtiment détruit sur le terreau de la Souche est digéré
        let (cx, cy, o) = (w.buildings[b].center().0, w.buildings[b].center().1, w.buildings[b].owner);
        crate::souche::digest(w, cx, cy, o, 1);
        // dévoré par un réplicateur : un autre naît sur place
        if w.team_of(w.buildings[b].owner) != crate::nature::NATURE_TEAM {
            let (cx, cy) = w.buildings[b].center();
            crate::nature::building_killed(w, cx, cy);
            let kind = w.buildings[b].kind;
            crate::repli::building_razed(w, kind);
        }
    }
}

fn hit_ref(w: &mut World, t: u32, dmg: i32, owner: u8, stun: u16) {
    // tir parti avant que le charme commence : il n'atteint pas le nid apprivoisé ni sa horde calmée
    if crate::nature::spared(w, t, w.team_of(owner)) {
        return;
    }
    if let Some(u) = w.unit(t) {
        damage_unit(w, u, dmg, owner);
        if stun > 0 {
            w.units.cold[u].stun = w.units.cold[u].stun.max(stun);
        }
    } else if let Some(b) = w.building(t) {
        damage_building(w, b, dmg, owner);
        if stun > 0 {
            w.buildings[b].stun = w.buildings[b].stun.max(stun);
        }
    }
}

/// Dégâts de zone. `all` : touche aussi les alliés (explosions, missiles stratégiques), avec des dégâts dégressifs.
pub fn area_damage(w: &mut World, x: i32, y: i32, r: i32, dmg: i32, owner: u8, mask: u8, all: bool) {
    area_damage_with(w, x, y, r, dmg, owner, mask, all, all);
}

/// Dégâts de zone. `falloff` : pleins au point d'impact, la moitié au bord de la zone et au-delà (une unité est
/// touchée tant que la zone atteint son rayon) ; sinon pleins partout.
/// Une base posée (Cité des Anciens, Arche déployée) est une unité et, par son emprise au sol, un bâtiment : le même corps,
/// que le souffle blesse une fois. S'il atteint les deux, la plus forte des deux valeurs compte.
#[allow(clippy::too_many_arguments)]
pub fn area_damage_with(w: &mut World, x: i32, y: i32, r: i32, dmg: i32, owner: u8, mask: u8, all: bool, falloff: bool) {
    let team = w.team_of(owner);
    let r = r.max(32);
    let r2 = (r as i64) * (r as i64);
    // dégâts à la distance dont voici le carré
    let at = |d2: i64| if falloff { (dmg as i64 * (2 * r2 - d2.min(r2)) / (2 * r2)) as i32 } else { dmg };
    // unité que cette zone peut blesser, la distance mise à part
    let open = |units: &Units, players: &[Player], o: usize| {
        if !units.alive[o] || units.cold[o].carried_by != NONE || (!all && players[units.owner[o] as usize].team == team) {
            return false;
        }
        // bête calmée par une Reine de l'équipe (nid qu'elle apprivoise) : épargnée
        let calm = units.cold[o].calm;
        if !all && calm != 0 && players.get(calm as usize - 1).is_some_and(|p| p.team == team) {
            return false;
        }
        if crate::units::layer_of(units, o) == Layer::Air { mask & M_AIR != 0 || all } else { mask & (M_SURF | M_SUB) != 0 }
    };
    let mut hits: Vec<(usize, i32)> = Vec::new();
    {
        let units = &w.units;
        let players = &w.players;
        w.grid.fine.query(x, y, r + 320, |o| {
            // (grandes unités à composants : plus bas)
            if crate::composants::planned(units.kind[o]) || !open(units, players, o) {
                return;
            }
            let rr = r + crate::ameliorations::radius(units, o);
            let d2 = dist2(x, y, units.x[o], units.y[o]);
            if d2 <= (rr as i64) * (rr as i64) {
                hits.push((o, at(d2)));
            }
        });
    }
    // bâtiments atteints, et bases posées, au nom de leur emprise
    let mut bh: Vec<(usize, i32)> = Vec::new();
    for (o, d) in hits {
        match crate::ancrage::dock_of(w, o) {
            Some(b) => bh.push((b, d)),
            None => damage_unit(w, o, d, owner),
        }
    }
    // grandes unités : touchées dès que le souffle atteint leur coque, loin de la case de leur centre où la grille les range
    for k in 0..w.giants.len() {
        let o = w.giants[k] as usize;
        if !crate::composants::near(w, o, x, y, r) || !open(&w.units, &w.players, o) {
            continue;
        }
        let d2 = crate::composants::gap2(w, o, x, y);
        if d2 > r2 {
            continue;
        }
        if let Some(b) = crate::legataires::dock_of(w, o) {
            bh.push((b, at(d2)));
            continue;
        }
        w.hit_blast = Some((x, y, r));
        damage_unit(w, o, at(d2), owner);
        w.hit_blast = None;
    }
    if mask & M_SURF != 0 || all {
        w.grid.query_buildings(x, y, r + 4 * TILE, |b| {
            let bb = &w.buildings[b];
            if !bb.alive || (!all && w.team_of(bb.owner) == team) {
                return;
            }
            // nid qu'une Reine de l'équipe apprivoise : épargné
            if !all && bb.kind == B_NEST && crate::nature::tamed_by_team(w, b, team) {
                return;
            }
            let (bw, bhh) = bb.size();
            let nx = x.clamp(bb.x * TILE, (bb.x + bw) * TILE);
            let ny = y.clamp(bb.y * TILE, (bb.y + bhh) * TILE);
            let d2 = dist2(x, y, nx, ny);
            if d2 <= r2 {
                bh.push((b, at(d2)));
            }
        });
        // petits éléments : tapis et bras
        let rt = r / TILE + 1;
        let (cx, cy) = (x / TILE, y / TILE);
        for ty in (cy - rt).max(0)..=(cy + rt).min(w.map.h - 1) {
            for tx in (cx - rt).max(0)..=(cx + rt).min(w.map.w - 1) {
                let o = w.map.occ[w.map.idx(tx, ty)];
                if o == 0 {
                    continue;
                }
                let b = (o - 1) as usize;
                let bb = &w.buildings[b];
                if !matches!(bb.def().class, BClass::Belt | BClass::Inserter) || (!all && w.team_of(bb.owner) == team) {
                    continue;
                }
                if dist2(x, y, tx * TILE + TILE / 2, ty * TILE + TILE / 2) <= r2 {
                    bh.push((b, dmg / 2));
                }
            }
        }
    }
    // (base posée, atteinte comme unité et par son emprise : la plus forte valeur passe devant, l'autre tombe)
    bh.sort_unstable_by_key(|&(b, d)| (b, std::cmp::Reverse(d)));
    bh.dedup_by_key(|e| e.0);
    // (emprise d'une Cité : le souffle va à la Cité, et à ses composants)
    w.hit_blast = Some((x, y, r));
    for (b, d) in bh {
        damage_building(w, b, d, owner);
    }
    w.hit_blast = None;
}

pub fn update_projectiles(w: &mut World) {
    let mut i = 0;
    while i < w.projectiles.len() {
        let p = w.projectiles[i];
        if p.special == 255 {
            w.projectiles.swap_remove(i);
            continue;
        }
        let mut p = p;
        if p.special == SPECIAL_BEAM {
            if beam_tick(w, &mut p) {
                w.projectiles[i] = p;
                i += 1;
            } else {
                w.projectiles.swap_remove(i);
            }
            continue;
        }
        p.t += 1;
        // (en vol, une roquette se recale sur l'unité ou le bâtiment visé comme un missile : comportement d'avant
        // Proj::Rocket, gardé pour ne pas changer l'équilibre des salves)
        let homing = p.special == 0 && matches!(WEAPONS[p.weapon as usize].proj, Proj::Missile | Proj::Rocket | Proj::Torpedo);
        // (un tir au sol garde son point : sa référence n'est ni une unité ni un bâtiment)
        if homing && p.target & GROUND_TARGET == 0 {
            if let Some((tx, ty)) = crate::composants::point(w, p.target, p.part).or_else(|| w.ref_pos(p.target)) {
                p.tx = tx;
                p.ty = ty;
            } else if p.weapon as usize == W_DRONE && p.target != NONE {
                // drone des Anciens : sa cible a disparu, il en prend une autre tout près
                crate::legataires::munitions::retarget(w, &mut p);
            }
        }
        if p.t < p.total {
            w.projectiles[i] = p;
            i += 1;
            continue;
        }
        if p.weapon as usize == W_DRONE && p.special == 0 {
            // drone des Anciens : il inflige ses dégâts, perd autant de points de vie, et repart s'il lui en reste
            w.shooter = p.src;
            w.hit_from = (p.x0, p.y0);
            w.hit_weapon = p.weapon;
            w.hit_part = p.part;
            let on = crate::legataires::munitions::strike(w, &mut p);
            w.shooter = NONE;
            w.hit_from = (i32::MIN, 0);
            w.hit_part = 0;
            w.hit_weapon = 255;
            if on {
                w.projectiles[i] = p;
                i += 1;
            } else {
                w.projectiles.swap_remove(i);
            }
            continue;
        }
        w.projectiles.swap_remove(i);
        w.shooter = p.src;
        w.hit_from = (p.x0, p.y0);
        w.hit_weapon = p.weapon;
        w.hit_part = p.part;
        impact(w, &p);
        w.shooter = NONE;
        w.hit_from = (i32::MIN, 0);
        w.hit_part = 0;
        w.hit_weapon = 255;
    }
}

/// Un tick de rayon prolongé : il suit sa source et sa cible et inflige ses dégâts. Quand la cible
/// meurt ou sort de portée, le rayon balaie vers la cible la plus proche pour le reste de sa durée.
/// Faux quand il s'éteint : durée écoulée, source détruite ou paralysée, plus aucune cible.
fn beam_tick(w: &mut World, p: &mut Projectile) -> bool {
    p.t += 1;
    if p.t > p.total {
        return false;
    }
    if p.src != NONE {
        let Some(s) = w.unit(p.src) else { return false };
        if w.units.cold[s].stun > 0 {
            return false;
        }
        p.x0 = w.units.x[s];
        p.y0 = w.units.y[s];
    }
    let wd = &WEAPONS[p.weapon as usize];
    let team = w.team_of(p.owner);
    let reach = ((wd.range + 2) * TILE) as i64;
    // (rayon tiré sur la bulle d'une Cité, depuis son bord : il porte tant que l'unité la touche ; legataires/dome.rs)
    let dome = if w.domes.is_empty() { None } else { w.unit(p.src).and_then(|s| crate::legataires::dome::touched(w, s)) };
    let (sx, sy) = (p.x0, p.y0);
    let in_reach = |w: &World, t: u32, part: u8| {
        let (tx, ty) = target_point(w, t)?;
        // (grande unité : la portée compte jusqu'à sa coque, et le rayon suit le composant visé)
        let hull = crate::composants::point(w, t, part);
        let reach = reach + hull.and_then(|_| w.unit(t)).map_or(0, |u| udef(w.units.kind[u]).radius as i64);
        (dome == Some(t) || dist2(sx, sy, tx, ty) <= reach * reach).then(|| hull.unwrap_or((tx, ty)))
    };
    let pos = match in_reach(w, p.target, p.part) {
        Some(q) => q,
        None => {
            // cible perdue : la suivante (pas pour un tir au sol ni pour un bâtiment sans unité porteuse)
            if p.src == NONE || (p.target & GROUND_TARGET != 0 && p.target != NONE) {
                return false;
            }
            let t = find_target(w, team, p.weapon as usize, p.x0, p.y0);
            let part = crate::composants::aim(w, p.owner, p.src, p.weapon as usize, p.x0, p.y0, t).map_or(0, |a| a.0);
            let Some(q) = in_reach(w, t, part) else { return false };
            p.target = t;
            p.part = part;
            p.h1 = shot_height(w, t) + crate::composants::height(w, t, part);
            q
        }
    };
    p.tx = pos.0;
    p.ty = pos.1;
    if !passes_over_shields(w, p.target, wd) && shield_absorb(w, team, p.x0, p.y0, p.tx, p.ty, p.dmg, from_air(w, p.src, wd), p.src, p.weapon) {
        return true;
    }
    w.shooter = p.src;
    w.hit_from = (p.x0, p.y0);
    w.hit_weapon = p.weapon;
    w.hit_part = p.part;
    if p.aoe > 0 {
        area_damage(w, p.tx, p.ty, p.aoe, p.dmg, p.owner, wd.mask, false);
    } else {
        hit_ref(w, p.target, p.dmg, p.owner, wd.stun);
    }
    w.shooter = NONE;
    w.hit_from = (i32::MIN, 0);
    w.hit_part = 0;
    w.hit_weapon = 255;
    if p.weapon == W_MASTIFF_GRAPPLE {
        crate::troupeau::reel(w, p.src, p.target);
    }
    true
}

/// Étourdit les ennemis de la zone de l'arme `wi` du joueur `owner` autour de (x, y) qu'elle peut viser (les avions
/// au-dessus passent) ; rien pour une arme qui n'étourdit pas.
fn stun_area(w: &mut World, owner: u8, wi: usize, x: i32, y: i32) {
    let wd = &WEAPONS[wi];
    if wd.stun == 0 {
        return;
    }
    let team = w.team_of(owner);
    let r2 = (wd.aoe as i64).pow(2);
    let mut stun_u = Vec::new();
    let units = &w.units;
    w.grid.fine.query(x, y, wd.aoe + 320, |o| {
        if units.alive[o] && !crate::composants::planned(units.kind[o]) && dist2(x, y, units.x[o], units.y[o]) <= r2 {
            stun_u.push(o);
        }
    });
    // (grandes unités : dès que l'onde atteint leur coque)
    stun_u.extend(w.giants.iter().map(|&o| o as usize).filter(|&o| crate::composants::near(w, o, x, y, wd.aoe) && crate::composants::gap2(w, o, x, y) <= r2));
    for o in stun_u {
        // (l'arc paralysant du Berger ne paralyse pas un géant)
        if wi == W_SHEPHERD_ARC as usize && udef(w.units.kind[o]).tier == 6 {
            continue;
        }
        if w.team_of(w.units.owner[o]) != team && layer_mask(w, o) & wd.mask != 0 {
            w.units.cold[o].stun = w.units.cold[o].stun.max(wd.stun);
        }
    }
    let mut stun_b = Vec::new();
    w.grid.query_buildings(x, y, wd.aoe, |b| stun_b.push(b));
    for b in stun_b {
        if wd.mask & M_SURF != 0 && w.buildings[b].alive && w.team_of(w.buildings[b].owner) != team {
            w.buildings[b].stun = w.buildings[b].stun.max(wd.stun);
        }
    }
}

/// Un coup direct arrivé en (x, y) touche-t-il l'unité `u` ? À 96 sous-unités près, l'écart des tirs d'une salve.
pub(crate) fn on_target(w: &World, u: usize, x: i32, y: i32) -> bool {
    if crate::composants::planned(w.units.kind[u]) {
        return crate::composants::gap2(w, u, x, y) <= 96 * 96;
    }
    let r = crate::ameliorations::radius(&w.units, u) + 96;
    dist2(w.units.x[u], w.units.y[u], x, y) <= (r as i64) * (r as i64)
}

fn impact(w: &mut World, p: &Projectile) {
    let team = w.team_of(p.owner);
    match p.special {
        1 => {
            w.ev(EV_EXPLOSION, p.tx, p.ty, 25 * TILE, boom(3, 20_000));
            area_damage(w, p.tx, p.ty, 25 * TILE, 20000, p.owner, M_SURF | M_AIR | M_SUB, true);
            return;
        }
        2 => {
            w.ev(EV_EXPLOSION, p.tx, p.ty, 6 * TILE, boom(2, 3000));
            area_damage(w, p.tx, p.ty, 6 * TILE, 6000, p.owner, M_SURF, true);
            return;
        }
        _ => {}
    }
    let wd = &WEAPONS[p.weapon as usize];
    if !passes_over_shields(w, p.target, wd) && shield_absorb(w, team, p.x0, p.y0, p.tx, p.ty, p.dmg, from_air(w, p.src, wd), p.src, p.weapon) {
        return;
    }
    let size = if p.aoe > 0 { p.aoe } else { 64 };
    // (une cible en vol : l'explosion à sa hauteur, bits 16 et suivants de la taille)
    w.ev(EV_EXPLOSION, p.tx, p.ty, size | (p.h1 as i32) << 16, boom(if p.aoe > 600 { 1 } else { 0 }, p.dmg));
    if p.aoe > 0 {
        // acide de la Souche : flaque
        if wd.proj == Proj::Spit {
            crate::essaim::spill_from(w, p.weapon, p.owner, p.tx, p.ty);
        }
        // crachat du cracheur : plein effet au point d'impact, moitié autour (voir races.md)
        area_damage_with(w, p.tx, p.ty, p.aoe, p.dmg, p.owner, wd.mask, false, is_spitter_weapon(p.weapon));
        stun_area(w, p.owner, p.weapon as usize, p.tx, p.ty);
        return;
    }
    // coup direct : la cible doit encore être là
    if let Some(u) = w.unit(p.target) {
        if on_target(w, u, p.tx, p.ty) {
            damage_unit(w, u, p.dmg, p.owner);
            if wd.stun > 0 {
                w.units.cold[u].stun = w.units.cold[u].stun.max(wd.stun);
            }
            // aiguillon de l'ichneumon : il pond dans sa cible (essaim::parasitize)
            if p.weapon == W_ICHNEUMON {
                crate::essaim::parasitize(w, p.target, p.owner);
            }
        }
    } else if let Some(b) = w.building(p.target) {
        damage_building(w, b, p.dmg, p.owner);
    }
}

/// Défense antimissile : abat les missiles stratégiques qui visent sa zone.
pub fn antimissile(w: &mut World, b: usize) {
    if w.buildings[b].ammo == 0 {
        return;
    }
    let (cx, cy) = w.buildings[b].center();
    let team = w.team_of(w.buildings[b].owner);
    for i in 0..w.projectiles.len() {
        let p = w.projectiles[i];
        if p.special == 1 && w.team_of(p.owner) != team && p.t * 2 >= p.total && dist2(cx, cy, p.tx, p.ty) <= (45 * TILE as i64).pow(2) {
            w.projectiles[i].special = 255;
            w.buildings[b].ammo -= 1;
            let px = p.x0 + (p.tx - p.x0) * p.t as i32 / p.total.max(1) as i32;
            let py = p.y0 + (p.ty - p.y0) * p.t as i32 / p.total.max(1) as i32;
            w.ev(EV_INTERCEPT, cx, cy, px, py);
            return;
        }
    }
}

/// Supprime les unités et bâtiments détruits ; gère les explosions et l'élimination.
pub fn cleanup_dead(w: &mut World) {
    let mut guard = 0;
    loop {
        guard += 1;
        let mut du = std::mem::take(&mut w.dead_units);
        let mut db = std::mem::take(&mut w.dead_buildings);
        if (du.is_empty() && db.is_empty()) || guard > 50 {
            break;
        }
        du.sort_unstable();
        du.dedup();
        db.sort_unstable();
        db.dedup();
        for s in du {
            let s = s as usize;
            if !w.units.alive[s] {
                continue;
            }
            kill_unit(w, s);
        }
        for b in db {
            let b = b as usize;
            if !w.buildings[b].alive {
                continue;
            }
            let (cx, cy) = w.buildings[b].center();
            let kind = w.buildings[b].kind;
            let owner = w.buildings[b].owner;
            let (bw, bh) = w.buildings[b].size();
            w.ev(EV_BUILDING_DIED, cx, cy, kind as i32, owner as i32);
            // Transhumants : butin pour le pillard le plus proche
            crate::transhumants::loot_building(w, b);
            w.ev(EV_EXPLOSION, cx, cy, bw.max(bh) * TILE / 2, boom(0, bdef(kind).hp / 10));
            // bâtiment terminé d'un joueur encore en jeu : fantôme à reconstruire par ses ingénieurs
            // (un nid de la faune ne se reconstruit pas et ne laisse pas d'épave)
            let fauna = w.team_of(owner) == crate::nature::NATURE_TEAM;
            if w.buildings[b].complete() && w.players[owner as usize].alive && !fauna {
                buildings::add_ghost(w, b);
            }
            // décombres : son équipe ne rebâtit rien sur son emprise avant un moment (buildings::DEBRIS_TICKS)
            if w.players[owner as usize].alive && !fauna {
                buildings::add_debris(w, b);
            }
            // chantier rendu au joueur à moitié ? non : perdu
            buildings::remove_building(w, b, !fauna);
            if kind == B_CRYSTAL_REACTOR {
                w.ev(EV_EXPLOSION, cx, cy, 15 * TILE, boom(3, 20_000));
                area_damage(w, cx, cy, 15 * TILE, 8000, owner, M_SURF | M_AIR, true);
            }
        }
    }
    check_victory(w);
}

/// Expérience : l'unité qui a porté le dernier coup gagne les points de vie de sa victime ;
/// un niveau tous les deux fois ses propres points de vie détruits (5 niveaux au plus).
fn credit_kill(w: &mut World, victim: usize) {
    let Some(k) = w.unit(w.units.cold[victim].last_hit) else { return };
    // tourelle d'une Arche : c'est l'Arche qui gagne l'expérience
    let k = if crate::ameliorations::is_turret(w.units.kind[k]) { w.unit(w.units.cold[k].parent).unwrap_or(k) } else { k };
    if w.team_of(w.units.owner[k]) == w.team_of(w.units.owner[victim]) {
        return;
    }
    // (Chimère : à la mesure de sa fusion)
    let hp_of = |w: &World, u: usize| if w.units.kind[u] == U_CHIMERA { crate::chimere::base_hp(w, u) } else { udef(w.units.kind[u]).hp };
    let gain = hp_of(w, victim).max(1) as u32;
    let own = hp_of(w, k).max(1) as u32;
    // Transhumants : un ennemi détruit donne des relevés
    let (killer, tier) = (w.units.owner[k], udef(w.units.kind[victim]).tier);
    crate::transhumants::kill_credit(w, killer, tier);
    crate::transhumants::loot_unit(w, killer, k, victim);
    crate::essaim::devour(w, k, gain as i32);
    let c = &mut w.units.cold[k];
    c.xp = c.xp.saturating_add(gain);
    let lvl = ((c.xp / (2 * own)) as u8).min(MAX_LVL);
    if lvl > c.lvl {
        c.lvl = lvl;
        // montée de niveau : points de vie maximum relevés et soin partiel
        crate::composants::heal(w, k, w.max_hp(k) / 4);
        let (x, y) = (w.units.x[k], w.units.y[k]);
        w.ev(EV_PROMOTED, x, y, lvl as i32, w.units.owner[k] as i32);
    }
}

fn kill_unit(w: &mut World, s: usize) {
    credit_kill(w, s);
    // Chimère : sang explosif ; cocon ou Chimère : la fusion est oubliée
    crate::chimere::on_death(w, s);
    let kind = w.units.kind[s];
    let owner = w.units.owner[s];
    let (x, y) = (w.units.x[s], w.units.y[s]);
    // ponte d'un ichneumon : relue avant que l'emplacement ne soit libéré (les rongeurs naissent à la fin)
    let (parasite, parasite_by, facing) = (w.units.cold[s].parasite, w.units.cold[s].parasite_by, w.units.facing[s]);
    let def = udef(kind);
    w.ev(EV_UNIT_DIED, x, y, kind as i32, owner as i32);
    // un œuf ou une chrysalide de la Souche crève sans exploser ; une unité avalée par un ver des dunes disparaît
    let swallowed = crate::ver::swallowed(w, s);
    // mine IEM qui a sauté : l'impulsion tient lieu d'explosion
    let spent = crate::mine::spent(w, s);
    if !crate::ponte::is_egg(kind) && !crate::metamorphose::is_chrysalis(kind) && !swallowed && !spent {
        // (un avion explose en vol : sa hauteur dans les bits 16 et suivants de la taille)
        w.ev(EV_EXPLOSION, x, y, (def.radius * 2) | (unit_height(kind) as i32) << 16, boom(if def.tier == 6 { 2 } else { 0 }, def.hp / 10));
    }
    // passagers : ceux de la Cité des Anciens sortent autour d'elle ; ceux d'un autre transport meurent avec lui ; les
    // chariots à bord d'une Arche sortent autour d'elle après le souffle de son explosion (arche_bord.rs)
    if crate::legataires::is_cite(kind) {
        crate::units::unload_all(w, s);
    }
    let ark_carts = if kind == U_ARK { std::mem::take(&mut w.units.cold[s].cargo) } else { Vec::new() };
    let cargo = std::mem::take(&mut w.units.cold[s].cargo);
    for c in cargo {
        if let Some(cs) = w.unit(c) {
            w.units.cold[cs].carried_by = NONE;
            w.units.hp[cs] = 0;
            w.dead_units.push(cs as u32);
        }
    }
    let parent = w.units.cold[s].parent;
    if let Some(p) = w.unit(parent) {
        w.units.cold[p].children = w.units.cold[p].children.saturating_sub(1);
    }
    crate::units::clear_orders(w, s);
    w.units.alive[s] = false;
    w.units.free.push(s as u32);
    w.players[owner as usize].unit_count = w.players[owner as usize].unit_count.saturating_sub(1);
    if !spent {
        w.players[owner as usize].losses += 1;
    }
    // une bête de la faune ne laisse pas d'épave, un organisme de la Souche non plus
    // (unité de combat ou chariot des Transhumants : épave récupérable, que le mécano ramène, voir mecano.rs)
    let layer = crate::units::layer_of(&w.units, s);
    // (un bâtiment de dalle des Anciens non plus : il tombe avec sa dalle, legataires/batiments.rs)
    if (layer != Layer::Air || def.tier == 6) && w.team_of(owner) != crate::nature::NATURE_TEAM && !def.bio && !swallowed && !crate::mine::is_mine(kind) && kind != U_L_DALLE && !crate::mecano::drop_hulk(w, s, (def.radius / TILE + 1) as u8) {
        let rot = w.units.facing[s];
        w.spawn_wreck(x, y, def.cost, (def.radius / TILE + 1) as u8, kind + 1, rot);
    }
    crate::mecano::on_death(w, s);
    // vessie qui éclate, sang acide
    crate::essaim::on_death(w, kind, owner, x, y);
    // cadavre tombé sur le terreau de la Souche : digéré
    if layer != Layer::Air {
        crate::souche::digest(w, x, y, owner, def.tier);
    }
    if def.commander {
        // (Cité des Anciens : ses bâtiments de dalle disparaissent avec elle, avant le souffle)
        if let Some(k) = crate::legataires::cite_of(w, s) {
            crate::legataires::batiments::units_gone(w, k);
        }
        w.ev(EV_EXPLOSION, x, y, 12 * TILE, boom(3, 5000));
        area_damage(w, x, y, 12 * TILE, 6000, owner, M_SURF, true);
        // un joueur ne tombe qu'avec son dernier commandant (Transhumants : plusieurs Arches) ; sinon le suivant
        // (plus petite case d'unité) devient son commandant
        match next_commander(w, owner, s) {
            Some(n) => {
                if w.unit(w.players[owner as usize].commander).is_none_or(|c| c == s) {
                    w.players[owner as usize].commander = w.unit_id(n);
                }
            }
            None => eliminate(w, owner),
        }
    }
    if !ark_carts.is_empty() {
        w.units.cold[s].cargo = ark_carts;
        crate::units::unload_all(w, s);
    }
    // unité parasitée par un ichneumon : des rongeurs sortent de la carcasse (après tout le reste : ils peuvent reprendre
    // l'emplacement libéré)
    crate::essaim::parasite_hatch(w, kind, parasite, parasite_by, x, y, facing);
}

/// Un autre commandant vivant du joueur `p` que l'unité `dead` (plus petite case d'unité), s'il en a un.
pub fn next_commander(w: &World, p: u8, dead: usize) -> Option<usize> {
    (0..w.units.alive.len()).find(|&o| o != dead && w.units.alive[o] && w.units.owner[o] == p && w.units.hp[o] > 0 && udef(w.units.kind[o]).commander)
}

pub fn eliminate(w: &mut World, p: u8) {
    if !w.players[p as usize].alive {
        return;
    }
    w.players[p as usize].alive = false;
    w.ev(EV_ELIMINATED, p as i32, 0, 0, 0);
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == p && w.units.hp[s] > 0 {
            w.units.hp[s] = 0;
            w.dead_units.push(s as u32);
        }
    }
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && w.buildings[b].owner == p && w.buildings[b].hp > 0 {
            w.buildings[b].hp = 0;
            w.dead_buildings.push(b as u32);
        }
    }
}

fn check_victory(w: &mut World) {
    // une mission de campagne décide elle-même de sa fin (campagne::update)
    if w.winner != -1 || w.campaign.mission != 0 {
        return;
    }
    // la faune ne compte pas : elle ne gagne ni ne perd
    let fauna = crate::nature::NATURE_TEAM;
    let mut teams: Vec<u8> = w.players.iter().filter(|p| p.alive && p.team != fauna).map(|p| p.team).collect();
    teams.sort_unstable();
    teams.dedup();
    let distinct_start = {
        let mut t: Vec<u8> = w.players.iter().filter(|p| p.team != fauna).map(|p| p.team).collect();
        t.sort_unstable();
        t.dedup();
        t.len()
    };
    if distinct_start < 2 {
        // partie d'entraînement : se termine si le joueur meurt
        if teams.is_empty() {
            w.winner = -2;
            w.ev(EV_GAME_OVER, -2, 0, 0, 0);
        }
        return;
    }
    if teams.len() <= 1 {
        w.winner = teams.first().map(|&t| t as i32).unwrap_or(-2);
        let wv = w.winner;
        w.ev(EV_GAME_OVER, wv, 0, 0, 0);
    }
}

/// Vision, radar et détection par équipe, sur une grille de 4x4 cases.
pub fn update_visibility(w: &mut World) {
    if !w.fog {
        // sans brouillard : toute la carte est vue, une fois pour toutes
        for v in w.vis.iter_mut() {
            if v.iter().any(|&c| c != VIS_ALL) {
                v.fill(VIS_ALL);
            }
        }
        return;
    }
    let vw = w.vis_w;
    for v in w.vis.iter_mut() {
        for c in v.iter_mut() {
            *c &= 8;
        }
    }
    // relevés à ce passage, par équipe : une case de vision découverte sur quatre (Transhumants)
    let mut found = vec![0u32; w.vis.len()];
    // Tampons déjà posés à ce passage (cache à accès direct : équipe, bit, case du centre -> rayon en cases de vision).
    // Un tampon de même équipe, même bit et même centre, d'un rayon au plus égal, ne changerait rien (les bits ne
    // font que s'ajouter pendant le passage) et ne découvrirait rien : il est sauté. Dans une bataille, des dizaines
    // d'unités partagent une case de 4 × 4 et le même rayon. Une collision du cache ne fait que rater un saut.
    let mut done = [(u64::MAX, 0i32); 4096];
    let mut stamp = |vis: &mut Vec<u8>, team: usize, x: i32, y: i32, r_tiles: i32, bit: u8| -> u32 {
        if r_tiles <= 0 {
            return 0;
        }
        let mut new = 0;
        let cx = x / (4 * TILE);
        let cy = y / (4 * TILE);
        let rc = (r_tiles + 3) / 4;
        let key = (team as u64) << 48 | (bit as u64) << 40 | (cy as u32 as u64) << 20 | cx as u32 as u64 & 0xf_ffff;
        let slot = (cx.wrapping_mul(31) ^ cy.wrapping_mul(1021) ^ (bit as i32).wrapping_mul(127) ^ (team as i32).wrapping_mul(7)) as usize & 4095;
        if done[slot].0 == key && done[slot].1 >= rc {
            return 0;
        }
        done[slot] = (key, rc);
        let r2 = (rc * rc + rc) as i64;
        for dy in -rc..=rc {
            let yy = cy + dy;
            if yy < 0 || yy >= vw {
                continue;
            }
            for dx in -rc..=rc {
                let xx = cx + dx;
                if xx < 0 || xx >= vw || (dx * dx + dy * dy) as i64 > r2 {
                    continue;
                }
                let c = &mut vis[(yy * vw + xx) as usize];
                // une case sur quatre vaut un relevé (voir transhumants::explored)
                if bit & 8 != 0 && *c & 8 == 0 {
                    new += ((xx | yy) & 1 == 0) as u32;
                }
                *c |= bit;
            }
        }
        new
    };
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        let team = w.players[w.units.owner[s] as usize].team as usize;
        if team >= w.vis.len() {
            continue;
        }
        let k = w.units.kind[s];
        let d = udef(k);
        let (x, y) = (w.units.x[s], w.units.y[s]);
        // Transhumants : radar, vision et brouillage selon les améliorations
        let (vision, radar, jam) = (crate::ameliorations::unit_vision(w, s), crate::ameliorations::unit_radar(w, s), crate::ameliorations::unit_jam(w, s));
        let near = crate::troupeau::near_vision(w, s);
        let vis = &mut w.vis[team];
        found[team] += stamp(vis, team, x, y, vision, 1 | 8);
        // détection rapprochée : un commando camouflé est repéré à quelques cases
        if d.vision > 0 {
            stamp(vis, team, x, y, near, VIS_NEAR);
        }
        if jam > 0 {
            stamp(vis, team, x, y, jam, VIS_JAM);
        }
        let deployed_sonde = k == U_SONDE && w.units.cold[s].deployed;
        if radar > 0 && (k != U_SONDE || deployed_sonde) {
            stamp(vis, team, x, y, radar, 2);
        }
        if deployed_sonde {
            stamp(vis, team, x, y, 25, 4);
        } else if d.layer == Layer::Naval || d.layer == Layer::Sub {
            stamp(vis, team, x, y, if d.radius > 400 || k == U_HUNTER_SUB { 30 } else { 18 }, 4);
        }
    }
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive {
            continue;
        }
        let def = bb.def();
        // balise sismique des Transhumants : vraie détection (bit 4), rien d'autre
        if bb.kind == B_T_BEACON {
            let team = w.players[bb.owner as usize].team as usize;
            if bb.complete() && team < w.vis.len() {
                let (x, y) = bb.center();
                stamp(&mut w.vis[team], team, x, y, crate::guerilla::BEACON_DETECT, 4);
            }
            continue;
        }
        let mod_radar = if bb.mods != 0 && bb.complete() { crate::ameliorations::building_radar(bb) } else { 0 };
        if def.vision == 0 && def.radar == 0 && mod_radar == 0 {
            continue;
        }
        let team = w.players[bb.owner as usize].team as usize;
        if team >= w.vis.len() {
            continue;
        }
        let (x, y) = bb.center();
        let vis = &mut w.vis[team];
        found[team] += stamp(vis, team, x, y, def.vision, 1 | 8);
        if def.vision > 0 {
            stamp(vis, team, x, y, 3, VIS_NEAR);
        }
        if def.radar > 0 && bb.complete() && bb.working {
            stamp(vis, team, x, y, def.radar, 2);
        }
        if mod_radar > 0 {
            stamp(vis, team, x, y, mod_radar, 2);
        }
    }
    // Anciens : zone que montre un satellite de veille (vue, radar, détection)
    for k in 0..w.cites.len() {
        let Some((x, y, r, p)) = crate::legataires::orbite::watch(w, k) else { continue };
        let team = w.players[p as usize].team as usize;
        if let Some(vis) = w.vis.get_mut(team) {
            stamp(vis, team, x, y, r, 1 | 2 | 4 | 8 | VIS_NEAR);
        }
    }
    if w.tick > 0 {
        for (team, n) in found.into_iter().enumerate() {
            crate::transhumants::explored(w, team, n);
        }
    }
}
