//! Anciens : Cité posée, compte de masse et d'énergie, collecteurs, hangars (voir legataires.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::*;
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w
}

fn units_of(w: &World, p: u8, kind: u16) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == p && w.units.kind[s] == kind).collect()
}

fn docks(w: &World) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).collect()
}

#[test]
fn the_cite_starts_landed_with_its_collectors() {
    let w = game();
    assert_eq!(w.players[0].race, RACE_LEGAT);
    let c = units_of(&w, 0, U_CITE);
    assert_eq!(c.len(), 1, "une Cité, le commandant");
    assert_eq!(w.unit(w.players[0].commander), Some(c[0]));
    assert!(held(&w, c[0]), "posée au départ");
    assert_eq!(docks(&w).len(), 1, "ses hangars sous elle");
    assert_eq!(w.buildings[docks(&w)[0]].size(), (BASE, BASE));
    assert_eq!(units_of(&w, 0, U_L_COLLECTOR).len(), START_COLLECTORS);
    assert_eq!(w.players[0].purse[MASSE as usize], START_MASSE);
    assert_eq!(w.players[0].purse[ENERGIE as usize], START_ENERGIE);
    assert_eq!(w.players[1].purse[MASSE as usize], 0, "l'Industriel n'a pas de compte de masse");
}

#[test]
fn the_core_produces_energy_up_to_the_cap() {
    let mut w = game();
    let e0 = w.players[0].purse[ENERGIE as usize];
    for _ in 0..200 {
        w.step(&[]);
    }
    let e1 = w.players[0].purse[ENERGIE as usize];
    // (moins l'entretien de la bulle levée et des trois collecteurs)
    let cite = units_of(&w, 0, U_CITE)[0];
    let upkeep = energie::bubble_upkeep(&w, cite) + 1;
    assert!(e1 >= e0 + 10 * (CORE_E - upkeep), "dix secondes de cœur au moins : {e0} puis {e1}");
    w.players[0].purse[ENERGIE as usize] = CAP_ENERGIE - 5;
    for _ in 0..40 {
        w.step(&[]);
    }
    assert!(w.players[0].purse[ENERGIE as usize] <= CAP_ENERGIE, "plafond");
}

#[test]
fn collectors_bring_mass_and_deplete_the_deposit() {
    let mut w = game();
    let m0 = w.players[0].purse[MASSE as usize];
    let ore = w.map.spots.iter().position(|s| matches!(s.kind, IRON_ORE | COPPER_ORE | SILICON)).unwrap();
    let left0 = crate::gisements::left(&w, ore as u32, 0);
    let sp = w.map.spots[ore];
    let col = units_of(&w, 0, U_L_COLLECTOR)[0];
    let id = w.unit_id(col);
    order(&mut w, 0, crate::orders::O_HARVEST, &[0, sp.x, sp.y, 1, id as i32]);
    // collecteur posé sur le gisement : on l'y place pour ne pas compter le trajet
    w.units.x[col] = (sp.x + 1) * TILE;
    w.units.y[col] = (sp.y + 1) * TILE;
    for _ in 0..20 * 60 {
        w.step(&[]);
    }
    let gained = w.players[0].purse[MASSE as usize] - m0;
    let held_mass = w.units.cold[col].hold.get(MASSE as usize).copied().unwrap_or(0) as i32;
    assert!(gained + held_mass >= 20, "une minute de collecte : {gained} au compte, {held_mass} en soute");
    assert!(crate::gisements::left(&w, ore as u32, 0) < left0, "le gisement s'épuise");
}

