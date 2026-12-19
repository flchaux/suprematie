// Décor des allées des Transhumants (visuel seulement : rien dans la simulation ni dans la sauvegarde ; voir
// docs/spec/rendu.md). Une allée d'une case entre deux modules reliés (passerelle qui l'enjambe, render/walkways.ts)
// devient une ruelle du camp : sol épars (plaques, bandes, caillebotis, débris ou terre nue), et contre chaque module des objets tirés de ce qu'il fait (lingots de la
// fonderie, carottes de la foreuse…) ou communs (bagages, établi, citerne, lanterne). Seuils à lanterne au débouché,
// placette (brasero, mât à fanions) où deux ruelles se croisent. Le milieu de la case reste libre : les unités y
// passent. Rien sous la passerelle.
// Modèles : assets/models/nomades/allees.ts (en cases, non redimensionnés). Placement calculé d'après les jonctions
// des passerelles, refait seulement quand elles le sont ; un maillage instancié par modèle (matériau partagé des
// modèles, pièces « faction » à la couleur du joueur). Le décor d'un ennemi suit le brouillard comme ses passerelles.
import * as THREE from "three/webgpu";
import { ALLEE_MODELS, BORDS_COMMUNS, BORD_DU_MODULE, SOLS } from "../../../../assets/models/nomades/allees.ts";
import { buildModel } from "../models/generator.ts";
import { teamInstancedMesh, setTeamColor, TEX_PER_TILE_UNIT, type TeamMesh } from "./materials.ts";
import { sendInstances, sendRange, type FrameCtx } from "./entities/common.ts";
import { groundHeight } from "./terrain.ts";
import { WALK_WIDTH, type Junction, type WalkBuilding, type Walkways } from "./walkways.ts";

/** Un objet du décor : modèle (clé de ALLEE_MODELS), centre (cases), rotation autour de y (radians), joueur. */
export interface AlleyItem {
  model: string;
  x: number;
  z: number;
  rot: number;
  owner: number;
}

/** Longueur d'un bord le long de la ruelle (cases ; modèles « bord_… » : z de -0,27 à 0,27). */
export const BORD_LEN = 0.54;
/** Bande laissée libre de part et d'autre de l'axe de la passerelle (demi-largeur, cases). */
const WALK_CLEAR = WALK_WIDTH / 2 + 0.02;
/** Profondeur du seuil au débouché d'une ruelle (cases). */
const SEUIL_LEN = 0.12;

const key = (x: number, z: number) => x * 65536 + z;

