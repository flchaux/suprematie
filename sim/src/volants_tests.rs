//! Tests des deux organismes volants de fin de partie de la Souche (voir docs/spec/races.md, « Géants de la Souche » et
//! « Ichneumon ») : la méduse céleste (forme supérieure de la raie : traînée d'acide, filaments qui saisissent une
//! petite unité au sol et la digèrent, aucune arme contre les avions) et l'ichneumon (il pond dans les unités ennemies ;
//! une unité parasitée qui meurt libère des rongeurs payés par le réseau).

use crate::buildings::{complete_building, place_building, rebuild_power};
use crate::data::*;
use crate::fixed::TILE;
use crate::metamorphose as mm;
use crate::orders::{O_METAMORPH, O_MOVE};
use crate::world::*;
use crate::{essaim, souche};

/// Partie Souche (joueur 0) contre Industriels (joueur 1), sans faune, brouillard désactivé.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    w
}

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

/// Graine-mère du joueur 0 sur un terrain plat (jusqu'à 80 cases à l'est), un câble de `n` racines vers l'est, réserve
/// de 20 000 sève, sels et eau ; renvoie (graine-mère, x, y).
fn base(w: &mut World, n: i32) -> (usize, i32, i32) {
    let heart = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[heart].x, w.buildings[heart].y);
    let (x0, y0, x1, y1) = (hx - 16, hy - 16, hx + 80, hy + 20);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    for k in 0..n {
        let b = place_building(w, 0, B_ROOT, hx + 3 + k, hy + 1, 0).unwrap();
        complete_building(w, b);
    }
    rebuild_power(w);
    steps(w, 2);
    fill(w, heart, 20_000);
    (heart, hx, hy)
}

fn fill(w: &mut World, b: usize, n: i32) {
    let net = w.buildings[b].net as usize;
    w.nets[net].seve = n;
    w.nets[net].sels = n;
    w.nets[net].eau = n;
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    let s = slot_of(w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2));
    w.units.cold[s].stun = 0;
    s
}

fn kind_of(key: &str) -> u16 {
    UNITS.iter().position(|u| u.key == key).unwrap() as u16
}

fn count(w: &World, owner: u8, kind: u16) -> usize {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == owner && w.units.kind[s] == kind).count()
}

fn acid_of(w: &World, owner: u8) -> usize {
    w.acid.iter().filter(|a| a.owner == owner && a.until > w.tick).count()
}

