//! Organismes de la Souche, suite (voir docs/spec/races.md) : ce qui se passe au combat et sur le terreau.
//!
//! - Flaques d'acide (`Acid`) : laissées par les vessies qui éclatent, les sporanges, les cracheurs (mutation
//!   Acide) et les organismes morts (mutation Sang acide) ; elles rongent ce qui est ennemi et au sol.
//! - Fouisseur enterré (`buried`), nourrices, Reine enracinée (`rooted`).
//! - Épines (mutation Carapaces d'épines, ronces) : une part des morsures revient à l'agresseur.
//! - Caractères acquis (Mémoire du sang) : les dégâts subis par les organismes d'un joueur sont comptés par
//!   famille d'armes (`Player::scars`) ; la Matrice en fixe une résistance dans l'espèce (`Player::adapt`).
//! - Vitesse des unités au sol sur le terreau (Terreau collant, Racines creuses), d'après le terreau par case
//!   (`World::terreau`, tenu par soil.rs).
//! - Méduse céleste (traînée d'acide, proies de ses filaments) et ichneumon (ponte dans les unités ennemies, rongeurs
//!   qui sortent de la carcasse).

use crate::combat::{area_damage, damage_unit};
use crate::data::*;
use crate::fixed::{dist2, TILE};
use crate::souche::{net_at, ORGAN_PERIOD};
use crate::world::*;

/// Flaque d'acide : dégâts `dmg` à chaque ACID_PERIOD aux ennemis au sol de son disque, jusqu'au tick `until`.
#[derive(Clone, Copy, Default)]
pub struct Acid {
    pub x: i32,
    pub y: i32,
    pub r: i32,
    pub owner: u8,
    pub dmg: i32,
    pub until: u32,
}
crate::ser_struct!(Acid { x, y, r, owner, dmg, until });

/// Période des flaques, en ticks, et nombre de flaques au plus (les plus anciennes s'effacent).
pub const ACID_PERIOD: u32 = 10;
pub const MAX_ACID: usize = 200;
/// Événements : flaque [x, y, rayon, joueur | durée en ticks << 8] ; caractère acquis [joueur, famille,
/// nombre, 0] ; cocon qui s'ouvre [x, y, type de l'unité, joueur] ; épave digérée par une panse [x, y, case
/// x de la panse | case y << 16, joueur] ; passage d'un terrier [x, y, x de sortie, y de sortie].
pub const EV_ACID: i32 = 50;
pub const EV_ADAPTED: i32 = 51;
pub const EV_COCOON: i32 = 52;
pub const EV_DIGEST: i32 = 53;
pub const EV_BURROW: i32 = 54;

/// Armes de la Souche qui laissent une flaque.
const W_SPORANGIUM: u8 = 82;

#[inline]
fn has(w: &World, p: u8, t: u8) -> bool {
    w.players.get(p as usize).is_some_and(|pl| pl.has_tech(t))
}

// ---------- Flaques d'acide ----------

/// Verse une flaque ; une flaque du même joueur au même endroit est ravivée au lieu d'être doublée. Venin : dégâts et
/// durée +50 %.
pub fn spill(w: &mut World, owner: u8, x: i32, y: i32, r: i32, dmg: i32, ticks: u32) {
    let (dmg, ticks) = if has(w, owner, T_S_VENOM) { (dmg * 3 / 2, ticks * 3 / 2) } else { (dmg, ticks) };
    let until = w.tick + ticks;
    let near = (r / 2) as i64;
    if let Some(a) = w.acid.iter_mut().find(|a| a.owner == owner && dist2(a.x, a.y, x, y) <= near * near) {
        a.until = a.until.max(until);
        a.dmg = a.dmg.max(dmg);
        a.r = a.r.max(r);
    } else {
        if w.acid.len() >= MAX_ACID {
            w.acid.remove(0);
        }
        w.acid.push(Acid { x, y, r, owner, dmg, until });
    }
    w.ev(EV_ACID, x, y, r, owner as i32 | (ticks as i32) << 8);
}

/// Impact d'une arme de la Souche : la flaque qu'elle laisse.
pub fn spill_from(w: &mut World, weapon: u8, owner: u8, x: i32, y: i32) {
    match weapon {
        wi if is_spitter_weapon(wi) && has(w, owner, T_S_ACID) => spill(w, owner, x, y, 300, 6, 100),
        W_GREAT_SPIT if has(w, owner, T_S_ACID) => spill(w, owner, x, y, 420, 8, 120),
        W_SPORANGIUM => spill(w, owner, x, y, 600, 14, 160),
        // poche d'acide de la Chimère : toujours une flaque
        W_CHIM_ACID => spill(w, owner, x, y, 520, 10, 140),
        _ => {}
    }
}

