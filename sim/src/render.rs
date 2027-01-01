//! Tampon de rendu (ce qui est visible), données pour les bots et pour l'interface.

use crate::belts::DIRS;
use crate::data::*;
use crate::fixed::TILE;
use crate::world::*;

/// En-tête de l'image ; mot 20 : drapeaux de la partie (bit 0 : invasions de tripodes coupées, `Invasion::off`).
pub const HEADER: usize = 21;
/// ... + plafond total des dépôts, fragments, EPPZ, race, recherches 64 à 127, réserves de la Souche, entretien en eau
/// (besoin, apport, secondes de manque), recherches 128 à 255 (quatre mots de 32 bits), Anciens (plafonds de masse et
/// d'énergie, débit, revenu du cœur ; quatre mots)
pub const PLAYER_WORDS: usize = 13 + 4 * NUM_ITEMS + 13 + 2 * (TECH_WORDS - 2) + 5;
pub const CARRIER_WORDS: usize = 5;
/// Transhumants : améliorations d'une unité ou d'un module.
pub const MOD_WORDS: usize = 3;
/// Mots d'un nuage de fumigènes : x, y (sous-unités), rayon (cases) | joueur << 8, ticks restants | durée << 16.
pub const SMOKE_WORDS: usize = 4;
/// Mots d'une unité parasitée par un ichneumon (Souche) : référence, ticks restants | joueur de l'ichneumon << 16.
pub const PARASITE_WORDS: usize = 2;
pub const UNIT_WORDS: usize = 9;
pub const BUILDING_WORDS: usize = 8;

/// Stocks par joueur : total de ses dépôts et des soutes de ses unités, plafond total de ses dépôts ; total
/// des entrepôts par équipe.
fn stock_totals(w: &World) -> (Vec<[i32; NUM_ITEMS]>, Vec<i32>, Vec<[i32; NUM_ITEMS]>) {
    let np = w.players.len();
    let mut stock = vec![[0i32; NUM_ITEMS]; np];
    let mut cap = vec![0i32; np];
    let mut team = vec![[0i32; NUM_ITEMS]; 8];
    for &b in &w.stores {
        let bb = &w.buildings[b as usize];
        if !bb.alive || !bb.complete() {
            continue;
        }
        let o = bb.owner as usize;
        let dst = if bb.def().class == BClass::Warehouse {
            match team.get_mut(w.team_of(bb.owner) as usize) {
                Some(t) => t,
                None => continue,
            }
        } else {
            if o >= np {
                continue;
            }
            cap[o] += crate::drones::store_cap(bb) as i32;
            &mut stock[o]
        };
        for (i, &n) in bb.stash.iter().enumerate().take(NUM_ITEMS) {
            dst[i] += n as i32;
        }
    }
    // la soute d'un commandant compte comme un dépôt
    for (p, c) in cap.iter_mut().enumerate() {
        for s in crate::drones::commander_stores(w, p as u8) {
            *c += crate::ameliorations::store_cap(w, s) as i32;
        }
    }
    for s in 0..w.units.alive.len() {
        let h = &w.units.cold[s].hold;
        if w.units.alive[s] && !h.is_empty() {
            let o = w.units.owner[s] as usize;
            for (i, &n) in h.iter().enumerate().take(NUM_ITEMS) {
                stock[o][i] += n as i32;
            }
        }
    }
    (stock, cap, team)
}

fn player_block(w: &World, out: &mut Vec<i32>) {
    let (stock, cap, team) = stock_totals(w);
    for (i, p) in w.players.iter().enumerate() {
        let prog = if p.research != 0 { p.tech_progress[p.research as usize] as i32 } else { 0 };
        out.extend_from_slice(&[
            p.alive as i32,
            p.team as i32,
            p.researched[0] as u32 as i32,
            (p.researched[0] >> 32) as u32 as i32,
            p.research as i32,
            prog,
            p.power_prod,
            p.power_use,
            p.unit_count as i32,
            p.commander as i32,
            p.kills as i32,
            p.losses as i32,
            p.is_bot as i32,
        ]);
        // stock : dépôts et soutes du joueur (il n'y a pas de réserve commune, voir drones.rs), et sa
        // bourse (monnaies de race : ADN, relevés)
        out.extend(stock[i].iter().zip(p.purse.iter()).map(|(&a, &b)| a + b));
        out.extend(p.produced.iter().map(|&x| x as i32));
        out.extend(p.consumed.iter().map(|&x| x as i32));
        // stock des entrepôts de l'équipe
        match team.get(p.team as usize) {
            Some(ts) => out.extend(ts.iter().copied()),
            None => out.extend(std::iter::repeat_n(0, NUM_ITEMS)),
        }
        out.push(cap[i]);
        out.push(p.shards as i32);
        out.push(p.eppz as i32);
        // races : race, recherches 64 à 127, réserves des réseaux de la Souche (sève, sels, plafond)
        out.push(p.race as i32);
        out.push(p.researched[1] as u32 as i32);
        out.push((p.researched[1] >> 32) as u32 as i32);
        // (eau des réseaux de la Souche après le plafond, pour garder les places des mots plus anciens)
        let (sv, sl, st, eau) = if p.race == crate::data::RACE_SOUCHE { crate::souche::totals(w, i as u8) } else { (0, 0, 0, 0) };
        out.extend_from_slice(&[sv, sl, st, eau]);
        // Souche : entretien en eau (besoin et apport en centièmes d'eau par minute, secondes de manque)
        out.extend_from_slice(&[p.thirst.need as i32, p.thirst.supply as i32, p.thirst.dry as i32]);
        // recherches 128 à 255 (mots 2 et suivants, par moitiés de 32 bits ; après les mots plus anciens)
        for &x in &p.researched.0[2..] {
            out.push(x as u32 as i32);
            out.push((x >> 32) as u32 as i32);
        }
        // Anciens : plafonds du compte de masse et d'énergie, débit de la Cité, revenu du cœur, énergie des relais la
        // seconde passée (millièmes d'E par seconde ; legataires/relai.rs) (0 pour les autres)
        if p.race == crate::data::RACE_LEGAT {
            let i = i as u8;
            out.extend_from_slice(&[
                crate::legataires::cap(w, i, crate::data::MASSE),
                crate::legataires::cap(w, i, crate::data::ENERGIE),
                crate::legataires::energie::debit(w, i),
                crate::legataires::core_e(w, i),
                crate::legataires::relai::spent_of(w, i) as i32,
            ]);
        } else {
            out.extend_from_slice(&[0; 5]);
        }
    }
}

