// Place des composants d'une grande unité dans l'image : ce qu'on en voit, ceux que porte la pièce qui tourne vers la cible, celui que
// montre le curseur, et les pièces du modèle qui disparaissent avec eux. Module pur, sans three.js (test :
// packages/client/test/composantsPlace.test.ts). Places : sim/src/composants/plans.rs ; textes et panneau : game/composants.ts.
import { partDown, type UnitParts } from "@supreme/shared";

/** Ce qu'on voit d'un composant (1/256 de case) : rayon ; hauteur vue depuis sa place (négative : vers le bas, une jambe jusqu'au
 * sol) ; demi-longueur du pont d'un hangar (0 : pas un pont). `turns` : porté par la pièce qui tourne vers la cible. `burns` : détruit,
 * il brûle ; sinon il ne fait que fumer (il compte moins que la moyenne des composants de l'unité). `piece` : composants (un bit par
 * rang) de la pièce mobile qu'il forme, seul ou avec d'autres, et qui disparaît avec eux (0 : aucune). */
export interface PartShape {
  grip: number;
  rise: number;
  deck: number;
  turns: boolean;
  burns: boolean;
  piece: number;
}

/** Table d'une unité, pour placer ses composants : rayon de l'unité (1/256 de case), forme de chaque composant. */
export type PartPlaces = Pick<UnitParts, "parts" | "kinds"> & { radius: number; shapes: PartShape[] };

/** Axe (1/256 de case, repère de l'unité : vers l'avant, vers sa droite) et angle (radians, par rapport au corps) de la pièce qui tourne
 * vers la cible. */