fn update_acid(w: &mut World) {
    if w.acid.is_empty() || !w.tick.is_multiple_of(ACID_PERIOD) {
        return;
    }
    let tick = w.tick;
    w.acid.retain(|a| a.until > tick);
    w.hit_weapon = W_SPITTER;
    for k in 0..w.acid.len() {
        let a = w.acid[k];
        area_damage(w, a.x, a.y, a.r, a.dmg, a.owner, M_LAND, false);
    }
    w.hit_weapon = 255;
}

/// Vessie qui éclate (elle s'est jetée sur sa cible, ou on l'a tuée) : dégâts de zone et flaque.
pub fn burst(w: &mut World, owner: u8, x: i32, y: i32) {
    let wd = &WEAPONS[W_BURST as usize];
    let dmg = wd.dmg * crate::souche::dmg_mult(w, owner, U_BURSTER) / 100;
    w.hit_weapon = W_BURST;
    area_damage(w, x, y, wd.aoe, dmg, owner, wd.mask, false);
    w.hit_weapon = 255;
    spill(w, owner, x, y, 420, 8, 120);
}

/// Mort d'un organisme au sol (appelée par `combat::kill_unit`) : éclatement d'une vessie, sang acide.
pub fn on_death(w: &mut World, kind: u16, owner: u8, x: i32, y: i32) {
    let d = udef(kind);
    if d.race != RACE_SOUCHE || d.layer == Layer::Air || crate::ponte::is_egg(kind) {
        return;
    }
    if kind == U_BURSTER {
        burst(w, owner, x, y);
    } else if has(w, owner, T_S_ACID_BLOOD) {
        // la flaque grandit avec l'organisme
        spill(w, owner, x, y, d.radius + 160, (5 + d.hp / 300).min(30), 120);
    }
}

// ---------- Fouisseur, dévoreurs, épines ----------

/// Organismes qui s'enterrent : le fouisseur et sa forme supérieure, le ver-gouffre.
#[inline]
pub fn burrows(kind: u16) -> bool {
    matches!(kind, U_BURROWER | U_WORM)
}

/// Fouisseur ou ver-gouffre sous terre : on lui marche dessus (pas de séparation).
#[inline]
pub fn underground(w: &World, s: usize) -> bool {
    // (Chimère : seulement avec des griffes fouisseuses, voir chimere::step)
    (burrows(w.units.kind[s]) || w.units.kind[s] == U_CHIMERA) && w.units.cold[s].deployed
}

/// Fouisseur enterré, ou ver-gouffre immobile sous terre depuis 3 s : invisible sauf de près ou sous détection, il
/// surgit sur ce qui passe à sa portée. (Le ver qui avance sous terre se voit : la terre se soulève sur son passage.)
#[inline]
pub fn buried(w: &World, s: usize) -> bool {
    underground(w, s) && (w.units.kind[s] != U_WORM || w.units.cold[s].timer >= WORM_HIDE)
}

/// `UnitCold::pack` d'un ver-gouffre qui plonge, qui remonte ; durée de chacun (ticks).
pub const W_DIVING: u8 = 5;
pub const W_RISING: u8 = 6;
pub const WORM_DIVE: u32 = 30;
pub const WORM_RISE: u32 = 20;
/// Ticks d'immobilité sous terre avant que le ver ne disparaisse ; ticks pendant lesquels son premier coup, une
/// fois remonté, frappe trois fois plus fort.
pub const WORM_HIDE: u16 = 60;
pub const WORM_SURGE: u16 = 40;

