//! Énergie : combustible et générateurs, zones électriques (`rebuild_power`), tick du réseau
//! (`power_tick`), consommation d'un bâtiment (`use_power`), production d'un générateur (géothermie comprise).

use super::*;

// ---------- Réseau électrique ----------

/// Énergie que donne cet objet au générateur `kind` (0 : il ne le brûle pas). Le réacteur à cristal brûle
/// des cellules d'énergie, les autres de l'hydrocarbure ou du carburant.
pub fn fuel_energy(kind: u16, item: u8) -> i32 {
    if bdef(kind).class != BClass::Power || crate::buildings::fuelless(kind) {
        return 0;
    }
    match (kind == B_CRYSTAL_REACTOR, item) {
        (true, ENERGY_CELL) => FUEL_CELL,
        (false, HYDROCARBON) => FUEL_HYDROCARBON,
        (false, FUEL) => FUEL_REFINED,
        _ => 0,
    }
}

/// Énergie que donne cet objet au générateur `bb` : celle de son type, rien pour un générateur nomade à turbine à
/// vapeur sur un geyser ou à échangeur sur la lave (il ne prend pas de combustible).
#[inline]
pub fn fuel_for(bb: &Building, item: u8) -> i32 {
    if crate::ameliorations::fuelfree(bb) {
        0
    } else {
        fuel_energy(bb.kind, item)
    }
}

/// Combustibles dans l'ordre où un générateur les prend (dépôt collé, drone, relais, chariot) : le plus riche
/// d'abord. Le carburant raffiné passe avant l'hydrocarbure brut, que la raffinerie peut encore valoriser.
pub const FUEL_ORDER: [u8; 3] = [ENERGY_CELL, FUEL, HYDROCARBON];

/// Objet combustible (hydrocarbure, carburant, cellule d'énergie) : le tapis ou le bras qui le
/// transporte est alimenté par lui et ne s'arrête pas, même hors zone électrique.
#[inline]
pub fn is_fuel(item: u8) -> bool {
    matches!(item, HYDROCARBON | FUEL | ENERGY_CELL)
}

/// Le générateur reçoit du combustible : son alerte est levée quand il est de nouveau bien rempli
/// (et ne sera pas redonnée tant qu'il ne retombe pas à sec).
pub(super) fn refueled(bb: &mut Building) {
    if bb.fuel_alert == 2 {
        bb.fuel_alert = 1;
    }
    if bb.fuel >= tank_of(bb) / 2 {
        bb.fuel_alert = 0;
    }
}

/// Réservoir d'un générateur (kW × ticks), spécialité d'un générateur nomade comprise ; la centrale d'appoint a
/// `PEAKER_TANK` fois celui d'un générateur.
pub fn tank_of(bb: &Building) -> i32 {
    fuel_tank(bb.kind) * crate::ameliorations::tank_mult(bb) * if peaker(bb) { PEAKER_TANK } else { 1 }
}

// ---------- Centrale d'appoint ----------
//
// La centrale d'appoint (ancienne centrale à hydrocarbure, `B_HYDRO`) ne partage pas la charge de sa zone avec les
// autres sources : elle ne fournit que ce qu'elles ne couvrent pas (creux de la géothermie, pointes de demande,
// générateurs à sec) et ne brûle rien tant que la zone est couverte. Son grand réservoir en fait la réserve de la
// zone. Elle donne son combustible aux générateurs collés (machines jumelles) mais n'en reçoit pas d'eux.

/// Réservoir de la centrale d'appoint, en réservoirs de générateur (20 unités chacun) : 200 hydrocarbures, deux
/// minutes à pleine puissance.
pub const PEAKER_TANK: i32 = 10;

/// Centrale d'appoint : elle ne produit que ce qui manque à sa zone (`power_tick`).
#[inline]
pub fn peaker(bb: &Building) -> bool {
    bb.kind == B_HYDRO
}

/// Réservoir d'un type de générateur (kW × ticks).
pub fn fuel_tank(kind: u16) -> i32 {
    FUEL_TANK_UNITS * if kind == B_CRYSTAL_REACTOR { FUEL_CELL / 4 } else { FUEL_HYDROCARBON }
}

/// Le bâtiment a-t-il besoin d'électricité ? (un extracteur sur un gisement d'hydrocarbure ou sur un geyser n'en a pas)
#[inline]
pub fn needs_power(bb: &Building) -> bool {
    bb.def().power_use > 0 && !(bb.def().class == BClass::Extractor && matches!(bb.recipe, HYDROCARBON | GEYSER))
}

