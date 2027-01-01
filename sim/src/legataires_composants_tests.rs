//! Anciens : les composants du vaisseau amiral, leurs points de vie, les dégâts localisés et ce que le vaisseau perd avec
//! chacun (voir composants.rs ; les autres grandes unités : composants_tests.rs).

use crate::ameliorations::{attack_range, speed, unit_radar, unit_shield};
use crate::combat::{area_damage, damage_unit, kind_target};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::composants::*;
use crate::legataires::porteur::{places, HG_IN, HG_OUT, PLACES};
use crate::legataires::*;
use crate::orders::*;
use crate::sorties::{EV_UNIT_IN, EV_UNIT_OUT};
use crate::units::{can_load, load_unit};
use crate::world::*;

/// Composants du vaisseau amiral : combien, et rang des premiers de chaque sorte après ses 31 canons.
const N: usize = 38;
const ARMS: usize = 32;
const FORGE: usize = 31;
const HANGAR: usize = plans::AMIRAL_HANGAR;
const BOUCLIER: usize = 34;
const PROPULSEUR: usize = 35;
const PASSERELLE: usize = 37;
/// Sortes désignées par les tests.
const K_TOURELLE: u8 = 3;
const K_PROPULSEUR: u8 = 7;

fn layout() -> &'static Plan {
    plan(U_L_AMIRAL).unwrap()
}