/// Ver-gouffre : il ne se déplace que sous terre. Remonté, il plonge dès qu'il doit avancer (sauf s'il mord une
/// cible et n'a pas reçu un simple ordre de déplacement) ou après 3 s sans rien à faire. Appelé après l'ordre et les
/// armes : un pas fait en surface est annulé.
pub fn worm_step(w: &mut World, s: usize) {
    let moved = w.units.px[s] != w.units.x[s] || w.units.py[s] != w.units.y[s];
    let c = &mut w.units.cold[s];
    c.reveal = c.reveal.saturating_sub(1);
    if c.deployed {
        c.timer = if moved || !c.orders.is_empty() { 0 } else { (c.timer + 1).min(WORM_HIDE) };
        return;
    }
    let plain = matches!(c.orders.first(), Some(Order::Move { attack: false, .. }));
    let fights = c.wtarget[0] != NONE && !plain;
    let idle = c.orders.is_empty() && !fights;
    c.timer = if idle && !moved { c.timer + 1 } else { 0 };
    let bored = c.timer >= 60;
    if moved {
        w.units.x[s] = w.units.px[s];
        w.units.y[s] = w.units.py[s];
    }
    if (moved && !fights) || bored {
        worm_dive(w, s, false);
    }
}

/// Le ver-gouffre plonge (`up` faux) ou remonte : immobile et sans arme pendant WORM_DIVE ou WORM_RISE.
pub fn worm_dive(w: &mut World, s: usize, up: bool) {
    let tick = w.tick;
    let c = &mut w.units.cold[s];
    c.pack = if up { W_RISING } else { W_DIVING };
    c.ready_tick = tick + if up { WORM_RISE } else { WORM_DIVE };
    c.timer = 0;
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.ev(EV_BURROW, x, y, x, y);
}

/// Ver-gouffre qui plonge ou remonte. Renvoie vrai tant que cela dure. Remonté, il mord aussitôt, d'un coup triple.
pub fn tick_worm(w: &mut World, s: usize) -> bool {
    let c = &mut w.units.cold[s];
    if w.tick < c.ready_tick {
        return true;
    }
    c.deployed = c.pack == W_DIVING;
    if !c.deployed {
        c.reveal = WORM_SURGE;
        c.cooldown = [0; 2];
        c.reload.clear();
    }
    c.pack = 0;
    false
}

/// Fouisseur à l'arrêt depuis 3 s, sans ordre ni cible : il s'enterre.
pub fn burrow_step(w: &mut World, s: usize) {
    let still = w.units.px[s] == w.units.x[s] && w.units.py[s] == w.units.y[s];
    let c = &mut w.units.cold[s];
    if c.deployed {
        return;
    }
    if still && c.orders.is_empty() && c.wtarget[0] == NONE {
        c.timer += 1;
        if c.timer >= 60 {
            c.deployed = true;
            c.timer = 0;
        }
    } else {
        c.timer = 0;
    }
}

/// Léviathan, Broyeur, Béhémoth, ver-gouffre et méduse céleste : ce qu'ils tuent les nourrit (un quart des points de vie
/// de la victime).
pub fn devour(w: &mut World, killer: usize, victim_hp: i32) {
    if matches!(w.units.kind[killer], U_LEVIATHAN | U_CRUSHER | U_BEHEMOTH | U_WORM | U_MEDUSA) {
        crate::composants::heal(w, killer, victim_hp / 4);
    }
}

/// Épines : un tiers du coup d'une morsure revient à celui qui l'a portée (`owner` : joueur mordu).
pub fn thorns(w: &mut World, dmg: i32, owner: u8) {
    if dmg < 3 || !WEAPONS.get(w.hit_weapon as usize).is_some_and(|d| d.proj == Proj::Bite) {
        return;
    }
    let Some(k) = w.unit(w.shooter) else { return };
    if w.team_of(w.units.owner[k]) == w.team_of(owner) {
        return;
    }
    let (shooter, weapon) = (w.shooter, w.hit_weapon);
    w.shooter = NONE;
    w.hit_weapon = 255;
    damage_unit(w, k, dmg / 3, owner);
    w.shooter = shooter;
    w.hit_weapon = weapon;
}

/// Les organismes de ce joueur ont-ils des épines ?
pub fn spiny(w: &World, owner: u8) -> bool {
    has(w, owner, T_S_SPINES)
}

// ---------- Caractères acquis ----------

/// Familles d'armes : cinétique, explosif, énergie, feu, organique.
pub const FAMILIES: usize = 5;
/// Dégâts d'une famille à avoir subis pour que la Matrice puisse la fixer, résistances au plus, coût en ADN
/// de la première (multiplié par 2 puis 3 pour les suivantes), résistance (%).
pub const ADAPT_MIN: u32 = 3000;
pub const ADAPT_MAX: u32 = 3;
pub const ADAPT_COST: i32 = 25;
pub const ADAPT_PCT: i32 = 20;

