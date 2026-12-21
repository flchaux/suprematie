//! Recherche des Anciens (docs/spec/races.md, « Recherche et artefacts ») : leurs recherches (`TechDef::race` =
//! RACE_LEGAT) se paient en énergie seulement, par le poste Recherche de la Cité (`energie`). `TechDef::count` est leur
//! prix en E ; `Player::tech_progress` compte ce qui est déjà payé. Chaque laboratoire bâti sur une dalle peut dépenser
//! LAB_E E par seconde ; sans laboratoire, rien n'avance. L'énergie de recherche gagnée d'avance (artefacts : `bank`)
//! passe d'abord.

use super::*;

/// E par seconde d'un laboratoire.
pub const LAB_E: i32 = 10;

/// Laboratoires de la Cité du joueur `p` : ceux bâtis sur ses dalles (aucun au départ : sans laboratoire, pas de
/// recherche, 21 décembre 2026).
pub fn labs(w: &World, p: u8) -> i32 {
    batiments::of_player(w, p).2
}

/// Recherche en cours du joueur `p` à payer en énergie, et ce qu'il en reste à payer.
fn current(w: &World, p: u8) -> Option<(u8, i32)> {
    let pl = w.players.get(p as usize)?;
    let t = pl.research;
    if t == 0 || pl.has_tech(t) || TECHS[t as usize].race != RACE_LEGAT {
        return None;
    }
    Some((t, TECHS[t as usize].count as i32 - pl.tech_progress[t as usize] as i32))
}

/// Énergie que la recherche demande cette seconde (après ce que l'avance des artefacts couvre).
pub fn demand(w: &World, p: u8) -> i32 {
    let Some((_, left)) = current(w, p) else { return 0 };
    let bank = bank(w, p);
    (left - bank).clamp(0, LAB_E * labs(w, p))
}

/// Avance de recherche (E) de la Cité du joueur `p`.
pub fn bank(w: &World, p: u8) -> i32 {
    w.players.get(p as usize).and_then(|pl| w.unit(pl.commander)).and_then(|s| cite_of(w, s)).map_or(0, |i| w.cites[i].bank)
}

fn bank_mut(w: &mut World, p: u8) -> Option<&mut i32> {
    let s = w.unit(w.players.get(p as usize)?.commander)?;
    let i = cite_of(w, s)?;
    Some(&mut w.cites[i].bank)
}

/// Ajoute `e` à l'avance de recherche du joueur `p` (artefacts), versée à la recherche en cours puis aux suivantes.
pub fn grant(w: &mut World, p: u8, e: i32) {
    if let Some(b) = bank_mut(w, p) {
        *b += e;
    }
    feed(w, p, 0);
}

/// Paie `e` E (poste Recherche) et l'avance des artefacts à la recherche en cours du joueur `p` ; une recherche payée
/// est acquise et la suivante de la file commence.
pub fn feed(w: &mut World, p: u8, e: i32) {
    // sans laboratoire, la recherche ne gagne rien, pas même l'avance des artefacts (elle attend)
    if labs(w, p) == 0 {
        return;
    }
    let mut e = e;
    for _ in 0..4 {
        let Some((t, left)) = current(w, p) else { return };
        let from_bank = bank(w, p).min(left);
        if let Some(b) = bank_mut(w, p) {
            *b -= from_bank;
        }
        let paid = (from_bank + e).min(left);
        e -= (paid - from_bank).max(0);
        let pl = &mut w.players[p as usize];
        pl.tech_progress[t as usize] = (pl.tech_progress[t as usize] as i32 + paid).min(u16::MAX as i32) as u16;
        if paid < left {
            return;
        }
        learn(w, p, t);
        if bank(w, p) == 0 {
            return;
        }
    }
}

/// Le joueur `p` acquiert la recherche `t` ; la suivante de sa file commence.
fn learn(w: &mut World, p: u8, t: u8) {
    let pl = &mut w.players[p as usize];
    pl.set_tech(t);
    pl.research = 0;
    pl.start_queued();
    w.ev(EV_RESEARCH, p as i32, t as i32, 0, 0);
}
