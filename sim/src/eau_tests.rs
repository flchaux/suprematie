//! Tests de l'eau de la Souche (eau.rs) : nappes, forage, puits, épuisement, œufs, frondaisons, entretien des
//! organismes (besoin, apport, source des graines-mères, délai de grâce, dessèchement), sauvegardes.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::eau;
use crate::fixed::TILE;
use crate::orders::{O_BUILD, O_FACTORY_QUEUE, O_UPGRADE, O_WATER};
use crate::world::*;

fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    w.place_start_buildings();
    let q = w.unit(w.players[0].commander).unwrap();
    w.units.cold[q].stun = 60_000;
    w
}

fn order(w: &mut World, cmd: i32, args: &[i32]) {
    let mut o = vec![0, cmd, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

fn steps(w: &mut World, n: u32) {
    for _ in 0..n {
        w.step(&[]);
    }
}

/// Graine-mère du joueur 0, terrain plat et sec de `r` cases autour, réserve large ; (indice, x, y).
fn base(w: &mut World, r: i32) -> (usize, i32, i32) {
    let h = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].owner == 0 && w.buildings[b].kind == B_SEED_HEART).unwrap();
    let (hx, hy) = (w.buildings[h].x, w.buildings[h].y);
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
    w.aquifer.clear();
    let net = w.buildings[h].net as usize;
    w.nets[net].store = 100_000;
    (h, hx, hy)
}

/// Nappe de `per` eau par maille sur tout le rectangle de cases donné (le reste de la carte garde la sienne).
fn soak(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32, per: u32) {
    eau::ensure(w);
    let gw = (w.map.w + eau::CELL - 1) / eau::CELL;
    for gy in y0 / eau::CELL..=y1 / eau::CELL {
        for gx in x0 / eau::CELL..=x1 / eau::CELL {
            w.aquifer[(gy * gw + gx) as usize] = per;
        }
    }
}

fn net_eau(w: &World, b: usize) -> i32 {
    w.nets[w.buildings[b].net as usize].eau
}

/// Eau versée par la source d'une graine-mère pendant les ticks `t0` à `t1 - 1` (une part chaque seconde).
fn gift(t0: u32, t1: u32) -> i32 {
    let p = crate::souche::ORGAN_PERIOD;
    let (a, b) = (t0.div_ceil(p), (t1 - 1) / p);
    if b < a {
        return 0;
    }
    ((b + 1) * eau::SOURCE / 100 - a * eau::SOURCE / 100) as i32
}

/// La fiche d'un forage dit l'eau de la nappe dès qu'il est creusé, même sans aucun puits dans la partie.
#[test]
fn a_borehole_reads_its_aquifer_before_any_well() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 20, hy, 0).unwrap();
    complete_building(&mut w, b);
    w.step(&[]);
    assert!(!w.aquifer.is_empty(), "calculées dès le premier tick");
    let gw = (w.map.w + eau::CELL - 1) / eau::CELL;
    for gy in hy / eau::CELL - 4..=hy / eau::CELL + 4 {
        for gx in (hx + 20) / eau::CELL - 4..=(hx + 20) / eau::CELL + 4 {
            w.aquifer[(gy * gw + gx) as usize] = 1000;
        }
    }
    let info = crate::render::info_building(&w, w.building_ref(b));
    assert!(info.contains(&format!("\"well\":{{\"rate\":{}", eau::WELL_MAX)), "{info}");
}

#[test]
fn aquifers_are_hidden_patches_drawn_from_the_seed() {
    let mut w = game();
    eau::ensure(&mut w);
    let a = w.aquifer.clone();
    let dry = a.iter().filter(|&&v| v == 0).count();
    let rich = a.iter().filter(|&&v| v >= 3000).count();
    println!("{} mailles : {dry} sèches, {rich} riches", a.len());
    assert!(dry * 100 > a.len() * 30 && rich > 50, "des poches riches, beaucoup de sec : {dry} sèches, {rich} riches");
    // tirées de la graine : la même partie a les mêmes, une autre carte d'autres
    let mut v = game();
    eau::ensure(&mut v);
    assert!(v.aquifer == a);
    let mut o = World::new(&[777, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 0, RACE_SOUCHE as i32, RACE_INDUS as i32]);
    eau::ensure(&mut o);
    assert!(o.aquifer != a);
    // l'eau libre compte : une maille de lac est riche
    let lake = (0..w.map.h).flat_map(|y| (0..w.map.w).map(move |x| (x, y))).find(|&(x, y)| {
        (0..eau::CELL).all(|dy| (0..eau::CELL).all(|dx| w.map.inside(x + dx, y + dy) && w.map.height[w.map.idx(x + dx, y + dy)] < w.map.water_level))
    });
    if let Some((x, y)) = lake {
        let gw = (w.map.w + eau::CELL - 1) / eau::CELL;
        let c = ((y / eau::CELL + 1) * gw + x / eau::CELL + 1) as usize;
        assert!(w.aquifer[c] >= 4 * eau::PER_WATER_TILE, "maille d'un lac : {}", w.aquifer[c]);
    }
}

