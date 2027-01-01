//! snapshot() / restore() : sérialisation compacte de tout l'état. Les données dérivées
//! (carte, occupation, grilles, champs de flux) sont reconstruites à la restauration.

use crate::belts::Belts;
use crate::buildings::dims;
use crate::flow::Nav;
use crate::rng::Rng;
use crate::ser::{Ser, R, W};
use crate::world::*;

/// Sauvegardes de la version 1 du format (sans numéro de version), jusqu'au 21 novembre 2026.
const MAGIC_V1: u32 = 0x5355_5052; // "SUPR"
/// Sauvegardes versionnées : "SUP2", puis le numéro de version du format.
const MAGIC: u32 = 0x5355_5032; // "SUP2"
/// Version actuelle du format. À augmenter quand on ajoute des champs sauvegardés, en les déclarant
/// « since N » dans ser_struct! : les sauvegardes plus anciennes restent lisibles.
/// - 2 : allure des déplacements en formation, cadence / fragments / pureté des bâtiments, fragments
///   et EPPZ des joueurs, sortie de porte des unités, état des nids (riposte, ponte d'urgence, espèce),
///   ruines et naissances de réplicateurs.
/// - 3 : races (race du joueur, recherches au-delà de 64, objets de la Souche et des Transhumants,
///   réserves des réseaux de racines, chenillards repliés, usure des gisements).
/// - 4 : plus de réserve commune (stock de chaque dépôt, soute et dépôt de chargement des constructeurs,
///   drones) ; le stock commun des équipes n'est plus écrit. Une sauvegarde plus ancienne est convertie
///   à la lecture (`convert_reserve`) ; la réserve du joueur ne garde que les monnaies de race (`purse`).
/// - 5 : apprivoisement par la Souche (Reine qui apprivoise un nid, nids greffés, bêtes calmées).
/// - 6 : relais logistiques (relais propriétaire d'un drone de ravitaillement, `Carrier::relay`).
/// - 7 : Souche, suite (caractères acquis des joueurs, flaques d'acide).
/// - 8 : améliorations des Transhumants (unités, modules, état des Arches).
/// - 9 : Souche, sol mangé.
/// - 10 : formations à la vitesse du plus lent (`Order::Move::pace` et `wait` au lieu d'un tick d'arrivée).
/// - 11 : Transhumants : emplacements des améliorations (unités, modules), gabarits d'équipement, remorques de l'Arche.
/// - 12 : Transhumants : navettes des chariots d'une soute repliée, file d'un atelier replié (`UnitCold::aboard`).
/// - 13 : Transhumants : chenillards attelés à l'Arche (`Ark::tow`, `Order::Tow`).
/// - 14 : Souche : l'eau (objet 31, réserve des réseaux, eau tirée des nappes par les puits `World::drawn`) ; les
///   tableaux d'objets ont une case de plus (`data::items_in`), les stocks des sauvegardes plus anciennes sont élargis
///   à la lecture (`widen_items`).
/// - 15 : trains blindés des Industriels (voitures d'un train, `Carrier::cars`).
/// - 16 : Transhumants : mécanos et épaves récupérables (`Wreck::owner`… , `Building::fix`, `mech_at`, `World::hulks`).
/// - 17 : Souche : entretien en eau des organismes (`Player::thirst` : besoin, apport, reste, secondes de manque).
/// - 19 : Transhumants : camp de l'Arche, place de chaque chenillard replié avec lui (`UnitCold::camp`).
/// - 20 : recherches au-delà de 128 (`world::Techs`, 256 recherches) : les mots 2 et suivants des recherches
///   acquises du joueur, à la fin de sa structure, précédés de leur nombre.
/// - 21 : Transhumants : le minerai métallique (objet 32, recherche Fonte mixte) ; les tableaux d'objets ont une case
///   de plus (`data::items_in`), les stocks des sauvegardes plus anciennes sont élargis à la lecture (`widen_items`).
/// - 22 : bras tournés : la prise reste derrière, la dépose suit la rotation (format inchangé) ; un bras tourné
///   d'une sauvegarde plus ancienne est réorienté pour garder ses deux cases (`keep_arm_ends`).
/// - 23 : puits d'hydrocarbure qui faiblissent : unités tirées de chaque gisement (`World::wells`, à la fin) ; un
///   extracteur garde l'indice de son gisement dans `Building::link`. Une sauvegarde plus ancienne a des puits pleins
///   et ses extracteurs retrouvent leur gisement à la lecture (`puits::link_extractors`).
/// - 24 : demandes de ravitaillement des constructeurs à soute (`UnitCold::requests`, ordre `O_REQUEST`) ; vides
///   dans une sauvegarde plus ancienne.
/// - 25 : hauteur du départ et de l'arrivée des projectiles (`Projectile::h0`, `h1`, rendu seulement) ; au sol (0)
///   dans une sauvegarde plus ancienne.
/// - 26 : vers des dunes et vibrations du sable (`Nature::dunes`, à la fin ; voir ver.rs) ; aucun ver dans une
///   sauvegarde plus ancienne.
/// - 27 : invasions de tripodes (`Nature::invasion`, à la fin ; voir invasion.rs) ; aucune invasion dans une
///   sauvegarde plus ancienne.
/// - 28 : priorité des bâtiments consommateurs (`Building::prio`, ordre `O_SET_PRIORITY`) et demandes et
///   satisfactions par priorité des zones électriques (`Net`, voir priorite.rs) ; normale partout dans une
///   sauvegarde plus ancienne.
/// - 29 : postures de combat (`UnitCold::stance`, `post`, `hit_by`, `hit_tick` ; `Building::stance`, `hit_by`,
///   `hit_tick`, à la fin des structures) ; Feu à volonté, sans agresseur, dans une sauvegarde plus ancienne.
/// - 30 : outils de guérilla des Transhumants : mines à bord du chariot mineur et recharge des fumigènes
///   (`UnitCold::mines`, `smoke_at`, à la fin), nuages de fumigènes (`World::smokes`, à la fin du fichier ; voir
///   guerilla.rs) ; rien de tout cela dans une sauvegarde plus ancienne.
/// - 31 : invasions par paliers de progression (`Invasion::seen`, `ready`, à la fin ; voir invasion.rs) ; dans une
///   sauvegarde plus ancienne, aucun palier n'est payé et le premier examen a lieu à la date de l'ancien minuteur.
/// - 32 : bras réglés sur le surplus (`Building::surplus`, `keep`, ordre `O_SET_SURPLUS`) ; prise ordinaire pour
///   tous les bras d'une sauvegarde plus ancienne.
/// - 33 : unités à plusieurs canons : recharge des canons au-delà du deuxième (`UnitCold::reload`, à la fin), canon
///   et orientation du tireur des projectiles (`Projectile::gun`, `face`, rendu seulement) ; aucun canon en recharge
///   au-delà du deuxième dans une sauvegarde plus ancienne.
/// - 34 : lacs de lave (voir lave.rs) : le format ne change pas, la lave est recalculée d'après la carte ; une
///   sauvegarde plus ancienne se recharge sans lave (ses bâtiments et ses unités ont pu être posés là où elle serait).
/// - 35 : ponte de l'ichneumon de la Souche (`UnitCold::parasite`, `parasite_by`, à la fin ; voir essaim.rs) ; aucune
///   unité parasitée dans une sauvegarde plus ancienne.
/// - 37 : Souche : fusions en Chimère (`World::chimeras`, à la fin du fichier : rassemblements, cocons et traits des
///   Chimères ; voir chimere.rs) ; aucune dans une sauvegarde plus ancienne. (Pas de format 36.)
/// - 38 : invasions de tripodes coupées par le menu d'administration (`Invasion::off`, à la fin ; voir
///   invasion::set_enabled) ; actives dans une sauvegarde plus ancienne.
/// - 39 : arme à lancée (sulfateuse du colosse) : lancée de l'unité (`UnitCold::spin`, à la fin ; voir
///   combat::spin_cooldown) ; arrêtée dans une sauvegarde plus ancienne.
/// - 40 : régénération du robot de commandement hors combat : tick de son dernier coup reçu (`UnitCold::hurt_at`, à
///   la fin ; voir races::commander_regen) ; 0 dans une sauvegarde plus ancienne (il régénère dès la relecture).
/// - 41 : repli des hordes de la faune (`Raid::razed`, `killed`, `size` ; `Nature::truce`, à la fin ; voir repli.rs) ;
///   dans une sauvegarde plus ancienne, les hordes en route n'ont rien compté et aucun joueur n'est sous trêve.
/// - 42 : ancrage de l'Arche (`Ark::anchor`, `anchor_end`, `bx`, `by`, `shop`, `aboard`, `gen_at`, à la fin ; voir
///   ancrage.rs) ; dans une sauvegarde plus ancienne, les Arches sont en route, sans usine de base.
/// - 44 : Anciens : masse et énergie (objets 33 et 34 ; les tableaux d'objets ont deux cases de plus,
///   `data::items_in`, les stocks des sauvegardes plus anciennes sont élargis à la lecture, `widen_items`) et état des
///   Cités (`World::cites`, à la fin du fichier ; voir legataires.rs).
/// - 45 : vol de la Cité (`Cite::phase`, `timer`, à la fin ; voir legataires.rs) ; posée dans une sauvegarde plus
///   ancienne.
/// - 46 : Anciens : énergie et recherche de la Cité (`Cite::cursors`, `mode`, `fire_cut`, `prod_cut`, `got`, `dem`,
///   `bank`, à la fin ; voir legataires/energie.rs) ; l'Équilibre dans une sauvegarde plus ancienne.
/// - 47 : Anciens : drones (`Cite::drone_work`, `drone_hold` ; `UnitCold::rack`, à la fin ; voir
///   legataires/munitions.rs) ; aucun drone en fabrication ni à bord dans une sauvegarde plus ancienne.
/// - 48 : Anciens : vaisseau amiral retenu par la Cité (`Cite::amiral`, à la fin ; voir legataires/flotte.rs) ; relu
///   à la première seconde dans une sauvegarde plus ancienne.
/// - 49 : Anciens : dalles vides et bâtiments de dalle (`Cite::slots`, `job_slot`, `job_kind`, `job_work`, à la fin ;
///   voir legataires/batiments.rs) ; dans une sauvegarde plus ancienne, chaque dalle reçoit le bâtiment que sa place
///   lui donnait (`batiments::upgrade`).
/// - 50 : Transhumants : fabrication de l'Arche déployée (`Ark::craft`, à la fin ; voir ancrage::craft) ; aucune
///   dans une sauvegarde plus ancienne.
/// - 51 : Anciens : mode des unités (`UnitCold::flip`, à la fin ; voir legataires/modes.rs) ; toutes dans le mode de
///   leur type dans une sauvegarde plus ancienne.
/// - 52 : Anciens : artefacts posés sur la carte et communs à tous les joueurs (`Artefact::b`, référence du bâtiment ;
///   `UnitCold::auto`, exploration automatique, à la fin ; voir legataires/artefacts.rs). Dans une sauvegarde plus
///   ancienne, les artefacts propres à chaque joueur sont oubliés et ceux de la carte posés ; les `relics` premiers
///   comptent comme étudiés.
/// - 53 : Anciens : bâtiments de dalle attaquables (`Cite::slab_units`, à la fin ; voir legataires/batiments.rs) ;
///   dans une sauvegarde plus ancienne, ils sont posés au premier tick.
/// - 54 : Anciens : relais des collecteurs (`Cite::relays`, à la fin ; legataires/relai.rs), paiement au fil des
///   chantiers (ce qu'un chantier en cours avait payé d'avance revient au compte : `legataires::debit::upgrade`).
/// - 55 : Anciens : points de vie des drones en vol (`Projectile::hp`, à la fin ; voir legataires/munitions.rs) ; un
///   drone en vol d'une sauvegarde plus ancienne n'en a pas et disparaît à son premier contact, comme avant.
/// - 56 : tapis à l'arrêt où les drones des Industriels se servent (`Line::stuck`, à la fin ; voir drones/tapis.rs) ;
///   0 dans une sauvegarde plus ancienne : une file bouchée y redevient « à l'arrêt » 3 s après le chargement.
/// - 57 : Anciens : fabrication des drones en pause et usage du stock (`Cite::drone_pause`, `drone_use`, à la fin ;
///   voir legataires/munitions.rs) ; production en marche et stock partagé dans une sauvegarde plus ancienne.
/// - 58 : Anciens : plusieurs chantiers de dalle à la fois (`Cite::jobs`) et avant-postes (`Cite::outposts`), à la
///   fin ; le chantier unique d'une sauvegarde plus ancienne devient le premier de la liste (`batiments::upgrade_jobs`).
/// - 59 : Anciens : dernier tick où le transfert d'un collecteur est passé (`UnitCold::sent`, à la fin ; rendu
///   seulement, voir legataires/collecte.rs, `flow`) ; 0 dans une sauvegarde plus ancienne : le trait réapparaît au
///   premier tick où le transfert passe.
/// - 60 : Anciens : chaque vaisseau retient ses drones (`UnitCold::rack_hold`, à la fin) ; dans une sauvegarde plus
///   ancienne, ceux d'une Cité qui les retenait les retiennent (`munitions::upgrade_holds`). Les avant-postes n'ont plus
///   de compte à eux : ce qu'ils avaient revient au joueur (`avant_postes::merge_accounts`).
/// - 61 : décombres des bâtiments détruits au combat (`World::debris`, à la fin) et tick du dernier coup reçu par un
///   bâtiment (`Building::hurt_at`, à la fin) ; dalle de la Cité perdue (`Cite::slab_debris`, à la fin) ; aucun décombre ni
///   verrou de réparation dans une sauvegarde plus ancienne.
/// - 62 : place des drones de fret à leur héliport (`Carrier::slot`, à la fin ; voir fret.rs) ; dans une sauvegarde
///   plus ancienne, les drones de chaque héliport reçoivent les places dans l'ordre de la liste (`fret::upgrade_slots`).
/// - 63 : Anciens : réglage des brûleurs de masse (`Cite::burn_cut`, à la fin ; voir legataires/energie.rs, `burn`) ;
///   0 dans une sauvegarde plus ancienne : 100 %.
/// - 64 : Anciens : curseur de conversion, brûleurs et synthétiseurs de masse (`Cite::conv`, à la fin) ; le réglage des
///   brûleurs du format 63 y devient le côté brûlage, une sauvegarde plus ancienne a le curseur au milieu
///   (`energie::upgrade_conv`).
/// - 65 : mission de campagne (`World::campaign`, à la fin ; voir campagne.rs) ; aucune dans une sauvegarde plus ancienne.
/// - 66 : Transhumants : réglages du module replié (`UnitCold::pack_set`, à la fin ; voir transhumants::pack_settings) ;
///   aucun dans une sauvegarde plus ancienne : le module se redéploie avec ses réglages par défaut, comme avant.
/// - 67 : Anciens : hangars du vaisseau amiral (`UnitCold::hangar`, à la fin ; voir legataires/porteur.rs) et cibles des
///   sortes d'armes au-delà de la deuxième (`UnitCold::aims`, à la fin ; voir combat::kind_target) ; dans une sauvegarde plus
///   ancienne, ses hangars sont vides et sur « Automatique ».
/// - 68 : Anciens : drones fabriqués à bord du vaisseau amiral (`UnitCold::rack_work`, `rack_pause`, à la fin ; voir
///   legataires/munitions.rs, `make`) ; dans une sauvegarde plus ancienne, la fabrication est en marche et part de zéro.
/// - 69 : Transhumants : atelier embarqué de l'Arche en pause (`Ark::paused`, à la fin ; voir
///   ameliorations::workshop_pause) ; en marche dans une sauvegarde plus ancienne.
/// - 70 : Anciens : composants du vaisseau amiral (`UnitCold::parts`, `parts_down`, `marks`, à la fin ; voir
///   legataires/composants.rs) et composant où va un tir (`Projectile::part`, à la fin) ; dans une sauvegarde plus ancienne, ils
///   sont tous intacts et personne n'en désigne.
pub const VERSION: u32 = 70;

