//! Tests du repli des hordes de la faune (repli.rs) : une horde qui a assez détruit ou trop perdu rentre, le joueur
//! attaqué a une trêve, la colonie se défend toujours, l'état survit à une sauvegarde.

use crate::buildings::{complete_building, place_building};
use crate::data::*;
use crate::fixed::TILE;
use crate::nature::*;
use crate::world::*;

fn params(np: usize, fauna: i32) -> Vec<i32> {
    let mut p = vec![4242, 512, 0, np as i32];
    for i in 0..np {
        p.extend_from_slice(&[i as i32, 0, 100, 100]);
    }
    p.push(fauna);
    p
}

/// Zone plate et vide, sans gisement.
fn clear(w: &mut World, x0: i32, y0: i32, x1: i32, y1: i32) {
    w.map.spots.retain(|s| !(s.x >= x0 - 2 && s.x <= x1 && s.y >= y0 - 2 && s.y <= y1));
    for y in y0..y1 {
        for x in x0..x1 {
            let i = w.map.idx(x, y);
            w.map.height[i] = 150;
            w.map.cliff[i] = 0;
            w.map.deposit[i] = 0;
            w.map.update_pass(x, y);
        }
    }
}

/// Nid en (200, 200) avec une grosse horde de mordeurs, et une usine de 30 dépôts du joueur 0 à 16-26 cases :
/// l'attaque est presque sûre. Renvoie le monde et les références des dépôts.
fn raid_scene(level: u8) -> (World, Vec<u32>) {
    let mut w = World::new(&params(1, level as i32));
    w.infinite_grid = true;
    let (sx, sy) = w.map.starts[0];
    assert!((sx - 201).abs() + (sy - 201).abs() > 100, "départ trop proche du nid de test");
    clear(&mut w, 150, 150, 260, 260);
    let i = found_nest(&mut w, 200, 200).expect("pose du nid");
    for _ in 0..12 {
        spawn_beast(&mut w, i, U_BEAST_M);
    }
    let mut depots = Vec::new();
    for k in 0..30 {
        let x = 216 + (k % 6) * 3;
        let y = 186 + (k / 6) * 3;
        let b = place_building(&mut w, 0, B_DEPOT, x, y, 0).expect("pose d'un dépôt");
        complete_building(&mut w, b);
        depots.push(w.building_ref(b));
    }
    (w, depots)
}

/// Joue jusqu'au départ d'une attaque sur le joueur 0 ; renvoie son indice dans `nature.raids`.
fn until_raid(w: &mut World, ticks: u32) -> Option<usize> {
    for _ in 0..ticks {
        w.step(&[]);
        if let Some(k) = w.nature.raids.iter().position(|r| r.state != RAID_EXPAND && r.state != RAID_RETURN && r.target == 0) {
            return Some(k);
        }
    }
    None
}

fn razed(w: &World, depots: &[u32]) -> usize {
    depots.iter().filter(|&&r| w.building(r).is_none()).count()
}

#[test]
fn a_horde_that_razed_enough_goes_home() {
    let (mut w, depots) = raid_scene(FAUNA_NORMAL);
    until_raid(&mut w, 6000).expect("aucune attaque malgré 30 dépôts près du nid");
    // la horde abat quelques dépôts, puis rentre : elle ne va pas au bout de l'usine
    let mut home = None;
    for _ in 0..7200 {
        w.step(&[]);
        if razed(&w, &depots) > 0 && w.nature.raids.iter().all(|r| r.state == RAID_RETURN || r.state == RAID_EXPAND) {
            home = Some(w.tick);
            break;
        }
    }
    let n = razed(&w, &depots);
    let (limit, _, _) = crate::repli::limits(FAUNA_NORMAL);
    assert!(home.is_some(), "la horde n'est pas rentrée ({n} dépôts abattus)");
    assert!(n >= limit as usize && n <= limit as usize + 3, "{n} dépôts abattus pour un seuil de {limit}");
    // et elle ne revient pas finir le travail : une minute plus tard, l'usine tient toujours
    for _ in 0..1200 {
        w.step(&[]);
    }
    assert!(razed(&w, &depots) <= limit as usize + 3, "la horde est revenue : {} dépôts abattus", razed(&w, &depots));
}

