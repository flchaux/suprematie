//! Anciens (voir docs/spec/races.md, « Anciens », et docs/propositions/anciens.md).
//!
//! - Une seule base, la Cité (`U_CITE`) : c'est le commandant du joueur. Posée, elle a sous elle son emprise au sol
//!   (`B_CITE_DOCK`, BASE × BASE cases) : les hangars, qui fabriquent les unités de la race. Les coups reçus par
//!   l'emprise vont à la Cité (`combat::damage_building`). Posée, la Cité ne bouge pas et tire (`held`).
//! - Deux ressources, sur le compte du joueur (`Player::purse`) : la masse (`MASSE`) et l'énergie (`ENERGIE`),
//!   plafonnées (CAP_MASSE, CAP_ENERGIE). Le cœur de la Cité produit de l'énergie (CORE_E par seconde, EPPZ_E de plus
//!   par EPPZ capturé).
//! - Les collecteurs (`U_L_COLLECTOR`, volants, sans arme) se posent sur un gisement (ordre de récolte) et y restent ;
//!   ils en tirent de la masse (fer, cuivre, silicium) ou de l'énergie (hydrocarbure, geyser, cristal), qui arrive
//!   directement au compte par lévitation, sans trajet, tant que la Cité est posée à BEAM_RANGE cases au plus. Le
//!   débit ne dépend pas de la distance ; le transfert coûte de l'énergie selon la longueur du trait
//!   (`collecte::transfer_cost`). Cité en vol, sous l'eau ou détruite, hors de portée, ou
//!   compte plein : la collecte attend, le collecteur reste posé. Les gisements s'épuisent comme pour les autres races
//!   (`gisements`, `puits`).
//! - Les hangars se paient sur le compte : l'usine prend dans le compte ce que sa file demande (`feed_factory`), rend
//!   au compte ce qu'elle n'utilise plus (`buildings::factory_trim`), et fabrique sans électricité.
//! - Vol (ordre « Déployer », `toggle`) : posée, la Cité fait trembler le sol LIFT_TICKS (3 s), puis décolle : ses
//!   hangars disparaissent (leur file est rendue au compte) et elle devient la Cité en vol (`U_CITE_VOL`, volante :
//!   antiaérien et avions seulement). Le décollage coûte LIFT_E énergie, payée à l'ordre (rendue s'il est annulé ;
//!   sans réserve, il est refusé : EV_CITE_NO_LIFT). En vol, elle paie FLY_E énergie par seconde. Quand la réserve ne
//!   paie plus une seconde de vol, elle se pose d'elle-même à la place libre la plus proche (`forced_landing`,
//!   EV_CITE_FORCED_LAND). « Déployer » en vol : elle se pose en LAND_TICKS (10 s), immobile, là où son aire de pose
//!   trouve sa place (`base_spot`) ; sans place, elle reste en l'air (EV_CITE_NO_LAND).
//! - Croissance (`croissance`) : 36 stades, les paliers de l'emplacement `SLOT_CITE_EXT` de ses évolutions. La Cité
//!   commence par son cœur seul. Chaque stade ajoute une passerelle et une dalle, six cercles de six : trois rangs
//!   sur les grandes branches, puis trois sur les branches intermédiaires. hangars (fabrication +25 %), défense (une
//!   tourelle, bulle +1 case et +1 500 points), savoir (un laboratoire, cœur +5 E/s, réserve d'énergie +1 000). Toute
//!   dalle donne 1 500 PV et 250 de réserve de masse. Elles se paient et se construisent comme les autres évolutions,
//!   Cité posée seulement ; « en boucle », la Cité lance la suivante dès qu'elle le peut.

pub mod artefacts;
pub mod avant_postes;
pub mod batiments;
pub mod bulle;
pub mod collecte;
pub mod croissance;
pub mod debit;
pub mod disrupteur;
pub mod dome;
pub mod energie;
pub mod flotte;
pub mod flux;
pub mod garde;
pub mod lien;
pub mod modes;
pub mod munitions;
pub mod orbite;
pub mod porteur;
pub mod pouvoirs;
pub mod recherche;
pub mod relai;
pub mod visee;

pub use croissance::{set_stage, stage_of, STAGES};

use crate::ameliorations::{has_rank, M_CITE_ARMES3, M_CITE_BULLE3, M_CITE_COQUE3, M_CITE_SOUTE};
use crate::ancrage::Ref;
use crate::buildings;
use crate::composants::{self, Role};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::world::*;

/// Emprise de la Cité posée : BASE × BASE cases, centrée sur elle.
pub const BASE: i32 = 6;
/// Énergie produite par le cœur de la Cité (par seconde), et par chaque EPPZ capturé.
pub const CORE_E: i32 = 12;
pub const EPPZ_E: i32 = 40;
/// Plafonds du compte.
pub const CAP_MASSE: i32 = 1000;
pub const CAP_ENERGIE: i32 = 2000;
/// Compte de départ et collecteurs de départ.
pub const START_MASSE: i32 = 300;
pub const START_ENERGIE: i32 = 600;
pub const START_COLLECTORS: usize = 3;
/// Portée du transfert des collecteurs vers la Cité posée (cases) : au-delà, rien n'arrive.
pub const BEAM_RANGE: i32 = 60;
/// Débits de collecte, en millièmes d'unité par tick (20 ticks par seconde), avant la pureté : 0,5 M/s sur le minerai,
/// 4 E/s sur l'hydrocarbure, 6 E/s sur un geyser, 10 E/s sur le cristal (deux fois moins d'énergie depuis le 22
/// décembre 2026 : le gisement s'épuise au même rythme qu'avant).
const ORE_RATE: u32 = 25;
const HYDRO_RATE: u32 = 200;
const GEYSER_RATE: u32 = 300;
const CRYSTAL_RATE: u32 = 500;
/// Énergie tirée d'un puits d'hydrocarbure ou d'un gisement de cristal pour une unité de sa réserve.
const HYDRO_PER_DRAW: u32 = 6;
const CRYSTAL_PER_DRAW: u32 = 20;
/// Soute du collecteur (recyclage des épaves, sauvegardes d'avant le transfert direct) vidée vers la Cité à portée :
/// unités par tick.
const BEAM_FLOW: u16 = 2;
/// La Cité embarque les petites unités de son joueur comme un transport (units::can_load) : places à bord, et rayon
/// le plus grand admis (sous-unités : celui des unités qu'emporte un transport ordinaire). Au sol comme en vol ; elles
/// voyagent avec elle, et sortent autour d'elle si elle est détruite (combat::kill_unit).
pub const CITE_CARRY: usize = 12;

/// Améliorations construites sur la Cité, débloquées par les recherches « Plans … » (ameliorations/table.rs,
/// `M_CITE_ARMES1`…) : dégâts de ses armes (%), recharge (%), vitesse (%), points de vie (‰ de plus), points de bulle
/// par E, drones rangés de plus. La portée passe par les armes 180 et 181 (`cite_weapon`).
pub const CANONS_PCT: i32 = 130;
pub const CADENCE_PCT: u16 = 75;
pub const MOTEURS_PCT: i32 = 150;
pub const BLINDAGE: i32 = 250;
pub const RECHARGE_PER_E: i32 = 3;
pub const SOUTE_DRONES: i32 = 8;

/// Arme d'une Cité aux améliorations `mods` (centre ou tourelle d'une dalle : `gun_mods`) : canon central, antiaérien
/// central, tourelle de défense et antiaérien de batterie à longue portée avec Canons à longue portée.
pub fn cite_weapon(mods: u64, wi: u8) -> u8 {
    if !has_rank(mods, M_CITE_ARMES3) {
        return wi;
    }
    long_weapon(wi)
}

