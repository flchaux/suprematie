//! Composants des grandes unités et dégâts localisés (docs/spec/contenu.md, « Composants des grandes unités »).
//! - Une grande unité a un plan (`plan`, tables de plans.rs). Sa coque a ses points de vie (`Units::hp`), et chacun de ses
//!   composants a les siens, qui montent avec ceux de la coque (`max`).
//! - Un tir vise un endroit de l'unité, celui d'un composant, et y va vraiment (`aim`, `point`). Sans consigne, c'en est
//!   un du côté du tireur, tiré au sort et gardé AIM_TICKS ticks (`spot`). Avec l'ordre O_PART, tous les tirs du joueur
//!   vont à ce qu'il a désigné (`UnitCold::marks`) : un composant, tous ceux d'une sorte, toutes les armes, ou la coque
//!   seule. La désignation s'efface quand tout ce qu'elle couvre est détruit.
//! - Un bouclier encaisse d'abord. Ce qui passe se partage (`absorb`) : la moitié pour le composant touché, l'autre pour la
//!   coque. Une explosion partage sa moitié entre les composants qu'elle couvre. La coque prend tout là où le composant est
//!   déjà détruit, quand le tir ne vise qu'elle, et ce qu'un composant ne peut plus encaisser : aucun dégât ne se perd.
//! - Un composant à zéro est détruit (`UnitCold::parts_down`), et l'unité perd ce qu'il faisait (`Role`). Un canon a le rang
//!   de son arme dans `UnitDef::weapons` : détruit, il ne tire plus (combat::unit_weapons).
//! - Ce qui rend des points de vie à l'unité en rend autant, en proportion, à chaque composant (`heal`). Un composant
//!   détruit reprend du service à BACK_PM ‰ de ses points de vie.

pub mod plans;

use crate::data::*;
use crate::fixed::{dist2, isqrt, TILE};
use crate::rng::hash3;
use crate::world::*;
pub use plans::plan;

/// Ce que fait une sorte de composants : ce que l'unité perd avec eux.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Role {
    /// un canon de l'unité
    Gun,
    /// forge à drones des Anciens : plus de drones fabriqués à bord (legataires/munitions.rs)
    Forge,
    /// hangar du vaisseau amiral : ses places (legataires/porteur.rs)
    Hangar,
    /// bouclier de l'unité, ou sa bulle (ameliorations::unit_shield)
    Shield,
    /// propulseurs, pattes… : la vitesse baisse avec chacun (`speed_pct`)
    Drive,
    /// radar (ameliorations::unit_radar), et lien relayé du vaisseau amiral (legataires/flotte.rs)
    Radar,
}

impl Role {
    /// Clé du rôle dans la table du client.
    fn key(self) -> &'static str {
        match self {
            Role::Gun => "gun",
            Role::Forge => "forge",
            Role::Hangar => "hangar",
            Role::Shield => "shield",
            Role::Drive => "drive",
            Role::Radar => "radar",
        }
    }
}

/// Une sorte de composants : clé, rôle, noms (un seul, plusieurs), points de vie de chacun sur une unité neuve, ce qui arrive
/// quand il est détruit.
pub struct PartKind {
    pub key: &'static str,
    pub role: Role,
    pub name: &'static str,
    pub plural: &'static str,
    pub hp: i32,
    pub lost: &'static str,
}

/// Un composant : sa sorte (rang dans `Plan::kinds`) et sa place sur l'unité, en sous-unités (vers l'avant, vers la droite,
/// au-dessus du sol ou de l'altitude de l'unité).
pub struct Part {
    pub kind: u8,
    pub f: i32,
    pub r: i32,
    pub h: i32,
}

/// Composants d'une sorte de grande unité. Les `arms` premiers sont ses armes : un par canon, dans l'ordre de
/// `UnitDef::weapons` (puis, sur un vaisseau amiral, la forge à drones).
pub struct Plan {
    pub kinds: &'static [PartKind],
    pub parts: &'static [Part],
    pub arms: usize,
    /// demi-longueur de la coque, demi-largeur à l'arrière et à l'avant (sous-unités)
    pub half_l: i32,
    pub half_w: i32,
    pub bow: i32,
}