pub fn snapshot(w: &World) -> Vec<u8> {
    write(w, VERSION, &[])
}

/// Écrit l'état au format `version` (VERSION en jeu ; plus ancien pour tester la lecture des anciennes
/// sauvegardes, avec le stock commun des équipes des versions < 4).
pub fn write(w: &World, version: u32, team_stock: &[[i32; crate::data::NUM_ITEMS]]) -> Vec<u8> {
    let mut o = W::new();
    o.version = version;
    write_into(w, team_stock, &mut o);
    o.buf
}

/// Parties d'un instantané au format courant : chemin de chaque champ (« players[1].purse », « units.cold[12].orders »),
/// octet de début et de fin (voir `ser::Marks`). Diagnostic d'une désynchronisation : deux états se comparent partie par
/// partie (`diff`, `tools/desync.mjs`).
pub fn sections(w: &World) -> Vec<(String, u32, u32)> {
    let mut o = W::new();
    o.marks = Some(Box::default());
    write_into(w, &[], &mut o);
    o.marks.map(|m| m.out).unwrap_or_default()
}

/// Parties sauvegardées qui diffèrent entre deux états : les plus fines seulement (une partie dont un morceau diffère
/// n'est pas répétée), dans l'ordre de l'instantané.
pub fn diff(a: &World, b: &World) -> Vec<String> {
    let (sa, sb) = (snapshot(a), snapshot(b));
    diff_bytes(&sa, &sections(a), &sb, &sections(b))
}