#[test]
fn the_hangars_build_from_the_account() {
    let mut w = game();
    // collecteurs arrêtés : le compte ne bouge que par les hangars (et l'énergie du cœur)
    for s in units_of(&w, 0, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
    let dock = docks(&w)[0];
    let before = units_of(&w, 0, U_L_COLLECTOR).len();
    let m0 = w.players[0].purse[MASSE as usize];
    let r = w.building_ref(dock);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_COLLECTOR as i32, 1]);
    assert_eq!(w.players[0].purse[MASSE as usize], m0, "rien n'est payé d'avance");
    for _ in 0..40 {
        w.step(&[]);
    }
    assert!(w.players[0].purse[MASSE as usize] < m0, "le compte paie au fil de la fabrication");
    // 16 s de fabrication (8 avant le 26 décembre 2026), à la part d'énergie que reçoit la production
    for _ in 0..20 * 26 {
        w.step(&[]);
    }
    assert_eq!(units_of(&w, 0, U_L_COLLECTOR).len(), before + 1, "un collecteur de plus");
    assert_eq!(w.players[0].purse[MASSE as usize], m0 - 45, "son prix entier, ni plus ni moins");
    // une Pointe (après sa recherche, et avec des hangars) : en file, payée peu à peu, puis annulée : ce qui en est payé
    // revient au compte
    w.players[0].set_tech(T_L_POINTES);
    let s = units_of(&w, 0, U_CITE)[0];
    batiments::set_slots(&mut w, s, &[batiments::HANGARS]);
    w.step(&[]);
    let m1 = w.players[0].purse[MASSE as usize];
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_POINTE as i32, 1]);
    for _ in 0..40 {
        w.step(&[]);
    }
    let m2 = w.players[0].purse[MASSE as usize];
    assert!(m2 < m1 && m2 > m1 - 45, "la Pointe se paie au fil de la fabrication : {m1} → {m2}");
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r as i32, U_L_POINTE as i32, -1]);
    assert_eq!(w.players[0].purse[MASSE as usize], m1, "ce qui en est payé revient");
}

/// Sans hangars, la Cité ne fabrique que des collecteurs ; sans laboratoire, la recherche n'avance pas.
#[test]
fn without_hangars_only_collectors_and_without_lab_no_research() {
    let mut w = game();
    let s = units_of(&w, 0, U_CITE)[0];
    let r = w.building_ref(docks(&w)[0]) as i32;
    w.players[0].set_tech(T_L_POINTES);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_NAVETTE as i32, 1]);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_POINTE as i32, 1]);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_COLLECTOR as i32, 1]);
    let dock = docks(&w)[0];
    assert_eq!(w.buildings[dock].queue, vec![(U_L_COLLECTOR, 1)], "sans hangars, seul le collecteur entre en file");
    batiments::set_slots(&mut w, s, &[batiments::HANGARS]);
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_POINTE as i32, 1]);
    assert_eq!(w.buildings[docks(&w)[0]].queue.len(), 2, "avec des hangars, la Pointe aussi");
    // recherche : rien sans laboratoire, même l'avance des artefacts attend
    assert_eq!(recherche::labs(&w, 0), 0);
    w.players[0].research = T_L_COLLECTE;
    recherche::grant(&mut w, 0, 50);
    w.players[0].purse[ENERGIE as usize] = 2000;
    for _ in 0..200 {
        w.step(&[]);
    }
    assert_eq!(w.players[0].tech_progress[T_L_COLLECTE as usize], 0, "sans laboratoire, rien");
    batiments::set_slots(&mut w, s, &[batiments::HANGARS, batiments::SAVOIR]);
    assert_eq!(recherche::labs(&w, 0), 1);
    for _ in 0..60 {
        w.step(&[]);
    }
    assert!(w.players[0].tech_progress[T_L_COLLECTE as usize] > 0 || w.players[0].has_tech(T_L_COLLECTE), "un laboratoire : elle avance");
}

#[test]
fn hits_on_the_hangars_go_to_the_cite_and_its_death_removes_them() {
    let mut w = game();
    let dock = docks(&w)[0];
    let cite = units_of(&w, 0, U_CITE)[0];
    let hp = w.units.hp[cite];
    let bhp = w.buildings[dock].hp;
    crate::combat::damage_building(&mut w, dock, 500, 1);
    assert!(w.units.hp[cite] < hp, "la Cité prend le coup");
    assert_eq!(w.buildings[dock].hp, bhp, "pas ses hangars");
    crate::combat::damage_unit(&mut w, cite, 1_000_000, 1);
    for _ in 0..3 {
        w.step(&[]);
    }
    assert!(docks(&w).is_empty(), "les hangars disparaissent avec la Cité");
    assert!(w.cites.is_empty());
}

