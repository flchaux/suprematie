//! Missions d'un chariot de convoi des Transhumants que personne ne commande (voir docs/spec/races.md, « Chariot
//! inactif ») : chantiers hors du camp, ramassage des modules que rien ne sert, extraction à défaut.

use super::*;
/// Le chantier `b` attend-il des chariots : module posé, pas terminé, qui ne touche pas le camp d'une Arche déployée de
/// son joueur (relié, il se paie dans la soute du camp) ?
pub fn site_ok(w: &World, b: usize) -> bool {
    let bb = &w.buildings[b];
    bb.alive && !bb.complete() && crate::transhumants::buildable(bb.kind) && crate::ancrage::rule_on(w, bb.owner) && !crate::ancrage::linked(w, b)
}

/// Au foyer `h`, pour le chantier `b` : le chariot y rend ce qui ne lui sert pas et prend ce qui lui manque (sans ce que
/// les autres chariots lui portent déjà, ni ce que le foyer garde pour les ateliers), dans la place de sa cale.
pub(super) fn load_site(w: &mut World, s: usize, h: Store, b: usize) {
    let need = crate::transhumants::site_need(w, b);
    unload_but(w, s, h, &|it| need.iter().any(|x| x.0 == it));
    let r = w.building_ref(b);
    let owner = w.units.owner[s];
    let mut coming = [0u32; NUM_ITEMS];
    for o in 0..w.units.alive.len() {
        if o != s && w.units.alive[o] && w.units.kind[o] == U_T_CART && w.units.owner[o] == owner && matches!(w.units.cold[o].orders.first(), Some(&Order::Haul { site, feed: true }) if site == r) {
            for (it, &n) in w.units.cold[o].hold.iter().enumerate() {
                coming[it] += n as u32;
            }
        }
    }
    let keep = reserved_at(w, h);
    let mut left = crate::ameliorations::cart_cap(w, s).saturating_sub(crate::drones::total(&w.units.cold[s].hold));
    for (it, n) in need {
        let aboard = crate::drones::has(&w.units.cold[s].hold, it) as u32;
        let want = (n as u32).saturating_sub(aboard + coming[it as usize]).min(left);
        let k = (want.min(u16::MAX as u32) as u16).min(h.has(w, it).saturating_sub(keep[it as usize]));
        if k > 0 {
            h.take(w, it, k);
            crate::drones::put(&mut w.units.cold[s].hold, it, k);
            left -= k as u32;
        }
    }
}

/// Mission prise d'office (navette ou extraction), marquée dans `UnitCold::auto` ; tout ordre du joueur le remet à zéro
/// (`orders::give`, qui la remplace même mis en file) : il passe donc toujours avant.
pub const CART_AUTO: u8 = 3;

/// La mission en cours du chariot `s` a-t-elle été prise d'office (`supply`) ?
pub fn auto_mission(w: &World, s: usize) -> bool {
    w.units.kind[s] == U_T_CART && w.units.cold[s].auto == CART_AUTO && !w.units.cold[s].orders.is_empty()
}

/// Le chariot `s` prend d'office la navette vers le module `site` (livraison : `feed`).
pub(super) fn take_haul(w: &mut World, s: usize, site: u32, feed: bool) {
    crate::orders::give(w, s, false, Order::Haul { site, feed });
    w.units.cold[s].work = AUTO;
    w.units.cold[s].auto = CART_AUTO;
}

/// Chariot `s` sans ordre, foyer à l'arrêt (soute, Arche déployée), une fois par seconde : il cherche la mission la plus
/// utile à GATHER_RANGE au plus de son foyer.
/// 1. Livrer le chantier hors du camp auquel il manque quelque chose que son foyer a (sans ce qu'il garde pour les
///    ateliers), qu'aucun autre chariot ne sert : le plus proche.
/// 2. Sinon, la navette de ramassage d'un module terminé que rien ne sert (`orphan`) : une foreuse d'abord, puis un
///    générateur qui a besoin de combustible, un fabricant, un atelier ; à rang égal, le moins servi par d'autres chariots,
///    puis le plus proche. Un chariot par
///    module, un de plus par charge pleine (`cart_cap`) qui attend en sortie, jusqu'à FULL_CARTS pour un module arrêté
///    sortie pleine.
/// 3. Sinon, extraire au gisement libre le plus proche de son foyer (`mine_pick`), qu'il rapporte au foyer.
///
/// À égalité, le plus petit indice. Arrivé au foyer sans rien à porter à un chantier, il le laisse (`haul_step`) ; une
/// navette de ramassage prise d'office cède la place à un chantier qui attend, où qu'il en soit, et une extraction
/// prise d'office à un chantier (`detour`) comme à un module à vider (`rethink`).
pub fn supply(w: &mut World, s: usize) {
    let Some(h) = cart_home(w, s) else { return };
    if matches!(h, Store::U(_)) {
        return; // Arche en route : rien à livrer
    }
    if let Some((site, feed)) = mission(w, s, h, false) {
        take_haul(w, s, site, feed);
    } else if let Some((x, y)) = mine_pick(w, s, h) {
        crate::orders::give(w, s, false, Order::Harvest { x, y });
        w.units.cold[s].auto = CART_AUTO;
    }
}