/// Comme `diff`, à partir des instantanés et de leurs parties.
pub fn diff_bytes(sa: &[u8], ma: &[(String, u32, u32)], sb: &[u8], mb: &[(String, u32, u32)]) -> Vec<String> {
    let index: std::collections::BTreeMap<&str, (u32, u32)> = mb.iter().map(|(l, s, e)| (l.as_str(), (*s, *e))).collect();
    let differs = |l: &str, s: u32, e: u32| match index.get(l) {
        Some(&(s2, e2)) => sa[s as usize..e as usize] != sb[s2 as usize..e2 as usize],
        None => true,
    };
    // les parties sont relevées à leur fin : les morceaux d'une partie précèdent la partie
    let mut out: Vec<String> = Vec::new();
    for (l, s, e) in ma {
        if !differs(l, *s, *e) {
            continue;
        }
        let covered = out.iter().any(|o| o.len() > l.len() && o.starts_with(l.as_str()) && matches!(o.as_bytes()[l.len()], b'.' | b'['));
        if !covered {
            out.push(l.clone());
        }
    }
    // parties présentes seulement dans `b` (liste plus longue)
    let mine: std::collections::BTreeMap<&str, ()> = ma.iter().map(|(l, _, _)| (l.as_str(), ())).collect();
    for (l, _, _) in mb {
        if !mine.contains_key(l.as_str()) && !out.iter().any(|o| l.starts_with(o.as_str())) {
            out.push(l.clone());
        }
    }
    out
}

