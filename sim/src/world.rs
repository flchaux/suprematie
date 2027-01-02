//! État de la partie et boucle de simulation.

use crate::belts::Belts;
use crate::data::*;
use crate::fixed::{dist2, Trig, TILE};
use crate::flow::Nav;
use crate::map::Map;
use crate::rng::Rng;
use crate::ser::{Hasher, Ser};

pub const BUILD_FULL: u32 = 1 << 16;
pub const SLOT_BITS: u32 = 20;
pub const SLOT_MASK: u32 = (1 << SLOT_BITS) - 1;
pub const REF_BUILDING: u32 = 1 << 30;
pub const REF_WRECK: u32 = 1 << 29;
pub const REF_MASK: u32 = (1 << 29) - 1;
pub const NONE: u32 = u32::MAX;
pub const MAX_PLAYERS: usize = 8;
pub const UNIT_CAP: u32 = 1000;

#[inline]
pub fn slot_of(id: u32) -> usize {
    (id & SLOT_MASK) as usize
}

// ---------- Joueurs ----------
#[derive(Clone)]
pub struct Player {
    pub team: u8,
    pub alive: bool,
    pub is_bot: bool,
    pub res_mult: i32,
    pub build_mult: i32,
    /// bourse du joueur : seulement les monnaies de race, qui ne sont pas des objets physiques (ADN de la
    /// Souche, relevés des Transhumants). Dans les sauvegardes de version < 4, c'était la réserve commune :
    /// le reste y est converti en dépôt au chargement (save::convert_reserve).
    pub purse: [i32; NUM_ITEMS],
    /// recherches acquises (un bit par indice de TECHS ; voir `Techs`)
    pub researched: Techs,
    pub research: u8,
    /** recherches en attente, lancées dans l'ordre quand la recherche en cours se termine */
    pub research_queue: Vec<u8>,
    pub tech_progress: Vec<u16>,
    pub commander: u32,
    pub produced: [u32; NUM_ITEMS],
    pub consumed: [u32; NUM_ITEMS],
    pub unit_count: u32,
    pub power_prod: i32,
    pub power_use: i32,
    pub kills: u32,
    pub losses: u32,
    /// ancien plafond de la réserve (sauvegardes de version < 4), sans usage
    pub old_stock_cap: i32,
    /// fragments d'énergie en réserve (gagnés en détruisant des nids ; ils permettent le surcadençage)
    pub shards: u32,
    /// EPPZ en réserve (capturés dans les ruines des Anciens, posés dans un socle)
    pub eppz: u32,
    /// race (voir data::RACES)
    pub race: u8,
    /// Souche : dégâts subis par ses organismes, par famille d'armes, et familles auxquelles l'espèce est
    /// devenue résistante (un bit par famille ; voir essaim.rs, « Caractères acquis »)
    pub scars: [u32; crate::essaim::FAMILIES],
    pub adapt: u8,
    /// Transhumants : gabarits d'équipement, par type d'unité croissant (voir gabarits.rs)
    pub kits: Vec<crate::gabarits::Kit>,
    /// Souche : entretien en eau de ses organismes (besoin, apport, manque ; voir eau.rs)
    pub thirst: crate::eau::Thirst,
}
/// Nombre de mots de 64 bits d'un ensemble de recherches : 256 recherches, autant que d'indices sur un octet
/// (`Player::research`, files, ordres).
pub const TECH_WORDS: usize = 4;
/// Nombre de recherches possibles (taille de TECHS au plus).
pub const MAX_TECHS: usize = TECH_WORDS * 64;

/// Ensemble de recherches : un bit par indice de TECHS, mot `t / 64`, bit `t % 64`. Jusqu'au format 19, les
/// sauvegardes n'en avaient que deux mots (`researched`, puis `researched2` depuis le format 3) : voir
/// `Ser for Player`.
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct Techs(pub [u64; TECH_WORDS]);

impl Techs {
    /// Aucune recherche.
    pub const NONE: Techs = Techs([0; TECH_WORDS]);
    /// Recherches de départ : la recherche 0 seule (toujours acquise).
    pub const BASE: Techs = {
        let mut a = [0; TECH_WORDS];
        a[0] = 1;
        Techs(a)
    };

    #[inline]
    pub fn has(&self, t: u8) -> bool {
        self.0[t as usize / 64] & (1u64 << (t % 64)) != 0
    }
    #[inline]
    pub fn set(&mut self, t: u8) {
        self.0[t as usize / 64] |= 1u64 << (t % 64);
    }
    #[inline]
    pub fn clear(&mut self, t: u8) {
        self.0[t as usize / 64] &= !(1u64 << (t % 64));
    }
}

impl std::ops::Index<usize> for Techs {
    type Output = u64;
    #[inline]
    fn index(&self, i: usize) -> &u64 {
        &self.0[i]
    }
}
impl std::ops::IndexMut<usize> for Techs {
    #[inline]
    fn index_mut(&mut self, i: usize) -> &mut u64 {
        &mut self.0[i]
    }
}

/// Sérialisation du joueur. Les recherches gardent leurs places d'avant le format 20 : le mot 0 à la place de
/// l'ancien `researched`, le mot 1 à celle de `researched2` (depuis le format 3) ; les mots suivants sont ajoutés
/// à la fin (« since 20 »), précédés de leur nombre : agrandir `TECH_WORDS` ne changera pas le format.
impl Ser for Player {
    fn ser(&self, w: &mut crate::ser::W) {
        let v = w.version;
        // chaque champ, nommé pour le relevé des parties d'un instantané (save::sections)
        macro_rules! f {
            ($name:literal, $e:expr) => {{
                w.enter($name);
                $e.ser(w);
                w.leave();
            }};
        }
        f!("team", self.team);
        f!("alive", self.alive);
        f!("is_bot", self.is_bot);
        f!("res_mult", self.res_mult);
        f!("build_mult", self.build_mult);
        f!("purse", self.purse);
        f!("researched0", self.researched[0]);
        f!("research", self.research);
        f!("research_queue", self.research_queue);
        f!("tech_progress", self.tech_progress);
        f!("commander", self.commander);
        f!("produced", self.produced);
        f!("consumed", self.consumed);
        f!("unit_count", self.unit_count);
        f!("power_prod", self.power_prod);
        f!("power_use", self.power_use);
        f!("kills", self.kills);
        f!("losses", self.losses);
        f!("old_stock_cap", self.old_stock_cap);
        if v >= 2 {
            f!("shards", self.shards);
            f!("eppz", self.eppz);
        }
        if v >= 3 {
            f!("race", self.race);
            f!("researched1", self.researched[1]);
        }
        if v >= 7 {
            f!("scars", self.scars);
            f!("adapt", self.adapt);
        }
        if v >= 11 {
            f!("kits", self.kits);
        }
        if v >= 17 {
            f!("thirst", self.thirst);
        }
        if v >= 20 {
            f!("researched_more", self.researched.0[2..].to_vec());
        }
    }
    fn de(r: &mut crate::ser::R) -> Self {
        let v = r.version;
        let mut p = Player {
            team: Ser::de(r),
            alive: Ser::de(r),
            is_bot: Ser::de(r),
            res_mult: Ser::de(r),
            build_mult: Ser::de(r),
            purse: Ser::de(r),
            researched: Techs::NONE,
            research: 0,
            research_queue: Vec::new(),
            tech_progress: Vec::new(),
            commander: 0,
            produced: [0; NUM_ITEMS],
            consumed: [0; NUM_ITEMS],
            unit_count: 0,
            power_prod: 0,
            power_use: 0,
            kills: 0,
            losses: 0,
            old_stock_cap: 0,
            shards: 0,
            eppz: 0,
            race: 0,
            scars: Default::default(),
            adapt: 0,
            kits: Vec::new(),
            thirst: Default::default(),
        };
        p.researched[0] = Ser::de(r);
        p.research = Ser::de(r);
        p.research_queue = Ser::de(r);
        p.tech_progress = Ser::de(r);
        p.commander = Ser::de(r);
        p.produced = Ser::de(r);
        p.consumed = Ser::de(r);
        p.unit_count = Ser::de(r);
        p.power_prod = Ser::de(r);
        p.power_use = Ser::de(r);
        p.kills = Ser::de(r);
        p.losses = Ser::de(r);
        p.old_stock_cap = Ser::de(r);
        if v >= 2 {
            p.shards = Ser::de(r);
            p.eppz = Ser::de(r);
        }
        if v >= 3 {
            p.race = Ser::de(r);
            p.researched[1] = Ser::de(r);
        }
        if v >= 7 {
            p.scars = Ser::de(r);
            p.adapt = Ser::de(r);
        }
        if v >= 11 {
            p.kits = Ser::de(r);
        }
        if v >= 17 {
            p.thirst = Ser::de(r);
        }
        if v >= 20 {
            let more: Vec<u64> = Ser::de(r);
            for (k, x) in more.into_iter().enumerate().take(TECH_WORDS - 2) {
                p.researched[2 + k] = x;
            }
        }
        p
    }
}

impl Player {
    /// Lance la première recherche de la file dont les prérequis sont acquis (les entrées déjà
    /// acquises sont retirées) ; ne fait rien si une recherche est en cours.
    pub fn start_queued(&mut self) {
        let done = self.researched;
        let has = |t: u8| t == 0 || done.has(t);
        let mut q = std::mem::take(&mut self.research_queue);
        q.retain(|&t| !has(t));
        if self.research == 0 {
            if let Some(k) = q.iter().position(|&t| crate::races::prereq_ok(t, has)) {
                self.research = q.remove(k);
            }
        }
        self.research_queue = q;
    }

    #[inline]
    pub fn has_tech(&self, t: u8) -> bool {
        t == 0 || self.researched.has(t)
    }

    /// Marque la recherche `t` comme acquise (et la recherche des Industriels qu'elle donne aussi).
    pub fn set_tech(&mut self, t: u8) {
        self.researched.set(t);
        let also = TECHS.get(t as usize).map_or(0, |d| d.also);
        if also != 0 && also != t {
            self.set_tech(also);
        }
    }
}

