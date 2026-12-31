// Contrôleur de partie, vue : boucle d'affichage (rendu, zone vue envoyée au Worker, requêtes périodiques, cercles
// de portée), caméra (défilement, marque-pages, recentrage), conversion d'un point de l'écran en point du terrain.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import type * as THREE from "three/webgpu";
import { UNIT_WORDS, BUILDING_WORDS } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import type { PowerZones } from "@supreme/shared";
import { groundHeight } from "../render/terrain.ts";
import { sfx } from "../audio/sound.ts";
import { ui, pushMessage, hasTechUI } from "./state.svelte.ts";
import { keymap, kb, keyOf } from "./keys.svelte.ts";
import { keyboardPan, type FocusLike } from "./heldKeys.ts";
import { groundAim, viewPitch } from "./cameraAim.ts";
import { buildingRanges, unitRanges, type Circle, type RangeKind, type Ranges } from "../render/ranges.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { queryZone, refreshUnitInfo, refreshGroupMods } from "./clientUiSync.ts";
import { refreshPlanned } from "./clientPlans.ts";
import { drawMinimap, refreshMapSight, syncGhosts } from "./clientMinimap.ts";
import { paintLogiView, updateLogiView } from "./clientLogi.ts";
import { paintPowerSel, updatePowerSel } from "./clientPower.ts";
import { paintLayer, updateLayers } from "./clientLayers.ts";
import { updateDepleted } from "./clientDeposits.ts";
import { updateFerries } from "./clientFerries.ts";
import { GS_COUNT, GS_CSS, countStates, machineCause, machineState } from "../render/bottlenecks.ts";
import { economyCause, plateOf, ROLE_CSS } from "../render/economy.ts";
import { updateAmbience } from "./clientAmbience.ts";
import { ecoRates } from "./clientEcoRates.ts";

// mode test : pas de rendu 3D (tests automatisés dans Chrome sans GPU)
const NORENDER = new URLSearchParams(location.search).has("norender");

/** Au plus tant de bâtiments sélectionnés épinglés dans l'image (au-delà, ceux qui sortent de la zone vue la quittent). */
const MAX_PINS = 4096;

/** Bâtiments sélectionnés, épinglés dans l'image par le Worker (fiche à jour hors de l'écran ; voir fogMemory.ts). */
function selectionPins(gc: GameClient): number[] {
  const pins: number[] = [];
  gc.pinsSent.clear();
  for (const id of gc.selected) {
    if (!Ord.isBuildingRef(id)) continue;
    pins.push(id);
    gc.pinsSent.add(id);
    if (pins.length >= MAX_PINS) break;
  }
  return pins;
}

/**
 * Pas des grandes unités de l'image (Entities.steps) et vaisseaux géants qui s'écrasent (Entities.crashes) : grondement, plus
 * fort près du point regardé et de près (mêmes règles que les sons de combat, clientEvents.ts), et secousse de la caméra quand
 * c'est tout près.
 */
function heavySteps(gc: GameClient): void {
  const sc = gc.scene;
  const en = sc?.entities;
  if (!sc || !en) return;
  for (let i = 0; i < en.nSteps; i++) {
    const s = en.steps[i];
    ear(gc, sc, s.x, s.z);
    sfx.step(s.w, s.metal, EAR.near, EAR.pan);
    // secousse : seulement près, et d'autant plus que l'unité est grande
    sc.addShake(s.w * EAR.near ** 3 * 0.9);
  }
  for (const k of en.crashes) {
    ear(gc, sc, k.x, k.z);
    sfx.explosion(k.r, 2, EAR.near, EAR.pan, CRASH_POWER);
    sc.addShake(EAR.near);
  }
  en.crashes.length = 0;
}
/** Puissance (voir boomLoudness) du fracas d'un vaisseau géant qui touche le sol. */
const CRASH_POWER = 20000;
const EAR = { near: 0, pan: 0 };
/** Écoute un point du monde : force (0 à 1) et côté (-1 à 1), écrits dans EAR. */
function ear(gc: GameClient, sc: NonNullable<GameClient["scene"]>, x: number, z: number): void {
  const high = 1 - 0.5 * Math.min(1, Math.max(0, (sc.distance - 30) / 220));
  EAR.near = Math.max(0, 1 - Math.hypot(x - sc.target.x, z - sc.target.z) / (sc.distance * 1.2 + 20)) * high;
  EAR.pan = 0;
  const el = gc.canvasEl;
  if (el && gc.map && sc.project(x, groundHeight(gc.map, x, z), z, PAN_PT)) EAR.pan = Math.max(-1, Math.min(1, (PAN_PT.x / Math.max(1, el.clientWidth)) * 2 - 1));
}
const PAN_PT = { x: 0, y: 0 };

