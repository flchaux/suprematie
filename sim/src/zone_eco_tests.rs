//! Tests : économie d'une zone électrique (barre des ressources, voir zone_eco.rs).

use crate::buildings::{complete_building, place_building, power_prod_of};
use crate::data::*;
use crate::world::*;
use crate::zone_eco::{souche_rates, zone_at, zone_economy, Zone};

fn params() -> Vec<i32> {
    vec![4242, 256, 0, 1, 0, 0, 60, 60]
}

/// Monde d'un joueur où les zones comptent, terrain plat et sans gisement de (130, 130) à (230, 230).
fn world() -> World {
    let mut w = World::new(&params());
    w.infinite_grid = false;
    w.map.spots.retain(|s| !(s.x >= 128 && s.x < 230 && s.y >= 128 && s.y < 230));
    for y in 130..230 {
        for x in 130..230 {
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
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1_000_000_000;
    }
    b
}

fn set_recipe(w: &mut World, b: usize, key: &str) {
    let r = RECIPES.iter().position(|r| r.key == key).unwrap() as i32;
    let rf = w.building_ref(b) as i32;
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, rf, r]);
}

/// Champ entier ou liste d'entiers du JSON de zone_economy.
fn field(s: &str, k: &str) -> Vec<i64> {
    let at = s.find(&format!("\"{}\":", k)).unwrap_or_else(|| panic!("{} absent de {}", k, s)) + k.len() + 3;
    let rest = &s[at..];
    let body = if let Some(r) = rest.strip_prefix('[') { &r[..r.find(']').unwrap()] } else { &rest[..rest.find([',', '}']).unwrap()] };
    body.split(',').filter(|x| !x.is_empty()).map(|x| x.parse().unwrap()).collect()
}

#[test]
fn zone_counts_its_machines_depots_and_fuel() {
    let mut w = world();
    let g = put(&mut w, B_GENERATOR, 170, 170);
    let f = put(&mut w, B_FURNACE, 174, 170);
    let d_in = put(&mut w, B_DEPOT, 170, 175);
    let d_out = put(&mut w, B_DEPOT, 215, 215);
    w.buildings[d_in].stash = vec![0; NUM_ITEMS];
    w.buildings[d_in].stash[IRON_ORE as usize] = 77;
    w.buildings[d_out].stash = vec![0; NUM_ITEMS];
    w.buildings[d_out].stash[IRON_ORE as usize] = 500;
    set_recipe(&mut w, f, "iron_plate");
    for _ in 0..3 {
        w.step(&[]);
    }
    let net = w.buildings[g].net;
    assert!(net != 0);
    assert_eq!(zone_at(&w, 0, 171, 171), Zone::Live(net));
    assert_eq!(zone_at(&w, 0, 225, 225), Zone::None, "loin de tout poteau");
    let s = zone_economy(&w, 0, 171, 171);
    assert_eq!(field(&s, "zone"), [1]);
    assert_eq!(field(&s, "net"), [net as i64]);
    // stock : le dépôt de la zone, et le dépôt lointain, hors de toute zone, qui compte dans la plus proche
    assert_eq!(field(&s, "stock")[IRON_ORE as usize], 577);
    assert_eq!(field(&s, "cap"), [2 * DEPOT_CAP[0] as i64]);
    // fonderie de base : une plaque toutes les 40 ticks à vitesse 100, soit 30 par minute
    assert_eq!(bdef(B_FURNACE).speed, 100);
    assert_eq!(field(&s, "prod")[IRON_PLATE as usize], 3000);
    assert_eq!(field(&s, "cons")[IRON_ORE as usize], 3000);
    // générateur à pleine charge : sa puissance en hydrocarbures (1 500 kW·s chacun)
    let hydro = power_prod_of(&w.buildings[g]) as i64 * 100 * 1200 / FUEL_HYDROCARBON as i64;
    assert_eq!(field(&s, "cons")[HYDROCARBON as usize], hydro);
    assert_eq!(field(&s, "machines"), [2]);
    // énergie de la zone : celle de son réseau
    let n = &w.nets[net as usize];
    assert_eq!(field(&s, "power")[..4], [n.prod as i64, n.demand as i64, n.cap as i64, n.sat as i64]);
    // hors zone : rien
    assert_eq!(zone_economy(&w, 0, 225, 225), "{\"zone\":0}");
}

#[test]
fn overclock_raises_the_maximum() {
    let mut w = world();
    put(&mut w, B_GENERATOR, 170, 170);
    let f = put(&mut w, B_FURNACE, 174, 170);
    set_recipe(&mut w, f, "iron_plate");
    w.players[0].shards = 3;
    assert!(crate::buildings::set_clock(&mut w, f, 200));
    w.step(&[]);
    let s = zone_economy(&w, 0, 171, 171);
    assert_eq!(field(&s, "prod")[IRON_PLATE as usize], 6000, "200 % : 60 par minute");
}

