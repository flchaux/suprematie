//! Anciens : les composants du vaisseau amiral et ses dégâts localisés (docs/spec/races.md, « Composants du vaisseau
//! amiral »).
//! - La coque a ses points de vie (`Units::hp`), et chacun des composants de `PARTS` a les siens : ses 31 canons, dans
//!   l'ordre de `UnitDef::weapons`, sa forge à drones, ses deux hangars, son générateur de bouclier, ses deux propulseurs et
//!   sa passerelle. À eux tous, ils en ont autant que la coque, et gagnent des niveaux avec elle (`max`).
//! - Un tir vise un endroit du vaisseau, celui d'un composant, et y va vraiment (`aim`, `point`). Sans consigne, c'en est
//!   un du côté du tireur, tiré au sort et gardé AIM_TICKS ticks (`spot`). Avec l'ordre O_L_PART, tous les tirs du joueur
//!   vont à ce qu'il a désigné (`UnitCold::marks`) : un composant, tous ceux d'une sorte, toutes les armes (canons et forge à
//!   drones), ou la coque seule. La désignation s'efface quand tout ce qu'elle couvre est détruit.
//! - Le bouclier encaisse d'abord. Ce qui passe se partage (`absorb`) : la moitié pour le composant touché, l'autre pour la
//!   coque. Une explosion partage sa moitié entre les composants qu'elle couvre. La coque prend tout là où le composant est
//!   déjà détruit, quand le tir ne vise qu'elle, et ce qu'un composant ne peut plus encaisser : aucun dégât ne se perd.
//! - Un composant à zéro est détruit (`UnitCold::parts_down`), et le vaisseau perd ce qu'il faisait : un canon ne tire plus
//!   (combat::unit_weapons) ; sans forge, plus de drones fabriqués à bord (munitions::ship_block) ; un hangar perd ses six
//!   places, et ses vaisseaux décollent (porteur::evacuate) ; sans générateur, plus de bouclier (ameliorations::unit_shield) ;
//!   sans propulseur, il ralentit (`speed_pct`) ; sans passerelle, plus de radar (ameliorations::unit_radar) ni de lien
//!   relayé (flotte::relayed).
//! - Dans le lien de la Cité, la réparation (`repair`, lien::heal) vaut pour chaque composant comme pour la coque. Un
//!   composant détruit reprend du service à BACK_PM ‰ de ses points de vie.

use super::*;
use crate::fixed::isqrt;
use crate::rng::hash3;

/// Sortes de composants, dans l'ordre de la fiche : les armes d'abord, chacune des sortes de canons puis les drones.
pub const K_RAYON: u8 = 0;
pub const K_BATTERIE: u8 = 1;
pub const K_CANON: u8 = 2;
pub const K_TOURELLE: u8 = 3;
pub const K_FORGE: u8 = 4;
pub const K_HANGAR: u8 = 5;
pub const K_BOUCLIER: u8 = 6;
pub const K_PROPULSEUR: u8 = 7;
pub const K_PASSERELLE: u8 = 8;

/// Une sorte de composants : clé, noms (un seul, plusieurs), points de vie de chacun, ce qui arrive quand il est détruit.
pub struct PartKind {
    pub key: &'static str,
    pub name: &'static str,
    pub plural: &'static str,
    pub hp: i32,
    pub lost: &'static str,
}

pub const KINDS: [PartKind; 9] = [
    PartKind { key: "rayon", name: "Rayon de proue", plural: "Rayon de proue", hp: 16_000, lost: "il ne tire plus" },
    PartKind { key: "batterie", name: "Batterie à plasma", plural: "Batteries à plasma", hp: 6_000, lost: "elle ne tire plus" },
    PartKind { key: "canon", name: "Canon de flanc", plural: "Canons de flanc", hp: 3_500, lost: "il ne tire plus" },
    PartKind { key: "tourelle", name: "Tourelle antiaérienne", plural: "Tourelles antiaériennes", hp: 3_000, lost: "elle ne tire plus" },
    PartKind { key: "forge", name: "Forge à drones", plural: "Forge à drones", hp: 6_000, lost: "plus aucun drone fabriqué à bord" },
    PartKind { key: "hangar", name: "Hangar", plural: "Hangars", hp: 8_000, lost: "ses six places sont perdues, ses vaisseaux d'attaque décollent" },
    PartKind { key: "bouclier", name: "Générateur de bouclier", plural: "Générateur de bouclier", hp: 9_000, lost: "plus de bouclier" },
    PartKind { key: "propulseur", name: "Propulseur", plural: "Propulseurs", hp: 5_000, lost: "vitesse à 60 % avec un seul propulseur, à 25 % sans aucun" },
    PartKind { key: "passerelle", name: "Passerelle", plural: "Passerelle", hp: 4_000, lost: "plus de radar, et le lien n'est plus relayé autour du vaisseau" },
];

