//! Unités : exécution des ordres, déplacement, construction, recyclage, transport, capacités spéciales.

use crate::buildings::{self, dims};
use crate::data::*;
use crate::fixed::{angle_diff, dist, dist2, turn_towards, TILE};
use crate::flow::{self, AT_GOAL, NO_DIR};
use crate::map::{P_HOVER, P_LAND, P_NAVAL};
use crate::world::*;

/// Distance (sous-unités) à laquelle le commandant récupère les objets d'un tapis.
const COLLECT_RANGE: i32 = 3 * TILE;

/// Ramassage (ordre Pickup) : distance au bord du bâtiment à laquelle le constructeur prend sa sortie.
pub const PICKUP_RANGE: i32 = 3 * TILE;
/// Livraison (ordre Deliver) : distance au bord du dépôt à laquelle le constructeur y dépose sa soute.
pub const DELIVER_RANGE: i32 = 3 * TILE;
/// État du ramassage, gardé dans `UnitCold::timer` tant que l'ordre Pickup est en tête de file.
pub const PK_GOING: u16 = 0;
/// posté : prend ce qui sort, à mesure
pub const PK_WORKING: u16 = 1;
/// soute d'un ingénieur pleine : ses drones la vident dans un dépôt
pub const PK_FULL: u16 = 2;
/// soute pleine et rien ne la vide : soute du commandant (un dépôt) pleine pour ce produit, ou aucun
/// dépôt n'a de place pour ce que porte l'ingénieur
pub const PK_STUCK: u16 = 3;

/// Le joueur `p` peut-il ramasser la sortie du bâtiment `b` ? Ses propres extracteurs et fabricants
/// terminés (foreuses et fabricants des Transhumants compris).
pub fn pickup_ok(w: &World, p: u8, b: usize) -> bool {
    let bb = &w.buildings[b];
    bb.alive && bb.owner == p && bb.complete() && matches!(bb.def().class, BClass::Extractor | BClass::Crafter)
}

/// Le constructeur `s` est-il à moins de `range` du bord du bâtiment `b` ? Renvoie aussi le centre.
fn near_building(w: &World, s: usize, b: usize, range: i32) -> (bool, i32, i32, i32) {
    let (tx, ty) = w.buildings[b].center();
    let (bw, bh) = w.buildings[b].size();
    let reach = bw.max(bh) * TILE / 2 + range;
    (dist(w.units.x[s], w.units.y[s], tx, ty) <= reach, tx, ty, reach)
}

/// Récolte du commandant (ordre Harvest) : distance au centre de la case du gisement (sous-unités).
pub const HARVEST_RANGE: i32 = 3 * TILE;
/// Durée d'un cycle de récolte, en multiple de la durée de la recette de fonderie : extraire puis
/// fondre un minerai prend 2 fois le temps de fonte d'une fonderie de base (plaque de fer ou de cuivre :
/// 80 ticks, soit 0,25 par seconde ; plaquette de silicium : 120 ticks). Une chaîne extracteur +
/// fonderie de base sort 0,5 plaque par seconde, et jusqu'à 1,15 améliorée.
pub const HARVEST_SLOWDOWN: u32 = 2;
/// État de la récolte, gardé dans `UnitCold::timer` tant que l'ordre Harvest est en tête de file.
pub const HV_GOING: u16 = 0;
pub const HV_WORKING: u16 = 1;
/// canon du commandant occupé par un ennemi à portée : la fonderie s'arrête
pub const HV_COMBAT: u16 = 2;
/// soute pleine pour le produit fondu
pub const HV_FULL: u16 = 3;

/// Recette de fonderie utilisable par la récolte du commandant du joueur `owner` sur la case (x, y) :
/// gisement fondable, et recette débloquée (la plaquette de silicium demande l'électronique).
pub fn harvest_recipe(w: &World, owner: u8, x: i32, y: i32) -> Option<usize> {
    if !w.map.inside(x, y) {
        return None;
    }
    let r = smelt_recipe(w.map.deposit[w.map.idx(x, y)])?;
    if w.players[owner as usize].has_tech(RECIPES[r].tech) {
        Some(r)
    } else {
        None
    }
}

/// Ticks d'un cycle de récolte (multiplicateur de ressources 100 %).
pub fn harvest_cycle(r: usize) -> u32 {
    RECIPES[r].time as u32 * HARVEST_SLOWDOWN
}

/// Récolte d'un ingénieur : ticks pour extraire une unité de ressource brute (au rythme du commandant,
/// 4 s, multiplicateur de ressources 100 %, gisement normal). Il n'a pas de fonderie : il garde le brut.
pub const ENG_HARVEST_TICKS: u32 = 80;

/// Ingénieur : constructeur à soute qui n'est pas un commandant (drones ingénieurs des trois modèles).
pub fn is_engineer(kind: u16) -> bool {
    let d = udef(kind);
    !d.commander && d.build_power > 0 && d.hold > 0
}

/// Ce que l'unité `kind` du joueur `owner` récolte sur la case (x, y) : (ressource brute, produit, ticks
/// d'un cycle à 100 %). Commandant (robot de commandement) : il fond le minerai (`harvest_recipe`).
/// Ingénieur : la ressource brute de tout gisement (minerais, silicium, hydrocarbure, cristal ; pas un
/// geyser), sans recherche. Chariot de convoi des Transhumants : la même, deux fois plus lentement qu'un
/// ingénieur (`chariots::CART_HARVEST_TICKS` : un dépannage), qu'il rapporte à son foyer. Les autres unités
/// ne récoltent pas.
pub fn harvest_yield(w: &World, owner: u8, kind: u16, x: i32, y: i32) -> Option<(u8, u8, u32)> {
    if crate::legataires::is_collector(kind) {
        return crate::legataires::yield_at(w, x, y).map(|it| (it, it, 0));
    }
    if kind == U_COMMANDER {
        let r = harvest_recipe(w, owner, x, y)?;
        return Some((RECIPES[r].inputs[0].0, RECIPES[r].output.0, harvest_cycle(r)));
    }
    let cycle = if kind == U_T_CART { crate::chariots::CART_HARVEST_TICKS } else { ENG_HARVEST_TICKS };
    if !(kind == U_T_CART || is_engineer(kind)) || !w.map.inside(x, y) {
        return None;
    }
    let raw = w.map.deposit[w.map.idx(x, y)];
    // chariot des Transhumants : avec la Fonte mixte, du minerai métallique sur le fer et le cuivre, comme la foreuse
    let out = if kind == U_T_CART { crate::transhumants::drill_output(w, owner, raw) } else { raw };
    (raw != 0 && raw <= CRYSTAL).then_some((raw, out, cycle))
}

#[inline]
pub fn move_class(layer: Layer) -> Option<u8> {
    match layer {
        Layer::Land => Some(0),
        Layer::Hover => Some(1),
        Layer::Naval | Layer::Sub => Some(2),
        Layer::Air => None,
    }
}
#[inline]
pub fn pass_mask(layer: Layer) -> u8 {
    match layer {
        Layer::Land => P_LAND,
        Layer::Hover => P_HOVER,
        Layer::Naval | Layer::Sub => P_NAVAL,
        Layer::Air => 0xff,
    }
}
/// L'unité `s` passe-t-elle sur la lave (voir lave.rs) ? Les « bâtiments » des Transhumants : l'Arche, ses remorques
/// et ses tourelles, les chenillards ; et le chariot de convoi qui a des patins réfractaires, ou qui est attelé à une
/// Arche (remorqué, il la suit). Pas les robots ni les autres unités.
pub fn crosses_lava(w: &World, s: usize) -> bool {
    let kind = w.units.kind[s];
    match kind {
        U_ARK | U_ARK_CAR => true,
        U_T_CART => crate::ameliorations::at(w.units.cold[s].mods, 0) == crate::ameliorations::M_CART_LAVA || w.unit(w.units.cold[s].parent).is_some_and(|a| w.units.kind[a] == U_ARK),
        _ => crate::ameliorations::is_turret(kind) || udef(kind).deploys != NO_KIND,
    }
}

/// Couche de l'unité `s` : celle de son type, ou celle de l'autre mode pour une unité des Anciens qui vole au lieu de
/// rouler, ou rase le sol au lieu de voler (legataires/modes.rs).
#[inline]
pub fn layer_of(units: &Units, s: usize) -> Layer {
    let d = udef(units.kind[s]);
    if d.race == RACE_LEGAT && units.cold[s].flip {
        crate::legataires::modes::other(d.layer)
    } else {
        d.layer
    }
}

/// Masque de passabilité de l'unité `s` : celui de sa couche, plus la lave pour un glisseur qui la traverse.
#[inline]
pub fn unit_mask(w: &World, s: usize) -> u8 {
    let m = pass_mask(crate::units::layer_of(&w.units, s));
    if m == P_HOVER && !w.map.lava.is_empty() && crosses_lava(w, s) {
        crate::map::P_LAVA_HOVER
    } else {
        m
    }
}

/// Classe de déplacement de l'unité `s` (champs de flux) : celle de sa couche, ou celle de la lave pour un glisseur qui
/// la traverse, sur une carte qui en a (sinon, la lave n'existe pas : la classe des glisseurs suffit).
#[inline]
pub fn unit_class(w: &World, s: usize) -> Option<u8> {
    let c = move_class(crate::units::layer_of(&w.units, s));
    if c == Some(1) && w.nav.classes > flow::LAVA_CLASS && crosses_lava(w, s) {
        Some(flow::LAVA_CLASS as u8)
    } else {
        c
    }
}

/// Avion à voilure fixe : avance toujours, tourne en rond autour de sa cible. (Les autres volants, dont la méduse céleste
/// et les vaisseaux à antigravité des Anciens, font du surplace.)
#[inline]
pub fn fixed_wing(kind: u16) -> bool {
    let d = udef(kind);
    d.layer == Layer::Air && d.race != RACE_LEGAT && !matches!(kind, U_TRANSPORT | U_HEAVY_TRANSPORT | U_MOTHERSHIP | U_HYPER | U_DRAGON | U_STAR_CRUISER | U_MEDUSA) && !matches!(d.key, "gunship" | "heavy_gunship")
}
/// Unité à pattes (robots, marcheurs) : elle change de direction en marchant, sans pivoter sur place,
/// et le haut de son corps vise sa prochaine cible pendant la marche.
#[inline]
pub fn legged(kind: u16) -> bool {
    matches!(
        udef(kind).key,
        "behemoth" | "commander" | "line_robot" | "assault_walker" | "siege_walker" | "shock_robot" | "heavy_artillery" | "spider" | "colossus" | "fortress" | "mastodon" | "hauler" | "beast_s" | "beast_m" | "beast_l" | "mastiff" | "shepherd"
    )
}

/// Vaisseau colossal (cuirassé stellaire, vaisseau amiral des Anciens : 16 cases de long et plus). Il vole au-dessus des autres :
/// les petits volants passent dessous sans s'écarter, seuls les gros vaisseaux gardent leurs distances avec lui.
#[inline]
pub fn colossal(kind: u16) -> bool {
    let d = udef(kind);
    d.layer == Layer::Air && d.radius > 1500
}

#[inline]
pub fn turn_rate(kind: u16) -> i32 {
    let d = udef(kind);
    if fixed_wing(kind) {
        700
    } else if legged(kind) {
        // des jambes tournent vite : un demi-tour en 8 ticks
        4096
    } else if colossal(kind) {
        // (un demi-tour en 7,5 s)
        220
    } else if d.radius > 500 {
        500
    } else if d.radius > 280 {
        900
    } else {
        2000
    }
}

pub fn build_range(kind: u16, dir: u8) -> i32 {
    let (bw, bh) = dims(kind, dir);
    (6 + bw.max(bh) / 2) * TILE
}

/// Distance (sous-unités, du centre) à laquelle un ouvrier de la Souche travaille sur un organe de la Souche : au
/// contact, une case et demie au-delà de son bord (il creuse, soigne et aide sur place, sans rayon).
pub fn contact_range(bb: &Building) -> i32 {
    let (bw, bh) = bb.size();
    bw.max(bh) * TILE / 2 + 3 * TILE / 2
}

/// Distance à laquelle l'ouvrier `s` travaille sur le bâtiment `b` : celle d'un chantier (`build_range`), ou au
/// contact pour un ouvrier de la Souche sur un organe de la Souche (`contact_range`).
pub fn work_range(w: &World, s: usize, b: usize) -> i32 {
    let bb = &w.buildings[b];
    if udef(w.units.kind[s]).race == RACE_SOUCHE && bb.def().race == RACE_SOUCHE {
        contact_range(bb)
    } else {
        build_range(bb.kind, bb.dir)
    }
}

/// Libère le but de déplacement de l'unité.
pub fn clear_goal(w: &mut World, s: usize) {
    let g = w.units.cold[s].goal;
    if g != 0 {
        flow::release_goal(w, g);
        w.units.cold[s].goal = 0;
    }
}

pub fn pop_order(w: &mut World, s: usize) {
    clear_goal(w, s);
    let c = &mut w.units.cold[s];
    if !c.orders.is_empty() {
        c.orders.remove(0);
    }
    c.stuck = 0;
    c.noprog = 0;
    c.best_dist = i32::MAX;
    c.timer = 0;
    c.work = 0;
    // en route avec un chargement : il pose aussi ce qu'il porte aux chantiers suivants de la file
    if c.supply_at != crate::drones::SUPPLY_EN_ROUTE {
        c.supply_at = NONE;
    }
}

pub fn clear_orders(w: &mut World, s: usize) {
    clear_goal(w, s);
    let c = &mut w.units.cold[s];
    // (entraide en cours : la place où revenir est oubliée ; Tenir la position garde la sienne)
    if c.stance & crate::postures::STANCE_MASK != crate::postures::STANCE_HOLD {
        c.post = [crate::postures::NO_POST, 0];
    }
    c.orders.clear();
    c.stuck = 0;
    c.noprog = 0;
    c.best_dist = i32::MAX;
    c.timer = 0;
    c.work = 0;
    c.supply_at = NONE;
}

/// Déplace l'unité vers (tx, ty). Renvoie vrai à l'arrivée (à moins de `stop`).
pub fn steer(w: &mut World, s: usize, tx: i32, ty: i32, gx: i32, gy: i32, stop: i32) -> bool {
    steer_paced(w, s, tx, ty, gx, gy, stop, i32::MAX, 20, false)
}

