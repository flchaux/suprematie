// Stand de tir du visualiseur : les tirs d'une arme comme la simulation les crée (combat::fire, sim/src/combat.rs),
// en 1/256 de case et en ticks, pour que la passe des projectiles du jeu (render/entities/projectiles.ts) les dessine
// telle quelle. Rien ici n'est lu par la simulation : l'aléatoire de la dispersion vient du navigateur.
import type { WeaponDef } from "@supreme/shared";

export const TILE = 256;
/** combat::SPECIAL_BEAM : rayon prolongé */
export const SPECIAL_BEAM = 3;
/** Proj::Bite : morsure, sans projectile */
export const P_BITE = 12;
const M_LAND = 1;
const M_NAVAL = 2;
const M_AIR = 8;

/** Un projectile en vol, avec les champs que le tampon de rendu porte (PROJ_WORDS). */
export interface Shot {
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  /** ticks écoulés, durée du vol (ou du rayon) en ticks */
  t: number;
  total: number;
  weapon: number;
  special: number;
  /** hauteur du départ et de l'arrivée au-dessus de la surface (1/256 de case) */
  h0: number;
  h1: number;
  /** type de l'unité qui tire (bouche de l'arme : render/muzzles.ts) ; -1 : aucune */
  shooter: number;
  /** canon qui tire (rang dans `UnitDef.weapons` ; 0 par défaut) et orientation du tireur (1/65 536 de tour ; vers +z
   * par défaut, comme le stand de tir) : affût du canon, `Model.mounts` */
  gun?: number;
  face?: number;
  /** drone des Anciens : points de vie qui lui restent (0 ou absent : projectile ordinaire) */
  hp?: number;
}

/** Orientation d'une unité tournée vers +z (1/65 536 de tour) : celle du tireur du stand. */
export const FACE_FORWARD = 16384;

/** L'arme ne vise que les avions : la cible du stand vole alors. */
export function airOnly(w: WeaponDef): boolean {
  return (w.mask & M_AIR) !== 0 && (w.mask & (M_LAND | M_NAVAL)) === 0;
}

/** La cible à `d` cases est-elle à portée de l'arme ? (portée minimale : seulement contre une cible au sol) */
export function inReach(w: WeaponDef, d: number): boolean {
  return d <= w.range && (airOnly(w) || d >= (w.minRange ?? 0));
}

/**
 * Tirs de l'arme `wi` depuis (x, y) vers (tx, ty), comme combat::fire : un rayon prolongé de `sustain` ticks, ou une
 * salve de `salvo` projectiles dont la durée de vol suit la vitesse de l'arme (chacun un tick plus tard que le
 * précédent), dispersés de `spread` (ou de 96/256 de case à partir du deuxième). Morsure et rayon instantané : aucun.
 * `h1` : hauteur de la cible au-dessus de la surface (1/256 de case). `rnd` : nombre entre 0 et 1. `shooter` : type de
 * l'unité qui tire (-1 : aucune), d'où part le tir (bouche de l'arme) ; `gun` : son canon (rang dans `UnitDef.weapons`).
 */
export function fireWeapon(w: WeaponDef, wi: number, x: number, y: number, tx: number, ty: number, h1: number, rnd: () => number, shooter = -1, gun = 0): Shot[] {
  if (w.sustain > 0) return [{ x0: x, y0: y, tx, ty, t: 0, total: w.sustain, weapon: wi, special: SPECIAL_BEAM, h0: 0, h1, shooter, gun }];
  const speed = w.speed ?? 0;
  if (w.proj === P_BITE || speed <= 0) return [];
  const perTick = Math.max(1, Math.trunc((speed * TILE) / 20));
  const spread = w.spread ?? 0;
  const range = (r: number) => Math.round(-r + rnd() * 2 * r);
  const out: Shot[] = [];
  for (let k = 0; k < Math.max(1, w.salvo); k++) {
    let ax = tx;
    let ay = ty;
    if (spread > 0) {
      ax += range(spread);
      ay += range(spread);
    } else if (k > 0) {
      ax += range(96);
      ay += range(96);
    }
    const d = Math.hypot(ax - x, ay - y);
    const total = Math.min(600, Math.max(1, Math.trunc(d / perTick))) + k;
    out.push({ x0: x, y0: y, tx: ax, ty: ay, t: 0, total, weapon: wi, special: 0, h0: 0, h1, shooter, gun });
  }
  return out;
}

/** Écrit les projectiles dans `buf` au format du tampon de rendu (sim/src/render.rs) ; renvoie leur nombre. */
export function writeShots(shots: readonly Shot[], buf: Int32Array, words: number): number {
  const n = Math.min(shots.length, Math.floor(buf.length / words));
  for (let i = 0; i < n; i++) {
    const p = shots[i];
    const o = i * words;
    buf[o] = p.x0;
    buf[o + 1] = p.y0;
    buf[o + 2] = p.tx;
    buf[o + 3] = p.ty;
    buf[o + 4] = p.t | (p.total << 16);
    buf[o + 5] = p.weapon | (p.special << 16) | ((p.shooter + 1) << 24);
    buf[o + 6] = (p.h0 & 0xffff) | (p.h1 << 16);
    if (words > 7) buf[o + 7] = ((p.gun ?? 0) & 0xff) | ((p.face ?? FACE_FORWARD) << 16);
  }
  return n;
}
