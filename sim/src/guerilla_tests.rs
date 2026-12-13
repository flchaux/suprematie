//! Tests des outils de guérilla des Transhumants : mine à charge creuse (mine.rs), chariot mineur, balise sismique et
//! fumigènes (guerilla.rs), et leur sauvegarde.

use crate::ameliorations::{M_RIDER_SMOKE, SLOT_KIT};
use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::guerilla::*;
use crate::orders::{O_LAY_MINES, O_MOVE, O_PLANT_BEACON, O_SMOKE, O_STANCE};
use crate::world::*;

/// Char glisseur des Industriels (1 800 PV, au sol).
const HOVER_TANK: u16 = 11;

/// Centre de la plaine des tests (cases).
const C: i32 = 256;

/// Partie à trois (Industriels, Souche, Transhumants), avec brouillard, sans faune ; plaine plate de 120 × 120 cases
/// au centre de la carte, loin des départs.
fn world() -> World {
    let mut w = World::new(&[4243, 512, 0, 3, 0, 0, 100, 100, 1, 0, 100, 100, 2, 0, 100, 100, 0, 1, RACE_INDUS as i32, RACE_SOUCHE as i32, RACE_TRANSH as i32]);
    w.infinite_grid = true;
    let (x0, y0, x1, y1) = (C - 60, C - 60, C + 60, C + 60);
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    w.wear.resize(w.map.spots.len(), 0);
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w
}

fn unit(w: &mut World, kind: u16, owner: u8, tx: i32, ty: i32) -> usize {
    let id = w.spawn_unit(kind, owner, tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    slot_of(id)
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn order(w: &mut World, p: i32, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, p];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn go(w: &mut World, p: u8, s: usize, tx: i32, ty: i32) {
    let (gx, gy) = (tx * TILE + TILE / 2, ty * TILE + TILE / 2);
    let id = w.unit_id(s) as i32;
    order(w, p as i32, O_MOVE, &[0, gx, gy, 1, id, gx, gy]);
}

fn events(w: &World, code: i32) -> Vec<[i32; 5]> {
    w.events.chunks(5).filter(|e| e[0] == code).map(|e| [e[0], e[1], e[2], e[3], e[4]]).collect()
}

/// Mines à charge creuse du joueur `p`, par case croissante.
fn mines_of(w: &World, p: u8) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == U_T_SHAPED_MINE).collect()
}

/// Mine armée du joueur `p` en (tx, ty).
fn armed_mine(w: &mut World, p: u8, tx: i32, ty: i32) -> usize {
    let m = unit(w, U_T_SHAPED_MINE, p, tx, ty);
    w.units.cold[m].reveal = crate::mine::ARM_TICKS;
    steps(w, crate::mine::ARM_TICKS as u32 + 2);
    assert!(crate::mine::armed(w, m), "enfouie à l'arrêt");
    m
}

// ---------- mine à charge creuse ----------