/// Un forage ne pousse pas seul : un semeur le creuse, même loin du terreau ; creusé, sa fiche dit ce qu'un puits
/// y tirerait. Construit en puits (payé par le réseau), il tire l'eau de la nappe et l'épuise.
#[test]
fn a_sower_digs_a_borehole_that_becomes_a_well() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    soak(&mut w, hx - 30, hy - 30, hx + 30, hy + 30, 2000);
    // loin du terreau : on peut creuser, mais il ne pousse pas seul
    let far = place_building(&mut w, 0, B_BOREHOLE, hx + 20, hy, 0).expect("forage hors du terreau");
    steps(&mut w, 400);
    assert_eq!(w.buildings[far].build, 0, "un forage ne pousse pas seul");
    // un semeur le creuse : environ 30 s
    let s = w.spawn_unit(U_SOWER, 0, (hx + 3) * TILE, (hy + 4) * TILE);
    order(&mut w, O_BUILD, &[0, B_BOREHOLE as i32, hx + 3, hy, 0, 1, s as i32]);
    let mut t = 0;
    while (0..w.buildings.len()).all(|b| !(w.buildings[b].alive && w.buildings[b].kind == B_BOREHOLE && w.buildings[b].x == hx + 3 && w.buildings[b].complete())) && t < 1200 {
        w.step(&[]);
        t += 1;
    }
    println!("forage creusé en {t} ticks");
    // il a creusé au contact du forage, pas de loin
    let (bx, by) = (hx + 3, hy);
    let sl = w.unit(s).unwrap();
    let near = ((w.units.x[sl] - (bx + 1) * TILE).pow(2) + (w.units.y[sl] - (by + 1) * TILE).pow(2)) as f64;
    assert!(near.sqrt() <= (5 * TILE / 2) as f64 + 64.0, "à {} cases du centre", near.sqrt() / TILE as f64);
    assert!((560..=760).contains(&t), "une trentaine de secondes : {t}");
    let bore = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_BOREHOLE && w.buildings[b].x == hx + 3).unwrap();
    let info = crate::render::info_building(&w, w.building_ref(bore));
    assert!(info.contains(&format!("\"well\":{{\"rate\":{}", eau::WELL_MAX)), "nappe riche : {info}");
    // le puits : payé par le réseau, il remplace le forage
    let net = w.buildings[h].net as usize;
    w.nets[net].seve = 500;
    let r = w.building_ref(bore) as i32;
    order(&mut w, O_UPGRADE, &[r]);
    assert!(w.buildings[bore].upgrade > 0 && w.nets[net].seve <= 420, "payé : {}", w.nets[net].seve);
    steps(&mut w, eau::WELL_TIME * 20 + 5);
    assert_eq!(w.buildings[bore].kind, B_WELL);
    w.nets[net].eau = 0;
    let before: u32 = w.drawn.iter().map(|d| d.1).sum();
    let t0 = w.tick;
    steps(&mut w, 400);
    // ce que la source de la graine-mère a versé pendant ce temps n'est pas tiré de la nappe
    let got = net_eau(&w, h) - gift(t0, w.tick);
    let want = (eau::WELL_MAX * 20 / 100) as i32;
    assert!((want - 1..=want + 1).contains(&got), "0,6 eau par seconde : {got}");
    assert_eq!((w.drawn.iter().map(|d| d.1).sum::<u32>() - before) as i32, got, "chaque goutte vient de la nappe");
    // hors du réseau (le forage lointain) : pas de puits
    let rf = w.building_ref(far) as i32;
    complete_building(&mut w, far);
    order(&mut w, O_UPGRADE, &[rf]);
    assert_eq!(w.buildings[far].upgrade, 0, "pas de réseau pour le payer");
}

/// Un puits se pose aussi sur un forage depuis le menu de construction : le semeur l'y plante, le forage devient un
/// puits (payé par le réseau, comme le bouton de sa fiche) ; pas sur un forage hors du terreau ni pas encore creusé.
#[test]
fn a_well_can_be_placed_on_a_borehole() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    let bore = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy, 0).unwrap();
    let far = place_building(&mut w, 0, B_BOREHOLE, hx + 20, hy, 0).unwrap();
    assert!(!crate::buildings::can_place(&w, 0, B_WELL, hx + 3, hy, 0), "pas encore creusé");
    complete_building(&mut w, bore);
    complete_building(&mut w, far);
    crate::buildings::rebuild_power(&mut w);
    assert!(crate::buildings::can_place(&w, 0, B_WELL, hx + 3, hy, 0), "sur le forage creusé, dans le réseau");
    assert!(!crate::buildings::can_place(&w, 0, B_WELL, hx + 4, hy, 0), "à cheval sur le forage : non");
    assert!(!crate::buildings::can_place(&w, 0, B_WELL, hx + 20, hy, 0), "hors du terreau : non");
    assert!(!crate::buildings::can_place(&w, 1, B_WELL, hx + 3, hy, 0), "pas sur le forage d'un autre");
    // le semeur va le planter
    let net = w.buildings[h].net as usize;
    w.nets[net].seve = 500;
    let s = w.spawn_unit(U_SOWER, 0, (hx + 8) * TILE, (hy + 6) * TILE);
    order(&mut w, O_BUILD, &[0, B_WELL as i32, hx + 3, hy, 0, 1, s as i32]);
    let mut t = 0;
    while w.buildings[bore].upgrade == 0 && t < 600 {
        w.step(&[]);
        t += 1;
    }
    assert!(w.buildings[bore].upgrade > 0 && w.nets[net].seve <= 425, "construction lancée et payée ({t} ticks, {} sève)", w.nets[net].seve);
    steps(&mut w, eau::WELL_TIME * 20 + 5);
    assert_eq!(w.buildings[bore].kind, B_WELL);
    assert!(w.unit(s).is_some_and(|k| w.units.cold[k].orders.is_empty()), "le semeur a fini");
}

