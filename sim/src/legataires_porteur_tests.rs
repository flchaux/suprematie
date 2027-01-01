//! Anciens : le vaisseau amiral, sa taille, ses armes, et les vaisseaux d'attaque de ses hangars (voir
//! legataires/porteur.rs).

use crate::data::*;
use crate::fixed::{dist, TILE};
use crate::legataires::porteur::*;
use crate::legataires::*;
use crate::orders::*;
use crate::postures::*;
use crate::units::{can_load, load_unit};
use crate::world::*;

fn order(w: &mut World, code: i32, args: &[i32]) {
    let mut o = vec![0, code, 0];
    o.extend_from_slice(args);
    o[0] = o.len() as i32 - 1;
    w.step(&o);
}

/// Partie à deux joueurs : le joueur 0 joue les Anciens, le joueur 1 les Industriels. Compte plein, énergie gratuite :
/// l'entretien et les boucliers ne manquent de rien.
fn game() -> World {
    let mut w = World::new(&[4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT as i32, 0]);
    w.place_start_buildings();
    w.players[0].purse[MASSE as usize] = 1000;
    w.players[0].purse[ENERGIE as usize] = 50_000;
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

/// Unité `kind` du joueur `p`, posée à (`dx`, `dy`) cases de la Cité, vers le milieu de la carte.
fn put(w: &mut World, kind: u16, p: u8, dx: i32, dy: i32) -> usize {
    let c = cite(w);
    let d = if w.units.x[c] < w.map.w * TILE / 2 { 1 } else { -1 };
    let id = w.spawn_unit(kind, p, w.units.x[c] + dx * d * TILE, w.units.y[c] + dy * TILE);
    slot_of(id)
}

/// Vaisseau amiral à (`dx`, 0) cases de la Cité, `n` vaisseaux d'attaque à bord.
fn carrier(w: &mut World, dx: i32, n: usize) -> usize {
    let a = put(w, U_L_AMIRAL, 0, dx, 0);
    for _ in 0..n {
        let t = put(w, U_L_LAME, 0, dx, 0);
        load_unit(w, a, t);
    }
    a
}

fn aboard(w: &World, a: usize) -> usize {
    w.units.cold[a].cargo.len()
}

/// Cible au sol qui tient, à (`dx`, `dy`) cases de la Cité.
fn dummy(w: &mut World, dx: i32, dy: i32) -> usize {
    let e = put(w, U_LIGHT_TANK, 1, dx, dy);
    w.units.hp[e] = 1_000_000;
    e
}

fn lames(w: &World) -> Vec<usize> {
    (0..w.units.alive.len()).filter(|&s| w.units.alive[s] && w.units.kind[s] == U_L_LAME).collect()
}

fn apart(w: &World, a: usize, b: usize) -> i32 {
    dist(w.units.x[a], w.units.y[a], w.units.x[b], w.units.y[b])
}

#[test]
fn the_flagship_is_enormous_and_costs_a_fortune() {
    let d = udef(U_L_AMIRAL);
    let prisme = udef(U_L_PRISME);
    // le plus solide des vaisseaux volants et celui qui vole le plus haut ; seul le cuirassé stellaire est plus long (tailles
    // choisies par l'utilisateur)
    for (k, u) in UNITS.iter().enumerate() {
        if k as u16 != U_L_AMIRAL && !u.commander && u.layer == Layer::Air {
            assert!(d.hp > u.hp && d.altitude > u.altitude, "{} ({} PV, à {}) fait de l'ombre au vaisseau amiral ({} PV, à {})", u.key, u.hp, u.altitude, d.hp, d.altitude);
            assert!(d.radius > u.radius || k as u16 == U_STAR_CRUISER, "{} (rayon {}) est plus gros que le vaisseau amiral (rayon {})", u.key, u.radius, d.radius);
        }
    }
    assert_eq!((d.radius, udef(U_STAR_CRUISER).radius), (2600 * 7 / 10, 1300 * 3 / 2));
    let price = |c: &[(u8, u16)]| c.iter().map(|&(_, n)| n as i32).sum::<i32>();
    assert!(price(d.cost) >= 6 * price(prisme.cost), "au moins six croiseurs : {}", price(d.cost));
    assert!(d.build >= 3 * prisme.build);
    assert_eq!(energie::unit_upkeep_pm(U_L_AMIRAL), 48_000, "48 E par seconde d'entretien");
}

/// La portée d'un tir compte la taille de la cible : sa coque de 7 cases de rayon se touche de loin. Il voit pourtant tout
/// ce qui se déplace et peut le toucher, et ses drones l'atteignent (avant, un croiseur antiaérien le détruisait hors de sa
/// vue, sans rien craindre).
#[test]
fn it_sees_and_reaches_whatever_moves_and_can_hit_it() {
    let d = udef(U_L_AMIRAL);
    for u in UNITS.iter().filter(|u| u.key != d.key && u.speed > 0) {
        let Some(range) = u.weapons.iter().map(|&i| &WEAPONS[i as usize]).filter(|g| g.mask & M_AIR != 0).map(|g| g.range).max() else { continue };
        let from = range * TILE + d.radius;
        assert!(d.vision.min(GUARD) * TILE >= from, "{} le touche à {} cases", u.key, from / TILE);
    }
}

/// Choisis par l'utilisateur : 12 000 M (et le double d'énergie) et 12 minutes sans dalle de hangars. Quatre dalles de
/// hangars ramènent la fabrication à 6 minutes ; le prix se paie en entier pendant ce temps.
#[test]
fn it_is_built_in_twelve_minutes_or_six_with_four_slabs_of_hangars() {
    assert_eq!(udef(U_L_AMIRAL).cost, [(MASSE, 12_000), (ENERGIE, 24_000)]);
    // (secondes de fabrication, masse dépensée)
    let build = |hangars: usize| {
        let mut w = game();
        w.players[0].set_tech(T_L_AMIRAL);
        let c = cite(&w);
        let mut slots = vec![batiments::HANGARS; hangars];
        slots.push(batiments::DOCK);
        batiments::set_slots(&mut w, c, &slots);
        let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK && w.buildings[b].owner == 0).unwrap();
        let r = w.building_ref(dock) as i32;
        let (start, spent) = (w.tick, w.players[0].consumed[MASSE as usize]);
        order(&mut w, O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
        while !(0..w.units.alive.len()).any(|s| w.units.alive[s] && w.units.kind[s] == U_L_AMIRAL) {
            assert!(w.tick - start < 15_000, "toujours pas sorti");
            w.players[0].purse[MASSE as usize] = 1000;
            w.players[0].purse[ENERGIE as usize] = 2000;
            w.step(&[]);
        }
        ((w.tick - start) / 20, w.players[0].consumed[MASSE as usize] - spent)
    };
    assert_eq!(build(0), (720, 12_000));
    assert_eq!(build(4), (360, 12_000));
}

#[test]
fn its_four_kinds_of_guns_each_take_their_own_target() {
    let d = udef(U_L_AMIRAL);
    assert!(d.weapons.len() >= 30 && d.weapons.len() <= MAX_GUNS, "{} canons", d.weapons.len());
    let mut kinds = d.weapons.to_vec();
    kinds.dedup();
    assert_eq!(kinds.len(), MAX_WEAPON_KINDS, "les canons d'une même arme se suivent");
    let mut w = game();
    let a = carrier(&mut w, 90, 0);
    // un char tout près et un avion plus loin : seules les armes antiaériennes prennent l'avion, les batteries et les
    // canons de flanc le char
    let tank = dummy(&mut w, 100, 0);
    let plane = put(&mut w, U_L_POINTE, 1, 90, 30);
    w.units.hp[plane] = 1_000_000;
    steps(&mut w, 12);
    let c = &w.units.cold[a];
    let on = |i: usize| crate::combat::kind_target(c, i);
    let (tid, pid) = (w.unit_id(tank), w.unit_id(plane));
    assert_eq!([on(0), on(1), on(2)], [tid, tid, tid], "rayon, batteries et canons de flanc : le char");
    assert_eq!(on(3), pid, "l'antiaérien : l'avion");
    // chaque canon a tiré, de sa propre bouche
    let me = w.unit_id(a);
    let mut fired = [false; MAX_GUNS];
    for _ in 0..100 {
        w.step(&[]);
        for p in w.projectiles.iter().filter(|p| p.src == me && p.weapon as usize != W_DRONE) {
            fired[p.gun as usize] = true;
        }
    }
    let n = d.weapons.len();
    assert_eq!(fired[1..n].iter().filter(|&&f| f).count(), n - 1, "tous les canons tirent : {fired:?}");
}

#[test]
fn it_leaves_the_hangars_with_attack_ships_aboard() {
    let mut w = game();
    w.players[0].set_tech(T_L_AMIRAL);
    w.players[0].set_tech(T_L_AIGUILLES);
    let c = cite(&w);
    let mut slots = batiments::classic(18);
    slots[17] = batiments::DOCK;
    batiments::set_slots(&mut w, c, &slots);
    let dock = (0..w.buildings.len()).find(|&b| w.buildings[b].alive && w.buildings[b].kind == B_CITE_DOCK && w.buildings[b].owner == 0).unwrap();
    let r = w.building_ref(dock) as i32;
    order(&mut w, O_FACTORY_QUEUE, &[r, U_L_AMIRAL as i32, 1]);
    let k = cite_of(&w, c).unwrap();
    // il ne manque à sa fabrication qu'un instant (le compte paie la suite)
    for _ in 0..2_000 {
        w.players[0].purse[MASSE as usize] = 1000;
        w.players[0].purse[ENERGIE as usize] = 2000;
        w.cites[k].drones = 14;
        w.buildings[dock].progress = w.buildings[dock].progress.max((udef(U_L_AMIRAL).build as u32 * 20 - 40) * crate::buildings::RECIPE_SCALE);
        w.step(&[]);
        if (0..w.units.alive.len()).any(|s| w.units.alive[s] && w.units.kind[s] == U_L_AMIRAL) {
            break;
        }
    }
    let a = (0..w.units.alive.len()).find(|&s| w.units.alive[s] && w.units.kind[s] == U_L_AMIRAL).expect("sorti des hangars");
    assert_eq!(aboard(&w, a), CREW, "ses vaisseaux d'attaque sont compris dans le prix");
    assert_eq!(lames(&w).len(), CREW);
    assert!(lames(&w).iter().all(|&s| w.units.cold[s].carried_by == w.unit_id(a) && w.units.owner[s] == 0));
    // ses drones aussi, et ceux de ses vaisseaux d'attaque : rien n'est pris au stock de la Cité
    assert_eq!(w.units.cold[a].rack, munitions::AMIRAL_DRONES);
    assert!(lames(&w).iter().all(|&s| w.units.cold[s].rack == 2));
    assert_eq!(w.cites[k].drones, 14);
    // l'administration le fait apparaître de même
    let n = lames(&w).len();
    crate::admin::spawn(&mut w, U_L_AMIRAL as i32, 0, 200 * TILE, 200 * TILE, 1);
    assert_eq!(lames(&w).len(), n + CREW);
    let b = (0..w.units.alive.len()).find(|&s| s != a && w.units.alive[s] && w.units.kind[s] == U_L_AMIRAL).unwrap();
    assert_eq!(w.units.cold[b].rack, munitions::AMIRAL_DRONES);
}

/// Secondes que met la fabrication à bord de `a` pour ranger un drone de plus.
fn drone_secs(w: &mut World, a: usize) -> u32 {
    let (n, t) = (w.units.cold[a].rack, w.tick);
    while w.units.cold[a].rack == n {
        steps(w, 1);
        assert!(w.tick - t < 20 * 60, "aucun drone en une minute");
    }
    (w.tick - t).div_ceil(20)
}

/// Demandé par l'utilisateur : le vaisseau amiral fabrique ses drones comme la Cité, au même prix, payé sur le compte.
#[test]
fn it_makes_its_own_drones_wherever_it_is() {
    let mut w = game();
    // loin de la Cité, hors de tout lien ; la recherche Drones n'est pas faite (menu d'administration)
    let a = carrier(&mut w, 150, 0);
    let far = put(&mut w, U_L_PRISME, 0, 150, 40);
    assert!(!lien::inside(&w, a));
    drone_secs(&mut w, a);
    // les forges d'une Cité au mieux : 20 points par seconde sur 200
    assert_eq!(drone_secs(&mut w, a), 10);
    w.players[0].set_tech(T_L_ESSAIMS);
    drone_secs(&mut w, a);
    assert_eq!(drone_secs(&mut w, a), 8, "Production de drones doublée");
    assert_eq!(w.units.cold[far].rack, 0, "le croiseur, lui, se recharge près de la Cité");
    // le prix d'un drone de la Cité
    let m = w.players[0].consumed[MASSE as usize];
    drone_secs(&mut w, a);
    assert_eq!(w.players[0].consumed[MASSE as usize] - m, munitions::DRONE_M as u32);
    // soute pleine : la fabrication s'arrête
    w.units.cold[a].rack = munitions::rack(&w, 0, U_L_AMIRAL);
    let m = w.players[0].consumed[MASSE as usize];
    steps(&mut w, 20 * 20);
    assert_eq!((w.units.cold[a].rack, w.players[0].consumed[MASSE as usize]), (48, m));
    assert!(munitions::forge_info(&w, a).ends_with(&format!("\"block\":{}}}", munitions::BLOCK_FULL)));
}

#[test]
fn its_drones_wait_for_the_account_or_the_player() {
    let mut w = game();
    let a = carrier(&mut w, 150, 0);
    let id = w.unit_id(a) as i32;
    let block = |w: &World| munitions::ship_block(w, a);
    let spent = |w: &World| w.players[0].consumed[MASSE as usize] as i32;
    // sans masse (le cœur de la Cité en rapporte un peu), le drone prêt attend d'être payé
    for _ in 0..20 * 15 {
        w.players[0].purse[MASSE as usize] = 0;
        steps(&mut w, 1);
    }
    assert_eq!((w.units.cold[a].rack, spent(&w), block(&w)), (0, 0, munitions::BLOCK_MASSE));
    w.players[0].purse[MASSE as usize] = munitions::DRONE_M;
    steps(&mut w, 20);
    assert_eq!((w.units.cold[a].rack, spent(&w)), (1, munitions::DRONE_M));
    // en pause : rien n'avance, rien n'est payé, et le drone en cours garde son avancement
    w.players[0].purse[MASSE as usize] = 1000;
    steps(&mut w, 20 * 4);
    order(&mut w, O_L_RACK, &[munitions::RACK_PAUSE, 1, id]);
    let done = w.units.cold[a].rack_work;
    assert!(done > 0);
    steps(&mut w, 20 * 15);
    assert_eq!((w.units.cold[a].rack_work, w.units.cold[a].rack, block(&w)), (done, 1, munitions::BLOCK_PAUSE));
    assert_eq!(spent(&w), munitions::DRONE_M);
    // la pause se sauvegarde ; une sauvegarde d'avant repart en marche, de zéro
    let r = crate::save::restore(&crate::save::snapshot(&w)).unwrap();
    assert_eq!((r.units.cold[a].rack_work, r.units.cold[a].rack_pause), (done, true));
    assert_eq!(r.hash(), w.hash());
    let r = crate::save::restore(&crate::save::write(&w, 67, &[])).unwrap();
    assert_eq!((r.units.cold[a].rack_work, r.units.cold[a].rack_pause, r.units.cold[a].rack), (0, false, 1));
    // relancée ; un croiseur n'a pas ce réglage
    let prisme = put(&mut w, U_L_PRISME, 0, 150, 40);
    let ids = [munitions::RACK_PAUSE, 1, w.unit_id(prisme) as i32];
    order(&mut w, O_L_RACK, &ids);
    assert!(!w.units.cold[prisme].rack_pause);
    order(&mut w, O_L_RACK, &[munitions::RACK_MAKE, 1, id]);
    steps(&mut w, 20 * 10);
    assert_eq!(w.units.cold[a].rack, 2);
}

/// Il tire ses drones à GUARD cases, plus loin que ses canons, et pas à 30 cases comme les autres vaisseaux.
#[test]
fn it_launches_its_drones_from_afar() {
    let mut w = game();
    let a = carrier(&mut w, 60, 0);
    let prisme = put(&mut w, U_L_PRISME, 0, 60, 0);
    w.units.cold[a].rack = 10;
    w.units.cold[prisme].rack = 6;
    let e = dummy(&mut w, 60 + GUARD - 1, 0);
    w.units.cold[e].stun = u16::MAX;
    for s in [a, prisme] {
        w.units.cold[s].stance = STANCE_CEASE;
    }
    steps(&mut w, 40);
    assert_eq!(w.units.cold[a].rack, 6, "deux par seconde");
    assert_eq!(w.units.cold[prisme].rack, 6, "le croiseur attend 30 cases");
    // le rendu les fait partir de la coque, orientée comme au tir
    assert!(w.projectiles.iter().any(|p| p.weapon as usize == W_DRONE && p.face == w.units.facing[a]));
}

/// Ses vaisseaux d'attaque reprennent leurs drones dans sa soute quand ils sont à bord, et là seulement.
#[test]
fn its_attack_ships_rearm_from_its_stock() {
    let mut w = game();
    let a = carrier(&mut w, 150, 3);
    let out = put(&mut w, U_L_LAME, 0, 150, 12);
    w.units.cold[a].rack_pause = true;
    w.units.cold[a].rack = 5;
    steps(&mut w, 20 * 3);
    let mut racks: Vec<u8> = w.units.cold[a].cargo.iter().map(|&id| w.units.cold[slot_of(id)].rack).collect();
    racks.sort_unstable();
    assert_eq!((w.units.cold[a].rack, racks), (0, vec![1, 2, 2]), "un par seconde chacun, jusqu'au dernier");
    assert_eq!(w.units.cold[out].rack, 0, "celui qui vole à côté ne prend rien");
}

#[test]
fn only_attack_ships_of_its_player_come_aboard() {
    let mut w = game();
    let a = carrier(&mut w, 90, 0);
    let (lame, chasseur, char, theirs) = (put(&mut w, U_L_LAME, 0, 95, 0), put(&mut w, U_L_POINTE, 0, 95, 3), put(&mut w, U_L_ARPENTEUR, 0, 95, 6), put(&mut w, U_L_LAME, 1, 95, 9));
    assert!(can_load(&w, a, lame));
    assert!(!can_load(&w, a, chasseur) && !can_load(&w, a, char) && !can_load(&w, a, theirs));
    // PLACES places, pas une de plus
    for _ in 0..PLACES + 2 {
        let t = put(&mut w, U_L_LAME, 0, 90, 0);
        load_unit(&mut w, a, t);
    }
    assert_eq!(aboard(&w, a), PLACES);
    assert_eq!(udef(U_L_AMIRAL).carry, 0, "le client pose au sol les transports qui débarquent, pas lui");
}

#[test]
fn it_launches_its_ships_at_the_enemy_and_takes_them_back_when_it_is_over() {
    let mut w = game();
    let a = carrier(&mut w, 90, 6);
    steps(&mut w, 100);
    assert_eq!(aboard(&w, a), 6, "sans ennemi, ils restent à bord");
    // un ennemi au sol à 40 cases : ils partent l'un après l'autre
    let e = dummy(&mut w, 130, 0);
    steps(&mut w, 24);
    let left = aboard(&w, a);
    assert!((1..6).contains(&left), "un par un : encore {left} à bord");
    steps(&mut w, 60);
    assert_eq!(aboard(&w, a), 0, "tous partis");
    // ils vont se battre et tirent
    let hp = w.units.hp[e];
    steps(&mut w, 200);
    for s in lames(&w) {
        assert!(apart(&w, s, e) <= (WEAPONS[W_L_LAME].range + 1) * TILE, "à portée de l'ennemi");
    }
    assert!(w.units.hp[e] < hp);
    // l'ennemi disparu, ils rentrent
    w.units.hp[e] = 0;
    w.dead_units.push(e as u32);
    steps(&mut w, 100);
    assert_eq!(aboard(&w, a), 0, "ils attendent d'abord un moment");
    steps(&mut w, 500);
    assert_eq!(aboard(&w, a), 6, "puis rentrent tous");
}

#[test]
fn the_player_keeps_them_out_or_aboard() {
    let mut w = game();
    let a = carrier(&mut w, 90, 4);
    let id = w.unit_id(a) as i32;
    // en vol : dehors même sans ennemi, en escorte autour de lui, et ils le suivent
    order(&mut w, O_L_HANGAR, &[HG_OUT, 1, id]);
    steps(&mut w, 200);
    assert_eq!(aboard(&w, a), 0);
    let near = |w: &World| lames(w).iter().all(|&s| apart(w, s, a) <= 16 * TILE);
    assert!(near(&w));
    w.units.x[a] += 40 * TILE;
    steps(&mut w, 200);
    assert!(near(&w), "ils le suivent");
    // à bord : ils rentrent et y restent, ennemi ou pas
    dummy(&mut w, 150, 0);
    order(&mut w, O_L_HANGAR, &[HG_IN, 1, id]);
    steps(&mut w, 300);
    assert_eq!(aboard(&w, a), 4);
    // « Décharger » les met dehors
    order(&mut w, O_UNLOAD, &[0, 0, 0, 1, id]);
    steps(&mut w, 100);
    assert_eq!((aboard(&w, a), w.units.cold[a].hangar[0]), (0, HG_OUT as u32));
    // réglage inconnu : rien ne change
    order(&mut w, O_L_HANGAR, &[7, 1, id]);
    assert_eq!(w.units.cold[a].hangar[0], HG_OUT as u32);
}

#[test]
fn the_stance_of_the_flagship_holds_its_ships() {
    let mut w = game();
    let a = carrier(&mut w, 90, 4);
    let id = w.unit_id(a) as i32;
    order(&mut w, O_STANCE, &[STANCE_CEASE as i32, 1, id]);
    let e = dummy(&mut w, 130, 0);
    steps(&mut w, 200);
    assert_eq!(aboard(&w, a), 4, "Halte au feu : ils ne partent pas");
    order(&mut w, O_STANCE, &[STANCE_RETURN as i32, 1, id]);
    steps(&mut w, 100);
    assert_eq!(aboard(&w, a), 4, "Riposter : pas tant qu'on ne l'a pas attaqué");
    w.units.cold[a].hit_by = w.unit_id(e);
    w.units.cold[a].hit_tick = w.tick;
    steps(&mut w, 60);
    assert!(aboard(&w, a) < 4, "attaqué, il les lance");
}

#[test]
fn a_damaged_ship_goes_back_aboard_and_is_repaired_there() {
    let mut w = game();
    let a = carrier(&mut w, 90, 2);
    let id = w.unit_id(a) as i32;
    order(&mut w, O_L_HANGAR, &[HG_OUT, 1, id]);
    steps(&mut w, 100);
    let s = lames(&w)[0];
    let max = w.max_hp(s);
    w.units.hp[s] = max / 5;
    w.units.cold[s].shield = 0;
    for _ in 0..200 {
        w.step(&[]);
        if aboard(&w, a) == 1 {
            break;
        }
    }
    assert_eq!(w.units.cold[s].carried_by, w.unit_id(a), "à un cinquième de ses points de vie, il rentre");
    // à bord, il est réparé plus vite que dans le lien, et ne repart qu'en état
    let hp = w.units.hp[s];
    steps(&mut w, 100);
    assert!(w.units.hp[s] >= hp + max / 10, "réparé à bord : {hp} puis {}", w.units.hp[s]);
    assert!(w.units.cold[s].shield > udef(U_L_LAME).shield_hp / 4, "bouclier rechargé à bord");
    assert_eq!(w.units.cold[s].carried_by, w.unit_id(a), "il ne repart pas à moitié réparé");
    steps(&mut w, 400);
    assert_eq!(aboard(&w, a), 0, "réparé, il ressort");
}

#[test]
fn ships_sent_to_it_come_aboard_or_join_the_escort() {
    let mut w = game();
    let a = carrier(&mut w, 90, 0);
    let (aid, l1, l2) = (w.unit_id(a) as i32, put(&mut w, U_L_LAME, 0, 60, 10), put(&mut w, U_L_POINTE, 0, 60, 14));
    let (i1, i2) = (w.unit_id(l1) as i32, w.unit_id(l2) as i32);
    order(&mut w, O_LOAD, &[aid, 2, i1, i2]);
    assert!(w.units.cold[a].orders.is_empty(), "il ne va pas les chercher");
    assert!(w.units.cold[l2].orders.is_empty(), "un chasseur léger n'entre pas dans ses hangars");
    steps(&mut w, 200);
    assert_eq!(w.units.cold[l1].carried_by, w.unit_id(a));
    // hangars « En vol » : il se joint à l'escorte
    order(&mut w, O_L_HANGAR, &[HG_OUT, 1, aid]);
    let l3 = put(&mut w, U_L_LAME, 0, 60, -10);
    let i3 = w.unit_id(l3) as i32;
    order(&mut w, O_LOAD, &[aid, 1, i3]);
    steps(&mut w, 200);
    assert_eq!(aboard(&w, a), 0);
    assert!(apart(&w, l3, a) <= 16 * TILE);
    // un ordre du joueur le détache : il ne revient pas
    let (x, y) = (w.units.x[a] - 60 * TILE, w.units.y[a] + 40 * TILE);
    order(&mut w, O_MOVE, &[0, x, y, 1, i3, x, y]);
    steps(&mut w, 400);
    assert!(apart(&w, l3, a) > 30 * TILE, "il est parti où on l'a envoyé");
}

#[test]
fn its_passengers_die_with_it() {
    let mut w = game();
    let a = carrier(&mut w, 90, 5);
    steps(&mut w, 2);
    w.units.hp[a] = 0;
    w.dead_units.push(a as u32);
    steps(&mut w, 2);
    assert!(lames(&w).is_empty(), "les vaisseaux à bord sont perdus avec lui");
}

#[test]
fn small_ships_pass_under_it_without_being_pushed() {
    let mut w = game();
    let a = carrier(&mut w, 90, 0);
    let l = put(&mut w, U_L_PRISME, 0, 94, 1);
    let at = |w: &World, s: usize| (w.units.x[s], w.units.y[s]);
    let (pa, pl) = (at(&w, a), at(&w, l));
    steps(&mut w, 60);
    assert_eq!((at(&w, a), at(&w, l)), (pa, pl), "l'un vole au-dessus de l'autre");
}

#[test]
fn its_shield_has_its_own_generator() {
    let mut w = game();
    // loin de tout lien
    let a = carrier(&mut w, 150, 0);
    w.units.cold[a].shield = 0;
    let e = w.players[0].purse[ENERGIE as usize];
    steps(&mut w, 200);
    let got = w.units.cold[a].shield;
    assert!(got > 0, "rechargé hors du lien");
    assert!(w.players[0].purse[ENERGIE as usize] < e, "payé sur le compte");
    // dans le lien de la Cité, pas plus vite : le compte n'y suffirait pas
    let b = carrier(&mut w, 20, 0);
    w.units.cold[b].shield = 0;
    w.players[0].purse[ENERGIE as usize] = 50_000;
    steps(&mut w, 200);
    let near = w.units.cold[b].shield;
    assert!((near - got).abs() <= got / 5, "même vitesse : {got} loin, {near} près");
}

#[test]
fn a_carrier_survives_a_save() {
    let mut w = game();
    let a = carrier(&mut w, 90, 5);
    let id = w.unit_id(a);
    w.units.cold[a].hangar[0] = HG_IN as u32;
    dummy(&mut w, 110, 0);
    put(&mut w, U_L_POINTE, 1, 90, 25);
    steps(&mut w, 30);
    let bytes = crate::save::snapshot(&w);
    let v = crate::save::restore(&bytes).unwrap();
    let b = v.unit(id).unwrap();
    assert_eq!((v.units.cold[b].cargo.len(), v.units.cold[b].hangar), (5, w.units.cold[a].hangar));
    for i in 0..MAX_WEAPON_KINDS {
        assert_eq!(crate::combat::kind_target(&v.units.cold[b], i), crate::combat::kind_target(&w.units.cold[a], i));
    }
    reloads(&mut w);
    // puis les vaisseaux d'attaque en vol
    w.units.cold[a].hangar[0] = HG_OUT as u32;
    steps(&mut w, 200);
    assert_eq!(aboard(&w, a), 0);
    reloads(&mut w);
}

/// La partie, relue à cet instant, suit le même cours 200 ticks durant : mêmes champs sauvegardés, mêmes données dérivées.
fn reloads(w: &mut World) {
    let mut v = crate::save::restore(&crate::save::snapshot(w)).unwrap();
    for _ in 0..200 {
        assert_eq!(w.step(&[]), v.step(&[]), "la partie relue suit son cours");
    }
    assert_eq!(crate::save::diff(w, &v), Vec::<String>::new(), "champs sauvegardés");
    assert_eq!(crate::diag::restore_gaps(w), Vec::<String>::new(), "données dérivées");
}