#[test]
fn dry_generator_keeps_a_dead_zone_with_its_depot() {
    let mut w = world();
    let g = put(&mut w, B_GENERATOR, 170, 170);
    let d = put(&mut w, B_DEPOT, 170, 175);
    w.buildings[d].stash = vec![0; NUM_ITEMS];
    w.buildings[d].stash[HYDROCARBON as usize] = 5;
    w.buildings[g].fuel = 0;
    w.power_dirty = true;
    w.step(&[]);
    assert_eq!(zone_at(&w, 0, 171, 171), Zone::Dry(g));
    let s = zone_economy(&w, 0, 171, 171);
    assert_eq!(field(&s, "zone"), [2]);
    assert_eq!(field(&s, "stock")[HYDROCARBON as usize], 5);
    // le générateur à sec compte encore sa consommation maximale (celle qu'il aurait, ravitaillé)
    assert!(field(&s, "cons")[HYDROCARBON as usize] > 0);
    // énergie : rien de produit, la puissance du générateur à sec comme puissance installée
    let pw = field(&s, "power");
    assert_eq!((pw[0], pw[1], pw[4]), (0, 0, -1));
    assert!(pw[2] > 0);
}

/// Export en lecture seule : l'état (hash) ne change pas.
#[test]
fn zone_economy_does_not_touch_the_state() {
    let mut w = world();
    put(&mut w, B_GENERATOR, 170, 170);
    w.step(&[]);
    let h = w.hash();
    let _ = zone_economy(&w, 0, 171, 171);
    let _ = zone_economy(&w, 0, 10, 10);
    assert_eq!(h, w.hash());
}

/// Souche : le réseau de racines au centre de l'écran, sa réserve et la sève de sa graine-mère.
#[test]
fn souche_follows_the_root_network() {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    for _ in 0..3 {
        w.step(&[]);
    }
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SEED_HEART).unwrap();
    // la graine-mère du départ est poussée : elle a son réseau
    let net = w.buildings[heart].net;
    assert!(net != 0);
    let (cx, cy) = w.buildings[heart].center();
    let (tx, ty) = (cx / crate::fixed::TILE, cy / crate::fixed::TILE);
    assert_eq!(zone_at(&w, 0, tx, ty), Zone::Roots(net));
    let s = zone_economy(&w, 0, tx, ty);
    assert_eq!(field(&s, "zone"), [3]);
    assert_eq!(field(&s, "stock")[SEVE as usize], w.nets[net as usize].seve as i64);
    assert_eq!(field(&s, "cap"), [w.nets[net as usize].store as i64]);
    // une sève par seconde
    assert!(field(&s, "prod")[SEVE as usize] >= 6000);
}

/// La soute du commandant est un dépôt mobile : son stock et son plafond comptent dans la zone où il est.
#[test]
fn commander_hold_counts_where_he_stands() {
    let mut w = World::new(&params());
    w.infinite_grid = false;
    w.place_start_buildings();
    for _ in 0..3 {
        w.step(&[]);
    }
    let s = w.unit(w.players[0].commander).unwrap();
    let (tx, ty) = (w.units.x[s] / crate::fixed::TILE, w.units.y[s] / crate::fixed::TILE);
    assert!(matches!(zone_at(&w, 0, tx, ty), Zone::Live(_)), "le commandant part dans la zone du générateur principal");
    let e = zone_economy(&w, 0, tx, ty);
    assert_eq!(field(&e, "stock")[IRON_PLATE as usize], crate::drones::has(&w.units.cold[s].hold, IRON_PLATE) as i64);
    assert!(field(&e, "stock")[IRON_PLATE as usize] > 0, "ressources de départ dans sa soute");
    assert_eq!(field(&e, "cap"), [crate::drones::COMMANDER_CAP as i64]);
}