/// Un forage devenu puits ne se laisse plus traverser, comme un puits posé directement, et une partie rechargée a la
/// même carte (avant le 31 décembre 2026, ses cases restaient franchissables jusqu'au rechargement, qui les bloquait :
/// un joueur reconnecté se désynchronisait).
#[test]
fn a_borehole_turned_well_blocks_like_a_well_and_reloads_the_same() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    let bore = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy, 0).unwrap();
    complete_building(&mut w, bore);
    crate::buildings::rebuild_power(&mut w);
    let (x, y) = (hx + 3, hy);
    assert_ne!(w.map.pass[w.map.idx(x, y)], 0, "un forage se traverse");
    w.buildings[bore].upgrade = 1;
    w.buildings[bore].wake = 0;
    let mut t = 0;
    while w.buildings[bore].kind != B_WELL && t < eau::WELL_TIME * 20 + 200 {
        w.step(&[]);
        t += 1;
    }
    assert_eq!(w.buildings[bore].kind, B_WELL, "devenu puits");
    steps(&mut w, 2);
    for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
        assert_eq!(w.map.pass[w.map.idx(x + dx, y + dy)], 0, "case ({}, {}) du puits bloquante", x + dx, y + dy);
    }
    assert_eq!(crate::diag::restore_gaps(&mut w), Vec::<String>::new(), "la partie rechargée a les mêmes données dérivées");
}

/// Un puits se pose au bord de l'eau (sur le terreau), pas ailleurs sans forage.
#[test]
fn wells_stand_on_the_shore_or_on_a_borehole() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    assert!(place_building(&mut w, 0, B_WELL, hx + 3, hy, 0).is_none(), "sur le terreau, loin de l'eau");
    // un étang au sud, au bord du terreau
    for y in hy + 5..hy + 10 {
        for x in hx - 2..hx + 6 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.water_level = 20;
    w.aquifer.clear();
    let b = place_building(&mut w, 0, B_WELL, hx, hy + 3, 0).expect("au bord de l'étang");
    complete_building(&mut w, b);
    crate::buildings::rebuild_power(&mut w);
    let (cx, cy) = w.buildings[b].center();
    eau::ensure(&mut w);
    assert!(eau::rate_at(&w, cx, cy, false) > 0, "l'étang la nourrit");
}

/// Deux puits voisins se partagent la même eau ; la nappe épuisée, ils ne tirent plus rien.
/// Le débit d'un forage creusé (ce qu'un puits y tirerait) et d'un puits se lit dans la scène : ‰ du plus fort dans
/// le tampon de rendu ; rien pendant le creusage.
#[test]
fn a_borehole_shows_its_flow_in_the_scene() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    eau::ensure(&mut w);
    for v in w.aquifer.iter_mut() {
        *v = 0;
    }
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 20, hy, 0).unwrap();
    let r = w.building_ref(b) as i32;
    let word = |w: &World| {
        let f = crate::render::render(w, 0, 0, w.map.w, w.map.h, 2, 0, false);
        f.windows(6).find(|k| k[0] == r && k[1] & 0xff == w.buildings[b].kind as i32).map(|k| k[5]).expect("forage dans l'image")
    };
    soak(&mut w, hx, hy - 20, hx + 40, hy + 20, 1000);
    assert_eq!(word(&w), 0, "pas encore creusé");
    complete_building(&mut w, b);
    assert_eq!(word(&w), 1000, "nappe riche : le plus fort débit");
    soak(&mut w, hx, hy - 20, hx + 40, hy + 20, 40);
    let (cx, cy) = w.buildings[b].center();
    let mid = word(&w);
    assert!(mid > 0 && mid < 1000 && mid == (eau::rate_at(&w, cx, cy, false) * 1000 / eau::WELL_MAX) as i32, "{mid}");
    soak(&mut w, hx, hy - 20, hx + 40, hy + 20, 0);
    assert_eq!(word(&w), 0, "sec");
    // le puits garde la même lecture
    soak(&mut w, hx, hy - 20, hx + 40, hy + 20, 40);
    w.buildings[b].kind = B_WELL;
    assert_eq!(word(&w), mid);
}

#[test]
fn wells_drain_their_surroundings() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    eau::ensure(&mut w);
    for v in w.aquifer.iter_mut() {
        *v = 0;
    }
    // nappe maigre : les deux puits, collés, se partagent la zone (eau::share_at) et tirent ensemble comme un seul
    soak(&mut w, hx - 8, hy - 8, hx + 10, hy + 10, 120);
    let a = place_building(&mut w, 0, B_WELL, hx + 3, hy, 0);
    assert!(a.is_none());
    // deux forages changés en puits, collés
    let mk = |w: &mut World, x: i32, y: i32| {
        let b = place_building(w, 0, B_BOREHOLE, x, y, 0).expect("forage");
        complete_building(w, b);
        w.buildings[b].kind = B_WELL;
        crate::buildings::rebuild_power(w);
        b
    };
    let p1 = mk(&mut w, hx + 3, hy);
    let (cx, cy) = w.buildings[p1].center();
    let start = eau::available(&w, cx, cy, false);
    let r1 = eau::rate_at(&w, cx, cy, false);
    let p2 = mk(&mut w, hx, hy + 3);
    let net = w.buildings[h].net as usize;
    w.nets[net].eau = 0;
    let mut last = 0;
    let mut got = 0;
    // une demi-heure (le réseau est vidé à mesure : plein, un puits ne tire plus)
    for _ in 0..36 {
        let t0 = w.tick;
        steps(&mut w, 1000);
        last = eau::rate_at(&w, cx, cy, false);
        got += w.nets[net].eau - gift(t0, w.tick);
        w.nets[net].eau = 0;
    }
    println!("eau alentour {start}, débit {r1} puis {last}, tirée {got}");
    assert!(got > 0 && last * 10 < r1 * 9, "la nappe baisse, lentement : {r1} puis {last}");
    assert!(eau::available(&w, cx, cy, false) < start, "la nappe alentour baisse");
    assert_eq!(w.drawn.iter().map(|d| d.1).sum::<u32>(), got as u32, "tirée de la nappe, goutte à goutte");
    assert!(w.buildings[p2].alive);
    // tout tiré : plus rien
    let total: u32 = w.aquifer.iter().sum();
    w.drawn = w.aquifer.iter().enumerate().filter(|&(_, &v)| v > 0).map(|(c, &v)| (c as u32, v)).collect();
    assert!(total > 0);
    w.nets[net].eau = 0;
    let t0 = w.tick;
    steps(&mut w, 400);
    assert_eq!(w.nets[net].eau, gift(t0, w.tick), "nappe vide : seule la source de la graine-mère coule");
}

