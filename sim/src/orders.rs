//! Décodage et application des ordres des joueurs. Format : suite de [longueur, type, joueur, ...].
//! Un ordre ne porte que sur les unités et bâtiments du joueur qui l'envoie.

use crate::buildings;
use crate::data::*;
use crate::fixed::TILE;
use crate::units::{clear_orders, pop_order};
use crate::world::*;

pub const O_MOVE: i32 = 1;
pub const O_ATTACK: i32 = 2;
pub const O_BUILD: i32 = 3;
pub const O_ASSIST: i32 = 4;
pub const O_RECLAIM: i32 = 5;
pub const O_STOP: i32 = 6;
pub const O_FACTORY_QUEUE: i32 = 7;
pub const O_FACTORY_REPEAT: i32 = 8;
pub const O_SET_RECIPE: i32 = 9;
pub const O_RESEARCH: i32 = 10;
pub const O_RALLY: i32 = 11;
pub const O_ATTACK_GROUND: i32 = 12;
pub const O_DEPLOY: i32 = 13;
pub const O_LOAD: i32 = 14;
pub const O_UNLOAD: i32 = 15;
pub const O_SPECIAL: i32 = 16;
pub const O_PATROL: i32 = 17;
pub const O_TOGGLE: i32 = 18;
pub const O_CANCEL: i32 = 19;
pub const O_SURRENDER: i32 = 20;
/// Part de la sortie de sa source prise par un bras : bâtiment, % (0 : automatique).
pub const O_SET_SHARE: i32 = 21;
/// File de recherche : ajoute une technologie (ou la retire si elle y est déjà) ; 0 vide la file.
pub const O_RESEARCH_QUEUE: i32 = 22;
/// améliorer un bâtiment (extracteur) d'un niveau : [réf. du bâtiment]
pub const O_UPGRADE: i32 = 40;
/// oublier les fantômes à reconstruire d'une zone : [x0, y0, x1, y1] (cases, bornes comprises)
pub const O_CANCEL_GHOSTS: i32 = 41;
/// filtres de sortie d'un dépôt amélioré : [réf., n, objet...] (n <= MAX_FILTERS)
pub const O_SET_FILTERS: i32 = 42;
/// rotation d'un bras : [réf., quarts de tour (1 à 3)]
pub const O_SET_TURN: i32 = 43;
/// objets par voyage au départ d'une gare ou d'un héliport : [réf., n] (0 : automatique)
pub const O_SET_LOT: i32 = 44;
/// sorties d'un répartiteur : [réf., mode] (0 : les trois, 1 : gauche et avant, 2 : droite et avant)
pub const O_SET_SPLIT: i32 = 45;
/// vider une gare ou un héliport : [réf.] ; « à envoyer » et « reçus » sont remboursés (dépôt le plus proche)
pub const O_EMPTY_STASH: i32 = 46;
/// cadence d'une machine : [réf., cadence %] (10 à 250, par pas de 10 ; au-dessus de 100 %, des fragments)
pub const O_SET_CLOCK: i32 = 47;
/// Commandant : récupérer les objets d'un de nos tapis (référence du tapis), mis dans sa soute.
pub const O_COLLECT: i32 = 23;
/// tourner d'un quart de tour (sens horaire) nos tapis, bras et tapis de contrôle : [n, réf…]
pub const O_ROTATE: i32 = 24;
/// annuler les constructions prévues (non commencées) qui couvrent la case [x, y] : bâtiments à
/// reconstruire (fantômes) et ordres de construction de nos unités dont le chantier n'est pas posé
pub const O_CANCEL_PLAN: i32 = 25;
/// commandant : récolter un gisement et fondre le minerai (fonderie intégrée) : [drapeaux, x, y (cases), n, unités…]
pub const O_HARVEST: i32 = 26;
/// Replier des modules des Transhumants : [n, réf. de bâtiment…] (voir transhumants::fold).
pub const O_PACK: i32 = 48;
/// Chenillards : rouler jusqu'au point et s'y déployer : [drapeaux, x, y (sous-unités), n, unités…] ; drapeaux :
/// bit 0 en file, bits 2-4 sens du module + 1 (0 : sens automatique) ; le point est le centre du module.
pub const O_DEPLOY_AT: i32 = 49;
/// Commandant ou ingénieur : ramasser ce qui sort d'un de nos extracteurs ou fabricants, dans sa soute :
/// [drapeaux (1 : en file), réf. du bâtiment, n, unités…].
pub const O_PICKUP: i32 = 50;
/// Commandant ou ingénieur : porter un objet de sa soute (0 : tout) au dépôt le plus proche qui a de la
/// place : [drapeaux (1 : en file), objet, n, unités…].
pub const O_DELIVER: i32 = 51;
/// Reine de la Souche : apprivoiser un nid de mordeurs sauvage : [drapeaux (1 : en file), réf. du nid, n, unités…]
/// (voir souche::tame).
pub const O_TAME: i32 = 52;
/// Générateur nomade des Transhumants : planter un poteau relais : [réf. du générateur, x, y (cases, case du
/// poteau)] (voir transhumants::plant_pole).
pub const O_PLANT_POLE: i32 = 53;
/// Soute des Transhumants, ou Arche : atteler un chariot de convoi (coût pris dans son stock) : [réf. de la soute
/// ou identifiant de l'Arche] (voir chariots::hitch_at).
pub const O_HITCH: i32 = 54;
/// Chariots de convoi : navette entre leur foyer (soute ou Arche) et un module : [drapeaux (bit 0 en file, bit 1
/// livrer : du foyer vers le fabricant), réf. du module (identifiant d'une de nos Arches : s'y rattacher et y
/// décharger), n, unités…] (voir chariots::haul_step).
pub const O_HAUL: i32 = 55;
/// Mettre en pause (1) ou relancer (0) des bâtiments de production : [pause, n, réf. de bâtiment…]
/// (extracteurs, fabricants, producteurs d'unités terminés ; voir buildings::paused). L'identifiant d'une de nos Arches :
/// son atelier embarqué (voir ameliorations::workshop_pause).
pub const O_SET_PAUSE: i32 = 56;
/// Souche : fixer dans l'espèce la résistance à une famille d'armes (Mémoire du sang) : [famille]
/// (voir essaim::adapt).
pub const O_ADAPT: i32 = 57;
/// navette de transport : [drapeaux (bit 0 en file), ax, ay, bx, by (sous-unités), n, unités…] : les transports
/// volants de la liste font des allers-retours entre A (embarquement) et B (débarquement)
pub const O_FERRY: i32 = 58;
/// Transhumants : installer une amélioration : [amélioration, n, réf. d'unité ou de module…] (voir
/// ameliorations::install ; payée tout de suite, porteur par porteur, dans l'ordre de la liste).
pub const O_MOD_INSTALL: i32 = 60;
/// Annuler une installation en cours (remboursée) : [n, réf. d'unité ou de module…].
pub const O_MOD_CANCEL: i32 = 61;
/// Tourelles de l'Arche : [action, n, Arches…] (0 replier, 1 déployer, 2 consigne « suivre », 3 « tenir »).
pub const O_ARK_TURRETS: i32 = 62;
/// Type voulu d'une tourelle de l'Arche : [Arche, tourelle (-1 : toutes), type].
pub const O_ARK_TURRET_TYPE: i32 = 63;
/// Surcharge de l'Arche : [n, Arches…].
pub const O_ARK_BOOST: i32 = 64;
/// File de l'atelier embarqué de l'Arche : [Arche, type d'unité, +n ou -n].
pub const O_ARK_QUEUE: i32 = 65;
/// Camp de l'Arche : [action (0 replier les modules à portée, 1 les redéployer autour d'elle), n, Arches…] (voir camp.rs).
pub const O_ARK_CAMP: i32 = 78;
/// Ancrage de l'Arche : [action (1 ancrer, 0 lever l'ancre), n, Arches…] (voir ancrage.rs).
pub const O_ARK_ANCHOR: i32 = 95;
/// Cité des Anciens (legataires.rs) : [action, …] ; action CITE_CURSORS [quatre curseurs en ‰], CITE_MODE [bits
/// energie::MODE_…], CITE_SURGE [], CITE_GROW [en boucle (0 ou 1)], CITE_GROW_STOP [].
pub const O_CITE: i32 = 96;
/// Anciens : rappel de vaisseaux auprès de la Cité : [n, unités…] (legataires::flotte::recall).
pub const O_L_RECALL: i32 = 97;
/// Anciens : mode des unités : [1 voler ou 0 raser le sol, n, unités…] (legataires::modes::set).
pub const O_L_MODE: i32 = 98;
/// Anciens : étudier un artefact : [file (bit 0), artefact (référence du bâtiment), n, navettes…] (legataires/artefacts.rs).
pub const O_L_STUDY: i32 = 99;
/// Anciens : exploration automatique des navettes : [1 marche ou 0 arrêt, n, navettes…] ; demande la recherche
/// Exploration automatique (legataires/artefacts.rs).
pub const O_L_AUTO: i32 = 100;
/// Déplacer des constructions prévues (fantômes, pas encore commencées) : [dx, dy (cases), n, puis n fois type, x,
/// y (cases), direction (octet de pose)] (voir plans::move_plans ; un plan dont la nouvelle place n'est pas
/// posable reste où il est).
pub const O_MOVE_PLANS: i32 = 79;
/// Demande de ravitaillement d'un constructeur à soute (commandant, ingénieurs) : [objet, quantité (0 : retirer la
/// demande), n, unités…] ; la quantité est ramenée à la place de la soute (voir ravitaillement::set_request).
pub const O_REQUEST: i32 = 80;
/// Priorité de bâtiments consommateurs : [priorité (0 normale, 1 haute, 2 basse), n, réf. de bâtiment…] (priorite.rs).
pub const O_SET_PRIORITY: i32 = 81;
/// Posture de combat : [posture (0 Feu à volonté, 1 Tenir la position, 2 Riposter, 3 Halte au feu), n, unités ou
/// bâtiments…] ; une défense prend 0, 2 ou 3, une usine les quatre pour ses unités neuves (voir postures::set).
pub const O_STANCE: i32 = 82;
/// Lancer d'un coup l'amélioration de plusieurs bâtiments (ligne de murs sélectionnée) : [n, réf.…]. Chacun est
/// payé à son tour (comme O_UPGRADE) ; un bâtiment déjà en amélioration est laissé tel quel (jamais d'annulation).
pub const O_UPGRADE_ALL: i32 = 83;
/// Transhumants, chariots mineurs : poser des mines le long d'un tracé : [drapeaux (bit 0 en file), ax, ay, bx, by
/// (sous-unités), n, unités…] (voir guerilla::lay_step).
pub const O_LAY_MINES: i32 = 86;
/// Transhumants, pisteurs : planter une balise sismique : [drapeaux (bit 0 en file), x, y (cases), n, unités…] ; le
/// pisteur de la liste le plus proche du point y va (voir guerilla::plant_step).
pub const O_PLANT_BEACON: i32 = 87;
/// Anciens : poser un relai (legataires/relai.rs) : [drapeaux (bit 0 en file), x, y (coin, cases), n, unités…] ; le
/// collecteur de la liste le plus proche du point y va.
pub const O_L_RELAY: i32 = 101;
/// Anciens : poser une tourelle de garde (legataires/garde.rs) : comme O_L_RELAY.
pub const O_L_GUARD: i32 = 102;
/// Anciens : fonder un avant-poste (legataires/avant_postes.rs) : [drapeaux (bit 0 en file), x, y (coin, cases), n,
/// unités…] ; le vaisseau de colonisation le plus proche du point y va.
pub const O_L_FOUND: i32 = 103;
/// Anciens : avant-poste : [action (0 améliorer, 1 annuler l'amélioration), avant-poste (référence), argument
/// (amélioration)].
pub const O_L_OUTPOST: i32 = 104;
/// Anciens : drones des vaisseaux (legataires/munitions.rs, `set`) : [réglage (0 tir libre, 1 retenus ; vaisseau amiral :
/// 2 fabrication en marche, 3 en pause), n, unités…]
pub const O_L_RACK: i32 = 105;
/// ressource livrée par un drone d'héliport : [réf. de l'héliport, place (0 à 5), objet (0 : automatique)]
/// (voir fret.rs)
pub const O_DRONE_ITEM: i32 = 106;
/// Anciens : hangars du vaisseau amiral (legataires/porteur.rs, `set`) : [réglage (0 automatique, 1 en vol, 2 à bord), n,
/// unités…]
pub const O_L_HANGAR: i32 = 107;
/// Ce que visent les tirs du joueur sur une grande unité ennemie (composants.rs, `designate`) : [unité, rang d'un composant,
/// 64 + sorte, 100 toutes les armes, 101 la coque seule, -1 rien en particulier]
pub const O_PART: i32 = 108;
/// Transhumants : lancer les fumigènes : [n, unités…] (celles qui en portent et dont la recharge est finie ; voir
/// guerilla::smoke).
pub const O_SMOKE: i32 = 88;
/// Bras réglés sur le surplus : [mode (0 prise ordinaire, 1 surplus seulement), réserve laissée à un stock (0 :
/// inchangée, 1 à 9999), n, réf. de bras…] (voir buildings::set_surplus).
pub const O_SET_SURPLUS: i32 = 89;
/// Transport à rampe (Porte-faix) : se baisser, rampe ouverte, ou se relever : [état voulu (1 : posé, 0 : debout), n,
/// unités…] (voir rampe.rs).
pub const O_KNEEL: i32 = 90;
/// Administration (menu de l'hôte) : faire apparaître des unités : [type d'unité, joueur propriétaire, x, y
/// (sous-unités), nombre (1 à 50)] (voir admin::spawn). Le serveur ne laisse passer que les ordres de l'hôte.
pub const O_ADMIN_SPAWN: i32 = 91;
/// Administration : détruire des unités ou des bâtiments de n'importe quel joueur : [n, réf.…] (voir admin::destroy).
pub const O_ADMIN_DESTROY: i32 = 92;
/// Administration : invasions de tripodes actives ou coupées pour toute la partie : [1 actives, 0 coupées] (voir
/// invasion::set_enabled).
pub const O_ADMIN_INVASIONS: i32 = 94;

