//! Tests des Transhumants sur la lave (voir docs/spec/races.md, « Lave », et jeu.md, « Lacs de lave ») : l'écumoire et
//! l'échangeur de lave, seuls modules qui s'y déploient ; l'Arche et les chenillards qui la traversent, les robots et les
//! chars qui la contournent ; les patins réfractaires du chariot de convoi ; sauvegarde et rechargement.

use crate::ameliorations::*;
use crate::buildings::{can_deploy, can_place, complete_building, place_building, place_module};
use crate::data::*;
use crate::fixed::{isqrt, TILE};
use crate::map::P_LAVA;
use crate::orders::*;
use crate::world::*;

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    order_by(w, 0, cmd, args);
}

fn order_by(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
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

/// Rayon du lac d'essai (cases).
const R: i32 = 6;

/// Partie d'un Transhumant (joueur 0) contre un Industriel, terrain plat autour du départ, électricité partout, et un
/// lac de lave de rayon R au sud du départ, en (lx, ly). Renvoie (partie, lx, ly).
fn game() -> (World, i32, i32) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    // l'Arche part déployée : son camp se remet en route (un ordre de marche ne la ferait pas partir)
    let ark = w.unit(w.players[0].commander).unwrap();
    crate::ancrage::lift_now(&mut w, ark);
    let (sx, sy) = w.map.starts[0];
    let (x0, y0, x1, y1) = (sx - 40, sy - 20, sx + 40, sy + 50);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    let n = (w.map.w * w.map.h) as usize;
    w.map.lava = vec![0; n];
    let (lx, ly) = (sx, sy + 28);
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            if (x - lx).pow(2) + (y - ly).pow(2) <= R * R {
                w.map.lava[i] = 1;
            }
            if w.map.occ[i] == 0 {
                w.map.update_pass(x, y);
            }
        }
    }
    w.wear.resize(w.map.spots.len(), 0);
    w.nav = crate::flow::Nav::new(&w.map);
    crate::flow::rebuild_gates(&mut w);
    w.infinite_grid = true;
    w.power_dirty = true;
    for t in [T_T_FITTINGS, T_T_FITTINGS2] {
        w.players[0].set_tech(t);
    }
    w.players[0].purse[RELEVES as usize] = 1000;
    (w, lx, ly)
}

fn on_lava(w: &World, s: usize) -> bool {
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    w.map.is_lava(w.map.idx(tx, ty))
}

fn spawn(w: &mut World, kind: u16, owner: u8, x: i32, y: i32) -> usize {
    slot_of(w.spawn_unit(kind, owner, x * TILE + TILE / 2, y * TILE + TILE / 2))
}

fn go(w: &mut World, s: usize, tx: i32, ty: i32) {
    let (gx, gy) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    let id = w.unit_id(s) as i32;
    order_by(w, w.units.owner[s] as i32, O_MOVE, &[0, gx, gy, 1, id, gx, gy]);
}

/// Spécialité de lave d'un chenillard : l'octet de son emplacement de spécialité.
fn spec_mods(m: u8) -> u64 {
    (m as u64) << (8 * SLOT_SPEC as u64)
}

/// Un module équipé (écumoire, échangeur) posé sur la lave, terminé.
fn lava_module(w: &mut World, kind: u16, m: u8, x: i32, y: i32) -> usize {
    let b = place_module(w, 0, kind, x, y, 0, spec_mods(m)).expect("module sur la lave");
    complete_building(w, b);
    w.buildings[b].mods = spec_mods(m);
    if kind == B_T_DRILL {
        w.buildings[b].recipe = IRON_ORE;
    }
    b
}

// ---------- pose ----------

