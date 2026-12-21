// Barre de sélection rapide (en haut à droite, ui/QuickBar.svelte) : ouvriers, commandant, usines du joueur.
// - Ouvriers : unités de l'économie (`isCivilian`) : bâtisseurs qui ne sont pas un commandant (ingénieurs des
//   Industriels, `units::is_engineer` ; semeurs de la Souche) et chariots de convoi des Transhumants (« Chariots »,
//   19 décembre 2026 ; avant, pas de bouton pour eux), collecteurs des Anciens (« Collecteurs », 21 décembre 2026 ;
//   `isQuickWorker`).
// - Commandant : robot de commandement, Reine ou Arche(s).
// - Usines : bâtiments de classe Factory terminés (usines terrestre, aérienne, navale, portique ; graine-mère, couveuse,
//   frayère ; atelier).
// Clic (ou raccourci) : un seul, caméra centrée sur lui ; à chaque clic suivant sur la sélection qu'il vient de faire,
// le suivant (ouvriers et usines : parmi les inactifs s'il y en a, sinon tous ; usines et commandants par identifiant
// croissant, en boucle ; ouvriers au plus près de la vue, `nearPick`, comme le constructeur inactif de Tab / I).
// Double clic (ou raccourci deux fois de suite) : tous, et la caméra revient où elle était avant le premier clic
// (game/clientSelection.ts, `quickSelect`). Demandé par l'utilisateur le 18 décembre 2026 ; avant, un clic prenait
// tout (ouvriers : les inactifs) et le deuxième centrait la caméra ou passait aux usines une à une.
// L'image de rendu porte toutes les unités mais seulement les bâtiments de la zone vue : les usines viennent d'une
// requête au Worker (`quickFactories`, sur les données pour les bots), relue au plus une fois par seconde et à chaque clic.
// Ce module ne dépend ni de Svelte ni du DOM, pour être testé seul.
import { BClass, PLAYER_WORDS, RACE_LEGAT, RACE_SOUCHE, RACE_TRANSH, UF, UNIT_WORDS, type GameData, type UnitDef } from "@supreme/shared";
import { isCollector } from "./harvest.ts";

export type QuickId = "workers" | "commander" | "factories";

/** Sous-unités par case (positions des unités dans l'image, `orders.ts` TILE). */
const TILE = 256;

/** Bâtisseur qui n'est pas un commandant : ingénieurs des Industriels (`isEngineer`), semeur de la Souche. */
export function isWorker(u: UnitDef): boolean {
  return !u.commander && u.buildPower > 0;
}

/** Unité de l'économie : ouvrier (ingénieur, semeur) ou chariot de convoi des Transhumants (navettes de leurs soutes ;
 * ils n'ont pas de bâtisseurs). Bouton « ouvriers » de la barre, et cadre de sélection (boxPick.ts). */
export function isCivilian(u: UnitDef): boolean {
  return isWorker(u) || u.key === "t_cart";
}

/** Ouvrier d'une race, pour la barre et le constructeur inactif : unité de l'économie (`isCivilian`) ou collecteur des
 * Anciens (le cadre de sélection, lui, ne compte pas le collecteur parmi l'économie : boxPick.ts). */
export function isQuickWorker(u: UnitDef): boolean {
  return isCivilian(u) || isCollector(u);
}

export interface QuickButton {
  id: QuickId;
  /** libellé (pluriel pour les ouvriers et les usines) */
  label: string;
  /** clé de l'icône générée (sprites.ts) et catégorie */
  cat: "units" | "buildings";
  sprite: string;
  /** icône vectorielle de repli (Icon.svelte) */
  icon: string;
  /** action du clavier (keymap.ts) qui fait la même chose, s'il y en a une */
  action: string;
}

/** Boutons de la barre pour une race (ceux qui n'ont pas de sens pour elle sont absents). */
export function quickButtons(d: GameData, race: number): QuickButton[] {
  const out: QuickButton[] = [];
  const workers = d.units.filter((u) => (u.race ?? 0) === race && isQuickWorker(u));
  if (workers.length) {
    const label = race === RACE_SOUCHE ? "Semeurs" : race === RACE_TRANSH ? "Chariots" : race === RACE_LEGAT ? "Collecteurs" : "Ingénieurs";
    out.push({ id: "workers", label, cat: "units", sprite: workers[0].key, icon: "production", action: "selectWorkers" });
  }
  const cmd = d.units.find((u) => (u.race ?? 0) === race && u.commander);
  if (cmd) out.push({ id: "commander", label: cmd.name, cat: "units", sprite: cmd.key, icon: "user", action: "commander" });
  const fac = d.buildings.find((b) => (b.race ?? 0) === race && b.cls === BClass.Factory);
  if (fac) {
    const label = race === RACE_SOUCHE ? "Pondoirs" : race === RACE_TRANSH ? "Ateliers" : "Usines";
    out.push({ id: "factories", label, cat: "buildings", sprite: fac.key, icon: "factory", action: "selectFactories" });
  }
  return out;
}

