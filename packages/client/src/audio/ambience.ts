// Ambiance sonore, logique pure (sans WebAudio, testée sous Node) : moteurs des unités en mouvement regroupés par
// moyen de déplacement, bruit de fond de la base, respiration et succions de la Souche, grondement des lacs de lave,
// mélange selon le zoom.
//
// Une boucle par moyen de déplacement (pas une par unité) pour la zone autour du point regardé : son niveau suit le
// nombre d'unités en mouvement vues près de ce point (pondérées par leur proximité), puis plafonne ; sa hauteur ou sa
// cadence suit leur vitesse moyenne. Le relevé (`gatherAmbience`) se fait quelques fois par seconde, sans allocation ;
// la synthèse est dans audio/ambienceAudio.ts.
import { BClass, BF, Layer, RACE_SOUCHE, UNIT_WORDS, BUILDING_WORDS, type BuildingDef, type UnitDef } from "@supreme/shared";

/** Moyens de déplacement (une boucle chacun). */
export const LOCO = { NONE: 0, TRACKS: 1, WHEELS: 2, HOVER: 3, ROTOR: 4, JET: 5, SHIP: 6, WALKER: 7, CHITIN: 8 } as const;
export const N_LOCO = 9;
/** Boucles de fond, après celles des moteurs : bourdonnement des machines, respiration de la Souche, lave. */
export const LOOP_BASE = N_LOCO;
export const LOOP_BREATH = N_LOCO + 1;
export const LOOP_LAVA = N_LOCO + 2;
export const N_LOOPS = N_LOCO + 3;
/** Au plus tant de boucles jouées à la fois (les plus fortes). */
export const MAX_LOOPS = 6;

/** Niveau plein de chaque boucle (gain linéaire, avant le volume des effets) ; la base reste très bas dans le mélange. */
export const LOOP_GAIN: readonly number[] = [0, 0.075, 0.06, 0.06, 0.07, 0.065, 0.07, 0.05, 0.05, 0.018, 0.035, 0.04];
/** Poids (unités pondérées par leur proximité) qui mène une boucle aux deux tiers de son niveau plein. */
const KNEE = 2.5;
/** Même chose pour les bâtiments (plus nombreux, chacun plus discret). */
const BASE_KNEE = 8;
/** Une unité qui avance de moins que cela (cases par tick) est à l'arrêt. */
const STILL = 0.004;
/** Sous-unités par case. */
const SUB = 256;

/** Une pièce de modèle, vue par le classement (assets/models/types.ts, `Part`). */
interface PartLike {
  use?: string;
  pivot?: string;
}

