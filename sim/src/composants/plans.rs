//! Composants de chaque grande unité : sortes, points de vie, places (voir composants.rs).
//! Places relevées sur les modèles 3D (assets/models/), à l'échelle du jeu : une unité de modèle vaut `unitSize` / plus grand côté
//! du modèle, en cases. Un test du client les compare aux modèles (packages/client/test/composants.test.ts).

use super::{Hull, Part, PartKind, Plan, Role};
use crate::ameliorations::{M_SHEPHERD_BAY, M_SHEPHERD_MORTAR, M_SHEPHERD_PLASMA};
use crate::data::*;

const fn part(kind: u8, f: i32, r: i32, h: i32) -> Part {
    Part { kind, f, r, h }
}

/// Une sorte de composants : clé, rôle, noms (un seul, plusieurs), points de vie, ce qui arrive quand il est détruit.
const fn kind(key: &'static str, role: Role, name: &'static str, plural: &'static str, hp: i32, lost: &'static str) -> PartKind {
    PartKind { key, role, name, plural, hp, lost, needs: &[] }
}

/// Une sorte de composants qui n'existe qu'avec l'un des équipements `needs`.
const fn extra(key: &'static str, role: Role, name: &'static str, plural: &'static str, hp: i32, lost: &'static str, needs: &'static [u8]) -> PartKind {
    PartKind { key, role, name, plural, hp, lost, needs }
}

/// Plan d'une sorte d'unité, si elle a des composants.
#[inline]
pub const fn plan(kind: u16) -> Option<&'static Plan> {
    match kind {
        U_L_AMIRAL => Some(&AMIRAL),
        U_STAR_CRUISER => Some(&CUIRASSE),
        U_FORTRESS => Some(&FORTERESSE),
        U_MOTHERSHIP => Some(&VAISSEAU_MERE),
        U_DRAGON => Some(&DRAGON),
        U_HYPER => Some(&HYPERESPACE),
        U_MASTODON => Some(&MASTODONTE),
        U_ROACH => Some(&BLATTE),
        U_SPIDER => Some(&ARAIGNEE),
        U_HAULER => Some(&PORTE_FAIX),
        U_COLOSSUS => Some(&COLOSSE),
        U_SHEPHERD => Some(&BERGER),
        U_HIVE => Some(&RUCHE),
        U_MEDUSA => Some(&MEDUSE),
        U_WORM => Some(&VER),
        U_CARRIER => Some(&PORTE_AVIONS),
        U_RAILGUN_SHIP => Some(&CANONS_DE_RAIL),
        U_BEHEMOTH => Some(&BEHEMOTH),
        U_CITE | U_CITE_VOL => Some(&CITE),
        _ => None,
    }
}

/// Sortes d'unités qui ont des composants : la réponse de `plan`, en table.
static PLANNED: [bool; UNITS.len()] = {
    let mut has = [false; UNITS.len()];
    let mut k = 0;
    while k < has.len() {
        has[k] = plan(k as u16).is_some();
        k += 1;
    }
    has
};

/// Une unité de cette sorte a-t-elle des composants ? (lu pour chaque unité à chaque tick, et autour de chaque explosion)
#[inline]
pub fn planned(kind: u16) -> bool {
    PLANNED[kind as usize]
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
    hull: Hull::Long { back: -2093, front: 2093, stern: 1624, bow: 1624 },
    crawl: 25,
};

static CUIRASSE: Plan = Plan {
    kinds: &[
        kind("batterie", Role::Gun, "Batterie laser", "Batteries laser", 5_000, "elle ne tire plus"),
        kind("tourelle", Role::Gun, "Tourelle antiaérienne", "Tourelles antiaériennes", 2_500, "elle ne tire plus"),
        kind("propulseur", Role::Drive, "Propulseur", "Propulseurs", 4_000, "vitesse à 75 %, 50 %, puis 25 % sans aucun"),
        kind("tour", Role::Radar, "Tour de commandement", "Tour de commandement", 8_000, "plus de radar"),
    ],
    parts: &[
        part(0, 891, -203, 628),
        part(0, 891, 203, 628),
        part(0, 203, -324, 628),
        part(0, 203, 324, 628),
        part(0, -648, -446, 693),
        part(0, -648, 446, 693),
        part(0, -1175, -697, 628),
        part(0, -1175, 697, 628),
        part(1, -1378, -874, 515),
        part(1, -1378, 874, 515),
        part(1, -810, -724, 515),
        part(1, -810, 724, 515),
        part(1, -243, -573, 515),
        part(1, -243, 573, 515),
        part(1, 324, -423, 515),
        part(1, 324, 423, 515),
        part(2, -2228, 0, 425),
        part(2, -2228, -567, 405),
        part(2, -2228, 567, 405),
        part(3, -1742, 0, 1641),
    ],
    arms: 16,
    hull: Hull::Long { back: -2270, front: 2107, stern: 1100, bow: 0 },
    crawl: 25,
};

