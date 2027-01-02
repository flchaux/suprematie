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
use crate::legataires::visee::{AIM_SLAB, AIM_SLABS};
use crate::rng::hash3;
use crate::world::*;
pub use plans::{plan, planned};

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
    /// radar (ameliorations::unit_radar), lien relayé du vaisseau amiral (legataires/flotte.rs), commandement du Berger
    /// (troupeau.rs)
    Radar,
    /// soute, baie, ascenseur ou couveuse : les unités fabriquées à bord le sont moins vite, puis plus du tout (`bays_run`)
    Bay,
    /// moteur hyperespace : plus de saut vers une balise (liaisons::jump_drive)
    Jump,
    /// rampe d'un transport : ses passagers descendent, plus personne ne monte à bord (units::can_load)
    Ramp,
    /// poches à acide : plus de traînée (essaim::medusa_trail)
    Trail,
    /// tête, capteurs : la vision baisse de moitié (ameliorations::unit_vision)
    Sight,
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
            Role::Bay => "bay",
            Role::Jump => "jump",
            Role::Ramp => "ramp",
            Role::Trail => "trail",
            Role::Sight => "sight",
        }
    }
}

/// Une sorte de composants : clé, rôle, noms (un seul, plusieurs), points de vie de chacun (mêmes valeurs de base que
/// `UnitDef::hp` dans sa table, avant la puissance du palier), ce qui arrive quand il est détruit, et les équipements dont
/// un au moins doit être installé pour qu'il existe (aucun : toujours là).
pub struct PartKind {
    pub key: &'static str,
    pub role: Role,
    pub name: &'static str,
    pub plural: &'static str,
    pub hp: i32,
    pub lost: &'static str,
    pub needs: &'static [u8],
}

/// Un composant : sa sorte (rang dans `Plan::kinds`) et sa place sur l'unité, en sous-unités (vers l'avant, vers la droite,
/// au-dessus du sol ou de l'altitude de l'unité).
pub struct Part {
    pub kind: u8,
    pub f: i32,
    pub r: i32,
    pub h: i32,
}

/// Coque vue du dessus : là où une explosion la touche.
pub enum Hull {
    /// disque du rayon de l'unité
    Round,
    /// allongée : de `back` à `front` vers l'avant, demi-largeur `stern` à l'arrière et `bow` à l'avant (sous-unités)
    Long { back: i32, front: i32, stern: i32, bow: i32 },
}

/// Composants d'une sorte de grande unité. Les `arms` premiers sont ses armes : un par canon, dans l'ordre de
/// `UnitDef::weapons` (puis, sur un vaisseau amiral, la forge à drones).
pub struct Plan {
    pub kinds: &'static [PartKind],
    pub parts: &'static [Part],
    pub arms: usize,
    pub hull: Hull,
    /// vitesse (%) qui reste sans aucun propulseur, aucune patte
    pub crawl: i32,
}

impl Plan {
    /// Sorte du composant `k`.
    fn kind(&self, k: usize) -> &PartKind {
        &self.kinds[self.parts[k].kind as usize]
    }

    /// Rôle du composant `k`.
    pub fn role(&self, k: usize) -> Role {
        self.kind(k).role
    }
}

/// Un tireur garde le même endroit tiré au sort pendant AIM_TICKS ticks.
const AIM_TICKS: u32 = 40;
/// Taille d'un composant pour le souffle d'une explosion (sous-unités).
const SIZE: i32 = TILE / 2;
/// Points de vie (‰) auxquels un composant détruit reprend du service.
pub const BACK_PM: i32 = 500;

/// Ce qu'un joueur désigne (`UnitCold::marks`, ordre O_PART) : le composant de ce rang, ou AIM_KIND + une sorte, toutes les
/// armes, la coque seule ; sur une Cité, aussi les bâtiments de ses dalles (codes AIM_SLABS et AIM_SLAB de legataires/visee.rs).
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

/// Unité `t` (identifiant) qui a des composants : son indice et son plan. L'emprise au sol d'une Cité posée vaut la Cité : les
/// coups qu'elle reçoit vont à la Cité (combat::damage_building).
#[inline]
fn target(w: &World, t: u32) -> Option<(usize, &'static Plan)> {
    let s = w.unit(t).or_else(|| crate::legataires::visee::cite_at(w, t))?;
    plan_of(w, s).map(|p| (s, p))
}

