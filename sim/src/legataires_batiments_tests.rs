//! Anciens : dalles vides et bâtiments de dalle (voir legataires/batiments.rs).

use crate::data::*;
use crate::legataires::batiments::*;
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
    w.players[0].purse[MASSE as usize] = 2000;
    w.players[0].purse[ENERGIE as usize] = 3000;
    w
}

fn cite(w: &World) -> usize {
    w.unit(w.players[0].commander).unwrap()
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Ordre « bâtir » sur la dalle `slot`.
fn build_on(w: &mut World, slot: i32, kind: u8) {
    order(w, 0, crate::orders::O_CITE, &[CITE_BUILD, slot, kind as i32, 0, 0]);
}

/// Chantiers de dalle en cours : (dalle, bâtiment).
fn sites(w: &World) -> Vec<(usize, u8)> {
    w.cites[0].jobs.iter().map(|&j| job_parts(j)).map(|(s, k, _)| (s, k)).collect()
}

/// Laisse finir les chantiers de bâtiment en cours (toute l'énergie à la production, compte rempli).
fn finish(w: &mut World) {
    order(w, 0, crate::orders::O_CITE, &[CITE_CURSORS, 0, 0, 1000, 0]);
    for _ in 0..4000 {
        if w.cites[0].jobs.is_empty() {
            return;
        }
        w.players[0].purse[ENERGIE as usize] = 3000;
        w.step(&[]);
    }
    panic!("chantier sans fin");
}

#[test]
fn a_building_rises_on_an_empty_slab_and_gives_its_bonus() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE]);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 100);
    // pas sur une dalle qui n'a pas poussé, ni un bâtiment inconnu
    build_on(&mut w, 1, HANGARS);
    build_on(&mut w, 0, KINDS + 1);
    assert!(sites(&w).is_empty());
    let m = w.players[0].purse[MASSE as usize];
    build_on(&mut w, 0, HANGARS);
    assert_eq!(sites(&w), vec![(0, HANGARS)]);
    assert_eq!(w.players[0].purse[MASSE as usize], m, "rien d'avance : payé au fil du chantier");
    assert_eq!(w.cites[0].slots, vec![VIDE], "pas d'effet avant la fin du chantier");
    finish(&mut w);
    assert_eq!(w.cites[0].slots, vec![HANGARS]);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 125);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    assert_eq!(dock_level(&w, dock), Some(1));
    // une dalle bâtie ne reçoit pas un second bâtiment
    build_on(&mut w, 0, DEFENSE);
    assert!(sites(&w).is_empty());
}

#[test]
fn each_building_brings_its_own_effect() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE; 3]);
    let base = crate::ameliorations::unit_shield(&w, s);
    let (core, cap_e, labs) = (core_e(&w, 0), cap(&w, 0, ENERGIE), recherche::labs(&w, 0));
    assert_eq!(count(&w.cites[0], DEFENSE), 0);
    build_on(&mut w, 0, DEFENSE);
    finish(&mut w);
    assert_eq!(count(&w.cites[0], DEFENSE), 1, "une tourelle de plus");
    w.step(&[]);
    assert_eq!(crate::ameliorations::weapons_of(&w, slab_unit(&w, s, 0).unwrap()).1, 1, "qui tire depuis sa dalle");
    assert_eq!(crate::ameliorations::unit_shield(&w, s), (base.0, base.1 + DEF_HP), "bulle plus forte, pas plus large");
    build_on(&mut w, 1, SAVOIR);
    finish(&mut w);
    assert_eq!(recherche::labs(&w, 0), labs + 1);
    assert_eq!(core_e(&w, 0), core + SAVOIR_E);
    assert_eq!(cap(&w, 0, ENERGIE), cap_e + SAVOIR_CAP);
    assert_eq!(w.cites[0].slots, vec![DEFENSE, SAVOIR, VIDE]);
}