impl Plan {
    /// Rôle du composant `k`.
    pub fn role(&self, k: usize) -> Role {
        self.kinds[self.parts[k].kind as usize].role
    }
}

/// Un tireur garde le même endroit tiré au sort pendant AIM_TICKS ticks.
const AIM_TICKS: u32 = 40;
/// Taille d'un composant pour le souffle d'une explosion (sous-unités).
const SIZE: i32 = TILE / 2;
/// Points de vie (‰) auxquels un composant détruit reprend du service.
pub const BACK_PM: i32 = 500;

/// Ce qu'un joueur désigne (`UnitCold::marks`, ordre O_PART) : le composant de ce rang, ou AIM_KIND + une sorte, toutes les
/// armes, la coque seule.
pub const AIM_KIND: i32 = 64;
pub const AIM_ARMS: i32 = 100;
pub const AIM_HULL: i32 = 101;

/// `Projectile::part` d'un tir qui ne vise que la coque (bit 7) ; bits 0-6 : rang du composant où il va + 1 (0 : aucun, la cible
/// n'a pas de composants).
pub const HULL_ONLY: u8 = 0x80;

/// Composant d'une grande unité détruit, ou de retour en service : unité (identifiant), composant | joueur << 8 | 1 << 16
/// s'il reprend du service | type d'unité << 17, x, y.
pub const EV_PART: i32 = 138;

/// Plan de l'unité `s`, si elle a des composants.
#[inline]
pub fn plan_of(w: &World, s: usize) -> Option<&'static Plan> {
    plan(w.units.kind[s])
}

/// Unité `t` (identifiant) qui a des composants : son indice et son plan.
#[inline]
fn target(w: &World, t: u32) -> Option<(usize, &'static Plan)> {
    let s = w.unit(t)?;
    plan_of(w, s).map(|p| (s, p))
}

/// La désignation `code` couvre-t-elle le composant `k` du plan `p` ?
pub fn covers(p: &Plan, code: i32, k: usize) -> bool {
    code == k as i32 || code == AIM_KIND + p.parts[k].kind as i32 || (code == AIM_ARMS && k < p.arms)
}

/// Le composant `k` de l'unité `s` est-il détruit ?
#[inline]
pub fn down(w: &World, s: usize, k: usize) -> bool {
    w.units.cold[s].parts_down >> k & 1 != 0
}

/// Composants de ce rôle sur l'unité `s` : (détruits, en tout).
pub fn tally(w: &World, s: usize, role: Role) -> (i32, i32) {
    let Some(p) = plan_of(w, s) else { return (0, 0) };
    let of = (0..p.parts.len()).filter(|&k| p.role(k) == role);
    of.fold((0, 0), |(lost, all), k| (lost + down(w, s, k) as i32, all + 1))
}

/// L'unité `s` a-t-elle perdu tous ses composants de ce rôle ? Faux pour une unité qui n'en a pas.
#[inline]
pub fn lost(w: &World, s: usize, role: Role) -> bool {
    if w.units.cold[s].parts_down == 0 {
        return false;
    }
    let (lost, all) = tally(w, s, role);
    all > 0 && lost == all
}

/// Points de vie du composant `k` intact : ils suivent le maximum de la coque (niveau, palier, évolutions).
pub fn max(w: &World, s: usize, k: usize) -> i32 {
    let Some(p) = plan_of(w, s) else { return 0 };
    (p.kinds[p.parts[k].kind as usize].hp as i64 * w.max_hp(s) as i64 / udef(w.units.kind[s]).hp as i64) as i32
}

/// Points de vie qui restent au composant `k` (un composant détruit en regagne avant de reprendre du service).
pub fn life(w: &World, s: usize, k: usize) -> i32 {
    (max(w, s, k) - w.units.cold[s].parts.get(k).copied().unwrap_or(0)).max(0)
}

/// Points de vie de tous les composants en service ; 0 pour une unité sans composants.
pub fn total(w: &World, s: usize) -> i32 {
    (0..plan_of(w, s).map_or(0, |p| p.parts.len())).filter(|&k| !down(w, s, k)).map(|k| life(w, s, k)).sum()
}