pub fn family(weapon: u8) -> Option<usize> {
    Some(match WEAPONS.get(weapon as usize)?.proj {
        Proj::Bullet | Proj::Rail => 0,
        Proj::Shell | Proj::Missile | Proj::Rocket | Proj::Bomb | Proj::Torpedo => 1,
        Proj::Beam | Proj::Plasma | Proj::Ion | Proj::Laser | Proj::TwinLaser | Proj::Blaster => 2,
        Proj::Fire => 3,
        Proj::Bite | Proj::Spit | Proj::Dart => 4,
    })
}

/// Coup reçu par un organisme : compté dans sa famille, réduit si l'espèce y est devenue résistante.
pub fn adapt_damage(w: &mut World, owner: u8, attacker: u8, dmg: i32) -> i32 {
    let Some(f) = family(w.hit_weapon) else { return dmg };
    let hostile = w.team_of(attacker) != w.team_of(owner);
    let Some(p) = w.players.get_mut(owner as usize) else { return dmg };
    if p.race != RACE_SOUCHE {
        return dmg;
    }
    if hostile && dmg > 0 {
        p.scars[f] = p.scars[f].saturating_add(dmg as u32);
    }
    if p.adapt & (1 << f) != 0 {
        dmg * (100 - ADAPT_PCT) / 100
    } else {
        dmg
    }
}

/// Coût en ADN de la prochaine résistance.
pub fn adapt_cost(p: &Player) -> i32 {
    ADAPT_COST * (p.adapt.count_ones() as i32 + 1)
}

/// Le joueur peut-il fixer cette famille (recherche, dégâts subis, place, ADN, une Matrice poussée) ?
pub fn can_adapt(w: &World, p: u8, f: usize) -> bool {
    let Some(pl) = w.players.get(p as usize) else { return false };
    pl.race == RACE_SOUCHE
        && pl.has_tech(T_S_MEMORY)
        && f < FAMILIES
        && pl.adapt & (1 << f) == 0
        && pl.adapt.count_ones() < ADAPT_MAX
        && pl.scars[f] >= ADAPT_MIN
        && pl.purse[ADN as usize] >= adapt_cost(pl)
        && w.buildings.iter().any(|b| b.alive && b.owner == p && b.kind == B_MATRIX && b.complete())
}

/// Ordre O_ADAPT : fixe la résistance.
pub fn adapt(w: &mut World, p: u8, f: usize) {
    if !can_adapt(w, p, f) {
        return;
    }
    let cost = adapt_cost(&w.players[p as usize]);
    let pl = &mut w.players[p as usize];
    pl.purse[ADN as usize] -= cost;
    pl.consumed[ADN as usize] += cost as u32;
    pl.adapt |= 1 << f;
    let n = pl.adapt.count_ones() as i32;
    w.ev(EV_ADAPTED, p as i32, f as i32, n, 0);
}

/// Fiche d'une Matrice : caractères acquis (JSON).
pub fn adapt_info(w: &World, p: u8) -> String {
    let Some(pl) = w.players.get(p as usize) else { return String::new() };
    format!(
        ",\"adapt\":{{\"known\":{},\"bits\":{},\"scars\":[{},{},{},{},{}],\"min\":{},\"max\":{},\"cost\":{},\"pct\":{}}}",
        pl.has_tech(T_S_MEMORY), pl.adapt, pl.scars[0], pl.scars[1], pl.scars[2], pl.scars[3], pl.scars[4], ADAPT_MIN, ADAPT_MAX, adapt_cost(pl), ADAPT_PCT
    )
}

// ---------- Reine enracinée ----------

/// `UnitCold::pack` d'une Reine qui s'enracine, qui se déracine ; durée de chacun (ticks).
pub const Q_ROOTING: u8 = 3;
pub const Q_UPROOTING: u8 = 4;
pub const Q_TIME: u32 = 60;
/// Sève par seconde qu'une Reine enracinée donne à son réseau ; dégâts qu'elle subit (%) ; dégâts qu'elle
/// fait (%) ; pousse des organes et ponte des graines-mères de son réseau (%). Avec la mutation Reine-mère : Q_SEVE_MOTHER,
/// Q_GROW_MOTHER, Q_BROOD_MOTHER (`q_seve`, `q_grow`, `q_brood`).
pub const Q_SEVE: i32 = 5;
pub const Q_ARMOR: i32 = 60;
pub const Q_DMG: i32 = 150;
pub const Q_GROW: u32 = 150;
pub const Q_BROOD: u32 = 125;
pub const Q_SEVE_MOTHER: i32 = 15;
pub const Q_GROW_MOTHER: u32 = 200;
pub const Q_BROOD_MOTHER: u32 = 150;