static FORTERESSE: Plan = Plan {
    kinds: &[
        kind("canon", Role::Gun, "Tourelle principale", "Tourelle principale", 7_000, "elle ne tire plus"),
        kind("tourelle", Role::Gun, "Tourelle secondaire", "Tourelles secondaires", 3_500, "elle ne tire plus"),
        kind("patte", Role::Drive, "Patte", "Pattes", 2_500, "vitesse à 80 %, 60 %, 40 %, puis 25 % sans aucune"),
        kind("bulle", Role::Shield, "Générateur de bulle", "Générateur de bulle", 4_000, "plus de bulle"),
        kind("soute", Role::Bay, "Soute à robots", "Soute à robots", 2_000, "plus aucun robot de ligne fabriqué à bord"),
    ],
    parts: &[
        part(0, 243, 0, 1035),
        part(1, -100, -372, 989),
        part(1, -100, 372, 989),
        part(2, 555, -686, 786),
        part(2, 555, 686, 786),
        part(2, -555, -686, 786),
        part(2, -555, 686, 786),
        part(3, -386, 0, 1200),
        part(4, -629, 0, 543),
    ],
    arms: 3,
    hull: Hull::Round,
    crawl: 25,
};

static VAISSEAU_MERE: Plan = Plan {
    kinds: &[
        kind("bombes", Role::Gun, "Soute à bombes", "Soute à bombes", 5_500, "plus de bombes"),
        kind("baie", Role::Bay, "Baie à planeurs", "Baies à planeurs", 1_000, "planeurs fabriqués moins vite, et plus aucun sans baie"),
        kind("reacteur", Role::Drive, "Réacteur", "Réacteurs", 1_500, "vitesse en baisse avec chacun, jusqu'à 25 % sans aucun"),
    ],
    parts: &[
        part(0, 0, 0, 151),
        part(1, 970, 0, 244),
        part(1, 686, -686, 244),
        part(1, 0, -970, 244),
        part(1, -686, -686, 244),
        part(1, -970, 0, 244),
        part(1, -686, 686, 244),
        part(1, 0, 970, 244),
        part(1, 686, 686, 244),
        part(2, 680, 0, 113),
        part(2, 340, -589, 113),
        part(2, -340, -589, 113),
        part(2, -680, 0, 113),
        part(2, -340, 589, 113),
        part(2, 340, 589, 113),
    ],
    arms: 1,
    hull: Hull::Round,
    crawl: 25,
};

static DRAGON: Plan = Plan {
    kinds: &[
        kind("gueule", Role::Gun, "Gueule", "Gueule", 5_000, "elle ne crache plus de feu"),
        kind("perle", Role::Gun, "Perle d'énergie", "Perle d'énergie", 4_500, "elle ne tire plus"),
        kind("anneau", Role::Drive, "Anneau du corps", "Anneaux du corps", 2_300, "vitesse en baisse avec chacun, jusqu'à 25 % sans aucun"),
    ],
    parts: &[
        part(0, 804, 0, 50),
        part(1, 911, 0, -100),
        part(2, 309, 0, 50),
        part(2, 36, 0, 50),
        part(2, -237, 0, 50),
        part(2, -509, 0, 50),
        part(2, -775, 0, 50),
    ],
    arms: 2,
    hull: Hull::Long { back: -918, front: 947, stern: 215, bow: 215 },
    crawl: 25,
};

