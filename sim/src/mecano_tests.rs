//! Tests du mécano des Transhumants et de la réparation des épaves (voir docs/spec/races.md, « Mécano et épaves ») :
//! mécano livré avec l'atelier, épaves récupérables, rayon tracteur (un, deux puis trois épaves avec l'amélioration),
//! réparation à moitié prix avec l'expérience et les améliorations, perte d'une amélioration tirée au sort,
//! suppression, repli et destruction de l'atelier, sauvegarde.

use crate::ameliorations::*;
use crate::buildings::{complete_building, factory_has, factory_room, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::mecano::*;
use crate::orders::*;
use crate::world::*;

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Partie d'un Transhumant (joueur 0, allié du joueur 1 ; le joueur 2 est un ennemi) sur un terrain plat, réseau partout,
/// et un atelier déployé au milieu. Renvoie l'atelier.
fn shop_game() -> (World, usize) {
    let mut w = World::new(&[777, 512, 0, 3, 0, 0, 100, 100, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32, RACE_INDUS as i32]);
    w.map.spots.retain(|s| !(s.x >= 178 && s.x <= 330 && s.y >= 178 && s.y <= 330));
    for y in 180..330 {
        for x in 180..330 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.infinite_grid = true;
    w.players[0].set_tech(T_T_FITTINGS);
    w.players[0].set_tech(T_T_FITTINGS2);
    w.players[0].purse[RELEVES as usize] = 1000;
    let b = place_building(&mut w, 0, B_T_WORKSHOP, 250, 250, 0).expect("atelier");
    complete_building(&mut w, b);
    steps(&mut w, 1);
    (w, b)
}

/// Une unité du joueur `p` détruite en (x, y) (cases), avec cette expérience, cette vétérance et ces améliorations.
fn kill_at(w: &mut World, p: u8, kind: u16, x: i32, y: i32, lvl: u8, mods: u64) {
    let id = w.spawn_unit(kind, p, x * TILE, y * TILE);
    let s = w.unit(id).unwrap();
    w.units.cold[s].xp = 1000 + lvl as u32;
    w.units.cold[s].lvl = lvl;
    w.units.cold[s].mods = mods;
    w.units.hp[s] = 0;
    w.dead_units.push(s as u32);
    w.step(&[]);
}

fn salvage(w: &World) -> Vec<usize> {
    (0..w.wrecks.len()).filter(|&k| w.wrecks[k].alive && w.wrecks[k].owner != 0).collect()
}

fn mecanos(w: &World) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_MECANO).collect()
}

fn rider_mods() -> u64 {
    M_RIDER_TWIN as u64 | (M_RIDER_PLATE as u64) << 8 | (M_RIDER_REPAIR as u64) << 16
}

/// Fait tourner la partie jusqu'à ce que l'atelier `b` garde `n` épaves ; renvoie le plus grand train vu.
fn until_stored(w: &mut World, b: usize, n: usize, max_ticks: u32) -> usize {
    let r = w.building_ref(b);
    let mut longest = 0;
    for _ in 0..max_ticks {
        w.step(&[]);
        longest = longest.max(mecanos(w).iter().map(|&s| w.units.cold[s].aboard.len()).max().unwrap_or(0));
        if hulks_at(w, r).count() >= n {
            return longest;
        }
    }
    panic!("{} épaves ramenées au lieu de {n}", hulks_at(w, r).count());
}

#[test]
fn a_deployed_workshop_comes_with_its_mecano() {
    let (w, b) = shop_game();
    let m = mecanos(&w);
    assert_eq!(m.len(), 1, "un mécano livré avec l'atelier");
    assert_eq!(w.units.cold[m[0]].parent, w.building_ref(b));
    assert_eq!(w.units.owner[m[0]], 0);
    // (les épaves des unités éligibles seulement : pas l'Arche, ni un chenillard, ni le mécano)
    assert!(eligible(U_RIDER) && eligible(U_T_CART) && eligible(U_SHIELD_CART) && eligible(U_MASTIFF));
    assert!(!eligible(U_ARK) && !eligible(U_CH_WORKSHOP) && !eligible(U_MECANO) && !eligible(U_ARK_CAR) && !eligible(U_TUR_GUN) && !eligible(U_LIGHT_TANK));
}