/// Puits dont les zones se chevauchent : chaque maille commune est partagée, deux puits collés ne tirent pas plus
/// qu'un seul ; un puits assez loin garde tout son débit.
#[test]
fn overlapping_wells_share_their_zone() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 45);
    eau::ensure(&mut w);
    soak(&mut w, hx - 50, hy - 50, hx + 50, hy + 50, 20_000);
    let mk = |w: &mut World, x: i32, y: i32| {
        let b = place_building(w, 0, B_BOREHOLE, x, y, 0).expect("forage");
        complete_building(w, b);
        w.buildings[b].kind = B_WELL;
        crate::buildings::rebuild_power(w);
        b
    };
    let p1 = mk(&mut w, hx + 3, hy);
    assert_eq!(eau::well_rate(&w, p1), eau::WELL_MAX, "seul : tout son débit");
    let p2 = mk(&mut w, hx + 3, hy + 3);
    let (r1, r2) = (eau::well_rate(&w, p1), eau::well_rate(&w, p2));
    assert!(r1 <= eau::WELL_MAX * 6 / 10 && r2 <= eau::WELL_MAX * 6 / 10, "collés : à peu près la moitié chacun ({r1}, {r2})");
    let info = crate::render::info_building(&w, w.building_ref(p1));
    assert!(info.contains("\"share\":"), "la fiche dit la part : {info}");
    // ce qu'ils versent vraiment au réseau en 20 s : guère plus qu'un puits seul
    let net = w.buildings[h].net as usize;
    w.nets[net].eau = 0;
    let t0 = w.tick;
    steps(&mut w, 400);
    let got = w.nets[net].eau - gift(t0, w.tick);
    assert!(got <= (eau::WELL_MAX * 20 / 100) as i32 + 2, "deux puits collés : {got} eau en 20 s");
    // l'apport compté pour l'entretien (barre de l'eau, bots) est ce qu'ils tirent vraiment, partage compris
    assert_eq!(w.players[0].thirst.supply, eau::SOURCE * 60 + (r1 + r2) * 60, "apport de deux puits collés");
    // un troisième à l'écart : zone à lui, tout son débit, sans rien changer aux deux autres
    let p3 = mk(&mut w, hx + 3 + eau::WELL_SPREAD, hy);
    assert_eq!(eau::well_rate(&w, p3), eau::WELL_MAX, "à l'écart");
    assert_eq!(eau::well_rate(&w, p1), r1);
    // la fiche d'un forage creusé près d'un puits annonce le débit partagé
    let f = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy - 4, 0).expect("forage");
    complete_building(&mut w, f);
    assert!(eau::view(&w, f) < 700, "forage voisin d'un puits : {}", eau::view(&w, f));
}

/// Pas de double peine : les organismes ne coûtent plus d'eau (ils la boivent une fois nés) ; leurs œufs éclosent
/// dans un réseau sans eau.
#[test]
fn eggs_do_not_need_water() {
    let mut w = game();
    let (h, _, _) = base(&mut w, 20);
    for k in 0..UNITS.len() as u16 {
        assert!(!udef(k).cost.iter().any(|&(it, _)| it == EAU), "{} coûte de l'eau", udef(k).key);
    }
    let net = w.buildings[h].net as usize;
    w.nets[net].seve = 2000;
    w.nets[net].sels = 2000;
    w.nets[net].eau = 0;
    let r = w.building_ref(h) as i32;
    order(&mut w, O_FACTORY_QUEUE, &[r, U_GNAWER as i32, 1]);
    steps(&mut w, crate::ponte::incubation(U_GNAWER) + 200);
    let gnawers = (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_GNAWER).count();
    assert_eq!(gnawers, 6, "éclos sans eau");
}

/// La consommation d'eau d'une frondaison se règle de 0 à 200 % : plus elle boit, plus elle mange vite.
#[test]
fn leaves_drink_to_grow_faster() {
    // (sous le plafond du réseau, que la source de la graine-mère remplit aussi)
    let run = |pct: i32, water: i32| {
        let mut w = game();
        let (h, hx, hy) = base(&mut w, 30);
        let l = place_building(&mut w, 0, B_LEAVES, hx + 4, hy, 0).unwrap();
        complete_building(&mut w, l);
        crate::buildings::rebuild_power(&mut w);
        // réseau sec : une armée qui boit plus que la source, l'armée d'abord
        if water == 0 {
            for k in 0..10 {
                w.spawn_unit(U_SHELL, 0, (hx - 6 + k) * TILE, (hy - 5) * TILE);
            }
        }
        let r = w.building_ref(l) as i32;
        order(&mut w, O_WATER, &[pct, 1, r]);
        let net = w.buildings[h].net as usize;
        w.nets[net].eau = water;
        let made = w.players[0].produced[SEVE as usize];
        let t0 = w.tick;
        steps(&mut w, 2000);
        let drunk = water + gift(t0, w.tick) - w.nets[net].eau;
        ((w.players[0].produced[SEVE as usize] - made) as i32 - 100, drunk, eau::leaf_pct(&w.buildings[l]))
    };
    let (dry, d0, p0) = run(0, 600);
    let (normal, d1, _) = run(100, 600);
    let (full, d2, p2) = run(200, 600);
    let (thirsty, _, _) = run(200, 0);
    println!("sans eau {dry} ({d0}), 100 % {normal} ({d1}), 200 % {full} ({d2}), armée assoiffée {thirsty}");
    assert_eq!((p0, p2), (0, 200));
    assert_eq!(d0, 0, "à 0 %, elle ne boit pas");
    assert!((18..=22).contains(&d1) && (38..=42).contains(&d2), "0,2 puis 0,4 eau par seconde : {d1} {d2}");
    assert!(normal * 100 > dry * 135 && full * 100 > dry * 175, "+50 % puis +100 % : {dry} {normal} {full}");
    assert!((thirsty - dry).abs() * 10 <= dry, "l'armée a soif : elle ne boit pas, son rythme : {thirsty} contre {dry}");
}