/// La désignation `code` couvre-t-elle le composant `k` du plan `p` ?
pub fn covers(p: &Plan, code: i32, k: usize) -> bool {
    code == k as i32 || code == AIM_KIND + p.parts[k].kind as i32 || (code == AIM_ARMS && k < p.arms)
}

/// Ce que le joueur `owner` a désigné sur l'unité `s` (None : rien).
#[inline]
pub fn mark(w: &World, s: usize, owner: u8) -> Option<i32> {
    w.units.cold[s].marks.iter().find(|m| m.0 == owner).map(|m| m.1 as i32)
}

/// Reste-t-il sur l'unité `s` de plan `p` quelque chose que couvre la désignation `code` ?
fn standing(w: &World, s: usize, p: &Plan, code: i32) -> bool {
    code == AIM_HULL || alive(w, s, p).any(|k| covers(p, code, k)) || crate::legataires::visee::standing(w, s, code)
}

/// Désignations accomplies de l'unité `s` : celles dont tout ce qu'elles couvrent est détruit s'effacent.
pub fn prune(w: &mut World, s: usize) {
    if w.units.cold[s].marks.is_empty() {
        return;
    }
    let Some(p) = plan_of(w, s) else { return };
    let mut marks = std::mem::take(&mut w.units.cold[s].marks);
    marks.retain(|m| standing(w, s, p, m.1 as i32));
    w.units.cold[s].marks = marks;
}

/// Carré de la distance de (x, y) au plus proche des composants en service de l'unité `s` que couvre la désignation `code` (au
/// centre pour la coque seule) ; None : elle n'en couvre aucun.
pub fn nearest2(w: &World, s: usize, code: i32, x: i32, y: i32) -> Option<i64> {
    if code == AIM_HULL {
        return Some(dist2(x, y, w.units.x[s], w.units.y[s]));
    }
    let p = plan_of(w, s)?;
    alive(w, s, p).filter(|&k| covers(p, code, k)).map(|k| {
        let (px, py) = spot_of(w, s, p, k);
        dist2(x, y, px, py)
    }).min()
}

/// Le composant `k` de l'unité `s` est-il détruit ?
#[inline]
pub fn down(w: &World, s: usize, k: usize) -> bool {
    w.units.cold[s].parts_down >> k & 1 != 0
}

/// L'unité `s` porte-t-elle le composant `k` du plan `p` ? (équipement facultatif : `PartKind::needs`)
fn fitted(w: &World, s: usize, p: &Plan, k: usize) -> bool {
    let needs = p.kind(k).needs;
    needs.is_empty() || needs.iter().any(|&m| crate::ameliorations::has(w.units.cold[s].mods, m))
}

/// Composants en service de l'unité `s`.
fn alive<'a>(w: &'a World, s: usize, p: &'a Plan) -> impl Iterator<Item = usize> + 'a {
    (0..p.parts.len()).filter(move |&k| !down(w, s, k) && fitted(w, s, p, k))
}