/// Seules l'écumoire (foreuse) et l'échangeur (générateur) se déploient sur la lave, l'emprise entière dessus ; un module
/// sans elles, ou un autre module, ou une construction, jamais.
#[test]
fn only_equipped_modules_deploy_on_lava() {
    let (w, lx, ly) = game();
    let (x, y) = (lx - 1, ly - 1);
    for (kind, m) in [(B_T_DRILL, M_DRILL_LAVA), (B_T_GENERATOR, M_GEN_LAVA)] {
        assert!(!can_place(&w, 0, kind, x, y, 0), "{kind} : construit sur la lave");
        assert!(!can_deploy(&w, 0, kind, x, y, 0, 0), "{kind} : sans amélioration, sur la lave");
        assert!(can_deploy(&w, 0, kind, x, y, 0, spec_mods(m)), "{kind} : équipé, sur la lave");
        // à cheval sur la rive : refusé
        assert!(!can_deploy(&w, 0, kind, lx + R - 1, ly, 0, spec_mods(m)), "{kind} : à cheval sur la rive");
    }
    // les spécialités ne se croisent pas, et un autre module ne se pose pas sur la lave
    assert!(!can_deploy(&w, 0, B_T_DRILL, x, y, 0, spec_mods(M_GEN_LAVA)));
    assert!(!can_deploy(&w, 0, B_T_GENERATOR, x, y, 0, spec_mods(M_DRILL_LAVA)));
    assert!(!can_deploy(&w, 0, B_T_FURNACE, x, y, 0, spec_mods(M_DRILL_LAVA)));
    // l'écumoire se pose aussi sur un gisement, à terre
    assert!(!can_deploy(&w, 0, B_T_DRILL, lx - 1, ly - R - 6, 0, spec_mods(M_DRILL_LAVA)), "foreuse à terre sans gisement");
}

/// Un chenillard foreuse à écumoire, envoyé au milieu du lac, y roule et s'y déploie ; la lave reste de la lave sous le
/// module, et redevient franchissable pour lui quand il se replie (il y reste, sur la lave).
#[test]
fn a_crawler_drives_onto_the_lake_and_deploys_there() {
    let (mut w, lx, ly) = game();
    let s = spawn(&mut w, U_CH_DRILL, 0, lx - R - 6, ly);
    w.units.cold[s].mods = spec_mods(M_DRILL_LAVA);
    let id = w.unit_id(s) as i32;
    order(&mut w, O_DEPLOY_AT, &[0, lx * TILE, ly * TILE, 1, id]);
    steps(&mut w, 1200);
    let b = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_T_DRILL && w.buildings[b].owner == 0 && on_lava_tile(&w, b)).expect("écumoire déployée sur la lave");
    let (bx, by) = (w.buildings[b].x, w.buildings[b].y);
    assert!(w.map.is_lava(w.map.idx(bx, by)), "la case reste de la lave");
    assert_eq!(w.map.pass[w.map.idx(bx, by)], 0, "le module bloque sa case");
    assert!(matches!(w.buildings[b].recipe, IRON_ORE | COPPER_ORE), "fer ou cuivre");
    // repli : le chenillard reste sur la lave
    let r = w.building_ref(b) as i32;
    order(&mut w, O_PACK, &[1, r]);
    assert_eq!(w.map.pass[w.map.idx(bx, by)], P_LAVA, "la lave libérée");
    let c = (0..w.units.alive.len()).find(|&u| w.units.alive[u] && w.units.kind[u] == U_CH_DRILL && w.units.owner[u] == 0 && on_lava(&w, u)).expect("chenillard sur la lave");
    steps(&mut w, 300);
    assert!(w.units.alive[c] && on_lava(&w, c), "le chenillard replié est resté sur la lave");
}

fn on_lava_tile(w: &World, b: usize) -> bool {
    w.map.is_lava(w.map.idx(w.buildings[b].x, w.buildings[b].y))
}

// ---------- écumoire ----------