static HYPERESPACE: Plan = Plan {
    kinds: &[
        kind("laser", Role::Gun, "Tourelle laser", "Tourelles laser", 4_250, "elle ne tire plus"),
        kind("tourelle", Role::Gun, "Tourelle antiaérienne", "Tourelles antiaériennes", 1_500, "elle ne tire plus"),
        kind("saut", Role::Jump, "Moteur hyperespace", "Moteur hyperespace", 2_500, "plus de saut vers une balise"),
        kind("propulseur", Role::Drive, "Propulseur", "Propulseurs", 1_250, "vitesse à 60 % avec un seul, à 25 % sans aucun"),
        kind("passerelle", Role::Radar, "Passerelle", "Passerelle", 1_000, "plus de radar"),
    ],
    parts: &[
        part(0, 270, 0, 333),
        part(0, -106, 0, 368),
        part(1, -145, -438, 208),
        part(1, -145, 438, 208),
        part(2, -405, 0, 231),
        part(3, -771, -119, 177),
        part(3, -771, 119, 177),
        part(4, -434, -183, 424),
    ],
    arms: 4,
    hull: Hull::Long { back: -877, front: 963, stern: 640, bow: 150 },
    crawl: 25,
};

static MASTODONTE: Plan = Plan {
    kinds: &[
        kind("obusier", Role::Gun, "Obusier", "Obusiers", 4_500, "il ne tire plus"),
        kind("mitrailleuse", Role::Gun, "Mitrailleuse", "Mitrailleuses", 2_500, "elle ne tire plus"),
        kind("jambe", Role::Drive, "Jambe", "Jambes", 2_250, "vitesse à 80 %, 60 %, 40 %, puis 25 % sans aucune"),
    ],
    parts: &[
        part(0, 357, -82, 1160),
        part(0, 357, 82, 1160),
        part(1, 495, -269, 797),
        part(1, 495, 269, 797),
        part(2, 569, -412, 467),
        part(2, 569, 412, 467),
        part(2, -393, -412, 467),
        part(2, -393, 412, 467),
    ],
    arms: 4,
    hull: Hull::Round,
    crawl: 25,
};

static BLATTE: Plan = Plan {
    kinds: &[
        kind("mandibule", Role::Gun, "Canon-mandibule", "Canons-mandibules", 4_250, "il ne tire plus"),
        kind("antiaerien", Role::Gun, "Canon antiaérien", "Canon antiaérien", 4_000, "il ne tire plus"),
        kind("patte", Role::Drive, "Patte", "Pattes", 2_500, "vitesse en baisse avec chacune, jusqu'à 25 % sans aucune"),
    ],
    parts: &[
        part(0, 622, -70, 171),
        part(0, 622, 70, 171),
        part(1, 214, 0, 427),
        part(2, 303, -486, 309),
        part(2, 303, 486, 309),
        part(2, 0, -497, 309),
        part(2, 0, 497, 309),
        part(2, -303, -486, 309),
        part(2, -303, 486, 309),
    ],
    arms: 3,
    hull: Hull::Round,
    crawl: 25,
};

static ARAIGNEE: Plan = Plan {
    kinds: &[
        kind("laser", Role::Gun, "Laser de siège", "Laser de siège", 4_500, "il ne tire plus"),
        kind("affut", Role::Gun, "Affût antiaérien", "Affûts antiaériens", 2_500, "il ne tire plus"),
        kind("patte", Role::Drive, "Patte", "Pattes", 1_750, "vitesse en baisse avec chacune, jusqu'à 25 % sans aucune"),
    ],
    parts: &[
        part(0, 544, 0, 737),
        part(1, 235, -153, 688),
        part(1, 235, 153, 688),
        part(2, 435, -423, 1007),
        part(2, 435, 423, 1007),
        part(2, 0, -509, 1007),
        part(2, 0, 509, 1007),
        part(2, -435, -423, 1007),
        part(2, -435, 423, 1007),
    ],
    arms: 3,
    hull: Hull::Round,
    crawl: 25,
};

static PORTE_FAIX: Plan = Plan {
    kinds: &[
        kind("mitrailleuse", Role::Gun, "Tourelle de mitrailleuses", "Tourelle de mitrailleuses", 3_000, "elle ne tire plus"),
        kind("roquettes", Role::Gun, "Nacelle à roquettes", "Nacelles à roquettes", 2_000, "elle ne tire plus"),
        kind("jambe", Role::Drive, "Jambe", "Jambes", 1_500, "vitesse à 80 %, 60 %, 40 %, puis 25 % sans aucune"),
        kind("rampe", Role::Ramp, "Rampe", "Rampe", 2_000, "ses passagers descendent, plus personne ne monte à bord"),
    ],
    parts: &[
        part(0, 51, 0, 1049),
        part(1, 128, -333, 895),
        part(1, 128, 333, 895),
        part(2, 481, -374, 371),
        part(2, 481, 374, 371),
        part(2, -338, -374, 371),
        part(2, -338, 374, 371),
        part(3, -640, 0, 512),
    ],
    arms: 3,
    hull: Hull::Round,
    crawl: 25,
};