#[test]
fn a_cancelled_site_refunds_everything_and_a_razed_building_half() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE]);
    let purse = |w: &World| (w.players[0].purse[MASSE as usize], w.players[0].purse[ENERGIE as usize]);
    let before = purse(&w);
    assert!(build(&mut w, 0, s, 1, HANGARS as i32));
    assert_eq!(purse(&w), before, "rien d'avance");
    // à mi-chemin, la moitié est payée ; annulé : elle revient, la dalle reste vide
    let need = batiments::ticks(&w, 0, HANGARS) as u32;
    w.cites[0].jobs[0] = job(1, HANGARS, (need / 2) as u16);
    let (pm, pe) = (crate::legataires::debit::paid(120, need / 2, need), crate::legataires::debit::paid(240, need / 2, need));
    assert!(batiments::order(&mut w, 0, s, CITE_RAZE, [1, 0, 0, 0]));
    assert_eq!(purse(&w), (before.0 + pm, before.1 + pe), "ce qui est payé revient");
    let before = purse(&w);
    assert!(sites(&w).is_empty());
    assert_eq!(w.cites[0].slots[1], VIDE);
    // démoli : la moitié revient, la dalle redevient vide et l'effet s'en va
    w.cites[0].slots[1] = HANGARS;
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 125);
    batiments::order(&mut w, 0, s, CITE_RAZE, [1, 0, 0, 0]);
    assert_eq!(purse(&w), (before.0 + 60, before.1 + 120));
    assert_eq!(w.cites[0].slots[1], VIDE);
    assert_eq!(crate::legataires::hangar_pct(&w, 0), 100);
    // une dalle vide : rien à démolir
    batiments::order(&mut w, 0, s, CITE_RAZE, [0, 0, 0, 0]);
    assert_eq!(purse(&w), (before.0 + 60, before.1 + 120));
}

#[test]
fn a_razed_defence_shrinks_the_bubble_at_once() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[DEFENSE]);
    let max = crate::ameliorations::unit_shield(&w, s).1;
    w.units.cold[s].shield = max;
    batiments::order(&mut w, 0, s, CITE_RAZE, [0, 0, 0, 0]);
    assert_eq!(w.units.cold[s].shield, max - DEF_HP);
}

#[test]
fn the_site_waits_while_the_cite_flies() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE]);
    build_on(&mut w, 0, SAVOIR);
    let id = w.unit_id(s) as i32;
    w.players[0].purse[ENERGIE as usize] += LIFT_E + 1000;
    order(&mut w, 0, crate::orders::O_DEPLOY, &[1, id]);
    steps(&mut w, LIFT_TICKS as u32 + 1);
    let done = w.cites[0].jobs[0];
    steps(&mut w, 100);
    assert_eq!(w.cites[0].jobs[0], done, "chantier en pause pendant le vol");
    assert_eq!(w.cites[0].slots, vec![VIDE]);
}

#[test]
fn growth_adds_empty_slabs_only() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[SAVOIR]);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    let id = w.unit_id(s) as i32;
    order(&mut w, 0, crate::orders::O_MOD_INSTALL, &[crate::ameliorations::M_CITE_EXT1 as i32 + 1, 1, id]);
    for _ in 0..crate::ameliorations::install_ticks(&w, 0, crate::ameliorations::M_CITE_EXT1 + 1) as u32 + 2 {
        w.step(&[]);
    }
    assert_eq!(stage(&w, 0), 2);
    assert_eq!(w.cites[0].slots, vec![SAVOIR, VIDE]);
}

#[test]
fn saves_keep_the_buildings_and_old_ones_get_those_of_their_place() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, SAVOIR, HANGARS]);
    build_on(&mut w, 0, DEFENSE);
    steps(&mut w, 30);
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.cites[0].slots, w.cites[0].slots);
    assert_eq!((r.cites[0].job_slot, r.cites[0].job_kind, r.cites[0].job_work), (w.cites[0].job_slot, w.cites[0].job_kind, w.cites[0].job_work));
    assert_eq!(r.hash(), w.hash());
    // format 48 : chaque dalle reçoit le bâtiment que sa place lui donnait
    let mut old = game();
    let s = cite(&old);
    set_stage(&mut old.units.cold[s].mods, 8);
    let r = crate::save::restore(&crate::save::write(&old, 48, &[])).expect("format 48 relu");
    assert_eq!(r.cites[0].slots, classic(8));
    assert_eq!(classic(8), vec![HANGARS, HANGARS, DEFENSE, DEFENSE, SAVOIR, SAVOIR, HANGARS, HANGARS]);
}

