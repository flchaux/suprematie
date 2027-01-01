// Contrôleur de partie, sélection : clic, double-clic, cadre, unité ou bâtiment sous le curseur, constructions
// prévues, gisements, unités sélectionnées, constructeur inactif.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import * as THREE from "three/webgpu";
import * as Ord from "@supreme/shared/orders.ts";
import { UNIT_WORDS, BUILDING_WORDS, BClass } from "@supreme/shared";
import { groundHeight, HSCALE, type MapData } from "../render/terrain.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { planUnder, plansInRect, selectPlans, setPlanSel } from "./clientPlans.ts";
import { factoriesFrom, factoryQuery, idleBuilders, keyTwice, nearPick, quickCamera, quickPick, scanQuick, type QuickId } from "./quickSelect.ts";
import { boxPick } from "./boxPick.ts";
import type { UnitScreen } from "../render/entities.ts";
import { flagshipHit } from "../render/entities/porteur.ts";
import { citeStage, slabAt, SLAB_TOP, type SubSel } from "./subSelect.ts";
import { partAt } from "./composants.ts";

export function findBuilding(c: GameClient, ref: number): { ref: number; kind: number; owner: number; x: number; y: number } | null {
  const f = c.frame;
  if (!f) return null;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
    if (f.buf[o] >>> 0 === ref) return { ref, kind: f.buf[o + 1] & 0xff, owner: (f.buf[o + 1] >> 8) & 0xff, x: f.buf[o + 2] & 0xffff, y: (f.buf[o + 2] >>> 16) & 0xffff };
  }
  return null;
}

export function buildingAtTile(c: GameClient, tx: number, tz: number): { ref: number; kind: number; owner: number; x: number; y: number; build: number; hp: number } | null {
  const f = c.frame;
  if (!f || !c.data) return null;
  // plusieurs niveaux sur une case (tapis surélevé au-dessus) : le plus haut d'abord
  let best: { ref: number; kind: number; owner: number; x: number; y: number; build: number; hp: number } | null = null;
  let bestFloor = -1;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
    const kind = f.buf[o + 1] & 0xff;
    const def = c.data.buildings[kind];
    const x = f.buf[o + 2] & 0xffff;
    const y = (f.buf[o + 2] >>> 16) & 0xffff;
    const floor = (f.buf[o + 1] >>> 28) & 3;
    if (tx >= x && tx < x + def.w && tz >= y && tz < y + def.h && floor > bestFloor) {
      best = { ref: f.buf[o] >>> 0, kind, owner: (f.buf[o + 1] >> 8) & 0xff, x, y, build: f.buf[o + 4], hp: f.buf[o + 3] };
      bestFloor = floor;
    }
  }
  return best;
}

export function teamOf(c: GameClient, p: number): number {
  return c.frame?.players[p]?.team ?? p;
}

/**
 * Ouvrier inactif (`idleBuilders` : bâtisseurs et commandants sans ordre, chariots, collecteurs) le plus proche
 * du centre de la vue, puis à chaque appui le suivant par distance à ce centre, tant que la vue n'a pas bougé
 * (`nearPick`) ; Maj : le précédent de la série. Centre la caméra.
 */
export function selectIdleEngineer(c: GameClient, back = false): void {
  const f = c.frame;
  if (ui.me < 0 || !f || !c.data) return;
  const idle = idleBuilders(c.data, f.buf, f.unitOff, f.nUnits, ui.me);
  const sc = c.scene;
  const r = nearPick(idle, sc ? sc.target : { x: idle[0]?.x ?? 0, z: idle[0]?.y ?? 0 }, c.idleSeries, back);
  if (!r) {
    pushMessage("Aucun constructeur inactif");
    sfx.error();
    return;
  }
  c.selected = new Set([r.pick.id]);
  if (sc) {
    sc.target.x = r.pick.x;
    sc.target.z = r.pick.y;
    sc.clampCamera();
    r.series.vx = sc.target.x;
    r.series.vy = sc.target.z;
  }
  c.idleSeries = r.series;
  sfx.click();
  c.updateUi();
}

const QUICK_NONE: Record<QuickId, string> = { workers: "Aucun ouvrier", commander: "Plus de commandant", factories: "Aucune usine terminée" };

