//! Tests : mise en pause des bâtiments de production (ordre `O_SET_PAUSE`, voir buildings::paused).

use crate::buildings::{accepts, complete_building, crafter_power, insert_item, paused, place_building, twins_of};
use crate::data::*;
use crate::fixed::TILE;
use crate::orders::O_SET_PAUSE;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 1, 100, 100]);
    w.players[0].researched[0] = u64::MAX;
    w.infinite_grid = true;
    for y in 80..130 {
        for x in 80..130 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.spots.retain(|s| !(s.x >= 78 && s.x <= 130 && s.y >= 78 && s.y <= 130));
    w
}

fn put(w: &mut World, owner: u8, kind: u16, x: i32, y: i32) -> usize {
    let b = place_building(w, owner, kind, x, y, 0).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

fn gear() -> i32 {
    RECIPES.iter().position(|r| r.key == "gear").unwrap() as i32
}

/// Assembleur d'engrenages rempli de plaques, en pleine fabrication.
fn busy_assembler(w: &mut World, x: i32) -> usize {
    let a = put(w, 0, B_ASSEMBLER1, x, 100);
    let id = w.building_ref(a) as i32;
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, gear()]);
    while accepts(w, a, IRON_PLATE) {
        insert_item(w, a, IRON_PLATE);
    }
    for _ in 0..5 {
        w.step(&[]);
    }
    assert!(w.buildings[a].working && w.buildings[a].progress > 0, "l'assembleur travaille");
    a
}

fn pause(w: &mut World, on: bool, bs: &[usize]) {
    let mut cmd = vec![(bs.len() + 4) as i32, O_SET_PAUSE, 0, on as i32, bs.len() as i32];
    cmd.extend(bs.iter().map(|&b| w.building_ref(b) as i32));
    w.step(&cmd);
}

fn demand(w: &World, b: usize) -> i32 {
    w.nets[w.buildings[b].net as usize].demand
}

/// En pause : plus d'énergie, plus d'entrées, plus de production ; le cycle en cours et le contenu
/// restent ; la reprise finit le cycle.
#[test]
fn paused_crafter_keeps_its_cycle_and_resumes() {
    let mut w = world();
    let a = busy_assembler(&mut w, 100);
    let on = demand(&w, a);
    pause(&mut w, true, &[a]);
    assert!(paused(&w.buildings[a]));
    w.step(&[]);
    let (progress, inv, out) = (w.buildings[a].progress, w.buildings[a].inv, w.buildings[a].out);
    assert_eq!(demand(&w, a), on - crafter_power(&w.buildings[a]), "plus de consommation électrique");
    for _ in 0..600 {
        w.step(&[]);
    }
    let bb = &w.buildings[a];
    assert_eq!((bb.progress, bb.inv, bb.out), (progress, inv, out), "rien ne bouge en pause");
    assert!(bb.working, "le cycle en cours est gardé");
    // il ne prend plus d'entrées : il lui manque des plaques, et pourtant il les refuse
    w.buildings[a].inv[0] = 0;
    assert!(!accepts(&w, a, IRON_PLATE), "refuse les ingrédients");
    // reprise : le cycle reprend là où il en était
    pause(&mut w, false, &[a]);
    assert!(!paused(&w.buildings[a]));
    assert!(accepts(&w, a, IRON_PLATE));
    for _ in 0..600 {
        w.step(&[]);
        if w.buildings[a].out > out {
            break;
        }
    }
    assert!(w.buildings[a].out > out, "la fabrication s'est terminée après la reprise");
}