// ---------- Ordres des unités ----------
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Order {
    /// déplacement vers (x, y) ; (gx, gy) : but du groupe (champ de flux partagé). `pace` : allure d'un
    /// déplacement en formation, en seizièmes de sous-unité par tick (0 : pas de formation, pleine vitesse ;
    /// voir formation::paces). `wait` : ticks d'attente encore permis à sa place pour le reste du
    /// groupe (voir formation::hold)
    Move { x: i32, y: i32, gx: i32, gy: i32, attack: bool, pace: u16, wait: u16 },
    Patrol { x: i32, y: i32, ox: i32, oy: i32 },
    Attack { target: u32 },
    AttackGround { x: i32, y: i32 },
    Build { kind: u16, x: i32, y: i32, dir: u8, bid: u32 },
    Assist { target: u32 },
    Reclaim { target: u32 },
    Load { target: u32 },
    Unload { x: i32, y: i32 },
    Teleport { x: i32, y: i32 },
    Jump { beacon: u32 },
    Enter { target: u32 },
    /// se tourner vers l'angle `a` (16 bits) : fin d'un déplacement en formation orientée
    Face { a: i32 },
    /// commandant : se poster près d'un de nos tapis et en retirer les objets qui passent sur cette
    /// case, mis dans sa soute (ses drones les rapportent à un dépôt)
    Collect { target: u32 },
    /// commandant : récolter le gisement de la case (x, y) (cases) et fondre le minerai dans sa
    /// fonderie intégrée ; le produit fondu va dans sa soute (voir units::HARVEST_*)
    Harvest { x: i32, y: i32 },
    /// chenillard des Transhumants : rouler jusqu'au point (x, y) (sous-unités) et s'y déployer (clic droit
    /// d'un chenillard foreuse sur un gisement ; voir transhumants::deploy_at)
    /// `dir` : sens du module choisi par le joueur + 1 (0 : sens automatique)
    DeployAt { x: i32, y: i32, dir: u8 },
    /// commandant ou ingénieur : se poster près d'un de nos extracteurs ou fabricants et ramasser ce qui
    /// attend dans sa sortie, mis dans sa soute (voir units::PICKUP_RANGE)
    Pickup { target: u32 },
    /// commandant ou ingénieur : porter l'objet `item` de sa soute (0 : tout ce qu'elle contient) au dépôt
    /// le plus proche qui a de la place (voir drones::deliver_target)
    Deliver { item: u8 },
    /// Reine de la Souche : apprivoiser un nid de mordeurs sauvage (référence du nid ; voir souche::tame)
    Tame { target: u32 },
    /// organisme de la Souche : se sacrifier dans une graine-mère en croissance (voir souche::sacrifice)
    Sacrifice { target: u32 },
    /// chariot de convoi des Transhumants : navette entre sa soute et le module `site` ; `feed` : de la soute
    /// vers le fabricant (ingrédients de sa recette), sinon du module vers la soute (ce qui sort)
    Haul { site: u32, feed: bool },
    /// transport volant : navette sans fin entre A (embarquement des unités de combat qui y attendent) et B
    /// (débarquement ; voir units::ferry_step)
    Ferry { ax: i32, ay: i32, bx: i32, by: i32 },
    /// chenillard des Transhumants : rejoindre la queue du convoi de l'Arche `ark` et s'y atteler ; attelé, il
    /// garde cet ordre (voir convoi.rs, « Chenillards attelés »)
    Tow { ark: u32 },
    /// chariot de convoi des Transhumants : collecte, tournée des bâtiments de production de son joueur autour de son
    /// foyer (soute ou Arche) dont il rapporte la sortie ; bâtiment visé dans `UnitCold::work` (voir
    /// chariots::gather_step)
    Gather,
    /// chariot mineur des Transhumants : rouler le long du tracé A → B (sous-unités) et lâcher une mine à charge
    /// creuse tous les `guerilla::DROP_GAP` cases ; `k` : rang de la prochaine mine sur le tracé (voir
    /// guerilla::lay_step)
    LayMines { ax: i32, ay: i32, bx: i32, by: i32, k: u16 },
    /// pisteur des Transhumants : rouler jusqu'à la case (x, y) et y planter une balise sismique (voir
    /// guerilla::plant_step)
    PlantBeacon { x: i32, y: i32 },
    /// Anciens : un collecteur pose un relai, coin (x, y) en cases (legataires/relai.rs).
    PlaceRelay { x: i32, y: i32 },
    /// Anciens : un collecteur pose une tourelle de garde, coin (x, y) en cases (legataires/garde.rs).
    PlaceGuard { x: i32, y: i32 },
    /// Anciens : le vaisseau de colonisation fonde un avant-poste, coin (x, y) en cases (legataires/avant_postes.rs).
    Found { x: i32, y: i32 },
    /// organisme de la Souche : rejoindre le point (x, y) (sous-unités) d'une fusion en Chimère et y attendre les
    /// autres (voir chimere.rs)
    Fuse { x: i32, y: i32 },
    /// navette de recherche des Anciens : s'approcher de l'artefact `target` (référence du bâtiment) et l'étudier
    /// (voir legataires/artefacts.rs)
    Study { target: u32 },
}

impl Order {
    pub fn code(&self) -> u8 {
        match self {
            Order::Move { attack: false, .. } => 1,
            Order::Move { attack: true, .. } => 2,
            Order::Patrol { .. } => 3,
            Order::Attack { .. } => 4,
            Order::AttackGround { .. } => 5,
            Order::Build { .. } => 6,
            Order::Assist { .. } => 7,
            Order::Reclaim { .. } => 8,
            Order::Load { .. } => 9,
            Order::Unload { .. } => 10,
            Order::Teleport { .. } => 11,
            Order::Jump { .. } => 12,
            Order::Enter { .. } => 13,
            Order::Face { .. } => 14,
            Order::Collect { .. } => 15,
            Order::Harvest { .. } => 16,
            // 17 : sans sens (sauvegardes du 22 novembre 2026), 20 : avec le sens
            Order::DeployAt { .. } => 20,
            Order::Pickup { .. } => 18,
            Order::Deliver { .. } => 19,
            Order::Tame { .. } => 21,
            Order::Haul { .. } => 22,
            Order::Ferry { .. } => 23,
            Order::Sacrifice { .. } => 24,
            Order::Tow { .. } => 25,
            Order::Gather => 26,
            Order::LayMines { .. } => 27,
            Order::PlantBeacon { .. } => 28,
            Order::PlaceRelay { .. } => 31,
            Order::PlaceGuard { .. } => 32,
            Order::Found { .. } => 33,
            Order::Fuse { .. } => 29,
            Order::Study { .. } => 30,
        }
    }
}

impl Ser for Order {
    fn ser(&self, w: &mut crate::ser::W) {
        w.u8(self.code());
        match *self {
            Order::Move { x, y, gx, gy, pace, wait, .. } => {
                x.ser(w);
                y.ser(w);
                gx.ser(w);
                gy.ser(w);
                if w.version >= 10 {
                    pace.ser(w);
                    wait.ser(w);
                } else {
                    0u32.ser(w);
                }
            }
            Order::Ferry { ax, ay, bx, by } => {
                ax.ser(w);
                ay.ser(w);
                bx.ser(w);
                by.ser(w);
            }
            Order::Patrol { x, y, ox, oy } => {
                x.ser(w);
                y.ser(w);
                ox.ser(w);
                oy.ser(w);
            }
            Order::Attack { target } | Order::Assist { target } | Order::Reclaim { target } | Order::Load { target } | Order::Enter { target } | Order::Collect { target } | Order::Pickup { target } | Order::Tame { target } | Order::Sacrifice { target } | Order::Tow { ark: target } | Order::Study { target } => target.ser(w),
            Order::Deliver { item } => item.ser(w),
            Order::Haul { site, feed } => {
                site.ser(w);
                (feed as u8).ser(w);
            }
            Order::Jump { beacon } => beacon.ser(w),
            Order::DeployAt { x, y, dir } => {
                x.ser(w);
                y.ser(w);
                dir.ser(w);
            }
            Order::Face { a } => a.ser(w),
            Order::AttackGround { x, y } | Order::Unload { x, y } | Order::Teleport { x, y } | Order::Harvest { x, y } => {
                x.ser(w);
                y.ser(w);
            }
            Order::Build { kind, x, y, dir, bid } => {
                kind.ser(w);
                x.ser(w);
                y.ser(w);
                dir.ser(w);
                bid.ser(w);
            }
            // (bâtiment visé dans UnitCold::work, déjà sauvegardé)
            Order::Gather => {}
            Order::LayMines { ax, ay, bx, by, k } => {
                ax.ser(w);
                ay.ser(w);
                bx.ser(w);
                by.ser(w);
                k.ser(w);
            }
            Order::PlantBeacon { x, y } | Order::Fuse { x, y } | Order::PlaceRelay { x, y } | Order::PlaceGuard { x, y } | Order::Found { x, y } => {
                x.ser(w);
                y.ser(w);
            }
        }
    }
    fn de(r: &mut crate::ser::R) -> Self {
        let c = r.u8();
        let i = |r: &mut crate::ser::R| i32::de(r);
        let u = |r: &mut crate::ser::R| u32::de(r);
        match c {
            1 | 2 => {
                let (x, y, gx, gy) = (i(r), i(r), i(r), i(r));
                // formation : rien avant la version 2, tick d'arrivée prévu jusqu'à la 9 (le groupe reste en
                // formation, chacun à sa vitesse)
                let (pace, wait) = match r.version {
                    0 | 1 => (0, 0),
                    2..=9 => (if u(r) != 0 { u16::MAX } else { 0 }, 0),
                    _ => (u16::de(r), u16::de(r)),
                };
                Order::Move { x, y, gx, gy, attack: c == 2, pace, wait }
            }
            3 => Order::Patrol { x: i(r), y: i(r), ox: i(r), oy: i(r) },
            4 => Order::Attack { target: u(r) },
            5 => Order::AttackGround { x: i(r), y: i(r) },
            6 => Order::Build { kind: u16::de(r), x: i(r), y: i(r), dir: u8::de(r), bid: u(r) },
            7 => Order::Assist { target: u(r) },
            8 => Order::Reclaim { target: u(r) },
            9 => Order::Load { target: u(r) },
            10 => Order::Unload { x: i(r), y: i(r) },
            11 => Order::Teleport { x: i(r), y: i(r) },
            12 => Order::Jump { beacon: u(r) },
            14 => Order::Face { a: i(r) },
            15 => Order::Collect { target: u(r) },
            16 => Order::Harvest { x: i(r), y: i(r) },
            17 => Order::DeployAt { x: i(r), y: i(r), dir: 0 },
            18 => Order::Pickup { target: u(r) },
            19 => Order::Deliver { item: u8::de(r) },
            20 => Order::DeployAt { x: i(r), y: i(r), dir: u8::de(r) },
            21 => Order::Tame { target: u(r) },
            22 => Order::Haul { site: u(r), feed: u8::de(r) != 0 },
            23 => Order::Ferry { ax: i(r), ay: i(r), bx: i(r), by: i(r) },
            24 => Order::Sacrifice { target: u(r) },
            25 => Order::Tow { ark: u(r) },
            26 => Order::Gather,
            27 => Order::LayMines { ax: i(r), ay: i(r), bx: i(r), by: i(r), k: u16::de(r) },
            28 => Order::PlantBeacon { x: i(r), y: i(r) },
            29 => Order::Fuse { x: i(r), y: i(r) },
            30 => Order::Study { target: u(r) },
            31 => Order::PlaceRelay { x: i(r), y: i(r) },
            32 => Order::PlaceGuard { x: i(r), y: i(r) },
            33 => Order::Found { x: i(r), y: i(r) },
            _ => Order::Enter { target: u(r) },
        }
    }
}

// ---------- Unités (tableaux par propriété) ----------
#[derive(Default)]
pub struct Units {
    pub alive: Vec<bool>,
    pub gen: Vec<u8>,
    pub kind: Vec<u16>,
    pub owner: Vec<u8>,
    pub x: Vec<i32>,
    pub y: Vec<i32>,
    pub px: Vec<i32>,
    pub py: Vec<i32>,
    pub facing: Vec<u16>,
    pub hp: Vec<i32>,
    pub cold: Vec<UnitCold>,
    pub free: Vec<u32>,
}

