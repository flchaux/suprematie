// Composants du vaisseau amiral des Anciens : le panneau qui les liste (ui/ShipParts.svelte), ce que visent nos tirs sur un
// vaisseau ennemi, le composant sous le curseur, et l'annonce de ceux qu'on perd ou qu'on détruit. Module pur (test :
// packages/client/test/composants.test.ts) ; règles et table : sim/src/legataires/composants.rs (`GameData.shipParts`).
import { partDown, type ShipParts } from "@supreme/shared";
import { fmtStat } from "./unitStats.ts";

/** Fiche d'un vaisseau amiral (requête `unit`, champ `parts`) : points de vie de chaque composant et maximum, rangs des
 * détruits, ce que visent les joueurs ([joueur, désignation, …]). */
export interface PartsInfo {
  hp: number[];
  max: number[];
  down: number[];
  marks: number[];
}

/** Rien en particulier : les tirs se répartissent sur le côté qui fait face au tireur. */
export const AIM_NONE = -1;

/** La désignation `code` couvre-t-elle le composant `k` ? (sim legataires::composants::covers) */
export function covers(t: ShipParts, code: number, k: number): boolean {
  return code === k || code === t.aimKind + t.parts[k][0] || (code === t.aimArms && k < t.arms);
}

/** Ce que vise le joueur `me` sur ce vaisseau (AIM_NONE : rien en particulier). */
export function aimOf(info: PartsInfo, me: number): number {
  for (let i = 0; i + 1 < info.marks.length; i += 2) if (info.marks[i] === me) return info.marks[i + 1];
  return AIM_NONE;
}

/** Désignation demandée par un clic, montrée sans attendre que la simulation l'ait reçue. */
export interface AimWish {
  id: number;
  code: number;
  until: number;
}
/** Temps (ms) pendant lequel elle l'emporte sur la fiche : l'aller de l'ordre, et la fiche suivante (400 ms). */
export const WISH_MS = 1500;
export function shownAim(real: number, wish: AimWish | null, id: number, now: number): number {
  return wish && wish.id === id && now < wish.until ? wish.code : real;
}