/// L'ordre vaut pour toute une sélection, et seulement pour nos bâtiments de production.
#[test]
fn pause_order_applies_to_a_selection() {
    let mut w = world();
    let a = busy_assembler(&mut w, 100);
    let b = busy_assembler(&mut w, 104);
    let f = put(&mut w, 0, B_LAND_FACTORY, 110, 100);
    let pylon = put(&mut w, 0, B_PYLON, 120, 100);
    let foreign = put(&mut w, 1, B_ASSEMBLER1, 100, 110);
    pause(&mut w, true, &[a, b, f, pylon]);
    assert!(paused(&w.buildings[a]) && paused(&w.buildings[b]) && paused(&w.buildings[f]));
    assert!(w.buildings[pylon].enabled, "un relais ne se met pas en pause");
    // le bâtiment d'un autre joueur n'est pas touché
    let r = w.building_ref(foreign) as i32;
    w.step(&[6, O_SET_PAUSE, 0, 1, 1, r]);
    assert!(!paused(&w.buildings[foreign]));
    // reprendre deux fois ne fait rien de plus
    pause(&mut w, false, &[a, b, f]);
    pause(&mut w, false, &[a, b, f]);
    assert!(!paused(&w.buildings[a]) && !paused(&w.buildings[b]) && !paused(&w.buildings[f]));
}

/// Une usine d'unités en pause garde l'unité en cours ; ses drones ne vont plus chercher de composants.
#[test]
fn paused_factory_holds_its_unit() {
    let mut w = world();
    let f = put(&mut w, 0, B_LAND_FACTORY, 100, 100);
    let kind = U_LIGHT_TANK;
    for &(it, n) in udef(kind).cost {
        crate::buildings::factory_put(&mut w.buildings[f], it, n * 2);
    }
    let r = w.building_ref(f) as i32;
    w.step(&[5, crate::orders::O_FACTORY_QUEUE, 0, r, kind as i32, 1]);
    for _ in 0..5 {
        w.step(&[]);
    }
    assert!(w.buildings[f].working, "l'usine fabrique");
    let units = w.players[0].unit_count;
    pause(&mut w, true, &[f]);
    let progress = w.buildings[f].progress;
    let stash = w.buildings[f].stash.clone();
    for _ in 0..(crate::data::factory_ticks(kind) + 200) {
        w.step(&[]);
    }
    assert_eq!(w.buildings[f].progress, progress);
    assert_eq!(w.buildings[f].stash, stash);
    assert_eq!(w.players[0].unit_count, units, "aucune unité ne sort");
    assert!(w.carriers.iter().all(|c| !c.alive || c.a != r as u32), "aucun drone de l'usine en vol");
    pause(&mut w, false, &[f]);
    for _ in 0..(crate::data::factory_ticks(kind) + 200) {
        w.step(&[]);
    }
    assert_eq!(w.players[0].unit_count, units + 1, "l'unité sort après la reprise");
}

/// Un extracteur en pause ne sort plus de minerai.
#[test]
fn paused_extractor_stops() {
    let mut w = world();
    for dy in 0..2 {
        for dx in 0..2 {
            let i = w.map.idx(100 + dx, 100 + dy);
            w.map.deposit[i] = IRON_ORE;
        }
    }
    w.map.spots.push(crate::map::Spot { kind: IRON_ORE, x: 100, y: 100, purity: 0 });
    let e = put(&mut w, 0, B_EXTRACTOR, 100, 100);
    for _ in 0..50 {
        w.step(&[]);
    }
    pause(&mut w, true, &[e]);
    let (progress, out) = (w.buildings[e].progress, w.buildings[e].out);
    for _ in 0..1200 {
        w.step(&[]);
    }
    assert_eq!((w.buildings[e].progress, w.buildings[e].out), (progress, out));
    pause(&mut w, false, &[e]);
    for _ in 0..1200 {
        w.step(&[]);
    }
    assert!(w.buildings[e].out > out || w.buildings[e].progress != progress, "il reprend");
}

/// Une machine en pause ne partage plus avec ses jumelles.
#[test]
fn paused_machine_has_no_twins() {
    let mut w = world();
    let a = busy_assembler(&mut w, 100);
    let b = busy_assembler(&mut w, 102);
    assert_eq!(twins_of(&w, a), vec![b]);
    pause(&mut w, true, &[b]);
    assert!(twins_of(&w, a).is_empty() && twins_of(&w, b).is_empty());
    pause(&mut w, false, &[b]);
    assert_eq!(twins_of(&w, a), vec![b]);
}

