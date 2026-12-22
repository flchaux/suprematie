//! Table des améliorations des Transhumants, et des évolutions de la Cité des Anciens : emplacements, effets, coûts
//! (voir ameliorations.rs). L'indice d'une amélioration est sauvegardé : toute nouvelle amélioration va à la fin.

use crate::data::*;

// ---------- emplacements ----------
pub const SLOT_ARM: u8 = 0;
pub const SLOT_HULL: u8 = 1;
pub const SLOT_DECK: u8 = 2;
pub const SLOT_DRIVE: u8 = 3;
pub const SLOT_SUPPORT: u8 = 4;
/// Emplacements de l'Arche : (clé, nom, icône de l'interface).
pub const ARK_SLOTS: [(&str, &str, &str); 5] = [
    ("arm", "Armement", "mod_gun"),
    ("hull", "Coque", "mod_plate"),
    ("deck", "Pont", "mod_turret"),
    ("drive", "Mobilité", "mod_engine"),
    ("support", "Soutien", "mod_repair"),
];
/// Emplacements d'une unité de combat.
pub const SLOT_FRAME: u8 = 1;
pub const SLOT_KIT: u8 = 2;
pub const UNIT_SLOTS: [(&str, &str, &str); 3] = [("arm", "Arme", "mod_gun"), ("frame", "Châssis", "mod_engine"), ("kit", "Équipement", "mod_fit")];
/// Emplacements du Gardian : ceux d'une unité de combat, plus ses épaules (une arme en plus de la sienne).
pub const SLOT_SHOULDER: u8 = 3;
pub const HERDER_SLOTS: [(&str, &str, &str); 4] = [UNIT_SLOTS[0], UNIT_SLOTS[1], UNIT_SLOTS[2], ("shoulder", "Épaules", "mod_rockets")];
/// Emplacements d'un module (et de son chenillard).
pub const SLOT_SPEC: u8 = 1;
pub const MODULE_SLOTS: [(&str, &str, &str); 2] = [("yield", "Rendement", "mod_fast"), ("spec", "Spécialité", "mod_fit")];
/// Troisième emplacement du générateur nomade (et de son chenillard) : lignes (poteaux relais en plus).
pub const SLOT_LINES: u8 = 2;
pub const GEN_SLOTS: [(&str, &str, &str); 3] = [MODULE_SLOTS[0], MODULE_SLOTS[1], ("lines", "Lignes", "energy")];
/// Troisième emplacement de l'atelier (et de son chenillard) : rayons tracteurs de son mécano (épaves tractées à la fois).
pub const SLOT_TOW: u8 = 2;
pub const SHOP_SLOTS: [(&str, &str, &str); 3] = [MODULE_SLOTS[0], MODULE_SLOTS[1], ("tow", "Tracteur", "mod_hook")];
/// Emplacement unique d'un chariot de convoi.
pub const ONE_SLOT: (&str, &str, &str) = ("fit", "Aménagement", "mod_fit");

/// Emplacements du chariot bouclier : émetteur (rayon, ou bulle réfléchissante), accumulateurs (points), régénérateurs (recharge).
pub const SHIELD_SLOTS: [(&str, &str, &str); 3] = [("emitter", "Émetteur", "mod_shield"), ("cells", "Accumulateurs", "mod_cells"), ("regen", "Régénérateurs", "mod_fast")];

/// Emplacements de la Cité des Anciens (ses évolutions, voir legataires.rs) : défense (bulle), capteurs (radar et
/// vision), structure (blindage, réparation).
///
/// Puis les extensions (`SLOT_CITE_EXT`), et trois emplacements débloqués par la recherche : armes (trois paliers qui
/// s'ajoutent), moteurs, soute à drones. Il en reste un de libre (huit au plus dans `mods`).
pub const CITE_SLOTS: [(&str, &str, &str); 7] = [
    ("defense", "Défense", "mod_shield"),
    ("sensors", "Capteurs", "mod_radar"),
    ("structure", "Structure", "mod_plate"),
    ("extensions", "Extensions", "mod_dalle"),
    ("arms", "Armes", "mod_gun"),
    ("engines", "Moteurs", "mod_engine"),
    ("drones", "Soute", "mod_hold"),
];
/// Emplacement des extensions de la Cité : ses six paliers sont les dalles ajoutées au bout des branches (voir
/// legataires::stage).
pub const SLOT_CITE_EXT: u8 = 3;

/// Emplacements d'un porteur (type d'unité ; pour un module : son chenillard).
pub fn slots(host: u16) -> &'static [(&'static str, &'static str, &'static str)] {
    if host == U_CITE {
        &CITE_SLOTS
    } else if host == U_ARK {
        &ARK_SLOTS
    } else if host == U_T_CART {
        std::slice::from_ref(&ONE_SLOT)
    } else if host == U_SHIELD_CART {
        &SHIELD_SLOTS
    } else if host == U_HERDER {
        &HERDER_SLOTS
    } else if host == U_CH_GENERATOR {
        &GEN_SLOTS
    } else if host == U_CH_WORKSHOP {
        &SHOP_SLOTS
    } else if udef(host).deploys != NO_KIND {
        &MODULE_SLOTS
    } else {
        &UNIT_SLOTS
    }
}

pub struct ModDef {
    pub key: &'static str,
    pub name: &'static str,
    /// effet chiffré, montré dans l'infobulle
    pub desc: &'static str,
    /// icône de l'interface (Icon.svelte)
    pub icon: &'static str,
    /// unité qui la porte (pour un module : son chenillard)
    pub host: u16,
    pub slot: u8,
    /// palier dans sa branche (1 : le premier)
    pub rank: u8,
    /// palier précédent, exigé et remplacé (0 : aucun)
    pub base: u8,
    pub tech: u8,
    pub cost: &'static [(u8, u16)],
    pub releves: u16,
    /// durée de l'installation (s)
    pub time: u16,
    // effets d'une unité, additionnés d'un emplacement à l'autre (l'Arche a ses propres règles) :
    /// vitesse (%), dégâts subis en moins (%), points de vie regagnés par seconde (‰)
    pub speed: i16,
    pub armor: i16,
    pub regen: u16,
    /// radar, vision (cases ; 0 : ceux de l'unité), bouclier (rayon en cases, points)
    pub radar: i16,
    pub vision: i16,
    pub shield: (i32, i32),
    /// camouflée à l'arrêt (voir ameliorations::hidden), butin (% de plus), déploiement et repli deux fois plus rapides
    pub cloak: bool,
    pub loot: u16,
    pub quick: bool,
}