#[derive(Clone, Default)]
pub struct UnitCold {
    pub orders: Vec<Order>,
    pub turret: u16,
    /// recharge (ticks) des deux premiers canons (`UnitDef::weapons`) ; les suivants : `reload`
    pub cooldown: [u16; 2],
    /// cible de chaque arme (une par sorte d'arme : tous les canons d'une même arme visent la même cible ; voir
    /// combat::unit_weapons) : les deux premières sortes ; les suivantes : `aims`
    pub wtarget: [u32; 2],
    pub stun: u16,
    pub shield: i32,
    pub shield_down: u16,
    pub goal: u64,
    pub stuck: u16,
    pub best_dist: i32,
    pub carried_by: u32,
    pub cargo: Vec<u32>,
    pub deployed: bool,
    pub timer: u16,
    pub parent: u32,
    pub children: u16,
    pub work: u32,
    pub flags: u8,
    pub salvo_left: [u8; 2],
    pub ready_tick: u32,
    pub noprog: u16,
    /// expérience : points de vie ennemis détruits, niveau de vétérance (0 à 5)
    pub xp: u32,
    pub lvl: u8,
    /// dernière unité qui l'a touché (crédit de la destruction)
    pub last_hit: u32,
    /// commando furtif : ticks pendant lesquels il reste visible après avoir tiré (0 : camouflé)
    pub reveal: u16,
    /// sortie d'une porte de transit : ticks pendant lesquels l'unité ne peut pas y rentrer à nouveau
    pub warp: u16,
    /// chenillard des Transhumants : 0 au repos, PACK_DEPLOYING pendant le déploiement, PACK_FOLDING
    /// pendant le repli ; `timer` compte les ticks (voir transhumants.rs)
    pub pack: u8,
    /// chenillard : recette du module replié (RECIPE_NONE : aucune) et combustible de son générateur
    pub pack_recipe: u8,
    pub pack_fuel: i32,
    /// constructeur : soute, objets apportés par ses drones (vide, ou NUM_ITEMS cases ; voir drones.rs) ;
    /// chenillard de soute des Transhumants : le stock de son dépôt replié
    pub hold: Vec<u16>,
    /// constructeur : dépôt où charger d'abord sa soute avant d'aller construire (NONE : aucun)
    pub supply_at: u32,
    /// bête d'un nid qu'une Reine de la Souche apprivoise : joueur + 1 qu'elle n'attaque pas (0 : aucun ;
    /// voir nature::taming)
    pub calm: u8,
    /// Transhumants : améliorations installées (un octet par emplacement), celle en cours d'installation (0 :
    /// aucune) et ses ticks restants (voir ameliorations.rs)
    pub mods: u64,
    pub mod_job: u8,
    pub mod_left: u16,
    /// équipement voulu, un octet par emplacement (0 : rien ; voir gabarits.rs)
    pub want: u32,
    /// chenillard des Transhumants : ce que son module replié garde en plus. Soute : navette de chacun de ses chariots
    /// (module, livraison) ; atelier : sa file (type, nombre ; NONE : en boucle)
    pub aboard: Vec<(u32, u32)>,
    /// chenillard replié avec le camp d'une Arche (voir camp.rs) : [Arche, décalage x, décalage y (sous-unités, centre du
    /// module moins l'Arche), sens + 1 | gisement << 8] ; [3] = 0 : hors camp
    pub camp: [i32; 4],
    /// constructeur à soute (commandant, ingénieurs) : demandes de ravitaillement du joueur, (objet, quantité) par
    /// objet croissant ; ses drones et les relais tiennent la soute à ces quantités (voir ravitaillement.rs)
    pub requests: Vec<(u8, u16)>,
    /// posture de combat (bits 0-1 : STANCE_FIRE, STANCE_HOLD, STANCE_RETURN, STANCE_CEASE ; bit STANCE_BACK : en
    /// train de revenir à sa place ; voir combat.rs, « Postures »)
    pub stance: u8,
    /// Tenir la position : place tenue (sous-unités ; [NO_POST, 0] : à prendre là où elle s'arrête)
    pub post: [i32; 2],
    /// dernier agresseur ennemi (unité ou bâtiment qui l'a blessée ; 0 : aucun) et son tick (Riposter)
    pub hit_by: u32,
    pub hit_tick: u32,
    /// chariot mineur : mines à charge creuse à bord (0 à guerilla::CART_MINES)
    pub mines: u8,
    /// fumigènes : tick où l'unité pourra lancer son prochain nuage (0 : prête ; voir guerilla.rs)
    pub smoke_at: u32,
    /// recharge (ticks) des canons au-delà du deuxième (cuirassé stellaire, Forteresse…), dans l'ordre de
    /// `UnitDef::weapons` ; vide tant qu'aucun n'a tiré (voir combat::gun_cd)
    pub reload: Vec<u16>,
    /// Souche : ponte d'un ichneumon dans cette unité : tick jusqu'auquel elle est parasitée (0 : jamais) et joueur de
    /// l'ichneumon + 1 ; morte avant ce tick, elle libère des rongeurs à ce joueur (voir essaim::parasitize)
    pub parasite: u32,
    pub parasite_by: u8,
    /// arme à lancée (sulfateuse du colosse) : ticks de lancée, de 0 (arrêtée) à `WeaponDef::spin` (pleine cadence) ;
    /// une seule par unité (voir combat::spin_cooldown)
    pub spin: u16,
    /// tick du dernier coup reçu (1 au moins ; 0 : jamais) : régénération hors combat du robot de commandement et de
    /// l'Arche (races::commander_regen), réparation par un mécano (mecano::fix)
    pub hurt_at: u32,
    /// Anciens : drones à bord d'une Lame ou d'un Prisme (legataires/munitions.rs)
    pub rack: u8,
    /// Anciens : unité qui a changé de mode (vaisseau qui rase le sol, unité au sol qui vole ; voir units::layer_of)
    pub flip: bool,
    /// Anciens : exploration automatique de la navette de recherche (legataires/artefacts.rs, AUTO_…)
    pub auto: u8,
    /// Anciens : collecteur, dernier tick où son transfert est passé (une unité arrivée au compte, ou de la place pour
    /// plus d'une ; 0 : jamais). Le rendu ne montre son trait que tant qu'il passe (legataires/collecte.rs, `flow`).
    pub sent: u32,
    /// Anciens : vaisseau qui retient ses drones (legataires/munitions.rs)
    pub rack_hold: bool,
    /// chenillard des Transhumants : réglages du joueur sur son module replié (cadence et fragments d'énergie, priorité,
    /// pause, ralliement), rendus au redéploiement ; [0] = 0 : aucun (voir transhumants::pack_settings)
    pub pack_set: [i32; 3],
    /// cible des sortes d'armes au-delà de la deuxième (vaisseau amiral des Anciens), dans l'ordre de
    /// `UnitDef::weapons` ; vide tant qu'aucune n'a visé (voir combat::kind_target)
    pub aims: Vec<u32>,
    /// Anciens : hangars du vaisseau amiral (legataires/porteur.rs) : [réglage (HG_…), secondes d'alerte restantes, cible de
    /// ses vaisseaux d'attaque + 1 (0 : aucune)]
    pub hangar: [u32; 3],
    /// Anciens : drones que le vaisseau amiral fabrique à bord (legataires/munitions.rs) : points faits vers le suivant,
    /// fabrication en pause
    pub rack_work: u16,
    pub rack_pause: bool,
    /// grande unité : ses composants (composants.rs) : points de vie perdus par chacun (vide : tous intacts), ceux qui sont
    /// détruits (un bit par rang), et ce que chaque joueur ennemi y désigne (joueur, AIM_…)
    pub parts: Vec<i32>,
    pub parts_down: u64,
    pub marks: Vec<(u8, u8)>,
}
crate::ser_struct!(UnitCold { orders, turret, cooldown, wtarget, stun, shield, shield_down, goal, stuck, best_dist, carried_by, cargo, deployed, timer, parent, children, work, flags, salvo_left, ready_tick, noprog, xp, lvl, last_hit, reveal; since 2: warp; since 3: pack, pack_recipe, pack_fuel; since 4: hold, supply_at; since 5: calm; since 8: mods, mod_job, mod_left; since 11: want; since 12: aboard; since 19: camp; since 24: requests; since 29: stance, post, hit_by, hit_tick; since 30: mines, smoke_at; since 33: reload; since 35: parasite, parasite_by; since 39: spin; since 40: hurt_at; since 47: rack; since 51: flip; since 52: auto; since 59: sent; since 60: rack_hold; since 66: pack_set; since 67: aims, hangar; since 68: rack_work, rack_pause; since 70: parts, parts_down, marks });

/// Niveau de vétérance maximal ; chaque niveau : +10 % de points de vie, +5 % de dégâts.
pub const MAX_LVL: u8 = 5;
/// Débris : au plus ce nombre, et pas plus vieux que cette durée (ticks).
pub const MAX_WRECKS: usize = 300;
pub const WRECK_LIFE: u32 = 6000;
crate::ser_struct!(Units { alive, gen, kind, owner, x, y, px, py, facing, hp, cold, free });

pub const UF_FIRING: u8 = 1;
pub const UF_WORKING: u8 = 2;
pub const UF_CHARGING: u8 = 4;

// ---------- Bâtiments ----------
#[derive(Clone, Default)]
pub struct Building {
    pub alive: bool,
    pub gen: u8,
    pub kind: u16,
    pub owner: u8,
    pub dir: u8,
    pub x: i32,
    pub y: i32,
    pub hp: i32,
    pub build: u32,
    pub paid: [u16; 4],
    pub net: u16,
    pub wake: u32,
    pub recipe: u8,
    pub inv: [u16; 6],
    pub out: u16,
    pub progress: u32,
    pub working: bool,
    pub hand: u8,
    pub phase: u8,
    pub timer: u16,
    pub line: u32,
    pub line_idx: u16,
    pub queue: Vec<(u16, u16)>,
    pub repeat: bool,
    pub rally: (i32, i32),
    pub cooldown: u16,
    pub target: u32,
    pub turret: u16,
    pub shield: i32,
    pub shield_down: u16,
    pub link: u32,
    pub charge: u32,
    pub ammo: u16,
    pub stun: u16,
    pub enabled: bool,
    pub watchers: Vec<u32>,
    pub stalled: bool,
    pub tech: u8,
    /// gare / héliport : objets à envoyer [0..NUM_ITEMS] puis objets reçus [NUM_ITEMS..2*NUM_ITEMS]
    pub stash: Vec<u16>,
    /// bras : part de la sortie de sa source qu'il prend, en % (0 : automatique, partage du reste)
    pub share: u8,
    /// bras : rotation de la prise à la dépose, en quarts de tour (1 : prend à droite, 2 : derrière,
    /// 3 : à gauche ; 0 vaut 2, le demi-tour habituel)
    pub turn: u8,
    /// répartiteur : sorties (0 : gauche, avant et droite ; 1 : gauche et avant ; 2 : droite et avant)
    pub split: u8,
    /// pureté du gisement sous le bâtiment (% ; 0 : normale), relevée à la pose
    pub purity: u8,
    /// cadence (% : 10 à 250 ; 0 : 100 %) et fragments d'énergie installés (un par tranche de 50 % au-dessus de 100 %)
    pub clock: u8,
    pub shards: u8,
    /// gare, héliport : objets par voyage des véhicules qui en partent (0 : automatique, ils partent
    /// dès qu'ils ont quelque chose ; sinon ils chargent au plus ce nombre et l'attendent avant de partir) ;
    /// racine, rhizome de la Souche : supplément de coût (%) fixé à la pose (voir souche::far_pct)
    pub lot: u16,
    /// générateur : combustible en réserve, en kW × ticks (voir FUEL_HYDROCARBON)
    pub fuel: i32,
    /// générateur : alerte « à sec » (0 aucune, 1 de nouveau alimenté mais pas encore à moitié plein, 2 donnée)
    pub fuel_alert: u8,
    /// bras : compteur de tour de rôle (ordonnancement à pas pondérés)
    pub pass: u64,
    /// source servie par plusieurs bras : temps virtuel du dernier service
    pub vpass: u64,
    /// niveau d'amélioration (extracteur : voir EXTRACTOR_LEVELS)
    pub level: u8,
    /// étage d'un tapis (0 : sol ; 1 et 2 : surélevé, voir map::FLOORS)
    pub floor: u8,
    /// amélioration en cours (extracteur, assembleur) : ticks écoulés + 1 (0 : aucune), voir buildings::upgrade
    pub upgrade: u32,
    /// dépôt amélioré : objets remis en sortie (tapis qui partent de ses faces, bras), à tour de rôle
    pub filters: Vec<u8>,
    /// débit de la dernière minute : objets (ou unités, cycles de recherche) comptés par tranche de
    /// FLOW_SLICE ticks, tranche `t` dans la case `t % FLOW_SLICES` ; voir buildings::flow_add
    pub flow: [u16; FLOW_SLICES],
    /// dernière tranche comptée dans `flow`
    pub flow_at: u32,
    /// module des Transhumants : améliorations, installation en cours (comme `UnitCold::mods`), et cycles comptés
    /// pour les améliorations de rendement (voir ameliorations.rs)
    pub mods: u64,
    pub mod_job: u8,
    pub mod_left: u16,
    pub mod_n: u8,
    /// atelier des Transhumants : équipement déjà payé de l'unité en cours (voir gabarits.rs)
    pub kit: u32,
    /// atelier des Transhumants : type + 1 de la prochaine épave à réparer, que sa réserve attend (0 : aucune), et tick où
    /// il refait son mécano détruit (0 : rien en attente ; voir mecano.rs)
    pub fix: u16,
    pub mech_at: u32,
    /// Souche, graine-mère et terraformeur : curseur de la terraformation (rang dans biomes::order de la
    /// prochaine case à regarder)
    pub terra: u16,
    /// priorité du bâtiment consommateur (0 normale, 1 haute, 2 basse ; voir priorite.rs)
    pub prio: u8,
    /// posture de combat d'une défense (STANCE_FIRE, STANCE_RETURN, STANCE_CEASE), ou donnée par une usine à ses
    /// unités neuves (les quatre) ; voir combat.rs, « Postures »
    pub stance: u8,
    /// dernier agresseur ennemi (unité ou bâtiment qui l'a endommagé ; 0 : aucun) et son tick (Riposter)
    pub hit_by: u32,
    pub hit_tick: u32,
    /// bras : ne prend que le surplus de sa source (voir buildings::sorties, « Surplus »)
    pub surplus: bool,
    /// bras de surplus : réserve de chaque objet qu'il laisse à un stock (0 : `buildings::SURPLUS_KEEP`)
    pub keep: u16,
    /// tick du dernier coup reçu (0 : aucun) ; pas de réparation pendant `buildings::REPAIR_LOCK` ticks ensuite
    pub hurt_at: u32,
}
crate::ser_struct!(Building {
    alive, gen, kind, owner, dir, x, y, hp, build, paid, net, wake, recipe, inv, out, progress, working, hand, phase, timer, line, line_idx,
    queue, repeat, rally, cooldown, target, turret, shield, shield_down, link, charge, ammo, stun, enabled, watchers, stalled, tech, stash,
    share, pass, vpass, level, floor, upgrade, filters, flow, flow_at, turn, lot, fuel, fuel_alert, split; since 2: clock, shards, purity; since 8: mods, mod_job, mod_left, mod_n; since 11: kit; since 16: fix, mech_at; since 18: terra; since 28: prio; since 29: stance, hit_by, hit_tick; since 32: surplus, keep; since 61: hurt_at
});