fn unit_words(w: &World, s: usize, out: &mut Vec<i32>) {
    let c = &w.units.cold[s];
    let mut flags = c.flags as i32 & 7;
    if c.stun > 0 {
        flags |= 8;
    }
    // Arche : déployée (drapeau 16) ; elle se déploie, se replie (bits 29 et 30, ci-dessous)
    let ark = if w.units.kind[s] == crate::data::U_ARK { crate::ameliorations::ark_of(w, s).map(|a| w.arks[a].anchor) } else { None };
    if c.deployed || ark == Some(crate::ancrage::ST_ANCHORED) {
        flags |= 16;
    }
    if c.shield > 0 && c.shield_down == 0 {
        flags |= 32;
    }
    if c.orders.is_empty() {
        flags |= 64;
    }
    if !c.cargo.is_empty() {
        flags |= 128;
    }
    // bit 2 (UF_CHARGING) : aussi l'arme à lancée qui accélère (sulfateuse du colosse ; voir combat::spinning_up)
    if crate::combat::spinning_up(w, s) {
        flags |= UF_CHARGING as i32;
    }
    // bit 27 du mot : camouflé (commando) ; bit 28 : absent des radars ennemis (furtif, brouillé) ;
    // bits 29 et 30 : chenillard des Transhumants qui se déploie, qui se replie (animation des stabilisateurs) ;
    // droïde roulant qui se déplie, transport qui se pose pour débarquer, Porte-faix qui s'agenouille pour charger,
    // débarquer ou au bouton de sa fiche (bit 29) ;
    // Reine qui s'enracine, qui se déracine ; ver-gouffre qui plonge, qui remonte ; Arche qui se déploie, qui se replie ;
    // Cité des Anciens qui décolle (le sol tremble), qui se pose ; collecteur des Anciens posé sur son gisement
    // (bit 29 ; legataires/collecte.rs) ; navette de recherche des Anciens en exploration
    // automatique (bit 30 ; legataires/artefacts.rs) ;
    // bit 31 : chenillard attelé à une Arche (son timon est dessiné) ; Cité des Anciens qui plonge ou est immergée (elle
    // s'enfonce sous l'eau) ; autre unité des Anciens dans l'autre mode que son type (vaisseau qui rase le sol, unité au
    // sol qui vole ; legataires/modes.rs)
    let cite = if crate::legataires::is_cite(w.units.kind[s]) { crate::legataires::phase(w, s) } else { crate::legataires::PH_LANDED };
    let stealth = (crate::combat::cloaked(w, s) as i32) << 27
        | (crate::combat::radar_stealth(w, s) as i32) << 28
        | ((matches!(c.pack, crate::transhumants::PACK_DEPLOYING | crate::essaim::Q_ROOTING | crate::essaim::W_DIVING) || (is_roll_droid(w.units.kind[s]) && !c.deployed && c.timer > 0) || crate::units::kneeling(w, s) || ark == Some(crate::ancrage::ST_ANCHORING) || cite == crate::legataires::PH_LIFTING || crate::legataires::collecte::landed(w, s)) as i32) << 29
        | ((matches!(c.pack, crate::transhumants::PACK_FOLDING | crate::essaim::Q_UPROOTING | crate::essaim::W_RISING) || ark == Some(crate::ancrage::ST_LIFTING) || cite == crate::legataires::PH_LANDING || (w.units.kind[s] == U_L_NAVETTE && c.auto != 0)) as i32) << 30
        | ((crate::convoi::towed_by(w, s).is_some() || matches!(cite, crate::legataires::pouvoirs::PH_DIVING | crate::legataires::pouvoirs::PH_IMMERSED) || c.flip) as i32) << 31;
    let aux = match c.orders.first() {
        Some(o) => {
            let (tx, ty) = match *o {
                Order::Move { x, y, .. } | Order::Patrol { x, y, .. } | Order::AttackGround { x, y } | Order::Unload { x, y } | Order::Teleport { x, y } => (x, y),
                Order::Build { kind, x, y, dir, .. } => {
                    let (bw, bh) = crate::buildings::dims(kind, dir);
                    (x * TILE + bw * TILE / 2, y * TILE + bh * TILE / 2)
                }
                Order::Attack { target } | Order::Assist { target } | Order::Reclaim { target } | Order::Load { target } | Order::Enter { target } | Order::Collect { target } | Order::Pickup { target } | Order::Tame { target } | Order::Sacrifice { target } | Order::Haul { site: target, .. } | Order::Jump { beacon: target } | Order::Tow { ark: target } | Order::Study { target } => {
                    w.ref_pos(target).unwrap_or((w.units.x[s], w.units.y[s]))
                }
                Order::Face { .. } => (w.units.x[s], w.units.y[s]),
                Order::Gather => crate::chariots::gather_point(w, s).unwrap_or((w.units.x[s], w.units.y[s])),
                Order::Ferry { ax, ay, bx, by } => if crate::units::ferry_loaded(w, s) { (bx, by) } else { (ax, ay) },
                Order::Harvest { x, y } => (x * TILE + TILE / 2, y * TILE + TILE / 2),
                Order::DeployAt { x, y, .. } => (x, y),
                Order::LayMines { bx, by, .. } => (bx, by),
                Order::PlantBeacon { x, y } => (x * TILE + TILE / 2, y * TILE + TILE / 2),
                Order::PlaceRelay { x, y } | Order::PlaceGuard { x, y } => ((x + 1) * TILE, (y + 1) * TILE),
                Order::Found { x, y } => ((x + 2) * TILE, (y + 2) * TILE),
                Order::Fuse { x, y } => (x, y),
                Order::Deliver { item } => crate::drones::deliver_target(w, s, item).map_or((w.units.x[s], w.units.y[s]), |(_, st)| st.pos(w)),
            };
            ((tx / TILE) & 0xfff) | (((ty / TILE) & 0xfff) << 12) | ((o.code() as i32) << 24)
        }
        // mécano qui répare de lui-même : son rayon va à l'allié qu'il répare, comme pour un ordre d'assistance
        None if w.units.kind[s] == U_MECANO && c.work != 0 && w.wreck(c.work).is_none() => match w.ref_pos(c.work) {
            Some((tx, ty)) => ((tx / TILE) & 0xfff) | (((ty / TILE) & 0xfff) << 12) | ((Order::Assist { target: 0 }.code() as i32) << 24),
            None => 0,
        },
        None => 0,
    };
    out.extend_from_slice(&[
        w.unit_id(s) as i32,
        w.units.kind[s] as i32 | (w.units.owner[s] as i32) << 8 | flags << 16 | (c.lvl as i32) << 24 | stealth,
        w.units.x[s],
        w.units.y[s],
        w.units.px[s],
        w.units.py[s],
        // œuf de la Souche : les ticks avant l'éclosion tiennent la place de l'angle de tourelle ; chrysalide : sa
        // maturation (‰, metamorphose::view) ; collecteur des Anciens : son débit (collecte::flow) ; chariot de convoi
        // des Transhumants : ce que montre sa benne (chariots::load_view) ; bâtiment de dalle des Anciens : sa dalle et
        // la tête de sa tourelle (batiments::view_word) ; croiseur des Anciens (sans tourelle) : la charge de son
        // bouclier (‰)
        w.units.facing[s] as i32
            | (if crate::ponte::is_egg(w.units.kind[s]) {
                crate::ponte::hatch_left(w, s) as i32
            } else if crate::metamorphose::is_chrysalis(w.units.kind[s]) {
                crate::metamorphose::view(w, s) as i32
            } else if w.units.kind[s] == U_T_CART {
                crate::chariots::load_view(w, s)
            } else if w.units.kind[s] == U_L_DALLE {
                // bâtiment de dalle des Anciens : sa dalle, et l'angle de la tête de sa tourelle
                crate::legataires::batiments::view_word(w, s)
            } else if w.units.kind[s] == crate::data::U_L_COLLECTOR {
                // collecteur des Anciens (sans tourelle) : son débit réel, en millièmes d'unité par tick
                crate::legataires::collecte::flow(w, s).min(0xffff) as i32
            } else if w.units.kind[s] == U_L_PRISME {
                let max = crate::ameliorations::unit_shield(w, s).1.max(1);
                (c.shield as i64 * 1000 / max as i64).clamp(0, 1000) as i32
            } else {
                c.turret as i32
            }) << 16,
        w.units.hp[s],
        aux,
    ]);
}

/// Avancement d'une amélioration en cours, en millièmes (1 à 1000 ; 0 : aucune).
fn upgrade_permille(bb: &Building) -> i32 {
    match (bb.upgrade, crate::buildings::upgrade_spec(bb)) {
        (0, _) | (_, None) => 0,
        (u, Some((_, _, total))) => (1 + (u as u64 - 1) * 999 / total.max(1) as u64) as i32,
    }
}

/// Mot 7 d'un bâtiment, bits 16-23 (objet qui manque + 1) : valeur réservée d'un extracteur dont le gisement de
/// minerai est vide (aucun objet n'a cet indice ; `MISSING_DEPLETED` dans packages/shared/src/render.ts).
pub const MISSING_DEPLETED: i32 = 0xff;

