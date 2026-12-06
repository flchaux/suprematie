//! Tests : portée du cracheur (Souche) selon sa vétérance (data::spitter_weapon, ameliorations::weapons_of).

use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 68 && s.x <= 150 && s.y >= 68 && s.y <= 150));
    for y in 70..150 {
        for x in 70..150 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

/// Recrue : 16 cases (moins que sa vision, 22) ; 2 de plus par niveau, 26 au niveau 5 (sa portée d'avant).
#[test]
fn the_spitter_range_grows_with_veterancy() {
    let mut w = world();
    let id = w.spawn_unit(U_SPITTER, 0, 100 * TILE, 100 * TILE);
    let s = w.unit(id).unwrap();
    assert!(WEAPONS[spitter_weapon(0) as usize].range < udef(U_SPITTER).vision);
    for lvl in 0..=MAX_LVL {
        w.units.cold[s].lvl = lvl;
        let (v, n) = crate::ameliorations::weapons_of(&w, s);
        assert_eq!(n, 1);
        let wd = &WEAPONS[v[0] as usize];
        assert_eq!(wd.range, 16 + 2 * lvl as i32, "niveau {lvl}");
        assert_eq!(crate::ameliorations::attack_range(&w, s, NONE), wd.range);
        // la même arme sinon : dégâts, cadence, zone, portée minimale, famille, flaque d'acide
        let base = &WEAPONS[W_SPITTER as usize];
        assert_eq!((wd.dmg, wd.cooldown, wd.aoe, wd.min_range, wd.mask), (base.dmg, base.cooldown, base.aoe, base.min_range, base.mask));
        assert!(is_spitter_weapon(v[0]));
        assert_eq!(crate::familles::family(v[0]), crate::familles::family(W_SPITTER));
    }
    assert!(!is_spitter_weapon(W_GREAT_SPIT) && !is_spitter_weapon(W_SPITTER_VET + MAX_LVL));
}

/// En jeu : un char à 20 cases est hors de portée d'une recrue, à portée d'un cracheur de niveau 3 (22 cases).
#[test]
fn a_veteran_spitter_outranges_a_recruit() {
    for (lvl, fires) in [(0u8, false), (3, true)] {
        let mut w = world();
        let sp = w.spawn_unit(U_SPITTER, 0, 100 * TILE, 100 * TILE);
        let s = w.unit(sp).unwrap();
        w.units.cold[s].lvl = lvl;
        let tank = w.spawn_unit(U_LIGHT_TANK, 1, 120 * TILE, 100 * TILE);
        let t = w.unit(tank).unwrap();
        w.units.cold[t].stun = 10_000;
        let full = w.units.hp[t];
        for _ in 0..200 {
            w.step(&[]);
        }
        // la recrue ne s'approche pas d'elle-même (pas d'ordre) : elle reste hors de portée
        let hit = w.unit(tank).is_none_or(|t| w.units.hp[t] < full);
        assert_eq!(hit, fires, "niveau {lvl}");
    }
}
