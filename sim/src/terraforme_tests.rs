//! Tests des biomes interdits à la Souche et de la terraformation (biomes.rs) : pose, herbe, terreau,
//! graine-mère qui change le désert en prairie autour d'elle, sauvegarde.

use crate::biomes::{self, DESERT, PRAIRIE, VOLCAN};
use crate::buildings::{can_place, can_place_line, complete_building, place_building, rebuild_power};
use crate::data::*;
use crate::soil;
use crate::world::*;

/// Partie Souche (joueur 0) contre Souche (joueur 1), sans faune ni brouillard ; Reines figées.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_SOUCHE as i32]);
    w.place_start_buildings();
    for p in 0..2 {
        let q = w.unit(w.players[p].commander).unwrap();
        w.units.cold[q].stun = 60_000;
    }
    w
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur, sur un terrain plat et dégagé de `r` cases tout autour ; renvoie (indice, x, y).
fn base(w: &mut World, p: u8, r: i32) -> (usize, i32, i32) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == p && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - r, hy - r, hx + r + 3, hy + r + 3);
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
    (heart, hx, hy)
}

/// Le biome `b` sur le rectangle [x0, x1[ × [y0, y1[.
fn paint(w: &mut World, b: u8, x0: i32, y0: i32, x1: i32, y1: i32) {
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.biomes.cell[i] = b;
        }
    }
}

/// Graine-mère qui ne terraforme plus (son curseur au bout) : pour tester les règles seules.
fn freeze(w: &mut World, heart: usize) {
    w.buildings[heart].terra = biomes::order_len(biomes::HEART_MAX_R) as u16;
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("{} en ({x}, {y})", bdef(kind).key));
    complete_building(w, b);
    rebuild_power(w);
    b
}

#[test]
fn the_souche_does_not_grow_in_the_desert_nor_on_volcanic_land() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w, 0, 30);
    freeze(&mut w, heart);
    steps(&mut w, 2);
    // à l'est de la graine-mère (x ≥ hx + 6) : désert ; au sud (y ≥ hy + 6) : terres volcaniques
    paint(&mut w, DESERT, hx + 6, hy - 30, hx + 34, hy + 34);
    paint(&mut w, VOLCAN, hx - 30, hy + 6, hx + 6, hy + 34);
    w.terreau.clear();
    soil::ensure(&mut w);
    // une file de racines vers l'est : posable jusqu'au bord du désert, pas au-delà
    let line: Vec<(i32, i32, u8)> = (hx + 3..hx + 10).map(|x| (x, hy + 1, 0)).collect();
    let ok = can_place_line(&w, 0, B_ROOT, &line);
    assert_eq!(ok, vec![true, true, true, false, false, false, false], "{ok:?}");
    // organes : sur le terreau, mais jamais sur une case interdite (même à moitié)
    put(&mut w, 0, B_ROOT, hx + 3, hy + 1);
    put(&mut w, 0, B_ROOT, hx + 4, hy + 1);
    put(&mut w, 0, B_ROOT, hx + 5, hy + 1);
    assert!(can_place(&w, 0, B_LEAVES, hx + 3, hy - 1, 0));
    assert!(!can_place(&w, 0, B_LEAVES, hx + 5, hy - 1, 0), "une frondaison à cheval sur le désert");
    assert!(!can_place(&w, 0, B_BOREHOLE, hx + 8, hy - 8, 0), "pas de forage dans le désert");
    assert!(!can_place(&w, 0, B_ROOT, hx + 1, hy + 3, 0) || w.biomes.cell[w.map.idx(hx + 1, hy + 3)] != VOLCAN);
    // le terreau ne s'étend pas sur les cases interdites, même dans la zone d'une racine
    let i = w.map.idx(hx + 7, hy + 1);
    assert_eq!(w.terreau[i] & 1, 0, "pas de terreau dans le désert");
    assert_eq!(crate::souche::net_at(&w, 0, hx + 7, hy + 1), 0);
    assert_ne!(w.terreau[w.map.idx(hx + 5, hy + 2)] & 1, 0);
    // pas d'herbe à manger dans le désert : seulement à l'ouest et au nord
    let grass = soil::grass_left(&w, hx + 5, hy + 1, 1, 1, 8);
    let mut w2 = game();
    let (h2, _, _) = base(&mut w2, 0, 30);
    freeze(&mut w2, h2);
    steps(&mut w2, 2);
    for x in hx + 3..hx + 6 {
        put(&mut w2, 0, B_ROOT, x, hy + 1);
    }
    let all = soil::grass_left(&w2, hx + 5, hy + 1, 1, 1, 8);
    assert!(grass * 2 < all, "herbe autour du bord du désert : {grass} sur {all}");
    // une graine-mère se plante dans le désert (hors départ)
    assert!(can_place(&w, 0, B_SEED_HEART, hx + 16, hy - 12, 0));
}

