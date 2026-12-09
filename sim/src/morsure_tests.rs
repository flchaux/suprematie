//! Tests du corps-à-corps des organismes (morsure.rs) : sans ordre, rongeurs, carapaces, fouisseurs, broyeurs et
//! mordeurs apprivoisés vont mordre l'ennemi qui approche, unité ou bâtiment, comme le Mâtin ; touchés, ils vont
//! mordre leur agresseur ; la posture décide.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::orders::*;
use crate::postures::*;
use crate::world::*;

/// La Souche (joueur 0) contre les Industriels, sans brouillard ni faune, sur un grand terrain plat ; (x, y) : le
/// centre (cases). Les commandants sont écartés dans deux coins, hors de portée de tout.
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, 0]);
    w.fog = false;
    w.infinite_grid = true;
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 50 || (s.y - cy).abs() > 50);
    for y in cy - 50..cy + 50 {
        for x in cx - 50..cx + 50 {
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

/// Cible ennemie immobile et inerte (paralysée), qui tient longtemps.
fn dummy(w: &mut World, x: i32, y: i32) -> usize {
    let t = unit(w, U_LINE_ROBOT, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 1_000_000;
    t
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn stance(w: &mut World, k: u8, s: usize) {
    let id = w.unit_id(s) as i32;
    order(w, 0, O_STANCE, &[k as i32, 1, id]);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn moved(w: &World, s: usize, x: i32, y: i32) -> i32 {
    dist(w.units.x[s], w.units.y[s], x * TILE + TILE / 2, y * TILE + TILE / 2) / TILE
}

#[test]
fn the_melee_organisms() {
    for k in [U_GNAWER, U_SHELL, U_BURSTER, U_BURROWER, U_CRUSHER, U_BEAST_S, U_BEAST_M, U_BEAST_L] {
        assert!(crate::morsure::melee(k), "{}", udef(k).key);
    }
    // à distance, ou géants à deux armes : ils ont leurs propres règles
    for k in [U_SPITTER, U_QUEEN, U_SOWER, U_LEVIATHAN, U_BEHEMOTH, U_WORM, U_MASTIFF, U_LINE_ROBOT] {
        assert!(!crate::morsure::melee(k), "{}", udef(k).key);
    }
}

/// Sans ordre, en Feu à volonté, un organisme au corps-à-corps va mordre l'ennemi à 5 cases, comme le Mâtin ; à 9
/// cases, il ne bouge pas.
#[test]
fn an_idle_biter_goes_to_bite_what_comes_near() {
    for k in [U_GNAWER, U_SHELL, U_BURROWER, U_CRUSHER, U_BEAST_S, U_BEAST_M, U_MASTIFF] {
        for (gap, bites) in [(5, true), (9, false)] {
            let (mut w, x, y) = field();
            let s = unit(&mut w, k, 0, x - gap, y);
            let t = dummy(&mut w, x, y);
            steps(&mut w, 300);
            let bitten = w.units.hp[t] < 1_000_000;
            assert_eq!(bitten, bites, "{} à {gap} cases", udef(k).key);
            if !bites {
                assert!(moved(&w, s, x - gap, y) <= 1, "{} reste en place", udef(k).key);
            }
        }
    }
}

/// Un bâtiment ennemi tout près se fait mordre aussi.
#[test]
fn an_idle_gnawer_bites_a_building_nearby() {
    let (mut w, x, y) = field();
    let b = place_building(&mut w, 1, B_GENERATOR, x, y, 0).unwrap();
    complete_building(&mut w, b);
    let hp = w.buildings[b].hp;
    unit(&mut w, U_GNAWER, 0, x - 5, y);
    steps(&mut w, 300);
    assert!(w.buildings[b].hp < hp, "le générateur est mordu");
}

/// Un rongeur touché de loin par un robot (portée 14) va le mordre, s'il le voit.
#[test]
fn a_gnawer_bites_back_what_shoots_it() {
    for k in [STANCE_FIRE, STANCE_RETURN] {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_GNAWER, 0, x - 12, y);
        w.units.hp[s] = 1_000_000;
        let t = unit(&mut w, U_LINE_ROBOT, 1, x, y);
        w.units.hp[t] = 1_000_000;
        stance(&mut w, k, s);
        steps(&mut w, 400);
        assert!(w.units.hp[t] < 1_000_000, "posture {k} : il mord son agresseur");
    }
}

/// Tenir la position et Halte au feu : il ne quitte pas sa place ; Riposter : il laisse passer ce qui ne l'attaque pas.
#[test]
fn the_stance_holds_the_biter() {
    for k in [STANCE_HOLD, STANCE_CEASE, STANCE_RETURN] {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_GNAWER, 0, x - 5, y);
        let t = dummy(&mut w, x, y);
        stance(&mut w, k, s);
        steps(&mut w, 300);
        assert_eq!(w.units.hp[t], 1_000_000, "posture {k}");
        assert!(moved(&w, s, x - 5, y) <= 1, "posture {k} : il reste en place");
    }
}

/// Marche offensive : il quitte sa route pour mordre ce qui passe à 7 cases, puis la reprend. Simple déplacement :
/// il passe.
#[test]
fn an_attack_moving_gnawer_bites_on_its_way() {
    for attack_move in [true, false] {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_GNAWER, 0, x - 20, y);
        let t = dummy(&mut w, x, y + 7);
        w.units.hp[t] = 400;
        let id = w.unit_id(s) as i32;
        let gx = (x + 25) * TILE;
        order(&mut w, 0, O_MOVE, &[if attack_move { 2 } else { 0 }, gx, y * TILE, 1, id, gx, y * TILE]);
        steps(&mut w, 500);
        assert_eq!(w.units.alive[t], !attack_move, "marche offensive : {attack_move}");
        steps(&mut w, 400);
        assert!((w.units.x[s] - gx).abs() < 2 * TILE, "il arrive");
    }
}

/// Un fouisseur enterré reste en embuscade : il ne sort pas pour un ennemi à 5 cases.
#[test]
fn a_buried_burrower_keeps_its_ambush() {
    let (mut w, x, y) = field();
    let s = unit(&mut w, U_BURROWER, 0, x - 5, y);
    w.units.cold[s].deployed = true;
    let t = dummy(&mut w, x, y);
    steps(&mut w, 300);
    assert_eq!(w.units.hp[t], 1_000_000);
    assert!(moved(&w, s, x - 5, y) <= 1);
}