#[test]
fn a_wreck_keeps_its_unit_and_does_not_merge() {
    let (mut w, _) = shop_game();
    kill_at(&mut w, 0, U_RIDER, 290, 250, 2, rider_mods());
    kill_at(&mut w, 0, U_RIDER, 290, 251, 0, 0);
    let sv = salvage(&w);
    assert_eq!(sv.len(), 2, "deux épaves à part, pas une seule");
    let wk = &w.wrecks[sv[0]];
    assert_eq!((wk.owner, wk.model, wk.lvl, wk.xp, wk.mods), (1, U_RIDER + 1, 2, 1002, rider_mods()));
    // une unité des Industriels laisse des débris ordinaires
    kill_at(&mut w, 2, U_LIGHT_TANK, 200, 300, 0, 0);
    assert_eq!(salvage(&w).len(), 2);
}

#[test]
fn the_mecano_tows_a_wreck_home_with_a_visible_beam() {
    let (mut w, b) = shop_game();
    kill_at(&mut w, 0, U_RIDER, 280, 251, 3, rider_mods());
    let k = salvage(&w)[0];
    let m = mecanos(&w)[0];
    // il va la chercher, l'accroche : elle le suit, et le tampon de rendu donne la position du mécano (rayon)
    let mut hooked = false;
    for _ in 0..400 {
        w.step(&[]);
        if w.wrecks[k].hook == 1 {
            hooked = true;
            break;
        }
    }
    assert!(hooked, "épave accrochée");
    assert_eq!(w.wrecks[k].tow, w.unit_id(m) + 1);
    let x0 = w.wrecks[k].x;
    steps(&mut w, 20);
    assert_ne!(w.wrecks[k].x, x0, "l'épave suit le mécano");
    let d = crate::fixed::dist(w.wrecks[k].x, w.wrecks[k].y, w.units.x[m], w.units.y[m]);
    assert!(d <= 3 * TILE, "derrière lui ({d})");
    let f = crate::render::render(&w, 0, 0, 511, 511, 1, -1, false);
    let pos = f.windows(6).any(|q| q[0] == w.wrecks[k].x && q[1] == w.wrecks[k].y && q[4] == w.units.x[m] && q[5] == w.units.y[m]);
    assert!(pos, "rayon tracteur dans le tampon de rendu");
    // tractée, personne ne la recycle, pas même un ennemi
    assert!(!salvage_ok(&w, k, 2));
    until_stored(&mut w, b, 1, 600);
    let h = w.hulks[0];
    assert_eq!((h.kind, h.lvl, h.xp, h.mods, h.state), (U_RIDER, 3, 1003, rider_mods(), H_STORED));
    assert!(!w.wrecks[k].alive, "l'épave a quitté le sol");
}

#[test]
fn the_tractor_upgrade_tows_two_then_three_wrecks() {
    assert_eq!(slots(U_CH_WORKSHOP).len(), 3, "troisième emplacement de l'atelier");
    assert_eq!((MODS[M_SHOP_TOW1 as usize].slot, MODS[M_SHOP_TOW2 as usize].base), (SLOT_TOW, M_SHOP_TOW1));
    for (fit, want) in [(0u8, 1usize), (M_SHOP_TOW1, 2), (M_SHOP_TOW2, 3)] {
        let (mut w, b) = shop_game();
        if fit != 0 {
            w.buildings[b].mods = (fit as u64) << (8 * SLOT_TOW);
        }
        assert_eq!(tow_max(&w.buildings[b]), want);
        for k in 0..4 {
            kill_at(&mut w, 0, U_TRACKER, 285 + 3 * k, 262, 0, 0);
        }
        let longest = until_stored(&mut w, b, 4, 3000);
        assert_eq!(longest, want, "épaves tractées à la fois");
    }
    // l'amélioration s'installe par l'ordre du joueur (palier II après le I)
    let (mut w, b) = shop_game();
    put_near(&mut w, b);
    assert_eq!(blocked(&w, Host::B(b), M_SHOP_TOW2), 3, "le palier II demande le I");
    let r = w.building_ref(b) as i32;
    order(&mut w, 0, O_MOD_INSTALL, &[M_SHOP_TOW1 as i32, 1, r]);
    assert_eq!(w.buildings[b].mod_job, M_SHOP_TOW1);
}