/// Arme à longue portée de l'arme `wi` de la Cité (elle-même si elle n'en a pas).
pub fn long_weapon(wi: u8) -> u8 {
    match wi {
        W_CITE_CANON => W_CITE_CANON_LONG,
        W_CITE_AA => W_CITE_AA_CENTRE_LONG,
        W_CITE_TOURELLE => W_CITE_TOURELLE_LONG,
        34 => W_CITE_AA_LONG,
        _ => wi,
    }
}

/// Améliorations de la Cité qui s'appliquent aux armes de l'unité `s` : les siennes pour la Cité, celles de sa Cité
/// pour un bâtiment de dalle (0 sans Cité).
pub fn gun_mods(w: &World, s: usize) -> u64 {
    if w.units.kind[s] == U_L_DALLE {
        batiments::host_of(w, s).map_or(0, |h| w.units.cold[h].mods)
    } else {
        w.units.cold[s].mods
    }
}

/// Arme de la Cité (son centre, ou un bâtiment de dalle armé) : les améliorations d'armes de la Cité s'y appliquent.
#[inline]
pub fn cite_gun(kind: u16) -> bool {
    is_cite(kind) || kind == U_L_DALLE
}

/// Les armes de l'unité `s` (Cité, ou bâtiment de dalle : celles de sa Cité) attendent-elles ce tick ? Énergie du
/// poste Armes qui manque (`energie::guns_tick`), Cité immergée ; un bâtiment de dalle sans Cité ou dont la Cité est
/// paralysée ne tire pas.
pub fn guns_held(w: &World, s: usize) -> bool {
    let host = if w.units.kind[s] == U_L_DALLE {
        match batiments::host_of(w, s) {
            Some(h) if w.units.cold[h].stun == 0 => h,
            _ => return true,
        }
    } else if is_cite(w.units.kind[s]) {
        s
    } else {
        return false;
    };
    !energie::guns_tick(w, host) || pouvoirs::submerged(w, host)
}
pub const CITE_CARRY_R: i32 = 300;
/// Décollage (le sol tremble ; au rendu, elle commence à monter) : 3 s. Atterrissage : 10 s.
pub const LIFT_TICKS: u16 = 60;
pub const LAND_TICKS: u16 = 200;
/// Énergie payée par seconde de vol.
pub const FLY_E: i32 = 30;
/// Énergie payée au décollage (à l'ordre ; rendue si le décollage est annulé).
pub const LIFT_E: i32 = 800;
/// Atterrissage forcé (réserve vide en vol) : la place libre est cherchée à cette distance au plus (cases).
pub const FORCED_SEARCH: i32 = 40;
/// Phases de vol de la Cité (`Cite::phase`).
pub const PH_LANDED: u8 = 0;
pub const PH_LIFTING: u8 = 1;
pub const PH_FLYING: u8 = 2;
pub const PH_LANDING: u8 = 3;
/// Cité ne trouvant pas où se poser : (joueur, x, y) en sous-unités.
pub const EV_CITE_NO_LAND: i32 = 126;
/// Décollage refusé faute d'énergie : (joueur, x, y, énergie demandée).
pub const EV_CITE_NO_LIFT: i32 = 130;
/// Réserve vide en vol, la Cité va se poser : (joueur, x, y) de la place choisie, en sous-unités.
pub const EV_CITE_FORCED_LAND: i32 = 131;
/// Effets d'une dalle d'extension : points de vie (‰ des PV de base), réserve de masse ; hangars, défense, savoir.
const DALLE_HP: i32 = 125;
const DALLE_MASSE: i32 = 250;
const HANGAR_PCT: u32 = 25;
pub const DEF_HP: i32 = 1500;
/// Rayon de la bulle de la Cité par niveau (cases) : le niveau 1 couvre le premier rang de dalles, le 2 deux rangs,
/// le 3 les trois (dalles à 5,1 et 6,7 cases du centre au premier rang, 8,4 et 9,9 au deuxième, 11,4 et 13,0 au
/// troisième ; batiments::SLAB_POS). Les évolutions de défense donnent les niveaux 2 et 3 (`M_CITE_BULLE1`, `2`).
pub const BUBBLE_R: [i32; 3] = [8, 11, 14];
pub const SAVOIR_E: i32 = 5;
pub const SAVOIR_CAP: i32 = 1000;

/// État d'une Cité (par Cité, rangé par case d'unité croissante).
#[derive(Clone, Default, Debug)]
pub struct Cite {
    pub unit: u32,
    /// emprise au sol (hangars) de la Cité posée (NONE : en vol)
    pub dock: Ref,
    /// coin de son emprise (cases)
    pub bx: i32,
    pub by: i32,
    /// phase de vol (PH_…) et ticks restants du décollage ou de l'atterrissage
    pub phase: u8,
    pub timer: u16,
    /// curseurs des postes (‰ : bouclier, armes, production, recherche ; tout à zéro : l'Équilibre, voir energie.rs)
    pub cursors: [u16; 4],
    /// brûler la masse, Synthèse sans bâtiment (energie::MODE_… ; sans effet depuis le brûleur et le synthétiseur de
    /// masse, toujours 0 après un ordre)
    pub mode: u8,
    /// ce qui manque (‰) aux armes et à la production de ce qu'ils ont demandé la seconde passée
    pub fire_cut: u16,
    pub prod_cut: u16,
    /// énergie reçue et demandée par chaque poste la seconde passée (interface)
    pub got: [i32; 4],
    pub dem: [i32; 4],
    /// énergie de recherche gagnée d'avance (artefacts), versée aux recherches suivantes
    pub bank: i32,
    /// artefacts trouvés (chacun : +ARTEFACT_PCT % de production du cœur)
    pub relics: u8,
    /// croissance en boucle : la dalle suivante se lance dès qu'elle peut (croissance.rs)
    pub grow: bool,
    /// artefacts du joueur (artefacts.rs), posés au premier tick
    pub placed: bool,
    pub arts: Vec<artefacts::Artefact>,
    /// surcharge (pouvoirs.rs) : recharge partagée avec la décharge, et ticks où la bulle garde son surplus
    pub surge_cd: u16,
    pub surge_left: u16,
    /// bulle en voile
    pub veil: bool,
    /// drones rangés (munitions.rs)
    pub drones: u16,
    /// satellite de veille (orbite.rs) : point veillé, ticks de veille restants, recharge
    pub sat_x: i32,
    pub sat_y: i32,
    pub sat_left: u16,
    pub sat_cd: u16,
    /// frappe orbitale : recharge
    pub strike_cd: u16,
    /// drones : fabrication du suivant (points, sur munitions::DRONE_WORK), drones retenus
    pub drone_work: u16,
    pub drone_hold: bool,
    /// vaisseau amiral du joueur (flotte.rs ; relu chaque seconde)
    pub amiral: u32,
    /// bâtiment de chaque dalle d'extension, dans l'ordre des stades (batiments.rs : 0 vide, 1 hangars, 2 défense,
    /// 3 savoir)
    pub slots: Vec<u8>,
    /// chantier unique d'un bâtiment de dalle des formats 49 à 56 : dalle (indice + 1 ; 0 : aucun), bâtiment, ticks de
    /// travail faits (relu dans `jobs` à la lecture : batiments::upgrade_jobs ; toujours vide ensuite)
    pub job_slot: u8,
    pub job_kind: u8,
    pub job_work: u16,
    /// bâtiment-cible de chaque dalle (unité `U_L_DALLE`, NONE : aucun ; batiments::units_tick)
    pub slab_units: Vec<u32>,
    /// relais en service du joueur (références de bâtiments ; relai.rs, relu chaque seconde)
    pub relays: Vec<u32>,
    /// drones (munitions.rs) : fabrication en pause, usage du stock (munitions::USE_…)
    pub drone_pause: bool,
    pub drone_use: u8,
    /// chantiers de bâtiment de dalle en cours, dans l'ordre où ils ont été lancés (batiments::job : dalle, bâtiment,
    /// ticks de travail faits)
    pub jobs: Vec<u32>,
    /// avant-postes du joueur (avant_postes.rs), par référence de bâtiment croissante
    pub outposts: Vec<avant_postes::Outpost>,
    /// décombres de chaque dalle dont le bâtiment a été détruit : tick avant lequel rien ne s'y rebâtit (0 : aucun ;
    /// batiments::units_tick, `build`)
    pub slab_debris: Vec<u32>,
    /// réglage des brûleurs du format 63, en dixièmes retirés de leur capacité (relu dans `conv` à la lecture :
    /// energie::upgrade_conv ; toujours 0 ensuite)
    pub burn_cut: u8,
    /// curseur de conversion (energie.rs, `convert`), en dixièmes de la capacité : de 1 à 10 les brûleurs de masse, de
    /// -1 à -10 les synthétiseurs, 0 rien
    pub conv: i8,
}
crate::ser_struct!(Cite { unit, dock, bx, by; since 45: phase, timer; since 46: cursors, mode, fire_cut, prod_cut, got, dem, bank, relics, grow, placed, arts, surge_cd, surge_left, veil, drones, sat_x, sat_y, sat_left, sat_cd, strike_cd; since 47: drone_work, drone_hold; since 48: amiral; since 49: slots, job_slot, job_kind, job_work; since 53: slab_units; since 54: relays; since 57: drone_pause, drone_use; since 58: jobs, outposts; since 61: slab_debris; since 63: burn_cut; since 64: conv });