/// Organismes de la Souche : se sacrifier dans une graine-mère en croissance : [drapeaux (bit 0 en file), réf. de
/// la graine-mère, n, unités…] (voir souche::sacrifice).
pub const O_SACRIFICE: i32 = 66;
/// Transhumants : enregistrer un gabarit d'équipement : [type d'unité, gabarit (0 à 2), arme, châssis, équipement, épaules]
/// (améliorations, 0 : rien ; épaules du Gardian, absentes : rien ; voir gabarits.rs).
pub const O_KIT_SET: i32 = 67;
/// Gabarit de production d'un type d'unité : [type d'unité, gabarit (1 à 3 ; 0 : aucun)].
pub const O_KIT_ACTIVE: i32 = 68;
/// Équiper des unités : [arme, châssis, équipement, n, unités…, épaules] (0 ou absent : emplacement laissé comme il est).
pub const O_KIT_APPLY: i32 = 69;
/// Chenillards des Transhumants : s'atteler au convoi de l'Arche : [drapeaux (bit 0 en file), réf. de l'Arche, n,
/// unités…] (voir convoi.rs, « Chenillards attelés » ; un ordre qui remplace celui-ci les dételle).
pub const O_TOW: i32 = 70;
/// Chariots de convoi : collecte autour de leur foyer (soute ou Arche) : [drapeaux (bit 0 en file), n, unités…]
/// (voir chariots::gather_step).
pub const O_GATHER: i32 = 71;
/// Souche : consommation d'eau des frondaisons : [pourcentage (0 à 200), n, réf. de bâtiment…] (voir eau::leaf_water).
pub const O_WATER: i32 = 72;
/// Souche : métamorphose, l'organisme se met en cocon et mûrit en sa forme supérieure : [n, unités…] (voir
/// metamorphose.rs).
pub const O_METAMORPH: i32 = 75;
/// Souche : fusion en Chimère de trois à cinq organismes vétérans : [n, unités…] (voir chimere.rs).
pub const O_FUSE: i32 = 93;
/// Industriels : une gare achète un train blindé : [réf. de la gare, réf. de la gare d'arrivée, wagons antiaériens,
/// wagons canons] (voir trains::buy).
pub const O_TRAIN: i32 = 73;
/// Transhumants : épave ramenée par le mécano : [réf. de l'atelier, numéro de l'épave, action (0 réparer, 1 annuler la
/// réparation, 2 supprimer)] (voir mecano::order).
pub const O_HULK: i32 = 77;

/// Gabarit lu dans un ordre : trois améliorations, une par emplacement.
fn kit_set(c: &mut Cur) -> u32 {
    (0..3).fold(0, |v, k| v | (c.next().clamp(0, 255) as u32) << (8 * k))
}

/// Quatrième emplacement d'un gabarit (épaules du Gardian), écrit à la fin de l'ordre (absent : rien).
fn kit_fourth(c: &mut Cur) -> u32 {
    (c.next().clamp(0, 255) as u32) << 24
}

struct Cur<'a> {
    a: &'a [i32],
    i: usize,
}
impl Cur<'_> {
    fn next(&mut self) -> i32 {
        let v = self.a.get(self.i).copied().unwrap_or(0);
        self.i += 1;
        v
    }
}