impl Building {
    #[inline]
    pub fn def(&self) -> &'static BuildingDef {
        bdef(self.kind)
    }
    #[inline]
    pub fn complete(&self) -> bool {
        self.build >= BUILD_FULL
    }
    /// Dimensions tenant compte de l'orientation.
    #[inline]
    pub fn size(&self) -> (i32, i32) {
        let (w, h) = self.def().size;
        if self.dir & 1 == 1 {
            (h as i32, w as i32)
        } else {
            (w as i32, h as i32)
        }
    }
    /// Centre en sous-unités.
    #[inline]
    pub fn center(&self) -> (i32, i32) {
        let (w, h) = self.size();
        (self.x * TILE + w * TILE / 2, self.y * TILE + h * TILE / 2)
    }
}

// ---------- Projectiles et épaves ----------
/// Bâtiment détruit à reconstruire : type, position, direction (bits de niveau compris), recette, et
/// l'ingénieur qui s'en charge (NONE : personne).
#[derive(Clone, Copy, Default)]
pub struct Ghost {
    pub owner: u8,
    pub kind: u16,
    pub x: i32,
    pub y: i32,
    pub dir: u8,
    pub recipe: u8,
    pub taken: u32,
}
crate::ser_struct!(Ghost { owner, kind, x, y, dir, recipe, taken });

/// Décombres d'un bâtiment détruit au combat : emprise (cases) où l'équipe `team` ne peut rien reconstruire avant le
/// tick `until` (voir buildings::pose, `DEBRIS_TICKS`).
#[derive(Clone, Copy, Default)]
pub struct Debris {
    pub team: u8,
    pub x: i32,
    pub y: i32,
    pub w: u8,
    pub h: u8,
    pub until: u32,
}
crate::ser_struct!(Debris { team, x, y, w, h, until });

#[derive(Clone, Copy, Default)]
pub struct Projectile {
    pub weapon: u8,
    pub owner: u8,
    pub x0: i32,
    pub y0: i32,
    pub tx: i32,
    pub ty: i32,
    pub target: u32,
    pub t: u16,
    pub total: u16,
    pub dmg: i32,
    pub aoe: i32,
    pub special: u8, // 0 normal, 1 missile stratégique, 2 frappe orbitale, 3 rayon prolongé (combat::SPECIAL_BEAM)
    /// unité qui a tiré (NONE : bâtiment ou arme spéciale)
    pub src: u32,
    /// hauteur du départ et de l'arrivée au-dessus de la surface (1/256 de case), figées au tir : altitude du
    /// tireur et de la cible quand ils volent (`combat::shot_height`), 0 au sol. Rendu seulement : aucune règle ne
    /// les lit (un tir antiaérien file vers l'avion, pas vers le sol sous lui).
    pub h0: i16,
    pub h1: i16,
    /// canon qui a tiré (rang dans `UnitDef::weapons`) et orientation du tireur au tir : le rendu fait partir le tir
    /// de l'affût de ce canon sur le modèle (Model.mounts). Rendu seulement, 0 pour un bâtiment.
    pub gun: u8,
    pub face: u16,
    /// Drone des Anciens : points de vie qui lui restent (il en perd autant qu'il inflige à chaque contact, voir
    /// legataires/munitions.rs, `strike`) ; 0 pour tout autre projectile.
    pub hp: u16,
    /// composant de la grande unité où va le tir (composants.rs, `aim`) ; 0 : la cible n'en a pas
    pub part: u8,
}
crate::ser_struct!(Projectile { weapon, owner, x0, y0, tx, ty, target, t, total, dmg, aoe, special, src; since 25: h0, h1; since 33: gun, face; since 55: hp; since 70: part });

#[derive(Clone, Copy, Default)]
pub struct Wreck {
    pub alive: bool,
    pub gen: u8,
    pub x: i32,
    pub y: i32,
    pub iron: i32,
    pub steel: i32,
    pub size: u8,
    /// tick de création (ou du dernier ajout) : les débris disparaissent avec le temps
    pub born: u32,
    /// modèle détruit (rendu de l'épave) : 0 inconnu, 1 + type d'unité, ou WRECK_BUILDING | type de bâtiment
    pub model: u16,
    /// orientation du modèle (angle 16 bits)
    pub rot: u16,
    /// épave récupérable d'une unité des Transhumants (voir mecano.rs) : joueur + 1 (0 : débris ordinaires), expérience,
    /// vétérance et améliorations de l'unité détruite
    pub owner: u8,
    pub xp: u32,
    pub lvl: u8,
    pub mods: u64,
    /// mécano qui va la chercher ou la tracte : identifiant + 1 (0 : aucun) ; rang dans son train (0 : encore au sol)
    pub tow: u32,
    pub hook: u8,
}
crate::ser_struct!(Wreck { alive, gen, x, y, iron, steel, size, born, model, rot; since 16: owner, xp, lvl, mods, tow, hook });

/// Épave d'un bâtiment (sinon d'une unité) dans `Wreck::model`.
pub const WRECK_BUILDING: u16 = 0x8000;

#[derive(Clone, Default)]
pub struct Net {
    /// puissance des générateurs qui ont du combustible (kW)
    pub prod: i32,
    pub demand: i32,
    pub demand_next: i32,
    pub sat: i32, // 0..1024
    pub owner: u8,
    /// générateurs de la zone, par indice croissant
    pub gens: Vec<u32>,
    /// puissance installée (tous générateurs terminés, avec ou sans combustible)
    pub cap: i32,
    /// réseau illimité de World::infinite_grid (tests et démos)
    pub unlimited: bool,
    /// consommation permanente des tapis de la zone (kW)
    pub belt_demand: i32,
    /// Souche : réserve du réseau de racines (sève, sels, eau) et son plafond (voir souche.rs)
    pub seve: i32,
    pub sels: i32,
    pub store: i32,
    pub eau: i32,
    /// priorités (voir priorite.rs) : demande des bâtiments de priorité haute et basse en cours de cumul (comprise dans
    /// `demand_next`), celle du tick précédent, et satisfaction de chaque classe (haute, normale, basse ; 0..1024).
    /// Sans demande haute ni basse, chacun reçoit `sat`, comme avant.
    pub dnext_hi: i32,
    pub dnext_lo: i32,
    pub dem_hi: i32,
    pub dem_lo: i32,
    pub sat_hi: i32,
    pub sat_mid: i32,
    pub sat_lo: i32,
}
crate::ser_struct!(Net { prod, demand, demand_next, sat, owner, gens, cap, unlimited, belt_demand; since 3: seve, sels, store; since 14: eau; since 28: dnext_hi, dnext_lo, dem_hi, dem_lo, sat_hi, sat_mid, sat_lo });

// Événements pour le rendu (non hachés, non sérialisés)
pub const EV_BEAM: i32 = 2;
/// Explosion : x, y, rayon (sous-unités, bits 0-15) | hauteur au-dessus de la surface (1/256 de case, bits 16 et
/// suivants : impact sur un avion, avion abattu ; 0 au sol), genre (bits 0-7 : 0 ordinaire, 1 grande, 2 unité expérimentale, 3 nucléaire)
/// | puissance (dégâts ou points de vie détruits, plafonnée à 2²² ; bits 8 et suivants), voir `boom`.
pub const EV_EXPLOSION: i32 = 3;

