//! Tests de la portée d'approche (ameliorations::attack_range) : en ordre d'attaque, une unité à plusieurs armes
//! s'arrête à la portée de la plus longue de celles qui peuvent toucher sa cible, pas à celle d'un canon qui ne tire
//! pas en l'air ou d'un antiaérien qui ne tire pas au sol. Entraide : voir aussi postures_tests.rs ; Chimère :
//! chimere_tests.rs.

use crate::ameliorations::{attack_range, weapons_of};
use crate::buildings::{complete_building, place_building};
use crate::combat::layer_mask;
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::orders::{O_ATTACK, O_ATTACK_GROUND};
use crate::units::max_range;
use crate::world::*;

/// Moitié du côté du terrain d'essai (cases) : plus que la portée du croiseur lance-missiles (90).
const HALF: i32 = 110;
/// Points de vie d'une cible : elle tient tout l'essai.
const HP: i32 = 100_000_000;

/// Unités dont la plus longue arme ne tire pas en l'air, et qui en portent une autre, plus courte, contre les volants.
const MIXED: [&str; 8] = ["frigate", "missile_cruiser", "spider", "hyper_cruiser", "star_cruiser", "railgun_ship", "mastodon", "l_pointe"];

/// Deux adversaires sans brouillard, toutes les recherches faites, sur un grand carré plat, de mer ou de terre ;
/// (x, y) : son centre (sous-unités). Les commandants sont écartés dans deux coins, hors de portée de tout.
fn field(sea: bool) -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.infinite_grid = true;
    for p in w.players.iter_mut() {
        p.researched = Techs([u64::MAX; TECH_WORDS]);
    }
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > HALF || (s.y - cy).abs() > HALF);
    w.wear.resize(w.map.spots.len(), 0);
    w.map.water_level = 20;
    for y in cy - HALF..cy + HALF {
        for x in cx - HALF..cx + HALF {
            let i = w.map.idx(x, y);
            w.map.height[i] = if sea { 10 } else { 150 };
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.nav = crate::flow::Nav::new(&w.map);
    for (p, (x, y)) in [(0usize, (4, 4)), (1, (w.map.w - 4, w.map.h - 4))] {
        let c = w.unit(w.players[p].commander).unwrap();
        for v in [&mut w.units.x, &mut w.units.px] {
            v[c] = x * TILE;
        }
        for v in [&mut w.units.y, &mut w.units.py] {
            v[c] = y * TILE;
        }
    }
    (w, cx * TILE, cy * TILE)
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap_or_else(|| panic!("unité {key}")) as u16
}

fn sails(kind: u16) -> bool {
    matches!(udef(kind).layer, Layer::Naval | Layer::Sub)
}

/// Unité `kind` du joueur `p` posée en (x, y), en sous-unités.
fn unit(w: &mut World, kind: u16, p: u8, x: i32, y: i32) -> usize {
    let id = w.spawn_unit(kind, p, x, y);
    w.unit(id).unwrap()
}

/// Cible ennemie immobile et inerte (paralysée), en (x, y) sous-unités.
fn dummy(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let t = unit(w, kind, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = HP;
    t
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Ordre d'attaque direct du joueur 0 : les unités `from` attaquent `t`.
fn attack(w: &mut World, from: &[usize], t: usize) {
    let mut args = vec![0, w.unit_id(t) as i32, from.len() as i32];
    args.extend(from.iter().map(|&s| w.unit_id(s) as i32));
    order(w, O_ATTACK, &args);
}

fn gap(w: &World, a: usize, b: usize) -> i32 {
    dist(w.units.x[a], w.units.y[a], w.units.x[b], w.units.y[b])
}

/// Plus longue portée (cases) des armes de la fiche de `kind` qui tirent sur la couche `layer`.
fn reach(kind: u16, layer: u8) -> i32 {
    udef(kind).weapons.iter().map(|&wi| &WEAPONS[wi as usize]).filter(|d| d.mask & layer != 0).map(|d| d.range).max().unwrap()
}

/// Une unité `kind` reçoit l'ordre d'attaquer une cible `prey`, immobile et vue, à 90 % de sa plus longue portée (là
/// où elle se croyait arrivée) : elle avance jusqu'à toucher. Renvoie l'échec, s'il y en a un.
fn stays_silent(kind: u16, prey: u16, layer: u8) -> Option<String> {
    let (long, want) = (max_range(kind), reach(kind, layer));
    assert!(want < long, "{} : sa plus longue arme touche déjà cette cible", udef(kind).key);
    let (mut w, x, y) = field(sails(kind));
    let x0 = x - 40 * TILE;
    let s = unit(&mut w, kind, 0, x0, y);
    let t = dummy(&mut w, prey, x0 + long * TILE * 9 / 10, y);
    let at = (w.units.x[t], w.units.y[t]);
    assert_eq!(layer_mask(&w, t), layer, "couche de la cible");
    attack(&mut w, &[s], t);
    let mut k = 0;
    while w.units.hp[t] == HP && k < 1200 {
        w.step(&[]);
        k += 1;
    }
    assert_eq!((w.units.x[t], w.units.y[t]), at, "la cible n'a pas bougé");
    if w.units.hp[t] == HP {
        return Some(format!("{} contre {} : arrêtée à {} cases, portée utile {want}", udef(kind).key, udef(prey).key, gap(&w, s, t) / TILE));
    }
    None
}

/// Le défaut constaté : ordre d'attaque direct sur un volant. Chaque unité dont l'arme la plus longue ne tire qu'en
/// surface s'approche jusqu'à la portée de son antiaérien, et la cible perd des points de vie.
#[test]
fn a_direct_attack_on_a_flyer_closes_in_until_it_hits() {
    let silent: Vec<String> = MIXED.iter().filter_map(|key| stays_silent(kind_of(key), U_INTERCEPTOR, M_AIR)).collect();
    assert!(silent.is_empty(), "n'ont pas touché leur cible : {silent:#?}");
}

/// Le même défaut dans l'autre sens : l'arme la plus longue est antiaérienne (croiseur antiaérien, Béhémoth), ou ne
/// porte pas sous l'eau (destroyer). L'unité va jusqu'à la portée de celle qui touche la cible.
#[test]
fn a_direct_attack_closes_in_whatever_the_layer() {
    let cases = [("aa_cruiser", U_FRIGATE, M_NAVAL), ("behemoth", U_LIGHT_TANK, M_LAND), ("destroyer", U_SUB, M_SUB)];
    let silent: Vec<String> = cases.iter().filter_map(|&(key, prey, layer)| stays_silent(kind_of(key), prey, layer)).collect();
    assert!(silent.is_empty(), "n'ont pas touché leur cible : {silent:#?}");
}

/// Contre une cible en surface, l'arme la plus longue commande toujours : venue de plus loin, l'unité s'arrête entre
/// 80 et 90 % de sa plus longue portée, et touche.
#[test]
fn a_direct_attack_on_the_surface_keeps_the_longest_range() {
    for key in MIXED {
        let kind = kind_of(key);
        let long = max_range(kind) * TILE;
        let (mut w, x, y) = field(sails(kind));
        let x0 = x - 50 * TILE;
        let s = unit(&mut w, kind, 0, x0, y);
        let t = dummy(&mut w, if sails(kind) { U_FRIGATE } else { U_LIGHT_TANK }, x0 + long + 4 * TILE, y);
        attack(&mut w, &[s], t);
        for _ in 0..600 {
            w.step(&[]);
        }
        let d = gap(&w, s, t);
        assert!(d >= long * 78 / 100 && d <= long * 9 / 10, "{key} : arrêtée à {} cases, portée {}", d / TILE, long / TILE);
        assert!(w.units.hp[t] < HP, "{key} : cible intacte à {} cases", d / TILE);
    }
}

/// La bataille où le défaut a été vu : des croiseurs lance-missiles, ordre direct d'attaquer un vaisseau amiral des
/// Anciens. Tous viennent à portée de leur antiaérien et le prennent pour cible.
#[test]
fn missile_cruisers_fire_at_a_flagship() {
    let (mut w, x, y) = field(true);
    let fleet: Vec<usize> = (0..12).map(|k| unit(&mut w, kind_of("missile_cruiser"), 0, x - (50 + 6 * (k % 3)) * TILE, y + (6 * (k / 3) - 9) * TILE)).collect();
    let t = dummy(&mut w, U_L_AMIRAL, x + 30 * TILE, y);
    attack(&mut w, &fleet, t);
    for _ in 0..900 {
        w.step(&[]);
    }
    assert!(w.units.hp[t] < HP, "le vaisseau amiral est touché");
    let id = w.unit_id(t);
    let idle: Vec<i32> = fleet.iter().filter(|&&s| !w.units.cold[s].wtarget.contains(&id)).map(|&s| gap(&w, s, t) / TILE).collect();
    assert!(idle.is_empty(), "croiseurs qui ne le visent pas, à (cases) : {idle:?}");
}

/// Tir au sol : même règle, la portée est celle d'une arme qui tire en surface.
#[test]
fn an_attack_on_the_ground_ignores_the_anti_air_range() {
    let kind = kind_of("aa_cruiser");
    let (mut w, x, y) = field(true);
    let s = unit(&mut w, kind, 0, x - 20 * TILE, y);
    let id = w.unit_id(s) as i32;
    order(&mut w, O_ATTACK_GROUND, &[0, x + 15 * TILE, y, 1, id]);
    let fired = (0..400).any(|_| {
        w.step(&[]);
        w.projectiles.iter().any(|p| p.owner == 0)
    });
    assert!(fired, "elle tire sur le point, à {} cases", dist(w.units.x[s], w.units.y[s], x + 15 * TILE, y) / TILE);
}

/// Toutes les unités armées, contre toutes les sortes de cibles : la portée d'approche est celle de la plus longue des
/// armes qui peuvent toucher la cible ; si aucune ne le peut, la plus longue de toutes. (Bouvier, Gardian, bélier,
/// Mâtin et Berger se battent à la portée de leur première arme : troupeau_tests.rs.)
#[test]
fn every_unit_approaches_to_its_longest_usable_weapon() {
    let (mut w, x, y) = field(false);
    // un étang pour les cibles à flot
    let pond = (x / TILE + 40, y / TILE + 40);
    for dy in -6..6 {
        for dx in -12..12 {
            let i = w.map.idx(pond.0 + dx, pond.1 + dy);
            w.map.height[i] = 10;
        }
    }
    let (px, py) = (pond.0 * TILE, pond.1 * TILE);
    let b = place_building(&mut w, 1, B_WALL, x / TILE + 30, y / TILE, 0).expect("mur");
    complete_building(&mut w, b);
    let mut prey: Vec<(u32, u8)> = [(U_INTERCEPTOR, x, y + 30 * TILE), (U_LIGHT_TANK, x + 20 * TILE, y), (U_FRIGATE, px - 5 * TILE, py), (U_SUB, px + 5 * TILE, py)]
        .iter()
        .map(|&(k, tx, ty)| {
            let t = dummy(&mut w, k, tx, ty);
            (w.unit_id(t), layer_mask(&w, t))
        })
        .collect();
    assert_eq!(prey.iter().map(|p| p.1).collect::<Vec<u8>>(), [M_AIR, M_LAND, M_NAVAL, M_SUB]);
    prey.push((w.building_ref(b), M_LAND));
    prey.push((NONE, M_SURF));
    for kind in 0..UNITS.len() as u16 {
        let s = unit(&mut w, kind, 0, x - 40 * TILE, y);
        let (v, n) = weapons_of(&w, s);
        if n > 0 && !crate::troupeau::closes_in(&w, s) {
            for &(t, layer) in &prey {
                let usable = v[..n].iter().map(|&wi| &WEAPONS[wi as usize]).filter(|d| d.mask & layer != 0).map(|d| d.range).max();
                assert_eq!(attack_range(&w, s, t), usable.unwrap_or(max_range(kind)), "{} contre la couche {layer}", udef(kind).key);
            }
        }
        w.units.alive[s] = false;
    }
}
