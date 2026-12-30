//! Les huit missions des Transhumants : mise en place et règles, une seconde de jeu à la fois. Positions en cases. Les objectifs et les
//! messages suivent l'ordre de packages/shared/src/campagne.ts (message : mission × 10 + numéro).

use super::*;
use crate::drones::Store;

const MIN: u32 = 60 * SEC;

pub fn place(w: &mut World, c: &mut Campaign) {
    let (sx, sy) = w.map.starts[0];
    let p = HUMAN as usize;
    // recherches acquises : celles des missions passées
    let techs: [&[u8]; 8] = [
        &[],
        &[T_T_MIXED_ORE],
        &[T_T_DRIVE],
        &[T_T_FITTINGS],
        &[T_T_HEAVY_SHOP, T_T_ELECTRONICS],
        &[T_T_GEAR, T_T_ONBOARD],
        &[T_T_BASTION, T_T_BUBBLE],
        &[T_T_RELIEF, T_T_RECON],
    ];
    for t in techs.iter().take(c.mission as usize).flat_map(|l| l.iter()) {
        w.players[p].set_tech(*t);
    }
    // l'Arche part repliée (missions 1, 6, 7 et 8 : c'est au joueur de choisir où la poser) ou déployée
    let folded = matches!(c.mission, 1 | 6 | 7 | 8);
    crate::transhumants::place_start_with(w, p, !folded);
    if c.mission > 1 {
        stock(w, &[(IRON_PLATE, 150), (COPPER_PLATE, 100), (STEEL, 60), (GEAR, 60), (CIRCUIT, 40), (HYDROCARBON, 60)]);
    }
    match c.mission {
        1 => {
            army(w, sx + 10, sy - 14, &[(U_TRACKER, 2), (U_RIDER, 2)]);
            c.goal(1, true);
            c.goal(4, true);
            c.goal(4, true);
            c.goal(1, true);
            for (x, y) in [(170, 90), (270, 400), (300, 230), (410, 120)] {
                c.mark(x, y, 6);
            }
            c.vals = vec![0; 4];
            foes(w, c, (304, 226), (304, 226), false, &[(U_LINE_ROBOT, 2)]);
            foes(w, c, (414, 116), (414, 116), false, &[(U_LINE_ROBOT, 3)]);
        }
        2 => {
            army(w, sx + 12, sy - 14, &[(U_TRACKER, 1), (U_RIDER, 4)]);
            c.goal(1, false);
            c.goal(8, false);
            c.goal(600, false);
            c.mark(425, 256, 28);
            c.front = 0;
            c.until = 3 * MIN;
        }
        3 => {
            army(w, sx + 12, sy - 14, &[(U_TRACKER, 2), (U_RIDER, 4), (U_HARROW, 2)]);
            c.goal(1, false);
            c.option(10);
            c.mark(445, 256, 30);
            c.gauge = 1000;
            c.until = 5 * MIN;
            crate::ver::ensure_owner(w);
            let cells = (w.map.w / crate::ver::VCELL * (w.map.h / crate::ver::VCELL)) as usize;
            w.nature.dunes.vib = vec![0; cells];
            for (x, y) in [(200, 200), (270, 300), (340, 220)] {
                w.nature.dunes.worms.push(crate::ver::new_worm(x, y, u32::MAX));
            }
            for at in DESERT_BLOCKS {
                foes(w, c, at, at, false, &[(U_LIGHT_TANK, 6), (U_ASSAULT_WALKER, 1)]);
            }
        }
        4 => {
            army(w, sx + 12, sy - 14, &[(U_TRACKER, 1), (U_RIDER, 4)]);
            for (x, y) in VILLAGES {
                c.goal(VILLAGE_NEED, true);
                c.mark(x, y, 9);
                let r = build(w, HUMAN, B_T_HOLD, x, y);
                c.refs.push(r);
                c.vals.push(VILLAGE_START);
            }
            // délai avant le prochain convoi de pillards
            c.until = 5 * MIN;
        }
        5 => {
            army(w, sx + 12, sy - 14, &[(U_TRACKER, 2), (U_RIDER, 4), (U_RAM, 2)]);
            c.goal(3, true);
            c.goal(3, true);
            c.option(1);
            c.gauge = 0;
            c.vals = vec![0, 0];
            let (bx, by) = w.map.starts[1];
            c.mark(bx, by, 24);
            for (dx, dy) in DEPOTS {
                let r = build(w, ENEMY, B_DEPOT, bx + dx, by + dy);
                c.refs.push(r);
            }
            for (dx, dy) in [(-14, -12), (-14, 12), (14, -12), (14, 12), (-16, 0)] {
                build(w, ENEMY, B_LIGHT_TURRET, bx + dx, by + dy);
            }
            foes(w, c, (bx - 20, by - 4), (bx - 20, by - 4), false, &[(U_LINE_ROBOT, 5)]);
            foes(w, c, (bx + 2, by + 20), (bx + 2, by + 20), false, &[(U_LIGHT_TANK, 3)]);
            // robots du clan abandonnés près du dépôt : épaves récupérables
            for (kind, x, y) in [(U_DROVER, bx - 62, by + 30), (U_DROVER, bx - 45, by + 48), (U_HERDER, bx - 34, by - 40)] {
                c.mark(x, y, 5);
                if let Some(k) = w.add_wreck(x * TILE, y * TILE, udef(kind).cost, 2, kind + 1, 8000, true) {
                    w.wrecks[k].owner = HUMAN + 1;
                    w.wrecks[k].lvl = 1;
                }
            }
        }
        6 => {
            army(w, sx + 12, sy - 14, &[(U_TRACKER, 1), (U_RIDER, 4), (U_HARROW, 2)]);
            c.goal(800, true);
            c.goal(100, true);
            c.option(1);
            c.gauge = 0;
            c.goals[2].have = 1;
            c.goals[2].done = true;
            c.goals[2].keep = false;
            crate::ver::ensure_owner(w);
            for (x, y) in [(190, 130), (290, 260), (190, 390), (410, 140), (410, 380)] {
                c.mark(x, y, 14);
            }
        }
        7 => {
            army(w, sx - 6, sy - 24, &[(U_RIDER, 8), (U_HARROW, 4), (U_TOWED_GUN, 2), (U_RAM, 2)]);
            c.goal(FIRE_TIME, true);
            c.refs.push(w.players[p].commander);
            for dx in [-14, 14] {
                if let Some(s) = spawn(w, U_ARK, HUMAN, sx + dx, sy) {
                    for (it, n) in [(IRON_PLATE, 250), (COPPER_PLATE, 120), (STEEL, 120), (GEAR, 60), (CIRCUIT, 40), (AMMO, 60), (HYDROCARBON, 80)] {
                        crate::drones::put(&mut w.units.cold[s].hold, it, n);
                    }
                    c.refs.push(w.unit_id(s));
                }
            }
            for (x, y) in FIRES {
                c.mark(x, y, 14);
            }
        }
        _ => {
            army(w, sx + 12, sy - 20, &[(U_TRACKER, 1), (U_RIDER, 8), (U_HARROW, 4), (U_TOWED_GUN, 4), (U_RAM, 2)]);
            for k in 0..FAMILIES {
                if let Some(s) = spawn(w, U_CH_HOLD, HUMAN, sx - 24 + (k % 3) * 4, sy - 8 + (k / 3) * 4) {
                    c.refs.push(w.unit_id(s));
                }
            }
            c.goal(1, false);
            c.goal(FAMILIES_NEED, true);
            c.option(FAMILIES);
            c.mark(445, 256, 28);
            c.vals = vec![0, 0];
            c.until = 5 * MIN;
            for y in [238, 248, 262, 272] {
                build(w, ENEMY, B_LIGHT_TURRET, 306, y);
            }
            for y in [243, 256, 269] {
                build(w, ENEMY, B_HEAVY_TURRET, 312, y);
            }
            // la porte, la route la plus gardée
            foes(w, c, (318, 252), (318, 252), false, &[(U_SIEGE_WALKER, 2), (U_ASSAULT_WALKER, 6), (U_LIGHT_TANK, 10), (U_LINE_ROBOT, 10)]);
            // la rive de la lave, au nord : assez pour décimer un convoi sans escorte
            for y in [100, 135, 170, 205] {
                foes(w, c, (320, y), (320, y), false, &[(U_ASSAULT_WALKER, 2), (U_LIGHT_TANK, 4), (U_LINE_ROBOT, 4)]);
            }
            // la rive du lac, au sud
            foes(w, c, (318, 345), (318, 345), false, &[(U_ARTILLERY, 2), (U_LIGHT_TANK, 6)]);
            foes(w, c, (318, 385), (318, 385), false, &[(U_ARTILLERY, 3), (U_ASSAULT_WALKER, 2), (U_LIGHT_TANK, 4)]);
            foes(w, c, (264, 400), (264, 400), false, &[(U_FRIGATE, 3)]);
        }
    }
}

