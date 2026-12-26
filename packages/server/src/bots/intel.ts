// Renseignement, inspiré des cartes de menace (IMAP) de l'IA du mod LOUD : la carte est découpée en
// cases de 16x16 ; pour chaque joueur, on additionne dans chaque case la « puissance » de ses forces
// par catégorie. L'IA s'en sert pour juger un combat avant de l'engager, choisir des cibles peu
// défendues, et adapter sa production (rapports de force terre / air / antiaérien).
//
// Puissance d'une unité : racine de (points de vie x dégâts par seconde). Pour deux groupes qui se
// battent, le rapport des sommes de ces puissances donne une bonne idée de l'issue (loi de Lanchester).
import type { BotView, GameData } from "@supreme/shared";
import { Layer, BUILD_FULL, BClass, tierDmg } from "@supreme/shared";
import { TILE } from "./util.ts";

export const CELL = 16; // cases par cellule de renseignement
const TICKS_PER_S = 20;
const M_GROUND = 1 | 2; // terre et mer
const M_AIR = 8;

/** Catégories des cartes de menace. */
export const T = {
  /** forces capables de frapper au sol (unités et tourelles) */
  Surface: 0,
  /** défense antiaérienne (unités et tourelles) */
  AntiAir: 1,
  /** aviation (toute unité aérienne armée) */
  Air: 2,
  /** valeur économique des bâtiments (coût) */
  Eco: 3,
  /** défenses fixes : la part de `Surface` qui vient des bâtiments armés achevés (tourelles, bastions, nids, organes) */
  Fixed: 4,
} as const;
export type T = (typeof T)[keyof typeof T];
const NL = 5;
/** Durée d'un combat (s) sur laquelle une soute à drones des Anciens se vide (puissance de ses drones). */
const DRONE_FIGHT_S = 30;

interface KindPower {
  ground: number; // puissance contre le sol
  aa: number; // puissance antiaérienne
  air: boolean;
}

const kindCache = new WeakMap<GameData, { units: KindPower[]; buildings: KindPower[]; value: number[] }>();

/**
 * Défense d'une Cité des Anciens posée, que les armes des fiches ne disent pas (partie du 26 décembre 2026, Souche contre
 * Anciens : huit assauts de 25 à 78 organismes décimés à 35-45 cases de la Cité, sa défense estimée de 563 à 1 804) :
 * - chaque bâtiment de dalle (`l_dalle`, sans arme dans sa fiche) compte comme une tourelle de défense (arme de la
 *   tourelle de dalle, `citeGuns.slab[2]`, sol et air, 3 000 PV) : la vue ne dit pas ce qui est bâti sur la dalle ;
 * - la Cité elle-même : ses points de vie plus ceux de sa bulle (niveau 1 : 4 000 points, plus 1 500 par dalle), et à
 *   ses canons s'ajoutent ses drones (soute `droneBay` : 8 drones, plus 2 par tourelle, de 1 200 points de dégâts
 *   chacun en comptant leurs rebonds, lâchés en 30 s de combat ; une dalle sur deux comptée comme tourelle).
 * Les deux vont dans les défenses fixes (`T.Fixed`, `turrets`) : la Cité posée ne bouge pas, et son siège se prépare
 * comme celui d'une base de tourelles (`siegeRatio`, `counterDefense`).
 */