#[test]
fn the_render_carries_the_building_of_each_slab() {
    let mut w = game();
    let s = cite(&w);
    let mut slots = classic(18);
    slots[0] = VIDE;
    set_slots(&mut w, s, &slots);
    let mut out = Vec::new();
    slots[17] = DOCK;
    set_slots(&mut w, s, &slots);
    assert_eq!(view_words(&w, &mut out), 3, "trois groupes de huit dalles");
    assert_eq!(out[0], w.unit_id(s) as i32);
    for g in 0..3 {
        assert_eq!(out[3 * g + 2] as u32, VIEW_FLAG | g as u32);
        let bits = out[3 * g + 1] as u32;
        for (k, &v) in slots.iter().skip(8 * g).take(8).enumerate() {
            assert_eq!((bits >> (4 * k)) & 15, v as u32, "dalle {}", 8 * g + k);
        }
    }
    assert_eq!(out[7] as u32 >> 4 & 15, DOCK as u32, "quatre bits : les neuf sortes passent");
}

#[test]
fn reactor_silo_and_battery_bring_their_effects() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE; 3]);
    let (core, cap_m, labs) = (core_e(&w, 0), cap(&w, 0, MASSE), recherche::labs(&w, 0));
    assert_eq!(collect_rate(&w, 0, 1000), 1000);
    w.cites[0].slots = vec![REACTEUR, SILO, FLAK];
    assert_eq!(core_e(&w, 0), core + REACTEUR_E, "le réacteur nourrit le cœur");
    assert_eq!(recherche::labs(&w, 0), labs, "sans laboratoire de plus");
    assert_eq!(cap(&w, 0, MASSE), cap_m + SILO_MASSE);
    assert_eq!(collect_rate(&w, 0, 1000), 1000 + 10 * SILO_PCT);
    // la batterie : deux antiaériens, sur sa dalle ; le centre garde les siens
    w.step(&[]);
    let aa = crate::ameliorations::weapons_of(&w, slab_unit(&w, s, 2).unwrap());
    assert_eq!((aa.1, aa.0[0], aa.0[1]), (FLAK_AA, 34, 34), "deux antiaériens");
    assert_eq!(crate::ameliorations::weapons_of(&w, s).1, 2);
}

#[test]
fn some_buildings_need_their_research_and_are_limited() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE; 8]);
    for (kind, tech) in [(FORGE, T_L_AIGUILLES), (ANNEAUX, T_L_ANNEAUX), (DOCK, T_L_AMIRAL)] {
        let m = w.players[0].purse[MASSE as usize];
        assert!(!build(&mut w, 0, s, 0, kind as i32), "sans la recherche, refusé");
        assert_eq!(w.players[0].purse[MASSE as usize], m, "rien payé");
        w.players[0].set_tech(tech);
    }
    // trois forges au plus, une chambre d'anneaux et un dock amiral
    for (kind, max) in [(FORGE, 3), (ANNEAUX, 1), (DOCK, 1)] {
        for _ in 0..max {
            let slot = w.cites[0].slots.iter().position(|&v| v == VIDE).unwrap() as i32;
            assert!(build(&mut w, 0, s, slot, kind as i32));
            finish(&mut w);
        }
        let slot = w.cites[0].slots.iter().position(|&v| v == VIDE).unwrap() as i32;
        assert!(!build(&mut w, 0, s, slot, kind as i32), "{} au plus", max);
    }
    assert_eq!(w.cites[0].slots[..5], [FORGE, FORGE, FORGE, ANNEAUX, DOCK]);
}

