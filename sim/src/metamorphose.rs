//! Métamorphose des organismes de la Souche (voir docs/spec/races.md, « Métamorphose »).
//!
//! Un organisme de combat peut évoluer en sa forme supérieure (`LADDER` : un organisme existant d'un palier plus
//! élevé et de rôle voisin) en se mettant en cocon : ordre `O_METAMORPH`, refusé hors du terreau de son joueur ou
//! sans la recherche de la forme supérieure. L'organisme devient sur place une chrysalide (`U_CHRYSALIS`, ou
//! `U_CHRYSALIS_L` pour un futur Béhémoth) : immobile, sans arme, elle ne reçoit plus d'ordres et l'ennemi peut la
//! détruire. Elle garde l'identifiant de l'organisme (sélection et groupes la suivent), son expérience et sa
//! vétérance (`UnitCold::xp`, `lvl`), et la même part de ses points de vie.
//!
//! La chrysalide puise son prix (`cost`) à mesure qu'elle mûrit, dans le réseau de son terreau, comme un œuf ; sans
//! assez de sève, de sels ou d'eau, elle attend. Si le terreau disparaît sous elle (racine coupée, terreau devenu
//! sec), elle **s'endort** : elle ne mûrit plus et ne puise plus rien, et reprend où elle en était quand le terreau
//! revient. Au bout de `duration` ticks de maturation, elle éclot dans sa forme supérieure (`emerge`), au même
//! endroit, avec la même vétérance.
//!
//! Rien de nouveau n'est sérialisé : la chrysalide garde les deux espèces dans `UnitCold::children` (forme
//! supérieure | organisme d'origine << 8) et sa maturation dans `pack_fuel` (ticks), deux champs que
//! `units::clear_orders` ne touche pas ; `stuck` compte l'attente avant de réessayer de puiser.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Échelle d'évolution : (organisme, forme supérieure). Pas de forme supérieure pour la Reine, le semeur, les
/// œufs, les organismes volants (planeur à membranes, frelon, raie : une chrysalide se tient au sol), la murène (elle
/// ne quitte pas l'eau, donc jamais le terreau), le Béhémoth, la ruche errante ni le ver-gouffre.
pub const LADDER: [(u16, u16); 13] = [
    (U_GNAWER, U_SHELL),
    // le fouisseur devient le ver-gouffre, géant qui s'enterre comme lui (la carapace jusqu'au 2 décembre 2026)
    (U_BURROWER, U_WORM),
    (U_SPITTER, U_MEMBRANE),
    (U_BURSTER, U_MEMBRANE),
    (U_VINE, U_NURSE),
    (U_DART, U_HORNET),
    (U_SHELL, U_BEHEMOTH),
    (U_LEVIATHAN, U_BEHEMOTH),
    // organismes des paliers supérieurs : même parenté de rôles (artillerie vers bombardier, entrave vers soin)
    (U_NURSE, U_MATRON),
    (U_GREAT_SPITTER, U_RAY),
    (U_STRANGLER, U_MATRON),
    (U_CRUSHER, U_BEHEMOTH),
    // géants de fin de partie : la matrone, qui soigne, devient une ruche qui pond en marchant
    (U_MATRON, U_HIVE),
];

/// Durée de la métamorphose : 45 s, plus 30 s par palier de la forme supérieure (ticks).
pub const BASE_TICKS: u32 = 900;
pub const TIER_TICKS: u32 = 600;
/// Attente (ticks) d'une chrysalide qui n'a pas trouvé de quoi puiser.
const RETRY: u16 = 10;
/// Part minimale des points de vie (‰) en entrant en cocon ou en en sortant.
const MIN_HP: i64 = 250;
/// Raisons d'un refus (événement `EV_MORPH_REFUSED`).
pub const R_NO_FORM: i32 = 0;
pub const R_SOIL: i32 = 1;
pub const R_TECH: i32 = 2;
/// Événements : métamorphose refusée [joueur, raison, organismes refusés, type du premier refusé] ; éclosion d'une
/// chrysalide [x, y, type de la chrysalide | forme supérieure << 8, joueur | orientation << 8].
pub const EV_MORPH_REFUSED: i32 = 65;
pub const EV_EMERGE: i32 = 66;
/// Tampon de rendu : bit de la maturation d'une chrysalide qui ne progresse pas (endormie ou en attente).
pub const STILL_BIT: u32 = 0x8000;

#[inline]
pub fn is_chrysalis(kind: u16) -> bool {
    matches!(kind, U_CHRYSALIS | U_CHRYSALIS_L)
}

/// Forme supérieure d'un organisme, s'il en a une.
pub fn target_of(kind: u16) -> Option<u16> {
    LADDER.iter().find(|l| l.0 == kind).map(|l| l.1)
}

/// Chrysalide où mûrit la forme `to`.
pub fn chrysalis_of(to: u16) -> u16 {
    if udef(to).radius > 500 {
        U_CHRYSALIS_L
    } else {
        U_CHRYSALIS
    }
}