/// Un composant : sa sorte et sa place sur le vaisseau, en sous-unités (vers l'avant, vers tribord, au-dessus de
/// l'altitude du vaisseau).
pub struct Part {
    pub kind: u8,
    pub f: i32,
    pub r: i32,
    pub h: i32,
}

const fn part(kind: u8, f: i32, r: i32, h: i32) -> Part {
    Part { kind, f, r, h }
}

/// Nombre de composants ; les premiers sont ses armes : un par canon, puis la forge à drones.
pub const N: usize = 38;
pub const ARMS: usize = 32;
/// Rang des composants qui ne sont pas des canons : la forge, les hangars (bâbord : les places paires ; tribord), le
/// générateur, les propulseurs (bâbord, tribord), la passerelle.
pub const FORGE: usize = 31;
pub const HANGAR: usize = 32;
pub const BOUCLIER: usize = 34;
pub const PROPULSEUR: usize = 35;
pub const PASSERELLE: usize = 37;

/// Places relevées sur le modèle (assets/models/legataires_amiral.ts) : bouche du rayon, affûts, dessus du pont pour la forge, sol
/// des hangars, bouches des tuyères ; un test du client les compare (packages/client/test/vaisseauAmiral.test.ts).
pub const PARTS: [Part; N] = [
    part(K_RAYON, 2304, 0, 578),
    part(K_BATTERIE, 1735, -229, 893),
    part(K_BATTERIE, 1735, 229, 893),
    part(K_BATTERIE, 319, -239, 982),
    part(K_BATTERIE, 319, 239, 982),
    part(K_BATTERIE, -818, -858, 888),
    part(K_BATTERIE, -818, 858, 888),
    part(K_BATTERIE, -2194, -708, 888),
    part(K_BATTERIE, -2194, 708, 888),
    part(K_CANON, 1025, -2124, 364),
    part(K_CANON, 1025, 2124, 364),
    part(K_CANON, 512, -2124, 364),
    part(K_CANON, 512, 2124, 364),
    part(K_CANON, 0, -2124, 364),
    part(K_CANON, 0, 2124, 364),
    part(K_CANON, -768, -2124, 364),
    part(K_CANON, -768, 2124, 364),
    part(K_CANON, -1282, -2124, 364),
    part(K_CANON, -1282, 2124, 364),
    part(K_TOURELLE, 1486, -1805, 723),
    part(K_TOURELLE, 1486, 1805, 723),
    part(K_TOURELLE, 509, -1451, 957),
    part(K_TOURELLE, 509, 1451, 957),
    part(K_TOURELLE, -873, -1451, 957),
    part(K_TOURELLE, -873, 1451, 957),
    part(K_TOURELLE, -2005, -1805, 723),
    part(K_TOURELLE, -2005, 1805, 723),
    part(K_TOURELLE, -209, -439, 982),
    part(K_TOURELLE, -209, 439, 982),
    part(K_TOURELLE, -2074, -494, 982),
    part(K_TOURELLE, -2074, 494, 982),
    part(K_FORGE, 598, 0, 977),
    part(K_HANGAR, -249, -1793, 708),
    part(K_HANGAR, -249, 1793, 708),
    part(K_BOUCLIER, -1516, 0, 1646),
    part(K_PROPULSEUR, -2900, -399, 568),
    part(K_PROPULSEUR, -2900, 399, 568),
    part(K_PASSERELLE, -947, 0, 1496),
];

/// Demi-longueur et demi-largeur de la coque (sous-unités).
const HALF_L: i64 = 2990;
const HALF_W: i64 = 2320;
/// Un tireur garde le même endroit tiré au sort pendant AIM_TICKS ticks.
const AIM_TICKS: u32 = 40;
/// Endroits à la portée d'un tireur : ceux de son côté, et ceux qui dépassent l'axe du vaisseau de REAR sous-unités au plus.
const REAR: i64 = 3 * TILE as i64;
/// Taille d'un composant pour le souffle d'une explosion (sous-unités).
const SIZE: i32 = TILE / 2;
/// Points de vie (‰) auxquels un composant détruit reprend du service.
pub const BACK_PM: i32 = 500;

