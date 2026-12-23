//! Tests des géants de fin de partie de la Souche (voir docs/spec/races.md, « Géants de la Souche ») : pilonneur (siège,
//! pondu par portées), ruche errante (forme supérieure de la matrone, pond des rongeurs en marchant), ver-gouffre (forme
//! supérieure du fouisseur, s'enterre et surgit sur toute une zone).

use crate::buildings::{complete_building, place_building, rebuild_power};
use crate::data::*;
use crate::fixed::TILE;
use crate::metamorphose as mm;
use crate::orders::{O_FACTORY_QUEUE, O_METAMORPH, O_MOVE};
use crate::world::*;
use crate::{essaim, ponte, souche};

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune, brouillard désactivé.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    w
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur 0 sur un terrain plat (jusqu'à 80 cases à l'est), un câble de `n` racines vers l'est ;
/// renvoie (graine-mère, x, y).
fn base(w: &mut World, n: i32) -> (usize, i32, i32) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - 16, hy - 16, hx + 80, hy + 20);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    for k in 0..n {
        let b = place_building(w, 0, B_ROOT, hx + 3 + k, hy + 1, 0).unwrap();
        complete_building(w, b);
    }
    rebuild_power(w);
    steps(w, 2);
    (heart, hx, hy)
}

fn fill(w: &mut World, b: usize, n: i32) {
    let net = w.buildings[b].net as usize;
    w.nets[net].seve = n;
    w.nets[net].sels = n;
    w.nets[net].eau = n;
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    slot_of(w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2))
}

fn units_of(w: &World, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == kind).collect()
}

/// Les trois géants passent par les voies existantes : le pilonneur est pondu par portées de trois, la ruche errante et
/// le ver-gouffre sortent d'une grande chrysalide (matrone, fouisseur) ; leurs recherches sont de leur palier ; la
/// mutation Colosses les renforce.
#[test]
fn the_giants_come_from_the_seed_heart_and_from_metamorphosis() {
    for (u, t) in [(U_POUNDER, T_S_POUNDERS), (U_HIVE, T_S_HIVES), (U_WORM, T_S_WORMS)] {
        let d = udef(u);
        assert!(d.bio && d.race == RACE_SOUCHE && d.tech == t, "{}", d.key);
        assert_eq!(TECHS[t as usize].race, RACE_SOUCHE);
        assert_eq!(TECHS[t as usize].tier, d.tier, "{}", d.key);
        assert!(d.tier >= 5, "{} : fin de partie", d.key);
    }
    assert_eq!(udef(U_POUNDER).litter, 3);
    assert_eq!(mm::target_of(U_MATRON), Some(U_HIVE));
    assert_eq!(mm::target_of(U_BURROWER), Some(U_WORM));
    assert_eq!((mm::chrysalis_of(U_HIVE), mm::chrysalis_of(U_WORM)), (U_CHRYSALIS_L, U_CHRYSALIS_L));
    assert_eq!(mm::target_of(U_HIVE), None);
    assert_eq!(mm::target_of(U_WORM), None);
    let mut w = game();
    w.players[0].set_tech(T_S_COLOSSI);
    for u in [U_POUNDER, U_HIVE, U_WORM] {
        assert_eq!((souche::hp_mult(&w, 0, u), souche::dmg_mult(&w, 0, u)), (1250, 125), "{}", udef(u).key);
    }
    // une portée de pilonneurs, puis une matrone en cocon qui sort ruche errante
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 8);
    fill(&mut w, h, 20_000);
    w.players[0].set_tech(T_S_POUNDERS);
    let r = w.building_ref(h) as i32;
    order(&mut w, 0, O_FACTORY_QUEUE, &[r, U_POUNDER as i32, 1]);
    steps(&mut w, ponte::incubation(U_POUNDER) + 200);
    assert_eq!(units_of(&w, U_POUNDER).len(), 3, "une portée de trois");
    let m = unit(&mut w, U_MATRON, 0, hx + 6, hy + 2);
    let id = w.unit_id(m);
    assert_eq!(mm::check(&w, m), Err(mm::R_TECH));
    w.players[0].set_tech(T_S_HIVES);
    // un géant exige une matrone de vétérance 3
    w.units.cold[m].lvl = 2;
    assert_eq!(mm::check(&w, m), Err(mm::R_LEVEL));
    w.units.cold[m].lvl = 3;
    order(&mut w, 0, O_METAMORPH, &[1, id as i32]);
    assert_eq!(w.units.kind[m], U_CHRYSALIS_L);
    steps(&mut w, mm::duration(U_HIVE) + 30);
    assert_eq!(w.units.kind[m], U_HIVE, "la ruche errante est sortie");
    assert_eq!(w.units.cold[m].children, 0, "aucun petit compté en sortant du cocon");
}