// ---------- boucle d'affichage ----------
export function loop(gc: GameClient, now: number): void {
  requestAnimationFrame((t) => loop(gc, t));
  const sc = gc.scene;
  if (!sc || ui.screen !== "game") return;
  const dt = Math.min(0.1, (now - (gc.fpsTime || now)) / 1000);
  gc.fpsTime = now;
  gc.fpsCount++;
  stepZoom(gc, dt);
  panCamera(gc, dt);
  // en pause, l'image reste sur le dernier tick (et les effets se figent)
  const paused = gc.paused();
  const alpha = !gc.frame ? 0 : paused ? 1 : Math.min(1, ((performance.now() - gc.frameTime) * ui.speed) / 50);
  sc.paused = paused;
  const myTeam = gc.frame?.players[ui.me]?.team ?? -1;
  if (!NORENDER) {
    // composant choisi de la sélection (dalle de la Cité) : son cercle (render/entities/units.ts)
    if (sc.entities) sc.entities.sub = ui.sub;
    sc.render(gc.frame, alpha, ui.me, myTeam, gc.selected, dt, ui.spectator, ui.fog);
    ecoRates(gc, sc, now);
    if (!paused) heavySteps(gc);
  }
  updateAmbience(gc, now, paused);
  // zone vue envoyée au Worker
  const r = sc.viewRect();
  gc.worker?.postMessage({ type: "view", x0: Math.floor(r[0]), y0: Math.floor(r[1]), x1: Math.ceil(r[2]), y1: Math.ceil(r[3]), detail: sc.strategic ? 0 : sc.distance > 150 ? 1 : 2, player: ui.me, pins: selectionPins(gc) });
  if (now - gc.lastUiUpdate > 250) {
    ui.fps = Math.round((gc.fpsCount * 1000) / (now - gc.lastUiUpdate || 1));
    if (ui.showPerf) ui.perf = { ...sc.stats, frameMs: gc.fpsCount ? (now - gc.lastUiUpdate) / gc.fpsCount : 0 };
    gc.fpsCount = 0;
    gc.lastUiUpdate = now;
    gc.updateUi();
    queryZone(gc, sc);
    if (!(ui.mode === "build" && gc.ghostCells.length)) gc.queryBuildReach(sc);
  }
  // Souche : herbe mangée, redemandée quand elle change (et de temps en temps : territoire découvert)
  const cover = sc.terreau;
  if (gc.frame && cover && (gc.frame.soilN > 0 || gc.soilSeen > 0)) {
    const fresh = gc.soilFor !== cover;
    const wait = fresh ? 0 : gc.frame.soilN !== gc.soilSeen ? 900 : 6000;
    if (now - gc.lastSoil > wait) {
      gc.lastSoil = now;
      gc.soilSeen = gc.frame.soilN;
      gc.soilFor = cover;
      void gc.query<Int32Array>("soil", [ui.spectator ? -1 : ui.me]).then((runs) => runs && gc.scene?.terreau === cover && cover.setSoil(runs));
    }
  }
  // Souche : cases terraformées (désert, terres volcaniques changés en prairie), redemandées quand elles changent
  if (gc.frame && sc && (gc.frame.terraN > 0 || gc.terraFor !== null)) {
    const fresh = gc.terraFor !== sc.map;
    const wait = fresh ? 0 : gc.frame.terraN !== gc.terraSeen ? 900 : 6000;
    if (now - gc.lastTerra > wait) {
      gc.lastTerra = now;
      gc.terraSeen = gc.frame.terraN;
      gc.terraFor = sc.map;
      void gc.query<Int32Array>("terra", [ui.spectator ? -1 : ui.me]).then((runs) => runs && gc.scene === sc && gc.terraFor === sc.map && sc.applyTerra(runs));
    }
  }
  // zones électriques : vue électrique (touche maintenue) ou pose d'un bâtiment qui consomme ou alimente
  // (touche maintenue, ou bouton de la mini-carte qui la laisse affichée)
  const pv = keymap.held("powerView", gc.keys) || ui.layer === "power";
  if (pv !== ui.powerView) ui.powerView = pv;
  const placing = ui.mode === "build" && ui.buildKind >= 0 ? gc.data?.buildings[ui.buildKind] : undefined;
  // Souche : tout organe se pose sur le terreau, montré comme les zones électriques
  const placingPower = !!placing && (placing.supply > 0 || placing.powerUse > 0 || (placing.race ?? 0) === 1);
  const showZones = pv || placingPower;
  // les zones servent aussi à la mini-carte et aux jauges : requête toutes les 2 s, toutes les 0,4 s affichées
  // (réseau d'un bâtiment électrique sélectionné : aussi toutes les 0,4 s)
  if (gc.frame && ui.me >= 0 && now - gc.lastZonesQuery > (showZones || ui.powerSel ? 400 : 2000)) {
    gc.lastZonesQuery = now;
    void gc.query<PowerZones | null>("powerZones", [ui.me]).then((z) => {
      if (!z || !gc.data) return;
      gc.zones = z;
      const data = gc.data;
      sc.power?.setZones(z, (kind) => data.buildings[kind]?.connect ?? 0, (x, zz) => (gc.map ? groundHeight(gc.map, x, zz) : 0));
      if (sc.power) ui.powerNets = sc.power.nets;
      if (sc.entities) {
        const g = new Map<number, { f: number; low: boolean }>();
        const autonomy = new Map<number, number>();
        for (const n of z.nets) autonomy.set(n[0], n[7]);
        for (const q of z.poles) if (q[6] === 1) g.set(q[9] >>> 0, { f: q[7] / 1000, low: q[7] <= 0 || (q[5] > 0 && (autonomy.get(q[5]) ?? -1) >= 0 && (autonomy.get(q[5]) ?? 0) < 60) });
        sc.entities.fuelGauges = g;
      }
    });
  }
  // réseau logistique du relais, du dépôt ou de la base sélectionné (ou en cours de pose) ; réseau électrique
  // du bâtiment électrique sélectionné
  updateLogiView(gc, now);
  updatePowerSel(gc);
  // calque choisi dans le sélecteur (gisements, défense, renseignement) : après la vue électrique et la
  // pose d'un bâtiment logistique, avant le réseau du bâtiment sélectionné
  updateLayers(gc, now);
  updateDepleted(gc, now);
  let layerShown = false;
  const showLayer = (): boolean => (layerShown = paintLayer(gc));
  if (showZones && sc.power && gc.frame) {
    const preview = placing && placing.supply > 0 ? gc.ghostCells.map((c) => ({ x: c.x, y: c.y, w: c.dir & 1 ? placing.h : placing.w, h: c.dir & 1 ? placing.w : placing.h, s: placing.supply })) : [];
    sc.power.show(preview, pv);
    gc.lastPowerShow = now;
    gc.logiPainted = false;
  } else if ((ui.mode === "build" && paintLogiView(gc)) || showLayer() || paintLogiView(gc) || paintPowerSel(gc)) {
    gc.lastPowerShow = now;
  } else if (gc.lastPowerShow) {
    gc.lastPowerShow = 0;
    sc.power?.hide();
  }
  if (layerShown !== ui.layerShown) ui.layerShown = layerShown;
  // vue logistique : tant que la touche est maintenue
  const logi = keymap.held("logisticsView", gc.keys);
  if (logi !== ui.logisticsView) ui.logisticsView = logi;
  if (sc.entities) sc.entities.logistics = logi;
  // calque des goulots (bascule) : boîtes colorées, scène assombrie, infobulle et récapitulatif
  updateBottleneckView(gc, now);
  // points de vie de l'unité sélectionnée seule
  if (ui.unitInfo && now - gc.unitInfoAt > 400) refreshUnitInfo(gc);
  if (ui.groupMods && now - gc.groupModsAt > 400) refreshGroupMods(gc);
  // curseur : les unités bougent sous une souris immobile, la sélection change
  if (now - gc.cursorAt > 150) gc.updateCursor();
  // ordres affichés avec Maj (unités sélectionnées) ; constructions prévues de nos bâtisseurs
  const shift = gc.keys.has("ShiftLeft") || gc.keys.has("ShiftRight");
  // ordres des seules unités qui nous appartiennent (jamais ceux d'un ennemi sélectionné)
  // chariots de convoi sélectionnés : leur navette ou leur collecte est toujours tracée (du foyer au bâtiment desservi)
  const cartGroup = !shift && gc.selOwn.size > 0 && ui.me >= 0 ? ui.selUnits.find((g) => gc.data?.units[g.kind]?.key === "t_cart") : undefined;
  sc.showOrders = (shift && gc.selOwn.size > 0) || !!cartGroup;
  if (sc.showOrders && now - gc.lastOrdersQuery > 250) {
    gc.lastOrdersQuery = now;
    const ids = (shift ? [...gc.selOwn] : cartGroup!.ids).slice(0, 400);
    void gc.query<Int32Array | null>("orders", ids).then((r) => sc.overlay?.setOrders(r));
  }
  // (démos à ordres locaux comprises : on y construit aussi)
  if (ui.me >= 0 && (!ui.spectator || gc.demoOrders) && now - gc.lastPlannedQuery > 500) {
    gc.lastPlannedQuery = now;
    void gc.query<number[] | null>("researchQueue", [ui.me]).then((r) => {
      const q = r ?? [];
      // juste après une modification locale, la simulation n'a pas encore exécuté les ordres
      if (performance.now() - gc.researchEdit < 2000) return;
      if (q.length !== ui.researchQueue.length || q.some((x, i) => x !== ui.researchQueue[i])) ui.researchQueue = q;
    });
    // fantômes sélectionnés disparus (chantier posé, annulé…) : fiche refermée
    void gc.query<Int32Array | null>("planned", [ui.me]).then((r) => refreshPlanned(gc, r ?? []));
  }
  // navettes de transport de l'équipe (sans touche maintenue) et aperçu de leur pose
  updateFerries(gc, now);
  sc.rangeCircles = ui.gfx.ranges === false ? null : selectionRanges(gc, now);
  // bâtiments vus sur toute la carte (minicarte) et mémoire des bâtiments ennemis, deux fois par seconde
  if (gc.frame && now - gc.mapSightAt > 500) void refreshMapSight(gc);
  syncGhosts(gc);
  if (now - gc.lastMinimap > (sc.pings?.list.length || gc.alertPings.list.length ? 80 : 200)) {
    gc.lastMinimap = now;
    drawMinimap(gc);
  }
}