fn order(w: &mut World, code: i32, player: i32, args: &[i32]) {
    let mut o = vec![0, code, player];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs, sans brouillard : le joueur 0 joue les Anciens, le joueur 1 les Industriels ; son compte est plein.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.fog = false;
    w.players[0].purse[MASSE as usize] = 5_000;
    w.players[0].purse[ENERGIE as usize] = 50_000;
    w
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Unité `kind` du joueur `p`, posée à (`dx`, `dy`) cases de la Cité, vers le milieu de la carte.
fn put(w: &mut World, kind: u16, p: u8, dx: i32, dy: i32) -> usize {
    let c = w.unit(w.players[0].commander).unwrap();
    let d = if w.units.x[c] < w.map.w * TILE / 2 { 1 } else { -1 };
    slot_of(w.spawn_unit(kind, p, w.units.x[c] + dx * d * TILE, w.units.y[c] + dy * TILE))
}

/// Vaisseau amiral à `dx` cases de la Cité, sans bouclier (en panne pour longtemps) ni drones, proue vers +x : tribord est
/// vers +y.
fn ship(w: &mut World, dx: i32) -> usize {
    let a = put(w, U_L_AMIRAL, 0, dx, 0);
    w.units.facing[a] = 0;
    w.units.cold[a].shield = 0;
    w.units.cold[a].shield_down = u16::MAX;
    w.units.cold[a].rack_pause = true;
    a
}

/// Un coup de `dmg` au but sur le composant `k`.
fn hit(w: &mut World, a: usize, k: usize, dmg: i32) {
    w.hit_part = k as u8 + 1;
    damage_unit(w, a, dmg, 1);
    w.hit_part = 0;
}

/// Le composant `k` est détruit d'un coup, sans que la coque en souffre.
fn wreck(w: &mut World, a: usize, k: usize) {
    let hp = w.units.hp[a];
    let left = life(w, a, k);
    hit(w, a, k, 2 * left);
    assert!(down(w, a, k), "composant {k} détruit");
    w.units.hp[a] = hp;
}

/// Points de vie que les composants ont perdus.
fn lost(w: &World, a: usize) -> Vec<i32> {
    (0..N).map(|k| max(w, a, k) - life(w, a, k)).collect()
}

/// Rangs des composants touchés.
fn touched(w: &World, a: usize) -> Vec<usize> {
    lost(w, a).iter().enumerate().filter(|(_, &l)| l > 0).map(|(k, _)| k).collect()
}

/// Un coup de l'arme `wi` du joueur 1 sur le vaisseau `a`, tiré de (x, y), et le temps qu'il arrive.
fn shoot(w: &mut World, a: usize, wi: usize, x: i32, y: i32) {
    let t = w.unit_id(a);
    crate::combat::fire(w, 1, wi, x, y, t, 100, NONE);
    while !w.projectiles.is_empty() {
        crate::combat::update_projectiles(w);
    }
}

/// Dégâts d'un tir de l'arme `wi` sur lui, salve entière, selon leurs familles.
fn dealt(wi: usize) -> i32 {
    crate::familles::apply(wi as u8, crate::familles::unit_category(U_L_AMIRAL), WEAPONS[wi].dmg) * WEAPONS[wi].salvo.max(1) as i32
}

/// Arme d'une unité, par sa clé.
fn gun(key: &str, rank: usize) -> usize {
    UNITS.iter().find(|u| u.key == key).unwrap().weapons[rank] as usize
}

/// La table suit les armes du vaisseau, et les composants valent à eux tous autant que la coque.
#[test]
fn the_table_follows_the_guns_and_weighs_as_much_as_the_hull() {
    let (d, p) = (udef(U_L_AMIRAL), layout());
    assert_eq!((p.parts.len(), p.arms, d.weapons.len()), (N, ARMS, FORGE), "un composant par canon, puis la forge à drones");
    for k in 1..FORGE {
        assert_eq!(d.weapons[k] == d.weapons[k - 1], p.parts[k].kind == p.parts[k - 1].kind, "canon {k} : même arme, même sorte");
    }
    assert!((0..FORGE).all(|k| p.role(k) == Role::Gun));
    let roles: Vec<Role> = (FORGE..N).map(|k| p.role(k)).collect();
    assert_eq!(roles, [Role::Forge, Role::Hangar, Role::Hangar, Role::Shield, Role::Drive, Role::Drive, Role::Radar]);
    assert_eq!([HANGAR, BOUCLIER, PROPULSEUR, PASSERELLE].map(|k| p.role(k)), [Role::Hangar, Role::Shield, Role::Drive, Role::Radar]);
    assert!(p.parts[HANGAR].r < 0 && p.parts[PROPULSEUR].r < 0, "bâbord d'abord");
    assert_eq!(p.parts.iter().map(|q| p.kinds[q.kind as usize].hp).sum::<i32>(), d.hp);
    let mut w = game();
    let a = ship(&mut w, 90);
    for k in 0..N {
        let (x, y) = place(&w, a, k);
        assert_eq!(gap2(&w, a, x, y), 0, "composant {k} sur la coque");
    }
    assert_eq!(total(&w, a), w.max_hp(a));
    // ils gagnent des niveaux avec la coque
    w.units.cold[a].lvl = 2;
    assert!((total(&w, a) - w.max_hp(a)).abs() < N as i32);
}

#[test]
fn a_hit_is_shared_between_the_part_and_the_hull() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let hp = w.units.hp[a];
    hit(&mut w, a, 1, 1000);
    assert_eq!((w.units.hp[a], lost(&w, a)[1], touched(&w, a)), (hp - 500, 500, vec![1]));
    // ce que le composant ne peut plus encaisser va à la coque
    let left = life(&w, a, 1);
    hit(&mut w, a, 1, 2 * left + 600);
    assert!(down(&w, a, 1));
    assert_eq!(hp - w.units.hp[a] + lost(&w, a)[1], 1000 + 2 * left + 600, "aucun dégât ne se perd");
    // détruit, il n'encaisse plus rien
    let hp = w.units.hp[a];
    hit(&mut w, a, 1, 1000);
    assert_eq!(w.units.hp[a], hp - 1000);
    // un tir qui ne vise que la coque, un coup sans lieu connu
    let before = lost(&w, a);
    w.hit_part = 6 | HULL_ONLY;
    damage_unit(&mut w, a, 1000, 1);
    w.hit_part = 0;
    damage_unit(&mut w, a, 1000, 1);
    assert_eq!((w.units.hp[a], lost(&w, a)), (hp - 3000, before));
}

#[test]
fn its_shield_takes_the_blows_first() {
    let mut w = game();
    let a = ship(&mut w, 90);
    w.units.cold[a].shield = 1300;
    w.units.cold[a].shield_down = 0;
    let hp = w.units.hp[a];
    hit(&mut w, a, 1, 1000);
    assert_eq!((w.units.cold[a].shield, w.units.hp[a], touched(&w, a)), (300, hp, vec![]));
    hit(&mut w, a, 1, 1000);
    assert_eq!((w.units.cold[a].shield, w.units.hp[a], lost(&w, a)[1]), (0, hp - 350, 350));
}

