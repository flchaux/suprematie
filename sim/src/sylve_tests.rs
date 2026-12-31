//! Tests de la Sylve errante (voir docs/spec/races.md, « Sylve errante ») : enracinement en graine-mère provisoire
//! (terreau, réseau, ponte), déracinement (ce qu'elle laisse dépérit en 2 min), biomes interdits, limite des
//! graines-mères, limite des Sylves, sauvegarde.

use crate::biomes::DESERT;
use crate::buildings::{complete_building, place_building, rebuild_power};
use crate::data::*;
use crate::essaim::{Q_ROOTING, Q_UPROOTING};
use crate::fixed::TILE;
use crate::orders::{O_DEPLOY, O_FACTORY_QUEUE, O_PACK};
use crate::sylve::{self, ROOT_TICKS, SYLVAN_MAX, UPROOT_TICKS, WITHER_TICKS};
use crate::world::*;
use crate::{ponte, souche};

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune ni brouillard ; Reine figée.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    let q = w.unit(w.players[0].commander).unwrap();
    w.units.cold[q].stun = 60_000;
    w.players[0].set_tech(T_S_SYLVANS);
    w
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur 0, terrain plat, dégagé et en prairie sur 60 cases à l'est ; renvoie (graine-mère, x, y).
fn base(w: &mut World) -> (usize, i32, i32) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - 12, hy - 20, hx + 60, hy + 20);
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
    prairie(w, hx, hy);
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    rebuild_power(w);
    steps(w, 2);
    (heart, hx, hy)
}

/// Prairie autour de la graine-mère (les biomes ne sont pas sauvegardés : à repeindre après une relecture).
fn prairie(w: &mut World, hx: i32, hy: i32) {
    for y in hy - 20..hy + 20 {
        for x in hx - 12..hx + 60 {
            let i = w.map.idx(x, y);
            w.biomes.cell[i] = crate::biomes::PRAIRIE;
        }
    }
}

/// Une Sylve du joueur 0 au centre de la case (tx, ty).
fn sylvan(w: &mut World, tx: i32, ty: i32) -> u32 {
    w.spawn_unit(U_SYLVAN, 0, tx * TILE + TILE / 2, ty * TILE + TILE / 2)
}

/// Bâtiments de Sylve du joueur 0.
fn rooted(w: &World) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SYLVAN).collect()
}

fn terreau(w: &World, x: i32, y: i32) -> bool {
    w.terreau[w.map.idx(x, y)] & 1 != 0
}

/// Enracinée, la Sylve devient une graine-mère provisoire : terreau autour d'elle, pôle d'un réseau à elle, ponte par
/// portées, dont les œufs puisent dans les autres réseaux du joueur quand le sien n'a rien.
#[test]
fn a_rooted_sylvan_makes_terreau_a_network_and_lays_litters() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w);
    let id = sylvan(&mut w, hx + 40, hy + 1);
    let s = w.unit(id).unwrap();
    assert!(!terreau(&w, hx + 40, hy + 1));
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    assert_eq!(w.units.cold[s].pack, Q_ROOTING, "elle s'enracine");
    steps(&mut w, ROOT_TICKS - 5);
    assert!(w.units.alive[s] && rooted(&w).is_empty(), "pas avant la fin de l'enracinement");
    steps(&mut w, 10);
    assert!(w.unit(id).is_none(), "la Sylve est devenue son bâtiment");
    let b = rooted(&w)[0];
    let bb = &w.buildings[b];
    assert!(bb.complete() && sylve::rooted_tree(bb));
    assert_eq!((bb.x, bb.y), (hx + 39, hy), "posée sous elle");
    // pôle d'un réseau à elle (rien ne la relie à la graine-mère), terreau de 7 × 7
    steps(&mut w, 10);
    let net = w.buildings[b].net;
    assert!(net != 0 && net != w.buildings[heart].net);
    assert!(terreau(&w, hx + 37, hy - 2) && terreau(&w, hx + 43, hy + 4));
    assert!(!terreau(&w, hx + 45, hy + 1));
    assert_eq!(souche::net_at(&w, 0, hx + 37, hy - 2), net);
    // une racine se pose collée à elle
    assert!(crate::buildings::can_place(&w, 0, B_ROOT, hx + 42, hy + 1, 0));
    // une sève par seconde
    let before = w.nets[net as usize].seve;
    steps(&mut w, 40);
    assert!(w.nets[net as usize].seve >= before + 2);
    // ponte : une portée de rongeurs ; son réseau est à sec, les œufs puisent dans celui de la graine-mère
    w.nets[net as usize].seve = 0;
    w.nets[net as usize].sels = 0;
    let hn = w.buildings[heart].net as usize;
    w.nets[hn].seve = 300;
    w.nets[hn].sels = 300;
    let bref = w.building_ref(b);
    order(&mut w, O_FACTORY_QUEUE, &[bref as i32, U_GNAWER as i32, 1]);
    steps(&mut w, 40);
    let eggs: Vec<usize> = (0..w.units.alive.len()).filter(|&e| w.units.alive[e] && ponte::is_egg(w.units.kind[e]) && w.units.cold[e].parent == bref).collect();
    assert_eq!(eggs.len(), batch(U_GNAWER) as usize, "une portée pondue par la Sylve");
    steps(&mut w, ponte::incubation(U_GNAWER) + 40);
    let gnawers = (0..w.units.alive.len()).filter(|&u| w.units.alive[u] && w.units.owner[u] == 0 && w.units.kind[u] == U_GNAWER).count();
    assert_eq!(gnawers, batch(U_GNAWER) as usize, "les œufs ont éclos, payés par l'autre réseau");
    // (son réseau n'a pas de sels : ils viennent tous de celui de la graine-mère)
    assert_eq!(w.nets[hn].sels, 300 - batch(U_GNAWER) as i32 * udef(U_GNAWER).cost[1].1 as i32);
}

