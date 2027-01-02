// Visualiseur en ligne (/visualiseur) : un modèle 3D d'unité ou de bâtiment à la fois, choisi dans une liste rangée par
// race, avec ses caractéristiques tirées des tables de la simulation (dataJson). Page à part, sans lien depuis le jeu.
// L'adresse garde le choix (#units/clé, #buildings/clé). Construction des modèles : comme tools/viewer/main.ts. Une grande unité a le
// cadre « Composants » du jeu : ce qu'on y choisit s'entoure sur le modèle, ce qu'on y détruit brûle et se tait au stand de tir.
import { mount } from "svelte";
import * as THREE from "three/webgpu";
import { Sim, BClass, RECEIVER_CLASSES, NATURE_COLOR, type GameData, type BuildingDef, type UnitDef, type WeaponDef } from "@supreme/shared";
import { buildingSize, buildModel, fallbackModel, condShown, PLAYER_COLORS, PLAYER_COLOR_NAMES, strikeTime, unitSize, withHatches, withVariant, type BuiltModel } from "../models/generator.ts";
import { isVeil, teamInstancedMesh, setTeamColor, TEX_PER_TILE_UNIT, TEX_PER_TILE_BUILDING } from "../render/materials.ts";
import { sendInstances } from "../render/entities/common.ts";
import { loadModelTextures } from "../render/textures.ts";
import { loadScultaModels } from "../models/scultaLoad.ts";
import { UNIT_MODELS } from "../../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../../assets/models/buildings.ts";
import { unitStats, weaponName, targetsOf, fmtStat, fmtSecs, fmtTiles, fmtRange, fmtShot, TICKS_PER_SEC, type WeaponStats } from "../game/unitStats.ts";
import { AIM_NONE } from "../game/composants.ts";
import { partPivot } from "../game/composantsPlace.ts";
import { UNIT_DESCS } from "../game/unitDescs.ts";
import { BUILDING_DESCS } from "../game/buildingDescs.ts";
import { sprite } from "../ui/sprites.ts";
import { entryOrder, type Entry } from "./entries.ts";
import { animState, animsFor, bodyDrop, bodySurge, pivotMatrix, pivotRoles, strideOf, type AnimKey, type PivotRole } from "./animate.ts";
import { cadre } from "./cadre.svelte.ts";
import Composants from "./Composants.svelte";
import { shownParts, type ShownParts } from "./composants.ts";
import { codeAt, partAtRest, shownUnit, slabPoint, type ShownUnit } from "./grandeUnite.ts";
import { gunsOf, Stand, type StandGun } from "./stand.ts";
import { DALLE_Y, extPlace, slotKey } from "../../../../assets/models/legataires.ts";
import { TILE } from "./shots.ts";
import { startsOrbit } from "./orbit.ts";
import { footfalls, stepWeight } from "../render/gait.ts";
import { sfx } from "../audio/sound.ts";

type Set = "units" | "buildings";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const sim = await Sim.load(await (await fetch(new URL("/sim.wasm", location.href).href)).arrayBuffer());
const data = JSON.parse(sim.dataJson()) as GameData;

const view = $<HTMLDivElement>("view");
// ?webgl : WebGL 2 forcé (comme le jeu ; navigateurs sans WebGPU fiable)
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: new URLSearchParams(location.search).has("webgl") });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
view.appendChild(renderer.domElement);
await renderer.init();
await loadModelTextures();
await loadScultaModels();
$("loading").remove();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x26303a);
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3428, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-3, 6, 4);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 5000);
// le modèle tourne sur un plateau ; la grille marque les cases du jeu
const turntable = new THREE.Group();
scene.add(turntable);
let grid: THREE.GridHelper | null = null;
// au loin : une ligne toutes les 10 cases, jusqu'au bout des plus grandes portées
const farGrid = new THREE.GridHelper(600, 60, 0x3a4756, 0x2e3946);
farGrid.position.y = 0.001;
scene.add(farGrid);
// stand de tir : le modèle tire sur une cible posée devant lui, avec les projectiles du jeu
const stand = new Stand(data);
scene.add(stand.group);

// --- état ---
let set: Set = "units";
let entries: Entry[] = [];
let current: Entry | null = null;
let colorIdx = 0;
let dep = 0;
let variant = 0;
/** composants de la grande unité montrée (null : elle n'en a pas) : ce qu'on y détruit le reste tant qu'on ne change pas d'unité */
let parts: ShownParts | null = null;
/** désignations (game/composants.ts) de ce qui est choisi, et de ce que montre la souris dans la liste ou sur le modèle */
let chosen = AIM_NONE;
let over = AIM_NONE;

// --- caméra en orbite (glisser, molette, pincer) ---
let yaw = -0.6;
let pitch = Math.atan2(0.82, 0.62);
let dist = 6;
let fitDist = 6;
let aimY = 0;
/** point visé par la caméra, le long de l'axe du tir (cases) : 0 sur le modèle, au milieu du tir au stand */
let aimZ = 0;
const pointers = new Map<number, { x: number; y: number }>();
let pinch = 0;
/** où est la souris au-dessus du modèle (pixels de la vue ; null : ailleurs), et où a commencé un appui qui n'a pas encore glissé */
let mouse: { x: number; y: number } | null = null;
let press: { x: number; y: number } | null = null;
/** la souris a bougé depuis l'image précédente ; elle est venue d'elle-même sur un composant, et la rotation automatique l'attend */
let moved = false;
let held = false;
/** glissement (pixels) à partir duquel un appui fait tourner la vue au lieu de choisir un composant */
const DRAG_PX = 5;
const inView = (e: PointerEvent) => {
  const r = view.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};
