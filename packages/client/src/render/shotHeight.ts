// Hauteur des tirs et des explosions (rendu) : la simulation fige au tir la hauteur du départ et de l'arrivée
// au-dessus de la surface (`Projectile::h0`, `h1`, mot 6 d'un projectile de l'image), et porte celle d'une explosion
// en vol dans les bits 16 et suivants de sa taille (`EV_EXPLOSION`). Un tir antiaérien file ainsi vers l'avion, pas
// vers le sol sous lui ; un avion tire depuis son altitude.
import { Layer, type UnitDef } from "@supreme/shared";

const TILE = 256;
/** Au-dessus de l'altitude d'un appareil : le milieu de sa carlingue (cases). */
export const AIR_MID = 0.25;

/**
 * Hauteur (monde) d'un bout de tir : au sol (`h` = 0), une case au-dessus du sol, le milieu d'une unité au sol ; en
 * vol, l'altitude `h` (cases) au-dessus de la surface (sol, ou eau plus haute), comme l'appareil est dessiné.
 */
export function shotEndY(ground: number, water: number, h: number): number {
  return h > 0 ? Math.max(ground, water) + h + AIR_MID : ground + 1;
}

/** Hauteur du départ (bits 0-15) ou de l'arrivée (bits 16-31) du mot 6 d'un projectile, en cases. */
export function shotH0(word: number): number {
  return (word & 0xffff) / TILE;
}
export function shotH1(word: number): number {
  return (word >>> 16) / TILE;
}

/** Rayon d'une explosion en vol, au plus : un vaisseau géant ne disparaît pas dans la sienne, il tombe (entities/deaths.ts). */
const AIR_BLAST = 11;
/** Rayon (bits 0-15, cases) et hauteur au-dessus de la surface (bits 16 et suivants, cases) d'une explosion. */
export function explosionRadius(size: number): number {
  const r = (size & 0xffff) / TILE;
  return size >>> 16 ? Math.min(AIR_BLAST, r) : r;
}
export function explosionHeight(size: number): number {
  return (size >>> 16) / TILE;
}

/** Altitude d'un type d'unité au-dessus de la surface (cases) : avions et glisseurs portés, 0 sinon (`combat::unit_height`). */
export function flyHeight(def: UnitDef | undefined): number {
  return def && (def.layer === Layer.Air || def.layer === Layer.Hover) ? Math.max(0, def.altitude) / TILE : 0;
}