/// Sans consigne, un tir touche le vaisseau du côté du tireur : jamais l'autre flanc, et pas toujours au même endroit.
#[test]
fn a_shot_lands_on_the_side_it_comes_from() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    let wi = gun("aa_cruiser", 0);
    for (dx, dy, name) in [(0, 30, "tribord"), (0, -30, "bâbord"), (30, 0, "proue"), (-30, 0, "poupe")] {
        w.units.cold[a].parts.clear();
        for n in 0..120 {
            w.tick += 40;
            shoot(&mut w, a, wi, x + dx * TILE + n, y + dy * TILE);
        }
        let on = touched(&w, a);
        assert!(on.len() >= 15, "{name} : {on:?}");
        for k in on {
            let p = &layout().parts[k];
            assert!(p.f * dx.signum() + p.r * dy.signum() >= -3 * TILE, "{name} : composant {k}");
        }
    }
    // le même tireur garde le même endroit un moment
    w.tick = 4000;
    let t = w.unit_id(a);
    let spot = |w: &World| aim(w, 1, 77, wi, x, y + 30 * TILE, t).unwrap();
    let first = spot(&w);
    w.tick += 39;
    assert_eq!(spot(&w), first);
    assert_eq!((first.1, first.2), place(&w, a, first.0 as usize - 1), "il va vraiment là");
}

/// Ce que le joueur désigne reçoit tous ses tirs, tant qu'il en reste ; puis ils se répartissent à nouveau.
#[test]
fn shots_go_where_the_player_sends_them() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let id = w.unit_id(a) as i32;
    let (x, y) = (w.units.x[a], w.units.y[a] + 30 * TILE);
    let wi = gun("aa_cruiser", 0);
    let salvo = |w: &mut World, n: i32| {
        w.units.cold[a].parts.clear();
        for i in 0..n {
            w.tick += 40;
            shoot(w, a, wi, x + i, y);
        }
        touched(w, a)
    };
    // un composant de l'autre flanc
    order(&mut w, O_PART, 1, &[id, 9]);
    assert_eq!(w.units.cold[a].marks, [(1, 9)]);
    assert_eq!(salvo(&mut w, 20), [9]);
    // tous ceux d'une sorte, le plus proche d'abord
    order(&mut w, O_PART, 1, &[id, AIM_KIND + K_TOURELLE as i32]);
    let on = salvo(&mut w, 20);
    assert!(on.len() == 1 && layout().parts[on[0]].kind == K_TOURELLE && layout().parts[on[0]].r > 0, "{on:?}");
    wreck(&mut w, a, on[0]);
    let next = salvo(&mut w, 20);
    assert!(next.len() == 1 && layout().parts[next[0]].kind == K_TOURELLE && next != on, "{next:?}");
    // toutes les armes, puis la coque seule
    order(&mut w, O_PART, 1, &[id, AIM_ARMS]);
    assert!(salvo(&mut w, 20).iter().all(|&k| k < ARMS));
    order(&mut w, O_PART, 1, &[id, AIM_HULL]);
    let hp = w.units.hp[a];
    assert_eq!(salvo(&mut w, 20), [0usize; 0]);
    assert_eq!(w.units.hp[a], hp - 20 * dealt(wi));
    // plus rien en particulier
    order(&mut w, O_PART, 1, &[id, -1]);
    assert!(w.units.cold[a].marks.is_empty());
    assert!(salvo(&mut w, 60).len() > 5);
    // la désignation s'efface avec ce qu'elle couvre ; une autre, qui couvre encore quelque chose, reste
    order(&mut w, O_PART, 1, &[id, PASSERELLE as i32]);
    wreck(&mut w, a, PASSERELLE);
    assert!(w.units.cold[a].marks.is_empty());
    order(&mut w, O_PART, 1, &[id, AIM_KIND + K_PROPULSEUR as i32]);
    wreck(&mut w, a, PROPULSEUR);
    assert_eq!(w.units.cold[a].marks.len(), 1, "il reste un propulseur");
    wreck(&mut w, a, PROPULSEUR + 1);
    assert!(w.units.cold[a].marks.is_empty());
}