/// `broods` : portées en train de couver par couveuse (ponte::litter_counts).
fn building_words(w: &World, b: usize, broods: &[(u32, u32)], out: &mut Vec<i32>) {
    let bb = &w.buildings[b];
    let def = bb.def();
    let mut flags = 0;
    if bb.working {
        flags |= 1;
    }
    // satisfaction de la classe de priorité du bâtiment (priorite.rs ; sans priorité, celle de la zone)
    let net_ok = bb.net != 0 && w.nets.get(bb.net as usize).is_some_and(|n| crate::priorite::class_sat(n, bb.prio) >= 512);
    if crate::buildings::needs_power(bb) && !net_ok {
        flags |= 2;
    }
    if bb.stalled {
        flags |= 4;
    }
    if bb.enabled {
        flags |= 8;
    }
    if bb.stun > 0 {
        flags |= 16;
    }
    // diagnostics pour l'interface : 32 entrée manquante, 64 sortie bloquée, 128 énergie insuffisante ;
    // `missing` : l'objet qui manque + 1 (0 : aucun, ou pas d'objet précis ; MISSING_DEPLETED : gisement épuisé),
    // mot 7 bits 16-23 (calque des goulots, icône de diagnostic)
    let mut missing = 0i32;
    if bb.complete() {
        match def.class {
            BClass::Crafter if bb.recipe != RECIPE_NONE && !bb.working => {
                let rec = &RECIPES[bb.recipe as usize];
                let on = rec.output.1 as u16;
                let lack = rec.inputs.iter().enumerate().find(|&(j, &x)| bb.inv[j] < input_need(bb.kind, x));
                if bb.out + on > (on * 3).max(4) {
                    flags |= 64;
                } else if let Some((_, x)) = lack {
                    flags |= 32;
                    missing = x.0 as i32 + 1;
                }
            }
            BClass::Extractor if bb.out >= 5 => flags |= 64,
            // extracteur sur un geyser : son gaz ne va à aucune centrale géothermique (sortie bloquée ; gaz.rs)
            BClass::Extractor if crate::gaz::is_gas_well(bb) => {
                if crate::gaz::well_unused(w, b) {
                    flags |= 64;
                }
            }
            // gisement de minerai vide (gisements.rs) : entrée manquante, marquée « gisement épuisé » (croix rouge)
            BClass::Extractor if crate::gisements::rate_of(w, b) == 0 => {
                flags |= 32;
                missing = MISSING_DEPLETED;
            }
            BClass::Lab if !bb.working => {
                if let Some(t) = w.players.get(bb.owner as usize).map(|p| p.research).filter(|&t| t != 0) {
                    flags |= 32;
                    // Industriels : le premier lot de données qui manque
                    if def.race == RACE_INDUS {
                        let tier = (TECHS[t as usize].tier as usize).min(bb.inv.len());
                        missing = (0..tier).find(|&k| bb.inv[k] == 0).map_or(0, |k| (PACK1 as usize + k) as i32 + 1);
                    }
                }
            }
            // usine arrêtée avec une file : composant qui manque (entrée), ou limite d'unités ou d'Arches atteinte
            // (sortie bloquée) ; couveuse hors réseau : entrée manquante
            // (couveuse au complet : elle attend une éclosion, il ne lui manque rien ; ses portées sont montrées à part)
            BClass::Factory if !bb.working => {
                if let Some(&(k, _)) = bb.queue.first() {
                    let u = udef(k);
                    if u.litter > 0 {
                        if bb.net == 0 {
                            flags |= 32;
                        } else if k == U_SYLVAN && crate::sylve::count(w, bb.owner) >= crate::sylve::SYLVAN_MAX {
                            flags |= 64;
                        }
                    } else if let Some(c) = u.cost.iter().find(|c| crate::buildings::factory_has(bb, c.0) < c.1 * batch(k)) {
                        flags |= 32;
                        missing = c.0 as i32 + 1;
                    } else {
                        let p = bb.owner;
                        let full = w.players.get(p as usize).is_some_and(|pl| pl.unit_count + batch(k) as u32 > UNIT_CAP);
                        if full || (k == U_ARK && crate::transhumants::arks_of(w, p) >= crate::transhumants::ARKS_MAX) {
                            flags |= 64;
                        }
                    }
                }
            }
            // Souche : frondaison ou racine-puits épuisée (plus d'herbe autour)
            BClass::Organ if bb.stalled => flags |= 32,
            // Souche : ganglion relié qui ne trouve pas de sève dans son réseau
            BClass::Organ if bb.kind == B_GANGLION && !bb.working && bb.net != 0 => {
                flags |= 32;
                missing = SEVE as i32 + 1;
            }
            // centrale géothermique sans gaz : ni geyser sous elle, ni extracteur relié par des tuyaux (gaz.rs)
            BClass::Power if bb.kind == B_GEOTHERMAL => {
                if crate::gaz::plant_starved(w, b) {
                    flags |= 32;
                }
            }
            BClass::Power if bb.fuel <= 0 && !crate::buildings::no_fuel(bb) => flags |= 32,
            _ => {}
        }
        // Souche : organe producteur, matrice ou usine coupés du réseau de racines (ce qui tient lieu d'énergie)
        let souche_prod = matches!(bb.kind, B_LEAVES | B_TAPROOT | B_GANGLION | B_MAW | B_WELL) || matches!(def.class, BClass::Lab | BClass::Factory);
        if def.race == RACE_SOUCHE && bb.net == 0 && souche_prod {
            flags |= 2;
        }
        if crate::buildings::needs_power(bb) && net_ok && w.nets.get(bb.net as usize).is_some_and(|n| crate::priorite::class_sat(n, bb.prio) < 900) {
            flags |= 128;
        }
    }
    // en pause : ni marche ni diagnostic (le client montre le signe de pause, bit 8 éteint)
    if crate::buildings::paused(bb) {
        flags &= !(1 | 2 | 32 | 64 | 128);
        missing = 0;
    }
    let (aux1, aux2) = match def.class {
        BClass::Crafter => {
            let pr = if bb.recipe != RECIPE_NONE && bb.working {
                (bb.progress as u64 * 1000 / (craft_time(bb.kind, bb.recipe as usize) as u64 * crate::buildings::RECIPE_SCALE as u64).max(1)) as i32
            } else {
                0
            };
            // recette (bits 0-7), produits en attente (8-23), niveau d'une fonderie (24-25)
            (bb.recipe as i32 | (bb.out as i32 & 0xffff) << 8 | (bb.level as i32) << 24, pr)
        }
        BClass::Factory => {
            let front = bb.queue.first().map(|q| q.0 as i32 + 1).unwrap_or(0);
            let total: i32 = bb.queue.iter().map(|q| q.1 as i32).sum();
            // niveau (bits 24-25 : usine des Industriels, couveuse) ; couveuse : portées en train de couver (bits 26-29),
            // Couvée profonde (bit 30 : ponte::DEEP_BROOD portées de plus que son niveau)
            let brood = if crate::ponte::lays(bb.kind) {
                let n = broods.binary_search_by_key(&w.building_ref(b), |x| x.0).map_or(0, |k| broods[k].1);
                (bb.level as i32 & 3) << 24 | (n.min(15) as i32) << 26 | (crate::ponte::deep_brood(w, bb.owner) as i32) << 30
            } else {
                (bb.level as i32 & 3) << 24
            };
            // atelier des Transhumants : une réparation passe avant la file (voir mecano.rs)
            let fixing = if bb.working && bb.kind == B_T_WORKSHOP { crate::mecano::repairing(w, b) } else { None };
            let front = fixing.map_or(front, |(k, _)| k as i32 + 1);
            let pr = if let Some((_, pr)) = fixing {
                pr
            } else if let Some(&(k, _)) = bb.queue.first() {
                if bb.working {
                    (bb.progress as u64 * 1000 / ((factory_ticks(k) + crate::gabarits::ticks(bb.kit)) as u64 * crate::buildings::RECIPE_SCALE as u64).max(1)) as i32
                } else {
                    0
                }
            } else {
                0
            };
            // Sylve déracinée : ce qu'elle a laissé dépérit (bit 31), avancement du dépérissement (‰) au lieu de la file
            if crate::sylve::withering(bb) {
                let done = (crate::sylve::WITHER_TICKS - bb.charge.min(crate::sylve::WITHER_TICKS)) as u64 * 1000 / crate::sylve::WITHER_TICKS as u64;
                (brood | 1 << 31, done as i32)
            } else {
                (front | (total & 0xffff) << 8 | brood, pr)
            }
        }
        BClass::Turret => (bb.turret as i32, 0),
        // bras : main, phase, minuterie ; dans aux2, rotation (quarts de tour, bits 0-1) et réglage sur le surplus (bit 8)
        BClass::Inserter => (bb.hand as i32 | (bb.phase as i32) << 8 | (bb.timer as i32) << 16, crate::buildings::arm_turn(bb) as i32 | (bb.surplus as i32) << 8),
        BClass::Lab => (bb.tech as i32, (bb.progress / 1024) as i32),
        BClass::Silo | BClass::AntiMissile => (bb.ammo as i32, (bb.progress / 1024) as i32),
        // lanceur de missiles tactiques : stock et orientation ; défense antimissile tactique : orientation, recharge
        BClass::TacLauncher => (bb.ammo as i32 | (bb.turret as i32) << 8, (bb.progress / 1024) as i32),
        BClass::TacDefense => (bb.turret as i32, bb.cooldown as i32),
        BClass::Orbital => ((bb.charge as u64 * 1000 / (60 * 20 * 1024)) as i32, 0),
        BClass::Shield => (bb.shield, bb.shield_down as i32),
        BClass::Gate => (bb.link as i32, bb.charge as i32),
        // cocon de la Souche : maturation (‰)
        BClass::Organ if bb.kind == B_COCOON => ((bb.charge * 1000 / crate::souche::COCOON_TICKS) as i32, 0),
        // forage creusé, puits : débit d'un puits à cet endroit (‰ du plus fort, eau::view)
        BClass::Organ if matches!(bb.kind, B_BOREHOLE | B_WELL) && bb.complete() => (crate::eau::view(w, b), 0),
        // frondaison, racine-puits : avancement de la prochaine unité de sève ou de sels (‰)
        BClass::Organ if matches!(bb.kind, B_LEAVES | B_TAPROOT) => ((bb.progress as u64 * 1000 / crate::soil::YIELD_UNIT) as i32, 0),
        // anneaux de transport : montée (ticks restants), recharge
        BClass::Transfer => (bb.charge as i32, bb.cooldown as i32),
        // générateur : niveau (bits 24-25), production actuelle (kW)
        BClass::Power => ((bb.level as i32) << 24, crate::buildings::gen_prod(w, bb)),
        // extracteur : avancement de l'objet en cours (‰)
        BClass::Extractor => (bb.recipe as i32 | (bb.out as i32 & 0xffff) << 8 | (bb.level as i32) << 24, (bb.progress as u64 * 1000 / (30 * crate::buildings::RECIPE_SCALE) as u64) as i32),
        // dépôt : trois premiers objets filtrés (bits 0-23), niveau (bits 24-25) ; quatrième filtre dans aux2
        BClass::Depot => {
            let f = |k: usize| bb.filters.get(k).copied().unwrap_or(0) as i32;
            (f(0) | f(1) << 8 | f(2) << 16 | (bb.level as i32) << 24, f(3))
        }
        // tapis : forme (bits 0-1), montée ou descente (bit 2) vers le niveau des bits 3-4
        BClass::Belt if bb.complete() => {
            let ramp = crate::belts::ramp_to(w, b).map(|f| 4 | (f as i32) << 3).unwrap_or(0);
            (crate::belts::belt_shape(w, b) as i32 | ramp, 0)
        }
        // rail : forme (0 droit, 1 + c virage entre les côtés c et c + 1), d'après les rails voisins
        BClass::Rail => (crate::logistics::rail_shape(w, b) as i32, 0),
        // nid sauvage qu'une Reine de la Souche apprivoise : joueur + 1 (0 : aucun), avancement ‰
        BClass::Nest => {
            let (tamer, t) = crate::nature::tame_state(w, b);
            (tamer as i32, t)
        }
        // répartiteur : ses sorties, comme un niveau (modèles splitter_n2 et splitter_n3)
        BClass::Router if bb.kind == B_SPLITTER => ((bb.split as i32) << 24, 0),
        // portail : ouverture des battants (0 fermé à buildings::GATE_OPEN_TICKS ouvert ; bit 1 des drapeaux : il s'ouvre)
        BClass::Wall if is_wall_gate(bb.kind) => (bb.phase as i32, 0),
        _ => (0, 0),
    };
    out.extend_from_slice(&[
        w.building_ref(b) as i32,
        // priorité (bits 30-31 : 0 normale, 1 haute, 2 basse ; voir priorite.rs)
        bb.kind as i32 | (bb.owner as i32) << 8 | (bb.dir as i32) << 16 | flags << 20 | (bb.floor as i32 & 3) << 28 | (bb.prio as i32 & 3) << 30,
        bb.x | bb.y << 16,
        bb.hp,
        bb.build as i32,
        aux1,
        aux2,
        // tapis : sa ligne ; autres bâtiments : avancement d'une amélioration en cours (bits 0-15 : 1 à 1000, 0 : aucune),
        // objet qui manque + 1 (bits 16-23 : 0 aucun)
        if def.class == BClass::Belt { bb.line as i32 } else { upgrade_permille(bb) | (missing & 0xff) << 16 },
    ]);
}

/// Mots d'un projectile dans l'image (`PROJ_WORDS`, packages/shared/src/render.ts) : départ, arrivée, avancement et
/// durée ; mot 5 : arme (bits 0-7), joueur (8-15), spécial (16-23), type de l'unité qui a tiré + 1 (24-31 ; 0 :
/// bâtiment, arme spéciale ou tireur disparu), d'où le rendu fait partir le tir de la bouche de l'arme ; mot 6 :
/// hauteur du départ (bits 0-15) et de l'arrivée (bits 16-31) au-dessus de la surface, 1/256 de case ; mot 7 : canon
/// qui a tiré (bits 0-7, rang dans `UnitDef::weapons`) et orientation du tireur au tir (bits 16-31), d'où le rendu
/// fait partir le tir de l'affût de ce canon (`projGun`, `projFace`).
pub fn proj_words(w: &World, p: &Projectile) -> [i32; 8] {
    let shooter = if p.src == NONE { 0 } else { w.unit(p.src).map_or(0, |s| w.units.kind[s] as i32 + 1) };
    [
        p.x0,
        p.y0,
        p.tx,
        p.ty,
        p.t as i32 | (p.total as i32) << 16,
        p.weapon as i32 | (p.owner as i32) << 8 | (p.special as i32) << 16 | shooter << 24,
        (p.h0 as u16 as i32) | (p.h1 as i32) << 16,
        p.gun as i32 | (p.face as i32) << 16,
    ]
}

/// Tampon de rendu pour la zone (en cases) [x0, x1] x [y0, y1].
/// detail : 0 = vue stratégique (pas de tapis ni d'objets), 1 = bâtiments, 2 = tout.
pub fn render(w: &World, x0: i32, y0: i32, x1: i32, y1: i32, detail: i32, player: i32, with_vis: bool) -> Vec<i32> {
    render_pinned(w, x0, y0, x1, y1, detail, player, with_vis, &[])
}