/// Genre et puissance d'une explosion, pour l'événement EV_EXPLOSION.
#[inline]
pub fn boom(kind: i32, power: i32) -> i32 {
    kind | power.clamp(0, 1 << 22) << 8
}
pub const EV_UNIT_DIED: i32 = 4;
pub const EV_BUILDING_DIED: i32 = 5;
pub const EV_BUILT: i32 = 6;
pub const EV_RESEARCH: i32 = 7;
pub const EV_NUKE: i32 = 8;
pub const EV_ELIMINATED: i32 = 9;
pub const EV_UNIT_CREATED: i32 = 10;
pub const EV_SHIELD_HIT: i32 = 11;
pub const EV_TELEPORT: i32 = 12;
pub const EV_FIRE: i32 = 13;
pub const EV_INTERCEPT: i32 = 14;
pub const EV_ORBITAL: i32 = 15;
pub const EV_GAME_OVER: i32 = 16;
/// montée en grade d'une unité : x, y, niveau, joueur
pub const EV_PROMOTED: i32 = 17;
/// unité donnée à un allié par un portail : x, y, ancien propriétaire, nouveau propriétaire
pub const EV_GIFT: i32 = 18;
/// Attaque subie : joueur visé, x, y, puis bits : 1 si c'est son commandant, 2 si le coup tombe chez lui (un de ses
/// bâtiments, ou une de ses unités à HOME_R cases au plus de l'un d'eux ou de l'Arche des Transhumants : voir
/// `World::at_home`). Au plus un toutes les 2 s par joueur, par type (commandant ou non) et par lieu (chez lui ou
/// loin) : une offensive lointaine ne retarde pas l'alerte d'une base attaquée.
pub const EV_ATTACKED: i32 = 19;
/// Rayon (cases) autour des bâtiments d'un joueur où un coup sur ses unités compte « chez lui » (EV_ATTACKED).
pub const HOME_R: i32 = 20;
/// Usine à l'arrêt faute de composants depuis 10 s : joueur, x, y (centre), premier composant manquant.
pub const EV_FACTORY_STARVED: i32 = 20;
/// Reconstruction refusée sur des décombres (buildings::DEBRIS_TICKS) : joueur, x, y (centre), secondes restantes.
pub const EV_DEBRIS: i32 = 137;
// (41 : ancien EV_FUEL_LOW, « moins d'une minute de combustible », retiré le 15 décembre 2026 ; numéro à ne pas reprendre)
/// générateur à sec : sa zone s'éteint [joueur, x, y, type]
pub const EV_FUEL_DRY: i32 = 42;
/// nid détruit : le joueur a gagné des fragments d'énergie (a : joueur, e : nombre)
pub const EV_SHARDS: i32 = 43;
/// EPPZ capturé dans une ruine des Anciens (a : joueur, b, c : position)
pub const EV_EPPZ: i32 = 44;
/// Fabricant à l'arrêt faute d'un ingrédient depuis 30 s : joueur, x, y (centre), type du bâtiment | ingrédient << 16.
pub const EV_MACHINE_STALLED: i32 = 90;

/// Débit des bâtiments : une minute découpée en tranches de 10 s.
pub const FLOW_SLICE: u32 = 200;
pub const FLOW_SLICES: usize = 6;

pub struct World {
    pub params: Vec<i32>,
    pub tick: u32,
    pub rng: Rng,
    pub map: Map,
    pub trig: Trig,
    pub players: Vec<Player>,
    pub units: Units,
    pub buildings: Vec<Building>,
    pub bfree: Vec<u32>,
    /// Bâtiments qui ont une logique par tick, triés par indice.
    pub active: Vec<u32>,
    pub belts: Belts,
    pub projectiles: Vec<Projectile>,
    pub wrecks: Vec<Wreck>,
    pub wfree: Vec<u32>,
    pub nets: Vec<Net>,
    pub power_dirty: bool,
    /// réseau partout (tests et démos seulement, jamais dans une vraie partie) : un bâtiment hors de toute
    /// zone est quand même alimenté, sans limite
    pub infinite_grid: bool,
    /// tests seulement (jamais sauvegardé, faux en jeu) : la règle du camp de l'Arche ne s'applique pas, pour les tests
    /// d'un module qui n'en dépend pas (voir ancrage::rule_on)
    pub camp_free: bool,
    pub nav: Nav,
    pub winner: i32,
    // ---- dérivé (reconstruit) ----
    pub grid: crate::grid::Grids,
    pub vis: Vec<Vec<u8>>,
    pub vis_w: i32,
    pub shields: Vec<(i32, i32, i32, u8, u32)>,
    /// bulles infranchissables de ce tick, relevées avec `shields` (legataires/dome.rs)
    pub domes: Vec<crate::legataires::dome::Dome>,
    /// missiles tactiques en vol de ce tick (indices dans `projectiles`, croissants ; voir missiles::collect_tactical)
    pub tac_missiles: Vec<u32>,
    /// dernier pas de chaque unité (x − px, y − py), relevé dans `update_units` avant la remise à zéro de px : le trajet
    /// prévu des voisins pour l'anticipation (units::anticipate) ; recalculé à chaque tick depuis l'état sauvegardé
    pub moves: Vec<(i32, i32)>,
    pub events: Vec<i32>,
    pub dead_units: Vec<u32>,
    pub dead_buildings: Vec<u32>,
    pub buildings_version: u32,
    pub n_teams: u8,
    /// dépôts et entrepôts d'équipe terminés, par indice croissant (dérivé, voir drones::store_added)
    pub stores: Vec<u32>,
    /// relais logistiques terminés, par indice croissant (dérivé, voir drones::store_added)
    pub relays: Vec<u32>,
    /// files de tapis à l'arrêt où les drones se servent (dérivé, relevé au début de chaque drones::plan ; voir
    /// drones/tapis.rs)
    pub jams: Vec<crate::drones::tapis::Jam>,
    /// trains et drones de fret
    pub carriers: Vec<crate::logistics::Carrier>,
    /// bâtiments détruits à reconstruire (fantômes) : les ingénieurs inactifs s'en chargent
    pub ghosts: Vec<Ghost>,
    /// décombres des bâtiments détruits au combat : rien ne s'y reconstruit avant leur fin (buildings::pose)
    pub debris: Vec<Debris>,
    /// unité qui tire (pendant la résolution d'un tir ou d'un impact), pour créditer la destruction
    pub shooter: u32,
    /// origine du tir en cours de résolution (blindage frontal du Gardien) ; i32::MIN : inconnue
    pub hit_from: (i32, i32),
    /// arme du tir en cours de résolution (réplicateurs : seules certaines armes les blessent) ; 255 : inconnue
    pub hit_weapon: u8,
    /// composant que vise le tir en cours de résolution (`Projectile::part`), et souffle de l'explosion en cours (x, y, rayon),
    /// pour répartir ses dégâts sur une grande unité (composants.rs, `absorb`)
    pub hit_part: u8,
    pub hit_blast: Option<(i32, i32, i32)>,
    /// unités à composants (composants.rs), par indice croissant (dérivé, relevé à chaque tick par combat::collect_shields) :
    /// une explosion les atteint loin de la case de leur centre (combat::area_damage)
    pub giants: Vec<u32>,
    /// prochain tick où un événement « attaque subie » peut être émis, par joueur, par type (commandant ou non) et
    /// par lieu (loin, chez lui) (sortie pour l'interface seulement : ni hachée ni sauvegardée)
    pub attack_ev: Vec<u32>,
    /// tick + 1 de la dernière recherche « chez lui » (`at_home`), par joueur et par type : une au plus par tick
    /// (sortie pour l'interface seulement : ni hachée ni sauvegardée)
    pub attack_scan: Vec<u32>,
    /// faune : nids, hordes, expansion (voir nature.rs) ; son joueur caché est le dernier de `players`
    pub nature: crate::nature::Nature,
    /// brouillard de guerre (réglage du salon, tiré de `params`) ; sans lui, chaque équipe voit toute la
    /// carte, et toute unité, même furtive ou immergée, est ciblable sans repérage
    pub fog: bool,
    /// Transhumants : usure de chaque gisement (‰, indice de `map.spots`) par leurs foreuses
    pub wear: Vec<u16>,
    /// puits d'hydrocarbure : unités déjà tirées de chaque gisement (indice de `map.spots` ; vide ou trop court : 0,
    /// puits plein), plafonnées à sa réserve (voir puits.rs)
    pub wells: Vec<u32>,
    /// Souche : flaques d'acide, de la plus ancienne à la plus récente (voir essaim.rs)
    pub acid: Vec<crate::essaim::Acid>,
    /// Souche : sol mangé (0, ou joueur + 1 ; vide tant que rien n'est mangé) et nombre de cases mangées
    /// (voir soil.rs)
    pub soil: Vec<u8>,
    pub soil_n: u32,
    /// Souche : terreau par case, un bit par joueur : zones des poteaux et sol mangé (dérivé, voir soil::ensure)
    pub terreau: Vec<u8>,
    /// Souche : organes qui mangent l'herbe dont le périmètre couvre chaque case (dérivé, voir soil::ensure)
    pub eaters: Vec<u16>,
    /// Souche : semeurs qui aident chaque bâtiment, comptés au tick (tick + 1, nombre ; dérivé, voir aide::mult)
    pub aid: Vec<(u32, u16)>,
    /// Souche : eau des nappes et des étendues d'eau, par maille (dérivé de la carte, voir eau::ensure)
    pub aquifer: Vec<u32>,
    /// Souche : part de `aquifer` qui est de l'eau de mer, par maille (dérivé, voir eau::ensure)
    pub salt: Vec<u32>,
    /// Souche : cases de mer, un bit par case (dérivé de la carte, voir eau::seas)
    pub sea: Vec<u64>,
    /// Souche : eau déjà tirée par les puits, par maille (maille, quantité ; mailles croissantes, sauvegardé)
    pub drawn: Vec<(u32, u32)>,
    /// Biomes de la carte (dérivés de la carte générée, jamais sauvegardés ; voir biomes.rs)
    pub biomes: crate::biomes::Biomes,
    /// Souche : cases terraformées (0, ou joueur + 1 ; vide tant que rien n'est terraformé ; sauvegardé, format 18)
    /// et leur nombre (voir biomes.rs)
    pub terra: Vec<u8>,
    pub terra_n: u32,
    /// Souche : réseau que nourrit la Reine enracinée de chaque joueur (dérivé, refait à chaque tick)
    pub royal: Vec<u16>,
    /// Transhumants : état de chaque Arche (tourelles, atelier embarqué…), par case d'unité croissante
    pub arks: Vec<crate::ameliorations::Ark>,
    /// Transhumants : Bergers en jeu et leur troupeau (dérivé, refait à chaque tick ; voir troupeau.rs)
    pub flock: Vec<crate::troupeau::Flock>,
    /// Transhumants : réseaux de transfert (dérivés, recalculés quand un de leurs bâtiments apparaît ou disparaît ;
    /// voir transfert.rs)
    pub tnets: crate::transfert::TNets,
    /// réseaux de gaz (tuyaux, extracteurs sur un geyser, centrales géothermiques ; dérivés, recalculés quand l'un
    /// d'eux est posé, achevé ou retiré ; voir gaz.rs)
    pub gas: crate::gaz::GasNets,
    /// Transhumants : épaves ramenées par les mécanos, gardées dans les ateliers (dans l'ordre d'arrivée), et numéro
    /// de la prochaine (voir mecano.rs)
    pub hulks: Vec<crate::mecano::Hulk>,
    pub hulk_seq: u32,
    /// Transhumants : nuages de fumigènes, par fin croissante (voir guerilla.rs ; sauvegardés, format 30)
    pub smokes: Vec<crate::guerilla::Smoke>,
    /// Souche : fusions en Chimère (rassemblements, cocons, Chimères nées), par création (voir chimere.rs ; sauvegardées,
    /// format 37)
    pub chimeras: Vec<crate::chimere::Chimera>,
    /// Anciens : état de chaque Cité, rangé par case d'unité croissante (voir legataires.rs ; sauvegardé, format 44)
    pub cites: Vec<crate::legataires::Cite>,
    /// mission de campagne en cours (voir campagne.rs ; `mission` 0 : partie ordinaire ; sauvegardé, format 65)
    pub campaign: crate::campagne::Campaign,
}

