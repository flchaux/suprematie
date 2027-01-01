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
        kind("hangar", Role::Hangar, "Hangar", "Hangars", 8_000, "ses six places sont perdues, ses vaisseaux d'attaque décollent"),
        kind("bouclier", Role::Shield, "Générateur de bouclier", "Générateur de bouclier", 9_000, "plus de bouclier"),
        kind("propulseur", Role::Drive, "Propulseur", "Propulseurs", 5_000, "vitesse à 60 % avec un seul propulseur, à 25 % sans aucun"),
        kind("passerelle", Role::Radar, "Passerelle", "Passerelle", 4_000, "plus de radar, et le lien n'est plus relayé autour du vaisseau"),
    ],
    parts: &[
        part(0, 2304, 0, 578),
        part(1, 1735, -229, 893),
        part(1, 1735, 229, 893),
        part(1, 319, -239, 982),
        part(1, 319, 239, 982),
        part(1, -818, -858, 888),
        part(1, -818, 858, 888),
        part(1, -2194, -708, 888),
        part(1, -2194, 708, 888),
        part(2, 1025, -2124, 364),
        part(2, 1025, 2124, 364),
        part(2, 512, -2124, 364),
        part(2, 512, 2124, 364),
        part(2, 0, -2124, 364),
        part(2, 0, 2124, 364),
        part(2, -768, -2124, 364),
        part(2, -768, 2124, 364),
        part(2, -1282, -2124, 364),
        part(2, -1282, 2124, 364),
        part(3, 1486, -1805, 723),
        part(3, 1486, 1805, 723),
        part(3, 509, -1451, 957),
        part(3, 509, 1451, 957),
        part(3, -873, -1451, 957),
        part(3, -873, 1451, 957),
        part(3, -2005, -1805, 723),
        part(3, -2005, 1805, 723),
        part(3, -209, -439, 982),
        part(3, -209, 439, 982),
        part(3, -2074, -494, 982),
        part(3, -2074, 494, 982),
        part(4, 598, 0, 977),
        part(5, -249, -1793, 708),
        part(5, -249, 1793, 708),
        part(6, -1516, 0, 1646),
        part(7, -2900, -399, 568),
        part(7, -2900, 399, 568),
        part(8, -947, 0, 1496),
    ],
    arms: 32,
    half_l: 2990,
    half_w: 2320,
    bow: 2320,
};
