//! Anciens : batailles simulées du vaisseau amiral contre les unités volantes et l'antiaérien de toutes les races (demandées
//! par l'utilisateur). Mesure à la main, hors de la suite de tests (tools/bench/batailles.ts la lance et la met en tableau) :
//!   node tools/cargo.mjs test --release mesure_des_batailles -- --ignored --nocapture
//!
//! Conditions : terrain plat, ou mer ouverte contre des navires. Le vaisseau amiral est seul, loin de sa Cité : soute à drones,
//! bouclier et compte pleins, six vaisseaux d'attaque à bord, hangars sur « Automatique ». Chaque camp a les recherches que
//! demande ce qu'il aligne, pas une de plus. Les adversaires partent en ligne à AWAY cases ; deux batailles, l'une en attaque
//! en mouvement vers lui, l'autre avec l'ordre de l'attaquer (clic droit sur lui), et c'est celle qui leur réussit le mieux qui
//! compte. Des bâtiments, c'est lui qui les attaque, en mouvement.
//!
//! Variables d'environnement : BATAILLE, adversaires `clé` (cherche le plus petit nombre qui détruit le vaisseau amiral) ou
//! `clé:nombre` (cette bataille seule), séparés par des virgules ; tous par défaut. BATAILLE_MAX, nombre d'adversaires au
//! plus. BATAILLE_SANS_DRONES : le vaisseau amiral n'en tire ni n'en fabrique.

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::*;
use crate::world::*;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// Distance de départ (cases), largeur de la ligne des adversaires (cases), durée au plus d'une bataille (ticks).
const AWAY: i32 = 60;
const FRONT: i32 = 48;
const LIMIT: u32 = 20 * 60 * 8;

/// Adversaire : type d'unité ou de bâtiment.
#[derive(Clone, Copy)]
enum Foe {
    Unit(u16),
    Building(u16),
}

impl Foe {
    fn of(key: &str) -> Option<Foe> {
        UNITS.iter().position(|u| u.key == key).map(|k| Foe::Unit(k as u16)).or_else(|| BUILDINGS.iter().position(|b| b.key == key).map(|k| Foe::Building(k as u16)))
    }
    fn key(self) -> &'static str {
        match self {
            Foe::Unit(k) => udef(k).key,
            Foe::Building(k) => bdef(k).key,
        }
    }
    fn race(self) -> u8 {
        match self {
            Foe::Unit(k) => udef(k).race,
            Foe::Building(k) => bdef(k).race,
        }
    }
    fn tech(self) -> u8 {
        match self {
            Foe::Unit(k) => udef(k).tech,
            Foe::Building(k) => bdef(k).tech,
        }
    }
    /// Peut-il toucher une unité qui vole (canons, ou drones de sa soute) ?
    fn hits_air(self) -> bool {
        let air = |i: usize| WEAPONS[i].mask & M_AIR != 0;
        match self {
            Foe::Unit(k) => udef(k).weapons.iter().any(|&i| air(i as usize)) || (munitions::bay(k).is_some() && air(W_DRONE)),
            Foe::Building(k) => bdef(k).weapon >= 0 && air(bdef(k).weapon as usize),
        }
    }
    /// Contre qui se battre : ce qui vole ou touche ce qui vole, et qu'un joueur aligne en nombre (ni commandants, ni pièces
    /// d'un autre engin, ni unités de la campagne et de la faune).
    fn all() -> Vec<Foe> {
        let units = (0..UNITS.len() as u16).filter(|&k| {
            let u = udef(k);
            (u.layer == Layer::Air || Foe::Unit(k).hits_air()) && !u.commander && !u.cost.is_empty() && crate::admin::spawnable(k as usize) && k != U_L_AMIRAL
        });
        let buildings = (0..BUILDINGS.len() as u16).filter(|&k| Foe::Building(k).hits_air() && !bdef(k).cost.is_empty());
        units.map(Foe::Unit).chain(buildings.map(Foe::Building)).collect()
    }
}

/// Réglages d'une série de batailles : nombre d'adversaires au plus, le vaisseau amiral a ses drones, les adversaires ont
/// l'ordre de l'attaquer (sinon, ils vont vers lui en attaque en mouvement).
#[derive(Clone, Copy)]
struct Rules {
    max: usize,
    drones: bool,
    target: bool,
}

/// Issue d'une bataille : `won`, l'adversaire a détruit le vaisseau amiral ; ticks ; points de vie et bouclier qui restent au
/// vaisseau amiral (‰ de son plein) ; adversaires perdus ; vaisseaux d'attaque perdus ; drones partis.
#[derive(Clone, Copy, Debug)]
struct Outcome {
    won: bool,
    ticks: u32,
    hp: i32,
    shield: i32,
    lost: usize,
    lames: usize,
    drones: i32,
}