view.addEventListener("pointerdown", (e) => {
  // (pas sur les réglages posés sur la vue : le clic doit leur arriver)
  if (!startsOrbit(e.target)) return;
  view.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  press = pointers.size === 1 && !e.button ? { x: e.clientX, y: e.clientY } : null;
  view.style.cursor = "grabbing";
  if (e.pointerType !== "mouse") leaveModel();
});
view.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) {
    // (un doigt ne survole pas)
    if (e.pointerType === "mouse" && startsOrbit(e.target)) {
      mouse = inView(e);
      moved = true;
    } else leaveModel();
    return;
  }
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_PX) {
    press = null;
    leaveModel();
  }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    p.x = e.clientX;
    p.y = e.clientY;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) dist = clampDist(dist * (pinch / d));
    pinch = d;
    return;
  }
  yaw -= (e.clientX - p.x) * 0.008;
  pitch = Math.min(1.45, Math.max(0.05, pitch + (e.clientY - p.y) * 0.006));
  p.x = e.clientX;
  p.y = e.clientY;
});
const release = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  pinch = 0;
  view.style.cursor = "grab";
};
view.addEventListener("pointerup", (e) => {
  release(e);
  if (press) clickModel(inView(e));
  press = null;
});
view.addEventListener("pointercancel", (e) => {
  release(e);
  press = null;
});
view.addEventListener("pointerleave", (e) => {
  if (e.pointerType === "mouse") leaveModel();
});
view.addEventListener("wheel", (e) => {
  e.preventDefault();
  dist = clampDist(dist * Math.exp(e.deltaY * 0.001));
}, { passive: false });
// (on peut reculer loin : jusqu'à voir un tir à grande portée en entier)
const clampDist = (d: number) => Math.min(Math.max(fitDist * 40, 400), Math.max(fitDist * 0.25, d));

function resize(): void {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);
resize();

// --- construction du modèle ---
function sizeOf(e: Entry): { size: number; game: number } {
  if (e.set === "units") {
    const size = unitSize(data.units[e.index]);
    return { size, game: size };
  }
  const b = data.buildings[e.index];
  return { size: Math.max(b.w, b.h) * Math.max(1, b.reach ?? 1), game: buildingSize(b.w) };
}

function showModel(e: Entry): void {
  turntable.clear();
  const key = e.key;
  const desc = e.set === "units" ? UNIT_MODELS[key] : BUILDING_MODELS[key];
  const { size: target, game } = sizeOf(e);
  const bare = buildModel(desc ?? fallbackModel(), game);
  const b = e.set === "buildings" ? data.buildings[e.index] : null;
  const built = b && RECEIVER_CLASSES.has(b.cls) && b.w === b.h && b.w > 1 ? withHatches(bare, b.w) : bare;
  const box = new THREE.Vector3();
  built.box.getSize(box);
  const s = target / Math.max(box.x, box.z, 0.01);
  const fauna = key.startsWith("beast_") || key === "nest";
  const color = new THREE.Color(fauna ? NATURE_COLOR : PLAYER_COLORS[colorIdx]);
  const texScale = s * (e.set === "units" || b?.race === 2 ? TEX_PER_TILE_UNIT : TEX_PER_TILE_BUILDING);
  const body = teamInstancedMesh(built.body, 1, texScale);
  body.mesh.count = 1;
  setTeamColor(body, 0, color);
  turntable.add(body.mesh);
  const roles = pivotRoles(built);
  // Cité au stand de tir : deux de ses dalles bâties, une tourelle et une batterie, qui tirent depuis leur dalle
  const standCite = isCite(key) && fireOn.checked;
  const shownWith = (has: (k: string) => boolean) => withVariant(has, Math.min(built.variants - 1, variant));
  const shown = shownWith((k) => standCite && CITE_STAND_KEYS.includes(k));
  const kept = parts?.slabs ?? [];
  if (parts) parts.slabs = standCite ? CITE_STAND.map(([n, kind]) => kept.find((s) => s.slot === n - 1) ?? { slot: n - 1, kind, gone: false }) : [];
  const pieces: Piece[] = [];
  built.pivots.forEach((p, i) => {
    const role = roles[i];
    if (!condShown(role.cond, shown)) return;
    const pm = teamInstancedMesh(p.geometry, 1, texScale, null, false, isVeil(p.name));
    pm.mesh.count = 1;
    setTeamColor(pm, 0, color);
    turntable.add(pm.mesh);
    const slab = standCite ? CITE_STAND.find(([n, kind]) => !condShown(role.cond, shownWith((k) => CITE_STAND_KEYS.includes(k) && k !== slotKey(n, kind)))) : undefined;
    pieces.push({ mesh: pm.mesh, role, part: partPivot(key, p.name), slab: slab ? slab[0] - 1 : -1 });
  });
  const shownRoles = pieces.map((pc) => pc.role);
  const u = e.set === "units" ? data.units[e.index] : null;
  model = {
    built,
    s,
    body: body.mesh,
    pieces,
    roles: shownRoles,
    building: !!b,
    turretAt: roles.find((r) => r.name === "tourelle")?.origin ?? new THREE.Vector3(),
    speed: u ? u.speed / 10 : 0,
    weight: u ? stepWeight(game) : 0,
    metal: !!u && u.race !== 1 && !key.startsWith("beast_"),
    fall: null,
    stride: strideOf(shownRoles, built, s),
    strikeT: strikeTime(u?.tier ?? 0),
    unit: parts && shownUnit(parts, key, built, s),
  };
  stand.show(model.unit);
  const hasDep = shownRoles.some((r) => r.dep || r.mode === 1 || r.mode === 2 || r.mode === 3);
  // animations que ce modèle sait jouer : la précédente si elle existe encore, sinon le repos
  const anims = animsFor(shownRoles, b ? { turret: b.cls === BClass.Turret || b.cls === BClass.TacDefense || b.cls === BClass.TacLauncher } : null);
  const aSel = $<HTMLSelectElement>("anim");
  aSel.innerHTML = anims.map((a) => `<option value="${a.key}">${a.label}</option>`).join("");
  if (!anims.some((a) => a.key === animKey)) animKey = "rest";
  aSel.value = animKey;
  poseModel();
  // cadrage : la caméra recule selon la taille du modèle
  const scaled = box.clone().multiplyScalar(s);
  const radius = Math.max(0.5, Math.hypot(scaled.x, scaled.y, scaled.z) / 2);
  fitDist = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.15;
  dist = fitDist;
  aimY = scaled.y * 0.35;
  if (grid) scene.remove(grid);
  const cells = Math.max(4, Math.ceil(Math.max(scaled.x, scaled.z) * 1.6) | 1);
  grid = new THREE.GridHelper(cells, cells, 0x4a5a6c, 0x334050);
  grid.position.y = 0.002;
  scene.add(grid);
  $("depRow").hidden = !hasDep;
  const vSel = $<HTMLSelectElement>("variant");
  $("varRow").hidden = built.variants <= 1;
  if (vSel.options.length !== built.variants) vSel.innerHTML = Array.from({ length: built.variants }, (_, i) => `<option value="${i}">${i + 1}</option>`).join("");
  vSel.value = String(Math.min(variant, built.variants - 1));
  stats.dataset.tris = String(built.triangles);
  shooter = u ? data.units.indexOf(u) : -1;
  // (arme donnée par une recherche : l'onde du disrupteur du bouclier mobile des Anciens)
  setGuns(u ? (u.techGun ? [...u.weapons, u.techGun[1]] : u.weapons) : b && b.weapon >= 0 ? [b.weapon] : [], u?.droneBay, u && isCite(u.key) ? citeSlabGuns(s) : []);
  syncParts();
}