/// L'écumoire tire fer et cuivre en alternance, au double d'un extracteur sur un gisement normal, sans usure : le même
/// débit au bout de cinq minutes.
#[test]
fn the_lava_skimmer_alternates_iron_and_copper_without_wear() {
    let (mut w, lx, ly) = game();
    let d = lava_module(&mut w, B_T_DRILL, M_DRILL_LAVA, lx - 1, ly - 1);
    // extracteur des Industriels sur un gisement de fer normal, à côté
    let (ex, ey) = (lx - 20, ly - 12);
    for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
        let i = w.map.idx(ex + dx, ey + dy);
        w.map.deposit[i] = IRON_ORE;
    }
    w.map.spots.push(crate::map::Spot { kind: IRON_ORE, x: ex, y: ey, purity: 100 });
    w.wear.resize(w.map.spots.len(), 0);
    let e = place_building(&mut w, 0, B_EXTRACTOR, ex, ey, 0).expect("extracteur");
    complete_building(&mut w, e);
    let count = |w: &mut World, n: u32| -> ([u32; 2], u32, usize) {
        let (mut skim, mut ext, mut flips) = ([0u32; 2], 0u32, 0usize);
        let mut last = 0u8;
        for _ in 0..n {
            w.step(&[]);
            // sorties vidées à chaque tick (comme si un voisin prenait tout)
            let bb = &mut w.buildings[d];
            if bb.out > 0 {
                skim[(bb.recipe == COPPER_ORE) as usize] += bb.out as u32;
                if last != 0 && last != bb.recipe {
                    flips += 1;
                }
                last = bb.recipe;
                bb.out = 0;
            }
            ext += w.buildings[e].out as u32;
            w.buildings[e].out = 0;
        }
        (skim, ext, flips)
    };
    // (mise en route : l'électricité, la première fournée)
    steps(&mut w, 200);
    w.buildings[d].out = 0;
    w.buildings[e].out = 0;
    let (a, ext, flips) = count(&mut w, 1200);
    assert!(a[0] > 0 && a[1] > 0, "fer et cuivre : {a:?}");
    assert!(a[0].abs_diff(a[1]) <= 1, "en alternance : {a:?}");
    assert!(flips as u32 + 1 >= a[0] + a[1] - 1, "l'un après l'autre : {flips} changements pour {a:?}");
    let total = a[0] + a[1];
    assert!(total.abs_diff(2 * ext) <= 2, "double d'un extracteur : {total} contre {ext}");
    steps(&mut w, 5000);
    let (b, ext2, _) = count(&mut w, 1200);
    // (pas d'usure : le débit ne baisse pas, et reste le double de celui de l'extracteur)
    assert!(b[0] + b[1] + 2 >= total, "pas d'usure : {b:?} contre {a:?}");
    assert!((b[0] + b[1]).abs_diff(2 * ext2) <= 4, "toujours le double d'un extracteur : {b:?} contre {ext2}");
    assert!(w.wear.iter().all(|&k| k == 0), "aucun gisement usé");
}

/// Sur la lave, la spécialité d'un module ne se change pas (l'écumoire, l'échangeur l'y tiennent).
#[test]
fn a_module_on_lava_keeps_its_speciality() {
    let (mut w, lx, ly) = game();
    let d = lava_module(&mut w, B_T_DRILL, M_DRILL_LAVA, lx - 1, ly - 1);
    assert_eq!(blocked(&w, Host::B(d), M_DRILL_DEEP), 6);
    assert_eq!(blocked(&w, Host::B(d), M_DRILL_CLEAN), 0, "le rendement, lui, se change");
}

// ---------- échangeur ----------

/// L'échangeur de lave ne brûle rien et donne une fois et demie la puissance du générateur nomade (900 kW ; 1 500 avec
/// la grosse turbine), constante ; sans combustible, il n'en prend pas.
#[test]
fn the_lava_exchanger_gives_constant_power_without_fuel() {
    let (mut w, lx, ly) = game();
    let g = lava_module(&mut w, B_T_GENERATOR, M_GEN_LAVA, lx - 1, ly - 1);
    w.buildings[g].fuel = 0;
    assert!(crate::buildings::no_fuel(&w.buildings[g]));
    assert_eq!(crate::buildings::fuel_for(&w.buildings[g], HYDROCARBON), 0, "il ne prend pas de combustible");
    for _ in 0..6 {
        steps(&mut w, 200);
        assert_eq!(crate::buildings::gen_now(&w, &w.buildings[g]), 900);
        assert_eq!(w.buildings[g].fuel, 0);
    }
    w.buildings[g].mods |= M_GEN_BIG as u64;
    assert_eq!(crate::buildings::gen_prod(&w, &w.buildings[g]), 1500);
    // à terre, un générateur à échangeur est ordinaire : il brûle
    let h = place_module(&mut w, 0, B_T_GENERATOR, lx - 1, ly - R - 8, 0, spec_mods(M_GEN_LAVA)).expect("à terre");
    complete_building(&mut w, h);
    w.buildings[h].mods = spec_mods(M_GEN_LAVA);
    assert!(!crate::buildings::no_fuel(&w.buildings[h]));
    assert_eq!(crate::buildings::gen_prod(&w, &w.buildings[h]), 600);
}

// ---------- traversée ----------

