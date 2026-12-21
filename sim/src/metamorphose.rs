//! Métamorphose des organismes de la Souche (voir docs/spec/races.md, « Métamorphose »).
//!
//! Un organisme de combat peut évoluer en sa forme supérieure (`LADDER` : un organisme existant d'un palier plus
//! élevé et de rôle voisin) en se mettant en cocon : ordre `O_METAMORPH`, refusé hors du terreau de son joueur ou
//! sans la recherche de la forme supérieure, ou si l'organisme n'a pas la vétérance exigée (`level`). L'organisme devient sur place une chrysalide (`U_CHRYSALIS`, ou
//! `U_CHRYSALIS_L` pour un futur Béhémoth) : immobile, sans arme, elle ne reçoit plus d'ordres et l'ennemi peut la
//! détruire. Elle garde l'identifiant de l'organisme (sélection et groupes la suivent), son expérience et sa
//! vétérance (`UnitCold::xp`, `lvl`), et la même part de ses points de vie.
//!
//! La métamorphose est gratuite : la vétérance en est le prix (avant le 2 décembre 2026, la chrysalide puisait la
//! différence des prix des deux formes dans son réseau). Si le terreau disparaît sous elle (racine coupée, terreau
//! devenu sec), elle **s'endort** : elle ne mûrit plus et ne puise plus rien, et reprend où elle en était quand le terreau
//! revient. Au bout de `duration` ticks de maturation, elle éclot dans sa forme supérieure (`emerge`), au même
//! endroit, avec la même vétérance.
//!
//! Rien de nouveau n'est sérialisé : la chrysalide garde les deux espèces dans `UnitCold::children` (forme
//! supérieure | organisme d'origine << 8) et sa maturation dans `pack_fuel` (ticks), deux champs que
//! `units::clear_orders` ne touche pas.

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Échelle d'évolution : (organisme, forme supérieure). Pas de forme supérieure pour la Reine, le semeur, les
/// œufs, les petits volants (planeur à membranes, frelon, ichneumon), la murène (elle ne quitte pas l'eau, donc jamais
/// le terreau), le Béhémoth, la ruche errante, le ver-gouffre ni la méduse céleste. La raie, seul volant qui évolue,
/// se pose pour son cocon (une chrysalide se tient au sol : voir `check`).
pub const LADDER: [(u16, u16); 14] = [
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
    // la raie, bombardier volant, devient la méduse céleste, géant volant qui sème l'acide
    (U_RAY, U_MEDUSA),
];

/// Durée de la métamorphose : 45 s, plus 30 s par palier de la forme supérieure (ticks).
pub const BASE_TICKS: u32 = 900;
pub const TIER_TICKS: u32 = 600;
/// Part minimale des points de vie (‰) en entrant en cocon ou en en sortant.
const MIN_HP: i64 = 250;
/// Raisons d'un refus (événement `EV_MORPH_REFUSED`).
pub const R_NO_FORM: i32 = 0;
pub const R_SOIL: i32 = 1;
pub const R_TECH: i32 = 2;
pub const R_LEVEL: i32 = 3;
/// Événements : métamorphose refusée [joueur, raison, organismes refusés, type du premier refusé] ; éclosion d'une
/// chrysalide [x, y, type de la chrysalide | forme supérieure << 8, joueur | orientation << 8].
pub const EV_MORPH_REFUSED: i32 = 65;
pub const EV_EMERGE: i32 = 66;
/// Tampon de rendu : bit de la maturation d'une chrysalide qui ne progresse pas (endormie).
pub const STILL_BIT: u32 = 0x8000;

#[inline]
pub fn is_chrysalis(kind: u16) -> bool {
    // (cocon de la Chimère : même conduite, voir chimere.rs)
    matches!(kind, U_CHRYSALIS | U_CHRYSALIS_L | U_CHIMERA_COCOON)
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

/// Vétérance exigée pour évoluer en `to` (niveau, `UnitCold::lvl`) : le palier de la forme supérieure moins 3, au
/// moins 1 (1 jusqu'au palier 4, 2 au palier 5, 3 pour les géants du palier 6).
pub fn level(to: u16) -> u8 {
    udef(to).tier.saturating_sub(3).clamp(1, MAX_LVL)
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
    if w.units.cold[s].lvl < level(to) {
        return Err(R_LEVEL);
    }
    if soil(w, s) == 0 {
        return Err(R_SOIL);
    }
    // un volant (la raie) se pose pour son cocon : il faut sous lui une case où une unité au sol tient (ni eau, ni
    // falaise, ni bâtiment)
    if crate::units::layer_of(&w.units, s) == Layer::Air && !w.map.passable(w.units.x[s] / TILE, w.units.y[s] / TILE, crate::units::pass_mask(Layer::Land)) {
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
    c.reload.clear();
    c.salvo_left = [0; 2];
    c.stun = 0;
    c.deployed = false;
    c.turret = 0;
    c.flags = 0;
}

/// Maturation (ticks) et durée d'une chrysalide.
fn progress(w: &World, s: usize, to: u16) -> (u32, u32) {
    let total = duration_of(w, w.units.owner[s], to);
    (w.units.cold[s].pack_fuel.clamp(0, total as i32) as u32, total)
}

/// Un tick d'une chrysalide (appelé par `units::update_units` à la place des ordres et des armes) : sur son
/// terreau, elle mûrit d'un tick ; hors du terreau, elle dort.
pub fn tick(w: &mut World, s: usize) {
    if w.units.kind[s] == U_CHIMERA_COCOON {
        crate::chimere::tick_cocoon(w, s);
        return;
    }
    let Some((_, to)) = content(w, s) else { return };
    if soil(w, s) == 0 {
        return;
    }
    let (p, total) = progress(w, s, to);
    let p2 = p + 1;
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
/// terreau).
pub fn view(w: &World, s: usize) -> u32 {
    if w.units.kind[s] == U_CHIMERA_COCOON {
        return crate::chimere::view(w, s);
    }
    let Some((_, to)) = content(w, s) else { return STILL_BIT };
    let (p, total) = progress(w, s, to);
    let still = soil(w, s) == 0;
    (p as u64 * 1000 / total.max(1) as u64) as u32 | if still { STILL_BIT } else { 0 }
}

/// Fiche d'une unité (JSON) : pour une chrysalide, {from, to, left, total, sleep (hors du terreau)} ; pour un
/// organisme qui a une forme supérieure, {to, level (vétérance exigée), total, why (-1 : possible ici, sinon la raison
/// du refus)} ; null sinon.
pub fn info(w: &World, s: usize) -> String {
    if let Some((from, to)) = content(w, s) {
        let (p, total) = progress(w, s, to);
        return format!("{{\"from\":{},\"to\":{},\"left\":{},\"total\":{},\"sleep\":{}}}", from, to, total - p, total, soil(w, s) == 0);
    }
    let Some(to) = target_of(w.units.kind[s]) else { return "null".into() };
    let why = match check(w, s) {
        Ok(_) => -1,
        Err(r) => r,
    };
    format!("{{\"to\":{},\"level\":{},\"total\":{},\"why\":{}}}", to, level(to), duration_of(w, w.units.owner[s], to), why)
}