/// La pause est dans la sauvegarde et dans le hash ; la partie restaurée reprend de la même façon.
#[test]
fn pause_survives_save_and_restore() {
    let mut w = world();
    let a = busy_assembler(&mut w, 100);
    pause(&mut w, true, &[a]);
    let h = w.hash();
    let mut back = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    assert!(paused(&back.buildings[a]));
    assert_eq!(back.buildings[a].progress, w.buildings[a].progress);
    assert_eq!(back.hash(), h);
    pause(&mut w, false, &[a]);
    pause(&mut back, false, &[a]);
    for _ in 0..400 {
        w.step(&[]);
        back.step(&[]);
    }
    assert_eq!(back.hash(), w.hash());
    // l'état de pause compte dans le hash
    let h = w.hash();
    w.buildings[a].enabled = false;
    assert_ne!(w.hash(), h);
    let _ = TILE;
}

// ---------- Cité des Anciens, atelier embarqué de l'Arche, nid greffé de la Souche ----------

fn order(w: &mut World, code: i32, args: &[i32]) {
    let mut o = vec![0, code, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

fn count(w: &World, kind: u16) -> usize {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && w.units.kind[s] == kind).count()
}

/// Cité en pause : l'unité en cours garde son avancement et ce qui en est payé, la file attend, et les hangars ne
/// demandent plus d'énergie à la Cité ; le reste de la Cité continue. À la reprise, l'unité sort à son prix.
#[test]
fn paused_cite_builds_nothing_and_asks_for_no_energy() {
    use crate::legataires::energie::{HANGAR_E, P_PROD};
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    // collecteurs arrêtés : la masse ne bouge que par les hangars
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.kind[s] == U_L_COLLECTOR {
            w.units.cold[s].orders.clear();
        }
    }
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK).unwrap();
    let r = w.building_ref(dock) as i32;
    let (n0, m0) = (count(&w, U_L_COLLECTOR), w.players[0].purse[MASSE as usize]);
    order(&mut w, crate::orders::O_FACTORY_QUEUE, &[r, U_L_COLLECTOR as i32, 1]);
    steps(&mut w, 60);
    assert!(w.buildings[dock].working && w.buildings[dock].progress > 0, "les hangars travaillent");
    assert_eq!(w.cites[0].dem[P_PROD], HANGAR_E, "et demandent leur énergie");
    pause(&mut w, true, &[dock]);
    let (progress, m1) = (w.buildings[dock].progress, w.players[0].purse[MASSE as usize]);
    assert!(m1 < m0, "l'unité est en partie payée");
    steps(&mut w, 40);
    let e1 = w.players[0].purse[ENERGIE as usize];
    steps(&mut w, 20 * 60);
    assert_eq!((w.buildings[dock].progress, w.buildings[dock].queue.as_slice()), (progress, &[(U_L_COLLECTOR, 1)][..]), "elle attend où elle en était");
    assert_eq!((count(&w, U_L_COLLECTOR), w.players[0].purse[MASSE as usize]), (n0, m1), "rien ne sort, rien ne se paie");
    assert_eq!(w.cites[0].dem[P_PROD], 0, "les hangars ne demandent plus d'énergie");
    assert!(w.players[0].purse[ENERGIE as usize] > e1, "le cœur de la Cité produit toujours");
    pause(&mut w, false, &[dock]);
    steps(&mut w, 20 * 26);
    let price = udef(U_L_COLLECTOR).cost.iter().find(|c| c.0 == MASSE).unwrap().1 as i32;
    assert_eq!((count(&w, U_L_COLLECTOR), w.players[0].purse[MASSE as usize]), (n0 + 1, m0 - price), "le collecteur sort, à son prix");
}

/// Ordre de pause pour l'atelier embarqué de l'Arche `id` : l'identifiant de l'Arche à la place d'un bâtiment.
fn pause_ark(w: &mut World, on: bool, id: i32) {
    order(w, O_SET_PAUSE, &[on as i32, 1, id]);
}