#[test]
fn the_landed_cite_does_not_move() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    let (x, y) = (w.units.x[cite], w.units.y[cite]);
    let id = w.unit_id(cite);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, x + 20 * TILE, y, 1, id as i32, x + 20 * TILE, y]);
    for _ in 0..100 {
        w.step(&[]);
    }
    assert_eq!((w.units.x[cite], w.units.y[cite]), (x, y));
}

#[test]
fn a_game_with_the_race_saves_and_reloads_identically() {
    let mut w = game();
    for _ in 0..300 {
        w.step(&[]);
    }
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relue");
    assert_eq!(r.cites.len(), 1);
    assert_eq!(r.hash(), w.hash());
    for _ in 0..200 {
        w.step(&[]);
        r.step(&[]);
    }
    assert_eq!(r.hash(), w.hash(), "même suite après relecture");
}

#[test]
fn a_save_of_the_previous_format_loads_with_empty_new_items() {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 0, 0]);
    w.place_start_buildings();
    for _ in 0..100 {
        w.step(&[]);
    }
    let old = crate::save::write(&w, 43, &[]);
    let r = crate::save::restore(&old).expect("format 43 relu");
    assert_eq!(r.players.len(), w.players.len());
    for p in &r.players {
        assert_eq!(p.purse[MASSE as usize], 0);
        assert_eq!(p.purse[ENERGIE as usize], 0);
    }
    assert_eq!(r.players[0].produced[..NUM_ITEMS_V43], w.players[0].produced[..NUM_ITEMS_V43]);
    assert!(r.cites.is_empty());
}

#[test]
fn the_antigravity_ships_hover_on_the_spot() {
    // un avion à voilure fixe tourne en rond autour du point visé ; une Pointe s'y arrête et ne bouge plus
    assert!(!crate::units::fixed_wing(U_L_POINTE));
    assert!(!crate::units::fixed_wing(U_L_COLLECTOR));
    let mut w = game();
    let s = w.spawn_unit(U_L_POINTE, 0, 200 * TILE, 200 * TILE);
    let slot = (0..w.units.alive.len()).find(|&k| w.units.alive[k] && w.unit_id(k) == s).unwrap();
    let (tx, ty) = (210 * TILE, 200 * TILE);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, tx, ty, 1, s as i32, tx, ty]);
    for _ in 0..200 {
        w.step(&[]);
    }
    let at = (w.units.x[slot], w.units.y[slot]);
    for _ in 0..40 {
        w.step(&[]);
    }
    assert_eq!((w.units.x[slot], w.units.y[slot]), at, "arrivée, elle fait du surplace");
    assert!(crate::fixed::dist(at.0, at.1, tx, ty) < 2 * TILE);
}

/// Évolution `m` installée sur la Cité du joueur 0 (payée sur le compte), puis le temps de l'installation.
fn evolve(w: &mut World, cite: usize, m: u8) {
    let id = w.unit_id(cite) as i32;
    order(w, 0, crate::orders::O_MOD_INSTALL, &[m as i32, 1, id]);
    for _ in 0..crate::ameliorations::install_ticks(w, 0, m) as u32 + 2 {
        w.step(&[]);
    }
}

