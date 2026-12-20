//! Bâtiments des dalles de la Cité des Anciens (docs/spec/races.md, « Croissance ») : une dalle d'extension pousse
//! vide (croissance.rs) ; le joueur choisit ensuite ce qu'il y bâtit, depuis la fiche de la dalle (`Cite::slots`). Un
//! bâtiment se paie tout de suite sur le compte, se bâtit
//! comme une dalle (Cité posée, au rythme de la part d'énergie que reçoit le poste Production) et se démolit : un
//! chantier annulé rend tout, un bâtiment démoli la moitié. Un seul chantier de bâtiment à la fois, en même temps
//! que celui d'une dalle.
//!
//! Effets, par bâtiment fini :
//! - hangars : fabrication +25 %, et une dalle de hangars de plus pour les unités qui en demandent ;
//! - tourelle de défense : une tourelle, une bulle plus large et plus forte, deux drones de plus au stock ;
//! - laboratoire : un laboratoire, du revenu au cœur et de la réserve d'énergie ;
//! - réacteur : bien plus de revenu au cœur, sans laboratoire ;
//! - silo : réserve de masse, et des collecteurs plus rapides ;
//! - batterie antiaérienne : deux antiaériens ;
//! - forge à drones (recherche Drones, trois au plus) : fabrication des drones plus rapide, six drones de plus au stock ;
//! - anneaux (recherche Anneaux, un seul) : les plateformes d'anneaux se relient aux hangars de la Cité à toute
//!   distance, et se rechargent deux fois plus vite ;
//! - dock amiral (recherche Vaisseau amiral, un seul) : les hangars peuvent fabriquer le vaisseau amiral.
//!
//! La dalle seule donne ses points de vie, sa réserve de masse et deux cases de lien.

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
/// Nombre de sortes de bâtiments.
pub const KINDS: u8 = 9;

/// Actions de l'ordre `O_CITE` : bâtir (a : dalle, de 0 ; b : bâtiment), démolir ou annuler (a : dalle).
pub const CITE_BUILD: i32 = 11;
pub const CITE_RAZE: i32 = 12;

/// Prix (masse, énergie), durée (secondes), recherche demandée (0 : aucune) et nombre permis par Cité (0 : sans
/// limite) de chaque bâtiment, dans l'ordre de leurs numéros (HANGARS à DOCK).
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
];
pub const SECS: [u16; KINDS as usize] = [20, 25, 25, 25, 20, 25, 25, 25, 60];
pub const TECH: [u8; KINDS as usize] = [0, 0, 0, 0, 0, 0, T_L_AIGUILLES, T_L_ANNEAUX, T_L_AMIRAL];
pub const MAX: [i32; KINDS as usize] = [0, 0, 0, 0, 0, 0, super::munitions::FORGES_MAX, 1, 1];
/// Effets : énergie par seconde du réacteur, réserve de masse et vitesse des collecteurs (%) par silo, antiaériens par
/// batterie.
pub const REACTEUR_E: i32 = 12;
pub const SILO_MASSE: i32 = 750;
pub const SILO_PCT: u32 = 10;
pub const FLAK_AA: usize = 2;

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

/// Lance le bâtiment `kind` sur la dalle `slot` (vide, déjà poussée), s'il n'y a pas d'autre chantier de bâtiment et
/// que le compte le paie ; vrai si lancé.
pub fn build(w: &mut World, k: usize, s: usize, slot: i32, kind: i32) -> bool {
    sync(w, s);
    let c = &w.cites[k];
    if !(HANGARS as i32..=KINDS as i32).contains(&kind) || slot < 0 || slot as usize >= c.slots.len() || c.slots[slot as usize] != VIDE || c.job_slot != 0 {
        return false;
    }
    let i = (kind - 1) as usize;
    let max = MAX[i];
    if max > 0 && count(c, kind as u8) >= max {
        return false;
    }
    let p = w.units.owner[s];
    if TECH[i] != 0 && !w.players[p as usize].has_tech(TECH[i]) {
        return false;
    }
    if !pay(w, p, cost(kind as u8)) {
        return false;
    }
    let c = &mut w.cites[k];
    c.job_slot = slot as u8 + 1;
    c.job_kind = kind as u8;
    c.job_work = 0;
    true
}

/// Démolit le bâtiment de la dalle `slot` (la moitié de son prix revient), ou annule son chantier (tout revient).
fn raze(w: &mut World, k: usize, s: usize, slot: i32) {
    let p = w.units.owner[s];
    let c = &mut w.cites[k];
    if slot < 0 {
        return;
    }
    let (kind, div) = if c.job_slot as i32 == slot + 1 {
        let kind = c.job_kind;
        c.job_slot = 0;
        c.job_kind = 0;
        c.job_work = 0;
        (kind, 1)
    } else if let Some(v) = c.slots.get_mut(slot as usize).filter(|v| **v != VIDE) {
        let kind = *v;
        *v = VIDE;
        (kind, 2)
    } else {
        return;
    };
    for &(it, n) in cost(kind) {
        refund(w, p, it, n as i32 / div);
    }
    // (moins de défense : la bulle ne garde pas plus que son nouveau maximum)
    let max = crate::ameliorations::unit_shield(w, s).1;
    let c = &mut w.units.cold[s];
    c.shield = c.shield.min(max);
}

/// Un tick du chantier de bâtiment de la Cité `s` (état `k`) : il avance posée, à la part de la production reçue.
pub fn tick(w: &mut World, k: usize, s: usize) {
    let c = &w.cites[k];
    if c.job_slot == 0 || w.units.kind[s] != U_CITE || !energie::works_tick(w, s) {
        return;
    }
    let (slot, kind) = (c.job_slot as usize - 1, c.job_kind);
    let need = ticks(w, w.units.owner[s], kind);
    let c = &mut w.cites[k];
    c.job_work += 1;
    if c.job_work < need {
        return;
    }
    c.job_slot = 0;
    c.job_kind = 0;
    c.job_work = 0;
    if slot < c.slots.len() {
        c.slots[slot] = kind;
    }
}

/// Drapeau (troisième mot) d'une entrée de bâtiments de dalle dans la liste des améliorations du tampon de rendu
/// (`CITE_VIEW_FLAG` de packages/shared/src/render.ts) ; huit dalles par entrée, quatre bits chacune.
pub const VIEW_FLAG: u32 = 1 << 30;
pub const VIEW_SLOTS: usize = 8;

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