/// Écrit l'état au format `o.version`, en nommant chaque partie pour le relevé (`sections`).
fn write_into(w: &World, team_stock: &[[i32; crate::data::NUM_ITEMS]], o: &mut W) {
    let version = o.version;
    MAGIC.ser(o);
    version.ser(o);
    part(o, "params", &w.params);
    part(o, "tick", &w.tick);
    part(o, "rng", &w.rng.state);
    part(o, "players", &w.players);
    part(o, "units", &w.units);
    part(o, "buildings", &w.buildings);
    part(o, "bfree", &w.bfree);
    part(o, "active", &w.active);
    part(o, "belts", &w.belts);
    part(o, "projectiles", &w.projectiles);
    part(o, "wrecks", &w.wrecks);
    part(o, "wfree", &w.wfree);
    part(o, "nets", &w.nets);
    part(o, "power_dirty", &w.power_dirty);
    part(o, "infinite_grid", &w.infinite_grid);
    part(o, "winner", &w.winner);
    part(o, "vis", &w.vis);
    if version < 4 {
        let mut ts = team_stock.to_vec();
        ts.resize(8, [0; crate::data::NUM_ITEMS]);
        ts.ser(o);
    }
    part(o, "carriers", &w.carriers);
    part(o, "ghosts", &w.ghosts);
    part(o, "nature", &w.nature);
    if version >= 3 {
        part(o, "wear", &w.wear);
    }
    if version >= 7 {
        part(o, "acid", &w.acid);
    }
    if version >= 8 {
        part(o, "arks", &w.arks);
    }
    if version >= 9 {
        o.enter("soil");
        crate::soil::write(&w.soil, o);
        o.leave();
    }
    if version >= 14 {
        part(o, "drawn", &w.drawn);
    }
    if version >= 16 {
        part(o, "hulks", &w.hulks);
        part(o, "hulk_seq", &w.hulk_seq);
    }
    if version >= 18 {
        o.enter("terra");
        crate::soil::write(&w.terra, o);
        o.leave();
    }
    if version >= 23 {
        part(o, "wells", &w.wells);
    }
    if version >= 30 {
        part(o, "smokes", &w.smokes);
    }
    if version >= 37 {
        part(o, "chimeras", &w.chimeras);
    }
    if version >= 44 {
        part(o, "cites", &w.cites);
    }
    if version >= 61 {
        part(o, "debris", &w.debris);
    }
    if version >= 65 {
        part(o, "campaign", &w.campaign);
    }
}