#[test]
fn other_races_ignore_the_biomes() {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0]);
    w.place_start_buildings();
    let (sx, sy) = w.map.starts[0];
    for y in sy - 30..sy + 30 {
        for x in sx - 30..sx + 30 {
            let i = w.map.idx(x, y);
            w.biomes.cell[i] = DESERT;
        }
    }
    let ok = (sy - 20..sy + 20).any(|y| (sx - 20..sx + 20).any(|x| can_place(&w, 0, B_EXTRACTOR, x, y, 0) || can_place(&w, 0, B_ASSEMBLER1, x, y, 0)));
    assert!(ok, "les Industriels posent dans le désert");
}

#[test]
fn a_terraformed_cell_is_prairie_for_good() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w, 0, 30);
    freeze(&mut w, heart);
    steps(&mut w, 2);
    paint(&mut w, DESERT, hx + 6, hy - 30, hx + 34, hy + 34);
    w.terreau.clear();
    soil::ensure(&mut w);
    for x in hx + 3..hx + 6 {
        put(&mut w, 0, B_ROOT, x, hy + 1);
    }
    let i = w.map.idx(hx + 6, hy + 1);
    assert!(biomes::forbidden(&w, i));
    assert!(!can_place(&w, 0, B_ROOT, hx + 6, hy + 1, 0));
    assert_eq!(w.terreau[i] & 1, 0);
    biomes::terraform(&mut w, i, 0);
    assert!(!biomes::forbidden(&w, i));
    assert_eq!(biomes::effective(&w, i), PRAIRIE);
    assert_eq!(w.terra_n, 1);
    // le terreau de la racine voisine s'y étend aussitôt, et on y pose
    assert_ne!(w.terreau[i] & 1, 0);
    assert!(can_place(&w, 0, B_ROOT, hx + 6, hy + 1, 0));
    let kept = w.terreau.clone();
    w.terreau.clear();
    soil::ensure(&mut w);
    assert!(kept == w.terreau, "terreau tenu à jour différent du terreau recalculé");
}

