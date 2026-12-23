//! Tests du brouillard de guerre dans l'image de rendu (render.rs) : ce que l'image d'un joueur porte de ce qu'il ne voit
//! pas.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Centre de la plaine des tests (cases), loin des départs.
const C: i32 = 256;

/// Partie à deux équipes adverses (Industriels), avec brouillard, plaine plate au centre de la carte.
fn world() -> World {
    let mut w = World::new(&[4244, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.infinite_grid = true;
    let (x0, y0, x1, y1) = (C - 30, C - 30, C + 30, C + 30);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    w.wear.resize(w.map.spots.len(), 0);
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

/// Nombre d'objets sur les tapis dans l'image du joueur `player` (-1 : spectateur) autour de la plaine.
fn items_in_frame(w: &World, player: i32) -> i32 {
    crate::render::render(w, C - 30, C - 30, C + 30, C + 30, 2, player, false)[5]
}

#[test]
fn enemy_belt_items_stay_hidden_under_fog() {
    let mut w = world();
    assert!(w.fog);
    // tapis du joueur 1 (équipe adverse) vers l'est, chargé de plaques de fer
    let mut first = usize::MAX;
    for x in C..C + 6 {
        let b = place_building(&mut w, 1, B_BELT1, x, C, 0).expect("pose du tapis");
        complete_building(&mut w, b);
        if first == usize::MAX {
            first = b;
        }
    }
    for _ in 0..40 {
        crate::belts::put_on_belt(&mut w, first, IRON_PLATE);
        w.step(&[]);
    }
    let t0 = w.team_of(0);
    assert!(crate::combat::building_unseen(&w, t0, first), "le joueur 0 ne voit pas le tapis");
    assert!(items_in_frame(&w, 1) > 0, "son joueur voit les objets de son tapis");
    assert!(items_in_frame(&w, -1) > 0, "un spectateur voit tout");
    assert_eq!(items_in_frame(&w, 0), 0, "sous le brouillard, le tapis ennemi n'est qu'un fantôme : pas d'objets");
    // une unité du joueur 0 à côté : le tapis est vu, ses objets aussi
    w.spawn_unit(U_LIGHT_TANK, 0, (C + 2) * TILE + TILE / 2, (C + 2) * TILE + TILE / 2);
    for _ in 0..10 {
        w.step(&[]);
    }
    assert!(!crate::combat::building_unseen(&w, t0, first));
    assert!(items_in_frame(&w, 0) > 0, "en vue directe, les objets du tapis ennemi se voient");
}
