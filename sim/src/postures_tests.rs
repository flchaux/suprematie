//! Tests des postures de combat (postures.rs, ordre `O_STANCE`) : Feu à volonté (par défaut), Tenir la position,
//! Riposter, Halte au feu ; défenses fixes, usines qui donnent leur posture, sauvegarde.

use crate::buildings::{complete_building, factory_put, place_building};
use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::orders::*;
use crate::postures::*;
use crate::world::*;

/// Deux Industriels adverses, sans brouillard, sur un grand terrain plat ; (x, y) : le centre (cases). Les
/// commandants sont écartés dans deux coins, hors de portée de tout.
fn field() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    w.fog = false;
    w.infinite_grid = true;
    for p in w.players.iter_mut() {
        p.researched = Techs([u64::MAX; TECH_WORDS]);
    }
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

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    if bdef(kind).class == BClass::Power {
        w.buildings[b].fuel = 1 << 30;
    }
    b
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Ordre `O_STANCE` du joueur `p` pour les références `refs`.
fn stance(w: &mut World, p: i32, k: u8, refs: &[u32]) {
    let mut a = vec![k as i32, refs.len() as i32];
    a.extend(refs.iter().map(|&r| r as i32));
    order(w, p, O_STANCE, &a);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn hurt(w: &World, t: usize) -> bool {
    w.units.hp[t] < 1_000_000
}

/// Halte au feu : une cible à portée n'est pas visée, l'unité ne tire que sur un ordre d'attaque ; Feu à volonté
/// (sans ordre de posture) tire.
#[test]
fn cease_fire_shoots_only_on_an_attack_order() {
    for k in [STANCE_FIRE, STANCE_CEASE] {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_LIGHT_TANK, 0, x, y);
        let t = dummy(&mut w, x + 8, y);
        let id = w.unit_id(s);
        stance(&mut w, 0, k, &[id]);
        steps(&mut w, 100);
        assert_eq!(hurt(&w, t), k == STANCE_FIRE, "posture {k}");
        if k == STANCE_CEASE {
            assert_eq!(w.units.cold[s].wtarget, [NONE; 2], "aucune cible");
            let tid = w.unit_id(t) as i32;
            order(&mut w, 0, O_ATTACK, &[0, tid, 1, id as i32]);
            steps(&mut w, 60);
            assert!(hurt(&w, t), "ordre d'attaque explicite : obéi");
            assert_eq!(w.units.cold[s].stance, STANCE_CEASE, "la posture reste");
        }
    }
}

/// Halte au feu en attaque-déplacement : l'unité ne s'arrête pas pour tirer, elle passe ; Feu à volonté s'arrête
/// devant l'ennemi à portée.
#[test]
fn cease_fire_goes_through_on_an_attack_move() {
    let arrived = |k: u8| {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_LIGHT_TANK, 0, x - 20, y);
        let t = dummy(&mut w, x, y + 6);
        let id = w.unit_id(s) as i32;
        stance(&mut w, 0, k, &[id as u32]);
        let gx = (x + 20) * TILE;
        order(&mut w, 0, O_MOVE, &[2, gx, y * TILE, 1, id, gx, y * TILE]);
        steps(&mut w, 600);
        (dist(w.units.x[s], w.units.y[s], gx, y * TILE) < 2 * TILE, hurt(&w, t))
    };
    assert_eq!(arrived(STANCE_FIRE), (false, true), "Feu à volonté : arrêtée par l'ennemi");
    assert_eq!(arrived(STANCE_CEASE), (true, false), "Halte au feu : elle passe sans tirer");
}