/// Objets ajoutés à la soute du départ.
pub(super) fn stock(w: &mut World, items: &[(u8, u16)]) {
    if let Some(s) = crate::drones::commander_store(w, HUMAN) {
        for &(it, n) in items {
            Store::U(s).put(w, it, n);
        }
    }
}

/// Une seconde de la mission ; faux : elle est perdue.
pub fn update(w: &mut World, c: &mut Campaign) -> bool {
    match c.mission {
        1 => first_camp(w, c),
        2 => ashes(w, c),
        3 => desert(w, c),
        4 => villages(w, c),
        5 => depot(w, c),
        6 => signal(w, c),
        7 => fires(w, c),
        _ => passage(w, c),
    }
}

/// Le lieu où les Industriels voient une unité du joueur (la première, par indice), parmi celles que `f` retient.
fn spotted(w: &World, f: impl Fn(usize) -> bool) -> Option<(i32, i32)> {
    let team = w.team_of(ENEMY);
    mine(w).find(|&s| w.units.cold[s].carried_by == NONE && f(s) && crate::combat::unit_seen(w, team, s)).map(|s| cell(w, s))
}

/// Échéance passée : la suivante est `every` ticks plus tard.
pub(super) fn due(w: &World, c: &mut Campaign, every: u32) -> bool {
    if c.until == 0 || w.tick < c.until {
        return false;
    }
    c.until = w.tick + every;
    true
}

