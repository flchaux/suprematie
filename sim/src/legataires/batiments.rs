//! Bâtiments des dalles de la Cité des Anciens (docs/spec/races.md, « Croissance ») : une dalle d'extension pousse
//! vide (croissance.rs) ; le joueur choisit ensuite ce qu'il y bâtit, depuis la fiche de la dalle (`Cite::slots`). Un
//! bâtiment se paie au fil du chantier sur le compte (debit.rs), se bâtit comme une dalle (Cité posée, au rythme de la
//! part d'énergie que reçoit le poste Production) et se démolit : un chantier annulé rend ce qui en est payé, un
//! bâtiment démoli la moitié. Plusieurs chantiers à la fois, un par dalle vide (22 décembre 2026, demandé : « il faut
//! pouvoir construire plusieurs bâtiments à la fois ») : chacun demande WORKS_E au poste Production, si bien qu'ils se
//! partagent son énergie et le compte, dans l'ordre où ils ont été lancés (`Cite::jobs`).
//!
//! Effets, par bâtiment fini :
//! - hangars : fabrication +25 %, et une dalle de hangars de plus pour les unités qui en demandent ;
//! - tourelle de défense : une tourelle qui tire seule depuis sa dalle (`guns`), une bulle plus forte, deux drones de
//!   plus au stock ;
//! - laboratoire : un laboratoire, du revenu au cœur et de la réserve d'énergie ;
//! - réacteur : bien plus de revenu au cœur, sans laboratoire ;
//! - silo : réserve de masse, et des collecteurs plus rapides ;
//! - batterie antiaérienne : deux antiaériens, qui tirent depuis sa dalle ;
//! - forge à drones (recherche Drones, trois au plus) : fabrication des drones plus rapide, six drones de plus au stock ;
//! - anneaux (recherche Anneaux, un seul) : les plateformes d'anneaux se relient aux hangars de la Cité à toute
//!   distance, et se rechargent deux fois plus vite ;
//! - dock amiral (recherche Vaisseau amiral, un seul) : les hangars peuvent fabriquer le vaisseau amiral ;
//! - canon à longue portée (recherche Canon à longue portée, deux au plus) : son bâtiment-cible tire lui-même (arme
//!   W_L_CANON_LONG, sol, de 12 à 55 cases), à la cadence que le poste Armes permet, CANON_E E par seconde quand il a
//!   une cible ;
//! - brûleur de masse (sans recherche, sans limite) : brûle de la masse du compte en énergie, au réglage de la Cité
//!   (`Cite::conv`, côté positif ; energie.rs, `convert`) ;
//! - synthétiseur de masse (recherche Synthèse de masse, sans limite) : fait de la masse avec l'énergie du compte, au
//!   même réglage (côté négatif).
//!
//! La dalle seule donne ses points de vie, sa réserve de masse et deux cases de lien.
//!
//! Cible (21 décembre 2026) : chaque bâtiment fini est aussi une unité à part (`U_L_DALLE`, liste `Cite::slab_units`),
//! posée sur sa dalle, que l'ennemi vise et détruit comme une autre. Elle suit la Cité (place tournée avec elle, en
//! vol avec elle), ne bouge pas, et se répare dans le lien. Celle d'une tourelle ou d'une batterie est une arme à part
//! entière (`fire`) : elle choisit sa cible, tire depuis sa dalle et tourne sa tête vers sa cible. Détruite, la dalle redevient vide (le bâtiment est
//! perdu, rien n'est rendu) ; démolie ou la Cité morte, elle disparaît sans mort. La bulle de la Cité la protège quand
//! elle est dans son rayon (niveau de la bulle : un rang de dalles par niveau, `BUBBLE_R`).

use super::*;