/// Riposter : l'ennemi qui ne tire pas est épargné ; celui qui touche l'unité, ou un allié proche, est pris pour
/// cible, même s'il est plus loin ; l'agression oubliée (5 s), l'unité cesse le feu.
#[test]
fn riposte_answers_only_the_aggressors() {
    let (mut w, x, y) = field();
    let s = unit(&mut w, U_LIGHT_TANK, 0, x, y);
    let id = w.unit_id(s);
    stance(&mut w, 0, STANCE_RETURN, &[id]);
    // ennemi passif, tout près
    let a = unit(&mut w, U_LINE_ROBOT, 1, x + 5, y);
    w.units.hp[a] = 1_000_000;
    let aid = w.unit_id(a);
    stance(&mut w, 1, STANCE_CEASE, &[aid]);
    steps(&mut w, 100);
    assert!(!hurt(&w, a), "ennemi qui ne tire pas : épargné");
    // un allié (paralysé, sans riposte) plus près du tireur que notre char
    let ally = unit(&mut w, U_LIGHT_TANK, 0, x + 7, y + 4);
    w.units.cold[ally].stun = u16::MAX;
    w.units.hp[ally] = 1_000_000;
    let b = unit(&mut w, U_LINE_ROBOT, 1, x + 11, y + 4);
    w.units.hp[b] = 1_000_000;
    steps(&mut w, 120);
    assert!(w.units.hp[ally] < 1_000_000, "l'agresseur touche notre allié");
    assert!(hurt(&w, b), "Riposter : l'agresseur de l'allié est pris pour cible");
    assert!(!hurt(&w, a), "l'ennemi passif, plus proche, reste épargné");
    // l'agresseur se tait (paralysé) : au-delà de 5 s, plus de riposte
    w.units.cold[b].stun = u16::MAX;
    steps(&mut w, RIPOSTE_TICKS + 40);
    let hp = w.units.hp[b];
    steps(&mut w, 60);
    assert_eq!(w.units.hp[b], hp, "agression oubliée : feu cessé");
}

/// Tenir la position : poussée à 3 cases de sa place, l'unité y revient ; en Feu à volonté elle reste où on l'a
/// mise. Un ordre de déplacement est obéi, et sa nouvelle place est celle d'arrivée.
#[test]
fn hold_position_returns_to_its_post() {
    for k in [STANCE_FIRE, STANCE_HOLD] {
        let (mut w, x, y) = field();
        let s = unit(&mut w, U_LIGHT_TANK, 0, x, y);
        let id = w.unit_id(s);
        stance(&mut w, 0, k, &[id]);
        steps(&mut w, 5);
        let (px, py) = (w.units.x[s], w.units.y[s]);
        w.units.x[s] += 3 * TILE;
        steps(&mut w, 200);
        let d = dist(w.units.x[s], w.units.y[s], px, py);
        if k == STANCE_HOLD {
            assert!(d <= TILE / 2, "revenue à sa place : à {d}");
        } else {
            assert!(d >= 3 * TILE - TILE / 4, "Feu à volonté : elle reste où elle est ({d})");
            continue;
        }
        let gx = (x + 10) * TILE + TILE / 2;
        let gy = y * TILE + TILE / 2;
        order(&mut w, 0, O_MOVE, &[0, gx, gy, 1, id as i32, gx, gy]);
        steps(&mut w, 300);
        let (nx, ny) = (w.units.x[s], w.units.y[s]);
        assert!(dist(nx, ny, gx, gy) < 2 * TILE, "déplacement obéi");
        w.units.y[s] += 2 * TILE;
        steps(&mut w, 200);
        assert!(dist(w.units.x[s], w.units.y[s], nx, ny) <= TILE / 2, "elle tient sa nouvelle place");
    }
}