/// Elle ne compte pas dans la limite des graines-mères : avec deux graines-mères et une Sylve enracinée, on en plante
/// encore une troisième.
#[test]
fn a_rooted_sylvan_does_not_count_against_the_seed_hearts() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w);
    let h2 = place_building(&mut w, 0, B_SEED_HEART, hx + 10, hy + 10, 0).unwrap();
    complete_building(&mut w, h2);
    let id = sylvan(&mut w, hx + 40, hy + 1);
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    steps(&mut w, ROOT_TICKS + 5);
    assert_eq!(rooted(&w).len(), 1);
    assert!(souche::can_place(&w, 0, B_SEED_HEART, hx + 20, hy - 15, 3, 3), "deux graines-mères et une Sylve : une troisième graine-mère se plante");
    // la Sylve enracinée ne se pose jamais comme un organe
    assert!(!crate::buildings::can_place(&w, 0, B_SYLVAN, hx + 50, hy - 10, 0));
}

/// Déracinée, la Sylve repart et ce qu'elle laisse dépérit en 2 min : plus de ponte ni de sève, puis il disparaît ; le
/// terreau que tient une racine qui y était collée reste, le reste redevient de l'herbe.
#[test]
fn uprooted_its_terreau_withers_in_two_minutes() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w);
    let id = sylvan(&mut w, hx + 40, hy + 1);
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    steps(&mut w, ROOT_TICKS + 5);
    let b = rooted(&w)[0];
    // une file de racines collée au nord de la Sylve
    for k in 0..4 {
        let r = place_building(&mut w, 0, B_ROOT, hx + 40, hy - 1 - k, 0).unwrap();
        complete_building(&mut w, r);
    }
    rebuild_power(&mut w);
    steps(&mut w, 10);
    let net = w.buildings[b].net as usize;
    w.nets[net].seve = 0;
    let bref = w.building_ref(b);
    order(&mut w, O_PACK, &[1, bref as i32]);
    let s = (0..w.units.alive.len()).find(|&u| w.units.alive[u] && w.units.kind[u] == U_SYLVAN).expect("la Sylve est ressortie");
    assert_eq!(w.units.cold[s].pack, Q_UPROOTING);
    assert!(sylve::withering(&w.buildings[b]) && w.buildings[b].charge == WITHER_TICKS);
    // immobile pendant le déracinement, puis libre
    let (x, y) = (w.units.x[s], w.units.y[s]);
    steps(&mut w, UPROOT_TICKS / 2);
    assert_eq!((w.units.x[s], w.units.y[s]), (x, y));
    steps(&mut w, UPROOT_TICKS);
    assert_eq!(w.units.cold[s].pack, 0);
    // plus de ponte ni de sève ; toujours un pôle (terreau) pendant le dépérissement
    order(&mut w, O_FACTORY_QUEUE, &[bref as i32, U_GNAWER as i32, 1]);
    assert!(w.buildings[b].queue.is_empty(), "ce qui dépérit ne pond pas");
    assert_eq!(souche::organ_rate(&w, b), (0, 0), "plus de sève");
    steps(&mut w, 60 * 20);
    assert!(w.buildings[b].alive && terreau(&w, hx + 43, hy + 4), "toujours un pôle");
    steps(&mut w, WITHER_TICKS - 60 * 20 - UPROOT_TICKS * 3 / 2 + 40);
    assert!(!w.buildings[b].alive, "disparu au bout de 2 min");
    steps(&mut w, 10);
    assert!(!terreau(&w, hx + 43, hy + 4), "le terreau de la Sylve seule redevient de l'herbe");
    assert!(terreau(&w, hx + 41, hy - 3), "celui des racines reste");
}