/// Comme `render`, plus les bâtiments `pins` (références) encore vivants, où qu'ils soient : la sélection du
/// joueur, dont la fiche reste à jour hors de l'écran (sans eux, l'image n'a que les bâtiments de la zone).
#[allow(clippy::too_many_arguments)]
pub fn render_pinned(w: &World, x0: i32, y0: i32, x1: i32, y1: i32, detail: i32, player: i32, with_vis: bool, pins: &[u32]) -> Vec<i32> {
    let mut out = vec![0i32; HEADER];
    out[0] = 1;
    out[1] = w.tick as i32;
    out[2] = w.players.len() as i32;
    out[20] = w.nature.invasion.off as i32;
    player_block(w, &mut out);
    // unités : toutes (pour la minicarte et les icônes), sauf les unités ennemies furtives que
    // l'équipe du joueur ne repère pas (commando camouflé, unité brouillée ou furtive vue au seul radar)
    let viewer_team = if player >= 0 && (player as usize) < w.players.len() { Some(w.players[player as usize].team) } else { None };
    let mut nu = 0;
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.cold[s].carried_by == NONE {
            if let Some(t) = viewer_team {
                let stealthy = crate::combat::cloaked(w, s) || crate::combat::radar_stealth(w, s);
                if stealthy && w.team_of(w.units.owner[s]) != t && !crate::combat::unit_seen(w, t, s) {
                    continue;
                }
            }
            unit_words(w, s, &mut out);
            nu += 1;
        }
    }
    out[3] = nu;
    // bâtiments dans la zone
    let broods = if w.players.iter().any(|p| p.race == RACE_SOUCHE) { crate::ponte::litter_counts(w) } else { Vec::new() };
    let mut nb = 0;
    let (mx0, my0, mx1, my1) = (x0 - 8, y0 - 8, x1 + 8, y1 + 8);
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || bb.x < mx0 || bb.y < my0 || bb.x > mx1 || bb.y > my1 {
            continue;
        }
        // balise sismique ennemie enfouie, qu'aucune vraie détection de l'équipe ne couvre
        if viewer_team.is_some_and(|t| crate::combat::building_hidden(w, t, b)) {
            continue;
        }
        let small = matches!(bb.def().class, BClass::Belt | BClass::Inserter | BClass::Pylon | BClass::Wall);
        if detail == 0 && small {
            continue;
        }
        building_words(w, b, &broods, &mut out);
        nb += 1;
    }
    // bâtiments épinglés que la boucle de la zone n'a pas pris (références distinctes : la sélection du client)
    for &r in pins {
        let Some(b) = w.building(r) else { continue };
        if viewer_team.is_some_and(|t| crate::combat::building_hidden(w, t, b)) {
            continue;
        }
        let bb = &w.buildings[b];
        let small = matches!(bb.def().class, BClass::Belt | BClass::Inserter | BClass::Pylon | BClass::Wall);
        let taken = bb.x >= mx0 && bb.y >= my0 && bb.x <= mx1 && bb.y <= my1 && !(detail == 0 && small);
        if taken {
            continue;
        }
        building_words(w, b, &broods, &mut out);
        nb += 1;
    }
    out[4] = nb;
    // objets sur les tapis (sauf sur ceux d'une autre équipe que le joueur ne voit pas : brouillard, souvenir)
    let mut ni = 0;
    if detail >= 2 {
        for l in &w.belts.lines {
            if !l.alive || l.items.is_empty() {
                continue;
            }
            let n = l.tiles.len() as i32;
            let mut pos = 0;
            for &(it, g) in &l.items {
                pos += g;
                let kf = (pos / TILE).min(n - 1);
                let idx = (n - 1 - kf) as usize;
                let off = pos - kf * TILE;
                let bb = &w.buildings[l.tiles[idx] as usize];
                if bb.x < x0 || bb.y < y0 || bb.x > x1 || bb.y > y1 {
                    continue;
                }
                // tapis d'une autre équipe sous le brouillard : le joueur n'en voit que le fantôme, sans objets
                if viewer_team.is_some_and(|t| crate::combat::building_unseen(w, t, l.tiles[idx] as usize)) {
                    continue;
                }
                let (dx, dy) = DIRS[bb.dir as usize];
                let shape = crate::belts::belt_shape(w, l.tiles[idx] as usize);
                let (cx, cy) = if shape == 0 {
                    (bb.x * TILE + TILE / 2 + dx * (TILE / 2 - off), bb.y * TILE + TILE / 2 + dy * (TILE / 2 - off))
                } else {
                    // virage : quart de cercle de rayon 1/2 case autour du coin entre l'entrée latérale
                    // et la sortie ; angle de 0 (entrée) à 90° (sortie) selon l'avancement dans la case
                    let sd = if shape == 1 { (bb.dir as usize + 1) % 4 } else { (bb.dir as usize + 3) % 4 };
                    let (sx, sy) = DIRS[sd];
                    let kx = bb.x * TILE + TILE / 2 + (sx + dx) * TILE / 2;
                    let ky = bb.y * TILE + TILE / 2 + (sy + dy) * TILE / 2;
                    let a = ((TILE - off.clamp(0, TILE)) * 16384 / TILE) as u16;
                    let (c, s) = (w.trig.cos(a), w.trig.sin(a));
                    let r = TILE / 2;
                    (kx - (dx * c + sx * s) * r / 16384, ky - (dy * c + sy * s) * r / 16384)
                };
                // élévation (1/256 de niveau) : niveau du tapis, interpolé sur une case d'ascenseur
                let mut elev = bb.floor as i32 * 256;
                if let Some(g) = crate::belts::ramp_to(w, l.tiles[idx] as usize) {
                    elev += (g as i32 - bb.floor as i32) * 256 * (TILE - off.clamp(0, TILE)) / TILE;
                }
                out.extend_from_slice(&[cx, cy, it as i32 | elev << 8]);
                ni += 1;
            }
        }
    }
    out[5] = ni;
    // projectiles
    let mut np = 0;
    for p in &w.projectiles {
        if p.special == 255 {
            continue;
        }
        out.extend_from_slice(&proj_words(w, p));
        np += 1;
    }
    out[6] = np;
    // événements
    out[7] = (w.events.len() / 5) as i32;
    out.extend_from_slice(&w.events);
    // épaves dans la zone
    let mut nw = 0;
    for wk in &w.wrecks {
        if wk.alive && wk.x / TILE >= mx0 && wk.x / TILE <= mx1 && wk.y / TILE >= my0 && wk.y / TILE <= my1 {
            // épave tractée : position du mécano qui la tient (rayon tracteur) ; sinon -1, -1
            let (tx, ty) = match (wk.hook, wk.tow.checked_sub(1).and_then(|id| w.unit(id))) {
                (1.., Some(m)) => (w.units.x[m], w.units.y[m]),
                _ => (-1, -1),
            };
            out.extend_from_slice(&[wk.x, wk.y, wk.size as i32 | (wk.iron + wk.steel) << 8, wk.model as i32 | (wk.rot as i32) << 16, tx, ty]);
            nw += 1;
        }
    }
    out[8] = nw;
    out[9] = w.buildings_version as i32;
    out[10] = w.winner;
    // boucliers
    let mut ns = 0;
    // mot 3 : équipe, charge en % << 8, bulle organique (émetteur de la Souche) << 16, hauteur de son centre
    // au-dessus de la surface en 1/16 de case << 17 (bulle portée en l'air : Cité en vol, bouclier mobile en vol)
    for &(x, y, r, team, rf) in &w.shields {
        let (pct, race) = if let Some(u) = w.unit(rf) {
            (w.units.cold[u].shield * 100 / crate::ameliorations::unit_shield(w, u).1.max(1), udef(w.units.kind[u]).race)
        } else if let Some(b) = w.building(rf) {
            (w.buildings[b].shield * 100 / crate::ameliorations::building_shield(&w.buildings[b]).1.max(1), w.buildings[b].def().race)
        } else {
            (0, 0)
        };
        let organic = (race == RACE_SOUCHE) as i32;
        let alt = (crate::combat::shot_height(w, rf).max(0) as i32 / 16).min(0x3fff);
        out.extend_from_slice(&[x, y, r, team as i32 | pct.clamp(0, 255) << 8 | organic << 16 | alt << 17]);
        ns += 1;
    }
    out[13] = ns;
    // trains et drones de fret dans la zone
    let mut nc = 0;
    for (ci, c) in w.carriers.iter().enumerate() {
        if !c.alive || c.x / TILE < mx0 || c.x / TILE > mx1 || c.y / TILE < my0 || c.y / TILE > my1 {
            continue;
        }
        // train blindé : ses voitures sont des unités, dessinées comme telles
        if crate::trains::armored(c) {
            continue;
        }
        // robots posés dans leur base : invisibles
        if c.kind == 2 && c.state & 1 == 0 {
            continue;
        }
        let moving = (c.state & 1) as i32;
        // drone de ravitaillement : chargé seulement quand il porte vraiment sa charge (pas à l'aller d'une prise)
        let loaded = c.load > 0 && (c.kind != crate::drones::DRONE || c.ready);
        // drone posé sur un tapis à l'arrêt (drones/tapis.rs) : niveau du tapis, pour s'y poser au-dessus du sol
        let floor = if c.kind == crate::drones::DRONE && c.state == crate::drones::tapis::ON_BELT {
            crate::drones::tapis::belt_target(w, c.b).map_or(0, |b| w.buildings[b].floor as i32 & 7)
        } else {
            0
        };
        out.extend_from_slice(&[ci as i32, c.x, c.y, c.kind as i32 | (c.owner as i32) << 8 | moving << 16 | (loaded as i32) << 17 | floor << 18, c.angle as i32]);
        nc += 1;
    }
    out[14] = nc;
    // Transhumants : améliorations installées (modèles) : référence, emplacements 0 à 3, emplacement 4 | en cours << 8
    let mut nm = 0;
    let mut push = |r: u32, mods: u64, job: u8| {
        out.extend_from_slice(&[r as i32, mods as u32 as i32, ((mods >> 32) as u32 & 0xff | (job as u32) << 8) as i32]);
        nm += 1;
    };
    for s in 0..w.units.alive.len() {
        let c = &w.units.cold[s];
        if w.units.alive[s] && c.carried_by == NONE && (c.mods != 0 || c.mod_job != 0) {
            push(w.unit_id(s), c.mods, c.mod_job);
        }
    }
    for (b, bb) in w.buildings.iter().enumerate() {
        if bb.alive && (bb.mods != 0 || bb.mod_job != 0) && bb.x >= mx0 && bb.y >= my0 && bb.x <= mx1 && bb.y <= my1 {
            push(w.building_ref(b), bb.mods, bb.mod_job);
        }
    }
    // Souche : traits des cocons et des Chimères (pièces de leur modèle), dans la même liste (chimere::view_words)
    nm += crate::chimere::view_words(w, &mut out);
    // Anciens : bâtiments des dalles de la Cité (pièces de son modèle), dans la même liste (batiments::view_words)
    nm += crate::legataires::batiments::view_words(w, &mut out);
    // Anciens : vaisseaux d'attaque à bord du vaisseau amiral, charge de son bouclier (porteur::view_words)
    nm += crate::legataires::porteur::view_words(w, &mut out);
    // grandes unités : composants détruits, et ce que le joueur y vise (composants::view_words)
    nm += crate::composants::view_words(w, player, &mut out);
    out[15] = nm;
    // Transhumants : nuages de fumigènes (tous : la fumée se voit ; le client les montre là où il voit)
    for c in &w.smokes {
        out.extend_from_slice(&[c.x, c.y, crate::guerilla::SMOKE_R | (c.owner as i32) << 8, (c.until.saturating_sub(w.tick) as i32).min(0xffff) | (crate::guerilla::SMOKE_TICKS as i32) << 16]);
    }
    out[18] = w.smokes.len() as i32;
    // Souche : unités parasitées par un ichneumon (toutes, comme les unités de l'image ; voir essaim::parasitize)
    let mut npar = 0;
    for s in 0..w.units.alive.len() {
        let c = &w.units.cold[s];
        if w.units.alive[s] && c.carried_by == NONE && c.parasite > w.tick && c.parasite_by > 0 {
            out.extend_from_slice(&[w.unit_id(s) as i32, ((c.parasite - w.tick).min(0xffff) as i32) | ((c.parasite_by - 1) as i32) << 16]);
            npar += 1;
        }
    }
    out[19] = npar;
    // Souche : cases d'herbe mangées (le client redemande le sol quand ce nombre change, voir soil::layer)
    out[16] = w.soil_n as i32;
    // Souche : cases terraformées (le client redemande la couche quand ce nombre change, voir biomes::terra_layer)
    out[17] = w.terra_n as i32;
    // vision de l'équipe du joueur
    out[12] = w.vis_w;
    if with_vis && player >= 0 && (player as usize) < w.players.len() {
        let team = w.players[player as usize].team as usize;
        let v = &w.vis[team];
        out[11] = 1;
        for ch in v.chunks(4) {
            let mut word = 0u32;
            for (k, &b) in ch.iter().enumerate() {
                word |= (b as u32) << (k * 8);
            }
            out.push(word as i32);
        }
    } else if with_vis && player < 0 {
        // spectateur : tout est visible
        out[11] = 1;
        for _ in 0..(w.vis_w * w.vis_w / 4) {
            out.push(0x0b0b_0b0b);
        }
    }
    out
}