/// La recherche `t` et tout ce qu'elle demande.
fn learn(w: &mut World, p: usize, t: u8) {
    if t == 0 || w.players[p].has_tech(t) {
        return;
    }
    for &q in TECHS[t as usize].prereq {
        learn(w, p, q);
    }
    w.players[p].set_tech(t);
}

/// Le milieu de la carte, plat, ou sous une mer profonde.
fn arena(w: &mut World, sea: bool) {
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    let (x0, y0, x1, y1) = (cx - 110, cy - 60, cx + 110, cy + 60);
    w.map.spots.retain(|s| s.x < x0 - 2 || s.x > x1 || s.y < y0 - 2 || s.y > y1);
    if sea {
        // (carte sans eau, donc sans niveau de la mer : il passe juste sous le sol plat)
        w.map.water_level = crate::map::FLAT_LAND - 4;
    }
    let h = if sea { w.map.water_level - 6 } else { crate::map::FLAT_LAND };
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = h;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
}

fn battle(foe: Foe, n: usize, rules: Rules) -> Outcome {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, foe.race() as i32]);
    w.place_start_buildings();
    w.infinite_grid = true;
    let sea = matches!(foe, Foe::Unit(k) if udef(k).layer == Layer::Naval);
    arena(&mut w, sea);
    learn(&mut w, 0, udef(U_L_AMIRAL).tech);
    learn(&mut w, 1, foe.tech());
    let (ax, ay) = ((w.map.w / 2 - AWAY / 2) * TILE, w.map.h / 2 * TILE);
    crate::admin::spawn(&mut w, U_L_AMIRAL as i32, 0, ax, ay, 1);
    let a = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_L_AMIRAL).unwrap();
    let id = w.unit_id(a);
    let max_shield = crate::ameliorations::unit_shield(&w, a).1;
    w.units.cold[a].shield = max_shield;
    w.units.cold[a].rack_hold = !rules.drones;
    w.units.cold[a].rack_pause = !rules.drones;
    // (sa Cité ne fabrique pas de drones : ceux que le compte paie sont les siens)
    for c in &mut w.cites {
        c.drone_pause = true;
    }
    let lames = w.units.cold[a].cargo.clone();
    let mut rack = w.units.cold[a].rack as i32;
    let full = rack;
    // la ligne des adversaires
    let mut units = Vec::new();
    let mut buildings = Vec::new();
    match foe {
        Foe::Unit(k) => {
            let step = (2 * udef(k).radius + TILE / 2).max(TILE);
            let cols = ((FRONT * TILE / step) as usize).clamp(1, n);
            for i in 0..n {
                let row = cols.min(n - i / cols * cols) as i32;
                let (x, y) = (ax + AWAY * TILE + (i / cols) as i32 * step, ay + (2 * (i % cols) as i32 + 1 - row) * step / 2);
                units.push(w.spawn_unit(k, 1, x, y));
            }
            for &u in &units {
                let s = slot_of(u);
                let o = if rules.target { Order::Attack { target: id } } else { Order::Move { x: ax, y: ay, gx: ax, gy: ay, attack: true, pace: 0, wait: 0 } };
                crate::units::clear_orders(&mut w, s);
                w.units.cold[s].orders.push(o);
                // (vaisseau des Anciens : armé de ses drones, comme à sa sortie des hangars)
                w.units.cold[s].rack = munitions::rack(&w, 1, k);
            }
        }
        Foe::Building(k) => {
            let step = bdef(k).size.0.max(bdef(k).size.1) as i32 + 1;
            let cols = (1..=n).find(|c| c * c >= n).unwrap_or(1);
            for i in 0..n {
                let (x, y) = (ax / TILE + AWAY + (i / cols) as i32 * step, ay / TILE + ((i % cols) as i32 - cols as i32 / 2) * step);
                let b = crate::buildings::place_building(&mut w, 1, k, x, y, 0).expect("bâtiment posé");
                crate::buildings::complete_building(&mut w, b);
                buildings.push(w.building_ref(b));
            }
            let to = Order::Move { x: ax + AWAY * TILE, y: ay, gx: ax + AWAY * TILE, gy: ay, attack: true, pace: 0, wait: 0 };
            w.units.cold[a].orders.push(to);
        }
    }
    let t0 = w.tick;
    let alive = |w: &World| units.iter().filter(|&&u| w.unit(u).is_some()).count() + buildings.iter().filter(|&&b| w.building(b).is_some_and(|b| w.buildings[b].alive)).count();
    loop {
        if w.tick % 20 == 0 {
            w.players[0].purse[MASSE as usize] = 5_000;
            w.players[0].purse[ENERGIE as usize] = 50_000;
        }
        let made = w.players[0].consumed[MASSE as usize] as i32 / munitions::DRONE_M;
        let left = alive(&w);
        let ship = w.unit(id).filter(|&s| w.units.hp[s] > 0);
        rack = ship.map_or(rack, |s| w.units.cold[s].rack as i32);
        if ship.is_none() || left == 0 || w.tick - t0 >= LIMIT {
            return Outcome {
                won: ship.is_none(),
                ticks: w.tick - t0,
                hp: ship.map_or(0, |s| (w.units.hp[s] as i64 * 1000 / w.max_hp(s) as i64) as i32),
                shield: ship.map_or(0, |s| (w.units.cold[s].shield as i64 * 1000 / max_shield.max(1) as i64) as i32),
                lost: n - left,
                lames: lames.iter().filter(|&&l| w.unit(l).is_none()).count(),
                drones: full + made - rack,
            };
        }
        w.step(&[]);
    }
}