impl World {
    /// params : [graine, taille, eau, nb joueurs, puis par joueur : équipe, bot, mult. ressources %, mult. construction %,
    /// puis la faune (0 aucune, 1 paisible, 2 normale, 3 agressive ; absente : aucune),
    /// puis le brouillard de guerre (0 désactivé, 1 activé ; absent : activé)]
    pub fn new(params: &[i32]) -> World {
        let seed = params.first().copied().unwrap_or(1) as u32;
        let size = if params.get(1).copied().unwrap_or(512) >= 1024 { 1024 } else { 512 };
        // mot 2 : l'eau (bit 0) et la carte dessinée (bits 8 à 15, voir cartes.rs ; 0 : tirée au hasard)
        let word = params.get(2).copied().unwrap_or(0);
        let water = word & 1 != 0;
        let drawn = crate::cartes::def(crate::cartes::id_of(word)).map(|_| crate::cartes::id_of(word));
        let np = (params.get(3).copied().unwrap_or(2).clamp(1, MAX_PLAYERS as i32)) as usize;
        // mission de campagne (mot 2, bits 16 à 23) : carte, biomes et lave fixes
        let mission = crate::campagne::id_of(params);
        let fixed = (mission != 0).then(|| crate::campagne::cartes::generate(mission));
        let drawn = if mission != 0 { None } else { drawn };
        let size = if mission != 0 { crate::campagne::cartes::SIZE } else { size };
        let (fixed_map, fixed_biomes) = fixed.unzip();
        let mut map = match (fixed_map, drawn) {
            (Some(m), _) => m,
            (None, Some(id)) => crate::cartes::generate(id, seed, size, np),
            (None, None) => Map::generate(seed, size, water, np),
        };
        let mut biomes = fixed_biomes.unwrap_or_else(|| crate::biomes::Biomes::compute(&map));
        if let Some(id) = drawn {
            crate::cartes::fold_biomes(&mut biomes, id, seed, size, np);
        }
        // lacs de lave : d'après la carte et ses biomes (repliés pour une carte dessinée), avant la navigation
        match drawn {
            Some(id) => crate::cartes::place_lava(&mut map, &biomes, id, seed, size, np),
            None if mission != 0 => {}
            None => crate::lave::place(&mut map, &biomes, seed, None),
        }
        // emplacements : un par joueur, après les races (numéro de son départ sur l'anneau) ; absents, ou pas une
        // permutation (anciennes parties) : le joueur i part du i-ème départ. Après les biomes, qui dépendent de
        // l'ordre des départs (biomes::map_key) : la carte reste celle de l'aperçu du salon
        let order: Vec<usize> = (0..np).map(|i| params.get(6 + np * 5 + i).copied().unwrap_or(-1)).filter(|&k| k >= 0 && (k as usize) < np).map(|k| k as usize).collect();
        if order.len() == np && map.starts.len() == np && (0..np).all(|k| order.contains(&k)) {
            map.starts = order.iter().map(|&k| map.starts[k]).collect();
        }
        let mut players = Vec::new();
        let mut n_teams = 0u8;
        for i in 0..np {
            let b = 4 + i * 4;
            let team = params.get(b).copied().unwrap_or(i as i32).clamp(0, 7) as u8;
            n_teams = n_teams.max(team + 1);
            players.push(Player {
                team,
                alive: true,
                is_bot: params.get(b + 1).copied().unwrap_or(0) != 0,
                res_mult: params.get(b + 2).copied().unwrap_or(100).clamp(50, 500),
                build_mult: params.get(b + 3).copied().unwrap_or(100).clamp(50, 500),
                purse: [0; NUM_ITEMS],
                researched: Techs::BASE,
                research: 0,
                research_queue: Vec::new(),
                tech_progress: vec![0; TECHS.len()],
                commander: NONE,
                produced: [0; NUM_ITEMS],
                consumed: [0; NUM_ITEMS],
                unit_count: 0,
                power_prod: 0,
                power_use: 0,
                kills: 0,
                losses: 0,
                old_stock_cap: 0,
                shards: 0,
                eppz: 0,
                race: 0,
                scars: [0; crate::essaim::FAMILIES],
                adapt: 0,
                kits: Vec::new(),
                thirst: Default::default(),
            });
        }
        // faune : un joueur caché de plus, après les vrais joueurs
        let fauna = params.get(4 + np * 4).copied().unwrap_or(0).clamp(0, 3) as u8;
        let nature = crate::nature::Nature::new(fauna, np as u8, map.w);
        if nature.active() {
            players.push(crate::nature::nature_player());
        }
        // brouillard de guerre : après la faune ; absent (anciennes sauvegardes) : activé
        let fog = params.get(5 + np * 4).copied().unwrap_or(1) != 0;
        // races : une par joueur, après le brouillard ; absentes (anciennes parties) : Industriels
        for (i, pl) in players.iter_mut().enumerate().take(np) {
            pl.race = params.get(6 + np * 4 + i).copied().unwrap_or(0).clamp(0, NUM_RACES as i32 - 1) as u8;
            crate::races::start_stock(pl);
        }
        let vis_w = map.w / 4;
        let nav = Nav::new(&map);
        let mut w = World {
            params: params.to_vec(),
            tick: 0,
            rng: Rng::new(seed as u64),
            trig: Trig::new(),
            grid: crate::grid::Grids::new(map.w, map.h),
            map,
            players,
            units: Units::default(),
            buildings: Vec::new(),
            bfree: Vec::new(),
            active: Vec::new(),
            belts: Belts::default(),
            projectiles: Vec::new(),
            wrecks: Vec::new(),
            wfree: Vec::new(),
            nets: vec![Net::default()],
            power_dirty: true,
            infinite_grid: false,
            camp_free: false,
            nav,
            winner: -1,
            vis: vec![vec![0u8; (vis_w * vis_w) as usize]; n_teams as usize],
            vis_w,
            shields: Vec::new(),
            domes: Vec::new(),
            tac_missiles: Vec::new(),
            moves: Vec::new(),
            events: Vec::new(),
            dead_units: Vec::new(),
            dead_buildings: Vec::new(),
            buildings_version: 0,
            n_teams,
            stores: Vec::new(),
            relays: Vec::new(),
            jams: Vec::new(),
            carriers: Vec::new(),
            ghosts: Vec::new(),
            debris: Vec::new(),
            shooter: NONE,
            hit_from: (i32::MIN, 0),
            hit_weapon: 255,
            hit_part: 0,
            hit_blast: None,
            giants: Vec::new(),
            attack_ev: Vec::new(),
            attack_scan: Vec::new(),
            nature,
            fog,
            wear: Vec::new(),
            wells: Vec::new(),
            acid: Vec::new(),
            soil: Vec::new(),
            soil_n: 0,
            terreau: Vec::new(),
            eaters: Vec::new(),
            aid: Vec::new(),
            aquifer: Vec::new(),
            salt: Vec::new(),
            sea: Vec::new(),
            drawn: Vec::new(),
            biomes,
            terra: Vec::new(),
            terra_n: 0,
            royal: Vec::new(),
            arks: Vec::new(),
            flock: Vec::new(),
            tnets: crate::transfert::TNets { dirty: true, ..Default::default() },
            gas: crate::gaz::GasNets { dirty: true, ..Default::default() },
            hulks: Vec::new(),
            hulk_seq: 0,
            smokes: Vec::new(),
            chimeras: Vec::new(),
            cites: Vec::new(),
            campaign: crate::campagne::Campaign::new(mission),
        };
        w.wear = vec![0; w.map.spots.len()];
        // campagne : les Industriels n'ont pas de commandant
        for p in 0..if mission != 0 { 1 } else { np } {
            let (sx, sy) = w.map.starts[p];
            let kind = crate::races::commander_kind(w.players[p].race);
            let id = w.spawn_unit(kind, p as u8, sx * TILE + TILE / 2, sy * TILE + TILE / 2);
            w.players[p].commander = id;
        }
        w.update_vis_all();
        w
    }

    /// Bâtiments de départ d'une vraie partie : le générateur principal de chaque joueur, près de son
    /// commandant, avec un peu de combustible, et les nids de la faune (les tests partent d'un monde vide).
    pub fn place_start_buildings(&mut self) {
        if self.campaign.mission != 0 {
            crate::campagne::place(self);
            return;
        }
        for p in 0..self.map.starts.len() {
            if crate::races::place_start(self, p) {
                continue;
            }
            let (sx, sy) = self.map.starts[p];
            // première place : celle que la carte prévoit (anneau de gisements, voir map::MAIN_GEN_SPOT)
            for &(dx, dy) in &[crate::map::MAIN_GEN_SPOT, (-5, -1), (-1, 3), (-1, -5), (3, 3), (-5, -5), (3, -5), (-5, 3)] {
                if let Some(b) = crate::buildings::place_building(self, p as u8, B_MAIN_GENERATOR, sx + dx, sy + dy, 0) {
                    crate::buildings::complete_building(self, b);
                    self.buildings[b].fuel = START_FUEL_UNITS * FUEL_HYDROCARBON;
                    break;
                }
            }
            // ressources de départ : dans la soute du commandant (elle compte comme un dépôt), pas de dépôt
            if let Some(s) = crate::drones::commander_store(self, p as u8) {
                for &(it, n) in START_ITEMS {
                    crate::drones::put(&mut self.units.cold[s].hold, it, n);
                }
            }
        }
        crate::buildings::rebuild_power(self);
        crate::souche::endow_start(self);
        crate::nature::place_initial_nests(self);
        crate::ver::place_worms(self);
        crate::invasion::init(self);
    }

    pub fn team_of(&self, p: u8) -> u8 {
        self.players.get(p as usize).map(|x| x.team).unwrap_or(255)
    }

    /// Signale une attaque subie par `owner` en (x, y) (sous-unités) : sur un de ses bâtiments (`building`) ou une de
    /// ses unités (`commander` : son commandant). Au plus un événement toutes les 2 s par joueur, par type et par lieu
    /// (chez lui ou loin, voir EV_ATTACKED). Une unité touchée demande de chercher un bâtiment proche (`at_home`) :
    /// une recherche au plus par tick, par joueur et par type ; un coup qui n'en a pas eu attend le suivant.
    pub fn note_attacked(&mut self, owner: u8, attacker: u8, x: i32, y: i32, commander: bool, building: bool) {
        let np = self.players.len();
        if attacker as usize >= np || owner as usize >= np || self.team_of(attacker) == self.team_of(owner) {
            return;
        }
        if self.attack_ev.len() < np * 4 {
            self.attack_ev.resize(np * 4, 0);
            self.attack_scan.resize(np * 2, 0);
        }
        let t = owner as usize * 2 + commander as usize;
        let (away_open, home_open) = (self.tick >= self.attack_ev[t * 2], self.tick >= self.attack_ev[t * 2 + 1]);
        let home = if building {
            true
        } else {
            if !away_open && !home_open || self.attack_scan[t] == self.tick + 1 {
                return;
            }
            self.attack_scan[t] = self.tick + 1;
            self.at_home(owner, x, y)
        };
        let k = t * 2 + home as usize;
        if self.tick < self.attack_ev[k] {
            return;
        }
        self.attack_ev[k] = self.tick + 40;
        self.ev(EV_ATTACKED, owner as i32, x, y, commander as i32 | (home as i32) << 1);
    }

    /// Le point (x, y) (sous-unités) est-il chez `owner` : à HOME_R cases au plus d'un de ses bâtiments (au sol ; une
    /// case sur deux est regardée, dans un carré), ou de son Arche s'il est des Transhumants (sa base se déplace) ?
    pub fn at_home(&self, owner: u8, x: i32, y: i32) -> bool {
        let pl = &self.players[owner as usize];
        if pl.race == RACE_TRANSH {
            if let Some(a) = self.unit(pl.commander) {
                let r = HOME_R as i64 * TILE as i64;
                let (dx, dy) = ((self.units.x[a] - x) as i64, (self.units.y[a] - y) as i64);
                if dx * dx + dy * dy <= r * r {
                    return true;
                }
            }
        }
        let (tx, ty) = (x.div_euclid(TILE), y.div_euclid(TILE));
        let m = &self.map;
        let mine = |o: u32| o != 0 && self.buildings.get(o as usize - 1).is_some_and(|b| b.alive && b.owner == owner);
        for cy in (ty - HOME_R..=ty + HOME_R).step_by(2) {
            if cy < 0 || cy >= m.h {
                continue;
            }
            for cx in (tx - HOME_R..=tx + HOME_R).step_by(2) {
                if cx < 0 || cx >= m.w {
                    continue;
                }
                if mine(m.occ[m.idx(cx, cy)]) {
                    return true;
                }
            }
        }
        false
    }