/// Bâtiments de toute la carte que le joueur voit en ce moment, pour la minicarte et la mémoire des bâtiments
/// ennemis du client (lecture seule) : [n, côté de la grille de vision, puis n fois (référence, type | propriétaire << 8 | direction << 16
/// | terminé << 18, x | y << 16), puis la grille « vue » de son équipe, un bit par case de vision (bit 1 des
/// cases de 4 × 4 : 32 cases par mot, ligne après ligne)]. Ceux de son équipe toujours ; ceux des autres,
/// si la case de vision de leur centre est vue (bit 1). Spectateur (joueur < 0) : tous, grille pleine.
/// Tapis, bras, pylônes et murs exclus : la minicarte les prend dans l'image de la zone vue.
pub fn map_buildings(w: &World, player: i32) -> Vec<i32> {
    let team = if player >= 0 && (player as usize) < w.players.len() { Some(w.players[player as usize].team) } else { None };
    let vw = w.vis_w.max(1);
    let vis = team.and_then(|t| w.vis.get(t as usize));
    let seen = |x: i32, y: i32| -> bool {
        match vis {
            None => true,
            Some(v) => {
                let (cx, cy) = ((x / 4).clamp(0, vw - 1), (y / 4).clamp(0, vw - 1));
                v.get((cy * vw + cx) as usize).is_some_and(|&c| c & 1 != 0)
            }
        }
    };
    let mut out = vec![0i32, vw];
    let mut n = 0;
    for (b, bb) in w.buildings.iter().enumerate() {
        if !bb.alive {
            continue;
        }
        let def = bb.def();
        if matches!(def.class, BClass::Belt | BClass::Inserter | BClass::Pylon | BClass::Wall) {
            continue;
        }
        // centre comme au rendu du client : x + largeur / 2 (en demi-cases)
        let own = team.is_some_and(|t| w.team_of(bb.owner) == t);
        if team.is_some_and(|t| crate::combat::building_hidden(w, t, b)) {
            continue;
        }
        if !own && !seen((2 * bb.x + def.size.0 as i32) / 2, (2 * bb.y + def.size.1 as i32) / 2) {
            continue;
        }
        out.extend_from_slice(&[
            w.building_ref(b) as i32,
            bb.kind as i32 | (bb.owner as i32) << 8 | (bb.dir as i32 & 3) << 16 | (bb.complete() as i32) << 18,
            bb.x | bb.y << 16,
        ]);
        n += 1;
    }
    out[0] = n;
    let cells = (vw * vw) as usize;
    let mut word = 0u32;
    for i in 0..cells {
        if vis.is_none_or(|v| v.get(i).is_some_and(|&c| c & 1 != 0)) {
            word |= 1 << (i % 32);
        }
        if i % 32 == 31 || i + 1 == cells {
            out.push(word as i32);
            word = 0;
        }
    }
    out
}

/// Données pour les bots : toutes les unités et tous les bâtiments (hors tapis).
pub fn bot_dump(w: &World) -> Vec<i32> {
    let mut out = vec![0i32; 8];
    out[0] = w.tick as i32;
    out[1] = w.players.len() as i32;
    player_block(w, &mut out);
    let mut nu = 0;
    for s in 0..w.units.alive.len() {
        if !w.units.alive[s] {
            continue;
        }
        let c = &w.units.cold[s];
        out.extend_from_slice(&[
            w.unit_id(s) as i32,
            // type, joueur, vétérance (bits 16-18 : la métamorphose l'exige)
            w.units.kind[s] as i32 | (w.units.owner[s] as i32) << 8 | (c.lvl as i32) << 16,
            w.units.x[s],
            w.units.y[s],
            w.units.hp[s],
            c.orders.first().map(|o| o.code() as i32).unwrap_or(0),
            c.orders.len() as i32,
            (c.carried_by != NONE) as i32 | (c.cargo.len() as i32) << 8,
        ]);
        nu += 1;
    }
    out[2] = nu;
    let mut nb = 0;
    for b in 0..w.buildings.len() {
        let bb = &w.buildings[b];
        if !bb.alive || bb.def().class == BClass::Belt {
            continue;
        }
        let qlen: i32 = bb.queue.iter().map(|q| q.1 as i32).sum();
        out.extend_from_slice(&[
            w.building_ref(b) as i32,
            bb.kind as i32 | (bb.owner as i32) << 8 | (bb.dir as i32) << 16,
            bb.x,
            bb.y,
            bb.hp,
            bb.build as i32,
            bb.working as i32 | (bb.stalled as i32) << 1 | ((bb.net == 0) as i32) << 2 | (bb.ammo as i32) << 8 | ((bb.charge >= 60 * 20 * 1024) as i32) << 3,
            // file (bits 0-15), recette (16-23), niveau (24-27), amélioration en cours (28)
            qlen.min(0xffff) | (bb.recipe as i32) << 16 | (bb.level as i32 & 15) << 24 | ((bb.upgrade > 0) as i32) << 28,
        ]);
        nb += 1;
    }
    out[3] = nb;
    let mut nw = 0;
    for (i, wk) in w.wrecks.iter().enumerate() {
        // (les bots laissent aux mécanos les épaves récupérables des Transhumants)
        if wk.alive && wk.owner == 0 {
            out.extend_from_slice(&[w.wreck_ref(i) as i32, wk.x, wk.y, wk.iron + wk.steel]);
            nw += 1;
        }
    }
    out[4] = nw;
    out[5] = w.winner;
    // présages des vers des dunes (ver.rs) : x, y, rayon (sous-unités), ticks restants
    let warns = crate::ver::warnings(w);
    out[6] = warns.len() as i32;
    for a in warns {
        out.extend_from_slice(&a);
    }
    out
}

fn js_list<T: std::fmt::Display>(v: impl Iterator<Item = T>) -> String {
    let s: Vec<String> = v.map(|x| x.to_string()).collect();
    format!("[{}]", s.join(","))
}