/// On ne désigne que sur un vaisseau ennemi que l'on voit, et ce qui existe encore.
#[test]
fn only_a_visible_enemy_ship_can_be_targeted_by_part() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let (id, tank) = (w.unit_id(a) as i32, put(&mut w, U_LIGHT_TANK, 1, 200, 0));
    let tank = w.unit_id(tank) as i32;
    order(&mut w, O_PART, 0, &[id, 1]);
    order(&mut w, O_PART, 1, &[id, 38]);
    order(&mut w, O_PART, 1, &[id, 99]);
    order(&mut w, O_PART, 1, &[id, i32::MAX]);
    order(&mut w, O_PART, 1, &[tank, 1]);
    wreck(&mut w, a, 1);
    order(&mut w, O_PART, 1, &[id, 1]);
    w.fog = true;
    steps(&mut w, 40);
    order(&mut w, O_PART, 1, &[id, 2]);
    assert!(w.units.cold[a].marks.is_empty(), "{:?}", w.units.cold[a].marks);
    w.fog = false;
    order(&mut w, O_PART, 1, &[id, 2]);
    assert_eq!(w.units.cold[a].marks, [(1, 2)]);
}

/// Un canon détruit ne tire plus, les autres gardent leur cadence ; toute une sorte d'arme détruite ne vise plus rien ; toutes
/// détruites, le vaisseau se tait.
#[test]
fn a_ship_without_guns_is_silent() {
    let mut w = game();
    let a = ship(&mut w, 90);
    w.units.cold[a].rack = 0;
    let me = w.unit_id(a);
    let tank = put(&mut w, U_LIGHT_TANK, 1, 100, 0);
    let plane = put(&mut w, U_L_POINTE, 1, 90, 20);
    for e in [tank, plane] {
        w.units.cold[e].stun = u16::MAX;
    }
    // tirs partis de chaque canon en 200 ticks
    let guns = |w: &mut World| {
        let mut n = [0; 31];
        let mut old: Vec<(u8, i32, i32, u16)> = Vec::new();
        for _ in 0..200 {
            for e in [tank, plane] {
                w.units.hp[e] = 1_000_000;
            }
            w.step(&[]);
            let now: Vec<_> = w.projectiles.iter().filter(|p| p.src == me).map(|p| (p.gun, p.tx, p.ty, p.t)).collect();
            for &(g, ..) in now.iter().filter(|p| p.3 <= 1 && !old.contains(p)) {
                n[g as usize] += 1;
            }
            old = now;
        }
        n
    };
    let all = guns(&mut w);
    assert!(all.iter().all(|&n| n > 0), "{all:?}");
    wreck(&mut w, a, 5);
    wreck(&mut w, a, 0);
    let some = guns(&mut w);
    assert_eq!((some[0], some[5]), (0, 0), "{some:?}");
    assert!((1..31).filter(|&k| k != 5).all(|k| some[k] > 0 && some[k] <= all[k] + 2), "{all:?} puis {some:?}");
    // sans antiaérien, l'avion n'est plus visé ; le char l'est toujours
    for k in 19..31 {
        wreck(&mut w, a, k);
    }
    steps(&mut w, 20);
    assert_eq!((kind_target(&w.units.cold[a], 3), kind_target(&w.units.cold[a], 1)), (NONE, w.unit_id(tank)));
    for k in (1..19).filter(|&k| k != 5) {
        wreck(&mut w, a, k);
    }
    assert_eq!(guns(&mut w).iter().sum::<i32>(), 0);
    assert!(!crate::combat::has_target(&w, a) && !crate::combat::threatened(&w, a));
}

/// Sans rayon de proue, il s'approche à la portée de ses batteries.
#[test]
fn it_closes_in_to_the_range_of_the_guns_it_has_left() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let tank = put(&mut w, U_LIGHT_TANK, 1, 120, 0);
    let t = w.unit_id(tank);
    let d = udef(U_L_AMIRAL);
    let range = |k: usize| WEAPONS[d.weapons[k] as usize].range;
    assert_eq!(attack_range(&w, a, t), range(0));
    wreck(&mut w, a, 0);
    assert_eq!(attack_range(&w, a, t), range(1));
}

