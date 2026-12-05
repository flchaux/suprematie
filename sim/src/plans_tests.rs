//! Constructions prévues (fantômes) : déplacement d'un plan pas encore commencé (O_MOVE_PLANS, plans.rs).

use crate::data::*;
use crate::orders::{O_BUILD, O_MOVE_PLANS};
use crate::world::*;

fn params(np: usize, size: i32) -> Vec<i32> {
    let mut p = vec![4242, size, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p
}

/// Prépare une zone plate et vide.
fn flatten(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
}

/// Monde à un joueur, tout recherché, une zone plate à l'est du commandant ; renvoie le monde, l'identifiant du
/// commandant et le coin de la zone.
fn world() -> (World, i32, i32, i32) {
    let mut w = World::new(&params(2, 512));
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    let cmd = w.players[0].commander as i32;
    let (sx, sy) = w.map.starts[0];
    let (ax, ay) = (sx + 30, sy - 10);
    flatten(&mut w, ax - 2, ay - 2, ax + 40, ay + 30);
    (w, cmd, ax, ay)
}

fn builds(w: &World, cmd: i32) -> Vec<(i32, i32)> {
    let s = w.unit(cmd as u32).unwrap();
    w.units.cold[s].orders.iter().filter_map(|o| if let Order::Build { x, y, .. } = *o { Some((x, y)) } else { None }).collect()
}

fn move_cmd(p: i32, dx: i32, dy: i32, plans: &[(u16, i32, i32, u8)]) -> Vec<i32> {
    let mut o = vec![0, O_MOVE_PLANS, p, dx, dy, plans.len() as i32];
    for &(k, x, y, d) in plans {
        o.extend_from_slice(&[k as i32, x, y, d as i32]);
    }
    o[0] = o.len() as i32 - 1;
    o
}

/// Un plan déplacé : l'ordre du constructeur (en cours ou en file) et le fantôme à reconstruire prennent la
/// nouvelle case ; les autres plans restent ; le bâtiment est construit à la nouvelle place.
#[test]
fn moving_a_plan_moves_the_build_order_and_the_ghost() {
    let (mut w, cmd, ax, ay) = world();
    for (q, x) in [(0, ax), (1, ax + 10)] {
        w.step(&[9, O_BUILD, 0, q, B_DEPOT as i32, x, ay, 0, 1, cmd]);
    }
    w.ghosts.push(Ghost { owner: 0, kind: B_DEPOT, x: ax + 20, y: ay, dir: 0, recipe: RECIPE_NONE, taken: NONE });
    w.step(&[]);
    assert_eq!(crate::render::planned_builds(&w, 0).len(), 12, "trois plans");
    // le premier (ordre en cours) et le fantôme descendent de 8 cases ; le second ne bouge pas
    let plans = [(B_DEPOT, ax, ay, 0), (B_DEPOT, ax + 20, ay, 0)];
    assert_eq!(crate::plans::move_preview(&w, 0, 0, 8, &plans), vec![true, true]);
    w.step(&move_cmd(0, 0, 8, &plans));
    assert_eq!(builds(&w, cmd), vec![(ax, ay + 8), (ax + 10, ay)]);
    assert_eq!((w.ghosts[0].x, w.ghosts[0].y), (ax + 20, ay + 8));
    // un autre joueur ne déplace pas nos plans
    w.step(&move_cmd(1, 2, 0, &[(B_DEPOT, ax, ay + 8, 0)]));
    assert_eq!(builds(&w, cmd)[0], (ax, ay + 8));
    // le commandant construit à la nouvelle place
    let mut built = None;
    for _ in 0..3000 {
        w.step(&[]);
        let o = w.map.occ[w.map.idx(ax, ay + 8)];
        if o != 0 {
            built = Some(o);
            break;
        }
    }
    assert!(built.is_some(), "chantier posé à la nouvelle case");
    assert_eq!(w.map.occ[w.map.idx(ax, ay)], 0, "rien à l'ancienne");
}

/// La nouvelle place suit la règle de la pose : un plan qui tomberait sur un bâtiment ou hors de la carte reste
/// où il est (les autres du même ordre bougent) ; un plan dont le chantier est posé ne bouge plus.
#[test]
fn a_plan_moves_only_to_a_placeable_spot() {
    let (mut w, cmd, ax, ay) = world();
    let b = crate::buildings::place_building(&mut w, 0, B_DEPOT, ax + 4, ay + 12, 0).unwrap();
    crate::buildings::complete_building(&mut w, b);
    for (q, x) in [(0, ax), (1, ax + 10)] {
        w.step(&[9, O_BUILD, 0, q, B_DEPOT as i32, x, ay, 0, 1, cmd]);
    }
    w.step(&[]);
    let plans = [(B_DEPOT, ax, ay, 0), (B_DEPOT, ax + 10, ay, 0)];
    // ax + 4, ay + 12 : sur le dépôt posé ; ax + 14 : libre
    assert_eq!(crate::plans::move_preview(&w, 0, 4, 12, &plans), vec![false, true]);
    w.step(&move_cmd(0, 4, 12, &plans));
    assert_eq!(builds(&w, cmd), vec![(ax, ay), (ax + 14, ay + 12)]);
    // hors de la carte, ou déplacement nul : rien
    assert_eq!(crate::plans::move_preview(&w, 0, -10_000, 0, &plans[..1]), vec![false]);
    assert_eq!(crate::plans::move_preview(&w, 0, 0, 0, &plans[..1]), vec![false]);
    // plan inconnu (mauvaise direction) : rien
    assert_eq!(crate::plans::move_preview(&w, 0, 0, 3, &[(B_DEPOT, ax, ay, 1)]), vec![false]);
    // chantier posé : ce n'est plus un plan
    let mut started = false;
    for _ in 0..3000 {
        w.step(&[]);
        if w.map.occ[w.map.idx(ax, ay)] != 0 {
            started = true;
            break;
        }
    }
    assert!(started);
    assert_eq!(crate::plans::move_preview(&w, 0, 0, 3, &[(B_DEPOT, ax, ay, 0)]), vec![false]);
    let before = builds(&w, cmd);
    w.step(&move_cmd(0, 0, 3, &[(B_DEPOT, ax, ay, 0)]));
    assert_eq!(builds(&w, cmd), before);
}
