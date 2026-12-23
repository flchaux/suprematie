//! Tests de la reconstruction automatique (buildings/pose.rs, `rebuild_ghosts`) : seul un constructeur sans ordre
//! part reconstruire de lui-même ; un ordre du joueur, même mis en file, passe avant et lui fait lâcher le chantier,
//! qu'un autre constructeur au repos reprend. Décombres : rien ne se rebâtit sur l'emprise d'un bâtiment détruit avant
//! `DEBRIS_TICKS` ; pas de réparation sous le feu (`REPAIR_LOCK`).

use crate::buildings::{complete_building, place_building, DEBRIS_TICKS, REPAIR_LOCK};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::{apply_orders, O_MOVE, O_PATROL};
use crate::world::*;

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    apply_orders(w, &o);
}

/// Déplacement (Maj : `queue`) de l'unité `id` vers la case (x, y).
fn move_to(w: &mut World, id: u32, x: i32, y: i32, queue: bool) {
    order(w, O_MOVE, &[queue as i32, x * TILE, y * TILE, 1, id as i32, x * TILE, y * TILE]);
}

fn patrol(w: &mut World, id: u32, x: i32, y: i32) {
    order(w, O_PATROL, &[0, x * TILE, y * TILE, 1, id as i32]);
}

/// L'ordre en tête de l'unité `id` est-il la reconstruction du bâtiment en (x, y) ?
fn rebuilding(w: &World, id: u32, x: i32, y: i32) -> bool {
    let s = w.unit(id).unwrap();
    matches!(w.units.cold[s].orders.first(), Some(&Order::Build { x: bx, y: by, .. }) if bx == x && by == y)
}

/// Détruit le bâtiment `b` et efface ses décombres (les tests de l'ordre de reconstruction n'attendent pas leur fin).
fn destroy(w: &mut World, b: usize) {
    crate::combat::damage_building(w, b, 1_000_000, 1);
    w.step(&[]);
    w.debris.clear();
}

fn building_at(w: &World, x: i32, y: i32) -> Option<usize> {
    let o = w.map.occ[w.map.idx(x, y)];
    (o != 0).then(|| (o - 1) as usize)
}

/// Industriels, tout recherché, zone plate de (85, 85) à (130, 130), un dépôt plein, un générateur et un assembleur en
/// (100, 100) ; le commandant est emmené loin. Renvoie le monde et l'assembleur.
fn base() -> (World, usize) {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100]);
    for pl in w.players.iter_mut() {
        pl.researched[0] = u64::MAX;
    }
    w.infinite_grid = true;
    w.map.spots.retain(|s| !(s.x >= 83 && s.x <= 130 && s.y >= 83 && s.y <= 130));
    for y in 85..130 {
        for x in 85..130 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    // le commandant construit aussi : loin d'ici, il ne prend pas les fantômes
    let c = w.unit(w.players[0].commander).unwrap();
    for v in [&mut w.units.x[c], &mut w.units.px[c]] {
        *v = 400 * TILE;
    }
    for v in [&mut w.units.y[c], &mut w.units.py[c]] {
        *v = 400 * TILE;
    }
    let d = place_building(&mut w, 0, B_DEPOT, 88, 122, 0).unwrap();
    complete_building(&mut w, d);
    for it in 1..NUM_ITEMS as u8 {
        crate::drones::put(&mut w.buildings[d].stash, it, 500);
    }
    let g = place_building(&mut w, 0, B_GENERATOR, 96, 100, 0).unwrap();
    complete_building(&mut w, g);
    w.buildings[g].fuel = 1_000_000_000;
    let a = place_building(&mut w, 0, B_ASSEMBLER1, 100, 100, 0).unwrap();
    complete_building(&mut w, a);
    for it in 0..NUM_ITEMS as u8 {
        w.set_stock(0, it, 500);
    }
    (w, a)
}

