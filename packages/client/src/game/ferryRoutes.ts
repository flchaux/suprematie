// Navettes de transport (ordre 23, `units::ferry_step` dans sim/src/units.rs) : ce que le client en montre, logique
// sans affichage (testée dans Node : packages/client/test/ferryRoutes.test.ts).
//
// Tout vient de ce que le client reçoit déjà : l'image (mot d'ordre de chaque unité : code de son premier ordre et
// case visée, embarquement ou débarquement selon la phase ; drapeaux « sans ordre », « déployée », « chargée ») et
// la requête `orders` (`render::unit_orders`), qui donne les deux bouts de la navette. Rien dans la simulation.
import { UF, UNIT_WORDS, Layer, type UnitDef } from "@supreme/shared";

const TILE = 256;
/** code de l'ordre de navette (`Order::Ferry`, world.rs) */
export const FERRY_ORDER = 23;
/** rayon d'embarquement autour de A, en cases (`units::FERRY_R`) */
export const FERRY_R = 8;
/** au-delà de FERRY_R + 4 cases de A, le transport qui vise A y revient : sinon il y attend ses passagers */
const WAIT_ZONE = FERRY_R + 4;
/** écart minimal entre A et B accepté au clic (la simulation refuse 16 cases ou moins : une de marge) */
export const FERRY_MIN_GAP = 17;
/** `buildings::free_spot_near` cherche une case de terre jusqu'à 11 cases autour du point */
const LAND_SEARCH = 11;

/** attente à A (embarquement), en route vers B chargé, retour vers A */
export type FerryPhase = "wait" | "go" | "back";

/** Transport en navette lu dans l'image (positions en cases). */
export interface FerryTransport {
  id: number;
  kind: number;
  owner: number;
  x: number;
  z: number;
  /** case visée par son ordre (A en attente et au retour, B chargé) */
  tx: number;
  tz: number;
  cargo: boolean;
}

/** Unité qui attend d'embarquer à A (cases ; rayon en cases). */
export interface FerryWaiter { id: number; x: number; z: number; r: number }

/** Une route : les transports d'un joueur qui partagent les mêmes A et B. */
export interface FerryRoute {
  owner: number;
  /** A (embarquement) et B (débarquement), en cases */
  ax: number; az: number; bx: number; bz: number;
  /** transports de la route, par identifiant croissant, et la phase de chacun */
  ids: number[];
  phases: FerryPhase[];
  wait: number; go: number; back: number;
  waiting: FerryWaiter[];
}

/** Ce que le client garde des navettes entre deux relevés (game/clientFerries.ts). */
export interface FerryState {
  /** routes du dernier relevé */
  routes: FerryRoute[];
  /** bouts de la navette de chaque transport (sous-unités), d'après la requête `orders` */
  ends: Map<number, [number, number, number, number]>;
  /** transport survolé (identifiant ; -1 : aucun) */
  hover: number;
  /** dates (performance.now) du dernier relevé, de la dernière requête, du dernier survol */
  scanAt: number;
  askAt: number;
  hoverAt: number;
}

export function newFerryState(): FerryState {
  return { routes: [], ends: new Map(), hover: -1, scanAt: 0, askAt: 0, hoverAt: 0 };
}

/** Transports en navette de l'image dont le propriétaire est `friendly` (nous, nos alliés). */
export function scanFerries(buf: Int32Array, off: number, n: number, friendly: (owner: number) => boolean): FerryTransport[] {
  const out: FerryTransport[] = [];
  for (let i = 0, o = off; i < n; i++, o += UNIT_WORDS) {
    const aux = buf[o + 8];
    if (aux >>> 24 !== FERRY_ORDER) continue;
    const owner = (buf[o + 1] >> 8) & 0xff;
    if (!friendly(owner)) continue;
    out.push({ id: buf[o] >>> 0, kind: buf[o + 1] & 0xff, owner, x: buf[o + 2] / TILE, z: buf[o + 3] / TILE, tx: aux & 0xfff, tz: (aux >> 12) & 0xfff, cargo: ((buf[o + 1] >>> 16) & UF.CARGO) !== 0 });
  }
  return out;
}

/**
 * Bouts des navettes dans la réponse de la requête `orders` (id, x, y, n, puis n fois code, x, y) : la première
 * étape de code 23 est A, la suivante B (sous-unités).
 */
export function parseFerryEnds(buf: ArrayLike<number> | null): Map<number, [number, number, number, number]> {
  const out = new Map<number, [number, number, number, number]>();
  if (!buf) return out;
  for (let o = 0; o + 3 < buf.length; ) {
    const id = buf[o] >>> 0;
    const n = buf[o + 3];
    let a: [number, number] | null = null;
    for (let k = 0; k < n; k++) {
      const s = o + 4 + k * 3;
      if ((buf[s] & 127) !== FERRY_ORDER) continue;
      if (!a) a = [buf[s + 1], buf[s + 2]];
      else {
        out.set(id, [a[0], a[1], buf[s + 1], buf[s + 2]]);
        break;
      }
    }
    o += 4 + n * 3;
  }
  return out;
}