/// Générateur : un dépôt collé l'alimente depuis son stock (1 unité de combustible par
/// seconde au plus, quand le réservoir a la place), puis il partage son combustible avec les générateurs
/// collés (`share_fuel`) ; il dort le reste du temps.
pub(super) fn tick_generator(w: &mut World, b: usize) {
    // Transhumants : plus souvent avec Transferts rapides (`transfert::next_pass`)
    w.buildings[b].wake = crate::transfert::next_pass(w, w.buildings[b].owner, DEPOT_FEED_PERIOD);
    feed_generator_from_depot(w, b);
    let mut twins = [0usize; MAX_TWINS];
    let n = twins_into(w, b, &mut twins);
    if n > 0 {
        share_fuel(w, b, &twins[..n]);
    }
}

pub(super) fn feed_generator_from_depot(w: &mut World, b: usize) {
    let depots = touching_depots(w, b);
    if depots.is_empty() {
        return;
    }
    for it in FUEL_ORDER {
        let e = fuel_for(&w.buildings[b], it);
        if e <= 0 || w.buildings[b].fuel + e > tank_of(&w.buildings[b]) {
            continue;
        }
        // le premier dépôt collé (plus petit indice ; Transhumants : la soute du réseau la plus proche) qui en a
        // priorités (priorite.rs) : un dépôt qui n'a plus de quoi servir tous ses générateurs garde ses dernières
        // unités pour les plus prioritaires (`depot_keeps`)
        if let Some(&d) = depots.iter().find(|&&d| crate::drones::has(&w.buildings[d].stash, it) > depot_keeps(w, d, b, it)) {
            crate::drones::take(&mut w.buildings[d].stash, it, 1);
            if w.buildings[b].fuel <= 0 {
                w.power_dirty = true;
            }
            w.buildings[b].fuel += e;
            refueled(&mut w.buildings[b]);
            break;
        }
    }
}

/// Unités de combustible `it` que le dépôt `d` garde pour les générateurs plus prioritaires que `b` qui le touchent
/// (Transhumants : de son réseau de transfert) et en veulent (place dans leur réservoir). 0 sans priorité : rien ne
/// change. Le calcul (pourtour du dépôt) n'est fait que si le dépôt en a peu, au plus autant que de voisins possibles.
fn depot_keeps(w: &World, d: usize, b: usize, it: u8) -> u16 {
    let me = crate::priorite::rank(&w.buildings[b]);
    if me == 0 {
        return 0;
    }
    let has = crate::drones::has(&w.buildings[d].stash, it) as usize;
    let db = &w.buildings[d];
    let (dw, dh) = db.size();
    let net = crate::transfert::members(w, d);
    if has > 2 * (dw + dh) as usize + net.len() {
        return 0;
    }
    let wants = |g: usize| {
        let gb = &w.buildings[g];
        g != b && gb.alive && gb.complete() && gb.owner == db.owner && gb.def().class == BClass::Power && crate::priorite::rank(gb) < me && {
            let e = fuel_for(gb, it);
            e > 0 && gb.fuel + e <= tank_of(gb)
        }
    };
    let mut seen: Vec<usize> = Vec::new();
    for ty in db.y - 1..=db.y + dh {
        for tx in db.x - 1..=db.x + dw {
            if !on_face(db.x, db.y, dw, dh, tx, ty) || !w.map.inside(tx, ty) {
                continue;
            }
            let o = w.map.occ[w.map.idx(tx, ty)];
            if o != 0 && wants((o - 1) as usize) && !seen.contains(&((o - 1) as usize)) {
                seen.push((o - 1) as usize);
            }
        }
    }
    if net.len() > 1 {
        for &g in net {
            if wants(g as usize) && !seen.contains(&(g as usize)) {
                seen.push(g as usize);
            }
        }
    }
    seen.len() as u16
}

/// Réserve du générateur nomade des Transhumants à sec, et groupe de base de l'Arche au repos (kW) : ce peu sans
/// combustible, de quoi relancer la foreuse d'hydrocarbure qui ravitaille les générateurs. Sans elle, un campement dont les générateurs étaient à
/// sec ne pouvait plus repartir : la foreuse attendait le courant, les générateurs l'hydrocarbure.
pub const DRY_RESERVE: i32 = 100;