#[test]
fn the_seed_heart_terraforms_quickly_then_slowly() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w, 0, 60);
    // tout le pays du joueur 0 est du désert : il y est né
    paint(&mut w, DESERT, hx - 60, hy - 60, hx + 63, hy + 63);
    w.buildings[heart].terra = 0;
    w.terreau.clear();
    let (cx, cy) = (hx + 1, hy + 1);
    let done = |w: &World, r: i32| {
        let (mut n, mut all) = (0, 0);
        for y in cy - r..=cy + r {
            for x in cx - r..=cx + r {
                if (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r {
                    all += 1;
                    n += (!biomes::forbidden(w, w.map.idx(x, y))) as i32;
                }
            }
        }
        (n, all)
    };
    // la première seconde : le terreau de départ et ses abords
    steps(&mut w, 21);
    let (n, all) = done(&w, 4);
    assert_eq!(n, all, "rayon de 4 cases en une seconde");
    let i = w.map.idx(hx + 4, hy + 1);
    assert_ne!(w.terreau[i] & 1, 0, "le terreau de départ revient");
    // vite jusqu'à 32 cases : en moins d'une minute
    steps(&mut w, 20 * 60);
    let (n, all) = done(&w, biomes::HEART_FAST_R - 1);
    assert_eq!(n, all, "rayon rapide en une minute");
    let fast = w.terra_n;
    // puis lentement : 2 cases par seconde
    steps(&mut w, 20 * 30);
    let slow = w.terra_n - fast;
    assert!((50..=70).contains(&slow), "{slow} cases en 30 s");
    // jamais au-delà du rayon maximal, et pas chez l'autre joueur
    let (far, _) = done(&w, biomes::HEART_MAX_R + 4);
    let (near, _) = done(&w, biomes::HEART_MAX_R);
    assert_eq!(far, near);
    for (i, &t) in w.terra.iter().enumerate() {
        assert!(t == 0 || t == 1, "case {i} terraformée par {t}");
    }
    // on pose maintenant dans l'ancien désert
    put(&mut w, 0, B_ROOT, hx + 3, hy + 1);
    assert!(can_place(&w, 0, B_LEAVES, hx + 4, hy - 2, 0));
}

#[test]
fn a_seed_heart_planted_in_the_desert_terraforms_once_grown() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w, 0, 50);
    freeze(&mut w, heart);
    paint(&mut w, DESERT, hx + 20, hy - 50, hx + 53, hy + 53);
    let h2 = place_building(&mut w, 0, B_SEED_HEART, hx + 30, hy, 0).expect("graine-mère dans le désert");
    steps(&mut w, 100);
    assert_eq!(w.terra_n, 0, "elle ne terraforme pas tant qu'elle pousse");
    complete_building(&mut w, h2);
    rebuild_power(&mut w);
    steps(&mut w, 100);
    assert!(w.terra_n > 100, "{}", w.terra_n);
    assert!(!biomes::forbidden(&w, w.map.idx(hx + 31, hy + 1)));
}

#[test]
fn terraformed_cells_are_saved_and_older_saves_load_without_them() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0, 40);
    paint(&mut w, VOLCAN, hx - 40, hy - 40, hx + 43, hy + 43);
    steps(&mut w, 200);
    assert!(w.terra_n > 300);
    let bytes = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&bytes).expect("relue");
    assert_eq!(r.terra, w.terra);
    assert_eq!(r.terra_n, w.terra_n);
    // les biomes ne sont pas sauvegardés : ceux de la carte reviennent (on repeint comme avant)
    paint(&mut r, VOLCAN, hx - 40, hy - 40, hx + 43, hy + 43);
    let heart = |w: &World| (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SEED_HEART).unwrap();
    assert_eq!(r.buildings[heart(&r)].terra, w.buildings[heart(&w)].terra);
    for _ in 0..100 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(w.hash(), r.hash());
    assert_eq!(r.terra_n, w.terra_n);
    // format 17 : ni cases terraformées, ni curseur
    let old = crate::save::restore(&crate::save::write(&w, 17, &[])).expect("version 17");
    assert!(old.terra.is_empty() && old.terra_n == 0);
    assert_eq!(old.buildings[heart(&old)].terra, 0);
}