/// Joueur de la race.
#[inline]
pub fn is_legat(w: &World, p: u8) -> bool {
    w.players.get(p as usize).is_some_and(|pl| pl.race == RACE_LEGAT)
}

/// La Cité, posée ou en vol.
#[inline]
pub fn is_cite(kind: u16) -> bool {
    kind == U_CITE || kind == U_CITE_VOL
}

#[inline]
pub fn is_collector(kind: u16) -> bool {
    kind == U_L_COLLECTOR
}

/// Indice de l'état de la Cité `s` dans `World::cites`.
pub fn cite_of(w: &World, s: usize) -> Option<usize> {
    let id = w.unit_id(s);
    w.cites.iter().position(|c| c.unit == id)
}

/// Emprise au sol de la Cité `s` posée (None : en vol, ou pas une Cité).
pub fn dock_of(w: &World, s: usize) -> Option<usize> {
    if w.units.kind[s] != U_CITE {
        return None;
    }
    let i = cite_of(w, s)?;
    w.building(w.cites[i].dock.0)
}

/// Cité (indice d'unité) dont `b` est l'emprise.
pub fn cite_of_dock(w: &World, b: usize) -> Option<usize> {
    let r = Ref(w.building_ref(b));
    w.cites.iter().find(|c| c.dock == r).and_then(|c| w.unit(c.unit))
}

/// La Cité `s` est posée : immobile, elle tire ; ses ordres attendent.
#[inline]
pub fn held(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_CITE && dock_of(w, s).is_some()
}

/// Cité posée du joueur `p` (indice d'unité).
pub fn landed_cite(w: &World, p: u8) -> Option<usize> {
    let s = w.unit(w.players.get(p as usize)?.commander)?;
    held(w, s).then_some(s)
}

/// Dalles d'extension de la Cité du joueur `p` (0 sans Cité).
pub fn stage(w: &World, p: u8) -> i32 {
    stage_of(cite_mods(w, p))
}

/// Améliorations de la Cité du joueur `p` (0 : pas de Cité).
pub fn cite_mods(w: &World, p: u8) -> u64 {
    w.players.get(p as usize).and_then(|pl| w.unit(pl.commander)).filter(|&s| is_cite(w.units.kind[s])).map_or(0, |s| w.units.cold[s].mods)
}

/// Dalles de hangars qu'une unité des Anciens demande pour sortir des hangars : aucune jusqu'au palier 2, deux aux
/// paliers 3 et 4, quatre au palier 5, six au-delà. Le vaisseau amiral n'en demande pas : il demande le dock amiral
/// (`queue_locked`).
pub fn hangars_needed(kind: u16) -> u8 {
    let d = udef(kind);
    // (sans hangars, la Cité ne fabrique que des collecteurs : 21 décembre 2026)
    if d.race != RACE_LEGAT || kind == U_L_AMIRAL || is_collector(kind) {
        return 0;
    }
    match d.tier {
        0..=2 => 1,
        3 | 4 => 2,
        5 => 4,
        _ => 6,
    }
}

/// Dalles de hangars de la Cité dont `b` est l'emprise (None : un autre bâtiment).
pub fn dock_level(w: &World, b: usize) -> Option<u8> {
    let bb = &w.buildings[b];
    (bb.kind == B_CITE_DOCK).then(|| batiments::of_player(w, bb.owner).0 as u8)
}

/// Vrai si les hangars `b` de la Cité ne peuvent pas mettre `kind` en file : il manque des dalles de hangars, ou le
/// dock amiral pour le vaisseau amiral.
pub fn queue_locked(w: &World, b: usize, kind: u16) -> bool {
    // (avant-poste : des collecteurs seulement, avec son Hangar à collecteurs)
    if w.buildings[b].kind == B_L_AVANT_POSTE {
        return avant_postes::queue_locked(w, b, kind);
    }
    let Some(n) = dock_level(w, b) else { return false };
    n < hangars_needed(kind) || (kind == U_L_AMIRAL && !batiments::dock(w, w.buildings[b].owner))
}

/// Fiche des hangars `b` de la Cité : `,"legat":{"dockAmiral":…}` (vide pour un autre bâtiment).
pub fn dock_info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    if bb.kind == B_L_AVANT_POSTE {
        return avant_postes::info(w, b);
    }
    if bb.kind == B_L_RELAI {
        return relai::info(w, b);
    }
    if bb.kind != B_CITE_DOCK {
        return String::new();
    }
    format!(",\"legat\":{{\"dockAmiral\":{}}}", batiments::dock(w, bb.owner))
}

/// Hangars `b` posés sur l'eau : une unité au sol de la file attend que la Cité se pose à terre.
pub fn dock_blocked(w: &World, b: usize, kind: u16) -> bool {
    let bb = &w.buildings[b];
    if bb.kind != B_CITE_DOCK || udef(kind).layer != Layer::Land {
        return false;
    }
    let (cx, cy) = bb.center();
    w.map.is_water(cx / TILE, cy / TILE)
}

/// Arpenteur camouflé : à l'arrêt (sans ordre) et sans avoir tiré depuis peu, aucun ennemi ne le voit sans détection.
pub fn camouflaged(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_L_ARPENTEUR && w.units.cold[s].reveal == 0 && w.units.cold[s].orders.is_empty()
}

/// Points de vie de la Cité (‰) : 1 500 de plus par dalle d'extension, 250 de plus avec Blindage renforcé.
pub fn hp_mult(w: &World, p: u8, kind: u16) -> i32 {
    if is_cite(kind) {
        let mods = cite_mods(w, p);
        let armor = if has_rank(mods, M_CITE_COQUE3) { BLINDAGE } else { 0 };
        1000 + DALLE_HP * stage_of(mods) + armor
    } else {
        1000
    }
}

/// Bulle de la Cité `s` (rayon en cases, points) : celle de ses évolutions, plus les dalles de défense.
pub fn shield(w: &World, s: usize, base: (i32, i32)) -> (i32, i32) {
    let (_, d, _) = batiments::of_unit(w, s);
    let hp = base.1 + DEF_HP * d;
    // (Bulle dense : +50 %)
    let hp = if w.players[w.units.owner[s] as usize].has_tech(T_L_BULLE) { hp * 3 / 2 } else { hp };
    // (sous voile : la moitié ; le rayon est celui du niveau, les tourelles de défense ne l'élargissent pas)
    (base.0, pouvoirs::veil_hp(w, s, hp))
}