// ---------- 1 : le premier camp ----------

/// Relevés de carte donnés par une borne, et secondes qu'un pisteur y passe.
const STONE_GIFT: i32 = 8;
const STONE_TIME: i32 = 5;

fn first_camp(w: &mut World, c: &mut Campaign) -> bool {
    if arks(w).iter().any(|&a| anchored(w, a)) {
        c.set(0, 1);
        c.say(w.tick, 11, true);
    }
    let n = modules_of_camp(w);
    c.set(1, n);
    let scouts: Vec<(i32, i32)> = mine(w).filter(|&s| w.units.kind[s] == U_TRACKER).map(|s| cell(w, s)).collect();
    for k in 0..4 {
        if c.marks[k].state == 2 {
            continue;
        }
        let here = scouts.iter().any(|&p| within(p, (c.marks[k].x, c.marks[k].y), c.marks[k].r));
        c.vals[k] = if here { c.vals[k] + 1 } else { 0 };
        c.marks[k].state = here as u8;
        if c.vals[k] >= STONE_TIME {
            c.marks[k].state = 2;
            w.players[HUMAN as usize].purse[RELEVES as usize] += STONE_GIFT;
            c.say(w.tick, 12, false);
        }
    }
    c.set(2, c.marks.iter().filter(|m| m.state == 2).count() as i32);
    c.set(3, w.players[HUMAN as usize].has_tech(T_T_MIXED_ORE) as i32);
    true
}

// ---------- 2 : les cendres ----------

/// Avance du front par seconde (1/256 de case : 15 cases par minute) ; part des points de vie qu'il ôte par seconde (%).
const FRONT_STEP: i32 = 64;
const FRONT_BURN: i32 = 2;
/// Le col : la ligne à passer.
const PASS_X: i32 = 398;