/// Chariot `s` en extraction prise d'office, une fois par seconde : un bâtiment s'est posé sur sa case (une foreuse s'y
/// déploie : il la laisse), ou un module à vider (ou à servir) attend un chariot (`mission`, chantier mis à part :
/// `detour` s'en charge et l'extraction reprend après) ; il quitte le gisement. Vrai s'il le quitte.
pub fn rethink(w: &mut World, s: usize) -> bool {
    let Some(&Order::Harvest { x, y }) = w.units.cold[s].orders.first() else { return false };
    if !auto_mission(w, s) {
        return false;
    }
    if w.map.inside(x, y) && w.map.occ[w.map.idx(x, y)] != 0 {
        crate::units::pop_order(w, s);
        return true;
    }
    let Some(h) = cart_home(w, s).filter(|h| matches!(h, Store::B(_))) else { return false };
    let Some((site, false)) = mission(w, s, h, false) else { return false };
    take_haul(w, s, site, false);
    true
}

/// Gisement où le chariot `s` (foyer `h` à l'arrêt) extrait de lui-même, faute de mieux : une case d'un gisement de
/// ressource brute qu'il sait extraire (`units::harvest_yield`), pas épuisé pour son joueur, qu'aucun bâtiment ne couvre,
/// à GATHER_RANGE cases au plus de son foyer, qui a la place d'en recevoir une cale pleine. Le moins exploité par les
/// autres chariots du joueur d'abord, puis le plus proche du foyer, puis le plus petit indice.
fn mine_pick(w: &World, s: usize, h: Store) -> Option<(i32, i32)> {
    let owner = w.units.owner[s];
    let (hx, hy) = h.pos(w);
    let cap = crate::ameliorations::cart_cap(w, s).min(u16::MAX as u32) as u16;
    let r = GATHER_RANGE as i64 * TILE as i64;
    let m = crate::units::unit_mask(w, s);
    let mut mined: Vec<u32> = (0..w.units.alive.len())
        .filter(|&o| o != s && w.units.alive[o] && w.units.kind[o] == U_T_CART && w.units.owner[o] == owner)
        .filter_map(|o| match w.units.cold[o].orders.iter().find(|o| matches!(o, Order::Harvest { .. })) {
            Some(&Order::Harvest { x, y }) => Some(crate::puits::spot_at(&w.map, x, y)),
            _ => None,
        })
        .collect();
    mined.sort_unstable();
    let count = |i: u32| mined.partition_point(|&v| v < i).abs_diff(mined.partition_point(|&v| v <= i));
    w.map
        .spots
        .iter()
        .enumerate()
        .filter_map(|(i, sp)| {
            let (x, y) = (sp.x, sp.y);
            if !w.map.inside(x, y) {
                return None;
            }
            let d = dist2(hx, hy, x * TILE + TILE / 2, y * TILE + TILE / 2);
            if d > r * r || w.map.occ[w.map.idx(x, y)] != 0 || !w.map.passable(x, y, m) {
                return None;
            }
            let (raw, out, _) = crate::units::harvest_yield(w, owner, U_T_CART, x, y)?;
            let ore = if raw == HYDROCARBON { NONE } else { i as u32 };
            if crate::gisements::left(w, ore, owner) == 0 || h.room(w, out) < cap {
                return None;
            }
            Some(((count(i as u32), d, i), (x, y)))
        })
        .min_by_key(|e| e.0)
        .map(|e| e.1)
}

/// Le chariot `s` est-il détourné de son extraction pour livrer un chantier (`detour`) : une navette de livraison en
/// tête de ses ordres, l'extraction juste derrière ?
pub fn detoured(w: &World, s: usize) -> bool {
    let o = &w.units.cold[s].orders;
    matches!(o.first(), Some(&Order::Haul { feed: true, .. })) && matches!(o.get(1), Some(&Order::Harvest { .. }))
}