#[test]
fn each_lost_system_costs_the_ship() {
    let mut w = game();
    let a = ship(&mut w, 150);
    // générateur : plus de bouclier, même ce qu'il en reste derrière une panne (sangsue), et il ne revient pas
    w.units.cold[a].shield = 4000;
    wreck(&mut w, a, BOUCLIER);
    assert_eq!((unit_shield(&w, a).1, w.units.cold[a].shield), (0, 0));
    steps(&mut w, 400);
    assert_eq!(w.units.cold[a].shield, 0);
    // forge : plus de drones faits à bord
    w.units.cold[a].rack = 0;
    w.units.cold[a].rack_pause = false;
    assert_eq!(munitions::ship_block(&w, a), munitions::BLOCK_NONE);
    wreck(&mut w, a, FORGE);
    steps(&mut w, 1200);
    assert_eq!((munitions::ship_block(&w, a), w.units.cold[a].rack), (munitions::BLOCK_BROKEN, 0));
    // propulseurs
    let full = speed(&w, a);
    wreck(&mut w, a, PROPULSEUR);
    assert_eq!(speed(&w, a), full * 60 / 100);
    wreck(&mut w, a, PROPULSEUR + 1);
    assert_eq!(speed(&w, a), full * 25 / 100);
    // passerelle : ni radar ni lien relayé
    let lame = put(&mut w, U_L_LAME, 0, 155, 15);
    steps(&mut w, 20);
    assert!(unit_radar(&w, a) > 0 && lien::inside(&w, lame));
    wreck(&mut w, a, PASSERELLE);
    assert!(unit_radar(&w, a) == 0 && !lien::inside(&w, lame));
}

/// Un hangar détruit perd ses quatre places ; ses vaisseaux décollent, ceux de l'autre hangar restent à bord à leur place.
#[test]
fn a_wrecked_hangar_empties_its_places() {
    let mut w = game();
    let a = ship(&mut w, 90);
    w.units.cold[a].hangar[0] = HG_IN as u32;
    let ids: Vec<u32> = (0..5).map(|_| {
        let t = put(&mut w, U_L_LAME, 0, 90, 0);
        load_unit(&mut w, a, t);
        w.unit_id(t)
    }).collect();
    assert_eq!((w.units.cold[a].cargo.clone(), places(&w, a)), (ids.clone(), PLACES));
    // places annoncées au rendu, à partir de 1 (sorties.rs)
    let berths = |w: &World, ev: i32| -> Vec<(u32, i32)> { w.events.chunks_exact(5).filter(|e| e[0] == ev).map(|e| (e[1] as u32, e[2] >> 9 & 0x7f)).collect() };
    w.events.clear();
    wreck(&mut w, a, HANGAR);
    assert_eq!(berths(&w, EV_UNIT_OUT), [(ids[0], 1), (ids[2], 3), (ids[4], 5)]);
    assert_eq!((w.units.cold[a].cargo.clone(), places(&w, a)), (vec![ids[1], ids[3]], PLACES / 2), "ceux de tribord restent");
    for &id in &[ids[0], ids[2], ids[4]] {
        let t = w.unit(id).unwrap();
        assert!(w.units.cold[t].carried_by == NONE && w.units.y[t] < w.units.y[a], "parti par bâbord");
        assert!(porteur::escorts(&w, t, a), "il se joint à l'escorte");
    }
    // ils montent par le flanc du hangar qui reste, aux places de ce flanc, jusqu'à quatre
    let mut docked = Vec::new();
    for _ in 0..400 {
        let before: Vec<i32> = ids.iter().map(|&id| w.units.y[slot_of(id)]).collect();
        w.step(&[]);
        for (id, place) in berths(&w, EV_UNIT_IN) {
            assert!(before[ids.iter().position(|&i| i == id).unwrap()] > w.units.y[a], "par tribord");
            docked.push(place);
        }
    }
    assert_eq!((w.units.cold[a].cargo.len(), docked), (4, vec![6, 8]));
    let out = slot_of(*ids.iter().find(|&&id| w.units.cold[slot_of(id)].carried_by == NONE).unwrap());
    assert!(!can_load(&w, a, out) && porteur::escorts(&w, out, a), "plein à quatre : le cinquième reste dans l'escorte");
    // un départ vide la dernière place
    w.units.cold[a].hangar[0] = HG_OUT as u32;
    let mut left = Vec::new();
    for _ in 0..20 {
        w.step(&[]);
        left.extend(berths(&w, EV_UNIT_OUT).iter().map(|b| b.1));
    }
    assert!(left.len() >= 2 && left.iter().zip([8, 6, 4, 2]).all(|(&l, n)| l == n), "{left:?}");
    w.units.cold[a].hangar[0] = HG_IN as u32;
    // l'autre : tous dehors, aucun ne remonte
    wreck(&mut w, a, HANGAR + 1);
    steps(&mut w, 200);
    assert_eq!((w.units.cold[a].cargo.len(), places(&w, a), porteur::escort_size(&w, a)), (0, 0, 5));
}