/// Longueur du trajet (cases) de chaque unité, de l'ouest à l'est du lac, et si elle est passée sur la lave.
fn cross(w: &mut World, units: &[usize], lx: i32, ly: i32) -> Vec<(i32, bool, bool)> {
    let (ax, bx) = (lx - R - 6, lx + R + 6);
    for (k, &s) in units.iter().enumerate() {
        let y = ly - 1 + k as i32 % 3;
        w.units.x[s] = ax * TILE + TILE / 2;
        w.units.y[s] = y * TILE + TILE / 2;
        w.units.px[s] = w.units.x[s];
        w.units.py[s] = w.units.y[s];
        w.units.facing[s] = 0;
        go(w, s, bx, y);
    }
    let mut out: Vec<(i32, bool, bool)> = vec![(0, false, false); units.len()];
    let mut len = vec![0i64; units.len()];
    let mut prev: Vec<(i32, i32)> = units.iter().map(|&s| (w.units.x[s], w.units.y[s])).collect();
    for _ in 0..2000 {
        w.step(&[]);
        for (k, &s) in units.iter().enumerate() {
            let (x, y) = (w.units.x[s], w.units.y[s]);
            len[k] += isqrt(((x - prev[k].0) as i64).pow(2) as u64 + ((y - prev[k].1) as i64).pow(2) as u64) as i64;
            prev[k] = (x, y);
            out[k].1 |= on_lava(w, s);
            out[k].2 |= (x / TILE - bx).abs() <= 3 && (y / TILE - ly).abs() <= 3;
        }
        if out.iter().all(|o| o.2) {
            break;
        }
    }
    for (k, o) in out.iter_mut().enumerate() {
        o.0 = (len[k] / TILE as i64) as i32;
    }
    out
}

/// L'Arche et un chenillard traversent le lac, tout droit ; un robot transhumant, un char glisseur et un char des
/// Industriels le contournent (tous au joueur 0 : ils ne se battent pas en chemin). Une partie à plusieurs vitesses et
/// classes de déplacement : chacun suit son propre champ de flux vers le même but.
#[test]
fn the_ark_and_crawlers_cross_lava_robots_and_tanks_go_around() {
    let (mut w, lx, ly) = game();
    let ark = w.unit(w.players[0].commander).expect("Arche");
    assert_eq!(w.units.kind[ark], U_ARK);
    let crawler = spawn(&mut w, U_CH_FURNACE, 0, lx, ly - R - 10);
    let mastiff = spawn(&mut w, U_MASTIFF, 0, lx, ly - R - 10);
    let tank = spawn(&mut w, U_LIGHT_TANK, 0, lx, ly - R - 10);
    let hover = spawn(&mut w, 11, 0, lx, ly - R - 10);
    assert!(crate::units::crosses_lava(&w, ark) && crate::units::crosses_lava(&w, crawler));
    assert!(!crate::units::crosses_lava(&w, mastiff) && !crate::units::crosses_lava(&w, hover));
    let r = cross(&mut w, &[ark, crawler, mastiff, tank, hover], lx, ly);
    let straight = 2 * R + 12;
    for (k, name) in ["Arche", "chenillard"].iter().enumerate() {
        assert!(r[k].1, "{name} : pas passé sur la lave");
        assert!(r[k].2, "{name} : pas arrivé");
        assert!(r[k].0 <= straight + 2, "{name} : trajet de {} cases pour {straight} tout droit", r[k].0);
    }
    for (k, name) in [(2, "Mâtin"), (3, "char"), (4, "char glisseur")] {
        assert!(!r[k].1, "{name} : entré dans la lave");
        assert!(r[k].2, "{name} : pas arrivé");
        assert!(r[k].0 > straight + 2, "{name} : trajet de {} cases, pas de détour", r[k].0);
    }
}

/// Le chariot de convoi traverse la lave avec des patins réfractaires, la contourne sans ; attelé à l'Arche, il la suit
/// sur la lave même sans patins.
#[test]
fn carts_cross_lava_with_skids_or_behind_the_ark() {
    let (mut w, lx, ly) = game();
    let ark = w.unit(w.players[0].commander).expect("Arche");
    let skids = spawn(&mut w, U_T_CART, 0, lx, ly - R - 10);
    let plain = spawn(&mut w, U_T_CART, 0, lx, ly - R - 10);
    w.units.cold[skids].mods = M_CART_LAVA as u64;
    let r = cross(&mut w, &[skids, plain], lx, ly);
    assert!(r[0].1 && r[0].2, "chariot à patins : {:?}", r[0]);
    assert!(!r[1].1 && r[1].2, "chariot sans patins : {:?}", r[1]);
    // le chariot offert, attelé à l'Arche : elle traverse, il la suit
    let towed = crate::chariots::ark_carts(&w, ark)[0];
    assert_eq!(w.units.cold[towed].mods, 0);
    assert!(crate::units::crosses_lava(&w, towed), "attelé à l'Arche");
    // en collecte : il suit l'Arche quand elle roule
    let tid = w.unit_id(towed) as i32;
    order(&mut w, O_GATHER, &[0, 1, tid]);
    for s in [ark, towed] {
        w.units.x[s] = (lx - R - 6) * TILE;
        w.units.y[s] = ly * TILE + TILE / 2;
        w.units.px[s] = w.units.x[s];
        w.units.py[s] = w.units.y[s];
        w.units.facing[s] = 0;
    }
    go(&mut w, ark, lx + R + 10, ly);
    let mut over = false;
    for _ in 0..1500 {
        w.step(&[]);
        over |= on_lava(&w, towed);
    }
    assert!(over, "le chariot attelé n'a pas suivi l'Arche sur la lave");
}

