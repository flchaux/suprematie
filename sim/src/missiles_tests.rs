//! Tests : missiles tactiques (lanceur fixe des Industriels) et défense antimissile tactique (voir missiles.rs).

use crate::buildings::{complete_building, insert_item, place_building};
use crate::combat::fire;
use crate::data::*;
use crate::fixed::TILE;
use crate::missiles::EV_TAC_INTERCEPT;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 400, 100]);
    for pl in w.players.iter_mut() {
        pl.researched = Techs([u64::MAX; TECH_WORDS]);
    }
    w.infinite_grid = true;
    w.fog = false;
    for y in 80..130 {
        for x in 20..250 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.y >= 78 && s.y < 130 && s.x >= 18 && s.x < 250));
    w
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

/// Lanceur du joueur 0 en (40, 100), stock plein.
fn launcher(w: &mut World) -> usize {
    let b = put(w, 0, B_TAC_LAUNCHER, 40, 100);
    w.buildings[b].ammo = TAC_MISSILE_STOCK;
    b
}

fn missiles(w: &World, wi: u8) -> usize {
    w.projectiles.iter().filter(|p| p.weapon == wi && p.special == 0).count()
}

fn intercepts(w: &World) -> usize {
    w.events.chunks(5).filter(|e| e[0] == EV_TAC_INTERCEPT).count()
}

/// Paliers, portées et liste des tirs interceptables.
#[test]
fn tactical_missiles_sit_between_the_mobile_launcher_and_the_fixed_artillery() {
    let l = bdef(B_TAC_LAUNCHER);
    let d = bdef(B_TAC_DEFENSE);
    assert_eq!((l.race, d.race), (RACE_INDUS, RACE_INDUS));
    assert_eq!(TECHS[l.tech as usize].tier, 4, "lanceur : palier 4");
    assert_eq!(TECHS[d.tech as usize].tier, 3, "défense : palier 3, celui du lance-missiles mobile");
    let wd = &WEAPONS[W_TAC_MISSILE as usize];
    assert!(wd.range > WEAPONS[W_MISSILE_LAUNCHER as usize].range && wd.range < WEAPONS[36].range, "portée entre le lance-missiles mobile et l'artillerie fixe");
    assert!((90..=110).contains(&wd.range) && wd.min_range * 4 >= wd.range && wd.min_range * 3 <= wd.range);
    assert_eq!(crate::familles::family(W_TAC_MISSILE), Some(crate::familles::Fam::Explosif));
    let tac: Vec<usize> = (0..WEAPONS.len()).filter(|&i| tactical_missile(i as u8)).collect();
    assert_eq!(tac, vec![W_MISSILE_LAUNCHER as usize, W_MISSILE_CRUISER as usize, W_TAC_MISSILE as usize]);
    assert_eq!(udef(UNITS.iter().position(|u| u.key == "missile_launcher").unwrap() as u16).weapons, &[W_MISSILE_LAUNCHER]);
    assert!(UNITS.iter().find(|u| u.key == "missile_cruiser").unwrap().weapons.contains(&W_MISSILE_CRUISER));
    assert!(d.power_use > 0 && d.size == (1, 1) && d.cost.iter().map(|c| c.1).sum::<u16>() <= 12, "petite, alimentée, bon marché");
}

/// Le lanceur fabrique ses missiles avec ce qu'on lui livre (comme le silo) et en garde quatre au plus.
#[test]
fn the_launcher_builds_its_missiles_and_keeps_a_small_stock() {
    let mut w = world();
    let b = put(&mut w, 0, B_TAC_LAUNCHER, 40, 100);
    assert_eq!(w.buildings[b].ammo, 0);
    let mut fed = 0;
    for _ in 0..(TAC_MISSILE_STOCK as u32 + 2) * (TAC_MISSILE_TIME + 30) {
        for &(it, _) in TAC_MISSILE_COST {
            if crate::buildings::accepts(&w, b, it) {
                insert_item(&mut w, b, it);
                fed += 1;
            }
        }
        w.step(&[]);
    }
    assert_eq!(w.buildings[b].ammo, TAC_MISSILE_STOCK, "stock plein, sans plus");
    let per: u16 = TAC_MISSILE_COST.iter().map(|c| c.1).sum();
    // les composants du missile suivant attendent dans le lanceur
    assert_eq!(fed, per as usize * (TAC_MISSILE_STOCK as usize + 1));
    // sans énergie, rien ne se fabrique
    let mut w = world();
    w.infinite_grid = false;
    let b = put(&mut w, 0, B_TAC_LAUNCHER, 40, 100);
    for _ in 0..2 * TAC_MISSILE_TIME {
        for &(it, _) in TAC_MISSILE_COST {
            if crate::buildings::accepts(&w, b, it) {
                insert_item(&mut w, b, it);
            }
        }
        w.step(&[]);
    }
    assert_eq!(w.buildings[b].ammo, 0);
}