/** Hachage entier d'une case et d'un sel (tirage des variantes : le même pour tous les joueurs, à chaque image). */
export function cellHash(x: number, z: number, salt: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(salt + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Bord tiré pour un côté de case bordé par le module `module` (clé du bâtiment) : celui du module une fois sur deux
 * s'il en a un, sinon un commun (bagages, mécano, eau, pause : la pause plus rare) ; jamais `avoid` (le bord du même
 * côté de la case précédente de la ruelle, ou celui d'en face) : on prend alors le suivant de la liste.
 */
export function pickBord(module: string | undefined, h: number, avoid: readonly (string | undefined)[]): string {
  const own = module ? BORD_DU_MODULE[module] : undefined;
  const list: string[] = own ? [own, ...BORDS_COMMUNS] : [...BORDS_COMMUNS];
  const r = h % 100;
  const c = (h >>> 8) % 100;
  // communs : bagages 35 %, mécano 30 %, eau 25 %, pause 10 %
  const common = c < 35 ? 0 : c < 65 ? 1 : c < 90 ? 2 : 3;
  let i = own && r < 50 ? 0 : list.indexOf(BORDS_COMMUNS[common]);
  for (let k = 0; k < list.length && avoid.includes(list[i]); k++) i = (i + 1) % list.length;
  return list[i];
}

/**
 * Sol tiré pour une case (`SOLS`, sinon la terre nue : undefined) ; jamais `avoid` (celui de la case précédente de la
 * ruelle) : on prend alors le suivant de la liste (la terre nue comprise).
 */
export function pickSol(h: number, avoid: string | undefined): string | undefined {
  const all: (string | undefined)[] = [...SOLS.map(([k]) => k), undefined];
  let r = h % 100;
  let i = SOLS.length;
  for (let k = 0; k < SOLS.length; k++) {
    if (r < SOLS[k][1]) {
      i = k;
      break;
    }
    r -= SOLS[k][1];
  }
  if (all[i] === avoid) i = (i + 1) % all.length;
  return all[i];
}

/** Décalage (cases) et écart d'angle (radians) au plus du sol d'une case : pas deux cases posées pareil. */
const SOL_SHIFT = 0.04;
const SOL_TWIST = 0.18;

/** Case d'une ruelle : coin (cases), sens (0 : la ruelle court selon z, modules en -x et +x), modules, passerelle. */
interface Cell {
  x: number;
  z: number;
  axis: 0 | 1;
  a: number;
  b: number;
  /** abscisse de l'axe de la passerelle le long de la ruelle */
  walk: number;
  owner: number;
  /** case où deux ruelles se croisent */
  cross: boolean;
}

/**
 * Décor de toutes les allées : à partir des bâtiments, des jonctions des passerelles (seulement celles d'allée,
 * `gap` 1) et des cases occupées par un bâtiment. Résultat dans l'ordre des cases (ruelles selon z, puis selon x ;
 * le long de chacune), le même à chaque appel.
 */
export function alleyLayout(bs: readonly WalkBuilding[], js: readonly Junction[], occupied: (x: number, z: number) => boolean): AlleyItem[] {
  const cells = new Map<number, Cell>();
  const list: Cell[] = [];
  for (const j of js) {
    if (j.gap !== 1) continue;
    const lo = (j.axis === 0 ? j.z : j.x) - j.len / 2;
    for (let t = lo; t < lo + j.len; t++) {
      const [x, z] = j.axis === 0 ? [j.x - 0.5, t] : [t, j.z - 0.5];
      if (occupied(x, z)) continue;
      const c = cells.get(key(x, z));
      if (c) {
        c.cross = true;
        continue;
      }
      const cell: Cell = { x, z, axis: j.axis, a: j.a, b: j.b, walk: j.axis === 0 ? j.z : j.x, owner: bs[j.a].owner, cross: false };
      cells.set(key(x, z), cell);
      list.push(cell);
    }
  }
  list.sort((p, q) => p.axis - q.axis || (p.axis === 0 ? p.x - q.x || p.z - q.z : p.z - q.z || p.x - q.x));
  const alleyOf = (x: number, z: number, axis: 0 | 1) => {
    const c = cells.get(key(x, z));
    return !!c && (c.axis === axis || c.cross);
  };
  // placette : case libre au croisement d'une ruelle selon z (case au-dessus ou au-dessous) et d'une selon x
  const plaza = (x: number, z: number) =>
    !cells.has(key(x, z)) && !occupied(x, z) && (alleyOf(x, z - 1, 0) || alleyOf(x, z + 1, 0)) && (alleyOf(x - 1, z, 1) || alleyOf(x + 1, z, 1));
  const out: AlleyItem[] = [];
  const plazas = new Set<number>();
  // sol de chaque case, pour ne pas répéter celui de la précédente
  const sols = new Map<number, string | undefined>();
  const ground = (x: number, z: number, axis: 0 | 1, owner: number, prev: string | undefined) => {
    const h = cellHash(x, z, 3);
    const sol = pickSol(h, prev);
    sols.set(key(x, z), sol);
    if (!sol) return;
    // retourné une fois sur deux, un peu tourné et décalé
    const u = (n: number) => (((h >>> n) & 255) / 255) * 2 - 1;
    const rot = (axis === 0 ? 0 : Math.PI / 2) + ((h >>> 7) & 1 ? Math.PI : 0) + u(8) * SOL_TWIST;
    out.push({ model: sol, x: x + 0.5 + u(16) * SOL_SHIFT, z: z + 0.5 + u(24) * SOL_SHIFT, rot, owner });
  };
  const addPlaza = (x: number, z: number, owner: number) => {
    if (plazas.has(key(x, z))) return;
    plazas.add(key(x, z));
    ground(x, z, 0, owner, undefined);
    out.push({ model: "placette", x: x + 0.5, z: z + 0.5, rot: ((cellHash(x, z, 7) & 3) * Math.PI) / 2, owner });
  };
  // bords choisis (côté -, côté +) de chaque case, pour ne pas répéter la case précédente
  const chosen = new Map<number, [string | undefined, string | undefined]>();
  for (const c of list) {
    const cx = c.x + 0.5;
    const cz = c.z + 0.5;
    if (c.cross) {
      addPlaza(c.x, c.z, c.owner);
      continue;
    }
    // voisines le long de la ruelle (avant, après)
    const step = (d: number): [number, number] => (c.axis === 0 ? [c.x, c.z + d] : [c.x + d, c.z]);
    const [bx, bz] = step(-1);
    ground(c.x, c.z, c.axis, c.owner, sols.get(key(bx, bz)));
    const t = c.axis === 0 ? c.z : c.x;
    // partie libre de la case le long de la ruelle : sans la bande de la passerelle ni le seuil des débouchés
    let free: [number, number][] = [[t, t + 1]];
    const cut = (lo: number, hi: number) => {
      free = free.flatMap(([a, b]): [number, number][] => (hi <= a || lo >= b ? [[a, b]] : ([[a, lo], [hi, b]] as [number, number][]).filter(([u, v]) => v - u > 1e-6)));
    };
    cut(c.walk - WALK_CLEAR, c.walk + WALK_CLEAR);
    for (const d of [-1, 1]) {
      const [nx, nz] = step(d);
      if (plaza(nx, nz)) {
        addPlaza(nx, nz, c.owner);
        continue;
      }
      if (cells.has(key(nx, nz)) || occupied(nx, nz)) continue;
      // débouché : seuil (modèle tourné vers l'extérieur de la ruelle, côté +z du modèle)
      const rot = c.axis === 0 ? (d > 0 ? 0 : Math.PI) : d > 0 ? Math.PI / 2 : -Math.PI / 2;
      out.push({ model: "seuil", x: cx, z: cz, rot, owner: c.owner });
      if (d < 0) cut(t, t + SEUIL_LEN);
      else cut(t + 1 - SEUIL_LEN, t + 1);
    }
    let best: [number, number] | null = null;
    for (const f of free) if (!best || f[1] - f[0] > best[1] - best[0]) best = f;
    const [px, pz] = step(-1);
    const prev = chosen.get(key(px, pz));
    if (!best || best[1] - best[0] < BORD_LEN - 1e-6) {
      chosen.set(key(c.x, c.z), [undefined, undefined]);
      continue;
    }
    const mid = (best[0] + best[1]) / 2;
    const [x, z] = c.axis === 0 ? [cx, mid] : [mid, cz];
    const sa = pickBord(bs[c.a].key, cellHash(c.x, c.z, 0), [prev?.[0]]);
    const sb = pickBord(bs[c.b].key, cellHash(c.x, c.z, 1), [prev?.[1], sa]);
    chosen.set(key(c.x, c.z), [sa, sb]);
    // côté - (module a) : modèle tel quel (mur en -x) ; côté + : retourné ; ruelle selon x : tournés d'un quart
    out.push({ model: sa, x, z, rot: c.axis === 0 ? 0 : -Math.PI / 2, owner: c.owner });
    out.push({ model: sb, x, z, rot: c.axis === 0 ? Math.PI : Math.PI / 2, owner: c.owner });
  }
  return out;
}

/** Nombre maximal d'objets d'un même modèle. */
const CAP = 2048;

interface Batch {
  tm: TeamMesh;
  cap: number;
  /** matrices, centres et joueurs des objets de ce modèle (calculés au dernier changement des passerelles) */
  mats: Float32Array;
  at: Float32Array;
  owners: Uint8Array;
  n: number;
}

/** Décor des allées : un maillage instancié par modèle, créé à la première allée, refait avec les passerelles. */
export class Alleys {
  readonly group = new THREE.Group();
  private batches = new Map<string, Batch>();
  /** calcul des passerelles repris (Walkways.builds ; -1 : aucun) */
  private builds = -1;
  private frame: unknown = null;

  private batch(model: string): Batch {
    let b = this.batches.get(model);
    if (!b) {
      const built = buildModel(ALLEE_MODELS[model]);
      const cap = CAP;
      const tm = teamInstancedMesh(built.body, cap, TEX_PER_TILE_UNIT);
      // petits objets au ras du sol : pas d'ombre portée (ils reçoivent celles des modules)
      tm.mesh.castShadow = false;
      this.group.add(tm.mesh);
      b = { tm, cap, mats: new Float32Array(cap * 16), at: new Float32Array(cap * 2), owners: new Uint8Array(cap), n: 0 };
      this.batches.set(model, b);
    }
    return b;
  }

  private rebuild(w: Walkways, map: Parameters<typeof groundHeight>[0]): void {
    for (const b of this.batches.values()) b.n = 0;
    const items = alleyLayout(w.bs, w.js, (x, z) => w.occ.has(key(x, z)));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (const it of items) {
      const b = this.batch(it.model);
      if (b.n >= b.cap) continue;
      q.setFromAxisAngle(up, it.rot);
      p.set(it.x, groundHeight(map, it.x, it.z), it.z);
      m.compose(p, q, one);
      m.toArray(b.mats, b.n * 16);
      b.at[2 * b.n] = it.x;
      b.at[2 * b.n + 1] = it.z;
      b.owners[b.n] = it.owner;
      b.n++;
    }
    this.builds = w.builds;
  }

  /**
   * Passe des bâtiments, après les passerelles : décor refait quand elles l'ont été ; celui d'un ennemi seulement là
   * où il est vu ; aucun en vue stratégique ou à plat. Rien à faire entre deux trames.
   */
  update(ctx: FrameCtx, w: Walkways, map: Parameters<typeof groundHeight>[0], teamColors: readonly THREE.Color[]): void {
    const { f, strategic, flat, seen, teamOf, myTeam } = ctx;
    if (strategic || flat) {
      this.group.visible = false;
      this.frame = null;
      return;
    }
    this.group.visible = true;
    if (f === this.frame) return;
    this.frame = f;
    if (w.builds !== this.builds) this.rebuild(w, map);
    for (const b of this.batches.values()) {
      const dst = b.tm.mesh.instanceMatrix.array as Float32Array;
      let k = 0;
      for (let i = 0; i < b.n; i++) {
        const o = b.owners[i];
        if (teamOf(o) !== myTeam && !seen(b.at[2 * i], b.at[2 * i + 1], 1)) continue;
        for (let c = 0; c < 16; c++) dst[k * 16 + c] = b.mats[i * 16 + c];
        setTeamColor(b.tm, k, teamColors[o] ?? teamColors[0]);
        k++;
      }
      b.tm.mesh.count = k;
      sendInstances(b.tm.mesh);
      if (k > 0) sendRange(b.tm.team, k * 3);
    }
  }
}
