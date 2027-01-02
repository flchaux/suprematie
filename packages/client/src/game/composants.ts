// Composants des grandes unités : leurs noms, le panneau qui les liste (ui/UnitParts.svelte), ce que visent nos tirs sur une unité
// ennemie et l'annonce de ceux qu'on perd ou qu'on détruit. Module pur (test : packages/client/test/composants.test.ts). Règles :
// sim/src/composants.rs ; tables : sim/src/composants/plans.rs (`GameData.unitParts`) ; place dans la vue : game/composantsPlace.ts.
import { Layer, partDown, type GameData, type PartRole, type PartTables, type UnitDef, type UnitParts } from "@supreme/shared";
import { SLOT_KINDS, type CiteInfo } from "./cite.ts";
import { fitted, shapesOf, type PartShape } from "./composantsPlace.ts";
import { fmtStat } from "./unitStats.ts";

/** Composants d'une sorte de grande unité, tels que les lisent l'interface et le rendu. */
export interface PartsTable extends UnitParts, Omit<PartTables, "units"> {
  /** nom de l'unité dans les annonces, féminin ou non ; un organisme a un corps, pas une coque */
  unit: string;
  she: boolean;
  bio: boolean;
  /** la Cité des Anciens, posée ou en vol : ses bâtiments de dalle complètent ses composants */
  cite: boolean;
  /** vaisseau : bâbord et tribord, pas gauche et droite */
  ship: boolean;
  radius: number;
  /** par composant : côté (-1 bâbord ou gauche, 1 tribord ou droite, 0 dans l'axe), nom, désignation, ce qu'on en voit */
  side: number[];
  names: string[];
  codes: number[];
  shapes: PartShape[];
  /** comment ils se réparent (bulles du panneau) */
  mend: string;
  /** sortes de bâtiments de dalle qui ont des armes */
  armed: number[];
}

/** Fiche d'une grande unité (requête `unit`, champ `parts`) : points de vie de chaque composant et maximum (0 : un équipement qu'elle ne
 * porte pas), rangs des détruits, ce que visent les joueurs ([joueur, désignation, …]). */
