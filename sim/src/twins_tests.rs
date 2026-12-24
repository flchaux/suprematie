//! Tests : machines jumelles qui partagent ingrédients et produits, en dernier recours après les bras
//! et les tapis.

use crate::buildings::{accepts, complete_building, insert_item, own_feed, place_building, twins_of};
use crate::data::*;
use crate::world::*;

fn world() -> World {
    let mut w = World::new(&[4242, 512, 0, 1, 0, 0, 100, 100]);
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

fn put(w: &mut World, kind: u16, x: i32, y: i32, dir: u8) -> usize {
    let b = place_building(w, 0, kind, x, y, dir).unwrap_or_else(|| panic!("pose impossible {} en {},{}", bdef(kind).key, x, y));
    complete_building(w, b);
    b
}

/// Deux assembleurs d'engrenages collés : A en (100, 100), B en (102, 100) (2 × 2 chacun).
fn twin_assemblers(w: &mut World) -> (usize, usize) {
    let a = put(w, B_ASSEMBLER1, 100, 100, 0);
    let b = put(w, B_ASSEMBLER1, 102, 100, 0);
    let gear = RECIPES.iter().position(|r| r.key == "gear").unwrap() as i32;
    for m in [a, b] {
        let id = w.building_ref(m) as i32;
        w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, gear]);
    }
    assert_eq!(twins_of(w, a), vec![b]);
    (a, b)
}

/// Tapis de sortie vers le nord depuis la case (x, 99), en cul-de-sac : renvoie sa première case.
fn north_belt(w: &mut World, x: i32) -> usize {
    let first = put(w, B_BELT1, x, 99, 3);
    for y in 81..99 {
        put(w, B_BELT1, x, y, 3);
    }
    first
}

fn items_on(w: &World, belt: usize) -> u32 {
    let l = &w.belts.lines[w.buildings[belt].line as usize];
    assert!(l.items.iter().all(|&(it, _)| it == GEAR));
    l.items.len() as u32
}

/// Fabrications terminées pendant un tick : la machine travaillait et ne travaille plus.
struct Crafts {
    prev: Vec<bool>,
    made: Vec<u32>,
}

impl Crafts {
    fn new(n: usize) -> Self {
        Crafts { prev: vec![false; n], made: vec![0; n] }
    }
    fn watch(&mut self, w: &World, ms: &[usize]) {
        for (i, &m) in ms.iter().enumerate() {
            let now = w.buildings[m].working;
            if self.prev[i] && !now {
                self.made[i] += 1;
            }
            self.prev[i] = now;
        }
    }
}

/// Plaques données à la main (sans bras ni tapis) : compte ce qui est inséré.
fn stuff(w: &mut World, m: usize, given: &mut u32) {
    while accepts(w, m, IRON_PLATE) {
        insert_item(w, m, IRON_PLATE);
        *given += 1;
    }
}

/// Deux usines collées, chacune avec son tapis de sortie : chaque tapis reçoit exactement la production
/// de son usine (le partage des produits ne sert pas quand les tapis prennent tout).
#[test]
fn twins_with_own_belts_keep_their_output() {
    let mut w = world();
    let (a, b) = twin_assemblers(&mut w);
    let (ba, bb) = (north_belt(&mut w, 100), north_belt(&mut w, 103));
    let mut c = Crafts::new(2);
    let mut given = 0;
    for _ in 0..1500 {
        stuff(&mut w, a, &mut given);
        stuff(&mut w, b, &mut given);
        w.step(&[]);
        c.watch(&w, &[a, b]);
    }
    let (ma, mb) = (c.made[0], c.made[1]);
    println!("A {} B {} tapis A {} tapis B {}", ma, mb, items_on(&w, ba), items_on(&w, bb));
    assert!(ma >= 10 && mb >= 10, "trop peu de production : {} et {}", ma, mb);
    assert_eq!(items_on(&w, ba) + w.buildings[a].out as u32, ma, "le tapis de A reçoit la production de A");
    assert_eq!(items_on(&w, bb) + w.buildings[b].out as u32, mb, "le tapis de B reçoit la production de B");
}