/// Sève par seconde que la Reine enracinée du joueur donne à son réseau.
pub fn q_seve(w: &World, p: u8) -> i32 {
    if has(w, p, T_S_QUEEN_MOTHER) {
        Q_SEVE_MOTHER
    } else {
        Q_SEVE
    }
}

/// Pousse des organes du réseau de la Reine enracinée (%).
pub fn q_grow(w: &World, p: u8) -> u32 {
    if has(w, p, T_S_QUEEN_MOTHER) {
        Q_GROW_MOTHER
    } else {
        Q_GROW
    }
}

/// Ponte et incubation dans le réseau de la Reine enracinée (%).
pub fn q_brood(w: &World, p: u8) -> u32 {
    if has(w, p, T_S_QUEEN_MOTHER) {
        Q_BROOD_MOTHER
    } else {
        Q_BROOD
    }
}

#[inline]
pub fn rooted(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_QUEEN && w.units.cold[s].deployed
}

/// Réseau sur lequel la Reine `s` se tient (0 : hors de son terreau).
pub fn soil(w: &World, s: usize) -> u16 {
    net_at(w, w.units.owner[s], w.units.x[s] / TILE, w.units.y[s] / TILE)
}

/// Ordre « Enraciner » : s'enracine (sur son terreau) ou se déracine, immobile pendant Q_TIME.
pub fn toggle_root(w: &mut World, s: usize) {
    if w.units.cold[s].pack != 0 {
        return;
    }
    let up = w.units.cold[s].deployed;
    if !up && soil(w, s) == 0 {
        let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
        w.ev(crate::transhumants::EV_DEPLOY_FAILED, o as i32, x, y, U_QUEEN as i32);
        return;
    }
    crate::units::clear_orders(w, s);
    uproot(w, s, up);
}

/// Lance l'enracinement, ou le déracinement (`up`).
pub fn uproot(w: &mut World, s: usize, up: bool) {
    let c = &mut w.units.cold[s];
    c.pack = if up { Q_UPROOTING } else { Q_ROOTING };
    c.ready_tick = w.tick + Q_TIME;
}

/// Reine qui s'enracine ou se déracine : immobile et sans arme. Renvoie vrai tant que cela dure.
pub fn tick_queen(w: &mut World, s: usize) -> bool {
    let c = &mut w.units.cold[s];
    if w.tick < c.ready_tick {
        return true;
    }
    c.deployed = c.pack == Q_ROOTING;
    c.pack = 0;
    false
}

/// Réseau que nourrit la Reine enracinée du joueur (0 : aucun).
pub fn queen_net(w: &World, p: u8) -> u16 {
    let Some(s) = w.players.get(p as usize).and_then(|pl| w.unit(pl.commander)) else { return 0 };
    if rooted(w, s) {
        soil(w, s)
    } else {
        0
    }
}

/// Réseaux des Reines enracinées, une fois par tick.
pub fn refresh_royal(w: &mut World) {
    if !w.players.iter().any(|p| p.race == RACE_SOUCHE) {
        w.royal.clear();
        return;
    }
    let nets: Vec<u16> = (0..w.players.len()).map(|p| queen_net(w, p as u8)).collect();
    w.royal = nets;
}

/// Réseau que nourrit la Reine enracinée du joueur, au début de ce tick.
#[inline]
pub fn royal_net(w: &World, p: u8) -> u16 {
    w.royal.get(p as usize).copied().unwrap_or(0)
}

// ---------- Vitesse sur le terreau ----------

/// Vitesse d'une unité au sol selon le terreau sous elle : collant pour les ennemis (Terreau collant),
/// porteur pour les organismes de son joueur (Racines creuses).
pub fn speed(w: &World, s: usize, speed: i32) -> i32 {
    if w.terreau.is_empty() {
        return speed;
    }
    let d = udef(w.units.kind[s]);
    if !matches!(crate::units::layer_of(&w.units, s), Layer::Land | Layer::Hover) {
        return speed;
    }
    let (tx, ty) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
    if !w.map.inside(tx, ty) {
        return speed;
    }
    let m = w.terreau[w.map.idx(tx, ty)];
    if m == 0 {
        return speed;
    }
    let o = w.units.owner[s];
    let team = w.team_of(o);
    for p in 0..w.players.len().min(8) as u8 {
        if m & (1 << p) != 0 && w.team_of(p) != team && has(w, p, T_S_STICKY) {
            return (speed * 65 / 100).max(1);
        }
    }
    if o < 8 && m & (1 << o) != 0 && (d.bio || crate::souche::is_beast(w.units.kind[s])) && has(w, o, T_S_ROOTWAYS) {
        return speed * 6 / 5;
    }
    speed
}