/// Jusqu'au début de la réparation de l'épave `id` (la réserve de l'atelier endormi la paie à son réveil).
fn until_repairing(w: &mut World, id: u32) {
    for _ in 0..40 {
        if w.hulks.iter().any(|h| h.id == id && h.state == H_REPAIRING) {
            return;
        }
        w.step(&[]);
    }
    panic!("réparation pas commencée");
}

/// Une soute garnie collée à l'atelier : réserve pour les améliorations.
fn put_near(w: &mut World, b: usize) -> usize {
    let (x, y) = (w.buildings[b].x, w.buildings[b].y);
    let h = place_building(w, 0, B_T_HOLD, x + 3, y, 0).expect("soute");
    complete_building(w, h);
    for it in 1..=ENERGY_CELL {
        crate::drones::put(&mut w.buildings[h].stash, it, 400);
    }
    h
}

/// Une épave de cavalier déposée dans l'atelier `b`, par le mécano.
fn stored_rider(w: &mut World, b: usize, lvl: u8, mods: u64) -> u32 {
    kill_at(w, 0, U_RIDER, 262, 251, lvl, mods);
    until_stored(w, b, hulks_at(w, w.building_ref(b)).count() + 1, 800);
    w.hulks.last().unwrap().id
}

#[test]
fn a_repair_costs_half_the_unit_and_gives_back_its_experience_and_upgrades() {
    let (mut w, b) = shop_game();
    let id = stored_rider(&mut w, b, 3, rider_mods());
    let r = w.building_ref(b) as i32;
    order(&mut w, 0, O_HULK, &[r, id as i32, 0]);
    // la réserve de l'atelier attend la moitié du coût (14 acier, 10 engrenages, 8 circuits : 7, 5, 4)
    assert_eq!(repair_cost(U_RIDER), vec![(STEEL, 7), (GEAR, 5), (CIRCUIT, 4)]);
    assert_eq!(w.buildings[b].fix, U_RIDER + 1);
    assert!(factory_room(&w.buildings[b], STEEL) >= 7, "la réserve demande l'acier de la réparation");
    for it in [STEEL, GEAR, CIRCUIT] {
        crate::buildings::factory_put(&mut w.buildings[b], it, 10);
    }
    until_repairing(&mut w, id);
    assert_eq!([STEEL, GEAR, CIRCUIT].map(|it| factory_has(&w.buildings[b], it)), [3, 5, 6], "moitié du coût payée");
    assert_eq!(w.hulks[0].state, H_REPAIRING);
    let riders = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_RIDER).collect::<Vec<_>>();
    // moitié du temps de fabrication (18 s : 9 s)
    assert_eq!(repair_ticks(U_RIDER), 180);
    steps(&mut w, 170);
    assert!(riders(&w).is_empty(), "pas encore");
    steps(&mut w, 15);
    let s = riders(&w);
    assert_eq!(s.len(), 1, "le cavalier ressort de l'atelier");
    let c = &w.units.cold[s[0]];
    assert_eq!((c.lvl, c.xp), (3, 1003), "son expérience et sa vétérance");
    let lost = rider_mods() ^ c.mods;
    assert!(lost == 0 || [0xffu64, 0xff00, 0xff0000].iter().any(|&m| lost == rider_mods() & m), "toutes ses améliorations, ou toutes moins une");
    assert_eq!(w.units.hp[s[0]], w.max_hp(s[0]));
    assert!(w.hulks.is_empty() && w.buildings[b].fix == 0);
}

