//! Tests de l'arme à lancée (sulfateuse du colosse ; combat::spin_cooldown) : lente au départ, elle accélère tant
//! qu'elle a une cible jusqu'à huit fois sa cadence, ralentit sans cible, et sa lancée survit à une sauvegarde.

use crate::combat::spin_cooldown;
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
fn dummy(w: &mut World, x: i32, y: i32) -> usize {
    let heavy = UNITS.iter().position(|u| u.key == "heavy_tank").unwrap() as u16;
    let t = unit(w, heavy, 1, x, y);
    w.units.cold[t].stun = u16::MAX;
    w.units.hp[t] = 100_000_000;
    t
}

/// Tirs du joueur 0 avec l'arme `wi` pendant `n` ticks (événements EV_FIRE).
fn shots(w: &mut World, n: u32, wi: u8) -> usize {
    let mut count = 0;
    for _ in 0..n {
        w.step(&[]);
        count += w.events.chunks(5).filter(|e| e[0] == EV_FIRE && e[1] == wi as i32 && e[4] == 0).count();
    }
    count
}

#[test]
fn the_colossus_carries_a_laser_and_a_gatling() {
    assert_eq!(udef(U_COLOSSUS).weapons, &[W_COLOSSUS_LASER, W_COLOSSUS_GATLING]);
    assert!(WEAPONS[W_COLOSSUS_LASER as usize].proj == Proj::Laser);
    assert!(WEAPONS[W_COLOSSUS_LASER as usize].sustain > 0);
    let g = &WEAPONS[W_COLOSSUS_GATLING as usize];
    assert!(g.proj == Proj::Bullet);
    assert!(g.spin > 0);
    // cadence : 0,8 s à l'arrêt, 0,1 s lancée à plein, entre les deux à mi-lancée
    assert_eq!(spin_cooldown(g, 0), 16);
    assert_eq!(spin_cooldown(g, g.spin), 2);
    assert_eq!(spin_cooldown(g, g.spin * 10), 2);
    assert_eq!(spin_cooldown(g, g.spin / 2), 9);
    // une arme sans lancée garde sa cadence
    assert_eq!(spin_cooldown(&WEAPONS[W_COLOSSUS_LASER as usize], 40), 66);
}

/// La sulfateuse tire lentement au départ, puis, après 4 s de tir, huit fois plus vite ; le laser tire pendant ce temps.
#[test]
fn the_gatling_spins_up_while_it_fires() {
    let (mut w, cx, cy) = field();
    let c = unit(&mut w, U_COLOSSUS, 0, cx, cy);
    dummy(&mut w, cx + 20, cy);
    // première seconde : un ou deux tirs
    let early = shots(&mut w, 20, W_COLOSSUS_GATLING);
    assert!((1..=2).contains(&early), "{early} tirs la première seconde");
    let mut laser = 0;
    for _ in 0..80 {
        w.step(&[]);
        laser += w.events.chunks(5).filter(|e| e[0] == EV_FIRE && e[1] == W_COLOSSUS_LASER as i32 && e[4] == 0).count();
    }
    assert!(laser >= 1, "le laser tire aussi");
    assert_eq!(w.units.cold[c].spin, WEAPONS[W_COLOSSUS_GATLING as usize].spin);
    // lancée : dix tirs par seconde
    let late = shots(&mut w, 20, W_COLOSSUS_GATLING);
    assert!((9..=11).contains(&late), "{late} tirs par seconde une fois lancée");
}

/// Sans cible, la sulfateuse ralentit deux fois plus vite qu'elle n'accélère ; la lancée survit à une sauvegarde.
#[test]
fn the_gatling_winds_down_without_target_and_keeps_its_spin_in_saves() {
    let (mut w, cx, cy) = field();
    let c = unit(&mut w, U_COLOSSUS, 0, cx, cy);
    let t = dummy(&mut w, cx + 20, cy);
    for _ in 0..60 {
        w.step(&[]);
    }
    let spun = w.units.cold[c].spin;
    assert!(spun >= 50, "lancée {spun}");
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.units.cold[c].spin, spun);
    // la cible disparaît : 1 s plus tard, la lancée a perdu 40 ticks ; 2 s, elle est arrêtée
    w.units.hp[t] = 0;
    w.dead_units.push(t as u32);
    for _ in 0..20 {
        w.step(&[]);
    }
    let after = w.units.cold[c].spin;
    assert!(after < spun && after + 44 >= spun && after + 36 <= spun, "lancée {spun} puis {after}");
    for _ in 0..40 {
        w.step(&[]);
    }
    assert_eq!(w.units.cold[c].spin, 0);
}

/// Une sauvegarde des formats 37 et 38 (d'avant l'arme à lancée) se relit, sulfateuse arrêtée.
#[test]
fn an_older_save_loads_with_the_gatling_stopped() {
    let (mut w, cx, cy) = field();
    let c = unit(&mut w, U_COLOSSUS, 0, cx, cy);
    dummy(&mut w, cx + 20, cy);
    for _ in 0..30 {
        w.step(&[]);
    }
    assert!(w.units.cold[c].spin > 0);
    for v in [37, 38] {
        let r = crate::save::restore(&crate::save::write(&w, v, &[])).unwrap_or_else(|| panic!("format {v}"));
        assert_eq!(r.units.cold[c].spin, 0, "format {v}");
        assert_eq!(r.units.hp[c], w.units.hp[c], "format {v}");
    }
    assert!(crate::save::VERSION >= 39, "le format courant a la lancée");
}