/// Écart de cap (16 bits) d'une unité en formation qui contourne un voisin : 60 degrés.
const SIDESTEP: u16 = 10923;

/// Anticipation : horizon (ticks) sur lequel un chenillard ou un chariot prolonge son trajet et celui de ses voisins.
const ANTICIPATE_TICKS: i64 = 50;
/// Caps essayés (écart au cap voulu, 16 bits) : tout droit, puis 20, 40 et 60 degrés, à droite d'abord.
const ANTICIPATE_TURNS: [i32; 7] = [0, -3641, 3641, -7282, 7282, -10923, 10923];
/// Distance gardée entre deux unités qui se croisent, en pour cent de la somme de leurs rayons.
const ANTICIPATE_GAP: i64 = 100;

/// Chenillards et chariots des Transhumants : ils anticipent le trajet de leurs voisins (`anticipate`).
pub fn anticipates(kind: u16) -> bool {
    crate::ancrage::is_crawler(kind) || kind == U_T_CART
}

/// Anticipation d'un chenillard ou d'un chariot `s` qui veut aller au cap `heading` à `speed` : chaque voisin au sol
/// (unités et remorques, alliées ou non) a un trajet prévu, son dernier pas prolongé (`World::moves`) s'il est en marche,
/// l'arrêt sinon (un chariot qui attend à un module, sa navette en cours, ne roule pas).
/// Parmi quelques caps (tout droit, 20, 40 ou 60 degrés de part et d'autre, à droite d'abord) et allures (pleine,
/// moitié, arrêt), l'unité prend celui qui coûte le moins : l'écart au cap voulu et le ralentissement, plus, pour chaque
/// voisin que ce trajet toucherait dans les ANTICIPATE_TICKS ticks, d'autant plus que le choc est proche. Deux unités
/// face à face s'écartent donc toutes deux sur leur droite, au lieu de se bousculer ; la plus rapide double la plus
/// lente par le côté. Ne comptent pas : l'Arche déployée (son bâtiment bloque déjà), ni le voisin auquel l'unité se rend
/// (but (tx, ty) sous lui). Calcul en entiers, voisins par la grille (indices croissants dans chaque case).
fn anticipate(w: &World, s: usize, heading: u16, speed: i32, tx: i32, ty: i32) -> (u16, i32) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let r = crate::ameliorations::radius(&w.units, s);
    let st = udef(w.units.kind[s]).strides;
    let h = ANTICIPATE_TICKS;
    let reach = r + 700 + h as i32 * (speed + 40);
    let units = &w.units;
    // voisins : position relative, vitesse prévue (sous-unités par tick), distance à garder
    let mut near: Vec<(i64, i64, i64, i64, i64)> = Vec::new();
    w.grid.fine.query(x, y, reach, |o| {
        if o == s || !units.alive[o] || units.cold[o].carried_by != NONE {
            return;
        }
        let ok = units.kind[o];
        let od = udef(ok);
        if layer_of(units, o) == Layer::Air || crate::essaim::underground(w, o) || crate::mine::is_mine(ok) {
            return;
        }
        let ro = crate::ameliorations::radius(units, o);
        if strides_over(st, r, od.strides, ro) || strides_over(od.strides, ro, st, r) {
            return;
        }
        // l'Arche déployée (son bâtiment bloque déjà) ; le voisin auquel il se rend (Arche, chariot : il y va)
        if (ok == U_ARK && crate::ancrage::held(w, o)) || (ok == U_CITE && crate::legataires::held(w, o)) || dist(units.x[o], units.y[o], tx, ty) <= ro + r {
            return;
        }
        let (dx, dy) = ((units.x[o] - x) as i64, (units.y[o] - y) as i64);
        let rr = (r + ro) as i64 * ANTICIPATE_GAP / 100;
        let far = reach as i64 + ro as i64;
        if dx * dx + dy * dy > far * far {
            return;
        }
        let (vx, vy) = match w.moves.get(o) {
            // (un saut, apparition ou mise en place, n'est pas un pas)
            Some(&(mx, my)) if marching(units, o) => (mx.clamp(-TILE / 2, TILE / 2) as i64, my.clamp(-TILE / 2, TILE / 2) as i64),
            _ => (0, 0),
        };
        near.push((dx, dy, vx, vy, rr));
    });
    if near.is_empty() {
        return (heading, speed);
    }
    let mut best = (i64::MAX, heading, speed);
    let mut consider = |turn: i32, sp: i32, extra: i64| {
        let a = heading.wrapping_add(turn as u16);
        let (cx, cy) = (w.trig.cos(a) as i64 * sp as i64 / 16384, w.trig.sin(a) as i64 * sp as i64 / 16384);
        let mut cost = turn.unsigned_abs() as i64 / 64 + if turn > 0 { 12 } else { 0 } + extra;
        for &(px, py, vx, vy, rr) in &near {
            // temps avant le choc : |p - v t| = rr, v vitesse relative (la nôtre moins la sienne)
            let (rvx, rvy) = (cx - vx, cy - vy);
            let b = px * rvx + py * rvy;
            if b <= 0 {
                continue; // ils s'éloignent
            }
            // déjà au contact : la séparation s'en charge (s'arrêter devant un voisin immobile ne mènerait à rien)
            let c = px * px + py * py - rr * rr;
            if c <= 0 {
                continue;
            }
            let a2 = rvx * rvx + rvy * rvy;
            let disc = b * b - a2 * c;
            if a2 == 0 || disc < 0 {
                continue;
            }
            let ttc = (b - crate::fixed::isqrt(disc as u64) as i64) / a2;
            if ttc < h {
                cost += (h - ttc) * 12;
            }
        }
        if cost < best.0 {
            best = (cost, a, sp);
        }
    };
    for turn in ANTICIPATE_TURNS {
        consider(turn, speed, 0);
        consider(turn, speed / 2, 150);
    }
    consider(0, 0, 300);
    (best.1, best.2)
}

/// Comme `steer`, à une vitesse d'au plus `cap` sous-unités par tick (allure d'un groupe en formation).
/// `patience` : ticks sans rapprochement, près du but, avant de s'arrêter là (foule autour du but).
#[allow(clippy::too_many_arguments)]
/// `form` : déplacement en formation (la place (tx, ty) garde son écart au but du groupe (gx, gy)).
pub fn steer_paced(w: &mut World, s: usize, tx: i32, ty: i32, gx: i32, gy: i32, stop: i32, cap: i32, patience: u16, form: bool) -> bool {
    let kind = w.units.kind[s];
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let d = dist(x, y, tx, ty);
    if d <= stop && !fixed_wing(kind) {
        return true;
    }
    if crate::essaim::rooted(w, s) {
        // la Reine se déracine avant de bouger
        crate::essaim::uproot(w, s, true);
        return false;
    }
    if kind == U_DEPLOY_TURRET && w.units.cold[s].deployed {
        // la tourelle mobile déployée se replie (2 s) avant de bouger (tourelle_mobile.rs)
        crate::tourelle_mobile::fold(w, s);
        return false;
    }
    if w.units.cold[s].deployed && kind != U_WORM {
        // une unité déployée se replie avant de bouger (le ver-gouffre, lui, avance sous terre)
        w.units.cold[s].deployed = false;
        w.units.cold[s].timer = 0;
    }
    let mut heading = w.trig.atan2((ty - y) as i64, (tx - x) as i64);
    // l'unité suit un champ de flux valide (chemin connu, éventuellement un long détour)
    let mut following = false;
    // la ligne droite vers sa place bute sur un obstacle (mur, portail à prendre) : l'unité suit le champ de flux
    let mut detour = false;
    if legged(kind) && w.units.cold[s].wtarget[0] == NONE {
        // le haut du corps se tourne vers la destination pendant que les jambes suivent le chemin
        // (en combat, la visée de l'arme prend le relais : voir combat::unit_weapons)
        w.units.cold[s].turret = w.trig.atan2((gy - y) as i64, (gx - x) as i64);
    }
    if let Some(class) = unit_class(w, s) {
        // le champ de flux mène au but du groupe ; une unité dont la place est loin de ce but (grand
        // groupe, formation) la rejoint en ligne droite dès qu'elle en est aussi près que sa place,
        // sinon elle tournerait autour du but du groupe sans jamais atteindre sa place
        // En formation, l'unité lit le champ là où serait le but du groupe si elle était à sa place
        // (sa position moins son écart dans la formation) : elle suit un chemin parallèle à celui du
        // centre du groupe, et le groupe garde sa disposition en route au lieu de se resserrer sur le
        // chemin le plus court. Bloquée (passage étroit) ou hors du champ, elle lit sa propre case.
        let far = d > 5 * TILE && (form || (tx == gx && ty == gy) || dist(x, y, gx, gy) > dist(tx, ty, gx, gy) + 5 * TILE);
        // Près de sa place, elle y va tout droit si la ligne est libre ; sinon (sa place est derrière un mur, de
        // l'autre côté d'un portail) elle suit le champ et ne compte pas ce détour comme une absence de progrès.
        let m = unit_mask(w, s);
        let team = w.team_of(w.units.owner[s]);
        // (seulement vers une place sur une case libre : une cible sur un bâtiment, un chantier, garde la ligne droite)
        if d > TILE / 2 && (!far || d <= stop + 6 * TILE) && flow::tile_ok(w, m, team, tx.div_euclid(TILE), ty.div_euclid(TILE)) {
            detour = !flow::line_clear(w, m, team, x, y, tx, ty, stop);
        }
        if far || detour {
            if w.units.cold[s].goal == 0 {
                let key = flow::acquire_goal(w, class, gx / TILE, gy / TILE, team);
                w.units.cold[s].goal = key;
            }
            let key = w.units.cold[s].goal;
            let (vx, vy) = (x - (tx - gx), y - (ty - gy));
            let mut cell = (NO_DIR, 0);
            if far && form && w.units.cold[s].stuck < 10 && (vx, vy) != (x, y) {
                let c = flow::flow_cell(w, key, vx.div_euclid(TILE), vy.div_euclid(TILE));
                // la direction lue à la place virtuelle doit être un pas possible d'ici, et l'unité ne doit longer aucun
                // obstacle : sinon (le mur à côté du portail que prend le centre du groupe), elle suit sa propre case et
                // longe le mur jusqu'au portail, au lieu d'aller et venir entre les deux lectures
                let (ux, uy) = (x / TILE, y / TILE);
                let open = || (0..8u8).all(|k| flow::step_ok(w, m, team, ux, uy, k));
                if c.0 == AT_GOAL || (c.0 < 8 && open()) {
                    cell = c;
                }
            }
            if cell.0 == NO_DIR {
                cell = flow::flow_cell(w, key, x / TILE, y / TILE);
            }
            let (fd, fan) = cell;
            if fd != NO_DIR && fd != AT_GOAL {
                // le champ ne connaît que 8 directions ; si la ligne droite vers la destination passe
                // entre deux directions qui sont toutes deux sur un plus court chemin, l'unité la suit
                // (sinon elle avancerait en escalier, d'abord en diagonale puis tout droit)
                let fh = (fd as u16).wrapping_mul(8192);
                let diff = angle_diff(heading, fh);
                let side = if diff > 0 { (fd + 1) & 7 } else { (fd + 7) & 7 };
                // (en détour, la ligne droite bute sur l'obstacle : le champ seul)
                if detour || !(diff.abs() <= 8192 && fan & (1 << fd) != 0 && fan & (1 << side) != 0) {
                    heading = fh;
                }
                following = true;
            }
        }
    }
    // en formation, une unité qui bute sur un voisin déjà à sa place le contourne, d'un côté puis de l'autre (pas
    // celle qui suit le champ : elle longerait le mur de travers au lieu d'aller au portail)
    let blocked = w.units.cold[s].noprog;
    if form && blocked > 6 && d > TILE / 2 && !following {
        let side = (blocked as usize / 25 + s) & 1 == 0;
        heading = if side { heading.wrapping_add(SIDESTEP) } else { heading.wrapping_sub(SIDESTEP) };
    }
    // en formation, au plus l'allure du groupe (`cap`) ; une bête qui charge sa proie court plus vite ;
    // sur le terreau de la Souche, plus lente (ennemie) ou plus rapide (organisme chez lui)
    let speed = crate::ameliorations::speed(w, s).min(cap.max(1));
    let speed = crate::essaim::speed(w, s, crate::nature::charge_speed(w, s, speed));
    // bulle d'une Cité ennemie sur la route : l'unité en fait le tour (legataires/dome.rs)
    if !w.domes.is_empty() {
        heading = crate::legataires::dome::around(w, s, heading, tx, ty);
    }
    // chenillards et chariots : ils anticipent le trajet de leurs voisins (pas près du but, pas attelés, pas s'ils sont
    // coincés depuis 2 s ni s'ils ne se rapprochent plus du but depuis 3 s : la séparation reprend la main)
    let (heading, go) = if anticipates(kind) && d > 3 * TILE && w.units.cold[s].stuck < 40 && w.units.cold[s].noprog < 60 && crate::convoi::towed_by(w, s).is_none() {
        anticipate(w, s, heading, speed, tx, ty)
    } else {
        (heading, speed)
    };
    let f = w.units.facing[s];
    let nf = turn_towards(f, heading, turn_rate(kind));
    w.units.facing[s] = nf;
    let diff = angle_diff(heading, nf).abs();
    let mut sp = if fixed_wing(kind) {
        go
    } else if legged(kind) {
        // une unité à pattes ne s'arrête jamais pour tourner : elle ralentit dans les virages serrés
        if diff < 6000 {
            go
        } else {
            go / 2
        }
    } else if diff < 6000 {
        go
    } else if diff < 14000 {
        go / 2
    } else {
        0
    };
    if !fixed_wing(kind) && d < sp {
        sp = d;
    }
    if sp > 0 {
        let vx = (w.trig.cos(nf) as i64 * sp as i64 / 16384) as i32;
        let vy = (w.trig.sin(nf) as i64 * sp as i64 / 16384) as i32;
        try_move(w, s, vx, vy);
    }
    // détection de blocage : `stuck` compte les ticks sans mouvement réel,
    // `noprog` les ticks sans rapprochement du but (foule autour du point d'arrivée)
    let moved = (w.units.x[s] - x).abs() + (w.units.y[s] - y).abs();
    let nd = dist(w.units.x[s], w.units.y[s], tx, ty);
    let c = &mut w.units.cold[s];
    if moved * 4 < speed {
        c.stuck = c.stuck.saturating_add(1);
    } else {
        c.stuck = c.stuck.saturating_sub(2);
    }
    if nd + 16.min(speed / 2) < c.best_dist {
        c.best_dist = nd;
        c.noprog = 0;
    } else if following && moved * 4 >= speed && (nd > stop + 6 * TILE || (detour && dist(x, y, gx, gy) > stop + 4 * TILE)) {
        // détour le long du champ de flux (contournement d'un lac, d'une falaise) : l'unité avance,
        // même si elle s'éloigne du but à vol d'oiseau ; ce n'est pas une absence de progrès (de même pour une place
        // derrière un mur, `detour`, tant que l'unité n'est pas dans la foule autour du but du groupe)
    } else {
        c.noprog = c.noprog.saturating_add(1);
    }
    if fixed_wing(kind) {
        return nd <= stop.max(2 * TILE);
    }
    // arrivé si on piétine près du but (groupes), ou si bloqué longtemps
    (c.noprog > patience && nd < stop + 6 * TILE) || c.stuck > 120 || c.noprog > 1200
}