fn part<T: Ser>(o: &mut W, name: &'static str, v: &T) {
    o.enter(name);
    v.ser(o);
    o.leave();
}

pub fn restore(bytes: &[u8]) -> Option<World> {
    let mut r = R::new(bytes);
    match u32::de(&mut r) {
        // « SUPR » sans numéro : la version 1 (jusqu'au 21 novembre 2026), ou la disposition de la
        // version 2 écrite avant l'en-tête versionné ; on garde celle qui lit exactement tout le fichier
        MAGIC_V1 => {
            let start = r.pos;
            for v in [2, 1] {
                let mut r = R::new(bytes);
                r.pos = start;
                r.version = v;
                if let Some((w, team_stock)) = read_world(&mut r) {
                    if r.pos == bytes.len() {
                        let mut w = rebuild(w);
                        convert_reserve(&mut w, &team_stock);
                        return Some(w);
                    }
                }
            }
            None
        }
        MAGIC => {
            r.version = u32::de(&mut r);
            if r.version == 0 || r.version > VERSION {
                return None;
            }
            let (mut w, team_stock) = read_world(&mut r)?;
            // l'Arche déployée a changé de taille (format 43) : l'ancien groupe de l'Arche est retiré avant le calcul
            // de l'occupation, ses Arches repartent en route
            if r.version < 43 {
                crate::ancrage::drop_old_docks(&mut w);
            }
            let mut w = rebuild(w);
            if r.version < 4 {
                convert_reserve(&mut w, &team_stock);
            }
            if r.version < 11 {
                crate::ameliorations::convert_slots(&mut w);
            }
            if r.version <= 13 {
                crate::ameliorations::convert_gen_poles(&mut w);
            }
            if r.version < 49 {
                crate::legataires::batiments::upgrade(&mut w);
            }
            if r.version < 54 {
                crate::legataires::debit::upgrade(&mut w);
            }
            if r.version < 58 {
                crate::legataires::batiments::upgrade_jobs(&mut w);
            }
            if r.version < 60 {
                crate::legataires::avant_postes::merge_accounts(&mut w);
                crate::legataires::munitions::upgrade_holds(&mut w);
            }
            if r.version < 62 {
                crate::fret::upgrade_slots(&mut w);
            }
            if r.version < 64 {
                crate::legataires::energie::upgrade_conv(&mut w, r.version);
            }
            Some(w)
        }
        _ => None,
    }
}