static COLOSSE: Plan = Plan {
    kinds: &[
        kind("lance", Role::Gun, "Lance laser", "Lance laser", 5_500, "elle ne tire plus"),
        kind("sulfateuse", Role::Gun, "Sulfateuse", "Sulfateuse", 5_500, "elle ne tire plus"),
        kind("jambe", Role::Drive, "Jambe", "Jambes", 5_000, "vitesse à 60 %, puis à 25 % sans aucune"),
        kind("tete", Role::Sight, "Tête", "Tête", 4_000, "il voit deux fois moins loin"),
    ],
    parts: &[
        part(0, 195, 552, 925),
        part(1, 195, -552, 925),
        part(2, 84, -299, 429),
        part(2, 84, 299, 429),
        part(3, 244, 0, 1169),
    ],
    arms: 2,
    hull: Hull::Round,
    crawl: 25,
};

static BERGER: Plan = Plan {
    kinds: &[
        kind("bras", Role::Gun, "Bras émetteur", "Bras émetteur", 10_000, "il ne tire plus"),
        extra("epaule", Role::Gun, "Arme d'épaule", "Arme d'épaule", 8_000, "elle ne tire plus", &[M_SHEPHERD_MORTAR, M_SHEPHERD_PLASMA]),
        kind("jambe", Role::Drive, "Jambe", "Jambes", 10_000, "vitesse à 60 %, puis à 25 % sans aucune"),
        kind("commandement", Role::Radar, "Émetteur de commandement", "Émetteur de commandement", 6_000, "il n'accélère plus vos unités autour de lui"),
        extra("baie", Role::Bay, "Baie d'assemblage", "Baie d'assemblage", 6_000, "plus aucun Mâtin fabriqué à bord", &[M_SHEPHERD_BAY]),
    ],
    parts: &[
        part(0, 198, -560, 1186),
        part(1, -99, 448, 1449),
        part(2, 53, -237, 369),
        part(2, 53, 237, 369),
        part(3, 198, 0, 1515),
        part(4, -165, 0, 659),
    ],
    arms: 2,
    hull: Hull::Round,
    crawl: 25,
};

static RUCHE: Plan = Plan {
    kinds: &[
        kind("glande", Role::Gun, "Glande à acide", "Glande à acide", 1_800, "elle ne crache plus"),
        kind("couveuse", Role::Bay, "Couveuse", "Couveuse", 1_400, "plus aucun rongeur pondu"),
        kind("patte", Role::Drive, "Patte", "Pattes", 800, "vitesse en baisse avec chacune, jusqu'à 25 % sans aucune"),
    ],
    parts: &[
        part(0, 536, 0, 491),
        part(1, -424, 0, 246),
        part(2, 279, -355, 579),
        part(2, 279, 355, 579),
        part(2, -45, -460, 579),
        part(2, -45, 460, 579),
        part(2, -357, -355, 579),
        part(2, -357, 355, 579),
    ],
    arms: 1,
    hull: Hull::Round,
    crawl: 25,
};

static MEDUSE: Plan = Plan {
    kinds: &[
        kind("filaments", Role::Gun, "Filaments", "Filaments", 3_000, "ils ne saisissent plus de proie"),
        kind("poches", Role::Trail, "Poches à acide", "Poches à acide", 2_500, "plus de traînée d'acide"),
        kind("ombrelle", Role::Drive, "Ombrelle", "Ombrelle", 3_500, "vitesse à 25 %"),
    ],
    parts: &[
        part(0, 0, 0, -603),
        part(1, 167, 0, 586),
        part(2, -435, 0, 167),
    ],
    arms: 1,
    hull: Hull::Round,
    crawl: 25,
};

static VER: Plan = Plan {
    kinds: &[
        kind("gueule", Role::Gun, "Gueule", "Gueule", 4_600, "elle ne mord plus"),
        kind("anneau", Role::Drive, "Anneau du corps", "Anneaux du corps", 1_600, "vitesse à 85 %, 75 %, 60 %, puis 50 % sans aucun"),
    ],
    parts: &[
        part(0, 563, 0, 1539),
        part(1, -113, -56, 338),
        part(1, -488, -120, 300),
        part(1, -833, -45, 278),
        part(1, -1145, 75, 248),
    ],
    arms: 1,
    hull: Hull::Long { back: -1651, front: 713, stern: 260, bow: 420 },
    crawl: 50,
};

