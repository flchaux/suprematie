// Contrôleur de partie, minicarte : clics (caméra, ordre de déplacement, ping, navette), fond de carte, dessin.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import * as Ord from "@supreme/shared/orders.ts";
import { UNIT_WORDS, BUILDING_WORDS } from "@supreme/shared";
import { DEAD_COLOR } from "../render/power.ts";
import { ownerHex } from "./colors.ts";
import { paintMap } from "../render/mapImage.ts";
import { ui } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import { PING_TIME } from "../render/pings.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { parseMapBuildings, type MapBuilding } from "./fogMemory.ts";
import { drawCampaign } from "./clientCampaign.ts";
import { FERRY_R } from "./ferryRoutes.ts";
import { layerMiniCanvas } from "./clientLayers.ts";
import { ALERT_COLORS, pingLook } from "./alertPings.ts";

/** La mémoire des bâtiments ennemis sert-elle ? (pas en spectateur, ni dans un replay, ni sans brouillard) */
function remembering(): boolean {
  return ui.me >= 0 && !ui.spectator && ui.fog;
}

/**
 * Bâtiments vus sur toute la carte (requête `mapBuildings` du Worker : l'image n'a que ceux de la zone vue), pour
 * la minicarte ; ils nourrissent la mémoire des bâtiments ennemis (game/fogMemory.ts).
 */
export async function refreshMapSight(gc: GameClient): Promise<void> {
  gc.mapSightAt = performance.now();
  const worker = gc.worker;
  const buf = await gc.query<Int32Array | null>("mapBuildings", [ui.me]);
  if (!buf || gc.worker !== worker) return;
  const sight = parseMapBuildings(buf);
  gc.mapSight = sight;
  if (remembering()) {
    const myTeam = gc.frame?.players[ui.me]?.team ?? -1;
    gc.memory.update(sight, (owner) => gc.teamOf(owner) !== myTeam);
  } else gc.memory.clear();
}

/** Bâtiments mémorisés à montrer : ceux dont le centre n'est pas vu en ce moment (sinon, c'est le vrai qu'on voit). */
export function rememberedOutOfSight(gc: GameClient): MapBuilding[] {
  const f = gc.frame;
  const out: MapBuilding[] = [];
  if (!remembering() || !f) return out;
  const vis = f.vis;
  const vw = f.visW;
  for (const b of gc.memory.seen.values()) {
    const [cx, cz] = gc.memory.center(b);
    if (vis && vw > 0 && vis[Math.min(vw - 1, (cz / 4) | 0) * vw + Math.min(vw - 1, (cx / 4) | 0)] & 1) continue;
    out.push(b);
  }
  return out;
}

/** Fantômes gris des bâtiments mémorisés sur la carte : refaits quand la mémoire ou la grille de vision change. */
export function syncGhosts(gc: GameClient): void {
  const overlay = gc.scene?.overlay;
  const vis = gc.frame?.vis ?? null;
  if (!overlay || (gc.ghostsVersion === gc.memory.version && gc.ghostsVis === vis)) return;
  gc.ghostsVersion = gc.memory.version;
  gc.ghostsVis = vis;
  overlay.setRemembered(rememberedOutOfSight(gc));
}

// ---------- minicarte ----------
export function attachMinimap(gc: GameClient, c: HTMLCanvasElement): void {
  if (gc.minimap === c) return;
  gc.minimap = c;
  const go = (e: PointerEvent) => {
    if (!gc.map || !gc.scene) return;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * gc.map.w;
    const z = ((e.clientY - r.top) / r.height) * gc.map.h;
    if (e.button === 0 && e.type === "pointerdown" && (ui.mode === "ping" || ui.mode === "ferryFrom" || ui.mode === "ferryTo" || (e.altKey && !ui.mode))) {
      if (ui.mode.startsWith("ferry")) gc.ferryClick(x, z, e.shiftKey);
      else {
        gc.sendPing(x, z);
        if (ui.mode === "ping" && !e.shiftKey) gc.cancelMode();
      }
      return true;
    }
    if (e.button === 2) {
      const units = gc.selectedUnits();
      if (units.length) {
        if (e.shiftKey && units.length > 1) gc.cmd(Ord.moveQueuedFormation(units.map((u) => u.id), x * TILE, z * TILE));
        else gc.cmd(Ord.move(units, x * TILE, z * TILE, e.shiftKey));
        sfx.confirm();
      }
      return;
    }
    // clic sur un ping d'alerte (à 6 pixels près) : la caméra va à son lieu exact, signalé un instant
    if (e.type === "pointerdown" && e.button === 0 && gc.frame) {
      const p = gc.alertPings.near(x, z, (6 / r.width) * gc.map.w, gc.frame.tick);
      if (p) {
        gc.lookAt(p.x, p.z);
        return;
      }
    }
    gc.scene.target.x = x;
    gc.scene.target.z = z;
  };
  c.addEventListener("pointerdown", (e) => {
    // ping ou navette : le clic ne déplace pas la caméra
    if (go(e)) return;
    const move = (ev: PointerEvent) => ev.buttons & 1 && go(ev);
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  });
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  buildMinimapBase(gc);
}