fn ashes(w: &mut World, c: &mut Campaign) -> bool {
    if w.tick >= c.until {
        if c.until != 0 {
            c.until = 0;
            c.say(w.tick, 21, true);
        }
        c.front += FRONT_STEP;
    }
    let front = c.front / 256;
    if front > 0 {
        burn(w, front);
        // explosions le long du front : il se voit sur le terrain
        for k in 0..6 {
            let y = 140 + ((w.tick / SEC * 7 + k * 41) % 240) as i32;
            w.ev(EV_EXPLOSION, (front - 1) * TILE, y * TILE, 2 * TILE, boom(1, 200));
        }
    }
    if w.tick == 8 * MIN || w.tick == 15 * MIN {
        c.say(w.tick, 22, false);
        let ark = arks(w)[0];
        let to = cell(w, ark);
        foes(w, c, (470, 200), to, true, &[(U_LINE_ROBOT, 4), (U_LIGHT_TANK, 2)]);
        c.seen = to;
    }
    if let Some(p) = spotted(w, |_| true) {
        c.seen = p;
    }
    let safe: Vec<usize> = mine(w).filter(|&s| cell(w, s).0 >= PASS_X).collect();
    let crawlers = safe.iter().filter(|&&s| crate::ancrage::is_crawler(w.units.kind[s])).count();
    let mut plates: u32 = safe.iter().map(|&s| crate::drones::has(&w.units.cold[s].hold, IRON_PLATE) as u32).sum();
    let mut placed = 0;
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if bb.alive && bb.owner == HUMAN && bb.complete() && bb.x >= PASS_X {
            placed += crate::transhumants::buildable(bb.kind) as usize;
            if crate::drones::is_store(bb) {
                plates += crate::drones::has(&bb.stash, IRON_PLATE) as u32;
            }
        }
    }
    let ark = safe.iter().any(|&s| w.units.kind[s] == U_ARK);
    c.set(0, ark as i32);
    c.set(1, (crawlers + placed) as i32);
    c.set(2, plates as i32);
    if ark {
        c.marks[0].state = 1;
        c.say(w.tick, 23, true);
    }
    true
}

/// Les cendres abîment tout ce qui est à l'ouest de `front`, chez tout le monde.
fn burn(w: &mut World, front: i32) {
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.hp[s] > 0 && w.units.x[s] < front * TILE && w.units.cold[s].carried_by == NONE {
            w.units.hp[s] -= (w.max_hp(s) * FRONT_BURN / 100).max(1);
            if w.units.hp[s] <= 0 {
                w.units.hp[s] = 0;
                w.dead_units.push(s as u32);
            }
        }
    }
    for b in 0..w.buildings.len() {
        if w.buildings[b].alive && w.buildings[b].hp > 0 && w.buildings[b].x < front {
            hurt(w, b, FRONT_BURN);
        }
    }
}

/// Ôte `pct` % de ses points de vie au bâtiment `b`.
fn hurt(w: &mut World, b: usize, pct: i32) {
    let bb = &mut w.buildings[b];
    bb.hp -= (bb.def().hp * pct / 100).max(1);
    if bb.hp <= 0 {
        bb.hp = 0;
        w.dead_buildings.push(b as u32);
    }
}

// ---------- 3 : le désert ----------

/// Poursuite : ce que la jauge perd par seconde sans être vu, et gagne en étant vu.
const TRAIL_LOSS: i32 = 4;
const TRAIL_GAIN: i32 = 8;
/// Tant que l'Arche est à moins de tant de cases du premier camp, la poursuite ne descend pas sous ce niveau.
const DESERT_FLEE: i32 = 60;
const DESERT_STAY: i32 = 300;
const DESERT_X: i32 = 420;
/// Entrée des colonnes, au sud-ouest : elles rattrapent le convoi en plein territoire des vers.
const DESERT_ENTRY: (i32, i32) = (30, 440);
/// Barrages sur la route de l'est, à portée d'oreille des vers.
pub const DESERT_BLOCKS: [(i32, i32); 2] = [(235, 256), (345, 256)];
const DESERT_CRAWLERS: usize = 6;