fn try_move(w: &mut World, s: usize, vx: i32, vy: i32) {
    let layer = crate::units::layer_of(&w.units, s);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let mx = w.map.w * TILE - 1;
    let my = w.map.h * TILE - 1;
    let (nx, ny) = ((x + vx).clamp(0, mx), (y + vy).clamp(0, my));
    if layer == Layer::Air {
        w.units.x[s] = nx;
        w.units.y[s] = ny;
        return;
    }
    // (la bulle d'une Cité ennemie ne se traverse pas : legataires/dome.rs)
    let (nx, ny) = if w.domes.is_empty() {
        (nx, ny)
    } else {
        let (vx, vy) = crate::legataires::dome::step(w, s, nx - x, ny - y);
        ((x + vx).clamp(0, mx), (y + vy).clamp(0, my))
    };
    let m = unit_mask(w, s);
    // portail : seules les unités terrestres (et glisseurs) de son équipe le franchissent (buildings::gate_lets)
    let owner = w.units.owner[s];
    let ok = |w: &World, tx: i32, ty: i32| w.map.passable(tx, ty, m) || (m != P_NAVAL && buildings::gate_lets(w, tx, ty, w.team_of(owner)));
    let cur_ok = ok(w, x / TILE, y / TILE);
    if ok(w, nx / TILE, ny / TILE) || !cur_ok {
        w.units.x[s] = nx;
        w.units.y[s] = ny;
    } else if ok(w, nx / TILE, y / TILE) {
        w.units.x[s] = nx;
    } else if ok(w, x / TILE, ny / TILE) {
        w.units.y[s] = ny;
    }
}

/// Oublie le champ de flux de l'unité s'il mène ailleurs qu'en (tx, ty) (à plus de 6 cases).
pub(crate) fn retarget(w: &mut World, s: usize, tx: i32, ty: i32) {
    let g = w.units.cold[s].goal;
    if g != 0 {
        let gt = (g & 0xffff_ffff) as i32;
        if ((gt % w.map.w) - tx / TILE).abs() + ((gt / w.map.w) - ty / TILE).abs() > 6 {
            clear_goal(w, s);
        }
    }
}

/// Chargement avant un chantier hors de portée des dépôts (`UnitCold::supply_at`, décidé par
/// drones::plan) : l'unité va au dépôt, à moins de la moitié de son rayon de ravitaillement, puis y
/// attend que ses drones remplissent sa soute. Faux s'il n'y a pas de chargement à faire.
fn supply_detour(w: &mut World, s: usize) -> bool {
    let Some(d) = crate::drones::Store::resolve(w, w.units.cold[s].supply_at) else { return false };
    let (dx, dy) = d.pos(w);
    let r = udef(w.units.kind[s]).supply * TILE / 2;
    if dist(w.units.x[s], w.units.y[s], dx, dy) > r {
        retarget(w, s, dx, dy);
        steer(w, s, dx, dy, dx, dy, r - TILE);
        w.units.cold[s].stuck = 0;
    } else {
        clear_goal(w, s);
    }
    true
}

/// Puissance de construction effective.
fn build_power(w: &World, s: usize) -> u64 {
    let bp = udef(w.units.kind[s]).build_power as u64;
    bp * w.players[w.units.owner[s] as usize].build_mult as u64 / 100
}

/// Fait progresser la construction du bâtiment `b`. Renvoie faux si le chantier est terminé.
pub fn construct(w: &mut World, s: usize, b: usize) -> bool {
    let bb = &w.buildings[b];
    if !bb.alive {
        return false;
    }
    let def = bb.def();
    let owner = w.units.owner[s] as usize;
    if bb.complete() {
        if bb.hp < def.hp {
            // réparation, pas sous le feu : le constructeur attend REPAIR_LOCK après le dernier coup (sans travailler :
            // un constructeur armé se défend)
            if buildings::repair_wait(w, b) > 0 {
                return true;
            }
            let bp = build_power(w, s) as i32;
            let bb = &mut w.buildings[b];
            bb.hp = (bb.hp + (def.hp / (def.build as i32 * 4).max(4)).max(1) * bp / 10).min(def.hp);
            w.units.cold[s].flags |= UF_WORKING;
            return true;
        }
        return false;
    }
    let work = def.build as u64 * 20 * 10;
    let delta = (build_power(w, s) * BUILD_FULL as u64 / work).max(1) as u32;
    let p2 = (bb.build + delta).min(BUILD_FULL);
    let mut need = [0i32; 4];
    for (k, &(it, n)) in def.cost.iter().enumerate() {
        let total = (n as u64 * p2 as u64).div_ceil(BUILD_FULL as u64) as i32;
        need[k] = total - bb.paid[k] as i32;
        // payé depuis la soute du constructeur, que ses drones remplissent (voir drones.rs)
        if (crate::drones::has(&w.units.cold[s].hold, it) as i32) < need[k] {
            w.buildings[b].stalled = true;
            // ce qu'il a emporté est posé : il peut retourner charger (voir drones::SUPPLY_EN_ROUTE)
            if w.units.cold[s].supply_at == crate::drones::SUPPLY_EN_ROUTE {
                w.units.cold[s].supply_at = NONE;
            }
            return true;
        }
    }
    for (k, &(it, _)) in def.cost.iter().enumerate() {
        crate::drones::take(&mut w.units.cold[s].hold, it, need[k].max(0) as u16);
        w.players[owner].consumed[it as usize] += need[k] as u32;
        w.buildings[b].paid[k] += need[k] as u16;
    }
    let bb = &mut w.buildings[b];
    bb.stalled = false;
    bb.hp = (bb.hp + crate::buildings::site_hp_gain(def.hp, bb.build, p2)).min(def.hp);
    bb.build = p2;
    w.units.cold[s].flags |= UF_WORKING;
    if p2 >= BUILD_FULL {
        buildings::complete_building(w, b);
        return false;
    }
    true
}

fn reclaim_wreck(w: &mut World, s: usize, wk: usize) -> bool {
    let bp = build_power(w, s) as i32;
    let amount = (bp / 5).max(1);
    // dans la soute de l'ingénieur, dans la limite de sa place (ses drones la vident dans un dépôt)
    let room = crate::drones::hold_room(w, s, IRON_PLATE) as i32;
    if room == 0 {
        // soute pleine (ou pas de soute) : le recyclage s'arrête
        return false;
    }
    let amount = amount.min(room);
    let wr = &mut w.wrecks[wk];
    let take_iron = amount.min(wr.iron);
    wr.iron -= take_iron;
    let take_steel = (amount - take_iron).min(wr.steel);
    wr.steel -= take_steel;
    let empty = wr.iron <= 0 && wr.steel <= 0;
    crate::drones::put(&mut w.units.cold[s].hold, IRON_PLATE, take_iron.max(0) as u16);
    crate::drones::put(&mut w.units.cold[s].hold, STEEL, take_steel.max(0) as u16);
    w.units.cold[s].flags |= UF_WORKING;
    if empty {
        w.wrecks[wk].alive = false;
        w.wfree.push(wk as u32);
        return false;
    }
    true
}

fn deconstruct(w: &mut World, s: usize, b: usize) -> bool {
    let def = w.buildings[b].def();
    let owner = w.buildings[b].owner as usize;
    let work = def.build as u64 * 20 * 10;
    let delta = (build_power(w, s) * 2 * BUILD_FULL as u64 / work).max(1) as u32;
    let bb = &mut w.buildings[b];
    let p2 = bb.build.saturating_sub(delta);
    // ce qui est récupéré va dans la soute de l'ingénieur, sans plafond (remboursement) ; la sève et les
    // sels d'un organe de la Souche retournent à son réseau
    let far = crate::souche::far_of(bb);
    let net = if def.race == RACE_SOUCHE { bb.net } else { 0 };
    let mut back = [(0u8, 0u16); 4];
    for (k, &(it, n)) in def.cost.iter().enumerate() {
        let total = (crate::souche::far_cost(n, far) as u64 * p2 as u64).div_ceil(BUILD_FULL as u64) as u16;
        let refund = bb.paid[k].saturating_sub(total);
        bb.paid[k] -= refund;
        back[k] = (it, refund);
    }
    for (it, n) in back {
        if def.race == RACE_SOUCHE {
            crate::souche::refund(w, net, it, n as i32);
        } else {
            crate::drones::put(&mut w.units.cold[s].hold, it, n);
        }
    }
    let bb = &mut w.buildings[b];
    bb.build = p2;
    w.units.cold[s].flags |= UF_WORKING;
    if p2 == 0 {
        // fragments d'énergie installés : rendus au joueur
        let shards = bb.shards as u32;
        bb.shards = 0;
        let eppz = (bb.kind == B_EPPZ_SOCKET) as u32;
        // rendre aussi le contenu
        let inv = bb.inv;
        let out = bb.out;
        let _ = (inv, out);
        w.players[owner].shards += shards;
        w.players[owner].eppz += eppz;
        // dépôt démonté : son stock part au dépôt le plus proche (remboursement)
        let stash = if crate::drones::is_store(&w.buildings[b]) { std::mem::take(&mut w.buildings[b].stash) } else { Vec::new() };
        let (bx, by) = w.buildings[b].center();
        buildings::remove_building(w, b, false);
        for (it, &n) in stash.iter().enumerate() {
            crate::drones::refund(w, owner as u8, bx, by, it as u8, n as u32);
        }
        return false;
    }
    if bb.build < BUILD_FULL && bb.def().class == BClass::Belt && bb.line != NONE {
        let (x, y) = (bb.x, bb.y);
        crate::belts::rebuild_around(w, &[(x, y)]);
    }
    true
}

// Temps des parties de `update_units` (mesure de `stress_profile`, voir prof.rs) : séparation, ordres, armes.
#[cfg(test)]
thread_local! {
    static PART_NS: std::cell::Cell<[u64; 3]> = const { std::cell::Cell::new([0; 3]) };
}
#[cfg(test)]
#[allow(clippy::disallowed_types)]
fn prof_now() -> Option<std::time::Instant> {
    crate::prof::now()
}
#[cfg(test)]
#[allow(clippy::disallowed_types)]
fn prof_add(i: usize, t0: Option<std::time::Instant>) {
    if t0.is_some() {
        let ns = crate::prof::since(t0);
        PART_NS.with(|p| {
            let mut a = p.get();
            a[i] += ns;
            p.set(a);
        });
    }
}
#[cfg(test)]
fn prof_flush() {
    let a = PART_NS.with(|p| p.replace([0; 3]));
    crate::prof::add_ns("units: séparation", a[0], 1);
    crate::prof::add_ns("units: ordres (déplacement, chemin)", a[1], 1);
    crate::prof::add_ns("units: armes (ciblage, tir)", a[2], 1);
}
#[cfg(not(test))]
#[inline(always)]
fn prof_now() -> u8 {
    0
}
#[cfg(not(test))]
#[inline(always)]
fn prof_add(_i: usize, _t: u8) {}
#[cfg(not(test))]
#[inline(always)]
fn prof_flush() {}

/// Distance de séparation entre deux alliés, en pour cent de la somme de leurs rayons : tous deux en
/// marche, ou l'un des deux au moins à l'arrêt. Entre ennemis, et pour les très grosses unités : 100.
pub const SEP_MARCH: i32 = 75;
pub const SEP_REST: i32 = 90;
/// Part du recouvrement (en huitièmes) qu'une unité en marche corrige face à un allié, un tick sur deux.
/// À 6, deux unités en marche corrigeaient 150 % à elles deux : elles se repoussaient trop loin.
const SEP_MARCH_PUSH: i64 = 3;

/// La grosse unité à pattes (`strides`, rayon `r`) enjambe-t-elle l'autre (`o_strides`, rayon `ro`) ? Seulement une
/// unité nettement plus petite (au plus la moitié de son rayon) et qui n'enjambe pas elle-même : deux grosses unités à
/// pattes se repoussent. Les deux s'ignorent alors à la séparation, dans les deux sens : la grosse passe au-dessus sans
/// pousser ni être ralentie, la petite passe entre ses jambes ; à l'arrêt, chacune reste où elle est.
#[inline]
pub fn strides_over(strides: bool, r: i32, o_strides: bool, ro: i32) -> bool {
    strides && !o_strides && 2 * ro <= r
}

/// Unité en marche : elle suit un ordre de déplacement et n'est pas arrêtée pour tirer. Ne dépend que de
/// l'ordre, jamais du mouvement réel : une unité bousculée à l'arrêt ne passe pas pour une unité en marche.
fn marching(units: &Units, s: usize) -> bool {
    let c = &units.cold[s];
    match c.orders.first() {
        Some(Order::Move { attack, .. }) => !attack || c.wtarget[0] == NONE,
        Some(Order::Patrol { .. } | Order::Attack { .. }) => c.wtarget[0] == NONE,
        Some(Order::Enter { .. } | Order::DeployAt { .. } | Order::Haul { .. } | Order::Tow { .. } | Order::Gather | Order::LayMines { .. } | Order::PlantBeacon { .. } | Order::PlaceRelay { .. } | Order::PlaceGuard { .. } | Order::Found { .. } | Order::Fuse { .. }) => true,
        _ => false,
    }
}