#[test]
fn the_evolutions_of_the_cite_are_paid_from_the_account_and_change_it() {
    use crate::ameliorations::*;
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    // le palier 2 demande le palier 1
    let id = w.unit_id(cite) as i32;
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[M_CITE_BULLE2 as i32, 1, id]);
    assert_eq!(w.units.cold[cite].mod_job, 0);
    // payée sur le compte, au fil de l'installation
    w.players[0].purse[MASSE as usize] = 900;
    w.players[0].purse[ENERGIE as usize] = 1900;
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[M_CITE_BULLE1 as i32, 1, id]);
    assert_eq!(w.units.cold[cite].mod_job, M_CITE_BULLE1);
    assert_eq!(w.players[0].purse[MASSE as usize], 900, "rien d'avance");
    let m = w.players[0].purse[MASSE as usize];
    for _ in 0..100 {
        w.step(&[]);
    }
    assert!(w.players[0].purse[MASSE as usize] < m, "une part payée");
    // annulée : ce qui est payé revient au compte
    w.players[0].purse[MASSE as usize] = 900;
    let paid = {
        let total = install_ticks(&w, 0, M_CITE_BULLE1) as u32;
        crate::legataires::debit::paid(150, total - w.units.cold[cite].mod_left as u32, total)
    };
    order(&mut w, 0, crate::orders::O_MOD_CANCEL, &[1, id]);
    assert_eq!(w.units.cold[cite].mod_job, 0);
    assert_eq!(w.players[0].purse[MASSE as usize], 900 + paid);
    assert_eq!(unit_shield(&w, cite), (8, 4000));
    assert_eq!(bubble_level(&w, cite), 1);
    evolve(&mut w, cite, M_CITE_BULLE1);
    assert!(has(w.units.cold[cite].mods, M_CITE_BULLE1));
    assert_eq!(unit_shield(&w, cite), (11, 6000));
    assert_eq!(bubble_level(&w, cite), 2);
    evolve(&mut w, cite, M_CITE_BULLE2);
    assert_eq!(unit_shield(&w, cite), (14, 9000));
    assert_eq!(bubble_level(&w, cite), 3);
    w.players[0].purse[MASSE as usize] = 900;
    w.players[0].purse[ENERGIE as usize] = 1900;
    evolve(&mut w, cite, M_CITE_CAPTEURS1);
    assert_eq!((unit_radar(&w, cite), unit_vision(&w, cite)), (60, 40));
    // compte vide : l'évolution se lance quand même, et attend la masse
    w.players[0].purse[MASSE as usize] = 0;
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[M_CITE_COQUE1 as i32, 1, id]);
    assert_eq!(w.units.cold[cite].mod_job, M_CITE_COQUE1);
    let left = w.units.cold[cite].mod_left;
    for _ in 0..100 {
        w.players[0].purse[MASSE as usize] = 0;
        w.step(&[]);
    }
    assert!(left - w.units.cold[cite].mod_left < 10, "sans masse, elle n'avance presque pas : {left} → {}", w.units.cold[cite].mod_left);
}

#[test]
fn the_repair_crystals_heal_the_landed_cite() {
    use crate::ameliorations::*;
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    evolve(&mut w, cite, M_CITE_COQUE1);
    assert_eq!(unit_armor(&w, cite, 1000), 850);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    evolve(&mut w, cite, M_CITE_COQUE2);
    assert_eq!(unit_armor(&w, cite, 1000), 750);
    // blessée : elle regagne des points de vie chaque seconde, même en combat
    w.units.hp[cite] = 6000;
    w.units.cold[cite].hurt_at = w.tick;
    for _ in 0..40 {
        w.step(&[]);
    }
    assert!(w.units.hp[cite] > 6000 + 50, "{}", w.units.hp[cite]);
}