/** Nos usines terminées, toutes (pas seulement celles de l'écran) : requête au Worker, gardée dans `c.quickFactories`. */
export async function refreshQuickFactories(c: GameClient): Promise<void> {
  if (!c.data || ui.me < 0) return;
  c.quickFactoriesAt = performance.now();
  const rows = await c.query<number[] | null>("quickFactories", factoryQuery(c.data, ui.me));
  if (rows && c.data) c.quickFactories = factoriesFrom(c.data, rows);
}

/**
 * Barre de sélection rapide (game/quickSelect.ts) : bouton ou raccourci. Clic : un seul, caméra centrée sur lui (le
 * suivant au clic suivant). Double clic (`all`) : tous, et la caméra revient où elle était avant le premier clic.
 */
export async function quickSelect(c: GameClient, id: QuickId, all = false): Promise<void> {
  if (!c.frame || !c.data || ui.me < 0) return;
  // usines : la liste à jour (une usine finie ou détruite depuis la dernière relecture)
  if (id === "factories") await refreshQuickFactories(c);
  const f = c.frame;
  if (!f || !c.data) return;
  const s = scanQuick(c.data, f.buf, f.unitOff, f.nUnits, ui.me, c.quickFactories);
  const p = quickPick(id, s, c.selected, c.quickLast, all, c.scene?.target);
  if (!p.ids.length) {
    pushMessage(QUICK_NONE[id]);
    sfx.error();
    return;
  }
  c.selected = new Set(p.ids);
  c.quickLast = { id, ids: p.ids, near: p.near };
  ui.selDeposit = null;
  if (ui.selPlans.length || ui.selPlan) setPlanSel(c, []);
  const sc = c.scene;
  if (sc) {
    const m = quickCamera(id, all, p.focus, c.quickCam, sc.target, performance.now());
    c.quickCam = m.cam;
    if (m.to) {
      sc.target.x = m.to.x;
      sc.target.z = m.to.z;
      sc.clampCamera();
    }
    // ouvriers : où la caméra est restée (l'appui suivant continue la série tant qu'elle n'a pas bougé)
    if (p.near) {
      p.near.vx = sc.target.x;
      p.near.vy = sc.target.z;
    }
  }
  sfx.click();
  c.updateUi();
}

/** Raccourci de la barre : vrai au deuxième appui rapproché, qui vaut un double clic (quickSelect.ts, keyTwice). */
export function quickKeyTwice(c: GameClient, id: QuickId): boolean {
  const k = keyTwice(c.quickKey, id, performance.now());
  c.quickKey = k.key;
  return k.twice;
}