#[test]
fn the_flagship_waits_for_the_admiral_dock() {
    let mut w = game();
    w.players[0].set_tech(T_L_AMIRAL);
    w.players[0].purse[MASSE as usize] = 10_000;
    w.players[0].purse[ENERGIE as usize] = 10_000;
    let s = cite(&w);
    set_slots(&mut w, s, &classic(18));
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    assert_eq!(hangars_needed(U_L_AMIRAL), 0, "il ne demande plus de dalles de hangars");
    assert!(queue_locked(&w, dock, U_L_AMIRAL), "six dalles de hangars ne suffisent plus");
    assert!(dock_info(&w, dock).contains("\"dockAmiral\":false"));
    let r = w.building_ref(dock) as i32;
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
    assert!(w.buildings[dock].queue.is_empty());
    w.cites[0].slots[0] = DOCK;
    assert!(!queue_locked(&w, dock, U_L_AMIRAL));
    assert!(dock_info(&w, dock).contains("\"dockAmiral\":true"));
    order(&mut w, 0, crate::orders::O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
    assert_eq!(w.buildings[dock].queue.len(), 1);
}

// ---------- bâtiments-cibles (21 décembre 2026) ----------

fn slab_units_of(w: &World) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&u| w.units.alive[u] && w.units.kind[u] == U_L_DALLE).collect()
}

#[test]
fn a_finished_building_stands_on_its_slab_and_turns_with_the_cite() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[HANGARS, VIDE, SAVOIR]);
    w.step(&[]);
    let v = slab_units_of(&w);
    assert_eq!(v.len(), 2, "un bâtiment-cible par bâtiment fini, aucun sur la dalle vide");
    let u = slab_unit(&w, s, 0).expect("dalle 0");
    assert_eq!(w.units.owner[u], 0);
    assert_eq!(w.units.cold[u].turret, 0);
    assert!(slab_unit(&w, s, 1).is_none());
    // orientation 0 (vers +x) : l'avant du modèle (+z) va vers +x, sa droite (+x) vers −y
    w.units.facing[s] = 0;
    w.step(&[]);
    let (lx, lz) = SLAB_POS[2];
    assert_eq!((w.units.x[slab_unit(&w, s, 2).unwrap()], w.units.y[slab_unit(&w, s, 2).unwrap()]), (w.units.x[s] + lz, w.units.y[s] - lx));
    // un quart de tour : l'avant vers +y
    w.units.facing[s] = 16384;
    w.step(&[]);
    let u2 = slab_unit(&w, s, 2).unwrap();
    assert!((w.units.x[u2] - (w.units.x[s] + lx)).abs() <= 1 && (w.units.y[u2] - (w.units.y[s] + lz)).abs() <= 1);
    // ni ordre, ni déplacement
    let (gx, gy) = (w.units.x[s] + 4096, w.units.y[s]);
    w.units.cold[u2].orders.push(Order::Move { x: gx, y: gy, gx, gy, attack: false, pace: 0, wait: 0 });
    steps(&mut w, 20);
    assert!(w.units.cold[u2].orders.is_empty());
    assert!((w.units.x[u2] - (w.units.x[s] + lx)).abs() <= 1, "il reste sur sa dalle");
}