/// Atelier embarqué de l'Arche en pause : l'unité en cours, déjà payée, attend ; la suivante ne se paie pas ; l'Arche
/// roule et se répare toujours. Sans atelier embarqué, l'ordre ne fait rien.
#[test]
fn paused_ark_workshop_waits() {
    use crate::ameliorations::{M_WORKSHOP, WORKSHOP_PCT};
    let (mut w, s) = crate::ameliorations_tests::ark_game(true);
    let id = w.unit_id(s) as i32;
    pause_ark(&mut w, true, id);
    assert!(!w.arks[0].paused, "pas d'atelier embarqué : rien à mettre en pause");
    crate::ameliorations_tests::fit_now(&mut w, id, M_WORKSHOP);
    let secs = factory_ticks(U_TRACKER) * 100 / WORKSHOP_PCT;
    let n0 = count(&w, U_TRACKER);
    order(&mut w, crate::orders::O_ARK_QUEUE, &[id, U_TRACKER as i32, 2]);
    steps(&mut w, secs / 2);
    assert!(w.arks[0].paid && w.arks[0].prog > 0, "elle fabrique");
    pause_ark(&mut w, true, id);
    assert!(w.arks[0].paused);
    let (prog, hold) = (w.arks[0].prog, w.units.cold[s].hold.clone());
    let x0 = w.units.x[s];
    let (gx, gy) = (x0 + 20 * TILE, w.units.y[s]);
    order(&mut w, crate::orders::O_MOVE, &[0, gx, gy, 1, id, gx, gy]);
    steps(&mut w, 3 * secs);
    assert_eq!((w.arks[0].prog, w.arks[0].paid, w.arks[0].queue.as_slice()), (prog, true, &[(U_TRACKER, 2)][..]), "l'unité en cours attend");
    assert_eq!((count(&w, U_TRACKER), &w.units.cold[s].hold), (n0, &hold), "rien ne sort, rien ne se paie");
    assert!(w.units.x[s] > x0 + 5 * TILE, "l'Arche roule");
    // reprise : l'unité en cours finit, la suivante se paie et sort
    pause_ark(&mut w, false, id);
    assert!(!w.arks[0].paused);
    steps(&mut w, 2 * secs + 60);
    assert_eq!((count(&w, U_TRACKER), w.arks[0].queue.len()), (n0 + 2, 0));
}

/// La pause de l'atelier embarqué est dans la sauvegarde et dans le hash ; une sauvegarde d'avant le format 69 a
/// l'atelier en marche ; en pause, il ne fait plus garder de composants à la soute voisine.
#[test]
fn ark_workshop_pause_is_saved_and_reserves_nothing() {
    use crate::ameliorations::M_WORKSHOP;
    let (mut w, s) = crate::ameliorations_tests::ark_game(true);
    let id = w.unit_id(s) as i32;
    crate::ameliorations_tests::fit_now(&mut w, id, M_WORKSHOP);
    // une unité que sa soute ne peut pas payer : une soute voisine en garde les composants
    w.units.cold[s].hold.fill(0);
    order(&mut w, crate::orders::O_ARK_QUEUE, &[id, U_TRACKER as i32, 1]);
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    let hold = place_building(&mut w, 0, B_T_HOLD, tx + 6, ty + 6, 0).expect("soute");
    complete_building(&mut w, hold);
    let iron = udef(U_TRACKER).cost.iter().find(|c| c.0 == IRON_PLATE).unwrap().1;
    assert_eq!(crate::chariots::reserved(&w, hold)[IRON_PLATE as usize], iron, "la soute garde de quoi la payer");
    pause_ark(&mut w, true, id);
    assert_eq!(crate::chariots::reserved(&w, hold)[IRON_PLATE as usize], 0, "en pause : rien à garder");
    let mut back = crate::save::restore(&crate::save::snapshot(&w)).expect("restauration");
    assert!(back.arks[0].paused);
    assert_eq!(back.hash(), w.hash());
    for _ in 0..200 {
        assert_eq!(back.step(&[]), w.step(&[]));
    }
    let on = w.hash();
    w.arks[0].paused = false;
    assert_ne!(w.hash(), on, "la pause compte dans le hash");
    w.arks[0].paused = true;
    let old = crate::save::restore(&crate::save::write(&w, 68, &[])).expect("ancienne sauvegarde");
    assert!(!old.arks[0].paused, "en marche dans une sauvegarde plus ancienne");
}