/// Un ingénieur qui a un ordre du joueur (patrouille) ne part pas reconstruire : c'est l'ingénieur au repos, plus
/// loin, qui s'en charge.
#[test]
fn only_an_engineer_without_orders_rebuilds() {
    let (mut w, a) = base();
    let busy = w.spawn_unit(U_ENG1, 0, 103 * TILE, 103 * TILE);
    let idle = w.spawn_unit(U_ENG1, 0, 112 * TILE, 112 * TILE);
    patrol(&mut w, busy, 120, 103);
    destroy(&mut w, a);
    assert_eq!(w.ghosts.len(), 1, "fantôme noté");
    let mut taken = false;
    for _ in 0..60 {
        w.step(&[]);
        assert!(!rebuilding(&w, busy, 100, 100), "l'ingénieur en patrouille garde son ordre");
        taken |= rebuilding(&w, idle, 100, 100);
    }
    assert!(taken, "l'ingénieur au repos reconstruit");
    let s = w.unit(busy).unwrap();
    assert!(matches!(w.units.cold[s].orders.first(), Some(Order::Patrol { .. })), "la patrouille continue");
}

/// Un ingénieur qui reconstruit de lui-même lâche le chantier dès qu'il reçoit un ordre, même mis en file (Maj) :
/// l'ordre du joueur passe en tête au tick même.
#[test]
fn a_queued_order_drops_the_automatic_rebuild() {
    let (mut w, a) = base();
    let eng = w.spawn_unit(U_ENG1, 0, 104 * TILE, 104 * TILE);
    destroy(&mut w, a);
    let mut taken = false;
    for _ in 0..40 {
        w.step(&[]);
        if rebuilding(&w, eng, 100, 100) {
            taken = true;
            break;
        }
    }
    assert!(taken, "l'ingénieur au repos part reconstruire");
    assert_ne!(w.ghosts[0].taken, NONE);
    move_to(&mut w, eng, 120, 90, true);
    let s = w.unit(eng).unwrap();
    assert!(matches!(w.units.cold[s].orders[..], [Order::Move { .. }]), "seul l'ordre du joueur reste : {:?}", w.units.cold[s].orders.len());
    assert_eq!(w.ghosts[0].taken, NONE, "le fantôme est rendu");
    // tant qu'il a son ordre, il ne revient pas au chantier
    for _ in 0..60 {
        w.step(&[]);
        if !w.units.cold[s].orders.is_empty() {
            assert!(!rebuilding(&w, eng, 100, 100));
        }
    }
}

/// Un chantier de reconstruction lâché en route (son ingénieur a reçu un ordre) est repris par un autre ingénieur au
/// repos et achevé.
#[test]
fn an_abandoned_rebuild_is_resumed_by_an_idle_engineer() {
    let (mut w, a) = base();
    let first = w.spawn_unit(U_ENG1, 0, 104 * TILE, 104 * TILE);
    let second = w.spawn_unit(U_ENG1, 0, 114 * TILE, 114 * TILE);
    destroy(&mut w, a);
    // le plus proche part reconstruire et pose le chantier
    let mut site = None;
    for _ in 0..600 {
        w.step(&[]);
        if let Some(b) = building_at(&w, 100, 100) {
            if w.buildings[b].kind == B_ASSEMBLER1 && w.buildings[b].build > 0 {
                site = Some(b);
                break;
            }
        }
    }
    let site = site.expect("chantier posé");
    assert!(rebuilding(&w, first, 100, 100), "le premier ingénieur s'en charge");
    assert!(!w.buildings[site].complete());
    move_to(&mut w, first, 125, 88, false);
    let mut done = false;
    let mut resumed = false;
    for _ in 0..2400 {
        w.step(&[]);
        resumed |= rebuilding(&w, second, 100, 100);
        if w.buildings[site].alive && w.buildings[site].complete() {
            done = true;
            break;
        }
    }
    assert!(done, "le chantier lâché est achevé");
    for _ in 0..20 {
        w.step(&[]);
    }
    assert!(w.ghosts.is_empty() || w.ghosts.iter().all(|g| g.x != 100 || g.y != 100), "fantôme oublié une fois reconstruit");
    assert!(resumed, "le second ingénieur l'a repris");
}