/// Ce qu'un joueur désigne (`UnitCold::marks`, ordre O_L_PART) : le composant de rang 0 à N - 1, ou AIM_KIND + une sorte,
/// toutes les armes (forge à drones comprise), la coque seule.
pub const AIM_KIND: i32 = 64;
pub const AIM_ARMS: i32 = 100;
pub const AIM_HULL: i32 = 101;

/// `Projectile::part` d'un tir qui ne vise que la coque (bit 7) ; bits 0-6 : rang du composant où il va + 1 (0 : aucun, la cible
/// n'est pas un vaisseau amiral).
pub const HULL_ONLY: u8 = 0x80;

/// Composant d'un vaisseau amiral détruit, ou de retour en service : vaisseau (identifiant), composant | joueur << 8 |
/// 1 << 16 s'il reprend du service, x, y.
pub const EV_PART: i32 = 138;

/// La désignation `code` couvre-t-elle le composant `k` ?
pub fn covers(code: i32, k: usize) -> bool {
    code == k as i32 || code == AIM_KIND + PARTS[k].kind as i32 || (code == AIM_ARMS && k < ARMS)
}

/// Le composant `k` du vaisseau amiral `s` est-il détruit ?
#[inline]
pub fn down(w: &World, s: usize, k: usize) -> bool {
    w.units.cold[s].parts_down >> k & 1 != 0
}

/// Points de vie du composant `k` intact : ils montent avec le niveau du vaisseau, comme ceux de la coque.
pub fn max(w: &World, s: usize, k: usize) -> i32 {
    (KINDS[PARTS[k].kind as usize].hp as i64 * w.max_hp(s) as i64 / udef(U_L_AMIRAL).hp as i64) as i32
}

/// Points de vie qui restent au composant `k` (un composant détruit en regagne dans le lien avant de reprendre du service).
pub fn life(w: &World, s: usize, k: usize) -> i32 {
    (max(w, s, k) - w.units.cold[s].parts.get(k).copied().unwrap_or(0)).max(0)
}

/// Points de vie de tous les composants en service.
pub fn total(w: &World, s: usize) -> i32 {
    (0..N).filter(|&k| !down(w, s, k)).map(|k| life(w, s, k)).sum()
}

/// Vitesse du vaisseau amiral `s` (%), selon ses propulseurs.
pub fn speed_pct(w: &World, s: usize) -> i32 {
    match (w.units.cold[s].parts_down >> PROPULSEUR & 3).count_ones() {
        0 => 100,
        1 => 60,
        _ => 25,
    }
}

/// Lieu du composant `k` sur la carte.
pub fn place(w: &World, s: usize, k: usize) -> (i32, i32) {
    porteur::beside(w, s, PARTS[k].f, PARTS[k].r)
}

/// Lieu où va un tir sur `t` qui vise le composant `part` (`Projectile::part`) ; None : `t` n'a pas de composants.
pub fn point(w: &World, t: u32, part: u8) -> Option<(i32, i32)> {
    let k = (part & !HULL_ONLY).checked_sub(1)? as usize;
    w.unit(t).filter(|&s| w.units.kind[s] == U_L_AMIRAL).map(|s| place(w, s, k))
}

/// Hauteur de ce lieu au-dessus de l'altitude du vaisseau (rendu seulement).
pub fn height(part: u8) -> i16 {
    (part & !HULL_ONLY).checked_sub(1).map_or(0, |k| PARTS[k as usize].h as i16)
}

/// Point (x, y) de la carte dans le repère du vaisseau `s` : vers l'avant, vers tribord.
fn frame(w: &World, s: usize, x: i32, y: i32) -> (i64, i64) {
    let (dx, dy) = ((x - w.units.x[s]) as i64, (y - w.units.y[s]) as i64);
    let (c, n) = (w.trig.cos(w.units.facing[s]) as i64, w.trig.sin(w.units.facing[s]) as i64);
    ((dx * c + dy * n) / 16384, (dy * c - dx * n) / 16384)
}

/// Carré de la distance du point (x, y) à la coque du vaisseau amiral `s`, vue comme un rectangle ; 0 dessus.
pub fn gap2(w: &World, s: usize, x: i32, y: i32) -> i64 {
    let (f, r) = frame(w, s, x, y);
    let (f, r) = ((f.abs() - HALF_L).max(0), (r.abs() - HALF_W).max(0));
    f * f + r * r
}

