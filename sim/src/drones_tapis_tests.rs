//! Tests : les drones des Industriels se servent sur les tapis à l'arrêt (voir drones/tapis.rs).

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::drones::tapis::{BELT_STALL, ON_BELT};
use crate::drones::{has, DRONE};
use crate::fixed::TILE;
use crate::world::*;

/// Un joueur, recherche faite, réseau partout, terrain plat de 120 à 200 (loin du commandant et de sa soute).
fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    for y in 120..200 {
        for x in 120..200 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 118 && s.x < 200 && s.y >= 118 && s.y < 200));
    w
}

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

/// File de six tapis vers l'est de (150, 150) à (155, 150), puis `end` (dépôt au bout) ou rien (cul-de-sac) ;
/// renvoie (cases, dépôt du bout).
fn belt(w: &mut World, end: bool) -> (Vec<usize>, Option<usize>) {
    let tiles: Vec<usize> = (150..156).map(|x| put(w, B_BELT1, x, 150, 0)).collect();
    let d = end.then(|| put(w, B_DEPOT, 156, 150, 0));
    (tiles, d)
}

/// Pose `n` objets `it` à l'arrière de la file de la case `b`, au plus serré.
fn load(w: &mut World, b: usize, it: u8, n: usize) {
    let l = &mut w.belts.lines[w.buildings[b].line as usize];
    let len = l.len();
    for k in 0..n as i32 {
        assert!(l.insert_at(it, len - 32 - k * crate::belts::ITEM_GAP), "place sur le tapis");
    }
}

fn line_of(w: &World, b: usize) -> &crate::belts::Line {
    &w.belts.lines[w.buildings[b].line as usize]
}

fn on_line(w: &World, b: usize, it: u8) -> usize {
    line_of(w, b).items.iter().filter(|e| e.0 == it).count()
}

/// Ingénieur en (x, y) à qui le joueur demande `n` objets `it` (ses drones vont les chercher, voir ravitaillement.rs).
fn engineer(w: &mut World, x: i32, y: i32, it: u8, n: u16) -> (u32, usize) {
    let id = w.spawn_unit(U_ENG1, 0, x * TILE, y * TILE);
    let s = w.unit(id).unwrap();
    w.units.cold[s].requests = vec![(it, n)];
    (id, s)
}

/// Cul-de-sac : les plaques roulent jusqu'au bout et s'y tassent. Tant que la tête n'est pas bloquée depuis 3 s, aucun
/// drone ne vient ; ensuite les drones de l'ingénieur (sans dépôt à portée) y volent, se posent sur la case de tête, et
/// les plaques ne quittent le tapis qu'à ce moment-là. Tout finit dans la soute, rien ne se perd.
#[test]
fn engineer_drones_take_from_a_stalled_belt() {
    let mut w = world();
    let (tiles, _) = belt(&mut w, false);
    let head = *tiles.last().unwrap();
    let head_ref = w.building_ref(head);
    load(&mut w, tiles[0], IRON_PLATE, 12);
    let (_, s) = engineer(&mut w, 152, 156, IRON_PLATE, 20);
    let mut landed = false;
    let mut first_flight = None;
    for t in 0..1200u32 {
        w.step(&[]);
        let to_belt: Vec<&crate::logistics::Carrier> = w.carriers.iter().filter(|c| c.alive && c.kind == DRONE && c.b == head_ref).collect();
        if !to_belt.is_empty() && first_flight.is_none() {
            first_flight = Some(t);
            assert!(line_of(&w, head).stuck >= BELT_STALL, "aucun drone avant 3 s d'arrêt (tick {t}, arrêt {})", line_of(&w, head).stuck);
        }
        // en vol vers le tapis : les plaques y sont toujours
        if to_belt.iter().any(|c| c.state == 1 && !c.ready) && !landed {
            assert_eq!(on_line(&w, head, IRON_PLATE) + has(&w.units.cold[s].hold, IRON_PLATE) as usize, 12, "plaques encore sur le tapis pendant le vol");
        }
        landed |= to_belt.iter().any(|c| c.state == ON_BELT);
    }
    assert!(first_flight.is_some(), "les drones vont au tapis à l'arrêt");
    assert!(landed, "le drone se pose sur le tapis");
    assert_eq!(has(&w.units.cold[s].hold, IRON_PLATE), 12, "toutes les plaques du tapis dans la soute");
    assert_eq!(on_line(&w, head, IRON_PLATE), 0, "tapis vidé");
}

/// Une file qui roule jusqu'à un dépôt n'est jamais à l'arrêt : aucun drone ne s'y pose, tout arrive au dépôt.
#[test]
fn drones_leave_a_running_belt_alone() {
    let mut w = world();
    let (tiles, d) = belt(&mut w, true);
    let d = d.unwrap();
    let refs: Vec<u32> = tiles.iter().map(|&b| w.building_ref(b)).collect();
    let (_, s) = engineer(&mut w, 152, 156, COPPER_PLATE, 20);
    let mut n = 0;
    for t in 0..900u32 {
        if t % 6 == 0 && crate::belts::put_on_belt(&mut w, tiles[0], IRON_PLATE) {
            n += 1;
        }
        w.step(&[]);
        assert!(!w.carriers.iter().any(|c| c.alive && c.kind == DRONE && refs.contains(&c.b)), "aucun drone vers un tapis qui roule");
        assert!(w.jams.is_empty(), "file qui roule : pas à l'arrêt");
    }
    // l'ingénieur ne demandait pas de fer ; demande de fer : seulement au dépôt du bout
    let _ = s;
    for _ in 0..200 {
        w.step(&[]);
    }
    assert_eq!(has(&w.buildings[d].stash, IRON_PLATE) as usize + on_line(&w, tiles[0], IRON_PLATE), n, "tout a roulé jusqu'au dépôt");
}