/// Souche : même règle pour les semeurs. Un semeur en patrouille ne part pas replanter ; un semeur au repos y va, et
/// lâche la replantation dès qu'on lui donne un ordre en file.
#[test]
fn sowers_rebuild_only_without_orders() {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    // (terreau et recherches hors sujet ici : tout est posable, comme dans les autres tests de pose)
    w.infinite_grid = true;
    w.players[0].researched[0] = u64::MAX;
    let h = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[h].x, w.buildings[h].y);
    let r = 14;
    w.map.spots.retain(|s| !(s.x >= hx - r - 2 && s.x <= hx + r + 3 && s.y >= hy - r - 2 && s.y <= hy + r + 3));
    for y in hy - r..hy + r + 3 {
        for x in hx - r..hx + r + 3 {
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
    let net = w.buildings[h].net as usize;
    w.nets[net].store = 100_000;
    // la Reine construit aussi : elle a un ordre (figée), elle ne prend pas le fantôme
    let q = w.unit(w.players[0].commander).unwrap();
    w.units.cold[q].stun = 60_000;
    w.units.cold[q].orders.push(Order::Move { x: 0, y: 0, gx: 0, gy: 0, attack: false, pace: 0, wait: 0 });
    // les semeurs de départ, au repos, sont emmenés loin
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == U_SOWER {
            for v in [&mut w.units.x[s], &mut w.units.px[s], &mut w.units.y[s], &mut w.units.py[s]] {
                *v = 400 * TILE;
            }
        }
    }
    let l = place_building(&mut w, 0, B_LEAVES, hx + 4, hy, 0).unwrap();
    complete_building(&mut w, l);
    crate::buildings::rebuild_power(&mut w);
    let (lx, ly) = (hx + 4, hy);
    let busy = w.spawn_unit(U_SOWER, 0, (lx + 1) * TILE, (ly + 4) * TILE);
    let idle = w.spawn_unit(U_SOWER, 0, (lx + 5) * TILE, (ly + 6) * TILE);
    patrol(&mut w, busy, lx - 8, ly + 4);
    destroy(&mut w, l);
    assert!(w.ghosts.iter().any(|g| g.x == lx && g.y == ly), "fantôme noté");
    let mut taken = false;
    for _ in 0..40 {
        w.step(&[]);
        assert!(!rebuilding(&w, busy, lx, ly), "le semeur en patrouille garde son ordre");
        if rebuilding(&w, idle, lx, ly) {
            taken = true;
            break;
        }
    }
    assert!(taken, "le semeur au repos part replanter");
    move_to(&mut w, idle, lx + 10, ly + 10, true);
    let s = w.unit(idle).unwrap();
    assert!(matches!(w.units.cold[s].orders[..], [Order::Move { .. }]), "l'ordre en file passe avant la replantation");
}