/// La méduse céleste est un géant volant du palier 6, sans arme contre les avions, forme supérieure de la raie (grande
/// chrysalide) ; l'ichneumon, un volant du palier 5 pondu par portées de quatre. Leurs recherches, à la fin de TECHS,
/// sont de leur palier, après Raies et Frelons. Une raie évolue sur son terreau, pas au-dessus d'un bâtiment.
#[test]
fn the_medusa_comes_from_the_ray_and_the_ichneumon_from_the_seed_heart() {
    let m = udef(U_MEDUSA);
    assert!(m.bio && m.race == RACE_SOUCHE && m.layer == Layer::Air && m.tier == 6 && m.factory == FactoryKind::None);
    assert_eq!((m.tech, TECHS[T_S_MEDUSAS as usize].tier, TECHS[T_S_MEDUSAS as usize].prereq), (T_S_MEDUSAS, 6, &[T_S_RAYS][..]));
    assert!(m.weapons.iter().all(|&wi| WEAPONS[wi as usize].mask & M_AIR == 0), "aucune arme contre les avions");
    let i = udef(U_ICHNEUMON);
    assert!(i.bio && i.race == RACE_SOUCHE && i.layer == Layer::Air && i.litter == 4 && i.factory == FactoryKind::Land);
    assert_eq!((i.tech, TECHS[T_S_ICHNEUMONS as usize].tier, i.tier), (T_S_ICHNEUMONS, 5, 5));
    assert_eq!(TECHS[T_S_ICHNEUMONS as usize].prereq, &[T_S_HORNETS][..]);
    assert_eq!(mm::target_of(U_RAY), Some(U_MEDUSA));
    assert_eq!(mm::chrysalis_of(U_MEDUSA), U_CHRYSALIS_L);
    assert_eq!((mm::target_of(U_MEDUSA), mm::target_of(U_ICHNEUMON)), (None, None));
    let mut w = game();
    w.players[0].set_tech(T_S_COLOSSI);
    assert_eq!((souche::hp_mult(&w, 0, U_MEDUSA), souche::dmg_mult(&w, 0, U_MEDUSA)), (1250, 125), "Colosses la renforce");
    // une raie vétérane, sur son terreau, se met en cocon et en sort méduse
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 8);
    let r = unit(&mut w, U_RAY, 0, hx + 6, hy + 2);
    let id = w.unit_id(r);
    w.units.cold[r].lvl = 3;
    assert_eq!(mm::check(&w, r), Err(mm::R_TECH));
    w.players[0].set_tech(T_S_MEDUSAS);
    assert_eq!(mm::check(&w, r), Ok(U_MEDUSA));
    // au-dessus de la graine-mère, elle ne peut pas se poser
    let (x, y) = (w.units.x[r], w.units.y[r]);
    (w.units.x[r], w.units.y[r]) = ((hx + 1) * TILE + TILE / 2, (hy + 1) * TILE + TILE / 2);
    assert!(!w.map.passable(hx + 1, hy + 1, crate::units::pass_mask(Layer::Land)));
    assert_eq!(mm::check(&w, r), Err(mm::R_SOIL), "pas de cocon sur un bâtiment");
    (w.units.x[r], w.units.y[r]) = (x, y);
    order(&mut w, 0, O_METAMORPH, &[1, id as i32]);
    assert_eq!(w.units.kind[r], U_CHRYSALIS_L);
    steps(&mut w, mm::duration(U_MEDUSA) + 30);
    assert_eq!(w.units.kind[r], U_MEDUSA, "la méduse céleste est sortie");
    assert_eq!(w.unit_id(r), id, "même identifiant");
}

/// En avançant, la méduse sème une traînée de flaques d'acide (quelques-unes à la fois) ; à l'arrêt, plus rien.
#[test]
fn the_medusa_sows_a_trail_of_acid_as_it_drifts() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let m = unit(&mut w, U_MEDUSA, 0, hx + 30, hy + 5);
    let id = w.unit_id(m);
    steps(&mut w, 100);
    assert_eq!(acid_of(&w, 0), 0, "immobile : pas de flaque");
    let (x0, y0) = (w.units.x[m], w.units.y[m]);
    let to = x0 + 25 * TILE;
    order(&mut w, 0, O_MOVE, &[0, to, y0, 1, id as i32, to, y0]);
    let mut most = 0;
    let mut xs = Vec::new();
    for _ in 0..300 {
        w.step(&[]);
        most = most.max(acid_of(&w, 0));
        for a in &w.acid {
            if !xs.contains(&a.x) {
                xs.push(a.x);
            }
        }
    }
    assert!(w.units.x[m] > x0 + 10 * TILE, "elle avance");
    assert!(xs.len() >= 5, "une traînée : {} flaques", xs.len());
    assert!(xs.iter().all(|&x| x >= x0 && x <= w.units.x[m]), "derrière elle");
    assert!((2..=5).contains(&most), "quelques flaques à la fois : {most}");
    // arrivée, elle s'arrête : la traînée s'efface
    steps(&mut w, 600);
    assert_eq!(acid_of(&w, 0), 0);
}