/// Bulle d'un bâtiment des Anciens `b` posé sur la carte (rayon en cases, points au plus) : la tourelle de garde, ou
/// l'avant-poste selon ses améliorations ; (0, 0) pour les autres.
pub fn building_shield(w: &World, b: usize) -> (i32, i32) {
    match w.buildings[b].kind {
        B_L_GARDE => (bdef(B_L_GARDE).shield_r, bdef(B_L_GARDE).shield_hp),
        B_L_AVANT_POSTE => avant_postes::shield(w, b),
        _ => (0, 0),
    }
}

/// Niveau de la bulle de la Cité `s` (1 à 3) : 1 d'origine, puis un par agrandissement (évolutions de défense I et II).
pub fn bubble_level(w: &World, s: usize) -> i32 {
    let mods = w.units.cold[s].mods;
    if has_rank(mods, crate::ameliorations::M_CITE_BULLE2) {
        3
    } else if has_rank(mods, crate::ameliorations::M_CITE_BULLE1) {
        2
    } else {
        1
    }
}

/// Vitesse de fabrication des hangars du joueur `p` (%) : +25 % par dalle de hangars.
pub fn hangar_pct(w: &World, p: u8) -> u32 {
    100 + HANGAR_PCT * batiments::of_player(w, p).0 as u32
}

/// Production du cœur en plus par artefact trouvé (%), et avec le Réacteur II.
pub const ARTEFACT_PCT: i32 = 3;
pub const REACTEUR_PCT: i32 = 30;

/// Énergie produite par seconde par le cœur de la Cité du joueur `p` : le cœur, les laboratoires et les réacteurs bâtis
/// sur ses dalles (plus 30 % avec le Réacteur II, 3 % par artefact trouvé), les EPPZ capturés, et les cœurs des
/// avant-postes.
pub fn core_e(w: &World, p: u8) -> i32 {
    core_ce(w, p) / 100 + avant_postes::income(w, p)
}

/// Revenu du cœur de la Cité, sans les avant-postes, en centièmes d'E par seconde (les pourcentages comptent même sur un petit cœur ; `core_e` en E
/// entières pour l'affichage).
pub fn core_ce(w: &World, p: u8) -> i32 {
    let pl = &w.players[p as usize];
    let relics = lien::cite(w, p).and_then(|s| cite_of(w, s)).map_or(0, |i| w.cites[i].relics as i32);
    let pct = 100 + if pl.has_tech(T_L_REACTEUR) { REACTEUR_PCT } else { 0 } + ARTEFACT_PCT * relics;
    let dalles = SAVOIR_E * batiments::of_player(w, p).2 + batiments::REACTEUR_E * batiments::n_player(w, p, batiments::REACTEUR);
    (CORE_E + dalles) * pct + 100 * EPPZ_E * pl.eppz as i32
}

/// Débit `r` d'un collecteur du joueur `p`, avec ses bonus : Collecte fine +25 %, puis +SILO_PCT % par silo de la Cité.
pub fn collect_rate(w: &World, p: u8, r: u32) -> u32 {
    let r = if w.players[p as usize].has_tech(T_L_COLLECTE) { r * 5 / 4 } else { r };
    r * (100 + batiments::SILO_PCT * batiments::n_player(w, p, batiments::SILO) as u32) / 100
}

/// Plafond du compte du joueur `p` pour `it` (dalles d'extension, silos, laboratoires et avant-postes compris).
pub fn cap(w: &World, p: u8, it: u8) -> i32 {
    let n = stage(w, p);
    let posts = avant_postes::active(w, p) as i32;
    if it == MASSE {
        CAP_MASSE + DALLE_MASSE * n + batiments::SILO_MASSE * batiments::n_player(w, p, batiments::SILO) + avant_postes::CAP_M * posts
    } else {
        // (Accumulateurs : +50 %)
        let e = CAP_ENERGIE + SAVOIR_CAP * batiments::of_player(w, p).2;
        (if w.players[p as usize].has_tech(T_L_ACCUS) { e * 3 / 2 } else { e }) + avant_postes::CAP_E * posts
    }
}

/// Ajoute au plus `n` unités de `it` au compte du joueur `p` (dans la limite du plafond) ; renvoie ce qui est entré.
pub fn credit(w: &mut World, p: u8, it: u8, n: i32) -> i32 {
    let room = cap(w, p, it);
    let pl = &mut w.players[p as usize];
    let room = (room - pl.purse[it as usize]).max(0);
    let n = n.min(room).max(0);
    pl.purse[it as usize] += n;
    pl.produced[it as usize] += n as u32;
    n
}

/// Une Cité vient d'apparaître : son état, rangé par case d'unité croissante.
pub fn cite_added(w: &mut World, s: usize) {
    let id = w.unit_id(s);
    w.cites.retain(|c| slot_of(c.unit) != s);
    let k = w.cites.partition_point(|c| slot_of(c.unit) < s);
    w.cites.insert(k, Cite { unit: id, ..Cite::default() });
}

/// Coin de l'emprise de la Cité `s` qui se pose : le carré le plus proche d'elle, sinon le premier libre à trois cases
/// au plus (anneaux, rangée puis colonne croissantes).
fn base_spot(w: &World, s: usize) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (cx, cy) = ((w.units.x[s] + TILE / 2) / TILE - BASE / 2, (w.units.y[s] + TILE / 2) / TILE - BASE / 2);
    for r in 0..=3i32 {
        for dy in -r..=r {
            for dx in -r..=r {
                if dx.abs().max(dy.abs()) == r && buildings::can_place(w, owner, B_CITE_DOCK, cx + dx, cy + dy, 0) {
                    return Some((cx + dx, cy + dy));
                }
            }
        }
    }
    None
}

/// La Cité `s` se pose : son emprise au sol, et elle se cale au centre. Renvoie faux s'il n'y a pas de place.
pub fn land(w: &mut World, s: usize) -> bool {
    if cite_of(w, s).is_none() {
        cite_added(w, s);
    }
    let Some(i) = cite_of(w, s) else { return false };
    if w.building(w.cites[i].dock.0).is_some() {
        return true;
    }
    let Some((bx, by)) = base_spot(w, s) else { return false };
    let owner = w.units.owner[s];
    let Some(b) = buildings::place_building(w, owner, B_CITE_DOCK, bx, by, 0) else { return false };
    buildings::complete_building(w, b);
    // les unités fabriquées se rassemblent devant la Cité
    let (x, y) = ((bx + BASE / 2) * TILE, (by + BASE / 2) * TILE);
    w.buildings[b].rally = (x, y + (BASE + 3) * TILE);
    let r = Ref(w.building_ref(b));
    let c = &mut w.cites[i];
    c.dock = r;
    c.bx = bx;
    c.by = by;
    w.units.x[s] = x;
    w.units.y[s] = y;
    w.units.px[s] = x;
    w.units.py[s] = y;
    w.units.cold[s].orders.clear();
    true
}

/// Départ d'un joueur de la race : la Cité posée, ses collecteurs, envoyés sur les gisements les plus proches.
pub fn place_start(w: &mut World, p: usize) {
    let Some(s) = w.unit(w.players[p].commander).filter(|&s| w.units.kind[s] == U_CITE) else { return };
    land(w, s);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let mut spots: Vec<(i64, usize)> = w.map.spots.iter().enumerate().filter(|(_, sp)| sp.kind != 0).map(|(i, sp)| (dist2(x, y, (sp.x + 1) * TILE, (sp.y + 1) * TILE), i)).collect();
    spots.sort_unstable();
    for k in 0..START_COLLECTORS {
        let (cx, cy) = (x + (k as i32 - 1) * 2 * TILE, y + (BASE + 2) * TILE);
        let id = w.spawn_unit(U_L_COLLECTOR, p as u8, cx, cy);
        if let Some(&(_, i)) = spots.get(k) {
            let sp = w.map.spots[i];
            w.units.cold[slot_of(id)].orders.push(Order::Harvest { x: sp.x, y: sp.y });
        }
    }
}