/// Bâtiments d'une dalle (`Cite::slots`).
pub const VIDE: u8 = 0;
pub const HANGARS: u8 = 1;
pub const DEFENSE: u8 = 2;
pub const SAVOIR: u8 = 3;
pub const REACTEUR: u8 = 4;
pub const SILO: u8 = 5;
pub const FLAK: u8 = 6;
pub const FORGE: u8 = 7;
pub const ANNEAUX: u8 = 8;
pub const DOCK: u8 = 9;
pub const CANON: u8 = 10;
pub const BRULEUR: u8 = 11;
pub const SYNTHE: u8 = 12;
/// Nombre de sortes de bâtiments (4 bits par dalle dans le tampon de rendu : 15 au plus).
pub const KINDS: u8 = 12;

/// Actions de l'ordre `O_CITE` : bâtir (a : dalle, de 0 ; b : bâtiment), démolir ou annuler (a : dalle).
pub const CITE_BUILD: i32 = 11;
pub const CITE_RAZE: i32 = 12;

/// Prix (masse, énergie), durée (secondes), recherche demandée (0 : aucune) et nombre permis par Cité (0 : sans
/// limite) de chaque bâtiment, dans l'ordre de leurs numéros (HANGARS à SYNTHE).
pub const COSTS: [[(u8, u16); 2]; KINDS as usize] = [
    [(MASSE, 120), (ENERGIE, 240)],
    [(MASSE, 150), (ENERGIE, 300)],
    [(MASSE, 120), (ENERGIE, 360)],
    [(MASSE, 150), (ENERGIE, 300)],
    [(MASSE, 100), (ENERGIE, 200)],
    [(MASSE, 180), (ENERGIE, 300)],
    [(MASSE, 150), (ENERGIE, 300)],
    [(MASSE, 120), (ENERGIE, 300)],
    [(MASSE, 400), (ENERGIE, 800)],
    [(MASSE, 250), (ENERGIE, 500)],
    [(MASSE, 120), (ENERGIE, 240)],
    [(MASSE, 150), (ENERGIE, 300)],
];
pub const SECS: [u16; KINDS as usize] = [20, 25, 25, 25, 20, 25, 25, 25, 60, 40, 20, 25];
pub const TECH: [u8; KINDS as usize] = [0, 0, 0, 0, 0, 0, T_L_AIGUILLES, T_L_ANNEAUX, T_L_AMIRAL, T_L_CANON_LONG, 0, T_L_SYNTHESE];
pub const MAX: [i32; KINDS as usize] = [0, 0, 0, 0, 0, 0, super::munitions::FORGES_MAX, 1, 1, 2, 0, 0];
/// Énergie par seconde (poste Armes) d'un canon à longue portée qui a une cible.
pub const CANON_E: i32 = 4;
/// Effets : énergie par seconde du réacteur, réserve de masse et vitesse des collecteurs (%) par silo, antiaériens par
/// batterie.
pub const REACTEUR_E: i32 = 8;
pub const SILO_MASSE: i32 = 750;
pub const SILO_PCT: u32 = 10;
pub const FLAK_AA: usize = 2;
/// Bâtiment de dalle détruit : [joueur, x, y, bâtiment].
pub const EV_CITE_SLOT_LOST: i32 = 133;

/// Centre de chaque dalle (stades 1 à 36) dans le repère de la Cité, en sous-unités (x à droite, z vers l'avant) :
/// la place que le modèle lui donne (`extPlace` d'assets/models/legataires.ts) à la taille de la Cité en jeu (2,484 cases
/// par unité du modèle). Contrôlé par packages/client/test/citeSlabs.test.ts.
pub const SLAB_POS: [(i32, i32); 36] = [
    (648, 1122), (-648, -1122), (1296, 0), (-1296, 0), (648, -1122), (-648, 1122),
    (1079, 1868), (-1079, -1868), (2157, 0), (-2157, 0), (1079, -1868), (-1079, 1868),
    (1465, 2538), (-1465, -2538), (2930, 0), (-2930, 0), (1465, -2538), (-1465, 2538),
    (0, 1726), (0, -1726), (1495, 863), (-1495, -863), (1495, -863), (-1495, 863),
    (0, 2544), (0, -2544), (2203, 1272), (-2203, -1272), (2203, -1272), (-2203, 1272),
    (0, 3317), (0, -3317), (2873, 1659), (-2873, -1659), (2873, -1659), (-2873, 1659),
];

