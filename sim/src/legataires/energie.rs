//! Énergie des Anciens (docs/spec/races.md, « Énergie et curseurs ») : chaque seconde, la Cité dépense au plus son
//! débit (`debit`), dans la limite de sa réserve, entre quatre postes : bouclier, armes, production, recherche. Le
//! joueur règle la part de chacun (`Cite::cursors`, en ‰). Chaque poste reçoit sa part sans dépasser ce qu'il
//! demande ; ce qu'il n'utilise pas revient aux autres, au prorata de leurs curseurs (`split`).
//!
//! - Entretien (payé avant les postes, hors débit) : 1 E par seconde pour UPKEEP_UNIT_PRICE de prix de chaque unité
//!   en vie, UPKEEP_DALLE_PM millièmes d'E par seconde par dalle (`upkeep_pm`).
//! - Bouclier : la bulle de la Cité ne se recharge qu'ainsi, 1 E pour SHIELD_PER_E points, et coûte son entretien
//!   tant qu'elle est levée (1 E par seconde pour BUBBLE_UPKEEP points de maximum ; chaque E d'entretien qui manque lui
//!   ôte SHIELD_PER_E points). Percée, elle revient quand elle a regagné le quart de ses points.
//! - Armes : ARM_E E par seconde par canon qui a une cible (canon et antiaérien du centre, tourelles et batteries des
//!   dalles) ; avec une partie seulement, ils tirent tous moins vite (`Cite::fire_cut`, lu par `combat::unit_weapons`
//!   pour la Cité et les tourelles de ses dalles).
//! - Production : hangars au travail, chantier (croissance ou évolution) et réparation (1 E rend REPAIR_HP PV, à la coque et aux
//!   composants du cœur : `PARTS_PM`) ; les hangars et le chantier avancent à proportion de ce qu'ils reçoivent
//!   (`Cite::prod_cut`).
//! - Recherche : LAB_E E par seconde par laboratoire (`recherche`).
//! - Conversion (26 décembre 2026, `convert`) : un seul curseur signé par Cité (`Cite::conv`, de -CONV_STEPS à
//!   +CONV_STEPS dixièmes). Côté positif, les brûleurs de masse (`batiments::BRULEUR`) brûlent chacun au plus
//!   BRULEUR_M masse par seconde, qui donnent chacune BRULEUR_E énergie ; côté négatif, les synthétiseurs de masse
//!   (`batiments::SYNTHE`, recherche Synthèse de masse) font chacun au plus SYNTHE_M masse par seconde, pour SYNTH_E
//!   énergie chacune. Les deux sens sont à perte (BRULEUR_E < SYNTH_E) : un aller-retour ne crée rien. Avant, la Cité
//!   brûlait et synthétisait sans bâtiment (`MODE_BURN`, `MODE_SYNTH`) : ces modes n'ont plus d'effet.

use super::*;

/// Débit de la Cité : par seconde, au départ et par dalle ajoutée.
pub const DEBIT_BASE: i32 = 40;
pub const DEBIT_DALLE: i32 = 5;
/// Postes, dans l'ordre des curseurs.
pub const P_SHIELD: usize = 0;
pub const P_ARMS: usize = 1;
pub const P_PROD: usize = 2;
pub const P_RES: usize = 3;
/// Réglages enregistrés (‰ par poste) : Équilibre, Rempart, Feu, Chantier.
pub const PRESETS: [[u16; 4]; 4] = [[250, 250, 250, 250], [700, 200, 50, 50], [200, 600, 100, 100], [100, 100, 500, 300]];
/// Points de bulle par E (RECHARGE_PER_E avec Bulle à recharge rapide : `shield_per_e`) ; 8 jusqu'au 22 décembre 2026.
pub const SHIELD_PER_E: i32 = 2;
/// Entretien de la bulle levée : 1 E par seconde pour BUBBLE_UPKEEP points de bulle maximale.
pub const BUBBLE_UPKEEP: i32 = 1000;
/// Boucliers des autres unités des Anciens : points rechargés par E (payée sur le compte, une fois par seconde).
pub const UNIT_SHIELD_PER_E: i32 = 2;
/// Entretien (22 décembre 2026) : 1 E par seconde pour UPKEEP_UNIT_PRICE de prix (masse + énergie) d'une unité en vie,
/// et UPKEEP_DALLE_PM millièmes d'E par seconde pour une dalle. 750 depuis le 26 décembre 2026 (500 avant) : les prix
/// des unités ont monté de 50 %, l'entretien d'une unité ordinaire reste le même ; celui du croiseur et du vaisseau
/// amiral, plus chers encore, monte un peu.
pub const UPKEEP_UNIT_PRICE: i64 = 750;
pub const UPKEEP_DALLE_PM: i64 = 500;