/// Durée de la métamorphose vers la forme `to` (ticks).
pub fn duration(to: u16) -> u32 {
    BASE_TICKS + TIER_TICKS * udef(to).tier as u32
}

/// Durée de la métamorphose vers `to` pour le joueur `owner` : deux fois plus courte avec la mutation Mue rapide.
pub fn duration_of(w: &World, owner: u8, to: u16) -> u32 {
    if w.players.get(owner as usize).is_some_and(|p| p.has_tech(T_S_QUICK_MOLT)) {
        duration(to) / 2
    } else {
        duration(to)
    }
}

/// Prix de la métamorphose de `from` en `to`, objet par objet : la différence des prix des deux formes, et au
/// moins la moitié du prix de la forme supérieure.
pub fn cost(from: u16, to: u16) -> Vec<(u8, u16)> {
    let src = udef(from).cost;
    udef(to)
        .cost
        .iter()
        .map(|&(it, n)| {
            let had = src.iter().find(|c| c.0 == it).map_or(0, |c| c.1);
            (it, n.saturating_sub(had).max(n.div_ceil(2)))
        })
        .collect()
}

/// Les deux espèces d'une chrysalide : (organisme d'origine, forme supérieure). Aucune pour une chrysalide vide
/// (vitrine des modèles), qui n'éclora pas.
pub fn content(w: &World, s: usize) -> Option<(u16, u16)> {
    if !is_chrysalis(w.units.kind[s]) {
        return None;
    }
    let c = w.units.cold[s].children;
    let (to, from) = (c & 0xff, c >> 8);
    (c != 0 && (to as usize) < UNITS.len() && target_of(from) == Some(to)).then_some((from, to))
}

/// Réseau dont le terreau porte l'unité `s` (0 : hors du terreau de son joueur).
pub fn soil(w: &World, s: usize) -> u16 {
    crate::souche::net_at(w, w.units.owner[s], w.units.x[s] / TILE, w.units.y[s] / TILE)
}

/// L'organisme `s` peut-il se mettre en cocon maintenant ? Sinon, la raison (R_…).
pub fn check(w: &World, s: usize) -> Result<u16, i32> {
    let Some(to) = target_of(w.units.kind[s]) else { return Err(R_NO_FORM) };
    if w.units.cold[s].carried_by != NONE {
        return Err(R_SOIL);
    }
    let t = udef(to).tech;
    if t != 0 && !w.players.get(w.units.owner[s] as usize).is_some_and(|p| p.has_tech(t)) {
        return Err(R_TECH);
    }
    if soil(w, s) == 0 {
        return Err(R_SOIL);
    }
    Ok(to)
}

/// Ordre « Métamorphose » pour les organismes `units` du joueur `p` (déjà vérifiés comme siens) : ceux qui le
/// peuvent entrent en cocon ; un seul événement résume les refus.
pub fn order(w: &mut World, p: u8, units: &[usize]) {
    let (mut refused, mut why, mut first) = (0, R_NO_FORM, NO_KIND);
    for &s in units {
        match check(w, s) {
            Ok(to) => start(w, s, to),
            Err(r) => {
                // un organisme sans forme supérieure, mêlé à d'autres, n'est pas un refus
                if r == R_NO_FORM && units.len() > 1 {
                    continue;
                }
                if refused == 0 || r > why {
                    why = r;
                    first = w.units.kind[s];
                }
                refused += 1;
            }
        }
    }
    if refused > 0 {
        w.ev(EV_MORPH_REFUSED, p as i32, why, refused, first as i32);
    }
}

/// Points de vie d'une unité à la même part (‰, un quart au moins) qu'avant son changement de forme.
fn same_share(w: &mut World, s: usize, share: i64) {
    let max = w.max_hp(s) as i64;
    w.units.hp[s] = (max * share.clamp(MIN_HP, 1000) / 1000).max(1) as i32;
}

fn share_of(w: &World, s: usize) -> i64 {
    w.units.hp[s].max(0) as i64 * 1000 / w.max_hp(s).max(1) as i64
}

/// L'organisme `s` s'arrête et devient une chrysalide qui mûrira en `to`.
pub fn start(w: &mut World, s: usize, to: u16) {
    let from = w.units.kind[s];
    let share = share_of(w, s);
    crate::units::clear_orders(w, s);
    w.units.kind[s] = chrysalis_of(to);
    same_share(w, s, share);
    let c = &mut w.units.cold[s];
    c.children = to | from << 8;
    c.pack_fuel = 0;
    c.wtarget = [NONE; 2];
    c.cooldown = [0; 2];
    c.salvo_left = [0; 2];
    c.stun = 0;
    c.deployed = false;
    c.turret = 0;
    c.flags = 0;
}