/// Prix du bâtiment `kind` (1 à KINDS).
pub fn cost(kind: u8) -> &'static [(u8, u16)] {
    &COSTS[(kind - 1) as usize]
}

/// Ticks de chantier du bâtiment `kind` pour le joueur `p`.
pub fn ticks(w: &World, p: u8, kind: u8) -> u16 {
    let mult = w.players.get(p as usize).map_or(100, |pl| pl.build_mult).max(1) as u32;
    (SECS[(kind - 1) as usize] as u32 * 2000 / mult).clamp(1, u16::MAX as u32) as u16
}

/// Bâtiments `kind` finis de la Cité `c`.
pub fn count(c: &Cite, kind: u8) -> i32 {
    c.slots.iter().filter(|&&v| v == kind).count() as i32
}

/// Chantier de dalle (`Cite::jobs`) : dalle (de 0), bâtiment, ticks de travail faits.
#[inline]
pub fn job(slot: usize, kind: u8, work: u16) -> u32 {
    slot as u32 & 0xff | (kind as u32) << 8 | (work as u32) << 16
}

/// Parties d'un chantier de dalle : dalle (de 0), bâtiment, ticks de travail faits.
#[inline]
pub fn job_parts(j: u32) -> (usize, u8, u16) {
    ((j & 0xff) as usize, (j >> 8) as u8, (j >> 16) as u16)
}

/// Rang dans `Cite::jobs` du chantier de la dalle `slot`.
pub fn job_on(c: &Cite, slot: usize) -> Option<usize> {
    c.jobs.iter().position(|&j| job_parts(j).0 == slot)
}

/// Chantiers de bâtiment `kind` en cours sur la Cité `c`.
pub fn jobs_of(c: &Cite, kind: u8) -> i32 {
    c.jobs.iter().filter(|&&j| job_parts(j).1 == kind).count() as i32
}

/// Sauvegarde d'avant le format 57 : le chantier unique (`job_slot`, `job_kind`, `job_work`) devient le premier de
/// la liste des chantiers.
pub fn upgrade_jobs(w: &mut World) {
    for c in &mut w.cites {
        if c.job_slot != 0 {
            c.jobs = vec![job(c.job_slot as usize - 1, c.job_kind, c.job_work)];
        }
        c.job_slot = 0;
        c.job_kind = 0;
        c.job_work = 0;
    }
}

/// Bâtiments finis de la Cité `c` : hangars, défense, savoir.
pub fn counts(c: &Cite) -> (i32, i32, i32) {
    (count(c, HANGARS), count(c, DEFENSE), count(c, SAVOIR))
}

/// Bâtiments `kind` finis de la Cité `s`.
pub fn n_unit(w: &World, s: usize, kind: u8) -> i32 {
    cite_of(w, s).map_or(0, |i| count(&w.cites[i], kind))
}

/// Vrai si la Cité du joueur `p` a une chambre d'anneaux finie.
pub fn chamber(w: &World, p: u8) -> bool {
    n_player(w, p, ANNEAUX) > 0
}

/// Vrai si la Cité du joueur `p` a un dock amiral fini.
pub fn dock(w: &World, p: u8) -> bool {
    n_player(w, p, DOCK) > 0
}

/// Bâtiments `kind` finis de la Cité du joueur `p`.
pub fn n_player(w: &World, p: u8, kind: u8) -> i32 {
    lien::cite(w, p).map_or(0, |s| n_unit(w, s, kind))
}

/// Bâtiments finis de la Cité `s` (aucun sans état).
pub fn of_unit(w: &World, s: usize) -> (i32, i32, i32) {
    cite_of(w, s).map_or((0, 0, 0), |i| counts(&w.cites[i]))
}

/// Bâtiments finis de la Cité du joueur `p`.
pub fn of_player(w: &World, p: u8) -> (i32, i32, i32) {
    w.players.get(p as usize).and_then(|pl| w.unit(pl.commander)).filter(|&s| is_cite(w.units.kind[s])).map_or((0, 0, 0), |s| of_unit(w, s))
}

