//! Anciens : artefacts posés sur la carte, étude par la navette de recherche, exploration automatique (voir
//! legataires/artefacts.rs).

use crate::data::*;
use crate::fixed::TILE;
use crate::legataires::artefacts::*;
use crate::legataires::*;
use crate::orders::{O_L_AUTO, O_L_STUDY, O_MOVE, O_RESEARCH};
use crate::world::*;

fn order(w: &mut World, p: u8, code: i32, args: &[i32]) {
    let mut o = vec![0, code, p as i32];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 la race `other`.
fn game_with(other: u8) -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, other as i32]);
    w.place_start_buildings();
    w
}

fn game() -> World {
    game_with(RACE_INDUS)
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn cite_k(w: &World, p: u8) -> usize {
    cite_of(w, lien::cite(w, p).expect("la Cité")).unwrap()
}

/// Bâtiments d'artefacts de la carte, par indice croissant.
fn artefacts(w: &World) -> Vec<usize> {
    (0..w.buildings.len()).filter(|&b| w.buildings[b].alive && is_artefact(w.buildings[b].kind)).collect()
}

/// Une navette du joueur `p` posée à `d` cases du bord est de l'artefact `b` ; son id.
fn shuttle_near(w: &mut World, p: u8, b: usize, d: i32) -> i32 {
    let (x, y) = w.buildings[b].center();
    let (bw, _) = w.buildings[b].size();
    w.spawn_unit(U_L_NAVETTE, p, x + (bw / 2 + d) * TILE, y) as i32
}

#[test]
fn the_map_gets_distinct_artefacts_far_from_the_starts_only_with_the_anciens() {
    let mut w = game();
    steps(&mut w, 21);
    let list = artefacts(&w);
    assert_eq!(list.len(), PER_GAME, "tous les artefacts sur une grande carte");
    let mut kinds: Vec<u16> = list.iter().map(|&b| w.buildings[b].kind).collect();
    kinds.sort_unstable();
    kinds.dedup();
    assert_eq!(kinds.len(), PER_GAME, "des types différents");
    let starts = w.map.starts.clone();
    for &b in &list {
        assert_eq!(w.buildings[b].owner, w.nature.owner, "à la faune");
        let (x, y) = w.buildings[b].center();
        let (x, y) = (x / TILE, y / TILE);
        for &(sx, sy) in &starts {
            assert!((x - sx).pow(2) + (y - sy).pow(2) >= FAR_FROM_START.pow(2), "loin des départs");
        }
    }
    // chaque joueur des Anciens a son état de chaque artefact
    let k = cite_k(&w, 0);
    assert_eq!(w.cites[k].arts.len(), PER_GAME);
    assert!(w.cites[k].arts.iter().all(|a| a.state != ST_FOUND));
    // une partie sans les Anciens n'en a aucun
    let mut other = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 0, 0]);
    other.place_start_buildings();
    steps(&mut other, 41);
    assert!(artefacts(&other).is_empty());
}

#[test]
fn the_map_has_only_five_artefacts() {
    let mut w = game();
    steps(&mut w, 21);
    assert_eq!(artefacts(&w).len(), 5, "cinq artefacts par partie (dix avant le 21 décembre 2026)");
    let k = cite_k(&w, 0);
    assert_eq!(w.cites[k].arts.len(), 5);
}

#[test]
fn studying_an_artefact_takes_eighty_seconds() {
    let mut w = game();
    steps(&mut w, 21);
    let b = artefacts(&w)[0];
    let rf = w.building_ref(b);
    let k = cite_k(&w, 0);
    let j = w.cites[k].arts.iter().position(|a| a.b == rf).unwrap();
    // une navette déjà au bord de l'artefact : l'étude commence tout de suite
    let id = shuttle_near(&mut w, 0, b, 1);
    order(&mut w, 0, O_L_STUDY, &[0, rf as i32, 1, id]);
    // 75 s plus tard (près de quatre fois l'ancienne durée de 20 s) : toujours à l'étude
    steps(&mut w, 75 * 20);
    assert_ne!(w.cites[k].arts[j].state, ST_FOUND, "pas encore étudié au bout de 75 s");
    assert!(w.cites[k].arts[j].dig > 0, "l'étude avance");
    assert_eq!(w.cites[k].relics, 0);
    // 80 s : étudié
    steps(&mut w, 10 * 20);
    assert_eq!(w.cites[k].arts[j].state, ST_FOUND, "étudié en 80 s");
    assert_eq!(w.cites[k].relics, 1);
}