/** Cercles de portée de la sélection : positions affichées (interpolées) des unités, centres des bâtiments. */
function selectionRanges(c: GameClient, now: number): Record<RangeKind, Circle[]> | null {
  const data = c.data;
  const f = c.frame;
  const ent = c.scene?.entities;
  if (!data || !f || !ent || !c.selected.size) return null;
  const out: Record<RangeKind, Circle[]> = { ground: [], air: [], sub: [], min: [], radar: [] };
  const put = (r: Ranges, x: number, z: number) => {
    for (const k in r) for (const v of r[k as RangeKind]!) out[k as RangeKind].push({ x, z, r: v });
  };
  // améliorations des Transhumants installées sur une unité ou un module
  const modsOf = (ref: number) => (ent.modViews.get(ref)?.mods ?? []).filter((m) => m > 0).map((m) => data.mods[m]);
  const byKind = new Map<number, Ranges>();
  for (const u of ent.screen) {
    if (!c.selected.has(u.id)) continue;
    const fit = modsOf(u.id);
    if (fit.length) {
      put(unitRanges(data.units[u.kind], data.weapons, -1, fit), u.x, u.z);
      continue;
    }
    let r = byKind.get(u.kind);
    if (!r) {
      const d = data.units[u.kind];
      // vétérance du groupe sélectionné (cracheur : sa portée grandit avec l'expérience)
      const lvl = d.vetWeapons?.length ? (ui.selUnits.find((g) => g.kind === u.kind)?.lvl ?? 0) : 0;
      // canon renforcé (recherche 34) : il remplace le canon du robot de commandement
      r = unitRanges(d, data.weapons, d.key === "commander" && u.owner === ui.me && hasTechUI(34) ? 1 : -1, [], lvl);
      byKind.set(u.kind, r);
    }
    put(r, u.x, u.z);
  }
  // bâtiments : relus quatre fois par seconde (ils ne bougent pas)
  const refs = new Set(ui.selBuildings.map((b) => b.ref));
  const key = [...refs].join();
  const cache = c.rangeBuildings;
  if (key !== cache.key || (refs.size && now - cache.at > 250)) {
    const list: { ref: number; kind: number; x: number; z: number }[] = [];
    if (refs.size) {
      for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
        if (!refs.has(f.buf[o] >>> 0)) continue;
        const kind = f.buf[o + 1] & 0xff;
        const d = data.buildings[kind];
        list.push({ ref: f.buf[o] >>> 0, kind, x: (f.buf[o + 2] & 0xffff) + d.w / 2, z: (f.buf[o + 2] >>> 16) + d.h / 2 });
      }
    }
    // vue stratégique : les bâtiments peuvent manquer à l'image, on garde les derniers connus
    if (key !== cache.key || list.length) c.rangeBuildings = { at: now, key, list };
    else cache.at = now;
  }
  for (const b of c.rangeBuildings.list) put(buildingRanges(data.buildings[b.kind], data.weapons, modsOf(b.ref)), b.x, b.z);
  return out;
}