    pub fn ev(&mut self, a: i32, b: i32, c: i32, d: i32, e: i32) {
        if self.events.len() < 20000 {
            self.events.extend_from_slice(&[a, b, c, d, e]);
        }
    }

    // ---------- Unités ----------
    pub fn spawn_unit(&mut self, kind: u16, owner: u8, x: i32, y: i32) -> u32 {
        let def = udef(kind);
        let u = &mut self.units;
        let slot = if let Some(s) = u.free.pop() {
            s as usize
        } else {
            u.alive.push(false);
            u.gen.push(0);
            u.kind.push(0);
            u.owner.push(0);
            u.x.push(0);
            u.y.push(0);
            u.px.push(0);
            u.py.push(0);
            u.facing.push(0);
            u.hp.push(0);
            u.cold.push(UnitCold::default());
            u.alive.len() - 1
        };
        u.alive[slot] = true;
        u.gen[slot] = u.gen[slot].wrapping_add(1);
        u.kind[slot] = kind;
        u.owner[slot] = owner;
        u.x[slot] = x;
        u.y[slot] = y;
        u.px[slot] = x;
        u.py[slot] = y;
        u.facing[slot] = 16384;
        u.hp[slot] = def.hp;
        u.cold[slot] = UnitCold { wtarget: [NONE; 2], carried_by: NONE, parent: NONE, last_hit: NONE, supply_at: NONE, shield: def.shield_hp, best_dist: i32::MAX, post: [crate::postures::NO_POST, 0], ..UnitCold::default() };
        if kind == U_COMMANDER {
            // le bouclier personnel vient de la recherche
            u.cold[slot].shield = 0;
        }
        u.cold[slot].pack_recipe = RECIPE_NONE;
        let m = self.race_hp_mult(owner, kind);
        if m != 1000 {
            self.units.hp[slot] = (def.hp as i64 * m as i64 / 1000) as i32;
        }
        if kind == U_ARK {
            crate::ameliorations::ark_added(self, slot);
        }
        self.players[owner as usize].unit_count += 1;
        let id = slot as u32 | ((self.units.gen[slot] as u32) << SLOT_BITS);
        self.ev(EV_UNIT_CREATED, owner as i32, kind as i32, x, y);
        id
    }

    /// Indice d'une unité vivante correspondant à l'identifiant (avec génération).
    #[inline]
    pub fn unit(&self, id: u32) -> Option<usize> {
        if id & (REF_BUILDING | REF_WRECK) != 0 || id == NONE {
            return None;
        }
        let s = slot_of(id);
        if s < self.units.alive.len() && self.units.alive[s] && self.units.gen[s] as u32 == (id >> SLOT_BITS) & 0xff {
            Some(s)
        } else {
            None
        }
    }
    #[inline]
    pub fn unit_id(&self, s: usize) -> u32 {
        s as u32 | ((self.units.gen[s] as u32) << SLOT_BITS)
    }
    #[inline]
    pub fn building(&self, r: u32) -> Option<usize> {
        if r & REF_BUILDING == 0 || r == NONE {
            return None;
        }
        let s = slot_of(r & REF_MASK);
        if s < self.buildings.len() && self.buildings[s].alive && self.buildings[s].gen as u32 == ((r & REF_MASK) >> SLOT_BITS) & 0xff {
            Some(s)
        } else {
            None
        }
    }
    #[inline]
    pub fn building_ref(&self, s: usize) -> u32 {
        REF_BUILDING | s as u32 | ((self.buildings[s].gen as u32) << SLOT_BITS)
    }
    #[inline]
    pub fn wreck(&self, r: u32) -> Option<usize> {
        if r & REF_WRECK == 0 || r & REF_BUILDING != 0 || r == NONE {
            return None;
        }
        let s = slot_of(r & REF_MASK);
        if s < self.wrecks.len() && self.wrecks[s].alive && self.wrecks[s].gen as u32 == ((r & REF_MASK) >> SLOT_BITS) & 0xff {
            Some(s)
        } else {
            None
        }
    }
    #[inline]
    pub fn wreck_ref(&self, s: usize) -> u32 {
        REF_WRECK | s as u32 | ((self.wrecks[s].gen as u32) << SLOT_BITS)
    }

    /// Position d'une cible (unité, bâtiment ou épave).
    pub fn ref_pos(&self, r: u32) -> Option<(i32, i32)> {
        if let Some(s) = self.unit(r) {
            return Some((self.units.x[s], self.units.y[s]));
        }
        if let Some(b) = self.building(r) {
            return Some(self.buildings[b].center());
        }
        if let Some(wk) = self.wreck(r) {
            return Some((self.wrecks[wk].x, self.wrecks[wk].y));
        }
        None
    }

    /// Points de vie maximum d'une unité (vétérance comprise).
    #[inline]
    pub fn max_hp(&self, s: usize) -> i32 {
        // (Chimère de la Souche : ses points de vie viennent de sa fusion)
        let hp = if self.units.kind[s] == U_CHIMERA { crate::chimere::base_hp(self, s) } else { udef(self.units.kind[s]).hp };
        let base = hp * (100 + 10 * self.units.cold[s].lvl as i32) / 100;
        let m = self.race_hp_mult(self.units.owner[s], self.units.kind[s]);
        if m == 1000 {
            base
        } else {
            (base as i64 * m as i64 / 1000) as i32
        }
    }

    /// Points de vie (‰) selon la race et ses recherches (mutations de la Souche, blindage des Transhumants).
    pub fn race_hp_mult(&self, owner: u8, kind: u16) -> i32 {
        match self.players.get(owner as usize).map_or(0, |p| p.race) {
            RACE_SOUCHE => crate::souche::hp_mult(self, owner, kind),
            RACE_TRANSH => crate::transhumants::hp_mult(self, owner, kind),
            RACE_LEGAT => crate::legataires::hp_mult(self, owner, kind),
            _ => 1000,
        }
    }

    pub fn spawn_wreck(&mut self, x: i32, y: i32, cost: &[(u8, u16)], size: u8, model: u16, rot: u16) {
        self.add_wreck(x, y, cost, size, model, rot, false);
    }

    /// Pose une épave ; renvoie sa case (None : sans valeur, ou absorbée par un débris tout proche). `salvage` : épave
    /// récupérable d'une unité des Transhumants (voir mecano.rs), qui reste seule : elle n'absorbe ni n'est absorbée.
    #[allow(clippy::too_many_arguments)]
    pub fn add_wreck(&mut self, x: i32, y: i32, cost: &[(u8, u16)], size: u8, model: u16, rot: u16, salvage: bool) -> Option<usize> {
        let (iron, steel) = wreck_value(cost);
        if iron + steel <= 0 {
            return None;
        }
        // une épave tombée dans la lave y fond (voir lave.rs)
        let (tx, ty) = (x.div_euclid(TILE), y.div_euclid(TILE));
        if self.map.inside(tx, ty) && self.map.is_lava(self.map.idx(tx, ty)) {
            return None;
        }
        // un débris tout proche absorbe le nouveau (moins de débris sur un champ de bataille)
        let near = (2 * TILE) as i64;
        if let Some(k) = self.wrecks.iter().position(|wk| !salvage && wk.alive && wk.owner == 0 && dist2(wk.x, wk.y, x, y) <= near * near) {
            let wk = &mut self.wrecks[k];
            wk.iron += iron;
            wk.steel += steel;
            // le plus gros débris donne sa forme à l'épave
            if size > wk.size || wk.model == 0 {
                wk.model = model;
                wk.rot = rot;
            }
            wk.size = wk.size.max(size).saturating_add(if wk.size < 6 { 1 } else { 0 });
            wk.born = self.tick;
            return None;
        }
        // trop de débris : le plus ancien disparaît (une épave récupérable seulement s'il n'y a qu'elles ; jamais une épave
        // tractée)
        let alive = self.wrecks.iter().filter(|wk| wk.alive).count();
        if alive >= MAX_WRECKS {
            if let Some(k) = (0..self.wrecks.len()).filter(|&k| self.wrecks[k].alive && self.wrecks[k].hook == 0).min_by_key(|&k| (self.wrecks[k].owner != 0, self.wrecks[k].born, k)) {
                self.wrecks[k].alive = false;
                self.wfree.push(k as u32);
            }
        }
        let w = Wreck { alive: true, gen: 0, x, y, iron, steel, size, born: self.tick, model, rot, ..Default::default() };
        if let Some(s) = self.wfree.pop() {
            let g = self.wrecks[s as usize].gen.wrapping_add(1);
            self.wrecks[s as usize] = Wreck { gen: g, ..w };
            Some(s as usize)
        } else {
            self.wrecks.push(w);
            Some(self.wrecks.len() - 1)
        }
    }

    // ---------- Pas de simulation ----------
    /// Débris trop anciens : disparus.
    fn expire_wrecks(&mut self) {
        for k in 0..self.wrecks.len() {
            let wk = &self.wrecks[k];
            // une épave récupérable dure plus longtemps ; tractée, elle ne disparaît pas
            let life = if wk.owner != 0 { crate::mecano::SALVAGE_LIFE } else { WRECK_LIFE };
            if wk.alive && wk.hook == 0 && self.tick.saturating_sub(wk.born) > life {
                self.wrecks[k].alive = false;
                self.wfree.push(k as u32);
            }
        }
    }

    /// Avance d'un tick et renvoie le hash d'état (`advance`, puis `hash`).
    pub fn step(&mut self, orders: &[i32]) -> u32 {
        self.advance(orders);
        crate::prof!("hash", self.hash())
    }

