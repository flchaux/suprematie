//! Tests des unités à plusieurs canons (combat::unit_weapons) : chaque canon a sa recharge et tire à la cadence de son
//! arme, les canons d'une même arme tirent tous (en cascade), une arme sans cible à sa portée n'empêche pas les autres
//! de tirer, et la recharge de chaque canon survit à une sauvegarde.

use std::collections::BTreeSet;

use crate::combat::gun_cd;
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// Deux Industriels adverses, sans brouillard, sur un grand terrain plat ; (x, y) : le centre (cases). Les
/// commandants sont écartés dans deux coins, hors de portée de tout.
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.infinite_grid = true;
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 60 || (s.y - cy).abs() > 60);
    for y in cy - 60..cy + 60 {
        for x in cx - 60..cx + 60 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    for (p, (x, y)) in [(0usize, (4, 4)), (1, (w.map.w - 4, w.map.h - 4))] {
        let c = w.unit(w.players[p].commander).unwrap();
        w.units.x[c] = x * TILE;
        w.units.y[c] = y * TILE;
        w.units.px[c] = x * TILE;
        w.units.py[c] = y * TILE;
    }
    (w, cx, cy)
}

fn unit(w: &mut World, kind: u16, p: u8, x: i32, y: i32) -> usize {
    let id = w.spawn_unit(kind, p, x * TILE + TILE / 2, y * TILE + TILE / 2);
    w.unit(id).unwrap()
}