fn desert(w: &mut World, c: &mut Campaign) -> bool {
    let convoy = |w: &World, s: usize| w.units.kind[s] == U_ARK || crate::ancrage::is_crawler(w.units.kind[s]);
    let first = !c.msgs.iter().any(|m| m.1 == 31);
    // l'Arche se replie : la colonne n'attend pas la fin des cinq minutes
    if first && arks(w).iter().any(|&a| !anchored(w, a)) {
        c.until = w.tick;
    }
    if due(w, c, 4 * MIN) {
        c.say(w.tick, if first { 31 } else { 32 }, false);
        let to = c.seen;
        foes(w, c, DESERT_ENTRY, to, true, if first { &[(U_LIGHT_TANK, 14), (U_ASSAULT_WALKER, 5)] } else { &[(U_LIGHT_TANK, 8)] });
    }
    // la traque commence avec l'arrivée de la première colonne
    if c.msgs.iter().any(|m| m.1 == 31) {
        if let Some(p) = spotted(w, |s| convoy(w, s)) {
            c.seen = p;
            c.vals = vec![0];
            c.gauge = (c.gauge + TRAIL_GAIN).min(1000);
        } else {
            // la piste ne se perd pas tant que l'Arche reste près de son premier camp
            let fled = arks(w).iter().any(|&a| !within(cell(w, a), w.map.starts[0], DESERT_FLEE));
            c.gauge = (c.gauge - TRAIL_LOSS).max(if fled { 0 } else { DESERT_STAY });
            // rien en vue : toutes les 20 s, les chars retrouvent les traces de l'Arche dans le sable, à peu près
            let lost = c.vals.first().copied().unwrap_or(0) + 1;
            c.vals = vec![lost];
            if lost % 20 == 0 {
                let (x, y) = arks(w).first().map_or(c.seen, |&a| cell(w, a));
                c.seen = ((x + w.rng.range(-12, 13)).clamp(20, 480), (y + w.rng.range(-12, 13)).clamp(30, 480));
            }
        }
    }
    let over = mine(w).filter(|&s| cell(w, s).0 >= DESERT_X).collect::<Vec<_>>();
    let ark = over.iter().any(|&s| w.units.kind[s] == U_ARK);
    let crawlers = over.iter().filter(|&&s| crate::ancrage::is_crawler(w.units.kind[s])).count();
    c.set(0, (c.gauge == 0 || (ark && crawlers >= DESERT_CRAWLERS)) as i32);
    let eaten = w.players.get(w.nature.owner as usize).map_or(0, |p| p.kills) as i32;
    c.set(1, eaten);
    if eaten > 0 {
        c.say(w.tick, 33, true);
    }
    true
}

// ---------- 4 : les villages ----------

const VILLAGES: [(i32, i32); 3] = [(150, 150), (385, 175), (265, 400)];
/// Plaques à livrer à chaque village ; réserve de départ et secondes que dure une plaque.
const VILLAGE_NEED: i32 = 250;
const VILLAGE_START: i32 = 250;
const VILLAGE_EAT: u32 = 3;
/// Livraison par seconde à un village.
const VILLAGE_RATE: u16 = 10;

/// `vals[k]` : réserve du village k (plaques) ; l'objectif k compte ce qu'il a reçu.
fn villages(w: &mut World, c: &mut Campaign) -> bool {
    for (k, &at) in VILLAGES.iter().enumerate() {
        if c.goals[k].done {
            continue;
        }
        let Some(h) = w.building(c.refs[k]) else {
            c.marks[k].state = 3;
            c.fail(k);
            return false;
        };
        let mut got = crate::drones::take(&mut w.buildings[h].stash, IRON_PLATE, VILLAGE_RATE);
        // une unité chargée arrêtée près du village livre aussi (Arche, chenillard soute, chariot)
        for s in mine(w).filter(|&s| within(cell(w, s), at, 9)).collect::<Vec<_>>() {
            got += crate::drones::take(&mut w.units.cold[s].hold, IRON_PLATE, VILLAGE_RATE - got);
        }
        c.vals[k] += got as i32;
        if (w.tick / SEC).is_multiple_of(VILLAGE_EAT) {
            c.vals[k] -= 1;
        }
        let have = c.goals[k].have + got as i32;
        c.set(k, have);
        c.marks[k].state = (got > 0) as u8;
        if c.goals[k].done {
            c.marks[k].state = 2;
            c.say(w.tick, 41, false);
            army(w, at.0 + 4, at.1 + 4, &[(U_RIDER, 2)]);
        } else if c.vals[k] <= 0 {
            c.marks[k].state = 3;
            c.fail(k);
            return false;
        } else if c.vals[k] == 80 && got == 0 {
            c.say(w.tick, 42 + k as i32, true);
        }
    }
    // la réserve la plus basse des villages encore à servir, sur la jauge
    let low = (0..3).filter(|&k| !c.goals[k].done).map(|k| c.vals[k]).min().unwrap_or(0);
    c.gauge = (low * 1000 / VILLAGE_START).clamp(0, 1000);
    if due(w, c, 4 * MIN) {
        if let Some(k) = (0..3).filter(|&k| !c.goals[k].done).min_by_key(|&k| c.goals[k].have) {
            c.say(w.tick, 45, false);
            foes(w, c, w.map.starts[1], VILLAGES[k], false, &[(U_LINE_ROBOT, 4), (U_LIGHT_TANK, 1)]);
        }
    }
    true
}

