//! Campagnes solo : « La longue route » (Transhumants, missions 1 à 8) et « La ligne » (Industriels, missions 9 à 16),
//! des missions à objectifs (voir docs/spec/campagne.md).
//!
//! - Le numéro de la mission est dans les paramètres d'init (mot 2, bits 16 à 23 ; 0 : partie ordinaire). La carte s'en
//!   déduit (`cartes`), l'état de la mission est dans `World::campaign` (sauvegardé, format 65).
//! - Deux joueurs : l'humain (joueur 0) et l'adversaire (joueur 1 : les Industriels, ou des clans pillards dans « La
//!   ligne »), sans commandant ni IA. Ses unités (`Foe`) suivent les ordres que la mission leur donne.
//! - `update` avance la mission une fois par seconde de jeu. La fin ordinaire d'une partie (`combat::check_victory`) ne
//!   s'applique pas : la mission donne la victoire quand tous ses objectifs obligatoires sont remplis.
//! - Les textes (titres, consignes, objectifs, messages) sont côté client : packages/shared/src/campagne.ts, dans le
//!   même ordre que les objectifs et les numéros de message d'ici.

pub mod cartes;
mod industriels;
mod missions;

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

pub const MISSIONS: usize = 16;
/// Première mission des Industriels.
pub const INDUS_FIRST: u8 = 9;
/// Une seconde de jeu (ticks).
const SEC: u32 = 20;
/// Joueur humain et adversaire.
pub const HUMAN: u8 = 0;
pub const ENEMY: u8 = 1;
/// Unités emmenées d'une mission à la suivante.
pub const ROSTER: usize = 6;
/// Paramètre d'init où commence ce que le clan a gardé (deux joueurs : après leurs emplacements).
const KEPT_AT: usize = 18;

/// États de la mission.
pub const RUNNING: u8 = 0;
pub const WON: u8 = 1;
pub const LOST: u8 = 2;

/// Objectif : avancement, but, rempli, facultatif, manqué. `keep` : une fois rempli, il le reste.
#[derive(Clone, Default)]
pub struct Goal {
    pub have: i32,
    pub need: i32,
    pub done: bool,
    pub optional: bool,
    pub failed: bool,
    pub keep: bool,
}
crate::ser_struct!(Goal { have, need, done, optional, failed, keep });

/// Lieu montré au joueur (cases) : centre, rayon, état (0 à atteindre, 1 en cours, 2 fait, 3 perdu).
#[derive(Clone, Default)]
pub struct Mark {
    pub x: i32,
    pub y: i32,
    pub r: i32,
    pub state: u8,
}
crate::ser_struct!(Mark { x, y, r, state });

/// Unité de l'adversaire : sa destination (cases). `hunt` : elle va où le joueur a été vu en dernier.
#[derive(Clone, Default)]
pub struct Foe {
    pub id: u32,
    pub x: i32,
    pub y: i32,
    pub hunt: bool,
}
crate::ser_struct!(Foe { id, x, y, hunt });

#[derive(Clone, Default)]
pub struct Campaign {
    /// mission en cours (1 à MISSIONS) ; 0 : partie ordinaire
    pub mission: u8,
    pub state: u8,
    pub goals: Vec<Goal>,
    pub marks: Vec<Mark>,
    /// jauge de la mission (0 à 1000 ; -1 : aucune) : poursuite, alerte, signal
    pub gauge: i32,
    /// prochaine échéance montrée au joueur (tick ; 0 : aucune)
    pub until: u32,
    /// front des cendres (mission 2), en 1/256 de case ; -1 : aucun
    pub front: i32,
    pub foes: Vec<Foe>,
    /// références suivies par la mission : familles, Arches, soutes des villages, dépôts
    pub refs: Vec<u32>,
    /// compteurs propres à la mission
    pub vals: Vec<i32>,
    /// dernier endroit où les Industriels ont vu le joueur (cases)
    pub seen: (i32, i32),
    /// robots lourds sortis de réparation (mission 5)
    pub repaired: u32,
    /// messages : tick, numéro
    pub msgs: Vec<(u32, i32)>,
    /// à la victoire : ce que le clan garde (améliorations de l'Arche, unités), au format des paramètres d'init
    pub kept: Vec<i32>,
}
crate::ser_struct!(Campaign { mission, state, goals, marks, gauge, until, front, foes, refs, vals, seen, repaired, msgs, kept });

/// Mission des paramètres d'init (mot 2, bits 16 à 23) ; 0 : partie ordinaire. Une mission se joue à deux joueurs.
pub fn id_of(params: &[i32]) -> usize {
    let m = ((params.get(2).copied().unwrap_or(0) >> 16) & 0xff) as usize;
    if (1..=MISSIONS).contains(&m) && params.get(3) == Some(&2) {
        m
    } else {
        0
    }
}