/// Une usine sans sortie collée à une usine qui a son tapis : sa production passe par la voisine, sans
/// perte ni duplication, et ne revient pas.
#[test]
fn twin_without_outlet_hands_output_to_neighbour() {
    let mut w = world();
    let (a, b) = twin_assemblers(&mut w);
    let belt = north_belt(&mut w, 103);
    let mut c = Crafts::new(2);
    let mut given = 0;
    let mut max_b_out = 0;
    for _ in 0..1000 {
        stuff(&mut w, a, &mut given);
        stuff(&mut w, b, &mut given);
        w.step(&[]);
        c.watch(&w, &[a, b]);
        max_b_out = max_b_out.max(w.buildings[b].out);
    }
    let (ma, mb) = (c.made[0], c.made[1]);
    let on_belt = items_on(&w, belt);
    let (oa, ob) = (w.buildings[a].out as u32, w.buildings[b].out as u32);
    println!("A {} B {} tapis {} en attente {} {}", ma, mb, on_belt, oa, ob);
    assert!(ma >= 10, "l'usine sans sortie reste bloquée : {} fabrications", ma);
    assert!(ma + 2 >= mb, "l'usine sans sortie ralentit : {} contre {}", ma, mb);
    // rien ne se perd ni ne se duplique : engrenages, puis plaques
    assert_eq!(on_belt + oa + ob, ma + mb);
    let held: u32 = [a, b].iter().map(|&m| w.buildings[m].inv[0] as u32).sum();
    let busy: u32 = [a, b].iter().filter(|&&m| w.buildings[m].working).count() as u32;
    assert_eq!(given, 2 * (ma + mb + busy) + held);
    // la voisine ne garde jamais plus d'une fabrication de la donneuse en plus de la sienne
    assert!(max_b_out <= 2, "produits accumulés chez la voisine : {}", max_b_out);
}

/// Une usine qui a son tapis et une jumelle sans sortie : la jumelle ne lui renvoie rien (pas d'aller-
/// retour), et quand le tapis est plein, les produits restent sur place au lieu de partir chez elle.
#[test]
fn output_sharing_never_goes_back() {
    let mut w = world();
    let (a, b) = twin_assemblers(&mut w);
    // tapis court : il se remplit vite
    put(&mut w, B_BELT1, 103, 99, 3);
    put(&mut w, B_BELT1, 103, 98, 3);
    let mut given = 0;
    for _ in 0..2000 {
        stuff(&mut w, a, &mut given);
        stuff(&mut w, b, &mut given);
        w.step(&[]);
    }
    // tout est plein : les deux sont à l'arrêt, chacune avec ses produits, sans transfert ni perte
    let cap = 4;
    assert!(w.buildings[a].out <= cap && w.buildings[b].out <= cap);
    assert!(!w.buildings[a].working && !w.buildings[b].working);
}

/// Tapis vers le sud qui finit dans A (case (100, 100)) par sa face nord : renvoie sa première case.
fn feed_belt_into_a(w: &mut World) -> usize {
    for y in 92..=99 {
        put(w, B_BELT1, 100, y, 1);
    }
    w.map.occ[w.map.idx(100, 92)] as usize - 1
}

/// Plaques mises en commun, d'où qu'elles viennent : A a un tapis qui finit chez elle, B deux bras. Les deux
/// produisent, sans perte ni duplication ; quand les bras de B n'ont plus rien à prendre, B continue avec les
/// plaques du tapis de A, et quand le tapis de A s'arrête, A continue avec celles des bras de B. (Avant la mise en
/// commun, une machine nourrie par ses bras ou son tapis ne prenait rien chez sa jumelle tant qu'elle travaillait.)
#[test]
fn twin_inputs_from_arms_and_belts_are_pooled() {
    let mut w = world();
    let (a, b) = twin_assemblers(&mut w);
    let fa = feed_belt_into_a(&mut w);
    let arms = [put(&mut w, B_INSERTER, 102, 102, 3), put(&mut w, B_INSERTER, 103, 102, 3)];
    for x in 102..=108 {
        put(&mut w, B_BELT1, x, 103, 2);
    }
    let fb = w.map.occ[w.map.idx(108, 103)] as usize - 1;
    let lines = [w.buildings[fa].line as usize, w.buildings[fb].line as usize];
    let mut c = Crafts::new(2);
    let mut injected = 0u32;
    // un tick : chaque tapis d'entrée reçoit une plaque s'il y a de la place (`supply` : lequel) ; produits retirés
    let mut run = |w: &mut World, c: &mut Crafts, supply: [bool; 2], ticks: u32| {
        for _ in 0..ticks {
            for k in 0..2 {
                if supply[k] && crate::belts::put_on_belt(w, [fa, fb][k], IRON_PLATE) {
                    injected += 1;
                }
            }
            for m in [a, b] {
                w.buildings[m].out = 0;
            }
            w.step(&[]);
            c.watch(w, &[a, b]);
        }
    };
    run(&mut w, &mut c, [true, true], 1500);
    let both = c.made.clone();
    assert!(both.iter().all(|&m| m >= 30), "les deux doivent produire : {both:?}");
    run(&mut w, &mut c, [true, false], 1500);
    assert!(c.made[1] > both[1] + 30, "sans ses bras, B doit travailler avec les plaques du tapis de A : {both:?} puis {:?}", c.made);
    let mid = c.made.clone();
    run(&mut w, &mut c, [false, true], 1500);
    assert!(c.made[0] > mid[0] + 30, "sans son tapis, A doit travailler avec les plaques des bras de B : {mid:?} puis {:?}", c.made);
    // rien ne se perd ni ne se duplique
    let on_belts: u32 = lines.iter().map(|&l| w.belts.lines[l].items.len() as u32).sum();
    let hands = arms.iter().filter(|&&m| w.buildings[m].hand != 0).count() as u32;
    let held: u32 = [a, b].iter().map(|&m| w.buildings[m].inv[0] as u32 + 2 * w.buildings[m].working as u32).sum();
    assert_eq!(injected, on_belts + hands + held + 2 * c.made.iter().sum::<u32>());
}