/**
 * Cité au stand de tir : la tourelle de défense de la dalle 1 et la batterie antiaérienne de la dalle 6, les deux
 * grandes dalles du premier rang tournées vers l'avant (vers la cible), [stade, bâtiment] ; chacune est une arme à part
 * qui tire depuis sa dalle (sim/src/legataires/batiments.rs).
 */
const CITE_STAND: [number, number][] = [
  [1, 2],
  [6, 6],
];
/** Pièces montrées : les six premières dalles, et ces deux bâtiments. */
const CITE_STAND_KEYS = ["cite_ext6", ...CITE_STAND.map(([n, k]) => slotKey(n, k))];
const isCite = (key: string) => key === "cite" || key === "cite_vol";
/** Nom de chaque bâtiment de dalle armé (sim legataires/batiments.rs : DEFENSE, FLAK). */
const SLAB_GUN_NAMES: Record<number, string> = { 2: "Tourelle de défense", 6: "Batterie antiaérienne", 10: "Canon à longue portée" };
/** Hauteur de la bouche d'une tourelle de dalle au-dessus du dessus de la dalle (unités du modèle, comme la passe des
 * projectiles du jeu). */
const SLAB_GUN_H = 0.4;
/** Armes des tourelles de dalle de la Cité au stand (modèle à l'échelle `s`, cases par unité du modèle). */
function citeSlabGuns(s: number): StandGun[] {
  const slab = data.citeGuns?.slab ?? [];
  return CITE_STAND.flatMap(([n, kind]) => {
    const at = extPlace(n);
    const a = (at.angle * Math.PI) / 180;
    const pos: [number, number, number] = [at.dist * Math.sin(a) * s, at.dist * Math.cos(a) * s, Math.round((DALLE_Y + SLAB_GUN_H) * s * 256)];
    return (slab[kind - 1] ?? []).flatMap((wi): StandGun[] => (data.weapons[wi] ? [{ wi, w: data.weapons[wi], at: pos, slab: n - 1 }] : []));
  });
}
/** Bâtiment de dalle dont l'arme `wi` est une arme (0 : aucun). */
function slabGunKind(wi: number): number {
  const slab = data.citeGuns?.slab ?? [];
  return slab.findIndex((g) => g.includes(wi)) + 1;
}