/// Ordre « Déployer » sur la Cité du joueur 0.
/// Ordre « Déployer » sur la Cité. Posée, elle reçoit d'abord de quoi payer le décollage et quelques secondes de vol.
fn deploy(w: &mut World, cite: usize) {
    if phase(w, cite) == PH_LANDED {
        w.players[0].purse[ENERGIE as usize] += LIFT_E + 1000;
    }
    let id = w.unit_id(cite) as i32;
    order(w, 0, crate::orders::O_DEPLOY, &[1, id]);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

#[test]
fn the_cite_shakes_the_ground_three_seconds_then_takes_off() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    let (x, y) = (w.units.x[cite], w.units.y[cite]);
    deploy(&mut w, cite);
    assert_eq!(phase(&w, cite), PH_LIFTING);
    // le sol tremble : bit 29 du mot 1 de l'unité dans le tampon de rendu
    let id = w.unit_id(cite) as i32;
    let buf = crate::render::render(&w, 0, 0, w.map.w, w.map.h, 2, -1, false);
    let o = (0..buf.len() - 1).find(|&k| buf[k] == id && buf[k + 1] & 0xff == U_CITE as i32).expect("la Cité dans le tampon");
    assert_ne!(buf[o + 1] & (1 << 29), 0, "elle décolle");
    steps(&mut w, LIFT_TICKS as u32 - 3);
    assert_eq!(w.units.kind[cite], U_CITE, "encore posée");
    assert!(held(&w, cite) && docks(&w).len() == 1);
    steps(&mut w, 4);
    assert_eq!(w.units.kind[cite], U_CITE_VOL, "en vol après 3 s");
    assert_eq!(phase(&w, cite), PH_FLYING);
    assert!(docks(&w).is_empty(), "ses hangars ne sont plus au sol");
    assert_eq!((w.units.x[cite], w.units.y[cite]), (x, y));
    assert_eq!(w.unit(w.players[0].commander), Some(cite), "toujours le commandant");
    // en vol : seuls l'antiaérien et les avions la touchent ; elle vole où on l'envoie
    assert_eq!(crate::combat::layer_mask(&w, cite), M_AIR);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, x + 20 * TILE, y, 1, id, x + 20 * TILE, y]);
    steps(&mut w, 100);
    assert!(w.units.x[cite] > x + 5 * TILE, "elle avance");
}

#[test]
fn a_second_order_cancels_the_take_off() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 / 2);
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32);
    assert_eq!(w.units.kind[cite], U_CITE);
    assert_eq!(phase(&w, cite), PH_LANDED);
    assert_eq!(docks(&w).len(), 1);
}

#[test]
fn flying_costs_energy_every_second_but_not_once_landed() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    // (collecteurs arrêtés : un trait de plus de 12 cases coûte de l'énergie, collecte::transfer_cost)
    for s in units_of(&w, 0, U_L_COLLECTOR) {
        w.units.cold[s].orders.clear();
    }
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    assert_eq!(w.units.kind[cite], U_CITE_VOL);
    w.players[0].purse[ENERGIE as usize] = 1000;
    steps(&mut w, 200);
    // 10 s de vol : le cœur donne CORE_E E/s, le vol en coûte FLY_E ; l'entretien (bulle, collecteurs) en plus
    let upkeep = |w: &World| 10 * energie::bubble_upkeep(w, cite) + (10 * energie::upkeep_pm(w, 0) / 1000) as i32;
    let e = w.players[0].purse[ENERGIE as usize];
    let u = upkeep(&w);
    assert!((0..=1).contains(&(1000 - 10 * (FLY_E - CORE_E) - u - e)), "{e}, entretien {u}");
    // posée, elle ne paie plus le vol
    deploy(&mut w, cite);
    steps(&mut w, LAND_TICKS as u32 + 1);
    w.players[0].purse[ENERGIE as usize] = 1000;
    steps(&mut w, 200);
    let e = w.players[0].purse[ENERGIE as usize];
    let u = upkeep(&w);
    assert!((0..=1).contains(&(1000 + 10 * CORE_E - u - e)), "{e}, entretien {u}");
}

/// Le décollage coûte LIFT_E, payé à l'ordre : refusé sans réserve, rendu s'il est annulé.
#[test]
fn the_take_off_costs_energy_and_is_refused_without_it() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    let id = w.unit_id(cite) as i32;
    w.players[0].purse[ENERGIE as usize] = LIFT_E - 1;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    assert_eq!(phase(&w, cite), PH_LANDED, "pas assez d'énergie : elle reste posée");
    assert!(w.events.chunks(5).any(|e| e[0] == EV_CITE_NO_LIFT), "le joueur est prévenu");
    w.players[0].purse[ENERGIE as usize] = LIFT_E + 100;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    assert_eq!(phase(&w, cite), PH_LIFTING);
    let paid = w.players[0].purse[ENERGIE as usize];
    assert!(paid <= 100 + CORE_E, "décollage payé : {paid}");
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    assert_eq!(phase(&w, cite), PH_LANDED);
    assert!(w.players[0].purse[ENERGIE as usize] >= paid + LIFT_E, "annulé : rendu");
}

