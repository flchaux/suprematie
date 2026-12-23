//! Anciens : unités qui volent ou rasent le sol (docs/spec/races.md, « Modes des unités »).
//! Chaque unité des Anciens, sauf la Cité, ses collecteurs et les gros vaisseaux (croiseur, vaisseau amiral), a deux
//! modes et une seule fiche. Un vaisseau (type volant) peut descendre
//! raser le sol : il devient un glisseur (couche Hover), qui passe sur la terre et sur l'eau, s'arrête devant les
//! falaises et les bâtiments, et que les armes au sol touchent (plus la défense antiaérienne). Une unité au sol
//! (Éclaireur au sol, Bouclier mobile) peut s'élever : elle devient volante. Le mode est gardé par unité
//! (`UnitCold::flip` : l'autre mode que celui de son type) et lu par `units::layer_of`. Le changement est immédiat ;
//! ordre O_L_MODE. Une unité qui ne trouve pas de place libre sous elle pour se poser garde son mode (EV_L_NO_SKIM).

use super::*;

/// Un vaisseau n'a pas pu descendre raser le sol (case occupée ou infranchissable) : (joueur, unité, x, y).
pub const EV_L_NO_SKIM: i32 = 132;

/// Altitude d'un vaisseau qui rase le sol (1/256 de case).
pub const SKIM_ALT: i32 = 96;
/// Altitude d'une unité au sol qui vole (1/256 de case).
pub const FLY_ALT: i32 = 2048;

/// Altitude de l'unité `s` au-dessus de la surface (1/256 de case), selon son mode.
pub fn height(w: &World, s: usize) -> i32 {
    let d = udef(w.units.kind[s]);
    match (w.units.cold[s].flip, d.layer) {
        (true, Layer::Air) => SKIM_ALT,
        (true, _) => FLY_ALT,
        (false, Layer::Air | Layer::Hover) => d.altitude,
        _ => 0,
    }
}

/// Couche de l'autre mode : un volant rase le sol (glisseur), une unité au sol ou un glisseur s'élève.
#[inline]
pub fn other(l: Layer) -> Layer {
    if l == Layer::Air {
        Layer::Hover
    } else {
        Layer::Air
    }
}

/// L'unité `s` a-t-elle deux modes ? (unité des Anciens, pas la Cité, ses collecteurs ni les gros vaisseaux : le
/// croiseur, le vaisseau amiral et le vaisseau de colonisation restent en vol, le char flottant au sol)
pub fn has_modes(w: &World, s: usize) -> bool {
    let k = w.units.kind[s];
    let d = udef(k);
    d.race == RACE_LEGAT && !is_cite(k) && !matches!(k, U_L_COLLECTOR | U_L_PRISME | U_L_AMIRAL | U_L_DALLE | U_L_CHAR | U_L_COLON) && matches!(d.layer, Layer::Air | Layer::Land | Layer::Hover)
}

/// Ordre de mode de l'unité `s` : `fly` vrai pour voler, faux pour raser le sol (ou se poser au sol).
pub fn set(w: &mut World, s: usize, fly: bool) {
    if !has_modes(w, s) || w.units.cold[s].carried_by != NONE {
        return;
    }
    let native = udef(w.units.kind[s]).layer;
    let native_air = native == Layer::Air;
    let flip = fly != native_air;
    if w.units.cold[s].flip == flip {
        return;
    }
    let to = if flip { other(native) } else { native };
    if to != Layer::Air {
        let (x, y) = (w.units.x[s], w.units.y[s]);
        let m = crate::units::pass_mask(to);
        if !w.map.inside(x / TILE, y / TILE) || !w.map.passable(x / TILE, y / TILE, m) {
            w.ev(EV_L_NO_SKIM, w.units.owner[s] as i32, w.unit_id(s) as i32, x, y);
            return;
        }
    }
    w.units.cold[s].flip = flip;
    // le chemin suivi dépend de la couche : il se recalcule
    w.units.cold[s].stuck = 0;
    w.units.cold[s].noprog = 0;
}