/// Gisement (indice de `map.spots`, geysers compris) dont la case (x, y) fait partie.
fn spot_at(w: &World, x: i32, y: i32) -> Option<usize> {
    w.map.spots.iter().position(|s| s.x <= x && x < s.x + 2 && s.y <= y && y < s.y + 2)
}

/// Ce que le collecteur tire de la case (x, y) : l'objet (masse ou énergie) ; None si ce n'est pas un gisement.
pub fn yield_at(w: &World, x: i32, y: i32) -> Option<u8> {
    if !w.map.inside(x, y) {
        return None;
    }
    let i = spot_at(w, x, y)?;
    match w.map.spots[i].kind {
        IRON_ORE | COPPER_ORE | SILICON => Some(MASSE),
        HYDROCARBON | CRYSTAL | GEYSER => Some(ENERGIE),
        _ => None,
    }
}

/// Débit du collecteur sur le gisement `i` (millièmes d'unité par tick), pureté, débit du puits et ondulation du geyser
/// compris ; 0 si le gisement est vide pour ce joueur.
fn rate(w: &World, i: usize, owner: u8) -> u32 {
    let sp = w.map.spots[i];
    let purity = if sp.purity == 0 { crate::map::PURITY_NORMAL as u32 } else { sp.purity as u32 };
    let i32_ = i as u32;
    match sp.kind {
        IRON_ORE | COPPER_ORE | SILICON => {
            if crate::gisements::left(w, i32_, owner) == 0 {
                0
            } else {
                ORE_RATE * purity / 100
            }
        }
        HYDROCARBON => HYDRO_RATE * purity / 100 * crate::puits::rate(w, i32_) / 1000,
        CRYSTAL => {
            if crate::gisements::left(w, i32_, owner) == 0 {
                0
            } else {
                CRYSTAL_RATE
            }
        }
        GEYSER => {
            // ondulation du geyser : de 50 % à 150 % en triangle sur une minute (comme `buildings::geyser_wave`)
            let period = crate::buildings::GEO_PERIOD;
            let t = (w.tick + crate::rng::hash3(sp.x, sp.y, 0x6e0) % period) % period;
            let half = period / 2;
            let tri = if t < half { t } else { period - t };
            GEYSER_RATE * purity / 100 * (500 + tri * 1000 / half) / 1000
        }
        _ => 0,
    }
}

/// Énergie (ou masse) tirée pour une unité de la réserve du gisement de type `kind` (0 : il ne s'épuise pas).
/// Débit d'un collecteur sur le gisement `i` (millièmes d'unité par tick ; tests).
#[cfg(test)]
pub(crate) fn spot_rate(w: &World, i: usize, owner: u8) -> u32 {
    rate(w, i, owner)
}

pub(crate) fn per_draw(kind: u8) -> u32 {
    match kind {
        IRON_ORE | COPPER_ORE | SILICON => 1,
        HYDROCARBON => HYDRO_PER_DRAW,
        CRYSTAL => CRYSTAL_PER_DRAW,
        _ => 0,
    }
}

/// `UnitCold::work` d'un collecteur : millièmes d'unité accumulés (16 bits bas), unités tirées depuis la dernière unité
/// prise à la réserve du gisement (6 bits suivants, moins de 64), millièmes d'E du coût du transfert pas encore payés
/// (10 bits hauts, moins de 1 000).
const ACC_MASK: u32 = 0xffff;
const DRAWN_SHIFT: u32 = 16;
const DRAWN_MASK: u32 = 0x3f;
const COST_SHIFT: u32 = 22;

/// Ordre de récolte d'un collecteur `s` sur la case (x, y) (chaque tick) : il se pose sur le gisement et y reste ; ce
/// qu'il en tire arrive au compte par lévitation (`collecte::transfer`), au même débit à toute distance, et coûte de
/// l'énergie selon la longueur du trait (`collecte::transfer_cost`) : sans de quoi payer, rien ne part.
pub fn collect(w: &mut World, s: usize, x: i32, y: i32) {
    use crate::units::{clear_goal, pop_order, steer, HARVEST_RANGE, HV_GOING, HV_WORKING};
    let owner = w.units.owner[s];
    let (Some(out), Some(i)) = (yield_at(w, x, y), spot_at(w, x, y)) else {
        pop_order(w, s);
        return;
    };
    let sp = w.map.spots[i];
    let (tx, ty) = ((sp.x + 1) * TILE, (sp.y + 1) * TILE);
    let d = crate::fixed::dist(w.units.x[s], w.units.y[s], tx, ty);
    if d > HARVEST_RANGE {
        w.units.cold[s].timer = HV_GOING;
        steer(w, s, tx, ty, tx, ty, collecte::LAND_RANGE);
        return;
    }
    // un seul collecteur par gisement : en arrivant sur un gisement déjà tenu, il part vers le plus proche qui est libre
    if w.units.cold[s].timer != HV_WORKING && collecte::taken(w, s, i) {
        match collecte::free_spot(w, s, i) {
            Some(k) => {
                let sp = w.map.spots[k];
                w.units.cold[s].orders[0] = Order::Harvest { x: sp.x, y: sp.y };
            }
            None => pop_order(w, s),
        }
        return;
    }
    // il se pose au centre du gisement, pas à côté ; posé et poussé un peu (voisins en vol), il y revient sans lâcher
    // son gisement
    if d > collecte::LAND_RANGE {
        steer(w, s, tx, ty, tx, ty, collecte::LAND_RANGE);
        if w.units.cold[s].timer != HV_WORKING {
            w.units.cold[s].timer = HV_GOING;
            return;
        }
    } else {
        clear_goal(w, s);
    }
    let r = rate(w, i, owner);
    if r == 0 && per_draw(sp.kind) > 0 && sp.kind != HYDROCARBON {
        // gisement de minerai ou de cristal vide pour ce joueur : la collecte cesse
        pop_order(w, s);
        return;
    }
    // posé : il tient le gisement, qu'il transfère ou qu'il attende
    w.units.cold[s].timer = HV_WORKING;
    // (ce qui reste dans sa soute : recyclage d'épave, ancienne sauvegarde)
    beam(w, s);
    // Cité en vol, qui plonge, détruite ou hors de portée, sans avant-poste à portée : rien ne part, rien n'est tiré
    let Some((len, via)) = collecte::transfer_via(w, s) else { return };
    let room = debit::room(w, owner, out) as u32;
    if room == 0 || r == 0 {
        return;
    }
    let r = collecte::draw_rate(w, s, i);
    let work = w.units.cold[s].work;
    let acc = (work & ACC_MASK) + r;
    let mut drawn = (work >> DRAWN_SHIFT) & DRAWN_MASK;
    let n = (acc / 1000).min(room);
    // coût du transfert : il se paie quand les unités arrivent, en E entières, le reste attend (millièmes) ; sans de
    // quoi payer (l'énergie transférée paie d'elle-même), rien ne part et rien n'est tiré
    let cost = (work >> COST_SHIFT) + n * collecte::transfer_cost(len, out == ENERGIE);
    let pay = (cost / 1000) as i32;
    let purse = w.players[owner as usize].purse[ENERGIE as usize];
    if pay > purse + if out == ENERGIE { n as i32 } else { 0 } {
        return;
    }
    if let collecte::Via::Relay(b) = via {
        relai::used(w, b);
    }
    let tick = w.tick.max(1);
    let c = &mut w.units.cold[s];
    c.flags |= UF_WORKING;
    c.work = (acc - n * 1000).min(ACC_MASK) | (drawn << DRAWN_SHIFT) | ((cost % 1000) << COST_SHIFT);
    // (rendu : le transfert passe quand une unité arrive, ou quand le compte a de la place pour plus d'une unité ; au
    // plafond, une place d'une unité rouverte par une dépense ne compte que pour celui qui la remplit ; collecte::flow)
    if n > 0 || room > 1 {
        c.sent = tick;
    }
    if n == 0 {
        return;
    }
    credit(w, owner, out, n as i32);
    if pay > 0 {
        debit::spend(w, owner, ENERGIE, pay);
    }
    // la réserve du gisement baisse d'une unité toutes les `per_draw` unités tirées
    let pd = per_draw(sp.kind);
    if pd > 0 {
        drawn += n;
        while drawn >= pd {
            drawn -= pd;
            if sp.kind == HYDROCARBON {
                crate::puits::draw(w, i as u32, owner);
            } else {
                crate::gisements::draw(w, i as u32, owner);
            }
        }
        let c = &mut w.units.cold[s];
        c.work = (c.work & !(DRAWN_MASK << DRAWN_SHIFT)) | (drawn << DRAWN_SHIFT);
    }
}