/// Unité du joueur `p` qui peut recevoir un ordre (un œuf ou une chrysalide de la Souche n'en reçoit pas, ni une
/// tourelle d'Arche : l'Arche la dirige).
fn own_unit(w: &World, p: u8, id: i32) -> Option<usize> {
    let s = w.unit(id as u32)?;
    let k = w.units.kind[s];
    if w.units.owner[s] == p && !crate::ponte::is_egg(k) && !crate::metamorphose::is_chrysalis(k) && !crate::ameliorations::is_ark_part(k) {
        Some(s)
    } else {
        None
    }
}
fn own_building(w: &World, p: u8, r: i32) -> Option<usize> {
    let b = w.building(r as u32)?;
    if w.buildings[b].owner == p {
        Some(b)
    } else {
        None
    }
}

/// Recherches acquises du joueur et recherche en cours.
/// Retire de la file les recherches dont un prérequis n'est plus acquis, en cours ni plus tôt dans la file.
fn prune_research_queue(pl: &mut crate::world::Player) {
    let mut avail = researched_or_current(pl);
    let mut keep = Vec::new();
    for &q in &pl.research_queue {
        if crate::races::prereq_ok(q, |r| avail.has(r)) {
            avail.set(q);
            keep.push(q);
        }
    }
    pl.research_queue = keep;
}

/// Annule la recherche en cours du joueur `p` : sa progression repart de zéro, les cycles que ses bâtiments de
/// recherche avaient commencés pour elle s'arrêtent (ce qu'ils avaient consommé est perdu, comme les cycles déjà
/// comptés : rien n'est rendu), les recherches de la file qui en dépendaient sont retirées et la première
/// recherche possible de la file démarre.
fn cancel_current_research(w: &mut World, p: u8) {
    let pl = &mut w.players[p as usize];
    let t = pl.research;
    if t == 0 {
        return;
    }
    pl.research = 0;
    pl.tech_progress[t as usize] = 0;
    prune_research_queue(pl);
    pl.start_queued();
    for bb in w.buildings.iter_mut() {
        if bb.alive && bb.owner == p && bb.working && bb.tech == t && bb.def().class == BClass::Lab {
            bb.working = false;
            bb.progress = 0;
            bb.wake = 0;
        }
    }
}

fn researched_or_current(pl: &crate::world::Player) -> crate::world::Techs {
    let mut avail = pl.researched;
    if pl.research != 0 {
        avail.set(pl.research);
    }
    avail
}

pub(crate) fn give(w: &mut World, s: usize, queue: bool, o: Order) {
    // chariot de convoi : un ordre, même mis en file, remplace la mission qu'il a prise d'office (chariots/missions.rs)
    let queue = queue && !crate::chariots::auto_mission(w, s);
    // un ordre du joueur arrête l'exploration automatique de la navette (legataires/artefacts.rs)
    w.units.cold[s].auto = crate::legataires::artefacts::AUTO_OFF;
    // un ordre, même mis en file, passe avant la reconstruction automatique (buildings/pose.rs)
    crate::buildings::drop_auto_rebuild(w, s);
    if !queue {
        clear_orders(w, s);
    }
    if w.units.cold[s].orders.is_empty() {
        w.units.cold[s].best_dist = i32::MAX;
        w.units.cold[s].stuck = 0;
        // transport à rampe qui se baissait sans ordre : l'ordre (même en file) annule la pose (rampe.rs)
        if crate::rampe::lowering(w, s) {
            w.units.cold[s].timer = 0;
        }
    }
    if w.units.cold[s].orders.len() < 64 {
        w.units.cold[s].orders.push(o);
    }
}

pub fn apply_orders(w: &mut World, data: &[i32]) {
    let mut i = 0;
    while i < data.len() {
        let len = data[i].max(0) as usize;
        let end = (i + 1 + len).min(data.len());
        let cmd = &data[i + 1..end];
        i = end;
        if cmd.len() < 2 {
            continue;
        }
        let p = cmd[1];
        // la faune ne reçoit pas d'ordres par le réseau (voir nature.rs)
        if p < 0 || p as usize >= w.players.len() || !w.players[p as usize].alive || w.players[p as usize].team == crate::nature::NATURE_TEAM {
            continue;
        }
        apply_one(w, p as u8, cmd[0], Cur { a: cmd, i: 2 });
    }
}

fn units_list(c: &mut Cur) -> Vec<i32> {
    let n = c.next().clamp(0, 2000) as usize;
    (0..n).map(|_| c.next()).collect()
}

/// Blocs d'une formation calculée par la simulation (voir formation.rs), un par famille d'unités : membres
/// (par indice croissant) et plan, places bornées à la carte.
fn formation_blocks(w: &World, mut list: Vec<usize>, gx: i32, gy: i32, face: Option<u16>, queue: bool) -> Vec<(Vec<usize>, crate::formation::Plan)> {
    use crate::formation::{family, plan};
    list.sort_unstable();
    list.dedup();
    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
    let mut out = vec![];
    for fam in 0..3 {
        let members: Vec<usize> = list.iter().copied().filter(|&s| family(w.units.kind[s]) == fam).collect();
        if members.is_empty() {
            continue;
        }
        let mut p = plan(w, &members, gx, gy, face, queue);
        for t in p.slots.iter_mut() {
            *t = (t.0.clamp(0, mx), t.1.clamp(0, my));
        }
        out.push((members, p));
    }
    out
}

/// Aperçu d'une formation pour le client (rien n'est changé) : par unité, id, x, y (sous-unités). Mêmes
/// places que l'ordre correspondant.
pub fn formation_preview(w: &World, p: u8, gx: i32, gy: i32, angle: i32, queue: bool, ids: &[i32]) -> Vec<i32> {
    let list: Vec<usize> = ids.iter().take(2000).filter_map(|&id| own_unit(w, p, id)).collect();
    let (gx, gy) = (gx.clamp(0, w.map.w * TILE - 1), gy.clamp(0, w.map.h * TILE - 1));
    let mut out = vec![];
    for (members, plan) in formation_blocks(w, list, gx, gy, Some(angle as u16), queue) {
        for (&s, &(x, y)) in members.iter().zip(&plan.slots) {
            out.extend_from_slice(&[w.unit_id(s) as i32, x, y]);
        }
    }
    out
}

/// Formation calculée par la simulation (drapeau 8 de `O_MOVE`) : orientée (`face`, clic droit glissé) ou
/// en file (Maj + clic droit). Chaque famille d'unités forme son propre bloc ; le groupe avance à la
/// vitesse de sa plus lente.
fn planned_formation(w: &mut World, list: Vec<usize>, gx: i32, gy: i32, face: Option<u16>, queue: bool, attack: bool) {
    let blocks = formation_blocks(w, list, gx, gy, face, queue);
    for (members, plan) in blocks {
        for &s in &members {
            if !queue {
                clear_orders(w, s);
            } else if plan.cont {
                crate::formation::drop_tail_face(w, s);
            }
        }
        let placed: Vec<(usize, i32, i32)> = members.iter().zip(&plan.slots).map(|(&s, &(x, y))| (s, x, y)).collect();
        let paces = crate::formation::paces(w, &placed, plan.keep);
        for (k, &(s, tx, ty)) in placed.iter().enumerate() {
            give(w, s, true, Order::Move { x: tx, y: ty, gx, gy, attack, pace: paces[k], wait: if paces[k] != 0 { crate::formation::HOLD_TICKS } else { 0 } });
            give(w, s, true, Order::Face { a: plan.angle as i32 });
        }
    }
}