#[test]
fn the_lost_upgrade_is_drawn_by_the_game_generator() {
    // une fois sur deux, une amélioration perdue, choisie au hasard parmi les siennes
    let mut lost = 0;
    let mut which = [0; 3];
    for seed in 0..200u64 {
        let mut rng = crate::rng::Rng::new(seed);
        let (m, l) = lose_one(&mut rng, rider_mods());
        if l != 0 {
            lost += 1;
            assert_eq!(m | (l as u64) << (8 * [M_RIDER_TWIN, M_RIDER_PLATE, M_RIDER_REPAIR].iter().position(|&x| x == l).unwrap()), rider_mods());
            which[[M_RIDER_TWIN, M_RIDER_PLATE, M_RIDER_REPAIR].iter().position(|&x| x == l).unwrap()] += 1;
        } else {
            assert_eq!(m, rider_mods());
        }
    }
    assert!((70..=130).contains(&lost), "environ une fois sur deux ({lost})");
    assert!(which.iter().all(|&n| n > 10), "chacune peut partir ({which:?})");
    // sans amélioration, aucun tirage
    let mut rng = crate::rng::Rng::new(5);
    let st = rng.state;
    assert_eq!(lose_one(&mut rng, 0), (0, 0));
    assert_eq!(rng.state, st);
    // en jeu : le tirage est celui du générateur de la partie, au tick de la sortie
    let (mut w, b) = shop_game();
    let id = stored_rider(&mut w, b, 1, rider_mods());
    let r = w.building_ref(b) as i32;
    order(&mut w, 0, O_HULK, &[r, id as i32, 0]);
    for it in [STEEL, GEAR, CIRCUIT] {
        crate::buildings::factory_put(&mut w.buildings[b], it, 10);
    }
    until_repairing(&mut w, id);
    w.buildings[b].progress = repair_ticks(U_RIDER) * crate::buildings::RECIPE_SCALE - 1;
    let mut expect = w.rng.clone();
    let (want, _) = lose_one(&mut expect, rider_mods());
    assert!(tick_repair(&mut w, b));
    let s = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_RIDER).expect("réparé");
    assert_eq!(w.units.cold[s].mods, want);
    assert_eq!(w.rng.state, expect.state);
}

#[test]
fn a_hulk_can_be_cancelled_or_scrapped() {
    let (mut w, b) = shop_game();
    let id = stored_rider(&mut w, b, 0, 0);
    let r = w.building_ref(b) as i32;
    order(&mut w, 0, O_HULK, &[r, id as i32, 0]);
    for it in [STEEL, GEAR, CIRCUIT] {
        crate::buildings::factory_put(&mut w.buildings[b], it, 7);
    }
    until_repairing(&mut w, id);
    // annuler : la réparation payée revient à la réserve (ce qui dépasse sa limite, à la réserve la plus proche)
    order(&mut w, 0, O_HULK, &[r, id as i32, 1]);
    assert_eq!(w.hulks[0].state, H_STORED);
    assert!(!w.buildings[b].working && w.buildings[b].fix == 0);
    // supprimer : l'épave disparaît, rien ne sort
    order(&mut w, 0, O_HULK, &[r, id as i32, 2]);
    assert!(w.hulks.is_empty());
    steps(&mut w, 200);
    assert!(!(0..w.units.alive.len()).any(|s| w.units.alive[s] && w.units.kind[s] == U_RIDER));
    // un autre joueur n'y touche pas
    let id = stored_rider(&mut w, b, 0, 0);
    order(&mut w, 1, O_HULK, &[r, id as i32, 2]);
    assert_eq!(w.hulks.len(), 1);
}

#[test]
fn folding_keeps_the_hulks_aboard_and_destruction_loses_them() {
    let (mut w, b) = shop_game();
    stored_rider(&mut w, b, 2, 0);
    let r = w.building_ref(b) as i32;
    order(&mut w, 0, O_PACK, &[1, r]);
    assert!(mecanos(&w).is_empty(), "le mécano monte à bord");
    let c = (0..w.units.alive.len()).find(|&u| w.units.alive[u] && w.units.kind[u] == U_CH_WORKSHOP).expect("chenillard");
    assert_eq!(w.hulks.len(), 1);
    assert_eq!(w.hulks[0].at, w.unit_id(c), "l'épave reste à bord");
    steps(&mut w, crate::transhumants::FOLD_TICKS as u32 + 2);
    let cid = w.unit_id(c) as i32;
    order(&mut w, 0, O_DEPLOY, &[1, cid]);
    steps(&mut w, crate::transhumants::DEPLOY_TICKS as u32 + 3);
    let b2 = (0..w.buildings.len()).find(|&x| w.buildings[x].alive && w.buildings[x].kind == B_T_WORKSHOP).expect("redéployé");
    assert_eq!(w.hulks[0].at, w.building_ref(b2), "l'épave revient dans l'atelier");
    assert_eq!(mecanos(&w).len(), 1, "le mécano ressort");
    // détruit : le mécano et les épaves déposées sont perdus
    w.buildings[b2].hp = 0;
    w.dead_buildings.push(b2 as u32);
    steps(&mut w, 2);
    assert!(w.hulks.is_empty());
    assert!(mecanos(&w).is_empty());
}

