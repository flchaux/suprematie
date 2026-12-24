//! Tests de la tourelle mobile déployable des Industriels (tourelle_mobile.rs) : repliée, elle roule et tire à sa
//! puissance de base ; « Déployer » la fige 4 s sans tirer, puis elle tire deux fois plus fort ; un ordre de
//! déplacement la replie (2 s, sans bouger ni tirer) avant qu'elle parte.

use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{O_DEPLOY, O_MOVE};
use crate::tourelle_mobile::{DEPLOY_TICKS, FOLD_TICKS};
use crate::world::*;

/// Arme de la tourelle mobile.
const W: u8 = 49;

/// Deux Industriels adverses, sans brouillard, sur un grand terrain plat ; (x, y) : le centre (cases).
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.infinite_grid = true;
    let (cx, cy) = (w.map.w / 2, w.map.h / 2);
    w.map.spots.retain(|s| (s.x - cx).abs() > 70 || (s.y - cy).abs() > 70);
    for y in cy - 70..cy + 70 {
        for x in cx - 70..cx + 70 {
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
fn dummy(w: &mut World, x: i32, y: i32) -> usize {
    let t = unit(w, U_LIGHT_TANK, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 100_000_000;
    t
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Un tick (ou l'ordre donné ce tick-ci) : (l'unité `s` a bougé, dégâts des tirs de la tourelle partis ce tick).
fn tick(w: &mut World, s: usize, cmd: Option<(i32, &[i32])>) -> (bool, Vec<i32>) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    match cmd {
        Some((c, a)) => order(w, c, a),
        None => {
            w.step(&[]);
        }
    }
    let moved = (w.units.x[s], w.units.y[s]) != (x, y);
    // (le dernier tir de la tourelle est le dernier projectile de son arme)
    let n = w.events.chunks(5).filter(|e| e[0] == EV_FIRE && e[1] == W as i32 && e[4] == 0).count();
    let dmg = w.projectiles.iter().rev().find(|p| p.weapon == W && p.owner == 0).map_or(0, |p| p.dmg);
    let shots = vec![dmg; n];
    (moved, shots)
}

/// Repliée et à l'arrêt devant une cible : elle tire tout de suite (avant : jamais sans s'être déployée).
#[test]
fn repliee_elle_tire_a_sa_puissance_de_base() {
    let (mut w, cx, cy) = field();
    dummy(&mut w, cx + 20, cy);
    let s = unit(&mut w, U_DEPLOY_TURRET, 0, cx, cy);
    let mut shots = Vec::new();
    for _ in 0..30 {
        shots.extend(tick(&mut w, s, None).1);
    }
    assert!(!shots.is_empty(), "la tourelle repliée ne tire pas");
    assert!(!w.units.cold[s].deployed, "elle s'est déployée seule");
    let base = tier_scaled(WEAPONS[W as usize].dmg, tier_power_pct(udef(U_DEPLOY_TURRET)));
    assert!(shots.iter().all(|&d| d == base), "dégâts {shots:?}, attendu {base}");
}

/// « Déployer » : 4 s immobile sans tirer, puis déployée, elle tire deux fois plus fort.
#[test]
fn le_deploiement_prend_du_temps_et_double_les_degats() {
    let (mut w, cx, cy) = field();
    dummy(&mut w, cx + 20, cy);
    let s = unit(&mut w, U_DEPLOY_TURRET, 0, cx, cy);
    let id = w.unit_id(s) as i32;
    let mut packed = Vec::new();
    for _ in 0..60 {
        packed.extend(tick(&mut w, s, None).1);
    }
    let base = *packed.first().expect("pas de tir replié");
    let (_, first) = tick(&mut w, s, Some((O_DEPLOY, &[1, id])));
    assert!(first.is_empty(), "tir au tick de l'ordre");
    for n in 1..DEPLOY_TICKS {
        let (moved, shots) = tick(&mut w, s, None);
        assert!(!moved, "elle bouge pendant le déploiement (tick {n})");
        assert!(shots.is_empty(), "tir pendant le déploiement (tick {n})");
        assert!(!w.units.cold[s].deployed, "déployée trop tôt (tick {n})");
    }
    let mut deployed = Vec::new();
    for _ in 0..80 {
        deployed.extend(tick(&mut w, s, None).1);
    }
    assert!(w.units.cold[s].deployed, "pas déployée après {} ticks", DEPLOY_TICKS + 80);
    assert!(!deployed.is_empty(), "déployée, elle ne tire pas");
    assert!(deployed.iter().all(|&d| d == 2 * base), "dégâts déployée {deployed:?}, repliée {base}");
}

/// Déployée, un ordre de déplacement la replie d'abord : 2 s sur place sans tirer, puis elle roule.
#[test]
fn un_deplacement_la_replie_avant_de_partir() {
    let (mut w, cx, cy) = field();
    dummy(&mut w, cx + 20, cy);
    let s = unit(&mut w, U_DEPLOY_TURRET, 0, cx, cy);
    let id = w.unit_id(s) as i32;
    tick(&mut w, s, Some((O_DEPLOY, &[1, id])));
    for _ in 0..DEPLOY_TICKS + 5 {
        tick(&mut w, s, None);
    }
    assert!(w.units.cold[s].deployed);
    let (tx, ty) = ((cx - 15) * TILE, cy * TILE);
    let mv = [0, tx, ty, 1, id, tx, ty];
    let (moved, shots) = tick(&mut w, s, Some((O_MOVE, &mv)));
    assert!(!moved && shots.is_empty());
    assert!(!w.units.cold[s].deployed, "le repli n'a pas commencé");
    for n in 1..FOLD_TICKS - 1 {
        let (moved, shots) = tick(&mut w, s, None);
        assert!(!moved, "elle part avant d'être repliée (tick {n})");
        assert!(shots.is_empty(), "tir pendant le repli (tick {n})");
    }
    let mut left = false;
    for _ in 0..40 {
        left |= tick(&mut w, s, None).0;
    }
    assert!(left, "repliée, elle ne part pas");
    assert!(!w.units.cold[s].deployed);
}

/// « Déployer » sur une tourelle déployée la replie (« Replier ») ; un déplacement pendant le déploiement l'annule.
#[test]
fn replier_et_annuler_le_deploiement() {
    let (mut w, cx, cy) = field();
    let s = unit(&mut w, U_DEPLOY_TURRET, 0, cx, cy);
    let id = w.unit_id(s) as i32;
    tick(&mut w, s, Some((O_DEPLOY, &[1, id])));
    for _ in 0..DEPLOY_TICKS + 2 {
        tick(&mut w, s, None);
    }
    assert!(w.units.cold[s].deployed);
    tick(&mut w, s, Some((O_DEPLOY, &[1, id])));
    assert!(!w.units.cold[s].deployed);
    assert_eq!(w.units.cold[s].pack, crate::transhumants::PACK_FOLDING);
    for _ in 0..FOLD_TICKS + 2 {
        tick(&mut w, s, None);
    }
    assert!(!w.units.cold[s].deployed && w.units.cold[s].pack == 0, "repliée");
    // déploiement interrompu par un déplacement : elle part aussitôt, repliée
    tick(&mut w, s, Some((O_DEPLOY, &[1, id])));
    for _ in 0..20 {
        tick(&mut w, s, None);
    }
    let (tx, ty) = ((cx + 15) * TILE, cy * TILE);
    tick(&mut w, s, Some((O_MOVE, &[0, tx, ty, 1, id, tx, ty])));
    let mut left = false;
    for _ in 0..10 {
        left |= tick(&mut w, s, None).0;
    }
    assert!(left, "le déplacement n'annule pas le déploiement");
    assert!(!w.units.cold[s].deployed && w.units.cold[s].pack == 0);
    for _ in 0..DEPLOY_TICKS {
        tick(&mut w, s, None);
    }
    assert!(!w.units.cold[s].deployed, "déployée malgré le déplacement");
}