#[test]
fn a_shaped_mine_blasts_the_enemy_that_trips_it_and_spares_allies_and_buildings() {
    let mut w = world();
    let mine = armed_mine(&mut w, 2, C, C);
    let id = w.unit_id(mine);
    // un allié tout près ne la déclenche pas
    let ally = unit(&mut w, U_RIDER, 2, C + 1, C + 1);
    let aid = w.unit_id(ally) as i32;
    order(&mut w, 2, O_STANCE, &[3, 1, aid]);
    steps(&mut w, 40);
    assert!(w.unit(id).is_some(), "un allié ne la déclenche pas");
    // un bâtiment ennemi tout près ; un char glisseur ennemi arrive sur la mine, un autre à une case et demie, un
    // troisième à huit cases
    let b = place_building(&mut w, 0, B_DEPOT, C - 1, C + 3, 0).unwrap();
    complete_building(&mut w, b);
    let tank = unit(&mut w, HOVER_TANK, 0, C, C);
    let side = unit(&mut w, HOVER_TANK, 0, C - 1, C - 1);
    let far = unit(&mut w, HOVER_TANK, 0, C + 8, C + 8);
    let (hp_ally, hp_b) = (w.units.hp[ally], w.buildings[b].hp);
    w.step(&[]);
    assert_eq!(events(&w, crate::mine::EV_SHAPED_MINE).len(), 1, "le char déclenche la mine");
    assert!(w.unit(id).is_none(), "la mine a disparu");
    let full = udef(HOVER_TANK).hp;
    assert!(full - w.units.hp[tank] >= 1000, "le char prend la charge : {}", w.units.hp[tank]);
    let lost = full - w.units.hp[side];
    assert!((200..=600).contains(&lost), "éclat de {lost} sur le voisin");
    assert_eq!(w.units.hp[far], full, "hors de portée");
    assert_eq!(w.units.hp[ally], hp_ally, "l'allié n'est pas touché");
    assert_eq!(w.buildings[b].hp, hp_b, "le bâtiment n'est pas touché");
    assert!(!events(&w, EV_EXPLOSION).is_empty(), "explosion visible");
    steps(&mut w, 2);
    assert_eq!(w.players[2].losses, 0, "une mine qui saute n'est pas une perte");
    assert!(w.wrecks.iter().all(|wr| !wr.alive || dist2(wr.x, wr.y, C * TILE, C * TILE) > ((2 * TILE) as i64).pow(2)), "pas d'épave de la mine");
}

#[test]
fn organisms_trip_a_shaped_mine_but_not_an_emp_mine() {
    let mut w = world();
    let emp = unit(&mut w, U_EMP_MINE, 2, C, C - 10);
    w.units.cold[emp].reveal = crate::mine::ARM_TICKS;
    let mine = armed_mine(&mut w, 2, C, C);
    let id = w.unit_id(mine);
    // une Matrone de la Souche passe sur la mine IEM, puis sur la charge creuse
    let matron = unit(&mut w, U_MATRON, 1, C - 12, C - 10);
    go(&mut w, 1, matron, C + 12, C - 10);
    steps(&mut w, 300);
    assert!(w.units.alive[emp] && crate::mine::armed(&w, emp), "un organisme ne déclenche pas la mine IEM");
    w.units.x[matron] = (C + 12) * TILE;
    w.units.y[matron] = C * TILE + TILE / 2;
    let hp = w.units.hp[matron];
    go(&mut w, 1, matron, C - 12, C);
    let mut fired = false;
    for _ in 0..600 {
        w.step(&[]);
        if !events(&w, crate::mine::EV_SHAPED_MINE).is_empty() {
            fired = true;
            break;
        }
    }
    assert!(fired, "un organisme déclenche la charge creuse");
    assert!(w.unit(id).is_none());
    assert!(hp - w.units.hp[matron] >= 1400, "la Matrone prend la charge : {hp} -> {}", w.units.hp[matron]);
}

// ---------- chariot mineur ----------