/**
 * Zoom fluide (game/zoom.ts) : la caméra avance vers la distance visée, et le point du sol sous le curseur de la molette
 * reste sous le curseur (zoom vers le clavier : vers le centre, qui est le point visé).
 */
function stepZoom(gc: GameClient, dt: number): void {
  const sc = gc.scene!;
  const d = gc.zoom.step(sc.distance, dt);
  if (d === null) return;
  const a = gc.zoom.anchor;
  sc.updateCamera();
  const before = a ? groundAt(gc, a.x, a.y) : null;
  sc.distance = d;
  sc.updateCamera();
  const after = a && before ? groundAt(gc, a.x, a.y) : null;
  if (before && after) {
    sc.target.x += before.x - after.x;
    sc.target.z += before.z - after.z;
  }
}

function panCamera(gc: GameClient, dt: number): void {
  const sc = gc.scene!;
  const speed = sc.distance * 1.4 * dt;
  // le clavier n'est coupé que par le focus dans un champ de saisie (pas par la boîte de discussion
  // restée ouverte sans le focus, ni par un menu) ou par l'écran « Raccourcis » qui attend une touche
  let [dx, dz] = keyboardPan(gc.keys, keymap, { focus: document.activeElement as FocusLike | null, capturing: kb.capturing });
  const el = gc.canvasEl!;
  if (gc.mouse.inside && document.hasFocus() && !gc.mouse.down) {
    const m = 6;
    if (gc.mouse.x < m) dx -= 1;
    if (gc.mouse.x > el.clientWidth - m) dx += 1;
    if (gc.mouse.y < m) dz -= 1;
    if (gc.mouse.y > el.clientHeight - m) dz += 1;
  }
  if (dx || dz) {
    const c = Math.cos(sc.yaw);
    const s = Math.sin(sc.yaw);
    sc.target.x += (dx * c + dz * s) * speed;
    sc.target.z += (-dx * s + dz * c) * speed;
  }
}