/// Endroit du vaisseau `s` que touche sans consigne un tireur posté en (x, y) : un composant de son côté, en service ou non,
/// le même pendant AIM_TICKS ticks pour ce tireur et cette arme. Hors du générateur de la partie : rien ne se décale quand un
/// vaisseau amiral est touché.
fn spot(w: &World, s: usize, x: i32, y: i32, src: u32, wi: usize) -> usize {
    let (f, r) = frame(w, s, x, y);
    let d = isqrt((f * f + r * r) as u64) as i64;
    let near = |p: &Part| p.f as i64 * f + p.r as i64 * r >= -REAR * d;
    let n = PARTS.iter().filter(|p| near(p)).count().max(1) as u32;
    // (un bâtiment n'a pas d'identifiant ici : son centre)
    let who = if src == NONE { x ^ y << 12 } else { src as i32 };
    let n = hash3(who, (w.tick / AIM_TICKS) as i32, wi as u32) % n;
    PARTS.iter().enumerate().filter(|(_, p)| near(p)).nth(n as usize).map_or(0, |(k, _)| k)
}

/// Où va un tir du joueur `owner` sur `t`, tiré de (x, y) par `src` avec l'arme `wi` : (`Projectile::part`, x, y) ; None : la
/// cible n'est pas un vaisseau amiral.
pub fn aim(w: &World, owner: u8, src: u32, wi: usize, x: i32, y: i32, t: u32) -> Option<(u8, i32, i32)> {
    let s = w.unit(t).filter(|&s| w.units.kind[s] == U_L_AMIRAL)?;
    let code = w.units.cold[s].marks.iter().find(|m| m.0 == owner).map(|m| m.1 as i32);
    // ce que le joueur a désigné : le plus proche du tireur
    let marked = code.and_then(|code| {
        (0..N).filter(|&k| covers(code, k) && !down(w, s, k)).map(|k| {
            let (px, py) = place(w, s, k);
            (dist2(x, y, px, py), k)
        }).min()
    });
    let k = marked.map_or_else(|| spot(w, s, x, y, src, wi), |(_, k)| k);
    let (px, py) = place(w, s, k);
    let only = if code == Some(AIM_HULL) { HULL_ONLY } else { 0 };
    Some(((k as u8 + 1) | only, px, py))
}

/// Le vaisseau amiral `s` encaisse `dmg` dégâts, bouclier passé : ses composants prennent leur part, selon le lieu du coup
/// (`World::hit_part`, `hit_blast`) ; rend celle de la coque. Un coup sans lieu connu est pour elle.
pub fn absorb(w: &mut World, s: usize, dmg: i32) -> i32 {
    if w.hit_part & HULL_ONLY != 0 {
        return dmg;
    }
    let hit: Vec<usize> = match w.hit_blast {
        Some((x, y, r)) => {
            let r2 = ((r + SIZE) as i64).pow(2);
            (0..N).filter(|&k| !down(w, s, k)).filter(|&k| { let (px, py) = place(w, s, k); dist2(x, y, px, py) <= r2 }).collect()
        }
        None => (w.hit_part as usize).checked_sub(1).filter(|&k| !down(w, s, k)).into_iter().collect(),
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
        c.parts.resize(N, 0);
        c.parts[k] += taken;
        if taken == left {
            destroy(w, s, k);
        }
    }
    hull
}

/// Le composant `k` du vaisseau amiral `s` n'a plus de points de vie : ce qu'il faisait s'arrête.
fn destroy(w: &mut World, s: usize, k: usize) {
    let was = w.units.cold[s].parts_down;
    w.units.cold[s].parts_down |= 1 << k;
    let (x, y) = place(w, s, k);
    let (id, owner, hp) = (w.unit_id(s), w.units.owner[s] as i32, max(w, s, k));
    let h = crate::combat::shot_height(w, id) as i32 + PARTS[k].h;
    w.ev(EV_EXPLOSION, x, y, (TILE + hp / 20).min(4 * TILE) | h << 16, boom(0, hp / 4));
    w.ev(EV_PART, id as i32, k as i32 | owner << 8, x, y);
    match PARTS[k].kind {
        K_HANGAR => porteur::evacuate(w, s, was),
        K_BOUCLIER => {
            w.units.cold[s].shield = 0;
            w.units.cold[s].shield_down = 0;
        }
        _ => {}
    }
    // désignations accomplies
    let left = !w.units.cold[s].parts_down;
    w.units.cold[s].marks.retain(|m| m.1 as i32 == AIM_HULL || (0..N).any(|k| left >> k & 1 != 0 && covers(m.1 as i32, k)));
}