/// Détails d'un bâtiment pour le panneau de l'interface (JSON).
pub fn info_building(w: &World, r: u32) -> String {
    let Some(b) = w.building(r) else { return "null".into() };
    let bb = &w.buildings[b];
    // satisfaction que reçoit ce bâtiment (celle de sa classe de priorité, voir priorite.rs)
    let sat = w.nets.get(bb.net as usize).map(|n| crate::priorite::class_sat(n, bb.prio)).unwrap_or(0);
    let q = js_list(bb.queue.iter().map(|q| format!("[{},{}]", q.0, q.1)));
    // logistique : tampons de gare (à envoyer, reçus), véhicules au départ de ce bâtiment ou y arrivant
    let me = w.building_ref(b);
    let carriers = js_list(w.carriers.iter().filter(|c| c.alive && c.kind != crate::drones::DRONE && (c.a == me || c.b == me)).map(|c| {
        let other = if c.a == me { c.b } else { c.a };
        // train blindé : wagons en état (locomotive comprise) sur le nombre de voitures
        let cars = c.cars.iter().filter(|&&(_, id)| w.unit(id).is_some()).count();
        // drone de fret : sa place à l'héliport de départ et l'objet à bord (0 : aucun)
        let aboard = (1..crate::data::NUM_ITEMS).find(|&i| c.cargo[i] > 0).unwrap_or(0);
        format!("{{\"kind\":{},\"owner\":{},\"state\":{},\"load\":{},\"out\":{},\"other\":{},\"cars\":{},\"carsMax\":{},\"slot\":{},\"item\":{}}}", c.kind, c.owner, c.state, c.load, (c.a == me) as i32, other as i32, cars, c.cars.len(), c.slot, aboard)
    }));
    let stash = if bb.stash.is_empty() { "[]".to_string() } else { js_list(bb.stash.iter()) };
    // bras : part réglée, part effective (millièmes) et nombre de bras sur la même source
    let (share_eff, takers) = if bb.def().class == crate::data::BClass::Inserter { crate::buildings::share_info(w, b) } else { (1000, 1) };
    // extracteur : débit (dixièmes d'objet par minute) au niveau d'énergie actuel et à pleine puissance ; aucun sur un
    // geyser (du gaz, pas des objets : voir `gaz`)
    let (extract_now, extract_max) = if bb.def().class == crate::data::BClass::Extractor && !crate::gaz::is_gas_well(bb) {
        let mult = w.players[bb.owner as usize].res_mult.max(0) as u64;
        let per = |s: u64| (1200 * 10 * s * mult / (30 * crate::buildings::RECIPE_SCALE as u64)) as i32;
        // niveau d'amélioration : même multiplicateur que tick_extractor
        let lvl = crate::data::EXTRACTOR_LEVELS[(bb.level as usize).min(crate::data::EXTRACTOR_LEVELS.len() - 1)].speed as u64;
        let purity = crate::buildings::purity_of(bb) as i32;
        let clock = crate::buildings::clock_of(bb) as i32;
        // foreuse nomade : deux fois plus vite, moins l'usure, améliorations comprises
        let nomad = if bb.kind == B_T_DRILL { crate::transhumants::drill_speed(w, b) as i64 } else { 1000 };
        // puits d'hydrocarbure : le débit suit la réserve
        let well = crate::puits::rate_of(w, b) as i64;
        let per = |s: u64| (per(s) as i64 * lvl as i64 / 100 * purity as i64 / 100 * clock as i64 / 100 * nomad / 1000 * well / 1000) as i32;
        (per(sat.clamp(0, 1024) as u64), per(1024))
    } else {
        (0, 0)
    };
    // usine : dépôts collés
    let depots = if bb.def().class == crate::data::BClass::Factory { crate::buildings::touching_depots(w, b).len() } else { 0 };
    // ravitaillement : ce qui manque au chantier (ou à l'unité en tête de file d'une usine) et ce qui est
    // disponible à portée ; plafond d'un dépôt ; drones en vol de l'usine
    let missing = js_list(crate::drones::site_missing(w, b).iter().map(|&(it, n, near)| format!("[{},{},{}]", it, n, near)));
    let store_cap = if crate::drones::is_store(bb) { crate::drones::store_cap(bb) as i32 } else { 0 };
    // drones de l'usine (ou du générateur), ou du relais
    let drones = w.carriers.iter().filter(|c| c.alive && c.kind == crate::drones::DRONE && ((c.a == me && c.relay == 0) || c.relay == me)).count();
    // ce qui est disponible à portée du bâtiment (paiements immédiats, usine) : stocks à moins de NEAR_SUPPLY
    // cases, réseau des relais et bases de robots qui le couvrent (drones::pay_stores) ; relais : relais
    // reliés et stocks de son réseau
    let (cx, cy) = bb.center();
    let reach = if bb.complete() {
        let mut v = [0u32; NUM_ITEMS];
        for (_, st) in crate::drones::pay_stores(w, bb.owner, cx, cy) {
            for (i, &n) in st.stash(w).iter().enumerate().take(NUM_ITEMS) {
                v[i] += n as u32;
            }
        }
        js_list(v.iter())
    } else {
        "[]".into()
    };
    let relay = if crate::drones::is_relay(bb) && bb.complete() {
        let rel = crate::drones::net_relays(w, bb.owner, cx, cy, 1);
        let st = crate::drones::net_stores(w, bb.owner, &rel, cx, cy);
        format!("[{},{}]", rel.len(), st.len())
    } else {
        "null".into()
    };
    // machines jumelles (collées, même produit ; générateurs aux mêmes combustibles) qui partagent ingrédients et produits
    let twins = if bb.complete() && matches!(bb.def().class, BClass::Crafter | BClass::Factory | BClass::Lab | BClass::Power) { crate::buildings::twins_of(w, b).len() } else { 0 };
    // nid de la faune : horde, plafond, seuil d'attaque, âge, évolution, pression, chance d'attaque (voir nature::nest_info)
    let nest = if bb.def().class == BClass::Nest { js_list(crate::nature::nest_info(w, b).iter()) } else { "null".to_string() };
    // tapis : ce qui circule sur cette case et sur toute sa file
    let belt = match crate::belts::belt_contents(w, b) {
        Some(c) => format!(
            "{{\"tile\":{},\"line\":{},\"tiles\":{},\"cap\":{},\"jam\":{},\"powered\":{}}}",
            js_list(c.tile.iter()),
            js_list(c.line.iter().map(|(it, n)| format!("[{},{}]", it, n))),
            c.tiles,
            c.tiles * crate::belts::TILE_SLOTS,
            c.jam,
            c.powered
        ),
        None => "null".to_string(),
    };
    format!(
        "{{\"belt\":{},\"nest\":{},\"kind\":{},\"owner\":{},\"hp\":{},\"build\":{},\"recipe\":{},\"inv\":{},\"out\":{},\"queue\":{},\"repeat\":{},\"net\":{},\"sat\":{},\"working\":{},\"link\":{},\"ammo\":{},\"charge\":{},\"enabled\":{},\"shield\":{},\"cooldown\":{},\"tech\":{},\"progress\":{},\"stalled\":{},\"paid\":{},\"stash\":{},\"carriers\":{},\"share\":{},\"shareEff\":{},\"takers\":{},\"extractNow\":{},\"extractMax\":{},\"level\":{},\"upgrade\":{},\"filters\":{},\"depots\":{},\"flow\":{},\"flowMax\":{},\"turn\":{},\"lot\":{},\"fuel\":{},\"fuelTank\":{},\"genOut\":{},\"twins\":{},\"split\":{},\"clock\":{},\"shards\":{},\"clockable\":{},\"clockPower\":{},\"purity\":{},\"ruin\":{},\"missing\":{},\"storeCap\":{},\"drones\":{},\"reach\":{},\"relayNet\":{},\"kwMax\":{},\"feeds\":{},\"prio\":{},\"prioOk\":{},\"prioWhy\":{},\"fuelPower\":{},\"repairIn\":{}{}{}{}{}}}",
        belt, nest, bb.kind, bb.owner, bb.hp, bb.build, bb.recipe, js_list(bb.inv.iter()), bb.out, q, bb.repeat, bb.net, sat, bb.working, bb.link as i32, bb.ammo, bb.charge, bb.enabled, bb.shield, bb.cooldown, bb.tech, bb.progress, bb.stalled, js_list(bb.paid.iter()), stash, carriers, bb.share, share_eff, takers, extract_now, extract_max, crate::legataires::dock_level(w, b).unwrap_or(bb.level), upgrade_permille(bb), js_list(bb.filters.iter()), depots, crate::buildings::flow_per_min(bb, w.tick), crate::buildings::flow_max(w, b), crate::buildings::arm_turn(bb), bb.lot, bb.fuel, crate::buildings::tank_of(bb), crate::buildings::gen_output(w, b), twins, bb.split, crate::buildings::clock_of(bb), bb.shards, crate::buildings::clockable(bb), crate::buildings::clock_power(bb), if bb.def().deposit != 0 || crate::gaz::on_geyser(bb) { crate::buildings::purity_of(bb) } else { 0 }, crate::nature::ruin_info(w, b), missing, store_cap, drones, reach, relay, crate::buildings::power_need(bb), js_list(crate::buildings::input_feeds(w, b).iter()), bb.prio, crate::priorite::settable(bb), crate::priorite::why(w, b), crate::buildings::fuel_power_state(w, b), crate::buildings::repair_wait(w, b), well_info(w, b), race_info(w, b), arm_info(w, b), crate::gaz::info(w, b)
    )
}

/// Fiche d'un bras, réglage sur le surplus : `surplus` (réglé ou non), `keep` (réserve qu'il laisse à un stock, la
/// valeur par défaut si elle n'a jamais été réglée), `src` (classe du bâtiment terminé sur sa case de prise, -1 :
/// aucun), d'où l'interface dit quelle règle s'applique. Vide pour un autre bâtiment.
fn arm_info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    if bb.def().class != BClass::Inserter {
        return String::new();
    }
    let ((sx, sy), _) = crate::buildings::arm_ends(bb);
    let src = if w.map.inside(sx, sy) { w.map.occ[w.map.idx(sx, sy)] } else { 0 };
    let cls = if src != 0 && w.buildings[(src - 1) as usize].complete() { w.buildings[(src - 1) as usize].def().class as i32 } else { -1 };
    let keep = if bb.keep == 0 { crate::buildings::SURPLUS_KEEP } else { bb.keep };
    format!(",\"surplus\":{},\"keep\":{},\"src\":{}", bb.surplus, keep, cls)
}