// ---------- Tick ----------

// ---------- Ruche errante ----------

/// Ruche errante : un rongeur pondu toutes les HIVE_TICKS, tant que moins de HIVE_MAX de ses petits vivent.
pub const HIVE_TICKS: u16 = 80;
pub const HIVE_MAX: u16 = 12;

/// Ruche errante (appelée chaque tick par `units::special`) : elle pond un rongeur derrière elle, où qu'elle soit,
/// payé (prix d'un rongeur) par le premier réseau de son joueur qui le peut ; le petit l'escorte. Sans réserve, elle
/// attend. `UnitCold::timer` : ticks depuis la dernière ponte ; `children` : ses petits en vie (rendus par `kill_unit`).
pub fn hive_lay(w: &mut World, s: usize) {
    // (couveuse détruite : composants.rs)
    if !crate::composants::bays_run(w, s) {
        return;
    }
    let owner = w.units.owner[s];
    let c = &mut w.units.cold[s];
    if c.timer < HIVE_TICKS {
        c.timer += 1;
        return;
    }
    if c.children >= HIVE_MAX || c.carried_by != NONE || w.players[owner as usize].unit_count >= UNIT_CAP || !w.tick.is_multiple_of(10) {
        return;
    }
    let dues: Vec<(u8, i32)> = udef(U_GNAWER).cost.iter().map(|&(it, n)| (it, n as i32)).collect();
    if !crate::souche::take_any(w, owner, &dues) {
        return;
    }
    w.units.cold[s].timer = 0;
    w.units.cold[s].children += 1;
    // derrière elle, juste hors de son corps
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let a = w.units.facing[s].wrapping_add(32768);
    let r = udef(U_HIVE).radius + TILE / 2;
    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
    let bx = (x + (w.trig.cos(a) as i64 * r as i64 / 16384) as i32).clamp(0, mx);
    let by = (y + (w.trig.sin(a) as i64 * r as i64 / 16384) as i32).clamp(0, my);
    let (fx, fy) = crate::buildings::free_spot_near(w, bx, by, crate::units::pass_mask(Layer::Land));
    let mother = w.unit_id(s);
    let id = w.spawn_unit(U_GNAWER, owner, fx, fy);
    crate::sorties::from_unit(w, id, s);
    let d = slot_of(id);
    let facing = w.units.facing[s];
    w.units.facing[d] = facing;
    let stance = w.units.cold[s].stance;
    crate::postures::give(w, d, stance);
    w.units.cold[d].parent = mother;
    w.units.cold[d].orders.push(Order::Assist { target: mother });
    // même éclosion qu'un œuf pondu par une graine-mère (coque qui se fane, petit qui sort en grandissant)
    w.ev(crate::ponte::EV_HATCH, fx, fy, U_EGG_S as i32 | (U_GNAWER as i32) << 8, owner as i32 | (facing as i32) << 8);
}

// ---------- Méduse céleste ----------

/// Rayon (sous-unités) au plus d'une proie des filaments de la méduse céleste : une petite unité (rongeur, robot de
/// ligne, char léger, char glisseur…), jamais un commandant ; ni géant, ni bâtiment, ni avion (arme au sol, M_LAND).
pub const PREY_R: i32 = 170;
/// Traînée de la méduse : une flaque toutes les MEDUSA_TRAIL ticks tant qu'elle avance (2 s : une flaque toutes les
/// 2,8 cases à sa vitesse), de TRAIL_R de rayon (1,75 case), TRAIL_DMG dégâts par ACID_PERIOD, pendant TRAIL_TICKS
/// (8 s) : quatre flaques au plus par méduse (six avec Venin), loin des MAX_ACID.
pub const MEDUSA_TRAIL: u32 = 40;
pub const TRAIL_R: i32 = 448;
pub const TRAIL_DMG: i32 = 10;
pub const TRAIL_TICKS: u32 = 160;