/// Chariot `s` en extraction (ordre Harvest, du joueur ou non), une fois par seconde : un chantier hors du camp à
/// GATHER_RANGE au plus de son foyer à l'arrêt (soute, Arche déployée) manque de quelque chose que ce foyer a (sans ce
/// qu'il garde pour les ateliers) ou que le chariot porte, et aucun chariot ne le sert : il s'interrompt. La navette de
/// livraison passe devant l'extraction (même gisement, même foyer), qui reprend quand le chantier est fini ou que le
/// foyer n'a plus rien à lui porter. Pas tant qu'un chariot sans ordre ou en mission prise d'office du même foyer peut
/// s'en charger (`supply`), et un seul chariot détourné à la fois par foyer : les autres continuent d'extraire. Vrai s'il
/// s'interrompt.
pub fn detour(w: &mut World, s: usize) -> bool {
    let Some(h) = cart_home(w, s) else { return false };
    if matches!(h, Store::U(_)) {
        return false; // Arche en route : rien à livrer
    }
    let (owner, home) = (w.units.owner[s], w.units.cold[s].parent);
    let busy = (0..w.units.alive.len()).any(|o| {
        o != s && w.units.alive[o] && w.units.kind[o] == U_T_CART && w.units.owner[o] == owner && w.units.cold[o].parent == home && w.units.cold[o].carried_by == NONE && (w.units.cold[o].orders.is_empty() || detoured(w, o) || auto_mission(w, o))
    });
    if busy {
        return false;
    }
    let Some((site, true)) = mission(w, s, h, true) else { return false };
    crate::units::clear_goal(w, s);
    w.units.cold[s].orders.insert(0, Order::Haul { site, feed: true });
    set_phase(w, s, HAUL_OUT);
    w.units.cold[s].work = 0;
    true
}

/// Mission du chariot `s` (foyer `h` à l'arrêt) pour `supply` : (référence du module, livraison) ; seulement un
/// chantier avec `sites`.
pub(super) fn mission(w: &World, s: usize, h: Store, sites: bool) -> Option<(u32, bool)> {
    let owner = w.units.owner[s];
    let (hx, hy) = h.pos(w);
    let keep = reserved_at(w, h);
    // modules que d'autres chariots servent déjà (navette, ou collecte en cours), une fois par chariot
    let mut served: Vec<u32> = (0..w.units.alive.len())
        .filter(|&o| o != s && w.units.alive[o] && w.units.kind[o] == U_T_CART && w.units.owner[o] == owner)
        .filter_map(|o| match w.units.cold[o].orders.first() {
            Some(&Order::Haul { site, .. }) => Some(site),
            Some(Order::Gather) => Some(w.units.cold[o].work).filter(|&r| r != NONE),
            _ => None,
        })
        .collect();
    served.sort_unstable();
    let carts_on = |r: u32| served.partition_point(|&v| v < r).abs_diff(served.partition_point(|&v| v <= r)) as u32;
    let mut cand: Vec<usize> = Vec::new();
    w.grid.query_buildings(hx, hy, GATHER_RANGE * TILE, |b| cand.push(b));
    cand.sort_unstable();
    cand.dedup();
    let r = GATHER_RANGE as i64 * TILE as i64;
    let near = |w: &World, b: usize| {
        let bb = &w.buildings[b];
        let (cx, cy) = bb.center();
        bb.owner == owner && dist2(hx, hy, cx, cy) <= r * r
    };
    let d2 = |w: &World, b: usize| {
        let (cx, cy) = w.buildings[b].center();
        dist2(hx, hy, cx, cy)
    };
    let site = cand
        .iter()
        .copied()
        .filter(|&b| {
            near(w, b)
                && carts_on(w.building_ref(b)) == 0
                && !w.buildings[b].complete()
                && site_ok(w, b)
                && crate::transhumants::site_need(w, b).iter().any(|&(it, _)| h.has(w, it) > keep[it as usize] || crate::drones::has(&w.units.cold[s].hold, it) > 0)
        })
        .min_by_key(|&b| (d2(w, b), b));
    if let Some(b) = site {
        return Some((w.building_ref(b), true));
    }
    if sites {
        return None;
    }
    // un chariot par module ; un de plus par charge pleine qui attend en sortie ; un module arrêté, sortie pleine (une
    // foreuse à 5 minerais : son chariot est en route), en attire jusqu'à FULL_CARTS (31 décembre 2026 : une foreuse
    // pleine restait arrêtée pendant que les autres chariots extrayaient au gisement, ce qui rapporte dix fois moins)
    let cap = crate::ameliorations::cart_cap(w, s).max(1);
    let room = |w: &World, b: usize| {
        let (n, bb) = (carts_on(w.building_ref(b)), &w.buildings[b]);
        n < (bb.out as u32 / cap).max(1) || (n < FULL_CARTS && buildings::out_full(bb))
    };
    let camp = crate::ancrage::camp(w, owner);
    let pick = cand.into_iter().filter(|&b| near(w, b) && room(w, b) && Store::B(b) != h && camp.binary_search(&b).is_err()).filter_map(|b| orphan(w, s, h, b).map(|rank| (rank, carts_on(w.building_ref(b)), d2(w, b), b))).min();
    pick.map(|(_, _, _, b)| (w.building_ref(b), false))
}