// ---------- 5 : le dépôt ----------

const DEPOTS: [(i32, i32); 5] = [(-8, -7), (7, -7), (-8, 7), (7, 7), (0, 0)];
/// Ce qu'un dépôt pillé rapporte.
const DEPOT_LOOT: [(u8, u32); 6] = [(STEEL, 70), (GEAR, 36), (CIRCUIT, 20), (ENGINE, 14), (PROCESSOR, 6), (AMMO, 20)];
/// Alerte : montée par seconde quand le joueur est vu, baisse sinon (jamais sous le palier atteint).
const ALERT_UP: i32 = 9;
const ALERT_DOWN: i32 = 4;

/// `vals` : palier d'alerte atteint (0 à 3), dépôts pillés.
fn depot(w: &mut World, c: &mut Campaign) -> bool {
    let base = w.map.starts[1];
    // les épaves du clan ne disparaissent pas avec le temps
    for k in 0..w.wrecks.len() {
        if w.wrecks[k].alive && w.wrecks[k].owner == HUMAN + 1 && matches!(w.wrecks[k].model, m if m == U_DROVER + 1 || m == U_HERDER + 1) {
            w.wrecks[k].born = w.tick;
        }
    }
    for k in 0..c.refs.len() {
        if c.refs[k] == NONE || w.building(c.refs[k]).is_some() {
            continue;
        }
        c.refs[k] = NONE;
        let (x, y) = (base.0 + DEPOTS[k].0, base.1 + DEPOTS[k].1);
        for (it, n) in DEPOT_LOOT {
            crate::drones::refund(w, HUMAN, x * TILE, y * TILE, it, n);
        }
        c.vals[1] += 1;
        c.say(w.tick, 51, false);
    }
    c.set(0, c.vals[1]);
    c.set(1, c.repaired as i32);
    let floor = c.vals[0] * 333;
    match spotted(w, |s| within(cell(w, s), base, 60)) {
        Some(p) => {
            c.seen = p;
            c.gauge = (c.gauge + ALERT_UP).min(1000);
        }
        None => c.gauge = (c.gauge - ALERT_DOWN).max(floor),
    }
    let level = if c.gauge >= 1000 { 3 } else { c.gauge / 333 };
    if level > c.vals[0] {
        c.vals[0] = level;
        c.say(w.tick, 51 + level, true);
        match level {
            1 => foes(w, c, base, c.seen, true, &[(U_LINE_ROBOT, 4)]),
            2 => foes(w, c, base, c.seen, true, &[(U_LIGHT_TANK, 6)]),
            _ => {
                c.until = w.tick + 1;
                c.fail(2);
            }
        }
    }
    if due(w, c, 4 * MIN) {
        let to = cell(w, arks(w)[0]);
        foes(w, c, (base.0 + 40, base.1), to, false, &[(U_LIGHT_TANK, 8), (U_ARTILLERY, 2), (U_ASSAULT_WALKER, 2)]);
    }
    // discrétion : acquise quand les deux autres objectifs sont remplis
    let calm = c.vals[0] < 3 && c.goals[0].done && c.goals[1].done;
    c.set(2, calm as i32);
    true
}

// ---------- 6 : le signal ----------

/// Signal : montée par seconde Arche déployée (plein en 4 min), baisse Arche repliée (vide en 100 s).
const SIGNAL_UP: i32 = 4;
const SIGNAL_DOWN: i32 = 10;
const FALL_R: i32 = 14;

fn signal(w: &mut World, c: &mut Campaign) -> bool {
    let ark = arks(w)[0];
    let at = cell(w, ark);
    let still = arks(w).iter().any(|&a| anchored(w, a));
    c.gauge = (c.gauge + if still { SIGNAL_UP } else { -SIGNAL_DOWN }).clamp(0, 1000);
    if c.gauge >= 750 && still {
        c.say(w.tick, 61, true);
    }
    if c.gauge == 1000 {
        c.gauge = 400;
        c.vals.push(at.0 | at.1 << 16);
        c.until = w.tick + crate::invasion::FALL_TICKS;
        c.say(w.tick, 62, false);
        c.fail(2);
        let n = (1 + c.vals.len() as u8).min(4);
        crate::invasion::call(w, at.0 * TILE, at.1 * TILE, n);
    } else if c.until != 0 && w.tick >= c.until {
        // l'impact : les bâtiments proches perdent la moitié de leurs points de vie
        c.until = 0;
        let v = c.vals.last().copied().unwrap_or(0);
        for b in 0..w.buildings.len() {
            let bb = &w.buildings[b];
            if bb.alive && bb.hp > 0 && bb.owner == HUMAN && within((bb.x, bb.y), (v & 0xffff, v >> 16), FALL_R) {
                hurt(w, b, 50);
            }
        }
    }
    let made = &w.players[HUMAN as usize].produced;
    let (iron, steel) = (made[IRON_PLATE as usize] as i32, made[STEEL as usize] as i32);
    c.set(0, iron);
    c.set(1, steel);
    true
}