/// Lit l'état sauvegardé (sans les données dérivées) au format `r.version`, et le stock commun des
/// équipes des versions < 4 (vide ensuite).
fn read_world(r: &mut R) -> Option<(World, Vec<[i32; crate::data::NUM_ITEMS]>)> {
    let params: Vec<i32> = Ser::de(r);
    if params.len() < 4 {
        return None;
    }
    let mut w = World::new(&params);
    // lacs de lave : depuis le format 34 (une partie plus ancienne a été jouée sans eux ; `rebuild` refait la passabilité)
    if r.version < 34 {
        w.map.lava.clear();
    }
    w.tick = Ser::de(r);
    w.rng = Rng { state: Ser::de(r) };
    w.players = Ser::de(r);
    w.units = Ser::de(r);
    w.buildings = Ser::de(r);
    w.bfree = Ser::de(r);
    w.active = Ser::de(r);
    w.belts = <Belts as Ser>::de(r);
    w.projectiles = Ser::de(r);
    w.wrecks = Ser::de(r);
    w.wfree = Ser::de(r);
    w.nets = Ser::de(r);
    w.power_dirty = Ser::de(r);
    w.infinite_grid = Ser::de(r);
    w.winner = Ser::de(r);
    w.vis = Ser::de(r);
    let team_stock = if r.version < 4 { Ser::de(r) } else { Vec::new() };
    w.carriers = Ser::de(r);
    w.ghosts = Ser::de(r);
    w.nature = Ser::de(r);
    if r.version >= 3 {
        w.wear = Ser::de(r);
    }
    if r.version >= 7 {
        w.acid = Ser::de(r);
    }
    // sauvegarde d'avant l'ajout de recherches : leur avancement part de zéro
    for p in w.players.iter_mut() {
        p.tech_progress.resize(crate::data::TECHS.len().max(p.tech_progress.len()), 0);
    }
    // l'état des Arches manquant (sauvegarde plus ancienne) est créé par `rebuild`
    w.arks = if r.version >= 8 { Ser::de(r) } else { Vec::new() };
    if r.version >= 9 {
        w.soil = crate::soil::read(r, (w.map.w * w.map.h) as usize);
        w.soil_n = w.soil.iter().filter(|&&o| o != 0).count() as u32;
    }
    if r.version >= 14 {
        w.drawn = Ser::de(r);
    }
    if r.version >= 16 {
        w.hulks = Ser::de(r);
        w.hulk_seq = Ser::de(r);
    }
    if r.version >= 18 {
        w.terra = crate::soil::read(r, (w.map.w * w.map.h) as usize);
        w.terra_n = w.terra.iter().filter(|&&o| o != 0).count() as u32;
        if w.terra_n == 0 {
            w.terra.clear();
        }
    }
    if r.version < 44 {
        widen_items(&mut w, crate::data::items_in(r.version));
    }
    if r.version < 22 {
        keep_arm_ends(&mut w);
    }
    if r.version >= 23 {
        w.wells = Ser::de(r);
    } else {
        crate::puits::link_extractors(&mut w);
    }
    if r.version >= 30 {
        w.smokes = Ser::de(r);
    }
    if r.version >= 37 {
        w.chimeras = Ser::de(r);
    }
    if r.version >= 44 {
        w.cites = Ser::de(r);
        if r.version < 52 {
            for c in w.cites.iter_mut() {
                c.placed = false;
                c.arts.clear();
            }
        }
    }
    if r.version >= 61 {
        w.debris = Ser::de(r);
    }
    if r.version >= 65 {
        w.campaign = Ser::de(r);
    }
    Some((w, team_stock))
}

