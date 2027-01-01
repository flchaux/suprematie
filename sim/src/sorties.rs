//! Sorties et embarquements visibles (rendu seul : rien ne change dans la partie). Une unité qui naît d'un
//! bâtiment ou d'une unité (usine, couveuse, atelier, nid, porte-avions, transport qui débarque…) ou qui monte à
//! bord d'un transport l'annonce par un événement : le client la fait sortir par la porte du modèle de sa source,
//! ou entrer par elle (voir « Sorties » dans docs/spec/rendu.md).

use crate::data::U_L_AMIRAL;
use crate::world::World;

/// Une unité sort de sa source : (identifiant de l'unité, source, x, y du centre de la source). Source : type
/// (bits 0-7) | 1 << 8 si c'est une unité (sinon un bâtiment) | place dans ses hangars, à partir de 1 << 9 (vaisseau
/// amiral des Anciens ; 0 : sans place) | orientation << 16 (unité : `facing` ; bâtiment : `dir`, 0 à 3).
pub const EV_UNIT_OUT: i32 = 120;
/// Une unité monte à bord d'un transport (ou rentre dans sa remorque) : mêmes mots que `EV_UNIT_OUT`, la source étant
/// le transport.
pub const EV_UNIT_IN: i32 = 121;

/// Mot « source » d'une unité.
fn unit_src(w: &World, s: usize) -> i32 {
    (w.units.kind[s] as i32 & 0xff) | 1 << 8 | (w.units.facing[s] as i32) << 16
}

/// L'unité `id` sort du bâtiment `b`.
pub fn from_building(w: &mut World, id: u32, b: usize) {
    let bb = &w.buildings[b];
    let (cx, cy) = bb.center();
    let src = (bb.kind as i32 & 0xff) | (bb.dir as i32 & 3) << 16;
    w.ev(EV_UNIT_OUT, id as i32, src, cx, cy);
}

/// L'unité `id` sort de l'unité `s` (porteur, transport, remorque).
pub fn from_unit(w: &mut World, id: u32, s: usize) {
    let src = unit_src(w, s);
    let (x, y) = (w.units.x[s], w.units.y[s]);
    w.ev(EV_UNIT_OUT, id as i32, src, x, y);
}

/// Le vaisseau d'attaque `id` quitte la place `slot` (à partir de 0) des hangars du vaisseau amiral `a`.
pub fn from_berth(w: &mut World, id: u32, a: usize, slot: usize) {
    let src = unit_src(w, a) | berth(slot + 1);
    let (x, y) = (w.units.x[a], w.units.y[a]);
    w.ev(EV_UNIT_OUT, id as i32, src, x, y);
}

/// Bits de la place `n` (à partir de 1) dans le mot « source ».
fn berth(n: usize) -> i32 {
    (n as i32 & 0x7f) << 9
}

/// L'unité `id` rentre dans le bâtiment `b` (mécano dans son atelier qui se replie).
pub fn into_building(w: &mut World, id: u32, b: usize) {
    let bb = &w.buildings[b];
    let (cx, cy) = bb.center();
    let src = (bb.kind as i32 & 0xff) | (bb.dir as i32 & 3) << 16;
    w.ev(EV_UNIT_IN, id as i32, src, cx, cy);
}

/// L'unité `id` monte à bord de l'unité `carrier` (vaisseau amiral des Anciens : elle y prend la dernière place).
pub fn board(w: &mut World, id: u32, carrier: usize) {
    let c = &w.units.cold[carrier];
    let place = if w.units.kind[carrier] == U_L_AMIRAL { crate::legataires::porteur::slot_at(c.parts_down, c.cargo.len() - 1) + 1 } else { 0 };
    let src = unit_src(w, carrier) | berth(place);
    let (x, y) = (w.units.x[carrier], w.units.y[carrier]);
    w.ev(EV_UNIT_IN, id as i32, src, x, y);
}