/// Une unité parmi ses voisines : ce que la séparation lit d'elle (update_units).
struct Crowded<'a> {
    w: &'a World,
    s: usize,
    kind: u16,
    id: u32,
    x: i32,
    y: i32,
    r: i32,
    team: u8,
    air: bool,
    strides: bool,
    /// grosse unité (rayon de plus de 500), et vaisseau colossal
    big: bool,
    wide: bool,
    /// elle a des ordres, et elle est en marche (`marching`)
    moving: bool,
    march: bool,
}

impl Crowded<'_> {
    /// Poussée qu'elle reçoit de sa voisine `o` (0, 0 : aucune). Toujours intégrée à la boucle qui l'appelle : le calcul se fait
    /// pour chaque voisine de chaque unité, et un vrai appel coûterait 3 % du tick.
    #[inline(always)]
    fn pushed_by(&self, o: usize) -> (i64, i64) {
        let Crowded { w, s, kind, id, x, y, r, team, air, strides, big, wide, moving, march } = *self;
        let units = &w.units;
        if o == s {
            return (0, 0);
        }
        // trop loin pour se toucher, d'abord : c'est le cas de la plupart des voisines de la grille (tous les tests qui
        // suivent sont des refus : leur ordre ne change pas le résultat)
        let od = udef(units.kind[o]);
        let ro = if units.kind[o] == U_ARK { crate::ameliorations::ark_radius(units.cold[o].mods) } else { od.radius };
        let rr = r + ro;
        let dx = (x - units.x[o]) as i64;
        let dy = (y - units.y[o]) as i64;
        let d2 = dx * dx + dy * dy;
        if d2 >= (rr as i64) * (rr as i64) {
            return (0, 0);
        }
        // (bâtiment de dalle des Anciens : une cible posée sur la Cité, personne ne s'en écarte)
        if units.kind[o] == U_L_DALLE || ((crate::essaim::burrows(units.kind[o]) || units.kind[o] == U_CHIMERA) && units.cold[o].deployed) || (crate::mine::is_mine(units.kind[o]) && units.cold[o].reveal == 0) {
            return (0, 0);
        }
        // l'Arche et ses remorques, et les chenillards qui s'y attellent : c'est elle qui les place (voir convoi.rs)
        if kind == U_ARK && ((units.kind[o] == U_ARK_CAR && units.cold[o].parent == id) || matches!(units.cold[o].orders.first(), Some(&Order::Tow { ark }) if ark == id)) {
            return (0, 0);
        }
        if (layer_of(units, o) == Layer::Air) != air {
            return (0, 0);
        }
        if wide && od.radius <= 500 {
            return (0, 0);
        }
        // grosse unité à pattes et petite unité : l'une enjambe l'autre, aucune ne pousse
        if strides_over(strides, r, od.strides, ro) || strides_over(od.strides, ro, strides, r) {
            return (0, 0);
        }
        if od.radius > 500 && !big {
            return (0, 0); // poussé par le gros
        }
        // entre alliés, on se tolère de plus près : surtout en route, un peu à l'arrêt
        let ally = w.team_of(units.owner[o]) == team;
        let rr = if !ally || big {
            rr
        } else if march && marching(units, o) {
            rr * SEP_MARCH / 100
        } else {
            rr * SEP_REST / 100
        };
        if d2 >= (rr as i64) * (rr as i64) {
            return (0, 0);
        }
        let d = crate::fixed::isqrt(d2 as u64) as i64;
        let overlap = rr as i64 - d;
        let (ux, uy) = if d == 0 { (if s < o { -1 } else { 1 }, 0) } else { (dx * 64 / d, dy * 64 / d) };
        let f = if march && ally {
            SEP_MARCH_PUSH
        } else if moving {
            6
        } else {
            8
        };
        (ux * overlap * f / (64 * 8), uy * overlap * f / (64 * 8))
    }
}

pub fn update_units(w: &mut World) {
    let t_sep = prof_now();
    let n = w.units.alive.len();
    // poussées de séparation (calculées puis appliquées)
    let mut push: Vec<(i32, i32)> = vec![(0, 0); n];
    for s in 0..n {
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        let k = w.units.kind[s];
        // séparation un tick sur deux (poussée doublée), jamais pour les avions à voilure fixe ni les œufs
        // (immobiles : ce sont les autres qui s'en écartent)
        // (ni une tourelle d'Arche ou une tourelle mobile déployée, ni une remorque d'Arche, ni un fouisseur ou un ver-gouffre sous terre : on lui marche dessus)
        // (ni une mine enfouie : on roule dessus, elle ne bouge pas)
        let fixed = crate::ponte::is_egg(k) || crate::metamorphose::is_chrysalis(k) || crate::convoi::is_car(k) || crate::trains::is_rail_car(k) || crate::essaim::underground(w, s) || (w.units.cold[s].deployed && crate::ameliorations::is_turret(k)) || crate::tourelle_mobile::planted(w, s) || crate::convoi::towed_by(w, s).is_some() || k == U_DUNE_WORM || crate::mine::armed(w, s) || (k == U_ARK && crate::ancrage::held(w, s)) || (k == U_CITE && (crate::legataires::held(w, s) || crate::legataires::pouvoirs::diving(w, s))) || k == U_L_DALLE;
        if fixed_wing(k) || fixed || (w.tick + s as u32) & 1 == 1 {
            continue;
        }
        let def = udef(k);
        let air = layer_of(&w.units, s) == Layer::Air;
        let (x, y, r) = (w.units.x[s], w.units.y[s], crate::ameliorations::radius(&w.units, s));
        let moving = !w.units.cold[s].orders.is_empty();
        let march = marching(&w.units, s);
        let team = w.team_of(w.units.owner[s]);
        let big = r > 500;
        let st = def.strides;
        let wide = colossal(k);
        let here = Crowded { w, s, kind: k, id: w.unit_id(s), x, y, r, team, air, strides: st, big, wide, moving, march };
        let (mut px, mut py) = (0i64, 0i64);
        if wide {
            // (les autres gros vaisseaux, qu'il touche de loin)
            for &o in &w.giants {
                let p = here.pushed_by(o as usize);
                (px, py) = (px + p.0, py + p.1);
            }
        } else {
            w.grid.fine.query(x, y, r + 200, |o| {
                let p = here.pushed_by(o);
                (px, py) = (px + p.0, py + p.1);
            });
        }
        push[s].0 += px as i32;
        push[s].1 += py as i32;
        if big && !wide {
            let units = &w.units;
            let mut extra: Vec<(usize, i32, i32)> = Vec::new();
            w.grid.fine.query(x, y, r + 320, |o| {
                let od = udef(units.kind[o]);
                if o == s || (layer_of(units, o) == Layer::Air) != air || od.radius > 500 || strides_over(st, r, od.strides, crate::ameliorations::radius(units, o)) {
                    return;
                }
                let rr = r + od.radius;
                let dx = (units.x[o] - x) as i64;
                let dy = (units.y[o] - y) as i64;
                let d2 = dx * dx + dy * dy;
                if d2 < (rr as i64) * (rr as i64) {
                    let d = crate::fixed::isqrt(d2 as u64).max(1) as i64;
                    let overlap = rr as i64 - d;
                    extra.push((o, (dx * overlap / d / 2) as i32, (dy * overlap / d / 2) as i32));
                }
            });
            for (o, ex, ey) in extra {
                push[o].0 += ex;
                push[o].1 += ey;
            }
        }
    }
    prof_add(0, t_sep);
    w.moves.clear();
    w.moves.resize(n, (0, 0));
    for s in 0..n {
        if !w.units.alive[s] {
            continue;
        }
        w.moves[s] = (w.units.x[s] - w.units.px[s], w.units.y[s] - w.units.py[s]);
        w.units.px[s] = w.units.x[s];
        w.units.py[s] = w.units.y[s];
        let carrier = w.units.cold[s].carried_by;
        if carrier != NONE {
            if let Some(c) = w.unit(carrier) {
                w.units.x[s] = w.units.x[c];
                w.units.y[s] = w.units.y[c];
                w.units.px[s] = w.units.px[c];
                w.units.py[s] = w.units.py[c];
            }
            continue;
        }
        w.units.cold[s].flags = 0;
        // œuf de la Souche : immobile et inerte, il éclot à son heure (voir ponte.rs)
        if crate::ponte::is_egg(w.units.kind[s]) {
            crate::ponte::tick_egg(w, s);
            continue;
        }
        // chrysalide de la Souche : immobile et sans arme, elle mûrit sur son terreau (voir metamorphose.rs)
        if crate::metamorphose::is_chrysalis(w.units.kind[s]) {
            crate::metamorphose::tick(w, s);
            continue;
        }
        if w.units.cold[s].stun > 0 {
            w.units.cold[s].stun -= 1;
            crate::combat::spin_down(w, s);
            continue;
        }
        let kind = w.units.kind[s];
        let def = udef(kind);
        // amélioration des Transhumants en cours d'installation (évolution de la Cité : en pause pendant le vol)
        if w.units.cold[s].mod_job != 0 && kind != U_CITE_VOL && (kind != U_CITE || crate::legataires::energie::works_tick(w, s)) {
            crate::ameliorations::tick_job(w, crate::ameliorations::Host::U(s));
        }
        // équipement voulu (gabarit) : une fois par seconde
        if w.units.cold[s].want != 0 && (w.tick + s as u32).is_multiple_of(20) {
            crate::gabarits::tick(w, s);
        }
        // remorque d'Arche : c'est l'Arche qui la mène
        if crate::convoi::is_car(kind) {
            continue;
        }
        // boucliers (Anciens : la bulle de la Cité se recharge par son énergie, les boucliers des autres unités dans le
        // lien seulement, sauf celui du croiseur, qui a son générateur à bord ; voir legataires/lien.rs)
        let legat = def.race == RACE_LEGAT;
        let legat_full = if legat { crate::legataires::lien::shield_ticks(w, s) } else { None };
        if !legat || legat_full.is_some() {
            let shield_max = crate::ameliorations::unit_shield(w, s).1;
            let full = legat_full.unwrap_or_else(|| crate::bouclier::unit_recharge(kind, w.units.cold[s].mods).0);
            let c = &mut w.units.cold[s];
            let max = if kind == U_COMMANDER { if w.players[w.units.owner[s] as usize].has_tech(T_CMD_SHIELD) { 4000 } else { 0 } } else { shield_max };
            if max > 0 {
                if c.shield_down > 0 {
                    c.shield_down -= 1;
                    if c.shield_down == 0 {
                        c.shield = max / 4;
                    }
                } else if !legat {
                    c.shield = (c.shield + (max / full).max(1)).min(max);
                } else if (w.tick + s as u32).is_multiple_of(20) && c.shield < max {
                    // Anciens : une seconde de recharge d'un coup, payée sur le compte (UNIT_SHIELD_PER_E points par E)
                    let want = ((max / full).max(1) * 20).min(max - c.shield);
                    let per = crate::legataires::energie::UNIT_SHIELD_PER_E;
                    let pl = &mut w.players[w.units.owner[s] as usize];
                    let e = ((want + per - 1) / per).min(pl.purse[ENERGIE as usize]).max(0);
                    pl.purse[ENERGIE as usize] -= e;
                    pl.consumed[ENERGIE as usize] += e as u32;
                    let c = &mut w.units.cold[s];
                    c.shield = (c.shield + (e * per).min(want)).min(max);
                }
            }
        }
        // robot de commandement, Arche : régénération hors combat
        if legat {
            crate::legataires::lien::heal(w, s);
            crate::legataires::munitions::ship(w, s);
            if kind == U_L_AMIRAL {
                crate::legataires::porteur::tick(w, s);
            }
        }
        // bâtiment de dalle des Anciens : c'est la Cité qui le place (legataires/batiments.rs) ; une tourelle ou une
        // batterie vise et tire d'elle-même
        if kind == U_L_DALLE {
            crate::legataires::batiments::fire(w, s);
            continue;
        }
        if matches!(kind, U_COMMANDER | U_ARK) {
            crate::races::commander_regen(w, s);
        }
        // ver des dunes sorti du sable : c'est ver.rs qui le mène (immobile, ses coups sont réglés là)
        if kind == U_DUNE_WORM {
            continue;
        }
        // voiture d'un train blindé : c'est le train qui la mène (trains.rs) ; elle n'obéit à aucun ordre et tire seule
        if crate::trains::is_rail_car(kind) {
            if !w.units.cold[s].orders.is_empty() {
                w.units.cold[s].orders.clear();
            }
            crate::combat::unit_weapons(w, s, NONE);
            continue;
        }
        // chenillard des Transhumants : déploiement ou repli en cours
        // (Reine de la Souche : elle s'enracine ou se déracine ; ver-gouffre : il plonge ou remonte)
        if w.units.cold[s].pack != 0
            && match kind {
                U_QUEEN => crate::essaim::tick_queen(w, s),
                U_SYLVAN => crate::sylve::tick_pack(w, s),
                U_WORM => crate::essaim::tick_worm(w, s),
                U_TRIPOD => crate::invasion::tick_pack(w, s),
                U_DEPLOY_TURRET => crate::tourelle_mobile::tick(w, s),
                _ => crate::transhumants::tick_unit(w, s),
            }
        {
            continue;
        }
        // Arche qui s'ancre, ancrée ou qui lève l'ancre : immobile, elle tire ; ses ordres attendent (ancrage.rs)
        // Cité posée (Anciens) : immobile, elle tire ; ses ordres attendent (legataires.rs)
        if kind == U_CITE && crate::legataires::held(w, s) {
            w.units.cold[s].orders.clear();
            crate::combat::unit_weapons(w, s, NONE);
            if w.units.cold[s].mods != 0 {
                crate::ameliorations::tick_unit(w, s);
            }
            continue;
        }
        if kind == U_ARK && crate::ancrage::held(w, s) {
            crate::combat::unit_weapons(w, s, NONE);
            if w.units.cold[s].mods != 0 {
                crate::ameliorations::tick_unit(w, s);
            }
            continue;
        }
        // chenillard attelé à une Arche : c'est elle qui le mène (convoi.rs) ; il reste une unité comme les autres
        if crate::convoi::towed_by(w, s).is_some() {
            crate::combat::unit_weapons(w, s, NONE);
            if w.units.cold[s].mods != 0 {
                crate::ameliorations::tick_unit(w, s);
            }
            continue;
        }
        // sangsue de la Souche fixée sur sa cible : immobile, elle la vide (sangsue.rs)
        if kind == U_LEECH && crate::sangsue::tick(w, s) {
            continue;
        }
        let t_ord = prof_now();
        let work = matches!(w.units.cold[s].orders.first(), Some(Order::Build { .. } | Order::Assist { .. } | Order::Reclaim { .. }));
        let forced = run_order(w, s);
        prof_add(1, t_ord);
        // organisme de la Souche qui vient de se sacrifier
        if !w.units.alive[s] {
            continue;
        }
        let t_w = prof_now();
        // constructeur armé (commandant, Reine, Arche) : il ne se bat pas pendant que son rayon construit,
        // répare ou recycle ; il tire de nouveau dès que le rayon s'arrête
        if work && w.units.cold[s].flags & UF_WORKING != 0 {
            crate::combat::hold_fire(w, s);
        } else {
            crate::combat::unit_weapons(w, s, forced);
        }
        prof_add(2, t_w);
        // mécano des Transhumants : son train d'épaves le suit ; sans ordre, il va en chercher (mecano.rs)
        if kind == U_MECANO {
            crate::mecano::tick(w, s);
        }
        special(w, s);
        if w.units.cold[s].mods != 0 {
            crate::ameliorations::tick_unit(w, s);
        }
        // séparation
        let (dx, dy) = push[s];
        if (dx != 0 || dy != 0) && !crate::essaim::rooted(w, s) {
            let dx = dx.clamp(-60, 60);
            let dy = dy.clamp(-60, 60);
            try_move(w, s, dx, dy);
        }
        // sortir d'une case bloquée (bâtiment posé dessus)
        if layer_of(&w.units, s) != Layer::Air {
            let m = unit_mask(w, s);
            let (x, y) = (w.units.x[s], w.units.y[s]);
            if !w.map.passable(x / TILE, y / TILE, m) && !(m != P_NAVAL && buildings::gate_lets(w, x / TILE, y / TILE, w.team_of(w.units.owner[s]))) {
                let (fx, fy) = buildings::free_spot_near(w, x, y, m);
                let ddx = (fx - x).clamp(-64, 64);
                let ddy = (fy - y).clamp(-64, 64);
                w.units.x[s] = x + ddx;
                w.units.y[s] = y + ddy;
            }
            if w.units.cold[s].warp > 0 {
                w.units.cold[s].warp -= 1;
            } else {
                gate_check(w, s);
            }
        }
    }
    prof_flush();
}