/// Points de bulle par E de la Cité `s`.
pub fn shield_per_e(w: &World, s: usize) -> i32 {
    if has_rank(w.units.cold[s].mods, M_CITE_BULLE3) {
        RECHARGE_PER_E
    } else {
        SHIELD_PER_E
    }
}
/// E par seconde d'une tourelle qui a une cible.
pub const ARM_E: i32 = 2;
/// E par seconde des hangars au travail et du chantier ; PV rendus par E de réparation, E de réparation au plus.
pub const HANGAR_E: i32 = 5;
pub const WORKS_E: i32 = 5;
pub const REPAIR_HP: i32 = 5;
pub const REPAIR_MAX_E: i32 = 20;
/// Un composant abîmé du cœur regagne au plus PARTS_PM ‰ de ses PV par seconde, comme une unité dans le lien (lien::HEAL_PM), mais
/// au prix de la coque. Ils s'ajoutent aux REPAIR_MAX_E E de la coque.
pub const PARTS_PM: i32 = 10;
/// Brûler la masse, Synthèse sans bâtiment (sans effet depuis le brûleur et le synthétiseur de masse ; bits gardés
/// dans les sauvegardes, refusés par l'ordre).
pub const MODE_BURN: u8 = 1;
pub const MODE_SYNTH: u8 = 2;
/// Brûleur de masse : masse par seconde brûlée par brûleur à 100 %, énergie par masse. Synthétiseur de masse : masse
/// par seconde faite par synthétiseur à 100 %, énergie par masse. Paliers de chaque côté du curseur (10 : dixièmes).
pub const BRULEUR_M: i32 = 3;
pub const BRULEUR_E: i32 = 4;
pub const SYNTHE_M: i32 = 1;
pub const SYNTH_E: i32 = 20;
pub const CONV_STEPS: i32 = 10;
// un aller-retour doit perdre : 1 masse brûlée donne BRULEUR_E énergie, qui refont BRULEUR_E / SYNTH_E masse
const _: () = assert!(BRULEUR_E < SYNTH_E);

/// Débit de la Cité du joueur `p` (E par seconde).
pub fn debit(w: &World, p: u8) -> i32 {
    DEBIT_BASE + DEBIT_DALLE * stage(w, p)
}

/// Curseurs de la Cité (‰, 1 000 en tout) ; à zéro (état d'avant les curseurs), l'Équilibre.
pub fn cursors(c: &Cite) -> [u16; 4] {
    if c.cursors.iter().map(|&v| v as u32).sum::<u32>() == 0 {
        PRESETS[0]
    } else {
        c.cursors
    }
}

/// Curseurs demandés par le joueur, ramenés à 1 000 en tout (le reste de l'arrondi va au premier poste non nul).
pub fn normalize(v: [i32; 4]) -> [u16; 4] {
    let v = v.map(|x| x.clamp(0, 1000) as u32);
    let sum: u32 = v.iter().sum();
    if sum == 0 {
        return PRESETS[0];
    }
    let mut out = v.map(|x| (x * 1000 / sum) as u16);
    let rest = 1000 - out.iter().map(|&x| x as u32).sum::<u32>();
    if let Some(i) = (0..4).find(|&i| v[i] > 0) {
        out[i] += rest as u16;
    }
    out
}