/// Le plus petit nombre de `foe` qui détruit le vaisseau amiral (à un douzième près), et la bataille ; à `max`, il tient encore :
/// rien, et cette bataille-là.
fn needed(foe: Foe, rules: Rules) -> (Option<usize>, Outcome) {
    let (mut lo, mut hi) = (0, 1);
    let mut best = loop {
        let o = battle(foe, hi, rules);
        if o.won {
            break o;
        }
        if hi >= rules.max {
            return (None, o);
        }
        (lo, hi) = (hi, (hi * 2).min(rules.max));
    };
    while hi - lo > (hi / 12).max(1) {
        let mid = (lo + hi) / 2;
        let o = battle(foe, mid, rules);
        if o.won {
            (hi, best) = (mid, o);
        } else {
            lo = mid;
        }
    }
    (Some(hi), best)
}

/// Quatre croiseurs antiaériens, l'arme mobile qui porte le plus loin contre ce qui vole, ne le détruisent pas hors de portée
/// de ses armes (ils le faisaient, sans une perte).
#[test]
fn anti_air_cruisers_do_not_destroy_it_from_out_of_reach() {
    let o = battle(Foe::of("aa_cruiser").unwrap(), 4, Rules { max: 4, drones: true, target: false });
    assert!(!o.won && o.lost == 4, "{o:?}");
}

#[test]
#[ignore]
fn mesure_des_batailles() {
    let rules = Rules {
        max: std::env::var("BATAILLE_MAX").ok().and_then(|v| v.parse().ok()).unwrap_or(240),
        drones: std::env::var("BATAILLE_SANS_DRONES").is_err(),
        target: false,
    };
    let list: Vec<(Foe, Option<usize>)> = match std::env::var("BATAILLE") {
        Ok(v) if !v.is_empty() => v.split(',').map(|k| {
            let (key, n) = k.split_once(':').map_or((k, None), |(a, b)| (a, b.parse().ok()));
            (Foe::of(key).unwrap_or_else(|| panic!("adversaire inconnu : {key}")), n)
        }).collect(),
        _ => Foe::all().into_iter().map(|f| (f, None)).collect(),
    };
    let (next, out) = (AtomicUsize::new(0), Mutex::new(Vec::new()));
    std::thread::scope(|sc| {
        for _ in 0..4 {
            sc.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(&(foe, n)) = list.get(i) else { break };
                // (qui ne le touche pas ne le détruira jamais : une seule bataille)
                let n = n.or(if foe.hits_air() { None } else { Some(20) });
                let run = |target| {
                    let rules = Rules { target, ..rules };
                    let (need, o) = n.map_or_else(|| needed(foe, rules), |n| (Some(n), battle(foe, n, rules)));
                    (need, target, o)
                };
                // le moins d'adversaires, puis le moins de vie laissée au vaisseau amiral, puis la plus courte
                let mut best = run(false);
                if foe.hits_air() && matches!(foe, Foe::Unit(_)) {
                    let rank = |r: &(Option<usize>, bool, Outcome)| (r.0.unwrap_or(usize::MAX), r.2.hp, r.2.ticks);
                    let other = run(true);
                    if rank(&other) < rank(&best) {
                        best = other;
                    }
                }
                out.lock().unwrap().push((i, foe, best));
            });
        }
    });
    let mut out = out.into_inner().unwrap();
    out.sort_by_key(|r| r.0);
    // clé, touche l'air, nombre (0 : plus de `max`), ordre de l'attaquer, détruit, secondes, vie ‰, bouclier ‰, pertes,
    // vaisseaux d'attaque perdus, drones partis
    for (_, foe, (need, target, o)) in out {
        println!("BATAILLE\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}", foe.key(), foe.hits_air() as u8, need.unwrap_or(0), target as u8, o.won as u8, o.ticks / 20, o.hp, o.shield, o.lost, o.lames, o.drones);
    }
}