// ---------- Générateurs : combustible partagé ----------

/// Unité de réservoir d'un générateur à hydrocarbure (un hydrocarbure).
const U: i32 = FUEL_HYDROCARBON;

/// Un générateur principal nourri par un tapis d'hydrocarbure, collé à un générateur sans fournisseur :
/// sous charge, le voisin reste alimenté par le combustible du principal et ne tombe jamais à sec. Un
/// réacteur à cristal collé (autre combustible) ne partage pas.
#[test]
fn generators_share_fuel_with_neighbours() {
    let mut w = world();
    w.infinite_grid = false;
    let m = put(&mut w, B_MAIN_GENERATOR, 100, 100, 0);
    let g = put(&mut w, B_GENERATOR, 103, 100, 0);
    let r = put(&mut w, B_CRYSTAL_REACTOR, 100, 97, 0);
    assert_eq!(twins_of(&w, m), vec![g]);
    assert!(twins_of(&w, r).is_empty(), "le réacteur ne brûle pas d'hydrocarbure");
    // tapis d'hydrocarbure qui entre dans le principal par sa face ouest
    for x in 92..100 {
        put(&mut w, B_BELT1, x, 100, 0);
    }
    let start = w.map.occ[w.map.idx(92, 100)] as usize - 1;
    assert!(own_feed(&w, m) && !own_feed(&w, g));
    w.buildings[m].fuel = 10 * U;
    // charge : dix radars (1 000 kW), plus que ce que le principal seul consommerait sans voisin
    for k in 0..10 {
        put(&mut w, B_RADAR, 100 + (k % 5) * 2, 104 + (k / 5) * 2, 0);
    }
    crate::buildings::rebuild_power(&mut w);
    let mut dry_after_start = 0;
    let mut burned_by_g = false;
    for t in 0..6000 {
        crate::belts::put_on_belt(&mut w, start, HYDROCARBON);
        w.step(&[]);
        if t > 400 && w.buildings[g].fuel <= 0 {
            dry_after_start += 1;
        }
        burned_by_g |= crate::buildings::gen_output(&w, g) > 0;
    }
    println!("principal {} voisin {} (unités)", w.buildings[m].fuel / U, w.buildings[g].fuel / U);
    assert!(burned_by_g, "le voisin doit produire");
    assert_eq!(dry_after_start, 0, "le voisin sans fournisseur ne doit jamais tomber à sec");
    assert!(w.buildings[g].fuel > U);
    assert_eq!(w.buildings[r].fuel, 0, "le réacteur ne reçoit rien");
}