export interface Turn {
  f: number;
  r: number;
  a: number;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Formes relevées sur le modèle, par sorte : rayon, hauteur, demi-longueur. Ailleurs, un composant prend la moitié de la distance qui
 * le sépare du plus proche, dans les bornes GRIP (parts du rayon de l'unité). */
const SHAPES: Record<string, Record<string, [grip: number, rise?: number, deck?: number]>> = {
  l_amiral: { rayon: [230, 120], batterie: [180, 105], canon: [155], tourelle: [135, 65], forge: [195], hangar: [230, 0, 800], bouclier: [180, 590], propulseur: [210], passerelle: [180, 80] },
  star_cruiser: { batterie: [190, 90], tourelle: [150, 50], propulseur: [260], tour: [330, -650] },
  medusa: { filaments: [180, -400] },
  shepherd: { baie: [270] },
};
const GRIP = [0.12, 0.3];

/** Composants portés par la pièce qui tourne vers la cible (tourelle, torse, tête) : par unité, le pivot de cette pièce dans le modèle
 * et leurs sortes. Les tourelles qui n'ont qu'un composant, posé sur leur axe, n'y sont pas : il ne bouge pas. */
const TURNS: Record<string, { on: string; kinds: readonly string[] }> = {
  spider: { on: "tourelle", kinds: ["laser", "affut"] },
  roach: { on: "tourelle", kinds: ["mandibule"] },
  mastodon: { on: "tourelle", kinds: ["obusier"] },
  hauler: { on: "tourelle", kinds: ["mitrailleuse"] },
  colossus: { on: "torse", kinds: ["lance", "sulfateuse", "tete"] },
  dragon: { on: "laser", kinds: ["gueule", "perle"] },
  behemoth: { on: "tourelle", kinds: ["faux"] },
  shepherd: { on: "tourelle", kinds: ["bras", "epaule", "commandement", "baie"] },
  hive: { on: "tourelle", kinds: ["glande"] },
  chasm_worm: { on: "tourelle", kinds: ["gueule"] },
};

/** Pièces mobiles du modèle qui disparaissent avec leurs composants : par unité, nom du pivot (sans ce qui précède « # ») et rangs des
 * composants, qui doivent tous être détruits. Une patte détruite reste là : l'unité tient encore dessus. */
const PIVOTS: Record<string, Record<string, readonly number[]>> = {
  l_amiral: { tourelle_1d: [1], tourelle_1g: [2], tourelle_2d: [3], tourelle_2g: [4], tourelle_3d: [5], tourelle_3g: [6], tourelle_4d: [7], tourelle_4g: [8] },
  star_cruiser: { tourelle_3d: [0], tourelle_3g: [1], tourelle_2d: [2], tourelle_2g: [3], tourelle_4d: [4], tourelle_4g: [5], tourelle_1d: [6], tourelle_1g: [7], radar: [19] },
  fortress: { tourelle: [0], tourelle2: [1], tourelle3: [2], radar: [7] },
  hyper_cruiser: { tourelle_1: [0], tourelle_2: [1], tourelle_aa_d: [2], tourelle_aa_g: [3], radar: [7] },
  carrier: { tourelle: [0], radar: [3] },
  railgun_ship: { tourelle: [0], tourelle2: [1], radar: [3] },
  spider: { tourelle: [0, 1, 2] },
  mastodon: { tourelle: [0, 1] },
  hauler: { tourelle: [0] },
  colossus: { bras_g: [0], bras_d: [1], bras_d_barillet: [1], tete: [4] },
  behemoth: { faux_d: [0], faux_g: [0] },
  shepherd: { bras: [0], emetteur: [0], arc: [0], mortier: [1] },
};

const maskOf = (ranks: readonly number[]): number => ranks.reduce((m, k) => m | (1 << k), 0);

/** Forme de chaque composant de l'unité `key`, de rayon `radius` ; ses pattes vont jusqu'au sol. */
export function shapesOf(key: string, radius: number, u: UnitParts): PartShape[] {
  const mean = u.parts.reduce((n, [kind]) => n + u.kinds[kind].hp, 0) / u.parts.length;
  return u.parts.map(([kind, f, r, h], k) => {
    const { key: sort, hp } = u.kinds[kind];
    const turns = !!TURNS[key]?.kinds.includes(sort);
    const burns = hp >= mean;
    const piece = k < 32 ? (Object.values(PIVOTS[key] ?? {}).map(maskOf).find((m) => m & (1 << k)) ?? 0) : 0;
    const known = SHAPES[key]?.[sort];
    if (known) return { grip: known[0], rise: known[1] ?? 0, deck: known[2] ?? 0, turns, burns, piece };
    const near = u.parts.reduce((n, p, j) => (j === k ? n : Math.min(n, Math.hypot(p[1] - f, p[2] - r, p[3] - h))), Infinity);
    const rise = sort === "patte" || sort === "jambe" ? -h : 0;
    return { grip: Math.max(GRIP[0] * radius, Math.min(GRIP[1] * radius, near / 2)), rise, deck: 0, turns, burns, piece };
  });
}

/** Pivot du modèle de l'unité `key` qui porte les composants tournés vers la cible (Turn) ; null : aucun. */
export const turnPivot = (key: string): string | null => TURNS[key]?.on ?? null;

/** Composants (un bit par rang, tous sous 32) dont le pivot `name` du modèle de l'unité `key` est la pièce : elle disparaît quand ils
 * sont tous détruits ; 0 : aucun. */
export function partPivot(key: string, name: string): number {
  const ranks = PIVOTS[key]?.[name.slice(name.lastIndexOf("#") + 1)];
  return ranks ? maskOf(ranks) : 0;
}

/** L'unité, dont les équipements installés sont `mods`, porte-t-elle le composant `k` ? (sim composants::fitted) */
export function fitted(t: Pick<UnitParts, "parts" | "kinds">, k: number, mods: readonly number[] | undefined): boolean {
  const needs = t.kinds[t.parts[k][0]].needs;
  if (!needs) return true;
  if (mods) for (const m of needs) if (mods.includes(m)) return true;
  return false;
}

/** Place du composant `k` (cases, depuis l'origine de l'unité, axes du monde) sur une unité de cap `facing` ; `turn` : où en est la pièce
 * qui tourne vers la cible (null : elle est dans l'axe) ; `p` : une autre place que la sienne, écrite comme elle (là où il brûle). Écrit
 * dans `out`. */
export function partSpot(t: PartPlaces, k: number, facing: number, turn: Turn | null, out: Point, p: readonly number[] = t.parts[k]): Point {
  let f = p[1], r = p[2];
  if (turn && t.shapes[k].turns) {
    const c = Math.cos(turn.a), s = Math.sin(turn.a);
    const df = f - turn.f, dr = r - turn.r;
    f = turn.f + df * c + dr * s;
    r = turn.r + dr * c - df * s;
  }
  const c = Math.cos(facing), s = Math.sin(facing);
  out.x = (f * c - r * s) / 256;
  out.y = p[3] / 256;
  out.z = (f * s + r * c) / 256;
  return out;
}

/** Profondeur (cases) derrière la coque que touche le curseur à partir de laquelle un composant est caché par un vaisseau géant (la coque
 * du vaisseau amiral passe au large de son modèle, render/hullShell.ts) ; le pont d'un hangar se voit sous ses arceaux. */
const BEHIND = 1.8;
const BEHIND_DECK = 2.1;
/** Plus petit rayon à l'écran (pixels) d'un composant qu'on peut montrer du curseur : vu de plus loin, c'est l'unité entière qu'on montre. */
export const PART_PX = 7;
const AT: Point = { x: 0, y: 0, z: 0 };

/** Ce que montre un rayon de la caméra. `o` : son départ (cases, depuis l'origine de l'unité) ; `d` : sa direction (unitaire) ; `hit` :
 * distance à laquelle il touche la coque (Infinity : inconnue) ; `min` : rayon (1/256 de case) sous lequel un composant est trop petit
 * à l'écran pour être visé. */
export interface PartRay {
  o: Point;
  d: Point;
  hit: number;
  min: number;
}

/**
 * Composant en service que montre le rayon `ray`, sur une unité de cap `facing` dont `down` sont les composants détruits
 * (ModView.down) et `mods` les équipements : le plus proche du rayon ; -1 : aucun, la coque est nue à cet endroit. Un petit l'emporte
 * sur le hangar qui le porte ; sans coque connue, un composant plus près de la caméra l'emporte sur celui qui est derrière.
 */
export function partAt(t: PartPlaces, down: number | undefined, mods: readonly number[] | undefined, facing: number, turn: Turn | null, ray: PartRay): number {
  const { o, d, hit, min } = ray;
  const c = Math.cos(facing), s = Math.sin(facing);
  const lean = hit < Infinity ? 0 : 64 / t.radius;
  const mid = -(o.x * d.x + o.y * d.y + o.z * d.z);
  let best = -1;
  let score = 0;
  for (let k = 0; k < t.parts.length; k++) {
    const { grip, rise, deck } = t.shapes[k];
    if (grip < min || partDown(down, k) || !fitted(t, k, mods)) continue;
    let along: number, away: number;
    if (deck) {
      // où le rayon traverse le plan du pont
      const [, f, r, up] = t.parts[k];
      along = (up / 256 - o.y) / (d.y || -1e-6);
      const x = o.x + d.x * along, z = o.z + d.z * along;
      away = Math.hypot(Math.max(0, Math.abs((x * c + z * s) * 256 - f) - deck), (z * c - x * s) * 256 - r);
    } else {
      // le point de sa hauteur le plus proche du rayon
      partSpot(t, k, facing, turn, AT);
      const x = AT.x - o.x, foot = AT.y - o.y, z = AT.z - o.z;
      const up = ((x * d.x + foot * d.y + z * d.z) * d.y - foot) / Math.max(1e-6, 1 - d.y * d.y);
      const y = foot + Math.max(Math.min(0, rise / 256), Math.min(Math.max(0, rise / 256), up));
      along = x * d.x + y * d.y + z * d.z;
      away = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) * 256;
    }
    const near = away / grip;
    if (near > 1 || along > hit + (deck ? BEHIND_DECK : BEHIND)) continue;
    const v = near + (deck ? 1 : 0) + lean * (along - mid);
    if (best < 0 || v < score) {
      score = v;
      best = k;
    }
  }
  return best;
}