// --- stand de tir ---
const fireOn = $<HTMLInputElement>("fire");
const gunSel = $<HTMLSelectElement>("gun");
const rangeIn = $<HTMLInputElement>("range");
const rangeOut = $<HTMLElement>("rangeOut");
const soundOn = $<HTMLInputElement>("sound");
let guns: number[] = [];
/** tourelles des dalles de la Cité montrée : armes tirées depuis leur dalle */
let slabGuns: StandGun[] = [];
/** drones des Anciens (soute du modèle montré) : l'arme du drone réglée comme legataires/munitions.rs les tire ; null : aucun */
let drone: { wi: number; w: WeaponDef; carried: number; hp: number } | null = null;
/** secondes depuis le dernier tir (recul et coups des pièces) */
let shotAge = 9;
function gunName(wi: number): string {
  const w = data.weapons[wi];
  const fam = w.fam !== undefined && w.fam >= 0 ? data.families?.fam[w.fam] : "";
  return `${weaponName(wi) || fam || "Arme"} · ${fmtTiles(w.range)}`;
}
/** type de l'unité montrée (-1 : bâtiment) : le stand fait partir ses tirs des bouches de ses armes */
let shooter = -1;
function setGuns(list: number[], bay?: [number, number, number, number, number] | null, slab: StandGun[] = []): void {
  guns = list;
  slabGuns = slab;
  const slabWi = slab.map((g) => (typeof g === "number" ? g : g.wi));
  // les drones ne sont pas dans la liste des armes de l'unité : la simulation les tire à part, à sa portée, par salve
  // et à sa cadence (UnitDef.droneBay)
  const dwi = data.weapons.findIndex((w) => w.drone);
  drone = bay && dwi >= 0 ? { wi: dwi, w: { ...data.weapons[dwi], salvo: bay[1], range: bay[2], cooldown: bay[3] }, carried: bay[0], hp: bay[4] } : null;
  const all = [...list, ...slabWi, ...(drone ? [drone.wi] : [])];
  $("fireRow").hidden = !all.length;
  const distinct = [...new Set(all)];
  const slabName = (wi: number) => (!list.includes(wi) && slabWi.includes(wi) ? SLAB_GUN_NAMES[slabGunKind(wi)] : undefined);
  const label = (wi: number) =>
    drone && wi === drone.wi
      ? `Drones guidés · ${fmtTiles(drone.w.range)}`
      : data.weapons[wi]?.onde
        ? `Disrupteur (onde) · ${fmtTiles(data.weapons[wi].aoe / TILE)}`
        : slabName(wi)
          ? `${slabName(wi)} · ${fmtTiles(data.weapons[wi].range)}`
          : gunName(wi);
  gunSel.innerHTML = (distinct.length > 1 ? `<option value="-1">Toutes les armes</option>` : "") + distinct.map((wi) => `<option value="${wi}">${esc(label(wi))}</option>`).join("");
  gunSel.hidden = !all.length;
  aimGuns(true);
  if (!all.length) setFire(false);
}
/** Armes du choix courant ; `reset` : distance remise aux trois quarts de la portée. */
function aimGuns(reset: boolean): void {
  const wi = Number(gunSel.value);
  const ofSlab = (g: StandGun) => (typeof g === "number" ? g : g.wi) === wi;
  const pick: StandGun[] = drone && wi === drone.wi ? [drone] : wi >= 0 ? [...gunsOf(data, guns, wi), ...slabGuns.filter(ofSlab)] : [...guns, ...slabGuns, ...(drone ? [drone] : [])];
  stand.setWeapons(pick, shooter);
  const { min, max } = stand.reach();
  rangeIn.min = String(min);
  rangeIn.max = String(Math.max(min, max));
  if (reset || Number(rangeIn.value) > max || Number(rangeIn.value) < min) rangeIn.value = String(Math.max(min, Math.round(max * 0.75)));
  setRange(Number(rangeIn.value));
}
function setRange(d: number): void {
  placeTarget(d);
  frameShot();
}
/** Cible à `d` cases, et ce que les armes en service en atteignent. */
function placeTarget(d: number): void {
  stand.setDist(d);
  rangeOut.textContent = `${d} cases${stand.disarmed() ? " (armes hors service)" : stand.firing() ? "" : " (hors de portée)"}`;
}
/** Cadrage du tir : le modèle et la cible dans le champ. */
function frameShot(): void {
  if (!stand.on) {
    aimZ = 0;
    return;
  }
  aimZ = stand.dist / 2;
  const half = stand.dist / 2 + Math.max(1, fitDist * 0.3);
  dist = clampDist(Math.max(fitDist, (half / Math.sin((camera.fov * Math.PI) / 360)) * 1.1));
}
function setFire(on: boolean): void {
  // (pas la case : un clic l'a déjà changée)
  const was = stand.on;
  fireOn.checked = on;
  // (Cité : ses tourelles de dalle se montrent au stand)
  if (was !== on && current && isCite(current.key)) showModel(current);
  stand.setOn(on);
  $("rangeRow").hidden = !on;
  if (on) {
    spin.checked = false;
    yaw = -Math.PI / 2 + 0.35;
    pitch = 0.5;
  }
  frameShot();
  if (!on && current) dist = fitDist;
}
fireOn.onchange = () => setFire(fireOn.checked);
gunSel.onchange = () => aimGuns(true);
rangeIn.oninput = () => setRange(Number(rangeIn.value));
stand.onFire = (w) => {
  shotAge = 0;
  if (soundOn.checked) sfx.fire(w, 0.8, 0);
};
stand.onHit = (r, kind, power) => {
  if (soundOn.checked) sfx.explosion(r, kind, Math.max(0.15, 0.7 - stand.dist / 120), 0, power);
};