/// Quantité puisée d'un objet de prix `n` à la maturation `p` d'une métamorphose de `total` ticks.
fn drawn(n: u16, p: u32, total: u32) -> u32 {
    (n as u64 * p as u64).div_ceil(total.max(1) as u64).min(n as u64) as u32
}

/// Maturation (ticks) et durée d'une chrysalide.
fn progress(w: &World, s: usize, to: u16) -> (u32, u32) {
    let total = duration_of(w, w.units.owner[s], to);
    (w.units.cold[s].pack_fuel.clamp(0, total as i32) as u32, total)
}

/// Un tick d'une chrysalide (appelé par `units::update_units` à la place des ordres et des armes) : sur son
/// terreau, elle mûrit d'un tick et puise ce qu'elle doit ; hors du terreau, elle dort.
pub fn tick(w: &mut World, s: usize) {
    let Some((from, to)) = content(w, s) else { return };
    if w.units.cold[s].stuck > 0 {
        w.units.cold[s].stuck -= 1;
        return;
    }
    let net = soil(w, s);
    if net == 0 {
        return;
    }
    let (p, total) = progress(w, s, to);
    let p2 = p + 1;
    let dues: Vec<(u8, i32)> = cost(from, to).iter().map(|&(it, n)| (it, (drawn(n, p2, total) - drawn(n, p, total)) as i32)).collect();
    if dues.iter().any(|d| d.1 > 0) && !crate::souche::take_all(w, w.units.owner[s], net, &dues) {
        w.units.cold[s].stuck = RETRY;
        return;
    }
    w.units.cold[s].pack_fuel = p2 as i32;
    if p2 >= total {
        emerge(w, s, to);
    }
}

/// Éclosion : la chrysalide devient sa forme supérieure, sur place, avec la même part de points de vie et la
/// même vétérance.
pub fn emerge(w: &mut World, s: usize, to: u16) {
    let chrysalis = w.units.kind[s];
    let share = share_of(w, s);
    w.units.kind[s] = to;
    same_share(w, s, share);
    let c = &mut w.units.cold[s];
    c.children = 0;
    c.pack_fuel = 0;
    c.stuck = 0;
    let (x, y, facing, owner) = (w.units.x[s], w.units.y[s], w.units.facing[s], w.units.owner[s]);
    w.ev(EV_EMERGE, x, y, chrysalis as i32 | (to as i32) << 8, owner as i32 | (facing as i32) << 8);
}

/// Tampon de rendu : maturation d'une chrysalide (‰), avec STILL_BIT si elle ne progresse pas (endormie hors du
/// terreau, ou en attente de sève).
pub fn view(w: &World, s: usize) -> u32 {
    let Some((_, to)) = content(w, s) else { return STILL_BIT };
    let (p, total) = progress(w, s, to);
    let still = w.units.cold[s].stuck > 0 || soil(w, s) == 0;
    (p as u64 * 1000 / total.max(1) as u64) as u32 | if still { STILL_BIT } else { 0 }
}

/// Chrysalide qui puise dans un réseau (bilan de la zone) : le réseau, son organisme d'origine, sa forme supérieure
/// et la durée de la métamorphose (ticks).
pub fn load(w: &World, s: usize) -> Option<(u16, u16, u16, u32)> {
    let (from, to) = content(w, s)?;
    Some((soil(w, s), from, to, duration_of(w, w.units.owner[s], to)))
}

/// Fiche d'une unité (JSON) : pour une chrysalide, {from, to, left, total, paid ([objet, puisé, prix]), sleep (hors
/// du terreau), wait (pas de quoi puiser)} ; pour un organisme qui a une forme supérieure, {to, cost, total, why
/// (-1 : possible ici, sinon la raison du refus)} ; null sinon.
pub fn info(w: &World, s: usize) -> String {
    let list = |v: &[(u8, u16)], f: &dyn Fn(u8, u16) -> String| v.iter().map(|&(it, n)| f(it, n)).collect::<Vec<_>>().join(",");
    if let Some((from, to)) = content(w, s) {
        let (p, total) = progress(w, s, to);
        let paid = list(&cost(from, to), &|it, n| format!("[{},{},{}]", it, drawn(n, p, total), n));
        let sleep = soil(w, s) == 0;
        return format!(
            "{{\"from\":{},\"to\":{},\"left\":{},\"total\":{},\"paid\":[{}],\"sleep\":{},\"wait\":{}}}",
            from,
            to,
            total - p,
            total,
            paid,
            sleep,
            !sleep && w.units.cold[s].stuck > 0
        );
    }
    let Some(to) = target_of(w.units.kind[s]) else { return "null".into() };
    let why = match check(w, s) {
        Ok(_) => -1,
        Err(r) => r,
    };
    let c = list(&cost(w.units.kind[s], to), &|it, n| format!("[{},{}]", it, n));
    format!("{{\"to\":{},\"cost\":[{}],\"total\":{},\"why\":{}}}", to, c, duration_of(w, w.units.owner[s], to), why)
}