fn apply_one(w: &mut World, p: u8, t: i32, mut c: Cur) {
    match t {
        O_MOVE => {
            let flags = c.next();
            let (gx, gy) = (c.next(), c.next());
            // drapeau 4 : formation orientée, chaque unité se tourne vers cet angle à l'arrivée (drapeau 8 :
            // places calculées par la simulation, sinon données par l'ordre)
            let face = if flags & 4 != 0 { Some(c.next() & 0xffff) } else { None };
            let n = c.next().clamp(0, 2000);
            let mx = w.map.w * TILE - 1;
            let my = w.map.h * TILE - 1;
            let mut list: Vec<(usize, i32, i32)> = Vec::new();
            for _ in 0..n {
                let (id, tx, ty) = (c.next(), c.next(), c.next());
                if let Some(s) = own_unit(w, p, id) {
                    list.push((s, tx.clamp(0, mx), ty.clamp(0, my)));
                }
            }
            let queue = flags & 1 != 0;
            if flags & crate::formation::FLAG_PLANNED != 0 {
                let list = list.iter().map(|e| e.0).collect();
                planned_formation(w, list, gx.clamp(0, mx), gy.clamp(0, my), face.map(|a| a as u16), queue, flags & 2 != 0);
                return;
            }
            let paces = if face.is_some() { crate::formation::paces(w, &list, false) } else { vec![0; list.len()] };
            for (k, &(s, tx, ty)) in list.iter().enumerate() {
                let o = Order::Move { x: tx, y: ty, gx: gx.clamp(0, mx), gy: gy.clamp(0, my), attack: flags & 2 != 0, pace: paces[k], wait: if paces[k] != 0 { crate::formation::HOLD_TICKS } else { 0 } };
                give(w, s, queue, o);
                if let Some(a) = face {
                    give(w, s, true, Order::Face { a });
                }
            }
        }
        O_ATTACK | O_ASSIST | O_RECLAIM => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let o = match t {
                        O_ATTACK => Order::Attack { target },
                        O_ASSIST => Order::Assist { target },
                        _ => Order::Reclaim { target },
                    };
                    give(w, s, q, o);
                }
            }
        }
        O_BUILD => {
            let q = c.next() & 1 != 0;
            let (kind, x, y, dir) = (c.next(), c.next(), c.next(), c.next());
            if kind < 0 || kind as usize >= BUILDINGS.len() || !w.players[p as usize].has_tech(bdef(kind as u16).tech) || !crate::races::building_ok(w, p, kind as u16) {
                return;
            }
            // Transhumants : un module se pose depuis une Arche déployée et se construit seul (voir
            // transhumants::order_build) ; pas de chantier d'ouvrier
            if bdef(kind as u16).race == crate::data::RACE_TRANSH {
                crate::transhumants::order_build(w, p, kind as u16, x, y, (dir & 3) as u8);
                return;
            }
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if udef(w.units.kind[s]).build_power > 0 {
                        // bits 0-1 : direction ; 2 : remplacement des tapis (buildings::DIR_REPLACE) ;
                        // 3-4 : niveau d'un tapis ; 5-6 : sorties d'un répartiteur (Building::split)
                        give(w, s, q, Order::Build { kind: kind as u16, x, y, dir: (dir & 127) as u8, bid: 0 });
                    }
                }
            }
        }
        O_STOP => {
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    w.units.cold[s].auto = crate::legataires::artefacts::AUTO_OFF;
                    clear_orders(w, s);
                    crate::combat::drop_targets(&mut w.units.cold[s]);
                }
            }
        }
        O_FACTORY_QUEUE => {
            let (b, kind, delta) = (c.next(), c.next(), c.next());
            let Some(b) = own_building(w, p, b) else { return };
            if kind < 0 || kind as usize >= UNITS.len() {
                return;
            }
            let ud = udef(kind as u16);
            let bb = &w.buildings[b];
            if bb.def().class != BClass::Factory || ud.factory != bb.def().factory || !w.players[p as usize].has_tech(ud.tech) || !crate::races::unit_ok(w, p, kind as u16) {
                return;
            }
            // usine des Industriels : une unité d'un palier supérieur attend le niveau d'usine qu'elle exige (on peut
            // toujours retirer de la file)
            if delta > 0 && bb.level < crate::data::factory_level_needed(kind as u16) {
                return;
            }
            // hangars des Anciens : les grandes unités attendent des dalles de hangars, le vaisseau amiral le dock amiral
            if delta > 0 && crate::legataires::queue_locked(w, b, kind as u16) {
                return;
            }
            let bb = &w.buildings[b];
            let front_before = bb.queue.first().map(|q| q.0);
            // Arches : ARKS_MAX au plus par joueur, celles en jeu et celles en file comprises
            let delta = if kind as u16 == crate::data::U_ARK && delta > 0 { delta.min(crate::transhumants::ARKS_MAX as i32 - crate::transhumants::arks_planned(w, p) as i32).max(0) } else { delta };
            // Sylves errantes : SYLVAN_MAX au plus par joueur, de même ; ce qu'une Sylve déracinée laisse ne pond plus
            let delta = if kind as u16 == U_SYLVAN && delta > 0 { delta.min(crate::sylve::SYLVAN_MAX as i32 - crate::sylve::planned(w, p) as i32).max(0) } else { delta };
            let delta = if delta > 0 && crate::sylve::withering(&w.buildings[b]) { 0 } else { delta };
            // vaisseau amiral des Anciens : un seul par joueur, en jeu et en file compris
            let delta = if kind as u16 == U_L_AMIRAL && delta > 0 { delta.min(1 - crate::legataires::flotte::planned(w, p) as i32).max(0) } else { delta };
            // vaisseau de colonisation : pas plus que les avant-postes que la limite laisse, en jeu et en file compris
            let delta = if kind as u16 == U_L_COLON && delta > 0 { delta.min(crate::legataires::avant_postes::MAX_POSTS as i32 - crate::legataires::avant_postes::planned(w, p) as i32).max(0) } else { delta };
            if delta == 0 {
                return;
            }
            let bb = &mut w.buildings[b];
            if delta > 0 {
                if let Some(last) = bb.queue.last_mut() {
                    if last.0 == kind as u16 {
                        last.1 = last.1.saturating_add(delta.min(500) as u16);
                    } else if bb.queue.len() < 16 {
                        bb.queue.push((kind as u16, delta.min(500) as u16));
                    }
                } else {
                    bb.queue.push((kind as u16, delta.min(500) as u16));
                }
            } else if delta < 0 {
                let mut rem = (-delta) as u16;
                for k in (0..bb.queue.len()).rev() {
                    if bb.queue[k].0 == kind as u16 && rem > 0 {
                        let r = rem.min(bb.queue[k].1);
                        bb.queue[k].1 -= r;
                        rem -= r;
                    }
                }
                bb.queue.retain(|q| q.1 > 0);
            }
            let front_after = bb.queue.first().map(|q| q.0);
            if front_before != front_after && bb.working {
                // hangars des Anciens : ce qui est payé de l'unité abandonnée revient au compte (legataires/debit.rs)
                if let Some(k) = front_before.filter(|_| w.buildings[b].def().race == RACE_LEGAT) {
                    crate::legataires::debit::factory_cancel(w, b, k);
                }
                let bb = &mut w.buildings[b];
                bb.working = false;
                bb.progress = 0;
                // unité des Transhumants : son équipement déjà payé est rendu
                let kit = std::mem::take(&mut w.buildings[b].kit);
                if kit != 0 {
                    let (cx, cy) = w.buildings[b].center();
                    crate::gabarits::refund(w, p, cx, cy, kit);
                }
                // unité (ou portée) en cours abandonnée : ses composants reviennent dans la réserve de l'usine
                // (une portée d'œufs ne coûte rien à la couveuse : ses œufs paient leur éclosion)
                if let Some(k) = front_before.filter(|&k| udef(k).litter == 0 && w.buildings[b].def().race != RACE_LEGAT) {
                    for &(it, n) in udef(k).cost {
                        let n = n * batch(k);
                        crate::buildings::factory_put(&mut w.buildings[b], it, n);
                        let c = &mut w.players[p as usize].consumed[it as usize];
                        *c = c.saturating_sub(n as u32);
                    }
                }
            }
            // ce qui dépasse l'avance voulue par la nouvelle file est remboursé
            crate::buildings::factory_trim(w, b);
            w.buildings[b].wake = 0;
        }
        O_FACTORY_REPEAT => {
            let (b, f) = (c.next(), c.next());
            if let Some(b) = own_building(w, p, b) {
                w.buildings[b].repeat = f != 0;
            }
        }
        O_SET_FILTERS => {
            let b = c.next();
            let n = c.next().clamp(0, MAX_FILTERS as i32);
            let mut items = Vec::new();
            for _ in 0..n {
                let it = c.next();
                if it > 0 && (it as usize) < NUM_ITEMS && !items.contains(&(it as u8)) {
                    items.push(it as u8);
                }
            }
            if let Some(b) = own_building(w, p, b) {
                if w.buildings[b].def().class == BClass::Depot {
                    w.buildings[b].filters = items;
                    w.buildings[b].wake = 0;
                }
            }
        }
        O_CANCEL_GHOSTS => {
            let (x0, y0, x1, y1) = (c.next(), c.next(), c.next(), c.next());
            let me = p;
            w.ghosts.retain(|g| g.owner != me || g.x < x0 || g.x > x1 || g.y < y0 || g.y > y1);
        }
        O_UPGRADE => {
            let b = c.next();
            if let Some(b) = own_building(w, p, b) {
                crate::buildings::upgrade(w, b);
            }
        }
        O_SET_RECIPE => {
            let (b, r) = (c.next(), c.next());
            let Some(b) = own_building(w, p, b) else { return };
            let bb = &w.buildings[b];
            // entrepôt d'équipe : choix de l'objet qui en ressort (0 ou RECIPE_NONE : aucun)
            if bb.def().class == BClass::Warehouse || bb.kind == B_SORTER {
                if r == RECIPE_NONE as i32 || (0..NUM_ITEMS as i32).contains(&r) {
                    w.buildings[b].recipe = if r == RECIPE_NONE as i32 { 0 } else { r as u8 };
                    crate::buildings::wake_watchers(w, b);
                }
                return;
            }
            // l'Arche déployée : fonderie ou assembleur (voir ancrage::set_craft)
            if bb.kind == B_ARK_DOCK {
                crate::ancrage::set_craft(w, b, r);
                return;
            }
            if bb.def().class != BClass::Crafter {
                return;
            }
            // fonderie nomade d'un joueur qui a la Fonte mixte : la plaque de fer ou de cuivre vient du minerai métallique
            let r = if bb.kind == B_T_FURNACE && (0..RECIPES.len() as i32).contains(&r) { crate::transhumants::mixed_for(w, p, r as u8) as i32 } else { r };
            let ok = r == RECIPE_NONE as i32 || (r >= 0 && (r as usize) < RECIPES.len() && RECIPES[r as usize].crafter == bb.def().crafter && w.players[p as usize].has_tech(RECIPES[r as usize].tech));
            if !ok || bb.recipe as i32 == r {
                return;
            }
            // rembourser le contenu (dépôt le plus proche)
            if bb.recipe != RECIPE_NONE {
                let rec = &RECIPES[bb.recipe as usize];
                let inv = bb.inv;
                let out = bb.out;
                for (j, &(it, _)) in rec.inputs.iter().enumerate() {
                    crate::drones::refund_at(w, p, b, it, inv[j] as u32);
                }
                crate::drones::refund_at(w, p, b, rec.output.0, out as u32);
            }
            let bb = &mut w.buildings[b];
            bb.recipe = r as u8;
            bb.repeat = r != RECIPE_NONE as i32; // verrou de recette
            bb.inv = [0; 6];
            bb.out = 0;
            bb.working = false;
            bb.progress = 0;
            bb.wake = 0;
            let ws = std::mem::take(&mut bb.watchers);
            for x in ws {
                w.buildings[x as usize].wake = 0;
            }
        }
        O_RESEARCH => {
            let t = c.next();
            if t < 0 || t as usize >= TECHS.len() {
                return;
            }
            let pl = &w.players[p as usize];
            if t == 0 {
                w.players[p as usize].research = 0;
                w.players[p as usize].research_queue.clear();
                return;
            }
            if pl.has_tech(t as u8) || !crate::races::prereq_ok(t as u8, |q| pl.has_tech(q)) || !crate::races::tech_ok(w, p, t as u8) {
                return;
            }
            let pl = &mut w.players[p as usize];
            pl.research = t as u8;
            pl.research_queue.retain(|&q| q != t as u8);
        }
        O_RESEARCH_QUEUE => {
            let t = c.next();
            if t < 0 || t as usize >= TECHS.len() {
                return;
            }
            let pl = &mut w.players[p as usize];
            if t == 0 {
                pl.research_queue.clear();
                return;
            }
            let t = t as u8;
            if pl.research == t && !pl.has_tech(t) {
                // recherche en cours : annulée, progression perdue, rien n'est rendu (docs/spec/contenu.md)
                cancel_current_research(w, p);
                return;
            }
            if let Some(k) = pl.research_queue.iter().position(|&q| q == t) {
                // déjà en file : retirée, avec les recherches qui en dépendaient plus loin dans la file
                pl.research_queue.remove(k);
                prune_research_queue(pl);
                return;
            }
            if pl.has_tech(t) || pl.research == t || pl.research_queue.len() >= 16 {
                return;
            }
            // race, choix exclusif de la Souche
            if !crate::races::tech_ok(w, p, t) {
                return;
            }
            let pl = &mut w.players[p as usize];
            // prérequis acquis, en cours ou plus tôt dans la file
            let mut avail = researched_or_current(pl);
            for &q in &pl.research_queue {
                avail.set(q);
            }
            if !crate::races::prereq_ok(t, |r| avail.has(r)) {
                return;
            }
            pl.research_queue.push(t);
            pl.start_queued();
        }
        O_RALLY => {
            let (b, x, y) = (c.next(), c.next(), c.next());
            if let Some(b) = own_building(w, p, b) {
                w.buildings[b].rally = (x.clamp(0, w.map.w * TILE - 1), y.clamp(0, w.map.h * TILE - 1));
            }
        }
        O_ATTACK_GROUND | O_PATROL => {
            let q = c.next() & 1 != 0;
            let (x, y) = (c.next(), c.next());
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let o = if t == O_PATROL {
                        let (ox, oy) = (w.units.x[s], w.units.y[s]);
                        Order::Patrol { x, y, ox, oy }
                    } else {
                        Order::AttackGround { x, y }
                    };
                    give(w, s, q, o);
                }
            }
        }
        O_DEPLOY => {
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let k = w.units.kind[s];
                    if udef(k).deploys != NO_KIND {
                        // chenillard des Transhumants : il devient son module (voir transhumants.rs)
                        crate::transhumants::start_deploy(w, s);
                    } else if k == U_ARK {
                        // Arche des Transhumants : elle se déploie en bâtiment (le repli : O_ARK_ANCHOR 0, voir ancrage.rs)
                        crate::ancrage::deploy(w, s);
                    } else if k == U_QUEEN {
                        // Reine de la Souche : elle s'enracine ou se déracine (voir essaim.rs)
                        crate::essaim::toggle_root(w, s);
                    } else if crate::legataires::is_cite(k) {
                        // Cité des Anciens : elle décolle ou se pose (voir legataires.rs)
                        crate::legataires::toggle(w, s);
                    } else if k == U_L_ARPENTEUR {
                        // Arpenteur des Anciens : il pose une plateforme d'anneaux (voir legataires/pouvoirs.rs)
                        crate::legataires::pouvoirs::deploy_rings(w, s);
                    } else if k == U_SYLVAN {
                        // Sylve errante de la Souche : elle s'enracine en graine-mère provisoire (voir sylve.rs)
                        crate::sylve::toggle(w, s);
                    } else if k == U_DEPLOY_TURRET {
                        // tourelle mobile des Industriels : elle se déploie (4 s) ou se replie (2 s), voir tourelle_mobile.rs
                        crate::tourelle_mobile::toggle(w, s);
                    } else if k == U_SONDE || (crate::combat::needs_deploy(k) && !is_roll_droid(k)) {
                        // (le droïde roulant se déploie seul à l'arrêt)
                        clear_orders(w, s);
                        let cd = &mut w.units.cold[s];
                        cd.deployed = !cd.deployed;
                    }
                }
            }
        }
        O_LOAD => {
            let carrier = c.next();
            let Some(cs) = own_unit(w, p, carrier) else { return };
            // (un transport volant va chercher ses passagers ; la Cité en vol, elle, les attend)
            let air = crate::units::layer_of(&w.units, cs) == Layer::Air && !crate::legataires::is_cite(w.units.kind[cs]);
            let cid = w.unit_id(cs);
            let list = units_list(&mut c);
            // vaisseau amiral des Anciens : ses vaisseaux d'attaque viennent à lui (legataires/porteur.rs)
            if w.units.kind[cs] == U_L_AMIRAL {
                for id in list {
                    if let Some(s) = own_unit(w, p, id) {
                        crate::legataires::porteur::call(w, s, cs);
                    }
                }
                return;
            }
            if air {
                clear_orders(w, cs);
            }
            for id in list {
                if let Some(s) = own_unit(w, p, id) {
                    if s == cs {
                        continue;
                    }
                    if air {
                        give(w, cs, true, Order::Load { target: id as u32 });
                        clear_orders(w, s);
                    } else {
                        give(w, s, false, Order::Enter { target: cid });
                        // transport à rampe debout et sans ordre : il se baisse dès l'ordre, sa rampe est ouverte
                        // quand les passagers arrivent (voir rampe.rs)
                        crate::rampe::start(w, cs);
                    }
                }
            }
        }
        O_ADMIN_SPAWN => {
            let (kind, owner, x, y, n) = (c.next(), c.next(), c.next(), c.next(), c.next());
            crate::admin::spawn(w, kind, owner, x, y, n);
        }
        O_ADMIN_DESTROY => {
            let refs = units_list(&mut c);
            crate::admin::destroy(w, &refs);
        }
        O_ADMIN_INVASIONS => {
            let on = c.next() != 0;
            crate::invasion::set_enabled(w, on);
        }
        O_KNEEL => {
            let down = c.next() != 0;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::rampe::order(w, s, down);
                }
            }
        }
        O_UNLOAD => {
            let q = c.next() & 1 != 0;
            let (x, y) = (c.next(), c.next());
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if w.units.kind[s] == U_CITE {
                        // Cité posée : immobile, ses ordres attendent ; ses passagers sortent aussitôt, sur place
                        crate::units::unload_all(w, s);
                    } else if w.units.kind[s] == U_L_AMIRAL {
                        // vaisseau amiral des Anciens : ses vaisseaux d'attaque décollent un à un et l'escortent
                        crate::legataires::porteur::set(w, s, crate::legataires::porteur::HG_OUT);
                    } else if crate::units::carry_of(w.units.kind[s]) > 0 {
                        give(w, s, q, Order::Unload { x, y });
                    }
                }
            }
        }
        O_FERRY => {
            let q = c.next() & 1 != 0;
            let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
            let (ax, ay) = (c.next().clamp(0, mx), c.next().clamp(0, my));
            let (bx, by) = (c.next().clamp(0, mx), c.next().clamp(0, my));
            let ok = crate::units::ferry_ok(w, ax, ay, bx, by);
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let d = udef(w.units.kind[s]);
                    if ok && d.carry > 0 && d.layer == Layer::Air {
                        give(w, s, q, Order::Ferry { ax, ay, bx, by });
                    }
                }
            }
        }
        O_SPECIAL => special(w, p, c.next() as u32, c.next(), c.next(), c.next() as u32),
        O_COLLECT => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            let ok = w.building(target).is_some_and(|b| {
                let bb = &w.buildings[b];
                bb.owner == p && bb.def().class == crate::data::BClass::Belt && bb.complete()
            });
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let k = w.units.kind[s];
                    if ok && (k == crate::data::U_COMMANDER || crate::units::is_engineer(k)) {
                        give(w, s, q, Order::Collect { target });
                    }
                }
            }
        }
        O_PICKUP => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            let ok = w.building(target).is_some_and(|b| crate::units::pickup_ok(w, p, b));
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if ok && udef(w.units.kind[s]).hold > 0 {
                        give(w, s, q, Order::Pickup { target });
                    }
                }
            }
        }
        O_DELIVER => {
            let q = c.next() & 1 != 0;
            let item = c.next();
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if (0..crate::data::NUM_ITEMS as i32).contains(&item) && udef(w.units.kind[s]).hold > 0 {
                        give(w, s, q, Order::Deliver { item: item as u8 });
                    }
                }
            }
        }
        O_REQUEST => {
            let (item, n) = (c.next(), c.next());
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::ravitaillement::set_request(w, s, item, n);
                }
            }
        }
        O_DEPLOY_AT => {
            let flags = c.next();
            let q = flags & 1 != 0;
            let dir = ((flags >> 2) & 7).min(4) as u8;
            let (x, y) = (c.next().clamp(0, w.map.w * TILE - 1), c.next().clamp(0, w.map.h * TILE - 1));
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if udef(w.units.kind[s]).deploys != NO_KIND && w.units.cold[s].pack != crate::transhumants::PACK_FOLDING {
                        // un déploiement en cours s'arrête : le chenillard repart vers le point
                        w.units.cold[s].pack = 0;
                        give(w, s, q, Order::DeployAt { x, y, dir });
                    }
                }
            }
        }
        O_SACRIFICE => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            let ok = w.building(target).is_some_and(|b| crate::souche::hungry_heart(w, b, p));
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if ok && crate::souche::sacrifice_value(w.units.kind[s]) > 0 {
                        give(w, s, q, Order::Sacrifice { target });
                    }
                }
            }
        }
        O_ADAPT => {
            let f = c.next();
            if f >= 0 {
                crate::essaim::adapt(w, p, f as usize);
            }
        }
        O_TAME => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            let ok = crate::souche::tameable(w, p, target);
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if ok && w.units.kind[s] == crate::data::U_QUEEN {
                        give(w, s, q, Order::Tame { target });
                    }
                }
            }
        }
        O_HITCH => {
            // une soute déployée, ou une Arche (référence d'unité)
            let r = c.next();
            if let Some(b) = own_building(w, p, r) {
                crate::transhumants::hitch(w, b);
            } else if let Some(a) = own_unit(w, p, r).filter(|&a| w.units.kind[a] == crate::data::U_ARK) {
                crate::chariots::hitch_at(w, crate::drones::Store::U(a));
            }
        }
        O_HAUL => {
            let flags = c.next();
            let (q, feed) = (flags & 1 != 0, flags & 2 != 0);
            let site = c.next() as u32;
            let ok = w.building(site).is_some_and(|b| crate::transhumants::haul_ok(w, p, b, feed));
            // sur une de nos Arches : les chariots s'y rattachent (s'il y a une place), y rentrent et déchargent
            let ark = w.unit(site).filter(|&a| w.units.kind[a] == crate::data::U_ARK && w.units.owner[a] == p);
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if w.units.kind[s] != U_T_CART {
                        continue;
                    }
                    if ok {
                        give(w, s, q, Order::Haul { site, feed });
                    } else if let Some(a) = ark {
                        crate::chariots::rehome(w, s, crate::drones::Store::U(a));
                        give(w, s, q, Order::Haul { site, feed: false });
                    }
                }
            }
        }
        O_LAY_MINES => {
            let q = c.next() & 1 != 0;
            let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
            let (ax, ay) = (c.next().clamp(0, mx), c.next().clamp(0, my));
            let (bx, by) = (c.next().clamp(0, mx), c.next().clamp(0, my));
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if w.units.kind[s] == U_T_MINE_CART {
                        give(w, s, q, Order::LayMines { ax, ay, bx, by, k: 0 });
                    }
                }
            }
        }
        O_PLANT_BEACON => {
            let q = c.next() & 1 != 0;
            let (x, y) = (c.next().clamp(0, w.map.w - 1), c.next().clamp(0, w.map.h - 1));
            if !w.players[p as usize].has_tech(T_T_BEACONS) {
                return;
            }
            // le pisteur le plus proche du point (à égalité, la plus petite case)
            let (px, py) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
            let mut best: Option<(i64, usize)> = None;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let d = crate::fixed::dist2(px, py, w.units.x[s], w.units.y[s]);
                    if w.units.kind[s] == U_TRACKER && best.is_none_or(|b| (d, s) < b) {
                        best = Some((d, s));
                    }
                }
            }
            if let Some((_, s)) = best {
                give(w, s, q, Order::PlantBeacon { x, y });
            }
        }
        O_L_RELAY | O_L_GUARD | O_L_FOUND => {
            let q = c.next() & 1 != 0;
            // (l'avant-poste fait 4 × 4 cases, le relai et la tourelle de garde 2 × 2)
            let sz = if t == O_L_FOUND { 4 } else { 2 };
            let (x, y) = (c.next().clamp(0, w.map.w - sz), c.next().clamp(0, w.map.h - sz));
            let (px, py) = ((x + sz / 2) * TILE, (y + sz / 2) * TILE);
            let who = |k: u16| if t == O_L_FOUND { k == U_L_COLON } else { crate::legataires::is_collector(k) };
            let mut best: Option<(i64, usize)> = None;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    let d = crate::fixed::dist2(px, py, w.units.x[s], w.units.y[s]);
                    if who(w.units.kind[s]) && best.is_none_or(|b| (d, s) < b) {
                        best = Some((d, s));
                    }
                }
            }
            let order = match t {
                O_L_RELAY => Order::PlaceRelay { x, y },
                O_L_GUARD => Order::PlaceGuard { x, y },
                _ => Order::Found { x, y },
            };
            if let Some((_, s)) = best {
                // un collecteur qui récolte y retourne une fois le relai ou la tourelle posé
                if !q && matches!(w.units.cold[s].orders.first(), Some(Order::Harvest { .. })) {
                    w.units.cold[s].orders.insert(0, order);
                } else {
                    give(w, s, q, order);
                }
            }
        }
        O_L_OUTPOST => {
            let (act, r, arg) = (c.next(), c.next() as u32, c.next());
            crate::legataires::avant_postes::order(w, p, act, r, arg);
        }
        O_SMOKE => {
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::guerilla::smoke(w, s);
                }
            }
        }
        O_PLANT_POLE => {
            let (r, x, y) = (c.next(), c.next(), c.next());
            if let Some(b) = own_building(w, p, r) {
                crate::transhumants::plant_pole(w, b, x, y);
            }
        }
        O_PACK => {
            let n = c.next().clamp(0, 256);
            for _ in 0..n {
                let r = c.next();
                if let Some(b) = own_building(w, p, r) {
                    // Sylve enracinée : elle se déracine (voir sylve.rs) ; module des Transhumants : il se replie
                    if w.buildings[b].kind == B_SYLVAN {
                        crate::sylve::uproot(w, b);
                    } else {
                        crate::transhumants::fold(w, b);
                    }
                }
            }
        }
        O_MOD_INSTALL => {
            let m = c.next();
            for id in units_list(&mut c) {
                if let (Some(h), 1..=255) = (crate::ameliorations::Host::resolve(w, p, id as u32), m) {
                    crate::ameliorations::install(w, h, m as u8);
                    // choisie à la main : le gabarit ne décide plus de cet emplacement
                    if let (crate::ameliorations::Host::U(s), Some(d)) = (h, crate::ameliorations::MODS.get(m as usize)) {
                        crate::gabarits::forget(w, s, d.slot);
                    }
                }
            }
        }
        O_MOD_CANCEL => {
            for id in units_list(&mut c) {
                if let Some(h) = crate::ameliorations::Host::resolve(w, p, id as u32) {
                    crate::ameliorations::cancel(w, h);
                    if let crate::ameliorations::Host::U(s) = h {
                        w.units.cold[s].want = 0;
                    }
                }
            }
        }
        O_KIT_SET => {
            let (kind, k) = (c.next(), c.next());
            let set = kit_set(&mut c);
            let set = set | kit_fourth(&mut c);
            crate::gabarits::record(w, p, kind, k, set);
        }
        O_KIT_ACTIVE => {
            let (kind, k) = (c.next(), c.next());
            crate::gabarits::activate(w, p, kind, k);
        }
        O_GATHER => {
            let q = c.next() & 1 != 0;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id).filter(|&s| w.units.kind[s] == U_T_CART) {
                    give(w, s, q, Order::Gather);
                    if !q {
                        w.units.cold[s].work = NONE;
                    }
                }
            }
        }
        O_TOW => {
            let q = c.next() & 1 != 0;
            let ark = c.next() as u32;
            let ok = w.unit(ark).and_then(|a| (w.units.kind[a] == U_ARK && w.units.owner[a] == p).then(|| crate::ameliorations::ark_of(w, a)).flatten());
            for id in units_list(&mut c) {
                let Some(i) = ok else { break };
                if let Some(s) = own_unit(w, p, id) {
                    // déjà attelé à cette Arche, ou convoi complet : rien
                    let already = matches!(w.units.cold[s].orders.first(), Some(&Order::Tow { ark: a }) if a == ark) && !q;
                    if crate::convoi::can_tow(w, s) && !already && w.arks[i].tow.len() < crate::convoi::TOW_MAX {
                        w.units.cold[s].pack = 0;
                        give(w, s, q, Order::Tow { ark });
                    }
                }
            }
        }
        O_KIT_APPLY => {
            let set = kit_set(&mut c);
            let list = units_list(&mut c);
            let set = set | kit_fourth(&mut c);
            for id in list {
                if let Some(s) = own_unit(w, p, id) {
                    crate::gabarits::apply(w, s, set);
                }
            }
        }
        O_ARK_TURRETS => {
            let a = c.next();
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::ameliorations::order_turrets(w, s, a);
                }
            }
        }
        O_ARK_TURRET_TYPE => {
            let (id, k, kind) = (c.next(), c.next(), c.next());
            if let Some(s) = own_unit(w, p, id) {
                crate::ameliorations::set_turret_type(w, s, k, kind);
            }
        }
        O_ARK_BOOST => {
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::ameliorations::boost(w, s);
                }
            }
        }
        O_CITE => {
            let a = c.next();
            let args = [c.next(), c.next(), c.next(), c.next()];
            if let Some(s) = crate::legataires::lien::cite(w, p) {
                crate::legataires::order(w, s, a, args);
            }
        }
        O_L_RECALL => {
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::legataires::flotte::recall(w, s);
                }
            }
        }
        O_L_STUDY => {
            let q = c.next() & 1 != 0;
            let target = c.next() as u32;
            if crate::legataires::artefacts::studiable(w, p, target).is_none() {
                return;
            }
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id).filter(|&s| w.units.kind[s] == U_L_NAVETTE) {
                    give(w, s, q, Order::Study { target });
                }
            }
        }
        O_L_AUTO => {
            let on = c.next() == 1;
            if on && !w.players[p as usize].has_tech(T_L_EXPLORATION) {
                return;
            }
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id).filter(|&s| w.units.kind[s] == U_L_NAVETTE) {
                    if on {
                        if w.units.cold[s].auto == crate::legataires::artefacts::AUTO_OFF {
                            clear_orders(w, s);
                            w.units.cold[s].auto = crate::legataires::artefacts::AUTO_ON;
                        }
                    } else {
                        w.units.cold[s].auto = crate::legataires::artefacts::AUTO_OFF;
                    }
                }
            }
        }
        O_L_MODE => {
            let fly = c.next() == 1;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::legataires::modes::set(w, s, fly);
                }
            }
        }
        O_L_RACK => {
            let a = c.next();
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::legataires::munitions::set(w, s, a);
                }
            }
        }
        O_L_HANGAR => {
            let mode = c.next();
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    crate::legataires::porteur::set(w, s, mode);
                }
            }
        }
        O_PART => {
            let (unit, code) = (c.next() as u32, c.next());
            crate::composants::designate(w, p, unit, code);
        }
        O_ARK_ANCHOR => {
            let anchor = c.next() == 1;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id).filter(|&s| w.units.kind[s] == U_ARK) {
                    crate::ancrage::order(w, s, anchor);
                }
            }
        }
        O_ARK_CAMP => {
            let unfold = c.next() == 1;
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id).filter(|&s| w.units.kind[s] == U_ARK) {
                    if unfold {
                        crate::camp::unfold_camp(w, s);
                    } else {
                        crate::camp::fold_camp(w, s);
                    }
                }
            }
        }
        O_ARK_QUEUE => {
            let (id, kind, n) = (c.next(), c.next(), c.next());
            if let Some(s) = own_unit(w, p, id) {
                crate::ameliorations::workshop_queue(w, s, kind, n);
            }
        }
        O_HARVEST => {
            let q = c.next() & 1 != 0;
            let (x, y) = (c.next(), c.next());
            for id in units_list(&mut c) {
                if let Some(s) = own_unit(w, p, id) {
                    if crate::units::harvest_yield(w, p, w.units.kind[s], x, y).is_some() {
                        give(w, s, q, Order::Harvest { x, y });
                    }
                }
            }
        }
        O_STANCE => {
            let k = c.next();
            let refs = units_list(&mut c);
            crate::postures::set(w, p, k, &refs);
        }
        O_CANCEL_PLAN => cancel_plan(w, p, c.next(), c.next()),
        O_MOVE_PLANS => {
            let (dx, dy) = (c.next(), c.next());
            let n = c.next().clamp(0, crate::plans::MAX_MOVE as i32) as usize;
            let mut list = Vec::with_capacity(n);
            for _ in 0..n {
                let (kind, x, y, dir) = (c.next(), c.next(), c.next(), c.next());
                if kind >= 0 && (kind as usize) < BUILDINGS.len() && (0..128).contains(&dir) {
                    list.push((kind as u16, x, y, dir as u8));
                }
            }
            crate::plans::move_plans(w, p, dx, dy, &list);
        }
        O_ROTATE => {
            let n = c.next().clamp(0, 256);
            for _ in 0..n {
                if let Some(b) = own_building(w, p, c.next()) {
                    buildings::rotate(w, b);
                }
            }
        }
        O_SET_SHARE => {
            let r = c.next();
            let v = c.next().clamp(0, 100) as u8;
            if let Some(b) = own_building(w, p, r) {
                if w.buildings[b].def().class == crate::data::BClass::Inserter {
                    w.buildings[b].share = v;
                    w.buildings[b].wake = 0;
                }
            }
        }
        O_SET_CLOCK => {
            let r = c.next();
            let v = c.next().clamp(0, 1000) as u32;
            if let Some(b) = own_building(w, p, r) {
                buildings::set_clock(w, b, v);
            }
        }
        O_SET_SPLIT => {
            let r = c.next();
            let m = c.next();
            if let Some(b) = own_building(w, p, r) {
                if w.buildings[b].kind == B_SPLITTER && (0..=2).contains(&m) {
                    w.buildings[b].split = m as u8;
                    w.buildings[b].hand = 0;
                    w.buildings[b].wake = 0;
                }
            }
        }
        O_SET_LOT => {
            let r = c.next();
            let n = c.next().clamp(0, 10_000) as u16;
            if let Some(b) = own_building(w, p, r) {
                if let Some(kind) = crate::logistics::carrier_kind(w.buildings[b].def().class) {
                    if kind < 2 {
                        w.buildings[b].lot = n.min(CARRIERS[kind as usize].capacity);
                    }
                }
            }
        }
        O_DRONE_ITEM => {
            let r = c.next();
            let slot = c.next();
            let item = c.next();
            if let Some(b) = own_building(w, p, r) {
                crate::fret::set_item(w, b, slot, item);
            }
        }
        O_EMPTY_STASH => {
            if let Some(b) = own_building(w, p, c.next()) {
                crate::logistics::empty_stash(w, b);
            }
        }
        O_SET_TURN => {
            let r = c.next();
            let k = c.next();
            if let Some(b) = own_building(w, p, r) {
                if w.buildings[b].def().class == crate::data::BClass::Inserter && (1..=3).contains(&k) {
                    w.buildings[b].turn = k as u8;
                    w.buildings[b].wake = 0;
                    // sa case de dépose change (comme ROTATE) : ce qui attendait ce bras réévalue sa sortie
                    crate::buildings::wake_watchers(w, b);
                }
            }
        }
        O_METAMORPH => {
            let list: Vec<usize> = units_list(&mut c).into_iter().filter_map(|id| own_unit(w, p, id)).collect();
            crate::metamorphose::order(w, p, &list);
        }
        O_FUSE => {
            let list: Vec<usize> = units_list(&mut c).into_iter().filter_map(|id| own_unit(w, p, id)).collect();
            crate::chimere::order(w, p, &list);
        }
        O_HULK => {
            let a = [c.next(), c.next(), c.next()];
            crate::mecano::order(w, p, &a);
        }
        O_TRAIN => {
            let (r, target, aa, gun) = (c.next(), c.next() as u32, c.next(), c.next());
            if let Some(b) = own_building(w, p, r) {
                if w.buildings[b].complete() {
                    crate::trains::buy(w, p, b, target, aa, gun);
                } else if w.buildings[b].def().class == crate::data::BClass::Station {
                    crate::liaisons::link_failed(w, p, crate::liaisons::R_SRC_BUILDING, crate::liaisons::M_ARMORED, 0);
                }
            }
        }
        O_WATER => {
            let pct = c.next().clamp(0, 200) as u16;
            let n = c.next().clamp(0, 4096);
            for _ in 0..n {
                if let Some(b) = own_building(w, p, c.next()) {
                    if w.buildings[b].kind == B_LEAVES {
                        w.buildings[b].lot = pct + 1;
                    }
                }
            }
        }
        O_UPGRADE_ALL => {
            let n = c.next().clamp(0, 4096);
            for _ in 0..n {
                if let Some(b) = own_building(w, p, c.next()) {
                    if w.buildings[b].upgrade == 0 {
                        crate::buildings::upgrade(w, b);
                    }
                }
            }
        }
        O_SET_PAUSE => {
            let on = c.next() != 0;
            let n = c.next().clamp(0, 4096);
            for _ in 0..n {
                let id = c.next();
                if let Some(s) = own_unit(w, p, id) {
                    crate::ameliorations::workshop_pause(w, s, on);
                } else if let Some(b) = own_building(w, p, id) {
                    if buildings::pausable(&w.buildings[b]) && w.buildings[b].enabled == on && (!on || w.buildings[b].complete()) {
                        w.buildings[b].enabled = !on;
                        w.buildings[b].wake = 0;
                        if !on {
                            // reprise : ses fournisseurs (bras endormis) réessaient
                            buildings::wake_watchers(w, b);
                        }
                    }
                }
            }
        }
        O_SET_SURPLUS => {
            let (mode, keep) = (c.next(), c.next());
            let n = c.next().clamp(0, 4096);
            for _ in 0..n {
                if let Some(b) = own_building(w, p, c.next()) {
                    if (0..=1).contains(&mode) {
                        buildings::set_surplus(w, b, mode == 1, keep);
                    }
                }
            }
        }
        O_SET_PRIORITY => {
            let prio = c.next();
            let n = c.next().clamp(0, 4096);
            for _ in 0..n {
                if let Some(b) = own_building(w, p, c.next()) {
                    if (0..=2).contains(&prio) {
                        crate::priorite::set(w, b, prio as u8);
                    }
                }
            }
        }
        O_TOGGLE => {
            if let Some(b) = own_building(w, p, c.next()) {
                let bb = &mut w.buildings[b];
                bb.enabled = !bb.enabled;
                bb.wake = 0;
            }
        }
        O_CANCEL => {
            if let Some(b) = own_building(w, p, c.next()) {
                if !w.buildings[b].complete() {
                    let def = w.buildings[b].def();
                    let paid = w.buildings[b].paid;
                    for (k, &(it, _)) in def.cost.iter().enumerate() {
                        crate::drones::refund_at(w, p, b, it, paid[k] as u32);
                    }
                    if w.buildings[b].kind == B_EPPZ_SOCKET {
                        w.players[p as usize].eppz += 1;
                    }
                    buildings::remove_building(w, b, false);
                }
            }
        }
        O_SURRENDER => {
            // tous ses commandants tombent (plusieurs Arches : chacune explose), puis le joueur
            let mut any = false;
            for s in 0..w.units.alive.len() {
                if w.units.alive[s] && w.units.owner[s] == p && w.units.hp[s] > 0 && udef(w.units.kind[s]).commander {
                    w.units.hp[s] = 0;
                    w.dead_units.push(s as u32);
                    any = true;
                }
            }
            if !any {
                crate::combat::eliminate(w, p);
            }
        }
        _ => {}
    }
}