/// Une seconde de réparation dans le lien (lien::heal) : lien::HEAL_PM ‰ des points de vie de chaque composant abîmé.
pub fn repair(w: &mut World, s: usize) {
    for k in 0..w.units.cold[s].parts.len() {
        let lost = w.units.cold[s].parts[k];
        if lost == 0 {
            continue;
        }
        let max = max(w, s, k);
        let lost = (lost - (max * lien::HEAL_PM / 1000).max(1)).max(0);
        w.units.cold[s].parts[k] = lost;
        if down(w, s, k) && lost <= max - max * BACK_PM / 1000 {
            w.units.cold[s].parts_down &= !(1 << k);
            let (x, y) = place(w, s, k);
            let (id, owner) = (w.unit_id(s) as i32, w.units.owner[s] as i32);
            w.ev(EV_PART, id, k as i32 | owner << 8 | 1 << 16, x, y);
        }
    }
    // (tout est réparé : comme neuf)
    if w.units.cold[s].parts.iter().all(|&lost| lost == 0) {
        w.units.cold[s].parts.clear();
    }
}

/// Ordre O_L_PART du joueur `p` : ce que ses tirs visent sur le vaisseau amiral ennemi `id` ; -1 : plus rien en particulier. Sans
/// effet si son équipe ne voit pas ce vaisseau, ou si tout ce qu'il désigne est déjà détruit.
pub fn designate(w: &mut World, p: u8, id: u32, code: i32) {
    let Some(s) = w.unit(id).filter(|&s| w.units.kind[s] == U_L_AMIRAL) else { return };
    let team = w.team_of(p);
    if w.team_of(w.units.owner[s]) == team || !crate::combat::unit_seen(w, team, s) {
        return;
    }
    if code >= 0 && code != AIM_HULL && !(0..N).any(|k| covers(code, k) && !down(w, s, k)) {
        return;
    }
    let marks = &mut w.units.cold[s].marks;
    marks.retain(|m| m.0 != p);
    if code >= 0 {
        marks.push((p, code as u8));
        marks.sort_unstable();
    }
}

/// Composants du vaisseau amiral `s`, pour sa fiche (render::info_unit) : points de vie de chacun et maximum, rangs des
/// détruits, désignations [joueur, code, …] ; null pour une autre unité.
pub fn info(w: &World, s: usize) -> String {
    if w.units.kind[s] != U_L_AMIRAL {
        return "null".into();
    }
    let list = |v: Vec<i32>| v.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",");
    format!(
        "{{\"hp\":[{}],\"max\":[{}],\"down\":[{}],\"marks\":[{}]}}",
        list((0..N).map(|k| life(w, s, k)).collect()),
        list((0..N).map(|k| max(w, s, k)).collect()),
        list((0..N).filter(|&k| down(w, s, k)).map(|k| k as i32).collect()),
        list(w.units.cold[s].marks.iter().flat_map(|m| [m.0 as i32, m.1 as i32]).collect())
    )
}

/// Table des composants pour le client (`data_json`) : sortes, composants [sorte, vers l'avant, vers tribord, hauteur], nombre
/// d'armes (les premiers composants), réparation qui remet en service (‰), codes des désignations.
pub fn data_json() -> String {
    let kinds: Vec<String> = KINDS.iter().map(|k| format!("{{\"key\":\"{}\",\"name\":\"{}\",\"plural\":\"{}\",\"hp\":{},\"lost\":\"{}\"}}", k.key, k.name, k.plural, k.hp, k.lost)).collect();
    let parts: Vec<String> = PARTS.iter().map(|p| format!("[{},{},{},{}]", p.kind, p.f, p.r, p.h)).collect();
    format!("{{\"kinds\":[{}],\"parts\":[{}],\"arms\":{},\"back\":{},\"aimKind\":{},\"aimArms\":{},\"aimHull\":{}}}", kinds.join(","), parts.join(","), ARMS, BACK_PM, AIM_KIND, AIM_ARMS, AIM_HULL)
}