/// Le Mâtin chasse en marche offensive ; en Tenir la position ou en Halte au feu, il garde sa route.
#[test]
fn a_holding_mastiff_does_not_hunt() {
    for k in [STANCE_FIRE, STANCE_HOLD, STANCE_CEASE] {
        let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_TRANSH as i32, 0]);
        w.fog = false;
        let (x, y) = (w.map.w / 2, w.map.h / 2);
        for yy in y - 40..y + 40 {
            for xx in x - 40..x + 40 {
                let i = w.map.idx(xx, yy);
                w.map.height[i] = 150;
                w.map.cliff[i] = 0;
                w.map.update_pass(xx, yy);
            }
        }
        let s = slot_of(w.spawn_unit(U_MASTIFF, 0, (x - 20) * TILE, y * TILE));
        let t = slot_of(w.spawn_unit(U_LINE_ROBOT, 1, x * TILE, (y + 7) * TILE));
        w.units.cold[t].stun = u16::MAX;
        let id = w.unit_id(s);
        stance(&mut w, 0, k, &[id]);
        let gx = (x + 25) * TILE;
        order(&mut w, 0, O_MOVE, &[2, gx, y * TILE, 1, id as i32, gx, y * TILE]);
        steps(&mut w, 400);
        assert_eq!(w.units.alive[t], k != STANCE_FIRE, "posture {k}");
    }
}

/// Défense fixe : Feu à volonté tire sur l'ennemi qui passe, Riposter et Halte au feu l'épargnent ; Riposter
/// répond à qui la touche, Halte au feu jamais (embuscade). Tenir la position ne la concerne pas.
#[test]
fn turret_stances() {
    for k in [STANCE_FIRE, STANCE_RETURN, STANCE_CEASE] {
        let (mut w, x, y) = field();
        put(&mut w, 0, B_GENERATOR, x - 6, y);
        let tb = put(&mut w, 0, B_LIGHT_TURRET, x, y);
        let r = w.building_ref(tb);
        stance(&mut w, 0, STANCE_HOLD, &[r]);
        assert_eq!(w.buildings[tb].stance, STANCE_FIRE, "une tourelle ne prend pas Tenir la position");
        stance(&mut w, 0, k, &[r]);
        assert_eq!(w.buildings[tb].stance, k);
        let a = unit(&mut w, U_LINE_ROBOT, 1, x + 6, y + 6);
        w.units.hp[a] = 1_000_000;
        let aid = w.unit_id(a);
        stance(&mut w, 1, STANCE_CEASE, &[aid]);
        steps(&mut w, 100);
        assert_eq!(hurt(&w, a), k == STANCE_FIRE, "ennemi passif, posture {k}");
        // un ennemi qui tire sur la tourelle
        let b = unit(&mut w, U_LIGHT_TANK, 1, x + 8, y - 2);
        w.units.hp[b] = 1_000_000;
        let bid = w.unit_id(b) as i32;
        order(&mut w, 1, O_ATTACK, &[0, r as i32, 1, bid]);
        steps(&mut w, 150);
        assert!(w.buildings[tb].hit_by == bid as u32, "agresseur noté");
        // (Feu à volonté : elle tire sur le plus proche, l'ennemi passif)
        if k != STANCE_FIRE {
            assert_eq!(hurt(&w, b), k == STANCE_RETURN, "agresseur de la tourelle, posture {k}");
        }
    }
}

/// Une usine donne sa posture à ses unités neuves.
#[test]
fn a_factory_gives_its_stance_to_new_units() {
    let (mut w, x, y) = field();
    put(&mut w, 0, B_GENERATOR, x - 6, y);
    let f = put(&mut w, 0, B_LAND_FACTORY, x, y);
    let r = w.building_ref(f);
    stance(&mut w, 0, STANCE_HOLD, &[r]);
    assert_eq!(w.buildings[f].stance, STANCE_HOLD);
    for &(it, n) in udef(U_LINE_ROBOT).cost {
        factory_put(&mut w.buildings[f], it, n * 10);
    }
    order(&mut w, 0, O_FACTORY_QUEUE, &[r as i32, U_LINE_ROBOT as i32, 1]);
    let n0 = w.players[0].unit_count;
    for _ in 0..2000 {
        w.step(&[]);
        if w.players[0].unit_count > n0 {
            break;
        }
    }
    let s = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == U_LINE_ROBOT).expect("robot produit");
    assert_eq!(unit_stance(&w, s), STANCE_HOLD);
}