/// Générateur à combustible vide qui ne produit plus rien et ne forme plus de zone (le générateur nomade garde sa
/// réserve, `DRY_RESERVE`).
#[inline]
pub fn dead_dry(bb: &Building) -> bool {
    bb.def().class == BClass::Power && bb.fuel <= 0 && !no_fuel(bb) && bb.kind != B_T_GENERATOR
}

/// Production possible d'un générateur en ce moment (kW) : nominale s'il a du combustible (ou n'en brûle pas),
/// réserve pour un générateur nomade à sec, rien sinon.
pub fn gen_now(w: &World, bb: &Building) -> i32 {
    if bb.fuel > 0 || no_fuel(bb) {
        gen_prod(w, bb)
    } else if bb.kind == B_T_GENERATOR && bb.upgrade == 0 {
        DRY_RESERVE
    } else {
        0
    }
}

/// Puissance que le générateur `b` fournit en ce moment (kW) : sa part de la charge de sa zone (centrale d'appoint :
/// sa part de ce que les autres sources ne couvrent pas, voir `power_tick`).
pub fn gen_output(w: &World, b: usize) -> i32 {
    let bb = &w.buildings[b];
    let Some(n) = w.nets.get(bb.net as usize) else { return 0 };
    if bb.net == 0 || n.prod <= 0 {
        return 0;
    }
    let (base, peak) = split_cap(w, &n.gens);
    let now = gen_now(w, bb) as i64;
    let demand = n.demand as i64;
    if peaker(bb) {
        let used = (demand - base).clamp(0, peak);
        if peak > 0 { (now * used / peak) as i32 } else { 0 }
    } else {
        let used = demand.min(base);
        if base > 0 { (now * used / base) as i32 } else { 0 }
    }
}

/// Production possible des générateurs `gens` en ce moment (kW) : celle des sources de base, celle des centrales
/// d'appoint.
fn split_cap(w: &World, gens: &[u32]) -> (i64, i64) {
    let (mut base, mut peak) = (0i64, 0i64);
    for &g in gens {
        let bb = &w.buildings[g as usize];
        if bb.alive {
            if peaker(bb) {
                peak += gen_now(w, bb) as i64;
            } else {
                base += gen_now(w, bb) as i64;
            }
        }
    }
    (base, peak)
}

/// Rayon de la zone électrique d'un bâtiment (cases autour de son emprise ; 0 : pas un poteau). Le
/// générateur principal amélioré a une zone plus grande (MAIN_GENERATOR_LEVELS).
pub fn supply_of(bb: &Building) -> i32 {
    if bb.kind == B_MAIN_GENERATOR {
        MAIN_GENERATOR_LEVELS[(bb.level as usize).min(MAIN_GENERATOR_LEVELS.len() - 1)].supply
    } else if crate::ameliorations::fit(bb) == crate::ameliorations::M_GEN_LEAN {
        bb.def().supply + 3
    } else {
        bb.def().supply
    }
}

/// Portée de liaison entre zones (cases, de centre à centre ; la plus petite des deux compte).
pub fn connect_of(bb: &Building) -> i32 {
    if bb.kind == B_MAIN_GENERATOR {
        MAIN_GENERATOR_LEVELS[(bb.level as usize).min(MAIN_GENERATOR_LEVELS.len() - 1)].connect
    } else {
        bb.def().connect
    }
}

/// Zone d'alimentation d'un poteau, en cases : [x0, x1[ × [y0, y1[ (emprise élargie de `supply_of`).
pub fn zone_rect(bb: &Building) -> (i32, i32, i32, i32) {
    let (w, h) = bb.size();
    let s = supply_of(bb);
    (bb.x - s, bb.y - s, bb.x + w + s, bb.y + h + s)
}

/// Plus grand rayon de zone possible, niveaux compris (rayon de recherche des poteaux).
pub fn max_supply() -> i32 {
    let lv = MAIN_GENERATOR_LEVELS.iter().map(|l| l.supply).max().unwrap_or(0);
    BUILDINGS.iter().map(|d| d.supply).max().unwrap_or(0).max(lv)
}