/// Une dalle vient de pousser sur la Cité `s` : une dalle vide de plus pour chaque stade gagné.
pub fn sync(w: &mut World, s: usize) {
    let n = stage_of(w.units.cold[s].mods).max(0) as usize;
    if let Some(i) = cite_of(w, s) {
        let v = &mut w.cites[i].slots;
        if v.len() < n {
            v.resize(n, VIDE);
        }
    }
}

/// Fixe les dalles de la Cité `s` et leurs bâtiments, finis (tests, scènes) : autant de stades que de dalles.
pub fn set_slots(w: &mut World, s: usize, slots: &[u8]) {
    set_stage(&mut w.units.cold[s].mods, slots.len() as i32);
    if cite_of(w, s).is_none() {
        cite_added(w, s);
    }
    if let Some(i) = cite_of(w, s) {
        w.cites[i].slots = slots.to_vec();
    }
}

/// Dalles des `n` premiers stades, bâties comme avant le format 49 : deux hangars, deux défenses, deux laboratoires
/// par cercle (tests, scènes, anciennes sauvegardes).
pub fn classic(n: usize) -> Vec<u8> {
    (0..n).map(|j| HANGARS + (j % 6 / 2) as u8).collect()
}

/// Ordres de bâtiment ; faux si l'action n'en est pas un.
pub fn order(w: &mut World, k: usize, s: usize, a: i32, args: [i32; 4]) -> bool {
    match a {
        CITE_BUILD => {
            build(w, k, s, args[0], args[1]);
        }
        CITE_RAZE => raze(w, k, s, args[0]),
        _ => return false,
    }
    true
}

/// Lance le bâtiment `kind` sur la dalle `slot` (vide, déjà poussée, sans chantier) ; vrai si lancé. Les chantiers en
/// cours comptent dans le nombre permis.
pub fn build(w: &mut World, k: usize, s: usize, slot: i32, kind: i32) -> bool {
    sync(w, s);
    let c = &w.cites[k];
    if !(HANGARS as i32..=KINDS as i32).contains(&kind) || slot < 0 || slot as usize >= c.slots.len() || c.slots[slot as usize] != VIDE || job_on(c, slot as usize).is_some() || c.jobs.len() >= c.slots.len() {
        return false;
    }
    let i = (kind - 1) as usize;
    let max = MAX[i];
    if max > 0 && count(c, kind as u8) + jobs_of(c, kind as u8) >= max {
        return false;
    }
    let p = w.units.owner[s];
    if TECH[i] != 0 && !w.players[p as usize].has_tech(TECH[i]) {
        return false;
    }
    // décombres d'un bâtiment détruit sur cette dalle : le joueur est prévenu du temps qui reste
    let left = debris_left(w, k, slot as usize);
    if left > 0 {
        let (x, y) = slab_pos(w, s, slot as usize);
        w.ev(crate::world::EV_DEBRIS, p as i32, x, y, left.div_ceil(20) as i32);
        return false;
    }
    // (payé au fil du chantier : debit.rs)
    w.cites[k].jobs.push(job(slot as usize, kind as u8, 0));
    true
}

/// Ticks avant que la dalle `slot` de la Cité `k` puisse être rebâtie (0 : tout de suite ; voir `units_tick`).
pub fn debris_left(w: &World, k: usize, slot: usize) -> u32 {
    w.cites[k].slab_debris.get(slot).map_or(0, |&t| t.saturating_sub(w.tick))
}

/// Démolit le bâtiment de la dalle `slot` (la moitié de son prix revient), ou annule son chantier (tout revient).
fn raze(w: &mut World, k: usize, s: usize, slot: i32) {
    let p = w.units.owner[s];
    let c = &mut w.cites[k];
    if slot < 0 {
        return;
    }
    let kind = if let Some(j) = job_on(c, slot as usize) {
        let (_, kind, work) = job_parts(c.jobs.remove(j));
        // chantier annulé : ce qui en est payé revient (debit.rs)
        let need = ticks(w, p, kind) as u32;
        super::debit::give_back(w, p, cost(kind), work as u32, need);
        return;
    } else if let Some(v) = c.slots.get_mut(slot as usize).filter(|v| **v != VIDE) {
        let kind = *v;
        *v = VIDE;
        kind
    } else {
        return;
    };
    for &(it, n) in cost(kind) {
        refund(w, p, it, n as i32 / 2);
    }
    cap_shield(w, s);
}