#[test]
fn a_destroyed_mecano_drops_its_wreck_and_comes_back() {
    let (mut w, b) = shop_game();
    kill_at(&mut w, 0, U_RIDER, 280, 251, 0, 0);
    let k = salvage(&w)[0];
    for _ in 0..400 {
        w.step(&[]);
        if w.wrecks[k].hook != 0 {
            break;
        }
    }
    assert_eq!(w.wrecks[k].hook, 1);
    let m = mecanos(&w)[0];
    w.units.hp[m] = 0;
    w.dead_units.push(m as u32);
    w.step(&[]);
    assert!(mecanos(&w).is_empty());
    assert_eq!((w.wrecks[k].alive, w.wrecks[k].hook, w.wrecks[k].tow), (true, 0, 0), "l'épave reste au sol, libre");
    assert_eq!(w.buildings[b].mech_at, w.tick - 1 + MECANO_DELAY);
    steps(&mut w, MECANO_DELAY - 40);
    assert!(mecanos(&w).is_empty(), "pas avant le délai");
    steps(&mut w, 60);
    assert_eq!(mecanos(&w).len(), 1, "l'atelier en refait un");
    until_stored(&mut w, b, 1, 800);
}

#[test]
fn the_mecano_fetches_wrecks_far_from_its_workshop() {
    let (mut w, b) = shop_game();
    // une bande de terrain plat jusqu'à 160 cases à l'est de l'atelier (250, 250)
    for y in 240..262 {
        for x in 330..420 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    assert!(MECANO_RANGE >= 200, "portée : {MECANO_RANGE} cases");
    kill_at(&mut w, 0, U_RIDER, 400, 251, 1, 0);
    until_stored(&mut w, b, 1, 8000);
}

#[test]
fn enemies_may_recycle_a_salvage_wreck_but_allies_may_not() {
    let (mut w, _) = shop_game();
    // hors de portée du mécano (MECANO_RANGE cases de l'atelier), pour qu'il reste au sol
    kill_at(&mut w, 0, U_RIDER, 495, 495, 0, 0);
    let k = salvage(&w)[0];
    assert!(salvage_ok(&w, k, 2), "un ennemi la recycle");
    assert!(!salvage_ok(&w, k, 1), "un allié non");
    // elle dure deux fois plus longtemps que des débris ordinaires
    assert_eq!(SALVAGE_LIFE, 2 * WRECK_LIFE);
    w.wrecks[k].born = w.tick;
    steps(&mut w, WRECK_LIFE + 200);
    assert!(w.wrecks[k].alive, "encore là après la vie des débris");
    steps(&mut w, WRECK_LIFE);
    assert!(!w.wrecks[k].alive);
}

#[test]
fn hulks_and_tows_survive_a_save() {
    let (mut w, b) = shop_game();
    stored_rider(&mut w, b, 2, rider_mods());
    let r = w.building_ref(b) as i32;
    let id = w.hulks[0].id as i32;
    order(&mut w, 0, O_HULK, &[r, id, 0]);
    kill_at(&mut w, 0, U_RIDER, 282, 251, 1, M_RIDER_TWIN as u64);
    steps(&mut w, 120);
    assert!(salvage(&w).iter().any(|&k| w.wrecks[k].tow != 0), "une épave visée ou tractée");
    let mut w2 = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    assert_eq!(w2.hash(), w.hash());
    assert_eq!((w2.hulks[0].kind, w2.hulks[0].mods, w2.hulks[0].state, w2.buildings[b].fix), (U_RIDER, rider_mods(), H_ASKED, U_RIDER + 1));
    for _ in 0..300 {
        w.step(&[]);
        w2.step(&[]);
    }
    assert_eq!(w2.hash(), w.hash(), "même suite après relecture");
    assert_eq!(w2.hulks.len(), 2);
}