// ---------- sélection ----------
const pickCaster = new THREE.Raycaster();
const pickNdc = new THREE.Vector2();
/** Rayon de la caméra par le point écran (x, y). */
function cameraRay(c: GameClient, el: HTMLElement, x: number, y: number): THREE.Ray {
  pickNdc.set((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1);
  pickCaster.setFromCamera(pickNdc, c.scene!.camera);
  return pickCaster.ray;
}

/**
 * Vaisseau amiral des Anciens que l'on voit sous le point écran (x, y), et sa distance à la caméra (cases). Il est immense :
 * le clic le touche sur sa silhouette exacte, et il cache ce qui est derrière lui. Rien en vue stratégique (une icône).
 */
function flagshipUnder(c: GameClient, x: number, y: number): { u: UnitScreen; t: number } | null {
  const e = c.scene?.entities;
  if (!e?.hosts.size || !c.canvasEl || c.scene!.strategic) return null;
  const { origin, direction } = cameraRay(c, c.canvasEl, x, y);
  let best: { u: UnitScreen; t: number } | null = null;
  for (const u of e.screen) {
    if (u.kind !== e.flagshipKind || !u.visible || !u.drawn) continue;
    const t = flagshipHit(e, u, origin, direction);
    if (t >= 0 && (!best || t < best.t)) best = { u, t };
  }
  return best;
}

/** Composant en service du vaisseau amiral que l'on voit sous le point écran (x, y) : ce vaisseau et le rang du composant (-1 : sa
 * coque est nue à cet endroit) ; null : pas de vaisseau amiral. */
export function shipPartUnder(c: GameClient, x: number, y: number): { id: number; k: number } | null {
  const hit = flagshipUnder(c, x, y);
  const parts = c.data?.shipParts;
  if (!hit || !parts) return null;
  const { u, t } = hit;
  const { origin: o, direction } = cameraRay(c, c.canvasEl!, x, y);
  return { id: u.id, k: partAt(parts, c.scene!.entities.modViews.get(u.id)?.down, u.face, { x: o.x - u.x, y: o.y - u.y, z: o.z - u.z }, direction, t) };
}

/** Vue stratégique : l'icône d'une unité se clique, pas la place de son modèle ; demi-largeur au plus (cases). */
const ICON_HALF = 4;

export function ownedUnitAt(c: GameClient, x: number, y: number, anyOwner = false): { id: number; kind: number; owner: number } | null {
  const sc = c.scene;
  if (!sc) return null;
  // vaisseau amiral : seule une unité devant lui l'emporte
  const front = flagshipUnder(c, x, y);
  const eye = sc.camera.position;
  // le clic touche l'unité n'importe où sur sa silhouette : segment écran du pied au sommet du
  // modèle, épaissi de sa demi-largeur (et de quelques pixels de tolérance) ; la plus proche gagne
  let best = null;
  let bd = Infinity;
  const foot = { x: 0, y: 0 };
  const top = { x: 0, y: 0 };
  const side = { x: 0, y: 0 };
  const right = new THREE.Vector3().setFromMatrixColumn(sc.camera.matrixWorld, 0);
  // sol sous le curseur et bâtiment qui s'y trouve (hors quai de l'Arche déployée et aire de pose de la Cité, qui
  // sont l'Arche et la Cité elles-mêmes)
  const g = c.groundAt(x, y);
  const under = g ? c.buildingAtTile(Math.floor(g.x), Math.floor(g.z)) : null;
  const behind = under && !isPartOfUnit(c.data!.buildings[under.kind]?.key) ? g : null;
  for (const u of sc.entities.screen) {
    // une unité qu'on ne voit pas ne se clique pas : hors du dessin de cette image, ou cachée par le relief
    if (!u.visible || !u.drawn) continue;
    if (!anyOwner && u.owner !== ui.me) continue;
    // nos bâtiments de dalle : c'est la dalle qu'on choisit (slabUnder), pas la cible ; ceux de l'ennemi se visent
    if (u.owner === ui.me && c.data!.units[u.kind]?.key === "l_dalle") continue;
    if (!sc.strategic && u.kind === sc.entities.flagshipKind) continue;
    if (front && Math.hypot(u.x - eye.x, u.y - eye.y, u.z - eye.z) > front.t) continue;
    const km = sc.entities.unitMeshes[u.kind];
    const h = Math.max(0.4, km?.height ?? 0.8);
    const r = sc.entities.unitRadius(u.kind, u.id) / TILE;
    // grande unité (l'Arche…) : sa silhouette couvre les bâtiments derrière elle ; un clic dont le sol tombe sur un
    // bâtiment hors de son emprise va au bâtiment
    if (behind && r >= 1 && Math.hypot(behind.x - u.x, behind.z - u.z) > r) continue;
    const half = Math.min(sc.strategic ? ICON_HALF : Infinity, Math.max(0.35, (r * 2.3) / 2));
    if (!sc.project(u.x, u.y, u.z, foot) || !sc.project(u.x, u.y + h, u.z, top)) continue;
    sc.project(u.x + right.x * half, u.y + h / 2, u.z + right.z * half, side);
    const mid = { x: (foot.x + top.x) / 2, y: (foot.y + top.y) / 2 };
    const w = Math.max(6, Math.hypot(side.x - mid.x, side.y - mid.y));
    // distance du clic au segment pied-sommet
    const vx = top.x - foot.x;
    const vy = top.y - foot.y;
    const t = Math.max(0, Math.min(1, ((x - foot.x) * vx + (y - foot.y) * vy) / (vx * vx + vy * vy || 1)));
    const d = Math.hypot(x - (foot.x + vx * t), y - (foot.y + vy * t));
    if (d <= w + 5 && d < bd && !hiddenByTerrain(c, u.x, u.y + h / 2, u.z)) {
      bd = d;
      best = u;
    }
  }
  return best ?? (front && (anyOwner || front.u.owner === ui.me) ? front.u : null);
}

/** Le relief s'interpose-t-il entre la caméra et ce point ? (échantillons le long du segment, jusqu'au plus haut sommet) */
function hiddenByTerrain(gc: GameClient, x: number, y: number, z: number): boolean {
  const sc = gc.scene;
  const m = gc.map;
  if (!sc || !m) return false;
  if (gc.maxGround < 0) {
    let top = 0;
    for (let i = 0; i < m.heights.length; i++) if (m.heights[i] > top) top = m.heights[i];
    gc.maxGround = top * HSCALE;
  }
  const c = sc.camera.position;
  const len = Math.hypot(c.x - x, c.y - y, c.z - z);
  if (len < 1) return false;
  // la première case autour de l'unité ne compte pas (pente sous ses pieds)
  for (let s = 1; s < len; s += 0.5) {
    const t = s / len;
    const py = y + (c.y - y) * t;
    if (py > gc.maxGround) break;
    if (groundHeight(m, x + (c.x - x) * t, z + (c.z - z) * t) > py + 0.2) return true;
  }
  return false;
}

/** Bâtiment qui n'est que l'emprise d'une unité (quai de l'Arche déployée, aire de pose de la Cité) : il ne se sélectionne pas seul. */
function isPartOfUnit(key: string | undefined): boolean {
  return key === "ark_dock" || key === "cite_dock";
}

/** Cité des Anciens posée sur son aire de pose `b` (cite_dock) : l'unité de l'image dont le centre est dans leur emprise. */
function citeOnDock(c: GameClient, b: { owner: number; x: number; y: number; kind: number }): UnitScreen | null {
  const def = c.data!.buildings[b.kind];
  for (const u of c.scene?.entities.screen ?? []) {
    if (u.owner === b.owner && c.data!.units[u.kind]?.key === "cite" && u.x >= b.x && u.x <= b.x + def.w && u.z >= b.y && u.z <= b.y + def.h) return u;
  }
  return null;
}

/** Change la sous-sélection (composant de l'entité sélectionnée, game/subSelect.ts). */
export function setSub(_c: GameClient, sub: SubSel | null): void {
  ui.sub = sub;
}

/**
 * Dalle d'une de nos Cités sous le point écran (x, y) : l'identifiant de la Cité et l'index de la dalle. Le rayon de
 * la caméra coupe le plan du dessus des dalles de chaque Cité à l'écran ; la plus proche de la caméra l'emporte. Aucune
 * quand le vaisseau amiral la cache.
 */
export function slabUnder(c: GameClient, x: number, y: number): { host: number; index: number } | null {
  const sc = c.scene;
  const d = c.data;
  const el = c.canvasEl;
  if (!sc?.entities || !d || !el) return null;
  let best: { host: number; index: number } | null = null;
  let bestT = flagshipUnder(c, x, y)?.t ?? Infinity;
  const { origin: o, direction: dir } = cameraRay(c, el, x, y);
  if (Math.abs(dir.y) < 1e-4) return null;
  for (const u of sc.entities.screen) {
    if (u.owner !== ui.me || !u.drawn || d.units[u.kind]?.key !== "cite") continue;
    const km = sc.entities.unitMeshes[u.kind];
    const stage = citeStage(sc.entities.modViews.get(u.id)?.mods, d.mods);
    if (!km || stage === 0) continue;
    const t = (u.y + SLAB_TOP * km.scale - o.y) / dir.y;
    if (t <= 0 || t >= bestT) continue;
    const i = slabAt(u.x, u.z, u.face, km.scale, stage, o.x + dir.x * t, o.z + dir.z * t);
    if (i >= 0) {
      best = { host: u.id, index: i };
      bestT = t;
    }
  }
  return best;
}

export function clickSelect(c: GameClient, x: number, y: number, add: boolean, _ctrl: boolean): void {
  // dalle de la Cité sous le curseur : la Cité, et la dalle en sous-sélection (game/subSelect.ts)
  const slab = slabUnder(c, x, y);
  if (slab && !add) {
    c.selected.clear();
    c.selected.add(slab.host);
    setSub(c, { host: slab.host, kind: "dalle", index: slab.index });
    c.lastClick = { time: performance.now(), id: slab.host };
    sfx.click();
    c.updateUi();
    return;
  }
  // aire de pose de la Cité : un clic sur son emprise choisit la Cité
  if (!add) setSub(c, null);
  const g0 = ownedUnitAt(c, x, y, true) ? null : c.groundAt(x, y);
  const dock = g0 ? c.buildingAtTile(Math.floor(g0.x), Math.floor(g0.z)) : null;
  const u = (dock && c.data!.buildings[dock.kind]?.key === "cite_dock" ? citeOnDock(c, dock) : null) ?? ownedUnitAt(c, x, y, true);
  if (!add) c.selected.clear();
  if (u) {
    const now = performance.now();
    if (u.owner === ui.me && c.lastClick.id === u.id && now - c.lastClick.time < 350) {
      // double-clic : toutes les unités de ce type à l'écran
      const el = c.canvasEl!;
      const p = { x: 0, y: 0 };
      for (const v of c.scene!.entities.screen) {
        if (v.owner === ui.me && v.kind === u.kind && c.scene!.project(v.x, v.y, v.z, p) && p.x >= 0 && p.y >= 0 && p.x <= el.clientWidth && p.y <= el.clientHeight) c.selected.add(v.id);
      }
    } else if (add && c.selected.has(u.id)) c.selected.delete(u.id);
    else {
      // sélection homogène : des unités ou des bâtiments, pas les deux
      for (const id of [...c.selected]) if (Ord.isBuildingRef(id)) c.selected.delete(id);
      c.selected.add(u.id);
    }
    c.lastClick = { time: now, id: u.id };
    sfx.click();
  } else {
    const g = c.groundAt(x, y);
    if (g) {
      const b0 = c.buildingAtTile(Math.floor(g.x), Math.floor(g.z));
      // aire de pose de la Cité : jamais sélectionnée seule (la fiche de la Cité commande sa file)
      const b = b0 && c.data!.buildings[b0.kind]?.key === "cite_dock" ? null : b0;
      if (b) {
        const now = performance.now();
        if (!add) c.selected.clear();
        // plusieurs bâtiments (Maj+clic, double-clic, cadre) : la sélection n'a plus d'unités
        for (const id of [...c.selected]) if (!Ord.isBuildingRef(id)) c.selected.delete(id);
        if (!add && b.owner === ui.me && c.lastClick.id === b.ref && now - c.lastClick.time < 350 && c.data!.buildings[b.kind]?.cls === BClass.Belt) {
          // double-clic sur un tapis : tout son chemin, jusqu'aux tapis de contrôle (requête à la simulation)
          c.selected.add(b.ref);
          const click = now;
          void c.query<number[]>("beltPath", [b.ref]).then((refs) => {
            // sélection changée entre-temps (autre clic) : ne rien ajouter
            if (c.lastClick.time !== click || !c.selected.has(b.ref)) return;
            for (const r of refs ?? []) c.selected.add(r);
            c.updateUi();
          });
        } else if (!add && b.owner === ui.me && c.lastClick.id === b.ref && now - c.lastClick.time < 350) {
          // double-clic : tous nos bâtiments de ce type à l'écran
          const el = c.canvasEl!;
          for (const ref of ownBuildingsInRect(c, 0, 0, el.clientWidth, el.clientHeight, b.kind)) c.selected.add(ref);
        } else if (add && c.selected.has(b.ref)) c.selected.delete(b.ref);
        else c.selected.add(b.ref);
        c.lastClick = { time: now, id: b.ref };
        sfx.click();
      } else if (!add) {
        const tx = Math.floor(g.x);
        const tz = Math.floor(g.z);
        // construction prévue (fantôme) sous le curseur : sa fiche, d'où on peut l'annuler (Maj + glisser la déplace)
        const pl = planUnder(c, tx, tz);
        setPlanSel(c, pl ? [pl] : []);
        if (pl) {
          ui.selDeposit = null;
          sfx.click();
          c.updateUi();
          return;
        }
        // gisement (2 x 2 cases) sous le curseur : fiche du gisement
        const s = spotAt(c, tx, tz);
        ui.selDeposit = s ? { kind: s.kind, x: s.x, y: s.y, purity: s.purity } : null;
        if (s) sfx.click();
      }
    }
  }
  c.updateUi();
}

/** Bâtiment posé sur le gisement sélectionné (un extracteur), s'il y en a un. */
export function depositUser(c: GameClient): { kind: number; owner: number } | null {
  const d = ui.selDeposit;
  if (!d) return null;
  const b = c.buildingAtTile(d.x, d.y) ?? c.buildingAtTile(d.x + 1, d.y + 1);
  return b ? { kind: b.kind, owner: b.owner } : null;
}

export function boxSelect(c: GameClient, x0: number, y0: number, x1: number, y1: number, add: boolean): void {
  const sc = c.scene!;
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  if (!add) c.selected.clear();
  const p = { x: 0, y: 0 };
  let n = 0;
  const hits: [number, number][] = [];
  for (const u of sc.entities.screen) {
    if (u.owner !== ui.me || c.data!.units[u.kind]?.key === "l_dalle") continue;
    if (!sc.project(u.x, u.y + 0.3, u.z, p)) continue;
    if (p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) hits.push([u.id, u.kind]);
  }
  // les inertes (œufs, chrysalides, tourelles et remorques d'Arche, voitures des trains blindés) seulement s'il n'y a
  // qu'eux ; les ouvriers seulement s'il n'y a pas d'unité de combat (game/boxPick.ts)
  for (const id of boxPick(hits, c.data!.units)) {
    c.selected.add(id);
    n++;
  }
  if (n) {
    for (const id of [...c.selected]) if (Ord.isBuildingRef(id)) c.selected.delete(id);
  } else if (![...c.selected].some((id) => !Ord.isBuildingRef(id))) {
    // aucune unité dans le cadre : nos bâtiments (plusieurs : pause, repli des modules des Transhumants, démolition)
    for (const ref of ownBuildingsInRect(c, ax, ay, bx, by)) {
      c.selected.add(ref);
      n++;
    }
  }
  // ni unité ni bâtiment : nos constructions prévues (fantômes) du cadre, qu'on peut déplacer ensemble (Maj + glisser)
  if (!n && !c.selected.size && c.map) {
    const m = c.map;
    if (selectPlans(c, plansInRect(c, ax, ay, bx, by, (x, z) => groundHeight(m, x, z)), add)) n++;
  }
  if (n) sfx.click();
  c.updateUi();
}

/** Nos bâtiments dont le centre est dans le rectangle d'écran (pixels), d'un type donné si `kind` est fourni. */
function ownBuildingsInRect(c: GameClient, ax: number, ay: number, bx: number, by: number, kind?: number): number[] {
  const sc = c.scene;
  const f = c.frame;
  const out: number[] = [];
  if (!sc || !f || !c.data || !c.map) return out;
  const p = { x: 0, y: 0 };
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
    const w1 = f.buf[o + 1];
    if (((w1 >> 8) & 0xff) !== ui.me || (kind !== undefined && (w1 & 0xff) !== kind)) continue;
    const d = c.data.buildings[w1 & 0xff];
    // aire de pose de la Cité : elle ne se sélectionne pas (la Cité, unité, se prend dans le cadre)
    if (d.key === "cite_dock") continue;
    const dir = (w1 >> 16) & 3;
    const x = (f.buf[o + 2] & 0xffff) + (dir & 1 ? d.h : d.w) / 2;
    const z = ((f.buf[o + 2] >>> 16) & 0xffff) + (dir & 1 ? d.w : d.h) / 2;
    if (sc.project(x, groundHeight(c.map, x, z) + 0.3, z, p) && p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) out.push(f.buf[o] >>> 0);
  }
  return out;
}