const U_GUNSHIP: u16 = 23;

/// Nid greffé en pause : il ne pond plus, le compte à rebours de sa ponte s'arrête où il en était ; il guérit et se
/// défend toujours. Un nid sauvage ne reçoit pas l'ordre.
#[test]
fn paused_grafted_nest_stops_laying_but_still_defends() {
    let (mut w, q, nest) = crate::races_tests::with_wild_nest();
    let qid = w.unit_id(q) as i32;
    let b = w.building(nest).unwrap();
    pause(&mut w, true, &[b]);
    assert!(!paused(&w.buildings[b]), "un nid sauvage n'est pas au joueur");
    order(&mut w, crate::orders::O_TAME, &[0, nest as i32, 1, qid]);
    for _ in 0..1200 {
        if w.buildings[b].owner == 0 {
            break;
        }
        w.step(&[]);
    }
    assert_eq!(crate::nature::dens_of(&w, 0), 1, "le nid est greffé");
    steps(&mut w, 100);
    let eggs = |w: &World| (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && crate::ponte::is_egg(w.units.kind[s])).count();
    pause(&mut w, true, &[b]);
    assert!(paused(&w.buildings[b]));
    let (left, laid) = (w.nature.dens[0].spawn, eggs(&w));
    assert!(left > 0 && left < crate::nature::DEN_PERIOD, "sa ponte est en route");
    // blessé, une canonnière ennemie arrêtée au-dessus de lui (le nid crache sur ce qui vole ou flotte, que ses bêtes
    // n'atteignent pas ; elle ne tire pas)
    w.buildings[b].hp = 1000;
    let (cx, cy) = w.buildings[b].center();
    let foe = w.spawn_unit(U_GUNSHIP, 1, cx + 5 * TILE, cy);
    let f = w.unit(foe).unwrap();
    w.units.cold[f].stun = 60_000;
    w.units.hp[f] = 1_000_000;
    steps(&mut w, crate::nature::DEN_PERIOD * 3);
    assert_eq!((w.nature.dens[0].spawn, eggs(&w)), (left, laid), "aucune ponte, le compte à rebours attend");
    assert!(w.buildings[b].hp > 1000, "il guérit");
    assert!(w.units.hp[f] < 1_000_000, "il tire sur ce qui l'approche");
    pause(&mut w, false, &[b]);
    steps(&mut w, left + 40);
    assert_eq!(eggs(&w), laid + crate::nature::DEN_LITTER, "à la reprise, la portée arrive à son heure");
}

/// Cocon du Béhémoth en pause : il ne mûrit plus, et s'ouvre à la reprise, une fois mûr.
#[test]
fn paused_cocoon_keeps_its_behemoth() {
    let (mut w, c) = crate::essaim_tests::with_cocoon();
    steps(&mut w, 100);
    pause(&mut w, true, &[c]);
    assert!(paused(&w.buildings[c]));
    let ripe = w.buildings[c].charge;
    assert!(ripe > 0 && ripe < crate::souche::COCOON_TICKS);
    steps(&mut w, crate::souche::COCOON_TICKS * 2);
    assert_eq!((w.buildings[c].alive, w.buildings[c].charge), (true, ripe), "il ne mûrit plus");
    assert_eq!(count(&w, U_BEHEMOTH), 0);
    pause(&mut w, false, &[c]);
    steps(&mut w, crate::souche::COCOON_TICKS - ripe + 40);
    assert!(!w.buildings[c].alive, "il s'est ouvert");
    assert_eq!(count(&w, U_BEHEMOTH), 1);
}