/// Partage de `budget` entre les postes qui demandent `dem`, au prorata des curseurs `cur` : chacun au plus sa
/// demande ; ce qu'un poste laisse revient aux autres. Entiers, ordre fixe des postes.
pub fn split(budget: i32, dem: [i32; 4], cur: [u16; 4]) -> [i32; 4] {
    let mut got = [0i32; 4];
    let mut left = budget.max(0);
    for _ in 0..4 {
        let open: Vec<usize> = (0..4).filter(|&i| got[i] < dem[i]).collect();
        if open.is_empty() || left == 0 {
            return got;
        }
        // (postes à curseur nul : servis seulement avec ce que les autres laissent, à parts égales)
        let weights: Vec<i64> = open.iter().map(|&i| cur[i] as i64).collect();
        let wsum: i64 = weights.iter().sum();
        let mut given = 0;
        for (k, &i) in open.iter().enumerate() {
            let share = if wsum > 0 { (left as i64 * weights[k] / wsum) as i32 } else { left / open.len() as i32 };
            let g = share.min(dem[i] - got[i]);
            got[i] += g;
            given += g;
        }
        left -= given;
        if given == 0 {
            break;
        }
    }
    // reste de l'arrondi : un à un, dans l'ordre des postes
    for i in 0..4 {
        let g = left.min(dem[i] - got[i]).max(0);
        got[i] += g;
        left -= g;
    }
    got
}

/// Entretien de la bulle de la Cité `s` (E par seconde) : rien quand elle est percée.
pub fn bubble_upkeep(w: &World, s: usize) -> i32 {
    if w.units.cold[s].shield_down > 0 {
        return 0;
    }
    crate::ameliorations::unit_shield(w, s).1 / BUBBLE_UPKEEP
}

/// Entretien de la flotte et de la Cité du joueur `p`, en millièmes d'E par seconde : chaque unité des Anciens en vie
/// (sauf la Cité et ses bâtiments de dalle) pour son prix, et chaque dalle.
pub fn upkeep_pm(w: &World, p: u8) -> i64 {
    let mut pm = UPKEEP_DALLE_PM * stage(w, p) as i64;
    for s in 0..w.units.alive.len() {
        if w.units.alive[s] && w.units.owner[s] == p {
            pm += unit_upkeep_pm(w.units.kind[s]);
        }
    }
    pm
}

/// Entretien d'une unité de type `kind` (millièmes d'E par seconde) : son prix pour une unité des Anciens, rien pour
/// la Cité, une dalle ou une unité d'une autre race.
pub fn unit_upkeep_pm(kind: u16) -> i64 {
    let d = udef(kind);
    if d.race != RACE_LEGAT || is_cite(kind) || kind == U_L_DALLE {
        return 0;
    }
    1000 * d.cost.iter().map(|&(_, n)| n as i64).sum::<i64>() / UPKEEP_UNIT_PRICE
}

/// Entretien à payer cette seconde (E entières, le reste des millièmes réparti d'une seconde à l'autre sans état).
fn upkeep_due(pm: i64, sec: u32) -> i32 {
    let t = sec as i64;
    ((pm * (t + 1)) / 1000 - (pm * t) / 1000) as i32
}

/// Demandes de la seconde (E) de la Cité `s` (état `k`) : bouclier (entretien de la bulle compris), armes, production
/// (et sa part de réparation de la coque), recherche.
fn demands(w: &World, k: usize, s: usize) -> ([i32; 4], i32) {
    let p = w.units.owner[s];
    let c = &w.units.cold[s];
    let (_, max) = crate::ameliorations::unit_shield(w, s);
    let per = shield_per_e(w, s);
    let shield = ((max - c.shield).max(0) + per - 1) / per + bubble_upkeep(w, s);
    // armes : le canon et l'antiaérien du centre, et chaque canon des tourelles et batteries des dalles, s'ils ont une
    // cible
    let guns = c.wtarget.iter().filter(|&&t| t != NONE).count() as i32 + batiments::busy_guns(w, k);
    let arms = ARM_E * guns;
    // (canon à longue portée : CANON_E E par seconde quand il a une cible)
    let arms = arms + batiments::CANON_E * batiments::canons_aiming(w, s);
    // (hangars en pause : ils ne demandent rien)
    let busy = w.building(w.cites[k].dock.0).is_some_and(|b| !w.buildings[b].queue.is_empty() && !crate::buildings::paused(&w.buildings[b]));
    // (chaque chantier, évolution ou bâtiment de dalle, demande WORKS_E : plusieurs se partagent le poste)
    let works = if w.units.kind[s] == U_CITE { (c.mod_job != 0) as i32 + w.cites[k].jobs.len() as i32 } else { 0 };
    let repair = ((w.max_hp(s) - w.units.hp[s]).max(0) + REPAIR_HP - 1) / REPAIR_HP;
    let repair = repair.min(REPAIR_MAX_E);
    let parts = (composants::worn(w, s, PARTS_PM) + REPAIR_HP - 1) / REPAIR_HP;
    let prod = if busy { HANGAR_E } else { 0 } + WORKS_E * works + repair + parts;
    let res = super::recherche::demand(w, p);
    ([shield, arms, prod, res], repair)
}