/** Phase d'un transport sur sa route (A et B en cases) : la case visée dit s'il va à B ; sinon, près de A, il attend. */
export function ferryPhase(t: FerryTransport, ax: number, az: number, bx: number, bz: number): FerryPhase {
  if (t.tx === Math.floor(bx) && t.tz === Math.floor(bz) && (t.tx !== Math.floor(ax) || t.tz !== Math.floor(az))) return "go";
  return Math.hypot(t.x - ax, t.z - az) <= WAIT_ZONE ? "wait" : "back";
}

/**
 * Le transport `carrier` peut-il prendre cette unité en navette ? Filtre de `units::ferry_step` (unité de combat
 * mobile, ni commandant, ni constructeur, ni chenillard) et de `units::can_load` (surface, taille ; le transport
 * lourd prend les unités lourdes, jamais les expérimentales).
 */
export function ferryCanTake(carrier: UnitDef, u: UnitDef): boolean {
  if (u.commander || u.buildPower > 0 || u.deploys >= 0 || u.speed === 0 || !u.weapons.length) return false;
  if (u.layer !== Layer.Land && u.layer !== Layer.Hover) return false;
  if (u.tier === 6 || u.chrysalis || u.rail || u.egg) return false;
  return u.radius <= (carrier.key === "heavy_transport" ? 520 : 300);
}

/**
 * Routes des transports (bouts connus par `ends`, en sous-unités), et à A de chacune les unités de son joueur qui
 * attendent d'embarquer (sans ordre, pas déployées, à FERRY_R cases au plus, qu'un transport de la route peut prendre).
 * Routes dans l'ordre de leur plus petit transport.
 */
export function buildRoutes(transports: FerryTransport[], ends: Map<number, [number, number, number, number]>, units: UnitDef[], buf: Int32Array, off: number, n: number): FerryRoute[] {
  const by = new Map<string, FerryRoute>();
  const kinds = new Map<FerryRoute, Set<number>>();
  const sorted = [...transports].sort((p, q) => p.id - q.id);
  for (const t of sorted) {
    const e = ends.get(t.id);
    if (!e) continue;
    const key = `${t.owner}:${e.join(",")}`;
    let r = by.get(key);
    if (!r) {
      r = { owner: t.owner, ax: e[0] / TILE, az: e[1] / TILE, bx: e[2] / TILE, bz: e[3] / TILE, ids: [], phases: [], wait: 0, go: 0, back: 0, waiting: [] };
      by.set(key, r);
      kinds.set(r, new Set());
    }
    const p = ferryPhase(t, r.ax, r.az, r.bx, r.bz);
    r.ids.push(t.id);
    r.phases.push(p);
    r[p]++;
    kinds.get(r)!.add(t.kind);
  }
  const routes = [...by.values()];
  for (const r of routes) r.waiting = waitersAt(buf, off, n, r.owner, r.ax, r.az, [...kinds.get(r)!].map((k) => units[k]), units);
  return routes;
}

/**
 * Unités du joueur `owner` qui attendent d'embarquer à A (cases) : sans ordre, pas déployées, à FERRY_R cases au
 * plus, et qu'un des transports `carriers` peut prendre.
 */
export function waitersAt(buf: Int32Array, off: number, n: number, owner: number, ax: number, az: number, carriers: (UnitDef | undefined)[], units: UnitDef[]): FerryWaiter[] {
  const out: FerryWaiter[] = [];
  const r2 = FERRY_R * FERRY_R;
  for (let i = 0, o = off; i < n; i++, o += UNIT_WORDS) {
    const w1 = buf[o + 1];
    const flags = (w1 >>> 16) & 0xff;
    if (!(flags & UF.IDLE) || flags & UF.DEPLOYED || ((w1 >> 8) & 0xff) !== owner) continue;
    const x = buf[o + 2] / TILE;
    const z = buf[o + 3] / TILE;
    if ((x - ax) * (x - ax) + (z - az) * (z - az) > r2) continue;
    const d = units[w1 & 0xff];
    if (d && carriers.some((c) => c && ferryCanTake(c, d))) out.push({ id: buf[o] >>> 0, x, z, r: d.radius / TILE });
  }
  return out;
}

/** Une route à dessiner (cases) : `hi` nette (transport sélectionné ou survolé) ; `bad` aperçu refusé (rouge) ;
 * `onlyA` : le seul cercle d'embarquement (pose de A). */