export function buildMinimapBase(gc: GameClient): void {
  const c = gc.minimap;
  if (!c || !gc.map) return;
  // gisements épuisés : sans point (game/clientDeposits.ts)
  gc.minimapBase = paintMap(gc.map, c.width, false, gc.depleted.map === gc.map ? gc.depleted.empty : null);
}

export function drawMinimap(gc: GameClient): void {
  const c = gc.minimap;
  const m = gc.map;
  const f = gc.frame;
  if (!c || !m || !f || !gc.minimapBase) return;
  const ctx = c.getContext("2d")!;
  ctx.putImageData(gc.minimapBase, 0, 0);
  const S = c.width;
  const k = S / m.w;
  // brouillard (aucun en spectateur ou dans une partie sans brouillard de guerre)
  if (f.vis && !ui.spectator && ui.fog) {
    const vw = f.visW;
    ctx.fillStyle = "rgba(5,8,12,0.55)";
    const cs = (S / vw);
    for (let j = 0; j < vw; j++) {
      for (let i = 0; i < vw; i++) {
        const v = f.vis[j * vw + i];
        if (!(v & 1)) {
          ctx.globalAlpha = v & 8 ? 0.35 : 0.75;
          ctx.fillRect(i * cs, j * cs, cs + 0.5, cs + 0.5);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  const myTeam = f.players[ui.me]?.team ?? -1;
  const vis = f.vis;
  const vw = f.visW;
  const seen = (x: number, z: number, bit: number) => ui.spectator || !ui.fog || !vis || (vis[Math.min(vw - 1, (z / 4) | 0) * vw + Math.min(vw - 1, (x / 4) | 0)] & bit) !== 0;
  // calque choisi dans le sélecteur (gisements, défense, renseignement) : à la place des zones électriques
  const layer = layerMiniCanvas(gc, S);
  if (layer) ctx.drawImage(layer, 0, 0);
  // zones électriques de l'équipe : aplats par réseau, zones mortes en rouge
  const zones = gc.zones;
  const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
  if (zones && gc.scene?.power && !layer) {
    const colors = gc.scene.power.colorOf;
    ctx.globalAlpha = 0.22;
    for (const p of zones.poles) {
      const c = p[5] > 0 ? colors.get(p[5]) : undefined;
      ctx.fillStyle = hex(c ?? DEAD_COLOR);
      ctx.fillRect((p[0] - p[4]) * k, (p[1] - p[4]) * k, (p[2] + 2 * p[4]) * k, (p[3] + 2 * p[4]) * k);
    }
    ctx.globalAlpha = 1;
  }
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
    const owner = (f.buf[o + 1] >> 8) & 0xff;
    const kind = f.buf[o + 1] & 0xff;
    const def = gc.data!.buildings[kind];
    const x = f.buf[o + 2] & 0xffff;
    const z = (f.buf[o + 2] >>> 16) & 0xffff;
    if (gc.teamOf(owner) !== myTeam && !seen(x + def.w / 2, z + def.h / 2, 1)) continue;
    ctx.fillStyle = ownerHex(owner, f.players);
    ctx.fillRect(x * k, z * k, Math.max(1.5, def.w * k), Math.max(1.5, def.h * k));
  }
  // hors de la zone vue : bâtiments vus sur toute la carte (les nôtres, ceux des alliés, les ennemis en vue)
  for (const b of gc.mapSight?.buildings ?? []) {
    const def = gc.data!.buildings[b.kind];
    if (!def) continue;
    ctx.fillStyle = ownerHex(b.owner, f.players);
    ctx.fillRect(b.x * k, b.y * k, Math.max(1.5, def.w * k), Math.max(1.5, def.h * k));
  }
  // bâtiments ennemis aperçus, hors de la vue : à leur dernière place connue, ternes et cerclés de gris
  const ghosts = rememberedOutOfSight(gc);
  if (ghosts.length) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(200,205,212,0.75)";
    for (const b of ghosts) {
      const def = gc.data!.buildings[b.kind];
      if (!def) continue;
      const w = Math.max(2, def.w * k);
      const h = Math.max(2, def.h * k);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = ownerHex(b.owner, f.players);
      ctx.fillRect(b.x * k, b.y * k, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeRect(b.x * k - 0.5, b.y * k - 0.5, w + 1, h + 1);
    }
  }
  // navettes de l'équipe : route de A à B (nette si un de ses transports est sélectionné ou survolé), cercle
  // d'embarquement, carré de débarquement ; aperçu de la pose (rouge si refusée)
  for (const r of gc.scene?.ferryRoutes ?? []) {
    ctx.globalAlpha = r.hi ? 1 : 0.55;
    ctx.lineWidth = r.hi ? 1.5 : 1;
    ctx.strokeStyle = r.bad ? "#ff4d4d" : "#58d8ff";
    ctx.beginPath();
    ctx.arc(r.ax * k, r.az * k, Math.max(2.5, FERRY_R * k), 0, Math.PI * 2);
    ctx.stroke();
    if (r.onlyA) continue;
    ctx.strokeStyle = r.bad ? "#ff4d4d" : "#c07dff";
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(r.ax * k, r.az * k);
    ctx.lineTo(r.bx * k, r.bz * k);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = r.bad ? "#ff4d4d" : "#ffb347";
    ctx.fillRect(r.bx * k - 2.5, r.bz * k - 2.5, 5, 5);
  }
  ctx.globalAlpha = 1;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += UNIT_WORDS) {
    const owner = (f.buf[o + 1] >> 8) & 0xff;
    const x = f.buf[o + 2] / TILE;
    const z = f.buf[o + 3] / TILE;
    const enemy = gc.teamOf(owner) !== myTeam;
    if (enemy && !seen(x, z, 3)) continue;
    const kind = f.buf[o + 1] & 0xff;
    const big = gc.data!.units[kind].tier === 6 || kind === 0;
    ctx.fillStyle = gc.selected.has(f.buf[o] >>> 0) ? "#ffffff" : ownerHex(owner, f.players);
    const s = big ? 4 : 2;
    ctx.fillRect(x * k - s / 2, z * k - s / 2, s, s);
  }
  // générateurs : point vert (alimenté), ambre (moins d'une minute d'autonomie), rouge (à sec)
  if (zones) {
    const autonomy = new Map<number, number>();
    for (const n of zones.nets) autonomy.set(n[0], n[7]);
    for (const p of zones.poles) {
      if (p[6] !== 1) continue;
      const a = p[5] > 0 ? (autonomy.get(p[5]) ?? -1) : -1;
      ctx.fillStyle = p[7] <= 0 ? "#ff4a3d" : a >= 0 && a < 60 ? "#ffb547" : "#4dffb0";
      ctx.beginPath();
      ctx.arc((p[0] + p[2] / 2) * k, (p[1] + p[3] / 2) * k, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.7)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  drawCampaign(ctx, k, S);
  // pings : point et ondes à la couleur du joueur
  for (const p of gc.scene?.pings?.list ?? []) {
    ctx.strokeStyle = ctx.fillStyle = "#" + p.color.toString(16).padStart(6, "0");
    ctx.globalAlpha = Math.min(1, (PING_TIME - p.age) / 1.2);
    ctx.beginPath();
    ctx.arc(p.x * k, p.z * k, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    for (const w of [0, 0.5]) {
      ctx.beginPath();
      ctx.arc(p.x * k, p.z * k, 3 + ((p.age * 0.7 + w) % 1) * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // pings d'alerte (alertPings.ts) : onde qui s'élargit et s'efface, liseré sombre pour rester lisible sur tout fond
  drawAlertPings(gc, ctx, k, f.tick, S);
  // cadre de la caméra
  const r = gc.scene!.viewRect();
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = 1;
  ctx.strokeRect(r[0] * k, r[1] * k, (r[2] - r[0]) * k, (r[3] - r[1]) * k);
}

/** Pings d'alerte de la minicarte : deux ondes décalées et un point central, à la couleur de leur sorte. */
function drawAlertPings(gc: GameClient, ctx: CanvasRenderingContext2D, k: number, tick: number, S: number): void {
  const pings = gc.alertPings;
  pings.prune(tick);
  if (!pings.list.length) return;
  // rayon maximal : 7 % de la minicarte (14 pixels sur 200)
  const maxR = Math.max(10, S * 0.07);
  for (const p of pings.list) {
    const col = ALERT_COLORS[p.kind];
    const px = p.x * k;
    const pz = p.z * k;
    for (const lag of [0, 12]) {
      const look = pingLook(p, tick - lag, maxR);
      if (!look) continue;
      ctx.globalAlpha = look.alpha * (lag ? 0.6 : 1);
      ctx.beginPath();
      ctx.arc(px, pz, look.r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const look = pingLook(p, tick, maxR);
    if (look) {
      ctx.globalAlpha = look.alpha;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, pz, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
