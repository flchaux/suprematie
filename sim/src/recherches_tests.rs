//! Tests : ensemble des recherches acquises (`world::Techs`, 256 recherches ; deux masques de 64 bits, 128
//! recherches, jusqu'au format 19 des sauvegardes).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::orders::*;
use crate::world::*;

/// Un Transhumant (joueur 0) et un Industriel, terrain plat autour du départ du joueur 0, électricité partout.
fn base() -> (World, i32, i32) {
    let mut w = World::new(&[4343, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    let (sx, sy) = w.map.starts[0];
    let (x0, y0, x1, y1) = (sx - 30, sy - 30, sx + 30, sy + 30);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass_with(x, y, w.map.occ[i] != 0);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.infinite_grid = true;
    w.power_dirty = true;
    (w, sx - 15, sy + 15)
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Une recherche d'indice supérieur à 127 se met en file, se fait au laboratoire, passe dans le tampon de rendu et
/// dans la sauvegarde ; la suivante, mise en file derrière elle, s'enchaîne.
#[test]
fn a_research_above_127_is_queued_done_shown_and_saved() {
    let (mut w, x, y) = base();
    assert!(TECHS.len() > 128, "il faut une recherche au-delà de 127");
    assert!(T_T_SENSORS > 127 && T_T_FAST_TRANSFER > 127);
    let lab = place_building(&mut w, 0, B_T_LAB, x, y, 0).expect("laboratoire");
    complete_building(&mut w, lab);
    // prérequis : Équipement de guerre (86, mot 1) et Électronique nomade (60, mot 0) ; Modules aménagés (81)
    for t in [T_T_GEAR, T_T_ELECTRONICS, T_T_FITTINGS] {
        w.players[0].set_tech(t);
    }
    assert!(!w.players[0].has_tech(T_T_SENSORS));
    order(&mut w, O_RESEARCH_QUEUE, &[T_T_SENSORS as i32]);
    order(&mut w, O_RESEARCH_QUEUE, &[T_T_FAST_TRANSFER as i32]);
    assert_eq!(w.players[0].research, T_T_SENSORS, "en cours");
    assert_eq!(w.players[0].research_queue, vec![T_T_FAST_TRANSFER], "en file derrière");
    // une seule unité de recherche à faire
    w.players[0].tech_progress[T_T_SENSORS as usize] = TECHS[T_T_SENSORS as usize].count - 1;
    w.players[0].purse[RELEVES as usize] = 1000;
    for _ in 0..600 {
        w.step(&[]);
        if w.players[0].has_tech(T_T_SENSORS) {
            break;
        }
    }
    let p = &w.players[0];
    assert!(p.has_tech(T_T_SENSORS), "recherche 128 acquise");
    assert_eq!(p.researched[2], 1, "mot 2, bit 0");
    assert!(!p.has_tech(T_T_ENGINES) && !p.has_tech(T_S_WORMS), "rien d'autre");
    assert_eq!(p.research, T_T_FAST_TRANSFER, "la suivante démarre");
    // tampon de rendu : mots 128 à 255 à la fin du bloc du joueur
    let buf = crate::render::render(&w, 0, 0, w.map.w, w.map.h, 2, 0, false);
    let o = crate::render::HEADER + 26 + 4 * NUM_ITEMS;
    assert_eq!(buf[o], 1, "recherche 128 dans le tampon");
    assert_eq!(buf[crate::render::HEADER + 17 + 4 * NUM_ITEMS] as u32 as u64 | (buf[crate::render::HEADER + 18 + 4 * NUM_ITEMS] as u32 as u64) << 32, w.players[0].researched[1]);
    // sauvegarde : relue telle quelle, la partie continue à l'identique
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("sauvegarde lue");
    assert_eq!(w2.players[0].researched, w.players[0].researched);
    for _ in 0..100 {
        assert_eq!(w.step(&[]), w2.step(&[]));
    }
}

/// Une sauvegarde du format 19 (deux masques de 64 bits) se relit : recherches 0 à 127 gardées, rien au-delà.
#[test]
fn a_save_of_format_19_keeps_its_researches() {
    let (mut w, _, _) = base();
    for t in [T_T_GEAR, T_T_ELECTRONICS, T_T_FIELD_REPAIR] {
        w.players[0].set_tech(t);
    }
    w.players[1].set_tech(T_ARMORED_TRAINS);
    w.step(&[]);
    // le format 19 précède les vers des dunes (format 26) : une partie de cette époque n'en a pas
    w.nature.dunes.worms.clear();
    w.nature.dunes.vib.clear();
    // ni l'Arche déployée (format 43)
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && w.buildings[b].kind == B_ARK_DOCK {
            crate::buildings::remove_building(&mut w, b, false);
        }
    }
    for a in w.arks.iter_mut() {
        a.anchor = crate::ancrage::ST_FREE;
        a.dock = NONE;
    }
    let old = crate::save::write(&w, 19, &[]);
    let w2 = crate::save::restore(&old).expect("sauvegarde du format 19 lue");
    for p in 0..2 {
        assert_eq!(w2.players[p].researched, w.players[p].researched, "joueur {p}");
    }
    assert!(w2.players[0].has_tech(T_T_FIELD_REPAIR) && w2.players[1].has_tech(T_ARMORED_TRAINS));
    assert_eq!(w2.players[0].kits.len(), w.players[0].kits.len());
    assert_eq!(w2.players[0].thirst.need, w.players[0].thirst.need);
    assert_eq!(w2.hash(), w.hash());
}