/// Exécute l'ordre courant. Renvoie la cible imposée aux armes (ou NONE).
fn run_order(w: &mut World, s: usize) -> u32 {
    // Mâtin : il court sus à l'ennemi qui approche ; organismes au corps-à-corps de même (morsure.rs)
    let kind = w.units.kind[s];
    let prey = if kind == U_MASTIFF {
        crate::troupeau::chase(w, s)
    } else if crate::morsure::melee(kind) && !crate::chimere::keeps_range(w, s) {
        crate::morsure::chase(w, s)
    } else {
        NONE
    };
    if prey != NONE {
        return prey;
    }
    let Some(&o) = w.units.cold[s].orders.first() else {
        return idle(w, s);
    };
    // Tenir la position : sa place sera là où s'achèvent ses ordres
    crate::postures::leave_post(w, s);
    let def = udef(kind);
    let owner = w.units.owner[s];
    match o {
        Order::Move { x, y, gx, gy, attack, pace, .. } => {
            if attack && has_target_in_range(w, s) && !fixed_wing(kind) {
                return NONE;
            }
            let cap = crate::formation::pace_speed(w, pace);
            // en formation, chacun va jusqu'à sa place (le groupe garde sa forme), quitte à attendre
            // qu'un voisin qui croise son chemin se dégage ; sinon on s'arrête dès qu'on touche sa
            // place, et on renonce vite si la foule bloque, pour ne pas se bousculer autour d'un but commun
            // (un géant ne s'arrête pas à plus de quatre cases et demie de là où on l'envoie)
            let (stop, patience) = if pace != 0 { (TILE / 4, 100) } else { (def.radius.min(4 * TILE) + TILE / 2, 20) };
            if steer_paced(w, s, x, y, gx, gy, stop, cap, patience, pace != 0) && !crate::formation::hold(w, s) {
                pop_order(w, s);
            }
            NONE
        }
        Order::Patrol { x, y, ox, oy } => {
            if has_target_in_range(w, s) && !fixed_wing(kind) {
                return NONE;
            }
            if steer(w, s, x, y, x, y, def.radius.min(4 * TILE) + TILE) {
                clear_goal(w, s);
                let c = &mut w.units.cold[s];
                c.orders[0] = Order::Patrol { x: ox, y: oy, ox: x, oy: y };
                c.stuck = 0;
                c.best_dist = i32::MAX;
            }
            NONE
        }
        // sangsue : elle court à sa cible et s'y fixe (sangsue.rs)
        Order::Attack { target } if kind == U_LEECH => {
            crate::sangsue::approach(w, s, target);
            NONE
        }
        Order::Attack { target } => {
            // (Cité ennemie : vers ce que le joueur y a désigné, legataires/visee.rs)
            let target = crate::legataires::visee::goal(w, owner, w.units.x[s], w.units.y[s], target);
            let Some((tx, ty)) = w.ref_pos(target) else {
                pop_order(w, s);
                return NONE;
            };
            if w.wreck(target).is_some() {
                pop_order(w, s);
                return NONE;
            }
            // balise sismique ennemie enfouie, qu'aucune vraie détection de l'équipe ne couvre : rien à viser
            if w.building(target).is_some_and(|b| crate::combat::building_hidden(w, w.team_of(owner), b)) {
                pop_order(w, s);
                return NONE;
            }
            let mut range = crate::ameliorations::attack_range(w, s, target) * TILE;
            let min = crate::ameliorations::attack_min_range(w, s, target) * TILE;
            // portée plus longue que sa vue : tant que l'équipe ne voit pas la cible (on ne tire que sur ce qu'on
            // voit), elle approche jusqu'à la voir, au lieu d'attendre à portée sous le feu. Pas si sa portée
            // minimale dépasse sa vue (artillerie lourde) : il lui faut un éclaireur.
            let sight = crate::ameliorations::unit_vision(w, s) * TILE * 8 / 10;
            if range > sight && sight > min + 2 * TILE && !target_seen(w, s, target) {
                range = sight;
            }
            let d = dist(w.units.x[s], w.units.y[s], tx, ty);
            if fixed_wing(kind) {
                steer(w, s, tx, ty, tx, ty, 0);
            } else if min > 0 && d < min + TILE {
                // trop près pour ses armes (portée minimale) : elle recule, ou renonce si elle est coincée
                if !back_off(w, s, tx, ty, min, range) {
                    pop_order(w, s);
                    return NONE;
                }
            } else if d > range * 9 / 10 {
                // relancer le but si la cible s'est éloignée
                let g = w.units.cold[s].goal;
                if g != 0 {
                    let gt = (g & 0xffff_ffff) as i32;
                    let (gx, gy) = (gt % w.map.w, gt / w.map.w);
                    if (gx - tx / TILE).abs() + (gy - ty / TILE).abs() > 6 {
                        clear_goal(w, s);
                    }
                }
                steer(w, s, tx, ty, tx, ty, range * 8 / 10);
                w.units.cold[s].stuck = 0;
            }
            target
        }
        Order::AttackGround { x, y } => {
            let range = crate::ameliorations::attack_range(w, s, NONE) * TILE;
            let min = crate::ameliorations::attack_min_range(w, s, NONE) * TILE;
            let d = dist(w.units.x[s], w.units.y[s], x, y);
            if fixed_wing(kind) {
                steer(w, s, x, y, x, y, 0);
            } else if min > 0 && d < min + TILE {
                if !back_off(w, s, x, y, min, range) {
                    pop_order(w, s);
                    return NONE;
                }
            } else if d > range * 9 / 10 {
                steer(w, s, x, y, x, y, range * 8 / 10);
                w.units.cold[s].stuck = 0;
            }
            // cible au sol : encodée comme case
            0x8000_0000 | ((y / TILE) as u32) << 12 | (x / TILE) as u32
        }
        Order::Build { kind: bk, x, y, dir, bid } => {
            if def.build_power == 0 {
                pop_order(w, s);
                return NONE;
            }
            if let Some(b) = w.building(bid) {
                // Souche : l'organe planté pousse seul, le semeur repart (un forage, lui, se creuse)
                if !w.buildings[b].complete() && w.buildings[b].def().race == RACE_SOUCHE && w.buildings[b].kind != B_BOREHOLE {
                    pop_order(w, s);
                    return NONE;
                }
                // chantier posé : ce qui manque aux environs se charge d'abord ; puis à portée
                if !w.buildings[b].complete() && supply_detour(w, s) {
                    return NONE;
                }
                let (cx, cy) = w.buildings[b].center();
                let range = work_range(w, s, b);
                if dist(w.units.x[s], w.units.y[s], cx, cy) > range {
                    retarget(w, s, cx, cy);
                    steer(w, s, cx, cy, cx, cy, range - TILE);
                    return NONE;
                }
                if !construct(w, s, b) {
                    pop_order(w, s);
                }
                return NONE;
            }
            if bid != 0 && bid != NONE {
                // chantier détruit
                pop_order(w, s);
                return NONE;
            }
            let (bw, bh) = dims(bk, dir);
            let cx = x * TILE + bw * TILE / 2;
            let cy = y * TILE + bh * TILE / 2;
            let range = build_range(bk, dir);
            if dist(w.units.x[s], w.units.y[s], cx, cy) > range {
                // chantier hors de portée des dépôts : charger d'abord la soute
                if supply_detour(w, s) {
                    return NONE;
                }
                retarget(w, s, cx, cy);
                if steer(w, s, cx, cy, cx, cy, range - TILE) && w.units.cold[s].stuck > 100 {
                    pop_order(w, s);
                }
                return NONE;
            }
            clear_goal(w, s);
            // bâtiment identique déjà en chantier à cet endroit ?
            if w.map.inside(x, y) {
                let o = w.map.occ_floor(w.map.idx(x, y), buildings::floor_of(dir));
                if o != 0 {
                    let b = (o - 1) as usize;
                    let bb = &w.buildings[b];
                    if bb.kind == bk && bb.x == x && bb.y == y && w.team_of(bb.owner) == w.team_of(owner) && !bb.complete() {
                        let r = w.building_ref(b);
                        w.units.cold[s].orders[0] = Order::Build { kind: bk, x, y, dir, bid: r };
                        return NONE;
                    }
                }
            }
            // pose avec remplacement : tapis réorienté sur place, ou tapis démontés avant le chantier
            if let Some(b) = buildings::clear_for_replace(w, owner, bk, x, y, dir) {
                let r = w.building_ref(b);
                w.units.cold[s].orders[0] = Order::Build { kind: bk, x, y, dir, bid: r };
                return NONE;
            }
            // décombres d'un bâtiment détruit : le constructeur attend sur place qu'on puisse rebâtir (DEBRIS_TICKS)
            if buildings::debris_left(w, owner, bk, x, y, dir) > 0 {
                return NONE;
            }
            match buildings::place_building(w, owner, bk, x, y, dir) {
                Some(b) => {
                    let r = w.building_ref(b);
                    w.units.cold[s].orders[0] = Order::Build { kind: bk, x, y, dir, bid: r };
                }
                None => pop_order(w, s),
            }
            NONE
        }
        Order::Assist { target } => {
            // mécano des Transhumants : il répare l'allié abîmé, gratuitement, puis l'ordre est fini (mecano.rs)
            if kind == U_MECANO {
                if !crate::mecano::fix(w, s, target) {
                    pop_order(w, s);
                }
                return NONE;
            }
            if let Some(b) = w.building(target) {
                let range = work_range(w, s, b);
                let (cx, cy) = w.buildings[b].center();
                // un organe de la Souche pousse seul : on ne l'aide pas, on le soigne une fois poussé
                let growing = !w.buildings[b].complete() && w.buildings[b].def().race == RACE_SOUCHE && w.buildings[b].kind != B_BOREHOLE;
                if w.team_of(w.buildings[b].owner) != w.team_of(owner) || def.build_power == 0 || growing {
                    pop_order(w, s);
                    return NONE;
                }
                if !w.buildings[b].complete() && supply_detour(w, s) {
                    return NONE;
                }
                if dist(w.units.x[s], w.units.y[s], cx, cy) > range {
                    retarget(w, s, cx, cy);
                    steer(w, s, cx, cy, cx, cy, range - TILE);
                    return NONE;
                }
                clear_goal(w, s);
                // semeur auprès d'un bâtiment de la Souche qui produit : il le soigne, puis reste l'aider (aide.rs)
                let tend = crate::aide::can_help(w, s, b);
                if !construct(w, s, b) && !tend {
                    pop_order(w, s);
                } else if tend {
                    w.units.cold[s].flags |= UF_WORKING;
                }
                return NONE;
            }
            if let Some(t) = w.unit(target) {
                // vaisseau d'attaque des Anciens auprès de leur vaisseau amiral (legataires/porteur.rs)
                if crate::legataires::porteur::escorts(w, s, t) {
                    return crate::legataires::porteur::escort(w, s, t);
                }
                // escorte (autour d'un vaisseau colossal : au-delà de son bord)
                let (tx, ty) = (w.units.x[t], w.units.y[t]);
                let d = dist(w.units.x[s], w.units.y[s], tx, ty);
                let edge = if colossal(w.units.kind[t]) { udef(w.units.kind[t]).radius } else { 0 };
                if d > 7 * TILE + edge {
                    let g = w.units.cold[s].goal;
                    if g != 0 {
                        let gt = (g & 0xffff_ffff) as i32;
                        if ((gt % w.map.w) - tx / TILE).abs() + ((gt / w.map.w) - ty / TILE).abs() > 6 {
                            clear_goal(w, s);
                        }
                    }
                    steer(w, s, tx, ty, tx, ty, 5 * TILE + edge);
                    w.units.cold[s].stuck = 0;
                } else if def.build_power > 0 && crate::composants::hurt(w, t) && w.team_of(w.units.owner[t]) == w.team_of(owner) {
                    let bp = build_power(w, s) as i32;
                    crate::composants::heal(w, t, (w.max_hp(t) / 400).max(1) * bp / 10);
                    w.units.cold[s].flags |= UF_WORKING;
                }
                return NONE;
            }
            pop_order(w, s);
            NONE
        }
        Order::Reclaim { target } => {
            // collecteur des Anciens : il recycle l'épave en masse (legataires/collecte.rs)
            if crate::legataires::is_collector(kind) {
                crate::legataires::collecte::reclaim(w, s, target);
                return NONE;
            }
            if def.build_power == 0 {
                pop_order(w, s);
                return NONE;
            }
            let pos = w.ref_pos(target);
            let Some((tx, ty)) = pos else {
                pop_order(w, s);
                return NONE;
            };
            let range = 6 * TILE;
            if dist(w.units.x[s], w.units.y[s], tx, ty) > range {
                steer(w, s, tx, ty, tx, ty, range - TILE);
                return NONE;
            }
            clear_goal(w, s);
            let cont = if let Some(wk) = w.wreck(target) {
                // (pas une épave tractée par un mécano, ni l'épave récupérable d'un allié)
                crate::mecano::salvage_ok(w, wk, owner) && reclaim_wreck(w, s, wk)
            } else if let Some(b) = w.building(target) {
                if w.buildings[b].owner == owner {
                    deconstruct(w, s, b)
                } else {
                    false
                }
            } else {
                false
            };
            if !cont {
                pop_order(w, s);
            }
            NONE
        }
        Order::Collect { target } => {
            // commandant ou ingénieur posté près d'un de nos tapis : chaque objet qui passe sur cette case va
            // dans sa soute (celle de l'ingénieur, ses drones la vident dans un dépôt)
            let Some(b) = w.building(target) else {
                pop_order(w, s);
                return NONE;
            };
            if w.buildings[b].owner != owner || w.buildings[b].def().class != BClass::Belt {
                pop_order(w, s);
                return NONE;
            }
            let (tx, ty) = w.buildings[b].center();
            let range = COLLECT_RANGE;
            if dist(w.units.x[s], w.units.y[s], tx, ty) > range {
                steer(w, s, tx, ty, tx, ty, range - TILE);
                return NONE;
            }
            clear_goal(w, s);
            // dans la limite de la soute (ses drones la vident dans un dépôt)
            let room: Vec<bool> = (0..NUM_ITEMS).map(|it| crate::drones::hold_room(w, s, it as u8) > 0).collect();
            if !room.iter().skip(1).any(|&r| r) {
                return NONE;
            }
            let it = crate::belts::take_from_belt(w, b, &|it| room[it as usize]);
            if it != 0 {
                crate::drones::put(&mut w.units.cold[s].hold, it, 1);
                w.units.cold[s].flags |= UF_WORKING;
            }
            NONE
        }
        Order::DeployAt { x, y, dir } => {
            crate::transhumants::deploy_at(w, s, x, y, dir);
            NONE
        }
        Order::Pickup { target } => {
            // constructeur posté près d'un de nos extracteurs ou fabricants : ce qui attend dans sa
            // sortie va dans sa soute, à mesure que ça sort
            let b = match w.building(target) {
                Some(b) if def.hold > 0 && pickup_ok(w, owner, b) => b,
                _ => {
                    pop_order(w, s);
                    return NONE;
                }
            };
            let (near, tx, ty, reach) = near_building(w, s, b, PICKUP_RANGE);
            if !near {
                w.units.cold[s].timer = PK_GOING;
                steer(w, s, tx, ty, tx, ty, reach - TILE);
                return NONE;
            }
            clear_goal(w, s);
            // place pour le produit de sa sortie (soute du commandant : 600 par objet ; d'un ingénieur : au total)
            let it = buildings::output_of(&w.buildings[b]);
            let room = if it != 0 { crate::drones::hold_room(w, s, it) } else { 1 };
            if room > 0 {
                w.units.cold[s].timer = PK_WORKING;
                if it != 0 {
                    let k = (w.buildings[b].out as u32).min(room) as u16;
                    w.buildings[b].out -= k;
                    w.buildings[b].wake = 0;
                    crate::drones::put(&mut w.units.cold[s].hold, it, k);
                    w.units.cold[s].flags |= UF_WORKING;
                }
                return NONE;
            }
            // soute pleine : les drones d'un ingénieur la vident au dépôt qui a de la place, à toute distance ;
            // celle du commandant est un dépôt, qu'il ne vide pas : il attend (le reste attend en sortie)
            w.units.cold[s].timer = if crate::drones::will_unload(w, s) { PK_FULL } else { PK_STUCK };
            NONE
        }
        Order::Deliver { item } => {
            // porter un objet de la soute (0 : toute la soute) au dépôt le plus proche qui a de la place
            let Some((first, st)) = (if def.hold > 0 { crate::drones::deliver_target(w, s, item) } else { None }) else {
                // aucun dépôt n'a de place pour ce qu'il porte (une demande explicite le signale)
                if item != 0 && crate::ravitaillement::spare(w, s, item) > 0 {
                    w.ev(crate::drones::EV_NO_DEPOT, owner as i32, w.units.x[s], w.units.y[s], item as i32);
                }
                pop_order(w, s);
                return NONE;
            };
            // à 3 cases du bord du dépôt (ou du commandant, dont la soute est un dépôt)
            let (tx, ty) = st.pos(w);
            let reach = DELIVER_RANGE
                + match st {
                    crate::drones::Store::B(b) => {
                        let (bw, bh) = w.buildings[b].size();
                        bw.max(bh) * TILE / 2
                    }
                    crate::drones::Store::U(u) => crate::ameliorations::radius(&w.units, u),
                };
            if dist(w.units.x[s], w.units.y[s], tx, ty) > reach {
                steer(w, s, tx, ty, tx, ty, reach - TILE);
                return NONE;
            }
            clear_goal(w, s);
            // dépose tout ce que ce dépôt peut prendre ; le reste ira au suivant (tick d'après). Ce que le joueur a
            // demandé (ravitaillement.rs) reste dans la soute.
            let items: Vec<u8> = if item != 0 { vec![item] } else { (first..NUM_ITEMS as u8).collect() };
            for it in items {
                let k = crate::ravitaillement::spare(w, s, it).min(st.room(w, it));
                if k > 0 {
                    crate::drones::take(&mut w.units.cold[s].hold, it, k);
                    st.put(w, it, k);
                    w.units.cold[s].flags |= UF_WORKING;
                }
            }
            let left = if item != 0 { crate::ravitaillement::spare(w, s, item) as u32 } else { (1..NUM_ITEMS as u8).map(|it| crate::ravitaillement::spare(w, s, it) as u32).sum() };
            if left == 0 {
                pop_order(w, s);
            }
            NONE
        }
        Order::Haul { site, feed } => {
            crate::transhumants::haul_step(w, s, site, feed);
            NONE
        }
        Order::Gather => {
            crate::chariots::gather_step(w, s);
            NONE
        }
        Order::Sacrifice { target } => {
            let Some(b) = w.building(target).filter(|&b| crate::souche::hungry_heart(w, b, owner)) else {
                pop_order(w, s);
                return NONE;
            };
            let (near, tx, ty, reach) = near_building(w, s, b, TILE + def.radius);
            if near {
                crate::souche::sacrifice(w, s, b);
            } else {
                steer(w, s, tx, ty, tx, ty, reach - TILE / 2);
                w.units.cold[s].stuck = 0;
            }
            NONE
        }
        Order::Tame { target } => {
            crate::souche::tame_step(w, s, target);
            NONE
        }
        Order::Study { target } => {
            // navette de recherche des Anciens : s'approcher de l'artefact puis l'étudier (legataires/artefacts.rs)
            let b = match w.building(target) {
                Some(b) if kind == U_L_NAVETTE && crate::legataires::artefacts::studiable(w, owner, target).is_some() => b,
                _ => {
                    pop_order(w, s);
                    return NONE;
                }
            };
            let (near, tx, ty, reach) = near_building(w, s, b, crate::legataires::artefacts::STUDY_RANGE * TILE);
            if near {
                clear_goal(w, s);
                w.units.cold[s].flags |= UF_WORKING;
                if crate::legataires::artefacts::study_tick(w, s, target) {
                    pop_order(w, s);
                }
            } else {
                steer(w, s, tx, ty, tx, ty, reach - TILE / 2);
                w.units.cold[s].stuck = 0;
            }
            NONE
        }
        Order::Fuse { x, y } => {
            // fusion en Chimère : il rejoint le point et y attend les autres (chimere::update fait la fusion)
            if dist(w.units.x[s], w.units.y[s], x, y) > crate::chimere::GATHER_R {
                steer(w, s, x, y, x, y, crate::chimere::GATHER_R - TILE);
                w.units.cold[s].stuck = 0;
            } else {
                clear_goal(w, s);
            }
            NONE
        }
        Order::Harvest { x, y } => {
            // collecteur des Anciens : il tire masse ou énergie du gisement (legataires.rs)
            if crate::legataires::is_collector(kind) {
                crate::legataires::collect(w, s, x, y);
                return NONE;
            }
            // commandant : extraire le minerai du gisement et le fondre dans sa fonderie intégrée ;
            // ingénieur : extraire la ressource brute
            let Some((raw, out, cycle)) = harvest_yield(w, owner, kind, x, y) else {
                pop_order(w, s);
                return NONE;
            };
            // chariot de convoi : un chantier hors du camp manque de ce que son foyer a, il le livre puis revient ici
            // (une fois par seconde ; extraction prise d'office, chariots/missions.rs : un module à vider passe avant,
            // et il ne revient pas) ; cale pleine, il rentre la vider à son foyer, puis revient
            if kind == U_T_CART && (w.tick + s as u32).is_multiple_of(20) && (crate::chariots::rethink(w, s) || crate::chariots::detour(w, s)) {
                return NONE;
            }
            if kind == U_T_CART && crate::chariots::mine_full(w, s) {
                w.units.cold[s].timer = HV_FULL;
                return NONE;
            }
            let (tx, ty) = (x * TILE + TILE / 2, y * TILE + TILE / 2);
            if dist(w.units.x[s], w.units.y[s], tx, ty) > HARVEST_RANGE {
                w.units.cold[s].timer = HV_GOING;
                steer(w, s, tx, ty, tx, ty, HARVEST_RANGE - TILE);
                return NONE;
            }
            clear_goal(w, s);
            // combat : tant que son canon a une cible, la récolte attend (l'ordre reste)
            if has_target_in_range(w, s) {
                w.units.cold[s].timer = HV_COMBAT;
                return NONE;
            }
            let n = 1u16;
            let o = owner as usize;
            // soute pleine : la récolte attend que les drones la vident dans un dépôt (chariot : sa cale, `mine_full`)
            let room = if kind == U_T_CART { crate::ameliorations::cart_cap(w, s).saturating_sub(crate::drones::total(&w.units.cold[s].hold)) } else { crate::drones::hold_room(w, s, out) };
            if room < n as u32 {
                w.units.cold[s].timer = HV_FULL;
                return NONE;
            }
            // pureté du gisement récolté ; puits d'hydrocarbure : le débit suit sa réserve (voir puits.rs)
            let well = if raw == HYDROCARBON { crate::puits::spot_at(&w.map, x, y) } else { NONE };
            // gisement de minerai : il s'épuise (gisements.rs) ; vide pour ce joueur, la récolte cesse
            let ore = if raw == HYDROCARBON { NONE } else { crate::puits::spot_at(&w.map, x, y) };
            if crate::gisements::left(w, ore, owner) == 0 {
                pop_order(w, s);
                return NONE;
            }
            let mult = w.players[o].res_mult.max(1) as u32 * w.map.purity_under(x, y, 1, 1) / 100 * crate::puits::rate(w, well) / 1000;
            let need = cycle * 100;
            let c = &mut w.units.cold[s];
            // (le chariot range autre chose dans `work` en collecte : un reste au-delà d'un cycle n'est pas une avance)
            if kind == U_T_CART && c.work >= need {
                c.work = 0;
            }
            c.timer = HV_WORKING;
            c.flags |= UF_WORKING;
            c.work += mult;
            if c.work >= need {
                c.work -= need;
                crate::drones::put(&mut c.hold, out, n);
                w.players[o].produced[out as usize] += n as u32;
                // toute unité tirée d'un puits entame sa réserve
                crate::puits::draw(w, well, owner);
                crate::gisements::draw(w, ore, owner);
            }
            NONE
        }
        Order::Load { target } => {
            let Some(t) = w.unit(target) else {
                pop_order(w, s);
                return NONE;
            };
            let (tx, ty) = (w.units.x[t], w.units.y[t]);
            if dist(w.units.x[s], w.units.y[s], tx, ty) > 2 * TILE + def.radius {
                steer(w, s, tx, ty, tx, ty, TILE);
                w.units.cold[s].stuck = 0;
                return NONE;
            }
            // (transport à rampe : il se pose d'abord, voir rampe.rs)
            if crate::rampe::ramp(kind) && can_load(w, s, t) && !crate::rampe::lower(w, s) {
                return NONE;
            }
            load_unit(w, s, t);
            pop_order(w, s);
            NONE
        }
        Order::Face { a } => {
            // les avions à voilure fixe ne s'arrêtent pas pour s'orienter
            if fixed_wing(kind) {
                pop_order(w, s);
                return NONE;
            }
            let a = a as u16;
            let nf = turn_towards(w.units.facing[s], a, turn_rate(kind));
            w.units.facing[s] = nf;
            if nf == a {
                pop_order(w, s);
            }
            NONE
        }
        Order::Enter { target } => {
            let Some(t) = w.unit(target) else {
                pop_order(w, s);
                return NONE;
            };
            // vaisseau amiral des Anciens : ses vaisseaux d'attaque montent à bord par ses flancs (legataires/porteur.rs)
            if w.units.kind[t] == U_L_AMIRAL {
                if crate::legataires::porteur::dock(w, s, t) {
                    pop_order(w, s);
                }
                return NONE;
            }
            let (tx, ty) = (w.units.x[t], w.units.y[t]);
            if dist(w.units.x[s], w.units.y[s], tx, ty) > 2 * TILE + crate::ameliorations::radius(&w.units, t) {
                steer(w, s, tx, ty, tx, ty, TILE);
                w.units.cold[s].stuck = 0;
                return NONE;
            }
            // transport à rampe (Porte-faix) : personne ne monte tant qu'il n'est pas posé, rampe ouverte ; le
            // passager l'attend à son pied et, s'il est debout et sans ordre, le fait se baisser (rampe.rs)
            if crate::rampe::ramp(w.units.kind[t]) && !w.units.cold[t].deployed && can_load(w, t, s) {
                crate::rampe::start(w, t);
                w.units.cold[s].stuck = 0;
                return NONE;
            }
            pop_order(w, s);
            load_unit(w, t, s);
            NONE
        }
        Order::Unload { x, y } => {
            if (steer(w, s, x, y, x, y, TILE) || dist(w.units.x[s], w.units.y[s], x, y) < 2 * TILE) && kneel_unload(w, s) {
                pop_order(w, s);
            }
            NONE
        }
        Order::Ferry { ax, ay, bx, by } => {
            ferry_step(w, s, ax, ay, bx, by);
            NONE
        }
        Order::LayMines { ax, ay, bx, by, k } => {
            crate::guerilla::lay_step(w, s, ax, ay, bx, by, k);
            NONE
        }
        Order::PlantBeacon { x, y } => {
            crate::guerilla::plant_step(w, s, x, y);
            NONE
        }
        Order::PlaceRelay { x, y } => {
            crate::legataires::relai::place_step(w, s, x, y, B_L_RELAI);
            NONE
        }
        Order::PlaceGuard { x, y } => {
            crate::legataires::relai::place_step(w, s, x, y, B_L_GARDE);
            NONE
        }
        Order::Found { x, y } => {
            crate::legataires::avant_postes::found_step(w, s, x, y);
            NONE
        }
        Order::Tow { ark } => {
            // attelé, il ne passe pas ici (c'est l'Arche qui le mène, voir update_units)
            if !crate::convoi::tow_step(w, s, ark) {
                pop_order(w, s);
            }
            NONE
        }
        Order::Teleport { x, y } => {
            let p = &w.players[owner as usize];
            if kind != U_COMMANDER || !p.has_tech(T_CMD_TELEPORT) || w.tick < w.units.cold[s].ready_tick {
                if kind == U_COMMANDER {
                    crate::liaisons::teleport_recharging(w, s);
                }
                pop_order(w, s);
                return NONE;
            }
            let c = &mut w.units.cold[s];
            c.timer += 1;
            c.flags |= UF_CHARGING;
            if c.timer >= 100 {
                let (fx, fy) = buildings::free_spot_near(w, x, y, P_LAND);
                let (ox, oy) = (w.units.x[s], w.units.y[s]);
                w.ev(EV_TELEPORT, ox, oy, fx, fy);
                w.units.x[s] = fx;
                w.units.y[s] = fy;
                w.units.px[s] = fx;
                w.units.py[s] = fy;
                w.units.cold[s].ready_tick = w.tick + 1200;
                pop_order(w, s);
            }
            NONE
        }
        Order::Jump { beacon } => {
            // seulement vers une de nos balises d'hyperespace, terminée et alimentée (`working`) ; si elle cesse de
            // l'être pendant la charge, le saut s'annule et le joueur sait pourquoi
            let ready = kind == U_HYPER && crate::liaisons::jump_drive(w, s);
            let Some(b) = (if ready { crate::liaisons::jump_beacon(w, owner, beacon, true) } else { None }) else {
                pop_order(w, s);
                return NONE;
            };
            let c = &mut w.units.cold[s];
            c.timer += 1;
            c.flags |= UF_CHARGING;
            if c.timer >= 200 {
                let (bx, by) = w.buildings[b].center();
                let (ox, oy) = (w.units.x[s], w.units.y[s]);
                w.ev(EV_TELEPORT, ox, oy, bx, by);
                w.units.x[s] = bx + 3 * TILE;
                w.units.y[s] = by;
                w.units.px[s] = bx + 3 * TILE;
                w.units.py[s] = by;
                pop_order(w, s);
            }
            NONE
        }
    }
}