fn special(w: &mut World, p: u8, src: u32, x: i32, y: i32, target: u32) {
    let mx = w.map.w * TILE - 1;
    let my = w.map.h * TILE - 1;
    let (x, y) = (x.clamp(0, mx), y.clamp(0, my));
    if let Some(s) = w.unit(src) {
        if w.units.owner[s] != p {
            return;
        }
        let k = w.units.kind[s];
        if k == U_HYPER {
            // moteur hyperespace en service, et vers une de nos balises, terminée et alimentée ; sinon le joueur sait pourquoi
            if crate::liaisons::jump_drive(w, s) && crate::liaisons::jump_beacon(w, p, target, false).is_some() {
                clear_orders(w, s);
                w.units.cold[s].orders.push(Order::Jump { beacon: target });
            }
        } else if k == U_COMMANDER {
            clear_orders(w, s);
            w.units.cold[s].orders.push(Order::Teleport { x, y });
        }
        return;
    }
    let Some(b) = w.building(src) else { return };
    if w.buildings[b].owner != p {
        return;
    }
    if !w.buildings[b].complete() {
        // gare, porte, terrier ou anneaux en chantier : la liaison est refusée, et le joueur le sait
        if let Some(mech) = crate::liaisons::mech_of(&w.buildings[b]) {
            crate::liaisons::link_failed(w, p, crate::liaisons::R_SRC_BUILDING, mech, 0);
        }
        return;
    }
    match w.buildings[b].def().class {
        BClass::Station | BClass::CargoPad => crate::logistics::link(w, p, b, target),
        BClass::Silo => {
            if w.buildings[b].ammo == 0 {
                return;
            }
            w.buildings[b].ammo -= 1;
            let (cx, cy) = w.buildings[b].center();
            let d = crate::fixed::dist(cx, cy, x, y);
            let total = (d / 102).clamp(200, 1200) as u16;
            w.projectiles.push(Projectile { weapon: 0, owner: p, x0: cx, y0: cy, tx: x, ty: y, target: NONE, t: 0, total, dmg: 20000, aoe: 25 * TILE, special: 1, src: NONE, ..Default::default() });
            w.ev(EV_NUKE, p as i32, x, y, total as i32);
        }
        BClass::Orbital => {
            if w.buildings[b].charge < 60 * 20 * 1024 {
                return;
            }
            w.buildings[b].charge = 0;
            w.projectiles.push(Projectile { weapon: 37, owner: p, x0: x, y0: y, tx: x, ty: y, target: NONE, t: 0, total: 40, dmg: 6000, aoe: 6 * TILE, special: 2, src: NONE, ..Default::default() });
            w.ev(EV_ORBITAL, p as i32, x, y, 40);
        }
        BClass::TacLauncher => crate::missiles::order(w, b, x, y, target),
        BClass::Transfer => crate::liaisons::start_rings(w, p, b, target),
        BClass::Gate => crate::liaisons::link_gate(w, p, b, target),
        _ => {}
    }
    let _ = pop_order;
}

/// Ordre CANCEL_PLAN : retire les constructions prévues du joueur `p` qui couvrent la case (tx, ty).
fn cancel_plan(w: &mut World, p: u8, tx: i32, ty: i32) {
    let covers = |kind: u16, x: i32, y: i32, dir: u8| {
        let (bw, bh) = buildings::dims(kind, dir & 3);
        tx >= x && tx < x + bw && ty >= y && ty < y + bh
    };
    w.ghosts.retain(|g| g.owner != p || !covers(g.kind, g.x, g.y, g.dir));
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.owner[s] != p {
            continue;
        }
        // de la fin vers le début : les indices restent valides ; l'ordre en cours passe par pop_order
        let mut i = w.units.cold[s].orders.len();
        while i > 0 {
            i -= 1;
            let Order::Build { kind, x, y, dir, bid } = w.units.cold[s].orders[i] else { continue };
            if w.building(bid).is_some() || !covers(kind, x, y, dir) {
                continue;
            }
            if i == 0 {
                pop_order(w, s);
            } else {
                w.units.cold[s].orders.remove(i);
            }
        }
    }
}