/// Les filaments de la méduse saisissent une seule petite unité au sol ennemie à la fois : ils l'immobilisent et la
/// digèrent ; ni un géant, ni un avion, ni un bâtiment. Ce qu'elle tue lui rend un quart de ses points de vie.
#[test]
fn the_medusa_grabs_one_small_ground_unit_and_feeds_on_it() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let (x, y) = (hx + 40, hy + 5);
    let m = unit(&mut w, U_MEDUSA, 0, x, y);
    let a = unit(&mut w, U_LIGHT_TANK, 1, x, y + 1);
    let b = unit(&mut w, U_LIGHT_TANK, 1, x + 1, y);
    // un géant juste dessous, un intercepteur à portée, un mur : jamais saisis (tenus immobiles)
    let giant = unit(&mut w, U_SIEGE_WALKER, 1, x - 1, y - 1);
    let air = unit(&mut w, kind_of("interceptor"), 1, x + 3, y);
    for s in [giant, air] {
        w.units.cold[s].stun = 10_000;
    }
    w.players[1].set_tech(bdef(B_WALL).tech);
    let wall = place_building(&mut w, 1, B_WALL, x, y - 2, 0).expect("mur");
    complete_building(&mut w, wall);
    let wall_hp = w.buildings[wall].hp;
    w.units.hp[m] = 5_000;
    steps(&mut w, 40);
    let full = udef(U_LIGHT_TANK).hp;
    let hurt: Vec<usize> = [a, b].into_iter().filter(|&s| w.units.hp[s] < full).collect();
    assert_eq!(hurt.len(), 1, "une proie à la fois");
    assert!(w.units.cold[hurt[0]].stun > 0, "la proie est immobilisée");
    let prey = hurt[0];
    let mut k = 0;
    while w.units.alive[prey] && w.units.kind[prey] == U_LIGHT_TANK && k < 600 {
        w.step(&[]);
        k += 1;
    }
    assert!(k < 600, "la proie est digérée");
    assert!(w.units.hp[m] >= 5_000 + full / 4, "elle s'en nourrit : {}", w.units.hp[m]);
    assert_eq!(w.units.hp[giant], udef(U_SIEGE_WALKER).hp, "pas de géant");
    assert_eq!(w.units.hp[air], udef(kind_of("interceptor")).hp, "pas d'avion");
    assert_eq!(w.buildings[wall].hp, wall_hp, "pas de bâtiment");
    assert!(!essaim::small_prey(&w, giant) && essaim::small_prey(&w, a));
}