/// Vitesse (%) d'une unité qui a perdu `lost` de ses `all` propulseurs ou pattes : elle baisse avec chacun, par pas de 5 %,
/// jusqu'au quart.
pub fn crawl(lost: i32, all: i32) -> i32 {
    (100 - 75 * lost / all.max(1)) / 5 * 5
}

/// Vitesse de l'unité `s` (%), selon ses propulseurs ou ses pattes.
#[inline]
pub fn speed_pct(w: &World, s: usize) -> i32 {
    if w.units.cold[s].parts_down == 0 {
        return 100;
    }
    let (lost, all) = tally(w, s, Role::Drive);
    crawl(lost, all)
}

/// Point à (`f` vers l'avant, `r` vers la droite) de l'unité `s`, en sous-unités, dans la carte.
pub fn beside(w: &World, s: usize, f: i32, r: i32) -> (i32, i32) {
    let (c, n) = (w.trig.cos(w.units.facing[s]) as i64, w.trig.sin(w.units.facing[s]) as i64);
    let (f, r) = (f as i64, r as i64);
    let x = w.units.x[s] + ((f * c - r * n) / 16384) as i32;
    let y = w.units.y[s] + ((f * n + r * c) / 16384) as i32;
    (x.clamp(0, w.map.w * TILE - 1), y.clamp(0, w.map.h * TILE - 1))
}

/// Lieu du composant `k` du plan `p` de l'unité `s` sur la carte.
fn spot_of(w: &World, s: usize, p: &Plan, k: usize) -> (i32, i32) {
    beside(w, s, p.parts[k].f, p.parts[k].r)
}

/// Lieu du composant `k` sur la carte.
pub fn place(w: &World, s: usize, k: usize) -> (i32, i32) {
    plan_of(w, s).map_or((w.units.x[s], w.units.y[s]), |p| spot_of(w, s, p, k))
}

/// Rang du composant que vise un tir (`Projectile::part`) ; None : sa cible n'en a pas.
fn rank(part: u8) -> Option<usize> {
    (part & !HULL_ONLY).checked_sub(1).map(|k| k as usize)
}

/// Lieu où va un tir sur `t` qui vise le composant `part` (`Projectile::part`) ; None : `t` n'a pas de composants.
pub fn point(w: &World, t: u32, part: u8) -> Option<(i32, i32)> {
    let k = rank(part)?;
    target(w, t).filter(|(_, p)| k < p.parts.len()).map(|(s, p)| spot_of(w, s, p, k))
}

/// Hauteur de ce lieu au-dessus de l'altitude de `t` (rendu seulement).
pub fn height(w: &World, t: u32, part: u8) -> i16 {
    let Some(k) = rank(part) else { return 0 };
    target(w, t).and_then(|(_, p)| p.parts.get(k)).map_or(0, |q| q.h as i16)
}

/// Point (x, y) de la carte dans le repère de l'unité `s` : vers l'avant, vers la droite.
fn frame(w: &World, s: usize, x: i32, y: i32) -> (i64, i64) {
    let (dx, dy) = ((x - w.units.x[s]) as i64, (y - w.units.y[s]) as i64);
    let (c, n) = (w.trig.cos(w.units.facing[s]) as i64, w.trig.sin(w.units.facing[s]) as i64);
    ((dx * c + dy * n) / 16384, (dy * c - dx * n) / 16384)
}

/// Carré de la distance du point (x, y) à la coque de l'unité `s`, vue comme un rectangle qui se resserre vers l'avant
/// (`Plan::bow`) ; 0 dessus. Une unité sans composants : la distance à son centre.
pub fn gap2(w: &World, s: usize, x: i32, y: i32) -> i64 {
    let Some(p) = plan_of(w, s) else { return dist2(w.units.x[s], w.units.y[s], x, y) };
    let (f, r) = frame(w, s, x, y);
    let (l, back, bow) = (p.half_l as i64, p.half_w as i64, p.bow as i64);
    let wide = back + (bow - back) * (f.clamp(-l, l) + l) / (2 * l);
    let (f, r) = ((f.abs() - l).max(0), (r.abs() - wide).max(0));
    f * f + r * r
}