export interface CiteKinds {
  /** types de la Cité posée et du bâtiment de dalle (-1 : absents des données) */
  cite: number;
  slab: number;
  /** puissance d'un bâtiment de dalle (sol et air) */
  slabPower: number;
  /** dégâts par seconde de la Cité nue (canons) et des drones de sa soute de départ */
  citeDps: number;
  droneDps: number;
  /** dégâts par seconde de drones de plus par dalle */
  droneDpsPerSlab: number;
}
const CITE_BUBBLE = 4000;
const SLAB_BUBBLE = 1500;
const citeCache = new WeakMap<GameData, CiteKinds>();
export function citeKinds(data: GameData): CiteKinds {
  let c = citeCache.get(data);
  if (c) return c;
  const cite = data.units.findIndex((u) => u.key === "cite");
  const slab = data.units.findIndex((u) => u.key === "l_dalle");
  const gun = (data as { citeGuns?: { slab?: number[][] } }).citeGuns?.slab?.[1]?.[0];
  const w = gun !== undefined ? data.weapons[gun] : undefined;
  const slabHp = slab >= 0 ? data.units[slab].hp : 3000;
  const slabPower = w ? Math.sqrt(slabHp * dps(w)) : 0;
  let citeDps = 0;
  if (cite >= 0) for (const wi of data.units[cite].weapons) if (data.weapons[wi]) citeDps += dps(data.weapons[wi]);
  const bay = cite >= 0 ? data.units[cite].droneBay : null;
  const droneDps = bay ? (bay[0] * bay[4]) / DRONE_FIGHT_S : 0;
  const droneDpsPerSlab = bay ? bay[4] / DRONE_FIGHT_S : 0;
  c = { cite, slab, slabPower, citeDps, droneDps, droneDpsPerSlab };
  citeCache.set(data, c);
  return c;
}
/** Puissance d'une Cité posée qui a `slabs` bâtiments de dalle (voir `CiteKinds`), à `hpf` de ses points de vie. */
export function citePower(data: GameData, slabs: number, hpf: number): number {
  const c = citeKinds(data);
  if (c.cite < 0) return 0;
  const hp = data.units[c.cite].hp * hpf + CITE_BUBBLE + SLAB_BUBBLE * slabs;
  return Math.sqrt(hp * (c.citeDps + c.droneDps + c.droneDpsPerSlab * slabs));
}

/** dégâts par seconde de l'arme `w` tirée par une unité de puissance `power` (%, puissance du palier) */
function dps(w: { dmg: number; cooldown: number; salvo: number }, power = 100): number {
  return (tierDmg(w.dmg, power) * Math.max(1, w.salvo) * TICKS_PER_S) / Math.max(1, w.cooldown);
}

/** Puissance de chaque type d'unité et de bâtiment (calculée une fois par jeu de données). */
export function kindPowers(data: GameData): { units: KindPower[]; buildings: KindPower[]; value: number[] } {
  let k = kindCache.get(data);
  if (k) return k;
  const units = data.units.map((u) => {
    let g = 0;
    let a = 0;
    for (const wi of u.weapons) {
      const w = data.weapons[wi];
      if (!w) continue;
      if (w.mask & M_GROUND) g += dps(w, u.power);
      if (w.mask & M_AIR) a += dps(w, u.power);
    }
    // Anciens : les drones de la soute (sol et air ; voir `CiteKinds`) comptent avec les armes (le croiseur, dont le
    // rayon ne fait que 7,5 dégâts par seconde, en lance 6 de 1 200 points : il paraissait sans danger)
    const bay = u.droneBay;
    if (bay) {
      g += (bay[0] * bay[4]) / DRONE_FIGHT_S;
      a += (bay[0] * bay[4]) / DRONE_FIGHT_S;
    }
    return { ground: Math.sqrt(u.hp * g), aa: Math.sqrt(u.hp * a), air: u.layer === Layer.Air };
  });
  const buildings = data.buildings.map((b) => {
    const w = b.weapon >= 0 ? data.weapons[b.weapon] : null;
    // lanceur de missiles tactiques : sa cadence soutenue est celle de sa fabrication, pas celle de son arme
    const tac = b.cls === BClass.TacLauncher && data.tacMissile ? data.tacMissile : null;
    const d = w ? (tac ? (w.dmg * TICKS_PER_S) / Math.max(1, tac.time) : dps(w)) : 0;
    return { ground: w && w.mask & M_GROUND ? Math.sqrt(b.hp * d) : 0, aa: w && w.mask & M_AIR ? Math.sqrt(b.hp * d) : 0, air: false };
  });
  // valeur économique : coût total ; les tapis, bras, pylônes et murs ne comptent presque pas
  // (la graine-mère de la Souche, sans coût, vaut une usine : c'est son pondoir et le cœur de son réseau)
  const value = data.buildings.map((b) => {
    const c = b.cost.reduce((s, [, n]) => s + n, 0);
    if (b.race === 1 && b.cls === 8 && c === 0) return 1500;
    return b.cls === 1 || b.cls === 2 || b.cls === 7 || b.cls === 10 ? 0 : c;
  });
  k = { units, buildings, value };
  kindCache.set(data, k);
  return k;
}