pub fn rebuild_power(w: &mut World) {
    w.power_dirty = false;
    // gaz de ce tick (puissance des centrales géothermiques, comptée ci-dessous) : le même sur tous les clients, même
    // juste après un chargement (les réseaux de gaz ne sont pas sauvegardés)
    crate::gaz::tick(w);
    // Souche : réserves des réseaux de racines, partagées entre les nouveaux réseaux (voir souche.rs)
    let pools = crate::souche::old_pools(w);
    let np = w.players.len();
    w.nets.clear();
    w.nets.push(Net::default());
    let mut pole_net: Vec<u16> = vec![0; w.buildings.len()];
    let max_supply = max_supply();
    for owner in 0..np as u8 {
        let souche = w.players[owner as usize].race == RACE_SOUCHE;
        let poles: Vec<usize> = (0..w.buildings.len())
            .filter(|&i| {
                let b = &w.buildings[i];
                // un générateur sans combustible ne forme plus de zone et ne relie plus ses voisins (sauf le nomade) ;
                // Souche : une racine ou un rhizome en croissance relie déjà son câble (sans terreau, voir plus bas)
                b.alive && b.owner == owner && b.def().supply > 0 && !dead_dry(b) && (b.complete() || (souche && crate::souche::is_far_priced(b.kind)))
            })
            .collect();
        // union-find
        let mut parent: Vec<usize> = (0..poles.len()).collect();
        fn find(p: &mut [usize], i: usize) -> usize {
            let mut r = i;
            while p[r] != r {
                r = p[r];
            }
            let mut c = i;
            while p[c] != r {
                let n = p[c];
                p[c] = r;
                c = n;
            }
            r
        }
        // Souche : deux poteaux (racines, graines-mères) sont reliés quand ils se touchent par un côté,
        // comme les cases d'un tapis ; recherche locale par la grille (un réseau compte des milliers de racines).
        // Une racine en croissance compte comme maillon : sans cela, des racines finies avant leurs voisines formaient
        // un petit réseau isolé, sans sève, que les chantiers voisins rejoignaient et où ils attendaient pour toujours.
        if souche {
            let mut pole_idx: Vec<u32> = vec![0; w.buildings.len()];
            for (i, &pb) in poles.iter().enumerate() {
                pole_idx[pb] = i as u32 + 1;
            }
            for i in 0..poles.len() {
                let a = &w.buildings[poles[i]];
                let (cx, cy) = a.center();
                let (aw, ah) = a.size();
                let mut near: Vec<usize> = Vec::new();
                w.grid.query_buildings(cx, cy, (aw.max(ah) + 3) * TILE, |p| {
                    let j = pole_idx[p] as usize;
                    if j > i + 1 && crate::souche::linked(&w.buildings[poles[i]], &w.buildings[p]) {
                        near.push(j - 1);
                    }
                });
                for j in near {
                    let (ra, rb) = (find(&mut parent, i), find(&mut parent, j));
                    if ra != rb {
                        let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
                        parent[hi] = lo;
                    }
                }
            }
        }
        // deux poteaux sont reliés quand leurs zones ont au moins une case commune, ou quand leurs centres sont
        // à portée de liaison (la plus petite des deux). Sans le premier test, un relais posé dans le coin
        // d'une grande zone (générateur principal : 18 ou 27 cases, liaison du relais : 22) restait à part :
        // il y prenait le réseau du générateur, mais ce qu'il couvrait au-delà formait un réseau sans production.
        // (centre, portée de liaison et zone de chaque poteau, calculés une fois)
        let geo: Vec<((i32, i32), i32, (i32, i32, i32, i32))> = if souche {
            Vec::new()
        } else {
            poles.iter().map(|&p| (w.buildings[p].center(), connect_of(&w.buildings[p]), zone_rect(&w.buildings[p]))).collect()
        };
        for (i, &((ax, ay), ca, za)) in geo.iter().enumerate() {
            for (j, &((bx, by), cb, zb)) in geo.iter().enumerate().skip(i + 1) {
                let r = ca.min(cb) * TILE;
                let overlap = za.0 < zb.2 && zb.0 < za.2 && za.1 < zb.3 && zb.1 < za.3;
                if overlap || crate::fixed::dist2(ax, ay, bx, by) <= (r as i64) * (r as i64) {
                    let (ra, rb) = (find(&mut parent, i), find(&mut parent, j));
                    if ra != rb {
                        let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
                        parent[hi] = lo;
                    }
                }
            }
        }
        // câble des voies ferrées : les zones qui couvrent des gares reliées par une même voie (voie.rs)
        if !souche {
            for (i, j) in super::voie::rail_links(w, owner, &poles) {
                let (ra, rb) = (find(&mut parent, i), find(&mut parent, j));
                if ra != rb {
                    let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
                    parent[hi] = lo;
                }
            }
        }
        // réseau partout (tests, démos) : un réseau illimité pour ce qui n'est dans aucune zone
        let fallback = if w.infinite_grid {
            w.nets.push(Net { sat: 1024, owner, unlimited: true, ..Net::default() });
            (w.nets.len() - 1) as u16
        } else {
            0
        };
        let mut root_net: Vec<u16> = vec![0; poles.len()];
        for i in 0..poles.len() {
            let r = find(&mut parent, i);
            if root_net[r] == 0 {
                w.nets.push(Net { sat: 1024, owner, ..Net::default() });
                root_net[r] = (w.nets.len() - 1) as u16;
            }
            root_net[i] = root_net[r];
        }
        // chaque bâtiment électrique rejoint le réseau du premier poteau (indice le plus bas) dont la zone
        // d'alimentation touche son emprise ; recherche locale par la grille des bâtiments
        for (i, &pb) in poles.iter().enumerate() {
            pole_net[pb] = root_net[i];
        }
        for bi in 0..w.buildings.len() {
            let b = &w.buildings[bi];
            if !b.alive || b.owner != owner {
                continue;
            }
            let def = b.def();
            // les organes de la Souche rejoignent le réseau de leur terreau, même sans électricité
            if def.power_use == 0 && def.power_prod == 0 && def.supply == 0 && def.race != RACE_SOUCHE {
                w.buildings[bi].net = 0;
                continue;
            }
            let (bw, bh) = b.size();
            let (bx, by) = (b.x, b.y);
            let (cx, cy) = b.center();
            let r = (max_supply + bw.max(bh) + 1) * TILE;
            let mut best = usize::MAX;
            w.grid.query_buildings(cx, cy, r, |p| {
                // une racine en croissance n'a pas encore de terreau
                if p >= best || pole_net[p] == 0 || !w.buildings[p].complete() {
                    return;
                }
                let pb = &w.buildings[p];
                let (pw, ph) = pb.size();
                let sp = supply_of(pb);
                if bx < pb.x + pw + sp && bx + bw > pb.x - sp && by < pb.y + ph + sp && by + bh > pb.y - sp {
                    best = p;
                }
            });
            // une racine de la Souche garde son propre réseau (reliée par contact, pas par le terreau qui la couvre)
            let net = if souche && pole_net[bi] != 0 {
                pole_net[bi]
            } else if best != usize::MAX {
                pole_net[best]
            } else if let Some(p) = (souche && def.race == RACE_SOUCHE).then(|| crate::soil::pole_for(w, owner, bx, by, bw, bh, |p| pole_net[p] != 0 && w.buildings[p].complete())).flatten() {
                // organe sur l'herbe mangée : le réseau du poteau le plus proche
                pole_net[p]
            } else {
                fallback
            };
            if b.complete() && def.power_prod > 0 && net != 0 && net != fallback {
                // les générateurs de la zone : leur production dépend de leur combustible (power_tick)
                let cap = gen_prod(w, b);
                let n = &mut w.nets[net as usize];
                n.gens.push(bi as u32);
                n.cap += cap;
            }
            w.buildings[bi].net = net;
            // (un organe ou une racine de la Souche poussés produisent à période fixe et gardent leur réveil :
            // réveillés à chaque réseau refait, ils comptaient une période de plus, et la Souche produisait d'autant
            // plus qu'elle posait de racines ; les organes en croissance restent réveillés, voir docs/spec/races.md)
            let periodic = def.race == RACE_SOUCHE && w.buildings[bi].complete() && matches!(def.class, BClass::Organ | BClass::Pylon | BClass::Wall);
            if net != 0 && !periodic {
                w.buildings[bi].wake = 0;
                // les tapis consomment en permanence (ils n'ont pas de tick propre)
                if def.class == BClass::Belt && w.buildings[bi].complete() {
                    w.nets[net as usize].belt_demand += def.power_use;
                }
            }
        }
        for &pb in &poles {
            pole_net[pb] = 0;
        }
    }
    if let Some(old) = pools {
        crate::souche::split_pools(w, old);
    }
}