/// L'équipe de l'unité `s` voit `target` : l'une de ses armes du moment pourrait la viser, la portée mise à part.
fn target_seen(w: &World, s: usize, target: u32) -> bool {
    let team = w.team_of(w.units.owner[s]);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let (v, n) = crate::ameliorations::weapons_of(w, s);
    v[..n].iter().any(|&wi| crate::combat::target_within(w, team, wi as usize, target, x, y, 4096))
}

/// Unité sans ordre. Renvoie la cible imposée aux armes (entraide, postures.rs), ou NONE.
fn idle(w: &mut World, s: usize) -> u32 {
    let kind = w.units.kind[s];
    // chariot de convoi sans ordre : il prend de lui-même une mission (chantier hors du camp, module à vider, gisement ;
    // une fois par seconde)
    if kind == U_T_CART && (w.tick + s as u32).is_multiple_of(20) {
        crate::chariots::supply(w, s);
    }
    if w.units.cold[s].stance & crate::postures::STANCE_MASK == crate::postures::STANCE_HOLD && !fixed_wing(kind) {
        crate::postures::hold_post(w, s);
    } else if fixed_wing(kind) {
        // les avions tournent en rond au-dessus de leur position
        let a = w.units.facing[s].wrapping_add(900);
        w.units.facing[s] = a;
        let sp = unit_speed(kind) / 2;
        let vx = (w.trig.cos(a) as i64 * sp as i64 / 16384) as i32;
        let vy = (w.trig.sin(a) as i64 * sp as i64 / 16384) as i32;
        try_move(w, s, vx, vy);
    } else {
        return crate::postures::help(w, s);
    }
    NONE
}