/** Nom de base d'un pivot, sans sa condition d'amélioration ou de variante (« si:…#chenille_p0.25 »). */
function pivotBase(p: string): string {
  return p.replace(/^(si|sauf|var):[^#]+#/, "");
}

/**
 * Moyen de déplacement d'un type d'unité, d'après sa définition et les pièces de son modèle : la Souche claque de la
 * chitine ; en l'air, un rotor bat (pales « rotor », « hélice ») ou un réacteur siffle ; sur l'eau, un navire ; un
 * aéroglisseur souffle ; sur terre, jambes (« jambe… », « patte… ») : marcheur, chenilles (« chenille… ») ou roues
 * (« roue… », droïde roulant « boule ») ; une machine terrestre sans indice roule sur chenilles. Les œufs, cocons et
 * tourelles n'ont pas de moteur (les bêtes de la faune non plus : `AmbienceView.skipOwner`).
 */
export function locomotionOf(def: Pick<UnitDef, "layer" | "race" | "bio" | "speed" | "egg" | "turret" | "rail"> & { chrysalis?: boolean }, parts?: readonly PartLike[]): number {
  if (def.egg || def.chrysalis || def.turret || def.speed <= 0) return LOCO.NONE;
  if (def.race === RACE_SOUCHE) return LOCO.CHITIN;
  if (def.bio) return LOCO.NONE;
  let legs = false, tracks = false, wheels = false, rotor = false;
  for (const p of parts ?? []) {
    const u = p.use ?? "";
    const v = p.pivot ? pivotBase(p.pivot) : "";
    if (/^(jambe|patte)/.test(v)) legs = true;
    if (/^chenille/.test(u) || /^chenille/.test(v)) tracks = true;
    if (/^roue/.test(u) || /^roue\|/.test(v) || /^boule/.test(v)) wheels = true;
    if (/^(rotor|helice)/.test(u) || /^(rotor|helice|r\d)/.test(v)) rotor = true;
  }
  if (def.layer === Layer.Air) return rotor ? LOCO.ROTOR : LOCO.JET;
  if (def.layer === Layer.Naval || def.layer === Layer.Sub) return LOCO.SHIP;
  // aéroglisseur, sauf les chenillards des Transhumants (couche des aéroglisseurs, mais sur chenilles)
  if (def.layer === Layer.Hover) return tracks ? LOCO.TRACKS : LOCO.HOVER;
  if (legs) return LOCO.WALKER;
  if (tracks) return LOCO.TRACKS;
  if (wheels || def.rail) return LOCO.WHEELS;
  return LOCO.TRACKS;
}

/** Rôle d'un bâtiment dans le bruit de la base. */
export const BASE = { NONE: 0, MACHINE: 1, BELT: 2, ORGAN: 3 } as const;
/** Poids d'un bâtiment actif dans le bourdonnement (un tapis compte peu : ils sont nombreux). */
const BASE_WEIGHT = [0, 1, 0.12, 1];

/** Rôle d'un type de bâtiment : machine qui tourne (générateur, four, usine, extracteur…), tapis, organe de la Souche. */
export function baseRoleOf(def: Pick<BuildingDef, "cls" | "race">): number {
  if (def.race === RACE_SOUCHE) return BASE.ORGAN;
  switch (def.cls) {
    case BClass.Power: case BClass.Crafter: case BClass.Extractor: case BClass.Factory: case BClass.Lab: case BClass.Inserter: case BClass.Roboport: case BClass.Repair:
      return BASE.MACHINE;
    case BClass.Belt:
      return BASE.BELT;
    default:
      return BASE.NONE;
  }
}

/** Tables par type, calculées une fois par partie. */
export interface AmbienceTables {
  /** moyen de déplacement par type d'unité (LOCO) */
  loco: Uint8Array;
  /** vitesse de pointe par type d'unité (cases par seconde) */
  vmax: Float32Array;
  /** poids d'une unité de ce type (une unité expérimentale compte pour trois) */
  mass: Float32Array;
  /** rôle par type de bâtiment (BASE) */
  base: Uint8Array;
}

export function ambienceTables(units: readonly UnitDef[], buildings: readonly BuildingDef[], partsOf: (key: string) => readonly PartLike[] | undefined): AmbienceTables {
  const t: AmbienceTables = { loco: new Uint8Array(units.length), vmax: new Float32Array(units.length), mass: new Float32Array(units.length), base: new Uint8Array(buildings.length) };
  units.forEach((u, k) => {
    t.loco[k] = locomotionOf(u, partsOf(u.key));
    t.vmax[k] = Math.max(0.1, u.speed / 10);
    t.mass[k] = u.tier === 6 ? 3 : 1;
  });
  buildings.forEach((b, k) => (t.base[k] = baseRoleOf(b)));
  return t;
}

/** Ce que le relevé lit de l'image et de la caméra. */
export interface AmbienceView {
  buf: Int32Array;
  nUnits: number;
  unitOff: number;
  nBuildings: number;
  buildingOff: number;
  /** grille de vision (bit 0 : vu) et sa largeur ; null : tout est vu */
  vis: Uint8Array | null;
  visW: number;
  /** le brouillard compte (ni spectateur, ni partie sans brouillard) */
  fog: boolean;
  /** point regardé (cases), distance de la caméra, vecteur « droite » de l'écran au sol */
  camX: number;
  camZ: number;
  distance: number;
  rightX: number;
  rightZ: number;
  /** joueur dont les unités ne comptent pas (la faune : des bêtes, pas des moteurs) ; -1 : aucun */
  skipOwner: number;
  /** joueurs en manque d'énergie (consommation au-dessus de la production) : leurs machines se taisent */
  starved: ArrayLike<number>;
  /** distance (cases) du point regardé au bord du lac de lave le plus proche (render/lavaData.ts) ; absente : pas de lave */
  lavaDist?: number;
}

/** Résultat d'un relevé (tableaux réutilisés d'un relevé à l'autre). */
export class AmbienceState {
  /** poids des unités en mouvement par moyen de déplacement (proximité × masse) */
  weight = new Float64Array(N_LOCO);
  /** unités en mouvement comptées */
  count = new Uint32Array(N_LOCO);
  /** vitesse moyenne (part de la vitesse de pointe, 0 à 1), pondérée */
  speed = new Float64Array(N_LOCO);
  /** placement gauche-droite moyen (-1 à 1), pondéré */
  pan = new Float64Array(N_LOCO);
  /** vitesse moyenne vers le point regardé (part de la vitesse de pointe, -1 à 1 : positive quand elles approchent) */
  approach = new Float64Array(N_LOCO);
  /** poids des machines actives de la base (hors Souche) */
  base = 0;
  /** poids des bâtiments de la Souche (respiration) et de ses organes qui travaillent (succions) */
  souche = 0;
  organs = 0;
  /** proximité du lac de lave le plus proche (0 : hors de portée, 1 : au bord ou dessus) */
  lava = 0;
  /** niveaux de chaque boucle (0 à LOOP_GAIN), après mélange */
  level = new Float64Array(N_LOOPS);
  /** boucles retenues (au plus MAX_LOOPS) */
  active = new Uint8Array(N_LOOPS);
}

/** Rayon (cases) autour du point regardé dans lequel on entend les moteurs : il s'élargit avec le recul. */
export function hearRadius(distance: number): number {
  return distance * 0.9 + 16;
}

function seenAt(v: AmbienceView, x: number, z: number): boolean {
  if (!v.fog || !v.vis) return true;
  const w = v.visW;
  const cx = Math.min(w - 1, Math.max(0, (x / 4) | 0));
  const cz = Math.min(w - 1, Math.max(0, (z / 4) | 0));
  return (v.vis[cz * w + cx] & 1) !== 0;
}

/** Relève les unités en mouvement et les bâtiments actifs vus près du point regardé (aucune allocation). */
export function gatherAmbience(v: AmbienceView, t: AmbienceTables, s: AmbienceState): void {
  s.weight.fill(0);
  s.count.fill(0);
  s.speed.fill(0);
  s.pan.fill(0);
  s.approach.fill(0);
  s.base = 0;
  s.souche = 0;
  s.organs = 0;
  const b = v.buf;
  const R = hearRadius(v.distance);
  // lave : on l'entend à mi-portée des moteurs (un fond qui gronde quand on la regarde)
  const ld = v.lavaDist ?? Infinity;
  s.lava = ld < R * 0.6 ? 1 - ld / (R * 0.6) : 0;
  let o = v.unitOff;
  for (let i = 0; i < v.nUnits; i++, o += UNIT_WORDS) {
    const kind = b[o + 1] & 0xff;
    const l = t.loco[kind];
    if (!l || ((b[o + 1] >> 8) & 0xff) === v.skipOwner) continue;
    const x = b[o + 2] / SUB;
    const z = b[o + 3] / SUB;
    const dx = x - v.camX;
    const dz = z - v.camZ;
    const d = Math.hypot(dx, dz);
    if (d >= R) continue;
    const mx = (b[o + 2] - b[o + 4]) / SUB;
    const mz = (b[o + 3] - b[o + 5]) / SUB;
    const per = Math.hypot(mx, mz);
    if (per < STILL || per > 3) continue;
    if (!seenAt(v, x, z)) continue;
    const vmax = t.vmax[kind];
    const w = (1 - d / R) * t.mass[kind];
    s.weight[l] += w;
    s.count[l]++;
    s.speed[l] += w * Math.min(1, (per * 20) / vmax);
    s.pan[l] += w * Math.max(-1, Math.min(1, (dx * v.rightX + dz * v.rightZ) / (R * 0.6)));
    // vitesse le long de la direction du point regardé (positive : l'unité s'en approche)
    if (d > 0.5) s.approach[l] += w * Math.max(-1, Math.min(1, (-(mx * dx + mz * dz) / d) * 20 / vmax));
  }
  for (let l = 1; l < N_LOCO; l++) {
    const w = s.weight[l];
    if (w <= 0) continue;
    s.speed[l] /= w;
    s.pan[l] /= w;
    s.approach[l] /= w;
  }
  // bâtiments : la base s'entend un peu plus loin (elle ne bouge pas, on la regarde de plus haut)
  const RB = R * 1.1;
  o = v.buildingOff;
  for (let i = 0; i < v.nBuildings; i++, o += BUILDING_WORDS) {
    const kind = b[o + 1] & 0xff;
    const role = t.base[kind];
    if (!role) continue;
    // terminé seulement (un chantier ne tourne pas)
    if (b[o + 4] < 65536) continue;
    const x = (b[o + 2] & 0xffff) + 0.5;
    const z = ((b[o + 2] >>> 16) & 0xffff) + 0.5;
    const d = Math.hypot(x - v.camX, z - v.camZ);
    if (d >= RB) continue;
    if (!seenAt(v, x, z)) continue;
    const near = 1 - d / RB;
    const flags = (b[o + 1] >> 20) & 0xff;
    if (role === BASE.ORGAN) {
      s.souche += near;
      if (flags & BF.WORKING) s.organs += near;
      continue;
    }
    // sans énergie (bâtiment privé de courant, ou joueur en manque) : la machine se tait
    const owner = (b[o + 1] >> 8) & 0xff;
    if (flags & (BF.UNPOWERED | BF.LOW_POWER | BF.STUNNED) || v.starved[owner]) continue;
    if (role === BASE.MACHINE && !(flags & BF.WORKING)) continue;
    s.base += near * BASE_WEIGHT[role];
  }
}

/** Niveau d'une boucle de niveau plein `gain` pour un poids `w` : il monte avec le nombre, puis plafonne à `gain`. */
export function loopLevel(w: number, gain: number, knee = KNEE): number {
  return w > 0 ? gain * (1 - Math.exp(-w / knee)) : 0;
}

/**
 * Mélange selon le zoom (distance de la caméra) : de loin, l'ambiance s'atténue (`global`) et perd ses détails
 * (`detail` : cliquetis, sifflements, claquements, aigus) ; de près, tout est présent.
 */
export const ZOOM = { global: 1, detail: 1 };
export function zoomMix(distance: number, out = ZOOM): typeof ZOOM {
  out.global = distance <= 40 ? 1 : Math.max(0.1, 1 - (distance - 40) / 280);
  out.detail = Math.max(0, Math.min(1, 1 - (distance - 30) / 160));
  return out;
}

/**
 * Niveaux des boucles d'après un relevé et la distance de la caméra, puis les MAX_LOOPS plus fortes retenues (les
 * autres se taisent : nombre de voix plafonné).
 */
export function mixAmbience(s: AmbienceState, distance: number): void {
  const z = zoomMix(distance);
  for (let l = 0; l < N_LOCO; l++) s.level[l] = loopLevel(s.weight[l], LOOP_GAIN[l]) * z.global;
  // la base et la Souche : fond discret, qui s'efface plus vite au dézoom (l'ambiance globale reste aux moteurs)
  const zb = z.global * (0.4 + 0.6 * z.detail);
  s.level[LOOP_BASE] = loopLevel(s.base, LOOP_GAIN[LOOP_BASE], BASE_KNEE) * zb;
  s.level[LOOP_BREATH] = loopLevel(s.souche, LOOP_GAIN[LOOP_BREATH], BASE_KNEE / 2) * zb;
  s.level[LOOP_LAVA] = LOOP_GAIN[LOOP_LAVA] * s.lava * s.lava * zb;
  pickLoops(s.level, MAX_LOOPS, s.active);
}

/** Retient les `max` boucles les plus fortes (audibles) ; les autres sont mises à 0. */
export function pickLoops(level: Float64Array, max: number, active: Uint8Array): void {
  active.fill(0);
  for (let n = 0; n < max; n++) {
    let best = -1;
    for (let l = 0; l < level.length; l++) if (!active[l] && level[l] > 1e-4 && (best < 0 || level[l] > level[best])) best = l;
    if (best < 0) break;
    active[best] = 1;
  }
  for (let l = 0; l < level.length; l++) if (!active[l]) level[l] = 0;
}

/** Succions des organes de la Souche par seconde (discrètes : trois au plus), d'après le poids des organes au travail. */
export function suctionRate(organs: number, distance: number): number {
  return Math.min(3, organs * 0.35) * zoomMix(distance, SUCK_Z).detail;
}
const SUCK_Z = { global: 1, detail: 1 };