// ---------- améliorations (indices dans MODS) ----------
// Arche : armement
pub const M_W_SIEGE: u8 = 1;
pub const M_W_FLAME: u8 = 2;
pub const M_W_ROCKETS: u8 = 3;
pub const M_W_RAIL: u8 = 4;
pub const M_W_FLAK: u8 = 5;
// Arche : coque
pub const M_PLATE1: u8 = 6;
pub const M_PLATE2: u8 = 7;
pub const M_REACTIVE: u8 = 8;
pub const M_SHIELD1: u8 = 9;
pub const M_SHIELD2: u8 = 10;
pub const M_SHIELD3: u8 = 11;
// Arche : pont
pub const M_TURRETS1: u8 = 12;
pub const M_TURRETS2: u8 = 13;
pub const M_TURRETS3: u8 = 14;
pub const M_WORKSHOP: u8 = 15;
pub const M_HOLDS: u8 = 16;
// Arche : mobilité
pub const M_ENGINE1: u8 = 17;
pub const M_ENGINE2: u8 = 18;
pub const M_SPUR: u8 = 19;
pub const M_BOOST: u8 = 20;
// Arche : soutien
pub const M_REPAIR: u8 = 21;
pub const M_RADAR: u8 = 22;
pub const M_JAMMER: u8 = 23;
pub const M_DYNAMO: u8 = 24;
pub const M_LOOT: u8 = 25;
// modules
pub const M_DRILL_FAST: u8 = 26;
pub const M_DRILL_CLEAN: u8 = 27;
pub const M_FURNACE_FAST: u8 = 28;
pub const M_FURNACE_YIELD: u8 = 29;
pub const M_ASM_FAST: u8 = 30;
pub const M_ASM_THRIFT: u8 = 31;
pub const M_REF_FAST: u8 = 32;
pub const M_REF_CRACK: u8 = 33;
pub const M_GEN_BIG: u8 = 34;
pub const M_GEN_LEAN: u8 = 35;
pub const M_HOLD_BIG: u8 = 36;
pub const M_HOLD_ARMOR: u8 = 37;
pub const M_LAB_FAST: u8 = 38;
pub const M_LAB_FIELD: u8 = 39;
pub const M_SHOP_FAST: u8 = 40;
pub const M_SHOP_VETS: u8 = 41;
/// Radar (cases) de l'Arche.
pub const ARK_RADAR: i32 = 70;
/// Radar (cases) du laboratoire nomade à antenne.
pub const LAB_RADAR: i32 = 40;
pub const M_BASTION_LONG: u8 = 42;
pub const M_BASTION_SHIELD: u8 = 43;
// unités
pub const M_CART_BIG: u8 = 44;
pub const M_CART_FAST: u8 = 45;
pub const M_TRACKER_RADAR: u8 = 46;
pub const M_TRACKER_TURBO: u8 = 47;
pub const M_RIDER_TWIN: u8 = 48;
pub const M_RIDER_PLATE: u8 = 49;
pub const M_HARROW_LONG: u8 = 50;
pub const M_HARROW_MIXED: u8 = 51;
pub const M_GUN_LONG: u8 = 52;
pub const M_GUN_CLUSTER: u8 = 53;
pub const M_RAM_PLATE: u8 = 54;
pub const M_RAM_HOOK: u8 = 55;
// unités, suite : arme, châssis, équipement
pub const M_TRACKER_GUN: u8 = 56;
pub const M_TRACKER_ROCKET: u8 = 57;
pub const M_TRACKER_PLATE: u8 = 58;
pub const M_TRACKER_NET: u8 = 59;
pub const M_TRACKER_SCOPE: u8 = 60;
pub const M_RIDER_LONG: u8 = 61;
pub const M_RIDER_FLAME: u8 = 62;
pub const M_RIDER_ENGINE: u8 = 63;
pub const M_RIDER_REPAIR: u8 = 64;
pub const M_RIDER_LOOT: u8 = 65;
pub const M_HARROW_MISSILE: u8 = 66;
pub const M_HARROW_PLATE: u8 = 67;
pub const M_HARROW_ENGINE: u8 = 68;
pub const M_HARROW_RADAR: u8 = 69;
pub const M_HARROW_SHIELD: u8 = 70;
pub const M_GUN_FAST: u8 = 71;
pub const M_GUN_PLATE: u8 = 72;
pub const M_GUN_ENGINE: u8 = 73;
pub const M_GUN_NET: u8 = 74;
pub const M_GUN_SPOTTER: u8 = 75;
pub const M_RAM_SAW: u8 = 76;
pub const M_RAM_FLAME: u8 = 77;
pub const M_RAM_ENGINE: u8 = 78;
pub const M_RAM_REPAIR: u8 = 79;
pub const M_RAM_SHIELD: u8 = 80;
// modules, suite : spécialité
pub const M_DRILL_QUICK: u8 = 81;
pub const M_DRILL_DEEP: u8 = 82;
pub const M_FURNACE_QUICK: u8 = 83;
pub const M_FURNACE_LEAN: u8 = 84;
pub const M_ASM_LEAN: u8 = 85;
pub const M_ASM_ARMOR: u8 = 86;
pub const M_REF_LEAN: u8 = 87;
pub const M_REF_ARMOR: u8 = 88;
pub const M_GEN_TANK: u8 = 89;
/// (indice des anciens « Câbles longs », de la spécialité : voir ameliorations::convert_gen_poles)
pub const M_GEN_LINES1: u8 = 90;
pub const M_HOLD_CRANE: u8 = 91;
pub const M_HOLD_QUICK: u8 = 92;
pub const M_LAB_ANTENNA: u8 = 93;
pub const M_LAB_QUICK: u8 = 94;
pub const M_SHOP_REPAIR: u8 = 95;
pub const M_SHOP_QUICK: u8 = 96;
pub const M_BASTION_FLAK: u8 = 97;
pub const M_BASTION_ARMOR: u8 = 98;
// robots : Mâtin et Berger (voir troupeau.rs)
pub const M_MASTIFF_CRUSHER: u8 = 99;
pub const M_MASTIFF_GUN: u8 = 100;
pub const M_MASTIFF_GRAPPLE: u8 = 101;
pub const M_MASTIFF_LEAP: u8 = 102;
pub const M_MASTIFF_PLATE: u8 = 103;
pub const M_MASTIFF_SLAT: u8 = 104;
pub const M_MASTIFF_SENSORS: u8 = 105;
pub const M_MASTIFF_SHOCK: u8 = 106;
pub const M_MASTIFF_NANITES: u8 = 107;
pub const M_SHEPHERD_ARC: u8 = 108;
pub const M_SHEPHERD_MORTAR: u8 = 109;
pub const M_SHEPHERD_PLASMA: u8 = 110;
pub const M_SHEPHERD_LEGS: u8 = 111;
pub const M_SHEPHERD_PLATE: u8 = 112;
pub const M_SHEPHERD_REACTIVE: u8 = 113;
pub const M_SHEPHERD_RELAY: u8 = 114;
pub const M_SHEPHERD_BAY: u8 = 115;
pub const M_SHEPHERD_SHIELD: u8 = 116;
// chariot bouclier (voir bouclier.rs) : émetteur, accumulateurs, régénérateurs
pub const M_SC_WIDE1: u8 = 117;
pub const M_SC_WIDE2: u8 = 118;
pub const M_SC_WIDE3: u8 = 119;
pub const M_SC_MIRROR: u8 = 120;
pub const M_SC_CELLS1: u8 = 121;
pub const M_SC_CELLS2: u8 = 122;
pub const M_SC_CELLS3: u8 = 123;
pub const M_SC_REGEN1: u8 = 124;
pub const M_SC_REGEN2: u8 = 125;
// générateur nomade : lignes, second palier
pub const M_GEN_LINES2: u8 = 126;
// atelier : rayons tracteurs du mécano (voir mecano.rs)
pub const M_SHOP_TOW1: u8 = 127;
pub const M_SHOP_TOW2: u8 = 128;
// Bouvier : arme, châssis, équipement (voir troupeau.rs)
pub const M_DROVER_ROTARY: u8 = 129;
pub const M_DROVER_BREACH: u8 = 130;
pub const M_DROVER_ROCKETS: u8 = 131;
pub const M_DROVER_PLATE: u8 = 132;
pub const M_DROVER_SERVO: u8 = 133;
pub const M_DROVER_REACTIVE: u8 = 134;
pub const M_DROVER_REPAIR: u8 = 135;
pub const M_DROVER_SHIELD: u8 = 136;
pub const M_DROVER_SCOPE: u8 = 137;
// Gardian : arme, châssis, équipement, épaules
pub const M_HERDER_RAIL: u8 = 138;
pub const M_HERDER_REVOLVER: u8 = 139;
pub const M_HERDER_FLAME: u8 = 140;
pub const M_HERDER_PLATE: u8 = 141;
pub const M_HERDER_REACTIVE: u8 = 142;
pub const M_HERDER_DRIVE: u8 = 143;
pub const M_HERDER_SHIELD: u8 = 144;
pub const M_HERDER_NANITES: u8 = 145;
pub const M_HERDER_RADAR: u8 = 146;
pub const M_HERDER_ROCKETS: u8 = 147;
pub const M_HERDER_FLAK: u8 = 148;
pub const M_HERDER_MORTAR: u8 = 149;
// générateur nomade : spécialité, turbine à vapeur (sur un geyser, voir ameliorations::steam)
pub const M_GEN_STEAM: u8 = 150;
// droïde roulant nomade
pub const M_DROID_TWIN: u8 = 151;
pub const M_DROID_HEAVY: u8 = 152;
pub const M_DROID_PLATE: u8 = 153;
pub const M_DROID_MOTOR: u8 = 154;
pub const M_DROID_SHIELD: u8 = 155;
pub const M_DROID_QUICK: u8 = 156;
pub const M_DROID_REPAIR: u8 = 157;
// fumigènes du pisteur et du cavalier (famille Camouflage ; voir guerilla.rs)
pub const M_TRACKER_SMOKE: u8 = 158;
pub const M_RIDER_SMOKE: u8 = 159;
// lacs de lave (voir lave.rs) : spécialités de la foreuse et du générateur nomades posés sur la lave, patins du chariot
pub const M_DRILL_LAVA: u8 = 160;
pub const M_GEN_LAVA: u8 = 161;
pub const M_CART_LAVA: u8 = 162;
// évolutions de la Cité des Anciens (payées sur le compte de masse et d'énergie, voir legataires.rs)
pub const M_CITE_BULLE1: u8 = 163;
pub const M_CITE_BULLE2: u8 = 164;
pub const M_CITE_CAPTEURS1: u8 = 165;
pub const M_CITE_CAPTEURS2: u8 = 166;
pub const M_CITE_COQUE1: u8 = 167;
pub const M_CITE_COQUE2: u8 = 168;
// extensions de la Cité : une dalle de plus au bout d'une branche par palier (voir legataires::stage)
pub const M_CITE_EXT1: u8 = 169;
pub const M_CITE_EXT6: u8 = 174;
// stades 7 à 18 : deuxième et troisième cercles de dalles, plus loin sur les mêmes branches
pub const M_CITE_EXT7: u8 = 175;
pub const M_CITE_EXT18: u8 = 186;
// stades 19 à 36 : trois rangs de dalles sur six branches intermédiaires, entre les branches des stades 1 à 18
pub const M_CITE_EXT19: u8 = 187;
pub const M_CITE_EXT36: u8 = 204;
// améliorations de la Cité débloquées par la recherche (22 décembre 2026) ; un palier garde les effets des précédents
pub const M_CITE_ARMES1: u8 = 205;
pub const M_CITE_ARMES2: u8 = 206;
pub const M_CITE_ARMES3: u8 = 207;
pub const M_CITE_MOTEURS: u8 = 208;
pub const M_CITE_SOUTE: u8 = 209;
pub const M_CITE_BULLE3: u8 = 210;
pub const M_CITE_COQUE3: u8 = 211;

/// Valeurs communes à toutes les améliorations (premier palier, sans recherche).
const MD: ModDef = ModDef {
    key: "none",
    name: "Rien",
    desc: "",
    icon: "",
    host: NO_KIND,
    slot: 0,
    rank: 1,
    base: 0,
    tech: 0,
    cost: &[],
    releves: 0,
    time: 0,
    speed: 0,
    armor: 0,
    regen: 0,
    radar: 0,
    vision: 0,
    shield: (0, 0),
    cloak: false,
    loot: 0,
    quick: false,
};

/// `md!(porteur, emplacement, clé, nom, icône, recherche, durée, relevés, [coût], effet)`, puis, pour un palier, son rang
/// et le palier précédent, ou après un « ; » les effets portés par la table (`speed: 40`…)
macro_rules! md {
    ($host:expr, $slot:expr, $key:expr, $name:expr, $icon:expr, $tech:expr, $time:expr, $rel:expr, [$($c:expr),*], $desc:expr; $($f:ident: $v:expr),+) => {
        ModDef { $($f: $v,)+ ..md!($host, $slot, $key, $name, $icon, $tech, $time, $rel, [$($c),*], $desc) }
    };
    ($host:expr, $slot:expr, $key:expr, $name:expr, $icon:expr, $tech:expr, $time:expr, $rel:expr, [$($c:expr),*], $desc:expr) => {
        ModDef { key: $key, name: $name, desc: $desc, icon: $icon, host: $host, slot: $slot, tech: $tech, cost: &[$($c),*], releves: $rel, time: $time, ..MD }
    };
    ($host:expr, $slot:expr, $key:expr, $name:expr, $icon:expr, $tech:expr, $time:expr, $rel:expr, [$($c:expr),*], $desc:expr, $rank:expr, $base:expr) => {
        ModDef { rank: $rank, base: $base, ..md!($host, $slot, $key, $name, $icon, $tech, $time, $rel, [$($c),*], $desc) }
    };
}