/** Cartes de menace de tous les joueurs pour une vue (partagées par tous les bots). */
export class Intel {
  cw: number;
  ch: number;
  /** layers[joueur][catégorie][cellule] */
  layers: Float32Array[][];
  /** totaux par joueur : puissance terrestre (hors aviation), aviation, antiaérien (unités seules), valeur */
  land: number[];
  air: number[];
  airToAir: number[];
  aaUnits: number[];
  aaTurrets: number[];
  /** puissance au sol des bâtiments armés achevés (tourelles, bastions, nids, organes de défense) */
  turrets: number[];
  eco: number[];
  /** puissance des navires (hors de l'armée de terre) */
  navy: number[];

  constructor(view: BotView, data: GameData, mapW: number, mapH: number) {
    const np = view.players.length;
    this.cw = Math.ceil(mapW / CELL);
    this.ch = Math.ceil(mapH / CELL);
    const n = this.cw * this.ch;
    this.layers = [];
    for (let p = 0; p < np; p++) {
      const l: Float32Array[] = [];
      for (let k = 0; k < NL; k++) l.push(new Float32Array(n));
      this.layers.push(l);
    }
    this.land = new Array(np).fill(0);
    this.air = new Array(np).fill(0);
    this.airToAir = new Array(np).fill(0);
    this.aaUnits = new Array(np).fill(0);
    this.aaTurrets = new Array(np).fill(0);
    this.turrets = new Array(np).fill(0);
    this.eco = new Array(np).fill(0);
    this.navy = new Array(np).fill(0);
    const kp = kindPowers(data);
    // unités de commandement de toutes les races (robot, Reine, Arche) : hors de l'armée de terre
    const cmd = data.units.map((u) => !!u.commander);
    // Cité des Anciens posée : ses bâtiments de dalle et sa défense réelle (`CiteKinds`)
    const ck = citeKinds(data);
    const slabs = new Array(np).fill(0);
    if (ck.slab >= 0) for (const u of view.units) if (u.kind === ck.slab && u.owner < np) slabs[u.owner]++;
    const fixed = (owner: number, x: number, y: number, power: number) => {
      const L = this.layers[owner];
      const c = this.cell(x, y);
      L[T.Surface][c] += power;
      L[T.Fixed][c] += power;
      L[T.AntiAir][c] += power;
      this.turrets[owner] += power;
      this.aaTurrets[owner] += power;
    };
    for (const u of view.units) {
      if (u.carried || u.owner >= np) continue;
      if (u.kind === ck.slab) {
        fixed(u.owner, u.x, u.y, ck.slabPower * Math.sqrt(Math.max(0.05, Math.min(1, u.hp / Math.max(1, data.units[u.kind].hp)))));
        continue;
      }
      if (u.kind === ck.cite) {
        fixed(u.owner, u.x, u.y, citePower(data, slabs[u.owner], Math.max(0.05, Math.min(1, u.hp / Math.max(1, data.units[u.kind].hp)))));
        continue;
      }
      const k = kp.units[u.kind];
      if (!k || (k.ground === 0 && k.aa === 0)) continue;
      // les points de vie restants comptent : une unité blessée pèse moins
      const hpf = Math.sqrt(Math.max(0.05, Math.min(1, u.hp / Math.max(1, data.units[u.kind].hp))));
      const c = this.cell(u.x, u.y);
      const L = this.layers[u.owner];
      const g = k.ground * hpf;
      const a = k.aa * hpf;
      if (k.air) {
        L[T.Air][c] += Math.max(g, a);
        this.air[u.owner] += g;
        this.airToAir[u.owner] += a;
      } else {
        const layer = data.units[u.kind].layer;
        // un sous-marin ne menace que ce qui flotte : hors de la carte des menaces au sol
        if (layer !== Layer.Sub) L[T.Surface][c] += g;
        if (layer === Layer.Naval || layer === Layer.Sub) this.navy[u.owner] += g;
        else if (!cmd[u.kind]) this.land[u.owner] += g;
        this.aaUnits[u.owner] += a;
      }
      L[T.AntiAir][c] += a;
    }
    for (const b of view.buildings) {
      if (b.owner >= np || b.build < BUILD_FULL) continue;
      const k = kp.buildings[b.kind];
      const L = this.layers[b.owner];
      const c = this.cell(b.x * TILE, b.y * TILE);
      if (k.ground) {
        L[T.Surface][c] += k.ground;
        L[T.Fixed][c] += k.ground;
        this.turrets[b.owner] += k.ground;
      }
      if (k.aa) {
        L[T.AntiAir][c] += k.aa;
        this.aaTurrets[b.owner] += k.aa;
      }
      const v = kp.value[b.kind];
      if (v) {
        L[T.Eco][c] += v;
        this.eco[b.owner] += v;
      }
    }
  }