/**
 * Série d'appuis « au plus près de la vue » (bouton des ouvriers, constructeur inactif de Tab / I ; demandé par
 * l'utilisateur le 21 décembre 2026, avant : par identifiant croissant). `ax`, `ay` : centre de la vue au sol au premier
 * appui (cases) ; `seen` : ceux déjà donnés, dans l'ordre ; `vx`, `vy` : où la caméra est restée après le dernier appui.
 */
export interface NearSeries {
  ax: number;
  ay: number;
  seen: number[];
  vx: number;
  vy: number;
}

/** Écart (cases) de la caméra en deçà duquel la vue n'a pas bougé depuis le dernier appui. */
const VIEW_EPS = 0.25;

/**
 * Le plus proche du centre de la vue (`view`, cases ; égalité : le plus petit identifiant). Tant que la caméra est où
 * le dernier appui l'a mise, l'appui suivant continue la série : le suivant par distance au centre de la vue du premier
 * appui, sans repasser sur ceux déjà donnés ; tous donnés, la série repart du plus proche (autre que l'actuel). La vue a
 * bougé : nouvelle série depuis ce nouveau centre. `back` (Maj) : revient au précédent de la série.
 */
export function nearPick<T extends { id: number; x: number; y: number }>(ring: readonly T[], view: { x: number; z: number }, prev: NearSeries | null, back = false): { pick: T; series: NearSeries } | null {
  if (!ring.length) return null;
  const cont = !!prev && Math.abs(view.x - prev.vx) <= VIEW_EPS && Math.abs(view.z - prev.vy) <= VIEW_EPS;
  const ax = prev && cont ? prev.ax : view.x;
  const ay = prev && cont ? prev.ay : view.z;
  const d2 = (t: T) => (t.x - ax) ** 2 + (t.y - ay) ** 2;
  const order = ring.slice().sort((a, b) => d2(a) - d2(b) || a.id - b.id);
  const byId = new Map(order.map((t) => [t.id, t]));
  const old = prev && cont ? prev.seen : [];
  let seen = old.filter((id) => byId.has(id));
  let pick: T;
  if (back) {
    if (seen.length > 1) seen.pop();
    pick = seen.length ? byId.get(seen[seen.length - 1])! : order[0];
    if (!seen.length) seen = [pick.id];
  } else {
    const done = new Set(seen);
    const next = order.find((t) => !done.has(t.id));
    if (next) {
      pick = next;
      seen = [...seen, next.id];
    } else {
      const cur = old[old.length - 1];
      pick = order.find((t) => t.id !== cur) ?? order[0];
      seen = [pick.id];
    }
  }
  return { pick, series: { ax, ay, seen, vx: pick.x, vy: pick.y } };
}

export interface QuickThing {
  /** identifiant d'unité ou référence de bâtiment */
  id: number;
  /** centre, en cases */
  x: number;
  y: number;
  /** ouvrier sans ordre (UF.IDLE) ; usine terminée à la file vide */
  idle: boolean;
  /** usine : son type de bâtiment */
  kind?: number;
}

/** Ce que la barre peut sélectionner, par identifiant croissant. */
export interface QuickScan {
  workers: QuickThing[];
  commanders: QuickThing[];
  factories: QuickThing[];
}

/**
 * Nos ouvriers et commandants, lus dans l'image de rendu (sim/src/render.rs : elle porte toutes les unités) ; les
 * usines viennent d'ailleurs (`factoryRows`, `factoriesFrom`), l'image n'ayant que les bâtiments de la zone vue.
 */
