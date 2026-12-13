//! Réseau logistique d'un bâtiment, pour l'affichage (lecture seule, rien ne change dans la partie).
//!
//! Un clic sur un relais logistique, un dépôt (ou entrepôt d'équipe) ou une base de robots montre le réseau
//! auquel il appartient (voir « Vue du réseau logistique » dans docs/spec/rendu.md) :
//! - relais : son réseau, c'est-à-dire les relais reliés de proche en proche (RELAY_LINK) ;
//! - dépôt : les réseaux des relais dont la zone le couvre, et les bases de robots qui puisent en lui ;
//! - base de robots : elle seule (ses robots ne puisent pas dans le réseau des relais).
//!
//! Bâtiments servis : ceux où les drones des relais ou les robots livrent, et ceux qui paient leur amélioration
//! dans ce réseau. Bâtiments sans réseau (`bare`, dans toutes les vues) : ceux qu'un réseau servirait mais qui
//! n'ont aucun dépôt à portée de paiement (drones::pay_stores : ni dépôt à NEAR_SUPPLY cases, ni relais ni
//! base de robots qui les couvre et puise dans un dépôt).
//!
//! Mêmes règles que `drones::net_relays`, `drones::net_stores`, `drones::pay_stores` et
//! `logistics::tick_roboport`.

use crate::data::*;
use crate::drones::{is_relay, usable};
use crate::fixed::{dist2, TILE};
use crate::world::World;

/// Ce qui est montré : relais du joueur (indice, groupe, dans le réseau), bases de robots (indice, dans le
/// réseau), stocks et bâtiments servis du réseau. Indices de bâtiments croissants.
#[derive(Debug, Default, PartialEq)]
pub struct NetView {
    /// 0 : pose (tous les réseaux du joueur), 1 : relais, 2 : dépôt, 3 : base de robots
    pub sel: u8,
    /// (relais, plus petit indice de son groupe de relais reliés, dans le réseau montré)
    pub relays: Vec<(usize, usize, bool)>,
    pub bases: Vec<(usize, bool)>,
    pub stores: Vec<usize>,
    /// (bâtiment, servi par : 1 le réseau des relais, 2 les robots, 3 les deux)
    pub served: Vec<(usize, u8)>,
    /// bâtiments du joueur qu'un réseau servirait, sans aucun dépôt à portée de paiement
    pub bare: Vec<usize>,
}

fn within(w: &World, a: usize, x: i32, y: i32, r: i32) -> bool {
    let (cx, cy) = w.buildings[a].center();
    dist2(cx, cy, x, y) <= (r as i64) * (r as i64)
}

/// Relais terminés du joueur `p` et leur groupe (plus petit indice des relais reliés de proche en proche).
fn relay_groups(w: &World, p: u8) -> Vec<(usize, usize)> {
    let mine: Vec<usize> = w.relays.iter().map(|&b| b as usize).filter(|&b| w.buildings[b].owner == p && w.buildings[b].alive).collect();
    let mut grp: Vec<usize> = (0..mine.len()).collect();
    let link = RELAY_LINK * TILE;
    // propagation du plus petit indice jusqu'à stabilité (peu de relais : au plus n passes de n²)
    let mut changed = true;
    while changed {
        changed = false;
        for i in 0..mine.len() {
            let (ix, iy) = w.buildings[mine[i]].center();
            for j in 0..mine.len() {
                if grp[j] < grp[i] && within(w, mine[j], ix, iy, link) {
                    grp[i] = grp[j];
                    changed = true;
                }
            }
        }
    }
    mine.iter().zip(grp).map(|(&b, g)| (b, mine[g])).collect()
}

/// Bases de robots terminées du joueur `p`.
fn bases_of(w: &World, p: u8) -> Vec<usize> {
    (0..w.buildings.len())
        .filter(|&b| {
            let bb = &w.buildings[b];
            bb.alive && bb.complete() && bb.owner == p && bb.def().class == BClass::Roboport
        })
        .collect()
}