/// L'unité `t` est-elle une proie possible des filaments de la méduse ?
#[inline]
pub fn small_prey(w: &World, t: usize) -> bool {
    let d = udef(w.units.kind[t]);
    d.radius <= PREY_R && !d.commander
}

/// Méduse céleste (appelée chaque tick par `units::special`) : en avançant, elle sème derrière elle une traînée de
/// flaques d'acide. Rien de sauvegardé : la cadence suit le tick et l'identifiant de la méduse.
pub fn medusa_trail(w: &mut World, s: usize) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    if (x == w.units.px[s] && y == w.units.py[s]) || !w.tick.wrapping_add(w.unit_id(s)).is_multiple_of(MEDUSA_TRAIL) {
        return;
    }
    // (poches à acide détruites : composants.rs)
    if crate::composants::lost(w, s, crate::composants::Role::Trail) {
        return;
    }
    let owner = w.units.owner[s];
    spill(w, owner, x, y, TRAIL_R, TRAIL_DMG, TRAIL_TICKS);
}

// ---------- Ichneumon ----------

/// Durée de la ponte d'un ichneumon (ticks : 20 s).
pub const PARASITE_TICKS: u32 = 400;

/// Rongeurs que libère une unité parasitée qui meurt, selon sa taille : 2 (rayon de moins de 150 : rongeur, robot de
/// ligne, char léger), 3 (moins de 300 : char lourd, robot de choc, carapace), 4 au-delà (marcheur de siège, géants).
pub fn parasite_brood(kind: u16) -> u32 {
    match udef(kind).radius {
        r if r < 150 => 2,
        r if r < 300 => 3,
        _ => 4,
    }
}

/// Aiguillon de l'ichneumon arrivé sur `t` (appelé par `combat::update_projectiles`) : une unité ennemie (pas un
/// bâtiment), bête de la faune comprise, est parasitée par le joueur `owner` pendant PARASITE_TICKS ; un nouveau coup
/// relance le délai (et la prend à un autre ichneumon).
pub fn parasitize(w: &mut World, t: u32, owner: u8) {
    let Some(u) = w.unit(t) else { return };
    if w.team_of(w.units.owner[u]) == w.team_of(owner) {
        return;
    }
    let until = w.tick + PARASITE_TICKS;
    let c = &mut w.units.cold[u];
    c.parasite = until;
    c.parasite_by = owner + 1;
}

/// Une unité parasitée vient de mourir (appelée à la fin de `combat::kill_unit`, son emplacement déjà libéré) : si la
/// ponte court encore (`until` : fin du délai, `by` : joueur de l'ichneumon + 1), des rongeurs sortent de la carcasse
/// (2 à 4 selon sa taille, `kind`), au joueur de l'ichneumon. Chacun coûte son prix, pris d'un coup dans le premier
/// réseau de ce joueur qui l'a (`souche::take_any`, comme la ponte de la ruche errante) ; sans réserve ou à la limite
/// d'unités, plus rien ne sort. Même éclosion à l'écran qu'un œuf (`EV_HATCH`).
pub fn parasite_hatch(w: &mut World, kind: u16, until: u32, by: u8, x: i32, y: i32, facing: u16) {
    if by == 0 || w.tick >= until {
        return;
    }
    let owner = by - 1;
    if !w.players.get(owner as usize).is_some_and(|p| p.alive) {
        return;
    }
    let n = parasite_brood(kind);
    let dues: Vec<(u8, i32)> = udef(U_GNAWER).cost.iter().map(|&(it, q)| (it, q as i32)).collect();
    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
    let r = (udef(kind).radius / 2) as i64;
    let land = crate::units::pass_mask(Layer::Land);
    for k in 0..n {
        if w.players[owner as usize].unit_count >= UNIT_CAP {
            return;
        }
        // autour de la carcasse, sur la terre ferme (une carcasse de navire loin du rivage ne libère rien)
        let a = facing.wrapping_add((k * 65536 / n) as u16);
        let sx = (x + (w.trig.cos(a) as i64 * r / 16384) as i32).clamp(0, mx);
        let sy = (y + (w.trig.sin(a) as i64 * r / 16384) as i32).clamp(0, my);
        let (fx, fy) = crate::buildings::free_spot_near(w, sx, sy, land);
        if !w.map.passable(fx / TILE, fy / TILE, land) {
            return;
        }
        if !crate::souche::take_any(w, owner, &dues) {
            return;
        }
        let id = w.spawn_unit(U_GNAWER, owner, fx, fy);
        let d = slot_of(id);
        w.units.facing[d] = a;
        w.ev(crate::ponte::EV_HATCH, fx, fy, U_EGG_S as i32 | (U_GNAWER as i32) << 8, owner as i32 | (a as i32) << 8);
    }
}