/// L'eau tirée et les réserves d'eau se relisent ; une sauvegarde d'avant l'eau se lit encore.
#[test]
fn water_survives_save_and_old_saves_load() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    soak(&mut w, hx - 30, hy - 30, hx + 30, hy + 30, 3000);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy, 0).unwrap();
    complete_building(&mut w, b);
    w.buildings[b].kind = B_WELL;
    crate::buildings::rebuild_power(&mut w);
    steps(&mut w, 300);
    // (les nappes de ce test sont posées à la main : la partie relue les recalcule de la graine)
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert!(r.drawn == w.drawn && !w.drawn.is_empty());
    assert_eq!(net_eau(&r, h), net_eau(&w, h));
    eau::ensure(&mut r);
    r.aquifer.clone_from(&w.aquifer);
    for _ in 0..200 {
        assert_eq!(r.step(&[]), w.step(&[]));
    }
    // format 13 : tableaux d'objets à 31 cases ; les stocks d'une gare (à envoyer, puis reçus) sont élargis
    let mut old = game();
    old.players[0].produced[SEVE as usize] = 77;
    let st = (0..old.buildings.len()).find(|&b| old.buildings[b].alive).unwrap();
    let mut stash = vec![0u16; 2 * NUM_ITEMS_V13];
    stash[3] = 5;
    stash[NUM_ITEMS_V13 + 3] = 9;
    old.buildings[st].stash = stash;
    let bytes = crate::save::write(&old, 13, &[]);
    let back = crate::save::restore(&bytes).expect("format 13 relu");
    assert_eq!(back.players[0].produced[SEVE as usize], 77);
    assert_eq!(back.players[0].produced[EAU as usize], 0);
    let s = &back.buildings[st].stash;
    assert_eq!((s.len(), s[3], s[NUM_ITEMS + 3]), (2 * NUM_ITEMS, 5, 9));
}

// ---------- Entretien des organismes ----------

/// Joueur 0 de la Souche sans eau ni puits, `n` organismes `kind` sur son terreau ; (graine-mère, réseau, unités).
fn army(kind: u16, n: i32) -> (World, usize, usize, Vec<u32>) {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 20);
    crate::buildings::rebuild_power(&mut w);
    let net = w.buildings[h].net as usize;
    w.nets[net].eau = 0;
    // du sol mangé autour de la graine-mère : du terreau où ils guérissent, même bousculés
    w.soil = vec![0; (w.map.w * w.map.h) as usize];
    for y in hy - 10..hy + 13 {
        for x in hx - 10..hx + 13 {
            let i = w.map.idx(x, y);
            w.soil[i] = 1;
        }
    }
    w.soil_n = w.soil.iter().filter(|&&o| o != 0).count() as u32;
    w.terreau.clear();
    // au nord de la graine-mère
    let ids = (0..n).map(|k| w.spawn_unit(kind, 0, (hx - 2 + k % 5) * TILE + TILE / 2, (hy - 2 + k / 5 % 2) * TILE + TILE / 2)).collect();
    (w, h, net, ids)
}

fn hp_of(w: &World, id: u32) -> (i32, i32) {
    let s = w.unit(id).expect("vivant");
    (w.units.hp[s], w.max_hp(s))
}

/// Chaque organisme boit selon sa taille, comme le carré de son rayon (un rongeur UPKEEP_AT_R centièmes par minute) ;
/// la Reine, les semeurs, les œufs et les chrysalides ne boivent pas.
#[test]
fn organisms_drink_by_size() {
    let r = eau::UPKEEP_AT_R;
    assert_eq!(eau::thirst_of(U_GNAWER), r, "le rongeur, rayon 90 : la référence");
    assert_eq!(eau::thirst_of(U_SHELL), r * 200 * 200 / (90 * 90), "une carapace (rayon 200) : près de cinq rongeurs");
    assert_eq!(eau::thirst_of(U_SPITTER), r * 130 * 130 / (90 * 90));
    assert_eq!(eau::thirst_of(U_BEHEMOTH), r * 64, "un Béhémoth (rayon 720) : 64 rongeurs");
    for k in [U_QUEEN, U_SOWER, U_EGG_S, U_EGG_L, U_CHRYSALIS, U_CHRYSALIS_L, 0] {
        assert_eq!(eau::thirst_of(k), 0, "{} ne boit pas", udef(k).key);
    }
    // bêtes des nids greffés : pas de la Souche
    assert!((0..UNITS.len() as u16).filter(|&k| crate::souche::is_beast(k)).all(|k| eau::thirst_of(k) == 0));
    // le besoin du joueur est la somme : 30 rongeurs boivent 30 fois plus, pris dans ses réseaux
    let (mut w, _, net, _) = army(U_GNAWER, 30);
    w.nets[net].eau = 800;
    steps(&mut w, 40);
    assert_eq!(w.players[0].thirst.need, 30 * r);
    let (t0, e0, c0) = (w.tick, w.nets[net].eau, w.players[0].consumed[EAU as usize]);
    steps(&mut w, 1200);
    let drunk = e0 + gift(t0, w.tick) - w.nets[net].eau;
    let want = (30 * r / 100) as i32;
    assert!((want - 1..=want + 1).contains(&drunk), "{want} eau en une minute : {drunk}");
    assert_eq!((w.players[0].consumed[EAU as usize] - c0) as i32, drunk, "comptée dans la consommation");
    assert_eq!(w.players[0].thirst.dry, 0);
}