/// Le point (x, y) est-il assez près de l'unité `s` pour que sa coque puisse être à `r` de lui ? (vite vu, avant `gap2`) Faux pour une
/// unité morte ou sans composants.
#[inline]
pub fn near(w: &World, s: usize, x: i32, y: i32, r: i32) -> bool {
    let Some(p) = plan_of(w, s).filter(|_| w.units.alive[s]) else { return false };
    let reach = (r + p.half_l + p.half_w) as i64;
    dist2(w.units.x[s], w.units.y[s], x, y) <= reach * reach
}

/// Endroit de l'unité `s` que touche sans consigne un tireur posté en (x, y) : un composant de son côté (ceux qui dépassent
/// l'axe du quart de la demi-longueur comptent encore), en service ou non, le même pendant AIM_TICKS ticks pour ce tireur et
/// cette arme. Hors du générateur de la partie : rien ne se décale quand une grande unité est touchée.
fn spot(w: &World, s: usize, p: &Plan, x: i32, y: i32, src: u32, wi: usize) -> usize {
    let (f, r) = frame(w, s, x, y);
    let d = isqrt((f * f + r * r) as u64) as i64;
    let rear = p.half_l as i64 / 4 * d;
    let near = |q: &Part| q.f as i64 * f + q.r as i64 * r >= -rear;
    let n = p.parts.iter().filter(|q| near(q)).count().max(1) as u32;
    // (un bâtiment n'a pas d'identifiant ici : son centre)
    let who = if src == NONE { x ^ y << 12 } else { src as i32 };
    let n = hash3(who, (w.tick / AIM_TICKS) as i32, wi as u32) % n;
    p.parts.iter().enumerate().filter(|(_, q)| near(q)).nth(n as usize).map_or(0, |(k, _)| k)
}

/// Où va un tir du joueur `owner` sur `t`, tiré de (x, y) par `src` avec l'arme `wi` : (`Projectile::part`, x, y) ; None : la
/// cible n'a pas de composants.
pub fn aim(w: &World, owner: u8, src: u32, wi: usize, x: i32, y: i32, t: u32) -> Option<(u8, i32, i32)> {
    let (s, p) = target(w, t)?;
    let code = w.units.cold[s].marks.iter().find(|m| m.0 == owner).map(|m| m.1 as i32);
    // ce que le joueur a désigné : le plus proche du tireur
    let marked = code.and_then(|code| {
        (0..p.parts.len()).filter(|&k| covers(p, code, k) && !down(w, s, k)).map(|k| {
            let (px, py) = spot_of(w, s, p, k);
            (dist2(x, y, px, py), k)
        }).min()
    });
    let k = marked.map_or_else(|| spot(w, s, p, x, y, src, wi), |(_, k)| k);
    let (px, py) = spot_of(w, s, p, k);
    let only = if code == Some(AIM_HULL) { HULL_ONLY } else { 0 };
    Some(((k as u8 + 1) | only, px, py))
}

/// L'unité `s` encaisse `dmg` dégâts, bouclier passé : ses composants prennent leur part, selon le lieu du coup
/// (`World::hit_part`, `hit_blast`) ; rend celle de la coque. Un coup sans lieu connu est pour elle.
pub fn absorb(w: &mut World, s: usize, dmg: i32) -> i32 {
    if w.hit_part & HULL_ONLY != 0 || (w.hit_part == 0 && w.hit_blast.is_none()) {
        return dmg;
    }
    let Some(p) = plan_of(w, s) else { return dmg };
    let hit: Vec<usize> = match w.hit_blast {
        Some((x, y, r)) => {
            let r2 = ((r + SIZE) as i64).pow(2);
            (0..p.parts.len()).filter(|&k| !down(w, s, k)).filter(|&k| { let (px, py) = spot_of(w, s, p, k); dist2(x, y, px, py) <= r2 }).collect()
        }
        None => rank(w.hit_part).filter(|&k| k < p.parts.len() && !down(w, s, k)).into_iter().collect(),
    };
    let each = dmg / 2 / hit.len().max(1) as i32;
    if hit.is_empty() || each == 0 {
        return dmg;
    }
    let mut hull = dmg;
    for k in hit {
        let left = life(w, s, k);
        let taken = each.min(left);
        hull -= taken;
        let c = &mut w.units.cold[s];
        c.parts.resize(p.parts.len(), 0);
        c.parts[k] += taken;
        if taken == left {
            destroy(w, s, p, k);
        }
    }
    hull
}

