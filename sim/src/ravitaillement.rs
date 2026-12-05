//! Demandes de ravitaillement d'un constructeur à soute (commandant, ingénieurs) : le joueur fixe des quantités
//! d'objets à garder dans sa soute (« 40 acier sur mon commandant »), pour se faire un stock avant d'aller construire
//! hors de portée des dépôts. Ses drones (stocks à son rayon) et ceux des relais qui le couvrent les lui apportent,
//! comme les restes à payer de sa file (`drones::plan_unit`) ; il ne les reverse pas au dépôt et ses chantiers les
//! paient comme le reste de sa soute. Ordre `O_REQUEST` ; état `UnitCold::requests` (sauvegarde version 24).

use crate::data::*;
use crate::drones::has;
use crate::world::World;

/// Lignes de demande d'un constructeur, au plus.
pub const MAX_REQUESTS: usize = 8;

/// L'unité `s` peut-elle recevoir des demandes ? Constructeur à soute qui a des drones (commandant et ingénieurs
/// des Industriels ; l'Arche des Transhumants n'a pas de drones, la Reine de la Souche pas de soute).
pub fn can_request(w: &World, s: usize) -> bool {
    let d = udef(w.units.kind[s]);
    d.drones > 0 && d.hold > 0
}

/// Quantité de `it` demandée pour l'unité `s` (0 : aucune demande).
pub fn requested(w: &World, s: usize, it: u8) -> u16 {
    w.units.cold[s].requests.iter().find(|r| r.0 == it).map_or(0, |r| r.1)
}

/// Plafond d'une demande de `it` : la place de la soute. Commandant (un dépôt) : son plafond par objet ; ingénieur :
/// le plafond total de sa soute moins ses autres demandes.
pub fn request_cap(w: &World, s: usize, it: u8) -> u16 {
    if crate::drones::unit_is_store(w, s) {
        return crate::ameliorations::store_cap(w, s);
    }
    let others: u32 = w.units.cold[s].requests.iter().filter(|r| r.0 != it).map(|r| r.1 as u32).sum();
    (udef(w.units.kind[s]).hold as u32).saturating_sub(others) as u16
}

/// Ordre `O_REQUEST` : la demande de `item` passe à `n` (0 : retirée), ramenée à la place de la soute. Refusé pour
/// une unité qui ne peut pas en recevoir, un objet inconnu, ou une ligne de plus quand il y en a déjà MAX_REQUESTS.
pub fn set_request(w: &mut World, s: usize, item: i32, n: i32) {
    if !can_request(w, s) || !(1..NUM_ITEMS as i32).contains(&item) {
        return;
    }
    let it = item as u8;
    let n = (n.max(0) as u32).min(request_cap(w, s, it) as u32) as u16;
    let req = &mut w.units.cold[s].requests;
    match req.binary_search_by_key(&it, |r| r.0) {
        Ok(k) if n == 0 => {
            req.remove(k);
        }
        Ok(k) => req[k].1 = n,
        Err(k) if n > 0 && req.len() < MAX_REQUESTS => req.insert(k, (it, n)),
        Err(_) => {}
    }
}

/// Ce que la soute de `s` a de `it` au-delà de sa demande : ce que la livraison au dépôt (ordre Deliver) peut
/// emporter, et ce que les autres peuvent prendre dans la soute d'un commandant.
pub fn spare(w: &World, s: usize, it: u8) -> u16 {
    has(&w.units.cold[s].hold, it).saturating_sub(requested(w, s, it))
}

/// Ce que les drones peuvent encore apporter à `s` pour ses demandes, par objet, d'après `got` (soute et
/// chargements en route vers lui) et `queue` (reste à payer de sa file, qui passe avant) : le manque de chaque
/// demande, dans la place de la soute (commandant : son plafond par objet ; ingénieur : son plafond total, demandes
/// comprises, sans compter ce que la file a chargé au-delà).
pub fn request_wants(w: &World, s: usize, got: &[u32; NUM_ITEMS], queue: &[u32; NUM_ITEMS]) -> [u32; NUM_ITEMS] {
    let mut want = [0u32; NUM_ITEMS];
    let req = &w.units.cold[s].requests;
    if req.is_empty() {
        return want;
    }
    let store = crate::drones::unit_is_store(w, s);
    let cap = if store { crate::ameliorations::store_cap(w, s) as u32 } else { udef(w.units.kind[s]).hold as u32 };
    // ingénieur : place libre de toute la soute (ce qu'elle porte et ce qui arrive)
    let mut room = cap.saturating_sub(got.iter().sum::<u32>());
    for &(it, n) in req {
        let i = it as usize;
        let short = (queue[i] + n as u32).saturating_sub(got[i]);
        let fit = if store { cap.saturating_sub(got[i]) } else { room };
        let k = short.min(fit).min(n as u32);
        want[i] = k;
        if !store {
            room -= k;
        }
    }
    want
}