impl Campaign {
    pub fn new(m: usize) -> Campaign {
        Campaign { mission: m as u8, gauge: -1, front: -1, ..Campaign::default() }
    }

    fn goal(&mut self, need: i32, keep: bool) {
        self.goals.push(Goal { need, keep, ..Goal::default() });
    }

    fn option(&mut self, need: i32) {
        self.goals.push(Goal { need, keep: true, optional: true, ..Goal::default() });
    }

    fn set(&mut self, i: usize, have: i32) {
        let g = &mut self.goals[i];
        if g.failed || (g.done && g.keep) {
            return;
        }
        g.have = have.clamp(0, g.need);
        g.done = have >= g.need;
    }

    fn fail(&mut self, i: usize) {
        let g = &mut self.goals[i];
        g.failed = !g.done || !g.keep;
        g.done &= !g.failed;
    }

    fn mark(&mut self, x: i32, y: i32, r: i32) {
        self.marks.push(Mark { x, y, r, state: 0 });
    }

    /// Message au joueur ; `once` : seulement la première fois.
    fn say(&mut self, tick: u32, id: i32, once: bool) {
        if once && self.msgs.iter().any(|m| m.1 == id) {
            return;
        }
        self.msgs.push((tick, id));
    }
}

// ---------- mise en place ----------

/// Début d'une mission (à la place de `World::place_start_buildings`).
pub fn place(w: &mut World) {
    let mut c = std::mem::take(&mut w.campaign);
    c.seen = w.map.starts[0];
    if indus(&c) {
        industriels::place(w, &mut c);
    } else {
        missions::place(w, &mut c);
    }
    c.say(0, c.mission as i32 * 10, true);
    keep_from_params(w);
    w.campaign = c;
    crate::buildings::rebuild_power(w);
    w.update_vis_all();
}

/// Mission de la campagne des Industriels ?
fn indus(c: &Campaign) -> bool {
    c.mission >= INDUS_FIRST
}

fn spawn(w: &mut World, kind: u16, owner: u8, x: i32, y: i32) -> Option<usize> {
    let mask = crate::units::pass_mask(udef(kind).layer);
    let (px, py) = crate::buildings::free_spot_near(w, x * TILE + TILE / 2, y * TILE + TILE / 2, mask);
    if !w.map.passable(px / TILE, py / TILE, mask) {
        return None;
    }
    let id = w.spawn_unit(kind, owner, px, py);
    w.unit(id)
}

/// Groupe d'unités du joueur, en lignes de quatre à partir de (x, y).
fn army(w: &mut World, x: i32, y: i32, list: &[(u16, i32)]) {
    let mut k = 0;
    for &(kind, n) in list {
        for _ in 0..n {
            spawn(w, kind, HUMAN, x + (k % 4) * 3, y + (k / 4) * 3);
            k += 1;
        }
    }
}

/// Groupe de l'adversaire posé en (x, y), envoyé en (tx, ty).
fn foes(w: &mut World, c: &mut Campaign, (x, y): (i32, i32), (tx, ty): (i32, i32), hunt: bool, list: &[(u16, i32)]) {
    let mut k = 0;
    for &(kind, n) in list {
        for _ in 0..n {
            if let Some(s) = spawn(w, kind, ENEMY, x + (k % 4) * 2, y + (k / 4) * 2) {
                c.foes.push(Foe { id: w.unit_id(s), x: tx, y: ty, hunt });
            }
            k += 1;
        }
    }
}