/// Chaque graine-mère poussée a une source qui ne s'épuise jamais, de quoi entretenir une petite armée sans aucun puits
/// (une dizaine de rongeurs) ; l'apport du joueur la compte, avec ses puits.
#[test]
fn each_seed_heart_has_a_spring() {
    let n = 10;
    assert!(n * eau::UPKEEP_AT_R < eau::SOURCE * 60, "dix rongeurs vivent de la source");
    let (mut w, h, net, _) = army(U_GNAWER, n as i32);
    let drawn = w.drawn.clone();
    let t0 = w.tick;
    steps(&mut w, 20 * 600);
    let t = w.players[0].thirst;
    assert_eq!((t.supply, t.need), (eau::SOURCE * 60, n * eau::UPKEEP_AT_R));
    assert_eq!(t.dry, 0, "dix rongeurs vivent de la source seule");
    // dix minutes : la source a versé, les rongeurs ont bu, il en reste
    assert_eq!(gift(t0, w.tick), (eau::SOURCE * 6) as i32);
    let left = w.nets[net].eau - (eau::SOURCE * 6 - n * eau::UPKEEP_AT_R / 10) as i32;
    assert!((-1..=1).contains(&left), "il en reste ce que les rongeurs n'ont pas bu : {left}");
    assert!(w.drawn == drawn, "la source ne tire rien des nappes");
    // un puits ajoute son débit à l'apport
    let (mw, mh) = (w.map.w, w.map.h);
    soak(&mut w, 0, 0, mw - 1, mh - 1, 3000);
    let (hx, hy) = (w.buildings[h].x, w.buildings[h].y);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 4, hy + 4, 0).unwrap();
    complete_building(&mut w, b);
    w.buildings[b].kind = B_WELL;
    crate::buildings::rebuild_power(&mut w);
    steps(&mut w, 40);
    assert_eq!(w.players[0].thirst.supply, eau::SOURCE * 60 + eau::WELL_MAX * 60);
}

/// Un puits ne tire pas ce que son réseau, plein, ne garderait pas : la nappe ne s'épuise pas pour rien.
#[test]
fn a_full_network_spares_the_aquifer() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    soak(&mut w, hx - 30, hy - 30, hx + 30, hy + 30, 3000);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy, 0).unwrap();
    complete_building(&mut w, b);
    w.buildings[b].kind = B_WELL;
    crate::buildings::rebuild_power(&mut w);
    let net = w.buildings[h].net as usize;
    w.nets[net].eau = w.nets[net].store;
    let drawn: u32 = w.drawn.iter().map(|d| d.1).sum();
    steps(&mut w, 400);
    assert_eq!(w.drawn.iter().map(|d| d.1).sum::<u32>(), drawn, "réseau plein : rien de tiré");
    w.nets[net].eau = 0;
    steps(&mut w, 400);
    assert!(w.drawn.iter().map(|d| d.1).sum::<u32>() > drawn + 5, "de la place : il tire");
}

/// Plus d'eau : les organismes ont soif, puis, au-delà du délai de grâce (30 s), se dessèchent : plus de guérison,
/// 0,5 % de leurs PV par seconde, jamais sous 30 % (ils n'en meurent pas). L'eau revenue, le dessèchement s'arrête
/// aussitôt et ils guérissent de nouveau.
#[test]
fn thirst_dries_organisms_without_killing_them() {
    // dix carapaces boivent plus que la source n'en donne
    let (mut w, _, net, ids) = army(U_SHELL, 10);
    assert!(10 * eau::thirst_of(U_SHELL) > eau::SOURCE * 60);
    let max = hp_of(&w, ids[0]).1;
    steps(&mut w, 20 * 20);
    let t = w.players[0].thirst;
    assert!(t.need > t.supply && t.dry > 0, "besoin {} au-dessus de l'apport {}, à sec depuis {} s", t.need, t.supply, t.dry);
    assert_eq!(hp_of(&w, ids[0]).0, max, "pas encore de dessèchement");
    let info = crate::render::info_unit(&w, ids[0]);
    assert!(info.contains(&format!("\"thirst\":{{\"need\":{},", eau::thirst_of(U_SHELL))) && info.contains("\"drying\":false"), "{info}");
    // le délai de grâce passé, ils se dessèchent : un événement le dit (une fois), situé sur la graine-mère
    let mut evs = 0;
    for _ in 0..20 * 20 {
        w.step(&[]);
        evs += w.events.chunks(5).filter(|e| e[0] == eau::EV_WATER && e[3] == 0 && e[4] == 1).count();
    }
    assert!(w.players[0].thirst.drying() && evs == 1, "dessèchement annoncé une fois : {evs}");
    let (hp, _) = hp_of(&w, ids[0]);
    assert!(hp < max && hp > max * 85 / 100, "lentement : {hp} sur {max}");
    assert!(crate::render::info_unit(&w, ids[0]).contains("\"drying\":true"));
    // 0,5 % par seconde : en une minute, 30 % de perdus
    let before = hp_of(&w, ids[0]).0;
    steps(&mut w, 1200);
    let lost = before - hp_of(&w, ids[0]).0;
    assert_eq!(lost, 60 * (max * eau::DRY_PERMIL / 1000), "0,5 % par seconde : {lost} sur {max}");
    // jamais la mort : un long moment après, tous vivent, à 30 %
    steps(&mut w, 20 * 300);
    for &id in &ids {
        assert_eq!(hp_of(&w, id).0, max * eau::DRY_FLOOR / 100, "au plancher, en vie");
    }
    // l'eau revient : la seconde suivante, plus de manque, et ils guérissent sur le terreau
    w.nets[net].eau = 5000;
    steps(&mut w, 25);
    assert_eq!(w.players[0].thirst.dry, 0);
    let low = hp_of(&w, ids[0]).0;
    steps(&mut w, 200);
    assert!(hp_of(&w, ids[0]).0 > low, "ils guérissent de nouveau");
}