/// Priorité au fournisseur propre : un générateur qui a son tapis ne prend rien chez son voisin tant
/// qu'il lui reste au moins 2 unités, puis juste de quoi remonter à 2. Un générateur sans fournisseur
/// s'équilibre avec son voisin. Le combustible est déplacé, jamais copié ni perdu.
#[test]
fn generator_with_own_belt_takes_fuel_last() {
    // réseau illimité, sans charge : seul le tapis consomme un peu (quelques kW), les réservoirs ne bougent
    // que par le partage, par unités entières (30 000) ; `burn` couvre largement la consommation du tapis
    let mut w = world();
    let burn = U / 4;
    let m = put(&mut w, B_MAIN_GENERATOR, 100, 100, 0);
    let g = put(&mut w, B_GENERATOR, 103, 100, 0);
    // aperçu de pose : un générateur sous le principal sera son jumeau (liseré vert), pas un réacteur
    use crate::twins::twin_preview;
    assert_ne!(twin_preview(&w, 0, B_GENERATOR, &[(100, 103, 0)]), vec![0]);
    assert_eq!(twin_preview(&w, 0, B_CRYSTAL_REACTOR, &[(100, 103, 0)]), vec![0]);
    let h = put(&mut w, B_GENERATOR, 100, 103, 0);
    // tapis (vide) qui entre dans G par sa face est
    for x in (105..111).rev() {
        put(&mut w, B_BELT1, x, 100, 2);
    }
    assert!(own_feed(&w, g) && !own_feed(&w, m) && !own_feed(&w, h));
    let fuel = |w: &World| [m, g, h].map(|b| w.buildings[b].fuel);
    w.buildings[m].fuel = 20 * U;
    w.buildings[g].fuel = 5 * U;
    w.buildings[h].fuel = 0;
    let total: i32 = fuel(&w).iter().sum();
    for _ in 0..400 {
        w.step(&[]);
    }
    let [fm, fg, fh] = fuel(&w);
    println!("principal {} G {} H {} (total {} sur {})", fm, fg, fh, fm + fg + fh, total);
    assert!(fg <= 5 * U && fg > 5 * U - burn, "G a son tapis et assez de combustible : il ne prend rien ({})", fg);
    assert!(fm - fh < 2 * U && fh - fm < 2 * U, "H, sans fournisseur, s'équilibre avec le principal : {} et {}", fm / U, fh / U);
    assert!(fm + fg + fh <= total && fm + fg + fh > total - burn, "rien ne se perd ni ne se duplique");
    // G presque vide (son tapis ne livre rien) : il se sert chez le principal, juste de quoi remonter à 2
    w.buildings[g].fuel = U / 2;
    let total: i32 = fuel(&w).iter().sum();
    for _ in 0..400 {
        w.step(&[]);
    }
    let [fm, fg, fh] = fuel(&w);
    assert!((2 * U..3 * U).contains(&fg), "G remonte à 2 unités : {}", fg as f64 / U as f64);
    assert!(fm + fg + fh <= total && fm + fg + fh > total - burn, "rien ne se perd ni ne se duplique");
}

/// Rangée de trois usines jumelles, un seul tapis de sortie au bout : la production de la première, qui
/// n'est pas collée à la machine du tapis, passe par celle du milieu (elle non plus sans sortie), sans perte
/// ni duplication, et ne revient pas en arrière.
#[test]
fn twin_row_hands_output_along_to_the_only_outlet() {
    let mut w = world();
    let (a, b) = twin_assemblers(&mut w);
    let c = put(&mut w, B_ASSEMBLER1, 104, 100, 0);
    let gear = RECIPES.iter().position(|r| r.key == "gear").unwrap() as i32;
    let id = w.building_ref(c) as i32;
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, gear]);
    assert_eq!(twins_of(&w, b), vec![a, c]);
    assert_eq!(twins_of(&w, a), vec![b], "la première n'est pas collée à la machine du tapis");
    let belt = north_belt(&mut w, 105);
    let mut k = Crafts::new(3);
    let mut given = 0;
    for _ in 0..1500 {
        for m in [a, b, c] {
            stuff(&mut w, m, &mut given);
        }
        w.step(&[]);
        k.watch(&w, &[a, b, c]);
    }
    let (ma, mb, mc) = (k.made[0], k.made[1], k.made[2]);
    let on_belt = items_on(&w, belt);
    let outs: u32 = [a, b, c].iter().map(|&m| w.buildings[m].out as u32).sum();
    println!("A {ma} B {mb} C {mc} tapis {on_belt} en attente {outs}");
    assert!(ma >= 10, "la première usine reste bloquée : {ma} fabrications");
    assert!(ma + 3 >= mc, "la première usine ralentit : {ma} contre {mc}");
    assert_eq!(on_belt + outs, ma + mb + mc, "rien ne se perd ni ne se duplique");
}

// ---------- Laboratoires : lots de données partagés le long d'une ligne ----------

