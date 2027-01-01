//! Données du jeu : objets, recettes, bâtiments, unités, armes, recherches.
//! Les valeurs d'équilibrage sont provisoires (fixées pendant l'équilibrage).

use crate::fixed::TILE;

// ---------- Objets ----------
pub const IRON_ORE: u8 = 1;
pub const COPPER_ORE: u8 = 2;
pub const SILICON: u8 = 3;
pub const HYDROCARBON: u8 = 4;
pub const CRYSTAL: u8 = 5;
/// Geyser : « gisement » de vapeur (pas un objet), où seule une centrale géothermique se pose.
pub const GEYSER: u8 = 250;
pub const IRON_PLATE: u8 = 6;
pub const COPPER_PLATE: u8 = 7;
pub const STEEL: u8 = 8;
pub const WAFER: u8 = 9;
pub const GEAR: u8 = 10;
pub const CABLE: u8 = 11;
pub const CIRCUIT: u8 = 12;
pub const ENGINE: u8 = 13;
pub const AMMO: u8 = 14;
pub const PROCESSOR: u8 = 15;
pub const FUEL: u8 = 16;
pub const COMPOSITE: u8 = 17;
pub const REFINED_CRYSTAL: u8 = 18;
pub const ENERGY_CELL: u8 = 19;
pub const ARM_PART: u8 = 20;
pub const PACK1: u8 = 21;
/// Souche : sève et sels (réserve de chaque réseau de racines, voir souche.rs), ADN (recherche).
pub const SEVE: u8 = 27;
pub const SELS: u8 = 28;
pub const ADN: u8 = 29;
/// Transhumants : relevés (recherche par l'exploration, voir transhumants.rs).
pub const RELEVES: u8 = 30;
/// Souche : eau (réserve de chaque réseau, tirée par les puits ; voir eau.rs).
pub const EAU: u8 = 31;
/// Transhumants : minerai métallique, ce que donne la foreuse nomade sur un gisement de fer ou de cuivre après la
/// recherche Fonte mixte (`T_T_MIXED_ORE`) ; la fonderie nomade en tire des plaques de fer ou de cuivre.
pub const METAL_ORE: u8 = 32;
/// Anciens : masse et énergie, les deux seules ressources de la race, sur le compte du joueur (`Player::purse`,
/// voir legataires.rs).
pub const MASSE: u8 = 33;
pub const ENERGIE: u8 = 34;
pub const NUM_ITEMS: usize = 35;
/// Nombre d'objets des sauvegardes d'avant les races (format 2 et moins) : les tableaux d'objets
/// sauvegardés n'avaient que ces cases (voir ser.rs).
pub const NUM_ITEMS_V2: usize = 27;
/// Nombre d'objets des sauvegardes d'avant l'eau (format 13 et moins).
pub const NUM_ITEMS_V13: usize = 31;
/// Nombre d'objets des sauvegardes d'avant le minerai métallique (format 20 et moins).
pub const NUM_ITEMS_V20: usize = 32;
/// Nombre d'objets des sauvegardes d'avant la masse et l'énergie des Anciens (format 43 et moins).
pub const NUM_ITEMS_V43: usize = 33;

/// Cases des tableaux d'objets d'une sauvegarde au format `version`.
#[inline]
pub fn items_in(version: u32) -> usize {
    match version {
        0..=2 => NUM_ITEMS_V2,
        3..=13 => NUM_ITEMS_V13,
        14..=20 => NUM_ITEMS_V20,
        21..=43 => NUM_ITEMS_V43,
        _ => NUM_ITEMS,
    }
}

pub struct ItemDef {
    pub key: &'static str,
    pub name: &'static str,
    pub color: u32,
}

pub const ITEMS: [ItemDef; NUM_ITEMS] = [
    ItemDef { key: "none", name: "Rien", color: 0x000000 },
    ItemDef { key: "iron_ore", name: "Minerai de fer", color: 0x6b7a8f },
    ItemDef { key: "copper_ore", name: "Minerai de cuivre", color: 0xc0703a },
    ItemDef { key: "silicon", name: "Silicium", color: 0xd8d0b8 },
    ItemDef { key: "hydrocarbon", name: "Hydrocarbure", color: 0x2a2230 },
    ItemDef { key: "crystal", name: "Cristal", color: 0x66e0ff },
    ItemDef { key: "iron_plate", name: "Plaque de fer", color: 0xa8b4c4 },
    ItemDef { key: "copper_plate", name: "Plaque de cuivre", color: 0xe08a50 },
    ItemDef { key: "steel", name: "Acier", color: 0xdfe6ee },
    ItemDef { key: "wafer", name: "Plaquette de silicium", color: 0x7d7fa8 },
    ItemDef { key: "gear", name: "Engrenage", color: 0x8c96a3 },
    ItemDef { key: "cable", name: "Câble", color: 0xd9822b },
    ItemDef { key: "circuit", name: "Circuit", color: 0x3fa34d },
    ItemDef { key: "engine", name: "Moteur", color: 0x5a6470 },
    ItemDef { key: "ammo", name: "Munitions", color: 0xc9a227 },
    ItemDef { key: "processor", name: "Processeur", color: 0x2f6fd6 },
    ItemDef { key: "fuel", name: "Carburant", color: 0xe0c040 },
    ItemDef { key: "composite", name: "Composite", color: 0x4a4a58 },
    ItemDef { key: "refined_crystal", name: "Cristal raffiné", color: 0x9ff2ff },
    ItemDef { key: "energy_cell", name: "Cellule d'énergie", color: 0x7cf0a0 },
    ItemDef { key: "arm_part", name: "Bras (pièce)", color: 0xe6c84a },
    ItemDef { key: "pack1", name: "Données mécaniques", color: 0xd04040 },
    ItemDef { key: "pack2", name: "Données électroniques", color: 0x40b040 },
    ItemDef { key: "pack3", name: "Données militaires", color: 0x5a5a5a },
    ItemDef { key: "pack4", name: "Données avancées", color: 0x4060e0 },
    ItemDef { key: "pack5", name: "Données cristallines", color: 0x50e0e0 },
    ItemDef { key: "pack6", name: "Données orbitales", color: 0xf0f0f0 },
    ItemDef { key: "seve", name: "Sève", color: 0x7fc24a },
    ItemDef { key: "sels", name: "Sels", color: 0xd9d2c0 },
    ItemDef { key: "adn", name: "ADN", color: 0xc35bd6 },
    ItemDef { key: "releves", name: "Relevés", color: 0xe8b84a },
    ItemDef { key: "eau", name: "Eau", color: 0x4aa8e0 },
    ItemDef { key: "metal_ore", name: "Minerai métallique", color: 0x8f7d6b },
    ItemDef { key: "masse", name: "Masse", color: 0xb8c0c8 },
    ItemDef { key: "energie", name: "Énergie", color: 0x8fd8ff },
];

/// Ressource brute : minerais, silicium, hydrocarbure, cristal, et le minerai métallique des Transhumants. Une
/// fonderie ou une raffinerie nomade en prend deux fois plus (`input_need`).
#[inline]
pub fn is_raw(it: u8) -> bool {
    (IRON_ORE..=CRYSTAL).contains(&it) || it == METAL_ORE
}

/// Minerai de fer, de cuivre ou métallique : ce qu'une foreuse nomade qui connaît la Fonte mixte tire d'un
/// gisement de fer ou de cuivre (voir `transhumants::drill_output`).
#[inline]
pub fn is_metal(it: u8) -> bool {
    matches!(it, IRON_ORE | COPPER_ORE | METAL_ORE)
}

// ---------- Races ----------
/// Races jouables (voir docs/spec/races.md). Chaque bâtiment, unité et recherche appartient à une race ;
/// un joueur ne pose, ne produit et ne recherche que ceux de la sienne.
pub const RACE_INDUS: u8 = 0;
pub const RACE_SOUCHE: u8 = 1;
pub const RACE_TRANSH: u8 = 2;
pub const RACE_LEGAT: u8 = 3;
pub const NUM_RACES: usize = 4;

pub struct RaceDef {
    pub key: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
}

pub const RACES: [RaceDef; NUM_RACES] = [
    RaceDef { key: "industriels", name: "Industriels", desc: "Usines à tapis, électricité par zones, recherche par lots." },
    RaceDef { key: "souche", name: "Souche", desc: "Base vivante : racines, sève et sels partagés, recherche par l'ADN." },
    RaceDef { key: "transhumants", name: "Transhumants", desc: "Industrie mobile qui se déploie, Arche à améliorer, recherche par l'exploration et butin." },
    RaceDef { key: "anciens", name: "Anciens", desc: "Les bâtisseurs des ruines, revenus sur leur monde. Une seule base, la Cité, qui grandit seule. Collecteurs volants, masse et énergie, peu d'unités et puissantes." },
];

// ---------- Recettes ----------
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Crafter {
    Furnace = 0,
    Assembler = 1,
    Refinery = 2,
    Chemical = 3,
}

pub struct RecipeDef {
    pub key: &'static str,
    pub crafter: Crafter,
    pub inputs: &'static [(u8, u8)],
    pub output: (u8, u8),
    pub time: u16, // ticks à vitesse 100
    pub tech: u8,
}

macro_rules! r {
    ($k:expr, $c:ident, [$($i:expr),*], $o:expr, $t:expr, $tech:expr) => {
        RecipeDef { key: $k, crafter: Crafter::$c, inputs: &[$($i),*], output: $o, time: $t, tech: $tech }
    };
}

/// Recherches qui débloquent des recettes (voir RECIPES)
pub const T_AUTOMATION: u8 = 1;
/// Production terrestre : acquise au départ par les Industriels (voir `races::start_stock`)
pub const T_LAND_PROD: u8 = 2;
pub const T_ELECTRONICS: u8 = 4;
pub const T_CHEMISTRY: u8 = 9;

/// Recettes : celles de base (plaques, acier, engrenages, câbles, circuits, munitions, lots 1) sont
/// connues d'emblée ; les autres sont débloquées par une recherche (test : recipes_follow_the_tech_tree).
/// Carburant et composites restent libres : leur machine (raffinerie, usine chimique) est déjà verrouillée.
pub const RECIPES: [RecipeDef; 23] = [
    r!("iron_plate", Furnace, [(IRON_ORE, 1)], (IRON_PLATE, 1), 40, 0),
    r!("copper_plate", Furnace, [(COPPER_ORE, 1)], (COPPER_PLATE, 1), 40, 0),
    // 4 plaques par acier (5 avant le 13 décembre 2026), un acier à la fois
    r!("steel", Furnace, [(IRON_PLATE, 4)], (STEEL, 1), 160, 0),
    r!("wafer", Furnace, [(SILICON, 1)], (WAFER, 1), 60, T_ELECTRONICS),
    r!("gear", Assembler, [(IRON_PLATE, 2)], (GEAR, 1), 20, 0),
    r!("cable", Assembler, [(COPPER_PLATE, 1)], (CABLE, 2), 10, 0),
    r!("circuit", Assembler, [(IRON_PLATE, 1), (CABLE, 3)], (CIRCUIT, 1), 20, 0),
    r!("engine", Assembler, [(STEEL, 1), (GEAR, 2)], (ENGINE, 1), 100, T_ELECTRONICS),
    r!("ammo", Assembler, [(STEEL, 1), (COPPER_PLATE, 2)], (AMMO, 2), 60, 0),
    r!("processor", Assembler, [(CIRCUIT, 2), (WAFER, 1)], (PROCESSOR, 1), 120, T_ELECTRONICS),
    r!("arm_part", Assembler, [(CIRCUIT, 1), (GEAR, 1), (IRON_PLATE, 1)], (ARM_PART, 1), 20, T_AUTOMATION),
    // lots de recherche : recettes 2,5 fois plus courtes depuis le 24 décembre 2026 (100, 120, 200, 280, 280, 420 avant),
    // comme les unités de recherche des Industriels (`TECHS`) : sans elles, les laboratoires plus rapides manquaient de lots
    r!("pack1", Assembler, [(GEAR, 1), (COPPER_PLATE, 1)], (PACK1, 1), 40, 0),
    r!("pack2", Assembler, [(CIRCUIT, 1), (ARM_PART, 1)], (PACK1 + 1, 1), 48, T_AUTOMATION),
    r!("pack3", Assembler, [(AMMO, 1), (STEEL, 1)], (PACK1 + 2, 1), 80, T_ELECTRONICS),
    r!("pack4", Assembler, [(PROCESSOR, 1), (COMPOSITE, 1)], (PACK1 + 3, 2), 112, T_CHEMISTRY),
    r!("pack5", Assembler, [(REFINED_CRYSTAL, 1), (PROCESSOR, 1)], (PACK1 + 4, 2), 112, T_CRYSTAL_REFINING),
    r!("pack6", Assembler, [(ENERGY_CELL, 1), (COMPOSITE, 1), (PROCESSOR, 1)], (PACK1 + 5, 3), 168, T_CRYSTAL_REFINING),
    r!("fuel", Refinery, [(HYDROCARBON, 2)], (FUEL, 1), 40, 0),
    r!("refined_crystal", Refinery, [(CRYSTAL, 2)], (REFINED_CRYSTAL, 1), 100, T_CRYSTAL_REFINING),
    r!("composite", Chemical, [(FUEL, 2), (STEEL, 1)], (COMPOSITE, 1), 120, 0),
    r!("energy_cell", Assembler, [(REFINED_CRYSTAL, 1), (PROCESSOR, 2)], (ENERGY_CELL, 1), 200, T_CRYSTAL_REFINING),
    // Transhumants, Fonte mixte : la fonderie nomade tire du minerai métallique une plaque de fer ou de cuivre
    r!("iron_plate_mixed", Furnace, [(METAL_ORE, 1)], (IRON_PLATE, 1), 40, T_T_MIXED_ORE),
    r!("copper_plate_mixed", Furnace, [(METAL_ORE, 1)], (COPPER_PLATE, 1), 40, T_T_MIXED_ORE),
];
pub const RECIPE_NONE: u8 = 255;

/// Recette de fonderie qui fond la ressource brute `raw` (minerai de fer, de cuivre, silicium) : la
/// seule recette de fonderie dont l'unique ingrédient est cette ressource. Sert à la récolte du
/// commandant (fonderie intégrée). Hydrocarbure et cristal n'en ont pas (raffinerie).
pub fn smelt_recipe(raw: u8) -> Option<usize> {
    if raw == 0 || raw > CRYSTAL {
        return None;
    }
    RECIPES.iter().position(|r| r.crafter == Crafter::Furnace && r.inputs.len() == 1 && r.inputs[0].0 == raw)
}

/// Stock d'un dépôt : plafond de chaque objet, par niveau (l'entrepôt d'équipe a celui du niveau 1).
pub const DEPOT_CAP: [i32; 2] = [600, 2000];
/// Ressources de départ, dans le dépôt posé à côté du générateur principal.
pub const START_ITEMS: &[(u8, u16)] = &[(IRON_PLATE, 300), (COPPER_PLATE, 150), (STEEL, 20), (GEAR, 40), (CIRCUIT, 20)];
/// Drones de ravitaillement (voir drones.rs) : objets par voyage, vitesse (sous-unités par tick).
pub const DRONE_CAP: u16 = 10;
pub const DRONE_SPEED: i32 = 16 * 256 / 20;
/// Usines d'unités : drones et rayon de ravitaillement (cases).
pub const FACTORY_DRONES: u8 = 4;
pub const FACTORY_SUPPLY: i32 = 30;
/// Rayon (cases) des paiements immédiats, du collecteur de surplus et de l'affichage « à portée ».
pub const NEAR_SUPPLY: i32 = 30;
/// Relais logistiques (voir drones.rs) : rayon de leur zone (cases, entre centres) : dépôts du réseau et
/// destinations servies ; distance (cases) jusqu'à laquelle deux relais se relient (zones qui se touchent) ;
/// drones par relais ; vitesse de leurs drones (sous-unités par tick : 24 cases par seconde).
pub const RELAY_RANGE: i32 = 20;
pub const RELAY_LINK: i32 = 40;
pub const RELAY_DRONES: u8 = 4;
pub const RELAY_DRONE_SPEED: i32 = 24 * 256 / 20;
/// Amélioration d'un dépôt (plus haut, plus grand) : coût, recherche, durée (secondes).
pub const DEPOT_UPGRADE_COST: &[(u8, u16)] = &[(STEEL, 20), (GEAR, 10), (CIRCUIT, 6)];
pub const DEPOT_UPGRADE_TECH: u8 = T_AUTOMATION;
pub const DEPOT_UPGRADE_TIME: u16 = 20;
/// Objets filtrés au plus en sortie d'un dépôt amélioré.
pub const MAX_FILTERS: usize = 4;

/// Niveaux d'un extracteur (amélioration sur place) : vitesse et consommation en % du niveau 0,
/// coût de passage à ce niveau et recherche requise.
pub struct ExtractorLevel {
    pub speed: u32,
    pub power: i32,
    pub cost: &'static [(u8, u16)],
    pub tech: u8,
    /// durée de l'amélioration vers ce niveau (secondes) : le bâtiment ne travaille pas pendant ce temps
    pub time: u16,
}
pub const EXTRACTOR_LEVELS: [ExtractorLevel; 3] = [
    ExtractorLevel { speed: 100, power: 100, cost: &[], tech: 0, time: 0 },
    ExtractorLevel { speed: 160, power: 140, cost: &[(STEEL, 10), (GEAR, 8), (CIRCUIT, 4)], tech: T_AUTOMATION, time: 20 },
    ExtractorLevel { speed: 230, power: 190, cost: &[(STEEL, 20), (ENGINE, 4), (PROCESSOR, 2)], tech: T_ELECTRONICS, time: 30 },
];

/// Niveaux d'une fonderie (amélioration sur place, comme l'extracteur) : vitesse et consommation en %
/// du modèle de base, coût de passage, recherche et durée. Ils suivent ceux de l'extracteur : une
/// fonderie améliorée suit le minerai d'un extracteur du même niveau.
pub const FURNACE_LEVELS: [ExtractorLevel; 3] = [
    ExtractorLevel { speed: 100, power: 100, cost: &[], tech: 0, time: 0 },
    ExtractorLevel { speed: 160, power: 140, cost: &[(STEEL, 8), (GEAR, 6), (CIRCUIT, 4)], tech: T_AUTOMATION, time: 20 },
    ExtractorLevel { speed: 230, power: 190, cost: &[(STEEL, 16), (ENGINE, 3), (PROCESSOR, 2)], tech: T_ELECTRONICS, time: 30 },
];

/// Niveaux d'un générateur (amélioration sur place) : production (kW), coût de passage à ce niveau,
/// recherche requise et durée (secondes, sans production pendant ce temps).
pub struct GeneratorLevel {
    pub prod: i32,
    pub cost: &'static [(u8, u16)],
    pub tech: u8,
    pub time: u16,
}
pub const GENERATOR_LEVELS: [GeneratorLevel; 3] = [
    GeneratorLevel { prod: 400, cost: &[], tech: 0, time: 0 },
    GeneratorLevel { prod: 650, cost: &[(STEEL, 8), (GEAR, 6), (CIRCUIT, 4)], tech: T_AUTOMATION, time: 15 },
    GeneratorLevel { prod: 1000, cost: &[(STEEL, 16), (ENGINE, 3), (CIRCUIT, 6)], tech: T_ELECTRONICS, time: 25 },
];

/// Niveaux du générateur principal (amélioration sur place) : rayon de sa zone (`supply`, cases autour
/// de l'emprise) et portée de liaison (`connect`), coût de passage, recherche et durée (secondes). La
/// production ne change pas (1 500 kW) et, contrairement aux autres générateurs, il reste en service
/// pendant le chantier : c'est le cœur de la base. Niveau 1 : zone et liaison +50 % (18 → 27, 30 → 45).
/// Coût élevé, près d'une fois et demie le générateur principal lui-même (≈ 400 plaques de fer et 60 de
/// cuivre une fois tout fondu et assemblé) : un investissement de milieu de partie, au même palier
/// (électronique) que le niveau 3 des générateurs, qui ouvre l'accès aux gisements de l'anneau
/// (voir map::RING_KINDS) sans relais.
pub struct MainGeneratorLevel {
    pub supply: i32,
    pub connect: i32,
    pub cost: &'static [(u8, u16)],
    pub tech: u8,
    pub time: u16,
}
pub const MAIN_GENERATOR_LEVELS: [MainGeneratorLevel; 2] = [
    MainGeneratorLevel { supply: 18, connect: 30, cost: &[], tech: 0, time: 0 },
    MainGeneratorLevel { supply: 27, connect: 45, cost: &[(STEEL, 60), (ENGINE, 15), (CIRCUIT, 40)], tech: T_ELECTRONICS, time: 60 },
];

/// Niveaux d'un pondoir de la Souche, graine-mère (ou couveuse d'une ancienne partie) : amélioration sur place, payée par
/// son réseau de racines, sans arrêter la ponte ; portées qui couvent en même temps au plus, coût de passage, recherche
/// et durée (secondes).
pub struct BroodLevel {
    pub litters: u16,
    pub cost: &'static [(u8, u16)],
    pub tech: u8,
    pub time: u16,
}
pub const BROOD_LEVELS: [BroodLevel; 3] = [
    BroodLevel { litters: 3, cost: &[], tech: 0, time: 0 },
    BroodLevel { litters: 4, cost: &[(SEVE, 200), (SELS, 80)], tech: 0, time: 30 },
    BroodLevel { litters: 6, cost: &[(SEVE, 500), (SELS, 200)], tech: 0, time: 60 },
];


/// Recherches qui ouvrent les niveaux 2 et 3 des usines d'unités (voir FACTORY_LEVELS).
pub const T_ASSAULT: u8 = 12;
pub const T_HEAVY_AIR: u8 = 13;
pub const T_DESTROYER: u8 = 22;
pub const T_SHOCK: u8 = 25;
pub const T_STRAT_BOMBER: u8 = 32;
pub const T_MISSILE_CRUISER: u8 = 33;

/// Niveau d'une usine d'unités des Industriels (amélioration sur place, comme l'extracteur) : vitesse de
/// production en % du niveau 1, coût de passage à ce niveau, recherche requise et durée (secondes, sans
/// production pendant ce temps). Le niveau ouvre les unités des paliers supérieurs : factory_level_needed.
pub struct FactoryLevel {
    pub speed: u32,
    pub cost: &'static [(u8, u16)],
    pub tech: u8,
    pub time: u16,
}
/// Niveaux des usines terrestre, aérienne et navale (index : FactoryKind - 1). L'usine géante n'en a pas.
pub const FACTORY_LEVELS: [[FactoryLevel; 3]; 3] = [
    [
        FactoryLevel { speed: 100, cost: &[], tech: 0, time: 0 },
        FactoryLevel { speed: 125, cost: &[(IRON_PLATE, 60), (GEAR, 20), (ENGINE, 8), (CIRCUIT, 20)], tech: T_ASSAULT, time: 40 },
        FactoryLevel { speed: 150, cost: &[(STEEL, 40), (ENGINE, 10), (COMPOSITE, 15), (PROCESSOR, 12)], tech: T_SHOCK, time: 60 },
    ],
    [
        FactoryLevel { speed: 100, cost: &[], tech: 0, time: 0 },
        FactoryLevel { speed: 125, cost: &[(IRON_PLATE, 50), (ENGINE, 10), (CIRCUIT, 25)], tech: T_HEAVY_AIR, time: 40 },
        FactoryLevel { speed: 150, cost: &[(STEEL, 40), (ENGINE, 10), (COMPOSITE, 15), (PROCESSOR, 12)], tech: T_STRAT_BOMBER, time: 60 },
    ],
    [
        FactoryLevel { speed: 100, cost: &[], tech: 0, time: 0 },
        FactoryLevel { speed: 125, cost: &[(STEEL, 25), (ENGINE, 15), (CIRCUIT, 25), (PROCESSOR, 5)], tech: T_DESTROYER, time: 50 },
        FactoryLevel { speed: 150, cost: &[(STEEL, 50), (ENGINE, 10), (COMPOSITE, 20), (PROCESSOR, 15)], tech: T_MISSILE_CRUISER, time: 75 },
    ],
];

/// Niveaux d'une usine selon son genre (vide : usine géante, aucun).
pub fn factory_levels(f: FactoryKind) -> &'static [FactoryLevel] {
    match f {
        FactoryKind::Land => &FACTORY_LEVELS[0],
        FactoryKind::Air => &FACTORY_LEVELS[1],
        FactoryKind::Naval => &FACTORY_LEVELS[2],
        _ => &[],
    }
}

/// Niveau d'usine (0 : le premier) qu'exige une unité des Industriels, d'après son palier de recherche. Usines
/// terrestre et aérienne : paliers 1 et 2 au niveau 1, paliers 3 et 4 au niveau 2, palier 5 au niveau 3 ;
/// usine navale (elle arrive au palier 3) : palier 3 au niveau 1, palier 4 au niveau 2, palier 5 au niveau 3.
/// Usine géante et autres races : 0.
pub fn factory_level_needed(kind: u16) -> u8 {
    let d = udef(kind);
    if d.race != RACE_INDUS {
        return 0;
    }
    match d.factory {
        FactoryKind::Land | FactoryKind::Air => match d.tier {
            0..=2 => 0,
            3 | 4 => 1,
            _ => 2,
        },
        FactoryKind::Naval => d.tier.saturating_sub(3).min(2),
        _ => 0,
    }
}

// ---------- Armes ----------
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Proj {
    Bullet = 0,
    Shell = 1,
    Missile = 2,
    Bomb = 3,
    Torpedo = 4,
    Beam = 5,
    Plasma = 6,
    Ion = 7,
    Laser = 8,
    /// trait d'énergie rouge ou vert (armes inspirées des blasters)
    Blaster = 9,
    /// souffle de feu (rayon prolongé orange)
    Fire = 10,
    /// canon de rail : projectile cinétique très rapide, trait bleu-blanc
    Rail = 11,
    /// morsure des bêtes de la faune (corps-à-corps, instantanée, sans trait)
    Bite = 12,
    /// crachat acide d'un nid de la faune (boule verte en cloche)
    Spit = 13,
    /// dard de la Souche : aiguille organique rapide, tirée droit (trait fin vert) ; famille acide comme le crachat
    Dart = 14,
    /// roquette non guidée, tirée en salve dispersée (lance-roquettes à saturation, nacelles et roquettes des
    /// Transhumants) : petite ogive à traînée de fumée. La simulation la traite comme `Missile` (famille explosifs,
    /// en cloche, par-dessus les murs) ; elle n'est jamais un missile tactique (`tactical_missile` : la défense
    /// antimissile tactique ne l'abat pas)
    Rocket = 15,
    /// double laser continu : deux rayons parallèles tenus sur la cible (`sustain`), tirés des deux canons (colosse,
    /// tourelle laser). La simulation le traite comme `Laser` ; seul l'affichage et le son diffèrent
    TwinLaser = 16,
}

pub const M_LAND: u8 = 1;
pub const M_NAVAL: u8 = 2;
pub const M_SUB: u8 = 4;
pub const M_AIR: u8 = 8;
pub const M_SURF: u8 = M_LAND | M_NAVAL;

/// Canons au plus d'une unité : `UnitDef::weapons` donne une entrée par canon, et les canons d'une même arme se
/// suivent (huit fois l'arme des batteries du cuirassé stellaire). Chacun a sa recharge et tire dès qu'il est prêt ;
/// ceux d'une même arme visent la même cible (voir combat::unit_weapons). 31 pour le vaisseau amiral des Anciens.
pub const MAX_GUNS: usize = 32;
/// Sortes d'armes au plus d'une unité (canons d'armes différentes : une cible par sorte, combat::kind_target).
pub const MAX_WEAPON_KINDS: usize = 4;

pub struct WeaponDef {
    pub dmg: i32,
    pub range: i32, // en cases
    /// portée minimale (cases) : une cible au sol plus proche (de centre à centre) n'est pas tirable ; une cible
    /// en vol n'a pas de portée minimale. 0 : aucune.
    pub min_range: i32,
    pub cooldown: u16,
    pub proj: Proj,
    pub speed: i32, // cases par seconde (0 = instantané)
    pub aoe: i32,   // en 1/256 de case
    pub mask: u8,
    pub stun: u16,
    pub salvo: u8,
    pub prefer_buildings: bool,
    /// rayon prolongé : durée en ticks (0 : tir ordinaire). Les dégâts `dmg` sont infligés à chaque tick
    /// tant que la source et la cible restent à portée.
    pub sustain: u16,
    /// dispersion de la salve (1/256 de case) : chaque projectile tombe au hasard dans ce rayon autour du
    /// point visé, même le premier (0 : salve groupée)
    pub spread: i32,
    /// arme à lancée (sulfateuse) : ticks de tir pour atteindre sa pleine cadence (0 : cadence fixe). Lancée à 0, un
    /// tir toutes les `cooldown` ticks ; lancée pleine, toutes les `cooldown / SPIN_FAST` (voir combat::spin_cooldown)
    pub spin: u16,
}

/// Arme à lancée : cadence à pleine vitesse, en multiple de la cadence de départ.
pub const SPIN_FAST: u16 = 8;
/// Arme à lancée sans cible (ou paralysée) : elle ralentit de ce nombre de ticks de lancée par tick.
pub const SPIN_DECAY: u16 = 2;

macro_rules! w {
    ($dmg:expr, $range:expr, $cd:expr, $proj:ident, $speed:expr, $aoe:expr, $mask:expr) => {
        WeaponDef { dmg: $dmg, range: $range, min_range: 0, cooldown: $cd, proj: Proj::$proj, speed: $speed, aoe: $aoe, mask: $mask, stun: 0, salvo: 1, prefer_buildings: false, sustain: 0, spread: 0, spin: 0 }
    };
    ($dmg:expr, $range:expr, $cd:expr, $proj:ident, $speed:expr, $aoe:expr, $mask:expr, $($f:ident : $v:expr),*) => {
        WeaponDef { $($f: $v,)* ..w!($dmg, $range, $cd, $proj, $speed, $aoe, $mask) }
    };
}