/// Un dépôt hors de portée des poteaux (il ne prend pas d'énergie) compte dans la zone la plus proche :
/// chaque dépôt compte dans une seule zone.
#[test]
fn depot_out_of_reach_counts_in_the_nearest_zone() {
    let mut w = world();
    let g1 = put(&mut w, B_GENERATOR, 170, 170);
    // zone de g1 : cases 162 à 179 ; dépôt une case au-delà
    let d1 = put(&mut w, B_DEPOT, 181, 170);
    w.buildings[d1].stash = vec![0; NUM_ITEMS];
    w.buildings[d1].stash[COPPER_PLATE as usize] = 249;
    w.step(&[]);
    assert_eq!(zone_at(&w, 0, 182, 171), Zone::None, "le dépôt est hors de portée");
    let s = zone_economy(&w, 0, 171, 171);
    assert_eq!(field(&s, "stock")[COPPER_PLATE as usize], 249);
    assert_eq!(field(&s, "cap"), [DEPOT_CAP[0] as i64]);
    // deuxième zone, plus proche de ce dépôt (zone de g2 : cases 202 à 219)
    let g2 = put(&mut w, B_GENERATOR, 210, 170);
    let d2 = put(&mut w, B_DEPOT, 196, 170);
    w.buildings[d2].stash = vec![0; NUM_ITEMS];
    w.buildings[d2].stash[COPPER_PLATE as usize] = 40;
    crate::buildings::rebuild_power(&mut w);
    assert_ne!(w.buildings[g1].net, w.buildings[g2].net, "deux zones");
    let s1 = zone_economy(&w, 0, 171, 171);
    let s2 = zone_economy(&w, 0, 211, 171);
    assert_eq!(field(&s1, "stock")[COPPER_PLATE as usize], 249);
    assert_eq!(field(&s2, "stock")[COPPER_PLATE as usize], 40);
    // hors zone, la barre ne compte rien
    assert_eq!(zone_economy(&w, 0, 189, 171), "{\"zone\":0}");
}

/// Partie de la Souche (joueur 0) contre les Industriels (joueur 1), départs posés, quelques ticks joués.
fn souche_world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    for _ in 0..3 {
        w.step(&[]);
    }
    w
}

fn heart_of(w: &World, p: u8) -> usize {
    (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == p && w.buildings[b].kind == B_SEED_HEART).unwrap()
}

/// Entrées de souche_rates : (x, y en demi-cases, joueur, unité (-1 : un lieu), [(objet, production, consommation)]).
type Rates = Vec<(i32, i32, i32, i32, Vec<(i32, i32, i32)>)>;

fn entries(v: &[i32]) -> Rates {
    let mut out = Vec::new();
    let mut o = 0;
    while o < v.len() {
        let n = v[o + 4] as usize;
        let items = (0..n).map(|k| (v[o + 5 + k * 3], v[o + 6 + k * 3], v[o + 7 + k * 3])).collect();
        out.push((v[o], v[o + 1], v[o + 2], v[o + 3], items));
        o += 5 + n * 3;
    }
    out
}

/// Somme (production, consommation) d'un objet sur les entrées des lieux (pas des organismes) à la place (x2, y2).
fn at(e: &Rates, x2: i32, y2: i32, it: u8) -> (i64, i64) {
    e.iter().filter(|r| r.0 == x2 && r.1 == y2 && r.3 < 0).flat_map(|r| r.4.iter()).filter(|x| x.0 == it as i32).fold((0, 0), |a, x| (a.0 + x.1 as i64, a.1 + x.2 as i64))
}

/// Pose un organe de la Souche près de la graine-mère du joueur 0 (première place possible).
fn put_organ(w: &mut World, kind: u16) -> usize {
    let hb = heart_of(w, 0);
    let (hx, hy) = (w.buildings[hb].x, w.buildings[hb].y);
    for r in 3..12 {
        for dy in -r..=r {
            for dx in -r..=r {
                if let Some(b) = place_building(w, 0, kind, hx + dx, hy + dy, 0) {
                    return b;
                }
            }
        }
    }
    panic!("pas de place pour {}", bdef(kind).key)
}

/// Vue économique de la Souche : la sève de la graine-mère à son centre, rien des Industriels ; un organe qui pousse
/// tire son prix de son réseau ; un œuf compte à sa graine-mère.
#[test]
fn souche_rates_place_each_flow() {
    let mut w = souche_world();
    let hb = heart_of(&w, 0);
    let bb = &w.buildings[hb];
    let (x2, y2) = (bb.x * 2 + bb.size().0, bb.y * 2 + bb.size().1);
    let e = entries(&souche_rates(&w, 0));
    assert!(at(&e, x2, y2, SEVE).0 >= 6000, "une sève par seconde : {:?}", e);
    assert!(e.iter().all(|r| r.2 == 0));
    // tous les joueurs : seulement ceux de la Souche ; les Industriels seuls : rien
    assert_eq!(souche_rates(&w, -1), souche_rates(&w, 0));
    assert!(souche_rates(&w, 1).is_empty());
    // frondaison en chantier : sève et sels au rythme de sa pousse
    let leaf = put_organ(&mut w, B_LEAVES);
    assert!(!w.buildings[leaf].complete());
    let lb = &w.buildings[leaf];
    let (lx, ly) = (lb.x * 2 + lb.size().0, lb.y * 2 + lb.size().1);
    let e = entries(&souche_rates(&w, 0));
    let (sp, sc) = at(&e, lx, ly, SEVE);
    assert_eq!(sp, 0);
    assert!(sc > 0 && at(&e, lx, ly, SELS).1 > 0, "{:?}", e);
    // un œuf de la graine-mère : son prix au rythme de l'incubation, à la place de la graine-mère
    let (cx, cy) = w.buildings[hb].center();
    let before = at(&e, x2, y2, SEVE).1;
    let parent = w.building_ref(hb);
    crate::ponte::lay_egg(&mut w, 0, U_MEMBRANE, cx + 5 * crate::fixed::TILE, cy + 5 * crate::fixed::TILE, None, parent);
    let e = entries(&souche_rates(&w, 0));
    assert!(at(&e, x2, y2, SEVE).1 > before, "{:?}", e);
}