/// Ligne de quatre laboratoires collés, nourrie par un seul tapis qui finit dans le premier : les lots
/// passent de proche en proche jusqu'au dernier, et tous avancent la recherche (palier 2 : deux sortes de
/// lots), sans perte ni duplication.
#[test]
fn lab_row_fed_from_one_side_shares_packs() {
    let mut w = world();
    let labs: Vec<usize> = (0..4).map(|k| put(&mut w, B_LAB, 100 + 2 * k, 100, 0)).collect();
    assert_eq!(twins_of(&w, labs[1]), vec![labs[0], labs[2]]);
    let t = (1..TECHS.len()).find(|&t| TECHS[t].race == RACE_INDUS && TECHS[t].tier == 2).unwrap() as u8;
    // recherche déjà acquise : les laboratoires y travaillent sans fin (rien ne la termine)
    w.players[0].researched.set(t);
    w.players[0].research = t;
    let belt = feed_belt_into_a(&mut w);
    let line = w.buildings[belt].line as usize;
    assert!(own_feed(&w, labs[0]) && !own_feed(&w, labs[1]));
    let mut c = Crafts::new(labs.len());
    let mut injected = 0u32;
    for i in 0..6000u32 {
        if crate::belts::put_on_belt(&mut w, belt, PACK1 + (i % 2) as u8) {
            injected += 1;
        }
        w.step(&[]);
        c.watch(&w, &labs);
    }
    let held: u32 = labs.iter().map(|&l| w.buildings[l].inv[..2].iter().map(|&x| x as u32).sum::<u32>()).sum();
    let busy: u32 = labs.iter().map(|&l| w.buildings[l].working as u32).sum();
    let used = 2 * (c.made.iter().sum::<u32>() + busy);
    let left = w.belts.lines[line].items.len() as u32;
    println!("recherches {:?}, lots en stock {held}, sur le tapis {left}, posés {injected}", c.made);
    for (k, &m) in c.made.iter().enumerate() {
        assert!(m >= 3, "le laboratoire {k} de la ligne ne reçoit rien : {:?}", c.made);
    }
    assert_eq!(used + held + left, injected, "rien ne se perd ni ne se duplique");
}

/// Cas d'une partie du 23 décembre 2026 (labos 85, 559 et 1951) : A nourri en lots 1 et 2 par son tapis, B nourri en
/// lots 3 et 4 par le sien, C collé à B seulement (A et C ne se touchent que par un coin), recherche de palier 4.
/// B a un fournisseur, mais pas de lots 1 et 2 : il doit les recevoir de A comme une jumelle sans fournisseur et
/// les passer à C. Avant, B passait pour nourri de tout : il ne prenait à A qu'un lot de chaque à l'arrêt, juste
/// pour lui, et C restait sans lots 1 et 2 pour toujours (icône « entrée manquante »).
#[test]
fn lab_fed_with_some_packs_passes_the_others_on() {
    let mut w = world();
    let a = put(&mut w, B_LAB, 100, 100, 0);
    let b = put(&mut w, B_LAB, 102, 100, 0);
    let c = put(&mut w, B_LAB, 102, 102, 0);
    assert_eq!(twins_of(&w, b), vec![a, c]);
    assert_eq!(twins_of(&w, c), vec![b], "A et C ne se touchent que par un coin");
    let t = (1..TECHS.len()).find(|&t| TECHS[t].race == RACE_INDUS && TECHS[t].tier == 4).unwrap() as u8;
    w.players[0].researched.set(t);
    w.players[0].research = t;
    let belt_a = feed_belt_into_a(&mut w);
    for y in 92..=99 {
        put(&mut w, B_BELT1, 103, y, 1);
    }
    let belt_b = w.map.occ[w.map.idx(103, 92)] as usize - 1;
    let labs = [a, b, c];
    let mut made = Crafts::new(3);
    let mut injected = 0u32;
    for i in 0..8000u32 {
        if crate::belts::put_on_belt(&mut w, belt_a, PACK1 + (i % 2) as u8) {
            injected += 1;
        }
        if crate::belts::put_on_belt(&mut w, belt_b, PACK1 + 2 + (i % 2) as u8) {
            injected += 1;
        }
        w.step(&[]);
        made.watch(&w, &labs);
    }
    let held: u32 = labs.iter().map(|&l| w.buildings[l].inv[..4].iter().map(|&x| x as u32).sum::<u32>()).sum();
    let busy: u32 = labs.iter().map(|&l| w.buildings[l].working as u32).sum();
    let used = 4 * (made.made.iter().sum::<u32>() + busy);
    let left: u32 = [belt_a, belt_b].iter().map(|&x| w.belts.lines[w.buildings[x].line as usize].items.len() as u32).sum();
    println!("recherches {:?}, lots en stock {held}, sur les tapis {left}, posés {injected}", made.made);
    for (k, &m) in made.made.iter().enumerate() {
        assert!(m >= 3, "le laboratoire {} ne fait rien : {:?}", ["A", "B", "C"][k], made.made);
    }
    assert_eq!(used + held + left, injected, "rien ne se perd ni ne se duplique");
}