/// Recul d'une unité trop près de sa cible (tx, ty) pour sa portée minimale `min` (sous-unités ; `range` : sa portée) :
/// elle s'en éloigne en ligne droite, vers un point à mi-chemin des deux portées (deux cases au-delà de la portée
/// minimale au moins). Faux si elle ne peut plus reculer (bord de la carte) ou n'avance plus depuis 6 s (falaise,
/// foule) : elle renonce alors à l'ordre plutôt que de rester coincée.
fn back_off(w: &mut World, s: usize, tx: i32, ty: i32, min: i32, range: i32) -> bool {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let want = ((min + range) / 2).min(range * 8 / 10).max(min + 2 * TILE) as i64;
    let d = dist(x, y, tx, ty);
    // sur la cible même : à l'opposé de sa direction
    let (dx, dy, n) = if d > 0 {
        ((x - tx) as i64, (y - ty) as i64, d as i64)
    } else {
        let f = w.units.facing[s];
        (-w.trig.cos(f) as i64, -w.trig.sin(f) as i64, 16384)
    };
    let mx = w.map.w * TILE - 1;
    let my = w.map.h * TILE - 1;
    let px = (tx as i64 + dx * want / n).clamp(0, mx as i64) as i32;
    let py = (ty as i64 + dy * want / n).clamp(0, my as i64) as i32;
    // dos au bord de la carte : plus de recul possible
    if dist(x, y, px, py) <= TILE / 2 {
        return false;
    }
    retarget(w, s, px, py);
    steer(w, s, px, py, px, py, TILE / 2);
    w.units.cold[s].stuck <= 120
}

pub fn max_range(kind: u16) -> i32 {
    udef(kind).weapons.iter().map(|&wi| WEAPONS[wi as usize].range).max().unwrap_or(0)
}

fn has_target_in_range(w: &World, s: usize) -> bool {
    // l'arme de plus tire en chemin : elle n'arrête pas l'unité qui se bat à la portée de son arme principale
    if crate::troupeau::closes_in(w, s) {
        return w.units.cold[s].wtarget[0] != NONE;
    }
    crate::combat::has_target(w, s)
}

/// Places à bord d'une sorte d'unité : celles de sa fiche (`UnitDef::carry`) ; la Cité des Anciens, CITE_CARRY, et leur
/// vaisseau amiral, porteur::PLACES (leur fiche garde `carry` à 0 : le client dessine les transports posés au sol, pas
/// eux).
pub fn carry_of(kind: u16) -> usize {
    if crate::legataires::is_cite(kind) {
        crate::legataires::CITE_CARRY
    } else if kind == U_L_AMIRAL {
        crate::legataires::porteur::PLACES
    } else {
        udef(kind).carry as usize
    }
}

/// Le transport `carrier` peut-il embarquer l'unité `t` (place à bord, même joueur, taille, couche) ?
pub fn can_load(w: &World, carrier: usize, t: usize) -> bool {
    // Arche des Transhumants : ses chariots de convoi seulement, au repli du camp (arche_bord.rs)
    if w.units.kind[carrier] == U_ARK {
        return crate::arche_bord::boards(w, carrier, t);
    }
    // (grande unité dont la rampe est détruite)
    if crate::composants::lost(w, carrier, crate::composants::Role::Ramp) {
        return false;
    }
    // (vaisseau amiral des Anciens : les places des hangars qui lui restent)
    let cap = if w.units.kind[carrier] == U_L_AMIRAL { crate::legataires::porteur::places(w, carrier) } else { carry_of(w.units.kind[carrier]) };
    let tk = w.units.kind[t];
    let td = udef(tk);
    if cap == 0 || w.units.cold[carrier].cargo.len() >= cap || w.units.owner[carrier] != w.units.owner[t] {
        return false;
    }
    // Cité des Anciens : les petites unités, au sol ou volantes (chasseurs, vaisseaux d'attaque), jamais un
    // commandant, une autre Cité ni un bâtiment de dalle
    if crate::legataires::is_cite(w.units.kind[carrier]) {
        return w.units.cold[t].carried_by == NONE && td.radius <= crate::legataires::CITE_CARRY_R && !td.commander && td.tier != 6 && tk != U_L_DALLE && !crate::metamorphose::is_chrysalis(tk) && !crate::trains::is_rail_car(tk) && !crate::ponte::is_egg(tk);
    }
    // vaisseau amiral des Anciens : leurs vaisseaux d'attaque seulement (legataires/porteur.rs)
    if w.units.kind[carrier] == U_L_AMIRAL {
        return tk == U_L_LAME && w.units.cold[t].carried_by == NONE;
    }
    // le transport lourd emporte aussi les unités lourdes (marcheurs, artillerie lourde), jamais les expérimentales
    let max_r = if w.units.kind[carrier] == U_HEAVY_TRANSPORT { 520 } else { 300 };
    if !matches!(td.layer, Layer::Land | Layer::Hover) || td.radius > max_r || td.tier == 6 || crate::metamorphose::is_chrysalis(tk) || crate::trains::is_rail_car(tk) {
        return false;
    }
    w.units.kind[carrier] != U_SIEGE_WALKER || tk == U_LINE_ROBOT
}

pub fn load_unit(w: &mut World, carrier: usize, t: usize) {
    if !can_load(w, carrier, t) {
        return;
    }
    // (un chariot qui monte dans l'Arche garde ses ordres suivants : il les reprend en sortant, arche_bord.rs)
    if w.units.kind[carrier] != U_ARK {
        clear_orders(w, t);
    }
    let cid = w.unit_id(carrier);
    let tid = w.unit_id(t);
    w.units.cold[t].carried_by = cid;
    w.units.cold[carrier].cargo.push(tid);
    // il monte à bord par la porte arrière (rendu seul)
    crate::sorties::board(w, tid, carrier);
}

/// Navette : rayon autour du point d'embarquement où les unités qui attendent sont prises (sous-unités).
pub const FERRY_R: i32 = 8 * TILE;
/// Navette : attente sans nouveau passager avant de partir avec ce qui est à bord (ticks).
const FERRY_WAIT: u16 = 100;

/// Navette possible : les deux points assez éloignés (un débarqué ne doit pas être repris aussitôt), et
/// de la terre ferme près de l'un et de l'autre.
pub fn ferry_ok(w: &World, ax: i32, ay: i32, bx: i32, by: i32) -> bool {
    let land = |x: i32, y: i32| {
        let (fx, fy) = buildings::free_spot_near(w, x, y, P_LAND);
        w.map.passable(fx / TILE, fy / TILE, P_LAND)
    };
    dist(ax, ay, bx, by) > 2 * FERRY_R && land(ax, ay) && land(bx, by)
}

/// Transport en navette en route vers le débarquement (bit 0 de `UnitCold::timer`) ?
pub fn ferry_loaded(w: &World, s: usize) -> bool {
    w.units.cold[s].timer & 1 != 0
}

/**
 * Navette d'un transport : au point A, il embarque les unités de combat terrestres de son joueur qui y attendent
 * sans ordre (ni constructeur, ni commandant, ni unité déployée), la plus proche de lui d'abord ; plein, ou après
 * 5 s sans nouveau passager, il va les déposer au point B, puis revient. Phase dans le bit 0 de `UnitCold::timer`
 * (1 : en route vers B), attente dans les bits suivants.
 */
fn ferry_step(w: &mut World, s: usize, ax: i32, ay: i32, bx: i32, by: i32) {
    let def = udef(w.units.kind[s]);
    let cap = def.carry as usize;
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.units.cold[s].stuck = 0;
    if ferry_loaded(w, s) {
        if (steer(w, s, bx, by, bx, by, TILE) || dist(x, y, bx, by) < 2 * TILE) && kneel_unload(w, s) {
            clear_goal(w, s);
            w.units.cold[s].timer = 0;
        }
        return;
    }
    if w.units.cold[s].cargo.len() >= cap {
        clear_goal(w, s);
        w.units.cold[s].timer = 1;
        return;
    }
    let da = dist(x, y, ax, ay);
    if da > FERRY_R + 4 * TILE {
        steer(w, s, ax, ay, ax, ay, TILE);
        return;
    }
    let owner = w.units.owner[s];
    let mut best: Option<(i64, usize)> = None;
    w.grid.fine.query(ax, ay, FERRY_R, |t| {
        let u = &w.units;
        if !u.alive[t] || u.owner[t] != owner || u.hp[t] <= 0 {
            return;
        }
        let c = &u.cold[t];
        let d = udef(u.kind[t]);
        // une unité qui attend : sans ordre, pas à bord, pas en batterie, pas un chenillard qui se déploie
        if !c.orders.is_empty() || c.carried_by != NONE || c.deployed || c.pack != 0 {
            return;
        }
        if d.commander || d.build_power > 0 || d.deploys != NO_KIND || d.speed == 0 || d.weapons.is_empty() {
            return;
        }
        if dist2(u.x[t], u.y[t], ax, ay) > (FERRY_R as i64).pow(2) || !can_load(w, s, t) {
            return;
        }
        let k = (dist2(u.x[t], u.y[t], x, y), t);
        if best.is_none_or(|b| k < b) {
            best = Some(k);
        }
    });
    if let Some((_, t)) = best {
        let (tx, ty) = (w.units.x[t], w.units.y[t]);
        if dist(x, y, tx, ty) <= 2 * TILE + def.radius {
            load_unit(w, s, t);
            w.units.cold[s].timer = 0;
        } else {
            steer(w, s, tx, ty, tx, ty, TILE);
        }
        return;
    }
    if da > 2 * TILE {
        steer(w, s, ax, ay, ax, ay, TILE);
    }
    if !w.units.cold[s].cargo.is_empty() {
        w.units.cold[s].timer += 2;
        if w.units.cold[s].timer >= 2 * FERRY_WAIT {
            clear_goal(w, s);
            w.units.cold[s].timer = 1;
        }
    }
}