/// Tir seul : un bâtiment ennemi à longue portée d'abord (une unité plus proche attend), aucun dans la zone morte ;
/// le missile vole quelques secondes, en cloche, et frappe fort sur un point.
#[test]
fn the_launcher_fires_on_buildings_first_and_hits_hard() {
    let mut w = world();
    let l = launcher(&mut w);
    let close = put(&mut w, 1, B_HEAVY_TURRET, 60, 100); // 20 cases : zone morte
    let far = put(&mut w, 1, B_HEAVY_TURRET, 135, 100); // 95 cases
    let tank = w.spawn_unit(UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16, 1, 100 * TILE, 110 * TILE);
    let mut fired = 0;
    for _ in 0..20 {
        w.step(&[]);
        fired = missiles(&w, W_TAC_MISSILE);
        if fired > 0 {
            break;
        }
    }
    assert_eq!(fired, 1, "un missile, pas une salve d'un coup");
    let p = *w.projectiles.iter().find(|p| p.weapon == W_TAC_MISSILE).unwrap();
    assert_eq!(p.target, w.building_ref(far), "le bâtiment, pas le char ni la tourelle trop proche");
    let secs = p.total as i32 / 20;
    assert!((5..=8).contains(&secs), "quelques secondes de vol : {secs} s");
    let (_, _, h) = crate::missiles::position(&crate::world::Projectile { t: p.total / 2, ..p });
    assert!(h >= 20 * TILE, "en cloche : {} cases au sommet", h / TILE);
    for _ in 0..p.total + 2 {
        w.step(&[]);
    }
    let lost = bdef(B_HEAVY_TURRET).hp - w.buildings[far].hp;
    assert!(lost >= 1400, "gros dégâts sur le bâtiment visé : {lost}");
    assert_eq!(w.buildings[close].hp, bdef(B_HEAVY_TURRET).hp);
    assert!(w.unit(tank).is_some());
    // le stock se vide un missile par seconde au plus
    let left = w.buildings[l].ammo;
    assert!(left < TAC_MISSILE_STOCK);
}

/// Ordre du joueur : une cible ennemie désignée passe avant le tir libre ; un point au sol reçoit un missile, un seul ;
/// un point dans la zone morte est refusé.
#[test]
fn the_player_designates_a_target_or_a_point() {
    let mut w = world();
    let l = launcher(&mut w);
    let near = put(&mut w, 1, B_HEAVY_TURRET, 120, 100);
    let far = put(&mut w, 1, B_HEAVY_TURRET, 136, 104);
    let lref = w.building_ref(l) as i32;
    let order = |w: &mut World, x: i32, y: i32, t: u32| w.step(&[6, crate::orders::O_SPECIAL, 0, lref, x * TILE, y * TILE, t as i32]);
    let fref = w.building_ref(far);
    order(&mut w, 137, 105, fref);
    for _ in 0..60 {
        w.step(&[]);
    }
    assert!(w.projectiles.iter().filter(|p| p.weapon == W_TAC_MISSILE).all(|p| p.target == fref), "la cible désignée");
    assert!(missiles(&w, W_TAC_MISSILE) >= 2);
    // retour au tir libre (ordre sur le lanceur lui-même), puis un point au sol sans ennemi autour
    let mut w = world();
    let l = launcher(&mut w);
    let lref = w.building_ref(l);
    w.step(&[6, crate::orders::O_SPECIAL, 0, lref as i32, 0, 0, lref as i32]);
    w.step(&[6, crate::orders::O_SPECIAL, 0, lref as i32, 60 * TILE, 100 * TILE, -1]);
    assert_eq!(w.buildings[l].link, NONE, "point à 20 cases : zone morte, refusé");
    w.step(&[6, crate::orders::O_SPECIAL, 0, lref as i32, 110 * TILE, 100 * TILE, -1]);
    for _ in 0..100 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[l].ammo, TAC_MISSILE_STOCK - 1, "un seul missile sur le point");
    assert_eq!(w.buildings[l].link, NONE);
    let _ = near;
}