/// Décombres : pendant DEBRIS_TICKS après la destruction, rien ne se rebâtit sur l'emprise, ni de lui-même (fantôme)
/// ni sur ordre ; l'ingénieur qui a l'ordre attend sur place, puis bâtit.
#[test]
fn debris_hold_back_any_rebuild() {
    let (mut w, a) = base();
    let idle = w.spawn_unit(U_ENG1, 0, 106 * TILE, 106 * TILE);
    let ordered = w.spawn_unit(U_ENG1, 0, 112 * TILE, 104 * TILE);
    crate::combat::damage_building(&mut w, a, 1_000_000, 1);
    w.step(&[]);
    assert!(building_at(&w, 100, 100).is_none(), "détruit");
    assert_eq!(w.ghosts.len(), 1, "fantôme noté");
    assert!(!crate::buildings::can_place(&w, 0, B_ASSEMBLER1, 100, 100, 0), "décombres : pose refusée");
    let left = crate::buildings::debris_left(&w, 0, B_ASSEMBLER1, 100, 100, 0);
    assert!(left > DEBRIS_TICKS - 5 && left <= DEBRIS_TICKS, "délai restant : {left}");
    // l'équipe adverse, elle, peut bâtir là
    assert_eq!(crate::buildings::debris_left(&w, 1, B_ASSEMBLER1, 100, 100, 0), 0);
    // un ordre de construction sur les décombres : accepté, mais l'ingénieur attend
    let s = w.unit(ordered).unwrap();
    crate::orders::give(&mut w, s, false, Order::Build { kind: B_ASSEMBLER1, x: 100, y: 100, dir: 0, bid: 0 });
    for _ in 0..DEBRIS_TICKS - 30 {
        w.step(&[]);
        assert!(building_at(&w, 100, 100).is_none(), "rien ne se rebâtit sur les décombres (tick {})", w.tick);
        assert!(!rebuilding(&w, idle, 100, 100), "l'ingénieur au repos n'y va pas encore");
    }
    assert!(rebuilding(&w, ordered, 100, 100), "l'ordre du joueur attend la fin des décombres");
    let mut site = false;
    for _ in 0..200 {
        w.step(&[]);
        if building_at(&w, 100, 100).is_some_and(|b| w.buildings[b].kind == B_ASSEMBLER1) {
            site = true;
            break;
        }
    }
    assert!(site, "les décombres levés, le chantier est posé");
    // (purgés une fois par seconde)
    for _ in 0..20 {
        w.step(&[]);
    }
    assert!(w.debris.is_empty(), "décombres oubliés une fois finis");
}

/// Réparation : un bâtiment pris sous le feu ne remonte pas tant que les coups tombent ; REPAIR_LOCK après le dernier,
/// l'ingénieur qui a l'ordre de le réparer s'y remet.
#[test]
fn no_repair_under_fire() {
    let (mut w, a) = base();
    let eng = w.spawn_unit(U_ENG1, 0, 103 * TILE, 103 * TILE);
    let max = w.buildings[a].def().hp;
    crate::combat::damage_building(&mut w, a, max / 2, 1);
    let hp = w.buildings[a].hp;
    assert!(hp < max);
    let s = w.unit(eng).unwrap();
    let r = w.building_ref(a);
    crate::orders::give(&mut w, s, false, Order::Assist { target: r });
    // un coup léger toutes les 2 s pendant 12 s
    for t in 0..240 {
        if t % 40 == 0 {
            crate::combat::damage_building(&mut w, a, 1, 1);
        }
        w.step(&[]);
        assert!(w.buildings[a].hp < hp, "pas de réparation sous le feu (tick {}) : {} >= {}", w.tick, w.buildings[a].hp, hp);
    }
    assert!(matches!(w.units.cold[s].orders.first(), Some(Order::Assist { .. })), "l'ingénieur garde son ordre");
    assert!(crate::buildings::repair_wait(&w, a) > 0);
    // le tir cesse : la réparation reprend après REPAIR_LOCK
    for _ in 0..REPAIR_LOCK + 200 {
        w.step(&[]);
    }
    assert_eq!(w.buildings[a].hp, max, "réparé une fois le tir fini");
}

/// Décombres et verrou de réparation passent dans une sauvegarde ; une sauvegarde plus ancienne n'en a pas.
#[test]
fn debris_and_the_repair_lock_survive_a_save() {
    let (mut w, a) = base();
    let tk = place_building(&mut w, 0, B_GENERATOR, 110, 100, 0).unwrap();
    complete_building(&mut w, tk);
    crate::combat::damage_building(&mut w, a, 1_000_000, 1);
    crate::combat::damage_building(&mut w, tk, 10, 1);
    w.step(&[]);
    assert_eq!(w.debris.len(), 1);
    assert!(w.buildings[tk].hurt_at != 0);
    let r = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!(r.debris.len(), 1);
    assert_eq!(r.debris[0].until, w.debris[0].until);
    assert_eq!(r.buildings[tk].hurt_at, w.buildings[tk].hurt_at);
    assert_eq!(r.hash(), w.hash());
    let old = crate::save::restore(&crate::save::write(&w, 60, &[])).unwrap();
    assert!(old.debris.is_empty());
    assert_eq!(old.buildings[tk].hurt_at, 0);
}