static PORTE_AVIONS: Plan = Plan {
    kinds: &[
        kind("tourelle", Role::Gun, "Tourelle antiaérienne", "Tourelle antiaérienne", 1_000, "elle ne tire plus"),
        kind("ascenseur", Role::Bay, "Ascenseur", "Ascenseurs", 750, "intercepteurs fabriqués deux fois moins vite, et plus aucun sans ascenseur"),
        kind("radar", Role::Radar, "Radar", "Radar", 600, "plus de radar"),
        kind("helice", Role::Drive, "Hélice", "Hélices", 700, "vitesse à 60 % avec une seule, à 25 % sans aucune"),
    ],
    parts: &[
        part(0, 388, -145, 141),
        part(1, -372, -137, 118),
        part(1, -97, 145, 118),
        part(2, -105, -162, 417),
        part(3, -550, -81, 8),
        part(3, -550, 81, 8),
    ],
    arms: 1,
    hull: Hull::Long { back: -606, front: 582, stern: 207, bow: 180 },
    crawl: 25,
};

static CANONS_DE_RAIL: Plan = Plan {
    kinds: &[
        kind("rail", Role::Gun, "Tourelle à canons de rail", "Tourelles à canons de rail", 1_150, "elle ne tire plus"),
        kind("missiles", Role::Gun, "Lance-missiles antiaérien", "Lance-missiles antiaérien", 750, "il ne tire plus"),
        kind("radar", Role::Radar, "Radar", "Radar", 500, "plus de radar"),
        kind("helice", Role::Drive, "Hélice", "Hélices", 600, "vitesse à 60 % avec une seule, à 25 % sans aucune"),
    ],
    parts: &[
        part(0, 227, 0, 130),
        part(0, 71, 0, 164),
        part(1, -36, 0, 195),
        part(2, -156, 0, 383),
        part(3, -429, -58, 6),
        part(3, -429, 58, 6),
    ],
    arms: 3,
    hull: Hull::Long { back: -533, front: 468, stern: 135, bow: 80 },
    crawl: 25,
};

static BEHEMOTH: Plan = Plan {
    kinds: &[
        kind("faux", Role::Gun, "Faux", "Faux", 4_000, "elles ne frappent plus"),
        kind("dards", Role::Gun, "Dards antiaériens", "Dards antiaériens", 3_000, "ils ne partent plus"),
        kind("patte", Role::Drive, "Patte", "Pattes", 2_800, "vitesse à 80 %, 60 %, 40 %, puis 25 % sans aucune"),
    ],
    parts: &[
        part(0, 400, 0, 734),
        part(1, -167, 0, 834),
        part(2, 117, -417, 509),
        part(2, 117, 417, 509),
        part(2, -492, -409, 484),
        part(2, -492, 409, 484),
    ],
    arms: 2,
    hull: Hull::Round,
    crawl: 25,
};

/// Cité des Anciens, posée ou en vol : son cœur. Les bâtiments de ses dalles sont des unités à part (legataires/batiments.rs),
/// listées et visées avec eux (legataires/visee.rs).
static CITE: Plan = Plan {
    kinds: &[
        kind("canon", Role::Gun, "Canon central", "Canon central", 800, "il ne tire plus"),
        kind("antiaerien", Role::Gun, "Antiaérien central", "Antiaérien central", 700, "il ne tire plus"),
        kind("emetteur", Role::Shield, "Émetteur de la bulle", "Émetteur de la bulle", 900, "plus de bulle ni de surcharge"),
        kind("radar", Role::Radar, "Radar", "Radar", 400, "plus de radar"),
        kind("moteurs", Role::Drive, "Moteurs", "Moteurs", 700, "la Cité vole deux fois moins vite"),
        kind("soute", Role::Forge, "Soute à drones", "Soute à drones", 500, "la Cité ne fabrique plus de drones"),
    ],
    parts: &[
        part(0, 0, 0, 738),
        part(1, 114, 0, 1030),
        part(2, 572, 0, 280),
        part(3, 0, -369, 776),
        part(4, -604, 0, 178),
        part(5, 350, 318, 286),
    ],
    arms: 2,
    hull: Hull::Round,
    crawl: 50,
};