/// Le pilonneur abat les bâtiments de loin : il vise une tourelle lourde hors de sa portée à elle, avant le char qui
/// est plus près.
#[test]
fn the_pounder_shells_buildings_from_beyond_their_reach() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let (x, y) = (hx + 6, hy + 10);
    let p = unit(&mut w, U_POUNDER, 0, x, y);
    w.units.cold[p].stun = 0;
    w.players[1].set_tech(bdef(B_HEAVY_TURRET).tech);
    let t = place_building(&mut w, 1, B_HEAVY_TURRET, x + 55, y, 0).expect("tourelle ennemie");
    complete_building(&mut w, t);
    let tank = unit(&mut w, U_LIGHT_TANK, 1, x + 30, y + 8);
    w.units.cold[tank].stun = 10_000;
    let range = WEAPONS[W_POUNDER as usize].range;
    assert!(range > WEAPONS[bdef(B_HEAVY_TURRET).weapon as usize].range + 30, "hors de portée des tourelles");
    let full = w.buildings[t].hp;
    steps(&mut w, 400);
    assert!(w.units.alive[p] && w.units.hp[p] == w.max_hp(p), "la tourelle ne l'atteint pas");
    assert!(w.buildings[t].hp <= full - WEAPONS[W_POUNDER as usize].dmg, "la tourelle est pilonnée : {} / {full}", w.buildings[t].hp);
    assert_eq!(w.units.hp[tank], udef(U_LIGHT_TANK).hp, "le char, plus près, n'est pas visé");
}

/// La ruche errante pond un rongeur toutes les 4 s, loin de tout terreau, payé par le réseau de son joueur ; ses
/// petits l'escortent ; douze au plus en vie, un de remplacé quand l'un meurt ; sans réserve, elle attend.
#[test]
fn the_hive_lays_gnawers_as_it_walks() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 0);
    fill(&mut w, h, 5_000);
    let hive = unit(&mut w, U_HIVE, 0, hx + 60, hy + 5);
    let id = w.unit_id(hive);
    let young = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_GNAWER && w.units.cold[s].parent == id).collect::<Vec<_>>();
    let net = w.buildings[h].net as usize;
    let seve = w.nets[net].seve;
    steps(&mut w, essaim::HIVE_TICKS as u32 * 3 + 30);
    let first = young(&w);
    assert_eq!(first.len(), 3, "un rongeur toutes les 4 s");
    let cost = udef(U_GNAWER).cost.iter().find(|c| c.0 == SEVE).unwrap().1 as i32;
    assert!(w.nets[net].seve <= seve - 3 * cost + 10, "payés par le réseau : {} sur {seve}", w.nets[net].seve);
    for &s in &first {
        assert!(matches!(w.units.cold[s].orders.first(), Some(&Order::Assist { target }) if target == id), "il escorte sa ruche");
    }
    steps(&mut w, essaim::HIVE_TICKS as u32 * 14);
    assert_eq!(young(&w).len(), essaim::HIVE_MAX as usize, "douze au plus");
    assert_eq!(w.units.cold[hive].children, essaim::HIVE_MAX);
    // l'un meurt, un autre le remplace
    let s = young(&w)[0];
    crate::combat::damage_unit(&mut w, s, 10_000, 1);
    steps(&mut w, essaim::HIVE_TICKS as u32 + 20);
    assert_eq!(young(&w).len(), essaim::HIVE_MAX as usize, "remplacé");
    // sans réserve, plus de ponte
    for n in w.nets.iter_mut() {
        if n.owner == 0 {
            n.seve = 0;
        }
    }
    let s = young(&w)[0];
    crate::combat::damage_unit(&mut w, s, 10_000, 1);
    steps(&mut w, essaim::HIVE_TICKS as u32 * 3);
    assert_eq!(young(&w).len(), essaim::HIVE_MAX as usize - 1, "sans sève, elle attend");
}