// --- composants des grandes unités : le cadre du jeu (Composants.svelte), leurs feux et leurs anneaux (grandeUnite.ts) ---
const tip = $("tip");
const tmpV = new THREE.Vector3();
stand.silent = (g) => parts?.silent(g) ?? false;
mount(Composants, { target: $("parts"), props: { pick: choose, hover: point, set: breakParts } });
/** Montre ce que désigne `code` : entouré sur le modèle, éclairé dans la liste. */
function point(code: number): void {
  if (code === over) return;
  over = cadre.lit = code;
  if (model?.unit) model.unit.aims = [chosen, over];
}
/** Choisit ce que désigne `code`, ou plus rien s'il l'était déjà. */
function choose(code: number): void {
  chosen = code === chosen ? AIM_NONE : code;
  syncParts();
}
/** Détruit (`lost`) ou remet en service ce que désigne `code`. */
function breakParts(code: number, lost: boolean): void {
  const unit = model?.unit;
  if (!unit) return;
  const { ranks, slabs } = unit.parts.set(code, lost);
  if (lost) {
    for (const k of ranks) stand.burst(partAtRest(unit, k, tmpV), 0.3 + (0.4 * unit.parts.t.shapes[k].grip) / TILE);
    for (const s of slabs) stand.burst(slabPoint(unit, s.slot, tmpV), 1);
    if (soundOn.checked) sfx.explosion(1, 0, 0.7);
  }
  syncParts();
}
/** Après un choix, une perte ou un changement de modèle : le cadre, les anneaux, les pièces du modèle, les armes du stand. */
function syncParts(): void {
  if (!parts?.has(chosen)) chosen = AIM_NONE;
  cadre.v = parts?.view(chosen) ?? null;
  cadre.aim = chosen;
  cadre.text = parts?.text(chosen) ?? "";
  cadre.stands = parts?.stands(chosen) ?? false;
  cadre.broken = parts?.broken ?? false;
  $("hintParts").hidden = !parts;
  if (model?.unit) model.unit.aims = [chosen, over];
  poseModel();
  placeTarget(stand.dist);
}
/** Nom de ce que désigne `code`, à côté du point (x, y) de la vue, du côté où il y a la place ; rien s'il ne désigne pas une seule chose. */
function showTip(code: number, { x, y }: { x: number; y: number }): void {
  const text = parts?.label(code) ?? "";
  tip.hidden = !text;
  if (tip.textContent !== text) tip.textContent = text;
  const side = (flip: boolean) => (flip ? "calc(-100% - 12px)" : "16px");
  tip.style.transform = `translate(${x}px, ${y}px) translate(${side(x > view.clientWidth / 2)}, ${side(y > view.clientHeight - 70)})`;
}
/** Composant du modèle que montre le point `at` de la vue. */
function partUnder(at: { x: number; y: number }): number {
  return model?.unit ? codeAt(model.unit, camera, at.x, at.y, view.clientWidth, view.clientHeight) : AIM_NONE;
}
/** Clic sur le modèle : choisit le composant qui est là ; ailleurs, plus rien n'est choisi. */
function clickModel(at: { x: number; y: number }): void {
  const code = partUnder(at);
  choose(code);
  showTip(chosen, at);
}
/** La souris n'est plus sur le modèle. */
function leaveModel(): void {
  mouse = null;
  held = false;
  tip.hidden = true;
  point(AIM_NONE);
  if (!pointers.size) view.style.cursor = "grab";
}
/** À chaque image (le modèle tourne sous une souris immobile) : le composant qu'elle montre. */
function hoverModel(): void {
  if (!mouse || !model?.unit) return;
  const code = partUnder(mouse);
  point(code);
  showTip(code, mouse);
  // (un composant que la rotation amène sous une souris immobile ne l'arrête pas)
  if (moved || code === AIM_NONE) held = code !== AIM_NONE;
  moved = false;
  if (!pointers.size) view.style.cursor = code === AIM_NONE ? "grab" : "pointer";
}

// --- animation ---
/** Pièce du modèle ; `part` : composants qui la font disparaître s'ils sont tous détruits (partPivot ; 0 : aucun) ; `slab` : dalle (de 0) du
 * bâtiment dont elle fait partie (-1 : aucun). */