export interface PartsInfo {
  hp: number[];
  max: number[];
  down: number[];
  marks: number[];
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- noms ----------
/** Unités au nom féminin : « Forteresse marchante ennemie ». */
const SHE = new Set(["spider", "fortress", "medusa", "hive", "cite", "cite_vol"]);
/** Sortes au nom féminin, d'après leur premier mot : « Patte avant droite ». */
const SHE_PART = /^(Batterie|Tourelle|Mitrailleuse|Nacelle|Baie|Patte|Jambe|Hélice) /;

/** Rangs des composants de la sorte `kind` du côté `on`, de l'avant à l'arrière. */
function rankedOn(u: UnitParts, side: readonly number[], kind: number, on: number): number[] {
  return u.parts
    .map((_, k) => k)
    .filter((k) => u.parts[k][0] === kind && side[k] === on)
    .sort((a, b) => u.parts[b][1] - u.parts[a][1]);
}

/**
 * Nom du composant `k` : « Batterie à plasma tribord 2 » (la deuxième depuis la proue), « Hangar bâbord », « Patte avant droite »,
 * « Tourelle laser arrière » ; « Forge à drones » tout court quand il est seul de sa sorte.
 */
function nameOf(u: UnitParts, side: readonly number[], ship: boolean, k: number): string {
  const kind = u.parts[k][0];
  const { name } = u.kinds[kind];
  const she = SHE_PART.test(`${name} `);
  const row = rankedOn(u, side, kind, side[k]);
  const i = row.indexOf(k);
  const middle = she ? " centrale" : " central";
  const between = side[k] === 0 && u.parts.some((p, j) => p[0] === kind && side[j] !== 0);
  const at = row.length > 3 ? ` ${i + 1}` : row.length < 2 ? (between ? middle : "") : i === 0 ? " avant" : i === row.length - 1 ? " arrière" : middle;
  if (!side[k]) return name + at;
  if (ship) return `${name} ${side[k] < 0 ? "bâbord" : "tribord"}${at}`;
  return `${name}${at} ${side[k] < 0 ? "gauche" : she ? "droite" : "droit"}`;
}

function tableOf(d: GameData, def: UnitDef, all: PartTables): PartsTable | null {
  const u = all.units[def.key];
  if (!u) return null;
  const { back, aimKind, aimArms, aimHull, aimSlabs, aimSlab } = all;
  const cite = def.key === "cite" || def.key === "cite_vol";
  const ship = def.layer >= Layer.Naval && !def.bio;
  // (un composant a un côté quand sa sorte a son pendant en face)
  const side = u.parts.map(([kind, f, r, h]) => (r && u.parts.some((p) => p[0] === kind && p[1] === f && p[2] === -r && p[3] === h) ? Math.sign(r) : 0));
  return {
    ...u, back, aimKind, aimArms, aimHull, aimSlabs, aimSlab, cite, ship, side,
    unit: cite ? "Cité" : def.name,
    she: SHE.has(def.key),
    bio: def.bio,
    radius: def.radius,
    names: u.parts.map((_, k) => nameOf(u, side, ship, k)),
    // (seul de sa sorte : la sorte, pour qu'un même lieu n'ait qu'un code)
    codes: u.parts.map(([kind], k) => (u.parts.filter((p) => p[0] === kind).length > 1 ? k : aimKind + kind)),
    shapes: shapesOf(def.key, def.radius, u),
    mend: cite ? "avec l'énergie de la Cité" : def.key === "l_amiral" ? "dans le lien de la Cité" : `en même temps que ${def.bio ? "le corps" : "la coque"}`,
    armed: (d.citeGuns?.slab ?? []).flatMap((guns, i) => (guns.length ? [i + 1] : [])),
  };
}

const TABLES = new WeakMap<GameData, (PartsTable | null)[]>();
/** Table de chaque type d'unité (null : pas une grande unité), calculée une fois. */
export function partsTables(d: GameData): (PartsTable | null)[] {
  let t = TABLES.get(d);
  if (!t) TABLES.set(d, (t = d.units.map((def) => (d.unitParts ? tableOf(d, def, d.unitParts) : null))));
  return t;
}
/** Table du type d'unité `kind` ; null : il n'a pas de composants. */
export const partsOf = (d: GameData, kind: number): PartsTable | null => partsTables(d)[kind] ?? null;

/** Les composants de rôle `role` de cette unité sont-ils tous hors service ? (faux si elle n'en a pas) */
export function roleLost(t: PartsTable, info: PartsInfo | null | undefined, role: PartRole): boolean {
  const ks = t.parts.map((_, k) => k).filter((k) => t.kinds[t.parts[k][0]].role === role);
  return !!info && ks.length > 0 && ks.every((k) => info.down.includes(k));
}

// ---------- visée ----------
/** Rien en particulier : les tirs se répartissent sur le côté qui fait face au tireur. */
export const AIM_NONE = -1;

/** La désignation `code` couvre-t-elle le composant `k` ? (sim composants::covers) */
export function covers(t: PartsTable, code: number, k: number): boolean {
  return code === k || code === t.aimKind + t.parts[k][0] || (code === t.aimArms && k < t.arms);
}

/** Couvre-t-elle le bâtiment de sorte `kind` de la dalle `i` (de 0) d'une Cité ? (sim legataires::visee::marked) */
export function coversSlab(t: PartsTable, code: number, i: number, kind: number): boolean {
  return kind > 0 && (code === t.aimSlab + i || code === t.aimSlabs + kind || (code === t.aimArms && t.armed.includes(kind)));
}

/** Ce que vise le joueur `me` sur cette unité (AIM_NONE : rien en particulier). */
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

/** Ce que couvre la désignation `code`, dans une phrase : « la coque seule », « toutes les armes », « batteries à plasma », « tourelle de
 * la dalle 7 »… (`slots` : bâtiment de chaque dalle d'une Cité) */
export function aimText(t: PartsTable, code: number, slots: readonly number[] = []): string {
  if (code === t.aimHull) return t.bio ? "le corps seul" : "la coque seule";
  if (code === t.aimArms) return "toutes les armes";
  if (code >= t.aimSlab) return `${lower(SLOT_KINDS[(slots[code - t.aimSlab] ?? 0) - 1]?.name ?? "bâtiment")} de la dalle ${code - t.aimSlab + 1}`;
  if (code > t.aimSlabs) return lower(SLOT_KINDS[code - t.aimSlabs - 1]?.plural ?? "");
  return lower(code >= t.aimKind ? (t.kinds[code - t.aimKind]?.plural ?? "") : t.names[code]);
}

// ---------- panneau ----------
/** État d'un composant, comme les barres de vie des fiches. */
export type PartState = "ok" | "mid" | "low" | "down";

/** Une case du panneau : un composant ou un bâtiment de dalle, sa désignation. `frac` : part de ses points de vie. */
export interface PartCell {
  code: number;
  state: PartState;
  frac: number;
  tip: string;
  aimed: boolean;
}
/** Les cases d'un côté, de l'avant à l'arrière ; `tag` : initiale de ce côté (vide : la sorte n'en a qu'un), `title` en toutes lettres. */
export interface PartSide {
  tag: string;
  title: string;
  cells: PartCell[];
}
/** Une ligne du panneau : les composants d'une sorte, côté par côté. `code` : désignation de la sorte ; `up` sur `n` en service (`slab` :
 * bâtiments de dalle, dont les détruits n'existent plus). */
export interface PartRow {
  name: string;
  code: number;
  sides: PartSide[];
  up: number;
  n: number;
  slab: boolean;
  tip: string;
}
/** Un groupe de lignes ; `code` : désignation du groupe entier (AIM_NONE : il ne se vise pas d'un coup). */
export interface PartGroup {
  label: string;
  code: number;
  rows: PartRow[];
  up: number;
  n: number;
}
/** Une barre de vie en tête du panneau : la coque, les composants, les bâtiments des dalles. */
export interface PartBar {
  label: string;
  hp: number;
  max: number;
  tip: string;
}
/** Le panneau ; `up` sur `n` : composants en service, bâtiments de dalle à part. */
export interface PartsView {
  bars: PartBar[];
  groups: PartGroup[];
  up: number;
  n: number;
}
/** Ce qu'il faut de la fiche d'une Cité pour ses bâtiments de dalle. */
export type SlabLife = Pick<CiteInfo, "slots" | "slotHp" | "slotMax">;

const stateOf = (frac: number): PartState => (frac < 0.3 ? "low" : frac < 0.6 ? "mid" : "ok");
const sum = (ks: readonly number[], of: readonly number[]): number => ks.reduce((n, k) => n + of[k], 0);

/** Ce que fera un clic, sur une case puis sur une ligne. */
const cellClick = (t: PartsTable): string => `\nClic : tous vos tirs sur ${t.cite ? "cette Cité" : t.ship ? "ce vaisseau" : "cette unité"} vont là ; un nouveau clic les répartit à nouveau.`;
const ROW_CLICK = "\nClic : vos tirs visent ce qui en reste, le plus proche d'abord ; un nouveau clic les répartit à nouveau.";

/** Bulle d'un composant : ce qui lui reste et ce qu'on perd avec ; détruit, sa réparation. `click` : on peut le viser. */
function cellTip(t: PartsTable, info: PartsInfo, k: number, click: boolean): string {
  const { lost } = t.kinds[t.parts[k][0]];
  const [hp, max] = [info.hp[k], info.max[k]];
  if (!info.down.includes(k)) return `${t.names[k]} : ${fmtStat(hp)} / ${fmtStat(max)} PV. À zéro : ${lost}.${click ? cellClick(t) : ""}`;
  const mend = hp > 0 ? `Réparation : ${Math.floor((hp * 100) / max)} %, de retour en service à ${t.back / 10} %.` : `Réparation ${t.mend}.`;
  return `${t.names[k]} : hors service (${lost}). ${mend}`;
}

/** Ligne de la sorte `kind` ; null : un équipement que l'unité ne porte pas. */
function partRow(t: PartsTable, info: PartsInfo, kind: number, aim: number, click: boolean): PartRow | null {
  const K = t.kinds[kind];
  const ks = t.parts.map((_, k) => k).filter((k) => t.parts[k][0] === kind && info.max[k] > 0);
  if (!ks.length) return null;
  const up = ks.filter((k) => !info.down.includes(k));
  const cell = (k: number): PartCell => {
    const frac = Math.max(0, Math.min(1, info.hp[k] / info.max[k]));
    const down = info.down.includes(k);
    return { code: t.codes[k], frac, state: down ? "down" : stateOf(frac), tip: cellTip(t, info, k, click), aimed: !down && covers(t, aim, k) };
  };
  const words = t.ship ? ["bâbord", "dans l'axe", "tribord"] : ["à gauche", "dans l'axe", "à droite"];
  const tags = t.ship ? "b·t" : "g·d";
  const sides = [-1, 0, 1].map((s) => ({ tag: tags[s + 1], title: words[s + 1], cells: rankedOn(t, t.side, kind, s).filter((k) => ks.includes(k)).map(cell) })).filter((s) => s.cells.length);
  if (sides.length === 1) sides[0].tag = "";
  const life = up.length ? `${up.length} sur ${ks.length} en service, ${fmtStat(sum(up, info.hp))} / ${fmtStat(sum(up, info.max))} PV` : "hors service";
  return {
    name: ks.length > 1 ? K.plural : K.name,
    code: t.aimKind + kind,
    sides,
    up: up.length,
    n: ks.length,
    slab: false,
    // (seul de sa sorte : la sorte et le composant se confondent)
    tip: ks.length === 1 ? cellTip(t, info, ks[0], click) : `${K.plural} : ${life}.${click && up.length ? ROW_CLICK : ""}`,
  };
}

/** Ligne des bâtiments de dalle de sorte `kind` d'une Cité ; null : elle n'en a pas debout. */
function slabRow(t: PartsTable, s: SlabLife, kind: number, aim: number, click: boolean): PartRow | null {
  const K = SLOT_KINDS[kind - 1];
  const max = Math.max(1, s.slotMax ?? 1);
  const hp = s.slotHp ?? [];
  const at = s.slots.map((_, i) => i).filter((i) => s.slots[i] === kind && hp[i] > 0);
  if (!at.length) return null;
  const cells = at.map((i): PartCell => {
    const frac = Math.min(1, hp[i] / max);
    const tip = `${K.name} (dalle ${i + 1}) : ${fmtStat(hp[i])} / ${fmtStat(max)} PV. À zéro : la dalle est vide, il reste à rebâtir.${click ? cellClick(t) : ""}`;
    return { code: t.aimSlab + i, frac, state: stateOf(frac), tip, aimed: coversSlab(t, aim, i, kind) };
  });
  return {
    name: at.length > 1 ? K.plural : K.name,
    code: t.aimSlabs + kind,
    sides: [{ tag: "", title: "", cells }],
    up: at.length,
    n: at.length,
    slab: true,
    tip: at.length === 1 ? cells[0].tip : `${K.plural} : ${at.length} dalles, ${fmtStat(sum(at, hp))} / ${fmtStat(at.length * max)} PV.${click ? ROW_CLICK : ""}`,
  };
}

/**
 * Ce que montre le panneau pour la fiche `info` d'une unité dont la coque a `life` points de vie. `aim` : ce que visent nos tirs ;
 * `click` : une unité ennemie, dont les composants se visent ; `slabs` : la fiche d'une Cité, pour ses bâtiments de dalle.
 */
export function partsView(t: PartsTable, info: PartsInfo, life: { hp: number; max: number }, aim: number, click: boolean, slabs: SlabLife | null = null): PartsView {
  const rows = t.kinds.map((_, kind) => partRow(t, info, kind, aim, click));
  const armKinds = t.parts[t.arms - 1][0] + 1;
  const built = t.cite && slabs ? SLOT_KINDS.map((k) => slabRow(t, slabs, k.kind, aim, click)) : [];
  const armed = (_: unknown, i: number) => t.armed.includes(i + 1);
  const group = (label: string, code: number, of: (PartRow | null)[]): PartGroup => {
    const shown = of.filter((r) => r !== null);
    return { label, code, rows: shown, up: shown.reduce((n, r) => n + r.up, 0), n: shown.reduce((n, r) => n + r.n, 0) };
  };
  const groups = [
    group("Armes", t.aimArms, [...rows.slice(0, armKinds), ...built.filter(armed)]),
    group("Systèmes", AIM_NONE, rows.slice(armKinds)),
    group("Bâtiments des dalles", AIM_NONE, built.filter((r, i) => !armed(r, i))),
  ].filter((g) => g.rows.length);
  const dies = t.cite ? "la Cité est détruite" : t.ship ? "le vaisseau est détruit" : "l'unité est détruite";
  const live = t.parts.map((_, k) => k).filter((k) => !info.down.includes(k));
  const bars: PartBar[] = [
    { label: t.bio ? "Corps" : "Coque", hp: Math.max(0, life.hp), max: life.max, tip: `À zéro, ${dies}, quel que soit l'état de ses composants. Un coup se partage : la moitié pour le composant touché, l'autre pour ${t.bio ? "le corps" : "la coque"}.` },
    { label: "Composants", hp: sum(live, info.hp), max: info.max.reduce((n, x) => n + x, 0), tip: `Points de vie de tous les composants en service. Réparation ${t.mend}.` },
  ];
  const stood = built.reduce((n, r) => n + (r?.n ?? 0), 0);
  if (slabs && stood) {
    const hp = (slabs.slotHp ?? []).reduce((n, x) => n + Math.max(0, x), 0);
    bars.push({ label: "Bâtiments", hp, max: stood * Math.max(1, slabs.slotMax ?? 1), tip: "Points de vie de tous les bâtiments des dalles. Un coup sur l'un d'eux n'abîme que lui ; détruit, il laisse sa dalle vide." });
  }
  const own = groups.flatMap((g) => g.rows).filter((r) => !r.slab);
  return { bars, groups, up: own.reduce((n, r) => n + r.up, 0), n: own.reduce((n, r) => n + r.n, 0) };
}

// ---------- annonces ----------
/** La perte de chaque composant s'annonce quand sa sorte n'en compte pas plus (moteurs, hangars, deux jambes) ; au-delà, seulement
 * celle du dernier : le panneau montre les autres. */
const FEW = 3;

/**
 * Annonce d'un événement EV.PART sur le composant `k` ; null : rien à dire (un canon, une patte parmi d'autres). `down` : composants
 * détruits après lui ; `mods` : équipements de l'unité ; `back` : il reprend du service ; `own` : notre unité ; `aimed` : nos tirs ne
 * visaient que lui.
 */
export function partNews(t: PartsTable, k: number, down: number, mods: readonly number[] | undefined, back: boolean, own: boolean, aimed: boolean): string | null {
  const who = own ? t.unit : `${t.unit} ${t.she ? "ennemie" : "ennemi"}`;
  const kind = t.parts[k][0];
  const K = t.kinds[kind];
  const name = lower(t.names[k]);
  const n = t.parts.filter((p) => p[0] === kind).length;
  const all = (of: (j: number) => boolean) => t.parts.every((_, j) => !of(j) || partDown(down, j) || !fitted(t, j, mods));
  const system = K.role !== "gun" && n <= FEW;
  if (back) return own && system ? `${who} : ${name} de nouveau en service` : null;
  if (t.arms > 1 && k < t.arms && all((j) => j < t.arms)) return `${who} : plus aucune arme`;
  if (system || n === 1) return `${who} : ${name} hors service (${K.lost})`;
  if (all((j) => t.parts[j][0] === kind)) return `${who} : les ${n} ${lower(K.plural)} sont hors service`;
  return aimed ? `${who} : ${name} hors service` : null;
}