/** Écart à l'axe du vaisseau (1/256 de case) à partir duquel un composant a un côté. */
const SIDE = 100;
const sideOf = (r: number): number => (r < -SIDE ? -1 : r > SIDE ? 1 : 0);
const isDown = (info: PartsInfo, k: number): boolean => info.down.includes(k);
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** Composants de la sorte `kind` du côté `side` (-1 bâbord, 1 tribord, 0 dans l'axe), de la proue à la poupe. */
function partsOn(t: ShipParts, kind: number, side: number): number[] {
  return t.parts
    .map((_, k) => k)
    .filter((k) => t.parts[k][0] === kind && sideOf(t.parts[k][2]) === side)
    .sort((a, b) => t.parts[b][1] - t.parts[a][1]);
}

/** Nom d'un composant : « Batterie à plasma tribord 2 » (la deuxième depuis la proue), « Hangar bâbord », « Forge à drones ». */
export function partName(t: ShipParts, k: number): string {
  const [kind, , r] = t.parts[k];
  const side = sideOf(r);
  if (!side) return t.kinds[kind].name;
  const row = partsOn(t, kind, side);
  return `${t.kinds[kind].name} ${side < 0 ? "bâbord" : "tribord"}${row.length > 1 ? ` ${row.indexOf(k) + 1}` : ""}`;
}

/** Désignation d'un composant : la sorte, quand il est seul de la sienne (un même lieu, un seul code). */
export function aimCode(t: ShipParts, k: number): number {
  const kind = t.parts[k][0];
  return t.parts.filter((p) => p[0] === kind).length > 1 ? k : t.aimKind + kind;
}

/** Ce que couvre la désignation `code`, dans une phrase : « la coque », « toutes les armes », « batteries à plasma »… */
export function aimText(t: ShipParts, code: number): string {
  if (code === t.aimHull) return "la coque seule";
  if (code === t.aimArms) return "toutes les armes";
  return lower(code >= t.aimKind ? (t.kinds[code - t.aimKind]?.plural ?? "") : partName(t, code));
}

/** État d'un composant, comme les barres de vie des fiches. */
export type PartState = "ok" | "mid" | "low" | "down";

/** Une case du panneau : un composant, sa désignation. `frac` : part de ses points de vie. */
export interface PartCell {
  k: number;
  code: number;
  state: PartState;
  frac: number;
  tip: string;
}
/** Une ligne du panneau : les composants d'une sorte, bâbord puis tribord, de la proue à la poupe (un seul rang dans l'axe).
 * `code` : désignation de la sorte ; `up` sur `n` en service. */
export interface PartRow {
  name: string;
  code: number;
  sides: PartCell[][];
  up: number;
  n: number;
  tip: string;
}
/** Le panneau : armes puis systèmes, composants en service sur leur nombre, points de vie de tous les composants en service. */
export interface PartsView {
  arms: PartRow[];
  systems: PartRow[];
  armsUp: number;
  systemsUp: number;
  hp: number;
  max: number;
}

const CLICK = "\nClic : tous vos tirs sur ce vaisseau vont là ; un nouveau clic les répartit à nouveau.";

/** Bulle d'un composant : ce qui lui reste et ce qu'on perd avec ; détruit, sa réparation. `click` : on peut le viser. */
function cellTip(t: ShipParts, info: PartsInfo, k: number, click: boolean): string {
  const lost = t.kinds[t.parts[k][0]].lost;
  const [hp, max] = [info.hp[k], info.max[k]];
  if (!isDown(info, k)) return `${partName(t, k)} : ${fmtStat(hp)} / ${fmtStat(max)} PV. À zéro : ${lost}.${click ? CLICK : ""}`;
  const mend = hp > 0 ? ` Réparation : ${Math.floor((hp * 100) / max)} %, de retour en service à ${t.back / 10} %.` : " Réparation dans le lien de la Cité.";
  return `${partName(t, k)} : hors service (${lost}).${mend}`;
}

/** Ce que montre le panneau pour la fiche `info` ; `click` : un vaisseau ennemi, dont les composants se visent. */
export function partsView(t: ShipParts, info: PartsInfo, click: boolean): PartsView {
  const row = (kind: number): PartRow => {
    const K = t.kinds[kind];
    const ks = t.parts.map((_, k) => k).filter((k) => t.parts[k][0] === kind);
    const up = ks.filter((k) => !isDown(info, k));
    const cell = (k: number): PartCell => {
      const frac = Math.max(0, Math.min(1, info.hp[k] / Math.max(1, info.max[k])));
      return { k, code: aimCode(t, k), frac, state: isDown(info, k) ? "down" : frac < 0.3 ? "low" : frac < 0.6 ? "mid" : "ok", tip: cellTip(t, info, k, click) };
    };
    const sum = (of: number[]) => up.reduce((n, k) => n + of[k], 0);
    const life = up.length ? `${up.length} sur ${ks.length} en service, ${fmtStat(sum(info.hp))} / ${fmtStat(sum(info.max))} PV` : "hors service";
    return {
      name: ks.length > 1 ? K.plural : K.name,
      code: t.aimKind + kind,
      sides: [-1, 0, 1].map((s) => partsOn(t, kind, s).map(cell)).filter((s) => s.length),
      up: up.length,
      n: ks.length,
      // (seul de sa sorte : la sorte et le composant se confondent)
      tip: ks.length === 1 ? cellTip(t, info, ks[0], click) : `${K.plural} : ${life}.${click && up.length ? "\nClic : vos tirs visent ce qui en reste, le plus proche d'abord ; un nouveau clic les répartit à nouveau." : ""}`,
    };
  };
  const rows = t.kinds.map((_, kind) => row(kind));
  const armKinds = t.parts[t.arms - 1][0] + 1;
  const live = t.parts.map((_, k) => k).filter((k) => !isDown(info, k));
  return {
    arms: rows.slice(0, armKinds),
    systems: rows.slice(armKinds),
    armsUp: live.filter((k) => k < t.arms).length,
    systemsUp: live.filter((k) => k >= t.arms).length,
    hp: live.reduce((n, k) => n + info.hp[k], 0),
    max: info.max.reduce((n, x) => n + x, 0),
  };
}

/** Ce qu'on voit d'un composant, par sorte (1/256 de case) : rayon, et hauteur au-dessus de sa place (la flèche du générateur). Un
 * hangar : la demi-largeur de son pont, et sa demi-longueur DECK. */
const SHAPE: Record<string, { grip: number; rise: number }> = {
  rayon: { grip: 330, rise: 175 },
  batterie: { grip: 260, rise: 150 },
  canon: { grip: 220, rise: 0 },
  tourelle: { grip: 190, rise: 90 },
  forge: { grip: 280, rise: 0 },
  hangar: { grip: 330, rise: 0 },
  bouclier: { grip: 260, rise: 840 },
  propulseur: { grip: 300, rise: 0 },
  passerelle: { grip: 260, rise: 115 },
};
const DECK = 1150;
const shapeOf = (t: ShipParts, k: number) => SHAPE[t.kinds[t.parts[k][0]].key] ?? SHAPE.forge;
export const gripOf = (t: ShipParts, k: number): number => shapeOf(t, k).grip;
/** Profondeur (cases) derrière la coque lâche que touche le curseur (render/hullShell.ts, une à deux cases au large du modèle) à
 * partir de laquelle un composant est caché par le vaisseau ; le pont d'un hangar se voit sous ses arceaux. */
const BEHIND = 2.5;
const BEHIND_DECK = 3;

interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * Composant en service que montre un rayon de la caméra, parti de `o` (cases, depuis l'origine du vaisseau) dans la direction `d`
 * (unitaire), qui touche la coque à la distance `hit` : le plus proche du rayon ; -1 : aucun, la coque est nue à cet endroit.
 * `facing` : cap du vaisseau ; `down` : composants détruits (ModView.down). Un petit l'emporte sur le hangar qui le porte.
 */
export function partAt(t: ShipParts, down: number | undefined, facing: number, o: Point, d: Point, hit: number): number {
  const c = Math.cos(facing), s = Math.sin(facing);
  let best = -1;
  let score = 2;
  for (let k = 0; k < t.parts.length; k++) {
    if (partDown(down, k)) continue;
    const [kind, f, r, up] = t.parts[k];
    const deck = t.kinds[kind].key === "hangar";
    let along: number, away: number;
    if (deck) {
      // où le rayon traverse le plan du pont
      along = (up / 256 - o.y) / (d.y || -1e-6);
      const x = o.x + d.x * along, z = o.z + d.z * along;
      away = Math.hypot(Math.max(0, Math.abs((x * c + z * s) * 256 - f) - DECK), (z * c - x * s) * 256 - r);
    } else {
      // le point de sa hauteur le plus proche du rayon
      const x = (f * c - r * s) / 256 - o.x, foot = up / 256 - o.y, z = (f * s + r * c) / 256 - o.z;
      const rise = ((x * d.x + foot * d.y + z * d.z) * d.y - foot) / Math.max(1e-6, 1 - d.y * d.y);
      const y = foot + Math.max(0, Math.min(shapeOf(t, k).rise / 256, rise));
      along = x * d.x + y * d.y + z * d.z;
      away = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) * 256;
    }
    const near = away / gripOf(t, k);
    if (near > 1 || along > hit + (deck ? BEHIND_DECK : BEHIND)) continue;
    if (near + (deck ? 1 : 0) < score) {
      score = near + (deck ? 1 : 0);
      best = k;
    }
  }
  return best;
}

/**
 * Annonce d'un événement EV.L_PART sur le composant `k` ; null : rien à dire (un canon parmi d'autres). `down` : composants
 * détruits après lui ; `back` : il reprend du service ; `own` : notre vaisseau ; `aimed` : nos tirs ne visaient que lui.
 */
export function partNews(t: ShipParts, k: number, down: number, back: boolean, own: boolean, aimed: boolean): string | null {
  const who = own ? "Vaisseau amiral" : "Vaisseau amiral ennemi";
  const kind = t.parts[k][0];
  const all = (ks: (j: number) => boolean) => t.parts.every((_, j) => !ks(j) || partDown(down, j));
  // (la forge à drones, dernière des armes, compte ici avec les systèmes : elle est seule de sa sorte)
  const system = k >= t.arms - 1;
  if (back) return own && system ? `${who} : ${lower(partName(t, k))} de nouveau en service` : null;
  if (k < t.arms && all((j) => j < t.arms)) return `${who} : plus aucune arme`;
  const n = t.parts.filter((p) => p[0] === kind).length;
  if (system || n === 1) return `${who} : ${lower(partName(t, k))} hors service (${t.kinds[kind].lost})`;
  if (all((j) => t.parts[j][0] === kind)) return `${who} : les ${n} ${lower(t.kinds[kind].plural)} sont hors service`;
  return aimed ? `${who} : ${lower(partName(t, k))} hors service` : null;
}

/** Rang du composant dont le pivot `name` du modèle est la tourelle (batteries « tourelle_1d » à « tourelle_4g », de la proue à la
 * poupe, d à bâbord) ; -1 : aucun. */
export function partPivot(name: string): number {
  const m = /^tourelle_([1-4])([dg])$/.exec(name);
  return m ? 2 * Number(m[1]) - (m[2] === "d" ? 1 : 0) : -1;
}