/// Moins de défense : la bulle de la Cité `s` ne garde pas plus que son nouveau maximum.
fn cap_shield(w: &mut World, s: usize) {
    let max = crate::ameliorations::unit_shield(w, s).1;
    let c = &mut w.units.cold[s];
    c.shield = c.shield.min(max);
}

/// Place (sous-unités) du bâtiment de la dalle `slot` (de 0) de la Cité `s` : son décalage tourné comme la Cité (le
/// rendu tourne le modèle de π/2 − orientation), dans la carte.
pub fn slab_pos(w: &World, s: usize, slot: usize) -> (i32, i32) {
    let (lx, lz) = SLAB_POS[slot.min(SLAB_POS.len() - 1)];
    let f = w.units.facing[s];
    let (sn, cs, one) = (w.trig.sin(f) as i64, w.trig.cos(f) as i64, crate::fixed::TRIG_ONE as i64);
    let x = w.units.x[s] + ((lx as i64 * sn + lz as i64 * cs) / one) as i32;
    let y = w.units.y[s] + ((lz as i64 * sn - lx as i64 * cs) / one) as i32;
    (x.clamp(0, w.map.w * TILE - 1), y.clamp(0, w.map.h * TILE - 1))
}

/// Un tick des bâtiments-cibles de la Cité `s` (état `k`) : un par bâtiment fini, posé sur sa dalle et tourné avec la
/// Cité ; celui qui a été détruit vide sa dalle ; celui d'une dalle vide (démolie) disparaît.
pub fn units_tick(w: &mut World, k: usize, s: usize) {
    let n = w.cites[k].slots.len();
    if w.cites[k].slab_units.len() < n {
        w.cites[k].slab_units.resize(n, NONE);
    }
    let owner = w.units.owner[s];
    let host = w.cites[k].unit;
    let air = w.units.kind[s] == U_CITE_VOL;
    let facing = w.units.facing[s];
    for j in 0..n {
        let kind = w.cites[k].slots[j];
        let id = w.cites[k].slab_units[j];
        let live = w.unit(id).filter(|&u| w.units.kind[u] == U_L_DALLE);
        if id != NONE && live.is_none() {
            // détruit : la dalle redevient vide, le bâtiment est perdu
            w.cites[k].slab_units[j] = NONE;
            if kind != VIDE {
                w.cites[k].slots[j] = VIDE;
                // décombres : rien ne se rebâtit sur cette dalle avant buildings::DEBRIS_TICKS
                let until = w.tick + crate::buildings::DEBRIS_TICKS;
                let c = &mut w.cites[k];
                if c.slab_debris.len() < n {
                    c.slab_debris.resize(n, 0);
                }
                c.slab_debris[j] = until;
                let (x, y) = slab_pos(w, s, j);
                w.ev(EV_CITE_SLOT_LOST, owner as i32, x, y, kind as i32);
                cap_shield(w, s);
            }
            composants::prune(w, s);
            continue;
        }
        let (x, y) = slab_pos(w, s, j);
        match (kind != VIDE, live) {
            (true, None) => {
                let uid = w.spawn_unit(U_L_DALLE, owner, x, y);
                let u = slot_of(uid);
                let c = &mut w.units.cold[u];
                c.parent = host;
                c.flip = air;
                w.units.facing[u] = facing;
                w.cites[k].slab_units[j] = uid;
            }
            (false, Some(u)) => {
                crate::transhumants::vanish(w, u);
                w.cites[k].slab_units[j] = NONE;
                composants::prune(w, s);
            }
            (true, Some(u)) => {
                w.units.px[u] = w.units.x[u];
                w.units.py[u] = w.units.y[u];
                w.units.x[u] = x;
                w.units.y[u] = y;
                w.units.facing[u] = facing;
                w.units.cold[u].flip = air;
                w.units.cold[u].orders.clear();
            }
            (false, None) => {}
        }
    }
}