/// Faune (bêtes, réplicateur, tripode) : points de vie et dégâts par seconde baissés de 6 % environ le 23 décembre 2026
/// (avant : petit mordeur 120 PV, 12 dégâts toutes les 15 ticks ; mordeur 450, 40 ; grand mordeur 1 600, 140 ;
/// réplicateur 300, 26 ; tripode 7 000, rayon toutes les 70 ticks).
pub const WEAPONS: [WeaponDef; 194] = [
    w!(100, 22, 20, Bullet, 40, 0, M_SURF),                             // 0 canon du commandant
    w!(220, 26, 20, Plasma, 40, 256, M_SURF),                           // 1 canon renforcé
    w!(14, 14, 20, Blaster, 35, 0, M_SURF),                             // 2 robot de ligne
    w!(7, 11, 10, Blaster, 35, 0, M_SURF),                              // 3 moto
    w!(45, 18, 30, Bullet, 35, 0, M_SURF),                              // 4 char léger
    w!(70, 34, 80, Shell, 14, 384, M_SURF, min_range: 9),               // 5 artillerie
    w!(22, 28, 10, Bullet, 50, 200, M_AIR),                             // 6 flak
    w!(28, 20, 16, Blaster, 40, 0, M_SURF, salvo: 2),                   // 7 marcheur d'assaut
    w!(90, 22, 40, Plasma, 35, 128, M_SURF),                            // 8 char glisseur
    w!(260, 60, 200, Missile, 14, 384, M_SURF, prefer_buildings: true, min_range: 15), // 9 missiles tactiques
    w!(10, 24, 120, Ion, 30, 640, M_SURF, stun: 60),                    // 10 canon à ions
    w!(22, 30, 100, Missile, 18, 64, M_SURF | M_AIR, salvo: 6, min_range: 4), // 11 essaim de drones (portée minimale au sol seulement)
    w!(130, 26, 50, Blaster, 35, 256, M_SURF, salvo: 2),                // 12 marcheur de siège
    w!(170, 22, 30, Plasma, 35, 256, M_SURF),                           // 13 robot de choc
    w!(650, 90, 160, Shell, 18, 900, M_SURF, min_range: 30),            // 14 artillerie lourde
    w!(26, 12, 8, Blaster, 60, 0, M_AIR),                               // 15 intercepteur
    w!(45, 10, 20, Plasma, 40, 0, M_SURF),                              // 16 planeur
    w!(32, 14, 14, Blaster, 40, 0, M_SURF, salvo: 2),                   // 17 canonnière
    w!(420, 3, 100, Bomb, 8, 768, M_SURF),                              // 18 bombes
    w!(85, 16, 16, Missile, 40, 0, M_AIR),                              // 19 chasseur de supériorité
    w!(3200, 3, 200, Bomb, 8, 1280, M_SURF, prefer_buildings: true),    // 20 bombe stratégique
    w!(45, 26, 30, Bullet, 35, 128, M_SURF),                            // 21 frégate
    w!(15, 20, 12, Bullet, 50, 0, M_AIR),                               // 22 frégate AA
    w!(220, 20, 80, Torpedo, 12, 0, M_NAVAL | M_SUB),                   // 23 torpilles
    w!(160, 34, 100, Bullet, 35, 256, M_SURF, salvo: 2),                // 24 destroyer : une des deux tourelles doubles avant
    w!(320, 90, 160, Missile, 16, 512, M_SURF, prefer_buildings: true, min_range: 22), // 25 croiseur missiles
    w!(40, 34, 8, Missile, 40, 0, M_AIR),                               // 26 croiseur AA
    w!(45, 32, 80, Laser, 0, 128, M_SURF, sustain: 60),                 // 27 laser araignée (3 s)
    w!(45, 28, 66, TwinLaser, 0, 128, M_SURF, sustain: 50),             // 28 double laser du colosse (2,5 s, un rayon par bras-canon)
    w!(180, 30, 60, Plasma, 35, 384, M_SURF, salvo: 2),                 // 29 forteresse : double canon de la tourelle principale
    w!(160, 4, 20, Bomb, 8, 640, M_SURF),                               // 30 vaisseau-mère
    w!(280, 40, 30, Laser, 60, 384, M_SURF),                            // 31 croiseur hyperespace : une des deux tourelles laser
    w!(50, 30, 20, Bullet, 60, 0, M_AIR),                               // 32 croiseur hyperespace : une des deux tourelles AA
    w!(40, 22, 16, Bullet, 40, 0, M_SURF),                              // 33 tourelle légère
    w!(45, 34, 12, Bullet, 60, 256, M_AIR),                             // 34 tourelle AA
    w!(200, 30, 40, Plasma, 40, 128, M_SURF),                           // 35 tourelle lourde
    w!(450, 150, 140, Shell, 20, 768, M_SURF, min_range: 45),           // 36 artillerie fixe
    w!(6000, 0, 1200, Beam, 0, 1536, M_SURF),                           // 37 canon orbital
    w!(35, 26, 20, Bullet, 50, 0, M_AIR),                               // 38 araignée : un des deux affûts AA jumelés
    w!(260, 26, 30, Bullet, 40, 256, M_SURF),                           // 39 blatte : un des deux canons-mandibules
    w!(30, 24, 8, Bullet, 60, 0, M_AIR),                                // 40 mitrailleuses AA de la blatte
    w!(40, 16, 70, Fire, 0, 512, M_SURF, sustain: 50),                  // 41 souffle de feu du dragon (2,5 s)
    w!(120, 28, 30, Plasma, 30, 256, M_SURF | M_AIR),                   // 42 perle d'énergie du dragon
    w!(140, 44, 48, Blaster, 50, 192, M_SURF),                          // 43 cuirassé stellaire : une des huit batteries laser
    w!(40, 32, 24, Blaster, 70, 0, M_AIR),                              // 44 cuirassé stellaire : une des huit tourelles AA de défense rapprochée
    w!(80, 22, 24, Bullet, 40, 0, M_SURF),                              // 45 canon du Gardien
    w!(45, 34, 240, Rocket, 16, 256, M_SURF, salvo: 16, spread: 900, min_range: 6), // 46 roquettes à saturation
    w!(18, 12, 14, Blaster, 40, 0, M_SURF),                             // 47 fusil du commando
    w!(450, 2, 300, Plasma, 20, 160, M_LAND, prefer_buildings: true),   // 48 charge du commando
    w!(240, 40, 50, Plasma, 40, 256, M_SURF),                           // 49 tourelle mobile déployée
    w!(1600, 3, 300, Bomb, 8, 640, M_SURF),                             // 50 bombe du bombardier furtif
    w!(10, 3, 300, Ion, 8, 1280, M_SURF, stun: 120),                    // 51 impulsion électromagnétique
    w!(20, 18, 10, Bullet, 50, 0, M_AIR),                               // 52 tourelle AA du transport lourd
    w!(35, 28, 8, Bullet, 60, 0, M_AIR),                                // 53 défense AA du porte-avions
    w!(700, 75, 240, Rail, 120, 192, M_SURF, min_range: 8),             // 54 cuirassé : une des deux tourelles à canons de rail
    // faune (voir nature.rs) : morsures au corps-à-corps, contre ce qui est au sol
    w!(12, 1, 16, Bite, 0, 0, M_LAND),                                  // 55 petit mordeur
    w!(38, 2, 18, Bite, 0, 0, M_LAND),                                  // 56 mordeur
    w!(132, 2, 24, Bite, 0, 0, M_LAND),                                 // 57 grand mordeur
    // crachat du nid : contre ce qui vole ou flotte, que les morsures n'atteignent pas
    w!(55, 26, 25, Spit, 18, 96, M_AIR | M_NAVAL),                      // 58 nid de mordeurs
    w!(30, 16, 12, Blaster, 45, 0, M_SURF, salvo: 2),                   // 59 droïde roulant (déployé)
    // réplicateurs : mâchoires de blocs, contre ce qui est au sol (bâtiments surtout)
    w!(24, 1, 14, Bite, 0, 0, M_LAND, prefer_buildings: true),          // 60 réplicateur
    // disrupteur : seule arme qui défait les réplicateurs (contre le reste : un vingtième des dégâts aux unités,
    // un cinquième aux bâtiments ; voir nature::replicator_damage)
    w!(90, 16, 20, Ion, 30, 64, M_SURF),                                // 61 disrupteur
    // ----- Souche (voir souche.rs) : morsures et crachats -----
    w!(120, 18, 30, Spit, 18, 128, M_SURF | M_AIR),                     // 62 crachat de la Reine
    w!(15, 1, 14, Bite, 0, 0, M_LAND),                                  // 63 rongeur
    w!(36, 14, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 64 cracheur (acide en cloche ; recrue, voir W_SPITTER_VET)
    w!(84, 2, 24, Bite, 0, 0, M_LAND),                                 // 65 carapace
    w!(6, 7, 80, Spit, 30, 0, M_LAND, stun: 50),                        // 66 liane : enlace et immobilise
    w!(40, 22, 18, Spit, 30, 0, M_SURF | M_AIR),                        // 67 épine (défense)
    w!(63, 4, 60, Spit, 10, 512, M_SURF),                               // 68 planeur à membranes (spores)
    // ----- Transhumants (voir transhumants.rs) : canons cinétiques -----
    w!(120, 24, 20, Bullet, 40, 128, M_SURF),                           // 69 canon de l'Arche
    w!(14, 12, 7, Bullet, 40, 0, M_SURF),                               // 70 pisteur
    w!(80, 20, 20, Bullet, 40, 0, M_SURF),                              // 71 cavalier
    w!(144, 40, 65, Shell, 14, 384, M_SURF, min_range: 10),             // 72 canon tracté
    w!(480, 2, 29, Bite, 0, 0, M_LAND, prefer_buildings: true),         // 73 bélier : éperonne
    w!(160, 30, 36, Bullet, 40, 128, M_SURF),                           // 74 bastion déployé
    // ----- Souche, suite -----
    w!(119, 1, 20, Bite, 0, 576, M_LAND),                               // 75 vessie (elle éclate : voir souche::burst)
    w!(21, 26, 12, Dart, 90, 0, M_AIR),                                 // 76 dard (antiaérien)
    w!(42, 1, 20, Bite, 0, 0, M_LAND),                                  // 77 fouisseur
    w!(17, 10, 10, Dart, 90, 0, M_AIR),                                 // 78 frelon
    w!(39, 12, 24, Spit, 25, 128, M_SURF | M_SUB),                      // 79 murène
    w!(336, 3, 36, Bite, 0, 0, M_SURF),                                 // 80 mâchoires du léviathan
    w!(98, 28, 50, Spit, 18, 384, M_SURF | M_AIR),                     // 81 crachat du léviathan
    w!(260, 75, 170, Spit, 16, 640, M_SURF, min_range: 22),             // 82 sporange (mortier à spores)
    w!(770, 5, 40, Bite, 0, 640, M_LAND),                              // 83 griffes du béhémoth (balaient la zone)
    w!(39, 28, 8, Dart, 100, 0, M_AIR),                                 // 84 dards du béhémoth
    // améliorations des Transhumants (voir ameliorations.rs)
    w!(360, 42, 44, Shell, 24, 320, M_SURF, min_range: 5),              // 85 Arche : canon lourd
    w!(14, 13, 60, Fire, 0, 448, M_SURF, sustain: 40),                  // 86 Arche : lance-flammes (2 s)
    w!(70, 36, 120, Rocket, 18, 224, M_SURF, salvo: 12, spread: 700, min_range: 6), // 87 Arche : roquettes
    w!(900, 52, 100, Rail, 120, 0, M_SURF),                             // 88 Arche : canon à rail
    w!(48, 40, 8, Bullet, 60, 256, M_AIR),                              // 89 Arche : batterie antiaérienne
    w!(10, 18, 5, Bullet, 45, 0, M_SURF),                               // 90 tourelle mitrailleuse
    w!(24, 28, 8, Bullet, 60, 192, M_AIR),                              // 91 tourelle antiaérienne
    w!(110, 32, 80, Shell, 16, 384, M_SURF, min_range: 8),              // 92 tourelle mortier
    w!(170, 44, 36, Bullet, 48, 128, M_SURF),                           // 93 bastion à canon long
    w!(80, 20, 13, Bullet, 40, 0, M_SURF),                              // 94 cavalier à canons jumelés
    w!(35, 38, 7, Bullet, 60, 200, M_AIR),                              // 95 herse à viseur longue portée
    w!(28, 24, 7, Bullet, 50, 128, M_SURF | M_AIR),                     // 96 herse à affût mixte
    w!(144, 54, 65, Shell, 16, 384, M_SURF, min_range: 14),             // 97 canon tracté à tube allongé
    w!(72, 40, 65, Shell, 14, 384, M_SURF, salvo: 3, spread: 500, min_range: 10), // 98 canon tracté à obus à grappe
    w!(28, 14, 7, Bullet, 40, 0, M_SURF),                               // 99 pisteur à mitrailleuse lourde
    w!(35, 22, 50, Rocket, 18, 160, M_SURF, salvo: 4, spread: 300, min_range: 3), // 100 pisteur à nacelles de roquettes
    w!(112, 28, 28, Bullet, 48, 0, M_SURF),                             // 101 cavalier à canon long
    w!(13, 8, 50, Fire, 0, 320, M_SURF, sustain: 34),                   // 102 cavalier à lance-flammes
    w!(64, 34, 44, Missile, 30, 200, M_AIR, salvo: 4),                  // 103 herse à missiles
    w!(128, 40, 41, Shell, 14, 320, M_SURF, min_range: 10),             // 104 canon tracté à chargeur
    w!(672, 2, 29, Bite, 0, 0, M_LAND, prefer_buildings: true),         // 105 bélier à scies
    w!(13, 7, 50, Fire, 0, 320, M_SURF, sustain: 34),                   // 106 bélier : lance-flammes de proue
    w!(160, 30, 36, Bullet, 40, 128, M_SURF | M_AIR),                   // 107 bastion à affût antiaérien
    w!(170, 44, 36, Bullet, 48, 128, M_SURF | M_AIR),                   // 108 bastion à canon long et affût antiaérien
    // Mâtin et Berger (voir troupeau.rs)
    w!(144, 2, 13, Bite, 0, 0, M_SURF),                                 // 109 mâtin : mâchoires
    w!(256, 2, 16, Bite, 0, 0, M_SURF, prefer_buildings: true),         // 110 mâtin : mâchoires hydrauliques
    w!(32, 20, 6, Bullet, 45, 0, M_SURF),                               // 111 mâtin : tourelle dorsale
    w!(2, 14, 110, Bullet, 0, 0, M_SURF, sustain: 36),                  // 112 mâtin : grappin magnétique (câble tendu ; voir troupeau::reel)
    w!(1760, 14, 33, Ion, 40, 640, M_SURF),                             // 113 berger : décharge d'arc (en zone)
    w!(1600, 14, 33, Ion, 40, 640, M_SURF, stun: 30),                   // 114 berger : arc paralysant (pas les géants)
    w!(1040, 50, 95, Shell, 14, 704, M_SURF, min_range: 14),            // 115 berger : mortier lourd
    w!(53, 26, 110, Fire, 0, 160, M_SURF, sustain: 60),                 // 116 berger : lance-plasma (3 s)
    w!(35, 28, 7, Bullet, 50, 200, M_AIR),                              // 117 herse (canon antiaérien)
    // variantes des paliers supérieurs des Industriels (rôles en échelle, comme dans Supreme Commander)
    w!(220, 26, 36, Bullet, 44, 128, M_SURF),                           // 118 char lourd : canon de 140
    w!(40, 32, 8, Bullet, 50, 320, M_AIR),                              // 119 flak mobile : canons jumelés à fusée de proximité
    w!(70, 18, 12, Blaster, 40, 96, M_SURF, salvo: 2),                  // 120 canonnière lourde : blasters jumelés
    w!(300, 6, 90, Torpedo, 12, 0, M_NAVAL | M_SUB),                    // 121 bombardier torpilleur : torpille larguée
    w!(380, 26, 70, Torpedo, 14, 0, M_NAVAL | M_SUB),                   // 122 sous-marin chasseur : torpilles lourdes
    w!(45, 40, 10, Missile, 30, 0, M_AIR, salvo: 2),                    // 123 croiseur antiaérien : missiles surface-air
    // trains blindés des Industriels (voir trains.rs)
    w!(24, 16, 8, Bullet, 45, 0, M_SURF),                               // 124 locomotive blindée : mitrailleuse de défense rapprochée
    w!(34, 30, 8, Bullet, 55, 256, M_AIR, salvo: 2),                    // 125 wagon antiaérien : flak jumelée
    w!(240, 42, 80, Shell, 15, 448, M_SURF, min_range: 10),             // 126 wagon canon : obusier de 155 sur affût tournant
    // Souche : organismes des paliers supérieurs (voir docs/spec/races.md, « Profondeur de la Souche »)
    w!(130, 36, 80, Spit, 14, 448, M_SURF, min_range: 9),               // 127 grand cracheur (acide en cloche)
    w!(24, 10, 70, Spit, 30, 320, M_LAND, stun: 60),                    // 128 étrangleur : enlace toute une zone
    w!(240, 2, 26, Bite, 0, 0, M_LAND),                                 // 129 broyeur
    w!(180, 4, 70, Spit, 10, 704, M_SURF),                              // 130 raie (grandes bombes de spores)
    w!(45, 22, 20, Spit, 30, 0, M_SURF | M_AIR),                        // 131 matrone (crachat de défense)
    // Bouvier et Gardian des Transhumants, bipèdes d'assaut (voir troupeau.rs)
    w!(105, 22, 10, Bullet, 45, 0, M_SURF, salvo: 2),                   // 132 bouvier : canons jumelés des avant-bras
    w!(80, 18, 6, Bullet, 50, 0, M_SURF, salvo: 2),                     // 133 bouvier : canons rotatifs
    w!(520, 26, 30, Shell, 24, 256, M_SURF, prefer_buildings: true),    // 134 bouvier : canon de brèche
    w!(60, 30, 80, Rocket, 20, 192, M_SURF, salvo: 6, spread: 300, min_range: 4), // 135 bouvier : nacelles de roquettes (en plus)
    w!(420, 28, 24, Shell, 26, 192, M_SURF, salvo: 2),                  // 136 gardian : canons de rempart
    w!(1500, 44, 40, Rail, 120, 0, M_SURF),                             // 137 gardian : canon à rail
    w!(120, 24, 5, Bullet, 50, 0, M_SURF, salvo: 2),                    // 138 gardian : canons-revolvers
    w!(40, 12, 50, Fire, 0, 384, M_SURF, sustain: 34),                  // 139 gardian : lance-flammes lourd
    w!(70, 34, 100, Rocket, 20, 224, M_SURF, salvo: 8, spread: 400, min_range: 5), // 140 gardian : roquettes d'épaule (en plus)
    w!(30, 30, 8, Bullet, 50, 256, M_AIR, salvo: 2),                    // 141 gardian : affût antiaérien d'épaule (en plus)
    w!(600, 44, 80, Shell, 14, 448, M_SURF, min_range: 12),             // 142 gardian : mortier d'épaule (en plus)
    // Souche : géants de fin de partie (voir docs/spec/races.md, « Géants de la Souche »)
    w!(420, 70, 160, Spit, 12, 512, M_SURF, min_range: 21, prefer_buildings: true), // 143 pilonneur : boulet de fiel (siège)
    w!(560, 4, 40, Bite, 0, 512, M_LAND),                               // 144 ver-gouffre : gueule (toute une zone)
    // défenses des Industriels : robot mitrailleur et tourelles des paliers 2, 4 et 5 (voir W_MINIGUN…)
    w!(7, 18, 3, Bullet, 60, 0, M_SURF),                                // 145 robot mitrailleur : mitrailleuse rotative (antipersonnel)
    w!(10, 15, 60, Fire, 0, 384, M_SURF, sustain: 40),                  // 146 tourelle lance-flammes (2 s)
    w!(20, 26, 100, Ion, 30, 512, M_SURF, stun: 50),                    // 147 tourelle à ions : décharge paralysante
    w!(40, 36, 80, TwinLaser, 0, 64, M_SURF, sustain: 40),              // 148 tourelle laser : double laser continu (2 s)
    // cracheur vétéran : la même arme, 1 case de portée de plus par niveau, toujours moins que la tourelle légère
    // (22 cases ; voir spitter_weapon)
    w!(36, 15, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 149 cracheur, niveau 1
    w!(36, 16, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 150 cracheur, niveau 2
    w!(36, 17, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 151 cracheur, niveau 3
    w!(36, 18, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 152 cracheur, niveau 4
    w!(36, 19, 50, Spit, 16, 192, M_SURF, min_range: 4),                // 153 cracheur, niveau 5
    // droïde roulant des Transhumants (déployé) : laser simple d'origine, puis ses améliorations d'arme
    w!(48, 16, 12, Blaster, 45, 0, M_SURF),                             // 154 droïde roulant nomade : laser simple
    w!(48, 16, 14, Blaster, 45, 0, M_SURF, salvo: 2),                   // 155 droïde roulant nomade : canons jumelés
    w!(120, 22, 22, Blaster, 55, 0, M_SURF),                            // 156 droïde roulant nomade : laser lourd
    // invasion : rayon ardent du tripode (2 s, une seule cible : ni bâtiment ni commandant, voir invasion.rs)
    w!(12, 18, 75, Laser, 0, 0, M_SURF | M_AIR, sustain: 40),           // 157 tripode : rayon ardent
    // lanceur de missiles tactiques (bâtiment) : un missile de son stock par seconde au plus, en cloche, bâtiments d'abord
    w!(1200, 100, 20, Missile, 15, 256, M_SURF, prefer_buildings: true, min_range: 30), // 158 missile tactique
    w!(300, 34, 48, Shell, 30, 384, M_SURF),                           // 159 Mastodonte : un des deux obusiers de la tourelle
    w!(26, 20, 16, Bullet, 50, 0, M_SURF | M_AIR, salvo: 2),           // 160 Mastodonte : une des deux rotules de mitrailleuses jumelées
    w!(40, 22, 10, Bullet, 45, 0, M_SURF, salvo: 2),                   // 161 Porte-faix : mitrailleuses jumelées de la tourelle
    w!(50, 30, 160, Rocket, 18, 192, M_SURF, salvo: 4, spread: 600, min_range: 4), // 162 Porte-faix : une des deux nacelles de roquettes des flancs
    w!(9, 10, 54, Fire, 0, 320, M_SURF, sustain: 30),                   // 163 char incendiaire : lance-flammes de tourelle (1,5 s)
    w!(60, 26, 40, Plasma, 35, 192, M_SURF, salvo: 2),                 // 164 forteresse : une des deux tourelles secondaires
    // Souche : méduse céleste (filaments qui saisissent et digèrent une petite unité au sol, voir essaim::small_prey) et
    // ichneumon (aiguillon qui pond dans sa cible, voir essaim::parasitize)
    w!(90, 3, 20, Bite, 0, 0, M_LAND, stun: 30),                        // 165 méduse céleste : filaments (saisie, digestion)
    w!(6, 8, 30, Dart, 90, 0, M_SURF),                                  // 166 ichneumon : aiguillon pondeur
    // Souche : Chimère (voir chimere.rs) ; dégâts d'une grande Chimère (100 %), multipliés selon ses sacrifiés et ses traits
    w!(380, 3, 28, Bite, 0, 0, M_LAND),                                 // 167 Chimère : morsure de base
    w!(240, 3, 12, Bite, 0, 0, M_LAND),                                 // 168 Chimère : crocs (morsure rapide)
    w!(200, 34, 70, Spit, 14, 512, M_SURF, min_range: 6),               // 169 Chimère : poche d'acide (artillerie en cloche, flaque)
    w!(40, 30, 8, Dart, 100, 0, M_AIR, salvo: 2),                       // 170 Chimère : piquants (contre les avions)
    // colosse (depuis le 16 décembre 2026, à la place du double laser 28) : laser prolongé de la lance (bras gauche) et
    // sulfateuse de la batterie rotative (bras droit), lente au départ, 8 fois plus rapide une fois lancée (4 s de tir)
    w!(32, 28, 66, Laser, 0, 128, M_SURF, sustain: 50),                 // 171 colosse : laser de la lance (2,5 s)
    w!(55, 26, 16, Bullet, 50, 0, M_SURF, spin: 80),                    // 172 colosse : sulfateuse (0,8 s, puis 0,1 s)
    // Anciens (voir legataires.rs) : armes de leurs unités
    w!(10, 14, 16, Blaster, 45, 0, M_SURF),                             // 173 éclaireur au sol : émetteur léger
    w!(70, 20, 24, Plasma, 40, 128, M_SURF),                            // 174 bouclier mobile : canon à plasma
    w!(55, 22, 20, Blaster, 60, 0, M_SURF, salvo: 2),                   // 175 vaisseau d'attaque : canons jumelés (110 dégâts/s)
    w!(15, 30, 40, Laser, 0, 96, M_SURF, sustain: 40, prefer_buildings: true), // 176 croiseur : rayon continu (300 dégâts/s)
    w!(400, 45, 0, Missile, 16, 0, M_SURF | M_AIR),                    // 177 Anciens : drone guidé (Cité, vaisseau d'attaque, croiseur, amiral) : coup direct, points de vie (munitions::strike)
    w!(40, 44, 50, Laser, 0, 128, M_SURF | M_AIR, sustain: 40),        // 178 Vaisseau amiral : rayon de proue (800 dégâts/s pendant 2 s, toutes les 2,5 s, sol et air ; 600 et 34 cases avant le 31 décembre 2026)
    w!(120, 30, 60, Plasma, 40, 128, M_SURF),                           // 179 Cité des Anciens : canon central (40 dégâts/s ; 75 avant les tourelles qui tirent seules)
    w!(120, 38, 60, Plasma, 40, 128, M_SURF),                           // 180 Cité : canon central (179) avec Canons à longue portée
    w!(45, 42, 12, Bullet, 60, 256, M_AIR),                             // 181 Cité : antiaérien (34) de la batterie avec Canons à longue portée
    w!(90, 18, 40, Plasma, 40, 128, M_SURF),                            // 182 Anciens : tourelle de garde (45 dégâts/s)
    w!(300, 55, 100, Plasma, 30, 384, M_SURF, min_range: 12),           // 183 Anciens : canon à longue portée, bâti sur une dalle (60 dégâts/s, zone)
    w!(90, 24, 30, Plasma, 40, 128, M_SURF),                            // 184 Anciens : char flottant, deux canons (120 dégâts/s)
    // Anciens : disrupteur du bouclier mobile (recherche Disrupteur) : onde autour du tireur, de rayon `aoe` (6 cases),
    // qui ne touche que les réplicateurs et leurs ruches (legataires/disrupteur.rs)
    w!(200, 6, 40, Ion, 0, 1536, M_SURF),                               // 185 Anciens : onde du disrupteur
    w!(30, 34, 15, Bullet, 60, 256, M_AIR),                             // 186 Cité : antiaérien central (40 dégâts/s ; 75 avant)
    w!(30, 42, 15, Bullet, 60, 256, M_AIR),                             // 187 Cité : antiaérien central (186) avec Canons à longue portée
    w!(110, 30, 20, Plasma, 40, 128, M_SURF | M_AIR),                   // 188 Cité : tourelle de défense d'une dalle (110 dégâts/s, sol et air)
    w!(110, 38, 20, Plasma, 40, 128, M_SURF | M_AIR),                   // 189 Cité : tourelle de défense (188) avec Canons à longue portée
    w!(70, 42, 12, Bullet, 70, 320, M_AIR),                             // 190 tourelle antiaérienne niveau 2 (34 : 45 dégâts, portée 34)
    // Anciens : vaisseau amiral (le rayon de proue est l'arme 178) ; portées comptées de son centre, sa coque en couvre 12
    w!(160, 44, 48, Plasma, 40, 192, M_SURF, salvo: 2),                 // 191 vaisseau amiral : une des huit batteries jumelées à plasma (133 dégâts/s)
    w!(45, 36, 12, Blaster, 70, 0, M_SURF),                             // 192 vaisseau amiral : un des dix canons de flanc (75 dégâts/s)
    w!(45, 42, 16, Blaster, 70, 96, M_AIR),                             // 193 vaisseau amiral : une des douze tourelles antiaériennes (56 dégâts/s)
];
/// Armes du colosse : laser de la lance, sulfateuse à lancée.
pub const W_COLOSSUS_LASER: u8 = 171;
pub const W_COLOSSUS_GATLING: u8 = 172;
/// Armes de la Chimère de la Souche (voir chimere.rs).
pub const W_CHIM_BITE: u8 = 167;
pub const W_CHIM_FANGS: u8 = 168;
pub const W_CHIM_ACID: u8 = 169;
pub const W_CHIM_SPINES: u8 = 170;
/// Missiles tactiques : lance-missiles mobile, croiseur lance-missiles, lanceur de missiles tactiques (bâtiment). Ce
/// sont les seuls tirs que la défense antimissile tactique abat (`tactical_missile`).
pub const W_MISSILE_LAUNCHER: u8 = 9;
pub const W_MISSILE_CRUISER: u8 = 25;
pub const W_TAC_MISSILE: u8 = 158;
/// Tourelle antiaérienne niveau 2 : 70 dégâts toutes les 0,6 s, portée 42 (la tourelle antiaérienne : 45, portée 34).
pub const W_AA_TURRET2: u8 = 190;

/// Le tir de cette arme est-il un missile tactique, que la défense antimissile tactique peut abattre en vol ? Ni obus,
/// ni roquettes à saturation, ni missiles antiaériens, ni le missile stratégique (qui n'est pas une arme de la table).
/// Aucune autre race n'a d'arme du même genre (le boulet de fiel du pilonneur est un crachat, pas un missile).
#[inline]
pub fn tactical_missile(weapon: u8) -> bool {
    matches!(weapon, W_MISSILE_LAUNCHER | W_MISSILE_CRUISER | W_TAC_MISSILE)
}
/// Armes des améliorations des Transhumants (indices dans WEAPONS).
pub const W_SIEGE: u8 = 85;
pub const W_FLAME: u8 = 86;
pub const W_ROCKETS: u8 = 87;
pub const W_RAIL: u8 = 88;
pub const W_FLAK: u8 = 89;
pub const W_BASTION_LONG: u8 = 93;
pub const W_RIDER_TWIN: u8 = 94;
pub const W_HARROW_LONG: u8 = 95;
pub const W_HARROW_MIXED: u8 = 96;
pub const W_GUN_LONG: u8 = 97;
pub const W_GUN_CLUSTER: u8 = 98;
pub const W_TRACKER_GUN: u8 = 99;
pub const W_TRACKER_ROCKET: u8 = 100;
pub const W_RIDER_LONG: u8 = 101;
pub const W_RIDER_FLAME: u8 = 102;
pub const W_HARROW_MISSILE: u8 = 103;
pub const W_GUN_FAST: u8 = 104;
pub const W_RAM_SAW: u8 = 105;
pub const W_RAM_FLAME: u8 = 106;
pub const W_BASTION_DUAL: u8 = 107;
pub const W_BASTION_LONG_DUAL: u8 = 108;
pub const W_MASTIFF: u8 = 109;
pub const W_MASTIFF_CRUSHER: u8 = 110;
pub const W_MASTIFF_GUN: u8 = 111;
pub const W_MASTIFF_GRAPPLE: u8 = 112;
pub const W_SHEPHERD: u8 = 113;
pub const W_SHEPHERD_ARC: u8 = 114;
pub const W_SHEPHERD_MORTAR: u8 = 115;
pub const W_SHEPHERD_PLASMA: u8 = 116;
pub const W_HARROW: u8 = 117;
pub const W_DROVER: u8 = 132;
pub const W_DROVER_ROTARY: u8 = 133;
pub const W_DROVER_BREACH: u8 = 134;
pub const W_DROVER_ROCKETS: u8 = 135;
pub const W_HERDER: u8 = 136;
pub const W_HERDER_RAIL: u8 = 137;
pub const W_HERDER_REVOLVER: u8 = 138;
pub const W_HERDER_FLAME: u8 = 139;
pub const W_HERDER_ROCKETS: u8 = 140;
pub const W_HERDER_FLAK: u8 = 141;
pub const W_HERDER_MORTAR: u8 = 142;
pub const W_CMD_UP: u8 = 1;
/// Souche : arme de la vessie (dégâts et rayon de son éclatement) et griffes du béhémoth.
pub const W_BURST: u8 = 75;
/// Souche : armes des organismes des paliers supérieurs (indices dans WEAPONS).
pub const W_GREAT_SPIT: u8 = 127;
pub const W_STRANGLE: u8 = 128;
pub const W_CRUSH: u8 = 129;
pub const W_RAY: u8 = 130;
pub const W_MATRON: u8 = 131;
/// Souche : armes des géants de fin de partie (pilonneur, ver-gouffre ; la ruche errante crache comme la matrone).
pub const W_POUNDER: u8 = 143;
pub const W_WORM: u8 = 144;
/// Souche : filaments de la méduse céleste (une petite unité au sol à la fois) et aiguillon pondeur de l'ichneumon.
pub const W_MEDUSA: u8 = 165;
pub const W_ICHNEUMON: u8 = 166;
/// Défenses des Industriels : mitrailleuse rotative du robot mitrailleur (antipersonnel, voir `antipersonnel`),
/// tourelles lance-flammes, à ions et laser.
pub const W_MINIGUN: u8 = 145;
pub const W_FLAME_TURRET: u8 = 146;
pub const W_ION_TURRET: u8 = 147;
pub const W_LASER_TURRET: u8 = 148;
/// Cracheur (Souche) : arme de la recrue (14 cases), puis une arme par niveau de vétérance, à partir de
/// `W_SPITTER_VET` (niveau 1, 15 cases) jusqu'au niveau 5 (19 cases : moins que la tourelle légère, 22).
pub const W_SPITTER: u8 = 64;
pub const W_SPITTER_VET: u8 = 149;
/// Arme du cracheur au niveau de vétérance `lvl` (0 : recrue).
pub fn spitter_weapon(lvl: u8) -> u8 {
    if lvl == 0 { W_SPITTER } else { W_SPITTER_VET + lvl.min(crate::world::MAX_LVL) - 1 }
}
/// Arme du cracheur, quel que soit son niveau (flaque d'acide, catégorie d'arme).
pub fn is_spitter_weapon(wi: u8) -> bool {
    wi == W_SPITTER || (W_SPITTER_VET..W_SPITTER_VET + crate::world::MAX_LVL).contains(&wi)
}
/// Arme antipersonnel : demi-dégâts contre une unité d'au moins `ARMORED_HP` points de vie (de base) et contre les
/// bâtiments.
#[inline]
pub fn antipersonnel(weapon: u8) -> bool {
    weapon == W_MINIGUN
}
pub const ARMORED_HP: i32 = 500;

// ---------- Recherches ----------
pub struct TechDef {
    pub key: &'static str,
    pub name: &'static str,
    pub tier: u8,
    pub count: u16,
    /// secondes par unité de recherche ; Industriels : 2, 3, 4, 5, 6, 6 aux paliers 1 à 6 depuis le 24 décembre 2026
    /// (5, 8, 10, 12, 15, 15 avant ; même coût, voir docs/spec/contenu.md)
    pub time: u16,
    pub prereq: &'static [u8],
    pub desc: &'static str,
    /// race qui peut la rechercher
    pub race: u8,
    /// choix exclusif (Souche) : recherche qu'elle interdit, et qui l'interdit (0 : aucune)
    pub excl: u8,
    /// recherche des Industriels acquise en même temps (recettes partagées ; 0 : aucune)
    pub also: u8,
}

macro_rules! t {
    ($k:expr, $n:expr, $tier:expr, $c:expr, $time:expr, [$($p:expr),*], $d:expr) => {
        TechDef { key: $k, name: $n, tier: $tier, count: $c, time: $time, prereq: &[$($p),*], desc: $d, race: RACE_INDUS, excl: 0, also: 0 }
    };
    ($k:expr, $n:expr, $tier:expr, $c:expr, $time:expr, [$($p:expr),*], $d:expr, $($f:ident : $v:expr),*) => {
        TechDef { $($f: $v,)* ..t!($k, $n, $tier, $c, $time, [$($p),*], $d) }
    };
}

pub const T_CRYSTAL_REFINING: u8 = 20;
pub const T_CMD_SHIELD: u8 = 24;
pub const T_CMD_CANNON: u8 = 34;
pub const T_CMD_TELEPORT: u8 = 35;
pub const T_LOGISTICS3: u8 = 31;
/// Forage profond I (les quatre suivants à la suite, voir gisements.rs)
pub const T_DEEP_MINING1: u8 = 134;

pub const TECHS: [TechDef; 191] = [
    t!("none", "Base", 0, 0, 0, [], ""),
    t!("automation", "Automatisation", 1, 10, 2, [], "Bras long, rail et gare, répartiteur ; améliorations : extracteur, générateur et dépôt"),
    t!("land_prod", "Production terrestre", 1, 15, 2, [], "Usine terrestre, drone ingénieur, robot de ligne, moto-glisseur, char léger"),
    t!("light_defense", "Défense légère", 1, 10, 2, [], "Tourelle, mur, portail, radar"),
    t!("electronics", "Électronique", 2, 20, 3, [1], "Usine aérienne, avion éclaireur, intercepteur, planeur d'attaque, transport, héliport de fret ; extracteur et générateur niveau 3, zone du générateur principal +50 %"),
    t!("hydrocarbons", "Hydrocarbures", 2, 20, 3, [1], "Raffinerie, centrale d'appoint, centrale géothermique, tuyau de gaz"),
    t!("mobile_artillery", "Artillerie mobile", 2, 20, 3, [2], "Artillerie mobile, DCA mobile, sonde de détection"),
    t!("aa_turret", "Tourelle antiaérienne", 2, 15, 3, [3], "Tourelle antiaérienne"),
    t!("logistics2", "Logistique rapide", 3, 30, 4, [4], "Tapis roulant et assembleur niveau 2, trieur, débordement"),
    t!("chemistry", "Chimie", 3, 30, 4, [5], "Usine chimique (composites)"),
    t!("engineer3", "Ingénierie avancée", 3, 25, 4, [4], "Drone ingénieur avancé, station de réparation"),
    t!("naval", "Marine", 3, 30, 4, [4], "Usine navale, frégate, sous-marin"),
    t!("assault", "Assaut", 3, 35, 4, [6], "Marcheur d'assaut, char glisseur, lance-missiles mobile, Gardien, lance-roquettes à saturation, disrupteur"),
    t!("heavy_air", "Aviation lourde", 3, 35, 4, [4], "Canonnière, bombardier, bombardier torpilleur, transport lourd"),
    t!("heavy_turret", "Défense lourde", 3, 25, 4, [3], "Tourelle, tourelle antiaérienne, mur et portail niveau 2 (construits ou améliorés sur place), tourelle mobile déployable, défense antimissile tactique"),
    t!("shields", "Boucliers", 4, 40, 5, [9], "Générateur de bouclier mobile et fixe"),
    t!("ions", "Canons à ions", 4, 40, 5, [12], "Canon à ions mobile, tourelle à ions"),
    t!("drones", "Drones guidés", 4, 40, 5, [12], "Lanceur de drones guidés"),
    t!("siege_walker", "Marcheur de siège", 4, 50, 5, [12], "Marcheur de siège"),
    t!("transfer", "Anneaux de transfert", 4, 40, 5, [9], "Plateforme de transfert"),
    t!("crystal_refining", "Raffinage du cristal", 4, 40, 5, [9], "Cristal raffiné, cellules d'énergie, lots 5 et 6"),
    t!("superiority", "Supériorité aérienne", 4, 40, 5, [13], "Chasseur de supériorité"),
    t!("destroyer", "Escorte navale", 4, 40, 5, [11], "Destroyer, croiseur antiaérien"),
    t!("fixed_artillery", "Artillerie fixe", 4, 45, 5, [14], "Artillerie fixe, mur et portail niveau 3"),
    t!("cmd_shield", "Bouclier du commandant", 4, 30, 5, [15], "Bouclier personnel du robot de commandement"),
    t!("shock", "Assaut lourd", 5, 60, 6, [18], "Robot de choc, char lourd"),
    t!("heavy_artillery", "Artillerie lourde", 5, 60, 6, [6, 20], "Artillerie lourde mobile"),
    t!("gate", "Porte de transit", 5, 60, 6, [19, 20], "Porte de transit"),
    t!("area_shield", "Bouclier de zone", 5, 60, 6, [15, 20], "Bouclier de zone"),
    t!("strategic", "Missile stratégique", 5, 70, 6, [20], "Silo de missile stratégique, défense antimissile"),
    t!("crystal_reactor", "Réacteur à cristal", 5, 60, 6, [20], "Réacteur à cristal"),
    t!("logistics3", "Logistique avancée", 5, 50, 6, [8, 20], "Tapis roulant et assembleur niveau 3, drone ingénieur suprême"),
    t!("strat_bomber", "Aviation stratégique", 5, 60, 6, [21], "Bombardier stratégique, avion espion, canonnière lourde"),
    t!("missile_cruiser", "Croiseur lance-missiles", 5, 60, 6, [22], "Croiseur lance-missiles"),
    t!("cmd_cannon", "Canon renforcé", 5, 40, 6, [24], "Canon renforcé du robot de commandement"),
    t!("cmd_teleport", "Téléportation par faisceau", 5, 50, 6, [24], "Le robot de commandement se téléporte"),
    t!("experimental", "Usine géante", 6, 80, 6, [30], "Usine géante"),
    t!("spider", "Araignée de siège", 6, 60, 6, [36], "Araignée de siège"),
    t!("colossus", "Colosse", 6, 60, 6, [36], "Colosse"),
    t!("fortress", "Forteresse marchante", 6, 70, 6, [36], "Forteresse marchante"),
    t!("mothership", "Vaisseau-mère", 6, 70, 6, [36], "Vaisseau-mère"),
    t!("hyper_cruiser", "Croiseur hyperespace", 6, 70, 6, [36], "Croiseur hyperespace, balise d'hyperespace"),
    t!("orbital", "Canon orbital", 6, 90, 6, [36], "Canon orbital"),
    t!("roach", "Char Blatte", 6, 60, 6, [36], "Char Blatte"),
    t!("dragon", "Gros Chinois", 6, 70, 6, [36], "Gros Chinois, dragon robot volant"),
    t!("star_cruiser", "Cuirassé stellaire", 6, 90, 6, [36], "Cuirassé stellaire"),
    t!("electronic_warfare", "Guerre électronique", 4, 45, 5, [12, 13], "Commando furtif, brouilleur mobile, bombardier furtif, avion de guerre électronique"),
    t!("heavy_navy", "Marine lourde", 5, 60, 6, [22], "Porte-avions, cuirassé à canons de rail, sous-marin chasseur"),
    // ----- Souche : chaque unité de recherche coûte `palier` ADN (voir souche.rs) -----
    t!("s_spitters", "Cracheurs", 1, 10, 6, [], "Cracheur : artillerie acide", race: RACE_SOUCHE),
    t!("s_shells", "Carapaces", 2, 15, 8, [48], "Carapace : char vivant", race: RACE_SOUCHE),
    t!("s_vines", "Lianes", 2, 15, 8, [48], "Liane : enlace et immobilise les unités au sol", race: RACE_SOUCHE),
    t!("s_membranes", "Membranes", 3, 20, 10, [49], "Planeur à membranes : bombes de spores", race: RACE_SOUCHE),
    t!("s_scales", "Écailles", 2, 15, 8, [], "Mutation : +30 % de points de vie pour tous les organismes. Exclut Sève vive.", race: RACE_SOUCHE, excl: 53),
    t!("s_quick_sap", "Sève vive", 2, 15, 8, [], "Mutation : régénération doublée sur le terreau, 1 % par seconde ailleurs. Exclut Écailles.", race: RACE_SOUCHE, excl: 52),
    t!("s_acid", "Acide", 3, 20, 10, [52, 53], "Mutation : +25 % de dégâts, flaque d'acide des cracheurs. Exclut Fécondité.", race: RACE_SOUCHE, excl: 55),
    t!("s_fertility", "Fécondité", 3, 20, 10, [52, 53], "Mutation : éclosion des œufs et croissance des organes 50 % plus rapides. Exclut Acide.", race: RACE_SOUCHE, excl: 54),
    t!("s_deep_roots", "Racines profondes", 4, 25, 12, [54, 55], "Mutation : racines et organes subissent 40 % de dégâts en moins. Exclut Grandes frondaisons.", race: RACE_SOUCHE, excl: 57),
    t!("s_big_leaves", "Grandes frondaisons", 4, 25, 12, [54, 55], "Mutation : frondaisons et racines-puits +50 %. Exclut Racines profondes.", race: RACE_SOUCHE, excl: 56),
    // ----- Transhumants : chaque unité de recherche coûte 3 × palier relevés (voir transhumants.rs) -----
    t!("t_heavy_shop", "Atelier lourd", 1, 10, 6, [], "Canon tracté, bélier", race: RACE_TRANSH),
    t!("t_refining", "Raffinage nomade", 1, 10, 6, [], "Chenillard raffinerie (carburant)", race: RACE_TRANSH),
    t!("t_electronics", "Électronique nomade", 2, 20, 8, [], "Plaquettes, moteurs, processeurs ; droïde roulant nomade, mine IEM", race: RACE_TRANSH, also: T_ELECTRONICS),
    t!("t_bastion", "Bastion", 2, 15, 8, [58], "Chenillard bastion : tourelle niveau 2 une fois déployé", race: RACE_TRANSH),
    t!("t_armor", "Blindage", 3, 25, 10, [60], "Chenillards et Arche : +50 % de points de vie", race: RACE_TRANSH),
    t!("t_crystal", "Cristal nomade", 4, 30, 12, [60], "Cristal raffiné, cellules d'énergie", race: RACE_TRANSH, also: T_CRYSTAL_REFINING),
    // ----- Souche, suite (un prérequis à choix exclusif est satisfait par l'une des deux mutations : `has_prereq`) -----
    t!("s_brambles", "Ronces", 1, 10, 6, [], "Ronce : mur vivant. Rhizome : gros nœud de racines.", race: RACE_SOUCHE),
    t!("s_darts", "Dards", 2, 15, 8, [48], "Dard : organisme antiaérien", race: RACE_SOUCHE),
    t!("s_bursters", "Vessies", 2, 15, 8, [48], "Vessie : court à l'ennemi et éclate en flaque d'acide", race: RACE_SOUCHE),
    t!("s_burrowers", "Fouisseurs", 2, 15, 8, [48], "Fouisseur : s'enterre, invisible, et surgit en force.", race: RACE_SOUCHE),
    t!("s_rootways", "Racines creuses", 2, 15, 8, [64], "Terrier : passage souterrain du réseau. Organismes 20 % plus rapides sur leur terreau.", race: RACE_SOUCHE),
    t!("s_memory", "Mémoire du sang", 2, 15, 8, [], "La Matrice peut donner à l'espèce 20 % de résistance à une famille d'armes, trois fois au plus.", race: RACE_SOUCHE),
    t!("s_sticky", "Terreau collant", 3, 20, 10, [64], "Mutation : ennemis au sol 35 % plus lents sur votre terreau. Exclut Racines étrangleuses.", race: RACE_SOUCHE, excl: 71),
    t!("s_strangle", "Racines étrangleuses", 3, 20, 10, [64], "Mutation : vos racines collées à un bâtiment ennemi le blessent et en tirent de la sève. Exclut Terreau collant.", race: RACE_SOUCHE, excl: 70),
    t!("s_nurses", "Nourrices", 3, 20, 10, [67], "Nourrice : les organismes proches guérissent comme sur le terreau", race: RACE_SOUCHE),
    t!("s_sporangia", "Sporanges", 3, 20, 10, [64], "Sporange : mortier à spores à très longue portée ; chaque tir coûte de la sève", race: RACE_SOUCHE),
    t!("s_tides", "Marées", 3, 20, 10, [49], "Frayère (organe d'eau), murène", race: RACE_SOUCHE),
    t!("s_hornets", "Frelons", 4, 25, 12, [51], "Frelon : chasseur volant, naît par quatre", race: RACE_SOUCHE),
    t!("s_leviathan", "Léviathan", 5, 35, 15, [74], "Léviathan : géant amphibie, dévore ce qu'il tue pour guérir", race: RACE_SOUCHE),
    t!("s_acid_blood", "Sang acide", 5, 30, 15, [56, 57], "Mutation : un organisme tué au sol laisse une flaque d'acide. Exclut Carapaces d'épines.", race: RACE_SOUCHE, excl: 78),
    t!("s_spines", "Carapaces d'épines", 5, 30, 15, [56, 57], "Mutation : renvoie un tiers des morsures subies. Exclut Sang acide.", race: RACE_SOUCHE, excl: 77),
    t!("s_behemoth", "Métamorphose", 6, 60, 15, [77, 78], "Cocon : organe géant dont sort un Béhémoth", race: RACE_SOUCHE),
    // améliorations (voir ameliorations.rs) : ces recherches débloquent des choix à installer depuis les fiches
    t!("t_armory", "Armurerie de l'Arche", 1, 8, 6, [], "Arche, armement : canon lourd, batterie de roquettes, batterie antiaérienne", race: RACE_TRANSH),
    t!("t_fittings", "Modules aménagés", 1, 8, 6, [], "Rendement de la foreuse, de la fonderie, de l'assembleur et du générateur ; lignes I du générateur ; double rayon de l'atelier ; aménagement du chariot", race: RACE_TRANSH),
    t!("t_mounts", "Affûts en étoile", 2, 15, 8, [80], "Arche, pont : 3 tourelles déployables", race: RACE_TRANSH),
    t!("t_bubble", "Bulle de convoi", 2, 15, 8, [60], "Arche, coque : bouclier de convoi, blindage lourd, blindage réactif", race: RACE_TRANSH),
    t!("t_drive", "Trains de roulement", 2, 12, 8, [], "Arche, mobilité : moteurs jumelés, éperon, surcharge", race: RACE_TRANSH),
    t!("t_onboard", "Ateliers de bord", 2, 15, 8, [81], "Arche : atelier embarqué, soutes de pont, groupe électrogène", race: RACE_TRANSH),
    t!("t_gear", "Équipement de guerre", 2, 12, 8, [58], "Unités de combat : mitrailleuse lourde, canons jumelés, viseur, tube allongé, armes de contact, blindages légers", race: RACE_TRANSH),
    t!("t_fittings2", "Modules lourds", 2, 15, 8, [81], "Rendement des autres modules, spécialité de tous les modules, lignes II du générateur, triple rayon de l'atelier, patins réfractaires du chariot", race: RACE_TRANSH),
    t!("t_recon", "Guerre de mouvement", 3, 20, 10, [84], "Arche, soutien : radar de crête, brouilleur, grues de pillage", race: RACE_TRANSH),
    t!("t_bubble2", "Bulle renforcée", 3, 20, 10, [83], "Arche, coque : bouclier renforcé", race: RACE_TRANSH),
    t!("t_rail", "Canon à rail", 4, 25, 12, [80, 63], "Arche, armement : canon à rail", race: RACE_TRANSH),
    t!("t_crown", "Couronne de tourelles", 4, 30, 12, [82, 89], "Arche : 9 tourelles (pont), grande bulle (coque)", race: RACE_TRANSH),
    t!("t_mastiff", "Chiens de fer", 2, 14, 8, [58], "Mâtin : quadrupède d'assaut, plus fort en meute", race: RACE_TRANSH),
    t!("t_shepherd", "Le Grand Berger", 5, 40, 14, [92, 62], "Berger : marcheur géant de commandement, qui accélère les unités autour de lui", race: RACE_TRANSH),
    t!("t_shield_cart", "Projecteurs de convoi", 3, 18, 10, [83], "Chariot bouclier : une bulle qui couvre le convoi ; émetteur, accumulateurs et recharge à améliorer", race: RACE_TRANSH),
    t!("t_relief", "Arche de relève", 2, 20, 8, [60], "Atelier : une nouvelle Arche, trois au plus ; le peuple ne tombe qu'avec la dernière", race: RACE_TRANSH),
    // ----- Industriels, suite -----
    t!("heavy_aa", "Défense antiaérienne lourde", 4, 40, 5, [12], "Flak mobile"),
    t!("armored_trains", "Trains blindés", 3, 30, 4, [4, 6], "Gare : train blindé (locomotive blindée), wagon antiaérien, wagon canon"),
    // ----- Souche, profondeur : paliers supérieurs, mutations des paliers 4 à 6, organes, améliorations chiffrées -----
    t!("s_incubation", "Incubation", 2, 15, 8, [], "Les œufs éclosent 25 % plus vite.", race: RACE_SOUCHE),
    t!("s_chitin", "Chitine", 3, 20, 10, [T_S_SHELLS], "Organismes : +15 % de points de vie.", race: RACE_SOUCHE),
    t!("s_ganglia", "Ganglions", 3, 20, 10, [T_S_MEMORY], "Ganglion : organe qui change la sève de son réseau en ADN.", race: RACE_SOUCHE),
    t!("s_venom", "Venin", 4, 25, 12, [T_S_MEMORY], "Mutation : flaques d'acide 50 % plus fortes et plus longues. Exclut Sucs digestifs.", race: RACE_SOUCHE, excl: T_S_DIGESTION),
    t!("s_digestion", "Sucs digestifs", 4, 25, 12, [T_S_MEMORY], "Mutation : la digestion des cadavres et des épaves rapporte deux fois plus, et un ADN de plus par ennemi. Exclut Venin.", race: RACE_SOUCHE, excl: T_S_VENOM),
    t!("s_great_spitters", "Grands cracheurs", 4, 25, 12, [T_S_SPORANGIA], "Grand cracheur : artillerie acide lourde", race: RACE_SOUCHE),
    t!("s_stranglers", "Étrangleurs", 4, 25, 12, [T_S_VINES, T_S_NURSES], "Étrangleur : enlace et immobilise toute une zone", race: RACE_SOUCHE),
    t!("s_bile_glands", "Glandes à fiel", 4, 25, 12, [T_S_SPORANGIA], "Glande à fiel : défense lourde qui crache l'acide au sol et en l'air", race: RACE_SOUCHE),
    t!("s_jaws", "Mâchoires d'os", 4, 25, 12, [T_S_CHITIN], "Organismes qui mordent : +25 % de dégâts.", race: RACE_SOUCHE),
    t!("s_swarming", "Essaimage", 5, 30, 15, [T_S_VENOM, T_S_DIGESTION], "Mutation : cinq graines-mères au plus au lieu de trois. Exclut Reine-mère.", race: RACE_SOUCHE, excl: T_S_QUEEN_MOTHER),
    t!("s_queen_mother", "Reine-mère", 5, 30, 15, [T_S_VENOM, T_S_DIGESTION], "Mutation : Reine enracinée trois fois plus nourricière, organes de son réseau deux fois plus rapides, œufs 50 % plus rapides. Exclut Essaimage.", race: RACE_SOUCHE, excl: T_S_SWARMING),
    t!("s_crushers", "Broyeurs", 5, 35, 15, [T_S_JAWS], "Broyeur : char vivant lourd, dévore ce qu'il tue pour guérir", race: RACE_SOUCHE),
    t!("s_rays", "Raies", 5, 35, 15, [T_S_HORNETS], "Raie : grand planeur qui lâche des bombes de spores", race: RACE_SOUCHE),
    t!("s_matrons", "Matrones", 5, 35, 15, [T_S_STRANGLERS], "Matrone : grande nourrice armée, qui soigne loin autour d'elle", race: RACE_SOUCHE),
    t!("s_veils", "Dômes de membrane", 5, 35, 15, [T_S_BILE_GLANDS], "Dôme de membrane : bouclier vivant, nourri par son réseau", race: RACE_SOUCHE),
    t!("s_quick_molt", "Mue rapide", 6, 40, 15, [T_S_SWARMING, T_S_QUEEN_MOTHER], "Mutation : métamorphoses deux fois plus rapides. Exclut Couvée profonde.", race: RACE_SOUCHE, excl: T_S_DEEP_BROOD),
    t!("s_deep_brood", "Couvée profonde", 6, 40, 15, [T_S_SWARMING, T_S_QUEEN_MOTHER], "Mutation : chaque graine-mère couve deux portées de plus. Exclut Mue rapide.", race: RACE_SOUCHE, excl: T_S_QUICK_MOLT),
    t!("s_colossi", "Colosses", 6, 40, 15, [T_S_CRUSHERS], "Mutation : organismes des paliers 5 et 6 +25 % de points de vie et de dégâts. Exclut Multitude.", race: RACE_SOUCHE, excl: T_S_MULTITUDE),
    t!("s_multitude", "Multitude", 6, 40, 15, [T_S_CRUSHERS], "Mutation : organismes des paliers 1 à 3 +20 % de points de vie et de dégâts. Exclut Colosses.", race: RACE_SOUCHE, excl: T_S_COLOSSI),
    // ----- Transhumants, suite : bipèdes d'assaut (voir troupeau.rs) -----
    t!("t_drover", "Marcheurs de ferraille", 3, 20, 10, [92, 60], "Bouvier : bipède d'assaut à canons jumelés", race: RACE_TRANSH),
    t!("t_herder", "Les Gardians", 4, 28, 12, [117, 62], "Gardian : grand bipède d'assaut, qui porte une arme d'épaule en plus de ses trois améliorations", race: RACE_TRANSH),
    // ----- Souche, suite : géants de fin de partie -----
    t!("s_pounders", "Pilonneurs", 5, 35, 15, [T_S_GREAT_SPITTERS, T_S_BILE_GLANDS], "Pilonneur : colosse de siège qui abat les bâtiments de très loin", race: RACE_SOUCHE),
    t!("s_hives", "Ruches errantes", 6, 45, 15, [T_S_MATRONS], "Ruche errante : forme supérieure de la matrone, qui pond des rongeurs en marchant", race: RACE_SOUCHE),
    t!("s_worms", "Vers-gouffres", 6, 45, 15, [T_S_BURROWERS, T_S_CRUSHERS], "Ver-gouffre : forme supérieure du fouisseur, un ver géant qui s'enterre et surgit en broyant toute une zone", race: RACE_SOUCHE),
    // ----- Transhumants, suite : familles d'équipement des unités de combat (voir ameliorations/table.rs) -----
    t!("t_flame", "Lance-flammes", 2, 14, 8, [T_T_GEAR], "Lance-flammes du cavalier, du bélier et du Gardian ; lance-plasma du Berger", race: RACE_TRANSH),
    t!("t_cannons", "Canons lourds", 3, 20, 10, [T_T_GEAR], "Canon long, chargeur, affût mixte, tourelle dorsale, canons rotatifs, canon de brèche, canons-revolvers, laser lourd du droïde roulant", race: RACE_TRANSH),
    t!("t_rockets", "Roquettes et missiles", 3, 20, 10, [T_T_GEAR, T_T_ELECTRONICS], "Nacelles de roquettes, missiles de la herse, obus à grappe, mortier lourd du Berger", race: RACE_TRANSH),
    t!("t_field_repair", "Réparation de campagne", 3, 18, 10, [T_T_GEAR, T_T_ELECTRONICS], "Bras de réparation du cavalier, du bélier, du Bouvier et du droïde roulant ; nanoréparateurs du Mâtin et du Gardian", race: RACE_TRANSH),
    t!("t_heavy_plates", "Blindages lourds", 3, 20, 10, [T_T_GEAR, T_T_ELECTRONICS], "Blindages lourds, blindage-cage et blindages réactifs du Mâtin, du Bouvier, du Gardian et du Berger ; roue blindée du droïde roulant", race: RACE_TRANSH),
    t!("t_engines", "Moteurs de combat", 2, 14, 8, [T_T_GEAR], "Turbo, moteurs surcompressés, tracteur lourd, vérins de bond, servomoteurs, vérins de marche et jambes télescopiques des unités de combat ; moteur de roue et déploiement éclair du droïde roulant", race: RACE_TRANSH),
    // ----- Transhumants, suite : au-delà de 127, les recherches vont dans le mot 2 de `world::Techs` -----
    t!("t_sensors", "Capteurs et pillage", 3, 18, 10, [T_T_GEAR, T_T_ELECTRONICS], "Radars du pisteur et de la herse, optique, observateur, capteurs multispectraux, télémètre, relais de commandement ; caissons de récupération, grappins", race: RACE_TRANSH),
    t!("t_fast_transfer", "Transferts rapides", 2, 15, 8, [T_T_FITTINGS], "Tous les transferts entre bâtiments 25 % plus rapides : soute vers fabricants, ateliers et générateurs, machines jumelles, transfert direct", race: RACE_TRANSH),
    t!("t_mixed_ore", "Fonte mixte", 1, 10, 6, [], "La foreuse nomade tire du minerai métallique de tout gisement de fer ou de cuivre ; la fonderie nomade en fait des plaques de fer ou de cuivre", race: RACE_TRANSH),
    // ----- Industriels, suite : défenses (robot mitrailleur, tourelles lance-flammes et laser) -----
    t!("rotary_guns", "Armes rotatives", 2, 20, 3, [2], "Robot mitrailleur"),
    t!("flamers", "Lance-flammes", 2, 20, 3, [5], "Tourelle lance-flammes"),
    t!("laser_turret", "Tourelle laser", 5, 60, 6, [14, 20], "Tourelle laser"),
    // ----- Industriels, suite : Forage profond, une recherche par palier (voir gisements.rs) -----
    t!("deep_mining1", "Forage profond I", 1, 10, 2, [], "Gisements de minerai : 1 200 unités au lieu de 800 (gisement normal), y compris ceux déjà entamés"),
    t!("deep_mining2", "Forage profond II", 2, 15, 3, [T_DEEP_MINING1, T_AUTOMATION], "Gisements de minerai : 1 700 unités (gisement normal), y compris ceux déjà entamés"),
    t!("deep_mining3", "Forage profond III", 3, 25, 4, [T_DEEP_MINING1 + 1, T_ELECTRONICS], "Gisements de minerai : 2 400 unités (gisement normal), y compris ceux déjà entamés"),
    t!("deep_mining4", "Forage profond IV", 4, 35, 5, [T_DEEP_MINING1 + 2, T_CHEMISTRY], "Gisements de minerai : 3 300 unités (gisement normal), y compris ceux déjà entamés"),
    t!("deep_mining5", "Forage profond V", 5, 45, 6, [T_DEEP_MINING1 + 3, T_CRYSTAL_REFINING], "Gisements de minerai : 4 500 unités (gisement normal), y compris ceux déjà entamés"),
    // ----- Industriels, suite : missiles tactiques (voir missiles.rs) -----
    t!("tactical_missiles", "Missiles tactiques", 4, 45, 5, [T_ASSAULT], "Lanceur de missiles tactiques"),
    // ----- Transhumants : outils de guérilla (voir guerilla.rs ; la mine à charge creuse vient de l'Atelier lourd) -----
    t!("t_minefields", "Champs de mines", 3, 18, 10, [T_T_HEAVY_SHOP, T_T_ELECTRONICS], "Chariot mineur : pose une ligne de mines à charge creuse et se recharge au camp", race: RACE_TRANSH),
    t!("t_beacons", "Balises sismiques", 2, 12, 8, [T_T_HEAVY_SHOP], "Le pisteur plante des balises enfouies qui détectent les unités camouflées et les mines à 10 cases", race: RACE_TRANSH),
    t!("mastodon", "Mastodonte", 6, 65, 6, [36], "Mastodonte"),
    t!("hauler", "Porte-faix", 6, 55, 6, [36], "Porte-faix : marcheur de transport d'assaut"),
    t!("incendiary", "Chars incendiaires", 3, 30, 4, [T_FLAMERS, T_ASSAULT], "Char incendiaire : lance-flammes sur chenilles"),
    // ----- Souche, suite : méduse céleste (géant volant, forme supérieure de la raie) et ichneumon (voir essaim.rs) -----
    t!("s_medusas", "Méduses célestes", 6, 45, 15, [T_S_RAYS], "Méduse céleste : forme supérieure de la raie, un géant volant qui sème l'acide et saisit les petites unités au sol", race: RACE_SOUCHE),
    t!("s_ichneumons", "Ichneumons", 5, 35, 15, [T_S_HORNETS], "Ichneumon : insecte volant qui pond dans les unités ennemies ; à leur mort, des rongeurs sortent de la carcasse", race: RACE_SOUCHE),
    // ----- Souche, suite : organismes qui changent l'économie (voir sangsue.rs, sylve.rs) -----
    t!("s_leeches", "Sangsues", 4, 25, 12, [T_S_GANGLIA], "Sangsue : se fixe sur un générateur, une centrale, un poteau ou un générateur de bouclier ennemi ; sa zone électrique perd un quart de sa puissance, et la Souche en tire de la sève", race: RACE_SOUCHE),
    t!("s_sylvans", "Sylves errantes", 6, 45, 15, [T_S_ROOTWAYS, T_S_SWARMING], "Sylve errante : arbre géant qui marche et s'enracine en graine-mère provisoire (terreau, réseau, ponte) ; deux au plus", race: RACE_SOUCHE),
    t!("s_chimeras", "Chimères", 6, 50, 15, [T_S_BEHEMOTH, T_S_MEMORY], "Fusion de 3 à 5 organismes vétérans en une Chimère unique, qui hérite d'un trait par famille sacrifiée", race: RACE_SOUCHE),
    // ----- Souche, suite : eau des mers (voir eau.rs) -----
    t!("s_desalination", "Désalinisation", 2, 15, 8, [], "Les puits tirent aussi l'eau des mers (étendues d'eau au bord de la carte ou très grandes) et se posent sur leurs rivages.", race: RACE_SOUCHE),
    // ----- Anciens : recherches payées en énergie par le poste Recherche de la Cité ; `count` est leur prix en E
    // (voir legataires/recherche.rs) -----
    t!("l_collecte", "Collecte renforcée", 1, 300, 0, [], "Les collecteurs tirent 25 % de plus de leur gisement", race: RACE_LEGAT),
    t!("l_pointes", "Chasseurs légers", 1, 300, 0, [], "Chasseur léger : contre les avions et un peu contre le sol", race: RACE_LEGAT),
    t!("l_egides", "Boucliers mobiles", 2, 800, 0, [T_L_POINTES], "Bouclier mobile : plate-forme flottante au sol, qui porte une bulle de 4 cases et un canon à plasma", race: RACE_LEGAT),
    t!("l_plans2", "Plans de la Cité II", 2, 800, 0, [T_L_COLLECTE], "La Cité peut croître des stades 7 à 12", race: RACE_LEGAT),
    t!("l_accus", "Accumulateurs", 2, 800, 0, [T_L_COLLECTE], "Réserve d'énergie de la Cité +50 %", race: RACE_LEGAT),
    t!("l_lames", "Vaisseaux d'attaque", 3, 2000, 0, [T_L_EGIDES], "Vaisseau d'attaque : deux canons, bon contre tout", race: RACE_LEGAT),
    t!("l_surcharge", "Surcharge du bouclier", 3, 2000, 0, [T_L_ACCUS], "Un bouton envoie toute la réserve d'énergie dans la bulle de la Cité, au-delà de son maximum, pendant 20 s", race: RACE_LEGAT),
    t!("l_reacteur", "Réacteur II", 3, 2000, 0, [T_L_ACCUS], "Le cœur de la Cité produit 50 % de plus", race: RACE_LEGAT),
    t!("l_plans3", "Plans de la Cité III", 4, 5000, 0, [T_L_PLANS2, T_L_REACTEUR], "La Cité peut croître des stades 13 à 18", race: RACE_LEGAT),
    t!("l_bulle", "Bulle de la Cité renforcée", 4, 5000, 0, [T_L_SURCHARGE], "Points de la bulle de la Cité +50 %", race: RACE_LEGAT),
    t!("l_prismes", "Croiseurs", 5, 12000, 0, [T_L_LAMES, T_L_PLANS3], "Croiseur : grand vaisseau à rayon continu, contre le sol et les bâtiments", race: RACE_LEGAT),
    t!("l_synthese", "Synthèse de masse", 5, 12000, 0, [T_L_REACTEUR], "Synthétiseurs de masse sur les dalles : chacun change jusqu'à 20 énergie en 1 masse par seconde", race: RACE_LEGAT),
    t!("l_immersion", "Immersion", 2, 800, 0, [T_L_ACCUS], "Posée sur l'eau, la Cité peut plonger : seuls le sonar et les torpilles la trouvent ; elle ne collecte, ne produit ni ne tire, et paie 10 énergie par seconde", race: RACE_LEGAT),
    t!("l_anneaux", "Anneaux", 2, 800, 0, [T_L_EGIDES], "L'éclaireur au sol pose une plateforme d'anneaux, qui échange les unités au sol avec la Cité posée, à 60 cases au plus", race: RACE_LEGAT),
    t!("l_voile", "Camouflage de la Cité", 3, 2000, 0, [T_L_ACCUS], "La bulle de la Cité peut la camoufler : la Cité ne se voit que de près ou par une détection, mais la bulle ne tient que la moitié de ses points", race: RACE_LEGAT),
    t!("l_aiguilles", "Drones", 4, 5000, 0, [T_L_LAMES], "La Cité fabrique des drones guidés, très puissants mais en nombre limité, et les tire sur les ennemis à 45 cases ; les vaisseaux d'attaque et les croiseurs en emportent, pris au stock de la Cité à leur sortie et repris près d'elle. Ouvre la forge à drones", race: RACE_LEGAT),
    t!("l_decharge", "Décharge d'énergie", 5, 12000, 0, [T_L_BULLE], "Toute la réserve d'énergie part dans un rayon tiré par le cœur, à 40 cases au plus : 3 dégâts par énergie, sur 3 cases", race: RACE_LEGAT),
    t!("l_satellite", "Satellite de veille", 4, 5000, 0, [T_L_REACTEUR], "Un satellite montre une zone de 16 cases choisie sur toute la carte pendant 30 s, camouflés et sous-marins compris : 400 énergie, recharge de 60 s", race: RACE_LEGAT),
    t!("l_orbite", "Frappe orbitale", 6, 25000, 0, [T_L_DECHARGE, T_L_SATELLITE], "Sur un point vu par l'équipe, un tir depuis l'orbite tombe 5 s après avoir été annoncé à tous : 6 000 dégâts sur 6 cases, alliés compris ; 1 500 énergie, recharge de 3 min", race: RACE_LEGAT),
    t!("l_plans4", "Plans de la Cité IV", 6, 25000, 0, [T_L_PLANS3, T_L_SYNTHESE], "La Cité peut croître des stades 19 à 36 : trois rangs de dalles sur six branches intermédiaires, entre les branches existantes", race: RACE_LEGAT),
    t!("l_essaims", "Production de drones doublée", 5, 12000, 0, [T_L_AIGUILLES], "La Cité fabrique ses drones deux fois plus vite, et les vaisseaux d'attaque, les croiseurs et le vaisseau amiral en emportent deux fois plus", race: RACE_LEGAT),
    t!("l_amiral", "Vaisseau amiral", 6, 25000, 0, [T_L_PRISMES, T_L_ESSAIMS], "Les hangars fabriquent le vaisseau amiral, un seul à la fois : un géant armé de 31 canons, qui fabrique ses propres drones et dont les hangars portent huit vaisseaux d'attaque. À 24 cases autour de lui, les vaisseaux sont dans le lien comme près de la Cité", race: RACE_LEGAT),
    t!("l_absorption", "Bulle absorbante", 4, 5000, 0, [T_L_BULLE], "La bulle de la Cité rend en énergie le quart des dégâts des armes d'énergie qu'elle arrête", race: RACE_LEGAT),
    t!("l_stase", "Champ de ralentissement", 5, 12000, 0, [T_L_BULLE], "Les unités ennemies au sol sous la bulle de la Cité ou à moins de 4 cases de son bord avancent deux fois moins vite, tant que le poste Bouclier est servi", race: RACE_LEGAT),
    t!("l_rappel", "Rappel des vaisseaux", 3, 2000, 0, [T_L_LAMES], "Les vaisseaux choisis reviennent d'un coup auprès de la Cité, d'où qu'ils soient. Chacun coûte en énergie le dixième de ses points de vie, 2 400 au plus", race: RACE_LEGAT),
    t!("l_exploration", "Exploration automatique", 2, 800, 0, [T_L_COLLECTE], "La navette de recherche peut partir seule étudier les artefacts de la carte, et se replier vers la Cité quand on l'attaque", race: RACE_LEGAT),
    // plans des améliorations de la Cité : chacun débloque une évolution, construite ensuite sur la Cité depuis sa fiche
    // (22 décembre 2026 ; ameliorations/table.rs, M_CITE_*). Elles n'ont aucun effet par elles-mêmes.
    t!("l_cite_canons", "Plans des canons renforcés", 2, 800, 0, [T_L_COLLECTE], "Débloque « Canons renforcés », à construire sur la Cité : dégâts de ses armes +30 %", race: RACE_LEGAT),
    t!("l_cite_cadence", "Plans de la cadence accélérée", 3, 2000, 0, [T_L_CITE_CANONS], "Débloque « Cadence accélérée », à construire sur la Cité : un tiers de tirs en plus", race: RACE_LEGAT),
    t!("l_cite_portee", "Plans des canons à longue portée", 4, 5000, 0, [T_L_CITE_CADENCE], "Débloque « Canons à longue portée », à construire sur la Cité : portée de ses armes +25 %", race: RACE_LEGAT),
    t!("l_cite_moteurs", "Plans des moteurs renforcés", 2, 800, 0, [T_L_COLLECTE], "Débloque « Moteurs renforcés », à construire sur la Cité : elle vole 50 % plus vite", race: RACE_LEGAT),
    t!("l_cite_blindage", "Plans du blindage renforcé", 2, 800, 0, [T_L_COLLECTE], "Débloque « Blindage renforcé », à construire sur la Cité : points de vie +25 %", race: RACE_LEGAT),
    t!("l_cite_recharge", "Plans de la bulle à recharge rapide", 3, 2000, 0, [T_L_ACCUS], "Débloque « Bulle à recharge rapide », à construire sur la Cité : sa bulle se recharge 50 % plus vite", race: RACE_LEGAT),
    t!("l_cite_drones", "Plans de la soute à drones", 5, 5000, 0, [T_L_AIGUILLES], "Débloque « Soute à drones agrandie », à construire sur la Cité : 8 drones de plus", race: RACE_LEGAT),
    // Anciens : bâtiments et unités à débloquer (22 décembre 2026)
    t!("l_gardes", "Tourelles de garde", 2, 800, 0, [T_L_COLLECTE], "Un collecteur pose une tourelle de garde : canon à plasma et petite bulle, qui protège les gisements loin de la Cité", race: RACE_LEGAT),
    t!("l_canon_long", "Canon à longue portée", 4, 5000, 0, [T_L_PLANS2], "Bâtiment de dalle : un canon qui tire à 55 cases sur le sol, pas en deçà de 12", race: RACE_LEGAT),
    t!("l_chars", "Chars flottants", 4, 5000, 0, [T_L_LAMES, T_L_ANNEAUX], "Char flottant : unité lourde au sol, à grande bulle et deux canons à plasma ; trop lourd pour voler ou pour la soute de la Cité", race: RACE_LEGAT),
    t!("l_avant_postes", "Avant-postes", 5, 12000, 0, [T_L_AIGUILLES, T_L_PLANS3], "Les hangars fabriquent le vaisseau de colonisation, qui fonde un avant-poste : il partage le compte de la Cité et en relève le plafond, avec des drones pour se défendre, un lien et un relai des collecteurs. Trois au plus", race: RACE_LEGAT),
    t!("l_disrupteur", "Disrupteur", 4, 5000, 0, [T_L_EGIDES], "Le bouclier mobile émet toutes les 2 s une onde de 6 cases qui désagrège les réplicateurs (200 dégâts) et frappe leurs ruches ; elle ne touche rien d'autre", race: RACE_LEGAT),
    // Transhumants : plafond de chariots de convoi par foyer (31 décembre 2026 ; voir chariots::carts_max)
    t!("t_hitches", "Attelages", 1, 10, 6, [], "Chariots de convoi : 9 par soute et par Arche au lieu de 6, à bord de l'Arche compris", race: RACE_TRANSH),
    t!("t_hitches2", "Grands attelages", 2, 15, 8, [T_T_HITCHES], "Chariots de convoi : 12 par soute et par Arche", race: RACE_TRANSH),
];
/// Chimères (palier 6, après Métamorphose et Mémoire du sang) : fusion d'organismes vétérans (voir chimere.rs).
pub const T_S_CHIMERAS: u8 = 149;
/// Désalinisation : les puits de la Souche boivent l'eau des mers (voir eau.rs).
pub const T_S_DESALINATION: u8 = 150;
/// Anciens : leurs recherches (voir legataires/recherche.rs).
pub const T_L_COLLECTE: u8 = 151;
pub const T_L_POINTES: u8 = 152;
pub const T_L_EGIDES: u8 = 153;
pub const T_L_PLANS2: u8 = 154;
pub const T_L_ACCUS: u8 = 155;
pub const T_L_LAMES: u8 = 156;
pub const T_L_SURCHARGE: u8 = 157;
pub const T_L_REACTEUR: u8 = 158;
pub const T_L_PLANS3: u8 = 159;
pub const T_L_BULLE: u8 = 160;
pub const T_L_PRISMES: u8 = 161;
pub const T_L_SYNTHESE: u8 = 162;
pub const T_L_IMMERSION: u8 = 163;
pub const T_L_ANNEAUX: u8 = 164;
pub const T_L_VOILE: u8 = 165;
pub const T_L_AIGUILLES: u8 = 166;
pub const T_L_DECHARGE: u8 = 167;
pub const T_L_SATELLITE: u8 = 168;
pub const T_L_ORBITE: u8 = 169;
pub const T_L_PLANS4: u8 = 170;
pub const T_L_ESSAIMS: u8 = 171;
/// Anciens : vaisseau amiral, bulle qui absorbe, champ de stase, rappel (legataires/flotte.rs, legataires/bulle.rs).
pub const T_L_AMIRAL: u8 = 172;
pub const T_L_ABSORPTION: u8 = 173;
pub const T_L_STASE: u8 = 174;
pub const T_L_RAPPEL: u8 = 175;
pub const T_L_EXPLORATION: u8 = 176;
/// Armes de la Cité à longue portée (amélioration « Canons à longue portée », legataires::cite_weapon).
pub const W_CITE_CANON: u8 = 179;
pub const W_CITE_CANON_LONG: u8 = 180;
pub const W_CITE_AA_LONG: u8 = 181;
pub const W_CITE_AA: u8 = 186;
pub const W_CITE_AA_CENTRE_LONG: u8 = 187;
/// Tourelle de défense d'une dalle de la Cité (legataires/batiments.rs, `guns`), et à longue portée.
pub const W_CITE_TOURELLE: u8 = 188;
pub const W_CITE_TOURELLE_LONG: u8 = 189;
/// Anciens : onde du disrupteur (bouclier mobile, recherche Disrupteur ; voir legataires/disrupteur.rs).
pub const W_L_DISRUPT: u8 = 185;
pub const T_L_DISRUPTEUR: u8 = 188;
/// Plans des améliorations de la Cité (ameliorations/table.rs, M_CITE_*).
pub const T_L_CITE_CANONS: u8 = 177;
pub const T_L_CITE_CADENCE: u8 = 178;
pub const T_L_CITE_PORTEE: u8 = 179;
pub const T_L_CITE_MOTEURS: u8 = 180;
pub const T_L_CITE_BLINDAGE: u8 = 181;
pub const T_L_CITE_RECHARGE: u8 = 182;
pub const T_L_CITE_DRONES: u8 = 183;
pub const T_L_GARDES: u8 = 184;
pub const T_L_CANON_LONG: u8 = 185;
pub const T_L_CHARS: u8 = 186;
pub const T_L_AVANT_POSTES: u8 = 187;
/// Armes des Anciens : tourelle de garde, canon à longue portée (bâtiment de dalle), char flottant.
pub const W_L_GARDE: u8 = 182;
pub const W_L_CANON_LONG: u8 = 183;
pub const W_L_CHAR: u8 = 184;
/// Drone des Anciens (legataires/munitions.rs).
pub const W_DRONE: usize = 177;
/// Canons du vaisseau d'attaque des Anciens (les vaisseaux du vaisseau amiral : legataires/porteur.rs).
pub const W_L_LAME: usize = 175;
/// Transhumants : Champs de mines (chariot mineur) et Balises sismiques (le pisteur les plante ; voir guerilla.rs).
pub const T_T_MINEFIELDS: u8 = 140;
pub const T_T_BEACONS: u8 = 141;
/// Missiles tactiques (lanceur fixe)
pub const T_TACTICAL_MISSILES: u8 = 139;
const _: () = assert!(TECHS.len() <= crate::world::MAX_TECHS, "trop de recherches pour world::Techs");
/// Recherches qui débloquent des améliorations des Transhumants (indices dans TECHS).
pub const T_T_ARMORY: u8 = 80;
pub const T_T_FITTINGS: u8 = 81;
pub const T_T_MOUNTS: u8 = 82;
pub const T_T_BUBBLE: u8 = 83;
pub const T_T_DRIVE: u8 = 84;
pub const T_T_ONBOARD: u8 = 85;
pub const T_T_GEAR: u8 = 86;
pub const T_T_FITTINGS2: u8 = 87;
pub const T_T_RECON: u8 = 88;
pub const T_T_BUBBLE2: u8 = 89;
pub const T_T_RAIL: u8 = 90;
pub const T_T_CROWN: u8 = 91;
pub const T_T_MASTIFF: u8 = 92;
pub const T_T_SHEPHERD: u8 = 93;
pub const T_T_SHIELD_CART: u8 = 94;
/// Arche de relève : l'atelier déployé produit une nouvelle Arche (voir transhumants::ARKS_MAX).
pub const T_T_RELIEF: u8 = 95;
/// Bipèdes d'assaut : Bouvier (palier 3), Gardian (palier 4 ; voir troupeau.rs).
pub const T_T_DROVER: u8 = 117;
pub const T_T_HERDER: u8 = 118;
/// Familles d'équipement des unités de combat (le reste : Équipement de guerre, Bulle de convoi, et les trois
/// recherches suivantes ; voir ameliorations/table.rs).
pub const T_T_FLAME: u8 = 122;
pub const T_T_CANNONS: u8 = 123;
pub const T_T_ROCKETS: u8 = 124;
pub const T_T_FIELD_REPAIR: u8 = 125;
/// Transhumants : familles d'équipement rendues à une recherche propre (blindages lourds, moteurs, capteurs et pillage).
pub const T_T_HEAVY_PLATES: u8 = 126;
pub const T_T_ENGINES: u8 = 127;
pub const T_T_SENSORS: u8 = 128;
/// Transhumants : tous les transferts entre bâtiments 25 % plus rapides (voir `transfert::next_pass`).
pub const T_T_FAST_TRANSFER: u8 = 129;
/// Transhumants : Fonte mixte, la foreuse nomade donne du minerai métallique sur le fer comme sur le cuivre (voir
/// `transhumants::drill_output`).
pub const T_T_MIXED_ORE: u8 = 130;
/// Transhumants : Attelages puis Grands attelages, 9 puis 12 chariots de convoi par foyer au lieu de 6 (voir
/// `chariots::carts_max`).
pub const T_T_HITCHES: u8 = 189;
pub const T_T_HITCHES2: u8 = 190;
/// Recherches de la Souche et des Transhumants (indices dans TECHS).
pub const T_S_SPITTERS: u8 = 48;
pub const T_S_SHELLS: u8 = 49;
pub const T_S_VINES: u8 = 50;
pub const T_S_MEMBRANES: u8 = 51;
pub const T_S_SCALES: u8 = 52;
pub const T_S_QUICK_SAP: u8 = 53;
pub const T_S_ACID: u8 = 54;
pub const T_S_FERTILITY: u8 = 55;
pub const T_S_DEEP_ROOTS: u8 = 56;
pub const T_S_BIG_LEAVES: u8 = 57;
pub const T_T_HEAVY_SHOP: u8 = 58;
pub const T_T_REFINING: u8 = 59;
pub const T_T_ELECTRONICS: u8 = 60;
pub const T_T_BASTION: u8 = 61;
pub const T_T_ARMOR: u8 = 62;
pub const T_T_CRYSTAL: u8 = 63;
pub const T_S_BRAMBLES: u8 = 64;
pub const T_S_DARTS: u8 = 65;
pub const T_S_BURSTERS: u8 = 66;
pub const T_S_BURROWERS: u8 = 67;
pub const T_S_ROOTWAYS: u8 = 68;
pub const T_S_MEMORY: u8 = 69;
pub const T_S_STICKY: u8 = 70;
pub const T_S_STRANGLE: u8 = 71;
pub const T_S_NURSES: u8 = 72;
pub const T_S_SPORANGIA: u8 = 73;
pub const T_S_TIDES: u8 = 74;
pub const T_S_HORNETS: u8 = 75;
pub const T_S_LEVIATHAN: u8 = 76;
pub const T_S_ACID_BLOOD: u8 = 77;
pub const T_S_SPINES: u8 = 78;
pub const T_S_BEHEMOTH: u8 = 79;
/// Souche, profondeur (indices dans TECHS) : paliers supérieurs, mutations des paliers 4 à 6, organes, améliorations.
pub const T_S_INCUBATION: u8 = 98;
pub const T_S_CHITIN: u8 = 99;
pub const T_S_GANGLIA: u8 = 100;
pub const T_S_VENOM: u8 = 101;
pub const T_S_DIGESTION: u8 = 102;
pub const T_S_GREAT_SPITTERS: u8 = 103;
pub const T_S_STRANGLERS: u8 = 104;
pub const T_S_BILE_GLANDS: u8 = 105;
pub const T_S_JAWS: u8 = 106;
pub const T_S_SWARMING: u8 = 107;
pub const T_S_QUEEN_MOTHER: u8 = 108;
pub const T_S_CRUSHERS: u8 = 109;
pub const T_S_RAYS: u8 = 110;
pub const T_S_MATRONS: u8 = 111;
pub const T_S_VEILS: u8 = 112;
pub const T_S_QUICK_MOLT: u8 = 113;
pub const T_S_DEEP_BROOD: u8 = 114;
pub const T_S_COLOSSI: u8 = 115;
pub const T_S_MULTITUDE: u8 = 116;
pub const T_S_POUNDERS: u8 = 119;
pub const T_S_HIVES: u8 = 120;
pub const T_S_WORMS: u8 = 121;
/// Méduses célestes, Ichneumons.
pub const T_S_MEDUSAS: u8 = 145;
pub const T_S_ICHNEUMONS: u8 = 146;
/// Mutations de la Souche (choix exclusifs, deux à deux) : chacune est un stade d'évolution.
pub const MUTATIONS: [u8; 18] = [
    T_S_SCALES, T_S_QUICK_SAP, T_S_ACID, T_S_FERTILITY, T_S_DEEP_ROOTS, T_S_BIG_LEAVES, T_S_STICKY, T_S_STRANGLE, T_S_ACID_BLOOD, T_S_SPINES,
    T_S_VENOM, T_S_DIGESTION, T_S_SWARMING, T_S_QUEEN_MOTHER, T_S_QUICK_MOLT, T_S_DEEP_BROOD, T_S_COLOSSI, T_S_MULTITUDE,
];
pub const T_ELECTRONIC_WARFARE: u8 = 46;
pub const T_HEAVY_NAVY: u8 = 47;
pub const T_HEAVY_AA: u8 = 96;
/// Trains blindés : locomotive blindée et wagons armés, achetés à une gare (voir trains.rs).
pub const T_ARMORED_TRAINS: u8 = 97;
pub const T_ENGINEER3: u8 = 10;
pub const T_HEAVY_TURRET: u8 = 14;
pub const T_IONS: u8 = 16;
pub const T_ROTARY_GUNS: u8 = 131;
pub const T_FLAMERS: u8 = 132;
pub const T_LASER_TURRET: u8 = 133;
pub const T_MASTODON: u8 = 142;
pub const T_HAULER: u8 = 143;
/// Chars incendiaires (palier 3, après Lance-flammes et Assaut) : char incendiaire.
pub const T_INCENDIARY: u8 = 144;
/// Souche : Sangsues (palier 4, après Ganglions) et Sylves errantes (palier 6, après Racines creuses et Essaimage ou
/// Reine-mère).
pub const T_S_LEECHES: u8 = 147;
pub const T_S_SYLVANS: u8 = 148;
/// Sous-marin chasseur : sonar de 30 cases, comme les grands navires (voir combat::update_visibility).
pub const U_HUNTER_SUB: u16 = 101;
/// Chrysalides de la Souche (voir metamorphose.rs).
pub const U_CHRYSALIS: u16 = 103;
pub const U_CHRYSALIS_L: u16 = 104;
/// Organismes des paliers supérieurs de la Souche.
pub const U_GREAT_SPITTER: u16 = 109;
pub const U_STRANGLER: u16 = 110;
pub const U_CRUSHER: u16 = 111;
pub const U_RAY: u16 = 112;
pub const U_MATRON: u16 = 113;
/// Géants de fin de partie de la Souche.
pub const U_POUNDER: u16 = 116;
pub const U_HIVE: u16 = 117;
pub const U_WORM: u16 = 118;
/// Méduse céleste (géant volant) et ichneumon de la Souche.
pub const U_MEDUSA: u16 = 129;
pub const U_ICHNEUMON: u16 = 130;
/// Souche : Sylve errante (base qui marche, voir sylve.rs) et Sangsue (voir sangsue.rs).
pub const U_SYLVAN: u16 = 131;
pub const U_LEECH: u16 = 132;
/// Chimère de la Souche et son cocon (voir chimere.rs).
pub const U_CHIMERA: u16 = 133;
pub const U_CHIMERA_COCOON: u16 = 134;
/// Anciens : la Cité (commandant et seule base), le collecteur et la Pointe (voir legataires.rs).
pub const U_CITE: u16 = 135;
pub const U_L_COLLECTOR: u16 = 136;
pub const U_L_POINTE: u16 = 137;
pub const U_L_NAVETTE: u16 = 138;
/// La Cité en vol (Anciens) : la même unité que `U_CITE`, qui change de sorte en décollant et en se posant (voir
/// legataires.rs). Volante : seuls l'antiaérien et les avions la touchent ; elle passe au-dessus de tout.
pub const U_CITE_VOL: u16 = 139;
/// Anciens : Arpenteur (au sol, prend les EPPZ, se camoufle à l'arrêt), Égide (marcheur à bulle), Lame (vaisseau
/// d'attaque au sol), Prisme (grand vaisseau à rayon).
pub const U_L_ARPENTEUR: u16 = 140;
pub const U_L_EGIDE: u16 = 141;
pub const U_L_LAME: u16 = 142;
pub const U_L_PRISME: u16 = 143;
/// Anciens : vaisseau amiral, un seul par joueur, qui relaie le lien autour de lui (voir legataires/flotte.rs).
pub const U_L_AMIRAL: u16 = 144;
/// Anciens : bâtiment d'une dalle de la Cité, cible à part qu'on peut détruire (voir legataires/batiments.rs) ; il
/// suit sa dalle, ne bouge ni ne tire, et sa mort vide la dalle.
pub const U_L_DALLE: u16 = 145;
pub const U_L_CHAR: u16 = 146;
pub const U_L_COLON: u16 = 147;

// ---------- Bâtiments ----------
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum BClass {
    Extractor,
    Belt,
    Inserter,
    Crafter,
    Lab,
    Depot,
    Power,
    Pylon,
    Factory,
    Radar,
    Wall,
    Turret,
    Shield,
    Transfer,
    Gate,
    Silo,
    AntiMissile,
    Beacon,
    Orbital,
    /// Entrepôt d'équipe : dépôt commun à l'équipe (drones de chacun) ; peut ressortir un objet choisi.
    Warehouse,
    /// Rail (voie ferrée) : relie les gares.
    Rail,
    /// Gare : chargement et déchargement des trains (grande capacité, sur rails).
    Station,
    /// Héliport de fret : drones de transport (rapides, petite capacité, en ligne droite).
    CargoPad,
    /// Tapis de contrôle : répartiteur, trieur, débordement (selon le type).
    Router,
    /// Portail de don : les unités d'un allié qui le traversent passent à son propriétaire.
    Portal,
    /// Base de robots logistiques : alimente les fabricants voisins depuis les dépôts proches, évacue les sorties bloquées.
    Roboport,
    /// Nid de la faune (voir nature.rs) : fait naître des bêtes ; jamais posé par un joueur.
    Nest,
    /// Ruine des Anciens : garde un EPPZ, qu'un joueur capture en y stationnant (voir nature.rs).
    Ruin,
    /// Organe de la Souche : produit ou garde la sève et les sels de son réseau (voir souche.rs).
    Organ,
    /// Relais logistique : étend le réseau des dépôts, ses drones portent des dépôts reliés aux destinations
    /// à sa portée (voir drones.rs, « Relais logistiques »).
    Relay,
    /// Station de réparation : répare les unités et les bâtiments de son joueur autour d'elle (voir buildings/speciaux.rs).
    Repair,
    /// Lanceur de missiles tactiques : fabrique ses missiles (stock de `TAC_MISSILE_STOCK`) et les tire seul (voir
    /// missiles::tick_launcher).
    TacLauncher,
    /// Défense antimissile tactique : abat en vol les missiles tactiques ennemis (voir missiles::tac_defense).
    TacDefense,
    /// Tuyau de gaz : relie les extracteurs posés sur un geyser aux centrales géothermiques (voir gaz.rs).
    Pipe,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum FactoryKind {
    None = 0,
    Land = 1,
    Air = 2,
    Naval = 3,
    Exp = 4,
}

pub struct BuildingDef {
    pub key: &'static str,
    pub name: &'static str,
    pub size: (u8, u8),
    pub hp: i32,
    pub power_use: i32,
    pub power_prod: i32,
    pub cost: &'static [(u8, u16)],
    pub build: u16, // secondes de travail pour une puissance de construction 10
    pub tech: u8,
    pub class: BClass,
    pub speed: i32, // vitesse de fabrication (%), vitesse de tapis
    pub crafter: Crafter,
    pub factory: FactoryKind,
    pub weapon: i16,
    pub supply: i32,  // rayon d'alimentation (cases), 0 = pas un pylône
    pub connect: i32, // portée de connexion entre pylônes
    pub radar: i32,
    pub vision: i32,
    pub shield_r: i32,
    pub shield_hp: i32,
    pub deposit: u8, // gisement requis (0 = aucun, 255 = n'importe lequel)
    pub water: bool,
    pub passable: bool,
    /// bras : distance (cases) de la case de prise et de la case de dépose
    pub reach: u8,
    /// tapis collecteur de surplus : les objets à l'arrêt sur sa case partent au dépôt le plus proche
    pub collect: bool,
    /// race qui le pose (voir RACES)
    pub race: u8,
    /// fabricant : multiplicateur des ressources brutes (minerais, silicium, hydrocarbure, cristal) de ses recettes
    /// (fonderie et raffinerie nomades des Transhumants : 2, voir `input_need`)
    pub raw_mult: u8,
    /// fabricant : recettes plus lentes, (objet produit, multiplicateur de leur durée) (assembleur nomade :
    /// `SLOW_TRANSH`, voir `craft_time`)
    pub craft_slow: &'static [(u8, u8)],
}

const BD: BuildingDef = BuildingDef {
    key: "",
    name: "",
    size: (1, 1),
    hp: 100,
    power_use: 0,
    power_prod: 0,
    cost: &[],
    build: 1,
    tech: 0,
    class: BClass::Wall,
    speed: 100,
    crafter: Crafter::Assembler,
    factory: FactoryKind::None,
    weapon: -1,
    supply: 0,
    connect: 0,
    radar: 0,
    vision: 8,
    shield_r: 0,
    shield_hp: 0,
    deposit: 0,
    water: false,
    passable: false,
    reach: 1,
    collect: false,
    race: RACE_INDUS,
    raw_mult: 1,
    craft_slow: &[],
};

pub const B_EXTRACTOR: u16 = 0;
pub const B_BELT1: u16 = 1;
pub const B_BELT2: u16 = 2;
pub const B_BELT3: u16 = 3;
pub const B_INSERTER: u16 = 4;
pub const B_FURNACE: u16 = 5;
pub const B_ASSEMBLER1: u16 = 6;
pub const B_REFINERY: u16 = 9;
pub const B_CHEMICAL: u16 = 10;
pub const B_LAB: u16 = 11;
pub const B_DEPOT: u16 = 12;
pub const B_GENERATOR: u16 = 13;
pub const B_PYLON: u16 = 14;
pub const B_HYDRO: u16 = 15;
pub const B_LAND_FACTORY: u16 = 16;
pub const B_AIR_FACTORY: u16 = 17;
pub const B_NAVAL_FACTORY: u16 = 18;
pub const B_GANTRY: u16 = 19;
pub const B_RADAR: u16 = 20;
pub const B_WALL: u16 = 21;
pub const B_LIGHT_TURRET: u16 = 22;
pub const B_AA_TURRET: u16 = 23;
pub const B_HEAVY_TURRET: u16 = 24;
pub const B_FIXED_ARTILLERY: u16 = 25;
pub const B_SHIELD_GEN: u16 = 26;
pub const B_TRANSFER: u16 = 27;
pub const B_GATE: u16 = 28;
pub const B_AREA_SHIELD: u16 = 29;
pub const B_CRYSTAL_REACTOR: u16 = 30;
pub const B_SILO: u16 = 31;
pub const B_ANTIMISSILE: u16 = 32;
pub const B_BEACON: u16 = 33;
pub const B_ORBITAL: u16 = 34;
pub const B_WAREHOUSE: u16 = 35;
pub const B_RAIL: u16 = 36;
pub const B_STATION: u16 = 37;
pub const B_CARGO_PAD: u16 = 38;
pub const B_SPLITTER: u16 = 39;
pub const B_SORTER: u16 = 40;
pub const B_OVERFLOW: u16 = 41;
pub const B_PORTAL: u16 = 42;
pub const B_ROBOPORT: u16 = 43;
pub const B_LONG_INSERTER: u16 = 44;
pub const B_COLLECTOR: u16 = 45;

/// Énergie d'une unité de combustible, en kW × ticks (1 s = 20 ticks) : un hydrocarbure fait tourner un
/// générateur de 1 500 kW pendant 1 s ; un extracteur de base (0,67 objet/s) alimente environ 1 000 kW.
pub const FUEL_HYDROCARBON: i32 = 30_000;
/// carburant raffiné (2 hydrocarbures) : 5 fois l'hydrocarbure
pub const FUEL_REFINED: i32 = 150_000;
/// cellule d'énergie (réacteur à cristal) : 4 min d'un réacteur de 12 MW à pleine charge… divisées par 12
pub const FUEL_CELL: i32 = 4_800_000;
/// Réservoir d'un générateur : 20 unités de son combustible principal.
pub const FUEL_TANK_UNITS: i32 = 20;
/// Combustible du générateur principal au départ (unités d'hydrocarbure).
pub const START_FUEL_UNITS: i32 = 20;

pub const B_MAIN_GENERATOR: u16 = 46;
/// Nid de la faune (voir nature.rs).
pub const B_NEST: u16 = 47;
/// Centrale géothermique : sur un geyser, sans combustible, production qui ondule.
pub const B_GEOTHERMAL: u16 = 48;
/// Ruche des réplicateurs (un nid de la faune, voir nature.rs).
pub const B_HIVE: u16 = 49;
/// Ruine des Anciens, qui garde un EPPZ.
pub const B_RUIN: u16 = 50;
/// Socle à EPPZ : énorme production d'énergie, sans combustible, pour qui a capturé un EPPZ.
pub const B_EPPZ_SOCKET: u16 = 51;
// Souche (voir souche.rs)
pub const B_SEED_HEART: u16 = 52;
pub const B_ROOT: u16 = 53;
pub const B_LEAVES: u16 = 54;
pub const B_TAPROOT: u16 = 55;
pub const B_BULB: u16 = 56;
pub const B_BROOD: u16 = 57;
pub const B_MATRIX: u16 = 58;
pub const B_THORN: u16 = 59;
pub const B_BLOOM: u16 = 60;
// Transhumants : modules déployés des chenillards (voir transhumants.rs)
pub const B_T_DRILL: u16 = 61;
pub const B_T_FURNACE: u16 = 62;
pub const B_T_ASSEMBLER: u16 = 63;
pub const B_T_REFINERY: u16 = 64;
pub const B_T_GENERATOR: u16 = 65;
pub const B_T_HOLD: u16 = 66;
pub const B_T_LAB: u16 = 67;
pub const B_T_WORKSHOP: u16 = 68;
pub const B_T_BASTION: u16 = 69;
/// poteau relais planté par un générateur nomade (voir transhumants::plant_pole)
pub const B_T_POLE: u16 = 70;
/// balise sismique plantée par le pisteur (voir guerilla.rs)
pub const B_T_BEACON: u16 = 97;
/// relais logistique (voir drones.rs, « Relais logistiques »)
pub const B_RELAY: u16 = 71;
// Souche, suite (voir souche.rs)
pub const B_BRAMBLE: u16 = 72;
pub const B_RHIZOME: u16 = 73;
pub const B_BURROW: u16 = 74;
pub const B_MAW: u16 = 75;
pub const B_SPORANGIUM: u16 = 76;
pub const B_SPAWNERY: u16 = 77;
pub const B_COCOON: u16 = 78;
/// Groupe électrogène que l'Arche pose à l'arrêt (voir ameliorations::update_dock).
pub const B_ARK_DOCK: u16 = 79;
// Souche, eau (voir eau.rs)
pub const B_BOREHOLE: u16 = 80;
pub const B_WELL: u16 = 81;
/// Souche, profondeur : organes des paliers 3 à 5.
pub const B_GANGLION: u16 = 82;
pub const B_BILE_GLAND: u16 = 83;
pub const B_MEMBRANE_DOME: u16 = 84;
pub const B_TERRAFORMER: u16 = 85;
pub const B_FLAME_TURRET: u16 = 86;
pub const B_ION_TURRET: u16 = 87;
pub const B_LASER_TURRET: u16 = 88;
pub const B_REPAIR_STATION: u16 = 89;
pub const B_ARMORED_WALL: u16 = 90;
/// Portails : segments de mur que les unités terrestres de l'équipe franchissent (voir buildings/murs.rs, flow.rs).
pub const B_WALL_GATE: u16 = 91;
pub const B_ARMORED_GATE: u16 = 92;
/// Mur et portail réactifs : troisième niveau des murs (voir REFLECT_PCT).
pub const B_REACTIVE_WALL: u16 = 93;
pub const B_REACTIVE_GATE: u16 = 94;
pub const B_TAC_LAUNCHER: u16 = 95;
pub const B_TAC_DEFENSE: u16 = 96;
/// Tuyau de gaz (voir gaz.rs).
pub const B_GAS_PIPE: u16 = 98;
/// Souche : Sylve errante enracinée (voir sylve.rs).
pub const B_SYLVAN: u16 = 99;
/// Anciens : aire de pose de la Cité posée, l'emprise au sol sous elle, qui fabrique ses unités (voir legataires.rs).
pub const B_CITE_DOCK: u16 = 100;
/// Plateforme d'anneaux des Anciens, posée par l'Arpenteur (legataires/pouvoirs.rs).
pub const B_L_ANNEAUX: u16 = 101;
pub const B_L_FORGE: u16 = 102;
/// Artefacts des Anciens, grands vestiges de la carte : du premier au dernier type (legataires/artefacts.rs).
pub const B_ART_FIRST: u16 = 103;
pub const B_ART_LAST: u16 = 119;
/// Relai des collecteurs des Anciens, posé par un collecteur (legataires/relai.rs).
pub const B_L_RELAI: u16 = 120;
pub const B_L_GARDE: u16 = 121;
pub const B_L_AVANT_POSTE: u16 = 122;
/// Tourelle antiaérienne niveau 2 (Industriels), amélioration sur place de la tourelle antiaérienne.
pub const B_AA_TURRET2: u16 = 123;
/// Type d'artefact des Anciens ?
pub const fn is_artefact(kind: u16) -> bool {
    kind >= B_ART_FIRST && kind <= B_ART_LAST
}
/// Recherche « Artillerie fixe » (palier 4) : elle ouvre aussi le mur et le portail réactifs.
pub const T_FIXED_ARTILLERY: u8 = 23;
/// Mur ou portail réactif : part (%) des dégâts d'un tir direct reçu qui revient à l'unité qui a tiré.
pub const REFLECT_PCT: i32 = 25;
/// Améliorations sur place qui changent le bâtiment de modèle (« <nom> niveau N ») : (type actuel, type visé, durée
/// en secondes). Une seule règle pour toutes (buildings/niveaux.rs) : la recherche est celle du modèle visé, le coût
/// la différence des prix (`KIND_UPGRADE_COSTS` : ce que le modèle visé demande en plus, objet par objet, rien n'est
/// rendu), payé aussitôt ; le bâtiment reste à sa place, garde sa recette, son stock, ses réglages et son orientation,
/// et ses points de vie gardent leur proportion. Assembleurs, murs et portails, tourelles (24 décembre 2026, demandé :
/// « tous les bâtiments qui ont un niveau supérieur doivent pouvoir être améliorés »).
pub const KIND_UPGRADES: [(u16, u16, u16); 8] = [
    (B_ASSEMBLER1, B_ASSEMBLER1 + 1, 20),
    (B_ASSEMBLER1 + 1, B_ASSEMBLER1 + 2, 30),
    (B_WALL, B_ARMORED_WALL, 3),
    (B_ARMORED_WALL, B_REACTIVE_WALL, 5),
    (B_WALL_GATE, B_ARMORED_GATE, 4),
    (B_ARMORED_GATE, B_REACTIVE_GATE, 6),
    (B_LIGHT_TURRET, B_HEAVY_TURRET, 15),
    (B_AA_TURRET, B_AA_TURRET2, 12),
];

/// Amélioration sur place qui change ce type de bâtiment de modèle (indice dans KIND_UPGRADES, type visé, durée en
/// secondes) ; None s'il n'y en a pas.
pub fn kind_upgrade(kind: u16) -> Option<(usize, u16, u16)> {
    KIND_UPGRADES.iter().position(|u| u.0 == kind).map(|i| (i, KIND_UPGRADES[i].1, KIND_UPGRADES[i].2))
}

/// Différence de deux prix, objet par objet : ce que `to` demande en plus de `from` (au plus 6 objets).
const fn cost_diff(from: &[(u8, u16)], to: &[(u8, u16)]) -> ([(u8, u16); 6], usize) {
    let mut out = [(0u8, 0u16); 6];
    let mut n = 0;
    let mut i = 0;
    while i < to.len() {
        let (it, q) = to[i];
        let mut have = 0;
        let mut j = 0;
        while j < from.len() {
            if from[j].0 == it {
                have = from[j].1;
            }
            j += 1;
        }
        if q > have {
            out[n] = (it, q - have);
            n += 1;
        }
        i += 1;
    }
    (out, n)
}

/// Coût de chaque amélioration de KIND_UPGRADES : différence des prix des deux modèles.
static KIND_UPGRADE_COSTS: [([(u8, u16); 6], usize); KIND_UPGRADES.len()] = {
    let mut a = [([(0u8, 0u16); 6], 0usize); KIND_UPGRADES.len()];
    let mut i = 0;
    while i < KIND_UPGRADES.len() {
        a[i] = cost_diff(BUILDINGS[KIND_UPGRADES[i].0 as usize].cost, BUILDINGS[KIND_UPGRADES[i].1 as usize].cost);
        i += 1;
    }
    a
};

/// Coût de l'amélioration n° `i` de KIND_UPGRADES.
pub fn kind_upgrade_cost(i: usize) -> &'static [(u8, u16)] {
    let (items, n) = &KIND_UPGRADE_COSTS[i];
    &items[..*n]
}

/// Portail (les trois niveaux) : un mur que franchissent les unités terrestres de l'équipe de son joueur.
#[inline]
pub fn is_wall_gate(kind: u16) -> bool {
    matches!(kind, B_WALL_GATE | B_ARMORED_GATE | B_REACTIVE_GATE)
}

/// Mur ou portail réactif : il renvoie une part des tirs directs (REFLECT_PCT).
#[inline]
pub fn is_reactive_wall(kind: u16) -> bool {
    matches!(kind, B_REACTIVE_WALL | B_REACTIVE_GATE)
}
/// Station de réparation : rayon (cases) ; elle rend 1 % des points de vie par seconde (sans cumul entre stations).
pub const REPAIR_RANGE: i32 = 10;

pub const BUILDINGS: [BuildingDef; 124] = [
    BuildingDef { key: "extractor", name: "Extracteur", size: (2, 2), hp: 800, power_use: 90, cost: &[(IRON_PLATE, 10), (COPPER_PLATE, 5)], build: 4, class: BClass::Extractor, deposit: 255, ..BD },
    BuildingDef { key: "belt1", name: "Tapis roulant", hp: 60, cost: &[(IRON_PLATE, 1)], build: 1, power_use: 1, class: BClass::Belt, speed: 24, passable: true, vision: 0, ..BD },
    BuildingDef { key: "belt2", name: "Tapis roulant niveau 2", hp: 80, cost: &[(IRON_PLATE, 1), (GEAR, 1)], build: 1, tech: 8, power_use: 2, class: BClass::Belt, speed: 48, passable: true, vision: 0, ..BD },
    BuildingDef { key: "belt3", name: "Tapis roulant niveau 3", hp: 100, cost: &[(STEEL, 1), (GEAR, 1)], build: 1, tech: T_LOGISTICS3, power_use: 3, class: BClass::Belt, speed: 72, passable: true, vision: 0, ..BD },
    BuildingDef { key: "inserter", name: "Bras", hp: 80, power_use: 15, cost: &[(IRON_PLATE, 2), (COPPER_PLATE, 1)], build: 1, class: BClass::Inserter, passable: true, vision: 0, ..BD },
    BuildingDef { key: "furnace", name: "Fonderie", size: (2, 2), hp: 800, power_use: 90, cost: &[(IRON_PLATE, 8), (COPPER_PLATE, 2)], build: 3, class: BClass::Crafter, crafter: Crafter::Furnace, ..BD },
    BuildingDef { key: "assembler1", name: "Assembleur", size: (2, 2), hp: 800, power_use: 75, cost: &[(IRON_PLATE, 10), (COPPER_PLATE, 6)], build: 4, class: BClass::Crafter, speed: 75, ..BD },
    BuildingDef { key: "assembler2", name: "Assembleur niveau 2", size: (2, 2), hp: 1200, power_use: 150, cost: &[(STEEL, 6), (GEAR, 5), (CIRCUIT, 3)], build: 6, tech: 8, class: BClass::Crafter, speed: 125, ..BD },
    BuildingDef { key: "assembler3", name: "Assembleur niveau 3", size: (2, 2), hp: 1600, power_use: 250, cost: &[(STEEL, 8), (PROCESSOR, 3), (COMPOSITE, 2)], build: 8, tech: T_LOGISTICS3, class: BClass::Crafter, speed: 200, ..BD },
    BuildingDef { key: "refinery", name: "Raffinerie", size: (2, 2), hp: 1200, power_use: 200, cost: &[(STEEL, 8), (GEAR, 5), (CIRCUIT, 4)], build: 8, tech: 5, class: BClass::Crafter, crafter: Crafter::Refinery, ..BD },
    BuildingDef { key: "chemical", name: "Usine chimique", size: (2, 2), hp: 1200, power_use: 200, cost: &[(STEEL, 8), (GEAR, 6), (CIRCUIT, 5)], build: 8, tech: 9, class: BClass::Crafter, crafter: Crafter::Chemical, ..BD },
    BuildingDef { key: "lab", name: "Laboratoire", size: (2, 2), hp: 800, power_use: 60, cost: &[(IRON_PLATE, 10), (COPPER_PLATE, 10)], build: 4, class: BClass::Lab, ..BD },
    BuildingDef { key: "depot", name: "Dépôt", size: (2, 2), hp: 1000, cost: &[(IRON_PLATE, 8)], build: 2, class: BClass::Depot, ..BD },
    BuildingDef { key: "generator", name: "Générateur", size: (2, 2), hp: 1000, power_prod: 400, cost: &[(IRON_PLATE, 10), (COPPER_PLATE, 8)], build: 4, class: BClass::Power, supply: 8, connect: 20, ..BD },
    BuildingDef { key: "pylon", name: "Relais", hp: 300, cost: &[(IRON_PLATE, 2), (COPPER_PLATE, 2)], build: 1, class: BClass::Pylon, supply: 7, connect: 22, vision: 0, ..BD },
    // centrale d'appoint : grand réservoir, ne produit que ce qui manque à sa zone (voir power_tick, `peaker`)
    BuildingDef { key: "hydro_plant", name: "Centrale d'appoint", size: (2, 2), hp: 2400, power_prod: 2500, cost: &[(STEEL, 10), (GEAR, 8), (CIRCUIT, 5)], build: 10, tech: 5, class: BClass::Power, supply: 10, connect: 22, ..BD },
    BuildingDef { key: "land_factory", name: "Usine terrestre", size: (3, 3), hp: 4000, power_use: 150, cost: &[(IRON_PLATE, 30), (GEAR, 10), (COPPER_PLATE, 10)], build: 15, tech: 2, class: BClass::Factory, factory: FactoryKind::Land, vision: 12, ..BD },
    BuildingDef { key: "air_factory", name: "Usine aérienne", size: (3, 3), hp: 4000, power_use: 500, cost: &[(STEEL, 20), (CIRCUIT, 15), (GEAR, 10)], build: 20, tech: 4, class: BClass::Factory, factory: FactoryKind::Air, vision: 12, ..BD },
    BuildingDef { key: "naval_factory", name: "Usine navale", size: (3, 3), hp: 5000, power_use: 500, cost: &[(STEEL, 30), (CIRCUIT, 15), (ENGINE, 5)], build: 20, tech: 11, class: BClass::Factory, factory: FactoryKind::Naval, water: true, vision: 14, ..BD },
    BuildingDef { key: "gantry", name: "Usine géante", size: (9, 9), hp: 15000, power_use: 1500, cost: &[(STEEL, 100), (PROCESSOR, 40), (COMPOSITE, 40)], build: 60, tech: 36, class: BClass::Factory, factory: FactoryKind::Exp, vision: 14, ..BD },
    BuildingDef { key: "radar", name: "Radar", size: (2, 2), hp: 600, power_use: 100, cost: &[(IRON_PLATE, 10), (CIRCUIT, 5)], build: 4, tech: 3, class: BClass::Radar, radar: 70, vision: 10, ..BD },
    BuildingDef { key: "wall", name: "Mur", hp: 1500, cost: &[(IRON_PLATE, 3)], build: 1, tech: 3, class: BClass::Wall, vision: 0, ..BD },
    BuildingDef { key: "light_turret", name: "Tourelle", size: (2, 2), hp: 3500, cost: &[(IRON_PLATE, 12), (GEAR, 4), (CIRCUIT, 2)], build: 5, tech: 3, class: BClass::Turret, weapon: 33, vision: 24, ..BD },
    BuildingDef { key: "aa_turret", name: "Tourelle antiaérienne", size: (2, 2), hp: 2000, cost: &[(STEEL, 8), (CIRCUIT, 4)], build: 6, tech: 7, class: BClass::Turret, weapon: 34, vision: 34, ..BD },
    BuildingDef { key: "heavy_turret", name: "Tourelle niveau 2", size: (2, 2), hp: 8000, cost: &[(STEEL, 20), (AMMO, 10), (CIRCUIT, 5)], build: 10, tech: 14, class: BClass::Turret, weapon: 35, vision: 30, ..BD },
    BuildingDef { key: "fixed_artillery", name: "Artillerie fixe", size: (2, 2), hp: 4000, power_use: 100, cost: &[(STEEL, 40), (AMMO, 20), (PROCESSOR, 10)], build: 20, tech: 23, class: BClass::Turret, weapon: 36, vision: 20, ..BD },
    BuildingDef { key: "shield_gen", name: "Générateur de bouclier", size: (2, 2), hp: 1500, power_use: 400, cost: &[(STEEL, 15), (PROCESSOR, 8)], build: 10, tech: 15, class: BClass::Shield, shield_r: 14, shield_hp: 8000, ..BD },
    BuildingDef { key: "transfer", name: "Anneaux de transport", size: (2, 2), hp: 2000, power_use: 300, cost: &[(STEEL, 20), (PROCESSOR, 10)], build: 15, tech: 19, class: BClass::Transfer, passable: true, ..BD },
    BuildingDef { key: "gate", name: "Porte de transit", size: (3, 3), hp: 6000, power_use: 200, cost: &[(STEEL, 40), (PROCESSOR, 20), (REFINED_CRYSTAL, 20)], build: 30, tech: 27, class: BClass::Gate, passable: true, ..BD },
    BuildingDef { key: "area_shield", name: "Bouclier de zone", size: (2, 2), hp: 4000, power_use: 2000, cost: &[(COMPOSITE, 40), (PROCESSOR, 30), (REFINED_CRYSTAL, 20)], build: 40, tech: 28, class: BClass::Shield, shield_r: 30, shield_hp: 30000, ..BD },
    BuildingDef { key: "crystal_reactor", name: "Réacteur à cristal", size: (3, 3), hp: 5000, power_prod: 12000, cost: &[(COMPOSITE, 30), (PROCESSOR, 20), (REFINED_CRYSTAL, 30)], build: 40, tech: 30, class: BClass::Power, supply: 14, connect: 30, ..BD },
    BuildingDef { key: "missile_silo", name: "Silo de missile stratégique", size: (2, 2), hp: 4000, power_use: 500, cost: &[(STEEL, 40), (PROCESSOR, 20), (COMPOSITE, 20)], build: 40, tech: 29, class: BClass::Silo, ..BD },
    BuildingDef { key: "antimissile", name: "Défense antimissile", size: (2, 2), hp: 2500, power_use: 200, cost: &[(STEEL, 20), (PROCESSOR, 15)], build: 20, tech: 29, class: BClass::AntiMissile, ..BD },
    BuildingDef { key: "beacon", name: "Balise d'hyperespace", size: (2, 2), hp: 1500, power_use: 100, cost: &[(STEEL, 10), (PROCESSOR, 10), (ENERGY_CELL, 5)], build: 10, tech: 41, class: BClass::Beacon, ..BD },
    BuildingDef { key: "orbital", name: "Canon orbital", size: (3, 3), hp: 12000, power_use: 3000, cost: &[(STEEL, 100), (ENERGY_CELL, 40), (COMPOSITE, 50)], build: 90, tech: 42, class: BClass::Orbital, ..BD },
    // logistique et entraide (voir logistics.rs)
    BuildingDef { key: "warehouse", name: "Entrepôt d'équipe", size: (2, 2), hp: 1500, cost: &[(IRON_PLATE, 30), (COPPER_PLATE, 10)], build: 6, class: BClass::Warehouse, ..BD },
    BuildingDef { key: "rail", name: "Rail", size: (1, 1), hp: 150, cost: &[(IRON_PLATE, 3)], build: 1, tech: 1, class: BClass::Rail, passable: true, ..BD },
    BuildingDef { key: "station", name: "Gare", size: (2, 2), hp: 2500, cost: &[(IRON_PLATE, 40), (GEAR, 10), (CIRCUIT, 5)], build: 10, tech: 1, class: BClass::Station, ..BD },
    BuildingDef { key: "cargo_pad", name: "Héliport de fret", size: (2, 2), hp: 1500, cost: &[(STEEL, 15), (CIRCUIT, 10)], build: 10, tech: 4, class: BClass::CargoPad, ..BD },
    // tapis de contrôle (entrée par l'arrière ; sorties : avant, gauche, droite)
    BuildingDef { key: "splitter", name: "Répartiteur", size: (1, 1), hp: 120, cost: &[(IRON_PLATE, 6), (GEAR, 4), (CIRCUIT, 2)], build: 2, tech: 1, class: BClass::Router, passable: true, ..BD },
    BuildingDef { key: "sorter", name: "Trieur", size: (1, 1), hp: 120, cost: &[(IRON_PLATE, 6), (GEAR, 4), (CIRCUIT, 4)], build: 2, tech: 8, class: BClass::Router, passable: true, ..BD },
    BuildingDef { key: "overflow", name: "Débordement", size: (1, 1), hp: 120, cost: &[(IRON_PLATE, 6), (GEAR, 4), (CIRCUIT, 2)], build: 2, tech: 8, class: BClass::Router, passable: true, ..BD },
    BuildingDef { key: "gift_portal", name: "Portail de don", size: (2, 2), hp: 2000, cost: &[(IRON_PLATE, 40), (COPPER_PLATE, 20), (CIRCUIT, 10)], build: 8, class: BClass::Portal, passable: true, ..BD },
    BuildingDef { key: "roboport", name: "Base de robots logistiques", size: (2, 2), hp: 3000, power_use: 800, cost: &[(STEEL, 40), (PROCESSOR, 10), (COMPOSITE, 10)], build: 20, tech: 31, class: BClass::Roboport, ..BD },    // bras long : prend et pose à 2 cases, par-dessus la case intermédiaire (un tapis, par exemple)
    BuildingDef { key: "long_inserter", name: "Bras long", hp: 100, power_use: 20, cost: &[(IRON_PLATE, 3), (GEAR, 1), (COPPER_PLATE, 2)], build: 1, tech: 1, class: BClass::Inserter, passable: true, vision: 0, reach: 2, ..BD },
    // tapis surmonté d'un portique : il se pose sur un tapis (qu'il remplace) et met le surplus en réserve
    BuildingDef { key: "collector", name: "Collecteur de surplus", hp: 150, cost: &[(IRON_PLATE, 8), (GEAR, 4), (CIRCUIT, 2)], build: 3, tech: T_AUTOMATION, power_use: 3, class: BClass::Belt, speed: 72, passable: true, vision: 0, collect: true, ..BD }, // vitesse express : ne ralentit aucune file
    // générateur principal : posé au départ (et reconstructible), grande zone ; brûle de l'hydrocarbure
    BuildingDef { key: "main_generator", name: "Générateur principal", size: (3, 3), hp: 3000, power_prod: 1500, cost: &[(STEEL, 40), (GEAR, 20), (CIRCUIT, 20)], build: 30, tech: 0, class: BClass::Power, supply: 18, connect: 30, ..BD },
    // nid de la faune : posé par la carte ou par une expansion, jamais par un joueur (voir can_place)
    BuildingDef { key: "nest", name: "Nid de mordeurs", size: (3, 3), hp: 3000, class: BClass::Nest, weapon: 58, vision: 0, ..BD },
    // centrale géothermique : brûle le gaz des geysers, sans combustible : celui du geyser qu'elle couvre, et celui que
    // les tuyaux lui portent depuis les extracteurs posés sur un geyser (voir gaz.rs) ; `power_prod` : sa puissance
    // maximale (le gaz d'un geyser pur à son plus fort)
    BuildingDef { key: "geothermal", name: "Centrale géothermique", size: (3, 3), hp: 2500, power_prod: 4800, cost: &[(STEEL, 15), (GEAR, 10), (CIRCUIT, 8)], build: 12, tech: 5, class: BClass::Power, supply: 10, connect: 22, ..BD },
    // réplicateurs : ruche (un nid de la faune, insensible comme ses réplicateurs)
    BuildingDef { key: "replicator_hive", name: "Ruche de réplicateurs", size: (3, 3), hp: 4000, class: BClass::Nest, vision: 0, ..BD },
    // ruine des Anciens : posée par la carte (faune active), indestructible ; son EPPZ se capture
    BuildingDef { key: "ancient_ruin", name: "Ruine des Anciens", size: (3, 3), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    // socle à EPPZ : demande un EPPZ capturé (Player::eppz), produit sans combustible
    BuildingDef { key: "eppz_socket", name: "Socle à EPPZ", size: (2, 2), hp: 3000, power_prod: 25000, cost: &[(STEEL, 20), (CIRCUIT, 10)], build: 15, class: BClass::Power, supply: 14, connect: 30, ..BD },
    // ----- Souche : organes, posés sur le terreau d'un réseau de racines, qui poussent seuls -----
    // la graine-mère pond aussi les organismes terrestres (comme une usine, voir ponte.rs) ; la couveuse ne se construit plus
    BuildingDef { key: "seed_heart", name: "Graine-mère", size: (3, 3), hp: 6000, build: 90, class: BClass::Factory, factory: FactoryKind::Land, supply: 2, connect: 8, vision: 14, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "root", name: "Racine", hp: 150, cost: &[(SEVE, 4)], build: 2, class: BClass::Pylon, supply: 3, connect: 5, passable: true, vision: 0, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "leaves", name: "Frondaison", size: (2, 2), hp: 300, cost: &[(SEVE, 40), (SELS, 10)], build: 8, class: BClass::Organ, vision: 6, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "taproot", name: "Racine saline", size: (2, 2), hp: 600, cost: &[(SEVE, 60)], build: 10, class: BClass::Organ, deposit: 255, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "bulb", name: "Bulbe", size: (2, 2), hp: 800, cost: &[(SEVE, 50), (SELS, 20)], build: 8, class: BClass::Organ, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "brood", name: "Couveuse", size: (3, 3), hp: 3000, cost: &[(SEVE, 150), (SELS, 50)], build: 20, class: BClass::Factory, factory: FactoryKind::Land, vision: 12, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "matrix", name: "Matrice", size: (2, 2), hp: 600, cost: &[(SEVE, 100), (SELS, 40)], build: 12, class: BClass::Lab, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "thorn", name: "Épine", size: (2, 2), hp: 1400, cost: &[(SEVE, 80), (SELS, 30)], build: 8, class: BClass::Turret, weapon: 67, vision: 24, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "bloom", name: "Floraison", size: (2, 2), hp: 300, cost: &[(SEVE, 40), (SELS, 20)], build: 6, class: BClass::Radar, radar: 55, vision: 14, race: RACE_SOUCHE, ..BD },
    // ----- Transhumants : modules déployés des chenillards ; ils ne se construisent pas (voir transhumants.rs) -----
    BuildingDef { key: "t_drill", name: "Foreuse nomade", size: (2, 2), hp: 600, power_use: 90, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 9), (GEAR, 9)], build: 10, class: BClass::Extractor, deposit: 255, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_furnace", name: "Fonderie nomade", size: (2, 2), hp: 500, power_use: 90, cost: &[(IRON_PLATE, 18), (COPPER_PLATE, 6), (GEAR, 6)], build: 8, class: BClass::Crafter, crafter: Crafter::Furnace, race: RACE_TRANSH, raw_mult: RAW_MULT_TRANSH, ..BD },
    BuildingDef { key: "t_assembler", name: "Assembleur nomade", size: (2, 2), hp: 600, power_use: 100, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 12), (GEAR, 9)], build: 10, class: BClass::Crafter, race: RACE_TRANSH, craft_slow: SLOW_TRANSH, ..BD },
    BuildingDef { key: "t_refinery", name: "Raffinerie nomade", size: (2, 2), hp: 800, power_use: 200, cost: &[(STEEL, 15), (GEAR, 12), (CIRCUIT, 6)], build: 14, class: BClass::Crafter, crafter: Crafter::Refinery, race: RACE_TRANSH, raw_mult: RAW_MULT_TRANSH, ..BD },
    BuildingDef { key: "t_generator", name: "Générateur nomade", size: (2, 2), hp: 900, power_prod: 600, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 15), (GEAR, 9)], build: 10, class: BClass::Power, supply: 9, connect: 22, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_hold", name: "Soute", size: (2, 2), hp: 1200, cost: &[(IRON_PLATE, 24), (GEAR, 6)], build: 8, class: BClass::Depot, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_lab", name: "Laboratoire nomade", size: (2, 2), hp: 600, power_use: 60, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 21), (GEAR, 6)], build: 10, class: BClass::Lab, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_workshop", name: "Atelier", size: (3, 3), hp: 5000, power_use: 400, cost: &[(IRON_PLATE, 60), (GEAR, 24), (COPPER_PLATE, 18)], build: 24, class: BClass::Factory, factory: FactoryKind::Land, vision: 12, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_bastion", name: "Bastion", size: (2, 2), hp: 4000, cost: &[(STEEL, 36), (AMMO, 15), (CIRCUIT, 9)], build: 16, class: BClass::Turret, weapon: 74, vision: 30, race: RACE_TRANSH, ..BD },
    BuildingDef { key: "t_pole", name: "Poteau nomade", hp: 200, cost: &[], build: 1, class: BClass::Pylon, supply: 6, connect: 13, vision: 0, race: RACE_TRANSH, ..BD },
    // relais logistique (Industriels) : sans énergie ; zone de RELAY_RANGE cases, reliés à RELAY_LINK cases
    BuildingDef { key: "logistic_relay", name: "Relais logistique", size: (2, 2), hp: 1200, cost: &[(IRON_PLATE, 20), (GEAR, 10), (CIRCUIT, 10)], build: 8, tech: T_AUTOMATION, class: BClass::Relay, vision: 10, ..BD },
    // ----- Souche, suite : mur vivant, gros nœud de racines, passage souterrain, digesteur d'épaves, mortier, organe d'eau, métamorphose -----
    BuildingDef { key: "bramble", name: "Ronce", hp: 1200, cost: &[(SEVE, 12)], build: 2, tech: T_S_BRAMBLES, class: BClass::Wall, vision: 0, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "rhizome", name: "Rhizome", size: (2, 2), hp: 1500, cost: &[(SEVE, 80), (SELS, 30)], build: 10, tech: T_S_BRAMBLES, class: BClass::Pylon, supply: 7, connect: 5, vision: 8, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "burrow", name: "Terrier", size: (2, 2), hp: 1200, cost: &[(SEVE, 100), (SELS, 40)], build: 12, tech: T_S_ROOTWAYS, class: BClass::Gate, passable: true, vision: 10, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "maw", name: "Panse", size: (2, 2), hp: 1200, cost: &[(SEVE, 90), (SELS, 20)], build: 12, class: BClass::Organ, vision: 12, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "sporangium", name: "Sporange", size: (2, 2), hp: 1600, cost: &[(SEVE, 220), (SELS, 110)], build: 18, tech: T_S_SPORANGIA, class: BClass::Turret, weapon: 82, vision: 20, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "spawnery", name: "Frayère", size: (3, 3), hp: 3500, cost: &[(SEVE, 220), (SELS, 90)], build: 22, tech: T_S_TIDES, class: BClass::Factory, factory: FactoryKind::Naval, water: true, vision: 14, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "cocoon", name: "Cocon", size: (4, 4), hp: 9000, cost: &[(SEVE, 1680), (SELS, 770)], build: 120, tech: T_S_BEHEMOTH, class: BClass::Organ, vision: 12, race: RACE_SOUCHE, ..BD },
    // Transhumants : générateur de l'Arche, posé par l'Arche ancrée (voir ancrage.rs ; 1 200 kW avec l'amélioration « groupe électrogène »)
    BuildingDef { key: "ark_dock", name: "Arche déployée", size: (4, 4), hp: 2500, power_prod: 1200, cost: &[], build: 1, class: BClass::Depot, supply: 8, connect: 20, race: RACE_TRANSH, ..BD },
    // Souche, eau (voir eau.rs) : forage creusé par un semeur, puits (sur un forage, ou au bord de l'eau)
    BuildingDef { key: "borehole", name: "Forage", size: (2, 2), hp: 400, cost: &[], build: crate::eau::BOREHOLE_BUILD, class: BClass::Organ, passable: true, vision: 4, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "well", name: "Puits", size: (2, 2), hp: 900, cost: &[(SEVE, 80), (SELS, 20)], build: 15, class: BClass::Organ, vision: 6, race: RACE_SOUCHE, ..BD },
    // Souche, profondeur : ganglion (sève en ADN), glande à fiel (défense lourde, arme du crachat du léviathan),
    // dôme de membrane (bouclier vivant, qui ne tient que dans un réseau)
    BuildingDef { key: "ganglion", name: "Ganglion", size: (2, 2), hp: 700, cost: &[(SEVE, 120), (SELS, 40)], build: 12, tech: T_S_GANGLIA, class: BClass::Organ, vision: 6, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "bile_gland", name: "Glande à fiel", size: (2, 2), hp: 3600, cost: &[(SEVE, 200), (SELS, 90)], build: 18, tech: T_S_BILE_GLANDS, class: BClass::Turret, weapon: 81, vision: 28, race: RACE_SOUCHE, ..BD },
    BuildingDef { key: "membrane_dome", name: "Dôme de membrane", size: (2, 2), hp: 1800, cost: &[(SEVE, 320), (SELS, 140), (EAU, 80)], build: 24, tech: T_S_VEILS, class: BClass::Shield, shield_r: 12, shield_hp: 7000, vision: 10, race: RACE_SOUCHE, ..BD },
    // Souche, biomes (voir biomes.rs) : terraformeur, qui change en prairie le désert et les terres volcaniques de son rayon
    BuildingDef { key: "terraformer", name: "Terraformeur", size: (2, 2), hp: 900, cost: &[(SEVE, 120), (SELS, 40)], build: 12, class: BClass::Organ, vision: 10, race: RACE_SOUCHE, ..BD },
    // ----- Industriels : défenses des paliers 2 à 5 (tourelles lance-flammes, à ions, laser ; station de réparation ;
    // mur blindé) -----
    BuildingDef { key: "flame_turret", name: "Tourelle lance-flammes", size: (2, 2), hp: 2400, cost: &[(STEEL, 10), (FUEL, 6), (GEAR, 4), (CIRCUIT, 3)], build: 7, tech: T_FLAMERS, class: BClass::Turret, weapon: W_FLAME_TURRET as i16, vision: 16, ..BD },
    BuildingDef { key: "ion_turret", name: "Tourelle à ions", size: (2, 2), hp: 2500, power_use: 150, cost: &[(STEEL, 14), (PROCESSOR, 5), (CIRCUIT, 6)], build: 12, tech: T_IONS, class: BClass::Turret, weapon: W_ION_TURRET as i16, vision: 28, ..BD },
    BuildingDef { key: "laser_turret", name: "Tourelle laser", size: (2, 2), hp: 7000, power_use: 600, cost: &[(STEEL, 30), (COMPOSITE, 12), (PROCESSOR, 10), (REFINED_CRYSTAL, 8)], build: 24, tech: T_LASER_TURRET, class: BClass::Turret, weapon: W_LASER_TURRET as i16, vision: 38, ..BD },
    BuildingDef { key: "repair_station", name: "Station de réparation", size: (2, 2), hp: 1800, power_use: 200, cost: &[(STEEL, 12), (GEAR, 6), (CIRCUIT, 8)], build: 10, tech: T_ENGINEER3, class: BClass::Repair, vision: 12, ..BD },
    BuildingDef { key: "armored_wall", name: "Mur niveau 2", hp: 5000, cost: &[(STEEL, 4)], build: 3, tech: T_HEAVY_TURRET, class: BClass::Wall, vision: 0, ..BD },
    // ----- Industriels : portails (murs que l'équipe franchit, voir buildings/murs.rs) et troisième niveau des murs -----
    BuildingDef { key: "wall_gate", name: "Portail", hp: 1500, cost: &[(IRON_PLATE, 6), (GEAR, 2)], build: 2, tech: 3, class: BClass::Wall, vision: 0, ..BD },
    BuildingDef { key: "armored_gate", name: "Portail niveau 2", hp: 5000, cost: &[(STEEL, 6), (GEAR, 2)], build: 4, tech: T_HEAVY_TURRET, class: BClass::Wall, vision: 0, ..BD },
    BuildingDef { key: "reactive_wall", name: "Mur niveau 3", hp: 7000, cost: &[(STEEL, 6), (AMMO, 2)], build: 5, tech: T_FIXED_ARTILLERY, class: BClass::Wall, vision: 0, ..BD },
    BuildingDef { key: "reactive_gate", name: "Portail niveau 3", hp: 7000, cost: &[(STEEL, 8), (AMMO, 2), (GEAR, 2)], build: 6, tech: T_FIXED_ARTILLERY, class: BClass::Wall, vision: 0, ..BD },
    // ----- Industriels : missiles tactiques et leur parade (voir missiles.rs) -----
    BuildingDef { key: "tac_launcher", name: "Lanceur de missiles tactiques", size: (2, 2), hp: 3500, power_use: 150, cost: &[(STEEL, 30), (PROCESSOR, 12), (COMPOSITE, 10)], build: 25, tech: T_TACTICAL_MISSILES, class: BClass::TacLauncher, weapon: W_TAC_MISSILE as i16, vision: 20, ..BD },
    BuildingDef { key: "tac_defense", name: "Défense antimissile tactique", hp: 1200, power_use: 50, cost: &[(STEEL, 6), (CIRCUIT, 4)], build: 5, tech: T_HEAVY_TURRET, class: BClass::TacDefense, vision: 14, ..BD },
    // ----- Transhumants : balise sismique, plantée par le pisteur (voir guerilla.rs). Gratuite, enfouie, sans
    // électricité ; vraie détection de BEACON_DETECT cases ; hors du réseau de transfert -----
    BuildingDef { key: "t_beacon", name: "Balise sismique", hp: 200, cost: &[], build: 1, tech: T_T_BEACONS, class: BClass::Radar, vision: 0, passable: true, race: RACE_TRANSH, ..BD },
    // ----- Industriels : tuyau de gaz (15 décembre 2026, voir gaz.rs). Les unités le franchissent, comme un tapis -----
    BuildingDef { key: "gas_pipe", name: "Tuyau de gaz", hp: 200, cost: &[(IRON_PLATE, 2)], build: 1, tech: 5, class: BClass::Pipe, vision: 0, passable: true, ..BD },
    // Souche : Sylve errante enracinée, graine-mère provisoire (pôle du réseau, pond par portées) ; elle ne se pose pas,
    // la Sylve devient ce bâtiment en s'enracinant (voir sylve.rs)
    BuildingDef { key: "sylvan_root", name: "Sylve enracinée", size: (3, 3), hp: 24000, build: 1, class: BClass::Factory, factory: FactoryKind::Land, supply: 2, connect: 8, vision: 30, race: RACE_SOUCHE, ..BD },
    // Anciens : aire de pose de la Cité posée (son emprise au sol, jamais sélectionnée ; ses coups vont à la Cité, voir legataires.rs)
    BuildingDef { key: "cite_dock", name: "Aire de pose de la Cité", size: (6, 6), hp: 12000, build: 1, class: BClass::Factory, factory: FactoryKind::Air, vision: 30, race: RACE_LEGAT, ..BD },
    BuildingDef { key: "l_anneaux", name: "Anneaux", size: (2, 2), hp: 1500, build: 1, tech: T_L_ANNEAUX, class: BClass::Transfer, passable: true, vision: 10, race: RACE_LEGAT, ..BD },
    // Anciens : forge à drones, posée par la Cité dans son lien (legataires/munitions.rs)
    BuildingDef { key: "l_forge", name: "Forge à drones", size: (2, 2), hp: 2000, build: 1, tech: T_L_AIGUILLES, vision: 10, race: RACE_LEGAT, ..BD },    // artefacts : grands vestiges posés par la carte quand un joueur des Anciens est dans la partie, indestructibles,
    // à la faune ; seuls les Anciens les étudient (legataires/artefacts.rs)
    BuildingDef { key: "art_porte", name: "Anneau de pierre à runes", size: (6, 4), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_ruche", name: "Épave de vaisseau organique", size: (12, 7), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_pyramide", name: "Pyramide d'atterrissage", size: (8, 8), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_station", name: "Station sphérique écrasée", size: (8, 8), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_croiseur", name: "Épave de croiseur en flèche", size: (12, 5), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_marcheur", name: "Marcheur géant renversé", size: (10, 4), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_chasseur", name: "Chasseur écrasé", size: (5, 5), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_robot", name: "Carcasse de robot chromé", size: (10, 4), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_ver", name: "Squelette de ver géant", size: (12, 5), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_epave", name: "Coque biomécanique et son nid", size: (10, 8), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_tuyau", name: "Cube flottant sur sa colonne", size: (4, 4), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    // un par film des deux premières trilogies de la saga spatiale (21 décembre 2026, demandés par l'utilisateur)
    BuildingDef { key: "art_bolide", name: "Bolide de course à deux réacteurs", size: (10, 5), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_canonniere", name: "Canonnière de débarquement abattue", size: (9, 7), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_araignee", name: "Droïde araignée de siège", size: (7, 7), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_chenillard", name: "Forteresse à chenilles des sables", size: (12, 7), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_croix", name: "Chasseur à ailes en croix enlisé", size: (8, 8), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    BuildingDef { key: "art_barge", name: "Barge à voiles et fosse dentée", size: (12, 8), hp: 1_000_000, class: BClass::Ruin, vision: 0, ..BD },
    // Anciens : relai des collecteurs, posé sur la carte par un collecteur (legataires/relai.rs)
    BuildingDef { key: "l_relai", name: "Relai", size: (2, 2), hp: 1500, cost: &[(MASSE, 60), (ENERGIE, 120)], build: 20, vision: 12, race: RACE_LEGAT, ..BD },
    // Anciens : tourelle de garde, posée par un collecteur (legataires/garde.rs), et avant-poste, fondé par le vaisseau
    // de colonisation (legataires/avant_postes.rs), qui fabrique des collecteurs avec son Hangar à collecteurs
    BuildingDef { key: "l_garde", name: "Tourelle de garde", size: (2, 2), hp: 2000, cost: &[(MASSE, 80), (ENERGIE, 160)], build: 20, tech: T_L_GARDES, class: BClass::Turret, weapon: 182, vision: 20, shield_r: 3, shield_hp: 800, race: RACE_LEGAT, ..BD },
    BuildingDef { key: "l_avant_poste", name: "Avant-poste", size: (4, 4), hp: 5000, build: 60, tech: T_L_AVANT_POSTES, class: BClass::Factory, factory: FactoryKind::Air, vision: 24, radar: 50, race: RACE_LEGAT, ..BD },
    // Industriels : tourelle antiaérienne niveau 2 (24 décembre 2026), amélioration sur place de la tourelle
    // antiaérienne (KIND_UPGRADES) ou construite directement : plus de portée et de dégâts (arme W_AA_TURRET2)
    BuildingDef { key: "aa_turret2", name: "Tourelle antiaérienne niveau 2", size: (2, 2), hp: 4000, cost: &[(STEEL, 18), (CIRCUIT, 8), (AMMO, 6)], build: 9, tech: T_HEAVY_TURRET, class: BClass::Turret, weapon: W_AA_TURRET2 as i16, vision: 42, ..BD },
];

/// Rayon d'action d'une base de robots (cases) et nombre de robots par base.
pub const ROBOPORT_RANGE: i32 = 25;
pub const ROBOTS_PER_PORT: usize = 8;

/// Véhicules de transport : 0 = train (rails, grande capacité), 1 = drone de fret (vol direct, rapide).
pub struct CarrierDef {
    pub capacity: u16,
    /// vitesse en sous-unités par tick
    pub speed: i32,
    /// durée d'un arrêt (chargement / déchargement), en ticks
    pub dock: u16,
    /// tampon d'une gare (objets à envoyer, objets reçus : chacun, toutes ressources ensemble) ; héliport :
    /// plafond de chaque ressource, de chaque côté (un stock par ressource, voir logistics::room_for)
    pub buffer: u16,
    pub cost: &'static [(u8, u16)],
    /// véhicules au plus par gare / héliport de départ
    pub max_per_station: usize,
}
pub const CARRIERS: [CarrierDef; 3] = [
    CarrierDef { capacity: 400, speed: 8 * 256 / 20, dock: 60, buffer: 1600, cost: &[(IRON_PLATE, 40), (GEAR, 20), (STEEL, 10)], max_per_station: 4 },
    CarrierDef { capacity: 25, speed: 24 * 256 / 20, dock: 20, buffer: 200, cost: &[(STEEL, 6), (CIRCUIT, 8)], max_per_station: 6 },
    // robot logistique (fourni avec sa base)
    CarrierDef { capacity: 5, speed: 14 * 256 / 20, dock: 6, buffer: 0, cost: &[], max_per_station: ROBOTS_PER_PORT },
];

/// Missile stratégique : composants livrés au silo par des bras.
pub const MISSILE_COST: &[(u8, u16)] = &[(COMPOSITE, 20), (PROCESSOR, 20), (REFINED_CRYSTAL, 10)];
pub const INTERCEPTOR_COST: &[(u8, u16)] = &[(PROCESSOR, 5), (COMPOSITE, 5)];
/// Missile tactique : composants livrés au lanceur (drones de son dépôt, bras, tapis, robots), fabriqué en
/// `TAC_MISSILE_TIME` ticks à pleine énergie ; le lanceur en garde `TAC_MISSILE_STOCK` au plus.
pub const TAC_MISSILE_COST: &[(u8, u16)] = &[(STEEL, 3), (AMMO, 4), (PROCESSOR, 2)];
pub const TAC_MISSILE_TIME: u32 = 300;
pub const TAC_MISSILE_STOCK: u16 = 4;
/// Drones du lanceur qui vont chercher les composants dans les dépôts proches (`FACTORY_SUPPLY` cases).
pub const TAC_LAUNCHER_DRONES: u8 = 2;
/// Défense antimissile tactique : rayon (cases) où elle abat un missile tactique ennemi, et recharge (ticks) entre
/// deux interceptions.
pub const TAC_DEFENSE_RANGE: i32 = 12;
pub const TAC_DEFENSE_COOLDOWN: u16 = 40;

// ---------- Unités ----------
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Layer {
    Land = 0,
    Hover = 1,
    Naval = 2,
    Sub = 3,
    Air = 4,
}

pub struct UnitDef {
    pub key: &'static str,
    pub name: &'static str,
    pub layer: Layer,
    pub hp: i32,
    pub speed: i32, // dixièmes de case par seconde
    pub radius: i32, // 1/256 de case
    pub weapons: &'static [u8],
    pub vision: i32,
    pub radar: i32,
    pub cost: &'static [(u8, u16)],
    pub build: u16, // secondes
    pub tech: u8,
    pub factory: FactoryKind,
    pub build_power: i32,
    pub carry: u8,
    /// constructeur : drones de ravitaillement, rayon de ravitaillement (cases), soute (objets)
    pub drones: u8,
    pub supply: i32,
    pub hold: u16,
    pub shield_r: i32,
    pub shield_hp: i32,
    pub tier: u8,
    pub altitude: i32, // en 1/256 de case, pour le rendu
    /// race qui la produit (voir RACES)
    pub race: u8,
    /// unité de commandement : unique, sa destruction élimine le joueur
    pub commander: bool,
    /// organisme vivant (Souche) : famille d'armure « vivant » (voir combat::family_mult)
    pub bio: bool,
    /// chenillard des Transhumants : bâtiment qu'il devient une fois déployé (NO_KIND : aucun)
    pub deploys: u16,
    /// organisme de la Souche : taille de la portée pondue par la graine-mère pour une entrée de file
    /// (0 : unité fabriquée une par une ; voir ponte.rs)
    pub litter: u8,
    /// grosse unité à pattes : elle enjambe les unités au sol nettement plus petites (rayon d'au plus la moitié du sien),
    /// qui passent aussi sous elle ; ni l'une ni l'autre n'est poussée (voir units::strides_over)
    pub strides: bool,
}

const UD: UnitDef = UnitDef {
    key: "",
    name: "",
    layer: Layer::Land,
    hp: 100,
    speed: 30,
    radius: 128,
    weapons: &[],
    vision: 20,
    radar: 0,
    cost: &[],
    build: 5,
    tech: 0,
    factory: FactoryKind::Land,
    build_power: 0,
    carry: 0,
    drones: 0,
    supply: 0,
    hold: 0,
    shield_r: 0,
    shield_hp: 0,
    tier: 1,
    altitude: 0,
    race: RACE_INDUS,
    commander: false,
    bio: false,
    deploys: NO_KIND,
    litter: 0,
    strides: false,
};
/// Pas de type (bâtiment ou unité).
pub const NO_KIND: u16 = u16::MAX;

/**
 * Puissance d'une unité selon son palier, en % de ses points de vie et des dégâts de ses armes (23 décembre 2026) :
 * monter d'un palier doit changer la partie, la variante d'un palier supérieur frappe plus fort et tient plus longtemps.
 * 10 % de plus par palier de recherche au-dessus du premier : palier 1 100 %, palier 2 110 %, palier 3 120 %, palier 4
 * 130 %, palier 5 140 %, palier 6 (les expérimentales) 150 %. Le palier est celui de la recherche qui débloque l'unité.
 * Seulement les unités de combat des Industriels : armées, avec un prix (ni le robot de commandement, ni la faune), ni
 * les autres races, ni les bâtiments.
 */
pub const fn tier_power_pct(d: &UnitDef) -> i32 {
    if d.race != RACE_INDUS || d.commander || d.weapons.is_empty() || d.cost.is_empty() {
        return 100;
    }
    match TECHS[d.tech as usize].tier {
        0 => 100,
        t => 90 + 10 * t as i32,
    }
}

/// `v` à la puissance `pct` (%), arrondi à l'entier le plus proche (une demie vers le haut).
pub const fn tier_scaled(v: i32, pct: i32) -> i32 {
    (v * pct + 50) / 100
}

/// Table des unités avec la puissance de leur palier appliquée aux points de vie (les valeurs écrites dans `UNITS` sont
/// celles du palier de base ; les dégâts sont multipliés au tir, voir combat::fire).
const fn tiered<const N: usize>(mut t: [UnitDef; N]) -> [UnitDef; N] {
    let mut i = 0;
    while i < N {
        let p = tier_power_pct(&t[i]);
        t[i].hp = tier_scaled(t[i].hp, p);
        i += 1;
    }
    t
}

pub const U_COMMANDER: u16 = 0;
pub const U_ENG1: u16 = 1;
pub const U_LINE_ROBOT: u16 = 4;
pub const U_LIGHT_TANK: u16 = 6;
pub const U_ARTILLERY: u16 = 7;
pub const U_SONDE: u16 = 9;
pub const U_ASSAULT_WALKER: u16 = 10;
pub const U_SIEGE_WALKER: u16 = 16;
pub const U_HEAVY_ARTY: u16 = 18;
pub const U_GLIDER: u16 = 21;
pub const U_TRANSPORT: u16 = 22;
pub const U_FRIGATE: u16 = 27;
pub const U_SUB: u16 = 28;
pub const U_SPIDER: u16 = 31;
pub const U_COLOSSUS: u16 = 32;
pub const U_FORTRESS: u16 = 33;
pub const U_MOTHERSHIP: u16 = 34;
pub const U_HYPER: u16 = 35;
pub const U_ROACH: u16 = 36;
pub const U_DRAGON: u16 = 37;
pub const U_STAR_CRUISER: u16 = 38;
pub const U_INTERCEPTOR: u16 = 20;
pub const U_GUARDIAN: u16 = 39;
pub const U_ROCKET_BATTERY: u16 = 40;
pub const U_COMMANDO: u16 = 41;
pub const U_JAMMER: u16 = 42;
pub const U_DEPLOY_TURRET: u16 = 43;
pub const U_STEALTH_BOMBER: u16 = 44;
pub const U_EW_PLANE: u16 = 45;
pub const U_HEAVY_TRANSPORT: u16 = 46;
pub const U_CARRIER: u16 = 47;
pub const U_RAILGUN_SHIP: u16 = 48;
/// Bêtes de la faune (voir nature.rs), de la plus petite à la plus grande.
pub const U_BEAST_S: u16 = 49;
pub const U_BEAST_M: u16 = 50;
pub const U_BEAST_L: u16 = 51;
pub const U_ROLL_DROID: u16 = 52;
/// Rayon (sous-unités) de la bulle du droïde roulant déployé : elle n'entoure que lui (son rayon : 110).
pub const ROLL_DROID_SHIELD: i32 = TILE * 3 / 4;
/// Droïde roulant des Transhumants (mêmes règles que U_ROLL_DROID, voir is_roll_droid).
pub const U_T_ROLL_DROID: u16 = 120;
pub const W_T_ROLL_DROID: u8 = 154;
pub const W_T_DROID_TWIN: u8 = 155;
pub const W_T_DROID_HEAVY: u8 = 156;
/// Droïde roulant, des Industriels ou des Transhumants : roule sans tirer, se déploie seul à l'arrêt, petite bulle.
#[inline]
pub fn is_roll_droid(kind: u16) -> bool {
    kind == U_ROLL_DROID || kind == U_T_ROLL_DROID
}
pub const U_REPLICATOR: u16 = 53;
pub const U_DISRUPTOR: u16 = 54;
pub const W_DISRUPTOR: u8 = 61;
// Souche
pub const U_QUEEN: u16 = 55;
pub const U_SOWER: u16 = 56;
pub const U_GNAWER: u16 = 57;
pub const U_SPITTER: u16 = 58;
pub const U_SHELL: u16 = 59;
pub const U_VINE: u16 = 60;
pub const U_MEMBRANE: u16 = 61;
// Transhumants
pub const U_ARK: u16 = 62;
pub const U_CH_DRILL: u16 = 63;
pub const U_CH_FURNACE: u16 = 64;
pub const U_CH_ASSEMBLER: u16 = 65;
pub const U_CH_REFINERY: u16 = 66;
pub const U_CH_GENERATOR: u16 = 67;
pub const U_CH_HOLD: u16 = 68;
pub const U_CH_LAB: u16 = 69;
pub const U_CH_WORKSHOP: u16 = 70;
pub const U_CH_BASTION: u16 = 71;
pub const U_TRACKER: u16 = 72;
pub const U_RIDER: u16 = 73;
pub const U_HARROW: u16 = 74;
pub const U_TOWED_GUN: u16 = 75;
pub const U_RAM: u16 = 76;
// œufs de la Souche (petit, moyen, gros : voir ponte.rs)
pub const U_EGG_S: u16 = 77;
pub const U_EGG_M: u16 = 78;
pub const U_EGG_L: u16 = 79;
/// chariot de convoi des Transhumants, attelé à une soute (voir transhumants::hitch)
pub const U_T_CART: u16 = 80;
// Souche, suite
pub const U_BURSTER: u16 = 81;
pub const U_DART: u16 = 82;
pub const U_BURROWER: u16 = 83;
pub const U_NURSE: u16 = 84;
pub const U_HORNET: u16 = 85;
pub const U_MORAY: u16 = 86;
pub const U_LEVIATHAN: u16 = 87;
pub const U_BEHEMOTH: u16 = 88;
/// tourelles déployées par l'Arche des Transhumants (voir ameliorations.rs)
pub const U_TUR_GUN: u16 = 89;
pub const U_TUR_AA: u16 = 90;
pub const U_TUR_MORTAR: u16 = 91;
/// remorque attelée à l'Arche (voir convoi.rs)
pub const U_ARK_CAR: u16 = 92;
/// robots des Transhumants (voir troupeau.rs)
pub const U_MASTIFF: u16 = 93;
pub const U_SHEPHERD: u16 = 94;
/// chariot bouclier des Transhumants (voir bouclier.rs)
pub const U_SHIELD_CART: u16 = 95;
/// Industriels : train blindé (voir trains.rs).
pub const U_ARMORED_LOCO: u16 = 105;
pub const U_FLAK_WAGON: u16 = 106;
pub const U_GUN_WAGON: u16 = 107;
/// Transhumants : mécano de l'atelier, qui ramène les épaves (voir mecano.rs).
pub const U_MECANO: u16 = 108;
/// bipèdes d'assaut des Transhumants (voir troupeau.rs)
pub const U_DROVER: u16 = 114;
pub const U_HERDER: u16 = 115;
pub const U_MINIGUN_ROBOT: u16 = 119;
pub const U_DUNE_WORM: u16 = 121;
pub const U_TRIPOD: u16 = 122;
pub const U_MASTODON: u16 = 126;
pub const U_HAULER: u16 = 127;
pub const U_EMP_MINE: u16 = 123;
pub const U_T_SHAPED_MINE: u16 = 124;
pub const U_T_MINE_CART: u16 = 125;
/// Rayon ardent du tripode (invasion.rs).
pub const W_TRIPOD: u8 = 157;
/// rayon (cases) de la bulle du brouilleur : les unités alliées dedans n'apparaissent pas au radar ennemi
pub const JAM_RADIUS: i32 = 12;
/// intercepteurs embarqués au plus par porte-avions
pub const CARRIER_WING: u16 = 6;

pub static UNITS: [UnitDef; 148] = tiered([
    UnitDef { key: "commander", name: "Robot de commandement", hp: 13000, speed: 34, radius: 180, weapons: &[0], vision: 26, factory: FactoryKind::None, build_power: 20, drones: 4, supply: 30, hold: 100, tier: 0, commander: true, ..UD },
    UnitDef { key: "eng1", name: "Drone ingénieur", layer: Layer::Hover, hp: 300, speed: 40, radius: 100, cost: &[(IRON_PLATE, 6), (GEAR, 2), (CIRCUIT, 2)], build: 6, tech: 2, build_power: 10, drones: 2, supply: 25, hold: 40, altitude: 160, ..UD },
    UnitDef { key: "eng3", name: "Drone ingénieur avancé", layer: Layer::Hover, hp: 700, speed: 45, radius: 110, cost: &[(STEEL, 5), (CIRCUIT, 4), (ENGINE, 2)], build: 10, tech: 10, build_power: 25, drones: 3, supply: 35, hold: 80, tier: 3, altitude: 170, ..UD },
    UnitDef { key: "eng5", name: "Drone ingénieur suprême", layer: Layer::Hover, hp: 1400, speed: 50, radius: 120, cost: &[(STEEL, 8), (PROCESSOR, 4), (ENGINE, 4)], build: 14, tech: T_LOGISTICS3, build_power: 50, drones: 4, supply: 45, hold: 160, tier: 5, altitude: 180, ..UD },
    UnitDef { key: "line_robot", name: "Robot de ligne", hp: 200, speed: 26, radius: 80, weapons: &[2], cost: &[(IRON_PLATE, 4), (GEAR, 1)], build: 3, tech: 2, ..UD },
    UnitDef { key: "moto", name: "Moto-glisseur", hp: 120, speed: 60, radius: 90, weapons: &[3], vision: 30, cost: &[(IRON_PLATE, 5), (GEAR, 2)], build: 3, tech: 2, altitude: 40, ..UD },
    UnitDef { key: "light_tank", name: "Char léger", hp: 550, speed: 30, radius: 130, weapons: &[4], cost: &[(STEEL, 3), (GEAR, 3)], build: 6, tech: 2, ..UD },
    UnitDef { key: "artillery", name: "Artillerie mobile", hp: 300, speed: 22, radius: 130, weapons: &[5], cost: &[(STEEL, 4), (GEAR, 3), (CIRCUIT, 3), (AMMO, 2)], build: 8, tech: 6, tier: 2, ..UD },
    UnitDef { key: "mobile_aa", name: "Défense antiaérienne mobile", hp: 350, speed: 28, radius: 130, weapons: &[6], cost: &[(STEEL, 3), (GEAR, 3), (CIRCUIT, 3), (AMMO, 2)], build: 7, tech: 6, tier: 2, ..UD },
    UnitDef { key: "sonde", name: "Sonde de détection", hp: 150, speed: 35, radius: 100, vision: 24, radar: 60, cost: &[(STEEL, 2), (CIRCUIT, 6)], build: 6, tech: 6, tier: 2, ..UD },
    UnitDef { key: "assault_walker", name: "Marcheur d'assaut", hp: 900, speed: 36, radius: 150, weapons: &[7], cost: &[(STEEL, 6), (ENGINE, 2), (AMMO, 4), (CIRCUIT, 3)], build: 10, tech: 12, tier: 3, ..UD },
    UnitDef { key: "hover_tank", name: "Char glisseur", layer: Layer::Hover, hp: 1800, speed: 32, radius: 170, weapons: &[8], cost: &[(STEEL, 8), (ENGINE, 3), (AMMO, 4), (FUEL, 4)], build: 14, tech: 12, tier: 3, altitude: 50, ..UD },
    UnitDef { key: "missile_launcher", name: "Lance-missiles mobile", hp: 400, speed: 25, radius: 140, weapons: &[9], cost: &[(STEEL, 6), (ENGINE, 2), (CIRCUIT, 6), (FUEL, 4)], build: 12, tech: 12, tier: 3, ..UD },
    UnitDef { key: "mobile_shield", name: "Générateur de bouclier mobile", hp: 400, speed: 28, radius: 140, cost: &[(STEEL, 6), (PROCESSOR, 4), (ENGINE, 2)], build: 14, tech: 15, shield_r: 5, shield_hp: 3000, tier: 4, ..UD },
    UnitDef { key: "ion_cannon", name: "Canon à ions mobile", hp: 700, speed: 28, radius: 150, weapons: &[10], cost: &[(STEEL, 8), (PROCESSOR, 4), (ENGINE, 3)], build: 15, tech: 16, tier: 4, ..UD },
    UnitDef { key: "drone_launcher", name: "Lanceur de drones guidés", hp: 800, speed: 26, radius: 150, weapons: &[11], cost: &[(STEEL, 8), (PROCESSOR, 5), (AMMO, 6)], build: 16, tech: 17, tier: 4, ..UD },
    UnitDef { key: "siege_walker", name: "Marcheur de siège", hp: 6000, speed: 20, radius: 320, weapons: &[12], carry: 8, cost: &[(STEEL, 30), (ENGINE, 10), (COMPOSITE, 10), (PROCESSOR, 5)], build: 35, tech: 18, tier: 4, ..UD },
    UnitDef { key: "shock_robot", name: "Robot de choc", hp: 3500, speed: 26, radius: 200, weapons: &[13], cost: &[(STEEL, 20), (COMPOSITE, 10), (PROCESSOR, 8), (REFINED_CRYSTAL, 4)], build: 25, tech: 25, tier: 5, ..UD },
    UnitDef { key: "heavy_artillery", name: "Artillerie lourde mobile", hp: 1200, speed: 16, radius: 220, weapons: &[14], cost: &[(STEEL, 25), (COMPOSITE, 10), (PROCESSOR, 6), (AMMO, 10)], build: 30, tech: 26, tier: 5, ..UD },
    UnitDef { key: "scout_plane", name: "Avion éclaireur", layer: Layer::Air, hp: 150, speed: 160, radius: 120, vision: 40, cost: &[(IRON_PLATE, 6), (GEAR, 3)], build: 5, tech: 4, factory: FactoryKind::Air, tier: 2, altitude: 2560, ..UD },
    UnitDef { key: "interceptor", name: "Intercepteur", layer: Layer::Air, hp: 400, speed: 140, radius: 130, weapons: &[15], cost: &[(STEEL, 4), (CIRCUIT, 4), (FUEL, 4)], build: 8, tech: 4, factory: FactoryKind::Air, tier: 2, altitude: 2816, ..UD },
    UnitDef { key: "glider", name: "Planeur d'attaque", layer: Layer::Air, hp: 350, speed: 120, radius: 130, weapons: &[16], cost: &[(STEEL, 4), (CIRCUIT, 4), (FUEL, 4), (AMMO, 2)], build: 8, tech: 4, factory: FactoryKind::Air, tier: 2, altitude: 1792, ..UD },
    UnitDef { key: "transport", name: "Transport", layer: Layer::Air, hp: 1200, speed: 100, radius: 220, carry: 10, cost: &[(STEEL, 10), (ENGINE, 4), (FUEL, 6)], build: 14, tech: 4, factory: FactoryKind::Air, tier: 2, altitude: 2048, ..UD },
    UnitDef { key: "gunship", name: "Canonnière", layer: Layer::Air, hp: 1600, speed: 50, radius: 220, weapons: &[17], cost: &[(STEEL, 10), (ENGINE, 4), (AMMO, 6), (FUEL, 6)], build: 16, tech: 13, factory: FactoryKind::Air, tier: 3, altitude: 1536, ..UD },
    UnitDef { key: "bomber", name: "Bombardier", layer: Layer::Air, hp: 1000, speed: 110, radius: 220, weapons: &[18], cost: &[(STEEL, 10), (ENGINE, 4), (AMMO, 10), (FUEL, 8)], build: 16, tech: 13, factory: FactoryKind::Air, tier: 3, altitude: 2560, ..UD },
    UnitDef { key: "asf", name: "Chasseur de supériorité", layer: Layer::Air, hp: 1400, speed: 160, radius: 170, weapons: &[19], cost: &[(STEEL, 10), (PROCESSOR, 4), (FUEL, 10), (COMPOSITE, 4)], build: 18, tech: 21, factory: FactoryKind::Air, tier: 4, altitude: 3072, ..UD },
    UnitDef { key: "strat_bomber", name: "Bombardier stratégique", layer: Layer::Air, hp: 4000, speed: 100, radius: 300, weapons: &[20], cost: &[(STEEL, 30), (PROCESSOR, 10), (COMPOSITE, 15), (FUEL, 20)], build: 40, tech: 32, factory: FactoryKind::Air, tier: 5, altitude: 3328, ..UD },
    UnitDef { key: "frigate", name: "Frégate", layer: Layer::Naval, hp: 2000, speed: 40, radius: 300, weapons: &[21, 22], vision: 28, cost: &[(STEEL, 20), (ENGINE, 5), (AMMO, 8)], build: 18, tech: 11, factory: FactoryKind::Naval, tier: 3, ..UD },
    UnitDef { key: "submarine", name: "Sous-marin", layer: Layer::Sub, hp: 1500, speed: 40, radius: 260, weapons: &[23], cost: &[(STEEL, 20), (ENGINE, 6), (CIRCUIT, 8)], build: 18, tech: 11, factory: FactoryKind::Naval, tier: 3, altitude: -200, ..UD },
    UnitDef { key: "destroyer", name: "Destroyer", layer: Layer::Naval, hp: 6000, speed: 35, radius: 420, weapons: &[24, 24, 23], vision: 34, radar: 40, cost: &[(STEEL, 45), (ENGINE, 10), (AMMO, 15), (PROCESSOR, 4)], build: 35, tech: 22, factory: FactoryKind::Naval, tier: 4, ..UD },
    UnitDef { key: "missile_cruiser", name: "Croiseur lance-missiles", layer: Layer::Naval, hp: 7000, speed: 30, radius: 440, weapons: &[25, 26], vision: 34, radar: 60, cost: &[(STEEL, 50), (PROCESSOR, 15), (COMPOSITE, 20), (ENGINE, 10)], build: 45, tech: 33, factory: FactoryKind::Naval, tier: 5, ..UD },
    UnitDef { key: "spider", name: "Araignée de siège", hp: 40000, speed: 20, radius: 700, weapons: &[27, 38, 38], vision: 36, cost: &[(STEEL, 200), (PROCESSOR, 80), (COMPOSITE, 100), (ENERGY_CELL, 40)], build: 120, tech: 37, factory: FactoryKind::Exp, tier: 6, strides: true, ..UD },
    UnitDef { key: "colossus", name: "Colosse", hp: 50000, speed: 22, radius: 600, weapons: &[W_COLOSSUS_LASER, W_COLOSSUS_GATLING], vision: 34, cost: &[(STEEL, 250), (PROCESSOR, 80), (COMPOSITE, 120), (ENERGY_CELL, 40)], build: 120, tech: 38, factory: FactoryKind::Exp, tier: 6, strides: true, ..UD },
    UnitDef { key: "fortress", name: "Forteresse marchante", hp: 60000, speed: 16, radius: 900, weapons: &[29, 164, 164], vision: 36, cost: &[(STEEL, 300), (PROCESSOR, 100), (COMPOSITE, 150), (ENERGY_CELL, 50)], build: 150, tech: 39, factory: FactoryKind::Exp, shield_r: 14, shield_hp: 15000, tier: 6, strides: true, ..UD },
    UnitDef { key: "mothership", name: "Vaisseau-mère", layer: Layer::Air, hp: 45000, speed: 40, radius: 1000, weapons: &[30], vision: 40, cost: &[(STEEL, 250), (PROCESSOR, 100), (COMPOSITE, 120), (ENERGY_CELL, 60)], build: 150, tech: 40, factory: FactoryKind::Exp, tier: 6, altitude: 4096, ..UD },
    UnitDef { key: "hyper_cruiser", name: "Croiseur hyperespace", layer: Layer::Air, hp: 35000, speed: 60, radius: 800, weapons: &[31, 31, 32, 32], vision: 40, radar: 50, cost: &[(STEEL, 250), (PROCESSOR, 90), (COMPOSITE, 100), (ENERGY_CELL, 50)], build: 140, tech: 41, factory: FactoryKind::Exp, tier: 6, altitude: 3584, ..UD },
    UnitDef { key: "roach", name: "Char Blatte", hp: 55000, speed: 26, radius: 720, weapons: &[39, 39, 40], vision: 34, cost: &[(STEEL, 260), (PROCESSOR, 70), (COMPOSITE, 130), (ENERGY_CELL, 40)], build: 120, tech: 43, factory: FactoryKind::Exp, tier: 6, ..UD },
    UnitDef { key: "dragon", name: "Gros Chinois", layer: Layer::Air, hp: 42000, speed: 45, radius: 820, weapons: &[41, 42], vision: 38, cost: &[(STEEL, 220), (PROCESSOR, 90), (COMPOSITE, 110), (ENERGY_CELL, 60)], build: 140, tech: 44, factory: FactoryKind::Exp, tier: 6, altitude: 1536, ..UD },
    UnitDef { key: "star_cruiser", name: "Cuirassé stellaire", layer: Layer::Air, hp: 80000, speed: 22, radius: 1950, weapons: &[43, 43, 43, 43, 43, 43, 43, 43, 44, 44, 44, 44, 44, 44, 44, 44], vision: 44, radar: 60, cost: &[(STEEL, 400), (PROCESSOR, 150), (COMPOSITE, 200), (ENERGY_CELL, 80)], build: 200, tech: 45, factory: FactoryKind::Exp, tier: 6, altitude: 4352, ..UD },
    // ----- unités de ligne et de soutien (guerre électronique, marine lourde) -----
    UnitDef { key: "guardian", name: "Gardien", hp: 1500, speed: 28, radius: 150, weapons: &[45], cost: &[(STEEL, 7), (GEAR, 4), (CIRCUIT, 3), (AMMO, 2)], build: 9, tech: 12, tier: 3, ..UD },
    UnitDef { key: "rocket_battery", name: "Lance-roquettes à saturation", hp: 450, speed: 26, radius: 150, weapons: &[46], cost: &[(STEEL, 6), (CIRCUIT, 4), (FUEL, 4), (AMMO, 6)], build: 11, tech: 12, tier: 3, ..UD },
    UnitDef { key: "commando", name: "Commando furtif", hp: 380, speed: 36, radius: 90, weapons: &[47, 48], vision: 22, cost: &[(STEEL, 3), (PROCESSOR, 2), (CIRCUIT, 4)], build: 8, tech: T_ELECTRONIC_WARFARE, tier: 4, ..UD },
    UnitDef { key: "jammer", name: "Brouilleur mobile", hp: 500, speed: 30, radius: 130, cost: &[(STEEL, 4), (PROCESSOR, 3), (CIRCUIT, 6)], build: 10, tech: T_ELECTRONIC_WARFARE, tier: 4, ..UD },
    UnitDef { key: "deploy_turret", name: "Tourelle mobile déployable", hp: 2200, speed: 18, radius: 180, weapons: &[49], cost: &[(STEEL, 14), (ENGINE, 3), (AMMO, 6), (CIRCUIT, 4)], build: 16, tech: 14, tier: 4, ..UD },
    UnitDef { key: "stealth_bomber", name: "Bombardier furtif", layer: Layer::Air, hp: 1400, speed: 120, radius: 230, weapons: &[50], cost: &[(STEEL, 14), (PROCESSOR, 4), (COMPOSITE, 6), (FUEL, 10)], build: 24, tech: T_ELECTRONIC_WARFARE, factory: FactoryKind::Air, tier: 4, altitude: 2816, ..UD },
    UnitDef { key: "ew_plane", name: "Avion de guerre électronique", layer: Layer::Air, hp: 900, speed: 110, radius: 220, weapons: &[51], radar: 40, cost: &[(STEEL, 8), (PROCESSOR, 6), (FUEL, 8)], build: 18, tech: T_ELECTRONIC_WARFARE, factory: FactoryKind::Air, tier: 4, altitude: 2560, ..UD },
    UnitDef { key: "heavy_transport", name: "Transport lourd", layer: Layer::Air, hp: 4000, speed: 80, radius: 330, weapons: &[52], carry: 16, cost: &[(STEEL, 24), (ENGINE, 8), (COMPOSITE, 6), (FUEL, 12)], build: 26, tech: 13, factory: FactoryKind::Air, tier: 4, altitude: 2304, ..UD },
    UnitDef { key: "carrier", name: "Porte-avions", layer: Layer::Naval, hp: 9000, speed: 28, radius: 520, weapons: &[53], vision: 34, radar: 50, cost: &[(STEEL, 70), (ENGINE, 14), (PROCESSOR, 8), (FUEL, 20)], build: 50, tech: T_HEAVY_NAVY, factory: FactoryKind::Naval, tier: 5, ..UD },
    UnitDef { key: "railgun_ship", name: "Cuirassé à canons de rail", layer: Layer::Naval, hp: 9500, speed: 26, radius: 500, weapons: &[54, 54, 26], vision: 34, radar: 40, cost: &[(STEEL, 70), (COMPOSITE, 25), (PROCESSOR, 12), (ENGINE, 12)], build: 55, tech: T_HEAVY_NAVY, factory: FactoryKind::Naval, tier: 5, ..UD },
    // faune (voir nature.rs) : elle naît dans les nids, aucune usine ne la produit, elle ne laisse pas d'épave
    UnitDef { key: "beast_s", name: "Petit mordeur", hp: 113, speed: 46, radius: 90, weapons: &[55], vision: 16, factory: FactoryKind::None, tier: 1, ..UD },
    UnitDef { key: "beast_m", name: "Mordeur", hp: 425, speed: 40, radius: 150, weapons: &[56], vision: 18, factory: FactoryKind::None, tier: 2, ..UD },
    UnitDef { key: "beast_l", name: "Grand mordeur", hp: 1500, speed: 34, radius: 230, weapons: &[57], vision: 20, factory: FactoryKind::None, tier: 3, ..UD },
    // droïde roulant : roule en boule (sans tirer), se déploie seul à l'arrêt sur trois pattes, à bouclier
    // personnel (bulle de ROLL_DROID_SHIELD, qui n'entoure que lui)
    UnitDef { key: "roll_droid", name: "Droïde roulant", hp: 650, speed: 72, radius: 110, weapons: &[59], cost: &[(STEEL, 5), (CIRCUIT, 4), (ENGINE, 1)], build: 9, tech: 12, shield_r: 1, shield_hp: 600, tier: 3, ..UD },
    // réplicateur : faune mécanique, insensible à toute arme sauf celle du disrupteur (voir combat.rs)
    UnitDef { key: "replicator", name: "Réplicateur", hp: 285, speed: 44, radius: 100, weapons: &[60], vision: 16, factory: FactoryKind::None, tier: 2, ..UD },
    UnitDef { key: "disruptor", name: "Disrupteur", hp: 450, speed: 32, radius: 120, weapons: &[61], cost: &[(STEEL, 5), (GEAR, 2), (CIRCUIT, 4)], build: 8, tech: T_ASSAULT, tier: 3, ..UD },
    // ----- Souche : organismes vivants, pondus par les graines-mères (voir ponte.rs) -----
    UnitDef { key: "queen", name: "Reine", hp: 10000, speed: 18, radius: 220, weapons: &[62], vision: 26, factory: FactoryKind::None, build_power: 15, tier: 0, commander: true, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "sower", name: "Semeur", hp: 175, speed: 34, radius: 90, cost: &[(SEVE, 21), (SELS, 4)], build: 6, build_power: 10, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "gnawer", name: "Rongeur", hp: 160, speed: 44, radius: 90, weapons: &[63], vision: 18, cost: &[(SEVE, 18), (SELS, 3)], build: 4, bio: true, race: RACE_SOUCHE, litter: 6, ..UD },
    UnitDef { key: "spitter", name: "Cracheur", hp: 150, speed: 26, radius: 130, weapons: &[64], vision: 22, cost: &[(SEVE, 42), (SELS, 17)], build: 8, tech: T_S_SPITTERS, tier: 2, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    UnitDef { key: "shell", name: "Carapace", hp: 1540, speed: 26, radius: 200, weapons: &[65], cost: &[(SEVE, 84), (SELS, 28)], build: 14, tech: T_S_SHELLS, tier: 3, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "vine", name: "Liane", hp: 315, speed: 30, radius: 120, weapons: &[66], cost: &[(SEVE, 42), (SELS, 11)], build: 8, tech: T_S_VINES, tier: 2, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    UnitDef { key: "membrane", name: "Planeur à membranes", layer: Layer::Air, hp: 280, speed: 110, radius: 160, weapons: &[68], vision: 26, cost: &[(SEVE, 49), (SELS, 18)], build: 10, tech: T_S_MEMBRANES, tier: 3, altitude: 1792, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    // ----- Transhumants : l'Arche, les chenillards (modules repliés) et l'armée (voir transhumants.rs) -----
    UnitDef { key: "ark", name: "Arche", layer: Layer::Hover, hp: 16000, speed: 16, radius: 360, weapons: &[69, 6], vision: 30, factory: FactoryKind::Land, tech: T_T_RELIEF, cost: &[(STEEL, 300), (GEAR, 150), (CIRCUIT, 60), (ENGINE, 30)], build: 150, build_power: 20, drones: 0, supply: 30, hold: 100, tier: 0, commander: true, race: RACE_TRANSH, ..UD },
    UnitDef { key: "ch_drill", name: "Chariot foreuse", layer: Layer::Hover, hp: 1200, speed: 20, radius: 209, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 9), (GEAR, 9)], build: 10, race: RACE_TRANSH, deploys: B_T_DRILL, ..UD },
    UnitDef { key: "ch_furnace", name: "Chenillard fonderie", layer: Layer::Hover, hp: 1000, speed: 20, radius: 209, cost: &[(IRON_PLATE, 18), (COPPER_PLATE, 6), (GEAR, 6)], build: 8, race: RACE_TRANSH, deploys: B_T_FURNACE, ..UD },
    UnitDef { key: "ch_assembler", name: "Chenillard assembleur", layer: Layer::Hover, hp: 1200, speed: 20, radius: 209, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 12), (GEAR, 9)], build: 10, race: RACE_TRANSH, deploys: B_T_ASSEMBLER, ..UD },
    UnitDef { key: "ch_refinery", name: "Chenillard raffinerie", layer: Layer::Hover, hp: 1400, speed: 20, radius: 209, cost: &[(STEEL, 15), (GEAR, 12), (CIRCUIT, 6)], build: 14, tech: T_T_REFINING, race: RACE_TRANSH, deploys: B_T_REFINERY, ..UD },
    UnitDef { key: "ch_generator", name: "Chenillard générateur", layer: Layer::Hover, hp: 1400, speed: 20, radius: 209, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 15), (GEAR, 9)], build: 10, race: RACE_TRANSH, deploys: B_T_GENERATOR, ..UD },
    UnitDef { key: "ch_hold", name: "Chenillard soute", layer: Layer::Hover, hp: 2000, speed: 20, radius: 209, cost: &[(IRON_PLATE, 24), (GEAR, 6)], build: 8, race: RACE_TRANSH, deploys: B_T_HOLD, ..UD },
    UnitDef { key: "ch_lab", name: "Chenillard laboratoire", layer: Layer::Hover, hp: 1000, speed: 20, radius: 209, cost: &[(IRON_PLATE, 21), (COPPER_PLATE, 21), (GEAR, 6)], build: 10, race: RACE_TRANSH, deploys: B_T_LAB, ..UD },
    UnitDef { key: "ch_workshop", name: "Chenillard atelier", layer: Layer::Hover, hp: 6000, speed: 16, radius: 314, cost: &[(IRON_PLATE, 60), (GEAR, 24), (COPPER_PLATE, 18)], build: 24, race: RACE_TRANSH, deploys: B_T_WORKSHOP, ..UD },
    UnitDef { key: "ch_bastion", name: "Chenillard bastion", layer: Layer::Hover, hp: 3000, speed: 18, radius: 209, cost: &[(STEEL, 36), (AMMO, 15), (CIRCUIT, 9)], build: 16, tech: T_T_BASTION, tier: 2, race: RACE_TRANSH, deploys: B_T_BASTION, ..UD },
    UnitDef { key: "tracker", name: "Pisteur", layer: Layer::Hover, hp: 480, speed: 70, radius: 100, weapons: &[70], vision: 40, cost: &[(IRON_PLATE, 20), (GEAR, 6)], build: 8, race: RACE_TRANSH, ..UD },
    UnitDef { key: "rider", name: "Cavalier", layer: Layer::Hover, hp: 1760, speed: 40, radius: 140, weapons: &[71], cost: &[(STEEL, 14), (GEAR, 10), (CIRCUIT, 8)], build: 18, race: RACE_TRANSH, ..UD },
    UnitDef { key: "harrow", name: "Herse", layer: Layer::Hover, hp: 880, speed: 32, radius: 130, weapons: &[W_HARROW], cost: &[(STEEL, 10), (GEAR, 10), (CIRCUIT, 8), (AMMO, 8)], build: 18, race: RACE_TRANSH, ..UD },
    UnitDef { key: "towed_gun", name: "Canon tracté", layer: Layer::Hover, hp: 920, speed: 24, radius: 150, weapons: &[72], cost: &[(STEEL, 18), (GEAR, 10), (AMMO, 10)], build: 24, tech: T_T_HEAVY_SHOP, tier: 2, race: RACE_TRANSH, ..UD },
    UnitDef { key: "ram", name: "Bélier", layer: Layer::Hover, hp: 6200, speed: 28, radius: 200, weapons: &[73], cost: &[(STEEL, 36), (GEAR, 20), (CIRCUIT, 8)], build: 32, tech: T_T_HEAVY_SHOP, tier: 2, race: RACE_TRANSH, ..UD },
    // ----- Souche : œufs pondus par les graines-mères (voir ponte.rs). Immobiles, sans arme, ils éclosent
    // en l'organisme qu'ils portent ; l'œuf d'une espèce est choisi d'après sa taille (ponte::egg_of) -----
    UnitDef { key: "egg_s", name: "Œuf", hp: 100, speed: 0, radius: 60, vision: 3, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "egg_m", name: "Œuf", hp: 180, speed: 0, radius: 85, vision: 3, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "egg_l", name: "Gros œuf", hp: 600, speed: 0, radius: 140, vision: 3, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    // ----- Transhumants : chariot de convoi, attelé à une soute (coût pris dans son stock), qui fait la
    // navette entre elle et un module éloigné (voir transhumants::haul_step) -----
    UnitDef { key: "t_cart", name: "Chariot de convoi", layer: Layer::Hover, hp: 300, speed: 24, radius: 112, vision: 10, cost: &[(IRON_PLATE, 6), (GEAR, 2)], build: 0, factory: FactoryKind::None, hold: 20, tier: 0, race: RACE_TRANSH, ..UD },
    // ----- Souche, suite -----
    UnitDef { key: "burster", name: "Vessie", hp: 98, speed: 46, radius: 110, weapons: &[W_BURST], vision: 16, cost: &[(SEVE, 21), (SELS, 6)], build: 4, tech: T_S_BURSTERS, tier: 2, bio: true, race: RACE_SOUCHE, litter: 5, ..UD },
    UnitDef { key: "dart", name: "Dard", hp: 252, speed: 28, radius: 130, weapons: &[76], vision: 28, cost: &[(SEVE, 32), (SELS, 13)], build: 7, tech: T_S_DARTS, tier: 2, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    UnitDef { key: "burrower", name: "Fouisseur", hp: 364, speed: 38, radius: 130, weapons: &[77], vision: 16, cost: &[(SEVE, 39), (SELS, 10)], build: 7, tech: T_S_BURROWERS, tier: 2, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    UnitDef { key: "nurse", name: "Nourrice", hp: 490, speed: 30, radius: 160, vision: 20, cost: &[(SEVE, 46), (SELS, 17)], build: 9, tech: T_S_NURSES, tier: 3, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "hornet", name: "Frelon", layer: Layer::Air, hp: 210, speed: 130, radius: 110, weapons: &[78], vision: 26, cost: &[(SEVE, 32), (SELS, 13)], build: 7, tech: T_S_HORNETS, tier: 4, altitude: 2048, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    // la Frayère met bas des petits déjà formés, un par un (pas d'œufs sur l'eau)
    UnitDef { key: "moray", name: "Murène", layer: Layer::Naval, hp: 1120, speed: 44, radius: 260, weapons: &[79], vision: 26, cost: &[(SEVE, 112), (SELS, 42)], build: 16, tech: T_S_TIDES, factory: FactoryKind::Naval, tier: 3, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "leviathan", name: "Léviathan", layer: Layer::Hover, hp: 9800, speed: 26, radius: 480, weapons: &[80, 81], vision: 32, cost: &[(SEVE, 630), (SELS, 294)], build: 70, tech: T_S_LEVIATHAN, factory: FactoryKind::Naval, tier: 5, bio: true, race: RACE_SOUCHE, ..UD },
    // il sort d'un Cocon, aucune graine-mère ne le pond (voir souche::tick_cocoon)
    UnitDef { key: "behemoth", name: "Béhémoth", hp: 36400, speed: 20, radius: 720, weapons: &[83, 84], vision: 36, cost: &[(SEVE, 1680), (SELS, 770)], build: 120, tech: T_S_BEHEMOTH, factory: FactoryKind::None, tier: 6, bio: true, race: RACE_SOUCHE, strides: true, ..UD },
    // ----- Transhumants : tourelles de l'Arche. Elles roulent jusqu'à leur poste, s'y déploient, et rentrent à
    // bord ; le coût est celui de la reconstruction d'une tourelle détruite (voir ameliorations.rs) -----
    UnitDef { key: "turret_gun", name: "Tourelle mitrailleuse", layer: Layer::Hover, hp: 700, speed: 42, radius: 130, weapons: &[90], vision: 20, cost: &[(IRON_PLATE, 12), (GEAR, 4)], build: 0, factory: FactoryKind::None, tier: 0, race: RACE_TRANSH, ..UD },
    UnitDef { key: "turret_aa", name: "Tourelle antiaérienne", layer: Layer::Hover, hp: 600, speed: 42, radius: 130, weapons: &[91], vision: 28, cost: &[(IRON_PLATE, 10), (GEAR, 4), (CIRCUIT, 2)], build: 0, factory: FactoryKind::None, tier: 0, race: RACE_TRANSH, ..UD },
    UnitDef { key: "turret_mortar", name: "Tourelle mortier", layer: Layer::Hover, hp: 500, speed: 42, radius: 130, weapons: &[92], vision: 24, cost: &[(STEEL, 3), (GEAR, 4), (IRON_PLATE, 6)], build: 0, factory: FactoryKind::None, tier: 0, race: RACE_TRANSH, ..UD },
    // ----- Transhumants : remorque attelée à l'Arche ; elle porte une amélioration de pont ou de soutien. Le coût est
    // celui de sa reconstruction (voir convoi.rs) -----
    UnitDef { key: "ark_car", name: "Remorque d'Arche", layer: Layer::Hover, hp: 2600, speed: 16, radius: 194, vision: 10, cost: &[(IRON_PLATE, 30), (GEAR, 8)], build: 0, factory: FactoryKind::None, tier: 0, race: RACE_TRANSH, ..UD },
    // ----- Transhumants : robots (voir troupeau.rs) -----
    UnitDef { key: "mastiff", name: "Mâtin", layer: Layer::Hover, hp: 3300, speed: 44, radius: 190, weapons: &[W_MASTIFF], vision: 24, cost: &[(STEEL, 28), (GEAR, 20), (CIRCUIT, 10)], build: 27, tech: T_T_MASTIFF, tier: 2, race: RACE_TRANSH, ..UD },
    UnitDef { key: "shepherd", name: "Berger", layer: Layer::Hover, hp: 92000, speed: 20, radius: 600, weapons: &[W_SHEPHERD], vision: 36, cost: &[(STEEL, 770), (GEAR, 350), (ENGINE, 140), (PROCESSOR, 84)], build: 315, tech: T_T_SHEPHERD, tier: 6, race: RACE_TRANSH, strides: true, ..UD },
    // ----- Transhumants : chariot bouclier, sa bulle couvre le convoi (voir bouclier.rs) -----
    UnitDef { key: "t_shield_cart", name: "Chariot bouclier", layer: Layer::Hover, hp: 1800, speed: 24, radius: 160, vision: 16, cost: &[(STEEL, 20), (CIRCUIT, 20), (COPPER_PLATE, 32)], build: 38, tech: T_T_SHIELD_CART, tier: 3, shield_r: 6, shield_hp: 3000, race: RACE_TRANSH, ..UD },
    // ----- Industriels : variantes des paliers supérieurs (un rôle a une version par palier, comme dans Supreme Commander) -----
    UnitDef { key: "heavy_tank", name: "Char lourd", hp: 4500, speed: 24, radius: 200, weapons: &[118], cost: &[(STEEL, 24), (COMPOSITE, 8), (ENGINE, 6), (AMMO, 8)], build: 26, tech: 25, tier: 5, ..UD },
    UnitDef { key: "flak", name: "Flak mobile", hp: 900, speed: 26, radius: 150, weapons: &[119], cost: &[(STEEL, 8), (ENGINE, 3), (AMMO, 6), (CIRCUIT, 4)], build: 12, tech: T_HEAVY_AA, tier: 4, ..UD },
    UnitDef { key: "spy_plane", name: "Avion espion", layer: Layer::Air, hp: 600, speed: 200, radius: 130, vision: 56, radar: 70, cost: &[(STEEL, 6), (PROCESSOR, 4), (FUEL, 8)], build: 12, tech: 32, factory: FactoryKind::Air, tier: 5, altitude: 3584, ..UD },
    UnitDef { key: "heavy_gunship", name: "Canonnière lourde", layer: Layer::Air, hp: 5000, speed: 45, radius: 280, weapons: &[120, 52], cost: &[(STEEL, 24), (COMPOSITE, 8), (PROCESSOR, 6), (FUEL, 12)], build: 30, tech: 32, factory: FactoryKind::Air, tier: 5, altitude: 1792, ..UD },
    UnitDef { key: "torpedo_bomber", name: "Bombardier torpilleur", layer: Layer::Air, hp: 1100, speed: 120, radius: 210, weapons: &[121], cost: &[(STEEL, 10), (ENGINE, 4), (AMMO, 8), (FUEL, 8)], build: 16, tech: 13, factory: FactoryKind::Air, tier: 3, altitude: 2048, ..UD },
    UnitDef { key: "hunter_sub", name: "Sous-marin chasseur", layer: Layer::Sub, hp: 4000, speed: 46, radius: 300, weapons: &[122], vision: 28, cost: &[(STEEL, 40), (ENGINE, 10), (PROCESSOR, 6), (COMPOSITE, 8)], build: 40, tech: T_HEAVY_NAVY, factory: FactoryKind::Naval, tier: 5, altitude: -220, ..UD },
    UnitDef { key: "aa_cruiser", name: "Croiseur antiaérien", layer: Layer::Naval, hp: 4500, speed: 36, radius: 380, weapons: &[123, 21], vision: 34, radar: 50, cost: &[(STEEL, 35), (ENGINE, 8), (AMMO, 10), (PROCESSOR, 4)], build: 30, tech: 22, factory: FactoryKind::Naval, tier: 4, ..UD },
    // ----- Souche : chrysalides, cocons où un organisme mûrit en sa forme supérieure (voir metamorphose.rs). Pas de
    // prix ni d'usine : un organisme le devient sur place, la grande pour un futur Béhémoth -----
    UnitDef { key: "chrysalis", name: "Chrysalide", hp: 700, speed: 0, radius: 150, vision: 4, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "chrysalis_l", name: "Grande chrysalide", hp: 5000, speed: 0, radius: 520, vision: 6, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    // ----- Industriels : trains blindés. Ni usine ni chantier : la gare les achète, ils roulent sur les rails avec le
    // train de fret qu'ils forment (voir trains.rs) -----
    UnitDef { key: "armored_loco", name: "Locomotive blindée", hp: 6000, speed: 60, radius: 240, weapons: &[124], vision: 22, cost: &[(STEEL, 40), (ENGINE, 10), (IRON_PLATE, 40), (GEAR, 20), (CIRCUIT, 6)], build: 0, tech: T_ARMORED_TRAINS, factory: FactoryKind::None, tier: 3, ..UD },
    UnitDef { key: "flak_wagon", name: "Wagon antiaérien", hp: 2200, speed: 60, radius: 200, weapons: &[125], vision: 30, cost: &[(STEEL, 14), (GEAR, 8), (AMMO, 8), (CIRCUIT, 6)], build: 0, tech: T_ARMORED_TRAINS, factory: FactoryKind::None, tier: 3, ..UD },
    UnitDef { key: "gun_wagon", name: "Wagon canon", hp: 2600, speed: 60, radius: 200, weapons: &[126], vision: 26, cost: &[(STEEL, 18), (GEAR, 10), (AMMO, 12), (ENGINE, 2)], build: 0, tech: T_ARMORED_TRAINS, factory: FactoryKind::None, tier: 3, ..UD },
    // ----- Transhumants : mécano, livré avec chaque atelier déployé ; il ramène les épaves à réparer (voir mecano.rs).
    // Le coût n'est jamais payé : c'est ce qu'il rend en butin et en épave -----
    UnitDef { key: "mecano", name: "Mécano", layer: Layer::Hover, hp: 900, speed: 34, radius: 120, vision: 18, cost: &[(IRON_PLATE, 8), (GEAR, 4), (COPPER_PLATE, 4)], build: 0, factory: FactoryKind::None, race: RACE_TRANSH, ..UD },
    // ----- Souche : organismes des paliers supérieurs (un rôle a une version par palier, comme chez les Industriels) -----
    UnitDef { key: "great_spitter", name: "Grand cracheur", hp: 700, speed: 22, radius: 170, weapons: &[W_GREAT_SPIT], vision: 26, cost: &[(SEVE, 98), (SELS, 42)], build: 16, tech: T_S_GREAT_SPITTERS, tier: 4, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "strangler", name: "Étrangleur", hp: 900, speed: 28, radius: 160, weapons: &[W_STRANGLE], vision: 20, cost: &[(SEVE, 84), (SELS, 28)], build: 12, tech: T_S_STRANGLERS, tier: 4, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "crusher", name: "Broyeur", hp: 4200, speed: 24, radius: 280, weapons: &[W_CRUSH], vision: 20, cost: &[(SEVE, 252), (SELS, 105)], build: 30, tech: T_S_CRUSHERS, tier: 5, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "ray", name: "Raie", layer: Layer::Air, hp: 1400, speed: 90, radius: 260, weapons: &[W_RAY], vision: 28, cost: &[(SEVE, 140), (SELS, 56)], build: 20, tech: T_S_RAYS, tier: 5, altitude: 2304, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "matron", name: "Matrone", hp: 2400, speed: 26, radius: 240, weapons: &[W_MATRON], vision: 24, cost: &[(SEVE, 168), (SELS, 63)], build: 22, tech: T_S_MATRONS, tier: 5, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    // ----- Transhumants : bipèdes d'assaut, produits par l'atelier (voir troupeau.rs). Le Gardian a un quatrième
    // emplacement d'amélioration, ses épaules (ameliorations::HERDER_SLOTS) -----
    UnitDef { key: "drover", name: "Bouvier", layer: Layer::Hover, hp: 7000, speed: 30, radius: 300, weapons: &[W_DROVER], vision: 28, cost: &[(STEEL, 60), (GEAR, 32), (CIRCUIT, 20), (ENGINE, 12)], build: 54, tech: T_T_DROVER, tier: 3, race: RACE_TRANSH, ..UD },
    UnitDef { key: "herder", name: "Gardian", layer: Layer::Hover, hp: 20000, speed: 24, radius: 420, weapons: &[W_HERDER], vision: 32, cost: &[(STEEL, 160), (GEAR, 80), (ENGINE, 40), (PROCESSOR, 24)], build: 120, tech: T_T_HERDER, tier: 4, race: RACE_TRANSH, ..UD },
    // ----- Souche : géants de fin de partie. Le pilonneur sort de la graine-mère par portées ; la ruche errante et le
    // ver-gouffre ne naissent que de la métamorphose (de la matrone, du fouisseur ; voir metamorphose::LADDER) -----
    UnitDef { key: "pounder", name: "Pilonneur", hp: 2600, speed: 16, radius: 320, weapons: &[W_POUNDER], vision: 26, cost: &[(SEVE, 280), (SELS, 130)], build: 32, tech: T_S_POUNDERS, tier: 5, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    UnitDef { key: "hive", name: "Ruche errante", hp: 16000, speed: 18, radius: 600, weapons: &[W_MATRON], vision: 30, cost: &[(SEVE, 1300), (SELS, 560)], build: 110, tech: T_S_HIVES, factory: FactoryKind::None, tier: 6, bio: true, race: RACE_SOUCHE, strides: true, ..UD },
    UnitDef { key: "chasm_worm", name: "Ver-gouffre", hp: 22000, speed: 30, radius: 560, weapons: &[W_WORM], vision: 24, cost: &[(SEVE, 1250), (SELS, 540)], build: 110, tech: T_S_WORMS, factory: FactoryKind::None, tier: 6, bio: true, race: RACE_SOUCHE, ..UD },
    // ----- Industriels : robot mitrailleur (palier 2), contre l'infanterie : forte cadence, faibles dégâts par coup -----
    UnitDef { key: "minigun_robot", name: "Robot mitrailleur", hp: 650, speed: 24, radius: 110, weapons: &[W_MINIGUN], cost: &[(STEEL, 3), (GEAR, 3), (AMMO, 2), (CIRCUIT, 1)], build: 7, tech: T_ROTARY_GUNS, tier: 2, ..UD },
    // ----- Transhumants : droïde roulant nomade (atelier, Électronique nomade), mêmes règles que le droïde roulant
    // (is_roll_droid), amphibie, chiffré comme les unités de l'atelier (coût ×2, durée ×1,5, PV ×2,2). Il sort nu :
    // laser simple, sans bulle ; canons jumelés, bulle personnelle… sont des améliorations (ameliorations/table.rs) -----
    UnitDef { key: "t_roll_droid", name: "Droïde roulant nomade", layer: Layer::Hover, hp: 1430, speed: 72, radius: 110, weapons: &[W_T_ROLL_DROID], cost: &[(STEEL, 10), (CIRCUIT, 8), (ENGINE, 2)], build: 14, tech: T_T_ELECTRONICS, tier: 2, race: RACE_TRANSH, ..UD },
    // ----- Faune : ver des dunes, créature du désert (voir ver.rs). Une unité seulement quand il est sorti du sable ;
    // immobile, sans arme (ses coups sont réglés par ver.rs) -----
    UnitDef { key: "dune_worm", name: "Ver des dunes", hp: 20000, speed: 0, radius: 900, vision: 12, factory: FactoryKind::None, tier: 4, ..UD },
    // ----- Invasion : tripode venu du ciel, unité de la faune (voir invasion.rs). Son rayon ne vise ni les bâtiments
    // ni les commandants -----
    UnitDef { key: "tripod", name: "Tripode", hp: 6600, speed: 20, radius: 260, weapons: &[W_TRIPOD], vision: 24, factory: FactoryKind::None, tier: 4, strides: true, ..UD },
    // ----- Transhumants : mine à impulsion électromagnétique (voir mine.rs). Elle roule jusqu'à sa place, s'enfouit
    // à l'arrêt, et paralyse les machines ennemies qui passent sur elle -----
    UnitDef { key: "emp_mine", name: "Mine IEM", layer: Layer::Hover, hp: 160, speed: 36, radius: 90, vision: 8, cost: &[(STEEL, 6), (COPPER_PLATE, 6), (CIRCUIT, 8)], build: 10, tech: T_T_ELECTRONICS, tier: 2, race: RACE_TRANSH, ..UD },
    // ----- Transhumants : outils de guérilla. Mine à charge creuse (la galette de la mine IEM, mine.rs) : elle saute
    // sous l'unité ennemie au sol qui passe, organismes compris ; chariot mineur (guerilla.rs) : il en porte six,
    // les pose en ligne et se recharge au camp -----
    UnitDef { key: "t_shaped_mine", name: "Mine à charge creuse", layer: Layer::Hover, hp: 160, speed: 36, radius: 90, vision: 8, cost: &[(STEEL, 6), (AMMO, 6), (CIRCUIT, 4)], build: 10, tech: T_T_HEAVY_SHOP, tier: 2, race: RACE_TRANSH, ..UD },
    UnitDef { key: "t_mine_cart", name: "Chariot mineur", layer: Layer::Hover, hp: 1200, speed: 26, radius: 160, vision: 16, cost: &[(STEEL, 20), (GEAR, 12), (CIRCUIT, 12), (AMMO, 10)], build: 32, tech: T_T_MINEFIELDS, tier: 3, race: RACE_TRANSH, ..UD },
    UnitDef { key: "mastodon", name: "Mastodonte", hp: 46000, speed: 18, radius: 760, weapons: &[159, 159, 160, 160], vision: 36, cost: &[(STEEL, 260), (PROCESSOR, 80), (COMPOSITE, 120), (ENERGY_CELL, 45)], build: 135, tech: T_MASTODON, factory: FactoryKind::Exp, tier: 6, strides: true, ..UD },
    UnitDef { key: "hauler", name: "Porte-faix", hp: 30000, speed: 20, radius: 700, weapons: &[161, 162, 162], carry: 12, vision: 32, cost: &[(STEEL, 180), (PROCESSOR, 50), (COMPOSITE, 80), (ENERGY_CELL, 25)], build: 100, tech: T_HAULER, factory: FactoryKind::Exp, tier: 6, strides: true, ..UD },
    // Char incendiaire (palier 3) : lance-flammes de courte portée sur chenilles, contre l'infanterie, les organismes et
    // les essaims (famille Feu : moitié moins contre les blindés et les bâtiments)
    UnitDef { key: "flame_tank", name: "Char incendiaire", hp: 1400, speed: 26, radius: 150, weapons: &[163], cost: &[(STEEL, 6), (FUEL, 6), (GEAR, 3), (CIRCUIT, 2)], build: 10, tech: T_INCENDIARY, tier: 3, ..UD },
    // ----- Souche : méduse céleste, géant volant à basse altitude (forme supérieure de la raie, grande chrysalide) :
    // traînée d'acide, filaments qui saisissent une petite unité au sol ; aucune arme contre les avions (essaim.rs) -----
    UnitDef { key: "medusa", name: "Méduse céleste", layer: Layer::Air, hp: 18000, speed: 14, radius: 600, weapons: &[W_MEDUSA], vision: 28, cost: &[(SEVE, 1300), (SELS, 560)], build: 110, tech: T_S_MEDUSAS, factory: FactoryKind::None, tier: 6, altitude: 1280, bio: true, race: RACE_SOUCHE, ..UD },
    // ----- Souche : ichneumon, insecte volant pondu par portées de quatre ; il pond dans ses cibles (essaim.rs) -----
    UnitDef { key: "ichneumon", name: "Ichneumon", layer: Layer::Air, hp: 240, speed: 120, radius: 110, weapons: &[W_ICHNEUMON], vision: 26, cost: &[(SEVE, 56), (SELS, 22)], build: 10, tech: T_S_ICHNEUMONS, tier: 5, altitude: 1920, bio: true, race: RACE_SOUCHE, litter: 4, ..UD },
    // Souche : Sylve errante (palier 6, une portée d'un seul œuf, SYLVAN_MAX au plus : voir sylve.rs), base qui marche,
    // sans arme ; Sangsue (palier 4), qui se fixe sur l'électricité ou le bouclier de l'ennemi (voir sangsue.rs)
    UnitDef { key: "sylvan", name: "Sylve errante", hp: 24000, speed: 12, radius: 480, vision: 30, cost: &[(SEVE, 1500), (SELS, 640)], build: 50, tech: T_S_SYLVANS, tier: 6, bio: true, race: RACE_SOUCHE, litter: 1, strides: true, ..UD },
    UnitDef { key: "leech", name: "Sangsue", hp: 260, speed: 50, radius: 120, vision: 18, cost: &[(SEVE, 56), (SELS, 22)], build: 9, tech: T_S_LEECHES, tier: 4, bio: true, race: RACE_SOUCHE, litter: 3, ..UD },
    // Souche : Chimère, fusion de 3 à 5 organismes vétérans (voir chimere.rs) ; ses points de vie et ses dégâts sont ceux
    // de sa fusion (ceux-ci : une Chimère sans fusion, vitrine des modèles) ; ni elle ni son cocon ne sortent d'une graine-mère
    UnitDef { key: "chimera", name: "Chimère", hp: 12000, speed: 24, radius: 460, weapons: &[W_CHIM_BITE], vision: 28, build: 0, tech: T_S_CHIMERAS, factory: FactoryKind::None, tier: 6, bio: true, race: RACE_SOUCHE, ..UD },
    UnitDef { key: "chimera_cocoon", name: "Cocon de Chimère", hp: 5000, speed: 0, radius: 480, vision: 6, factory: FactoryKind::None, tier: 0, bio: true, race: RACE_SOUCHE, ..UD },
    // Anciens (voir legataires.rs) : la Cité, commandant et seule base ; le collecteur, sans arme ; la Pointe, chasseur léger
    UnitDef { key: "cite", name: "Cité", layer: Layer::Hover, hp: 12000, speed: 20, radius: 768, weapons: &[179, 186], vision: 32, radar: 40, factory: FactoryKind::None, build: 1, shield_r: 8, shield_hp: 4000, tier: 0, commander: true, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_collector", name: "Collecteur", layer: Layer::Air, hp: 250, speed: 60, radius: 150, vision: 16, cost: &[(MASSE, 45), (ENERGIE, 30)], build: 16, factory: FactoryKind::Air, hold: 200, tier: 1, altitude: 2048, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_pointe", name: "Chasseur léger", layer: Layer::Air, hp: 500, speed: 120, radius: 140, weapons: &[15, 2], vision: 22, cost: &[(MASSE, 70), (ENERGIE, 90)], build: 24, factory: FactoryKind::Air, shield_hp: 250, tier: 1, tech: T_L_POINTES, altitude: 2816, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_navette", name: "Navette de recherche", layer: Layer::Air, hp: 700, speed: 90, radius: 170, vision: 30, radar: 36, cost: &[(MASSE, 60), (ENERGIE, 135)], build: 32, factory: FactoryKind::Air, tier: 1, altitude: 2304, race: RACE_LEGAT, ..UD },
    UnitDef { key: "cite_vol", name: "Cité en vol", layer: Layer::Air, hp: 12000, speed: 20, radius: 768, weapons: &[179, 186], vision: 32, radar: 40, factory: FactoryKind::None, build: 1, shield_r: 8, shield_hp: 4000, tier: 0, commander: true, altitude: 1536, race: RACE_LEGAT, ..UD },
    // Anciens : unités des hangars (FactoryKind::Air pour toutes : l'aire de pose de la Cité fabrique aussi celles du sol),
    // bouclier personnel rechargé dans le lien (legataires/lien.rs) ; la Lame demande deux dalles de hangars, le
    // Prisme quatre (legataires::hangars_needed) ; le vaisseau amiral demande le dock amiral bâti sur une dalle
    // Prix et temps relevés le 26 décembre 2026 (demandé : « les unités des anciens doivent être plus chères et longues à
    // produire ») : prix +50 % et temps ×2 ; croiseur prix ×1,8 et temps ×2,5, vaisseau amiral prix ×2 et temps ×2,5.
    // Avant : collecteur 30 M 20 E 8 s, chasseur léger 45/60 12 s, navette 40/90 16 s, éclaireur 30/30 10 s, bouclier
    // mobile 110/120 25 s, vaisseau d'attaque 220/300 35 s, croiseur 1 100/1 800 90 s, amiral 3 000/6 000 180 s, char
    // flottant 380/520 50 s, vaisseau de colonisation 400/800 60 s.
    UnitDef { key: "l_arpenteur", name: "Éclaireur au sol", layer: Layer::Land, hp: 400, speed: 75, radius: 110, weapons: &[173], vision: 24, cost: &[(MASSE, 45), (ENERGIE, 45)], build: 20, factory: FactoryKind::Air, shield_hp: 200, tier: 1, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_egide", name: "Bouclier mobile", layer: Layer::Land, hp: 1800, speed: 50, radius: 220, weapons: &[174], vision: 24, cost: &[(MASSE, 165), (ENERGIE, 180)], build: 50, factory: FactoryKind::Air, shield_r: 4, shield_hp: 1500, tier: 2, tech: T_L_EGIDES, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_lame", name: "Vaisseau d'attaque", layer: Layer::Air, hp: 2400, speed: 100, radius: 230, weapons: &[175], vision: 26, cost: &[(MASSE, 330), (ENERGIE, 450)], build: 70, factory: FactoryKind::Air, shield_hp: 1200, tier: 3, tech: T_L_LAMES, altitude: 2816, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_prisme", name: "Croiseur", layer: Layer::Air, hp: 9000, speed: 55, radius: 420, weapons: &[176], vision: 32, radar: 40, cost: &[(MASSE, 1980), (ENERGIE, 3240)], build: 225, factory: FactoryKind::Air, shield_hp: 5000, tier: 5, tech: T_L_PRISMES, altitude: 3328, race: RACE_LEGAT, ..UD },
    // Vaisseau amiral, un seul par joueur (legataires/flotte.rs) : 16 cases de long (23 avant le 1er janvier 2027 ; demandé :
    // « réduit en taille de 30% environ »), au-dessus de tout ce qui vole, 31 canons de quatre sortes (rayon de proue, batteries,
    // canons de flanc, antiaérien) et huit vaisseaux d'attaque dans ses hangars (legataires/porteur.rs). Depuis le 31 décembre 2026 (demandé : « un énorme vaisseau […] il doit être très cher ») ; avant :
    // 24 000 PV, bouclier 12 000, rayon 1 350, 6 000 M 12 000 E, 450 s, le rayon seul. Les 12 000 M et les 12 minutes ont
    // été choisis par l'utilisateur ; l'énergie reste au double de la masse.
    UnitDef { key: "l_amiral", name: "Vaisseau amiral", layer: Layer::Air, hp: 180000, speed: 35, radius: 1820, weapons: &[178, 191, 191, 191, 191, 191, 191, 191, 191, 192, 192, 192, 192, 192, 192, 192, 192, 192, 192, 193, 193, 193, 193, 193, 193, 193, 193, 193, 193, 193, 193], vision: 54, radar: 80, cost: &[(MASSE, 12000), (ENERGIE, 24000)], build: 720, factory: FactoryKind::Air, shield_hp: 30000, tier: 6, tech: T_L_AMIRAL, altitude: 4608, race: RACE_LEGAT, ..UD },
    // Anciens : bâtiment de dalle (legataires/batiments.rs), posé par la Cité sur la dalle bâtie ; jamais fabriqué
    UnitDef { key: "l_dalle", name: "Bâtiment de dalle", layer: Layer::Hover, hp: 3000, speed: 0, radius: 320, factory: FactoryKind::None, build: 1, tier: 1, race: RACE_LEGAT, ..UD },
    // Anciens : char flottant (lourd, au sol seulement : legataires/modes.rs) et vaisseau de colonisation, qui fonde un
    // avant-poste (legataires/avant_postes.rs)
    UnitDef { key: "l_char", name: "Char flottant", layer: Layer::Land, hp: 5000, speed: 45, radius: 340, weapons: &[184, 184], vision: 26, cost: &[(MASSE, 570), (ENERGIE, 780)], build: 100, factory: FactoryKind::Air, shield_hp: 2500, tier: 4, tech: T_L_CHARS, race: RACE_LEGAT, ..UD },
    UnitDef { key: "l_colon", name: "Vaisseau de colonisation", layer: Layer::Air, hp: 3000, speed: 50, radius: 380, vision: 28, radar: 30, cost: &[(MASSE, 600), (ENERGIE, 1200)], build: 120, factory: FactoryKind::Air, shield_hp: 1500, tier: 5, tech: T_L_AVANT_POSTES, altitude: 2816, race: RACE_LEGAT, ..UD },
]);

/// Vitesse d'une unité en sous-unités par tick.
#[inline]
pub fn unit_speed(kind: u16) -> i32 {
    UNITS[kind as usize].speed * TILE / 200
}

/// Unités qu'une entrée de file d'usine fait naître : la portée d'un organisme de la Souche, sinon une.
#[inline]
pub fn batch(kind: u16) -> u16 {
    UNITS[kind as usize].litter.max(1) as u16
}

/// Temps de ponte d'une portée (ticks) : presque rien, ce sont les œufs qui paient et prennent leur temps.
pub const LAY_TICKS: u32 = 20;

/// Durée d'une entrée de file d'usine, en ticks à puissance nominale : le temps de fabrication de
/// l'unité, ou la ponte d'une portée.
#[inline]
pub fn factory_ticks(kind: u16) -> u32 {
    let d = &UNITS[kind as usize];
    if d.litter > 0 {
        LAY_TICKS
    } else {
        d.build as u32 * 20
    }
}

#[inline]
pub fn bdef(kind: u16) -> &'static BuildingDef {
    &BUILDINGS[kind as usize]
}

/// Fonderie et raffinerie nomades des Transhumants : chaque ressource brute d'une recette compte double (une
/// plaque de fer coûte deux minerais, un carburant quatre hydrocarbures). Leur économie est plus gourmande que
/// celle des Industriels ; la foreuse nomade, plus puissante, l'alimente et use ses gisements d'autant plus vite.
pub const RAW_MULT_TRANSH: u8 = 2;

/// Assembleur nomade des Transhumants (et l'Arche déployée qui en tient lieu) : un engrenage en 3 s au lieu de 1 s
/// (30 décembre 2026, demandé par l'utilisateur : « la production d'engrenage est beaucoup trop performante pour le
/// transhumant »). À 1 s, un seul assembleur en sortait 60 par minute et mangeait 120 plaques de fer, ce que fondent
/// quatre fonderies nomades nourries par six foreuses : il changeait en 4 minutes tout le fer du départ en engrenages
/// (mission 2 de la campagne : 431 plaques, 221 engrenages qui ont dormi dans la soute, plus une plaque pour le reste).
/// À 3 s : 20 par minute pour 40 plaques, ce que donnent deux foreuses (80 minerais).
pub const GEAR_TIME_TRANSH: u8 = 3;

/// Assembleur nomade : deux câbles en 2 s au lieu de 0,5 s (31 décembre 2026, demandé par l'utilisateur : « la
/// production de cable doit être largement ralentie »). À 0,5 s, un assembleur en sortait 240 par minute et mangeait
/// 120 plaques de cuivre, ce que fondent quatre fonderies nomades : dans une escarmouche de l'utilisateur, 658 câbles
/// à 15 minutes, dont 568 en stock, et plus une plaque de cuivre à 25 minutes. À 2 s : 60 par minute pour 30 plaques de
/// cuivre (une fonderie nomade à plein), de quoi faire 20 circuits par minute, le rythme de l'assembleur d'engrenages.
pub const CABLE_TIME_TRANSH: u8 = 4;

/// Recettes lentes de l'assembleur nomade (et de l'Arche déployée qui en tient lieu) : engrenages et câbles.
pub const SLOW_TRANSH: &[(u8, u8)] = &[(GEAR, GEAR_TIME_TRANSH), (CABLE, CABLE_TIME_TRANSH)];

/// Durée (ticks à la vitesse 100) de la recette `r` dans un bâtiment de type `kind` : celle de `RECIPES`, multipliée
/// par le `craft_slow` du bâtiment pour son produit (assembleur nomade : engrenages, câbles). Même règle que `recipeIn`
/// côté client.
#[inline]
pub fn craft_time(kind: u16, r: usize) -> u32 {
    let rec = &RECIPES[r];
    let slow = bdef(kind).craft_slow.iter().find(|s| s.0 == rec.output.0).map_or(1, |s| s.1);
    rec.time as u32 * slow as u32
}

/// Quantité de l'ingrédient `(it, n)` d'une recette pour une fabrication dans un bâtiment de type `kind` : `n`,
/// multiplié par `raw_mult` pour une ressource brute.
#[inline]
pub fn input_need(kind: u16, (it, n): (u8, u8)) -> u16 {
    if is_raw(it) {
        n as u16 * bdef(kind).raw_mult as u16
    } else {
        n as u16
    }
}
#[inline]
pub fn udef(kind: u16) -> &'static UnitDef {
    &UNITS[kind as usize]
}

/// Valeur de recyclage d'une épave : moitié du coût ramené en plaques de fer et acier.
pub fn wreck_value(cost: &[(u8, u16)]) -> (i32, i32) {
    let mut iron = 0i32;
    let mut steel = 0i32;
    for &(it, n) in cost {
        let n = n as i32;
        match it {
            STEEL | ENGINE | AMMO | COMPOSITE => steel += n,
            _ => iron += n,
        }
    }
    ((iron / 2).max(1), steel / 2)
}

// ---------- Export JSON pour le client ----------

/// Règles de débit qui ne sont pas dans les tables (wiki en ligne, `packages/client/src/wiki/calc.ts`) : ticks par
/// objet extrait, débit des gisements de minerai (‰), foreuse nomade sur gisement neuf (×), puits d'hydrocarbure
/// (réserve, plancher ‰), contenu des gisements de minerai par niveau de Forage profond et facteur du fer, puretés
/// (%), bornes de la cadence (%).
pub fn prod_json() -> String {
    use crate::map::{PURITY_IMPURE, PURITY_NORMAL, PURITY_PURE};
    let reserve: Vec<String> = crate::gisements::ORE_RESERVE.iter().map(|r| r.to_string()).collect();
    format!(
        "{{\"extractTicks\":{},\"oreSpeed\":{},\"drillFresh\":{},\"wellReserve\":{},\"wellFloor\":{},\"oreReserve\":[{}],\"ironFactor\":{},\"purity\":[{},{},{}],\"clock\":[{},{}]}}",
        crate::buildings::EXTRACT_TICKS,
        crate::gisements::ORE_SPEED,
        crate::transhumants::DRILL_FRESH,
        crate::puits::WELL_RESERVE,
        crate::puits::WELL_FLOOR,
        reserve.join(","),
        crate::gisements::IRON_FACTOR,
        PURITY_IMPURE,
        PURITY_NORMAL,
        PURITY_PURE,
        crate::buildings::CLOCK_MIN,
        crate::buildings::CLOCK_MAX
    )
}
fn js(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 2);
    o.push('"');
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            _ => o.push(c),
        }
    }
    o.push('"');
    o
}
fn cost_js(c: &[(u8, u16)]) -> String {
    let v: Vec<String> = c.iter().map(|(i, n)| format!("[{},{}]", i, n)).collect();
    format!("[{}]", v.join(","))
}

pub fn data_json() -> String {
    let mut s = format!("{{{},\"items\":[", crate::ameliorations::mods_json());
    for (i, it) in ITEMS.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str(&format!("{{\"key\":{},\"name\":{},\"color\":{}}}", js(it.key), js(it.name), it.color));
    }
    s.push_str(&format!("],{},\"maps\":{},\"races\":[", crate::familles::json(), crate::cartes::maps_json()));
    for (i, r) in RACES.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str(&format!("{{\"key\":{},\"name\":{},\"desc\":{}}}", js(r.key), js(r.name), js(r.desc)));
    }
    s.push_str("],\"recipes\":[");
    for (i, r) in RECIPES.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let ins: Vec<String> = r.inputs.iter().map(|(a, b)| format!("[{},{}]", a, b)).collect();
        s.push_str(&format!(
            "{{\"key\":{},\"crafter\":{},\"inputs\":[{}],\"output\":[{},{}],\"time\":{},\"tech\":{}}}",
            js(r.key), r.crafter as u8, ins.join(","), r.output.0, r.output.1, r.time, r.tech
        ));
    }
    s.push_str("],\"weapons\":[");
    for (i, w) in WEAPONS.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str(&format!(
            "{{\"dmg\":{},\"range\":{},\"cooldown\":{},\"proj\":{},\"aoe\":{},\"mask\":{},\"salvo\":{},\"sustain\":{},\"minRange\":{},\"fam\":{},\"tactical\":{},\"speed\":{},\"spread\":{},\"spin\":{},\"fast\":{},\"drone\":{},\"onde\":{}}}",
            w.dmg, w.range, w.cooldown, w.proj as u8, w.aoe, w.mask, w.salvo, w.sustain, w.min_range, crate::familles::family(i as u8).map_or(-1, |f| f as i32), tactical_missile(i as u8), w.speed, w.spread, w.spin, crate::combat::spin_cooldown(w, w.spin), i == W_DRONE, i == W_L_DISRUPT as usize
        ));
    }
    s.push_str("],\"techs\":[");
    for (i, t) in TECHS.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let p: Vec<String> = t.prereq.iter().map(|x| x.to_string()).collect();
        s.push_str(&format!(
            "{{\"key\":{},\"name\":{},\"tier\":{},\"count\":{},\"time\":{},\"prereq\":[{}],\"desc\":{},\"race\":{},\"excl\":{},\"also\":{}}}",
            js(t.key), js(t.name), t.tier, t.count, t.time, p.join(","), js(t.desc), t.race, t.excl, t.also
        ));
    }
    s.push_str("],\"buildings\":[");
    for (i, b) in BUILDINGS.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str(&format!(
            "{{\"key\":{},\"name\":{},\"w\":{},\"h\":{},\"hp\":{},\"powerUse\":{},\"powerProd\":{},\"cost\":{},\"build\":{},\"tech\":{},\"cls\":{},\"speed\":{},\"crafter\":{},\"factory\":{},\"weapon\":{},\"supply\":{},\"connect\":{},\"radar\":{},\"shieldR\":{},\"deposit\":{},\"water\":{},\"passable\":{},\"reach\":{},\"collect\":{},\"race\":{},\"rawMult\":{},\"craftSlow\":[{}]}}",
            js(b.key), js(b.name), b.size.0, b.size.1, b.hp, b.power_use, b.power_prod, cost_js(b.cost), b.build, b.tech,
            b.class as u8, b.speed, b.crafter as u8, b.factory as u8, b.weapon, b.supply, b.connect, b.radar, b.shield_r, b.deposit, b.water, b.passable, b.reach, b.collect, b.race, b.raw_mult, b.craft_slow.iter().map(|s| format!("[{},{}]", s.0, s.1)).collect::<Vec<_>>().join(",")
        ));
    }
    s.push_str("],\"units\":[");
    for (i, u) in UNITS.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let ws: Vec<String> = u.weapons.iter().map(|x| x.to_string()).collect();
        // Souche : forme supérieure (métamorphose), la vétérance exigée et sa durée (ticks)
        let morph = crate::metamorphose::target_of(i as u16);
        s.push_str(&format!(
            "{{\"key\":{},\"name\":{},\"layer\":{},\"hp\":{},\"speed\":{},\"radius\":{},\"weapons\":[{}],\"vision\":{},\"radar\":{},\"cost\":{},\"build\":{},\"tech\":{},\"factory\":{},\"buildPower\":{},\"carry\":{},\"drones\":{},\"supply\":{},\"hold\":{},\"shieldR\":{},\"tier\":{},\"altitude\":{},\"race\":{},\"commander\":{},\"bio\":{},\"deploys\":{},\"litter\":{},\"strides\":{},\"egg\":{},\"turret\":{},\"car\":{},\"chrysalis\":{},\"evolves\":{},\"morphLevel\":{},\"morphTime\":{},\"flevel\":{},\"rail\":{},\"thirst\":{},\"cat\":{},\"vetWeapons\":[{}],\"droneBay\":{},\"cabin\":{},\"techGun\":{},\"power\":{}}}",
            js(u.key), js(u.name), u.layer as u8, u.hp, u.speed, u.radius, ws.join(","), u.vision, u.radar, cost_js(u.cost), u.build, u.tech,
            u.factory as u8, u.build_power, u.carry, u.drones, u.supply, u.hold, u.shield_r, u.tier, u.altitude, u.race, u.commander, u.bio, if u.deploys == NO_KIND { -1 } else { u.deploys as i32 }, u.litter, u.strides, matches!(i as u16, U_EGG_S | U_EGG_M | U_EGG_L), crate::ameliorations::is_turret(i as u16), crate::convoi::is_car(i as u16),
            crate::metamorphose::is_chrysalis(i as u16),
            morph.map_or(-1, |t| t as i32),
            morph.map_or(0, crate::metamorphose::level),
            morph.map_or(0, crate::metamorphose::duration),
            if u.race == RACE_LEGAT { crate::legataires::hangars_needed(i as u16) } else { factory_level_needed(i as u16) },
            crate::trains::is_rail_car(i as u16),
            crate::eau::thirst_of(i as u16),
            crate::familles::unit_category(i as u16) as u8,
            if i as u16 == U_SPITTER { (0..=crate::world::MAX_LVL).map(|l| spitter_weapon(l).to_string()).collect::<Vec<_>>().join(",") } else { String::new() },
            crate::legataires::munitions::bay_json(i as u16),
            crate::units::carry_of(i as u16),
            if i as u16 == crate::legataires::disrupteur::CARRIER { format!("[{},{}]", T_L_DISRUPTEUR, W_L_DISRUPT) } else { "null".to_string() },
            tier_power_pct(u)
        ));
    }
    let carriers: Vec<String> = CARRIERS.iter().map(|c| format!("{{\"capacity\":{},\"speed\":{},\"buffer\":{},\"cost\":{}}}", c.capacity, c.speed, c.buffer, cost_js(c.cost))).collect();
    let levels: Vec<String> = EXTRACTOR_LEVELS.iter().map(|l| format!("{{\"speed\":{},\"power\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.speed, l.power, cost_js(l.cost), l.tech, l.time)).collect();
    let furn: Vec<String> = FURNACE_LEVELS.iter().map(|l| format!("{{\"speed\":{},\"power\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.speed, l.power, cost_js(l.cost), l.tech, l.time)).collect();
    let gens: Vec<String> = GENERATOR_LEVELS.iter().map(|l| format!("{{\"prod\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.prod, cost_js(l.cost), l.tech, l.time)).collect();
    let mains: Vec<String> = MAIN_GENERATOR_LEVELS.iter().map(|l| format!("{{\"supply\":{},\"connect\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.supply, l.connect, cost_js(l.cost), l.tech, l.time)).collect();
    let broods: Vec<String> = BROOD_LEVELS.iter().map(|l| format!("{{\"litters\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.litters, cost_js(l.cost), l.tech, l.time)).collect();
    let flv: Vec<String> = FACTORY_LEVELS.iter().map(|ls| format!("[{}]", ls.iter().map(|l| format!("{{\"speed\":{},\"cost\":{},\"tech\":{},\"time\":{}}}", l.speed, cost_js(l.cost), l.tech, l.time)).collect::<Vec<_>>().join(","))).collect();
    // améliorations qui changent le modèle : [type, type visé, durée (s), coût (différence des prix)] ; les listes des
    // assembleurs et des murs en sont des extraits (client, bots)
    let kup = |f: &dyn Fn(u16) -> bool| -> Vec<String> {
        KIND_UPGRADES.iter().enumerate().filter(|(_, u)| f(u.0)).map(|(i, u)| format!("[{},{},{},{}]", u.0, u.1, u.2, cost_js(kind_upgrade_cost(i)))).collect()
    };
    let kinds = kup(&|_| true);
    let asm = kup(&|k| bdef(k).class == BClass::Crafter);
    let wup = kup(&|k| bdef(k).class == BClass::Wall);
    let wgates: Vec<String> = (0..BUILDINGS.len() as u16).filter(|&k| is_wall_gate(k)).map(|k| k.to_string()).collect();
    s.push_str(&format!(
        "],\"missileCost\":{},\"interceptorCost\":{},\"tacMissile\":{{\"cost\":{},\"time\":{},\"stock\":{},\"drones\":{},\"defenseRange\":{},\"defenseCooldown\":{}}},\"carriers\":[{}],\"extractorLevels\":[{}],\"furnaceLevels\":[{}],\"generatorLevels\":[{}],\"mainGeneratorLevels\":[{}],\"broodLevels\":[{}],\"deepBrood\":{},\"kindUpgrades\":[{}],\"assemblerUpgrades\":[{}],\"wallUpgrades\":[{}],\"wallGates\":[{}],\"reflectPct\":{},\"gateOpenTicks\":{},\"factoryLevels\":[[],{}],\"depot\":{{\"cap\":[{},{}],\"upgradeCost\":{},\"upgradeTech\":{},\"upgradeTime\":{},\"maxFilters\":{},\"droneCap\":{},\"droneSpeed\":{},\"factoryDrones\":{},\"factorySupply\":{},\"near\":{},\"relayRange\":{},\"relayLink\":{},\"relayDrones\":{}}},\"fuel\":{{\"hydrocarbon\":{},\"refined\":{},\"cell\":{},\"tankUnits\":{}}},\"prod\":{},\"chimera\":{},\"citeGuns\":{},\"shipParts\":{}}}",
        cost_js(MISSILE_COST),
        cost_js(INTERCEPTOR_COST),
        cost_js(TAC_MISSILE_COST),
        TAC_MISSILE_TIME,
        TAC_MISSILE_STOCK,
        TAC_LAUNCHER_DRONES,
        TAC_DEFENSE_RANGE,
        TAC_DEFENSE_COOLDOWN,
        carriers.join(","),
        levels.join(","),
        furn.join(","),
        gens.join(","),
        mains.join(","),
        broods.join(","),
        crate::ponte::DEEP_BROOD,
        kinds.join(","),
        asm.join(","),
        wup.join(","),
        wgates.join(","),
        REFLECT_PCT,
        crate::buildings::GATE_OPEN_TICKS,
        flv.join(","),
        DEPOT_CAP[0],
        DEPOT_CAP[1],
        cost_js(DEPOT_UPGRADE_COST),
        DEPOT_UPGRADE_TECH,
        DEPOT_UPGRADE_TIME,
        MAX_FILTERS,
        DRONE_CAP,
        DRONE_SPEED,
        FACTORY_DRONES,
        FACTORY_SUPPLY,
        NEAR_SUPPLY,
        RELAY_RANGE,
        RELAY_LINK,
        RELAY_DRONES,
        FUEL_HYDROCARBON,
        FUEL_REFINED,
        FUEL_CELL,
        FUEL_TANK_UNITS,
        prod_json(),
        crate::chimere::data_json(),
        crate::legataires::batiments::guns_json(),
        crate::composants::data_json()
    ));
    s
}