/// Zones électriques des joueurs de l'équipe de `player` (vue électrique, mini-carte, pose) :
/// `nets` : [id, joueur, production, demande, puissance installée, satisfaction, combustible total,
/// autonomie en s (-1 : rien ne brûle), 0, machines, cases de tapis] ; réseau de racines de la Souche : [id, joueur, sève, sels,
/// plafond, 1024, 0, -1, 1, organes, 0] (machines : bâtiments du réseau qui consomment, hors tapis ; Souche : ses
/// bâtiments qui ne sont pas des poteaux) ; `poles` : [x, y, largeur, hauteur, portée d'alimentation,
/// réseau (0 : aucun), genre (0 relais, 1 générateur), combustible en millièmes du réservoir (-1 : relais),
/// joueur, référence, type de bâtiment, portée de liaison]. Portée et liaison suivent le niveau (générateur
/// principal amélioré). Un générateur à sec garde sa portée mais n'a pas de réseau.
pub fn power_zones(w: &World, player: i32) -> String {
    let team = if player >= 0 && (player as usize) < w.players.len() { Some(w.players[player as usize].team) } else { None };
    let mine = |o: u8| team.is_none_or(|t| w.team_of(o) == t);
    // membres de chaque réseau (vue du réseau d'un bâtiment sélectionné) : machines qui consomment, cases de tapis
    let mut machines = vec![0u32; w.nets.len()];
    let mut belts = vec![0u32; w.nets.len()];
    for bb in &w.buildings {
        let n = bb.net as usize;
        if !bb.alive || n == 0 || n >= w.nets.len() {
            continue;
        }
        let def = bb.def();
        if def.class == BClass::Belt {
            belts[n] += 1;
        } else if def.power_use > 0 || (def.race == crate::data::RACE_SOUCHE && def.supply == 0) {
            machines[n] += 1;
        }
    }
    let mut nets = Vec::new();
    for (i, n) in w.nets.iter().enumerate().skip(1) {
        if n.unlimited || !mine(n.owner) {
            continue;
        }
        // Souche : réseau de racines, [id, joueur, sève, sels, plafond, 1024, 0, -1, 1, organes, 0] (à sec : sans sève)
        if w.players.get(n.owner as usize).is_some_and(|p| p.race == crate::data::RACE_SOUCHE) {
            nets.push(format!("[{},{},{},{},{},1024,0,-1,1,{},0]", i, n.owner, n.seve, n.sels, n.store, machines[i]));
            continue;
        }
        let fuel: i64 = n.gens.iter().map(|&g| w.buildings[g as usize].fuel.max(0) as i64).sum();
        let burn = n.demand.min(n.prod) as i64;
        let autonomy = if burn > 0 { fuel / burn / 20 } else { -1 };
        nets.push(format!("[{},{},{},{},{},{},{},{},0,{},{}]", i, n.owner, n.prod, n.demand, n.cap, n.sat, fuel, autonomy, machines[i], belts[i]));
    }
    let mut poles = Vec::new();
    for (b, bb) in w.buildings.iter().enumerate() {
        if !bb.alive || !bb.complete() || !mine(bb.owner) {
            continue;
        }
        let def = bb.def();
        let supply = crate::buildings::supply_of(bb);
        if supply == 0 {
            continue;
        }
        let (bw, bh) = bb.size();
        let gen = def.class == BClass::Power;
        let fuel = if crate::buildings::no_fuel(bb) { 1000 } else if gen { (bb.fuel.max(0) as i64 * 1000 / crate::buildings::tank_of(bb).max(1) as i64) as i32 } else { -1 };
        // un générateur à sec ne forme pas de zone, sauf le nomade (son réseau éventuel est celui d'un relais voisin)
        let net = if crate::buildings::dead_dry(bb) { 0 } else { bb.net };
        let net = if w.nets.get(net as usize).is_some_and(|n| n.unlimited) { 0 } else { net };
        // rayon et portée de liaison selon le niveau (générateur principal amélioré)
        poles.push(format!("[{},{},{},{},{},{},{},{},{},{},{},{}]", bb.x, bb.y, bw, bh, supply, net, gen as i32, fuel, bb.owner, w.building_ref(b), bb.kind, crate::buildings::connect_of(bb)));
    }
    // câble des voies ferrées : poteaux que relie une voie continue (références des deux bâtiments, voir buildings/voie.rs)
    let mut rails = Vec::new();
    for owner in 0..w.players.len() as u8 {
        if !mine(owner) {
            continue;
        }
        for (a, b) in crate::buildings::rail_link_poles(w, owner) {
            rails.push(format!("[{},{}]", w.building_ref(a), w.building_ref(b)));
        }
    }
    format!("{{\"nets\":[{}],\"poles\":[{}],\"rails\":[{}]}}", nets.join(","), poles.join(","), rails.join(","))
}

/// Champs de fiche propres à une race : réserve du réseau (Souche), chenillard et usure (Transhumants).
/// Extracteur sur un puits d'hydrocarbure : `,"well":[réserve restante ‰, débit ‰, indice du gisement]` (voir puits.rs).
/// Extracteur des Industriels sur un gisement de minerai : `,"ore":[minerai restant, contenu total, indice du gisement]`
/// (unités, au niveau de Forage profond de son joueur ; voir gisements.rs).
fn well_info(w: &World, b: usize) -> String {
    let bb = &w.buildings[b];
    if bb.def().class == BClass::Extractor && bb.kind != B_T_DRILL && crate::gisements::is_ore(&w.map, bb.link) {
        return format!(",\"ore\":[{},{},{}]", crate::gisements::left(w, bb.link, bb.owner), crate::gisements::reserve(w, bb.link, bb.owner), bb.link);
    }
    if bb.def().class != BClass::Extractor || bb.recipe != HYDROCARBON || !crate::puits::is_well(&w.map, bb.link) {
        return String::new();
    }
    format!(",\"well\":[{},{},{}]", crate::puits::left_permille(w, bb.link), crate::puits::rate(w, bb.link), bb.link)
}

fn race_info(w: &World, b: usize) -> String {
    match w.buildings[b].def().race {
        crate::data::RACE_SOUCHE => crate::souche::info(w, b),
        crate::data::RACE_TRANSH => crate::transhumants::info(w, b),
        crate::data::RACE_LEGAT => crate::legataires::dock_info(w, b),
        _ => String::new(),
    }
}

/// Disponible pour payer au point (x, y) (sous-unités) pour le joueur `p` : stocks utilisables à moins de
/// `r`, réseau des relais qui couvrent le point, et soutes des constructeurs `units` (ils emportent la leur
/// où ils vont), par objet. Sert à la couleur des coûts dans l'interface (voir rendu.md).
pub fn reach_stock(w: &World, p: u8, x: i32, y: i32, r: i32, units: &[u32]) -> Vec<i32> {
    if p as usize >= w.players.len() {
        return Vec::new();
    }
    let list = crate::drones::supply_stores(w, p, x, y, r, crate::data::RELAY_RANGE * TILE);
    let mut v = vec![0i32; NUM_ITEMS];
    for &(_, st) in &list {
        for (i, &n) in st.stash(w).iter().enumerate().take(NUM_ITEMS) {
            v[i] += n as i32;
        }
    }
    let mut seen: Vec<usize> = Vec::new();
    for &id in units {
        let Some(s) = w.unit(id) else { continue };
        if w.units.owner[s] != p || seen.contains(&s) || list.iter().any(|&(_, st)| st == crate::drones::Store::U(s)) {
            continue;
        }
        seen.push(s);
        for (i, &n) in w.units.cold[s].hold.iter().enumerate().take(NUM_ITEMS) {
            v[i] += n as i32;
        }
    }
    // monnaies de race (ADN, relevés) : sans lieu
    for (i, &n) in w.players[p as usize].purse.iter().enumerate().take(NUM_ITEMS) {
        v[i] += n;
    }
    v
}

pub fn info_unit(w: &World, id: u32) -> String {
    let Some(s) = w.unit(id) else { return "null".into() };
    let c = &w.units.cold[s];
    // constructeur : ce qui est disponible à sa portée (dépôts utilisables), drones en vol
    let d = udef(w.units.kind[s]);
    let reach = if d.drones > 0 { js_list(crate::drones::in_reach(w, w.units.owner[s], w.units.x[s], w.units.y[s], d.supply * TILE, Some(crate::drones::Store::U(s))).iter()) } else { "[]".into() };
    let drones = w.carriers.iter().filter(|k| k.alive && k.kind == crate::drones::DRONE && k.a == id && k.relay == 0).count();
    format!(
        "{{\"kind\":{},\"owner\":{},\"hp\":{},\"shield\":{},\"orders\":{},\"cargo\":{},\"cargoKinds\":{},\"deployed\":{},\"ready\":{},\"children\":{},\"xp\":{},\"lvl\":{},\"maxHp\":{},\"cloaked\":{},\"radarStealth\":{},\"harvest\":{},\"hold\":{},\"reach\":{},\"drones\":{},\"loading\":{},\"pack\":{},\"packLeft\":{},\"pickup\":{},\"deliver\":{},\"mods\":{},\"egg\":{},\"soil\":{},\"tame\":{},\"tow\":{},\"morph\":{},\"thirst\":{},\"home\":{},\"haul\":{},\"requests\":{},\"guerilla\":{}{}{},\"chimera\":{},\"rack\":{},\"cite\":{},\"collect\":{},\"battery\":{},\"cartJob\":{},\"hangar\":{},\"droneForge\":{},\"parts\":{}}}",
        w.units.kind[s],
        w.units.owner[s],
        w.units.hp[s],
        c.shield,
        js_list(c.orders.iter().map(|o| o.code())),
        js_list(c.cargo.iter()),
        // types des passagers, dans l'ordre d'embarquement (fiche d'un transport)
        js_list(c.cargo.iter().filter_map(|&id| w.unit(id)).map(|t| w.units.kind[t])),
        c.deployed,
        c.ready_tick.saturating_sub(w.tick),
        c.children,
        c.xp,
        c.lvl,
        w.max_hp(s),
        crate::combat::cloaked(w, s),
        crate::combat::radar_stealth(w, s),
        harvest_info(w, s),
        js_list(c.hold.iter()),
        reach,
        drones,
        crate::drones::Store::resolve(w, c.supply_at).is_some(),
        c.pack,
        if c.pack != 0 { c.ready_tick.saturating_sub(w.tick) } else { 0 },
        pickup_info(w, s),
        deliver_info(w, s),
        crate::ameliorations::info(w, crate::ameliorations::Host::U(s)),
        // œuf de la Souche : {kind (espèce portée), left (ticks avant l'éclosion), total (incubation)} ou null
        crate::ponte::info(w, s),
        // Reine de la Souche : elle se tient sur son terreau (elle peut s'y enraciner)
        w.units.kind[s] == U_QUEEN && crate::essaim::soil(w, s) != 0,
        // apprivoisement d'un nid (‰ ; -1 : aucun)
        crate::nature::queen_tame(w, s),
        // chenillard des Transhumants : rang dans le convoi de son Arche (1 : le premier), -1 en route pour s'y atteler, 0 : rien
        tow_rank(w, s),
        // Souche : chrysalide en train de mûrir, ou forme supérieure possible (metamorphose::info)
        crate::metamorphose::info(w, s),
        // Souche : entretien en eau d'un organisme, ou null
        crate::eau::unit_info(w, s),
        // chariot de convoi des Transhumants : son foyer (référence de la soute ou identifiant de l'Arche ; 0 : aucun)
        if w.units.kind[s] == U_T_CART && crate::drones::Store::resolve(w, c.parent).is_some() { c.parent } else { 0 },
        // chariot de convoi : bâtiment de sa navette en cours (ordre Haul en tête de file ; 0 : aucune)
        match c.orders.first() {
            Some(&Order::Haul { site, .. }) => site,
            _ => 0,
        },
        // demandes de ravitaillement : [objet, quantité, …] (null : l'unité ne peut pas en recevoir)
        if crate::ravitaillement::can_request(w, s) { js_list(c.requests.iter().flat_map(|&(it, n)| [it as u32, n as u32])) } else { "null".into() },
        // Transhumants : mines du chariot mineur, balises du pisteur, recharge des fumigènes (guerilla::info)
        crate::guerilla::info(w, s),
        // Souche : sangsue (sa cible) ; Sylve errante (place où s'enraciner, Sylves du joueur)
        crate::sangsue::info(w, s),
        crate::sylve::unit_info(w, s),
        // Souche : cocon ou Chimère (traits, sacrifiés), organisme en route vers une fusion (chimere::info)
        crate::chimere::info(w, s),
        // Anciens : drones à bord d'une Lame ou d'un Prisme ([à bord, maximum], ou null)
        crate::legataires::munitions::info(w, s),
        // Anciens : fiche de la Cité (compte, phase de vol, dalles), ou null
        if crate::legataires::is_cite(w.units.kind[s]) { crate::legataires::info(w, s) } else { "null".into() },
        // Anciens : collecteur posé (débit, coût en énergie du transfert, longueur du trait, relai), ou null
        crate::legataires::collecte::info(w, s),
        // artillerie : mise en batterie [ticks faits, ticks voulus] (faits = voulus : en batterie), ou null
        match crate::combat::battery_delay(w, s) {
            0 => "null".into(),
            n => format!("[{},{}]", if c.deployed { n } else { c.timer.min(n) }, n),
        },
        // chariot de convoi : sa mission en cours [mission, sujet] (chariots::job_info), ou null
        crate::chariots::job_info(w, s),
        // Anciens : hangars du vaisseau amiral (réglage, places, vaisseaux dehors), ou null
        crate::legataires::porteur::info(w, s),
        // Anciens : drones que le vaisseau amiral fabrique à bord, ou null
        crate::legataires::munitions::forge_info(w, s),
        // grande unité : ses composants (points de vie, détruits, désignés), ou null
        crate::composants::info(w, s)
    )
}