/// L'armée boit : une entrée par organisme, à sa place, avec son entretien en eau ; la Reine et les semeurs ne
/// boivent pas, un organisme à bord boit à la place de son transporteur.
#[test]
fn souche_rates_show_the_army_water() {
    let mut w = souche_world();
    let hb = heart_of(&w, 0);
    let (cx, cy) = w.buildings[hb].center();
    let t = crate::fixed::TILE;
    let id = w.spawn_unit(U_GNAWER, 0, cx + 12 * t, cy + 3 * t);
    let s = w.unit(id).unwrap();
    let e = entries(&souche_rates(&w, 0));
    let army: Vec<_> = e.iter().filter(|r| r.3 >= 0).collect();
    // seul le rongeur boit (la Reine et les semeurs du départ non)
    assert_eq!(army.len(), 1, "{:?}", army);
    let r = army[0];
    assert_eq!((r.0, r.1, r.2, r.3), (w.units.x[s] * 2 / t, w.units.y[s] * 2 / t, 0, U_GNAWER as i32));
    assert_eq!(r.4, vec![(EAU as i32, 0, crate::eau::thirst_of(U_GNAWER) as i32)]);
    // même total que l'entretien de la simulation
    w.step(&[]);
    for _ in 0..crate::souche::ORGAN_PERIOD {
        w.step(&[]);
    }
    let sum: u32 = entries(&souche_rates(&w, 0)).iter().filter(|r| r.3 >= 0).map(|r| r.4[0].2 as u32).sum();
    assert_eq!(sum, w.players[0].thirst.need);
    // à bord : à la place du transporteur
    let carrier = w.spawn_unit(U_GNAWER, 0, cx + 20 * t, cy + 20 * t);
    let cs = w.unit(carrier).unwrap();
    w.units.cold[s].carried_by = carrier;
    let e = entries(&souche_rates(&w, 0));
    let at_carrier = (w.units.x[cs] * 2 / t, w.units.y[cs] * 2 / t);
    assert_eq!(e.iter().filter(|r| r.3 >= 0 && (r.0, r.1) == at_carrier).count(), 2, "{:?}", e);
}

/// Ganglion : sève prise à son réseau, ADN produit (vue économique et barre des ressources).
#[test]
fn ganglion_eats_sap_and_makes_dna() {
    let mut w = souche_world();
    w.players[0].set_tech(T_S_GANGLIA);
    let g = put_organ(&mut w, B_GANGLION);
    complete_building(&mut w, g);
    // son réseau de racines (rebuild_power)
    for _ in 0..6 {
        w.step(&[]);
    }
    assert!(w.buildings[g].net != 0);
    let gb = &w.buildings[g];
    let (x2, y2) = (gb.x * 2 + gb.size().0, gb.y * 2 + gb.size().1);
    let e = entries(&souche_rates(&w, 0));
    assert_eq!(at(&e, x2, y2, SEVE).1, crate::souche::GANGLION_SEVE as i64 * 6000);
    assert_eq!(at(&e, x2, y2, ADN).0, 6000 / crate::souche::GANGLION_SECS as i64);
    let (cx, cy) = gb.center();
    let s = zone_economy(&w, 0, cx / crate::fixed::TILE, cy / crate::fixed::TILE);
    assert!(field(&s, "cons")[SEVE as usize] >= crate::souche::GANGLION_SEVE as i64 * 6000);
    assert!(field(&s, "prod")[ADN as usize] >= 3000);
}

/// Export en lecture seule : l'état (hash) ne change pas.
#[test]
fn souche_rates_do_not_touch_the_state() {
    let mut w = souche_world();
    put_organ(&mut w, B_LEAVES);
    w.step(&[]);
    let h = w.hash();
    let _ = souche_rates(&w, 0);
    let _ = souche_rates(&w, -1);
    assert_eq!(h, w.hash());
}