/// Guérison de la Reine, en % de celle des organismes (21 décembre 2026 : « la reine heal un peu trop vite sur le
/// terreau ») : 1,5 % de ses PV par seconde sur le terreau au lieu de 2 %, 3 % enracinée au lieu de 4 %.
pub const QUEEN_HEAL: i32 = 75;

/// Rayon (cases) autour d'une nourrice, d'une matrone, où les organismes guérissent comme sur le terreau.
pub const NURSE_R: i32 = 5;
pub const MATRON_R: i32 = 9;

/// Organismes à portée d'une nourrice ou d'une matrone de leur joueur (par unité).
fn nursed(w: &World) -> Vec<bool> {
    let mut out = Vec::new();
    for s in 0..w.units.alive.len() {
        let reach = match w.units.kind[s] {
            U_NURSE => NURSE_R,
            U_MATRON | U_HIVE => MATRON_R,
            // Chimère : ses glandes
            U_CHIMERA => match crate::chimere::gland_reach(w, s) {
                0 => continue,
                r => r,
            },
            _ => continue,
        };
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        if out.is_empty() {
            out = vec![false; w.units.alive.len()];
        }
        let (x, y, o) = (w.units.x[s], w.units.y[s], w.units.owner[s]);
        let r = reach * TILE;
        let units = &w.units;
        w.grid.fine.query(x, y, r, |t| {
            if units.alive[t] && units.owner[t] == o && dist2(x, y, units.x[t], units.y[t]) <= (r as i64).pow(2) {
                out[t] = true;
            }
        });
    }
    out
}

/// Organismes de la Souche, une fois par tick : flaques ; toutes les ORGAN_PERIOD ticks, guérison (terreau,
/// nourrice, sous terre) et Reine enracinée.
pub fn update_units(w: &mut World) {
    update_acid(w);
    if !w.tick.is_multiple_of(ORGAN_PERIOD) || !w.players.iter().any(|p| p.race == RACE_SOUCHE) {
        return;
    }
    // entretien en eau : les organismes d'un joueur à sec depuis plus du délai de grâce se dessèchent
    let drying = crate::eau::upkeep(w);
    let nursed = nursed(w);
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        let owner = w.units.owner[s];
        // organismes, et bêtes apprivoisées (nids greffés)
        let kind = w.units.kind[s];
        if !(udef(kind).bio || crate::souche::is_beast(kind)) || !crate::souche::is_souche(w, owner) {
            continue;
        }
        let root = rooted(w, s);
        if root {
            let net = soil(w, s);
            crate::souche::feed(w, owner, net, q_seve(w, owner), 0);
        }
        let max = w.max_hp(s);
        if drying.get(owner as usize).copied().unwrap_or(false) && crate::eau::thirst_of(kind) > 0 {
            // dessèchement : plus de guérison, une perte lente jusqu'au plancher, jamais la mort
            let floor = max * crate::eau::DRY_FLOOR / 100;
            if w.units.hp[s] > floor {
                w.units.hp[s] = (w.units.hp[s] - (max * crate::eau::DRY_PERMIL / 1000).max(1)).max(floor);
            }
            continue;
        }
        if !crate::composants::hurt(w, s) || w.units.hp[s] <= 0 {
            continue;
        }
        let quick = has(w, owner, T_S_QUICK_SAP);
        let (x, y) = (w.units.x[s] / TILE, w.units.y[s] / TILE);
        let home = nursed.get(s).copied().unwrap_or(false) || buried(w, s) || net_at(w, owner, x, y) != 0;
        // ‰ des PV maximum par seconde
        let mut permil = match (home, quick) {
            (true, true) => 40,
            (true, false) => 20,
            (false, true) => 10,
            (false, false) => 0,
        };
        if root {
            permil *= 2;
        }
        // la Reine guérit un quart moins vite que les organismes (QUEEN_HEAL)
        if kind == U_QUEEN {
            permil = permil * QUEEN_HEAL / 100;
        }
        if permil > 0 {
            crate::composants::heal(w, s, (max * permil / 1000).max(1));
        }
    }
}