/// L'ichneumon marque sa cible (une unité ennemie) pendant 20 s ; morte pendant ce délai, elle libère des rongeurs au
/// joueur de l'ichneumon (2 à 4 selon sa taille), payés par son réseau ; morte après, ou sans réserve, rien.
#[test]
fn a_parasitized_unit_releases_gnawers_when_it_dies() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 0);
    let (x, y) = (hx + 40, hy + 5);
    let ich = unit(&mut w, U_ICHNEUMON, 0, x, y);
    let t = unit(&mut w, U_LIGHT_TANK, 1, x + 5, y);
    w.units.cold[t].stun = 10_000;
    steps(&mut w, 60);
    assert!(w.units.hp[t] < udef(U_LIGHT_TANK).hp, "l'aiguillon touche");
    assert!(w.units.cold[t].parasite > w.tick && w.units.cold[t].parasite <= w.tick + essaim::PARASITE_TICKS, "parasitée pour 20 s");
    assert_eq!(w.units.cold[t].parasite_by, 1, "par le joueur 0");
    // l'ichneumon s'éloigne ; le char meurt pendant le délai : deux rongeurs (petite victime) sortent de la carcasse
    w.units.x[ich] -= 30 * TILE;
    let net = w.buildings[h].net as usize;
    let (seve, sels) = (w.nets[net].seve, w.nets[net].sels);
    let (tx, ty) = (w.units.x[t], w.units.y[t]);
    crate::combat::damage_unit(&mut w, t, 100_000, 0);
    w.step(&[]);
    assert_eq!(count(&w, 0, U_GNAWER), 2, "deux rongeurs");
    for s in (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_GNAWER) {
        assert!((w.units.x[s] - tx).abs() <= 3 * TILE && (w.units.y[s] - ty).abs() <= 3 * TILE, "nés de la carcasse");
    }
    let cost = |it: u8| udef(U_GNAWER).cost.iter().find(|c| c.0 == it).unwrap().1 as i32;
    assert!(w.nets[net].seve <= seve - 2 * cost(SEVE) + 2 && w.nets[net].sels <= sels - 2 * cost(SELS), "payés par le réseau");
    // une grosse victime en libère quatre
    let g = unit(&mut w, U_SIEGE_WALKER, 1, x + 10, y + 6);
    let pid = w.unit_id(g);
    essaim::parasitize(&mut w, pid, 0);
    crate::combat::damage_unit(&mut w, g, 1_000_000, 0);
    w.step(&[]);
    assert_eq!(count(&w, 0, U_GNAWER), 6, "quatre de plus");
    // morte après le délai : rien
    let late = unit(&mut w, U_LIGHT_TANK, 1, x + 10, y - 6);
    w.units.cold[late].stun = 10_000;
    let pid = w.unit_id(late);
    essaim::parasitize(&mut w, pid, 0);
    steps(&mut w, essaim::PARASITE_TICKS + 1);
    crate::combat::damage_unit(&mut w, late, 100_000, 0);
    w.step(&[]);
    assert_eq!(count(&w, 0, U_GNAWER), 6, "délai passé");
    // sans réserve : rien
    let poor = unit(&mut w, U_LIGHT_TANK, 1, x + 14, y - 6);
    let pid = w.unit_id(poor);
    essaim::parasitize(&mut w, pid, 0);
    for n in w.nets.iter_mut() {
        if n.owner == 0 {
            n.seve = 0;
        }
    }
    crate::combat::damage_unit(&mut w, poor, 100_000, 0);
    w.step(&[]);
    assert_eq!(count(&w, 0, U_GNAWER), 6, "sans sève, aucun rongeur");
    // un allié ne se parasite pas
    let own = unit(&mut w, U_GNAWER, 0, x - 3, y);
    let pid = w.unit_id(own);
    essaim::parasitize(&mut w, pid, 0);
    assert_eq!(w.units.cold[own].parasite, 0);
}

/// La ponte d'un ichneumon est sauvegardée (format 35) et comptée dans l'empreinte ; une sauvegarde du format 34 se
/// relit sans unité parasitée.
#[test]
fn a_parasite_survives_a_save_and_an_older_save_still_loads() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 0);
    let t = unit(&mut w, U_LIGHT_TANK, 1, hx + 40, hy + 5);
    let tid = w.unit_id(t);
    let before = w.hash();
    essaim::parasitize(&mut w, tid, 0);
    assert_ne!(w.hash(), before, "comptée dans l'empreinte");
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.hash(), w.hash());
    assert_eq!((r.units.cold[t].parasite, r.units.cold[t].parasite_by), (w.units.cold[t].parasite, 1));
    crate::combat::damage_unit(&mut w, t, 100_000, 0);
    crate::combat::damage_unit(&mut r, t, 100_000, 0);
    for _ in 0..100 {
        assert_eq!(w.step(&[]), r.step(&[]));
    }
    assert_eq!(count(&r, 0, U_GNAWER), 2);
    // format 34 : le champ n'existe pas, l'unité n'est plus parasitée
    let mut old = game();
    let (_, hx, hy) = base(&mut old, 0);
    let t = unit(&mut old, U_LIGHT_TANK, 1, hx + 40, hy + 5);
    steps(&mut old, 10);
    let mut back = crate::save::restore(&crate::save::write(&old, 34, &[])).expect("format 34 relu");
    assert_eq!(back.hash(), old.hash());
    for _ in 0..50 {
        assert_eq!(old.step(&[]), back.step(&[]));
    }
    let tid = old.unit_id(t);
    essaim::parasitize(&mut old, tid, 0);
    let back = crate::save::restore(&crate::save::write(&old, 34, &[])).expect("format 34 relu");
    assert_eq!(back.units.cold[t].parasite, 0);
}