function ndc(c: GameClient, x: number, y: number): [number, number] {
  const el = c.canvasEl!;
  return [(x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1];
}
/**
 * Calque des goulots et vue économique : transmis aux entités (boîtes colorées, ou bâtiments à plat ; scène
 * assombrie) ; toutes les 0,15 s, l'infobulle de notre machine sous la souris (nom et raison de son état ; vue
 * économique : aussi nos autres bâtiments, leur rôle ou l'avancement du chantier) et le nombre de nos machines par
 * état dans la zone vue.
 */
function updateBottleneckView(gc: GameClient, now: number): void {
  const sc = gc.scene;
  const eco = ui.layer === "economy";
  const on = ui.bottleneckView || eco;
  if (sc?.entities) {
    sc.entities.bottlenecks = ui.bottleneckView;
    sc.entities.economy = eco;
  }
  if (!on && ui.bottleTip) ui.bottleTip = null;
  if (!on || !sc || now - gc.bottleTipAt < 150) return;
  gc.bottleTipAt = now;
  const f = gc.frame;
  const data = gc.data;
  if (!f || !data) return;
  const owner = ui.spectator ? -1 : ui.me;
  const counts = new Int32Array(GS_COUNT);
  countStates(f.buf, f.buildingOff, f.nBuildings, BUILDING_WORDS, data, owner, sc.viewRect(), counts);
  if (counts.some((n, k) => n !== ui.bottleCounts[k])) ui.bottleCounts = [...counts];
  // machine sous la souris (la plus haute, comme pour la sélection)
  let tip: typeof ui.bottleTip = null;
  const g = gc.mouse.inside && !gc.mouse.down && !ui.mode ? gc.groundAt(gc.mouse.x, gc.mouse.y) : null;
  if (g) {
    const tx = Math.floor(g.x);
    const tz = Math.floor(g.z);
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
      if (owner >= 0 && ((f.buf[o + 1] >> 8) & 0xff) !== owner) continue;
      const def = data.buildings[f.buf[o + 1] & 0xff];
      if (!def) continue;
      const dir = (f.buf[o + 1] >> 16) & 3;
      const x = f.buf[o + 2] & 0xffff;
      const z = (f.buf[o + 2] >>> 16) & 0xffff;
      if (tx < x || tz < z || tx >= x + (dir & 1 ? def.h : def.w) || tz >= z + (dir & 1 ? def.w : def.h)) continue;
      if (eco && !ui.bottleneckView) {
        const p = plateOf(f.buf, o, def, true);
        if (p < 0) continue;
        tip = { x: gc.mouse.x, y: gc.mouse.y, name: def.name, cause: economyCause(f.buf, o, def, data), color: p < GS_COUNT ? GS_CSS[p] : ROLE_CSS[p - GS_COUNT] };
        break;
      }
      const state = machineState(f.buf, o, def);
      if (state < 0) continue;
      tip = { x: gc.mouse.x, y: gc.mouse.y, name: def.name, cause: machineCause(f.buf, o, def, data), color: GS_CSS[state] };
      break;
    }
  }
  const old = ui.bottleTip;
  if (tip?.cause !== old?.cause || tip?.name !== old?.name || tip?.x !== old?.x || tip?.y !== old?.y) ui.bottleTip = tip;
}