/// La Cité de l'état `k` n'est plus : ses bâtiments-cibles disparaissent avec elle (sans mort ni épave).
pub fn units_gone(w: &mut World, k: usize) {
    for id in std::mem::take(&mut w.cites[k].slab_units) {
        if let Some(u) = w.unit(id).filter(|&u| w.units.kind[u] == U_L_DALLE) {
            crate::transhumants::vanish(w, u);
        }
    }
}

/// Bâtiment-cible de la dalle `slot` de la Cité `s` : son unité, s'il y en a une.
pub fn slab_unit(w: &World, s: usize, slot: usize) -> Option<usize> {
    let i = cite_of(w, s)?;
    w.cites[i].slab_units.get(slot).and_then(|&id| w.unit(id)).filter(|&u| w.units.kind[u] == U_L_DALLE)
}

/// La dalle `slot` de la Cité `s` est-elle dans le rayon de sa bulle (son centre) ? La bulle peut être percée : ses
/// points sont dans la fiche de la Cité.
pub fn covered(w: &World, s: usize, slot: usize) -> bool {
    let r = crate::ameliorations::unit_shield(w, s).0 * TILE;
    let (x, y) = slab_pos(w, s, slot);
    r > 0 && crate::fixed::dist2(x, y, w.units.x[s], w.units.y[s]) <= r as i64 * r as i64
}

/// Cité d'un bâtiment-cible `u` (sa case), si elle vit.
pub fn host_of(w: &World, u: usize) -> Option<usize> {
    w.unit(w.units.cold[u].parent).filter(|&s| is_cite(w.units.kind[s]))
}

/// Dalle (de 0) du bâtiment-cible `u` et état de sa Cité, si elle vit.
pub fn slot_of_unit(w: &World, u: usize) -> Option<(usize, usize)> {
    let s = host_of(w, u)?;
    let k = cite_of(w, s)?;
    let id = w.unit_id(u);
    let j = w.cites[k].slab_units.iter().position(|&v| v == id)?;
    Some((k, j))
}

/// Armes du bâtiment `kind` d'une dalle, tirées depuis sa dalle (21 décembre 2026, demandé : « chaque tourelle est une
/// arme à part entière qui tire ») : la tourelle de défense, un canon contre le sol et les avions ; la batterie
/// antiaérienne, FLAK_AA antiaériens ; le canon à longue portée, le sien (W_L_CANON_LONG). Les autres n'en ont pas.
pub fn guns(kind: u8) -> &'static [u8] {
    const TOURELLE: [u8; 1] = [W_CITE_TOURELLE];
    const BATTERIE: [u8; FLAK_AA] = [34; FLAK_AA];
    const LONG: [u8; 1] = [W_L_CANON_LONG];
    match kind {
        DEFENSE => &TOURELLE,
        FLAK => &BATTERIE,
        CANON => &LONG,
        _ => &[],
    }
}

/// Armes des bâtiments de dalle pour le client (`GameData.citeGuns`) : par bâtiment (1 à KINDS, rangés de 0), ses
/// armes ; améliorations d'armes de la Cité : dégâts et recharge (%), et chaque arme de la Cité avec son arme à longue
/// portée.
pub fn guns_json() -> String {
    let slab: Vec<String> = (1..=KINDS).map(|k| format!("[{}]", guns(k).iter().map(|x| x.to_string()).collect::<Vec<_>>().join(","))).collect();
    let long: Vec<String> = [W_CITE_CANON, W_CITE_AA, W_CITE_TOURELLE, 34].iter().map(|&x| format!("[{},{}]", x, super::long_weapon(x))).collect();
    format!("{{\"slab\":[{}],\"dmgPct\":{},\"cdPct\":{},\"long\":[{}]}}", slab.join(","), CANONS_PCT, CADENCE_PCT, long.join(","))
}

