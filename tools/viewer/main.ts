// Visualiseur : toutes les unités (ou tous les bâtiments) côte à côte, avec l'angle de caméra du jeu.
// ?set=units|buildings|items|decor|vehicles|allees|campagne  &only=clé1,clé2  &zoom=2 (plus près)  &lo (niveau de détail réduit)
// &var=2 (variante 2 de chaque modèle : pièces « si:vN ») ou &var=all (chaque modèle une fois par variante, côte à côte)
// &sol=2 (sol texturé du biome 2 sous les modèles : 0 prairie, 1 forêt, 2 désert, 3 savane, 4 toundra, 5 marais, 6 volcan ;
// les artefacts y fondent leur pied comme en jeu, render/groundBlend.ts)
// &elev=15 (caméra basse, degrés) &pas=1 (jambes au bout de leur balancement ; 0,5 : à mi-course, genou plié ; voir render/gait.ts) &recul=1 (canons « recul|… » au plus loin, mâchoires « croc|… » ouvertes)
import * as THREE from "three/webgpu";
import { buildingSize, buildModel, depMatrix, doorMatrix, fallbackModel, condShown, parseCond, parseDep, parseDoor, parseRecoil, parseStrike, parseWheel, PLAYER_COLORS, strikeRotation, unitSize, withHatches, withVariant } from "../../packages/client/src/models/generator.ts";
import { RECEIVER_CLASSES } from "../../packages/shared/src/data.ts";
import { isVeil, teamInstancedMesh, setTeamColor, TEX_PER_TILE_UNIT, TEX_PER_TILE_BUILDING } from "../../packages/client/src/render/materials.ts";
import { ankleKnee, kneeHip, legAngles, legCode, legFold, splayAngles } from "../../packages/client/src/render/gait.ts";
import { kneelDrop, legFolds, legMatrix } from "../../packages/client/src/render/legChain.ts";
import { anklePeel, bipedPose, KICK_RISE, newBipedPose } from "../../packages/client/src/render/bipedPose.ts";
import { bipedRig, limbMatrix, ROLE_ARM_D, upperMatrix } from "../../packages/client/src/render/bipedRig.ts";
import { muzzlesOf, mountsOf, weaponRanks } from "../../packages/client/src/render/muzzles.ts";
import { exitPaths } from "../../packages/client/src/render/sorties.ts";
import { splayLegs, splayMatrix } from "../../packages/client/src/render/splayLegs.ts";
import { parseWork, stepsMatrix, WORK_OGIVE, WORK_OUVRE, WORK_SILO, WORK_VA } from "../../packages/client/src/render/workAnim.ts";
import { isBreath, parseBite } from "../../packages/client/src/render/creatures.ts";
import { loadModelTextures, setTexturesEnabled } from "../../packages/client/src/render/textures.ts";
import { loadScultaModels } from "../../packages/client/src/models/scultaLoad.ts";
import { groundColor, loadGroundTextures, setBiomeTextures } from "../../packages/client/src/render/ground.ts";
import { UNIT_MODELS } from "../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../assets/models/buildings.ts";
import { ITEM_MODELS } from "../../assets/models/items.ts";
import { DECOR_MODELS } from "../../assets/models/decor.ts";
import { VEHICLE_MODELS } from "../../assets/models/vehicles.ts";
import { ALLEE_MODELS } from "../../assets/models/nomades/allees.ts";
import { CAMPAGNE_INDUS_MODELS } from "../../assets/models/campagne-industriels.ts";
import { CAMPAGNE_MODELS as CAMPAGNE_NOMADE } from "../../assets/models/nomades/campagne.ts";
import { DECOR_KINDS, decorBatch, decorGeometry, decorMaterial, type DecorKind } from "../../packages/client/src/render/decor.ts";
import data from "./data.json";
import { NATURE_COLOR } from "../../packages/shared/src/data.ts";

const CAMPAGNE_MODELS = { ...CAMPAGNE_NOMADE, ...CAMPAGNE_INDUS_MODELS };