/// Cible ennemie immobile, inerte (paralysée) et qui tient très longtemps.
fn dummy(w: &mut World, kind: u16, x: i32, y: i32) -> usize {
    let t = unit(w, kind, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 100_000_000;
    t
}

/// Tirs du joueur 0 pendant `n` ticks : nombre de tirs de l'arme `wi` (événements EV_FIRE) et canons vus tirer
/// (`Projectile::gun`) avec cette arme.
fn shots(w: &mut World, n: u32, wi: u8) -> (usize, BTreeSet<u8>) {
    let mut count = 0;
    let mut guns = BTreeSet::new();
    for _ in 0..n {
        w.step(&[]);
        count += w.events.chunks(5).filter(|e| e[0] == EV_FIRE && e[1] == wi as i32 && e[4] == 0).count();
        guns.extend(w.projectiles.iter().filter(|p| p.owner == 0 && p.weapon == wi).map(|p| p.gun));
    }
    (count, guns)
}

/// Copie de la partie (sauvegarde relue ; le brouillard, réglage de la partie, n'est pas sauvegardé).
fn copy(w: &World) -> World {
    let mut r = crate::save::restore(&crate::save::snapshot(w)).expect("relue");
    r.fog = w.fog;
    r
}

/// Canons de l'arme `wi` du cuirassé stellaire.
fn guns_of(wi: u8) -> usize {
    udef(U_STAR_CRUISER).weapons.iter().filter(|&&x| x == wi).count()
}

const LASER: u8 = 43;
const AA: u8 = 44;

/// Le cuirassé stellaire porte huit batteries laser et ses canons antiaériens, deux armes de cadences différentes.
#[test]
fn the_star_cruiser_has_eight_laser_batteries() {
    assert_eq!(guns_of(LASER), 8);
    assert!(guns_of(AA) >= 2);
    assert_ne!(WEAPONS[LASER as usize].cooldown, WEAPONS[AA as usize].cooldown);
}

/// Deux armes de cadences différentes, chacune avec une cible à sa portée : chacune tire à sa cadence, tous ses
/// canons compris (nombre de canons × durée / recharge).
#[test]
fn two_weapons_fire_each_at_its_own_rate() {
    let (mut w, x, y) = field();
    unit(&mut w, U_STAR_CRUISER, 0, x, y);
    dummy(&mut w, U_LINE_ROBOT, x + 30, y);
    dummy(&mut w, U_INTERCEPTOR, x - 20, y);
    // les cibles sont prises (recherche tous les 5 ticks), les premières cascades lancées
    for _ in 0..60 {
        w.step(&[]);
    }
    let n = 960;
    for (wi, guns) in [(LASER, guns_of(LASER)), (AA, guns_of(AA))] {
        let mut v = copy(&w);
        let (count, _) = shots(&mut v, n, wi);
        let want = guns * n as usize / WEAPONS[wi as usize].cooldown as usize;
        assert!(count.abs_diff(want) <= guns, "arme {wi} : {count} tirs en {n} ticks, {want} attendus");
    }
}

/// Les huit batteries laser tirent toutes, chacune une fois par recharge, et en cascade (pas toutes au même tick).
#[test]
fn the_eight_cruiser_batteries_all_fire() {
    let (mut w, x, y) = field();
    let s = unit(&mut w, U_STAR_CRUISER, 0, x, y);
    dummy(&mut w, U_LINE_ROBOT, x + 30, y);
    for _ in 0..60 {
        w.step(&[]);
    }
    let cd = WEAPONS[LASER as usize].cooldown as u32;
    let (count, guns) = shots(&mut w, cd, LASER);
    assert_eq!(guns, (0..8).collect(), "canons des batteries vus tirer");
    assert_eq!(count, 8, "un tir par batterie et par recharge");
    // en cascade : à un instant donné, les recharges des huit batteries sont toutes différentes
    let cds: BTreeSet<u16> = (0..8).map(|k| gun_cd(&w.units.cold[s], k)).collect();
    assert_eq!(cds.len(), 8, "recharges des batteries : {cds:?}");
}

/// Une arme sans cible à sa portée n'empêche pas les autres de tirer : un char trop loin pour les batteries laser, un
/// avion à portée de l'antiaérien (rangé après les lasers) ; l'antiaérien tire, les lasers se taisent.
#[test]
fn a_weapon_out_of_range_does_not_hold_back_the_others() {
    let (mut w, x, y) = field();
    let s = unit(&mut w, U_STAR_CRUISER, 0, x - 20, y);
    assert!(WEAPONS[LASER as usize].range < 58);
    dummy(&mut w, U_LINE_ROBOT, x + 40, y);
    let air = dummy(&mut w, U_INTERCEPTOR, x - 20, y + 20);
    let (lasers, _) = shots(&mut copy(&w), 200, LASER);
    let (aa, guns) = shots(&mut w, 200, AA);
    assert_eq!(lasers, 0, "aucune cible à portée des lasers");
    let want = guns_of(AA) * 200 / WEAPONS[AA as usize].cooldown as usize;
    assert!(aa + guns_of(AA) >= want, "l'antiaérien tire : {aa} tirs, {want} attendus");
    assert_eq!(guns.len(), guns_of(AA), "tous les canons antiaériens : {guns:?}");
    assert_eq!(w.units.cold[s].wtarget, [NONE, w.unit_id(air)]);
}

/// La recharge de chaque canon survit à une sauvegarde, et la partie relue tire comme l'autre ; une sauvegarde de la
/// version d'avant (sans recharge au-delà du deuxième canon) se relit, ces canons prêts.
#[test]
fn gun_reloads_survive_a_save() {
    let (mut w, x, y) = field();
    let s = unit(&mut w, U_STAR_CRUISER, 0, x, y);
    dummy(&mut w, U_LINE_ROBOT, x + 30, y);
    dummy(&mut w, U_INTERCEPTOR, x - 20, y);
    for _ in 0..90 {
        w.step(&[]);
    }
    let n = udef(U_STAR_CRUISER).weapons.len();
    let before: Vec<u16> = (0..n).map(|k| gun_cd(&w.units.cold[s], k)).collect();
    assert!(before[2..].iter().filter(|&&c| c > 0).count() >= 4, "des canons au-delà du deuxième rechargent : {before:?}");
    let mut r = copy(&w);
    let after: Vec<u16> = (0..n).map(|k| gun_cd(&r.units.cold[s], k)).collect();
    assert_eq!(after, before);
    for _ in 0..100 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(crate::save::snapshot(&r), crate::save::snapshot(&w), "la partie relue suit la même suite");
    let old = crate::save::restore(&crate::save::write(&w, 32, &[])).expect("version 32");
    assert!(old.units.cold.iter().all(|c| c.reload.is_empty()));
}