#[test]
fn the_mine_cart_lays_a_line_of_armed_mines_then_reloads_by_paying() {
    let mut w = world();
    let cart = unit(&mut w, U_T_MINE_CART, 2, C - 10, C);
    assert_eq!(w.units.cold[cart].mines, 0, "il sort vide");
    w.units.cold[cart].mines = CART_MINES;
    let id = w.unit_id(cart) as i32;
    let (ax, ay, bx, by) = ((C - 10) * TILE + TILE / 2, C * TILE + TILE / 2, (C + 10) * TILE + TILE / 2, C * TILE + TILE / 2);
    order(&mut w, 2, O_LAY_MINES, &[0, ax, ay, bx, by, 1, id]);
    assert!(matches!(w.units.cold[cart].orders.first(), Some(Order::LayMines { .. })));
    for _ in 0..900 {
        w.step(&[]);
        if w.units.cold[cart].orders.is_empty() {
            break;
        }
    }
    assert!(w.units.cold[cart].orders.is_empty(), "le tracé est fini");
    assert_eq!(w.units.cold[cart].mines, 0, "toutes posées");
    // il s'éloigne : les mines s'arment derrière lui
    go(&mut w, 2, cart, C - 20, C + 12);
    steps(&mut w, 400);
    let mines = mines_of(&w, 2);
    assert_eq!(mines.len(), CART_MINES as usize, "six vraies mines du joueur");
    let mut xs: Vec<i32> = mines.iter().map(|&m| w.units.x[m]).collect();
    xs.sort_unstable();
    for m in &mines {
        assert!(crate::mine::armed(&w, *m), "armée");
        assert!((w.units.y[*m] - C * TILE).abs() < 2 * TILE, "sur le tracé");
    }
    for p in xs.windows(2) {
        assert!(p[1] - p[0] >= 2 * TILE, "une tous les trois cases environ : {xs:?}");
    }
    // recharge à l'arrêt près d'une soute pleine : une mine toutes les 5 s, payée sur la soute
    let hold = place_building(&mut w, 2, B_T_HOLD, C - 24, C + 12, 0).unwrap();
    complete_building(&mut w, hold);
    w.buildings[hold].stash.resize(NUM_ITEMS, 0);
    for &(it, n) in udef(U_T_SHAPED_MINE).cost {
        w.buildings[hold].stash[it as usize] = n * 3;
    }
    steps(&mut w, RELOAD_TICKS as u32 + 5);
    assert_eq!(w.units.cold[cart].mines, 1, "une mine rechargée");
    for &(it, n) in udef(U_T_SHAPED_MINE).cost {
        assert_eq!(w.buildings[hold].stash[it as usize], n * 2, "payée sur la soute");
    }
    steps(&mut w, 4 * RELOAD_TICKS as u32);
    assert_eq!(w.units.cold[cart].mines, 3, "plus rien à payer : il attend");
    assert!(udef(U_T_SHAPED_MINE).cost.iter().all(|&(it, _)| w.buildings[hold].stash[it as usize] == 0));
    // loin de toute réserve : rien
    go(&mut w, 2, cart, C + 30, C + 30);
    w.buildings[hold].stash[STEEL as usize] = 100;
    steps(&mut w, 600);
    assert_eq!(w.units.cold[cart].mines, 3);
}

// ---------- balise sismique ----------

#[test]
fn a_seismic_beacon_reveals_a_buried_enemy_mine_and_stays_hidden_itself() {
    let mut w = world();
    w.players[2].set_tech(T_T_BEACONS);
    // mine enfouie des Industriels (joueur 0), et un pisteur des Transhumants qui la regarde de près
    let mine = armed_mine(&mut w, 0, C + 5, C);
    let tracker = unit(&mut w, U_TRACKER, 2, C - 8, C);
    let t2 = w.team_of(2);
    let t0 = w.team_of(0);
    steps(&mut w, 20);
    assert!(!crate::combat::unit_seen(&w, t2, mine), "sans détection, la mine enfouie ne se voit pas");
    let id = w.unit_id(tracker) as i32;
    order(&mut w, 2, O_STANCE, &[3, 1, id]);
    order(&mut w, 2, O_PLANT_BEACON, &[0, C, C, 1, id]);
    let mut planted = None;
    for _ in 0..400 {
        w.step(&[]);
        planted = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_T_BEACON);
        if planted.is_some() {
            break;
        }
    }
    let b = planted.expect("la balise est plantée");
    assert_eq!((w.buildings[b].x, w.buildings[b].y, w.buildings[b].owner), (C, C, 2));
    assert!(w.buildings[b].complete(), "terminée d'un coup");
    assert_eq!(crate::transfert::size(&w, b), 0, "hors du réseau de transfert");
    steps(&mut w, 12);
    assert!(crate::combat::unit_seen(&w, t2, mine), "la balise révèle la mine enfouie");
    // elle-même est cachée aux Industriels (qui voient sa case par leur mine) : ni ciblable, ni dans leur image
    assert!(crate::combat::building_hidden(&w, t0, b));
    assert!(!crate::combat::building_hidden(&w, t2, b), "son équipe la voit");
    let r = w.building_ref(b);
    let (ex, ey) = ((C + 3) * TILE, (C + 3) * TILE);
    assert!(!crate::combat::target_ok(&w, t0, 4, r, ex, ey), "pas ciblable sans détection");
    let has = |buf: &[i32]| {
        let off = crate::render::HEADER + buf[2] as usize * crate::render::PLAYER_WORDS + buf[3] as usize * crate::render::UNIT_WORDS;
        (0..buf[4] as usize).any(|k| buf[off + k * crate::render::BUILDING_WORDS] as u32 == r)
    };
    assert!(!has(&crate::render::render(&w, C - 20, C - 20, C + 20, C + 20, 2, 0, false)), "absente de l'image ennemie");
    assert!(has(&crate::render::render(&w, C - 20, C - 20, C + 20, C + 20, 2, 2, false)), "dans l'image de son joueur");
    assert!(has(&crate::render::render(&w, C - 20, C - 20, C + 20, C + 20, 2, -1, false)), "un spectateur la voit");
    // une sonde déployée des Industriels la découvre
    let sonde = unit(&mut w, U_SONDE, 0, C + 4, C - 4);
    w.units.cold[sonde].deployed = true;
    steps(&mut w, 12);
    assert!(!crate::combat::building_hidden(&w, t0, b), "vraie détection : visible");
    // le plafond : huit balises, le pisteur n'en plante pas une neuvième
    for k in 0..BEACONS_MAX - 1 {
        let nb = place_building(&mut w, 2, B_T_BEACON, C - 30 + k as i32 * 2, C - 30, 0).unwrap();
        complete_building(&mut w, nb);
    }
    assert_eq!(beacons_of(&w, 2), BEACONS_MAX);
    order(&mut w, 2, O_PLANT_BEACON, &[0, C - 6, C + 6, 1, id]);
    steps(&mut w, 200);
    assert_eq!(beacons_of(&w, 2), BEACONS_MAX, "pas plus de huit");
}