const params = new URLSearchParams(location.search);
/** ?bouches : marque les bouches des armes et tourne les tourelles droit devant (sinon de 0,5 radian) */
const BOUCHES = params.has("bouches");
const AIM = BOUCHES ? 0 : 0.5;
/**
 * ?sorties : trace les chemins de sortie (render/sorties.ts : du fond, vert, jusqu'au pied de la porte, rouge) ; ?porte=1 :
 * portes ouvertes, et pièces de travail des bâtiments (render/workAnim.ts) au plus fort : pistons et mandibules au bout
 * de leur course, porte du dépôt ouverte, trappes du silo ouvertes et missile dressé (par défaut : au repos, silo fermé)
 */
const SORTIES = params.has("sorties");
const PORTE = Math.max(0, Math.min(1, Number(params.get("porte") ?? 0)));
const set = params.get("set") ?? "units";
const only = params.get("only")?.split(",");
const defs: { key: string; name: string; size: number; w: number; h: number; cls?: number }[] =
  set === "decor"
    ? Object.keys(DECOR_MODELS).map((k) => ({ key: k, name: k, size: DECOR_KINDS[k as DecorKind]?.size[1] ?? 1, w: 0, h: 0 }))
    : set === "campagne"
    ? Object.keys(CAMPAGNE_MODELS).map((k) => ({ key: k, name: k, size: 5, w: 0, h: 0 }))
    : set === "allees"
    ? Object.keys(ALLEE_MODELS).map((k) => ({ key: k, name: k, size: 1, w: 0, h: 0 }))
    : set === "vehicles"
    ? Object.keys(VEHICLE_MODELS).map((k) => ({ key: k, name: k, size: k === "train" ? 2.6 : k === "cargo_drone" ? 1.1 : 0.8, w: 0, h: 0 }))
    : set === "units"
    ? data.units.map((u: { key: string; name: string; radius: number; egg?: boolean }) => ({ key: u.key, name: u.name, size: Math.max(0.6, (u.radius * 2.4) / 256), w: 0, h: 0, game: unitSize(u) }))
    : set === "items"
      ? data.items.slice(1).map((it: { key: string; name: string }) => ({ key: it.key, name: it.name, size: 1, w: 0, h: 0 }))
      : data.buildings.map((b: { key: string; name: string; w: number; h: number; reach?: number; cls: number }) => ({ key: b.key, name: b.name, size: Math.max(b.w, b.h) * Math.max(1, b.reach ?? 1), w: b.w, h: b.h, cls: b.cls }));
const models = set === "decor" ? DECOR_MODELS : set === "campagne" ? CAMPAGNE_MODELS : set === "allees" ? ALLEE_MODELS : set === "vehicles" ? VEHICLE_MODELS : set === "units" ? UNIT_MODELS : set === "items" ? ITEM_MODELS : BUILDING_MODELS;
// variantes de modèles sans définition propre (virages des tapis…) : affichées si demandées par leur clé
// (un modèle de niveau amélioré, clé_n2…, prend la taille de son bâtiment)
const variants = (only ?? [])
  .filter((k) => models[k] && !defs.some((d) => d.key === k))
  .map((k) => {
    const base = defs.find((d) => d.key === k.replace(/_n\d+$/, ""));
    return base ? { ...base, key: k, name: `${base.name} ${k.slice(-1)}` } : { key: k, name: k, size: 1, w: 1, h: 1 };
  });
const listed: { key: string; name: string; size: number; w: number; h: number; cls?: number; v?: number; game?: number }[] = only ? [...defs.filter((d) => only.includes(d.key)), ...variants] : defs;
// ?var=all : chaque modèle à variantes répété pour chacune (nom suivi de « vN »)
const list = params.get("var") === "all" && set !== "decor"
  ? listed.flatMap((d) => {
      const n = models[d.key] ? buildModel(models[d.key]).variants : 1;
      return n > 1 ? Array.from({ length: n }, (_, v) => ({ ...d, v, name: `${d.name} v${v}` })) : [d];
    })
  : listed;