export function scanQuick(d: GameData, buf: Int32Array, unitOff: number, nUnits: number, me: number, factories: QuickThing[]): QuickScan {
  const s: QuickScan = { workers: [], commanders: [], factories: me < 0 ? [] : factories };
  if (me < 0) return s;
  for (let i = 0, o = unitOff; i < nUnits; i++, o += UNIT_WORDS) {
    const w1 = buf[o + 1];
    if (((w1 >> 8) & 0xff) !== me) continue;
    const u = d.units[w1 & 0xff];
    if (!u) continue;
    const worker = isQuickWorker(u);
    if (!worker && !u.commander) continue;
    const t = { id: buf[o] >>> 0, x: buf[o + 2] / TILE, y: buf[o + 3] / TILE, idle: (((w1 >>> 16) & 0xff) & UF.IDLE) !== 0 };
    (worker ? s.workers : s.commanders).push(t);
  }
  const byId = (a: QuickThing, b: QuickThing) => a.id - b.id;
  s.workers.sort(byId);
  s.commanders.sort(byId);
  return s;
}

/**
 * Nos constructeurs inactifs (`UF.IDLE`), lus dans l'image de rendu : bâtisseurs de toutes les races (ingénieurs,
 * semeurs), commandants qui bâtissent, chariots de convoi des Transhumants et collecteurs des Anciens (`isQuickWorker`).
 * Raccourci Tab / I (`idleEngineer`).
 */
export function idleBuilders(d: GameData, buf: Int32Array, unitOff: number, nUnits: number, me: number): QuickThing[] {
  const out: QuickThing[] = [];
  if (me < 0) return out;
  for (let i = 0, o = unitOff; i < nUnits; i++, o += UNIT_WORDS) {
    const w1 = buf[o + 1];
    if (((w1 >> 8) & 0xff) !== me || !((((w1 >>> 16) & 0xff) & UF.IDLE) !== 0)) continue;
    const u = d.units[w1 & 0xff];
    if (!u || !(u.buildPower > 0 || isQuickWorker(u))) continue;
    out.push({ id: buf[o] >>> 0, x: buf[o + 2] / TILE, y: buf[o + 3] / TILE, idle: true });
  }
  return out;
}

/** Types de bâtiments usines (classe Factory), arguments de la requête `quickFactories` : joueur, puis ces types. */
export function factoryQuery(d: GameData, me: number): number[] {
  const kinds: number[] = [];
  d.buildings.forEach((b, i) => {
    if (b.cls === BClass.Factory) kinds.push(i);
  });
  return [me, ...kinds];
}

/** Mots par usine dans la réponse de `factoryRows` : référence, type | orientation << 8, x, y, inactive. */
export const FACTORY_ROW = 5;

/**
 * Dans le Worker, sur les données pour les bots (`Sim.botDump` : tous les bâtiments, mise en page de `parseBotDump` ;
 * mot 5 : construction, mot 7 : longueur de la file), nos usines terminées des types demandés (`factoryQuery`).
 * Inactive : file vide, rien à produire.
 */
export function factoryRows(buf: Int32Array, a: readonly number[]): number[] {
  const me = a[0];
  const kinds = new Set(a.slice(1));
  const out: number[] = [];
  let o = 8 + buf[1] * PLAYER_WORDS + buf[2] * 8;
  for (let i = 0; i < buf[3]; i++, o += 8) {
    const w = buf[o + 1];
    if (((w >> 8) & 0xff) !== me || !kinds.has(w & 0xff) || buf[o + 5] < 65536) continue;
    out.push(buf[o] >>> 0, (w & 0xff) | (((w >> 16) & 3) << 8), buf[o + 2], buf[o + 3], (buf[o + 7] & 0xffff) === 0 ? 1 : 0);
  }
  return out;
}