/// Le ver-gouffre s'enterre à l'arrêt (invisible), surgit sur toute une zone avec un premier coup triple, et dévore ce
/// qu'il tue.
#[test]
fn the_chasm_worm_burrows_and_surges_over_a_whole_area() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let (x, y) = (hx + 50, hy + 5);
    let worm = unit(&mut w, U_WORM, 0, x, y);
    // 3 s à l'arrêt, la plongée, puis 3 s immobile sous terre
    steps(&mut w, 60 + essaim::WORM_DIVE + 2 + essaim::WORM_HIDE as u32);
    assert!(essaim::buried(&w, worm) && crate::combat::cloaked(&w, worm), "enterré après 3 s");
    w.units.hp[worm] = 10_000;
    let heavy = UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16;
    let foes: Vec<usize> = [(x + 4, y), (x + 4, y + 1), (x + 5, y)].iter().map(|&(fx, fy)| unit(&mut w, heavy, 1, fx, fy)).collect();
    for &f in &foes {
        w.units.cold[f].stun = 10_000;
    }
    let full = udef(heavy).hp;
    let mut k = 0;
    while foes.iter().all(|&f| w.units.hp[f] == full) && k < 40 + essaim::WORM_RISE {
        w.step(&[]);
        k += 1;
    }
    assert!(!essaim::buried(&w, worm), "il a surgi");
    // (morsure contre un char : 75 %, familles.rs)
    let triple = crate::familles::apply(W_WORM, crate::familles::Cat::Blinde, 3 * WEAPONS[W_WORM as usize].dmg);
    let hit = foes.iter().filter(|&&f| full - w.units.hp[f] >= triple).count();
    assert!(hit >= 2, "premier coup triple sur toute une zone : {hit} chars");
    // dévoreur : chaque char tué lui rend un quart de ses points de vie
    // (30 s au lieu de 20 : un char lourd a 140 % de ses PV depuis la puissance des paliers, 23 décembre 2026 ; les
    // trois sont broyés en 24 s)
    w.units.hp[worm] = 10_000;
    steps(&mut w, 600);
    assert!(foes.iter().all(|&f| !w.units.alive[f]), "les chars sont broyés");
    assert!(w.units.hp[worm] > 10_000, "il a dévoré : {}", w.units.hp[worm]);
}