#[test]
fn an_artefact_blocks_the_ground_and_nothing_harms_it() {
    let mut w = game();
    steps(&mut w, 21);
    let b = artefacts(&w)[0];
    let (x, y) = (w.buildings[b].x, w.buildings[b].y);
    assert!(!w.map.passable(x + 1, y + 1, crate::units::pass_mask(Layer::Land)), "il bloque le passage au sol");
    assert!(crate::buildings::untouchable(w.buildings[b].kind));
    // un char ennemi qui l'attaque ne lui fait rien
    let (cx, cy) = w.buildings[b].center();
    let (bw, _) = w.buildings[b].size();
    let tank = w.spawn_unit(U_LIGHT_TANK, 1, cx + (bw / 2 + 2) * TILE, cy) as i32;
    let rf = w.building_ref(b) as i32;
    order(&mut w, 1, crate::orders::O_ATTACK, &[0, rf, 1, tank]);
    let hp = w.buildings[b].hp;
    steps(&mut w, 200);
    assert_eq!(w.buildings[b].hp, hp);
}

#[test]
fn a_shuttle_studies_an_artefact_on_order_and_the_research_gets_its_advance() {
    let mut w = game();
    // un laboratoire : sans lui, l'avance attend
    let c = w.unit(w.players[0].commander).unwrap();
    crate::legataires::batiments::set_slots(&mut w, c, &[crate::legataires::batiments::SAVOIR]);
    steps(&mut w, 21);
    order(&mut w, 0, O_RESEARCH, &[T_L_COLLECTE as i32]);
    let b = artefacts(&w)[0];
    let rf = w.building_ref(b);
    let k = cite_k(&w, 0);
    let j = w.cites[k].arts.iter().position(|a| a.b == rf).unwrap();
    let id = shuttle_near(&mut w, 0, b, 15);
    let nav = slot_of(id as u32);
    let core0 = core_ce(&w, 0);
    order(&mut w, 0, O_L_STUDY, &[0, rf as i32, 1, id]);
    assert!(matches!(w.units.cold[nav].orders.first(), Some(&Order::Study { .. })));
    // elle s'approche, puis étudie en projetant son faisceau
    let mut working = false;
    for _ in 0..(STUDY_TICKS as u32 + 400) {
        w.step(&[]);
        working |= w.units.cold[nav].flags & UF_WORKING != 0;
        if w.cites[k].arts[j].state == ST_FOUND {
            break;
        }
    }
    assert!(working, "faisceau pendant l'étude");
    assert_eq!(w.cites[k].arts[j].state, ST_FOUND);
    assert_eq!(w.cites[k].relics, 1);
    assert!(w.players[0].has_tech(T_L_COLLECTE), "l'avance paie la recherche en cours");
    steps(&mut w, 21);
    assert!(core_ce(&w, 0) > core0, "le cœur produit plus");
    assert!(w.units.cold[nav].orders.is_empty(), "l'ordre est fini");
    // un artefact déjà étudié ne s'étudie plus
    order(&mut w, 0, O_L_STUDY, &[0, rf as i32, 1, id]);
    assert!(w.units.cold[nav].orders.is_empty());
    // le joueur des Industriels ne voit rien de l'étude
    assert!(words(&w, 1).is_empty());
}

#[test]
fn two_anciens_players_study_the_same_artefact() {
    let mut w = game_with(RACE_LEGAT);
    steps(&mut w, 21);
    let b = artefacts(&w)[0];
    let rf = w.building_ref(b);
    let a0 = shuttle_near(&mut w, 0, b, 2);
    let a1 = shuttle_near(&mut w, 1, b, 2);
    order(&mut w, 0, O_L_STUDY, &[0, rf as i32, 1, a0]);
    order(&mut w, 1, O_L_STUDY, &[0, rf as i32, 1, a1]);
    steps(&mut w, STUDY_TICKS as u32 + 200);
    for p in 0..2 {
        let k = cite_k(&w, p);
        let a = w.cites[k].arts.iter().find(|a| a.b == rf).unwrap();
        assert_eq!(a.state, ST_FOUND, "joueur {p}");
        assert_eq!(w.cites[k].relics, 1);
    }
}