/// Une explosion loin du centre du vaisseau le touche, et partage sa moitié entre les composants qu'elle couvre.
#[test]
fn a_blast_wounds_the_parts_it_covers() {
    let mut w = game();
    let a = ship(&mut w, 90);
    steps(&mut w, 1);
    let hp = w.units.hp[a];
    let (x, y) = (w.units.x[a], w.units.y[a]);
    // entre les deux propulseurs, à huit cases du centre
    area_damage(&mut w, x - 2030, y, 400, 1000, 1, M_AIR, false);
    assert_eq!((hp - w.units.hp[a], touched(&w, a)), (500, vec![PROPULSEUR, PROPULSEUR + 1]));
    assert_eq!(lost(&w, a)[PROPULSEUR], 250);
    // au-delà de la poupe, et pour une arme qui ne touche que le sol : rien
    let Hull::Long { back, .. } = layout().hull else { panic!("coque ronde") };
    area_damage(&mut w, x + back - 500, y, 400, 1000, 1, M_AIR, false);
    area_damage(&mut w, x, y, 400, 1000, 1, M_LAND, false);
    // un allié n'y touche pas
    area_damage(&mut w, x, y, 400, 1000, 0, M_AIR, false);
    assert_eq!(hp - w.units.hp[a], 500);
    // une bombe nucléaire : tous les composants
    area_damage(&mut w, x, y, 25 * TILE, 20_000, 1, M_AIR, true);
    assert_eq!(touched(&w, a).len(), N);
}

/// Un rayon continu tient sur le composant qu'il vise, jusqu'à la portée où l'on prend le vaisseau pour cible.
#[test]
fn a_steady_beam_holds_on_the_part_it_aims_at() {
    let mut w = game();
    let a = ship(&mut w, 90);
    steps(&mut w, 1);
    let id = w.unit_id(a);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    let wi = udef(U_L_AMIRAL).weapons[0] as usize;
    let wd = &WEAPONS[wi];
    w.units.cold[a].marks = vec![(1, PROPULSEUR as u8)];
    // le tireur : au bord de la portée, du côté de la poupe
    let e = slot_of(w.spawn_unit(U_LIGHT_TANK, 1, x - wd.range * TILE - udef(U_L_AMIRAL).radius, y));
    let src = w.unit_id(e);
    let (ex, ey) = (w.units.x[e], w.units.y[e]);
    crate::combat::fire(&mut w, 1, wi, ex, ey, id, 100, src);
    let p = w.projectiles[0];
    assert_eq!((p.tx, p.ty), place(&w, a, PROPULSEUR));
    while !w.projectiles.is_empty() {
        crate::combat::update_projectiles(&mut w);
    }
    assert_eq!((touched(&w, a), lost(&w, a)[PROPULSEUR]), (vec![PROPULSEUR], dealt(wi) / 2 * wd.sustain as i32));
}

/// Un missile suit le composant qu'il vise quand le vaisseau tourne.
#[test]
fn a_missile_follows_the_part_it_aims_at() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let id = w.unit_id(a);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    w.units.cold[a].marks = vec![(1, PROPULSEUR as u8)];
    let wi = WEAPONS.iter().position(|g| g.proj == Proj::Missile && g.mask & M_AIR != 0 && g.aoe == 0 && g.spread == 0 && g.speed > 0).unwrap();
    crate::combat::fire(&mut w, 1, wi, x - 30 * TILE, y, id, 100, NONE);
    w.units.facing[a] = 16384;
    crate::combat::update_projectiles(&mut w);
    let p = w.projectiles[0];
    assert_eq!((p.tx, p.ty), place(&w, a, PROPULSEUR));
    while !w.projectiles.is_empty() {
        crate::combat::update_projectiles(&mut w);
    }
    assert_eq!(touched(&w, a), [PROPULSEUR]);
}