#[test]
fn a_destroyed_building_empties_its_slab_without_wreck() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[DEFENSE, HANGARS]);
    w.step(&[]);
    let max = crate::ameliorations::unit_shield(&w, s).1;
    w.units.cold[s].shield = max;
    let wrecks = w.wrecks.iter().filter(|r| r.alive).count();
    let u = slab_unit(&w, s, 0).unwrap();
    w.units.hp[u] = 0;
    w.dead_units.push(u as u32);
    w.events.clear();
    steps(&mut w, 2);
    assert_eq!(w.cites[0].slots, vec![VIDE, HANGARS], "la dalle redevient vide, l'autre garde son bâtiment");
    assert!(w.events.chunks(5).any(|e| e[0] == EV_CITE_SLOT_LOST && e[1] == 0 && e[4] == DEFENSE as i32), "le joueur est prévenu");
    assert_eq!(w.wrecks.iter().filter(|r| r.alive).count(), wrecks, "pas d'épave");
    assert_eq!(slab_units_of(&w).len(), 1);
    assert!(w.units.cold[s].shield <= max - DEF_HP, "moins de défense : la bulle baisse");
    // décombres : la dalle ne se rebâtit pas tout de suite, le joueur sait dans combien de temps
    w.events.clear();
    build_on(&mut w, 0, SAVOIR);
    assert!(sites(&w).is_empty(), "pas de chantier sur les décombres");
    let ev = w.events.chunks(5).find(|e| e[0] == EV_DEBRIS && e[1] == 0).expect("le joueur est prévenu du délai");
    assert!(ev[4] > 20 && ev[4] <= 25, "secondes restantes : {}", ev[4]);
    steps(&mut w, crate::buildings::DEBRIS_TICKS);
    // la dalle se rebâtit
    build_on(&mut w, 0, SAVOIR);
    assert_eq!(sites(&w), vec![(0, SAVOIR)]);
    finish(&mut w);
    w.step(&[]);
    assert_eq!(slab_units_of(&w).len(), 2);
}

#[test]
fn a_razed_building_and_a_dead_cite_take_their_targets_away() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[HANGARS, SAVOIR]);
    w.step(&[]);
    batiments::order(&mut w, 0, s, CITE_RAZE, [1, 0, 0, 0]);
    w.step(&[]);
    assert_eq!(slab_units_of(&w).len(), 1);
    let kill = |w: &mut World| {
        let s = cite(w);
        let losses = w.players[0].losses;
        w.units.hp[s] = 0;
        w.dead_units.push(s as u32);
        steps(w, 3);
        w.players[0].losses - losses
    };
    let lost = kill(&mut w);
    assert!(slab_units_of(&w).is_empty(), "la Cité morte emporte ses bâtiments");
    // même mort d'une Cité sans bâtiment : autant de pertes (les bâtiments ne comptent pas)
    let mut bare = game();
    assert_eq!(lost, kill(&mut bare), "les bâtiments ne comptent pas comme perdus");
}

#[test]
fn the_bubble_covers_one_row_of_slabs_per_level() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &classic(36));
    let row = |j: usize| if j < 18 { j / 6 + 1 } else { (j - 18) / 6 + 1 };
    for (level, m) in [(1, 0u8), (2, crate::ameliorations::M_CITE_BULLE1), (3, crate::ameliorations::M_CITE_BULLE2)] {
        w.units.cold[s].mods = (w.units.cold[s].mods & !0xff) | m as u64;
        assert_eq!(bubble_level(&w, s), level);
        assert_eq!(crate::ameliorations::unit_shield(&w, s).0, BUBBLE_R[level as usize - 1]);
        for j in 0..36 {
            assert_eq!(covered(&w, s, j), row(j) <= level as usize, "niveau {level}, dalle {j} (rang {})", row(j));
        }
    }
    // les tourelles de défense renforcent la bulle sans l'élargir
    w.units.cold[s].mods &= !0xff;
    set_slots(&mut w, s, &[VIDE; 8]);
    let (r, hp) = crate::ameliorations::unit_shield(&w, s);
    set_slots(&mut w, s, &[DEFENSE; 8]);
    assert_eq!(crate::ameliorations::unit_shield(&w, s), (r, hp + 8 * DEF_HP));
}

/// Char ennemi posé à `d` cases du bâtiment de la dalle `slot`, à l'opposé de la Cité, qui l'attaque.
fn tank_on(w: &mut World, s: usize, slot: usize, d: i32) -> usize {
    let u = slab_unit(w, s, slot).unwrap();
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let (x, y) = (w.units.x[u], w.units.y[u]);
    let n = crate::fixed::dist(x, y, cx, cy).max(1);
    let (tx, ty) = (x + (x - cx) * d * crate::fixed::TILE / n, y + (y - cy) * d * crate::fixed::TILE / n);
    let t = slot_of(w.spawn_unit(U_LIGHT_TANK, 1, tx, ty));
    let target = w.unit_id(u);
    w.units.cold[t].orders.push(Order::Attack { target });
    t
}