/// Défense : un missile seul est abattu, une salve de quatre la sature (elle recharge 2 s entre deux tirs). Chiffres
/// affichés (`-- --nocapture`).
#[test]
fn one_defense_stops_a_lone_missile_but_not_a_salvo_of_four() {
    let salvo = |n: u16, defenses: i32| {
        let mut w = world();
        let l = launcher(&mut w);
        w.buildings[l].ammo = n;
        let t = put(&mut w, 1, B_HEAVY_TURRET, 135, 100);
        // derrière la tourelle (vue du lanceur) : le lanceur vise la tourelle, plus proche
        for k in 0..defenses {
            put(&mut w, 1, B_TAC_DEFENSE, 139 + 2 * k, 98);
        }
        let mut shot = 0;
        for _ in 0..600 {
            w.step(&[]);
            shot += intercepts(&w);
        }
        let hits = (bdef(B_HEAVY_TURRET).hp - w.buildings[t].hp + 1499) / 1500;
        println!("salve de {n} contre {defenses} défense(s) : {shot} abattu(s), {hits} touché(s)");
        (shot, hits)
    };
    assert_eq!(salvo(1, 0), (0, 1), "sans défense, le missile frappe");
    assert_eq!(salvo(1, 1), (1, 0), "une défense abat un missile seul");
    assert_eq!(salvo(4, 1), (2, 2), "une salve de quatre (un par seconde) sature une défense : deux passent");
    assert_eq!(salvo(4, 2), (4, 0), "deux défenses arrêtent la salve");
}

/// La défense n'abat que les missiles tactiques ennemis : ni obus, ni roquettes, ni les missiles de son camp ; ceux du
/// lance-missiles mobile et du croiseur, oui. Sans énergie, rien.
#[test]
fn the_defense_only_shoots_enemy_tactical_missiles() {
    let check = |owner: u8, wi: u8, powered: bool| {
        let mut w = world();
        w.infinite_grid = powered;
        let d = put(&mut w, 1, B_TAC_DEFENSE, 120, 100);
        let _ = d;
        // tir qui passe au-dessus de la défense, vers un point au-delà
        let g = crate::combat::GROUND_TARGET | 130 | 101 << 12;
        fire(&mut w, owner, wi as usize, 100 * TILE, 101 * TILE, g, 100, NONE);
        let mut shot = 0;
        for _ in 0..200 {
            w.step(&[]);
            shot += intercepts(&w);
        }
        shot
    };
    assert_eq!(check(0, W_TAC_MISSILE, true), 1);
    assert_eq!(check(0, W_MISSILE_LAUNCHER, true), 1, "lance-missiles mobile");
    assert_eq!(check(0, W_MISSILE_CRUISER, true), 1, "croiseur lance-missiles");
    assert_eq!(check(1, W_TAC_MISSILE, true), 0, "son propre camp");
    assert_eq!(check(0, W_TAC_MISSILE, false), 0, "sans énergie");
    assert_eq!(check(0, 36, true), 0, "obus de l'artillerie fixe");
    assert_eq!(check(0, 46, true), 0, "roquettes à saturation");
    assert_eq!(check(0, 26, true), 0, "missiles antiaériens");
}

/// Postures (postures.rs) : en Halte au feu, le lanceur ne tire pas de lui-même mais obéit à la cible désignée ; en
/// Riposter, il ne vise qu'un agresseur récent. La défense antimissile tactique n'a pas de posture (elle ne vise que
/// des missiles).
#[test]
fn the_launcher_follows_its_stance() {
    let mut w = world();
    let l = launcher(&mut w);
    let far = put(&mut w, 1, B_HEAVY_TURRET, 135, 100);
    let lref = w.building_ref(l) as i32;
    let d = put(&mut w, 0, B_TAC_DEFENSE, 30, 100);
    let dref = w.building_ref(d) as i32;
    w.step(&[6, crate::orders::O_STANCE, 0, crate::postures::STANCE_CEASE as i32, 2, lref, dref]);
    assert_eq!(w.buildings[l].stance & crate::postures::STANCE_MASK, crate::postures::STANCE_CEASE);
    assert_eq!(w.buildings[d].stance, 0, "la défense ne prend pas de posture");
    for _ in 0..60 {
        w.step(&[]);
    }
    assert_eq!(missiles(&w, W_TAC_MISSILE), 0, "Halte au feu : rien de lui-même");
    let fref = w.building_ref(far);
    w.step(&[6, crate::orders::O_SPECIAL, 0, lref, 136 * TILE, 101 * TILE, fref as i32]);
    for _ in 0..30 {
        w.step(&[]);
    }
    assert!(missiles(&w, W_TAC_MISSILE) >= 1, "la cible désignée, oui");
    // Riposter : rien tant que personne n'a frappé l'équipe
    let mut w = world();
    let l = launcher(&mut w);
    put(&mut w, 1, B_HEAVY_TURRET, 135, 100);
    let lref = w.building_ref(l) as i32;
    w.step(&[5, crate::orders::O_STANCE, 0, crate::postures::STANCE_RETURN as i32, 1, lref]);
    for _ in 0..60 {
        w.step(&[]);
    }
    assert_eq!(missiles(&w, W_TAC_MISSILE), 0, "Riposter : aucun agresseur");
}