/// Transport qui débarque : ticks pendant lesquels il se pose avant que sa porte s'ouvre et que ses passagers
/// descendent (1,5 s) : le Porte-faix s'agenouille (jambes pliées, ventre au sol), un transport aérien atterrit, le
/// marcheur de siège s'arrête et ouvre sa soute.
pub const UNLOAD_TICKS: u16 = 30;

/// Transport en train de se poser : pas encore posé, et son compte de ticks a commencé (bits 1 et suivants de
/// `UnitCold::timer`, le bit 0 restant à la navette). Pour débarquer : ordre de débarquement ou navette chargée au
/// point B ; transport à rampe (Porte-faix) : aussi pour charger, ou au bouton de sa fiche (rampe.rs).
pub fn kneeling(w: &World, s: usize) -> bool {
    let c = &w.units.cold[s];
    udef(w.units.kind[s]).carry > 0 && !c.deployed && c.timer >= 2 && (c.timer & 1 == 1 || matches!(c.orders.first(), Some(Order::Unload { .. })) || crate::rampe::ramp(w.units.kind[s]))
}

/// Débarque tout le chargement au point d'arrivée ; vrai quand c'est fait. Le transport se pose d'abord
/// (UNLOAD_TICKS ticks), puis débarque et reste posé (`deployed`) jusqu'à ce qu'il reparte.
fn kneel_unload(w: &mut World, s: usize) -> bool {
    // (la Cité ne se pose pas pour débarquer : ses passagers sortent aussitôt, au sol comme en vol)
    if crate::legataires::is_cite(w.units.kind[s]) {
        unload_all(w, s);
        return true;
    }
    if udef(w.units.kind[s]).carry > 0 && !w.units.cold[s].cargo.is_empty() && !crate::rampe::lower(w, s) {
        return false;
    }
    unload_all(w, s);
    true
}

/// Les passagers descendent par la porte arrière du transport : rangées de quatre derrière lui, tournés vers
/// l'arrière ; chacun sort visiblement par la soute (sorties.rs).
pub fn unload_all(w: &mut World, carrier: usize) {
    let cargo = std::mem::take(&mut w.units.cold[carrier].cargo);
    let (x, y) = (w.units.x[carrier], w.units.y[carrier]);
    let a = w.units.facing[carrier];
    let (ca, sa) = (w.trig.cos(a) as i64, w.trig.sin(a) as i64);
    let back = udef(w.units.kind[carrier]).radius as i64;
    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
    for (i, id) in cargo.into_iter().enumerate() {
        if let Some(t) = w.unit(id) {
            let m = pass_mask(crate::units::layer_of(&w.units, t));
            // recul derrière la porte, écart sur le côté
            let r = back + TILE as i64 * (1 + i as i64 / 4);
            let l = TILE as i64 * (2 * (i as i64 % 4) - 3) / 2;
            let ox = x + ((-ca * r - sa * l) / 16384) as i32;
            let oy = y + ((-sa * r + ca * l) / 16384) as i32;
            let (fx, fy) = buildings::free_spot_near(w, ox.clamp(0, mx), oy.clamp(0, my), m);
            w.units.x[t] = fx;
            w.units.y[t] = fy;
            w.units.px[t] = fx;
            w.units.py[t] = fy;
            w.units.facing[t] = a.wrapping_add(32768);
            w.units.cold[t].carried_by = NONE;
            crate::sorties::from_unit(w, id, carrier);
        }
    }
}

/// Portes de transit : une unité qui entre dans une porte ouverte ressort par l'autre.
fn gate_check(w: &mut World, s: usize) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let o = w.map.occ[w.map.idx(x / TILE, y / TILE)];
    if o == 0 {
        return;
    }
    let b = (o - 1) as usize;
    let bb = &w.buildings[b];
    if bb.def().class != BClass::Gate || !bb.working || bb.owner != w.units.owner[s] {
        return;
    }
    let (cx, cy) = bb.center();
    if dist2(x, y, cx, cy) > (TILE as i64 * 3 / 2).pow(2) {
        return;
    }
    let Some(t) = w.building(bb.link) else { return };
    // terrier de la Souche : sa sortie n'a pas besoin d'être ouverte en retour
    let burrow = bb.kind == B_BURROW;
    if burrow {
        // on n'y entre que pour y aller : l'ordre de déplacement mène au terrier (on peut lui marcher dessus)
        let meant = matches!(w.units.cold[s].orders.first(), Some(&Order::Move { gx, gy, .. }) if dist2(gx, gy, cx, cy) <= (2 * TILE as i64).pow(2));
        if !meant || !crate::souche::burrow_fits(w.units.kind[s]) {
            return;
        }
    }
    if !w.buildings[t].working && !burrow {
        return;
    }
    // l'unité ressort de l'horizon de la porte d'arrivée, puis s'en écarte de quelques cases vers l'avant
    let (tx, ty) = w.buildings[t].center();
    let (fdx, fdy) = crate::belts::DIRS[(w.buildings[t].dir & 3) as usize];
    let m = pass_mask(crate::units::layer_of(&w.units, s));
    let (ox, oy) = (tx + fdx * TILE / 2, ty + fdy * TILE / 2);
    let out = if burrow { 3 } else { 5 };
    let (gx, gy) = buildings::free_spot_near(w, tx + fdx * out * TILE, ty + fdy * out * TILE, m);
    w.ev(if burrow { crate::essaim::EV_BURROW } else { EV_TELEPORT }, x, y, ox, oy);
    w.units.x[s] = ox;
    w.units.y[s] = oy;
    w.units.px[s] = ox;
    w.units.py[s] = oy;
    w.units.facing[s] = w.trig.atan2(fdy as i64, fdx as i64);
    w.units.cold[s].warp = 40;
    // l'ordre de déplacement vers la porte est terminé ; l'unité s'éloigne de l'horizon
    if let Some(Order::Move { .. }) = w.units.cold[s].orders.first() {
        pop_order(w, s);
    }
    w.units.cold[s].orders.insert(0, Order::Move { x: gx, y: gy, gx, gy, attack: false, pace: 0, wait: 0 });
}

/// Porte-avions : chaque seconde, les appareils alliés à moins de 8 cases regagnent 1 % de leurs points de vie.
fn carrier_repair(w: &mut World, s: usize) {
    let (x, y) = (w.units.x[s], w.units.y[s]);
    let owner = w.units.owner[s];
    let r = 8 * TILE;
    let mut near = Vec::new();
    let units = &w.units;
    w.grid.fine.query(x, y, r, |o| {
        if units.alive[o] && units.owner[o] == owner && dist2(x, y, units.x[o], units.y[o]) <= (r as i64) * (r as i64) {
            near.push(o);
        }
    });
    near.sort_unstable();
    for o in near {
        if layer_of(&w.units, o) == Layer::Air && w.units.cold[o].carried_by == NONE {
            crate::composants::heal(w, o, (w.max_hp(o) / 100).max(1));
        }
    }
}

/// Capacités propres à certaines unités.
fn special(w: &mut World, s: usize) {
    let kind = w.units.kind[s];
    let owner = w.units.owner[s] as usize;
    match kind {
        U_FORTRESS | U_MOTHERSHIP | U_CARRIER => {
            let (child, period, max) = match kind {
                U_FORTRESS => (U_LINE_ROBOT, 200, 12),
                U_MOTHERSHIP => (U_GLIDER, 120, 12),
                _ => (U_INTERCEPTOR, 200, CARRIER_WING),
            };
            if kind == U_CARRIER && w.tick.is_multiple_of(20) {
                carrier_repair(w, s);
            }
            // (soute, baies ou ascenseurs détruits : plus lentement, puis plus du tout)
            if !crate::composants::bays_run(w, s) {
                return;
            }
            let c = &mut w.units.cold[s];
            c.timer += 1;
            if c.timer >= period && c.children < max && w.players[owner].unit_count < UNIT_CAP {
                let cost = udef(child).cost;
                let (ux, uy) = (w.units.x[s], w.units.y[s]);
                // payé par les dépôts proches (paiement immédiat)
                if crate::drones::pay_near(w, owner as u8, ux, uy, cost) {
                    w.units.cold[s].timer = 0;
                    w.units.cold[s].children += 1;
                    let (x, y) = (w.units.x[s], w.units.y[s]);
                    let m = pass_mask(udef(child).layer);
                    // robot de ligne : il descend par la soute arrière de la forteresse, derrière elle ; un appareil
                    // décolle du pont ou d'une baie de hangar (la sortie se voit au rendu, voir sorties.rs)
                    let a = w.units.facing[s];
                    let bx = x - (w.trig.cos(a) as i64 * 4 * TILE as i64 / 16384) as i32;
                    let by = y - (w.trig.sin(a) as i64 * 4 * TILE as i64 / 16384) as i32;
                    let (mx, my) = (w.map.w * TILE - 1, w.map.h * TILE - 1);
                    let (fx, fy) = if kind == U_CARRIER {
                        // intercepteur : il décolle du pont et file au-delà de l'étrave
                        let r = udef(kind).radius as i64 + TILE as i64;
                        ((x + (w.trig.cos(a) as i64 * r / 16384) as i32).clamp(0, mx), (y + (w.trig.sin(a) as i64 * r / 16384) as i32).clamp(0, my))
                    } else if m == 0xff {
                        (x, y)
                    } else {
                        buildings::free_spot_near(w, bx.clamp(0, mx), by.clamp(0, my), m)
                    };
                    let pid = w.unit_id(s);
                    let id = w.spawn_unit(child, owner as u8, fx, fy);
                    crate::sorties::from_unit(w, id, s);
                    let cs = slot_of(id);
                    let stance = w.units.cold[s].stance;
                    crate::postures::give(w, cs, stance);
                    w.units.cold[cs].parent = pid;
                    w.units.cold[cs].orders.push(Order::Assist { target: pid });
                }
            }
        }
        U_BURROWER => crate::essaim::burrow_step(w, s),
        U_WORM => crate::essaim::worm_step(w, s),
        U_HIVE => crate::essaim::hive_lay(w, s),
        U_MEDUSA => crate::essaim::medusa_trail(w, s),
        U_CHIMERA => crate::chimere::step(w, s),
        U_COMMANDO | U_L_ARPENTEUR => {
            let c = &mut w.units.cold[s];
            c.reveal = c.reveal.saturating_sub(1);
        }
        U_EMP_MINE | U_T_SHAPED_MINE => crate::mine::step(w, s),
        U_T_MINE_CART => crate::guerilla::cart_step(w, s),
        U_ROLL_DROID | U_T_ROLL_DROID => roll_droid_step(w, s),
        U_HAULER => crate::rampe::step(w, s),
        // mise en batterie (combat::battery_ticks) : à l'arrêt, avec une cible ou un ordre d'attaque, elle compte ses
        // ticks dans `timer` ; un pas de plus (ordre suivi ce tick-ci : la poussée des voisins vient après) la remet à
        // zéro, et steer_paced replie l'unité déployée qui repart
        U_HEAVY_ARTY | U_TOWED_GUN | U_ARTILLERY | U_ROCKET_BATTERY | U_GREAT_SPITTER | U_POUNDER => {
            let delay = crate::combat::battery_delay(w, s);
            let still = w.units.px[s] == w.units.x[s] && w.units.py[s] == w.units.y[s];
            let c = &mut w.units.cold[s];
            let wants = c.wtarget[0] != NONE || matches!(c.orders.first(), Some(Order::AttackGround { .. }) | Some(Order::Attack { .. }));
            if c.deployed {
                // en batterie
            } else if !still {
                c.timer = 0;
            } else if wants {
                c.timer += 1;
                if c.timer >= delay {
                    c.deployed = true;
                    c.timer = 0;
                }
            }
        }
        // écrase les petites unités ennemies sous ses pieds
        U_COLOSSUS => crate::troupeau::stomp(w, s, 150),
        _ => {}
    }
}

/// Ticks d'arrêt avant que le droïde roulant soit déployé (il se déplie pendant ce temps ; 0,6 s).
pub const ROLL_DEPLOY_TICKS: u16 = 12;

/// Droïde roulant : il se déplie seul dès qu'il est à l'arrêt (sans ordre, ou arrêté devant une cible) ; il se
/// replie en boule dès qu'il doit bouger (voir steer_paced). Il ne tire et n'a son bouclier que déployé.
/// Pendant qu'il se déplie, `timer` compte les ticks (le rendu en tire l'animation).
fn roll_droid_step(w: &mut World, s: usize) {
    let still = w.units.px[s] == w.units.x[s] && w.units.py[s] == w.units.y[s];
    let c = &mut w.units.cold[s];
    if c.deployed {
        return;
    }
    // sans ordre, ou arrêté par son ordre : attaque, tir au sol, attaque-déplacement ou patrouille devant une cible
    let halted = match c.orders.first() {
        None | Some(Order::Attack { .. } | Order::AttackGround { .. } | Order::Face { .. }) => true,
        Some(Order::Move { attack: true, .. } | Order::Patrol { .. }) => c.wtarget[0] != NONE,
        _ => false,
    };
    // (droïde nomade : le déploiement éclair le déplie deux fois plus vite)
    let delay = if crate::ameliorations::at(c.mods, crate::ameliorations::SLOT_KIT) == crate::ameliorations::M_DROID_QUICK && w.units.kind[s] == U_T_ROLL_DROID { ROLL_DEPLOY_TICKS / 2 } else { ROLL_DEPLOY_TICKS };
    if still && halted && c.carried_by == NONE {
        c.timer += 1;
        if c.timer >= delay {
            c.deployed = true;
            c.timer = 0;
        }
    } else {
        c.timer = 0;
    }
}