/// Composants de ce rôle sur l'unité `s` : (détruits, en tout).
pub fn tally(w: &World, s: usize, role: Role) -> (i32, i32) {
    let Some(p) = plan_of(w, s) else { return (0, 0) };
    let of = (0..p.parts.len()).filter(|&k| p.role(k) == role && fitted(w, s, p, k));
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

/// Points de vie d'un composant de la sorte `k` sur une unité neuve `d` : la puissance de son palier est comprise, comme dans
/// ceux de la coque (data::tier_power_pct).
fn rated(k: &PartKind, d: &UnitDef) -> i32 {
    tier_scaled(k.hp, tier_power_pct(d))
}

/// Points de vie du composant `k` intact : ils suivent le maximum de la coque (niveau, palier, évolutions) ; 0 pour un
/// équipement que l'unité ne porte pas.
pub fn max(w: &World, s: usize, k: usize) -> i32 {
    let Some(p) = plan_of(w, s).filter(|p| fitted(w, s, p, k)) else { return 0 };
    let d = udef(w.units.kind[s]);
    (rated(p.kind(k), d) as i64 * w.max_hp(s) as i64 / d.hp as i64) as i32
}

/// Points de vie qui restent au composant `k` (un composant détruit en regagne avant de reprendre du service).
pub fn life(w: &World, s: usize, k: usize) -> i32 {
    (max(w, s, k) - w.units.cold[s].parts.get(k).copied().unwrap_or(0)).max(0)
}

/// Points de vie de tous les composants en service ; 0 pour une unité sans composants.
pub fn total(w: &World, s: usize) -> i32 {
    plan_of(w, s).map_or(0, |p| alive(w, s, p).map(|k| life(w, s, k)).sum())
}

/// Vitesse (%) d'une unité qui a perdu `lost` de ses `all` propulseurs ou pattes : elle baisse avec chacun, par pas de 5 %,
/// jusqu'à `least`.
pub fn crawl(lost: i32, all: i32, least: i32) -> i32 {
    (100 - (100 - least) * lost / all.max(1)) / 5 * 5
}

/// Vitesse de l'unité `s` (%), selon ses propulseurs ou ses pattes.
#[inline]
pub fn speed_pct(w: &World, s: usize) -> i32 {
    if w.units.cold[s].parts_down == 0 {
        return 100;
    }
    let (lost, all) = tally(w, s, Role::Drive);
    crawl(lost, all, plan_of(w, s).map_or(100, |p| p.crawl))
}

/// La fabrication à bord de l'unité `s` avance-t-elle ce tick ? Elle va à la mesure des soutes qui lui restent (`Role::Bay`) :
/// trois ticks sur quatre quand une sur quatre est détruite, jamais sans aucune.
#[inline]
pub fn bays_run(w: &World, s: usize) -> bool {
    if w.units.cold[s].parts_down == 0 {
        return true;
    }
    let (lost, all) = tally(w, s, Role::Bay);
    all == 0 || w.tick as i32 % all >= lost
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

/// Carré de la distance du point (x, y) à la coque de l'unité `s` (`Hull`) ; 0 dessus. Une unité sans composants : la
/// distance à son centre.
pub fn gap2(w: &World, s: usize, x: i32, y: i32) -> i64 {
    let d2 = dist2(w.units.x[s], w.units.y[s], x, y);
    match plan_of(w, s).map(|p| &p.hull) {
        None => d2,
        Some(Hull::Round) => (isqrt(d2 as u64) as i64 - udef(w.units.kind[s]).radius as i64).max(0).pow(2),
        Some(&Hull::Long { back, front, stern, bow }) => {
            let (f, r) = frame(w, s, x, y);
            let at = f.clamp(back as i64, front as i64);
            let wide = stern as i64 + (bow - stern) as i64 * (at - back as i64) / (front - back) as i64;
            (f - at).pow(2) + (r.abs() - wide).max(0).pow(2)
        }
    }
}

/// Rayon du cercle qui contient la coque de l'unité `s` de plan `p`, à peu de chose près (par excès).
fn reach(w: &World, s: usize, p: &Plan) -> i32 {
    match p.hull {
        Hull::Round => udef(w.units.kind[s]).radius,
        Hull::Long { back, front, stern, bow } => front.max(-back) + stern.max(bow),
    }
}

/// Le point (x, y) est-il assez près de l'unité `s` pour que sa coque puisse être à `r` de lui ? (vite vu, avant `gap2`) Faux pour une
/// unité morte ou sans composants.
#[inline]
pub fn near(w: &World, s: usize, x: i32, y: i32, r: i32) -> bool {
    let Some(p) = plan_of(w, s).filter(|_| w.units.alive[s]) else { return false };
    let reach = (r + reach(w, s, p)) as i64;
    dist2(w.units.x[s], w.units.y[s], x, y) <= reach * reach
}

/// Endroit de l'unité `s` que touche sans consigne un tireur posté en (x, y) : un composant de son côté (ceux qui dépassent
/// l'axe du huitième de la longueur comptent encore), en service ou non, le même pendant AIM_TICKS ticks pour ce tireur et
/// cette arme. Hors du générateur de la partie : rien ne se décale quand une grande unité est touchée.
fn spot(w: &World, s: usize, p: &Plan, x: i32, y: i32, src: u32, wi: usize) -> usize {
    let (f, r) = frame(w, s, x, y);
    let d = isqrt((f * f + r * r) as u64) as i64;
    let half = match p.hull {
        Hull::Round => udef(w.units.kind[s]).radius,
        Hull::Long { back, front, .. } => (front - back) / 2,
    };
    let rear = half as i64 / 4 * d;
    let near = |k: &usize| p.parts[*k].f as i64 * f + p.parts[*k].r as i64 * r >= -rear && fitted(w, s, p, *k);
    let n = (0..p.parts.len()).filter(near).count().max(1) as u32;
    // (un bâtiment n'a pas d'identifiant ici : son centre)
    let who = if src == NONE { x ^ y << 12 } else { src as i32 };
    let n = hash3(who, (w.tick / AIM_TICKS) as i32, wi as u32) % n;
    (0..p.parts.len()).filter(near).nth(n as usize).unwrap_or(0)
}

/// Où va un tir du joueur `owner` sur `t`, tiré de (x, y) par `src` avec l'arme `wi` : (`Projectile::part`, x, y) ; None : la
/// cible n'a pas de composants.
pub fn aim(w: &World, owner: u8, src: u32, wi: usize, x: i32, y: i32, t: u32) -> Option<(u8, i32, i32)> {
    let (s, p) = target(w, t)?;
    let code = mark(w, s, owner);
    // ce que le joueur a désigné : le plus proche du tireur
    let marked = code.and_then(|code| {
        alive(w, s, p).filter(|&k| covers(p, code, k)).map(|k| {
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
            alive(w, s, p).filter(|&k| { let (px, py) = spot_of(w, s, p, k); dist2(x, y, px, py) <= r2 }).collect()
        }
        None => rank(w.hit_part).filter(|&k| k < p.parts.len() && !down(w, s, k) && fitted(w, s, p, k)).into_iter().collect(),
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
            // (la bulle d'une Cité est percée : elle ne protège plus avant d'avoir regagné le quart de ses points, energie.rs)
            let cite = crate::legataires::is_cite(w.units.kind[s]);
            let c = &mut w.units.cold[s];
            c.shield = 0;
            c.shield_down = cite as u16;
        }
        Role::Ramp => crate::units::unload_all(w, s),
        _ => {}
    }
    prune(w, s);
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

/// Points de vie qui manquent aux composants abîmés de l'unité `s`, `permil` ‰ du maximum de chacun au plus (ce que `mend` leur
/// rend en une fois).
pub fn worn(w: &World, s: usize, permil: i32) -> i32 {
    let lost = w.units.cold[s].parts.iter().enumerate().filter(|(_, &lost)| lost > 0);
    lost.map(|(k, &lost)| lost.min((max(w, s, k) as i64 * permil as i64 / 1000) as i32)).sum()
}

/// Chaque composant abîmé de l'unité `s` regagne la part `gain` / `full` de ses points de vie (`heal`).
pub fn mend(w: &mut World, s: usize, gain: i32, full: i32) {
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
    if code >= 0 && !standing(w, s, p, code) {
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
        if !planned(w.units.kind[s]) || !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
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

/// Composants de l'unité `s`, pour sa fiche (render::info_unit) : points de vie de chacun et maximum (0 : un équipement qu'elle
/// ne porte pas), rangs des détruits, désignations [joueur, code, …] ; null pour une unité qui n'en a pas.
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

/// Tables des composants pour le client (`data_json`) : réparation qui remet en service (‰), codes des désignations (ceux des
/// bâtiments de dalle d'une Cité compris), et, par clé d'unité, sortes (`needs` : les équipements dont un au moins doit être
/// installé), composants [sorte, vers l'avant, vers la droite, hauteur] et nombre d'armes (les premiers composants).
pub fn data_json() -> String {
    let kind = |d: &UnitDef, k: &PartKind| {
        let needs = if k.needs.is_empty() { String::new() } else { format!(",\"needs\":{:?}", k.needs) };
        format!("{{\"key\":\"{}\",\"role\":\"{}\",\"name\":\"{}\",\"plural\":\"{}\",\"hp\":{},\"lost\":\"{}\"{needs}}}", k.key, k.role.key(), k.name, k.plural, rated(k, d), k.lost)
    };
    let text = |d: &UnitDef, p: &Plan| {
        let kinds: Vec<String> = p.kinds.iter().map(|k| kind(d, k)).collect();
        let parts: Vec<String> = p.parts.iter().map(|q| format!("[{},{},{},{}]", q.kind, q.f, q.r, q.h)).collect();
        format!("{{\"kinds\":[{}],\"parts\":[{}],\"arms\":{}}}", kinds.join(","), parts.join(","), p.arms)
    };
    let units: Vec<String> = UNITS.iter().enumerate().filter_map(|(k, d)| plan(k as u16).map(|p| format!("\"{}\":{}", d.key, text(d, p)))).collect();
    let codes = format!("\"aimKind\":{AIM_KIND},\"aimArms\":{AIM_ARMS},\"aimHull\":{AIM_HULL},\"aimSlabs\":{AIM_SLABS},\"aimSlab\":{AIM_SLAB}");
    format!("{{\"back\":{BACK_PM},{codes},\"units\":{{{}}}}}", units.join(","))
}