/// Réserve vide en vol : la Cité va d'elle-même à la place libre la plus proche et s'y pose.
#[test]
fn an_empty_reserve_lands_the_cite_at_the_nearest_free_place() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    assert_eq!(phase(&w, cite), PH_FLYING);
    // murs ennemis tous les 5 cases sous elle : aucune aire de 6 × 6 cases libre à moins de 12 cases
    let (cx, cy) = (w.units.x[cite] / TILE, w.units.y[cite] / TILE);
    w.players[1].set_tech(BUILDINGS[B_WALL as usize].tech);
    for y in (cy - 14..=cy + 14).step_by(5) {
        for x in (cx - 14..=cx + 14).step_by(5) {
            crate::buildings::place_building(&mut w, 1, B_WALL, x, y, 0);
        }
    }
    w.players[0].purse[ENERGIE as usize] = 0;
    let mut told = false;
    for _ in 0..21 {
        w.step(&[]);
        told |= w.events.chunks(5).any(|e| e[0] == EV_CITE_FORCED_LAND);
    }
    assert_eq!(phase(&w, cite), PH_FLYING, "pas de place sous elle");
    assert!(told, "le joueur est prévenu");
    assert!(!w.units.cold[cite].orders.is_empty(), "elle part vers une place libre");
    for _ in 0..3000 {
        w.step(&[]);
        if phase(&w, cite) == PH_LANDED {
            break;
        }
    }
    assert_eq!(phase(&w, cite), PH_LANDED, "elle s'est posée");
    assert_eq!(w.units.kind[cite], U_CITE);
    assert_eq!(docks(&w).len(), 1);
    let d = crate::fixed::dist(w.units.x[cite], w.units.y[cite], cx * TILE, cy * TILE) / TILE;
    assert!((8..=30).contains(&d), "au plus près, hors des murs : {d} cases");
}

#[test]
fn the_flying_cite_lands_in_ten_seconds_without_moving() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    let id = w.unit_id(cite) as i32;
    let (x, y) = (w.units.x[cite] + 30 * TILE, w.units.y[cite]);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, x, y, 1, id, x, y]);
    steps(&mut w, 400);
    let at = (w.units.x[cite], w.units.y[cite]);
    deploy(&mut w, cite);
    assert_eq!(phase(&w, cite), PH_LANDING);
    order(&mut w, 0, crate::orders::O_MOVE, &[0, x + 40 * TILE, y, 1, id, x + 40 * TILE, y]);
    steps(&mut w, LAND_TICKS as u32 - 3);
    assert_eq!(w.units.kind[cite], U_CITE_VOL, "encore en l'air");
    assert!(crate::fixed::dist(w.units.x[cite], w.units.y[cite], at.0, at.1) < TILE, "immobile pendant qu'elle se pose");
    steps(&mut w, 4);
    assert_eq!(w.units.kind[cite], U_CITE);
    assert!(held(&w, cite), "posée, avec ses hangars");
    assert_eq!(docks(&w).len(), 1);
    assert!(crate::fixed::dist(w.units.x[cite], w.units.y[cite], at.0, at.1) < 4 * TILE);
}

#[test]
fn a_flying_cite_saves_and_reloads_identically() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 20);
    let snap = crate::save::snapshot(&w);
    let mut r = crate::save::restore(&snap).expect("relue");
    assert_eq!(phase(&r, cite), PH_FLYING);
    assert_eq!(r.hash(), w.hash());
    deploy(&mut w, cite);
    deploy(&mut r, cite);
    steps(&mut w, 300);
    steps(&mut r, 300);
    assert_eq!(r.hash(), w.hash(), "même suite après relecture");
}