#[test]
fn an_interrupted_study_is_lost() {
    let mut w = game();
    steps(&mut w, 21);
    let b = artefacts(&w)[0];
    let rf = w.building_ref(b);
    let k = cite_k(&w, 0);
    let j = w.cites[k].arts.iter().position(|a| a.b == rf).unwrap();
    let id = shuttle_near(&mut w, 0, b, 1);
    order(&mut w, 0, O_L_STUDY, &[0, rf as i32, 1, id]);
    steps(&mut w, STUDY_TICKS as u32 / 2);
    assert!(w.cites[k].arts[j].dig > 0);
    let nav = slot_of(id as u32);
    let (x, y) = (w.units.x[nav] + 20 * TILE, w.units.y[nav]);
    order(&mut w, 0, O_MOVE, &[0, x, y, 1, id, x, y]);
    steps(&mut w, 40);
    assert_eq!(w.cites[k].arts[j].dig, 0, "étude perdue");
    assert_ne!(w.cites[k].arts[j].state, ST_FOUND);
}

#[test]
fn the_automatic_shuttle_needs_its_research_studies_the_nearest_artefact_and_falls_back_when_hit() {
    let mut w = game();
    steps(&mut w, 21);
    let b = artefacts(&w)[0];
    let rf = w.building_ref(b);
    let id = shuttle_near(&mut w, 0, b, 6);
    let nav = slot_of(id as u32);
    // sans la recherche : rien
    order(&mut w, 0, O_L_AUTO, &[1, 1, id]);
    assert_eq!(w.units.cold[nav].auto, AUTO_OFF);
    w.players[0].set_tech(T_L_EXPLORATION);
    order(&mut w, 0, O_L_AUTO, &[1, 1, id]);
    assert_eq!(w.units.cold[nav].auto, AUTO_ON);
    steps(&mut w, 21);
    assert!(matches!(w.units.cold[nav].orders.first(), Some(&Order::Study { target }) if target == rf), "l'artefact le plus proche");
    // touchée : elle rentre à la Cité
    let tick = w.tick;
    w.units.cold[nav].hit_tick = tick;
    steps(&mut w, 21);
    assert_eq!(w.units.cold[nav].auto, AUTO_BACK);
    assert!(matches!(w.units.cold[nav].orders.first(), Some(Order::Move { .. })));
    // au calme et réparée, elle repart
    steps(&mut w, CALM + 21);
    assert_eq!(w.units.cold[nav].auto, AUTO_ON);
    // un ordre du joueur arrête l'exploration automatique
    let (x, y) = (w.units.x[nav], w.units.y[nav]);
    order(&mut w, 0, O_MOVE, &[0, x, y, 1, id, x, y]);
    assert_eq!(w.units.cold[nav].auto, AUTO_OFF);
}

#[test]
fn an_older_save_forgets_the_private_artefacts_and_keeps_its_studied_count() {
    let mut w = game();
    steps(&mut w, 21);
    let k = cite_k(&w, 0);
    w.cites[k].relics = 2;
    let mut old = crate::save::restore(&crate::save::write(&w, 51, &[])).expect("format 51 relu");
    assert!(!old.cites[k].placed && old.cites[k].arts.is_empty(), "artefacts propres au joueur oubliés");
    steps(&mut old, 21);
    assert_eq!(old.cites[k].arts.len(), PER_GAME);
    assert_eq!(old.cites[k].arts.iter().filter(|a| a.state == ST_FOUND).count(), 2, "les deux étudiés comptent");
    assert_eq!(artefacts(&old).len(), PER_GAME, "ceux de la carte restent, sans double");
}

#[test]
fn six_saga_artefacts_one_per_film_join_the_draw() {
    // un artefact par film des deux premières trilogies de la saga spatiale (21 décembre 2026)
    let keys = ["art_bolide", "art_canonniere", "art_araignee", "art_chenillard", "art_croix", "art_barge"];
    for key in keys {
        let k = (0..BUILDINGS.len()).find(|&k| BUILDINGS[k].key == key).unwrap_or_else(|| panic!("{key} manque")) as u16;
        assert!(is_artefact(k), "{key} est un artefact");
        assert!(crate::buildings::untouchable(k), "{key} est indestructible");
    }
    assert_eq!((B_ART_FIRST..=B_ART_LAST).count(), 17, "dix-sept types tirés au sort");
    // les nouveaux types sortent bien au tirage, d'une graine à l'autre
    let mut seen = std::collections::BTreeSet::new();
    for seed in 0..12 {
        let mut w = World::new(&[4242 + seed, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, RACE_INDUS as i32]);
        w.place_start_buildings();
        steps(&mut w, 21);
        seen.extend(artefacts(&w).iter().map(|&b| w.buildings[b].kind));
    }
    assert!(seen.iter().any(|&k| k > B_ART_FIRST + 10), "un des nouveaux types posé sur au moins une carte");
}