/// Pendant le délai de grâce, un organisme blessé guérit encore ; desséché, il ne guérit plus, et un organisme déjà
/// sous le plancher n'y est ni remonté ni enfoncé.
#[test]
fn drying_stops_healing_and_spares_the_wounded() {
    let (mut w, _, _, ids) = army(U_SHELL, 10);
    let max = hp_of(&w, ids[1]).1;
    let s = w.unit(ids[1]).unwrap();
    w.units.hp[s] = max / 10;
    steps(&mut w, 20 * 5);
    assert!(hp_of(&w, ids[1]).0 > max / 10, "pendant le délai de grâce, il guérit");
    steps(&mut w, 20 * 30);
    assert!(w.players[0].thirst.drying());
    let s = w.unit(ids[1]).unwrap();
    w.units.hp[s] = max / 10;
    steps(&mut w, 20 * 60);
    assert_eq!(hp_of(&w, ids[1]).0, max / 10, "ni guérison, ni perte sous le plancher");
}

/// Le manque d'eau se relit : la partie relue continue à l'identique (délai de grâce, dessèchement) ; une sauvegarde
/// d'avant l'entretien (format 16) se lit sans manque.
#[test]
fn thirst_survives_save() {
    let (mut w, _, _, _) = army(U_SHELL, 10);
    steps(&mut w, 20 * 25);
    let t = w.players[0].thirst;
    assert!(t.dry > 0 && t.rest > 0);
    let mut r = crate::save::restore(&crate::save::snapshot(&w)).expect("relue");
    assert_eq!(r.players[0].thirst, t);
    eau::ensure(&mut r);
    r.aquifer.clone_from(&w.aquifer);
    for _ in 0..20 * 20 {
        assert_eq!(r.step(&[]), w.step(&[]));
    }
    assert!(r.players[0].thirst.drying());
    let old = crate::save::restore(&crate::save::write(&w, 16, &[])).expect("format 16 relu");
    assert_eq!(old.players[0].thirst, eau::Thirst::default());
}

/// Démo `?demo=soif` : l'armée de la Souche se dessèche dès le premier passage, sans mourir.
#[test]
fn thirst_demo_dries_at_once() {
    let mut w = crate::stress::soif_demo();
    let army: Vec<usize> = (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.owner[s] == 0 && eau::thirst_of(w.units.kind[s]) > 0).collect();
    assert_eq!(army.len(), 28);
    let before: i32 = army.iter().map(|&s| w.units.hp[s]).sum();
    let mut ev = false;
    for _ in 0..60 {
        w.step(&[]);
        ev |= w.events.chunks(5).any(|e| e[0] == eau::EV_WATER && e[3] == 0 && e[4] == 1);
    }
    assert!(w.players[0].thirst.drying() && ev, "dessèchement et son message");
    assert!(army.iter().map(|&s| w.units.hp[s]).sum::<i32>() < before);
    assert!(army.iter().all(|&s| w.units.alive[s]));
}

/// Un réseau refait souvent (des racines posées sans cesse) ne fait pas tourner plus vite les organes de la Souche :
/// un puits tire 0,6 eau par seconde, pas une fois de plus à chaque réseau refait (avant, quatre fois plus).
#[test]
fn rebuilding_the_network_does_not_speed_up_organs() {
    let mut w = game();
    let (h, hx, hy) = base(&mut w, 30);
    soak(&mut w, hx - 30, hy - 30, hx + 30, hy + 30, 3000);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx + 3, hy + 4, 0).unwrap();
    complete_building(&mut w, b);
    w.buildings[b].kind = B_WELL;
    crate::buildings::rebuild_power(&mut w);
    let net = w.buildings[h].net as usize;
    w.nets[net].eau = 0;
    steps(&mut w, 40);
    let p0 = w.players[0].produced[EAU as usize];
    let t0 = w.tick;
    for _ in 0..240 {
        // une racine posée toutes les 5 ticks : le réseau est refait à chaque fois
        w.power_dirty = true;
        steps(&mut w, 5);
    }
    let got = (w.players[0].produced[EAU as usize] - p0) as i32 - gift(t0, w.tick);
    let want = (eau::WELL_MAX * 60 / 100) as i32;
    assert!((want - 1..=want + 1).contains(&got), "une minute : {want} eau, pas quatre fois plus : {got}");
}