/// Faisceau du collecteur `s` : sa soute (recyclage des épaves) part vers la Cité de son joueur quand elle reçoit ses
/// transferts (`collecte::transfer`), BEAM_FLOW unités de chaque ressource par tick au plus, dans la limite du compte.
fn beam(w: &mut World, s: usize) {
    if crate::drones::total(&w.units.cold[s].hold) == 0 {
        return;
    }
    if collecte::transfer(w, s).is_none() {
        return;
    }
    let p = w.units.owner[s];
    for it in [MASSE, ENERGIE] {
        let has = w.units.cold[s].hold.get(it as usize).copied().unwrap_or(0).min(BEAM_FLOW);
        if has == 0 {
            continue;
        }
        let n = credit(w, p, it, has as i32);
        crate::drones::take(&mut w.units.cold[s].hold, it, n as u16);
    }
}

/// Paie `cost` sur le compte du joueur `p` (évolutions de la Cité) ; faux, sans rien prendre, s'il ne le couvre pas.
pub fn pay(w: &mut World, p: u8, cost: &[(u8, u16)]) -> bool {
    let pl = &mut w.players[p as usize];
    if !cost.iter().all(|&(it, n)| pl.purse[it as usize] >= n as i32) {
        return false;
    }
    for &(it, n) in cost {
        pl.purse[it as usize] -= n as i32;
        pl.consumed[it as usize] += n as u32;
    }
    true
}

/// Ce que les hangars rendent (file réduite) et ce qu'une évolution annulée ou remplacée rend reviennent au compte,
/// sans plafond (rien ne se perd).
pub fn refund(w: &mut World, p: u8, it: u8, n: i32) {
    w.players[p as usize].purse[it as usize] += n;
}

/// Chaque tick : une fois par seconde, l'énergie du cœur de chaque Cité ; l'emprise d'une Cité détruite disparaît.
pub fn update(w: &mut World) {
    if w.cites.is_empty() {
        return;
    }
    let mut k = 0;
    while k < w.cites.len() {
        let Some(s) = w.unit(w.cites[k].unit).filter(|&s| w.units.alive[s] && is_cite(w.units.kind[s])) else {
            if let Some(b) = w.building(w.cites[k].dock.0) {
                buildings::remove_building(w, b, false);
            }
            batiments::units_gone(w, k);
            w.cites.remove(k);
            continue;
        };
        let p = w.units.owner[s];
        // (immergée, le cœur ne produit plus : la réserve se vide, la Cité doit remonter)
        if w.tick.is_multiple_of(20) && !pouvoirs::submerged(w, s) {
            // (centièmes : le reste passe d'une seconde à l'autre, sans état)
            let (c, t) = (core_ce(w, p) as i64, (w.tick / 20) as i64);
            credit(w, p, ENERGIE, ((c * (t + 1)) / 100 - (c * t) / 100) as i32);
        }
        flight(w, k, s);
        pouvoirs::tick(w, k, s);
        munitions::tick(w, k, s);
        batiments::tick(w, k, s);
        batiments::units_tick(w, k, s);
        orbite::tick(w, k);
        avant_postes::tick(w, k);
        if w.tick.is_multiple_of(20) {
            relai::second(w, k);
            avant_postes::second(w, k);
            flotte::second(w, k, s);
            pouvoirs::second(w, k, s);
            munitions::second(w, k, s);
            energie::second(w, k, s);
            croissance::second(w, k, s);
            artefacts::second(w, k, s);
        }
        k += 1;
    }
}

/// Après la lecture d'une sauvegarde : état des Cités manquant (aucune sauvegarde n'en a sans état ; par sûreté).
pub fn rebuild(w: &mut World) {
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && is_cite(w.units.kind[s]) && cite_of(w, s).is_none() {
            cite_added(w, s);
        }
    }
}

pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    for c in &w.cites {
        h.add(c.unit as u64 | (c.dock.0 as u64) << 32);
        h.add((c.bx as u32 as u64) | (c.by as u32 as u64) << 32 | (c.phase as u64) << 40 | (c.timer as u64) << 48);
        h.add(c.cursors.iter().fold(c.mode as u64, |a, &v| a << 11 ^ v as u64) ^ (c.fire_cut as u64) << 40 ^ (c.prod_cut as u64) << 52);
        h.add(c.bank as u32 as u64 | (c.relics as u64) << 32 | (c.grow as u64) << 40 | (c.placed as u64) << 41);
        h.add(c.surge_cd as u64 | (c.surge_left as u64) << 16 | (c.drones as u64) << 32 | (c.veil as u64) << 48);
        h.add(c.sat_x as u32 as u64 | (c.sat_y as u32 as u64) << 32);
        h.add(c.sat_left as u64 | (c.sat_cd as u64) << 16 | (c.strike_cd as u64) << 32);
        h.add(c.drone_work as u64 | (c.drone_hold as u64) << 16 | (c.amiral as u64) << 24 | (c.drone_pause as u64) << 56 | (c.drone_use as u64) << 57);
        h.add(c.slots.iter().fold(c.slots.len() as u64, |a, &v| a.rotate_left(2) ^ v as u64) ^ (c.job_slot as u64) << 40 ^ (c.job_kind as u64) << 48 ^ (c.job_work as u64) << 52);
        h.add(c.jobs.iter().fold(c.jobs.len() as u64, |a, &v| a.rotate_left(9) ^ v as u64) ^ (c.burn_cut as u64) << 56 ^ (c.conv as u8 as u64) << 48);
        for o in &c.outposts {
            avant_postes::hash_into(o, h);
        }
        h.add(c.slab_units.iter().fold(c.slab_units.len() as u64, |a, &v| a.rotate_left(5) ^ v as u64));
        h.add(c.relays.iter().fold(c.relays.len() as u64, |a, &v| a.rotate_left(7) ^ v as u64));
        for a in &c.arts {
            h.add(a.x as u32 as u64 | (a.y as u32 as u64) << 24 | (a.state as u64) << 48 | (a.dig as u64) << 50);
        }
    }
    for p in &w.players {
        if p.race == RACE_LEGAT {
            h.add(p.purse[MASSE as usize] as u32 as u64 | (p.purse[ENERGIE as usize] as u32 as u64) << 32);
        }
    }
}