  cell(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.cw - 1, Math.floor(x / TILE / CELL)));
    const cy = Math.max(0, Math.min(this.ch - 1, Math.floor(y / TILE / CELL)));
    return cy * this.cw + cx;
  }

  /** Somme d'une catégorie pour les joueurs `who` dans un rayon (en cases) autour de (x, y) en sous-unités. */
  sum(who: number[], layer: T, x: number, y: number, rTiles: number): number {
    const r = Math.max(0, Math.ceil(rTiles / CELL - 0.5));
    const cx = Math.floor(x / TILE / CELL);
    const cy = Math.floor(y / TILE / CELL);
    let s = 0;
    for (let j = Math.max(0, cy - r); j <= Math.min(this.ch - 1, cy + r); j++) {
      for (let i = Math.max(0, cx - r); i <= Math.min(this.cw - 1, cx + r); i++) {
        const c = j * this.cw + i;
        for (const p of who) s += this.layers[p][layer][c];
      }
    }
    return s;
  }
}

const intelCache = new WeakMap<BotView, Intel>();
/** Renseignement de la vue courante (calculé une fois par décision, partagé par tous les bots). */
export function intelOf(view: BotView, data: GameData, mapW: number, mapH: number): Intel {
  let i = intelCache.get(view);
  if (!i) {
    i = new Intel(view, data, mapW, mapH);
    intelCache.set(view, i);
  }
  return i;
}

/** Appel à l'aide : menace (puissance ennemie au sol) sur une installation d'un joueur de l'équipe. */
export interface Distress {
  x: number;
  y: number;
  power: number;
  tick: number;
  since?: number;
  player: number;
  air: boolean;
  vip: boolean;
}

/** Tableau de bord partagé par les IA d'une même équipe (cible commune, appels à l'aide). */
export interface TeamBoard {
  target: number;
  targetSince: number;
  /** appels à l'aide : position, puissance ennemie, tick (dernière mise à jour), joueur ; `since` : début de l'alerte
   * (absent d'une sauvegarde plus ancienne) */
  distress: Distress[];
}
const boards = new WeakMap<object, Map<number, TeamBoard>>();
export function teamBoard(game: object, team: number): TeamBoard {
  let m = boards.get(game);
  if (!m) boards.set(game, (m = new Map()));
  let b = m.get(team);
  if (!b) m.set(team, (b = { target: -1, targetSince: -1e9, distress: [] }));
  return b;
}