// ---------- Longue rangée : le débit du partage ne dépend pas de sa longueur ----------

/// Quatre fonderies d'acier au dernier niveau puis douze fonderies de plaques, collées en une rangée : seule la
/// fonderie de plaques du milieu livre à l'acier (transfert direct), les autres lui remettent leurs plaques de
/// proche en proche, et l'acier se les partage de proche en proche aussi. Les plaques produites dépassent ce que
/// l'acier consomme (vérifié sur les recettes) : aucune fonderie d'acier ne doit manquer de plaques, même la plus
/// éloignée (avec un seul objet par passage, la rangée plafonnait et elle s'arrêtait), et rien ne se perd ni ne
/// se duplique.
#[test]
fn long_twin_row_feeds_its_far_end() {
    const STEEL: usize = 4;
    const TICKS: u32 = 12_000;
    let mut w = world();
    let ms: Vec<usize> = (0..16).map(|k| put(&mut w, B_FURNACE, 90 + 2 * k, 100, 0)).collect();
    let recipe = |key: &str| RECIPES.iter().position(|r| r.key == key).unwrap() as i32;
    let (steel, plate) = (&RECIPES[recipe("steel") as usize], &RECIPES[recipe("iron_plate") as usize]);
    // plaques par fabrication d'acier ; les douze fonderies de plaques en font un quart de plus que l'acier n'en prend
    let speed = FURNACE_LEVELS[2].speed;
    let per = steel.inputs[0].1 as u32;
    assert_eq!((steel.inputs[0].0, plate.output), (IRON_PLATE, (IRON_PLATE, 1)));
    assert!(12 * steel.time as u32 * 100 > STEEL as u32 * per * plate.time as u32 * speed * 5 / 4, "la rangée du test ne produit plus assez de plaques");
    for (k, &m) in ms.iter().enumerate() {
        let id = w.building_ref(m) as i32;
        w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, recipe(if k < STEEL { "steel" } else { "iron_plate" })]);
        if k < STEEL {
            w.buildings[m].level = 2;
        }
    }
    assert_eq!(twins_of(&w, ms[0]), vec![ms[1]]);
    assert_eq!(twins_of(&w, ms[STEEL]), vec![ms[STEEL + 1]], "acier et plaques ne sont pas jumelles");
    assert!(own_feed(&w, ms[STEEL - 1]) && !own_feed(&w, ms[0]));
    let mut c = Crafts::new(ms.len());
    let mut busy = vec![0u32; ms.len()];
    for _ in 0..TICKS {
        // minerai à volonté dans les fonderies de plaques, acier retiré à mesure (comme par des bras)
        for &m in &ms[STEEL..] {
            while accepts(&w, m, IRON_ORE) {
                insert_item(&mut w, m, IRON_ORE);
            }
        }
        for &m in &ms[..STEEL] {
            w.buildings[m].out = 0;
        }
        w.step(&[]);
        c.watch(&w, &ms);
        for (k, &m) in ms.iter().enumerate() {
            busy[k] += w.buildings[m].working as u32;
        }
    }
    let pct: Vec<u32> = busy.iter().map(|&t| t * 100 / TICKS).collect();
    println!("fabrications {:?}, % du temps en marche {:?}", c.made, pct);
    for k in 0..STEEL {
        assert!(pct[k] >= 90, "la fonderie d'acier {k} manque de plaques : en marche {} % du temps ({:?})", pct[k], pct);
    }
    let made: u32 = c.made[STEEL..].iter().sum();
    let held: u32 = ms[..STEEL].iter().map(|&m| w.buildings[m].inv[0] as u32).sum::<u32>() + ms[STEEL..].iter().map(|&m| w.buildings[m].out as u32).sum::<u32>();
    let used: u32 = per * ms[..STEEL].iter().enumerate().map(|(k, &m)| c.made[k] + w.buildings[m].working as u32).sum::<u32>();
    assert_eq!(held + used, made, "rien ne se perd ni ne se duplique");
}

// ---------- Assembleurs de niveaux différents : jumeaux entre eux ----------

fn set_gear(w: &mut World, m: usize) {
    let gear = RECIPES.iter().position(|r| r.key == "gear").unwrap() as i32;
    let id = w.building_ref(m) as i32;
    w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, gear]);
}