/// Plus près que le dépôt, le tapis à l'arrêt passe d'abord (même règle de distance que les dépôts) ; seuls les objets
/// demandés en sont pris, l'autre objet tassé reste sur le tapis.
#[test]
fn a_nearer_stalled_belt_passes_before_a_farther_depot() {
    let mut w = world();
    let (tiles, _) = belt(&mut w, false);
    let head = *tiles.last().unwrap();
    let head_ref = w.building_ref(head);
    load(&mut w, tiles[0], COPPER_PLATE, 3);
    {
        let l = &mut w.belts.lines[w.buildings[tiles[0]].line as usize];
        let len = l.len();
        for k in 3..8 {
            assert!(l.insert_at(IRON_PLATE, len - 32 - k * crate::belts::ITEM_GAP));
        }
    }
    let dep = put(&mut w, B_DEPOT, 155, 170, 0);
    crate::drones::put(&mut w.buildings[dep].stash, IRON_PLATE, 100);
    // l'ingénieur attend que la file soit à l'arrêt avant d'arriver, à 3 cases du tapis et 17 du dépôt
    for _ in 0..(BELT_STALL + 80) {
        w.step(&[]);
    }
    let (id, s) = engineer(&mut w, 155, 153, IRON_PLATE, 5);
    let mut first = None;
    for _ in 0..400 {
        w.step(&[]);
        if first.is_none() {
            first = w.carriers.iter().find(|c| c.alive && c.kind == DRONE && c.a == id).map(|c| c.b);
        }
    }
    assert_eq!(first, Some(head_ref), "le tapis, plus proche, d'abord");
    assert_eq!(has(&w.units.cold[s].hold, IRON_PLATE), 5, "demande servie");
    assert_eq!(on_line(&w, head, IRON_PLATE), 0, "les 5 plaques du tapis");
    assert_eq!(on_line(&w, head, COPPER_PLATE), 3, "le cuivre reste sur le tapis");
    assert_eq!(has(&w.buildings[dep].stash, IRON_PLATE), 100, "le dépôt n'a rien donné");
}

/// Le temps d'arrêt d'une file est sauvegardé (version 56) ; une sauvegarde plus ancienne le remet à zéro.
#[test]
fn belt_stall_time_is_saved() {
    let mut w = world();
    let (tiles, _) = belt(&mut w, false);
    load(&mut w, tiles[0], IRON_PLATE, 4);
    for _ in 0..200 {
        w.step(&[]);
    }
    let stuck = line_of(&w, tiles[0]).stuck;
    assert!(stuck >= BELT_STALL, "file bouchée depuis 3 s : {stuck}");
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(line_of(&r, tiles[0]).stuck, stuck);
    let old = crate::save::restore(&crate::save::write(&w, 55, &[])).expect("format 55");
    assert_eq!(line_of(&old, tiles[0]).stuck, 0);
}

/// Les générateurs ne vont pas chercher leur combustible par drone (ni dans un dépôt, ni sur un tapis à l'arrêt,
/// ni par un relais) : à sec, ils attendent un tapis, un bras ou un dépôt collé, qui les alimente comme avant.
#[test]
fn generators_do_not_fetch_fuel_by_drone() {
    let mut w = world();
    let g = put(&mut w, B_GENERATOR, 140, 140, 0);
    w.buildings[g].fuel = 0;
    let gref = w.building_ref(g);
    // dépôt plein d'hydrocarbure à 10 cases, et un tapis à l'arrêt chargé d'hydrocarbure
    let d = put(&mut w, B_DEPOT, 150, 140, 0);
    crate::drones::put(&mut w.buildings[d].stash, HYDROCARBON, 100);
    let (tiles, _) = belt(&mut w, false);
    load(&mut w, tiles[0], HYDROCARBON, 12);
    for _ in 0..1200 {
        w.step(&[]);
        assert!(!w.carriers.iter().any(|c| c.alive && c.kind == DRONE && c.a == gref), "aucun drone pour le générateur");
    }
    assert_eq!(w.buildings[g].fuel, 0, "le générateur reste à sec");
    assert_eq!(has(&w.buildings[d].stash, HYDROCARBON), 100);
    assert_eq!(on_line(&w, *tiles.last().unwrap(), HYDROCARBON), 12);
    // un dépôt collé l'alimente toujours
    let glued = put(&mut w, B_DEPOT, 142, 140, 0);
    crate::drones::put(&mut w.buildings[glued].stash, HYDROCARBON, 20);
    for _ in 0..200 {
        w.step(&[]);
    }
    assert!(w.buildings[g].fuel > 0, "le dépôt collé verse son combustible");
}
