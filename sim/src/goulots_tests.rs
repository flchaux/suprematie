//! Tests : ce que le tampon de rendu dit de l'état d'une machine, pour le calque des goulots du client
//! (drapeaux du mot 1 : 2 sans énergie, 32 entrée manquante, 64 sortie bloquée ; mot 7, bits 16-23 : l'objet
//! qui manque + 1).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::render::{render, BUILDING_WORDS, HEADER, PLAYER_WORDS, UNIT_WORDS};
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 80 && s.x <= 125 && s.y >= 80 && s.y <= 125));
    for y in 82..125 {
        for x in 82..125 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, 0, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

/// Drapeaux (mot 1, bits 20-27) et objet qui manque (mot 7, bits 16-23, moins 1 ; None : aucun) du bâtiment `b`.
fn state(w: &World, b: usize) -> (i32, Option<i32>) {
    let buf = render(w, 0, 0, w.map.w, w.map.h, 2, 0, false);
    let off = HEADER + buf[2] as usize * PLAYER_WORDS + buf[3] as usize * UNIT_WORDS;
    let r = w.building_ref(b) as i32;
    for i in 0..buf[4] as usize {
        let o = off + i * BUILDING_WORDS;
        if buf[o] == r {
            let m = (buf[o + 7] >> 16) & 0xff;
            return ((buf[o + 1] >> 20) & 0xff, if m > 0 { Some(m - 1) } else { None });
        }
    }
    panic!("bâtiment absent de l'image")
}

/// Un assembleur à qui il manque des câbles : entrée manquante, et l'image dit lequel ; en pause, plus rien.
#[test]
fn starved_crafter_names_missing_ingredient() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100);
    w.buildings[a].recipe = 6; // circuit : plaque de fer + 3 câbles
    w.buildings[a].inv[0] = 5; // des plaques, aucun câble
    for _ in 0..20 {
        w.step(&[]);
    }
    let (flags, missing) = state(&w, a);
    assert_eq!(flags & (32 | 64), 32, "entrée manquante : {flags:#x}");
    assert_eq!(missing, Some(CABLE as i32));
    // l'avancement d'une amélioration (bits 0-15) n'est pas touché
    w.buildings[a].enabled = false;
    let (flags, missing) = state(&w, a);
    assert_eq!(flags & (1 | 2 | 32 | 64), 0, "en pause : ni marche ni diagnostic");
    assert_eq!(missing, None);
}

/// Sortie bloquée : aucun objet n'est nommé.
#[test]
fn blocked_crafter_names_nothing() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100);
    w.buildings[a].recipe = 6;
    w.buildings[a].out = 40;
    w.step(&[]);
    let (flags, missing) = state(&w, a);
    assert_eq!(flags & (32 | 64), 64);
    assert_eq!(missing, None);
}

/// Usine terrestre : un composant qui manque est nommé ; à la limite d'unités, sa sortie est bloquée
/// (et non plus « entrée manquante »).
#[test]
fn factory_missing_component_or_unit_cap() {
    let mut w = world();
    let f = put(&mut w, B_LAND_FACTORY, 100, 100);
    let k = UNITS.iter().position(|u| u.factory == FactoryKind::Land && u.race == RACE_INDUS && u.litter == 0 && !u.cost.is_empty() && !u.commander).unwrap() as u16;
    w.buildings[f].queue.push((k, 1));
    for _ in 0..5 {
        w.step(&[]);
    }
    let (flags, missing) = state(&w, f);
    assert_eq!(flags & (32 | 64), 32, "{flags:#x}");
    assert_eq!(missing, Some(udef(k).cost[0].0 as i32));
    // tous les composants, mais plus de place sous la limite d'unités : sortie bloquée
    w.buildings[f].stash.resize(NUM_ITEMS, 0);
    for c in udef(k).cost {
        w.buildings[f].stash[c.0 as usize] = c.1 * 2;
    }
    w.players[0].unit_count = UNIT_CAP;
    w.step(&[]);
    assert!(!w.buildings[f].working);
    let (flags, missing) = state(&w, f);
    assert_eq!(flags & (32 | 64), 64, "{flags:#x}");
    assert_eq!(missing, None);
}

/// Laboratoire des Industriels avec une recherche, sans lots de données : le premier lot qui manque.
#[test]
fn lab_names_missing_pack() {
    let mut w = world();
    let l = put(&mut w, B_LAB, 100, 100);
    let t = (1..TECHS.len()).find(|&t| TECHS[t].race == RACE_INDUS && TECHS[t].tier >= 2).unwrap();
    w.players[0].research = t as _;
    w.buildings[l].inv[0] = 3; // des lots du premier palier, aucun du second
    w.step(&[]);
    let (flags, missing) = state(&w, l);
    assert_eq!(flags & 32, 32);
    assert_eq!(missing, Some(PACK1 as i32 + 1));
}

/// Souche : une frondaison coupée du réseau de racines est « sans énergie » (drapeau 2), comme une machine
/// sans courant ; reliée, elle ne l'est pas.
#[test]
fn souche_organ_out_of_network_is_unpowered() {
    let mut w = world();
    w.players[0].race = RACE_SOUCHE;
    let b = put(&mut w, B_LEAVES, 100, 100);
    w.buildings[b].net = 0;
    let (flags, _) = state(&w, b);
    assert_eq!(flags & 2, 2, "{flags:#x}");
    w.buildings[b].net = 1;
    let (flags, _) = state(&w, b);
    assert_eq!(flags & 2, 0, "{flags:#x}");
}