/// Un tick du réseau : seuls les générateurs qui ont du combustible produisent (le nomade à sec, sa réserve) ; ils
/// brûlent leur part de la charge (au prorata de leur puissance), donc d'autant plus vite que la zone consomme.
pub fn power_tick(w: &mut World) {
    // gaz des geysers : la part de chaque centrale géothermique à ce tick (gaz.rs)
    crate::gaz::tick(w);
    for p in w.players.iter_mut() {
        p.power_prod = 0;
        p.power_use = 0;
    }
    // sangsues de la Souche fixées sur un bâtiment de la zone : elle perd une part de sa puissance (sangsue.rs)
    let leeched = crate::sangsue::drained_nets(w);
    for ni in 1..w.nets.len() {
        let belts = w.nets[ni].belt_demand;
        w.nets[ni].demand_next += belts;
        if w.nets[ni].unlimited {
            let n = &mut w.nets[ni];
            n.demand = n.demand_next;
            n.demand_next = 0;
            n.prod = n.demand;
            n.sat = 1024;
            (n.dem_hi, n.dem_lo, n.dnext_hi, n.dnext_lo) = (0, 0, 0, 0);
            continue;
        }
        let gens = std::mem::take(&mut w.nets[ni].gens);
        // sources de base (elles se partagent la charge au prorata de leur puissance) et centrales d'appoint (elles
        // ne fournissent que ce que les sources de base ne couvrent pas)
        let (mut base, mut peak) = split_cap(w, &gens);
        if let Some(&n) = leeched.get(ni).filter(|&&n| n > 0) {
            let kept = crate::sangsue::kept_pct(n);
            base = base * kept / 100;
            peak = peak * kept / 100;
        }
        let cap = base + peak;
        let demand = w.nets[ni].demand_next as i64;
        if cap > 0 && demand > 0 {
            let used = demand.min(base);
            let used_peak = (demand - base).clamp(0, peak);
            for &g in &gens {
                let bb = &mut w.buildings[g as usize];
                // la géothermie (et la turbine à vapeur sur un geyser) ne brûle rien
                if bb.alive && bb.fuel > 0 && !no_fuel(bb) {
                    let (part, of) = if peaker(bb) { (used_peak, peak) } else { (used, base) };
                    // centrale d'appoint au repos (la zone est couverte sans elle) : elle ne brûle rien
                    if part <= 0 || of <= 0 {
                        continue;
                    }
                    // turbine sobre des Transhumants : moitié moins
                    let lean = crate::ameliorations::fit(bb) == crate::ameliorations::M_GEN_LEAN;
                    let burn = (power_prod_of(bb) as i64 * part / of / if lean { 2 } else { 1 }).max(1) as i32;
                    bb.fuel = (bb.fuel - burn).max(0);
                    let (owner, kind) = (bb.owner as i32, bb.kind as i32);
                    let (cx, cy) = bb.center();
                    if bb.fuel == 0 {
                        // à sec : sa zone disparaît
                        w.power_dirty = true;
                        if bb.fuel_alert < 2 {
                            bb.fuel_alert = 2;
                            w.ev(EV_FUEL_DRY, owner, cx, cy, kind);
                        }
                    }
                }
            }
        }
        let n = &mut w.nets[ni];
        n.gens = gens;
        n.prod = cap as i32;
        n.demand = demand as i32;
        n.demand_next = 0;
        n.sat = if demand <= 0 { 1024 } else { ((cap * 1024 / demand) as i32).min(1024) };
        // priorités (priorite.rs) : la puissance va d'abord aux bâtiments de priorité haute, puis aux normaux (tapis
        // compris), puis aux bas ; sans demande haute ni basse, `class_sat` rend `sat`, comme avant
        let (dh, dl) = (n.dnext_hi as i64, n.dnext_lo as i64);
        (n.dem_hi, n.dem_lo, n.dnext_hi, n.dnext_lo) = (dh as i32, dl as i32, 0, 0);
        if dh > 0 || dl > 0 {
            let part = |avail: i64, d: i64| if d <= 0 { 1024 } else { ((avail.max(0) * 1024 / d) as i32).min(1024) };
            let dm = (demand - dh - dl).max(0);
            n.sat_hi = part(cap, dh);
            let left = (cap - dh).max(0);
            n.sat_mid = part(left, dm);
            n.sat_lo = part(left - dm, dl);
        }
        let (prod, dem, owner) = (n.prod, n.demand, n.owner as usize);
        if let Some(p) = w.players.get_mut(owner) {
            p.power_prod += prod;
            p.power_use += dem;
        }
    }
}