/// Le module `b` est-il laissé à lui-même par son réseau de transfert (voir transfert.rs) : seul, ou dans un réseau
/// sans soute ni Arche déployée (pas relié au camp, même par une passerelle) où aucun autre bâtiment ne prend son
/// produit (deux foreuses collées ; une foreuse collée à une fonderie, elle, la sert) ? Un chariot vient alors le
/// vider ou le servir. Réseaux pas encore calculés : non.
pub(super) fn alone(w: &World, b: usize) -> bool {
    if w.tnets.dirty {
        return false;
    }
    let net = crate::transfert::members(w, b);
    if net.len() <= 1 {
        return true;
    }
    if net.iter().any(|&o| matches!(w.buildings[o as usize].kind, B_T_HOLD | B_ARK_DOCK)) {
        return false;
    }
    let it = buildings::output_of(&w.buildings[b]);
    it == 0 || !net.iter().any(|&o| o as usize != b && takes(w, o as usize, it))
}

/// Le bâtiment `o` (terminé) prend-il l'objet `it` par le réseau de transfert : ingrédient de sa recette (ou minerai
/// d'un fabricant en recette automatique), combustible d'un générateur, composant de la file d'un atelier ?
fn takes(w: &World, o: usize, it: u8) -> bool {
    let ob = &w.buildings[o];
    if !ob.alive || !ob.complete() {
        return false;
    }
    match ob.def().class {
        BClass::Crafter if ob.recipe != RECIPE_NONE => RECIPES[ob.recipe as usize].inputs.iter().any(|x| x.0 == it),
        BClass::Crafter => ob.def().crafter != Crafter::Assembler && RAW.contains(&it) && buildings::accepts(w, o, it),
        BClass::Power => buildings::fuel_for(ob, it) > 0,
        BClass::Factory => buildings::factory_room(ob, it) > 0,
        _ => false,
    }
}

/// Rang du module `b` pour une navette de ramassage du chariot `s` (foyer `h`) qu'il prendrait de lui-même, ou None si
/// le module n'en a pas besoin : terminé, à son joueur (`haul_ok`), laissé à lui-même par son réseau de transfert
/// (`alone` : sinon sa soute, ou ses voisins, le servent déjà), et avec quelque chose à faire. 0 : foreuse qui a un produit en sortie, que le foyer a la place de recevoir ; 1 : générateur à court de combustible
/// que le foyer a ; 2 : fabricant qui a un produit en sortie ou à qui le foyer peut porter ses ingrédients ; 3 : atelier
/// à qui le foyer peut porter ce qui manque à sa file.
fn orphan(w: &World, s: usize, h: Store, b: usize) -> Option<u8> {
    let bb = &w.buildings[b];
    if !bb.complete() || !haul_ok(w, w.units.owner[s], b, false) {
        return None;
    }
    if !alone(w, b) {
        return None;
    }
    let wants = || !demand(w, s, h, b).is_empty();
    match bb.def().class {
        BClass::Extractor => (bb.out > 0 && h.room(w, buildings::output_of(bb)) >= crate::ameliorations::cart_cap(w, s) as u16).then_some(0),
        BClass::Power => wants().then_some(1),
        BClass::Crafter => (bb.out > 0 || wants()).then_some(2),
        BClass::Factory => wants().then_some(3),
        _ => None,
    }
}

/// Fiche du chariot `s` : [mission, sujet] ; mission 0 : sans ordre, -1 : ordre du joueur, 1 : chantier à livrer (pris
/// d'office, ou en passant pendant une extraction : `detour`), 2 : module à vider ou à servir, 3 : extraction ; sujet :
/// type du bâtiment (1, 2) ou ressource extraite (3), 0 sinon. « null » pour une autre unité.
pub fn job_info(w: &World, s: usize) -> String {
    if w.units.kind[s] != U_T_CART {
        return "null".into();
    }
    let c = &w.units.cold[s];
    let kind = |site: u32| w.building(site).map_or(0, |b| w.buildings[b].kind as i32);
    let (job, of) = match c.orders.first() {
        None => (0, 0),
        Some(&Order::Haul { site, feed: true }) if detoured(w, s) || auto_mission(w, s) => (1, kind(site)),
        Some(&Order::Haul { site, feed: false }) if auto_mission(w, s) => (2, kind(site)),
        Some(&Order::Harvest { x, y }) if auto_mission(w, s) => (3, crate::units::harvest_yield(w, w.units.owner[s], U_T_CART, x, y).map_or(0, |e| e.0 as i32)),
        _ => (-1, 0),
    };
    format!("[{job},{of}]")
}