#[test]
fn an_enemy_destroys_a_building_outside_the_bubble_but_not_inside() {
    let mut w = game();
    let s = cite(&w);
    // dalle 6 : deuxième rang, hors de la bulle de niveau 1 ; dalle 0 : premier rang, dessous
    let mut slots = vec![HANGARS; 7];
    slots[0] = SAVOIR;
    set_slots(&mut w, s, &slots);
    w.step(&[]);
    assert!(!covered(&w, s, 6) && covered(&w, s, 0));
    let max = crate::ameliorations::unit_shield(&w, s).1;
    w.units.cold[s].shield = max;
    let inside = slab_unit(&w, s, 0).unwrap();
    // quatre chars sur chacun (un seul ne bat pas la réparation dans le lien)
    let tanks: Vec<usize> = (0..8).map(|i| tank_on(&mut w, s, if i < 4 { 6 } else { 0 }, 6)).collect();
    let mut gone = false;
    for _ in 0..6000 {
        // la bulle tient (elle est rechargée à la main) : seul ce qui est dessous est protégé ; les chars tiennent
        // aussi (la Cité tire sur eux)
        w.units.cold[s].shield = max;
        w.units.cold[s].shield_down = 0;
        for &t in &tanks {
            w.units.hp[t] = w.max_hp(t);
        }
        w.step(&[]);
        if w.cites[0].slots[6] == VIDE {
            gone = true;
            break;
        }
    }
    assert!(gone, "le bâtiment hors de la bulle tombe");
    assert_eq!(w.units.hp[inside], w.max_hp(inside), "celui sous la bulle n'a rien pris");
    assert_eq!(w.cites[0].slots[0], SAVOIR);
}

#[test]
fn saves_keep_the_targets() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[HANGARS, SAVOIR]);
    steps(&mut w, 3);
    let u = slab_unit(&w, s, 1).unwrap();
    w.units.hp[u] = 1000;
    let r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.cites[0].slab_units, w.cites[0].slab_units);
    assert_eq!(r.hash(), w.hash());
    // format 52 (sans bâtiments-cibles) : ils sont posés au premier tick
    let mut fresh = game();
    let s = cite(&fresh);
    set_slots(&mut fresh, s, &[HANGARS, VIDE, SAVOIR]);
    let mut old = crate::save::restore(&crate::save::write(&fresh, 52, &[])).expect("format 52 relu");
    assert!(old.cites[0].slab_units.is_empty());
    old.step(&[]);
    assert_eq!(slab_units_of(&old).len(), 2);
}

/// Plusieurs chantiers de dalle à la fois (22 décembre 2026) : chacun avance, ils se partagent le poste Production, et
/// le nombre permis compte les chantiers.
#[test]
fn several_buildings_rise_at_once() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE; 4]);
    order(&mut w, 0, crate::orders::O_CITE, &[CITE_CURSORS, 0, 0, 1000, 0]);
    build_on(&mut w, 0, DEFENSE);
    build_on(&mut w, 1, SAVOIR);
    build_on(&mut w, 2, HANGARS);
    assert_eq!(sites(&w), vec![(0, DEFENSE), (1, SAVOIR), (2, HANGARS)], "trois chantiers ensemble");
    // une dalle en chantier n'en reçoit pas un second
    build_on(&mut w, 1, REACTEUR);
    assert_eq!(sites(&w).len(), 3);
    steps(&mut w, 40);
    assert!(w.cites[0].jobs.iter().all(|&j| job_parts(j).2 > 0), "tous avancent");
    // le poste Production demande l'énergie de chaque chantier
    assert!(w.cites[0].dem[energie::P_PROD] >= 3 * energie::WORKS_E);
    finish(&mut w);
    assert_eq!(w.cites[0].slots, vec![DEFENSE, SAVOIR, HANGARS, VIDE]);
    // le nombre permis compte les chantiers : un dock amiral en chantier en interdit un second
    w.players[0].set_tech(T_L_AMIRAL);
    set_slots(&mut w, s, &[VIDE; 3]);
    build_on(&mut w, 0, DOCK);
    build_on(&mut w, 1, DOCK);
    assert_eq!(sites(&w), vec![(0, DOCK)]);
}