/// Les postures et les agresseurs notés passent la sauvegarde ; une sauvegarde de la version 28 se relit en Feu à
/// volonté. La posture compte dans l'empreinte de la partie.
#[test]
fn stances_survive_a_snapshot() {
    let (mut w, x, y) = field();
    put(&mut w, 0, B_GENERATOR, x - 6, y);
    let tb = put(&mut w, 0, B_LIGHT_TURRET, x, y);
    let s = unit(&mut w, U_LIGHT_TANK, 0, x + 3, y + 3);
    let (r, id) = (w.building_ref(tb), w.unit_id(s));
    stance(&mut w, 0, STANCE_CEASE, &[r]);
    stance(&mut w, 0, STANCE_HOLD, &[id]);
    steps(&mut w, 3);
    let other = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!(other.buildings[tb].stance, STANCE_CEASE);
    assert_eq!(unit_stance(&other, s), STANCE_HOLD);
    assert_eq!(other.units.cold[s].post, w.units.cold[s].post);
    assert_eq!(other.hash(), w.hash());
    let old = crate::save::restore(&crate::save::write(&w, 28, &[])).expect("sauvegarde de la version 28");
    assert_eq!((old.buildings[tb].stance, unit_stance(&old, s)), (STANCE_FIRE, STANCE_FIRE));
    assert_ne!(old.hash(), w.hash(), "la posture compte dans l'empreinte");
}

/// Le robot de commandement distance le robot de ligne (vitesse 34 contre 26, portée 14 cases) : parti du contact,
/// en fuite en ligne droite, il sort de sa portée en quelques secondes et n'est plus rattrapé. À 22 (avant le
/// 14 décembre 2026), le robot de ligne le suivait en tirant sans fin. Les mordeurs, eux, le rattrapent toujours.
#[test]
fn the_commander_outruns_a_line_robot_from_contact() {
    let (mut w, cx, cy) = field();
    let c = w.unit(w.players[0].commander).unwrap();
    let (sx, sy) = ((cx - 45) * TILE, cy * TILE);
    w.units.x[c] = sx;
    w.units.y[c] = sy;
    w.units.px[c] = sx;
    w.units.py[c] = sy;
    // le poursuivant, au contact, qui tient jusqu'au bout sous le canon du fuyard
    let robot = unit(&mut w, U_LINE_ROBOT, 1, cx - 46, cy);
    w.units.hp[robot] = 1_000_000;
    w.units.cold[robot].orders = vec![Order::Attack { target: w.players[0].commander }];
    let (gx, gy) = ((cx + 45) * TILE, cy * TILE);
    w.units.cold[c].orders = vec![Order::Move { x: gx, y: gy, gx, gy, attack: false, pace: 0, wait: 0 }];
    let gap = |w: &World| dist(w.units.x[c], w.units.y[c], w.units.x[robot], w.units.y[robot]);
    for _ in 0..200 {
        w.step(&[]);
    }
    let (gap10, hp10, tick10) = (gap(&w), w.units.hp[c], w.tick);
    assert!(hp10 < udef(U_COMMANDER).hp, "parti du contact, il est touché au début de sa fuite");
    for _ in 0..200 {
        w.step(&[]);
    }
    let range = WEAPONS[udef(U_LINE_ROBOT).weapons[0] as usize].range * TILE;
    assert!(matches!(w.units.cold[robot].orders.first(), Some(Order::Attack { .. })), "le robot de ligne le poursuit toujours");
    assert!(gap(&w) > range + 4 * TILE, "hors de portée au bout de 20 s : {} cases", gap(&w) / TILE);
    assert!(gap(&w) > gap10 + 4 * TILE, "l'écart se creuse : {} puis {} cases", gap10 / TILE, gap(&w) / TILE);
    // (ses PV ne disent plus rien : hors combat, il régénère ; voir commandant_tests.rs)
    assert!(w.units.cold[c].hurt_at <= tick10, "plus aucun tir ne l'atteint de la 10e à la 20e seconde (dernier coup au tick {}, 10e seconde au tick {})", w.units.cold[c].hurt_at, tick10);
    assert!(w.units.hp[c] >= hp10);
    // mesuré : ni éclaireur ni unité de harcèlement, il reste plus lent qu'un drone ingénieur
    assert!(udef(U_COMMANDER).speed < udef(U_ENG1).speed);
}