#[test]
fn each_extension_adds_an_empty_slab() {
    use crate::ameliorations::*;
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    let hp0 = w.max_hp(cite);
    let rich = |w: &mut World| {
        w.players[0].purse[MASSE as usize] = 900;
        w.players[0].purse[ENERGIE as usize] = 1900;
    };
    // une dalle à la fois, dans l'ordre
    let id = w.unit_id(cite) as i32;
    rich(&mut w);
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[M_CITE_EXT1 as i32 + 1, 1, id]);
    assert_eq!(w.units.cold[cite].mod_job, 0, "la deuxième dalle demande la première");
    evolve(&mut w, cite, M_CITE_EXT1);
    assert_eq!(stage(&w, 0), 1);
    assert_eq!(w.max_hp(cite), hp0 + 1500);
    assert_eq!(cap(&w, 0, MASSE), CAP_MASSE + 250);
    // la dalle pousse vide : aucun bâtiment, aucun de leurs effets
    assert_eq!(w.cites[0].slots, vec![batiments::VIDE]);
    assert_eq!(hangar_pct(&w, 0), 100);
    for k in 1..4 {
        rich(&mut w);
        evolve(&mut w, cite, M_CITE_EXT1 + k);
    }
    assert_eq!(stage(&w, 0), 4);
    assert_eq!(w.cites[0].slots, vec![batiments::VIDE; 4]);
    assert_eq!(hangar_pct(&w, 0), 100);
    assert_eq!(unit_shield(&w, cite), (8, 4000), "aucune tourelle bâtie");
    rich(&mut w);
    evolve(&mut w, cite, M_CITE_EXT1 + 4);
    assert_eq!(cap(&w, 0, ENERGIE), CAP_ENERGIE);
    assert_eq!(core_e(&w, 0), CORE_E);
    assert_eq!(w.max_hp(cite), hp0 + 5 * 1500);
    // en vol, les dalles restent, mais aucune ne se construit
    rich(&mut w);
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[M_CITE_EXT6 as i32, 1, id]);
    assert_eq!(w.units.cold[cite].mod_job, M_CITE_EXT6);
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    let left = w.units.cold[cite].mod_left;
    steps(&mut w, 100);
    assert_eq!(w.units.cold[cite].mod_left, left, "chantier en pause pendant le vol");
    assert_eq!(stage(&w, 0), 5);
    assert_eq!(unit_shield(&w, cite), (8, 4000));
    assert_eq!(w.max_hp(cite), hp0 + 5 * 1500);
}

/// Le bloc de chaque joueur dans l'image fait bien PLAYER_WORDS mots (les quatre mots des Anciens compris) : les
/// unités et les bâtiments se lisent à la bonne place.
#[test]
fn the_player_block_of_the_render_has_its_announced_size() {
    use crate::render::{render, HEADER, PLAYER_WORDS, UNIT_WORDS};
    let w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    let buf = render(&w, 0, 0, w.map.w, w.map.h, 2, 0, false);
    let (np, nu) = (buf[2] as usize, buf[3] as usize);
    let off = HEADER + np * PLAYER_WORDS;
    let first = w.unit_id(w.unit(w.players[0].commander).unwrap()) as i32;
    assert!((0..nu).any(|i| buf[off + i * UNIT_WORDS] == first), "la Cité est lue à sa place");
}

/// La fiche de la Cité donne la référence de son aire de pose, à qui sa fiche envoie la file des unités ; -1 en vol.
#[test]
fn the_cite_sheet_names_its_dock_and_none_in_flight() {
    let mut w = game();
    let cite = units_of(&w, 0, U_CITE)[0];
    let dock = w.building_ref(docks(&w)[0]);
    assert!(info(&w, cite).contains(&format!(",\"dock\":{dock},")), "posée : {}", info(&w, cite));
    deploy(&mut w, cite);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    assert_eq!(phase(&w, cite), PH_FLYING);
    assert!(info(&w, cite).contains(",\"dock\":-1,"), "en vol : {}", info(&w, cite));
}