export function groundAt(c: GameClient, x: number, y: number): THREE.Vector3 | null {
  const [nx, ny] = ndc(c, x, y);
  return c.scene?.pickGround(nx, ny) ?? null;
}

export function localXY(c: GameClient, e: PointerEvent | WheelEvent): [number, number] {
  const r = c.canvasEl!.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

export function saveBookmark(c: GameClient, i: number): void {
  const sc = c.scene;
  if (!sc) return;
  c.bookmarks[i] = { x: sc.target.x, z: sc.target.z, distance: sc.distance };
  pushMessage(`Marque-page ${i + 1} enregistré (${keyOf(`camGo${i + 1}`) || "touche libre"} pour y revenir)`, "good");
}
export function recallBookmark(c: GameClient, i: number): void {
  const b = c.bookmarks[i];
  const sc = c.scene;
  if (!sc) return;
  if (!b) {
    const k = keyOf(`camSave${i + 1}`);
    pushMessage(`Marque-page ${i + 1} vide${k ? ` (${k} pour l'enregistrer)` : ""}`);
    return;
  }
  sc.target.x = b.x;
  sc.target.z = b.z;
  sc.distance = b.distance;
  sc.clampCamera();
}

export function centerOnCommander(c: GameClient): void {
  const f = c.frame;
  const me = f?.players[ui.me];
  if (!f || !me || !c.scene) return;
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += UNIT_WORDS) {
    if (f.buf[o] >>> 0 === me.commander) {
      c.scene.target.x = f.buf[o + 2] / TILE;
      c.scene.target.z = f.buf[o + 3] / TILE;
      return;
    }
  }
}

/** Journal : la caméra va au lieu d'une ligne (cases), qu'un repère signale un instant. */
export function lookAt(c: GameClient, x: number, z: number): void {
  const sc = c.scene;
  if (!sc || !Number.isFinite(x) || !Number.isFinite(z)) return;
  sc.target.x = x;
  sc.target.z = z;
  sc.clampCamera();
  sc.addMarker(x, z, 0xffb547);
}

/** La caméra se centre sur les unités sélectionnées telles qu'on les voit : les appareils en altitude, pas leur place au sol. */
export function centerOnSelection(c: GameClient): void {
  const pts = c.selectedUnits();
  const sc = c.scene;
  if (!pts.length || !sc) return;
  const drawn = new Map(sc.entities?.screen.map((u) => [u.id, u.y]));
  let x = 0, z = 0, h = 0;
  for (const u of pts) {
    const ux = u.x / TILE, uz = u.y / TILE;
    x += ux / pts.length;
    z += uz / pts.length;
    if (c.map) h += Math.max(0, (drawn.get(u.id) ?? 0) - groundHeight(c.map, ux, uz)) / pts.length;
  }
  const at = groundAim(x, z, h, sc.yaw, viewPitch(sc.tilt, sc.distance));
  sc.target.x = at.x;
  sc.target.z = at.z;
}
