// Coup au corps-à-corps d'une unité qui a aussi une autre arme (Béhémoth : griffes et dards). Rendu seul, module pur.
//
// Le mot 1 d'une unité dit seulement qu'elle a tiré à ce tick (UF.FIRING), quelle que soit l'arme. Une pièce de
// frappe (« coup|… ») et la gueule (« croc|… ») du Béhémoth ne doivent partir qu'avec ses griffes, pas avec ses dards
// antiaériens (un tir toutes les 0,4 s : les faux trembleraient sans fin). La simulation annonce chaque morsure par un
// événement EV.FIRE (arme, point mordu, joueur : combat::fire). Le client note les morsures de l'image
// (`noteMelee`) ; une unité ainsi gardée (`meleeGateOf`) ne frappe que si elle a tiré à ce tick et qu'une morsure
// d'une de ses armes de morsure, du même joueur, est tombée à sa portée (`meleeStruck`).
//
// Ne sont gardées que les unités dont le modèle a des pièces de frappe et qui ont une morsure parmi d'autres armes :
// le Béhémoth. Le léviathan (morsure et crachat, mâchoire seule) ouvre la gueule à chaque tir, comme avant.
import type { GameData, UnitDef } from "@supreme/shared";

/** Projectile « morsure » (data::Proj::Bite) : coup direct, sans trait. */
export const PROJ_BITE = 12;
/** Marge (cases) ajoutée à la portée : le point mordu est le centre de la cible, qui peut être grande. */
export const MELEE_MARGIN = 3;

/** Armes de morsure d'un type d'unité gardé, et distance au plus (cases) entre l'unité et le point mordu. */
export interface MeleeGate {
  bites: number[];
  reach: number;
}

/**
 * Garde d'un type d'unité : null si chacun de ses tirs est un coup (pas de pièce de frappe, aucune morsure, ou
 * seulement des morsures). `tile` : sous-unités par case (rayon de l'unité).
 */
export function meleeGateOf(data: GameData, def: UnitDef, hasStrike: boolean, tile: number): MeleeGate | null {
  if (!hasStrike) return null;
  const bites = def.weapons.filter((wi) => data.weapons[wi]?.proj === PROJ_BITE);
  if (bites.length === 0 || bites.length === def.weapons.length) return null;
  const range = Math.max(...bites.map((wi) => data.weapons[wi].range));
  return { bites, reach: range + def.radius / tile + MELEE_MARGIN };
}

/** Morsures annoncées à un tick (événements EV.FIRE d'une arme de morsure). */
export interface MeleeNotes {
  tick: number;
  n: number;
  list: { weapon: number; owner: number; x: number; z: number }[];
}

export function newMeleeNotes(cap = 64): MeleeNotes {
  return { tick: -1, n: 0, list: Array.from({ length: cap }, () => ({ weapon: 0, owner: 0, x: 0, z: 0 })) };
}

/** Note une morsure de l'arme `weapon` du joueur `owner` au point (x, z) (cases), au tick `tick`. */
export function noteMelee(m: MeleeNotes, tick: number, weapon: number, owner: number, x: number, z: number): void {
  if (m.tick !== tick) {
    m.tick = tick;
    m.n = 0;
  }
  if (m.n >= m.list.length) return;
  const s = m.list[m.n++];
  s.weapon = weapon;
  s.owner = owner;
  s.x = x;
  s.z = z;
}

/** L'unité gardée (joueur `owner`, en (x, z)) a-t-elle mordu au tick `tick` ? */
export function meleeStruck(m: MeleeNotes, tick: number, g: MeleeGate, owner: number, x: number, z: number): boolean {
  if (m.tick !== tick) return false;
  for (let i = 0; i < m.n; i++) {
    const s = m.list[i];
    if (s.owner === owner && g.bites.includes(s.weapon) && Math.hypot(s.x - x, s.z - z) <= g.reach) return true;
  }
  return false;
}
