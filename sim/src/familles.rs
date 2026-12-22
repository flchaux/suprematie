//! Forces et faiblesses selon l'arme et la cible (docs/spec/contenu.md, « Familles d'armes et catégories de
//! cible ») : chaque arme est d'une famille (balles, canon perforant, explosif, énergie, ions, feu, acide, morsure,
//! torpille), chaque cible d'une catégorie (organique, mécanisé léger, blindé, aérien, bâtiment, réplicateur) ; la
//! matrice `MULT` multiplie les dégâts. Rien n'est sauvegardé : tout se déduit des tables.

use crate::data::*;

/// Famille d'une arme.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Fam {
    /// balles : mitrailleuses, tourelles légères (tir de moins de `PERFORANT_DMG` dégâts)
    Balles = 0,
    /// canons perforants : obus de char, canons de l'Arche et des cavaliers, canons de rail, éperon du bélier
    Perforant = 1,
    /// obus en cloche, bombes, missiles
    Explosif = 2,
    /// traits d'énergie, plasma, lasers, rayons
    Energie = 3,
    Ions = 4,
    Feu = 5,
    /// crachats acides (Souche, nids)
    Acide = 6,
    /// morsures, griffes, mâchoires
    Morsure = 7,
    Torpille = 8,
}
pub const FAM_COUNT: usize = 9;
pub const FAM_NAMES: [&str; FAM_COUNT] = ["Balles", "Canon perforant", "Explosif", "Énergie", "Ions", "Feu", "Acide", "Morsure", "Torpille"];

/// Catégorie d'une cible.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Cat {
    /// organismes vivants (Souche) et bêtes de la faune
    Organique = 0,
    /// machine de moins de `ARMORED_HP` points de vie de base
    Leger = 1,
    /// machine d'au moins `ARMORED_HP` points de vie de base (chars, marcheurs, chenillards, navires, géants)
    Blinde = 2,
    /// machine volante (les volants de la Souche restent organiques)
    Aerien = 3,
    Batiment = 4,
    /// réplicateurs et leur ruche : leur propre règle (`nature::replicator_damage`), aucune ici
    Replicateur = 5,
}
pub const CAT_COUNT: usize = 6;
pub const CAT_NAMES: [&str; CAT_COUNT] = ["Organique", "Mécanisé léger", "Blindé", "Aérien", "Bâtiment", "Réplicateur"];

/// Un tir à balles d'au moins ces dégâts est un obus de canon (perforant).
pub const PERFORANT_DMG: i32 = 45;

/// Éperons du bélier : armes au contact (`Proj::Bite`) qui frappent comme un canon perforant.
pub const W_RAM_HORN: u8 = 73;
pub const W_RAM_SAWS: u8 = 105;

/// Multiplicateurs (‰ : 1000 = inchangé), une rangée par famille, une colonne par catégorie (organique, léger,
/// blindé, aérien, bâtiment, réplicateur).
pub const MULT: [[i32; CAT_COUNT]; FAM_COUNT] = [
    [1250, 1250, 750, 1000, 750, 1000],   // balles
    [750, 1000, 1250, 1000, 1000, 1000],  // canons perforants
    [1000, 1250, 900, 1000, 1250, 1000],  // explosifs
    [1100, 1000, 1000, 1000, 900, 1000],  // énergie
    [500, 1250, 1500, 1250, 750, 1000],   // ions
    [1500, 1100, 500, 1000, 500, 1000],   // feu
    [750, 1000, 1250, 1000, 1250, 1000],  // acide
    [1250, 1250, 750, 1000, 750, 1000],   // morsure
    [1000, 1000, 1000, 1000, 1000, 1000], // torpilles
];

/// Arme antipersonnel (mitrailleuse rotative du robot mitrailleur) : la moitié seulement contre un blindé ou un
/// bâtiment, au lieu des trois quarts des autres balles.
pub const ANTIPERSONNEL_VS_ARMOR: i32 = 500;

/// Famille d'une arme (None : pas une arme de la table, coup sans famille).
pub fn family(weapon: u8) -> Option<Fam> {
    let d = WEAPONS.get(weapon as usize)?;
    Some(match d.proj {
        Proj::Bullet if d.dmg >= PERFORANT_DMG => Fam::Perforant,
        Proj::Bullet => Fam::Balles,
        Proj::Rail => Fam::Perforant,
        Proj::Shell | Proj::Missile | Proj::Rocket | Proj::Bomb => Fam::Explosif,
        Proj::Blaster | Proj::Plasma | Proj::Laser | Proj::TwinLaser | Proj::Beam => Fam::Energie,
        Proj::Ion => Fam::Ions,
        Proj::Fire => Fam::Feu,
        Proj::Spit | Proj::Dart => Fam::Acide,
        Proj::Bite if weapon == W_RAM_HORN || weapon == W_RAM_SAWS => Fam::Perforant,
        Proj::Bite => Fam::Morsure,
        Proj::Torpedo => Fam::Torpille,
    })
}

/// Catégorie d'un type d'unité.
pub fn unit_category(kind: u16) -> Cat {
    let d = &UNITS[kind as usize];
    if kind == U_REPLICATOR {
        Cat::Replicateur
    } else if d.bio || matches!(kind, U_BEAST_S | U_BEAST_M | U_BEAST_L) {
        Cat::Organique
    } else if d.layer == Layer::Air {
        Cat::Aerien
    } else if d.hp >= ARMORED_HP {
        Cat::Blinde
    } else {
        Cat::Leger
    }
}

/// Catégorie d'un type de bâtiment.
pub fn building_category(kind: u16) -> Cat {
    if kind == B_HIVE {
        Cat::Replicateur
    } else {
        Cat::Batiment
    }
}

/// Multiplicateur (‰) de l'arme `weapon` contre la catégorie `cat` (1000 pour un coup sans famille et pour le
/// disrupteur).
pub fn mult(weapon: u8, cat: Cat) -> i32 {
    // disrupteur : sa propre règle (un vingtième aux troupes, un cinquième aux bâtiments, `nature::replicator_damage`)
    // (onde du disrupteur des Anciens : de même)
    if weapon == W_DISRUPTOR || weapon == W_L_DISRUPT {
        return 1000;
    }
    let Some(f) = family(weapon) else { return 1000 };
    if antipersonnel(weapon) && matches!(cat, Cat::Blinde | Cat::Batiment) {
        return ANTIPERSONNEL_VS_ARMOR;
    }
    MULT[f as usize][cat as usize]
}

/// Dégâts après la matrice : un coup qui portait garde au moins 1 point.
pub fn apply(weapon: u8, cat: Cat, dmg: i32) -> i32 {
    if dmg <= 0 {
        return dmg;
    }
    (dmg * mult(weapon, cat) / 1000).max(1)
}

/// Familles, catégories et matrice pour le client et les bots (`data_json`).
pub fn json() -> String {
    let names = |n: &[&str]| n.iter().map(|s| format!("\"{s}\"")).collect::<Vec<_>>().join(",");
    let rows: Vec<String> = MULT.iter().map(|r| format!("[{}]", r.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(","))).collect();
    format!(
        "\"families\":{{\"fam\":[{}],\"cat\":[{}],\"mult\":[{}],\"antipersonnel\":{},\"apWeapon\":{}}}",
        names(&FAM_NAMES),
        names(&CAT_NAMES),
        rows.join(","),
        ANTIPERSONNEL_VS_ARMOR,
        W_MINIGUN
    )
}