/// Dans le lien, les composants se réparent comme la coque ; un composant détruit reprend du service à mi-vie.
#[test]
fn the_link_repairs_the_parts() {
    let mut w = game();
    let (near, far) = (ship(&mut w, 20), ship(&mut w, 150));
    for a in [near, far] {
        wreck(&mut w, a, 1);
        hit(&mut w, a, 2, 200);
    }
    steps(&mut w, 20 * 30);
    assert!(lost(&w, far)[1] == max(&w, far, 1) && lost(&w, far)[2] == 100, "loin du lien, rien");
    assert!(down(&w, near, 1) && lost(&w, near)[1] < max(&w, near, 1) && lost(&w, near)[2] == 0);
    let guns = |w: &World, a: usize| crate::ameliorations::live_weapons(w, a).1;
    assert_eq!(guns(&w, near), 30);
    let mut back = false;
    for _ in 0..20 * 25 {
        w.step(&[]);
        back |= w.events.chunks_exact(5).any(|e| e[0] == EV_PART && e[1] == w.unit_id(near) as i32 && e[2] == (1 | 1 << 16 | (U_L_AMIRAL as i32) << 17));
    }
    assert!(back && !down(&w, near, 1) && life(&w, near, 1) < max(&w, near, 1), "de retour avant d'être comme neuf");
    assert_eq!(guns(&w, near), 31);
    steps(&mut w, 20 * 60);
    assert!(w.units.cold[near].parts.is_empty(), "comme neuf : {:?}", lost(&w, near));
}

/// Un drone perd autant de points de vie qu'il en ôte, aux composants comme à la coque.
#[test]
fn a_drone_pays_for_the_parts_it_wounds() {
    let mut w = game();
    let a = ship(&mut w, 90);
    w.units.cold[a].marks = vec![(1, 1)];
    let (x, y, id) = (w.units.x[a], w.units.y[a] + 20 * TILE, w.unit_id(a));
    let hp = w.units.hp[a];
    crate::combat::fire(&mut w, 1, W_DRONE, x, y, id, 100, NONE);
    let before = w.projectiles[0].hp as i32;
    while !w.projectiles.is_empty() {
        crate::combat::update_projectiles(&mut w);
    }
    let taken = hp - w.units.hp[a] + lost(&w, a)[1];
    assert_eq!(taken, before, "{} sur la coque, {} sur la batterie", hp - w.units.hp[a], lost(&w, a)[1]);
    assert_eq!(lost(&w, a)[1], before / 2);
}

/// La destruction d'un composant s'annonce, à sa place et à sa hauteur.
#[test]
fn a_wrecked_part_is_announced() {
    let mut w = game();
    let a = ship(&mut w, 90);
    w.events.clear();
    wreck(&mut w, a, 1);
    let (x, y) = place(&w, a, 1);
    let ev: Vec<Vec<i32>> = w.events.chunks_exact(5).map(|e| e.to_vec()).collect();
    assert!(ev.contains(&vec![EV_PART, w.unit_id(a) as i32, 1 | (U_L_AMIRAL as i32) << 17, x, y]), "{ev:?}");
    let boom = ev.iter().find(|e| e[0] == EV_EXPLOSION).unwrap();
    assert_eq!((boom[1], boom[2], boom[3] >> 16), (x, y, udef(U_L_AMIRAL).altitude + layout().parts[1].h));
}