/// Réglage de conversion de la Cité, ramené à -CONV_STEPS..=CONV_STEPS (positif : brûler, négatif : synthétiser).
pub fn conv_level(c: &Cite) -> i32 {
    (c.conv as i32).clamp(-CONV_STEPS, CONV_STEPS)
}

/// Capacité de la Cité `c` au réglage `level`, en dixièmes de masse par seconde : (masse brûlée, masse synthétisée),
/// l'une des deux à zéro.
pub fn conv_tenths(c: &Cite, level: i32) -> (i32, i32) {
    if level > 0 {
        (BRULEUR_M * batiments::count(c, batiments::BRULEUR) * level, 0)
    } else {
        (0, SYNTHE_M * batiments::count(c, batiments::SYNTHE) * -level)
    }
}

/// Part de la seconde `sec` d'un débit de `tenths` dixièmes par seconde (les dixièmes se répartissent d'une seconde à
/// l'autre, sans état).
fn tenths_due(tenths: i32, sec: u32) -> i32 {
    let t = tenths as i64;
    ((t * (sec as i64 + 1)) / 10 - (t * sec as i64) / 10) as i32
}

/// Conversion de la Cité `k` du joueur `p` la seconde `sec` : (masse brûlée, masse synthétisée), dans la limite du
/// compte et de la place pour ce qui est produit (rien n'est converti en pure perte).
pub fn conv_mass(w: &World, k: usize, p: u8, sec: u32) -> (i32, i32) {
    let (b, y) = conv_tenths(&w.cites[k], conv_level(&w.cites[k]));
    let pl = &w.players[p as usize];
    let burn = tenths_due(b, sec).min(pl.purse[MASSE as usize]).min((cap(w, p, ENERGIE) - pl.purse[ENERGIE as usize]) / BRULEUR_E).max(0);
    let synth = tenths_due(y, sec).min(pl.purse[ENERGIE as usize] / SYNTH_E).min(cap(w, p, MASSE) - pl.purse[MASSE as usize]).max(0);
    (burn, synth)
}

/// Brûleurs et synthétiseurs de la Cité `k` : ce qui est converti cette seconde quitte le compte, ce qui est produit y
/// entre.
pub fn convert(w: &mut World, k: usize, p: u8) {
    let (burn, synth) = conv_mass(w, k, p, w.tick / 20);
    if burn > 0 {
        w.players[p as usize].purse[MASSE as usize] -= burn;
        w.players[p as usize].consumed[MASSE as usize] += burn as u32;
        credit(w, p, ENERGIE, burn * BRULEUR_E);
    }
    if synth > 0 {
        w.players[p as usize].purse[ENERGIE as usize] -= synth * SYNTH_E;
        w.players[p as usize].consumed[ENERGIE as usize] += (synth * SYNTH_E) as u32;
        credit(w, p, MASSE, synth);
    }
}

/// Sauvegarde du format 63 : le réglage des brûleurs (dixièmes retirés, `burn_cut`) devient le côté brûlage du
/// curseur de conversion. Plus ancienne : curseur au milieu.
pub fn upgrade_conv(w: &mut World, version: u32) {
    for c in &mut w.cites {
        c.conv = if version == 63 { (CONV_STEPS - (c.burn_cut as i32).min(CONV_STEPS)) as i8 } else { 0 };
        c.burn_cut = 0;
    }
}