/** Usines de la réponse de `factoryRows` : centre en cases, par référence croissante. */
export function factoriesFrom(d: GameData, rows: readonly number[]): QuickThing[] {
  const out: QuickThing[] = [];
  for (let k = 0; k + FACTORY_ROW <= rows.length; k += FACTORY_ROW) {
    const b = d.buildings[rows[k + 1] & 0xff];
    if (!b) continue;
    const dir = rows[k + 1] >> 8;
    out.push({ id: rows[k], x: rows[k + 2] + (dir & 1 ? b.h : b.w) / 2, y: rows[k + 3] + (dir & 1 ? b.w : b.h) / 2, idle: rows[k + 4] === 1, kind: rows[k + 1] & 0xff });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** Compteurs des boutons : total et inactifs. */
export function quickCounts(s: QuickScan): Record<QuickId, { n: number; idle: number }> {
  const c = (l: QuickThing[]) => ({ n: l.length, idle: l.filter((t) => t.idle).length });
  return { workers: c(s.workers), commander: c(s.commanders), factories: c(s.factories) };
}

/** Dernière sélection faite par la barre (pour reconnaître le clic suivant, qui passe au suivant). */
export interface QuickLast {
  id: QuickId;
  ids: number[];
  /** ouvriers : la série au plus près de la vue (`nearPick`) */
  near?: NearSeries;
}

export interface QuickPick {
  /** nouvelle sélection (vide : rien à sélectionner, la sélection ne change pas) */
  ids: number[];
  /** point où centrer la caméra (cases), ou null */
  focus: { x: number; y: number } | null;
  /** ouvriers : la série à retenir (`nearPick`) */
  near?: NearSeries;
}

const idsOf = (l: QuickThing[]) => l.map((t) => t.id);

/** La sélection actuelle est exactement celle que ce bouton vient de faire (clic suivant). */
export function isRepeat(id: QuickId, last: QuickLast | null, selected: ReadonlySet<number>): boolean {
  return !!last && last.id === id && last.ids.length > 0 && last.ids.length === selected.size && last.ids.every((x) => selected.has(x));
}

/**
 * Ce que fait un bouton de la barre. Clic (`all` faux) : un seul, caméra centrée sur lui ; le suivant si la sélection
 * est celui que ce bouton vient de choisir (ouvriers et usines : parmi les inactifs s'il y en a). Ouvriers, avec `view`
 * (centre de la vue au sol, cases) : le plus proche de la vue, puis le suivant par distance (`nearPick`). Double clic
 * (`all`) : tous, sans centrer la caméra.
 */
export function quickPick(id: QuickId, s: QuickScan, selected: ReadonlySet<number>, last: QuickLast | null, all = false, view?: { x: number; z: number }): QuickPick {
  const list = id === "workers" ? s.workers : id === "commander" ? s.commanders : s.factories;
  if (all) return { ids: idsOf(list), focus: null };
  const idle = id === "commander" ? [] : list.filter((t) => t.idle);
  const ring = idle.length ? idle : list;
  if (!ring.length) return { ids: [], focus: null };
  if (id === "workers" && view) {
    const r = nearPick(ring, view, last?.id === "workers" ? (last.near ?? null) : null)!;
    return { ids: [r.pick.id], focus: { x: r.pick.x, y: r.pick.y }, near: r.series };
  }
  // après celui que ce bouton vient de choisir (s'il est encore la sélection) ; sinon le premier
  const cur = last && isRepeat(id, last, selected) && last.ids.length === 1 ? last.ids[0] : -1;
  const next = ring.find((t) => t.id > cur) ?? ring[0];
  return { ids: [next.id], focus: { x: next.x, y: next.y } };
}

/** Deux appuis du même raccourci de la barre à moins de tant de millisecondes : un double clic. */
export const QUICK_TWICE_MS = 400;
/** Délai (ms) pendant lequel un double clic ramène la caméra où elle était avant son premier clic. */
export const QUICK_CAM_MS = 1500;

/** Caméra (cases) d'avant le dernier clic simple d'un bouton de la barre, et sa date (ms). */
export interface QuickCam {
  id: QuickId;
  x: number;
  z: number;
  at: number;
}

/**
 * Caméra après un bouton de la barre : `to`, où la mettre (null : elle ne bouge pas), et `cam`, celle à retenir. Clic
 * simple : centrée sur l'élu, en retenant où elle était ; double clic (`all`) : elle revient où elle était avant son
 * premier clic, qui l'avait centrée sur un seul.
 */
export function quickCamera(id: QuickId, all: boolean, focus: { x: number; y: number } | null, cam: QuickCam | null, here: { x: number; z: number }, now: number): { to: { x: number; z: number } | null; cam: QuickCam | null } {
  if (all) return { to: cam && cam.id === id && now - cam.at < QUICK_CAM_MS ? { x: cam.x, z: cam.z } : null, cam: null };
  if (!focus) return { to: null, cam };
  return { to: { x: focus.x, z: focus.y }, cam: { id, x: here.x, z: here.z, at: now } };
}

/** Raccourci de la barre : `twice` au deuxième appui rapproché (QUICK_TWICE_MS), qui vaut un double clic ; `key`,
 * l'appui à retenir. */
export function keyTwice(prev: { id: QuickId; at: number } | null, id: QuickId, now: number): { twice: boolean; key: { id: QuickId; at: number } | null } {
  const twice = !!prev && prev.id === id && now - prev.at < QUICK_TWICE_MS;
  return { twice, key: twice ? null : { id, at: now } };
}