// ---------- fumigènes ----------

#[test]
fn smoke_makes_a_unit_untargetable_from_afar_and_respects_its_cooldown() {
    let mut w = world();
    let rider = unit(&mut w, U_RIDER, 2, C, C);
    w.units.cold[rider].mods = (M_RIDER_SMOKE as u64) << (8 * SLOT_KIT as u32);
    assert!(has_smoke(&w, rider));
    // un char léger ennemi à 15 cases (portée 18) : il le voit et peut le viser
    let tank = unit(&mut w, U_LIGHT_TANK, 0, C + 15, C);
    let t0 = w.team_of(0);
    let rid = w.unit_id(rider);
    let tid = w.unit_id(tank) as i32;
    order(&mut w, 2, O_STANCE, &[3, 1, rid as i32]);
    order(&mut w, 0, O_STANCE, &[3, 1, tid]);
    steps(&mut w, 12);
    let (tx, ty) = (w.units.x[tank], w.units.y[tank]);
    assert!(crate::combat::target_ok(&w, t0, 4, rid, tx, ty), "visible avant le nuage");
    order(&mut w, 2, O_SMOKE, &[1, rid as i32]);
    assert_eq!(w.smokes.len(), 1, "un nuage");
    assert!(!events(&w, EV_SMOKE).is_empty());
    assert!(crate::combat::cloaked(&w, rider));
    assert!(!crate::combat::target_ok(&w, t0, 4, rid, tx, ty), "inciblable de loin dans le nuage");
    // une unité ennemie tout près le voit encore (détection rapprochée)
    let close = unit(&mut w, U_LIGHT_TANK, 0, C + 2, C + 1);
    let cid = w.unit_id(close) as i32;
    order(&mut w, 0, O_STANCE, &[3, 1, cid]);
    steps(&mut w, 12);
    assert!(crate::combat::unit_seen(&w, t0, rider), "vu de près");
    // la recharge : pas de second nuage tout de suite
    order(&mut w, 2, O_SMOKE, &[1, rid as i32]);
    assert_eq!(w.smokes.len(), 1, "recharge en cours");
    // le nuage se dissipe au bout de 10 s
    steps(&mut w, SMOKE_TICKS);
    assert!(w.smokes.is_empty(), "dissipé");
    assert!(!crate::combat::cloaked(&w, rider));
    // à 30 s, toujours en recharge ; à 41 s, un nouveau nuage
    steps(&mut w, 30 * 20 - SMOKE_TICKS);
    order(&mut w, 2, O_SMOKE, &[1, rid as i32]);
    assert!(w.smokes.is_empty(), "recharge de 40 s");
    steps(&mut w, 11 * 20);
    order(&mut w, 2, O_SMOKE, &[1, rid as i32]);
    assert_eq!(w.smokes.len(), 1, "recharge finie");
}