export interface FerryDraw {
  ax: number; az: number; bx: number; bz: number;
  hi: boolean;
  bad?: boolean;
  onlyA?: boolean;
  waiting: FerryWaiter[];
  ids: number[];
  phases: FerryPhase[];
}

/** Routes à dessiner : nettes quand un de leurs transports est sélectionné ou survolé (`hover`), discrètes sinon. */
export function ferryDraws(routes: FerryRoute[], selected: ReadonlySet<number>, hover: number): FerryDraw[] {
  return routes.map((r) => ({ ax: r.ax, az: r.az, bx: r.bx, bz: r.bz, hi: r.ids.some((id) => id === hover || selected.has(id)), waiting: r.waiting, ids: r.ids, phases: r.phases }));
}

/** Résumé des routes où se trouve au moins un des transports `ids` (fiche de la sélection) ; null : aucun en navette. */
export function ferrySummary(routes: FerryRoute[], ids: Iterable<number>): { routes: number; transports: number; wait: number; go: number; back: number; waiting: number } | null {
  const set = new Set(ids);
  const out = { routes: 0, transports: 0, wait: 0, go: 0, back: 0, waiting: 0 };
  for (const r of routes) {
    if (!r.ids.some((id) => set.has(id))) continue;
    out.routes++;
    out.transports += r.ids.length;
    out.wait += r.wait;
    out.go += r.go;
    out.back += r.back;
    out.waiting += r.waiting.length;
  }
  return out.routes ? out : null;
}

/** Ligne de la fiche : transports de la route et leurs phases, unités qui attendent à l'embarquement. */
export function ferryText(s: { routes: number; transports: number; wait: number; go: number; back: number; waiting: number }): string {
  const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const phases = [s.wait ? `${s.wait} à l'embarquement` : "", s.go ? `${s.go} en route` : "", s.back ? `${s.back} au retour` : ""].filter(Boolean).join(", ");
  const head = s.routes > 1 ? `Navettes (${s.routes} routes)` : "Navette";
  const wait = s.waiting ? `${pl(s.waiting, "unité attend", "unités attendent")} d'embarquer` : "aucune unité n'attend d'embarquer";
  return `${head} : ${pl(s.transports, "transport", "transports")}${phases ? ` (${phases})` : ""} ; ${wait}`;
}

/** Hauteurs de la carte (MapData, render/terrain.ts) : de quoi dire où est la terre ferme. */
export interface LandMap { w: number; h: number; waterLevel: number; heights: Uint8Array }

/** De la terre ferme à 11 cases au plus du point (cases) ? Comme `ferry_ok` (`free_spot_near` puis terre), sans les bâtiments. */
export function landNear(m: LandMap, x: number, z: number): boolean {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  for (let dz = -LAND_SEARCH; dz <= LAND_SEARCH; dz++) {
    const zz = cz + dz;
    if (zz < 1 || zz >= m.h - 1) continue;
    for (let dx = -LAND_SEARCH; dx <= LAND_SEARCH; dx++) {
      const xx = cx + dx;
      if (xx < 1 || xx >= m.w - 1) continue;
      if (m.heights[zz * m.w + xx] >= m.waterLevel) return true;
    }
  }
  return false;
}

/** Pourquoi la navette de A à B (cases) serait refusée : trop courte, pas de terre près de A ou de B ; null : acceptée. */
export function ferryRefusal(m: LandMap | null, ax: number, az: number, bx: number, bz: number): "near" | "water" | null {
  if (Math.hypot(bx - ax, bz - az) <= FERRY_MIN_GAP) return "near";
  if (m && (!landNear(m, ax, az) || !landNear(m, bx, bz))) return "water";
  return null;
}

/**
 * Flèches de la route, du bord du cercle d'embarquement au débarquement : une toutes les `spacing` cases, qui
 * avancent de A vers B à `speed` cases par seconde (temps `t` de la simulation, figé en pause). Écrit dans `out`
 * (réutilisé d'une image à l'autre), par triplets, le centre de chaque flèche et son intensité (0 à 1 : elles
 * apparaissent et s'effacent aux bouts). Rend leur nombre.
 */
export function routeArrows(ax: number, az: number, bx: number, bz: number, t: number, spacing: number, speed: number, out: Float32Array): number {
  const len = Math.hypot(bx - ax, bz - az);
  const start = FERRY_R;
  const end = len - 2;
  if (end - start < spacing * 0.5) return 0;
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  const shift = (((t * speed) % spacing) + spacing) % spacing;
  let n = 0;
  for (let s = start + shift; s < end && (n + 1) * 3 <= out.length; s += spacing, n++) {
    out[n * 3] = ax + ux * s;
    out[n * 3 + 1] = az + uz * s;
    out[n * 3 + 2] = Math.max(0, Math.min(1, (s - start) / spacing, (end - s) / spacing));
  }
  return n;
}