/// Sauvegarde d'avant la version 22 : un bras tourné d'un quart ou de trois quarts de tour déposait devant lui et
/// prenait sur le côté (prise `dir + turn`, dépose `dir`) ; il prend désormais derrière lui et dépose sur le côté
/// (prise `dir + 2`, dépose `dir + 2 - turn`, voir `buildings::arm_ends`). Sa direction est tournée de `turn + 2`
/// quarts de tour : il garde sa case de prise et sa case de dépose.
fn keep_arm_ends(w: &mut World) {
    for b in w.buildings.iter_mut() {
        if b.alive && b.def().class == crate::data::BClass::Inserter && matches!(b.turn, 1 | 3) {
            b.dir = (b.dir + b.turn + 2) & 3;
        }
    }
}

/// Sauvegarde d'avant l'eau ou d'avant le minerai métallique : les stocks par objet tenus en listes (dépôts, usines,
/// soutes ; gares et héliports : à envoyer puis reçus) avaient `old` cases ; ils sont élargis, les objets ajoutés à zéro.
fn widen_items(w: &mut World, old: usize) {
    use crate::data::NUM_ITEMS;
    let widen = |v: &mut Vec<u16>| {
        if v.len() == 2 * old {
            let recv = v.split_off(old);
            v.resize(NUM_ITEMS, 0);
            v.extend_from_slice(&recv);
            v.resize(2 * NUM_ITEMS, 0);
        } else if v.len() == old {
            v.resize(NUM_ITEMS, 0);
        }
    };
    for b in w.buildings.iter_mut() {
        widen(&mut b.stash);
    }
    for c in w.units.cold.iter_mut() {
        widen(&mut c.hold);
    }
}