/// L'image porte les composants détruits, et ce que vise le joueur qui la regarde : pas ce que visent les autres.
#[test]
fn the_view_tells_what_is_wrecked_and_what_the_viewer_aims_at() {
    let mut w = game();
    let a = ship(&mut w, 90);
    let id = w.unit_id(a) as i32;
    let view = |w: &World, player: i32| {
        let mut out = Vec::new();
        let n = view_words(w, player, &mut out) as usize;
        assert_eq!(out.len(), 3 * n);
        out
    };
    assert!(view(&w, 1).is_empty(), "intact, personne ne le vise");
    let parts = (VIEW_FLAG | VIEW_PARTS) as i32;
    order(&mut w, O_PART, 1, &[id, AIM_HULL]);
    assert_eq!(view(&w, 1), [id, 0, parts | (AIM_HULL + 1) << 9]);
    assert!(view(&w, 0).is_empty() && view(&w, -1).is_empty());
    for k in [0, 31, 32, PASSERELLE] {
        wreck(&mut w, a, k);
    }
    let wrecked = [id, (1u32 | 1 << 31) as i32, parts | 1 | 1 << 5];
    assert_eq!(view(&w, 0), wrecked);
    assert_eq!(view(&w, 1), [id, wrecked[1], wrecked[2] | (AIM_HULL + 1) << 9]);
}

/// La partie relue reprend les composants perdus, les désignations et les tirs en vol ; une sauvegarde d'avant les a intacts.
#[test]
fn the_parts_survive_a_save() {
    let mut w = game();
    w.fog = true;
    let a = ship(&mut w, 90);
    let id = w.unit_id(a);
    for _ in 0..3 {
        let t = put(&mut w, U_L_LAME, 0, 90, 0);
        load_unit(&mut w, a, t);
    }
    for k in [0, 7, HANGAR, PASSERELLE] {
        wreck(&mut w, a, k);
    }
    hit(&mut w, a, 9, 500);
    w.units.cold[a].marks = vec![(1, AIM_ARMS as u8)];
    steps(&mut w, 1);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    let wi = gun("aa_cruiser", 0);
    crate::combat::fire(&mut w, 1, wi, x, y + 25 * TILE, id, 100, NONE);
    let old = crate::save::write(&w, 69, &[]);
    let mut v = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert!(v.units.cold[a].parts == w.units.cold[a].parts && v.units.cold[a].parts_down == w.units.cold[a].parts_down);
    assert!(v.units.cold[a].marks == [(1, AIM_ARMS as u8)] && v.projectiles.last().unwrap().part == w.projectiles.last().unwrap().part);
    for _ in 0..200 {
        assert_eq!(w.step(&[]), v.step(&[]), "la partie relue suit son cours");
    }
    assert_eq!(crate::save::diff(&w, &v), Vec::<String>::new(), "champs sauvegardés");
    assert_eq!(crate::diag::restore_gaps(&mut w), Vec::<String>::new(), "données dérivées");
    let v = crate::save::restore(&old).unwrap();
    assert!(v.units.cold[a].parts.is_empty() && v.units.cold[a].parts_down == 0 && v.units.cold[a].marks.is_empty());
}

/// Dans une vraie bataille, des unités qui ont reçu l'ordre de viser ses armes finissent par les lui ôter toutes, et il vit
/// encore.
#[test]
fn an_army_can_disarm_it() {
    let mut w = game();
    let a = ship(&mut w, 150);
    w.units.cold[a].rack = 0;
    let id = w.unit_id(a);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    let foes: Vec<u32> = (0..6).map(|i| w.spawn_unit(U_STAR_CRUISER, 1, x + 30 * TILE, y + (i - 3) * 10 * TILE)).collect();
    order(&mut w, O_PART, 1, &[id as i32, AIM_ARMS]);
    for &f in &foes {
        let s = slot_of(f);
        w.units.cold[s].orders = vec![Order::Attack { target: id }];
    }
    let mut ticks = 0;
    while (0..ARMS).any(|k| !down(&w, a, k)) {
        // (les assaillants ne tombent pas : seule compte la répartition de leurs coups)
        for &f in &foes {
            w.units.hp[slot_of(f)] = 80_000;
        }
        w.step(&[]);
        ticks += 1;
        assert!(w.unit(id).is_some() && ticks < 20 * 600, "détruit, ou trop long : {ticks} ticks, {:?}", lost(&w, a));
    }
    let hull = w.units.hp[a] * 100 / w.max_hp(a);
    assert!((10..40).contains(&hull), "{hull} % de la coque");
    assert!(w.units.cold[a].marks.is_empty(), "la désignation est accomplie");
    assert!(dist(w.units.x[a], w.units.y[a], x, y) < 100 * TILE);
}