#[test]
fn a_horde_that_lost_half_of_its_beasts_goes_home() {
    let (mut w, _) = raid_scene(FAUNA_NORMAL);
    let k = until_raid(&mut w, 6000).expect("aucune attaque");
    let units = w.nature.raids[k].units.clone();
    assert!(units.len() >= 8, "horde de {}", units.len());
    // la moitié de la horde tombe sous le feu du joueur
    for &id in &units[..units.len() / 2] {
        let s = w.unit(id).unwrap();
        let hp = w.units.hp[s];
        crate::combat::damage_unit(&mut w, s, hp + 1, 0);
    }
    // (le repli se décide à l'assaut : on laisse d'abord finir le rassemblement, 160 ticks au plus, dont la durée
    // dépend du trajet des bêtes autour du nid)
    for _ in 0..200 {
        if w.nature.raids.iter().find(|r| r.units.iter().any(|id| units.contains(id))).is_none_or(|r| r.state != RAID_GATHER) {
            break;
        }
        w.step(&[]);
    }
    // dans les 40 ticks, elle se replie (elle peut même être déjà rentrée au nid à la fin)
    let mut state = RAID_GATHER;
    for _ in 0..40 {
        w.step(&[]);
        if let Some(r) = w.nature.raids.iter().find(|r| r.units.iter().any(|id| units.contains(id))) {
            state = r.state;
        }
        if state == RAID_RETURN {
            break;
        }
    }
    assert_eq!(state, RAID_RETURN, "la horde décimée continue l'attaque");
}

#[test]
fn a_raided_player_gets_a_truce() {
    let (mut w, depots) = raid_scene(FAUNA_NORMAL);
    until_raid(&mut w, 6000).expect("aucune attaque");
    for _ in 0..7200 {
        w.step(&[]);
        if razed(&w, &depots) > 0 && w.nature.raids.iter().all(|r| r.state == RAID_RETURN || r.state == RAID_EXPAND) {
            break;
        }
    }
    let back = w.tick;
    assert!(crate::repli::in_truce(&w, 0), "pas de trêve après le repli");
    // le nid se refait une horde pleine tout de suite : il ne repart pas pour autant avant la fin de la trêve
    let truce = crate::repli::truce_ticks(FAUNA_NORMAL);
    let mut again = None;
    while w.tick < back + truce + 6000 {
        if w.tick % 200 == 0 {
            let horde = w.nature.nests[0].horde.len();
            for _ in horde..20 {
                spawn_beast(&mut w, 0, U_BEAST_M);
            }
        }
        w.step(&[]);
        if w.nature.raids.iter().any(|r| r.state != RAID_EXPAND && r.state != RAID_RETURN && r.target == 0) {
            again = Some(w.tick);
            break;
        }
    }
    let t = again.expect("plus aucune attaque après la trêve");
    assert!(t >= back + truce, "nouvelle attaque {} s après le repli (trêve de {} s)", (t - back) / 20, truce / 20);
}

#[test]
fn a_colony_still_defends_itself_during_a_truce() {
    let (mut w, _) = raid_scene(FAUNA_NORMAL);
    w.nature.truce = vec![w.tick + crate::repli::truce_ticks(FAUNA_NORMAL); w.players.len()];
    w.step(&[]);
    // un robot du joueur sous trêve entre dans le territoire du nid : il est attaqué
    let robot = w.spawn_unit(U_LINE_ROBOT, 0, 210 * TILE, 201 * TILE);
    let s = w.unit(robot).unwrap();
    w.units.cold[s].stun = 400;
    for _ in 0..300 {
        w.step(&[]);
    }
    assert!(w.unit(robot).is_none_or(|s| w.units.hp[s] < udef(U_LINE_ROBOT).hp), "intrus ignoré pendant la trêve");
    // une artillerie lointaine qui pilonne le nid déclenche toujours sa contre-attaque
    let b = w.building(w.nature.nests[0].b).unwrap();
    let mut raided = false;
    for _ in 0..20 {
        w.hit_from = (245 * TILE, 201 * TILE);
        crate::combat::damage_building(&mut w, b, 300, 0);
        w.hit_from = (i32::MIN, 0);
        for _ in 0..40 {
            w.step(&[]);
        }
        if w.nature.raids.iter().any(|r| r.state <= RAID_ASSAULT && r.target == 0) {
            raided = true;
            break;
        }
    }
    assert!(raided, "pas de contre-attaque pendant la trêve");
}

#[test]
fn the_retreat_survives_a_snapshot() {
    let (mut w, _) = raid_scene(FAUNA_NORMAL);
    let k = until_raid(&mut w, 6000).expect("aucune attaque");
    // une horde qui a déjà mordu, et une trêve sur un joueur
    w.nature.raids[k].razed = 2;
    w.nature.raids[k].killed = 3;
    w.nature.truce = vec![w.tick + 5000; w.players.len()];
    let snap = crate::save::snapshot(&w);
    let mut b = crate::save::restore(&snap).expect("restore");
    assert_eq!(w.hash(), b.hash());
    let (r, rb) = (&w.nature.raids[k], &b.nature.raids[k]);
    assert_eq!((r.razed, r.killed, r.size), (rb.razed, rb.killed, rb.size));
    assert_eq!(w.nature.truce, b.nature.truce);
    for _ in 0..2400 {
        assert_eq!(w.step(&[]), b.step(&[]));
    }
}