/// Armes du bâtiment-cible `u` (Canons à longue portée de sa Cité compris) dans `v` ; renvoie leur nombre.
pub fn unit_guns(w: &World, u: usize, v: &mut [u8]) -> usize {
    let Some((k, j)) = slot_of_unit(w, u) else { return 0 };
    let g = guns(w.cites[k].slots.get(j).copied().unwrap_or(VIDE));
    let mods = super::gun_mods(w, u);
    let n = g.len().min(v.len());
    for i in 0..n {
        v[i] = cite_weapon(mods, g[i]);
    }
    n
}

/// Un tick du bâtiment-cible `u` : une tourelle ou une batterie vise et tire d'elle-même, depuis sa dalle, sur la cible
/// imposée à sa Cité si elle l'atteint (`combat::unit_weapons` ; sa Cité lui donne énergie, posture et améliorations d'armes).
pub fn fire(w: &mut World, u: usize) {
    let Some(s) = host_of(w, u) else { return };
    let forced = match w.units.cold[s].orders.first() {
        Some(Order::Attack { target }) => *target,
        _ => NONE,
    };
    crate::combat::unit_weapons(w, u, forced);
}

/// Bits 16 à 31 du mot 6 d'un bâtiment-cible dans le tampon de rendu (`slabWord` de packages/shared/src/render.ts) :
/// sa dalle (de 0, 6 bits), puis l'angle de la tête de sa tourelle sur 10 bits (1/1 024 de tour ; 0 : elle n'a encore
/// rien visé, au repos vers le bout de sa dalle ; les sauvegardes d'avant y gardaient la dalle, toujours sous 64).
pub fn view_word(w: &World, u: usize) -> i32 {
    let j = slot_of_unit(w, u).map_or(0, |(_, j)| j as i32);
    (j & 63) | ((w.units.cold[u].turret >> 6) as i32) << 6
}

/// Armes des tourelles et batteries des dalles de la Cité (état `k`) qui ont une cible : une par canon, pour le poste
/// Armes (le canon à longue portée a son prix : CANON_E, `canons_aiming`).
pub fn busy_guns(w: &World, k: usize) -> i32 {
    let c = &w.cites[k];
    let mut n = 0;
    for (j, &id) in c.slab_units.iter().enumerate() {
        let kind = c.slots.get(j).copied().unwrap_or(VIDE);
        let g = guns(kind).len();
        if g == 0 || kind == CANON {
            continue;
        }
        if let Some(u) = w.unit(id).filter(|&u| w.units.kind[u] == U_L_DALLE) {
            if crate::combat::has_target(w, u) {
                n += g as i32;
            }
        }
    }
    n
}

/// Un tick des chantiers de bâtiment de la Cité `s` (état `k`) : posée, chacun avance à la part de la production
/// reçue, dans l'ordre où ils ont été lancés ; chacun se paie sur le compte, et attend quand le compte est vide.
pub fn tick(w: &mut World, k: usize, s: usize) {
    if w.cites[k].jobs.is_empty() || w.units.kind[s] != U_CITE || !energie::works_tick(w, s) {
        return;
    }
    let p = w.units.owner[s];
    let mut j = 0;
    while j < w.cites[k].jobs.len() {
        let (slot, kind, work) = job_parts(w.cites[k].jobs[j]);
        let need = ticks(w, p, kind);
        // chaque tick se paie sur le compte ; à vide, le chantier attend (debit.rs)
        if super::debit::advance(w, p, cost(kind), work as u32, work as u32 + 1, need as u32) == work as u32 && work < need {
            j += 1;
            continue;
        }
        let work = work + 1;
        let c = &mut w.cites[k];
        if work < need {
            c.jobs[j] = job(slot, kind, work);
            j += 1;
            continue;
        }
        c.jobs.remove(j);
        if slot < c.slots.len() {
            c.slots[slot] = kind;
        }
    }
}

/// Bâtiment de la dalle du bâtiment-cible `u` (VIDE : pas un bâtiment-cible, ou sa Cité n'est plus).
pub fn slab_kind(w: &World, u: usize) -> u8 {
    if w.units.kind[u] != U_L_DALLE {
        return VIDE;
    }
    slot_of_unit(w, u).and_then(|(k, j)| w.cites[k].slots.get(j).copied()).unwrap_or(VIDE)
}