// les objets sont teintés de leur propre couleur (et non de celle d'un joueur)
const itemColor = (key: string) => (data.items as { key: string; color: number }[]).find((it) => it.key === key)?.color ?? 0xffffff;

const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has("webgl") });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
await renderer.init();
// textures des modèles (?unies pour comparer avec les couleurs unies)
await loadModelTextures();
// modèles Sculta (?pieces : les modèles en pièces, pour comparer)
if (!new URLSearchParams(location.search).has("pieces")) await loadScultaModels();
setTexturesEnabled(!new URLSearchParams(location.search).has("unies"));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x26303a);
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x3a3428, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-3, 6, 4);
scene.add(sun);

const cols = Math.min(list.length, Math.ceil(Math.sqrt(list.length * 1.6)));
const cell = set === "allees" ? 1.6 : set === "vehicles" ? 3.2 : set === "units" ? 3.2 : set === "items" ? 1.6 : set === "decor" ? 3 : 8;
const labels = document.getElementById("labels")!;
let tris = 0;
const placed: { pos: THREE.Vector3; name: string; tri: number }[] = [];
// ?sol=N : sol texturé d'un seul biome, plat en y = 0 (comme en jeu : textures du terrain, couche principale du biome)
const SOL = set !== "decor" && params.has("sol") ? Math.max(0, Math.min(6, Math.floor(Number(params.get("sol")) || 0))) : -1;
if (SOL >= 0) {
  await loadGroundTextures();
  const weights = new Uint8Array(8);
  weights[SOL] = 255;
  const [t0, t1] = [0, 4].map((o) => {
    const t = new THREE.DataTexture(weights.slice(o, o + 4), 1, 1);
    t.needsUpdate = true;
    return t;
  });
  setBiomeTextures(t0, t1, 1, 1);
  const rows = Math.ceil(list.length / cols);
  const geo = new THREE.PlaneGeometry(cols * cell + cell, rows * cell + cell, 1, 1).rotateX(-Math.PI / 2);
  // attribut « ground » du terrain : couche principale de la chaîne (2), sans roche
  geo.setAttribute("ground", new THREE.BufferAttribute(new Float32Array([2, 0, 2, 0, 2, 0, 2, 0]), 2));
  const gm = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  gm.colorNode = groundColor();
  const ground = new THREE.Mesh(geo, gm);
  ground.position.set(((cols - 1) * cell) / 2, 0, ((rows - 1) * cell) / 2);
  scene.add(ground);
}
if (set === "decor") {
  // sol herbeux sous les décorations ; pour chaque sorte, une grande et deux petites, tournées et teintées
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(cols * cell + cell, Math.ceil(list.length / cols) * cell + cell), new THREE.MeshStandardNodeMaterial({ color: 0x55603c, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(((cols - 1) * cell) / 2, 0, ((Math.ceil(list.length / cols) - 1) * cell) / 2);
  ground.receiveShadow = true;
  scene.add(ground);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -40;
  sc.right = sc.top = 40;
  sun.position.set(-12, 30, 18).add(ground.position);
  sun.target.position.copy(ground.position);
  scene.add(sun.target);
  renderer.shadowMap.enabled = true;
  const mat = decorMaterial();
  list.forEach((d, i) => {
    const kind = d.key as DecorKind;
    const def = DECOR_KINDS[kind];
    const x = (i % cols) * cell;
    const z = Math.floor(i / cols) * cell;
    const b = decorBatch(kind, 3, mat);
    const items = [
      [x - 0.2, z - 0.3, def.size[1], 0.6, 1, 0.5],
      [x + 0.95, z + 0.75, def.size[0], 2.4, 0.86, 0],
      [x - 1.0, z + 0.8, (def.size[0] + def.size[1]) / 2, 4.1, 1.06, 1],
    ];
    items.forEach(([px, pz, size, angle, tint, warm], j) => {
      b.pos.setXYZW(j, px, -def.sink * size, pz, size);
      b.info.setXYZW(j, angle, tint, def.sway, warm);
    });
    b.geo.instanceCount = 3;
    b.mesh.visible = true;
    scene.add(b.mesh);
    const tri = decorGeometry(kind).triangles;
    tris += tri;
    placed.push({ pos: new THREE.Vector3(x, 0, z + cell * 0.38), name: d.name, tri });
  });
}
if (set !== "decor") list.forEach((d, i) => {
  const desc = models[d.key];
  // bâtiments qui reçoivent des objets : avec leurs trappes, comme en jeu
  // unités et bâtiments : construits comme en jeu (les gros plus finement, voir BIG_UNIT et BIG_BUILDING)
  const bare = buildModel(desc ?? fallbackModel(), set === "units" ? d.game ?? 0 : set === "buildings" ? buildingSize(d.w) : 0);
  const built = set === "buildings" && d.cls !== undefined && RECEIVER_CLASSES.has(d.cls) && d.w === d.h && d.w > 1 ? withHatches(bare, d.w) : bare;
  const size = new THREE.Vector3();
  built.box.getSize(size);
  const target = set === "units" ? Math.min(d.size, cell * 0.75) : Math.min(d.size, cell * 0.9);
  // (décor des allées : à sa taille en cases, le jeu ne le redimensionne pas)
  const s = set === "allees" || set === "campagne" ? 1 : target / Math.max(size.x, size.z, 0.01);
  const x = (i % cols) * cell;
  const z = Math.floor(i / cols) * cell;
  // ?dep=1 : Porte-faix agenouillé (jambes à cheville pliées, ventre au sol ; render/legChain.ts), comme en jeu
  const depK = Math.max(0, Math.min(1, Number(params.get("dep") ?? 0)));
  const kneel = kneelDrop(bare) * depK * depK * (3 - 2 * depK);
  const folds = legFolds(bare);
  const root = new THREE.Matrix4().compose(new THREE.Vector3(x, -kneel * s, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.6 + (Number(params.get("rot") ?? 0) * Math.PI) / 180, 0)), new THREE.Vector3(s, s, s));
  // la faune (mordeurs, nid) a sa propre couleur, brune
  const fauna = d.key.startsWith("beast_") || d.key === "nest";
  const color = new THREE.Color(set === "items" ? itemColor(d.key) : fauna ? NATURE_COLOR : PLAYER_COLORS[i % 8]);
  // (module des Transhumants : même grain que son chenillard)
  const texScale = s * (set === "units" || (d as { race?: number }).race === 2 ? TEX_PER_TILE_UNIT : TEX_PER_TILE_BUILDING);
  // ?lo : niveau de détail réduit (sans les pièces fines)
  const lo = params.has("lo");
  // ?sol : pied des artefacts fondu dans le sol (Model.fondu), comme en jeu
  const body = teamInstancedMesh((lo && built.bodyLo) || built.body, 1, texScale, null, false, false, SOL >= 0 && !!desc?.fondu);
  body.mesh.count = 1;
  body.mesh.setMatrixAt(0, root);
  setTeamColor(body, 0, color);
  scene.add(body.mesh);
  // pattes écartées (« patte… ») : balayage, levée et genou (render/splayLegs.ts)
  const splays = splayLegs(built);
  // bipède (render/bipedRig.ts) : haut du corps au pas (?pas), au recul du tir (?recul, au plus fort), tête tournée
  // vers la visée (de 0,3 radian de plus que le torse) ; bras balancés au pas
  const rig = bipedRig(built);
  const pas0 = Number(params.get("pas") ?? 0);
  const recul0 = Number(params.get("recul") ?? 0);
  const bpose = bipedPose(newBipedPose(), (pas0 * Math.PI) / 2, pas0 ? 1 : 0, recul0 ? KICK_RISE : -1, 1);
  bpose.pitch *= recul0 || 1;
  bpose.back *= recul0 || 1;
  bpose.head = BOUCHES ? 0 : 0.3;
  const upper = rig ? upperMatrix(new THREE.Matrix4(), rig, bpose, AIM, 1) : null;
  const rootUpper = upper ? root.clone().multiply(upper).multiply(root.clone().invert()) : null;
  for (const p of built.pivots) {
    const role = rig ? rig.roles[built.pivots.indexOf(p)] : 0;
    // ?mods=ark_w_rail,ark_shield2 : améliorations installées (pivots « si:… » et « sauf:… ») ; ?var=2 : variante
    const cond = parseCond(p.name);
    const v = d.v ?? Math.min(built.variants - 1, Math.max(0, Number(params.get("var") ?? 0) || 0));
    if (!condShown(cond, withVariant((k) => (params.get("mods") ?? "").split(",").includes(k), v))) continue;
    const pm = teamInstancedMesh((lo && p.geometryLo) || p.geometry, 1, texScale, null, false, isVeil(p.name));
    pm.mesh.count = 1;
    // ?dep=0.5 : pivots de déploiement (« dep|… ») à cet avancement (0 replié, 1 déployé ; par défaut : replié ;
    // œufs et chrysalides de la Souche : 1 fermé, 0,4 ouvert, 0 fané ; par défaut : fermé)
    const base = cond?.base ?? p.name;
    const steps = parseDep(base);
    const door = parseDoor(base);
    // jambes : au repos, ou au pas (?pas=1 : phase d'un quart de cycle, au bout du balancement, jambe droite en
    // arrière, gauche en avant ; 0,5 : à mi-course, jambe gauche levée genou plié ; voir render/gait.ts) ; un
    // tibia (« genou… ») est porté par sa cuisse ; pièce qui frappe : portée par le haut du corps, elle tourne
    // avec lui autour de l'axe de la tourelle
    const leg = legCode(base);
    const pas = Number(params.get("pas") ?? 0);
    const ang = legAngles((pas * Math.PI) / 2, leg, pas ? 1 : 0, { hip: 0, knee: 0 });
    if (rig) ang.ankle = anklePeel((pas * Math.PI) / 2, leg, pas ? 1 : 0);
    const lf = folds.get(base);
    if (lf && kneel > 0) {
      const f = legFold(lf, kneel, { hip: 0, knee: 0 });
      ang.hip += f.hip;
      ang.knee += f.knee;
    }
    const hipName = kneeHip(base);
    const hip = hipName ? built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === hipName)?.origin : undefined;
    const kneeName = ankleKnee(base);
    const knee = kneeName ? built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === kneeName)?.origin : undefined;
    // canon qui recule (« recul|… ») : ?recul=1 au plus loin (par défaut : en batterie) ; il vise comme une tourelle
    const recoil = parseRecoil(base);
    const recul = Number(params.get("recul") ?? 0);
    const splay = splays.get(base);
    const work = parseWork(base);
    // mâchoire ou mandibule (« croc|… », render/creatures.ts) : ?recul=1 grande ouverte (par défaut : fermée)
    const bite = parseBite(base);
    // pièce qui frappe (« coup|… ») : ?recul=1 au plus fort du coup (par défaut : au repos)
    const strike = parseStrike(base);
    const pose = door
      ? doorMatrix(door, PORTE, 1)
      : work
      ? work.mode === WORK_VA || work.mode === WORK_OUVRE
        ? stepsMatrix(work.steps, PORTE, 1, new THREE.Matrix4())
        : work.mode === WORK_SILO || work.mode === WORK_OGIVE
          ? stepsMatrix(work.steps, 1 - PORTE, 1, new THREE.Matrix4())
          : new THREE.Matrix4()
      : splay
      ? splayMatrix(new THREE.Matrix4(), p.origin, hip ?? null, splay, splayAngles((pas * Math.PI) / 2, leg, pas ? 1 : 0, { sweep: 0, lift: 0, knee: 0 }), 1, knee ?? null).premultiply(new THREE.Matrix4().makeTranslation(-p.origin.x, -p.origin.y, -p.origin.z))
      : steps
      ? depMatrix(steps, Number(params.get("dep") ?? (set === "units" && !d.key.startsWith("egg_") && !d.key.startsWith("chrysalis") ? 0 : 1)), 1)
      : hip
        ? legMatrix(new THREE.Matrix4(), p.origin, hip, knee ?? null, ang, 1).premultiply(new THREE.Matrix4().makeTranslation(-p.origin.x, -p.origin.y, -p.origin.z))
        : leg
          ? new THREE.Matrix4().makeRotationX(ang.hip)
          : bite
            ? new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(bite.x, bite.y, bite.z), bite.rad * recul)
          : strike
            ? strikeRotation(new THREE.Matrix4(), strike, strike.rad * recul)
          : isBreath(base)
            ? new THREE.Matrix4()
          : recoil
            ? new THREE.Matrix4().makeRotationY(AIM).multiply(new THREE.Matrix4().makeTranslation(recoil.x * recul, recoil.y * recul, recoil.z * recul))
            : new THREE.Matrix4().makeRotationY(/^chenille_p/.test(base) || /^fixe/.test(cond?.base ?? "") || parseWheel(base) > 0 ? 0 : AIM);
    // droïde roulant : « boule » (roulé) ou pièces « deplie… » (déployé) selon ?dep, comme dans le jeu (par défaut : roulé)
    const fold = /^boule/.test(base) ? 1 - Number(params.get("dep") ?? 0) : /^deplie/.test(base) ? Number(params.get("dep") ?? 0) : 1;
    if (fold < 1) pose.scale(new THREE.Vector3(1, 1, 1).multiplyScalar(Math.max(0.001, fold)));
    const tur = strike || bite?.head ? built.pivots.find((t) => (parseCond(t.name)?.base ?? t.name) === "tourelle")?.origin : undefined;
    const m = tur
      ? root.clone().multiply(new THREE.Matrix4().makeTranslation(tur.x, tur.y, tur.z)).multiply(new THREE.Matrix4().makeRotationY(AIM)).multiply(new THREE.Matrix4().makeTranslation(p.origin.x - tur.x, p.origin.y - tur.y, p.origin.z - tur.z)).multiply(bite || strike ? pose : new THREE.Matrix4())
      : rig && role >= ROLE_ARM_D
        ? root.clone().multiply(limbMatrix(new THREE.Matrix4(), role, p.origin.x, p.origin.y, p.origin.z, rig.torso.x, rig.torso.y, rig.torso.z, AIM, bpose))
        : root.clone().multiply(new THREE.Matrix4().makeTranslation(p.origin.x, p.origin.y, p.origin.z)).multiply(pose);
    // haut du corps d'un bipède : torsion, roulis, recul du buste
    if (rootUpper && role > 0) m.premultiply(rootUpper);
    pm.mesh.setMatrixAt(0, m);
    setTeamColor(pm, 0, color);
    scene.add(pm.mesh);
  }
  if (set === "buildings") {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), new THREE.MeshBasicNodeMaterial({ color: 0x55606c, wireframe: true }));
    g.rotation.x = -Math.PI / 2;
    g.position.set(x, 0.01, z);
    scene.add(g);
  }
  const tri = lo ? built.trianglesLo : built.triangles;
  tris += tri;
  // taille des repères ci-dessous : une part du modèle ; bien plus petits sur le vaisseau amiral, qui a 31 canons
  const mark = Math.max(size.x, size.z) > 6 ? target * 0.2 : Math.max(size.x, size.z);
  // ?bouches : bouches des armes (render/muzzles.ts), tourelles droit devant ; rouge : première arme, jaune : deuxième,
  // vert : troisième, magenta : quatrième
  if (BOUCHES && set === "units") {
    const ws = (data.units as { key: string; weapons?: number[] }[]).find((u) => u.key === d.key)?.weapons ?? [];
    // un rang par sorte d'arme ; affûts répartis (Model.mounts) : bouches de chaque affût, coque et affût vers l'avant
    weaponRanks(ws).forEach((slot) => {
      const mounts = mountsOf(built, String(slot));
      const pts = mounts ? mounts.flatMap((m) => m.tips.map((t) => t.clone().add(m.at))) : muzzlesOf(built, String(slot));
      for (const m of pts) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045 * mark, 8, 6), new THREE.MeshBasicNodeMaterial({ color: [0xff2020, 0xffe020, 0x20ff40, 0xff40ff][slot % 4], depthTest: false }));
        ball.renderOrder = 10;
        ball.position.copy(m).applyMatrix4(root);
        scene.add(ball);
      }
    });
  }
  // ?sorties : chemins de sortie, du fond (vert) au pied de la porte (rouge)
  if (SORTIES) {
    const r = 0.03 * mark;
    for (const path of exitPaths(built, set === "units")) {
      path.forEach((q, k) => {
        const t = path.length > 1 ? k / (path.length - 1) : 1;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0x20ff40).lerp(new THREE.Color(0xff2020), t), depthTest: false }));
        ball.renderOrder = 10;
        ball.position.set(q.x, q.y, q.z).applyMatrix4(root);
        scene.add(ball);
        if (k === 0) return;
        const a = new THREE.Vector3(path[k - 1].x, path[k - 1].y, path[k - 1].z).applyMatrix4(root);
        const b = new THREE.Vector3(q.x, q.y, q.z).applyMatrix4(root);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, a.distanceTo(b), 6), new THREE.MeshBasicNodeMaterial({ color: 0xffe020, depthTest: false }));
        rod.renderOrder = 10;
        rod.position.copy(a).add(b).multiplyScalar(0.5);
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        scene.add(rod);
      });
    }
  }
  placed.push({ pos: new THREE.Vector3(x, 0, z + cell * 0.38), name: d.name + (desc ? "" : " (manquant)") + (built.bodyLo && !lo ? ` (loin ${built.trianglesLo})` : ""), tri });
});
const rows = Math.ceil(list.length / cols);
const cx = ((cols - 1) * cell) / 2;
const cz = ((rows - 1) * cell) / 2;
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 1000);
// ?zoom=2 : caméra deux fois plus proche (vérifier le détail des modèles)
const dist = (Math.max(cols, rows) * cell * 1.25) / Number(params.get("zoom") ?? 1);
// ?elev=15 : caméra plus basse (degrés au-dessus de l'horizon ; celle du jeu est à 53°), visée à mi-hauteur des
// modèles (allure, posture)
const elev = params.has("elev") ? (Number(params.get("elev")) * Math.PI) / 180 : Math.atan2(0.82, 0.62);
const aimY = params.has("elev") ? cell * 0.42 : 0;
camera.position.set(cx, aimY + dist * Math.sin(elev), cz + dist * Math.cos(elev));
camera.lookAt(cx, aimY, cz);
camera.updateMatrixWorld();
for (const p of placed) {
  const v = p.pos.clone().project(camera);
  const el = document.createElement("div");
  el.textContent = `${p.name.length > 18 ? p.name.slice(0, 17) + "…" : p.name} ${p.tri}`;
  el.style.left = ((v.x + 1) / 2) * innerWidth + "px";
  el.style.top = ((1 - v.y) / 2) * innerHeight + "px";
  labels.appendChild(el);
}
document.getElementById("info")!.textContent = `${list.length} modèles, ${tris} triangles · moteur ${(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL2"}`;
// rendu continu : le canevas WebGPU n'est pas toujours conservé après une seule image (captures)
let frames = 0;
void renderer.setAnimationLoop(() => {
  renderer.render(scene, camera);
  if (++frames === 3) (window as unknown as { __ready: boolean }).__ready = true;
});