/// Canon à longue portée (22 décembre 2026) : bâti sur une dalle, son bâtiment-cible tire sur le sol de 12 à 55 cases,
/// pas en deçà, et le poste Armes le paie.
#[test]
fn the_long_range_gun_fires_from_its_slab() {
    let mut w = game();
    let s = cite(&w);
    w.players[0].set_tech(T_L_CANON_LONG);
    set_slots(&mut w, s, &[CANON]);
    steps(&mut w, 2);
    let u = slab_unit(&w, s, 0).expect("le canon est posé sur sa dalle");
    assert!(is_canon(&w, u));
    assert_eq!(crate::ameliorations::weapons_of(&w, u).1, 1);
    // une cible au sol à 40 cases, au-delà des canons de la Cité (30)
    let (x, y) = (w.units.x[u], w.units.y[u]);
    let far = w.spawn_unit(U_LIGHT_TANK, 1, x + 40 * crate::fixed::TILE, y);
    let far = slot_of(far);
    w.fog = false;
    let hp = w.units.hp[far];
    for _ in 0..200 {
        w.units.hp[far] = hp;
        w.step(&[]);
    }
    assert_eq!(w.units.cold[u].wtarget[0], w.unit_id(far), "il la vise");
    assert!(w.cites[0].dem[energie::P_ARMS] >= CANON_E, "le poste Armes le paie");
    // trop près (portée minimale de 12 cases) : il ne la vise pas
    w.units.x[far] = x + 6 * crate::fixed::TILE;
    for _ in 0..40 {
        w.step(&[]);
    }
    assert_ne!(w.units.cold[u].wtarget[0], w.unit_id(far));
}

/// Une sauvegarde du format 56 garde son chantier unique : il devient le premier de la liste.
#[test]
fn an_old_single_site_becomes_the_first_of_the_list() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE]);
    w.cites[0].job_slot = 2;
    w.cites[0].job_kind = SAVOIR;
    w.cites[0].job_work = 17;
    let bytes = crate::save::write(&w, 56, &[]);
    let w2 = crate::save::restore(&bytes).expect("lu");
    assert_eq!(w2.cites[0].jobs, vec![job(1, SAVOIR, 17)]);
    assert_eq!(w2.cites[0].job_slot, 0);
}

#[test]
fn a_mass_burner_rises_without_research() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE]);
    build_on(&mut w, 0, BRULEUR);
    build_on(&mut w, 1, BRULEUR);
    assert_eq!(sites(&w), vec![(0, BRULEUR), (1, BRULEUR)], "sans recherche ni nombre maximal");
    finish(&mut w);
    assert_eq!(w.cites[0].slots, vec![BRULEUR, BRULEUR]);
    assert_eq!(count(&w.cites[0], BRULEUR), 2);
}

#[test]
fn a_mass_synthesizer_needs_its_research() {
    let mut w = game();
    let s = cite(&w);
    set_slots(&mut w, s, &[VIDE, VIDE]);
    build_on(&mut w, 0, SYNTHE);
    assert!(sites(&w).is_empty(), "recherche Synthèse de masse demandée");
    w.players[0].set_tech(T_L_SYNTHESE);
    build_on(&mut w, 0, SYNTHE);
    build_on(&mut w, 1, SYNTHE);
    assert_eq!(sites(&w), vec![(0, SYNTHE), (1, SYNTHE)]);
    finish(&mut w);
    assert_eq!(count(&w.cites[0], SYNTHE), 2);
}