/// Chenillard attelé : son rang dans le convoi (1 : derrière les remorques) ; -1 : en route pour s'atteler ; 0 : rien.
fn tow_rank(w: &World, s: usize) -> i32 {
    match crate::convoi::towed_by(w, s) {
        Some((_, k)) => k as i32 + 1,
        None if matches!(w.units.cold[s].orders.first(), Some(Order::Tow { .. })) => -1,
        None => 0,
    }
}

/// Ramassage (ordre Pickup en tête de file) : {kind (bâtiment), item (objet de sa sortie, 0 : rien), out
/// (en attente), x, y (centre, cases), state (units::PK_*)} ou null.
fn pickup_info(w: &World, s: usize) -> String {
    let c = &w.units.cold[s];
    let Some(&Order::Pickup { target }) = c.orders.first() else { return "null".into() };
    let Some(b) = w.building(target) else { return "null".into() };
    let bb = &w.buildings[b];
    let it = match bb.def().class {
        BClass::Crafter if bb.recipe != RECIPE_NONE => RECIPES[bb.recipe as usize].output.0,
        BClass::Extractor => bb.recipe,
        _ => 0,
    };
    let (x, y) = bb.center();
    format!("{{\"kind\":{},\"item\":{},\"out\":{},\"x\":{},\"y\":{},\"state\":{}}}", bb.kind, it, bb.out, x / TILE, y / TILE, c.timer)
}

/// Livraison (ordre Deliver en tête de file) : {item (0 : toute la soute), x, y (dépôt visé, cases ; -1 :
/// aucun)} ou null.
fn deliver_info(w: &World, s: usize) -> String {
    let Some(&Order::Deliver { item }) = w.units.cold[s].orders.first() else { return "null".into() };
    let (x, y) = crate::drones::deliver_target(w, s, item).map_or((-1, -1), |(_, st)| {
        let (x, y) = st.pos(w);
        (x / TILE, y / TILE)
    });
    format!("{{\"item\":{},\"x\":{},\"y\":{}}}", item, x, y)
}

/// Récolte du commandant ou d'un ingénieur (ordre Harvest en tête de file) : {raw, out, x, y, state,
/// progress (‰), cycle (ticks)} ou null ; ingénieur : `out` = `raw` (pas de fonderie). `state` : 0 en
/// route, 1 récolte, 2 combat, 3 soute pleine (units::HV_*).
fn harvest_info(w: &World, s: usize) -> String {
    let c = &w.units.cold[s];
    let Some(&Order::Harvest { x, y }) = c.orders.first() else { return "null".into() };
    let Some((raw, out, cycle)) = crate::units::harvest_yield(w, w.units.owner[s], w.units.kind[s], x, y) else { return "null".into() };
    let need = cycle * 100;
    let mult = w.players[w.units.owner[s] as usize].res_mult.max(1) as u32;
    format!(
        "{{\"raw\":{},\"out\":{},\"x\":{},\"y\":{},\"state\":{},\"progress\":{},\"cycle\":{}}}",
        raw,
        out,
        x,
        y,
        c.timer,
        c.work as u64 * 1000 / need.max(1) as u64,
        need / mult
    )
}

pub fn map_info(w: &World) -> Vec<i32> {
    let m = &w.map;
    let mut out = vec![m.w, m.h, m.water_level as i32, m.starts.len() as i32];
    for &(x, y) in &m.starts {
        out.push(x);
        out.push(y);
    }
    out.push(m.spots.len() as i32);
    for s in &m.spots {
        out.extend_from_slice(&[s.kind as i32, s.x, s.y]);
    }
    // pureté de chaque gisement (% du rendement normal), dans le même ordre
    for s in &m.spots {
        out.push(if s.purity == 0 { 100 } else { s.purity as i32 });
    }
    // lacs de lave : nombre de suites, puis (début, longueur) de chaque suite de cases (voir lave::runs)
    out.extend(crate::lave::runs(m));
    out
}

/// Position visée par un ordre (sous-unités), si elle existe encore.
fn order_point(w: &World, s: usize, o: &Order) -> Option<(i32, i32)> {
    match *o {
        Order::Move { x, y, .. } | Order::Patrol { x, y, .. } | Order::AttackGround { x, y } | Order::Unload { x, y } | Order::Teleport { x, y } => Some((x, y)),
        Order::Build { kind, x, y, dir, .. } => {
            let (bw, bh) = crate::buildings::dims(kind, dir);
            Some((x * TILE + bw * TILE / 2, y * TILE + bh * TILE / 2))
        }
        Order::Attack { target } | Order::Assist { target } | Order::Reclaim { target } | Order::Load { target } | Order::Enter { target } | Order::Collect { target } | Order::Pickup { target } | Order::Tame { target } | Order::Sacrifice { target } | Order::Haul { site: target, .. } | Order::Tow { ark: target } | Order::Study { target } => w.ref_pos(target),
        Order::Jump { beacon } => w.ref_pos(beacon),
        Order::Face { .. } => None,
        Order::Gather => crate::chariots::gather_point(w, s),
        Order::Ferry { ax, ay, .. } => Some((ax, ay)),
        Order::Harvest { x, y } => Some((x * TILE + TILE / 2, y * TILE + TILE / 2)),
        Order::DeployAt { x, y, .. } => Some((x, y)),
        Order::LayMines { ax, ay, .. } => Some((ax, ay)),
        Order::PlantBeacon { x, y } => Some((x * TILE + TILE / 2, y * TILE + TILE / 2)),
        Order::PlaceRelay { x, y } | Order::PlaceGuard { x, y } => Some(((x + 1) * TILE, (y + 1) * TILE)),
        Order::Found { x, y } => Some(((x + 2) * TILE, (y + 2) * TILE)),
        Order::Fuse { x, y } => Some((x, y)),
        Order::Deliver { item } => crate::drones::deliver_target(w, s, item).map(|(_, st)| st.pos(w)),
    }
}

/// Files d'ordres des unités demandées (affichage avec Maj) :
/// pour chaque unité vivante : identifiant, x, y, nombre d'ordres n, puis n fois (code, x, y) ; un code + 128 marque un
/// point de départ (pas de trait depuis l'étape précédente : foyer d'un chariot de convoi).
pub fn unit_orders(w: &World, ids: &[u32]) -> Vec<i32> {
    let mut out = Vec::new();
    for &id in ids.iter().take(400) {
        let Some(s) = w.unit(id) else { continue };
        let mut pts: Vec<(u8, i32, i32)> = Vec::new();
        for o in w.units.cold[s].orders.iter() {
            // chariot de convoi : le trait part de son foyer (soute ou Arche ; code + 128 : point de départ, sans
            // trait depuis l'unité), puis va au bâtiment desservi
            if matches!(o, Order::Haul { .. } | Order::Gather) {
                if let Some((x, y)) = crate::chariots::home_point(w, s) {
                    pts.push((o.code() | 128, x, y));
                }
            }
            if let Some((x, y)) = order_point(w, s, o) {
                pts.push((o.code(), x, y));
            }
            // navette : les deux bouts (embarquement, puis débarquement)
            if let Order::Ferry { bx, by, .. } | Order::LayMines { bx, by, .. } = *o {
                pts.push((o.code(), bx, by));
            }
        }
        pts.truncate(32);
        out.extend_from_slice(&[id as i32, w.units.x[s], w.units.y[s], pts.len() as i32]);
        for (c, x, y) in pts {
            out.extend_from_slice(&[c as i32, x, y]);
        }
    }
    out
}

/// Postures de combat (fiche de sélection, voir postures.rs) : pour chaque référence demandée, la posture de l'unité
/// ou du bâtiment (0 à 3), -1 pour un bâtiment qui n'en prend pas (ni défense ni usine) ou une référence inconnue.
pub fn stances(w: &World, refs: &[u32]) -> Vec<i32> {
    refs.iter()
        .take(2000)
        .map(|&r| {
            if let Some(s) = w.unit(r) {
                crate::postures::unit_stance(w, s) as i32
            } else if let Some(b) = w.building(r) {
                let bb = &w.buildings[b];
                if crate::postures::building_takes(bb, crate::postures::STANCE_FIRE) {
                    (bb.stance & crate::postures::STANCE_MASK) as i32
                } else {
                    -1
                }
            } else {
                -1
            }
        })
        .collect()
}

/// Constructions prévues d'un joueur : ordres de construction pas encore commencés (pas de chantier
/// posé) et bâtiments à reconstruire, sans doublon (voir plans::plans_of). Par bâtiment : type, x, y (cases),
/// octet de direction (bits 0-1 : direction ; les autres, de la pose : remplacement, niveau, sorties).
pub fn planned_builds(w: &World, player: i32) -> Vec<i32> {
    if player < 0 || player as usize >= w.players.len() {
        return Vec::new();
    }
    let list = crate::plans::plans_of(w, player as u8);
    let mut out = Vec::with_capacity(list.len().min(2000) * 4);
    for (k, x, y, d) in list.into_iter().take(2000) {
        out.extend_from_slice(&[k as i32, x, y, d as i32]);
    }
    out
}