/// Réseau logistique montré pour le joueur `p` : celui du bâtiment `sel`, ou tous ses réseaux (pose).
/// None si `sel` n'est pas un bâtiment logistique que `p` peut utiliser.
pub fn net_view(w: &World, p: u8, sel: Option<usize>) -> Option<NetView> {
    if p as usize >= w.players.len() {
        return None;
    }
    let groups = relay_groups(w, p);
    let bases = bases_of(w, p);
    let rr = RELAY_RANGE * TILE;
    let br = ROBOPORT_RANGE * TILE;
    let mut v = NetView::default();
    let (on_groups, on_bases): (Vec<usize>, Vec<usize>) = match sel {
        None => (groups.iter().map(|e| e.1).collect(), bases.clone()),
        Some(b) => {
            let bb = &w.buildings[b];
            if !bb.alive || !bb.complete() {
                return None;
            }
            match bb.def().class {
                BClass::Relay if bb.owner == p && is_relay(bb) => {
                    v.sel = 1;
                    (groups.iter().filter(|e| e.0 == b).map(|e| e.1).collect(), Vec::new())
                }
                BClass::Depot | BClass::Warehouse if usable(w, p, b) => {
                    v.sel = 2;
                    let (x, y) = bb.center();
                    (groups.iter().filter(|e| within(w, e.0, x, y, rr)).map(|e| e.1).collect(), bases.iter().copied().filter(|&o| within(w, o, x, y, br)).collect())
                }
                BClass::Roboport if bb.owner == p => {
                    v.sel = 3;
                    (Vec::new(), vec![b])
                }
                _ => return None,
            }
        }
    };
    v.relays = groups.iter().map(|&(b, g)| (b, g, on_groups.contains(&g))).collect();
    v.bases = bases.iter().map(|&b| (b, on_bases.contains(&b))).collect();
    let on_relays: Vec<usize> = v.relays.iter().filter(|e| e.2).map(|e| e.0).collect();
    let by_relay = |x: i32, y: i32| on_relays.iter().any(|&r| within(w, r, x, y, rr));
    let by_base = |x: i32, y: i32| on_bases.iter().any(|&r| within(w, r, x, y, br));
    for &s in &w.stores {
        let s = s as usize;
        if !usable(w, p, s) {
            continue;
        }
        let (x, y) = w.buildings[s].center();
        if Some(s) == sel || by_relay(x, y) || by_base(x, y) {
            v.stores.push(s);
        }
    }
    // relais et bases qui puisent dans au moins un dépôt (pour les bâtiments sans réseau)
    let depots: Vec<(i32, i32)> = w.stores.iter().map(|&s| s as usize).filter(|&s| usable(w, p, s)).map(|s| w.buildings[s].center()).collect();
    let feeds = |b: usize, r: i32| depots.iter().any(|&(x, y)| within(w, b, x, y, r));
    let live_groups: Vec<usize> = groups.iter().filter(|e| feeds(e.0, rr)).map(|e| e.1).collect();
    let live_relays: Vec<usize> = groups.iter().filter(|e| live_groups.contains(&e.1)).map(|e| e.0).collect();
    let live_bases: Vec<usize> = bases.iter().copied().filter(|&b| feeds(b, br)).collect();
    let near = NEAR_SUPPLY * TILE;
    for (b, bb) in w.buildings.iter().enumerate() {
        if !bb.alive || !bb.complete() || bb.owner != p || bb.def().race != RACE_INDUS {
            continue;
        }
        let class = bb.def().class;
        // relais : usines d'unités, générateurs à combustible ; robots : machines et sorties à évacuer ;
        // les deux : amélioration payée dans le réseau
        let upgradable = class != BClass::Depot && crate::buildings::upgrade_spec(bb).is_some();
        let relay_dest = upgradable || class == BClass::Factory || (class == BClass::Power && !crate::buildings::fuelless(bb.kind));
        let robot_dest = upgradable || matches!(class, BClass::Crafter | BClass::Factory | BClass::Lab | BClass::Silo | BClass::AntiMissile | BClass::TacLauncher | BClass::Extractor);
        if !relay_dest && !robot_dest {
            continue;
        }
        let (x, y) = bb.center();
        let via = (relay_dest && by_relay(x, y)) as u8 | ((robot_dest && by_base(x, y)) as u8) << 1;
        if via != 0 {
            v.served.push((b, via));
        }
        let reached = depots.iter().any(|&(dx, dy)| dist2(x, y, dx, dy) <= (near as i64) * (near as i64))
            || live_relays.iter().any(|&r| within(w, r, x, y, rr))
            || live_bases.iter().any(|&r| within(w, r, x, y, br));
        if !reached {
            v.bare.push(b);
        }
    }
    Some(v)
}

/// JSON du réseau montré : `sel`, portées (cases), `relays` : [x, y (centre, sous-unités), référence,
/// référence du premier relais du groupe, dans le réseau (0/1)], `bases` : [x, y, référence, dans le réseau],
/// `stores` et `bare` : [x, y, largeur, hauteur (cases), référence], `served` : [x, y, largeur, hauteur,
/// référence, servi par (1 relais, 2 robots, 3 les deux)]. `r` = 0 : tous les réseaux (pose).
pub fn logi_net(w: &World, player: i32, r: u32) -> String {
    if player < 0 {
        return "null".into();
    }
    let sel = if r == 0 { None } else { w.building(r) };
    if r != 0 && sel.is_none() {
        return "null".into();
    }
    let Some(v) = net_view(w, player as u8, sel) else { return "null".into() };
    let c = |b: usize| w.buildings[b].center();
    let rect = |b: usize| {
        let bb = &w.buildings[b];
        let (bw, bh) = bb.size();
        format!("[{},{},{},{},{}]", bb.x, bb.y, bw, bh, w.building_ref(b))
    };
    let relays: Vec<String> = v.relays.iter().map(|&(b, g, on)| format!("[{},{},{},{},{}]", c(b).0, c(b).1, w.building_ref(b), w.building_ref(g), on as u8)).collect();
    let bases: Vec<String> = v.bases.iter().map(|&(b, on)| format!("[{},{},{},{}]", c(b).0, c(b).1, w.building_ref(b), on as u8)).collect();
    let stores: Vec<String> = v.stores.iter().map(|&b| rect(b)).collect();
    let served: Vec<String> = v.served.iter().map(|&(b, via)| format!("{},{}]", rect(b).trim_end_matches(']'), via)).collect();
    let bare: Vec<String> = v.bare.iter().map(|&b| rect(b)).collect();
    format!(
        "{{\"sel\":{},\"range\":{},\"link\":{},\"robot\":{},\"relays\":[{}],\"bases\":[{}],\"stores\":[{}],\"served\":[{}],\"bare\":[{}]}}",
        v.sel,
        RELAY_RANGE,
        RELAY_LINK,
        ROBOPORT_RANGE,
        relays.join(","),
        bases.join(","),
        stores.join(","),
        served.join(","),
        bare.join(",")
    )
}
