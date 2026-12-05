// Barre de sélection rapide (en haut à droite, ui/QuickBar.svelte) : ouvriers, commandant, usines du joueur.
// - Ouvriers : bâtisseurs qui ne sont pas un commandant (ingénieurs des Industriels, `units::is_engineer` ; semeurs de
//   la Souche ; les Transhumants n'en ont pas, le bouton est caché). Clic : les inactifs, ou tous s'il n'y en a aucun.
// - Commandant : robot de commandement, Reine ou Arche(s). Clic : le sélectionner.
// - Usines : bâtiments de classe Factory terminés (usines terrestre, aérienne, navale, portique ; graine-mère, couveuse,
//   frayère ; atelier). Clic : toutes.
// Le même bouton, ou son raccourci, une deuxième fois sur la sélection qu'il vient de faire : ouvriers et commandant,
// la caméra se centre sur eux ; usines, l'usine suivante seule (les inactives, file vide, s'il y en a, sinon toutes ; par
// référence croissante, en boucle), caméra centrée sur elle.
// L'image de rendu porte toutes les unités mais seulement les bâtiments de la zone vue : les usines viennent d'une
// requête au Worker (`quickFactories`, sur les données pour les bots), relue au plus une fois par seconde et à chaque clic.
// Ce module ne dépend ni de Svelte ni du DOM, pour être testé seul.
import { BClass, PLAYER_WORDS, RACE_SOUCHE, RACE_TRANSH, UF, UNIT_WORDS, type GameData, type UnitDef } from "@supreme/shared";

export type QuickId = "workers" | "commander" | "factories";

/** Sous-unités par case (positions des unités dans l'image, `orders.ts` TILE). */
const TILE = 256;

/** Bâtisseur qui n'est pas un commandant : ingénieurs des Industriels (`isEngineer`), semeur de la Souche. */
export function isWorker(u: UnitDef): boolean {
  return !u.commander && u.buildPower > 0;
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
  const workers = d.units.filter((u) => (u.race ?? 0) === race && isWorker(u));
  if (workers.length) {
    const label = race === RACE_SOUCHE ? "Semeurs" : "Ingénieurs";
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
    const worker = isWorker(u);
    if (!worker && !u.commander) continue;
    const t = { id: buf[o] >>> 0, x: buf[o + 2] / TILE, y: buf[o + 3] / TILE, idle: (((w1 >>> 16) & 0xff) & UF.IDLE) !== 0 };
    (worker ? s.workers : s.commanders).push(t);
  }
  const byId = (a: QuickThing, b: QuickThing) => a.id - b.id;
  s.workers.sort(byId);
  s.commanders.sort(byId);
  return s;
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

/** Dernière sélection faite par la barre (pour reconnaître le deuxième clic). */
export interface QuickLast {
  id: QuickId;
  ids: number[];
}

export interface QuickPick {
  /** nouvelle sélection (vide : rien à sélectionner, la sélection ne change pas) */
  ids: number[];
  /** point où centrer la caméra (cases), ou null */
  focus: { x: number; y: number } | null;
}

const idsOf = (l: QuickThing[]) => l.map((t) => t.id);
const center = (l: QuickThing[]) => (l.length ? { x: l.reduce((a, t) => a + t.x, 0) / l.length, y: l.reduce((a, t) => a + t.y, 0) / l.length } : null);

/** La sélection actuelle est exactement celle que ce bouton vient de faire (deuxième clic, double clic). */
export function isRepeat(id: QuickId, last: QuickLast | null, selected: ReadonlySet<number>): boolean {
  return !!last && last.id === id && last.ids.length > 0 && last.ids.length === selected.size && last.ids.every((x) => selected.has(x));
}

/** Ce que fait un clic (ou le raccourci) sur un bouton de la barre. */
export function quickPick(id: QuickId, s: QuickScan, selected: ReadonlySet<number>, last: QuickLast | null): QuickPick {
  const again = isRepeat(id, last, selected);
  if (id === "workers") {
    const idle = s.workers.filter((t) => t.idle);
    const pick = idle.length ? idle : s.workers;
    // deuxième clic : la même sélection (encore vivante), caméra centrée dessus
    if (again) {
      const live = s.workers.filter((t) => selected.has(t.id));
      if (live.length) return { ids: idsOf(live), focus: center(live) };
    }
    return { ids: idsOf(pick), focus: null };
  }
  if (id === "commander") {
    if (again) {
      const live = s.commanders.filter((t) => selected.has(t.id));
      if (live.length) return { ids: idsOf(live), focus: center(live) };
    }
    return { ids: idsOf(s.commanders), focus: null };
  }
  // usines : toutes, puis une à une (les inactives d'abord), caméra centrée
  if (!again) return { ids: idsOf(s.factories), focus: null };
  const idle = s.factories.filter((t) => t.idle);
  const ring = idle.length ? idle : s.factories;
  if (!ring.length) return { ids: [], focus: null };
  // après l'usine seule de la sélection précédente ; après toutes (premier passage) : la première
  const cur = last && last.ids.length === 1 ? last.ids[0] : -1;
  const next = ring.find((t) => t.id > cur) ?? ring[0];
  return { ids: [next.id], focus: { x: next.x, y: next.y } };
}