#[test]
fn the_terraformer_turns_its_radius_into_prairie_cell_by_cell_and_pays_for_each() {
    let mut w = game();
    let (heart, hx, hy) = base(&mut w, 0, 40);
    freeze(&mut w, heart);
    steps(&mut w, 2);
    // désert à l'est, au-delà de 6 cases de la graine-mère
    paint(&mut w, DESERT, hx + 7, hy - 40, hx + 43, hy + 43);
    w.terreau.clear();
    soil::ensure(&mut w);
    let t = put(&mut w, 0, B_TERRAFORMER, hx + 4, hy - 1);
    let net = w.buildings[t].net;
    assert_ne!(net, 0);
    let (cx, cy) = (hx + 5, hy);
    // de quoi payer 10 cases
    w.nets[net as usize].seve = 10 * biomes::TERRAFORMER_SEVE;
    w.nets[net as usize].eau = 10 * biomes::TERRAFORMER_EAU;
    let used = w.players[0].consumed[EAU as usize];
    let spent = w.players[0].consumed[SEVE as usize];
    steps(&mut w, 20 * 14);
    // chaque case payée (la graine-mère remplit aussi un peu le réseau : sève et source d'eau)
    assert!((10..=14).contains(&w.terra_n), "{} cases", w.terra_n);
    assert_eq!(w.players[0].consumed[EAU as usize] - used, w.terra_n * biomes::TERRAFORMER_EAU as u32);
    assert!(w.players[0].consumed[SEVE as usize] - spent >= w.terra_n * biomes::TERRAFORMER_SEVE as u32);
    // la plus proche d'abord : le front avance depuis le terraformeur
    let mut far = 0;
    for (i, &v) in w.terra.iter().enumerate() {
        if v != 0 {
            let (x, y) = (i as i32 % w.map.w, i as i32 / w.map.w);
            far = far.max((x - cx) * (x - cx) + (y - cy) * (y - cy));
        }
    }
    assert!(far <= 5 * 5, "front à {far} cases² du terraformeur");
    // sans sève ni eau, il attend ; payé, il reprend au rythme de 2 cases par seconde
    let before = w.terra_n;
    for _ in 0..100 {
        w.nets[net as usize].eau = 0;
        w.step(&[]);
    }
    assert_eq!(w.terra_n, before, "sans eau, il attend");
    w.nets[net as usize].unlimited = true;
    // l'armée de son joueur manque d'eau : elle passe d'abord
    for _ in 0..100 {
        w.players[0].thirst.dry = 5;
        w.step(&[]);
    }
    assert_eq!(w.terra_n, before, "l'armée a soif, il attend");
    w.players[0].thirst.dry = 0;
    steps(&mut w, 20 * 10);
    assert!((before + 8..=before + 12).contains(&w.terra_n), "{} puis {} : une case par seconde", before, w.terra_n);
    // jusqu'au bout de son rayon, pas au-delà, puis il le dit une fois
    let mut ended = 0;
    for _ in 0..20 * 900 {
        w.step(&[]);
        ended += w.events.chunks(5).filter(|e| e[0] == biomes::EV_TERRAFORMED).count();
    }
    assert_eq!(ended, 1);
    for (i, &v) in w.terra.iter().enumerate() {
        if v != 0 {
            let (x, y) = (i as i32 % w.map.w, i as i32 / w.map.w);
            assert!((x - cx) * (x - cx) + (y - cy) * (y - cy) <= biomes::TERRAFORMER_R * biomes::TERRAFORMER_R);
        }
    }
    let i = w.map.idx(cx + 15, cy);
    assert!(!biomes::forbidden(&w, i));
    assert!(biomes::forbidden(&w, w.map.idx(cx + 20, cy)));
    // définitif : le terraformeur détruit, la prairie reste
    let n = w.terra_n;
    crate::buildings::remove_building(&mut w, t, false);
    steps(&mut w, 40);
    assert_eq!(w.terra_n, n);
    assert!(!biomes::forbidden(&w, i));
    let line: Vec<(i32, i32, u8)> = (hx + 3..hx + 12).map(|x| (x, hy + 1, 0)).collect();
    assert!(can_place_line(&w, 0, B_ROOT, &line).iter().all(|&ok| ok), "une file de racines dans l'ancien désert");
}

#[test]
fn the_desert_demo_has_two_terraformers_at_work() {
    let mut w = crate::stress::desert_demo();
    let tf: Vec<usize> = (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_TERRAFORMER && w.buildings[b].complete()).collect();
    assert_eq!(tf.len(), 2);
    let before = w.terra_n;
    steps(&mut w, 20 * 5);
    assert!(w.terra_n >= before + 8, "{before} puis {}", w.terra_n);
}