/// Un assembleur, un assembleur rapide et un assembleur avancé collés sur la même recette sont jumeaux : seul
/// le premier reçoit des plaques, seul le dernier a un tapis de sortie, et les trois produisent.
#[test]
fn assemblers_of_different_levels_are_twins() {
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100, 0);
    let b = put(&mut w, B_ASSEMBLER1 + 1, 102, 100, 0);
    let c = put(&mut w, B_ASSEMBLER1 + 2, 104, 100, 0);
    for m in [a, b, c] {
        set_gear(&mut w, m);
    }
    assert_eq!(twins_of(&w, a), vec![b], "l'assembleur et l'assembleur rapide ne sont pas jumeaux");
    assert_eq!(twins_of(&w, b), vec![a, c]);
    assert_eq!(twins_of(&w, c), vec![b]);
    let belt = north_belt(&mut w, 105);
    let mut cr = Crafts::new(3);
    let mut given = 0;
    for _ in 0..1500 {
        stuff(&mut w, a, &mut given);
        w.step(&[]);
        cr.watch(&w, &[a, b, c]);
    }
    println!("fabrications {:?} tapis {}", cr.made, items_on(&w, belt));
    assert!(cr.made.iter().all(|&m| m >= 5), "une machine de la rangée ne produit pas : {:?}", cr.made);
    // rien ne se perd ni ne se duplique : engrenages, puis plaques
    let outs: u32 = [a, b, c].iter().map(|&m| w.buildings[m].out as u32).sum();
    let made: u32 = cr.made.iter().sum();
    assert_eq!(items_on(&w, belt) + outs, made);
    let held: u32 = [a, b, c].iter().map(|&m| w.buildings[m].inv[0] as u32).sum();
    let busy: u32 = [a, b, c].iter().filter(|&&m| w.buildings[m].working).count() as u32;
    assert_eq!(given, 2 * (made + busy) + held);
}

/// Un assembleur rapide posé contre un assembleur en marche prend sa recette et la transmet à l'assembleur
/// avancé sans recette collé de l'autre côté ; l'aperçu de pose annonce le jumelage.
#[test]
fn new_assembler_adopts_the_recipe_of_another_level() {
    use crate::twins::twin_preview;
    let mut w = world();
    let a = put(&mut w, B_ASSEMBLER1, 100, 100, 0);
    set_gear(&mut w, a);
    let c = put(&mut w, B_ASSEMBLER1 + 2, 104, 100, 0);
    assert_eq!(w.buildings[c].recipe, RECIPE_NONE);
    assert_ne!(twin_preview(&w, 0, B_ASSEMBLER1 + 1, &[(102, 100, 0)]), vec![0], "l'aperçu n'annonce pas le jumelage");
    // une fonderie n'est la jumelle d'aucun assembleur
    assert_eq!(twin_preview(&w, 0, B_FURNACE, &[(102, 100, 0)]), vec![0]);
    let b = put(&mut w, B_ASSEMBLER1 + 1, 102, 100, 0);
    assert_eq!(w.buildings[b].recipe, w.buildings[a].recipe, "l'assembleur rapide n'a pas pris la recette de son voisin");
    assert_eq!(w.buildings[c].recipe, w.buildings[a].recipe, "la recette n'est pas transmise à l'assembleur avancé");
    assert_eq!(twins_of(&w, b), vec![a, c]);
}

// ---------- Mise en commun instantanée ----------

/// Rangée de quatre fonderies de plaques de fer collées, (100, 100) à (106, 100). Nourrie par la première
/// seulement : deux bras qui prennent sur un tapis de minerai au sud (`arms`), ou un tapis qui y finit par le nord.
/// Plaques retirées à mesure. Renvoie (plaques par fonderie, % du temps en marche par fonderie, minerai livré).
fn furnace_row(arms: bool, ticks: u32) -> (Vec<u32>, Vec<u32>, u32) {
    let mut w = world();
    let ms: Vec<usize> = (0..4).map(|k| put(&mut w, B_FURNACE, 100 + 2 * k, 100, 0)).collect();
    let plate = RECIPES.iter().position(|r| r.key == "iron_plate").unwrap() as i32;
    for &m in &ms {
        let id = w.building_ref(m) as i32;
        w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, plate]);
    }
    assert_eq!(twins_of(&w, ms[1]), vec![ms[0], ms[2]]);
    let src = if arms {
        put(&mut w, B_INSERTER, 100, 102, 3);
        put(&mut w, B_INSERTER, 101, 102, 3);
        for x in 100..=110 {
            put(&mut w, B_BELT1, x, 103, 2);
        }
        w.map.occ[w.map.idx(110, 103)] as usize - 1
    } else {
        feed_belt_into_a(&mut w)
    };
    let line = w.buildings[src].line as usize;
    let mut c = Crafts::new(ms.len());
    let mut busy = vec![0u32; ms.len()];
    let mut injected = 0u32;
    for _ in 0..ticks {
        if crate::belts::put_on_belt(&mut w, src, IRON_ORE) {
            injected += 1;
        }
        for &m in &ms {
            w.buildings[m].out = 0;
        }
        w.step(&[]);
        c.watch(&w, &ms);
        for (k, &m) in ms.iter().enumerate() {
            busy[k] += w.buildings[m].working as u32;
        }
    }
    let hands: u32 = w.buildings.iter().filter(|b| b.alive && b.def().class == BClass::Inserter && b.hand != 0).count() as u32;
    let delivered = injected - w.belts.lines[line].items.len() as u32 - hands;
    // rien ne se perd ni ne se duplique
    let held: u32 = ms.iter().map(|&m| w.buildings[m].inv[0] as u32 + w.buildings[m].working as u32).sum();
    assert_eq!(c.made.iter().sum::<u32>() + held, delivered, "minerai perdu ou dupliqué");
    (c.made, busy.iter().map(|&t| t * 100 / ticks).collect(), delivered)
}