/// Le bâtiment-cible `u` est un canon à longue portée : il tire lui-même.
#[inline]
pub fn is_canon(w: &World, u: usize) -> bool {
    slab_kind(w, u) == CANON
}

/// Canons à longue portée de la Cité `s` qui ont une cible (poste Armes).
pub fn canons_aiming(w: &World, s: usize) -> i32 {
    let Some(i) = cite_of(w, s) else { return 0 };
    let c = &w.cites[i];
    (0..c.slots.len()).filter(|&j| c.slots[j] == CANON).filter_map(|j| slab_unit(w, s, j)).filter(|&u| w.units.cold[u].wtarget[0] != NONE).count() as i32
}

/// Drapeau (troisième mot) d'une entrée de bâtiments de dalle dans la liste des améliorations du tampon de rendu
/// (`CITE_VIEW_FLAG` de packages/shared/src/render.ts) ; huit dalles par entrée, quatre bits chacune.
pub const VIEW_FLAG: u32 = 1 << 30;
pub const VIEW_SLOTS: usize = 8;
/// Sous VIEW_FLAG : une entrée par chantier de bâtiment en cours ([identifiant, dalle | bâtiment << 8 | avancement ‰ << 16,
/// VIEW_FLAG | VIEW_JOB] ; `CITE_VIEW_JOB` de packages/shared/src/render.ts), pour le montrer comme un chantier.
pub const VIEW_JOB: u32 = 1 << 8;
/// Sous VIEW_FLAG : améliorations de la Cité au-delà du cinquième emplacement ([identifiant, emplacements 5 à 7, un octet
/// chacun, VIEW_FLAG | VIEW_MODS] ; `CITE_VIEW_MODS` de packages/shared/src/render.ts) : l'entrée commune n'en porte que cinq.
pub const VIEW_MODS: u32 = 1 << 9;

/// Entrées de rendu des bâtiments de dalle : pour chaque Cité, par groupe de huit dalles, [identifiant, quatre bits
/// par dalle, VIEW_FLAG | rang du groupe] ; renvoie leur nombre.
pub fn view_words(w: &World, out: &mut Vec<i32>) -> i32 {
    let mut n = 0;
    for c in &w.cites {
        let Some(s) = w.unit(c.unit) else { continue };
        if !w.units.alive[s] || w.units.cold[s].carried_by != NONE {
            continue;
        }
        for (g, chunk) in c.slots.chunks(VIEW_SLOTS).enumerate() {
            let bits = chunk.iter().enumerate().fold(0u32, |a, (k, &v)| a | ((v as u32 & 15) << (4 * k)));
            out.extend_from_slice(&[c.unit as i32, bits as i32, (VIEW_FLAG | g as u32) as i32]);
            n += 1;
        }
        let more = (w.units.cold[s].mods >> 40) as i32;
        if more != 0 {
            out.extend_from_slice(&[c.unit as i32, more, (VIEW_FLAG | VIEW_MODS) as i32]);
            n += 1;
        }
        for &j in &c.jobs {
            let (slot, kind, work) = job_parts(j);
            let need = ticks(w, w.units.owner[s], kind).max(1) as i32;
            let done = (work as i32 * 1000 / need).min(1000);
            out.extend_from_slice(&[c.unit as i32, slot as i32 | (kind as i32) << 8 | done << 16, (VIEW_FLAG | VIEW_JOB) as i32]);
            n += 1;
        }
    }
    n
}

/// Sauvegarde d'avant le format 49 : chaque dalle déjà poussée reçoit le bâtiment que sa place lui donnait (dans un
/// cercle de six, deux hangars, deux défenses, deux laboratoires).
pub fn upgrade(w: &mut World) {
    for i in 0..w.cites.len() {
        let Some(s) = w.unit(w.cites[i].unit) else { continue };
        let n = stage_of(w.units.cold[s].mods).max(0) as usize;
        w.cites[i].slots = classic(n);
    }
}