/// Première graine (carte de 10 km, sans eau) qui a un lac de lave : un Transhumant (joueur 0) contre un Industriel.
fn natural_lava() -> World {
    for seed in 1..=60 {
        let w = World::new(&[seed, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_TRANSH as i32, RACE_INDUS as i32]);
        if !w.map.lava.is_empty() {
            return w;
        }
    }
    panic!("aucune lave sur les graines 1 à 60")
}

/// Coins (x, y) des emprises 2 × 2 entièrement sur la lave, dans l'ordre des cases.
fn lava_squares(w: &World) -> Vec<(i32, i32)> {
    let m = &w.map;
    let all = |x: i32, y: i32| [(0, 0), (1, 0), (0, 1), (1, 1)].iter().all(|&(dx, dy)| m.is_lava(m.idx(x + dx, y + dy)));
    (0..m.lava.len()).map(|i| (i as i32 % m.w, i as i32 / m.w)).filter(|&(x, y)| x + 1 < m.w && y + 1 < m.h && all(x, y)).collect()
}

/// Une partie avec une écumoire et un échangeur sur la lave, et l'Arche au milieu du lac, se recharge à l'identique et
/// continue de même.
#[test]
fn lava_modules_and_crossings_survive_save_and_load() {
    let mut w = natural_lava();
    w.place_start_buildings();
    w.players[0].set_tech(T_T_FITTINGS);
    w.players[0].set_tech(T_T_FITTINGS2);
    let sq = lava_squares(&w);
    let (dx, dy) = sq[0];
    let (gx, gy) = *sq.iter().find(|&&(x, y)| (x - dx).abs() >= 2 || (y - dy).abs() >= 2).expect("deux places");
    let d = lava_module(&mut w, B_T_DRILL, M_DRILL_LAVA, dx, dy);
    let g = lava_module(&mut w, B_T_GENERATOR, M_GEN_LAVA, gx, gy);
    // l'Arche, posée au bord du lac, part de l'autre côté
    let cells: Vec<usize> = (0..w.map.lava.len()).filter(|&i| w.map.lava[i] != 0).collect();
    let (x0, x1) = (cells.iter().map(|&i| i as i32 % w.map.w).min().unwrap(), cells.iter().map(|&i| i as i32 % w.map.w).max().unwrap());
    let cy = cells.iter().map(|&i| i as i32 / w.map.w).sum::<i32>() / cells.len() as i32;
    let ark = w.unit(w.players[0].commander).expect("Arche");
    crate::ancrage::lift_now(&mut w, ark);
    w.units.x[ark] = (x0 - 3) * TILE;
    w.units.y[ark] = cy * TILE + TILE / 2;
    w.units.px[ark] = w.units.x[ark];
    w.units.py[ark] = w.units.y[ark];
    go(&mut w, ark, x1 + 4, cy);
    let mut on = false;
    for _ in 0..900 {
        w.step(&[]);
        if on_lava(&w, ark) {
            on = true;
            break;
        }
    }
    assert!(on, "l'Arche n'est pas sur la lave");
    assert!(crate::ameliorations::on_lava(&w.buildings[d]) && crate::ameliorations::lava_heat(&w.buildings[g]));
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("rechargée");
    assert_eq!(r.hash(), w.hash());
    assert!(r.map.pass == w.map.pass, "même passabilité");
    for _ in 0..400 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(r.hash(), w.hash(), "même suite après rechargement");
    assert!(crate::ameliorations::lava_heat(&r.buildings[g]), "l'échangeur rechargé");
}