/// Consomme l'énergie du bâtiment pour ce tick et renvoie la satisfaction (0..1024).
#[inline]
pub fn use_power(w: &mut World, b: usize, amount: i32) -> i32 {
    let n = w.buildings[b].net as usize;
    if n == 0 || n >= w.nets.len() {
        return 0;
    }
    let prio = w.buildings[b].prio;
    let net = &mut w.nets[n];
    net.demand_next += amount;
    // priorités (priorite.rs) : la demande haute ou basse est comptée à part, chacun reçoit la satisfaction de sa classe
    match prio {
        crate::priorite::PRIO_NORMAL => {}
        crate::priorite::PRIO_HIGH => net.dnext_hi += amount,
        _ => net.dnext_lo += amount,
    }
    crate::priorite::class_sat(net, prio)
}

// ---------- Appoint au combustible reçu ----------
//
// Une machine ou une usine qui reçoit du combustible (hydrocarbure, carburant, cellule d'énergie) pour sa recette
// ou sa file brûle ce qui dépasse son prochain lot quand le réseau ne lui donne pas toute sa puissance, hors zone
// comprise. Le réseau d'abord : le combustible brûlé est perdu pour la production.

/// Énergie (kW × ticks) que donne un combustible brûlé en appoint par le bâtiment qui le reçoit : le rendement
/// d'un générateur (`FUEL_HYDROCARBON`, `FUEL_REFINED`, `FUEL_CELL` du réacteur à cristal).
#[inline]
pub fn backup_energy(item: u8) -> i32 {
    match item {
        HYDROCARBON => FUEL_HYDROCARBON,
        FUEL => FUEL_REFINED,
        ENERGY_CELL => FUEL_CELL,
        _ => 0,
    }
}