/// Une seconde d'énergie de la Cité `s` (état `k`), après le revenu du cœur et le prix du vol.
pub fn second(w: &mut World, k: usize, s: usize) {
    let p = w.units.owner[s];
    convert(w, k, p);
    // entretien de la flotte et des dalles, payé avant tout le reste
    let due = upkeep_due(upkeep_pm(w, p), w.tick / 20);
    let paid = due.min(w.players[p as usize].purse[ENERGIE as usize]).max(0);
    w.players[p as usize].purse[ENERGIE as usize] -= paid;
    w.players[p as usize].consumed[ENERGIE as usize] += paid as u32;
    let budget = debit(w, p).min(w.players[p as usize].purse[ENERGIE as usize]);
    let (dem, repair) = demands(w, k, s);
    let got = split(budget, dem, cursors(&w.cites[k]));
    let spent: i32 = got.iter().sum();
    let pl = &mut w.players[p as usize];
    pl.purse[ENERGIE as usize] -= spent;
    pl.consumed[ENERGIE as usize] += spent as u32;
    // bouclier : percé, il remonte sans protéger jusqu'au quart de ses points
    let (_, max) = crate::ameliorations::unit_shield(w, s);
    let surging = super::pouvoirs::surging(w, s);
    let per = shield_per_e(w, s);
    let upkeep = bubble_upkeep(w, s);
    {
        let c = &mut w.units.cold[s];
        // entretien de la bulle d'abord : chaque E qui manque lui coûte autant de points qu'une E en rend
        let left = got[P_SHIELD] - upkeep;
        if left < 0 {
            c.shield = (c.shield + left * per).max(0);
        }
        // (surcharge en cours : la bulle garde ce qui dépasse son maximum, voir pouvoirs.rs)
        if c.shield < max {
            c.shield = (c.shield + left.max(0) * per).min(max);
        } else if !surging {
            c.shield = max;
        }
        // (sans émetteur, `max` est nul : elle reste percée)
        if c.shield_down > 0 && max > 0 && c.shield >= max / 4 {
            c.shield_down = 0;
        }
    }
    let pm = |g: i32, d: i32| if d <= 0 { 1000 } else { (g * 1000 / d) as u16 };
    let fire = pm(got[P_ARMS], dem[P_ARMS]);
    let prod = pm(got[P_PROD], dem[P_PROD]);
    // réparation : sa part de l'énergie de production
    let heal = repair * prod as i32 / 1000 * REPAIR_HP;
    if heal > 0 {
        let max_hp = w.max_hp(s);
        w.units.hp[s] = (w.units.hp[s] + heal).min(max_hp);
    }
    composants::mend(w, s, PARTS_PM * prod as i32, 1_000_000);
    super::recherche::feed(w, p, got[P_RES]);
    let c = &mut w.cites[k];
    c.fire_cut = 1000 - fire.min(1000);
    c.prod_cut = 1000 - prod.min(1000);
    c.got = got;
    c.dem = dem;
}

/// Avancée régulière à `pm` ‰ : vrai pour `pm` ticks sur 1 000.
fn pm_tick(tick: u32, pm: u64) -> bool {
    if pm >= 1000 {
        return true;
    }
    let t = tick as u64;
    (t * pm) / 1000 != (t.wrapping_sub(1) * pm) / 1000
}

/// La Cité `s` tire à la cadence permise par son énergie : vrai si ses canons avancent ce tick.
pub fn guns_tick(w: &World, s: usize) -> bool {
    cite_of(w, s).is_none_or(|i| pm_tick(w.tick, 1000 - w.cites[i].fire_cut.min(1000) as u64))
}

/// Le chantier de la Cité `s` (croissance, évolution) avance-t-il ce tick (part de la production reçue) ?
pub fn works_tick(w: &World, s: usize) -> bool {
    cite_of(w, s).is_none_or(|i| pm_tick(w.tick, 1000 - w.cites[i].prod_cut.min(1000) as u64))
}

/// Part (‰) de ce que la production demande qu'elle reçoit : hangars et chantier de la Cité du joueur `p`.
pub fn prod_pm(w: &World, p: u8) -> u32 {
    let Some(s) = w.players.get(p as usize).and_then(|pl| w.unit(pl.commander)) else { return 1000 };
    cite_of(w, s).map_or(1000, |i| 1000 - w.cites[i].prod_cut.min(1000) as u32)
}