/// Rangée de quatre fonderies nourrie par deux bras dans la première : le minerai des bras est mis en commun comme
/// celui d'un tapis, et la dernière fonderie travaille autant que la première. Avant la mise en commun, la quatrième
/// ne recevait rien (bras : plaques [147, 146, 145, 0], 446 minerais livrés en 6 000 ticks ; tapis : pareil).
#[test]
fn arm_fed_row_shares_with_its_far_end() {
    for arms in [true, false] {
        let (made, pct, delivered) = furnace_row(arms, 6000);
        let how = if arms { "bras" } else { "tapis" };
        println!("{how} : plaques {made:?} en marche {pct:?} % minerai {delivered}");
        assert!(pct.iter().all(|&p| p >= 90), "{how} : une fonderie de la rangée manque de minerai : {pct:?} %");
    }
}

/// Assembleurs de trois niveaux collés et fonderies de trois niveaux collées : ce qui arrive dans le premier est
/// rangé dans le tick chez celui du groupe qui en a le moins. Six plaques données au premier assembleur (trois
/// fabrications d'engrenages) : deux dans chacun, et les trois démarrent au tick suivant. Avant, le premier en
/// gardait cinq et refusait la sixième, les deux autres attendaient le partage périodique.
#[test]
fn twins_of_any_level_pool_inputs_instantly() {
    let mut w = world();
    let asm = [put(&mut w, B_ASSEMBLER1, 100, 100, 0), put(&mut w, B_ASSEMBLER1 + 1, 102, 100, 0), put(&mut w, B_ASSEMBLER1 + 2, 104, 100, 0)];
    for m in asm {
        set_gear(&mut w, m);
    }
    let fur: Vec<usize> = (0..3).map(|k| put(&mut w, B_FURNACE, 100 + 2 * k, 104, 0)).collect();
    let plate = RECIPES.iter().position(|r| r.key == "iron_plate").unwrap() as i32;
    for (k, &m) in fur.iter().enumerate() {
        let id = w.building_ref(m) as i32;
        w.step(&[4, crate::orders::O_SET_RECIPE, 0, id, plate]);
        w.buildings[m].level = k as u8;
    }
    assert_eq!(twins_of(&w, fur[1]), vec![fur[0], fur[2]]);
    let need = RECIPES[w.buildings[asm[0]].recipe as usize].inputs[0].1 as u16;
    for _ in 0..3 * need {
        assert!(accepts(&w, asm[0], IRON_PLATE), "le premier assembleur refuse une plaque alors que ses jumeaux ont de la place");
        insert_item(&mut w, asm[0], IRON_PLATE);
    }
    for _ in 0..3 {
        assert!(accepts(&w, fur[0], IRON_ORE));
        insert_item(&mut w, fur[0], IRON_ORE);
    }
    // dans le même tick, sans transit
    assert_eq!(asm.map(|m| w.buildings[m].inv[0]), [need; 3], "plaques non mises en commun");
    assert_eq!(fur.iter().map(|&m| w.buildings[m].inv[0]).collect::<Vec<_>>(), vec![1; 3], "minerai non mis en commun");
    w.step(&[]);
    assert!(asm.iter().chain(&fur).all(|&m| w.buildings[m].working), "une machine du groupe n'a pas démarré");
    // groupe plein : le premier refuse
    for &m in &fur {
        w.buildings[m].inv[0] = 3;
    }
    assert!(!accepts(&w, fur[0], IRON_ORE));
}