// ---------- 7 : les trois feux ----------

const FIRES: [(i32, i32); 3] = [(150, 130), (375, 150), (256, 395)];
/// Secondes à tenir, les trois Arches déployées.
const FIRE_TIME: i32 = 180;

/// `vals[0]` : vagues déjà envoyées.
fn fires(w: &mut World, c: &mut Campaign) -> bool {
    if c.refs.iter().any(|&r| w.unit(r).is_none()) {
        return false;
    }
    let l = arks(w);
    let mut lit = 0;
    for m in c.marks.iter_mut() {
        let on = l.iter().any(|&a| anchored(w, a) && within(cell(w, a), (m.x, m.y), m.r));
        m.state = on as u8;
        lit += on as i32;
    }
    if lit > 0 && c.until == 0 {
        c.until = w.tick + MIN;
        c.vals = vec![0];
        c.say(w.tick, 71, true);
    }
    if lit == 3 {
        c.say(w.tick, 72, true);
        let t = c.goals[0].have + 1;
        c.set(0, t);
    }
    if due(w, c, 75 * SEC) {
        let k = c.vals[0];
        c.vals[0] += 1;
        let from = [(478, 256), (34, 256)][(k % 2) as usize];
        let to = FIRES[(k % 3) as usize];
        c.say(w.tick, 73 + k % 3, false);
        foes(w, c, from, to, false, &[(U_LINE_ROBOT, 5 + k.min(5)), (U_LIGHT_TANK, 4 + k.min(6)), (U_ASSAULT_WALKER, 1 + k / 2)]);
    }
    true
}

// ---------- 8 : le passage ----------

const FAMILIES: i32 = 12;
const FAMILIES_NEED: i32 = 8;
const VALLEY_X: i32 = 425;

/// `refs` : familles encore en route ; `vals` : familles arrivées, renforts déjà envoyés.
fn passage(w: &mut World, c: &mut Campaign) -> bool {
    let before = c.refs.len();
    let arrived = |w: &World, r: u32| w.unit(r).is_some_and(|s| cell(w, s).0 >= VALLEY_X);
    let n = c.refs.iter().filter(|&&r| arrived(w, r)).count();
    c.refs.retain(|&r| w.unit(r).is_some() && !arrived(w, r));
    if before - c.refs.len() > n {
        c.say(w.tick, 82, false);
    }
    if n > 0 {
        c.vals[0] += n as i32;
        c.say(w.tick, 81, true);
    }
    // une famille reste en route : son chenillard ne se déploie pas en soute
    for &r in &c.refs {
        if let Some(s) = w.unit(r) {
            w.units.cold[s].pack = 0;
        }
    }
    let ark = arks(w).iter().any(|&a| cell(w, a).0 >= VALLEY_X);
    c.marks[0].state = (n > 0 || ark) as u8;
    c.set(0, ark as i32);
    c.set(1, c.vals[0]);
    c.set(2, c.vals[0]);
    let left = c.vals[0] + c.refs.len() as i32;
    if left < FAMILIES {
        c.fail(2);
    }
    if left < FAMILIES_NEED {
        return false;
    }
    if due(w, c, 5 * MIN) {
        let k = c.vals[1];
        c.vals[1] += 1;
        c.say(w.tick, 83, false);
        foes(w, c, (480, 100), (330, 256), false, &[(U_LIGHT_TANK, 4 + 2 * k), (U_ARTILLERY, 1 + k), (U_ASSAULT_WALKER, k)]);
        foes(w, c, (480, 420), (330, 365), false, &[(U_LINE_ROBOT, 4 + 2 * k)]);
    }
    true
}