/// Déracinée pendant une pause, puis enracinée de nouveau sur ce qu'elle avait laissé : elle n'est plus en pause (la pause
/// est partie avec sa file).
#[test]
fn a_sylvan_back_on_its_stump_is_not_paused() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w);
    let id = sylvan(&mut w, hx + 40, hy + 1);
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    steps(&mut w, ROOT_TICKS + 5);
    let b = rooted(&w)[0];
    let bref = w.building_ref(b) as i32;
    order(&mut w, crate::orders::O_SET_PAUSE, &[1, 1, bref]);
    assert!(crate::buildings::paused(&w.buildings[b]));
    order(&mut w, O_PACK, &[1, bref]);
    steps(&mut w, UPROOT_TICKS + 5);
    let s = (0..w.units.alive.len()).find(|&u| w.units.alive[u] && w.units.kind[u] == U_SYLVAN).expect("la Sylve est ressortie");
    let (cx, cy) = w.buildings[b].center();
    (w.units.x[s], w.units.y[s]) = (cx, cy);
    let id = w.unit_id(s) as i32;
    order(&mut w, O_DEPLOY, &[1, id]);
    steps(&mut w, ROOT_TICKS + 5);
    assert_eq!(rooted(&w), vec![b], "au même endroit");
    assert!(!sylve::withering(&w.buildings[b]) && !crate::buildings::paused(&w.buildings[b]));
}

/// Ni dans le désert, ni sur les terres volcaniques (sauf terraformés) : l'ordre est refusé et la Sylve reste en marche.
#[test]
fn a_sylvan_does_not_root_in_a_forbidden_biome() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w);
    for y in hy - 8..hy + 10 {
        for x in hx + 34..hx + 48 {
            let i = w.map.idx(x, y);
            w.biomes.cell[i] = DESERT;
        }
    }
    let id = sylvan(&mut w, hx + 40, hy + 1);
    let s = w.unit(id).unwrap();
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    assert_eq!(w.units.cold[s].pack, 0, "refusé");
    assert!(w.events.chunks(5).any(|e| e[0] == crate::transhumants::EV_DEPLOY_FAILED && e[4] == U_SYLVAN as i32));
    steps(&mut w, ROOT_TICKS + 5);
    assert!(w.unit(id).is_some() && rooted(&w).is_empty());
    // terraformée, la case redevient possible
    for y in hy - 8..hy + 10 {
        for x in hx + 34..hx + 48 {
            let i = w.map.idx(x, y);
            crate::biomes::terraform(&mut w, i, 0);
        }
    }
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    steps(&mut w, ROOT_TICKS + 5);
    assert_eq!(rooted(&w).len(), 1);
}

/// SYLVAN_MAX au plus par joueur, en marche, enracinées ou dans un œuf, file des graines-mères comprise ; une Sylve est
/// pondue seule (portée d'un œuf).
#[test]
fn two_sylvans_at_most() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w);
    let hn = w.buildings[heart].net as usize;
    w.nets[hn].unlimited = true;
    sylvan(&mut w, hx + 40, hy + 1);
    let href = w.building_ref(heart);
    order(&mut w, O_FACTORY_QUEUE, &[href as i32, U_SYLVAN as i32, 5]);
    let queued: u16 = w.buildings[heart].queue.iter().filter(|q| q.0 == U_SYLVAN).map(|q| q.1).sum();
    assert_eq!(queued as usize, SYLVAN_MAX - 1, "une en marche : une seule de plus en file");
    steps(&mut w, 60);
    let eggs: Vec<usize> = (0..w.units.alive.len()).filter(|&e| w.units.alive[e] && ponte::content(&w, e) == Some(U_SYLVAN)).collect();
    assert_eq!(eggs.len(), 1, "une portée d'un seul œuf");
    assert_eq!(w.units.kind[eggs[0]], U_EGG_L);
    assert_eq!(sylve::count(&w, 0), SYLVAN_MAX);
    order(&mut w, O_FACTORY_QUEUE, &[href as i32, U_SYLVAN as i32, 1]);
    assert!(w.buildings[heart].queue.iter().all(|q| q.0 != U_SYLVAN), "limite atteinte");
}

/// Une partie relue pendant l'enracinement, puis pendant le dépérissement, continue à l'identique.
#[test]
fn rooting_and_withering_survive_a_save() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w);
    let id = sylvan(&mut w, hx + 40, hy + 1);
    order(&mut w, O_DEPLOY, &[1, id as i32]);
    steps(&mut w, ROOT_TICKS / 2);
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    prairie(&mut r, hx, hy);
    for _ in 0..ROOT_TICKS {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(w.hash(), r.hash());
    assert_eq!(rooted(&r).len(), 1);
    let b = rooted(&w)[0];
    let bref = w.building_ref(b) as i32;
    order(&mut w, O_PACK, &[1, bref]);
    order(&mut r, O_PACK, &[1, bref]);
    steps(&mut w, 200);
    steps(&mut r, 200);
    let mut r2 = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    prairie(&mut r2, hx, hy);
    assert_eq!(r2.buildings[b].charge, w.buildings[b].charge);
    assert!(sylve::withering(&r2.buildings[b]));
    for _ in 0..WITHER_TICKS {
        w.step(&[]);
        r2.step(&[]);
    }
    assert_eq!(w.hash(), r2.hash());
    assert!(!r2.buildings[b].alive);
}