/// Annonce que le composant `k` de l'unité `s` est détruit, ou qu'il reprend du service (`back`).
fn announce(w: &mut World, s: usize, k: usize, back: bool) {
    let (x, y) = place(w, s, k);
    let word = k as i32 | (w.units.owner[s] as i32) << 8 | (back as i32) << 16 | (w.units.kind[s] as i32) << 17;
    w.ev(EV_PART, w.unit_id(s) as i32, word, x, y);
}

/// Le composant `k` de l'unité `s` n'a plus de points de vie : ce qu'il faisait s'arrête.
fn destroy(w: &mut World, s: usize, p: &Plan, k: usize) {
    let was = w.units.cold[s].parts_down;
    w.units.cold[s].parts_down |= 1 << k;
    let (x, y) = spot_of(w, s, p, k);
    let hp = max(w, s, k);
    let h = crate::combat::shot_height(w, w.unit_id(s)) as i32 + p.parts[k].h;
    w.ev(EV_EXPLOSION, x, y, (TILE + hp / 20).min(4 * TILE) | h << 16, boom(0, hp / 4));
    announce(w, s, k, false);
    match p.role(k) {
        Role::Hangar => crate::legataires::porteur::evacuate(w, s, was),
        Role::Shield => {
            w.units.cold[s].shield = 0;
            w.units.cold[s].shield_down = 0;
        }
        _ => {}
    }
    // désignations accomplies
    let left = !w.units.cold[s].parts_down;
    w.units.cold[s].marks.retain(|m| m.1 as i32 == AIM_HULL || (0..p.parts.len()).any(|k| left >> k & 1 != 0 && covers(p, m.1 as i32, k)));
}

/// L'unité `s` a-t-elle quelque chose à réparer : sa coque, ou un de ses composants ?
#[inline]
pub fn hurt(w: &World, s: usize) -> bool {
    w.units.hp[s] < w.max_hp(s) || !w.units.cold[s].parts.is_empty()
}

/// L'unité `s` regagne `gain` points de vie, sans dépasser son maximum, et chacun de ses composants abîmés la même part des
/// siens.
#[inline]
pub fn heal(w: &mut World, s: usize, gain: i32) {
    let max = w.max_hp(s);
    w.units.hp[s] = (w.units.hp[s] + gain).min(max);
    if !w.units.cold[s].parts.is_empty() {
        mend(w, s, gain, max);
    }
}

/// Composants de l'unité `s` quand elle regagne `gain` points de vie sur `full` : `heal`.
fn mend(w: &mut World, s: usize, gain: i32, full: i32) {
    let full = full.max(1) as i64;
    for k in 0..w.units.cold[s].parts.len() {
        let was = w.units.cold[s].parts[k];
        if was == 0 {
            continue;
        }
        let top = max(w, s, k);
        // (un gain de quelques points par tick : le reste de la division est tiré au sort, hors du générateur de la partie)
        let due = gain as i64 * top as i64;
        let odd = hash3(w.unit_id(s) as i32, w.tick as i32, k as u32) as i64 % full;
        let lost = (was as i64 - due / full - (odd < due % full) as i64).max(0) as i32;
        w.units.cold[s].parts[k] = lost;
        if down(w, s, k) && lost <= top - top * BACK_PM / 1000 {
            w.units.cold[s].parts_down &= !(1 << k);
            announce(w, s, k, true);
        }
    }
    // (tout est réparé : comme neuf)
    if w.units.cold[s].parts.iter().all(|&lost| lost == 0) {
        w.units.cold[s].parts.clear();
    }
}

/// Ordre O_PART du joueur `who` : ce que ses tirs visent sur l'unité ennemie `id` ; -1 : plus rien en particulier. Sans effet si
/// son équipe ne voit pas cette unité, ou si tout ce qu'il désigne est déjà détruit.
pub fn designate(w: &mut World, who: u8, id: u32, code: i32) {
    let Some((s, p)) = target(w, id) else { return };
    let team = w.team_of(who);
    if w.team_of(w.units.owner[s]) == team || !crate::combat::unit_seen(w, team, s) {
        return;
    }
    if code >= 0 && code != AIM_HULL && !(0..p.parts.len()).any(|k| covers(p, code, k) && !down(w, s, k)) {
        return;
    }
    let marks = &mut w.units.cold[s].marks;
    marks.retain(|m| m.0 != who);
    if code >= 0 {
        marks.push((who, code as u8));
        marks.sort_unstable();
    }
}