/// Le ver-gouffre ne se déplace que sous terre : il plonge avant d'avancer (immobile pendant la plongée), avance sous
/// terre (visible : la terre se soulève), et remonte avant de mordre. Sur un simple ordre de déplacement, il passe sous
/// l'ennemi sans remonter.
#[test]
fn the_chasm_worm_only_moves_underground() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let (x, y) = (hx + 30, hy + 5);
    let worm = unit(&mut w, U_WORM, 0, x, y);
    let id = w.unit_id(worm);
    let (x0, y0) = (w.units.x[worm], w.units.y[worm]);
    let to = x0 + 30 * TILE;
    order(&mut w, 0, O_MOVE, &[0, to, y0, 1, id as i32, to, y0]);
    steps(&mut w, essaim::WORM_DIVE - 2);
    assert_eq!((w.units.x[worm], w.units.y[worm]), (x0, y0), "immobile pendant la plongée");
    assert!(!w.units.cold[worm].deployed && w.units.cold[worm].pack == essaim::W_DIVING);
    steps(&mut w, 40);
    assert!(essaim::underground(&w, worm), "sous terre");
    assert!(w.units.x[worm] > x0 + TILE, "il avance sous terre");
    assert!(!crate::combat::cloaked(&w, worm), "on le voit avancer");
    // un char ennemi sur son chemin : sur un simple déplacement, il passe dessous sans remonter
    let heavy = UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16;
    let fx = w.units.x[worm] / TILE + 3;
    let foe = unit(&mut w, heavy, 1, fx, y);
    w.units.cold[foe].stun = 10_000;
    let full = udef(heavy).hp;
    steps(&mut w, 40);
    assert!(essaim::underground(&w, worm) && w.units.hp[foe] == full, "il ne s'arrête pas");
    // arrivé, il attaque : il remonte (immobile), puis mord d'un coup triple
    let fid = w.unit_id(foe);
    order(&mut w, 0, crate::orders::O_ATTACK, &[0, fid as i32, 1, id as i32]);
    let mut k = 0;
    while w.units.cold[worm].pack != essaim::W_RISING && k < 200 {
        w.step(&[]);
        k += 1;
    }
    assert_eq!(w.units.cold[worm].pack, essaim::W_RISING, "il remonte pour mordre");
    assert_eq!(w.units.hp[foe], full, "pas de morsure sous terre");
    let mut k = 0;
    while w.units.hp[foe] == full && k < 40 {
        w.step(&[]);
        k += 1;
    }
    assert!(!w.units.cold[worm].deployed, "remonté");
    let cat = crate::familles::unit_category(w.units.kind[foe]);
    assert!(full - w.units.hp[foe] >= crate::familles::apply(W_WORM, cat, 3 * WEAPONS[W_WORM as usize].dmg), "premier coup triple");
    // la cible morte, il replonge au lieu de marcher
    w.units.hp[foe] = 1;
    let (sx, sy) = (w.units.x[worm], w.units.y[worm]);
    order(&mut w, 0, O_MOVE, &[0, x0, y0, 1, id as i32, x0, y0]);
    let mut k = 0;
    // (il se tourne d'abord sur place)
    while w.units.cold[worm].pack == 0 && k < 100 {
        w.step(&[]);
        assert_eq!((w.units.x[worm], w.units.y[worm]), (sx, sy), "pas un pas en surface");
        k += 1;
    }
    assert_eq!(w.units.cold[worm].pack, essaim::W_DIVING, "il replonge");
}

/// Démo « ver » : le ver plonge, file sous terre, remonte à portée du char et le mord (ticks donnés au scénario de
/// navigateur tools/e2e-ver.mjs).
#[test]
fn the_worm_demo_dives_travels_and_rises() {
    let mut w = crate::stress::ver_demo();
    let worm = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_WORM).unwrap();
    let heavy = UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16;
    let tank = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == heavy).unwrap();
    let full = w.units.hp[tank];
    let mut seen = [None; 4];
    for _ in 0..800 {
        w.step(&[]);
        let c = &w.units.cold[worm];
        let k = match (c.pack, c.deployed) {
            (essaim::W_DIVING, _) => 0,
            (0, true) => 1,
            (essaim::W_RISING, _) => 2,
            _ if w.units.hp[tank] < full => 3,
            _ => continue,
        };
        seen[k].get_or_insert(w.tick);
        if k == 3 {
            break;
        }
    }
    eprintln!("plonge, sous terre, remonte, mord : {seen:?}");
    let t: Vec<u32> = seen.iter().map(|t| t.expect("chaque étape")).collect();
    assert!(t.windows(2).all(|p| p[0] < p[1]), "{t:?}");
}
