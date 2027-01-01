//! Composants de chaque grande unité : sortes, points de vie, places (voir composants.rs).
//! Places relevées sur les modèles 3D (assets/models/), à l'échelle du jeu : une unité de modèle vaut `unitSize` / plus grand côté
//! du modèle, en cases. Un test du client les compare aux modèles (packages/client/test/composants.test.ts).

use super::{Part, PartKind, Plan, Role};
use crate::data::*;

const fn part(kind: u8, f: i32, r: i32, h: i32) -> Part {
    Part { kind, f, r, h }
}

/// Une sorte de composants : clé, rôle, noms (un seul, plusieurs), points de vie, ce qui arrive quand il est détruit.
const fn kind(key: &'static str, role: Role, name: &'static str, plural: &'static str, hp: i32, lost: &'static str) -> PartKind {
    PartKind { key, role, name, plural, hp, lost }
}

/// Plan d'une sorte d'unité, si elle a des composants.
#[inline]
pub fn plan(kind: u16) -> Option<&'static Plan> {
    match kind {
        U_L_AMIRAL => Some(&AMIRAL),
        _ => None,
    }
}

/// Hangars du vaisseau amiral : rang du premier (bâbord : les places paires), l'autre le suit.
pub const AMIRAL_HANGAR: usize = 32;

static AMIRAL: Plan = Plan {
    kinds: &[
        kind("rayon", Role::Gun, "Rayon de proue", "Rayon de proue", 16_000, "il ne tire plus"),
        kind("batterie", Role::Gun, "Batterie à plasma", "Batteries à plasma", 6_000, "elle ne tire plus"),
        kind("canon", Role::Gun, "Canon de flanc", "Canons de flanc", 3_500, "il ne tire plus"),
        kind("tourelle", Role::Gun, "Tourelle antiaérienne", "Tourelles antiaériennes", 3_000, "elle ne tire plus"),
        kind("forge", Role::Forge, "Forge à drones", "Forge à drones", 6_000, "plus aucun drone fabriqué à bord"),
        kind("hangar", Role::Hangar, "Hangar", "Hangars", 8_000, "ses quatre places sont perdues, ses vaisseaux d'attaque décollent"),
        kind("bouclier", Role::Shield, "Générateur de bouclier", "Générateur de bouclier", 9_000, "plus de bouclier"),
        kind("propulseur", Role::Drive, "Propulseur", "Propulseurs", 5_000, "vitesse à 60 % avec un seul propulseur, à 25 % sans aucun"),
        kind("passerelle", Role::Radar, "Passerelle", "Passerelle", 4_000, "plus de radar, et le lien n'est plus relayé autour du vaisseau"),
    ],
    parts: &[
        part(0, 1613, 0, 405),
        part(1, 1214, -160, 625),
        part(1, 1214, 160, 625),
        part(1, 223, -167, 687),
        part(1, 223, 167, 687),
        part(1, -573, -601, 622),
        part(1, -573, 601, 622),
        part(1, -1536, -496, 622),
        part(1, -1536, 496, 622),
        part(2, 718, -1487, 255),
        part(2, 718, 1487, 255),
        part(2, 358, -1487, 255),
        part(2, 358, 1487, 255),
        part(2, 0, -1487, 255),
        part(2, 0, 1487, 255),
        part(2, -538, -1487, 255),
        part(2, -538, 1487, 255),
        part(2, -897, -1487, 255),
        part(2, -897, 1487, 255),
        part(3, 1040, -1264, 506),
        part(3, 1040, 1264, 506),
        part(3, 356, -1016, 670),
        part(3, 356, 1016, 670),
        part(3, -611, -1016, 670),
        part(3, -611, 1016, 670),
        part(3, -1404, -1264, 506),
        part(3, -1404, 1264, 506),
        part(3, -146, -307, 687),
        part(3, -146, 307, 687),
        part(3, -1452, -346, 687),
        part(3, -1452, 346, 687),
        part(4, 419, 0, 684),
        part(5, -128, -1344, 496),
        part(5, -128, 1344, 496),
        part(6, -1061, 0, 1152),
        part(7, -2030, -279, 398),
        part(7, -2030, 279, 398),
        part(8, -663, 0, 1047),
    ],
    arms: 32,
    half_l: 2093,
    half_w: 1624,
    bow: 1624,
};