#[test]
fn smoke_goes_off_by_itself_under_forty_percent_unless_holding_fire() {
    let mut w = world();
    let a = unit(&mut w, U_RIDER, 2, C, C);
    let b = unit(&mut w, U_RIDER, 2, C + 20, C);
    for s in [a, b] {
        w.units.cold[s].mods = (M_RIDER_SMOKE as u64) << (8 * SLOT_KIT as u32);
    }
    // b en Halte au feu
    let bid = w.unit_id(b) as i32;
    order(&mut w, 2, O_STANCE, &[3, 1, bid]);
    steps(&mut w, 5);
    assert!(w.smokes.is_empty(), "en pleine santé : rien");
    for s in [a, b] {
        w.units.hp[s] = w.max_hp(s) * 39 / 100;
    }
    steps(&mut w, 2);
    assert_eq!(w.smokes.len(), 1, "un seul nuage : celui de l'unité en Feu à volonté");
    assert_eq!((w.smokes[0].x, w.smokes[0].y), (w.units.x[a], w.units.y[a]));
    steps(&mut w, 40);
    assert_eq!(w.smokes.len(), 1, "pas de second nuage pendant la recharge");
}

// ---------- sauvegardes ----------

#[test]
fn guerilla_state_survives_a_save_and_an_older_save_still_loads() {
    let mut w = world();
    w.players[2].set_tech(T_T_BEACONS);
    let cart = unit(&mut w, U_T_MINE_CART, 2, C - 10, C);
    w.units.cold[cart].mines = 5;
    let cid = w.unit_id(cart) as i32;
    order(&mut w, 2, O_LAY_MINES, &[0, (C - 10) * TILE, C * TILE, (C + 10) * TILE, C * TILE, 1, cid]);
    let tracker = unit(&mut w, U_TRACKER, 2, C, C + 10);
    let tid = w.unit_id(tracker) as i32;
    order(&mut w, 2, O_PLANT_BEACON, &[0, C + 6, C + 10, 1, tid]);
    let rider = unit(&mut w, U_RIDER, 2, C, C - 10);
    w.units.cold[rider].mods = (M_RIDER_SMOKE as u64) << (8 * SLOT_KIT as u32);
    let rid = w.unit_id(rider) as i32;
    order(&mut w, 2, O_SMOKE, &[1, rid]);
    steps(&mut w, 30);
    assert_eq!(w.smokes.len(), 1);
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.hash(), w.hash());
    assert_eq!(r.smokes.len(), 1);
    assert_eq!((r.units.cold[cart].mines, r.units.cold[rider].smoke_at), (w.units.cold[cart].mines, w.units.cold[rider].smoke_at));
    assert!(matches!(r.units.cold[cart].orders.first(), Some(Order::LayMines { .. })));
    assert!(matches!(r.units.cold[tracker].orders.first(), Some(Order::PlantBeacon { .. })));
    for _ in 0..300 {
        assert_eq!(w.step(&[]), r.step(&[]));
    }
    // une sauvegarde de la version précédente (29) se relit : sans mines à bord ni nuages
    let mut old = world();
    let u = unit(&mut old, U_RIDER, 2, C, C);
    let _ = unit(&mut old, U_LIGHT_TANK, 0, C + 12, C);
    steps(&mut old, 20);
    let bytes = crate::save::write(&old, 29, &[]);
    let mut back = crate::save::restore(&bytes).expect("format 29 relu");
    assert_eq!(back.hash(), old.hash());
    assert_eq!((back.units.cold[u].mines, back.units.cold[u].smoke_at), (0, 0));
    assert!(back.smokes.is_empty());
    for _ in 0..100 {
        assert_eq!(old.step(&[]), back.step(&[]));
    }
}