/// Entraide : un char léger ennemi (portée 18) tire sur le robot de ligne de devant (portée 14). Le robot de derrière,
/// sans ordre et hors de portée, va le soutenir ; celui de devant aussi, qui ne pouvait pas répondre. Une fois le char
/// détruit, chacun revient à sa place.
#[test]
fn idle_units_step_up_when_a_nearby_ally_is_attacked() {
    let (mut w, cx, cy) = field();
    let front = unit(&mut w, U_LINE_ROBOT, 0, cx, cy);
    let back = unit(&mut w, U_LINE_ROBOT, 0, cx - 8, cy);
    for s in [front, back] {
        w.units.hp[s] = 1_000_000;
    }
    let tank = unit(&mut w, U_LIGHT_TANK, 1, cx + 16, cy);
    w.units.hp[tank] = 1_000_000;
    let home = |w: &World, s: usize| (w.units.x[s], w.units.y[s]);
    let (h_front, h_back) = (home(&w, front), home(&w, back));
    let gap = |w: &World, s: usize| dist(w.units.x[s], w.units.y[s], w.units.x[tank], w.units.y[tank]);
    for _ in 0..200 {
        w.step(&[]);
    }
    let range = WEAPONS[udef(U_LINE_ROBOT).weapons[0] as usize].range * TILE;
    assert!(w.units.hp[front] < 1_000_000, "le char tire sur le robot de devant");
    for (s, what) in [(front, "devant"), (back, "derrière")] {
        assert!(gap(&w, s) <= range, "le robot de {what} est venu à portée : {} cases", gap(&w, s) / TILE);
        assert!(w.units.cold[s].orders.is_empty(), "sans ordre");
    }
    assert!(w.units.hp[tank] < 1_000_000, "le char est touché");
    // le char détruit, chacun revient à sa place
    w.units.hp[tank] = 1;
    for _ in 0..300 {
        w.step(&[]);
    }
    assert!(!w.units.alive[tank], "le char est détruit");
    for (s, h, what) in [(front, h_front, "devant"), (back, h_back, "derrière")] {
        let d = dist(w.units.x[s], w.units.y[s], h.0, h.1);
        assert!(d <= TILE, "le robot de {what} est revenu à sa place : à {} cases", d / TILE);
    }
}

/// Entraide contre un volant : le Mastodonte, dont le canon (34 cases) ne tire pas en l'air, s'approche de la canonnière
/// qui tire sur son voisin jusqu'à la portée de ses canons qui le peuvent (20 cases), et la touche.
#[test]
fn a_helper_closes_in_to_the_weapon_that_can_hit() {
    let (mut w, cx, cy) = field();
    let kind = |key: &str| UNITS.iter().position(|u| u.key == key).unwrap() as u16;
    let (big, foe_kind) = (kind("mastodon"), kind("gunship"));
    let helper = unit(&mut w, big, 0, cx, cy);
    let ally = unit(&mut w, U_LINE_ROBOT, 0, cx + 9, cy);
    let foe = unit(&mut w, foe_kind, 1, cx + 23, cy);
    for s in [helper, ally, foe] {
        w.units.hp[s] = 1_000_000;
    }
    let gap = |w: &World| dist(w.units.x[helper], w.units.y[helper], w.units.x[foe], w.units.y[foe]);
    let air = udef(big).weapons.iter().map(|&wi| &WEAPONS[wi as usize]).filter(|d| d.mask & M_AIR != 0).map(|d| d.range).max().unwrap() * TILE;
    let long = crate::units::max_range(big) * TILE;
    assert!(gap(&w) > air + udef(foe_kind).radius && gap(&w) < long * 9 / 10, "hors de portée de ses canons antiaériens, à portée de son canon");
    for _ in 0..300 {
        w.step(&[]);
    }
    assert!(w.units.hp[ally] < 1_000_000, "la canonnière tire sur le robot");
    assert!(gap(&w) <= air, "le Mastodonte est resté à {} cases", gap(&w) / TILE);
    assert!(w.units.hp[foe] < 1_000_000, "la canonnière est touchée");
}