/// Mers : une étendue d'eau qui touche le bord de la carte, ou qui couvre plus de 1/SEA_DIV de la carte ; les autres
/// sont des lacs.
#[test]
fn seas_touch_the_edge_or_are_large() {
    let mut w = game();
    let m = &mut w.map;
    m.water_level = 20;
    for h in m.height.iter_mut() {
        *h = 150;
    }
    let dig = |m: &mut crate::map::Map, x0: i32, y0: i32, x1: i32, y1: i32| {
        for y in y0..y1 {
            for x in x0..x1 {
                let i = m.idx(x, y);
                m.height[i] = 0;
            }
        }
    };
    // un lac de 10 × 10, un bras de mer de 3 cases qui touche le bord, un grand lac (11 000 cases) et un lac d'autant
    // de cases que le seuil (10 485 : 4 % de la carte)
    assert_eq!((m.w * m.h) as usize / eau::SEA_DIV, 10_485);
    dig(m, 20, 20, 30, 30);
    dig(m, 0, 60, 3, 90);
    dig(m, 100, 100, 210, 200);
    dig(m, 100, 300, 204, 400);
    dig(m, 204, 300, 205, 385);
    let seas = eau::seas(m);
    let sea = |x: i32, y: i32| {
        let i = m.idx(x, y) as usize;
        seas[i >> 6] >> (i & 63) & 1 != 0
    };
    assert!(!sea(25, 25), "petit lac");
    assert!(sea(2, 75), "touche le bord");
    assert!(sea(150, 150), "grand lac : une mer");
    assert!(!sea(150, 350), "au seuil : un lac");
    assert!(!sea(200, 30), "terre");
}

/// Les cartes dessinées : l'océan qui les entoure est une mer, les oasis sont des lacs, le lac du Cratère (plus de 6 %
/// de la carte) est une mer.
#[test]
fn drawn_maps_have_seas_and_lakes() {
    let bodies = |id: usize| {
        let m = crate::cartes::generate(id, 7001, 512, 2);
        let seas = eau::seas(&m);
        let n = (m.w * m.h) as usize;
        let water = (0..n).filter(|&i| m.height[i] < m.water_level).count();
        let sea = (0..n).filter(|&i| seas[i >> 6] >> (i & 63) & 1 != 0).count();
        assert!(seas[0] & 1 != 0, "carte {id} : le coin est de l'océan");
        (water, sea)
    };
    let (water, sea) = bodies(8);
    assert!(sea < water && water - sea > 5000, "Oasis : lacs d'eau douce ({water}, {sea})");
    let (water, sea) = bodies(2);
    assert_eq!(sea, water, "Cratère : tout est mer");
}

/// Mer au sud de la graine-mère du joueur 0 (un bras d'eau relié au bord de la carte) ; renvoie (x, y) de son rivage
/// nord, à deux cases au sud de la graine-mère.
fn sea_south(w: &mut World, hx: i32, hy: i32) {
    for y in hy + 5..hy + 10 {
        for x in 0..hx + 6 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 0;
            w.map.update_pass(x, y);
        }
    }
    w.map.water_level = 20;
    w.aquifer.clear();
    eau::ensure(w);
}

/// Sans la Désalinisation, l'eau de mer ne compte pas : pas de puits sur le rivage, et un forage au bord de la mer ne
/// tire que la nappe ; avec elle, le puits se pose et tire la mer.
#[test]
fn sea_water_needs_desalination() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    sea_south(&mut w, hx, hy);
    assert!(eau::is_sea(&w, w.map.idx(hx, hy + 6)), "le bras d'eau touche le bord : une mer");
    // nappe sèche partout : seule la mer donne de l'eau
    let n = w.aquifer.len();
    for c in 0..n {
        w.aquifer[c] = w.salt[c];
    }
    assert!(place_building(&mut w, 0, B_WELL, hx, hy + 3, 0).is_none(), "rivage de la mer : pas de puits sans la Désalinisation");
    let (cx, cy) = ((hx + 1) * TILE, (hy + 4) * TILE);
    assert_eq!(eau::rate_at(&w, cx, cy, false), 0, "sans elle, la mer ne donne rien");
    assert_eq!(eau::rate_at(&w, cx, cy, true), eau::WELL_MAX, "avec elle, la mer donne tout");
    w.players[0].set_tech(T_S_DESALINATION);
    let b = place_building(&mut w, 0, B_WELL, hx, hy + 3, 0).expect("rivage de la mer, avec la Désalinisation");
    complete_building(&mut w, b);
    crate::buildings::rebuild_power(&mut w);
    assert_eq!(eau::well_rate(&w, b), eau::WELL_MAX);
    let before = net_eau(&w, b);
    steps(&mut w, 200);
    assert!(net_eau(&w, b) > before, "le puits tire la mer");
}

/// La fiche d'un forage au bord de la mer dit l'eau de mer qu'il ne peut pas tirer ; un joueur sans la Désalinisation
/// ne tire que l'eau douce, et l'eau déjà tirée par un autre puits est prise d'abord à l'eau douce.
#[test]
fn a_borehole_by_the_sea_shows_the_salt_water() {
    let mut w = game();
    let (_, hx, hy) = base(&mut w, 30);
    sea_south(&mut w, hx, hy);
    let b = place_building(&mut w, 0, B_BOREHOLE, hx, hy + 3, 0).expect("forage");
    complete_building(&mut w, b);
    let info = eau::info(&w, b);
    let sea: u32 = info.split("\"sea\":").nth(1).and_then(|s| s.trim_end_matches(['}', ' ']).parse().ok()).expect(&info);
    assert!(sea > 0, "{info}");
    let (cx, cy) = w.buildings[b].center();
    assert_eq!(eau::available(&w, cx, cy, true) - eau::available(&w, cx, cy, false), sea);
    w.players[0].set_tech(T_S_DESALINATION);
    assert!(eau::info(&w, b).contains("\"sea\":0}"), "avec la Désalinisation, rien de perdu");
    // une maille de mer à moitié tirée : sans la Désalinisation, son eau douce est partie la première
    let c = (0..w.aquifer.len() as u32).find(|&c| w.salt[c as usize] > 0 && w.aquifer[c as usize] > w.salt[c as usize]).expect("maille de rivage");
    let fresh = w.aquifer[c as usize] - w.salt[c as usize];
    w.drawn = vec![(c, fresh)];
    assert_eq!(eau::remaining(&w, c, false), 0);
    assert_eq!(eau::remaining(&w, c, true), w.salt[c as usize]);
}