/// Bâtiment terminé (NONE : pas de place).
fn build(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> u32 {
    match crate::buildings::place_building(w, owner, kind, x, y, 0) {
        Some(b) => {
            crate::buildings::complete_building(w, b);
            w.building_ref(b)
        }
        None => NONE,
    }
}

/// Améliorations valides pour `kind` : chaque octet doit être une amélioration de ce porteur, à son emplacement.
fn valid_mods(kind: u16, mods: u64) -> u64 {
    use crate::ameliorations::MODS;
    let ok = |i: u32| {
        let id = (mods >> (8 * i)) & 0xff;
        id != 0 && MODS.get(id as usize).is_some_and(|m| m.host == kind && m.slot as u32 == i)
    };
    (0..8).filter(|&i| ok(i)).map(|i| mods & (0xff << (8 * i))).sum()
}

fn give_mods(w: &mut World, s: usize, mods: u64) {
    let mods = valid_mods(w.units.kind[s], mods);
    if mods != 0 {
        w.units.cold[s].mods = mods;
        crate::ameliorations::applied(w, crate::ameliorations::Host::U(s));
    }
}

fn wide(lo: i32, hi: i32) -> u64 {
    lo as u32 as u64 | (hi as u32 as u64) << 32
}

/// Ce que le clan a gardé de la mission précédente (paramètres d'init, vérifiés) : améliorations de l'Arche (deux mots),
/// nombre d'unités, puis par unité : type, vétérance, améliorations (deux mots).
fn keep_from_params(w: &mut World) {
    let p: Vec<i32> = w.params.iter().skip(KEPT_AT).copied().collect();
    if p.len() < 3 {
        return;
    }
    if let Some(a) = w.unit(w.players[HUMAN as usize].commander) {
        give_mods(w, a, wide(p[0], p[1]));
    }
    let (sx, sy) = w.map.starts[0];
    for (k, u) in p[3..].as_chunks::<4>().0.iter().take((p[2].max(0) as usize).min(ROSTER)).enumerate() {
        if u[0] < 0 || u[0] as usize >= UNITS.len() || !can_follow(w.players[HUMAN as usize].race, u[0] as u16) {
            continue;
        }
        let Some(s) = spawn(w, u[0] as u16, HUMAN, sx - 8 + k as i32 * 4, sy - 17) else { continue };
        w.units.cold[s].lvl = u[1].clamp(0, MAX_LVL as i32) as u8;
        give_mods(w, s, wide(u[2], u[3]));
        w.units.hp[s] = w.max_hp(s);
    }
}

/// Unités qui suivent le joueur `race` : ses unités de combat (Transhumants : ni chariot, ni chenillard, ni Arche ;
/// Industriels : terrestres ou aériennes, sorties d'une usine ordinaire).
fn can_follow(race: u8, kind: u16) -> bool {
    let d = udef(kind);
    if race == RACE_INDUS {
        let plant = matches!(d.factory, FactoryKind::Land | FactoryKind::Air);
        return d.race == RACE_INDUS && plant && !d.commander && !d.weapons.is_empty();
    }
    crate::mecano::eligible(kind) && kind != U_T_CART && !udef(kind).weapons.is_empty()
}

/// Victoire : les améliorations de l'Arche et les ROSTER meilleures unités (vétérance, puis points de vie, puis ancienneté).
fn kept(w: &World) -> Vec<i32> {
    let split = |m: u64| [m as u32 as i32, (m >> 32) as u32 as i32];
    let ark = w.unit(w.players[HUMAN as usize].commander).map_or(0, |a| w.units.cold[a].mods);
    let mut l: Vec<usize> = mine(w).filter(|&s| can_follow(w.players[HUMAN as usize].race, w.units.kind[s])).collect();
    l.sort_by_key(|&s| (std::cmp::Reverse(w.units.cold[s].lvl), std::cmp::Reverse(udef(w.units.kind[s]).hp), s));
    l.truncate(ROSTER);
    let mut v = split(ark).to_vec();
    v.push(l.len() as i32);
    for s in l {
        v.extend([w.units.kind[s] as i32, w.units.cold[s].lvl as i32]);
        v.extend(split(crate::ameliorations::own_mods(w.units.kind[s], w.units.cold[s].mods)));
    }
    v
}

// ---------- lecture de la partie ----------

/// Unités vivantes du joueur humain, par indice croissant.
fn mine(w: &World) -> impl Iterator<Item = usize> + '_ {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == HUMAN && w.units.hp[s] > 0)
}

fn cell(w: &World, s: usize) -> (i32, i32) {
    (w.units.x[s] / TILE, w.units.y[s] / TILE)
}

fn within((ax, ay): (i32, i32), (bx, by): (i32, i32), r: i32) -> bool {
    (ax - bx).pow(2) + (ay - by).pow(2) <= r * r
}

fn arks(w: &World) -> Vec<usize> {
    mine(w).filter(|&s| w.units.kind[s] == U_ARK).collect()
}

fn anchored(w: &World, s: usize) -> bool {
    crate::ancrage::state(w, s) == crate::ancrage::ST_ANCHORED
}

/// Bâtiments terminés du joueur humain qui sont des modules (l'Arche déployée ne compte pas).
fn modules(w: &World) -> impl Iterator<Item = usize> + '_ {
    (0..w.buildings.len()).filter(|&b| {
        let bb = &w.buildings[b];
        bb.alive && bb.owner == HUMAN && bb.complete() && crate::transhumants::buildable(bb.kind)
    })
}

/// Modules reliés à une Arche déployée du joueur, de proche en proche : collés, ou séparés d'une case (la portée de
/// liaison du réseau de transfert, `transfert::neighbours`).
fn modules_of_camp(w: &World) -> i32 {
    let mut seen = vec![false; w.buildings.len()];
    let mut stack: Vec<usize> = arks(w).into_iter().filter_map(|a| crate::ancrage::dock_of(w, a)).collect();
    while let Some(b) = stack.pop() {
        if !std::mem::replace(&mut seen[b], true) {
            stack.extend(crate::transfert::neighbours(w, b));
        }
    }
    modules(w).filter(|&b| seen[b]).count() as i32
}

// ---------- déroulement ----------