interface Piece { mesh: THREE.InstancedMesh; role: PivotRole; part: number; slab: number }
let model: { built: BuiltModel; s: number; body: THREE.InstancedMesh; pieces: Piece[]; roles: PivotRole[]; building: boolean; turretAt: THREE.Vector3; speed: number; stride: number; strikeT: number; /** force du pas (gait.ts, stepWeight), machine ; poses de pied comptées */ weight: number; metal: boolean; fall: number | null; /** grande unité, avec ses composants */ unit: ShownUnit | null } | null = null;
let animKey: AnimKey = "rest";
let playing = true;
let animT = 0;
const tmpRoot = new THREE.Matrix4();
const tmpPiv = new THREE.Matrix4();
const tmpM = new THREE.Matrix4();
/** échelle d'une pièce qui a disparu, comme en jeu (render/entities/units.ts) */
const GONE = new THREE.Vector3(0.001, 0.001, 0.001);
const isGone = (pc: Piece): boolean => !!parts && ((pc.part !== 0 && (parts.down & pc.part) === pc.part) || (pc.slab >= 0 && parts.slabs.some((s) => s.slot === pc.slab && s.gone)));
/** Pose le modèle à l'instant `animT` de l'animation choisie (les pièces « rotor »… tournent toujours). */
function poseModel(): void {
  if (!model) return;
  const st = animState(animKey, animT, { dep0: dep, speed: model.speed, stride: model.stride, strikeT: model.strikeT });
  // au stand : recul et coups au rythme des tirs, tourelle vers la cible (devant)
  if (stand.on && animKey !== "move" && animKey !== "deploy") {
    st.hitAge = shotAge;
    st.torso = 0;
  }
  // marche : le corps descend un peu au bout du pas, pour que le pied en appui touche le sol
  // pattes écartées : le corps avance par poussées
  tmpRoot.makeScale(model.s, model.s, model.s).multiply(tmpM.makeTranslation(0, -bodyDrop(model.roles, model.built, st), bodySurge(model.roles, st, model.stride, model.s, model.speed)));
  // grande unité qui marche : grondement à chaque pose de pied (case « Son »), comme en jeu
  const fall = animKey === "move" ? footfalls(st.phase) : null;
  if (fall !== null && fall !== model.fall && model.fall !== null && model.weight > 0 && soundOn.checked) sfx.step(model.weight, model.metal, 0.8);
  model.fall = fall;
  model.body.setMatrixAt(0, tmpRoot);
  sendInstances(model.body);
  for (const pc of model.pieces) {
    pivotMatrix(pc.role, st, model.s, model.turretAt, model.building, tmpPiv);
    tmpM.copy(tmpRoot).multiply(tmpPiv);
    if (isGone(pc)) tmpM.scale(GONE);
    pc.mesh.setMatrixAt(0, tmpM);
    sendInstances(pc.mesh);
  }
  if (model.unit) {
    model.unit.at.copy(tmpRoot);
    model.unit.torso = st.torso;
  }
  if (animKey === "deploy") $<HTMLInputElement>("dep").value = String(st.dep);
}
const playBtn = $<HTMLButtonElement>("play");
function setPlaying(on: boolean): void {
  playing = on;
  playBtn.textContent = on ? "⏸ Pause" : "▶ Jouer";
}
$<HTMLSelectElement>("anim").onchange = (ev) => {
  animKey = (ev.target as HTMLSelectElement).value as AnimKey;
  animT = 0;
  setPlaying(true);
};
playBtn.onclick = () => setPlaying(!playing);
setPlaying(true);

// --- caractéristiques ---
const stats = $<HTMLElement>("stats");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const row = (k: string, v: string) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`;
function costHtml(cost: [number, number][]): string {
  if (!cost.length) return `<span class="sub">gratuit</span>`;
  return `<div class="cost">${cost
    .map(([it, n]) => {
      const item = data.items[it];
      const img = sprite("items", item?.key);
      return `<span title="${esc(item?.name ?? "")}">${img ? `<img src="${img}" alt="" />` : ""}<b class="num">${n}</b> ${esc(item?.name ?? "?")}</span>`;
    })
    .join("")}</div>`;
}
function weaponHtml(w: WeaponStats): string {
  const parts = [
    `<b>${w.count > 1 ? `${w.count} × ` : ""}${esc(w.name || w.fam || "Arme")}</b> · ${esc(w.targets)}`,
    w.spin
      ? `${fmtShot(w)} dégâts toutes les ${fmtSecs(w.spin.from)}, puis toutes les ${fmtSecs(w.every)} après ${fmtSecs(w.spin.secs)} de tir · <b>${fmtStat(w.dps)}</b> dégâts/s lancée`
      : `${fmtShot(w)} dégâts toutes les ${fmtSecs(w.every)} · <b>${fmtStat(w.dps)}</b> dégâts/s`,
    `portée ${fmtRange(w.range, w.minRange)}${w.aoe ? ` · zone ${fmtTiles(w.aoe)}` : ""}`,
  ];
  return `<div class="weapon num">${parts.join("<br />")}</div>`;
}
function buildingWeapon(b: BuildingDef): WeaponStats | null {
  return b.weapon >= 0 ? weaponStatsOf(b.weapon, 1) : null;
}
/** Statistiques de `count` armes `wi` de la table. */
function weaponStatsOf(wi: number, count: number): WeaponStats | null {
  const w = data.weapons[wi];
  if (!w) return null;
  const every = Math.max(1, w.cooldown) / TICKS_PER_SEC;
  const perShot = w.dmg * Math.max(1, w.salvo) * Math.max(1, w.sustain);
  return { fam: (w.fam !== undefined && w.fam >= 0 ? data.families?.fam[w.fam] : "") ?? "", count, perShot, salvo: Math.max(1, w.salvo), every, dps: (count * perShot) / every, range: w.range, minRange: w.minRange ?? 0, aoe: w.aoe / 256, targets: targetsOf(w.mask) };
}
/** Cité des Anciens : armes de ses tourelles de dalle, chacune tirée depuis sa dalle, et les améliorations d'armes. */
function citeGunsHtml(): string {
  const cg = data.citeGuns!;
  let html = `<h3>Tourelles des dalles</h3><p class="desc">Chaque tourelle de défense, batterie antiaérienne et canon à longue portée bâti sur une dalle est une arme à part : il choisit sa cible et tire depuis sa dalle. Détruit, il ne tire plus. Améliorations d'armes de la Cité (centre et dalles) : dégâts +${cg.dmgPct - 100} %, recharge en ${cg.cdPct} % du temps, portée plus longue (pas pour le canon à longue portée).</p>`;
  for (const [kind, name] of Object.entries(SLAB_GUN_NAMES)) {
    const ws = cg.slab[Number(kind) - 1] ?? [];
    const st = ws.length ? weaponStatsOf(ws[0], ws.length) : null;
    if (st) html += `<div class="sub">${esc(name)}</div>${weaponHtml(st)}`;
  }
  return html;
}
const techName = (t: number) => (t > 0 && data.techs[t] ? data.techs[t].name : "");
const raceName = (r: number) => data.races[r]?.name ?? "";
function factoryName(u: UnitDef): string {
  const f = data.buildings.find((b) => b.factory === u.factory && b.factory > 0 && (b.race ?? 0) === (u.race ?? 0));
  return f?.name ?? "";
}