/// Sauvegarde de version < 4 : la réserve de chaque joueur (sauf les monnaies de race, ADN et relevés,
/// qui restent dans sa bourse) devient un dépôt rempli, posé au plus près de son générateur principal (ou
/// de son point de départ) ; le stock commun d'une équipe va dans son premier entrepôt d'équipe, sinon
/// dans le dépôt converti de son premier joueur (perdu s'il n'y en a aucun).
fn convert_reserve(w: &mut World, team_stock: &[[i32; crate::data::NUM_ITEMS]]) {
    use crate::data::*;
    let mut converted: Vec<Option<usize>> = vec![None; w.players.len()];
    for p in 0..w.map.starts.len().min(w.players.len()) {
        let mut items = [0i32; NUM_ITEMS];
        for (it, n) in w.players[p].purse.iter_mut().enumerate() {
            if !crate::races::is_currency(it as u8) {
                items[it] = std::mem::take(n);
            }
        }
        w.players[p].old_stock_cap = 0;
        if !w.players[p].alive || !items.iter().any(|&n| n > 0) {
            continue;
        }
        match w.players[p].race {
            // Transhumants : dans leur soute (déployée, sinon à bord de son chenillard, sinon de l'Arche)
            RACE_TRANSH => {
                let soute = w.stores.iter().map(|&b| b as usize).find(|&b| w.buildings[b].owner as usize == p && w.buildings[b].def().class == BClass::Depot);
                if let Some(b) = soute {
                    for (it, &n) in items.iter().enumerate() {
                        crate::drones::put(&mut w.buildings[b].stash, it as u8, n.clamp(0, u16::MAX as i32) as u16);
                    }
                    converted[p] = Some(b);
                } else {
                    let unit = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.owner[s] as usize == p && w.units.kind[s] == U_CH_HOLD);
                    let unit = unit.or_else(|| w.unit(w.players[p].commander));
                    if let Some(s) = unit {
                        for (it, &n) in items.iter().enumerate() {
                            crate::drones::put(&mut w.units.cold[s].hold, it as u8, n.clamp(0, u16::MAX as i32) as u16);
                        }
                    }
                }
            }
            // la Souche n'a pas de réserve d'objets (sève et sels sont dans ses réseaux)
            RACE_SOUCHE => {}
            _ => converted[p] = crate::drones::place_filled_depot(w, p as u8, &items),
        }
    }
    for (t, items) in team_stock.iter().enumerate() {
        if !items.iter().any(|&n| n > 0) {
            continue;
        }
        let wh = w.stores.iter().map(|&b| b as usize).find(|&b| w.buildings[b].def().class == BClass::Warehouse && w.team_of(w.buildings[b].owner) as usize == t);
        let dest = wh.or_else(|| (0..w.players.len()).filter(|&p| w.players[p].team as usize == t).find_map(|p| converted[p]));
        if let Some(b) = dest {
            for (it, &n) in items.iter().enumerate() {
                crate::drones::put(&mut w.buildings[b].stash, it as u8, n.clamp(0, u16::MAX as i32) as u16);
            }
        }
    }
}

/// Reconstruit les données dérivées d'un état lu : occupation, passabilité, grilles, navigation.
fn rebuild(mut w: World) -> World {
    w.events.clear();
    // reconstruire l'occupation, la passabilité, la grille des bâtiments
    for i in 0..w.map.occ.len() {
        w.map.occ[i] = 0;
    }
    for v in w.map.occ_up.iter_mut() {
        *v = 0;
    }
    for y in 0..w.map.h {
        for x in 0..w.map.w {
            w.map.update_pass(x, y);
        }
    }
    w.grid = crate::grid::Grids::new(w.map.w, w.map.h);
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive {
            continue;
        }
        let (bw, bh) = dims(bb.kind, bb.dir);
        let passable = bb.def().passable;
        let (x, y) = (bb.x, bb.y);
        let cls = bb.def().class;
        if bb.floor > 0 {
            // tapis surélevé : seule l'occupation de son niveau
            let (i, f) = (w.map.idx(x, y), bb.floor);
            w.map.set_occ_floor(i, f, b as u32 + 1);
            continue;
        }
        for ty in y..y + bh {
            for tx in x..x + bw {
                let i = w.map.idx(tx, ty);
                w.map.occ[i] = b as u32 + 1;
                if !passable {
                    w.map.update_pass_with(tx, ty, true);
                }
            }
        }
        if !matches!(cls, crate::data::BClass::Belt | crate::data::BClass::Inserter) {
            let team = w.team_of(w.buildings[b].owner);
            w.grid.add_building(b as u32, x, y, bw, bh, team);
        }
    }
    w.nav = Nav::new(&w.map);
    crate::flow::rebuild_gates(&mut w);
    crate::flow::rebuild_goal_refs(&mut w);
    crate::drones::rebuild_stores(&mut w);
    crate::ameliorations::rebuild_arks(&mut w);
    crate::legataires::rebuild(&mut w);
    // réseaux de transfert : à jour à la fin de chaque tick, refaits ici tels quels (sans le réveil d'un recalcul)
    crate::transfert::rebuild_loaded(&mut w);
    w
}