export function selectIds(c: GameClient, ids: number[]): void {
  c.selected = new Set(ids);
  c.updateUi();
}

/** Retire ces unités ou bâtiments de la sélection, garde les autres (clic droit sur l'icône d'un groupe de la fiche). */
export function deselectIds(c: GameClient, ids: readonly number[]): void {
  let changed = false;
  for (const id of ids) changed = c.selected.delete(id) || changed;
  if (changed) c.updateUi();
}

export function selectAllArmy(c: GameClient): void {
  c.selected.clear();
  for (const u of c.scene?.entities.screen ?? []) {
    const d = c.data!.units[u.kind];
    if (u.owner === ui.me && d.buildPower === 0 && d.weapons.length > 0) c.selected.add(u.id);
  }
  c.updateUi();
}

/** Unités sélectionnées (positions en sous-unités, comme la simulation). */
export function selectedUnits(c: GameClient): { id: number; kind: number; x: number; y: number }[] {
  const f = c.frame;
  const out: { id: number; kind: number; x: number; y: number }[] = [];
  if (!f) return out;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += UNIT_WORDS) {
    const id = f.buf[o] >>> 0;
    if (c.selected.has(id) && ((f.buf[o + 1] >> 8) & 0xff) === ui.me) out.push({ id, kind: f.buf[o + 1] & 0xff, x: f.buf[o + 2], y: f.buf[o + 3] });
  }
  return out;
}
export function engineers(c: GameClient): number[] {
  return c.selectedUnits().filter((u) => c.data!.units[u.kind].buildPower > 0).map((u) => u.id);
}

/** Gisement (2 x 2 cases) qui couvre la case (tx, tz), s'il y en a un. */
export function spotAt(c: GameClient, tx: number, tz: number): MapData["spots"][number] | null {
  return c.map?.spots.find((p) => tx >= p.x && tx < p.x + 2 && tz >= p.y && tz < p.y + 2) ?? null;
}