/// Fiche de la Cité pour l'interface (JSON) : compte, plafonds, revenu du cœur, état, phase de vol (PH_…) et ticks
/// qu'il lui reste, coût du vol par seconde, dalles d'extension ; débit, curseurs (‰), mode, énergie reçue et demandée
/// par poste la seconde passée, avance de recherche, artefacts trouvés, rayon du lien, laboratoires ; entretien.
pub fn info(w: &World, s: usize) -> String {
    let p = w.units.owner[s];
    let pl = &w.players[p as usize];
    let c = cite_of(w, s).map(|i| w.cites[i].clone()).unwrap_or_default();
    let (phase, left) = (c.phase, c.timer);
    let list = |v: &[i32]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",");
    let cur = energie::cursors(&c).map(|x| x as i32);
    format!(
        "{{\"masse\":{},\"energie\":{},\"capMasse\":{},\"capEnergie\":{},\"core\":{},\"landed\":{},\"phase\":{},\"left\":{},\"flyE\":{},\"stage\":{},\"debit\":{},\"cursors\":[{}],\"mode\":{},\"got\":[{}],\"dem\":[{}],\"bank\":{},\"relics\":{},\"lien\":{},\"labs\":{},\"grow\":{},\"stages\":{},\"surgeCd\":{},\"surgeLeft\":{},\"veil\":{},\"drones\":{},\"droneCap\":{},\"droneWork\":{},\"droneRate\":{},\"droneHold\":{},\"dronePause\":{},\"droneUse\":{},\"droneBlock\":{},\"droneFlying\":{},\"droneAboard\":{},\"droneShips\":{},\"forges\":{},\"water\":{},\"revealed\":{},\"satCd\":{},\"satLeft\":{},\"strikeCd\":{},\"slots\":[{}],\"jobs\":[{}],\"dock\":{},\"slotHp\":[{}],\"slotMax\":{},\"slotCover\":[{}],\"bubbleLevel\":{},\"bubbleR\":{},\"bubbleHp\":{},\"bubbleMax\":{},\"guns\":[{}],\"gunPct\":[{},{}],\"upkeep\":{},\"bubbleUpkeep\":{},\"conv\":{},\"burners\":{},\"synths\":{},\"burnRate\":[{},{}],\"synthRate\":[{},{}]}}",
        pl.purse[MASSE as usize],
        pl.purse[ENERGIE as usize],
        cap(w, p, MASSE),
        cap(w, p, ENERGIE),
        core_e(w, p),
        held(w, s),
        phase,
        left,
        FLY_E,
        stage_of(w.units.cold[s].mods),
        energie::debit(w, p),
        list(&cur),
        c.mode,
        list(&c.got),
        list(&c.dem),
        c.bank,
        c.relics,
        lien::range(w, p),
        recherche::labs(w, p),
        c.grow,
        STAGES,
        c.surge_cd,
        c.surge_left,
        c.veil,
        c.drones,
        munitions::cap(w, s),
        c.drone_work,
        munitions::rate(w, p),
        c.drone_hold,
        c.drone_pause,
        c.drone_use,
        cite_of(w, s).map_or(0, |k| munitions::block(w, k, s)),
        munitions::flying(w, p),
        munitions::aboard(w, p).0,
        munitions::aboard(w, p).1,
        munitions::forges(w, p),
        pouvoirs::on_water(w, s),
        w.units.cold[s].reveal,
        c.sat_cd,
        c.sat_left,
        c.strike_cd,
        c.slots.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(","),
        // chantiers de dalle : [dalle, bâtiment, ticks faits, ticks en tout]
        c.jobs.iter().map(|&j| {
            let (slot, kind, work) = batiments::job_parts(j);
            format!("[{},{},{},{}]", slot, kind, work, batiments::ticks(w, p, kind))
        }).collect::<Vec<_>>().join(","),
        // aire de pose de la Cité posée, qui fabrique ses unités (référence de bâtiment ; -1 en vol) : la fiche de la Cité commande leur file
        w.building(c.dock.0).map_or(-1, |_| c.dock.0 as i64),
        // bâtiments-cibles des dalles : points de vie (-1 : aucun), maximum ; dalles sous la bulle (1)
        (0..c.slots.len()).map(|j| batiments::slab_unit(w, s, j).map_or(-1, |u| w.units.hp[u]).to_string()).collect::<Vec<_>>().join(","),
        udef(U_L_DALLE).hp,
        (0..c.slots.len()).map(|j| (batiments::covered(w, s, j) as i32).to_string()).collect::<Vec<_>>().join(","),
        bubble_level(w, s),
        crate::ameliorations::unit_shield(w, s).0,
        // points de la bulle (0 percée) et maximum
        if w.units.cold[s].shield_down > 0 { 0 } else { w.units.cold[s].shield },
        crate::ameliorations::unit_shield(w, s).1,
        guns_json(w, s),
        if has_rank(w.units.cold[s].mods, crate::ameliorations::M_CITE_ARMES1) { CANONS_PCT } else { 100 },
        if has_rank(w.units.cold[s].mods, crate::ameliorations::M_CITE_ARMES2) { CADENCE_PCT } else { 100 },
        // entretien de la flotte et des dalles (millièmes d'E par seconde), entretien de la bulle (E par seconde)
        energie::upkeep_pm(w, p),
        energie::bubble_upkeep(w, s),
        // conversion : curseur (-10 à 10), brûleurs et synthétiseurs finis ; masse par seconde d'un brûleur et d'un
        // synthétiseur à 100 %, et énergie par masse de chacun
        energie::conv_level(&c),
        batiments::count(&c, batiments::BRULEUR),
        batiments::count(&c, batiments::SYNTHE),
        energie::BRULEUR_M,
        energie::BRULEUR_E,
        energie::SYNTHE_M,
        energie::SYNTH_E
    )
}

/// Armes de la Cité `s` pour sa fiche : [dalle (-1 : le centre), arme (Canons à longue portée compris), canons,
/// cible (1 : elle tire)], le centre d'abord, puis chaque tourelle et batterie bâtie, dans l'ordre des dalles.
fn guns_json(w: &World, s: usize) -> String {
    let mut out: Vec<String> = Vec::new();
    let (wl, wn) = crate::ameliorations::weapons_of(w, s);
    let c = &w.units.cold[s];
    let mut sort = 0;
    let mut i = 0;
    while i < wn {
        let mut e = i;
        while e < wn && wl[e] == wl[i] {
            e += 1;
        }
        let busy = crate::combat::kind_target(c, sort.min(MAX_WEAPON_KINDS - 1)) != NONE;
        out.push(format!("[-1,{},{},{}]", wl[i], e - i, busy as i32));
        sort += 1;
        i = e;
    }
    if let Some(k) = cite_of(w, s) {
        for (j, &kind) in w.cites[k].slots.iter().enumerate() {
            if batiments::guns(kind).is_empty() {
                continue;
            }
            let Some(u) = batiments::slab_unit(w, s, j) else { continue };
            let mut v = [0u8; MAX_GUNS];
            let n = batiments::unit_guns(w, u, &mut v);
            if n > 0 {
                out.push(format!("[{},{},{},{}]", j, v[0], n, crate::combat::has_target(w, u) as i32));
            }
        }
    }
    out.join(",")
}

/// Actions de l'ordre `O_CITE`.
pub const CITE_CURSORS: i32 = 0;
pub const CITE_MODE: i32 = 1;
pub const CITE_SURGE: i32 = 2;
pub const CITE_GROW: i32 = 3;
/// Curseur de conversion : a, de -10 (synthétiseurs à 100 %) à 10 (brûleurs à 100 %), 0 rien.
pub const CITE_CONV: i32 = 15;