/// Les améliorations ; l'indice est sauvegardé : toute nouvelle amélioration va à la fin. (Un `static` : la table dépasse
/// la taille au-delà de laquelle Clippy refuse un tableau `const`, copié à chaque usage.)
#[rustfmt::skip]
pub static MODS: [ModDef; 212] = [
    MD,
    // ----- Arche : armement (remplace le canon d'origine : 120 dégâts par seconde à 24 cases) -----
    md!(U_ARK, SLOT_ARM, "ark_w_siege", "Canon lourd", "mod_gun", T_T_ARMORY, 40, 20, [(STEEL, 24), (GEAR, 12), (AMMO, 6)], "Remplace le canon : 164 dégâts/s en zone, portée 42 cases, pas à moins de 5."),
    md!(U_ARK, SLOT_ARM, "ark_w_flame", "Lance-flammes", "mod_flame", 0, 25, 10, [(IRON_PLATE, 40), (COPPER_PLATE, 20), (GEAR, 8)], "Remplace le canon : 187 dégâts/s en zone, portée 13 cases, +50 % contre le vivant."),
    md!(U_ARK, SLOT_ARM, "ark_w_rockets", "Batterie de roquettes", "mod_rockets", T_T_ARMORY, 40, 20, [(STEEL, 20), (GEAR, 10), (CIRCUIT, 8)], "Remplace le canon : 12 roquettes dispersées toutes les 6 s, portée 36 cases, pas à moins de 6."),
    md!(U_ARK, SLOT_ARM, "ark_w_rail", "Canon à rail", "mod_rail", T_T_RAIL, 70, 80, [(STEEL, 40), (PROCESSOR, 12), (ENERGY_CELL, 4)], "Remplace le canon : 180 dégâts/s sur une cible, portée 52 cases."),
    md!(U_ARK, SLOT_ARM, "ark_w_flak", "Batterie antiaérienne", "mod_flak", T_T_ARMORY, 40, 20, [(STEEL, 16), (GEAR, 12), (CIRCUIT, 10)], "S'ajoute au canon : 120 dégâts/s en zone contre l'air, portée 40 cases."),
    // ----- Arche : coque -----
    md!(U_ARK, SLOT_HULL, "ark_plate1", "Blindage", "mod_plate", 0, 30, 10, [(IRON_PLATE, 60), (STEEL, 10)], "Dégâts subis −15 %, vitesse −5 %."),
    md!(U_ARK, SLOT_HULL, "ark_plate2", "Blindage lourd", "mod_plate", T_T_BUBBLE, 50, 40, [(STEEL, 50), (GEAR, 10)], "Dégâts subis −30 %, vitesse −10 %.", 2, M_PLATE1),
    md!(U_ARK, SLOT_HULL, "ark_reactive", "Blindage réactif", "mod_reactive", T_T_BUBBLE, 45, 30, [(STEEL, 30), (AMMO, 16), (CIRCUIT, 6)], "Dégâts des obus, missiles, bombes et flammes −50 %."),
    md!(U_ARK, SLOT_HULL, "ark_shield1", "Bouclier de convoi", "mod_shield", T_T_BUBBLE, 45, 30, [(STEEL, 20), (CIRCUIT, 20), (COPPER_PLATE, 30)], "Bulle de 6 cases, 2 500 points. Brisée, elle revient après 10 s."),
    md!(U_ARK, SLOT_HULL, "ark_shield2", "Bouclier renforcé", "mod_shield", T_T_BUBBLE2, 60, 60, [(STEEL, 30), (PROCESSOR, 10), (WAFER, 10)], "Bulle de 8 cases, 5 000 points.", 2, M_SHIELD1),
    md!(U_ARK, SLOT_HULL, "ark_shield3", "Grande bulle", "mod_shield", T_T_CROWN, 90, 120, [(STEEL, 40), (PROCESSOR, 20), (ENERGY_CELL, 4)], "Bulle de 11 cases, 9 000 points.", 3, M_SHIELD2),
    // ----- Arche : pont -----
    md!(U_ARK, SLOT_DECK, "ark_turrets1", "Tourelle déployable", "mod_turret", 0, 25, 10, [(IRON_PLATE, 40), (GEAR, 12)], "1 tourelle à poser : mitrailleuse, antiaérienne ou mortier. Se reconstruit en 30 s."),
    md!(U_ARK, SLOT_DECK, "ark_turrets2", "Trio de tourelles", "mod_turret", T_T_MOUNTS, 45, 40, [(STEEL, 20), (GEAR, 20), (CIRCUIT, 8)], "3 tourelles déployables, en triangle autour de l'Arche.", 2, M_TURRETS1),
    md!(U_ARK, SLOT_DECK, "ark_turrets3", "Couronne de tourelles", "mod_turret", T_T_CROWN, 90, 120, [(STEEL, 60), (ENGINE, 9), (CIRCUIT, 30)], "9 tourelles déployables, en couronne autour de l'Arche.", 3, M_TURRETS2),
    md!(U_ARK, SLOT_DECK, "ark_workshop", "Atelier embarqué", "mod_workshop", T_T_ONBOARD, 50, 30, [(STEEL, 20), (GEAR, 20), (CIRCUIT, 10)], "L'Arche produit en roulant, sans énergie, à 60 % de la vitesse d'un atelier."),
    md!(U_ARK, SLOT_DECK, "ark_holds", "Soutes de pont", "mod_hold", T_T_ONBOARD, 30, 15, [(IRON_PLATE, 60), (STEEL, 10)], "Soute de l'Arche : 2 000 de chaque objet au lieu de 600."),
    // ----- Arche : mobilité -----
    md!(U_ARK, SLOT_DRIVE, "ark_engine1", "Moteurs", "mod_engine", 0, 25, 10, [(IRON_PLATE, 30), (GEAR, 14)], "Vitesse +25 %."),
    md!(U_ARK, SLOT_DRIVE, "ark_engine2", "Moteurs jumelés", "mod_engine", T_T_DRIVE, 45, 40, [(STEEL, 20), (ENGINE, 6)], "Vitesse +60 %.", 2, M_ENGINE1),
    md!(U_ARK, SLOT_DRIVE, "ark_spur", "Éperon", "mod_spur", T_T_DRIVE, 40, 25, [(STEEL, 36), (GEAR, 8)], "En roulant, écrase ce qu'elle touche au sol : 600 dégâts/s."),
    md!(U_ARK, SLOT_DRIVE, "ark_boost", "Surcharge", "mod_boost", T_T_DRIVE, 40, 30, [(STEEL, 16), (ENGINE, 4), (CIRCUIT, 10)], "Capacité : pendant 12 s, vitesse +60 % et cadence de tir +50 % ; recharge 90 s."),
    // ----- Arche : soutien -----
    md!(U_ARK, SLOT_SUPPORT, "ark_repair", "Bras réparateurs", "mod_repair", 0, 30, 10, [(IRON_PLATE, 30), (GEAR, 10), (CIRCUIT, 6)], "+1 % de points de vie par seconde à l'Arche, aux unités et modules à 10 cases, tant qu'elle ne se bat pas."),
    md!(U_ARK, SLOT_SUPPORT, "ark_radar", "Radar de crête", "mod_radar", T_T_RECON, 35, 30, [(COPPER_PLATE, 40), (CIRCUIT, 16)], "Radar de 70 cases, vision 40 cases au lieu de 30."),
    md!(U_ARK, SLOT_SUPPORT, "ark_jammer", "Brouilleur", "mod_jammer", T_T_RECON, 40, 30, [(STEEL, 16), (CIRCUIT, 20), (WAFER, 6)], "Cache du radar ennemi l'Arche et les alliés à 16 cases."),
    md!(U_ARK, SLOT_SUPPORT, "ark_dynamo", "Groupe électrogène", "mod_dynamo", T_T_ONBOARD, 35, 20, [(STEEL, 16), (GEAR, 12), (COPPER_PLATE, 40)], "À l'arrêt, pose un groupe de 500 kW sans combustible (zone de 8 cases)."),
    md!(U_ARK, SLOT_SUPPORT, "ark_loot", "Grues de pillage", "mod_loot", T_T_RECON, 35, 30, [(STEEL, 16), (GEAR, 16)], "Butin de 40 % au lieu de 25 %."),
    // ----- modules (gardées au repli et au déploiement) -----
    md!(U_CH_DRILL, 0, "drill_fast", "Foret à percussion", "mod_fast", T_T_FITTINGS, 20, 6, [(STEEL, 6), (GEAR, 6)], "Extraction +60 %, énergie +50 %, mais use le gisement deux fois plus vite."),
    md!(U_CH_DRILL, 0, "drill_clean", "Forage propre", "mod_lean", T_T_FITTINGS, 20, 6, [(IRON_PLATE, 16), (CIRCUIT, 3)], "N'use pas le gisement ; extraction −10 %."),
    md!(U_CH_FURNACE, 0, "furnace_fast", "Soufflerie", "mod_fast", T_T_FITTINGS, 20, 6, [(STEEL, 5), (GEAR, 5)], "Vitesse +60 %, énergie +60 %."),
    md!(U_CH_FURNACE, 0, "furnace_yield", "Four à récupération", "mod_yield", T_T_FITTINGS, 20, 6, [(IRON_PLATE, 16), (CIRCUIT, 4)], "Un produit de plus toutes les 4 fontes (rendement +25 %)."),
    md!(U_CH_ASSEMBLER, 0, "asm_fast", "Chaîne rapide", "mod_fast", T_T_FITTINGS, 20, 8, [(STEEL, 6), (GEAR, 8)], "Vitesse +50 %, énergie +50 %."),
    md!(U_CH_ASSEMBLER, 0, "asm_thrift", "Gabarits économes", "mod_yield", T_T_FITTINGS, 20, 8, [(IRON_PLATE, 20), (CIRCUIT, 4)], "Un cycle sur 5 ne consomme pas d'ingrédients."),
    md!(U_CH_REFINERY, 0, "ref_fast", "Colonne sous pression", "mod_fast", T_T_FITTINGS2, 25, 10, [(STEEL, 10), (CIRCUIT, 4)], "Vitesse +60 %, énergie +60 %."),
    md!(U_CH_REFINERY, 0, "ref_crack", "Craquage", "mod_yield", T_T_FITTINGS2, 25, 10, [(STEEL, 8), (GEAR, 8)], "Un produit de plus tous les 4 cycles (rendement +25 %)."),
    md!(U_CH_GENERATOR, 0, "gen_big", "Grosse turbine", "mod_fast", T_T_FITTINGS, 25, 8, [(STEEL, 8), (GEAR, 8)], "Production 1 000 kW au lieu de 600."),
    md!(U_CH_GENERATOR, 0, "gen_lean", "Turbine sobre", "mod_lean", T_T_FITTINGS, 25, 8, [(IRON_PLATE, 20), (CIRCUIT, 5)], "Brûle moitié moins de combustible ; zone électrique +3 cases."),
    md!(U_CH_HOLD, 0, "hold_big", "Soute profonde", "mod_hold", T_T_FITTINGS2, 25, 10, [(IRON_PLATE, 40), (STEEL, 8)], "1 500 de chaque objet au lieu de 600."),
    md!(U_CH_HOLD, 0, "hold_armor", "Soute blindée", "mod_plate", T_T_FITTINGS2, 25, 10, [(STEEL, 24)], "Dégâts subis −50 %, déployée ou repliée."),
    md!(U_CH_LAB, 0, "lab_fast", "Calculateur", "mod_fast", T_T_FITTINGS2, 25, 10, [(CIRCUIT, 12), (COPPER_PLATE, 20)], "Recherche +50 %, énergie +50 %."),
    md!(U_CH_LAB, 0, "lab_field", "Carnets de terrain", "mod_radar", T_T_FITTINGS2, 25, 10, [(CIRCUIT, 6), (GEAR, 8)], "2 relevés par palier au lieu de 3 ; sans relevés, en tire un par seconde."),
    md!(U_CH_WORKSHOP, 0, "shop_fast", "Double portique", "mod_fast", T_T_FITTINGS2, 35, 15, [(STEEL, 20), (GEAR, 20)], "Fabrication des unités +50 %, énergie +50 %."),
    md!(U_CH_WORKSHOP, 0, "shop_vets", "Cour de rodage", "mod_vet", T_T_FITTINGS2, 35, 15, [(STEEL, 16), (AMMO, 10)], "Ses unités sortent vétéranes (+10 % de points de vie, +5 % de dégâts)."),
    md!(U_CH_BASTION, 0, "bastion_long", "Canon long", "mod_gun", T_T_FITTINGS2, 30, 15, [(STEEL, 20), (CIRCUIT, 6)], "Portée 44 cases au lieu de 30, dégâts 170 au lieu de 160."),
    md!(U_CH_BASTION, 0, "bastion_shield", "Bastion à bouclier", "mod_shield", T_T_FITTINGS2, 30, 15, [(STEEL, 12), (CIRCUIT, 16)], "Bulle de 6 cases, 1 500 points, une fois déployé."),
    // ----- unités -----
    md!(U_T_CART, 0, "cart_big", "Remorque", "mod_hold", T_T_FITTINGS, 8, 2, [(IRON_PLATE, 10), (GEAR, 2)], "Cale de 40 objets au lieu de 20."),
    md!(U_T_CART, 0, "cart_fast", "Attelage léger", "mod_engine", T_T_FITTINGS, 8, 2, [(IRON_PLATE, 6), (GEAR, 4)], "Vitesse +60 %."; speed: 60),
    md!(U_TRACKER, SLOT_KIT, "tracker_radar", "Mât radar", "mod_radar", T_T_SENSORS, 10, 4, [(COPPER_PLATE, 8), (CIRCUIT, 3)], "Radar de 45 cases."; radar: 45),
    md!(U_TRACKER, SLOT_FRAME, "tracker_turbo", "Turbo", "mod_engine", T_T_ENGINES, 10, 4, [(GEAR, 4), (IRON_PLATE, 6)], "Vitesse +40 %."; speed: 40),
    md!(U_RIDER, 0, "rider_twin", "Canons jumelés", "mod_gun", T_T_GEAR, 12, 4, [(STEEL, 3), (GEAR, 2)], "Cadence de tir +55 %."),
    md!(U_RIDER, SLOT_FRAME, "rider_plate", "Blindage d'appoint", "mod_plate", T_T_GEAR, 12, 4, [(STEEL, 4)], "Dégâts subis −30 %."; armor: 30),
    md!(U_HARROW, 0, "harrow_long", "Viseur longue portée", "mod_flak", T_T_GEAR, 12, 4, [(CIRCUIT, 4), (GEAR, 2)], "Portée 38 cases au lieu de 28."),
    md!(U_HARROW, 0, "harrow_mixed", "Affût mixte", "mod_gun", T_T_CANNONS, 12, 4, [(STEEL, 3), (AMMO, 2)], "Tire aussi au sol ; portée 24 cases au lieu de 28, dégâts −20 %."),
    md!(U_TOWED_GUN, 0, "gun_long", "Tube allongé", "mod_gun", T_T_GEAR, 15, 6, [(STEEL, 5), (GEAR, 2)], "Portée 54 cases au lieu de 40."),
    md!(U_TOWED_GUN, 0, "gun_cluster", "Obus à grappe", "mod_rockets", T_T_ROCKETS, 15, 6, [(STEEL, 3), (AMMO, 4)], "Trois obus dispersés de 72 dégâts en zone au lieu d'un de 144."),
    md!(U_RAM, SLOT_FRAME, "ram_plate", "Proue blindée", "mod_plate", T_T_GEAR, 15, 6, [(STEEL, 8)], "Dégâts subis −35 %."; armor: 35),
    md!(U_RAM, SLOT_KIT, "ram_hook", "Grappins", "mod_loot", T_T_SENSORS, 15, 6, [(STEEL, 4), (GEAR, 4)], "Butin doublé sur ce qu'il détruit, vitesse +20 %."; speed: 20, loot: 100),
    // ----- unités, suite -----
    md!(U_TRACKER, SLOT_ARM, "tracker_gun", "Mitrailleuse lourde", "mod_gun", T_T_GEAR, 10, 4, [(STEEL, 2), (GEAR, 2)], "Dégâts doublés, portée 14 cases au lieu de 12."),
    md!(U_TRACKER, SLOT_ARM, "tracker_rocket", "Nacelles de roquettes", "mod_rockets", T_T_ROCKETS, 12, 4, [(STEEL, 3), (AMMO, 2)], "Remplace la mitrailleuse : 4 roquettes toutes les 2,5 s, portée 22 cases."),
    md!(U_TRACKER, SLOT_FRAME, "tracker_plate", "Caisse blindée", "mod_plate", T_T_GEAR, 10, 4, [(STEEL, 3)], "Dégâts subis −35 %, vitesse −10 %."; armor: 35, speed: -10),
    md!(U_TRACKER, SLOT_KIT, "tracker_net", "Filet de camouflage", "mod_jammer", T_T_RECON, 10, 4, [(COPPER_PLATE, 6), (CIRCUIT, 2)], "Invisible après 3 s à l'arrêt, tant qu'il ne tire pas."; cloak: true),
    md!(U_TRACKER, SLOT_KIT, "tracker_scope", "Optique longue portée", "mod_radar", T_T_SENSORS, 10, 4, [(COPPER_PLATE, 6), (GEAR, 2)], "Vision de 55 cases au lieu de 40."; vision: 55),
    md!(U_RIDER, SLOT_ARM, "rider_long", "Canon long", "mod_gun", T_T_CANNONS, 12, 4, [(STEEL, 4), (GEAR, 1)], "Portée 28 cases au lieu de 20, dégâts 112 au lieu de 80, cadence −29 %."),
    md!(U_RIDER, SLOT_ARM, "rider_flame", "Lance-flammes", "mod_flame", T_T_FLAME, 12, 4, [(IRON_PLATE, 12), (COPPER_PLATE, 6)], "Remplace le canon : 177 dégâts/s en zone, portée 8 cases, +50 % contre le vivant."),
    md!(U_RIDER, SLOT_FRAME, "rider_engine", "Moteur surcompressé", "mod_engine", T_T_ENGINES, 12, 4, [(GEAR, 4), (IRON_PLATE, 6)], "Vitesse +35 %."; speed: 35),
    md!(U_RIDER, SLOT_KIT, "rider_repair", "Bras de réparation", "mod_repair", T_T_FIELD_REPAIR, 10, 4, [(GEAR, 2), (CIRCUIT, 2)], "Regagne 1 % de ses points de vie par seconde."; regen: 10),
    md!(U_RIDER, SLOT_KIT, "rider_loot", "Caissons de récupération", "mod_loot", T_T_SENSORS, 10, 4, [(GEAR, 3)], "Butin +50 % sur ce qu'il détruit."; loot: 50),
    md!(U_HARROW, SLOT_ARM, "harrow_missile", "Missiles", "mod_rockets", T_T_ROCKETS, 12, 4, [(STEEL, 3), (CIRCUIT, 3)], "Salve de 4 missiles toutes les 2,2 s, portée 34 cases au lieu de 28."),
    md!(U_HARROW, SLOT_FRAME, "harrow_plate", "Blindage d'appoint", "mod_plate", T_T_GEAR, 12, 4, [(STEEL, 4)], "Dégâts subis −30 %."; armor: 30),
    md!(U_HARROW, SLOT_FRAME, "harrow_engine", "Moteur surcompressé", "mod_engine", T_T_ENGINES, 12, 4, [(GEAR, 4), (IRON_PLATE, 6)], "Vitesse +35 %."; speed: 35),
    md!(U_HARROW, SLOT_KIT, "harrow_radar", "Radar de veille", "mod_radar", T_T_SENSORS, 10, 4, [(COPPER_PLATE, 8), (CIRCUIT, 3)], "Radar de 40 cases."; radar: 40),
    md!(U_HARROW, SLOT_KIT, "harrow_shield", "Bulle légère", "mod_shield", T_T_BUBBLE, 15, 6, [(STEEL, 4), (CIRCUIT, 6)], "Bulle de 4 cases, 400 points."; shield: (4, 400)),
    md!(U_TOWED_GUN, SLOT_ARM, "gun_fast", "Chargeur", "mod_fast", T_T_CANNONS, 15, 6, [(GEAR, 6), (AMMO, 2)], "Cadence +60 %, dégâts 128 au lieu de 144."),
    md!(U_TOWED_GUN, SLOT_FRAME, "gun_plate", "Bouclier d'affût", "mod_plate", T_T_GEAR, 12, 4, [(STEEL, 5)], "Dégâts subis −35 %."; armor: 35),
    md!(U_TOWED_GUN, SLOT_FRAME, "gun_engine", "Tracteur lourd", "mod_engine", T_T_ENGINES, 12, 4, [(GEAR, 5), (IRON_PLATE, 8)], "Vitesse +40 %, mise en batterie deux fois plus rapide."; speed: 40, quick: true),
    md!(U_TOWED_GUN, SLOT_KIT, "gun_net", "Filet de camouflage", "mod_jammer", T_T_RECON, 10, 4, [(COPPER_PLATE, 6), (CIRCUIT, 2)], "Invisible après 3 s à l'arrêt, tant qu'il ne tire pas."; cloak: true),
    md!(U_TOWED_GUN, SLOT_KIT, "gun_spotter", "Observateur", "mod_radar", T_T_SENSORS, 10, 4, [(COPPER_PLATE, 8), (CIRCUIT, 3)], "Vision de 34 cases, radar de 45 cases."; vision: 34, radar: 45),
    md!(U_RAM, SLOT_ARM, "ram_saw", "Scies", "mod_spur", T_T_GEAR, 15, 6, [(STEEL, 6), (GEAR, 4)], "Éperonnage : 672 dégâts au lieu de 480."),
    md!(U_RAM, SLOT_ARM, "ram_flame", "Lance-flammes de proue", "mod_flame", T_T_FLAME, 15, 6, [(IRON_PLATE, 16), (COPPER_PLATE, 8)], "S'ajoute à l'éperon : 177 dégâts/s en zone, portée 7 cases."),
    md!(U_RAM, SLOT_FRAME, "ram_engine", "Moteur surcompressé", "mod_engine", T_T_ENGINES, 15, 6, [(GEAR, 6), (IRON_PLATE, 10)], "Vitesse +30 %."; speed: 30),
    md!(U_RAM, SLOT_KIT, "ram_repair", "Bras de réparation", "mod_repair", T_T_FIELD_REPAIR, 12, 6, [(GEAR, 4), (CIRCUIT, 3)], "Regagne 1 % de ses points de vie par seconde."; regen: 10),
    md!(U_RAM, SLOT_KIT, "ram_shield", "Bulle d'assaut", "mod_shield", T_T_BUBBLE, 18, 8, [(STEEL, 6), (CIRCUIT, 8)], "Bulle de 4 cases, 800 points."; shield: (4, 800)),
    // ----- modules, suite : spécialité -----
    md!(U_CH_DRILL, SLOT_SPEC, "drill_quick", "Vérins rapides", "deploy", T_T_FITTINGS2, 20, 8, [(GEAR, 8), (IRON_PLATE, 10)], "Se déploie et se replie deux fois plus vite."; quick: true),
    md!(U_CH_DRILL, SLOT_SPEC, "drill_deep", "Sonde profonde", "mod_yield", T_T_FITTINGS2, 20, 8, [(STEEL, 8), (CIRCUIT, 3)], "Ne perd jamais plus de la moitié du débit, même sur un gisement usé."),
    md!(U_CH_FURNACE, SLOT_SPEC, "furnace_quick", "Vérins rapides", "deploy", T_T_FITTINGS2, 20, 8, [(GEAR, 8), (IRON_PLATE, 10)], "Se déploie et se replie deux fois plus vite."; quick: true),
    md!(U_CH_FURNACE, SLOT_SPEC, "furnace_lean", "Récupérateur de chaleur", "mod_lean", T_T_FITTINGS2, 20, 8, [(COPPER_PLATE, 16), (CIRCUIT, 3)], "Énergie −50 %."),
    md!(U_CH_ASSEMBLER, SLOT_SPEC, "asm_lean", "Établis sobres", "mod_lean", T_T_FITTINGS2, 20, 8, [(COPPER_PLATE, 16), (CIRCUIT, 3)], "Énergie −50 %."),
    md!(U_CH_ASSEMBLER, SLOT_SPEC, "asm_armor", "Caisson blindé", "mod_plate", T_T_FITTINGS2, 20, 8, [(STEEL, 16)], "Dégâts subis −50 %, déployé ou replié."; armor: 50),
    md!(U_CH_REFINERY, SLOT_SPEC, "ref_lean", "Échangeurs", "mod_lean", T_T_FITTINGS2, 25, 10, [(COPPER_PLATE, 20), (CIRCUIT, 4)], "Énergie −50 %."),
    md!(U_CH_REFINERY, SLOT_SPEC, "ref_armor", "Cuves blindées", "mod_plate", T_T_FITTINGS2, 25, 10, [(STEEL, 18)], "Dégâts subis −50 %, déployée ou repliée."; armor: 50),
    md!(U_CH_GENERATOR, SLOT_SPEC, "gen_tank", "Grands réservoirs", "mod_hold", T_T_FITTINGS2, 20, 8, [(IRON_PLATE, 24), (STEEL, 4)], "Réservoir de combustible triplé."),
    md!(U_CH_GENERATOR, SLOT_LINES, "gen_lines1", "Lignes I", "energy", T_T_FITTINGS, 20, 6, [(COPPER_PLATE, 20), (CIRCUIT, 2)], "Plante 6 poteaux relais au lieu de 3."),
    md!(U_CH_HOLD, SLOT_SPEC, "hold_crane", "Palan", "mod_fast", T_T_FITTINGS2, 25, 10, [(GEAR, 10), (STEEL, 6)], "Alimente les fabricants collés deux fois plus vite."),
    md!(U_CH_HOLD, SLOT_SPEC, "hold_quick", "Vérins rapides", "deploy", T_T_FITTINGS2, 25, 8, [(GEAR, 8), (IRON_PLATE, 10)], "Se déploie et se replie deux fois plus vite."; quick: true),
    md!(U_CH_LAB, SLOT_SPEC, "lab_antenna", "Antenne", "mod_radar", T_T_FITTINGS2, 25, 10, [(COPPER_PLATE, 20), (CIRCUIT, 6)], "Radar de 40 cases, déployé."),
    md!(U_CH_LAB, SLOT_SPEC, "lab_quick", "Vérins rapides", "deploy", T_T_FITTINGS2, 25, 8, [(GEAR, 8), (IRON_PLATE, 10)], "Se déploie et se replie deux fois plus vite."; quick: true),
    md!(U_CH_WORKSHOP, SLOT_SPEC, "shop_repair", "Cour de réparation", "mod_repair", T_T_FITTINGS2, 35, 12, [(STEEL, 12), (GEAR, 12)], "Déployé : +1 % de points de vie par seconde aux unités à 8 cases."),
    md!(U_CH_WORKSHOP, SLOT_SPEC, "shop_quick", "Vérins rapides", "deploy", T_T_FITTINGS2, 30, 10, [(GEAR, 14), (IRON_PLATE, 20)], "Se déploie et se replie deux fois plus vite."; quick: true),
    md!(U_CH_BASTION, SLOT_SPEC, "bastion_flak", "Affût antiaérien", "mod_flak", T_T_FITTINGS2, 30, 15, [(STEEL, 12), (CIRCUIT, 8)], "Tire aussi sur les avions."),
    md!(U_CH_BASTION, SLOT_SPEC, "bastion_armor", "Talus", "mod_plate", T_T_FITTINGS2, 30, 12, [(STEEL, 24)], "Dégâts subis −35 %, déployé ou replié."; armor: 35),
    // ----- Mâtin -----
    md!(U_MASTIFF, SLOT_ARM, "mastiff_crusher", "Mâchoires hydrauliques", "mod_jaw", T_T_GEAR, 12, 5, [(STEEL, 5), (GEAR, 3)], "Morsure : 256 dégâts au lieu de 144, un peu plus lente ; vise d'abord les bâtiments."),
    md!(U_MASTIFF, SLOT_ARM, "mastiff_gun", "Tourelle dorsale", "mod_gun", T_T_CANNONS, 12, 5, [(STEEL, 4), (GEAR, 2), (AMMO, 2)], "S'ajoute aux mâchoires : 107 dégâts/s, portée 20 cases."),
    md!(U_MASTIFF, SLOT_ARM, "mastiff_grapple", "Grappin magnétique", "mod_hook", T_T_GEAR, 14, 6, [(STEEL, 4), (GEAR, 5)], "S'ajoute aux mâchoires : accroche à 14 cases et tire à lui une proie légère ; une proie lourde l'attire à elle."),
    md!(U_MASTIFF, SLOT_FRAME, "mastiff_leap", "Vérins de bond", "mod_piston", T_T_ENGINES, 12, 5, [(STEEL, 3), (GEAR, 6)], "Vitesse +25 % ; bondit deux fois plus vite sur sa proie à moins de 8 cases."; speed: 25),
    md!(U_MASTIFF, SLOT_FRAME, "mastiff_plate", "Blindage lourd", "mod_plate", T_T_HEAVY_PLATES, 12, 5, [(STEEL, 8)], "Dégâts subis −35 %, vitesse −10 %."; armor: 35, speed: -10),
    md!(U_MASTIFF, SLOT_FRAME, "mastiff_slat", "Blindage-cage", "mod_reactive", T_T_HEAVY_PLATES, 12, 5, [(COPPER_PLATE, 12), (GEAR, 2)], "Dégâts des obus, missiles et bombes −60 %."),
    md!(U_MASTIFF, SLOT_KIT, "mastiff_sensors", "Capteurs multispectraux", "mod_radar", T_T_SENSORS, 10, 4, [(COPPER_PLATE, 8), (CIRCUIT, 3)], "Radar de 30 cases ; repère à 14 cases ce qui est camouflé ou enterré."; radar: 30),
    md!(U_MASTIFF, SLOT_KIT, "mastiff_shock", "Coque électrifiée", "mod_shock", T_T_GEAR, 10, 4, [(STEEL, 4)], "Renvoie à l'agresseur la moitié des coups reçus au corps à corps."),
    md!(U_MASTIFF, SLOT_KIT, "mastiff_nanites", "Nanoréparateurs", "mod_repair", T_T_FIELD_REPAIR, 12, 6, [(COPPER_PLATE, 6), (CIRCUIT, 4)], "Lui et vos unités à moins de 5 cases regagnent 1 % de leurs points de vie par seconde."),
    // ----- Berger -----
    md!(U_SHEPHERD, SLOT_ARM, "shepherd_arc", "Arc paralysant", "mod_arc", T_T_GEAR, 40, 25, [(STEEL, 30), (CIRCUIT, 30), (COPPER_PLATE, 40)], "Remplace la décharge : 1 600 dégâts en zone, et paralyse 1,5 s ce qu'elle touche, géants exceptés."),
    md!(U_SHEPHERD, SLOT_ARM, "shepherd_mortar", "Mortier lourd", "mod_mortar", T_T_ROCKETS, 45, 30, [(STEEL, 50), (GEAR, 30), (AMMO, 20)], "S'ajoute à la décharge : obus de 1 040 dégâts en zone toutes les 4,75 s, portée 50 cases, pas à moins de 10."),
    md!(U_SHEPHERD, SLOT_ARM, "shepherd_plasma", "Lance-plasma", "mod_flame", T_T_FLAME, 45, 30, [(STEEL, 30), (COPPER_PLATE, 40), (PROCESSOR, 8)], "S'ajoute à la décharge : jet de 3 s, 1 060 dégâts/s, portée 26 cases, +50 % contre le vivant."),
    md!(U_SHEPHERD, SLOT_FRAME, "shepherd_legs", "Jambes télescopiques", "mod_legs", T_T_ENGINES, 40, 25, [(STEEL, 40), (GEAR, 40)], "Vitesse +45 %, vision 48 cases au lieu de 36."; speed: 45, vision: 48),
    md!(U_SHEPHERD, SLOT_FRAME, "shepherd_plate", "Blindage lourd", "mod_plate", T_T_HEAVY_PLATES, 40, 25, [(IRON_PLATE, 120), (STEEL, 40)], "Dégâts subis −35 %, vitesse −10 %."; armor: 35, speed: -10),
    md!(U_SHEPHERD, SLOT_FRAME, "shepherd_reactive", "Blindage réactif", "mod_reactive", T_T_HEAVY_PLATES, 35, 20, [(STEEL, 40), (AMMO, 20)], "Dégâts des obus, missiles et bombes −60 %."),
    md!(U_SHEPHERD, SLOT_KIT, "shepherd_relay", "Relais de commandement", "mod_relay", T_T_SENSORS, 30, 20, [(COPPER_PLATE, 60), (CIRCUIT, 20)], "Vos unités à moins de 18 cases vont 30 % plus vite, au lieu de 15 % à 12 cases."),
    md!(U_SHEPHERD, SLOT_KIT, "shepherd_bay", "Baie d'assemblage", "mod_workshop", T_T_GEAR, 45, 30, [(STEEL, 40), (GEAR, 30), (CIRCUIT, 20)], "Assemble un Mâtin toutes les 30 s, payé dans les réserves à 30 cases ; quatre à la fois au plus."),
    md!(U_SHEPHERD, SLOT_KIT, "shepherd_shield", "Projecteur de bouclier", "mod_shield", T_T_BUBBLE, 45, 35, [(STEEL, 30), (CIRCUIT, 40), (WAFER, 12)], "Bulle de 8 cases, 5 000 points. Brisée, elle revient après 10 s."; shield: (8, 5000)),
    // ----- chariot bouclier (bulle d'origine : 6 cases, 3 000 points, pleine en 30 s, revient 10 s après sa rupture) -----
    md!(U_SHIELD_CART, 0, "sc_wide1", "Émetteur élargi", "mod_shield", T_T_SHIELD_CART, 20, 6, [(COPPER_PLATE, 20), (CIRCUIT, 6)], "Bulle de 8 cases au lieu de 6."),
    md!(U_SHIELD_CART, 0, "sc_wide2", "Émetteur à grand champ", "mod_shield", T_T_BUBBLE2, 35, 15, [(STEEL, 8), (PROCESSOR, 4)], "Bulle de 10 cases.", 2, M_SC_WIDE1),
    md!(U_SHIELD_CART, 0, "sc_wide3", "Émetteur de couronne", "mod_shield", T_T_CROWN, 50, 30, [(STEEL, 12), (PROCESSOR, 8), (ENERGY_CELL, 2)], "Bulle de 12 cases.", 3, M_SC_WIDE2),
    md!(U_SHIELD_CART, 0, "sc_mirror", "Bulle réfléchissante", "mod_mirror", T_T_BUBBLE2, 30, 12, [(STEEL, 8), (CIRCUIT, 10)], "Renvoie au tireur 30 % des coups que la bulle arrête ; le rayon reste de 6 cases."),
    md!(U_SHIELD_CART, 1, "sc_cells1", "Accumulateurs", "mod_cells", T_T_SHIELD_CART, 20, 6, [(COPPER_PLATE, 16), (CIRCUIT, 6)], "Bulle de 5 000 points au lieu de 3 000."),
    md!(U_SHIELD_CART, 1, "sc_cells2", "Accumulateurs lourds", "mod_cells", T_T_BUBBLE2, 35, 15, [(STEEL, 10), (WAFER, 6)], "Bulle de 8 000 points.", 2, M_SC_CELLS1),
    md!(U_SHIELD_CART, 1, "sc_cells3", "Batterie de cellules", "mod_cells", T_T_CROWN, 50, 30, [(STEEL, 10), (ENERGY_CELL, 4)], "Bulle de 12 000 points.", 3, M_SC_CELLS2),
    md!(U_SHIELD_CART, 2, "sc_regen1", "Régénérateurs", "mod_fast", T_T_SHIELD_CART, 20, 6, [(COPPER_PLATE, 12), (GEAR, 6)], "Pleine en 18 s au lieu de 30 ; brisée, revient après 6 s au lieu de 10."),
    md!(U_SHIELD_CART, 2, "sc_regen2", "Régénérateurs rapides", "mod_fast", T_T_BUBBLE2, 35, 15, [(STEEL, 8), (PROCESSOR, 4)], "Pleine en 10 s ; brisée, revient après 3 s.", 2, M_SC_REGEN1),
    // ----- générateur nomade : lignes (palier I : indice 90, plus haut) -----
    md!(U_CH_GENERATOR, SLOT_LINES, "gen_lines2", "Lignes II", "energy", T_T_FITTINGS2, 30, 12, [(COPPER_PLATE, 40), (CIRCUIT, 6)], "Plante 12 poteaux relais.", 2, M_GEN_LINES1),
    // ----- atelier : rayons tracteurs de son mécano -----
    md!(U_CH_WORKSHOP, SLOT_TOW, "shop_tow1", "Double rayon", "mod_hook", T_T_FITTINGS, 25, 8, [(COPPER_PLATE, 16), (CIRCUIT, 4), (GEAR, 6)], "Le mécano tracte 2 épaves à la fois au lieu d'une."),
    md!(U_CH_WORKSHOP, SLOT_TOW, "shop_tow2", "Triple rayon", "mod_hook", T_T_FITTINGS2, 35, 14, [(COPPER_PLATE, 24), (CIRCUIT, 8), (STEEL, 6)], "Le mécano tracte 3 épaves à la fois.", 2, M_SHOP_TOW1),
    // ----- Bouvier (canons jumelés d'origine : 2 × 105 toutes les 0,5 s, 22 cases) -----
    md!(U_DROVER, SLOT_ARM, "drover_rotary", "Canons rotatifs", "mod_fast", T_T_CANNONS, 20, 8, [(STEEL, 6), (GEAR, 8)], "Remplace les canons : 533 dégâts/s au lieu de 420, portée 18 cases au lieu de 22."),
    md!(U_DROVER, SLOT_ARM, "drover_breach", "Canon de brèche", "mod_mortar", T_T_CANNONS, 22, 10, [(STEEL, 10), (AMMO, 6)], "Remplace les canons : obus de 520 dégâts en zone toutes les 1,5 s, portée 26 cases ; vise d'abord les bâtiments."),
    md!(U_DROVER, SLOT_ARM, "drover_rockets", "Nacelles de roquettes", "mod_rockets", T_T_ROCKETS, 20, 8, [(STEEL, 6), (AMMO, 4), (CIRCUIT, 2)], "S'ajoute aux canons : 6 roquettes de 60 dégâts en zone toutes les 4 s, portée 30 cases."),
    md!(U_DROVER, SLOT_FRAME, "drover_plate", "Blindage lourd", "mod_plate", T_T_HEAVY_PLATES, 18, 8, [(STEEL, 14)], "Dégâts subis −35 %, vitesse −10 %."; armor: 35, speed: -10),
    md!(U_DROVER, SLOT_FRAME, "drover_servo", "Servomoteurs", "mod_piston", T_T_ENGINES, 18, 8, [(GEAR, 10), (ENGINE, 2)], "Vitesse +30 %."; speed: 30),
    md!(U_DROVER, SLOT_FRAME, "drover_reactive", "Plastron réactif", "mod_reactive", T_T_HEAVY_PLATES, 18, 8, [(STEEL, 8), (AMMO, 8)], "Dégâts des obus, missiles et bombes −60 %."),
    md!(U_DROVER, SLOT_KIT, "drover_repair", "Bras de réparation", "mod_repair", T_T_FIELD_REPAIR, 15, 6, [(GEAR, 4), (CIRCUIT, 4)], "Regagne 1 % de ses points de vie par seconde."; regen: 10),
    md!(U_DROVER, SLOT_KIT, "drover_shield", "Bulle d'escorte", "mod_shield", T_T_BUBBLE, 25, 10, [(STEEL, 8), (CIRCUIT, 10)], "Bulle de 5 cases, 1 500 points. Brisée, elle revient après 10 s."; shield: (5, 1500)),
    md!(U_DROVER, SLOT_KIT, "drover_scope", "Télémètre", "mod_radar", T_T_SENSORS, 15, 6, [(COPPER_PLATE, 10), (CIRCUIT, 4)], "Vision de 40 cases au lieu de 28, radar de 40 cases."; vision: 40, radar: 40),
    // ----- Gardian (canons de rempart d'origine : 2 obus de 420 en zone toutes les 1,2 s, 28 cases) -----
    md!(U_HERDER, SLOT_ARM, "herder_rail", "Canon à rail", "mod_rail", T_T_RAIL, 40, 30, [(STEEL, 30), (PROCESSOR, 8), (ENERGY_CELL, 2)], "Remplace les canons : 1 500 dégâts sur une cible toutes les 2 s, portée 44 cases."),
    md!(U_HERDER, SLOT_ARM, "herder_revolver", "Canons-revolvers", "mod_gun", T_T_CANNONS, 30, 15, [(STEEL, 20), (GEAR, 16), (AMMO, 10)], "Remplace les canons : 960 dégâts/s sur une cible, portée 24 cases."),
    md!(U_HERDER, SLOT_ARM, "herder_flame", "Lance-flammes lourds", "mod_flame", T_T_FLAME, 30, 15, [(STEEL, 12), (COPPER_PLATE, 30), (FUEL, 10)], "Remplace les canons : 544 dégâts/s en zone, portée 12 cases, +50 % contre le vivant."),
    md!(U_HERDER, SLOT_FRAME, "herder_plate", "Blindage lourd", "mod_plate", T_T_HEAVY_PLATES, 30, 15, [(IRON_PLATE, 60), (STEEL, 24)], "Dégâts subis −35 %, vitesse −10 %."; armor: 35, speed: -10),
    md!(U_HERDER, SLOT_FRAME, "herder_reactive", "Blindage réactif", "mod_reactive", T_T_HEAVY_PLATES, 28, 15, [(STEEL, 24), (AMMO, 16)], "Dégâts des obus, missiles et bombes −60 %."),
    md!(U_HERDER, SLOT_FRAME, "herder_drive", "Vérins de marche", "mod_legs", T_T_ENGINES, 28, 15, [(STEEL, 16), (ENGINE, 6)], "Vitesse +35 %."; speed: 35),
    md!(U_HERDER, SLOT_KIT, "herder_shield", "Projecteur de bouclier", "mod_shield", T_T_BUBBLE, 35, 20, [(STEEL, 16), (CIRCUIT, 24), (WAFER, 6)], "Bulle de 7 cases, 4 000 points. Brisée, elle revient après 10 s."; shield: (7, 4000)),
    md!(U_HERDER, SLOT_KIT, "herder_nanites", "Nanoréparateurs", "mod_repair", T_T_FIELD_REPAIR, 30, 15, [(COPPER_PLATE, 16), (CIRCUIT, 10)], "Lui et vos unités à moins de 7 cases regagnent 1 % de leurs points de vie par seconde."),
    md!(U_HERDER, SLOT_KIT, "herder_radar", "Mât radar", "mod_radar", T_T_RECON, 25, 12, [(COPPER_PLATE, 20), (CIRCUIT, 8)], "Radar de 50 cases, vision de 40 cases au lieu de 32."; radar: 50, vision: 40),
    md!(U_HERDER, SLOT_SHOULDER, "herder_rockets", "Roquettes d'épaule", "mod_rockets", T_T_HERDER, 30, 15, [(STEEL, 14), (AMMO, 10), (CIRCUIT, 6)], "S'ajoute aux canons : 8 roquettes de 70 dégâts en zone toutes les 5 s, portée 34 cases."),
    md!(U_HERDER, SLOT_SHOULDER, "herder_flak", "Affût antiaérien d'épaule", "mod_flak", T_T_HERDER, 30, 15, [(STEEL, 12), (GEAR, 10), (CIRCUIT, 8)], "S'ajoute aux canons : 150 dégâts/s en zone contre l'air, portée 30 cases."),
    md!(U_HERDER, SLOT_SHOULDER, "herder_mortar", "Mortier d'épaule", "mod_mortar", T_T_HERDER, 35, 18, [(STEEL, 20), (GEAR, 10), (AMMO, 12)], "S'ajoute aux canons : obus de 600 dégâts en zone toutes les 4 s, de 8 à 44 cases ; il tire en chemin."),
    // ----- générateur nomade : spécialité, autre branche que les grands réservoirs -----
    md!(U_CH_GENERATOR, SLOT_SPEC, "gen_steam", "Turbine à vapeur", "mod_steam", T_T_FITTINGS2, 30, 12, [(COPPER_PLATE, 20), (STEEL, 6), (GEAR, 6)], "Déployé sur un geyser : ne brûle rien et produit sa puissance × la pureté du geyser, qui ondule de 50 % à 150 % sur une minute. Ailleurs, générateur ordinaire."),
    // ----- droïde roulant nomade (laser simple d'origine : 48 toutes les 0,6 s, 16 cases ; sans bulle) -----
    md!(U_T_ROLL_DROID, SLOT_ARM, "t_droid_twin", "Canons jumelés", "mod_gun", T_T_GEAR, 12, 4, [(STEEL, 3), (CIRCUIT, 2)], "Remplace le laser : deux tirs de 48 toutes les 0,7 s au lieu d'un toutes les 0,6 s (+70 %)."),
    md!(U_T_ROLL_DROID, SLOT_ARM, "t_droid_heavy", "Laser lourd", "mod_rail", T_T_CANNONS, 14, 5, [(STEEL, 4), (COPPER_PLATE, 6), (CIRCUIT, 2)], "Remplace le laser : 120 dégâts toutes les 1,1 s, portée 22 cases au lieu de 16."),
    md!(U_T_ROLL_DROID, SLOT_FRAME, "t_droid_plate", "Roue blindée", "mod_plate", T_T_HEAVY_PLATES, 12, 4, [(STEEL, 4)], "Dégâts subis −30 %."; armor: 30),
    md!(U_T_ROLL_DROID, SLOT_FRAME, "t_droid_motor", "Moteur de roue", "mod_engine", T_T_ENGINES, 12, 4, [(GEAR, 4), (ENGINE, 1)], "Vitesse +30 %."; speed: 30),
    md!(U_T_ROLL_DROID, SLOT_KIT, "t_droid_shield", "Bulle personnelle", "mod_shield", T_T_BUBBLE, 20, 8, [(STEEL, 4), (CIRCUIT, 6)], "Bulle de 3/4 de case qui n'entoure que lui, 1 320 points, levée seulement déployé. Brisée, elle revient après 10 s."; shield: (1, 1320)),
    md!(U_T_ROLL_DROID, SLOT_KIT, "t_droid_quick", "Déploiement éclair", "mod_piston", T_T_ENGINES, 12, 4, [(GEAR, 4), (CIRCUIT, 2)], "Se déplie en 0,3 s au lieu de 0,6 s."),
    md!(U_T_ROLL_DROID, SLOT_KIT, "t_droid_repair", "Bras de réparation", "mod_repair", T_T_FIELD_REPAIR, 10, 4, [(GEAR, 2), (CIRCUIT, 2)], "Regagne 1 % de ses points de vie par seconde."; regen: 10),
    // ----- fumigènes (famille Camouflage, Guerre de mouvement ; voir guerilla.rs) -----
    md!(U_TRACKER, SLOT_KIT, "tracker_smoke", "Fumigènes", "mod_smoke", T_T_RECON, 10, 4, [(AMMO, 4), (COPPER_PLATE, 4)], "Nuage de 6 cases pendant 10 s : tout ce qui s'y trouve est camouflé. Bouton ou sous 40 % de points de vie ; recharge 40 s."),
    md!(U_RIDER, SLOT_KIT, "rider_smoke", "Fumigènes", "mod_smoke", T_T_RECON, 12, 4, [(AMMO, 4), (COPPER_PLATE, 4)], "Nuage de 6 cases pendant 10 s : tout ce qui s'y trouve est camouflé. Bouton ou sous 40 % de points de vie ; recharge 40 s."),
    // ----- lacs de lave : écumoire, échangeur (spécialités, seules à se déployer sur la lave), patins du chariot -----
    md!(U_CH_DRILL, SLOT_SPEC, "drill_lava", "Écumoire de lave", "mod_lava_skim", T_T_FITTINGS2, 30, 12, [(STEEL, 10), (COPPER_PLATE, 12), (CIRCUIT, 4)], "Se déploie sur la lave (emprise entière) : fer et cuivre en alternance, sans usure ni épuisement, au double d'un extracteur sur un gisement normal."),
    md!(U_CH_GENERATOR, SLOT_SPEC, "gen_lava", "Échangeur de lave", "mod_lava_heat", T_T_FITTINGS2, 30, 12, [(STEEL, 8), (COPPER_PLATE, 24), (GEAR, 6)], "Se déploie sur la lave (emprise entière) : ne brûle rien et donne une fois et demie sa puissance (900 kW), sans ondulation. Ailleurs, générateur ordinaire."),
    md!(U_T_CART, 0, "cart_lava", "Patins réfractaires", "mod_skids", T_T_FITTINGS2, 10, 4, [(STEEL, 4), (IRON_PLATE, 6)], "Traverse la lave."),
    // ----- Cité des Anciens : évolutions (bulle d'origine, niveau 1 : 8 cases, le premier rang de dalles, 4 000 points ;
    // radar 40, vision 32) -----
    md!(U_CITE, 0, "cite_bulle1", "Bulle agrandie", "mod_shield", 0, 30, 0, [(MASSE, 150), (ENERGIE, 300)], "Un émetteur au bout de chaque dalle : bulle de niveau 2, 11 cases (deux rangs de dalles), 6 000 points."; shield: (11, 6000)),
    md!(U_CITE, 0, "cite_bulle2", "Grande bulle", "mod_shield", 0, 45, 0, [(MASSE, 300), (ENERGIE, 700)], "Anneaux émetteurs sur la flèche : bulle de niveau 3, 14 cases (les trois rangs de dalles), 9 000 points."; shield: (14, 9000), rank: 2, base: M_CITE_BULLE1),
    md!(U_CITE, 1, "cite_capteurs1", "Radar étendu", "mod_radar", 0, 25, 0, [(MASSE, 100), (ENERGIE, 200)], "Antennes sur les coupoles : radar de 60 cases, vision de 40 cases."; radar: 60, vision: 40),
    md!(U_CITE, 1, "cite_capteurs2", "Grand radar", "mod_radar", 0, 40, 0, [(MASSE, 200), (ENERGIE, 500)], "Couronne de capteurs au sommet de la flèche : radar de 90 cases, vision de 48 cases."; radar: 90, vision: 48, rank: 2, base: M_CITE_CAPTEURS1),
    md!(U_CITE, 2, "cite_coque1", "Blindage des dalles", "mod_plate", 0, 30, 0, [(MASSE, 250), (ENERGIE, 150)], "Plaques sur les bords des dalles et des branches : dégâts subis −15 %."; armor: 15),
    md!(U_CITE, 2, "cite_coque2", "Blindage autoréparant", "mod_repair", 0, 45, 0, [(MASSE, 350), (ENERGIE, 600)], "Cristaux sur les terrasses : dégâts subis −25 %, la Cité regagne 0,3 % de ses points de vie par seconde."; armor: 25, regen: 3, rank: 2, base: M_CITE_COQUE1),
    // ----- Cité des Anciens : extensions, une dalle au bout d'une branche par palier (branches 0, 3, 1, 4, 2, 5 :
    // deux de hangars, deux de défense, deux de savoir ; effets dans legataires.rs, pas dans ces fiches) -----
    md!(U_CITE, 3, "cite_ext1", "Dalle 1", "mod_dalle", 0, 30, 0, [(MASSE, 150), (ENERGIE, 300)], "Stade 1 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix."),
    md!(U_CITE, 3, "cite_ext2", "Dalle 2", "mod_dalle", 0, 35, 0, [(MASSE, 170), (ENERGIE, 340)], "Stade 2 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 2, M_CITE_EXT1),
    md!(U_CITE, 3, "cite_ext3", "Dalle 3", "mod_dalle", 0, 40, 0, [(MASSE, 190), (ENERGIE, 380)], "Stade 3 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 3, M_CITE_EXT1 + 1),
    md!(U_CITE, 3, "cite_ext4", "Dalle 4", "mod_dalle", 0, 45, 0, [(MASSE, 210), (ENERGIE, 420)], "Stade 4 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 4, M_CITE_EXT1 + 2),
    md!(U_CITE, 3, "cite_ext5", "Dalle 5", "mod_dalle", 0, 50, 0, [(MASSE, 230), (ENERGIE, 460)], "Stade 5 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 5, M_CITE_EXT1 + 3),
    md!(U_CITE, 3, "cite_ext6", "Dalle 6", "mod_dalle", 0, 55, 0, [(MASSE, 250), (ENERGIE, 500)], "Stade 6 : une dalle vide au bout d'une branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 6, M_CITE_EXT6 - 1),
    md!(U_CITE, 3, "cite_ext7", "Dalle 7", "mod_dalle", T_L_PLANS2, 60, 0, [(MASSE, 270), (ENERGIE, 540)], "Stade 7 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 7, M_CITE_EXT6),
    md!(U_CITE, 3, "cite_ext8", "Dalle 8", "mod_dalle", T_L_PLANS2, 65, 0, [(MASSE, 290), (ENERGIE, 580)], "Stade 8 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 8, M_CITE_EXT7),
    md!(U_CITE, 3, "cite_ext9", "Dalle 9", "mod_dalle", T_L_PLANS2, 70, 0, [(MASSE, 310), (ENERGIE, 620)], "Stade 9 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 9, M_CITE_EXT7 + 1),
    md!(U_CITE, 3, "cite_ext10", "Dalle 10", "mod_dalle", T_L_PLANS2, 75, 0, [(MASSE, 330), (ENERGIE, 660)], "Stade 10 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 10, M_CITE_EXT7 + 2),
    md!(U_CITE, 3, "cite_ext11", "Dalle 11", "mod_dalle", T_L_PLANS2, 80, 0, [(MASSE, 350), (ENERGIE, 700)], "Stade 11 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 11, M_CITE_EXT7 + 3),
    md!(U_CITE, 3, "cite_ext12", "Dalle 12", "mod_dalle", T_L_PLANS2, 85, 0, [(MASSE, 370), (ENERGIE, 740)], "Stade 12 : une dalle vide du deuxième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 12, M_CITE_EXT7 + 4),
    md!(U_CITE, 3, "cite_ext13", "Dalle 13", "mod_dalle", T_L_PLANS3, 90, 0, [(MASSE, 390), (ENERGIE, 780)], "Stade 13 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 13, M_CITE_EXT7 + 5),
    md!(U_CITE, 3, "cite_ext14", "Dalle 14", "mod_dalle", T_L_PLANS3, 95, 0, [(MASSE, 410), (ENERGIE, 820)], "Stade 14 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 14, M_CITE_EXT7 + 6),
    md!(U_CITE, 3, "cite_ext15", "Dalle 15", "mod_dalle", T_L_PLANS3, 100, 0, [(MASSE, 430), (ENERGIE, 860)], "Stade 15 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 15, M_CITE_EXT7 + 7),
    md!(U_CITE, 3, "cite_ext16", "Dalle 16", "mod_dalle", T_L_PLANS3, 105, 0, [(MASSE, 450), (ENERGIE, 900)], "Stade 16 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 16, M_CITE_EXT7 + 8),
    md!(U_CITE, 3, "cite_ext17", "Dalle 17", "mod_dalle", T_L_PLANS3, 110, 0, [(MASSE, 470), (ENERGIE, 940)], "Stade 17 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 17, M_CITE_EXT7 + 9),
    md!(U_CITE, 3, "cite_ext18", "Dalle 18", "mod_dalle", T_L_PLANS3, 115, 0, [(MASSE, 490), (ENERGIE, 980)], "Stade 18 : une dalle vide du troisième cercle, au bout de sa branche. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 18, M_CITE_EXT7 + 10),
    // ----- Cité des Anciens : stades 19 à 36, branches intermédiaires (voir legataires/croissance.rs) -----
    md!(U_CITE, 3, "cite_ext19", "Dalle 19", "mod_dalle", T_L_PLANS4, 120, 0, [(MASSE, 510), (ENERGIE, 1020)], "Stade 19 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 19, M_CITE_EXT18),
    md!(U_CITE, 3, "cite_ext20", "Dalle 20", "mod_dalle", T_L_PLANS4, 125, 0, [(MASSE, 530), (ENERGIE, 1060)], "Stade 20 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 20, M_CITE_EXT19),
    md!(U_CITE, 3, "cite_ext21", "Dalle 21", "mod_dalle", T_L_PLANS4, 130, 0, [(MASSE, 550), (ENERGIE, 1100)], "Stade 21 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 21, M_CITE_EXT19 + 1),
    md!(U_CITE, 3, "cite_ext22", "Dalle 22", "mod_dalle", T_L_PLANS4, 135, 0, [(MASSE, 570), (ENERGIE, 1140)], "Stade 22 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 22, M_CITE_EXT19 + 2),
    md!(U_CITE, 3, "cite_ext23", "Dalle 23", "mod_dalle", T_L_PLANS4, 140, 0, [(MASSE, 590), (ENERGIE, 1180)], "Stade 23 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 23, M_CITE_EXT19 + 3),
    md!(U_CITE, 3, "cite_ext24", "Dalle 24", "mod_dalle", T_L_PLANS4, 145, 0, [(MASSE, 610), (ENERGIE, 1220)], "Stade 24 : une dalle vide au bout d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 24, M_CITE_EXT19 + 4),
    md!(U_CITE, 3, "cite_ext25", "Dalle 25", "mod_dalle", T_L_PLANS4, 150, 0, [(MASSE, 630), (ENERGIE, 1260)], "Stade 25 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 25, M_CITE_EXT19 + 5),
    md!(U_CITE, 3, "cite_ext26", "Dalle 26", "mod_dalle", T_L_PLANS4, 155, 0, [(MASSE, 650), (ENERGIE, 1300)], "Stade 26 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 26, M_CITE_EXT19 + 6),
    md!(U_CITE, 3, "cite_ext27", "Dalle 27", "mod_dalle", T_L_PLANS4, 160, 0, [(MASSE, 670), (ENERGIE, 1340)], "Stade 27 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 27, M_CITE_EXT19 + 7),
    md!(U_CITE, 3, "cite_ext28", "Dalle 28", "mod_dalle", T_L_PLANS4, 165, 0, [(MASSE, 690), (ENERGIE, 1380)], "Stade 28 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 28, M_CITE_EXT19 + 8),
    md!(U_CITE, 3, "cite_ext29", "Dalle 29", "mod_dalle", T_L_PLANS4, 170, 0, [(MASSE, 710), (ENERGIE, 1420)], "Stade 29 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 29, M_CITE_EXT19 + 9),
    md!(U_CITE, 3, "cite_ext30", "Dalle 30", "mod_dalle", T_L_PLANS4, 175, 0, [(MASSE, 730), (ENERGIE, 1460)], "Stade 30 : une dalle vide au 2e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 30, M_CITE_EXT19 + 10),
    md!(U_CITE, 3, "cite_ext31", "Dalle 31", "mod_dalle", T_L_PLANS4, 180, 0, [(MASSE, 750), (ENERGIE, 1500)], "Stade 31 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 31, M_CITE_EXT19 + 11),
    md!(U_CITE, 3, "cite_ext32", "Dalle 32", "mod_dalle", T_L_PLANS4, 185, 0, [(MASSE, 770), (ENERGIE, 1540)], "Stade 32 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 32, M_CITE_EXT19 + 12),
    md!(U_CITE, 3, "cite_ext33", "Dalle 33", "mod_dalle", T_L_PLANS4, 190, 0, [(MASSE, 790), (ENERGIE, 1580)], "Stade 33 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 33, M_CITE_EXT19 + 13),
    md!(U_CITE, 3, "cite_ext34", "Dalle 34", "mod_dalle", T_L_PLANS4, 195, 0, [(MASSE, 810), (ENERGIE, 1620)], "Stade 34 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 34, M_CITE_EXT19 + 14),
    md!(U_CITE, 3, "cite_ext35", "Dalle 35", "mod_dalle", T_L_PLANS4, 200, 0, [(MASSE, 830), (ENERGIE, 1660)], "Stade 35 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 35, M_CITE_EXT19 + 15),
    md!(U_CITE, 3, "cite_ext36", "Dalle 36", "mod_dalle", T_L_PLANS4, 205, 0, [(MASSE, 850), (ENERGIE, 1700)], "Stade 36 : une dalle vide au 3e rang d'une branche intermédiaire, entre deux branches. Elle donne +1 500 PV, +250 de réserve de masse et 2 cases de lien. On y bâtit ensuite un bâtiment au choix.", 36, M_CITE_EXT19 + 16),
    // ----- Cité des Anciens : améliorations débloquées par une recherche « Plans … » (effets dans legataires.rs) -----
    md!(U_CITE, 4, "cite_armes1", "Canons renforcés", "mod_gun", T_L_CITE_CANONS, 40, 0, [(MASSE, 250), (ENERGIE, 500)], "Frettes sur les aiguilles : dégâts de toutes les armes de la Cité +30 %."),
    md!(U_CITE, 4, "cite_armes2", "Cadence accélérée", "mod_fast", T_L_CITE_CADENCE, 50, 0, [(MASSE, 350), (ENERGIE, 700)], "Condensateurs au pied des aiguilles : un tiers de tirs en plus. Garde les dégâts +30 %.", 2, M_CITE_ARMES1),
    md!(U_CITE, 4, "cite_armes3", "Canons à longue portée", "mod_rail", T_L_CITE_PORTEE, 60, 0, [(MASSE, 450), (ENERGIE, 900)], "Lentilles au sommet des aiguilles : canons à 38 cases au lieu de 30, antiaériens à 42 au lieu de 34. Garde les dégâts et la cadence.", 3, M_CITE_ARMES2),
    md!(U_CITE, 5, "cite_moteurs", "Moteurs renforcés", "mod_engine", T_L_CITE_MOTEURS, 45, 0, [(MASSE, 300), (ENERGIE, 600)], "Six propulseurs sous le cœur : la Cité vole 50 % plus vite."),
    md!(U_CITE, 6, "cite_soute", "Soute à drones agrandie", "mod_hold", T_L_CITE_DRONES, 45, 0, [(MASSE, 300), (ENERGIE, 600)], "Six casiers sous le cœur : la Cité range 8 drones de plus."),
    md!(U_CITE, 0, "cite_bulle3", "Bulle à recharge rapide", "mod_cells", T_L_CITE_RECHARGE, 60, 0, [(MASSE, 400), (ENERGIE, 900)], "Accumulateurs au pied des émetteurs : 12 points de bulle par énergie au lieu de 8. Garde la bulle de 14 cases et 9 000 points."; shield: (14, 9000), rank: 3, base: M_CITE_BULLE2),
    md!(U_CITE, 2, "cite_coque3", "Blindage renforcé", "mod_reactive", T_L_CITE_BLINDAGE, 60, 0, [(MASSE, 500), (ENERGIE, 700)], "Double rang de plaques : points de vie +25 %. Garde les dégâts subis −25 % et la réparation."; armor: 25, regen: 3, rank: 3, base: M_CITE_COQUE2),
];