/// Robot sorti de l'atelier du mécano (`mecano::out`).
pub fn repaired(w: &mut World, owner: u8, kind: u16) {
    if w.campaign.mission != 0 && owner == HUMAN && matches!(kind, U_DROVER | U_HERDER) {
        w.campaign.repaired += 1;
    }
}

pub fn update(w: &mut World) {
    if w.campaign.mission == 0 || w.campaign.state != RUNNING || w.winner != -1 {
        return;
    }
    industriels::draw(w);
    if !w.tick.is_multiple_of(SEC) {
        return;
    }
    let mut c = std::mem::take(&mut w.campaign);
    let ok = w.players[HUMAN as usize].alive
        && if indus(&c) {
            w.unit(w.players[HUMAN as usize].commander).is_some() && industriels::update(w, &mut c)
        } else {
            !arks(w).is_empty() && missions::update(w, &mut c)
        };
    if !ok {
        finish(w, &mut c, LOST);
    } else if c.goals.iter().all(|g| g.done || g.optional) {
        finish(w, &mut c, WON);
    } else {
        drive(w, &mut c);
    }
    w.campaign = c;
}

fn finish(w: &mut World, c: &mut Campaign, state: u8) {
    c.state = state;
    if state == WON {
        c.kept = kept(w);
    }
    let team = w.team_of(if state == WON { HUMAN } else { ENEMY }) as i32;
    w.winner = team;
    w.ev(EV_GAME_OVER, team, 0, 0, 0);
}

/// Ordres de l'adversaire, toutes les deux secondes : une unité sans ordre et loin de sa destination y retourne en
/// attaquant ce qu'elle croise ; les chasseurs changent de route quand le joueur a été vu ailleurs.
fn drive(w: &mut World, c: &mut Campaign) {
    if !w.tick.is_multiple_of(2 * SEC) {
        return;
    }
    c.foes.retain(|f| w.unit(f.id).is_some());
    let seen = c.seen;
    for f in c.foes.iter_mut() {
        let Some(s) = w.unit(f.id) else { continue };
        let moved = f.hunt && !within((f.x, f.y), seen, 10);
        if moved {
            (f.x, f.y) = seen;
        }
        if moved || (w.units.cold[s].orders.is_empty() && !within(cell(w, s), (f.x, f.y), 9)) {
            crate::units::clear_orders(w, s);
            let (x, y) = (f.x * TILE + TILE / 2, f.y * TILE + TILE / 2);
            w.units.cold[s].orders.push(Order::Move { x, y, gx: x, gy: y, attack: true, pace: 0, wait: 0 });
        }
    }
}

// ---------- sorties ----------

pub fn hash_into(w: &World, h: &mut crate::ser::Hasher) {
    let c = &w.campaign;
    if c.mission == 0 {
        return;
    }
    h.add(c.mission as u64 | (c.state as u64) << 8 | (c.foes.len() as u64) << 16 | (c.until as u64) << 32);
    for v in [c.gauge, c.front, c.seen.0, c.seen.1, c.repaired as i32, c.msgs.len() as i32] {
        h.add_i32(v);
    }
    for g in &c.goals {
        h.add(g.have as u32 as u64 | (g.done as u64) << 32 | (g.failed as u64) << 33);
    }
    for &v in &c.vals {
        h.add_i32(v);
    }
}

/// État de la mission pour l'interface (`campaign_info`, lu par packages/shared/src/campagne.ts, `parseCampaign`) ;
/// vide pour une partie ordinaire. Mots : mission, état, jauge, ticks avant l'échéance (-1 : aucune), front des cendres
/// (case ; -1 : aucun) ; puis quatre listes précédées de leur longueur : objectifs (fait, but, drapeaux 1 rempli,
/// 2 facultatif, 4 manqué), lieux (x, y, rayon, état), messages (tick, numéro), ce que le clan garde.
pub fn info(w: &World) -> Vec<i32> {
    let c = &w.campaign;
    if c.mission == 0 {
        return Vec::new();
    }
    let left = if c.until == 0 { -1 } else { c.until.saturating_sub(w.tick) as i32 };
    let mut v = vec![c.mission as i32, c.state as i32, c.gauge, left, if c.front < 0 { -1 } else { c.front / 256 }];
    v.push(c.goals.len() as i32);
    for g in &c.goals {
        v.extend([g.have, g.need, g.done as i32 | (g.optional as i32) << 1 | (g.failed as i32) << 2]);
    }
    v.push(c.marks.len() as i32);
    for m in &c.marks {
        v.extend([m.x, m.y, m.r, m.state as i32]);
    }
    v.push(c.msgs.len() as i32);
    for &(t, id) in &c.msgs {
        v.extend([t as i32, id]);
    }
    v.push(c.kept.len() as i32);
    v.extend(&c.kept);
    v
}