/// Ordre `O_CITE` sur la Cité `s` de son joueur.
pub fn order(w: &mut World, s: usize, a: i32, args: [i32; 4]) {
    if cite_of(w, s).is_none() {
        cite_added(w, s);
    }
    let Some(i) = cite_of(w, s) else { return };
    if pouvoirs::order(w, i, s, a, args) || orbite::order(w, i, s, a, args) || munitions::order(w, i, a, args) || batiments::order(w, i, s, a, args) {
        return;
    }
    match a {
        CITE_CURSORS => w.cites[i].cursors = energie::normalize(args),
        // (brûler et synthétiser sans bâtiment n'existent plus : voir CITE_CONV)
        CITE_MODE => w.cites[i].mode = 0,
        CITE_CONV => w.cites[i].conv = args[0].clamp(-energie::CONV_STEPS, energie::CONV_STEPS) as i8,
        CITE_GROW => {
            w.cites[i].grow = args[0] != 0;
            if w.cites[i].grow {
                croissance::next(w, s);
            }
        }
        _ => {}
    }
}

/// Ordre « Déployer » sur la Cité `s` : posée, elle commence à décoller (le sol tremble) ; en vol, elle commence à se
/// poser, s'il y a la place. Un second ordre pendant le décollage ou l'atterrissage l'annule.
pub fn toggle(w: &mut World, s: usize) {
    if cite_of(w, s).is_none() {
        cite_added(w, s);
    }
    let Some(i) = cite_of(w, s) else { return };
    match w.cites[i].phase {
        PH_LANDED if held(w, s) => {
            let o = w.units.owner[s];
            let pl = &mut w.players[o as usize];
            if pl.purse[ENERGIE as usize] < LIFT_E {
                let (x, y) = (w.units.x[s], w.units.y[s]);
                w.ev(EV_CITE_NO_LIFT, o as i32, x, y, LIFT_E);
                return;
            }
            pl.purse[ENERGIE as usize] -= LIFT_E;
            pl.consumed[ENERGIE as usize] += LIFT_E as u32;
            w.cites[i].phase = PH_LIFTING;
            w.cites[i].timer = LIFT_TICKS;
        }
        PH_LIFTING => {
            w.cites[i].phase = PH_LANDED;
            w.cites[i].timer = 0;
            refund(w, w.units.owner[s], ENERGIE, LIFT_E);
        }
        PH_FLYING => {
            if base_spot(w, s).is_some() {
                crate::units::clear_orders(w, s);
                crate::units::clear_goal(w, s);
                w.cites[i].phase = PH_LANDING;
                w.cites[i].timer = LAND_TICKS;
            } else {
                let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
                w.ev(EV_CITE_NO_LAND, o as i32, x, y, 0);
            }
        }
        PH_LANDING => {
            w.cites[i].phase = PH_FLYING;
            w.cites[i].timer = 0;
        }
        _ => {}
    }
}

/// Phase de vol de la Cité `s` (PH_LANDED si ce n'est pas une Cité).
pub fn phase(w: &World, s: usize) -> u8 {
    if !is_cite(w.units.kind[s]) {
        return PH_LANDED;
    }
    cite_of(w, s).map_or(PH_LANDED, |i| w.cites[i].phase)
}

/// Place libre la plus proche de la Cité `s` pour son aire de pose (coin, en cases), à FORCED_SEARCH cases au plus :
/// anneaux carrés de plus en plus grands, dans un ordre fixe.
fn nearest_spot(w: &World, s: usize) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (cx, cy) = ((w.units.x[s] + TILE / 2) / TILE - BASE / 2, (w.units.y[s] + TILE / 2) / TILE - BASE / 2);
    for r in 0..=FORCED_SEARCH {
        for dy in -r..=r {
            for dx in -r..=r {
                if dx.abs().max(dy.abs()) == r && buildings::can_place(w, owner, B_CITE_DOCK, cx + dx, cy + dy, 0) {
                    return Some((cx + dx, cy + dy));
                }
            }
        }
    }
    None
}

/// Réserve vide en vol : la Cité `s` (état `k`) se pose sur place s'il y a la place, sinon elle part vers la place libre
/// la plus proche (sans ordre en cours : un ordre du joueur la mène ailleurs, et elle se pose où elle passe).
fn forced_landing(w: &mut World, k: usize, s: usize) {
    let o = w.units.owner[s];
    if base_spot(w, s).is_some() {
        crate::units::clear_orders(w, s);
        crate::units::clear_goal(w, s);
        w.cites[k].phase = PH_LANDING;
        w.cites[k].timer = LAND_TICKS;
        let (x, y) = (w.units.x[s], w.units.y[s]);
        w.ev(EV_CITE_FORCED_LAND, o as i32, x, y, 0);
        return;
    }
    if !w.units.cold[s].orders.is_empty() {
        return;
    }
    match nearest_spot(w, s) {
        Some((bx, by)) => {
            let (x, y) = ((bx + BASE / 2) * TILE, (by + BASE / 2) * TILE);
            w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: false, pace: 0, wait: 0 });
            w.ev(EV_CITE_FORCED_LAND, o as i32, x, y, 0);
        }
        None => {
            let (x, y) = (w.units.x[s], w.units.y[s]);
            w.ev(EV_CITE_NO_LAND, o as i32, x, y, 0);
        }
    }
}

/// Un tick de vol de la Cité `s` (état `k` de `World::cites`) : décollage, prix du vol, atterrissage.
fn flight(w: &mut World, k: usize, s: usize) {
    match w.cites[k].phase {
        PH_LIFTING => {
            if !held(w, s) {
                w.cites[k].phase = PH_LANDED;
                refund(w, w.units.owner[s], ENERGIE, LIFT_E);
                return;
            }
            w.cites[k].timer = w.cites[k].timer.saturating_sub(1);
            if w.cites[k].timer == 0 {
                take_off(w, k, s);
            }
        }
        PH_FLYING => {
            if w.tick.is_multiple_of(20) {
                let pl = &mut w.players[w.units.owner[s] as usize];
                let n = pl.purse[ENERGIE as usize].min(FLY_E);
                pl.purse[ENERGIE as usize] -= n;
                pl.consumed[ENERGIE as usize] += n as u32;
                if n < FLY_E {
                    forced_landing(w, k, s);
                }
            }
        }
        PH_LANDING => {
            w.units.cold[s].orders.clear();
            crate::units::clear_goal(w, s);
            w.cites[k].timer = w.cites[k].timer.saturating_sub(1);
            if w.cites[k].timer == 0 {
                w.units.kind[s] = U_CITE;
                if land(w, s) {
                    w.cites[k].phase = PH_LANDED;
                } else {
                    w.units.kind[s] = U_CITE_VOL;
                    w.cites[k].phase = PH_FLYING;
                    let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
                    w.ev(EV_CITE_NO_LAND, o as i32, x, y, 0);
                }
            }
        }
        _ => {}
    }
}

/// La Cité `s` décolle : ses hangars disparaissent (ce qu'ils avaient pris au compte y retourne, leur file est perdue)
/// et elle devient la Cité en vol.
fn take_off(w: &mut World, k: usize, s: usize) {
    remove_dock(w, k);
    let c = &mut w.cites[k];
    c.phase = PH_FLYING;
    c.timer = 0;
    w.units.kind[s] = U_CITE_VOL;
    w.units.cold[s].orders.clear();
}

/// Les hangars de la Cité `k` disparaissent (décollage, plongée) : ce qu'ils avaient pris au compte y retourne, leur
/// file est perdue.
fn remove_dock(w: &mut World, k: usize) {
    if let Some(b) = w.building(w.cites[k].dock.0) {
        let owner = w.buildings[b].owner;
        w.buildings[b].queue.clear();
        for it in [MASSE, ENERGIE] {
            let n = w.buildings[b].stash.get_mut(it as usize).map_or(0, std::mem::take);
            if n > 0 {
                refund(w, owner, it, n as i32);
            }
        }
        buildings::remove_building(w, b, false);
    }
    w.cites[k].dock = Ref::default();
}