    /// Applique les ordres du tick et avance d'un tick, sans calculer le hash d'état : le client et le serveur ne le
    /// lisent qu'un tick sur `HASH_EVERY` (20), et il coûte un dixième du tick de la partie de référence.
    pub fn advance(&mut self, orders: &[i32]) {
        if self.tick % 20 == 7 && !self.debris.is_empty() {
            let t = self.tick;
            self.debris.retain(|r| r.until > t);
        }
        if self.tick % 20 == 7 && !self.ghosts.is_empty() {
            crate::prof!("buildings::rebuild_ghosts", crate::buildings::rebuild_ghosts(self));
        }
        self.events.clear();
        if self.tick.is_multiple_of(100) {
            crate::prof!("expire_wrecks", self.expire_wrecks());
        }
        // nappes et mers avant les ordres : la pose d'un puits au bord de l'eau lit les mers (eau::near_water)
        crate::prof!("eau::ensure", crate::eau::ensure(self));
        crate::prof!("orders::apply_orders", crate::orders::apply_orders(self, orders));
        if self.power_dirty && self.tick.is_multiple_of(5) {
            crate::prof!("buildings::rebuild_power", crate::buildings::rebuild_power(self));
        }
        crate::prof!("buildings::power_tick", crate::buildings::power_tick(self));
        let teams: Vec<u8> = self.players.iter().map(|p| p.team).collect();
        crate::prof!("grid.rebuild_units", self.grid.rebuild_units(&self.units, &teams));
        crate::prof!("combat::collect_shields", crate::combat::collect_shields(self));
        crate::prof!("missiles::collect_tactical", crate::missiles::collect_tactical(self));
        crate::prof!("soil::ensure", crate::soil::ensure(self));
        crate::prof!("essaim::refresh_royal", crate::essaim::refresh_royal(self));
        crate::prof!("transfert::ensure", crate::transfert::ensure(self));
        crate::prof!("buildings::update_buildings", crate::buildings::update_buildings(self));
        crate::prof!("transfert::ensure", crate::transfert::ensure(self));
        crate::prof!("drones::plan", crate::drones::plan(self));
        crate::prof!("belts::update_belts", crate::belts::update_belts(self));
        crate::prof!("nature::update", crate::nature::update(self));
        crate::prof!("ver::update", crate::ver::update(self));
        crate::prof!("invasion::update", crate::invasion::update(self));
        crate::prof!("troupeau::begin_tick", crate::troupeau::begin_tick(self));
        crate::prof!("units::update_units", crate::units::update_units(self));
        crate::prof!("essaim::update_units", crate::essaim::update_units(self));
        crate::prof!("sangsue::update", crate::sangsue::update(self));
        crate::prof!("chimere::update", crate::chimere::update(self));
        crate::prof!("souche::regen_organs", crate::souche::regen_organs(self));
        crate::prof!("transhumants::update", crate::transhumants::update(self));
        crate::prof!("legataires::update", crate::legataires::update(self));
        crate::prof!("mecano::update", crate::mecano::update(self));
        crate::prof!("guerilla::update", crate::guerilla::update(self));
        crate::prof!("ameliorations::update", crate::ameliorations::update(self));
        crate::prof!("combat::update_projectiles", crate::combat::update_projectiles(self));
        crate::prof!("logistics::update_carriers", crate::logistics::update_carriers(self));
        crate::prof!("campagne::update", crate::campagne::update(self));
        crate::prof!("combat::cleanup_dead", crate::combat::cleanup_dead(self));
        crate::prof!("flow::process_dirty", crate::flow::process_dirty(self));
        crate::prof!("transfert::ensure", crate::transfert::ensure(self));
        // réseaux de gaz à jour pour l'affichage (fiche, icônes de diagnostic) ; dérivés, sans effet sur la partie
        crate::prof!("gaz::ensure", crate::gaz::ensure(self));
        if self.tick.is_multiple_of(10) {
            crate::prof!("update_vis_all", self.update_vis_all());
        }
        self.tick += 1;
    }

    pub fn update_vis_all(&mut self) {
        crate::combat::update_visibility(self);
    }

    pub fn hash(&self) -> u32 {
        let mut h = Hasher::new();
        h.add(self.tick as u64);
        h.add(self.rng.state);
        let u = &self.units;
        for s in 0..u.alive.len() {
            if u.alive[s] {
                h.add(s as u64);
                h.add_i32(u.x[s]);
                h.add_i32(u.y[s]);
                h.add_i32(u.hp[s]);
                h.add(u.kind[s] as u64 | (u.owner[s] as u64) << 16 | (u.facing[s] as u64) << 24);
                h.add(u.cold[s].orders.len() as u64);
                if let Some(Order::Harvest { .. }) = u.cold[s].orders.first() {
                    // récolte du commandant : avancement du cycle en cours
                    h.add(u.cold[s].work as u64);
                }
                // soute d'un constructeur
                if !u.cold[s].hold.is_empty() {
                    h.add(crate::drones::fold(&u.cold[s].hold) | (u.cold[s].supply_at as u64) << 40);
                }
                // demandes de ravitaillement
                for &(it, n) in &u.cold[s].requests {
                    h.add(it as u64 | (n as u64) << 8 | 1 << 40);
                }
                // améliorations des Transhumants
                if u.cold[s].mods != 0 || u.cold[s].mod_job != 0 {
                    h.add(u.cold[s].mods);
                    h.add(u.cold[s].mod_job as u64 | (u.cold[s].mod_left as u64) << 8);
                }
                if u.cold[s].want != 0 {
                    h.add(u.cold[s].want as u64);
                }
                // drones à bord (hash inchangé sans eux)
                if u.cold[s].rack != 0 || u.cold[s].rack_hold {
                    h.add(u.cold[s].rack as u64 | (u.cold[s].rack_hold as u64) << 8 | 1 << 52);
                }
                // drones fabriqués à bord (hash inchangé sans eux)
                if u.cold[s].rack_work != 0 || u.cold[s].rack_pause {
                    h.add(u.cold[s].rack_work as u64 | (u.cold[s].rack_pause as u64) << 16 | 1 << 53);
                }
                // chariot mineur, fumigènes (hash inchangé sans eux)
                if u.cold[s].mines != 0 || u.cold[s].smoke_at != 0 {
                    h.add(u.cold[s].mines as u64 | (u.cold[s].smoke_at as u64) << 8 | 1 << 56);
                }
                // posture de combat (Feu à volonté : rien d'ajouté, hash inchangé)
                if u.cold[s].stance != 0 {
                    h.add(u.cold[s].stance as u64 | 1 << 48);
                }
                // ponte d'un ichneumon (hash inchangé sans elle)
                if u.cold[s].parasite != 0 {
                    h.add(u.cold[s].parasite as u64 | (u.cold[s].parasite_by as u64) << 32 | 1 << 44);
                }
                // chenillard : navettes ou file à bord
                for &(a, b) in &u.cold[s].aboard {
                    h.add(a as u64 | (b as u64) << 32);
                }
                // chenillard : réglages de son module replié (hash inchangé sans eux)
                if u.cold[s].pack_set[0] != 0 {
                    let [k, x, y] = u.cold[s].pack_set;
                    h.add(k as u32 as u64 | 1 << 60);
                    h.add(x as u32 as u64 | (y as u32 as u64) << 32);
                }
                // vaisseau amiral des Anciens : ses hangars (hash inchangé sans eux)
                if u.cold[s].hangar != [0; 3] || (u.kind[s] == U_L_AMIRAL && !u.cold[s].cargo.is_empty()) {
                    let [k, left, prey] = u.cold[s].hangar;
                    h.add(k as u64 | (left as u64) << 8 | (u.cold[s].cargo.len() as u64) << 24 | (prey as u64) << 32);
                }
                // grande unité : ses composants abîmés, et ce que ses ennemis y désignent (hash inchangé sans eux)
                if !u.cold[s].parts.is_empty() {
                    h.add(u.cold[s].parts_down | 1 << 62);
                    for &lost in &u.cold[s].parts {
                        h.add_i32(lost);
                    }
                }
                for &(p, code) in &u.cold[s].marks {
                    h.add(p as u64 | (code as u64) << 8 | 1 << 61);
                }
            }
        }
        for (i, b) in self.buildings.iter().enumerate() {
            if b.alive {
                h.add(i as u64);
                h.add_i32(b.hp);
                h.add(b.build as u64 | (b.kind as u64) << 32);
                h.add(b.progress as u64 | (b.out as u64) << 32);
                // bâtiment coupé ou en pause (`enabled` faux ; vrai : rien d'ajouté, hash inchangé)
                h.add(b.hand as u64 | (b.timer as u64) << 8 | (!b.enabled as u64) << 24);
                // niveau et amélioration en cours (zone du générateur principal, vitesses, production)
                h.add(b.level as u64 | (b.upgrade as u64) << 8);
                // stock d'un dépôt ou d'un entrepôt, réserve d'une usine, tampons d'une gare
                if !b.stash.is_empty() {
                    h.add(crate::drones::fold(&b.stash));
                }
                if b.mods != 0 || b.mod_job != 0 {
                    h.add(b.mods);
                    h.add(b.mod_job as u64 | (b.mod_left as u64) << 8 | (b.mod_n as u64) << 24);
                }
                if b.kit != 0 {
                    h.add(b.kit as u64);
                }
                // priorité posée (normale : rien d'ajouté, hash inchangé)
                if b.prio != 0 {
                    h.add(b.prio as u64 | 1 << 40);
                }
                if b.stance != 0 {
                    h.add(b.stance as u64 | 1 << 48);
                }
                // bras réglé sur le surplus (prise ordinaire : rien d'ajouté, hash inchangé)
                if b.surplus {
                    h.add(b.keep as u64 | 1 << 52);
                }
                // coup reçu : verrou de réparation (jamais touché : hash inchangé)
                if b.hurt_at != 0 {
                    h.add(b.hurt_at as u64 | 1 << 56);
                }
            }
        }
        h.add(self.ghosts.len() as u64);
        for g in &self.ghosts {
            h.add(g.kind as u64 | (g.owner as u64) << 16 | (g.dir as u64) << 24 | (g.taken as u64) << 32);
            h.add_i32(g.x | g.y << 16);
        }
        // décombres (aucun : hash inchangé)
        for r in &self.debris {
            h.add(r.team as u64 | (r.w as u64) << 8 | (r.h as u64) << 16 | (r.until as u64) << 24);
            h.add_i32(r.x | r.y << 16);
        }
        for l in &self.belts.lines {
            if l.alive {
                h.add(l.items.len() as u64);
                if let Some(&(it, g)) = l.items.front() {
                    h.add(it as u64 | (g as u64) << 8);
                }
            }
        }
        for p in &self.players {
            // mots suivants : seulement s'ils ne sont pas vides (hash inchangé pour les parties d'avant)
            h.add(p.researched[0]);
            for &x in &p.researched.0[1..] {
                if x != 0 {
                    h.add(x);
                }
            }
            // caractères acquis de la Souche (hash inchangé sans eux)
            if p.adapt != 0 {
                h.add(p.adapt as u64);
            }
            h.add(p.research as u64 | (p.tech_progress.iter().map(|&x| x as u64).sum::<u64>() << 8));
            for &q in &p.research_queue {
                h.add(q as u64);
            }
        }
        if self.soil_n != 0 {
            h.add(self.soil_n as u64);
        }
        if self.terra_n != 0 {
            h.add(self.terra_n as u64 | 1 << 40);
        }
        // puits d'hydrocarbure entamés, par gisement croissant (hash inchangé tant qu'aucun ne l'est)
        for (i, &d) in self.wells.iter().enumerate() {
            if d != 0 {
                h.add(i as u64 | (d as u64) << 32 | 1 << 62);
            }
        }
        for a in &self.acid {
            h.add_i32(a.x);
            h.add_i32(a.y);
            h.add(a.until as u64 | (a.dmg as u64) << 32);
        }
        for pr in &self.projectiles {
            h.add_i32(pr.tx);
            h.add_i32(pr.ty);
            h.add(pr.t as u64);
            if pr.hp != 0 {
                h.add(pr.hp as u64 | 1 << 40);
            }
        }
        for wk in &self.wrecks {
            if wk.alive {
                h.add_i32(wk.iron + wk.steel * 7);
                // épave récupérable (hash inchangé sans elles)
                if wk.owner != 0 {
                    h.add_i32(wk.x);
                    h.add_i32(wk.y);
                    h.add(wk.tow as u64 | (wk.hook as u64) << 32);
                }
            }
        }
        crate::mecano::hash_into(self, &mut h);
        for c in &self.carriers {
            h.add(c.alive as u64 | (c.state as u64) << 8 | (c.load as u64) << 16);
            h.add_i32(c.x);
            h.add_i32(c.y);
        }
        crate::nature::hash_into(self, &mut h);
        crate::ver::hash_into(self, &mut h);
        crate::invasion::hash_into(self, &mut h);
        crate::ameliorations::hash_into(self, &mut h);
        crate::legataires::hash_into(self, &mut h);
        crate::guerilla::hash_into(self, &mut h);
        crate::campagne::hash_into(self, &mut h);
        h.finish32()
    }
}
