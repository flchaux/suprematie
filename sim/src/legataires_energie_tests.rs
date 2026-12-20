//! Anciens : énergie de la Cité, curseurs, bouclier, tourelles, réparation, lien, recherche payée en énergie
//! (voir legataires/energie.rs, lien.rs, recherche.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::energie::*;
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

fn cite(w: &World) -> usize {
    lien::cite(w, 0).expect("la Cité du joueur 0")
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn cite_order(w: &mut World, a: i32, args: [i32; 4]) {
    order(w, 0, crate::orders::O_CITE, &[a, args[0], args[1], args[2], args[3]]);
}

#[test]
fn the_budget_follows_the_cursors_and_what_a_post_leaves_goes_to_the_others() {
    // tout demandé : au prorata des curseurs
    assert_eq!(split(40, [100; 4], [250; 4]), [10, 10, 10, 10]);
    assert_eq!(split(100, [100; 4], [700, 200, 50, 50]), [70, 20, 5, 5]);
    // le bouclier plein ne demande rien : sa part va aux autres
    assert_eq!(split(40, [0, 100, 100, 100], [250; 4]), [0, 14, 13, 13]);
    // un poste servi en entier laisse le reste aux autres
    assert_eq!(split(40, [2, 100, 0, 0], [250; 4]), [2, 38, 0, 0]);
    // un curseur à zéro n'a que ce que les autres laissent
    assert_eq!(split(40, [10, 100, 0, 0], [1000, 0, 0, 0]), [10, 30, 0, 0]);
    // jamais plus que le budget ni que la demande
    let g = split(37, [5, 9, 100, 3], [100, 300, 400, 200]);
    assert_eq!(g.iter().sum::<i32>(), 37);
    assert!(g[0] <= 5 && g[1] <= 9 && g[3] <= 3);
    assert_eq!(normalize([1, 1, 1, 1]), [250; 4]);
    assert_eq!(normalize([0, 0, 0, 0]), PRESETS[0]);
    assert_eq!(normalize([3, 0, 0, 0]), [1000, 0, 0, 0]);
    assert_eq!(normalize([1, 1, 1, 0]).iter().map(|&x| x as u32).sum::<u32>(), 1000);
}

#[test]
fn the_cursor_order_sets_the_shares_of_the_cite() {
    let mut w = game();
    cite_order(&mut w, CITE_CURSORS, [700, 200, 50, 50]);
    let c = cite_of(&w, cite(&w)).unwrap();
    assert_eq!(w.cites[c].cursors, [700, 200, 50, 50]);
    cite_order(&mut w, CITE_MODE, [MODE_BURN as i32, 0, 0, 0]);
    assert_eq!(w.cites[c].mode, MODE_BURN);
    // un autre joueur ne règle pas la Cité du joueur 0
    order(&mut w, 1, crate::orders::O_CITE, &[CITE_CURSORS, 0, 0, 1000, 0]);
    assert_eq!(w.cites[c].cursors, [700, 200, 50, 50]);
}

#[test]
fn the_shield_of_the_cite_comes_back_only_with_energy() {
    let mut w = game();
    let s = cite(&w);
    let (_, max) = crate::ameliorations::unit_shield(&w, s);
    w.units.cold[s].shield = 0;
    w.units.cold[s].shield_down = 1;
    // sans énergie : rien ne revient
    w.players[0].purse[ENERGIE as usize] = 0;
    w.players[0].purse[MASSE as usize] = 0;
    let e0 = w.players[0].purse[ENERGIE as usize];
    assert_eq!(e0, 0);
    // le cœur produit, et tout ce qui arrive va au bouclier, au plus le débit
    steps(&mut w, 200);
    let got = w.units.cold[s].shield;
    assert!(got > 0, "le bouclier remonte avec l'énergie du cœur");
    assert!(got <= 10 * DEBIT_BASE * SHIELD_PER_E, "au plus le débit : {got}");
    // le bouclier ne protège qu'au quart de ses points
    assert!(got >= max / 4 || w.units.cold[s].shield_down > 0);
    // tout au bouclier, beaucoup d'énergie : plein en quelques secondes
    cite_order(&mut w, CITE_CURSORS, [1000, 0, 0, 0]);
    w.players[0].purse[ENERGIE as usize] = 5000;
    steps(&mut w, 20 * ((max / (DEBIT_BASE * SHIELD_PER_E)) as u32 + 2));
    assert_eq!(w.units.cold[s].shield, max);
    assert_eq!(w.units.cold[s].shield_down, 0);
}

#[test]
fn a_cite_without_energy_fires_more_slowly() {
    let mut w = game();
    let s = cite(&w);
    let c = cite_of(&w, s).unwrap();
    // une cible au sol pour les canons
    let foe = w.spawn_unit(U_LIGHT_TANK, 1, w.units.x[s] + 10 * TILE, w.units.y[s]);
    assert!(w.unit(foe).is_some());
    // tout au bouclier, vide : il prend toute l'énergie du cœur
    w.players[0].purse[ENERGIE as usize] = 0;
    w.units.cold[s].shield = 0;
    cite_order(&mut w, CITE_CURSORS, [1000, 0, 0, 0]);
    steps(&mut w, 60);
    assert!(w.cites[c].dem[P_ARMS] > 0, "les tourelles demandent de l'énergie : {:?}", w.cites[c].dem);
    assert!(w.cites[c].fire_cut > 0, "sans énergie, les armes ralentissent");
    // avec de l'énergie et tout aux armes : pleine cadence
    w.players[0].purse[ENERGIE as usize] = 5000;
    cite_order(&mut w, CITE_CURSORS, [0, 1000, 0, 0]);
    steps(&mut w, 40);
    assert_eq!(w.cites[c].fire_cut, 0);
}

#[test]
fn the_turrets_grow_with_the_defence_dalles() {
    let mut w = game();
    let s = cite(&w);
    assert_eq!(turrets(&w, s), (1, 1));
    assert_eq!(crate::ameliorations::weapons_of(&w, s).1, 2);
    // quatre dalles : deux de défense (dalles 3 et 4)
    set_stage(&mut w.units.cold[s].mods, 4);
    assert_eq!(turrets(&w, s), (2, 2));
    assert_eq!(crate::ameliorations::weapons_of(&w, s).1, 4);
}

#[test]
fn the_cite_repairs_itself_with_the_production_post() {
    let mut w = game();
    let s = cite(&w);
    let max = w.max_hp(s);
    w.units.hp[s] = max - 2000;
    // rien à la production : la réparation n'a que ce que les autres postes laissent
    w.players[0].purse[ENERGIE as usize] = 5000;
    cite_order(&mut w, CITE_CURSORS, [0, 0, 1000, 0]);
    steps(&mut w, 200);
    let healed = w.units.hp[s] - (max - 2000);
    assert!(healed >= 9 * REPAIR_MAX_E * REPAIR_HP, "dix secondes de réparation : {healed}");
    // sans énergie : rien
    w.units.hp[s] = max - 2000;
    w.players[0].purse[ENERGIE as usize] = 0;
    let c = cite_of(&w, s).unwrap();
    w.cites[c].mode = 0;
    steps(&mut w, 19);
    let before = w.units.hp[s];
    // le cœur rapporte un peu chaque seconde : on le prend juste après
    w.players[0].purse[ENERGIE as usize] = 0;
    steps(&mut w, 1);
    assert!(w.units.hp[s] <= before + REPAIR_HP * DEBIT_BASE);
}

#[test]
fn burning_mass_turns_it_into_energy() {
    // deux parties identiques, l'une brûle sa masse (les collecteurs remplissent le compte : on compte la masse
    // consommée)
    let run = |burn: bool| {
        let mut w = game();
        w.players[0].purse[MASSE as usize] = 500;
        w.players[0].purse[ENERGIE as usize] = 0;
        if burn {
            cite_order(&mut w, CITE_MODE, [MODE_BURN as i32, 0, 0, 0]);
        } else {
            w.step(&[]);
        }
        steps(&mut w, 200);
        (w.players[0].consumed[MASSE as usize] as i32, w.players[0].purse[ENERGIE as usize] + w.players[0].consumed[ENERGIE as usize] as i32)
    };
    let (m0, e0) = run(false);
    let (m1, e1) = run(true);
    assert!(m1 >= m0 + 9 * BURN_M, "la masse brûle : {m0} puis {m1}");
    assert!(e1 >= e0 + 9 * BURN_M * BURN_E, "et devient de l'énergie : {e0} puis {e1}");
}

#[test]
fn the_link_recharges_and_repairs_the_units_near_the_cite_only() {
    let mut w = game();
    w.players[0].set_tech(T_L_POINTES);
    let s = cite(&w);
    let (cx, cy) = (w.units.x[s], w.units.y[s]);
    let near = w.spawn_unit(U_L_POINTE, 0, cx + 5 * TILE, cy);
    let far = w.spawn_unit(U_L_POINTE, 0, cx + (lien::RANGE_BASE + 20) * TILE, cy);
    let near = w.unit(near).unwrap();
    let far = w.unit(far).unwrap();
    assert!(lien::inside(&w, near));
    assert!(!lien::inside(&w, far));
    for k in [near, far] {
        w.units.cold[k].shield = 0;
        w.units.hp[k] = w.max_hp(k) / 2;
    }
    steps(&mut w, 200);
    assert!(w.units.cold[near].shield > 0, "dans le lien, le bouclier se recharge");
    assert!(w.units.hp[near] > w.max_hp(near) / 2, "dans le lien, la Pointe se répare");
    assert_eq!(w.units.cold[far].shield, 0, "hors du lien, rien");
    assert_eq!(w.units.hp[far], w.max_hp(far) / 2);
}

#[test]
fn the_research_of_the_ancients_is_paid_in_energy() {
    let mut w = game();
    // pas les recherches d'une autre race
    order(&mut w, 0, crate::orders::O_RESEARCH, &[1]);
    assert_eq!(w.players[0].research, 0);
    order(&mut w, 0, crate::orders::O_RESEARCH, &[T_L_COLLECTE as i32]);
    assert_eq!(w.players[0].research, T_L_COLLECTE);
    // ni le bot industriel les recherches des Anciens
    order(&mut w, 1, crate::orders::O_RESEARCH, &[T_L_COLLECTE as i32]);
    assert_eq!(w.players[1].research, 0);
    // sans énergie, elle n'avance pas
    w.players[0].purse[ENERGIE as usize] = 0;
    let p0 = w.players[0].tech_progress[T_L_COLLECTE as usize];
    w.players[0].purse[ENERGIE as usize] = 0;
    cite_order(&mut w, CITE_CURSORS, [0, 0, 0, 1000]);
    // tout à la recherche, beaucoup d'énergie : LAB_E par seconde avec un laboratoire
    w.players[0].purse[ENERGIE as usize] = 5000;
    let need = TECHS[T_L_COLLECTE as usize].count as i32 - p0 as i32;
    steps(&mut w, 20 * (need / recherche::LAB_E + 3) as u32);
    assert!(w.players[0].has_tech(T_L_COLLECTE));
    assert_eq!(w.players[0].research, 0);
    // l'avance des artefacts paie d'un coup
    order(&mut w, 0, crate::orders::O_RESEARCH, &[T_L_POINTES as i32]);
    recherche::grant(&mut w, 0, 1000);
    assert!(w.players[0].has_tech(T_L_POINTES));
    assert_eq!(recherche::bank(&w, 0), 1000 - TECHS[T_L_POINTES as usize].count as i32);
}

#[test]
fn the_cite_grows_in_six_rings_of_six_dalles() {
    use crate::legataires::croissance::*;
    assert_eq!(quarters(0), (0, 0, 0));
    assert_eq!(quarters(4), (2, 2, 0));
    assert_eq!(quarters(6), (2, 2, 2));
    assert_eq!(quarters(7), (3, 2, 2));
    assert_eq!(quarters(16), (6, 6, 4));
    assert_eq!(quarters(18), (6, 6, 6));
    assert_eq!(quarters(20), (8, 6, 6));
    assert_eq!(quarters(STAGES), (12, 12, 12));
    for n in 0..=STAGES {
        let mut m = 0u64;
        set_stage(&mut m, n);
        assert_eq!(stage_of(m), n);
    }
    // la chaîne : chaque stade demande le précédent
    for n in 2..=STAGES {
        assert_eq!(crate::ameliorations::MODS[mod_of(n) as usize].base, mod_of(n - 1));
    }
    let mut w = game();
    let s = cite(&w);
    set_stage(&mut w.units.cold[s].mods, 6);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    // le deuxième cercle demande Plans de la Cité II
    assert!(!next(&mut w, s));
    w.players[0].set_tech(T_L_PLANS2);
    assert!(next(&mut w, s));
    assert_eq!(w.units.cold[s].mod_job, mod_of(7));
    // trois cercles faits : les branches intermédiaires demandent Plans de la Cité IV
    set_stage(&mut w.units.cold[s].mods, 18);
    w.units.cold[s].mod_job = 0;
    assert_eq!(turrets(&w, s), (4, 4), "six dalles de défense : quatre canons et quatre antiaériens");
    assert_eq!(recherche::labs(&w, 0), 7);
    w.players[0].set_tech(T_L_PLANS3);
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 2000;
    assert!(!next(&mut w, s), "pas de quatrième rang sans les branches intermédiaires");
    w.players[0].set_tech(T_L_PLANS4);
    assert!(next(&mut w, s));
    assert_eq!(w.units.cold[s].mod_job, mod_of(19));
    // dernier stade : douze dalles de défense, sept canons et sept antiaériens, treize laboratoires
    set_stage(&mut w.units.cold[s].mods, STAGES);
    assert_eq!(turrets(&w, s), (7, 7));
    assert_eq!(recherche::labs(&w, 0), 13);
}

#[test]
fn the_growth_loop_starts_each_dalle_when_it_can() {
    let mut w = game();
    let s = cite(&w);
    cite_order(&mut w, CITE_CURSORS, [0, 0, 1000, 0]);
    // trop pauvre : rien ne se lance, mais la boucle attend
    w.players[0].purse[MASSE as usize] = 10;
    cite_order(&mut w, CITE_GROW, [1, 0, 0, 0]);
    assert_eq!(w.units.cold[s].mod_job, 0);
    assert!(w.cites[cite_of(&w, s).unwrap()].grow);
    // assez riche : les dalles se suivent sans autre ordre
    for _ in 0..1500 {
        w.players[0].purse[MASSE as usize] = 1000;
        w.players[0].purse[ENERGIE as usize] = 2000;
        w.step(&[]);
    }
    let n = stage_of(w.units.cold[s].mods);
    assert!(n >= 2, "deux dalles (30 et 35 s) en 75 s : {n}");
    // arrêtée : la dalle en cours finit, aucune autre ne commence
    cite_order(&mut w, CITE_GROW, [0, 0, 0, 0]);
    for _ in 0..3000 {
        w.players[0].purse[MASSE as usize] = 1000;
        w.players[0].purse[ENERGIE as usize] = 2000;
        w.step(&[]);
    }
    let m = stage_of(w.units.cold[s].mods);
    assert!(m <= n + 1);
    assert_eq!(w.units.cold[s].mod_job, 0);
}

#[test]
fn eight_artefacts_are_hidden_far_from_the_cite_and_only_its_player_sees_them() {
    use crate::legataires::artefacts::*;
    let mut w = game();
    steps(&mut w, 21);
    let s = cite(&w);
    let k = cite_of(&w, s).unwrap();
    let arts = w.cites[k].arts.clone();
    assert_eq!(arts.len(), ARTEFACTS);
    let (cx, cy) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    for (i, a) in arts.iter().enumerate() {
        assert!((a.x - cx).pow(2) + (a.y - cy).pow(2) >= FAR_FROM_START.pow(2), "loin de la Cité");
        assert!(!w.map.is_water(a.x, a.y), "sur la terre ferme");
        for b in &arts[..i] {
            assert!((a.x - b.x).pow(2) + (a.y - b.y).pow(2) >= GAP.pow(2), "loin les uns des autres");
        }
        assert_eq!(a.state, ST_HIDDEN);
    }
    // personne ne les voit tant qu'ils ne sont pas repérés ; l'autre joueur jamais
    assert!(words(&w, 0).is_empty());
    assert!(words(&w, 1).is_empty());
}

#[test]
fn the_research_shuttle_finds_and_digs_an_artefact() {
    use crate::legataires::artefacts::*;
    let mut w = game();
    steps(&mut w, 21);
    let s = cite(&w);
    let k = cite_of(&w, s).unwrap();
    let a = w.cites[k].arts[0].clone();
    // la recherche en cours reçoit l'avance de l'artefact
    order(&mut w, 0, crate::orders::O_RESEARCH, &[T_L_COLLECTE as i32]);
    // une navette posée à six cases : elle le repère, sans le fouiller
    let (ax, ay) = (a.x * TILE + TILE / 2, a.y * TILE + TILE / 2);
    let id = w.spawn_unit(U_L_NAVETTE, 0, ax + 6 * TILE, ay);
    let nav = w.unit(id).unwrap();
    steps(&mut w, 40);
    assert_eq!(w.cites[k].arts[0].state, ST_SEEN);
    assert_eq!(words(&w, 0)[..3], [a.x, a.y, ST_SEEN as i32]);
    assert!(words(&w, 1).is_empty(), "l'autre joueur ne le voit pas");
    steps(&mut w, DIG_TICKS as u32 + 40);
    assert_eq!(w.cites[k].arts[0].state, ST_SEEN, "trop loin pour fouiller");
    // au-dessus : vingt secondes de fouille
    w.units.x[nav] = ax;
    w.units.y[nav] = ay;
    let core0 = core_e(&w, 0);
    steps(&mut w, DIG_TICKS as u32 + 40);
    assert_eq!(w.cites[k].arts[0].state, ST_FOUND);
    assert_eq!(w.cites[k].relics, 1);
    assert!(w.players[0].has_tech(T_L_COLLECTE), "l'avance paie la recherche en cours");
    assert!(core_e(&w, 0) > core0, "le cœur produit plus");
}