/// Combustible et quantité que le bâtiment `bb` reçoit, et ce qu'il en garde pour son prochain lot : fabricant
/// (case de sa recette, `input_need`) ou usine d'unités (`factory_lot`).
fn fuel_held(bb: &Building, it: u8) -> Option<(u16, u16)> {
    match bb.def().class {
        BClass::Crafter if bb.recipe != RECIPE_NONE => {
            let r = &RECIPES[bb.recipe as usize];
            let j = r.inputs.iter().position(|x| x.0 == it)?;
            Some((bb.inv[j], input_need(bb.kind, r.inputs[j])))
        }
        BClass::Factory => {
            let lot = factory_lot(bb, it);
            (lot > 0).then(|| (factory_has(bb, it), lot))
        }
        _ => None,
    }
}

/// Combustible en surplus dans le bâtiment `bb` : il en a plus qu'il ne lui en faut pour son prochain lot. Le
/// plus riche d'abord, comme un générateur (`FUEL_ORDER`).
pub fn fuel_surplus(bb: &Building) -> Option<u8> {
    FUEL_ORDER.into_iter().find(|&it| fuel_held(bb, it).is_some_and(|(has, keep)| has > keep))
}

/// Le bâtiment `bb` reçoit un combustible pour sa recette ou sa file : il peut s'en servir en appoint.
pub fn fuel_backed(bb: &Building) -> bool {
    FUEL_ORDER.into_iter().any(|it| fuel_held(bb, it).is_some())
}

/// Consomme l'énergie du bâtiment pour ce tick (`use_power`) et, pour ce que le réseau ne donne pas, brûle le
/// combustible en surplus qu'il a reçu (`fuel_surplus`, une unité à la fois, l'énergie gardée dans `fuel`) ;
/// renvoie la satisfaction (0..1024).
pub fn use_power_fueled(w: &mut World, b: usize, need: i32) -> i32 {
    let s = use_power(w, b, need);
    if s >= 1024 || need <= 0 {
        return s;
    }
    let missing = ((need as i64 * (1024 - s) as i64 + 1023) / 1024) as i32;
    let bb = &mut w.buildings[b];
    while bb.fuel < missing {
        let Some(it) = fuel_surplus(bb) else { break };
        if bb.def().class == BClass::Factory {
            bb.stash[it as usize] -= 1;
        } else {
            let j = RECIPES[bb.recipe as usize].inputs.iter().position(|x| x.0 == it).unwrap_or(0);
            bb.inv[j] -= 1;
        }
        bb.fuel += backup_energy(it);
    }
    if bb.fuel >= missing {
        bb.fuel -= missing;
        1024
    } else {
        let extra = (bb.fuel as i64 * 1024 / need as i64) as i32;
        bb.fuel = 0;
        (s + extra).min(1024)
    }
}