/// Entraide mesurée : un agresseur trop loin (artillerie, plus de 12 cases au-delà de la portée) n'attire personne ;
/// ni le commandant, ni une unité en Tenir la position, en Riposter ou en Halte au feu ne quittent leur place.
#[test]
fn helping_stays_measured() {
    let (mut w, cx, cy) = field();
    let front = unit(&mut w, U_LINE_ROBOT, 0, cx, cy);
    let mates: Vec<(usize, u8)> = [STANCE_HOLD, STANCE_RETURN, STANCE_CEASE].iter().enumerate().map(|(k, &st)| (unit(&mut w, U_LINE_ROBOT, 0, cx - 4, cy - 2 + 2 * k as i32), st)).collect();
    for &(s, st) in &mates {
        let id = w.unit_id(s) as i32;
        set(&mut w, 0, st as i32, &[id]);
    }
    let cmd = w.unit(w.players[0].commander).unwrap();
    for (s, (x, y)) in [(cmd, (cx - 6, cy + 4))] {
        w.units.x[s] = x * TILE;
        w.units.y[s] = y * TILE;
        w.units.px[s] = x * TILE;
        w.units.py[s] = y * TILE;
    }
    w.units.hp[front] = 1_000_000;
    // un char léger à 16 cases du robot de devant
    let tank = unit(&mut w, U_LIGHT_TANK, 1, cx + 16, cy);
    w.units.hp[tank] = 1_000_000;
    // une artillerie (portée 34) à 30 cases d'un robot isolé, loin de là
    let lone = unit(&mut w, U_LINE_ROBOT, 0, cx - 40, cy - 40);
    w.units.hp[lone] = 1_000_000;
    let arty = unit(&mut w, U_ARTILLERY, 1, cx - 10, cy - 40);
    w.units.hp[arty] = 1_000_000;
    let start: Vec<(usize, i32, i32)> = mates.iter().map(|&(s, _)| s).chain([cmd, lone]).map(|s| (s, w.units.x[s], w.units.y[s])).collect();
    for _ in 0..200 {
        w.step(&[]);
    }
    assert!(w.units.hp[lone] < 1_000_000, "l'artillerie tire sur le robot isolé");
    for (s, x, y) in start {
        let d = dist(w.units.x[s], w.units.y[s], x, y);
        assert!(d <= TILE, "{} (posture {}) est resté à sa place : {} cases", udef(w.units.kind[s]).key, unit_stance(&w, s), d / TILE);
    }
}

/// Un ordre du joueur annule l'entraide : arrêté pendant qu'il soutient un allié, le robot reste où il est.
#[test]
fn an_order_cancels_the_return() {
    let (mut w, cx, cy) = field();
    let front = unit(&mut w, U_LINE_ROBOT, 0, cx, cy);
    let back = unit(&mut w, U_LINE_ROBOT, 0, cx - 8, cy);
    w.units.hp[front] = 1_000_000;
    let tank = unit(&mut w, U_LIGHT_TANK, 1, cx + 16, cy);
    w.units.hp[tank] = 1_000_000;
    let x0 = w.units.x[back];
    for _ in 0..100 {
        w.step(&[]);
    }
    assert!(w.units.x[back] > x0 + 2 * TILE, "il est parti soutenir le robot de devant");
    let id = w.unit_id(back) as i32;
    order(&mut w, 0, O_STOP, &[1, id]);
    w.units.hp[tank] = 1;
    for _ in 0..200 {
        w.step(&[]);
    }
    assert!(w.units.x[back] > x0 + 2 * TILE, "arrêté, il ne revient pas : {} cases de sa place d'avant", (w.units.x[back] - x0) / TILE);
}