function showStats(e: Entry): void {
  const icon = sprite(e.set, e.key);
  // (le cadre des composants est entre le titre et le reste)
  let top = "";
  let html = "";
  if (e.set === "units") {
    const u = data.units[e.index];
    const st = unitStats(data, e.index);
    const tags = [raceName(u.race), u.tier ? `palier ${u.tier}` : "", u.commander ? "commandant" : "", u.strides ? "enjambe les petites unités" : "", st.cat].filter(Boolean).join(" · ");
    top = `<div class="title">${icon ? `<img src="${icon}" alt="" />` : ""}<div><h2>${esc(u.name)}</h2><div class="sub">${esc(tags)}</div></div></div>`;
    if (UNIT_DESCS[u.key]) top += `<p class="desc">${esc(UNIT_DESCS[u.key])}</p>`;
    html += `<h3>Caractéristiques</h3><table>`;
    html += row("Points de vie", fmtStat(st.hp));
    html += row("Vitesse", st.speed ? `${fmtStat(st.speed)} cases/s` : "immobile");
    html += row("Vision", fmtTiles(st.vision));
    if (st.radar) html += row("Radar", fmtTiles(st.radar));
    if (st.shieldR) html += row("Bouclier", `rayon ${fmtTiles(st.shieldR)}`);
    if (st.weapons.length) html += row("Dégâts par seconde", fmtStat(st.dps));
    if (st.range) html += row("Portée", fmtRange(st.range, st.minRange));
    if (u.buildPower) html += row("Puissance de construction", fmtStat(u.buildPower));
    if (u.hold) html += row("Cale", `${u.hold} objets`);
    const bay = u.droneBay;
    const dw = data.weapons.find((w) => w.drone);
    if (bay && dw) html += row("Drones guidés", `${u.commander ? `stock de ${bay[0]} au départ` : `${bay[0]} à bord`}, ${bay[1] === 1 ? "un" : bay[1]} toutes les ${fmtSecs(bay[3] / TICKS_PER_SEC)}, ${fmtTiles(bay[2])} ; chacun ${fmtStat(bay[4])} PV, ${fmtStat(dw.dmg)} dégâts par contact, perd ce qu'il inflige et repart`);
    html += `</table>`;
    if (st.weapons.length) html += `<h3>Armes</h3>${st.weapons.map(weaponHtml).join("")}`;
    if (isCite(u.key) && data.citeGuns) html += citeGunsHtml();
    if (st.good.length || st.bad.length) {
      html += `<h3>Forces et faiblesses</h3>`;
      if (st.good.length) html += `<div class="good">Efficace contre : ${esc(st.good.join(", "))}</div>`;
      if (st.bad.length) html += `<div class="bad">Vulnérable à : ${esc(st.bad.join(", "))}</div>`;
    }
    html += `<h3>Production</h3>${costHtml(u.cost)}<table>`;
    if (u.build) html += row(u.litter ? "Ponte" : "Durée", u.litter ? `${u.litter} par ponte, ${u.build} s` : fmtSecs(u.build));
    const fac = factoryName(u);
    if (fac) html += row("Produite par", esc(fac));
    if (techName(u.tech)) html += row("Recherche", esc(techName(u.tech)));
    html += `</table>`;
  } else {
    const b = data.buildings[e.index];
    const tags = [raceName(b.race), `${b.w} × ${b.h} cases`].filter(Boolean).join(" · ");
    top = `<div class="title">${icon ? `<img src="${icon}" alt="" />` : ""}<div><h2>${esc(b.name)}</h2><div class="sub">${esc(tags)}</div></div></div>`;
    if (BUILDING_DESCS[b.key]) top += `<p class="desc">${esc(BUILDING_DESCS[b.key])}</p>`;
    html += `<h3>Caractéristiques</h3><table>`;
    html += row("Points de vie", fmtStat(b.hp));
    if (b.powerUse) html += row("Consommation", `${fmtStat(b.powerUse)} kW`);
    if (b.powerProd) html += row("Production d'énergie", `${fmtStat(b.powerProd)} kW`);
    if (b.radar) html += row("Radar", fmtTiles(b.radar));
    if (b.shieldR) html += row("Bouclier", `rayon ${fmtTiles(b.shieldR)}`);
    if (b.supply) html += row("Zone de ravitaillement", fmtTiles(b.supply));
    if (b.passable) html += row("Franchissable", "oui");
    html += `</table>`;
    const w = buildingWeapon(b);
    if (w) html += `<h3>Arme</h3>${weaponHtml(w)}`;
    html += `<h3>Construction</h3>${costHtml(b.cost)}<table>`;
    if (b.build) html += row("Travail", `${fmtSecs(b.build)} (puissance 10)`);
    if (techName(b.tech)) html += row("Recherche", esc(techName(b.tech)));
    html += `</table>`;
  }
  html += `<h3>Modèle</h3><table>${row("Clé", `<code>${esc(e.key)}</code>`)}${row("Triangles", fmtStat(Number(stats.dataset.tris ?? 0)))}</table>`;
  $("head").innerHTML = top;
  stats.innerHTML = html;
}