/// Fiche : 0 le bâtiment ne reçoit pas de combustible, 1 il peut s'en servir en appoint, 2 il s'en sert en ce
/// moment (réseau absent ou insuffisant, production en cours, combustible en réserve ou en surplus).
pub fn fuel_power_state(w: &World, b: usize) -> u8 {
    let bb = &w.buildings[b];
    if bb.def().class == BClass::Power || power_need(bb) <= 0 || !fuel_backed(bb) {
        return 0;
    }
    let sat = if bb.net == 0 { 0 } else { w.nets.get(bb.net as usize).map_or(0, |n| crate::priorite::class_sat(n, bb.prio)) };
    if bb.working && sat < 1024 && (bb.fuel > 0 || fuel_surplus(bb).is_some()) {
        2
    } else {
        1
    }
}

/// Production d'un générateur en ce moment (kW) : sa puissance nominale ; pour une centrale géothermique, sa part du
/// gaz de son réseau (gaz.rs, cadence comprise) ; pour un générateur nomade à turbine à vapeur sur un geyser, celle du
/// geyser.
pub fn gen_prod(w: &World, bb: &Building) -> i32 {
    if bb.kind == B_GEOTHERMAL {
        return crate::gaz::plant_output(w, bb);
    }
    let p = if crate::ameliorations::steam(bb) {
        geyser_wave(w, bb, power_prod_of(bb) as i64 * purity_of(bb) as i64 / 100)
    } else if crate::ameliorations::lava_heat(bb) {
        // échangeur de lave : constant
        power_prod_of(bb) * crate::ameliorations::LAVA_HEAT_PCT / 100
    } else {
        power_prod_of(bb)
    };
    // cadence : un générateur surcadencé produit (et brûle) d'autant plus
    (p as i64 * clock_of(bb) as i64 / 100) as i32
}

/// Générateur sans combustible : centrale géothermique, socle à EPPZ, Arche déployée.
#[inline]
pub fn fuelless(kind: u16) -> bool {
    matches!(kind, B_GEOTHERMAL | B_EPPZ_SOCKET | B_ARK_DOCK)
}

/// Ce générateur ne brûle rien : son type (`fuelless`), ou un générateur nomade à turbine à vapeur sur un geyser ou à
/// échangeur sur la lave.
#[inline]
pub fn no_fuel(bb: &Building) -> bool {
    fuelless(bb.kind) || crate::ameliorations::fuelfree(bb)
}

/// Période (ticks) de l'ondulation d'un geyser : une minute.
pub const GEO_PERIOD: u32 = 1200;

/// Puissance `base` d'un bâtiment sur un geyser à cet instant : de 50 % à 150 % en triangle sur `GEO_PERIOD`, avec le
/// décalage propre à la position du bâtiment (gaz d'un extracteur ou d'une centrale géothermique posés sur un geyser,
/// voir gaz.rs ; générateur nomade à turbine à vapeur).
pub fn geyser_wave(w: &World, bb: &Building, base: i64) -> i32 {
    let t = (w.tick + crate::rng::hash3(bb.x, bb.y, 0x6e0) % GEO_PERIOD) % GEO_PERIOD;
    let half = GEO_PERIOD / 2;
    let tri = if t < half { t } else { GEO_PERIOD - t } as i64;
    (base * (500 + tri * 1000 / half as i64) / 1000) as i32
}

/// Production électrique d'un bâtiment terminé (kW) : niveau d'un générateur amélioré, rien pendant une
/// amélioration, sauf pour le générateur principal qui reste en service pendant son chantier.
pub fn power_prod_of(bb: &Building) -> i32 {
    if bb.upgrade > 0 && bb.kind != B_MAIN_GENERATOR {
        0
    } else if bb.kind == B_GENERATOR {
        GENERATOR_LEVELS[(bb.level as usize).min(GENERATOR_LEVELS.len() - 1)].prod
    } else if bb.kind == B_ARK_DOCK && bb.level & crate::ancrage::LV_DYNAMO == 0 {
        // Arche déployée, sans l'amélioration Groupe électrogène
        crate::ancrage::ARK_GEN_BASE
    } else if crate::ameliorations::fit(bb) == crate::ameliorations::M_GEN_BIG {
        1000
    } else {
        bb.def().power_prod
    }
}