#[test]
fn a_retreating_horde_bites_nothing_on_its_way_home() {
    let (mut w, depots) = raid_scene(FAUNA_NORMAL);
    let k = until_raid(&mut w, 6000).expect("aucune attaque");
    // la horde est au contact de l'usine et mord
    let hp = |w: &World| depots.iter().filter_map(|&r| w.building(r)).map(|b| w.buildings[b].hp as i64).sum::<i64>();
    let mut biting = false;
    for _ in 0..2400 {
        w.step(&[]);
        if w.nature.raids[k].state == RAID_ASSAULT && hp(&w) < 30 * bdef(B_DEPOT).hp as i64 {
            biting = true;
            break;
        }
    }
    assert!(biting, "la horde n'a pas mordu l'usine");
    // elle a assez détruit : elle se replie
    let (limit, _, _) = crate::repli::limits(FAUNA_NORMAL);
    w.nature.raids[k].razed = limit;
    let units = w.nature.raids[k].units.clone();
    for _ in 0..20 {
        w.step(&[]);
    }
    assert_eq!(w.nature.raids[k].state, RAID_RETURN, "pas de repli");
    // en route, ses bêtes ne visent plus rien d'elles-mêmes (Halte au feu) : une horde repliée qui traverse une base
    // ne la mord plus au passage
    for &id in &w.nature.raids[k].units {
        let s = w.unit(id).unwrap();
        assert_eq!(w.units.cold[s].stance, crate::postures::STANCE_CEASE, "bête repliée qui mord encore d'elle-même");
    }
    // plus aucune morsure : l'usine ne perd plus rien
    let before = hp(&w);
    for _ in 0..200 {
        w.step(&[]);
    }
    assert_eq!(hp(&w), before, "la horde repliée mord encore l'usine");
    // rentrées au nid, les bêtes mordent de nouveau ce qui entre dans le territoire
    for _ in 0..2400 {
        w.step(&[]);
    }
    let home: Vec<u32> = w.nature.nests[0].horde.iter().copied().filter(|id| units.contains(id)).collect();
    assert!(!home.is_empty(), "aucune bête rentrée");
    for id in home {
        let s = w.unit(id).unwrap();
        assert_eq!(w.units.cold[s].stance, crate::postures::STANCE_FIRE, "bête rentrée encore en Halte au feu");
    }
}

#[test]
fn a_counter_attack_during_a_truce_strikes_the_shooter_only() {
    let (mut w, depots) = raid_scene(FAUNA_NORMAL);
    // le joueur 0 est en trêve ; un poste isolé à 45 cases du nid le pilonne, son usine est 14 à 22 cases plus loin
    w.nature.truce = vec![w.tick + crate::repli::truce_ticks(FAUNA_NORMAL); w.players.len()];
    for &r in &depots {
        let b = w.building(r).unwrap();
        crate::buildings::remove_building(&mut w, b, false);
    }
    clear(&mut w, 240, 180, 275, 215);
    let post = place_building(&mut w, 0, B_DEPOT, 244, 199, 0).expect("poste");
    complete_building(&mut w, post);
    let mut field = Vec::new();
    for k in 0..12 {
        let b = place_building(&mut w, 0, B_DEPOT, 259 + (k % 4) * 3, 194 + (k / 4) * 3, 0).expect("usine");
        complete_building(&mut w, b);
        field.push(w.building_ref(b));
    }
    for _ in 0..40 {
        w.step(&[]);
    }
    let nest = w.building(w.nature.nests[0].b).unwrap();
    let mut launched = false;
    for _ in 0..20 {
        w.hit_from = (245 * TILE, 200 * TILE);
        crate::combat::damage_building(&mut w, nest, 300, 0);
        w.hit_from = (i32::MIN, 0);
        for _ in 0..40 {
            w.step(&[]);
        }
        if w.nature.raids.iter().any(|r| r.state <= RAID_ASSAULT && r.target == 0) {
            launched = true;
            break;
        }
    }
    assert!(launched, "pas de contre-attaque");
    for _ in 0..3600 {
        w.step(&[]);
        if w.nature.raids.iter().all(|r| r.state == RAID_RETURN || r.state == RAID_EXPAND) {
            break;
        }
    }
    let hurt = field.iter().filter(|&&r| w.building(r).is_none_or(|b| w.buildings[b].hp < bdef(B_DEPOT).hp)).count();
    assert_eq!(hurt, 0, "la contre-attaque est allée mordre l'usine ({hurt} dépôts touchés)");
}