// --- sélecteur ---
const pick = $<HTMLSelectElement>("pick");
const q = $<HTMLInputElement>("q");
function fillList(): void {
  const filter = q.value.trim().toLowerCase();
  const shown = entries.filter((e) => !filter || e.name.toLowerCase().includes(filter) || e.key.includes(filter));
  const groups = new Map<string, Entry[]>();
  for (const e of shown) {
    const g = groups.get(e.group) ?? [];
    g.push(e);
    groups.set(e.group, g);
  }
  pick.innerHTML = [...groups]
    .map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((e) => `<option value="${esc(e.key)}">${esc(e.name)}</option>`).join("")}</optgroup>`)
    .join("");
  if (current && shown.includes(current)) pick.value = current.key;
}
function select(e: Entry | undefined): void {
  if (!e) return;
  current = e;
  dep = e.set === "units" && !e.key.startsWith("egg_") && !e.key.startsWith("chrysalis") ? 0 : 1;
  $<HTMLInputElement>("dep").value = String(dep);
  variant = 0;
  parts = e.set === "units" ? shownParts(data, e.index) : null;
  chosen = AIM_NONE;
  leaveModel();
  showModel(e);
  showStats(e);
  if (pick.value !== e.key) pick.value = e.key;
  history.replaceState(null, "", `#${e.set}/${e.key}`);
}
function setSet(s: Set, key?: string): void {
  set = s;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#sets button")) b.classList.toggle("on", b.dataset.set === s);
  entries = entryOrder(data, s);
  current = null;
  fillList();
  select(entries.find((e) => e.key === key) ?? entries.find((e) => e.key === pick.value) ?? entries[0]);
}
function step(dir: number): void {
  const opts = [...pick.options];
  const i = opts.findIndex((o) => o.value === current?.key);
  const next = opts[(i + dir + opts.length) % opts.length];
  if (next) select(entries.find((e) => e.key === next.value));
}
for (const b of document.querySelectorAll<HTMLButtonElement>("#sets button")) b.onclick = () => setSet(b.dataset.set as Set);
pick.onchange = () => select(entries.find((e) => e.key === pick.value));
q.oninput = () => {
  fillList();
  if (!current || ![...pick.options].some((o) => o.value === current?.key)) select(entries.find((e) => e.key === pick.options[0]?.value));
};
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
window.addEventListener("keydown", (ev: KeyboardEvent) => {
  if (ev.target instanceof HTMLInputElement && ev.target.type === "search") return;
  if (ev.key === "ArrowLeft") step(-1);
  else if (ev.key === "ArrowRight") step(1);
});
$<HTMLInputElement>("dep").oninput = (ev) => {
  dep = Number((ev.target as HTMLInputElement).value);
  if (animKey === "deploy") {
    animKey = "rest";
    $<HTMLSelectElement>("anim").value = "rest";
  }
  poseModel();
};
$<HTMLSelectElement>("variant").onchange = (ev) => {
  variant = Number((ev.target as HTMLSelectElement).value);
  if (current) showModel(current);
};
$("colors").innerHTML = PLAYER_COLORS.map((c, i) => `<button title="${PLAYER_COLOR_NAMES[i]}" style="background:#${c.toString(16).padStart(6, "0")}" data-i="${i}"${i === 0 ? ' class="on"' : ""}></button>`).join("");
for (const b of document.querySelectorAll<HTMLButtonElement>("#colors button")) {
  b.onclick = () => {
    colorIdx = Number(b.dataset.i);
    for (const o of document.querySelectorAll("#colors button")) o.classList.toggle("on", o === b);
    if (current) showModel(current);
  };
}
const spin = $<HTMLInputElement>("spin");

// adresse : #units/clé ou #buildings/clé (lien direct vers un modèle)
function fromHash(): void {
  const [hashSet, hashKey] = location.hash.slice(1).split("/");
  setSet(hashSet === "buildings" ? "buildings" : "units", hashKey);
}
window.addEventListener("hashchange", fromHash);
fromHash();

// --- rendu ---
let last = performance.now();
void renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  if (spin.checked && !pointers.size && !held) yaw -= dt * 0.35;
  last = now;
  shotAge += dt;
  if (playing || stand.on) {
    if (playing) animT += dt;
    poseModel();
  }
  const cp = Math.cos(pitch);
  camera.position.set(dist * cp * Math.sin(yaw), aimY + dist * Math.sin(pitch), aimZ + dist * cp * Math.cos(yaw));
  camera.lookAt(0, aimY, aimZ);
  // plans de coupe suivant le recul : de près comme de très loin
  const near = Math.max(0.01, dist * 0.004);
  if (Math.abs(camera.near - near) > near * 0.2) {
    camera.near = near;
    camera.far = Math.max(500, dist * 30);
    camera.updateProjectionMatrix();
  }
  stand.update(dt, camera);
  renderer.render(scene, camera);
  hoverModel();
});