/// Marque d'une entrée de grande unité dans la liste des améliorations de l'image, sur le troisième mot, et sous elle celle
/// d'une entrée de composants (`CARRIER_VIEW_FLAG`, `CARRIER_VIEW_PARTS` de packages/shared/src/render.ts).
pub const VIEW_FLAG: u32 = 1 << 29;
pub const VIEW_PARTS: u32 = 1 << 8;

/// Grandes unités de l'image qui ont des composants détruits, ou que le joueur `player` vise en un endroit (-1 : image sans
/// joueur) : [identifiant, rangs 0 à 31 des détruits, VIEW_FLAG | VIEW_PARTS | rangs 32 et suivants (bits 0-7) | (désignation du
/// joueur + 1) << 9] ; renvoie le nombre d'entrées.
pub fn view_words(w: &World, player: i32, out: &mut Vec<i32>) -> i32 {
    let mut n = 0;
    for s in 0..w.units.alive.len() {
        if plan(w.units.kind[s]).is_none() || !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        let down = w.units.cold[s].parts_down;
        let aim = w.units.cold[s].marks.iter().find(|m| m.0 as i32 == player).map_or(0, |m| m.1 as i32 + 1);
        if down != 0 || aim != 0 {
            out.extend_from_slice(&[w.unit_id(s) as i32, down as i32, (VIEW_FLAG | VIEW_PARTS) as i32 | (down >> 32) as i32 | aim << 9]);
            n += 1;
        }
    }
    n
}

/// Composants de l'unité `s`, pour sa fiche (render::info_unit) : points de vie de chacun et maximum, rangs des détruits,
/// désignations [joueur, code, …] ; null pour une unité qui n'en a pas.
pub fn info(w: &World, s: usize) -> String {
    let Some(p) = plan_of(w, s) else { return "null".into() };
    let all = 0..p.parts.len();
    let list = |v: Vec<i32>| v.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",");
    format!(
        "{{\"hp\":[{}],\"max\":[{}],\"down\":[{}],\"marks\":[{}]}}",
        list(all.clone().map(|k| life(w, s, k)).collect()),
        list(all.clone().map(|k| max(w, s, k)).collect()),
        list(all.filter(|&k| down(w, s, k)).map(|k| k as i32).collect()),
        list(w.units.cold[s].marks.iter().flat_map(|m| [m.0 as i32, m.1 as i32]).collect())
    )
}

/// Tables des composants pour le client (`data_json`) : réparation qui remet en service (‰), codes des désignations, et, par clé
/// d'unité, sortes, composants [sorte, vers l'avant, vers la droite, hauteur] et nombre d'armes (les premiers composants).
pub fn data_json() -> String {
    let text = |p: &Plan| {
        let kinds: Vec<String> = p.kinds.iter().map(|k| format!("{{\"key\":\"{}\",\"role\":\"{}\",\"name\":\"{}\",\"plural\":\"{}\",\"hp\":{},\"lost\":\"{}\"}}", k.key, k.role.key(), k.name, k.plural, k.hp, k.lost)).collect();
        let parts: Vec<String> = p.parts.iter().map(|q| format!("[{},{},{},{}]", q.kind, q.f, q.r, q.h)).collect();
        format!("{{\"kinds\":[{}],\"parts\":[{}],\"arms\":{}}}", kinds.join(","), parts.join(","), p.arms)
    };
    let units: Vec<String> = UNITS.iter().enumerate().filter_map(|(k, d)| plan(k as u16).map(|p| format!("\"{}\":{}", d.key, text(p)))).collect();
    format!("{{\"back\":{},\"aimKind\":{},\"aimArms\":{},\"aimHull\":{},\"units\":{{{}}}}}", BACK_PM, AIM_KIND, AIM_ARMS, AIM_HULL, units.join(","))
}
