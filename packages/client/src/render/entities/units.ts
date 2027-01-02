// Rendu des entités, passes des unités : modèle et pièces mobiles (tourelle, jambes, chenilles, droïde
// roulant, déploiements décrits dans le modèle), œufs et naissances de la Souche, Reine enracinée ou qui
// apprivoise un nid, icônes stratégiques, cercles de sélection, barres de vie, insignes de vétérance,
// rayons des ingénieurs ; puis les fantômes (unités qui viennent de passer une porte ou des anneaux) et
// les coques vides des œufs éclos.
import * as THREE from "three/webgpu";
import { PARASITE_WORDS, UNIT_WORDS, UF, Layer, TOURELLE_DEPLOY, TOURELLE_FOLD } from "@supreme/shared";
import { condShown, depMatrix, doorMatrix, recoilPhase, strikePhase, strikeRotation, strikeTime, unitSize, variantOf, wheelAngle, withTow, withVariant } from "../../models/generator.ts";
import { BIRTH_TIME, birthScale, CHRYSALIS_STILL, chrysalisPose, eggPose, HUSK_LIFE, huskPose } from "../eggAnim.ts";
import { footfalls, GAIT_STILL, gaitAmp, halfStride, KNEEL_TIME, legAngles, legFold, splayAngles, splayStride, stanceDrop, stepSurge, stepWeight, surgeCadence, type LegAngles, type SplayAngles } from "../gait.ts";
import { splayMatrix } from "../splayLegs.ts";
import { legMatrix } from "../legChain.ts";
import { bodyTilt, footLift, footprint, splayDip, tiltQuat } from "../footing.ts";
import { anklePeel } from "../bipedPose.ts";
import { BIPED_POSE, bipedFrame, bipedRig, limbMatrix, ROLE_ARM_D, UPPER } from "../bipedRig.ts";
import { BITE_TIME, biteMatrix, bitePhase, breathScale, pulseScale } from "../creatures.ts";
import { meleeGateOf, meleeStruck } from "../meleeStrike.ts";
import { boardPose, doorAt, doorLive, EGG_GAP, emergePose, EXIT_GAP, exitTime, pathLength, type ExitPose } from "../sorties.ts";
import { dockPose, isBerthed, launchPose } from "../hangars.ts";
import { setTeamColor } from "../materials.ts";
import { drawHullShield, hasHullShield } from "./hullShield.ts";
import { addStill } from "./kindMesh.ts";
import { FACTORY_EXP, padFit } from "./assembly.ts";
import { giantHides, giantRing, isGiant } from "./geants.ts";
import { drawParts } from "./pieces.ts";
import { drawFlagship, flagshipShield } from "./porteur.ts";
import { barrelAngle, barrelSpin, spinWeaponOf } from "../barillet.ts";
import { groundHeight, HSCALE } from "../terrain.ts";
import type { Entities } from "../entities.ts";
import { scanShots, unitGunAim, vehicleBody, vehiclePivot } from "./vehicles.ts";
import { approach, hoverBob } from "../vehicleAnim.ts";
import { SLAB_TOP } from "../../game/subSelect.ts";
import { citeBubbleOf, drawSlab, SLAB_OUT } from "./slabs.ts";
import { drawCiteSite } from "./citeSites.ts";
import { extPlace, type ExtPlace } from "../../../../../assets/models/legataires.ts";
import { CITE_SINK, citeLift, citeTremor, liftStep, sinkStep } from "../citeAnim.ts";
import { hasModes, modeAltitude, modeLayer, modeStep } from "../unitMode.ts";
import { ANG, ORDER_TAME, TAME_SHOW, TILE, UP, ZAXIS, tmpC, tmpM, tmpM2, tmpM3, tmpQ, tmpQ2, tmpQ3, tmpS, tmpV, tmpV2, type FrameCtx } from "./common.ts";

/** code de l'ordre de récolte du commandant (Order::Harvest), dans le mot aux des unités */
const ORDER_HARVEST = 16;
/** Code de l'ordre « Étudier » d'une navette de recherche des Anciens (sim world.rs, Order::Study). */
const ORDER_STUDY = 30;
/** Anciens : hauteur du cœur de la Cité posée et de la lentille d'un collecteur posé (cases), bouts du trait de
 * transfert ; temps de pose d'un collecteur (s). */
const CITE_CORE_H = 2.2;
const COLLECTOR_LENS_H = 0.9;
const COLLECTOR_LAND_TIME = 1.5;
/** Enfoncement d'un fouisseur enterré (part de sa hauteur). */
const BURIED_DEPTH = 0.43;
/** Ver-gouffre : durées de la plongée et de la remontée (ticks, comme WORM_DIVE et WORM_RISE de la simulation) ;
 * enfoncement sous terre (unités du modèle : seuls les arceaux et les épines du dos dépassent) ; bascule de la tête
 * vers l'avant, dans le sol (radians). */
const WORM_DIVE = 30;
const WORM_RISE = 20;
const WORM_SINK = 1.8;
const WORM_PITCH = 1.6;
const WORM_DROP = 0.8;
/** Ver des dunes : durées de la remontée et de la plongée (ticks, RISE_TICKS et DIVE_TICKS de sim/src/ver.rs). */
const DUNE_RISE = 20;
const DUNE_DIVE = 30;
/** Tripode de l'invasion : il se déplie en sortant du cratère, puis s'élève pour repartir (ticks, UNFOLD_TICKS et
 * LEAVE_TICKS de sim/src/invasion.rs) ; hauteur atteinte au bout de l'envol (cases). */
const TRIPOD_UNFOLD = 40;
const TRIPOD_LEAVE = 60;
const TRIPOD_LIFT = 60;
/** Arche : elle se déploie, se replie (ticks, ANCHOR_TICKS et LIFT_TICKS de sim/src/ancrage.rs). */
const ARK_DEPLOY = 300;
const ARK_FOLD = 200;
/** Mine IEM enfouie : enfoncement (part de sa hauteur). */
const MINE_DEPTH = 0.75;
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** La Cité des Anciens, posée ou en vol. */
/** emplacements des dalles de la Cité (extPlace), calculés une fois */
const SLAB_PLACES: ExtPlace[] = [];
function slabPlace(index: number): ExtPlace {
  while (SLAB_PLACES.length <= index) SLAB_PLACES.push(extPlace(SLAB_PLACES.length + 1));
  return SLAB_PLACES[index];
}
const citeKey = (key: string | undefined): boolean => key === "cite" || key === "cite_vol";
/** bulle de la Cité en cours de dessin (citeBubbleOf ; objet réutilisé) */
const CITE_BUB = { charge: 0, level: 0 };
/** Altitude de vol de la Cité (cases), lue une fois dans les données. */
let citeAltOf: readonly { key: string; altitude: number }[] | null = null;
let citeAltV = 0;
function citeAlt(units: readonly { key: string; altitude: number }[]): number {
  if (citeAltOf !== units) {
    citeAltOf = units;
    citeAltV = (units.find((u) => u.key === "cite_vol")?.altitude ?? 0) / TILE;
  }
  return citeAltV;
}
/** Temporaires des passes (aucune allocation par image) : repère d'une pièce mobile, teinte d'une unité qui
 * passe une porte. */
const PIV_BASE = new THREE.Matrix4();
const LEG: LegAngles = { hip: 0, knee: 0 };
const FOLD: LegAngles = { hip: 0, knee: 0 };
const SPLAY: SplayAngles = { sweep: 0, lift: 0, knee: 0 };
const GHOST_TINT = new THREE.Color(0xa8e8ff);
/** Sorties et embarquements (sorties.ts) : pose calculée, place de l'unité dans la partie. */
const POSE: ExitPose = { x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false };
const END = { x: 0, y: 0, z: 0 };
/** Avions, navires, fûts qui visent en hauteur (vehicles.ts) : emplacement de l'unité (-1 : rien), houle. */
const VEH = { slot: -1, dy: 0 };

/** Taille (part de celle du modèle) d'une Chimère ou de son cocon de `n` sacrifiés (3 à 5). */
export function chimeraScale(n: number): number {
  return 0.86 + 0.07 * (Math.min(5, Math.max(3, n)) - 3);
}

/** Unités de l'image : icône en vue stratégique ou au radar, sinon modèle animé et ses repères. */
export function drawUnits(e: Entities, ctx: FrameCtx): void {
  const { f, buf, alpha, myTeam, selected, strategic, iconScale, dt, seen, teamOf, modOf, cslot, now, simT, camQ, vx0, vz0, vx1, vz1, fx } = ctx;
  let { rings, bars, nr } = ctx;
  e.nCartLoads = 0;
  scanShots(f, buf);
  // unités parasitées par un ichneumon (Souche) : des larves grouillent sur elles (plus bas)
  e.parasites.clear();
  for (let i = 0, p = f.parasiteOff; i < f.nParasites; i++, p += PARASITE_WORDS) e.parasites.add(buf[p] >>> 0);
  // ----- unités -----
  let o = f.unitOff;
  for (let i = 0; i < f.nUnits; i++, o += UNIT_WORDS) {
    const id = buf[o] >>> 0;
    const kind = buf[o + 1] & 0xff;
    const owner = (buf[o + 1] >> 8) & 0xff;
    const flags = (buf[o + 1] >> 16) & 0xff;
    const x = (buf[o + 4] + (buf[o + 2] - buf[o + 4]) * alpha) / TILE;
    const z = (buf[o + 5] + (buf[o + 3] - buf[o + 5]) * alpha) / TILE;
    const enemy = teamOf(owner) !== myTeam;
    const visible = !enemy || seen(x, z, 1);
    const radar = enemy && !visible && seen(x, z, 2) && e.data.units[kind].layer !== Layer.Sub;
    if (!visible && !radar) continue;
    const def = e.data.units[kind];
    // bâtiment de dalle des Anciens : sans modèle (la Cité le dessine), ses repères seulement (entities/slabs.ts)
    if (def.key === "l_dalle") {
      const inView = x > vx0 - 4 && x < vx1 + 4 && z > vz0 - 4 && z < vz1 + 4;
      drawSlab(e, ctx, o, id, kind, owner, x, z, visible, inView, rings, bars);
      rings = SLAB_OUT.rings;
      bars = SLAB_OUT.bars;
      continue;
    }
    let y = e.unitHeight(kind, x, z);
    // unité des Anciens qui vole ou rase le sol (bit 31 : l'autre mode que son type ; render/unitMode.ts) : elle
    // monte ou descend vers l'altitude de son mode
    const modes = hasModes(def);
    const flip = modes && buf[o + 1] < 0;
    let modeH = 0;
    if (modes) {
      const g = groundHeight(e.map, x, z);
      const surface = def.layer === Layer.Air || flip ? Math.max(g, e.map.waterLevel * HSCALE) : g;
      const was = e.anim.get(id);
      const target = modeAltitude(def, flip);
      modeH = was && was.kind === kind && was.mode !== undefined ? modeStep(was.mode, target, dt) : target;
      y = surface + modeH;
    }
    // (un appareil en altitude se voit alors que sa place au sol est hors de la vue : d'autant plus loin qu'il est haut et grand)
    const edge = Math.max(4, (def.radius + def.altitude) / TILE - 4);
    const inView = x > vx0 - edge && x < vx1 + edge && z > vz0 - edge && z < vz1 + edge;
    // (collecteur des Anciens posé : il se choisit là où il est dessiné, sur son gisement, pas à son altitude de vol)
    const landed = def.key === "l_collector" ? smooth(e.anim.get(id)?.land ?? 0) * (def.altitude / TILE) : 0;
    e.screen.push({ id, kind, owner, x, y: y - landed, z, face: (buf[o + 6] & 0xffff) * ANG, visible, drawn: strategic || inView });
    // Cité : sa place pour ses bâtiments de dalle (entities/slabs.ts)
    if (citeKey(def.key) && owner < e.citeId.length) {
      e.citeId[owner] = id;
      e.citeX[owner] = x;
      e.citeZ[owner] = z;
      if (!inView) e.citeLy[owner] = y;
    }
    const col = e.teamColors[cslot(owner)];
    if (strategic || radar) {
      const layer = modes ? modeLayer(def, flip) : def.layer;
      const ic = e.icons[layer === Layer.Air ? 1 : layer === Layer.Naval || layer === Layer.Sub ? 2 : 0];
      if (ic.count < 12000) {
        const s = iconScale * (def.tier === 6 ? 2.2 : def.key === "commander" ? 1.8 : def.buildPower > 0 ? 0.8 : 1) * (radar ? 0.8 : 1);
        const facing = (buf[o + 6] & 0xffff) * ANG;
        tmpQ.setFromAxisAngle(UP, layer === Layer.Air ? Math.PI / 2 - facing + Math.PI : 0);
        tmpM.compose(tmpV.set(x, y + 1, z), tmpQ, tmpS.set(s, s, s));
        ic.setMatrixAt(ic.count, tmpM);
        ic.setColorAt(ic.count, radar ? tmpC.setRGB(0.6, 0.6, 0.6) : selected.has(id) ? tmpC.setRGB(1, 1, 1) : col);
        ic.count++;
      }
      if (radar || !inView) continue;
      if (strategic) continue;
    }
    // Anciens : cœur de la Cité posée, et collecteurs qui lui transfèrent ce qu'ils tirent (trait et paquets,
    // render/transfer.ts ; même hors de la vue : le trait peut la traverser). Un collecteur transfère tant que son
    // débit réel (mot 6 : collecte::flow) n'est pas nul : il l'est quand rien n'arrive plus au compte (compte plein),
    // même si le drapeau « au travail » revient un tick de temps en temps (place rouverte par une dépense).
    const collector = def.key === "l_collector";
    const flow = collector ? (buf[o + 6] >>> 16) & 0xffff : 0;
    if (def.key === "cite") e.transfers.cite(owner, x, y + CITE_CORE_H, z);
    else if (flow > 0 && buf[o + 8] >>> 24 === ORDER_HARVEST) {
      const aux = buf[o + 8];
      const si = e.spotAt.get(((aux >> 12) & 0xfff) * e.map.w + (aux & 0xfff));
      const raw = si === undefined ? 1 : e.map.spots[si].kind;
      const land = e.anim.get(id)?.land ?? 1;
      e.transfers.add(id, owner, x, y - smooth(land) * (def.altitude / TILE) + COLLECTOR_LENS_H, z, flow, raw > 3);
    }
    if (!inView) continue;
    const km = e.unitMeshes[kind];
    const flagship = kind === e.flagshipKind;
    // vaisseau géant : quand la caméra passe à travers lui, il ne se dessine ni ne se clique plus
    const giant = isGiant(def);
    if (giant && giantHides(e, km, x, y, z, (buf[o + 6] & 0xffff) * ANG)) {
      e.screen[e.screen.length - 1].drawn = false;
      continue;
    }
    km.ensure(km.n + 1);
    // ouvrier de la Souche au travail (il creuse un forage, soigne ou aide un organe) : tourné vers son ouvrage, sans
    // rayon ; il pique du nez en cadence (voir plus bas)
    const digging = def.race === 1 && def.buildPower > 0 && (flags & UF.WORKING) !== 0;
    const workX = (buf[o + 8] & 0xfff) + 0.5;
    const workZ = ((buf[o + 8] >> 12) & 0xfff) + 0.5;
    const facing = digging && Math.hypot(workX - x, workZ - z) > 0.2 ? Math.atan2(workZ - z, workX - x) : (buf[o + 6] & 0xffff) * ANG;
    // chariot de convoi : ce que montre sa benne tient la place de l'angle de tourelle (il n'en a pas) ; collecteur des
    // Anciens : son débit
    const cart = kind === e.cartKind;
    const hull = hasHullShield(def.key);
    const turret = cart || collector || hull ? 0 : ((buf[o + 6] >>> 16) & 0xffff) * ANG;
    let bob = 0;
    // marche : la phase avance avec la distance parcourue, l'amplitude suit la vitesse
    let st = e.anim.get(id);
    if (!st || st.kind !== kind) {
      // (métamorphose : même identifiant, autre type)
      const was = st;
      e.anim.set(id, (st = { phase: (id % 7) * 0.9, torso: 0, seen: 0, kind }));
      // Cité des Anciens qui décolle ou se pose (elle change de sorte) : sa montée, sa plongée et sa phase continuent
      if (was && citeKey(def.key) && citeKey(e.data.units[was.kind ?? 0]?.key)) {
        st.pack = was.pack;
        st.packTick = was.packTick;
        st.lift = was.lift;
        st.sink = was.sink;
        st.quake = was.quake;
      }
      // apparu là où un œuf ou une chrysalide vient d'éclore : il en sort en grandissant
      const h = def.egg ? undefined : e.hatches.find((h) => Math.abs(h.x - x) < 0.4 && Math.abs(h.z - z) < 0.4);
      if (h) st.born = h.t0;
      // organisme qui entre en cocon : la chrysalide pousse à sa place
      else if (was && def.chrysalis) st.born = simT;
    }
    // saut de plus de 3 cases d'une image à l'autre (porte, anneaux, téléportation) : l'unité s'efface
    // là où elle était et émerge là où elle arrive
    if (st.lx !== undefined && st.seen === e.animFrame - 1 && Math.hypot(x - st.lx, z - (st.lz ?? z)) > 3) {
      st.warp = now;
      if (e.ghosts.length < 200) e.ghosts.push({ kind, col: col.clone(), x: st.lx, y, z: st.lz ?? z, facing: (buf[o + 6] & 0xffff) * ANG, t0: now, fwd: e.gateAt(st.lx, st.lz ?? z) ? 1 : 0 });
    }
    // chenilles : distance réellement parcourue à l'écran (position interpolée d'une image à l'autre)
    if (st.lx !== undefined && st.seen === e.animFrame - 1) {
      const moved = Math.hypot(x - st.lx, z - (st.lz ?? z));
      if (moved < 3) st.dist = (st.dist ?? 0) + moved;
    }
    st.lx = x;
    st.lz = z;
    st.seen = e.animFrame;
    if (modes) st.mode = modeH;
    const emerge = st.warp !== undefined ? Math.min(1, (now - st.warp) / 350) : 1;
    const per = Math.hypot(buf[o + 2] - buf[o + 4], buf[o + 3] - buf[o + 5]) / TILE; // cases par tick
    const vmax = Math.max(0.1, def.speed / 10); // cases par seconde
    const walk = Math.min(1, (per * 20) / vmax);
    // en vol, ou flottant sur l'eau : flottement qui vient avec l'allure lissée (immobile à l'arrêt)
    if (def.layer === Layer.Air || (def.layer === Layer.Hover && (def.altitude > 0 || y < e.map.waterLevel * HSCALE)) || (modes && modeH > 0)) {
      st.fly = approach(st.fly ?? 0, walk, dt, 1.2);
      bob = hoverBob(simT, id, st.fly);
    }
    // chenillard des Transhumants : déploiement (15 s) ou repli (10 s) ; stabilisateurs sortis de 0 à 1
    // (navette de recherche des Anciens : le bit 30 dit son exploration automatique, sans animation)
    // (collecteur des Anciens : le bit 29 dit qu'il est posé sur son gisement ; voir plus bas)
    const packing = def.key === "l_navette" || collector ? 0 : (buf[o + 1] >>> 29) & 1 ? 1 : (buf[o + 1] >>> 30) & 1 ? 2 : 0;
    if (packing !== (st.pack ?? 0)) {
      st.pack = packing;
      st.packTick = f.tick;
    }
    // (tourelle d'une Arche : 2 s et 1,5 s)
    const queen = def.key === "queen";
    // améliorations installées, et variante de l'unité (pièces dépareillées « si:vN », d'après son identifiant)
    const nVar = km.built.variants;
    const hasMod = nVar > 1 ? withVariant(modOf(id), variantOf(id, nVar)) : modOf(id);
    // chenillard attelé à l'Arche (bit 31) : son timon (pièces « si:attele »)
    const has = buf[o + 1] < 0 ? withTow(hasMod) : hasMod;
    // droïde roulant : passage progressif de la roue au déploiement (0 : roulé, 1 : déployé) ; il se déplie
    // pendant le délai de la simulation (bit 29, « se déploie » : ROLL_DEPLOY_TICKS, 0,6 s ; 0,3 s avec le
    // déploiement éclair du droïde nomade) et se replie en 0,3 s
    const depT = flags & UF.DEPLOYED || (buf[o + 1] >>> 29) & 1 ? 1 : 0;
    // (transport qui débarque : il se pose en KNEEL_TIME, le temps de la simulation, et repart de même ; le Porte-faix
    // s'agenouille, pour charger aussi, ou au bouton de sa fiche : sim rampe.rs)
    const lands = km.kneel > 0 || def.carry > 0;
    const depV = lands ? dt / KNEEL_TIME : depT > (st.dep ?? depT) ? dt / (has("t_droid_quick") ? 0.3 : 0.6) : dt / 0.3;
    st.dep = (st.dep ?? depT) + Math.max(-depV, Math.min(depV, depT - (st.dep ?? depT)));
    // (vérins rapides : deux fois moins long)
    const worm = def.key === "chasm_worm";
    const dune = def.key === "dune_worm";
    const tripod = def.key === "tripod";
    // Arche : stabilisateurs, volets en auvent et mât sortent quand elle se déploie (pivots « dep|… »)
    const ark = def.key === "ark";
    // tourelle mobile des Industriels : bras stabilisateurs (pivots « dep|… »), déploiement 4 s, repli 2 s
    const dturret = def.key === "deploy_turret";
    const packLen = queen ? 60 : worm ? (packing === 1 ? WORM_DIVE : WORM_RISE) : dune ? (packing === 1 ? DUNE_DIVE : DUNE_RISE) : tripod ? (packing === 1 ? TRIPOD_LEAVE : TRIPOD_UNFOLD) : dturret ? (packing === 1 ? TOURELLE_DEPLOY : TOURELLE_FOLD) : def.turret ? (packing === 1 ? 40 : 30) : ark ? (packing === 1 ? ARK_DEPLOY : ARK_FOLD) : (packing === 1 ? 300 : 200) / (packing && e.quickKeys.some(has) ? 2 : 1);
    const packT = packing ? Math.min(1, (f.tick - (st.packTick ?? f.tick) + alpha) / packLen) : 0;
    // animations décrites dans le modèle (pivots « dep|… ») : avancement 0 replié, 1 déployé
    // (transport : sa porte suit sa pose, `st.dep`, pendant qu'il se pose aussi ; le bit 29, qui la signale, n'est pas
    // ici un déploiement de chenillard : avec `packT`, la rampe restait fermée puis s'ouvrait d'un coup une fois posé)
    let depP = def.carry > 0 ? (st.dep ?? 0) : packing === 1 ? packT : packing === 2 ? 1 - packT : lands ? (st.dep ?? 0) : (def.turret || ark || dturret) && flags & UF.DEPLOYED ? 1 : 0;
    // Porte-faix qui débarque : les jambes plient, le ventre descend jusqu'au sol (pieds posés, à plat), puis la rampe
    // de la soute s'abaisse (pivot « dep|… » du modèle, sur la fin de l'avancement)
    const kneel = km.kneel > 0 ? smooth(st.dep ?? 0) * km.kneel : 0;
    bob -= kneel;
    // transport aérien qui débarque : il atterrit (son altitude descend jusqu'au sol), puis redécolle en repartant
    if (def.carry > 0 && def.layer === Layer.Air) bob -= smooth(st.dep ?? 0) * (def.altitude / TILE);
    // collecteur des Anciens posé sur son gisement (bit 29) : il descend s'y poser sur ses patins, et redécolle de même.
    // Sa hauteur `y` descend avec lui : le modèle, le cercle de sélection, la barre de vie et les autres repères qui
    // suivent sont dessinés au sol, sur le gisement, et non à son altitude de vol
    if (collector) {
      const v = dt / COLLECTOR_LAND_TIME;
      const tgt = (buf[o + 1] >>> 29) & 1;
      st.land = (st.land ?? tgt) + Math.max(-v, Math.min(v, tgt - (st.land ?? tgt)));
      y -= smooth(st.land) * (def.altitude / TILE);
    }
    // Cité des Anciens : elle monte d'un seul mouvement dès l'ordre de décoller, pendant que le sol tremble, puis
    // en vol jusqu'à son altitude ; elle descend en se posant (render/citeAnim.ts). Hauteur comptée depuis le sol
    // (la Cité en vol est déjà dessinée à son altitude). Le tremblement soulève de la poussière autour d'elle et
    // gronde (Entities.steps)
    if (citeKey(def.key)) {
      const since = f.tick - (st.packTick ?? -1e9) + alpha;
      const flying = def.key === "cite_vol";
      const lift = citeLift(flying, packing, since);
      st.lift = st.lift === undefined ? lift : liftStep(st.lift, lift, dt);
      bob += (st.lift - (flying ? 1 : 0)) * citeAlt(e.data.units);
      // plongée (bit 31) : elle s'enfonce sous l'eau en 8 s, et remonte de même
      st.sink = sinkStep(st.sink ?? (buf[o + 1] < 0 ? 1 : 0), buf[o + 1] < 0 ? 1 : 0, dt);
      bob -= smooth(st.sink) * CITE_SINK * unitSize(def);
      const q = citeTremor(packing, since);
      if (q > 0) {
        bob += Math.sin(simT * 53 + id) * 0.04 * q;
        const r0 = unitSize(def) * 0.45;
        if (dt > 0 && Math.random() < dt * 30 * q) {
          const a = Math.random() * Math.PI * 2;
          const r = r0 * (0.8 + 0.6 * Math.random());
          fx.dirt(x + Math.cos(a) * r, z + Math.sin(a) * r, 1 + 1.6 * q);
        }
        // un grondement toutes les 0,3 s, une seule fois par tick
        if (f.tick % 6 === 0 && st.quake !== f.tick && e.nSteps < e.steps.length) {
          st.quake = f.tick;
          const s = e.steps[e.nSteps++];
          s.x = x;
          s.z = z;
          s.w = 0.4 + 0.6 * q;
          s.metal = true;
        }
      }
    }
    // frappe ou tir (mâchoire, mât émetteur, mortier) : part au tick où l'unité tire ou mord
    if (flags & UF.FIRING && st.hitTick !== f.tick) {
      st.hitTick = f.tick;
      st.hit = simT;
      // morsure parmi d'autres armes (Béhémoth : griffes et dards) : les faux et la gueule ne partent qu'avec un coup
      // de griffes annoncé à sa portée (render/meleeStrike.ts)
      if (km.melee === undefined) km.melee = meleeGateOf(e.data, def, km.pivots.some((p) => p.strike !== null), TILE);
      if (km.melee && meleeStruck(e.melee, f.tick, km.melee, owner, x, z)) st.melee = simT;
    }
    // âge du coup pour les pièces de frappe et de morsure (unité gardée : le dernier coup au corps-à-corps)
    const strikeAge = simT - ((km.melee ? st.melee : st.hit) ?? -9);
    // jambes télescopiques : tout le modèle est rehaussé
    if (km.built.lift) for (const [k, h] of km.built.lift) if (has(k)) bob += h * km.scale;
    // jambes : la phase avance de π par demi-pas, dont la longueur vient de la hauteur des hanches (le pied en
    // appui reste posé : gait.ts) ; l'amplitude monte en marche et retombe à l'arrêt (pose de repos) ; le corps
    // descend un peu au bout du pas, pour que le pied en appui touche le sol. Sans jambes (roue du droïde) :
    // d'après la taille du modèle
    const hipY = km.hipY + bob;
    const stride = km.legs ? (km.splayed ? splayStride(hipY) : halfStride(hipY)) : Math.max(0.4, km.height * 0.7);
    st.phase += ((per * 20 * dt) / stride) * Math.PI;
    const amp = (st.amp = gaitAmp(st.amp ?? 0, per > GAIT_STILL, dt));
    // (pattes écartées : le pied en appui balaie à hauteur constante, le corps ne descend pas)
    if (amp > 0 && km.legs && !km.splayed) bob -= stanceDrop(hipY, legAngles(st.phase, 1, amp, LEG).hip);
    // jambes : le corps avance par poussées, au rythme des pieds posés, de part et d'autre de la position de la
    // simulation ; moins pour un bipède, pas du tout pour une petite unité rapide (gait.ts, stepSurge)
    const surge = amp > 0 && km.legs ? stepSurge(st.phase) * stride * amp * km.surge * surgeCadence((per * 20) / stride) : 0;
    // grande unité qui marche : à chaque pose de pied, poussière autour d'elle, grondement et secousse (relevés ici,
    // joués par le client : Entities.steps)
    const fall = footfalls(st.phase);
    if (km.legs && fall !== st.steps) {
      // (pas dans l'eau : le léviathan qui nage ne gronde pas)
      const w = st.steps !== undefined && amp > 0.5 && groundHeight(e.map, x, z) > e.map.waterLevel * HSCALE ? stepWeight(unitSize(def)) : 0;
      st.steps = fall;
      if (w > 0) {
        const r = (def.radius / TILE) * (0.7 + 0.3 * w);
        for (let k = 0; k < 3; k++) {
          const a = facing + (fall % 2 ? 0.6 : -0.6) + (k - 1) * 1.9 + Math.random() * 0.5;
          fx.dirt(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.6 + 1.6 * w);
        }
        if (e.nSteps < e.steps.length) {
          const s = e.steps[e.nSteps++];
          s.x = x;
          s.z = z;
          s.w = w;
          s.metal = def.race !== 1 && !def.key.startsWith("beast_");
        }
      }
    }
    tmpQ.setFromAxisAngle(UP, Math.PI / 2 - facing);
    // œuf de la Souche : il respire, s'agite avant d'éclore, puis ouvre ses lèvres (le temps restant tient
    // la place de l'angle de tourelle) ; organisme qui vient d'en sortir : il grandit
    let grow = 1;
    if (def.egg) {
      const pose = eggPose(((buf[o + 6] >>> 16) & 0xffff) + 1 - alpha, simT, id % 97);
      depP = pose.dep;
      grow = pose.scale;
      bob += pose.lift * km.height;
      if (pose.tilt !== 0) tmpQ.premultiply(tmpQ2.setFromAxisAngle(tmpV2.set(Math.cos(pose.axis), 0, Math.sin(pose.axis)), pose.tilt));
    } else if (def.chrysalis) {
      // chrysalide : elle bat de plus en plus vite en mûrissant, puis ses valves s'ouvrent (sa maturation, en ‰,
      // tient la place de l'angle de tourelle) ; endormie hors du terreau, elle respire à peine
      const m = (buf[o + 6] >>> 16) & 0xffff;
      const pose = chrysalisPose(m & 0x3ff, (m & CHRYSALIS_STILL) !== 0, simT, id % 97);
      depP = pose.dep;
      grow = pose.scale;
      bob += pose.lift * km.height;
      if (pose.tilt !== 0) tmpQ.premultiply(tmpQ2.setFromAxisAngle(tmpV2.set(Math.cos(pose.axis), 0, Math.sin(pose.axis)), pose.tilt));
      if (st.born !== undefined) {
        const age = Math.max(0, simT - st.born) / BIRTH_TIME;
        if (age >= 1) st.born = undefined;
        else grow *= birthScale(age);
      }
    } else if (st.born !== undefined) {
      const age = Math.max(0, simT - st.born) / BIRTH_TIME;
      if (age >= 1) st.born = undefined;
      else grow = birthScale(age);
    }
    // Reine enracinée : elle s'affaisse, des racines jaillissent autour d'elle (1 : enracinée)
    if (queen) {
      const rootK = packing === 1 ? packT : packing === 2 ? 1 - packT : flags & UF.DEPLOYED ? 1 : 0;
      if (rootK > 0) {
        bob -= 0.22 * rootK * km.height;
        queenRoots(e, x, y, z, rootK, km.height, cslot(owner));
      }
    }
    // tripode : il sort du cratère en se dressant (bit 30), ou s'élève dans le ciel en crachant des jets verts (bit 29)
    if (tripod && packing === 2) {
      bob -= (1 - smooth(packT)) * km.height * 0.85;
      grow *= 0.7 + 0.3 * packT;
    } else if (tripod && packing === 1) {
      bob += packT * packT * TRIPOD_LIFT;
      if (visible) fx.podLift(x, y + bob + km.height * 0.5, z, dt);
    }
    // mine IEM ou à charge creuse armée (camouflée, bit 27) : enfouie, seul son dôme dépasse
    if ((def.key === "emp_mine" || def.key === "t_shaped_mine") && (buf[o + 1] >>> 27) & 1) bob -= MINE_DEPTH * km.height;
    // machine paralysée (ions, impulsion) : arcs électriques qui crépitent
    if (flags & UF.STUNNED && visible) fx.stunned(x, y + bob, z, Math.max(0.5, (def.radius * 2) / TILE), dt);
    // parasitée par un ichneumon : larves lumineuses qui grouillent sur elle tant que la ponte court
    if (e.parasites.size > 0 && visible && e.parasites.has(id)) fx.parasite(x, y + bob, z, Math.max(0.5, (def.radius * 2) / TILE), dt);
    // Reine qui apprivoise un nid : elle se dresse et se balance, des spores volent de sa tête vers le nid
    if (queen && buf[o + 8] >>> 24 === ORDER_TAME && (!enemy || visible)) {
      const tx = (buf[o + 8] & 0xfff) + 0.5;
      const tz = ((buf[o + 8] >> 12) & 0xfff) + 0.5;
      if (Math.hypot(tx - x, tz - z) < TAME_SHOW) {
        const s = Math.sin(simT * 4);
        grow *= 1.03 + 0.03 * s;
        bob += (0.06 + 0.04 * s) * km.height;
        tmpQ.premultiply(tmpQ2.setFromAxisAngle(tmpV2.set(Math.cos(facing), 0, Math.sin(facing)), 0.07 * Math.sin(simT * 2.6)));
        if (dt > 0) fx.charm(x + Math.cos(facing) * km.height * 0.45, y + bob + km.height * 0.8, z + Math.sin(facing) * km.height * 0.45, tx, tz, dt);
      }
    }
    // ouvrier de la Souche au travail : il plonge la tête vers le sol en cadence (temps de la simulation, deux coups
    // par seconde), le corps se soulève un peu à chaque coup ; de la terre jaillit devant lui
    if (digging) {
      const beat = Math.max(0, Math.sin(simT * 12 + id));
      bob += beat * 0.06 * km.height;
      tmpQ.premultiply(tmpQ2.setFromAxisAngle(tmpV2.set(-Math.sin(facing), 0, Math.cos(facing)), -0.32 * beat));
      if (dt > 0 && Math.random() < dt * 3) fx.dirt(x + Math.cos(facing) * 0.55, z + Math.sin(facing) * 0.55, 0.3);
    }
    // fouisseur enterré : seules les épines de son dos dépassent ; la terre vole quand il s'enterre ou surgit
    // (Chimère aux griffes fouisseuses : de même, seuls ses piquants et son échine dépassent)
    if (def.key === "burrower" || def.key === "chimera") {
      bob -= (st.dep ?? 0) * km.height * BURIED_DEPTH;
      if (Math.abs(depT - (st.dep ?? 0)) > 0.02 && Math.random() < dt * 20) fx.dirt(x, z, 0.8);
    }
    // ver-gouffre : il plonge la tête la première (la tête bascule dans le sol, puis le corps s'enfonce) et remonte en
    // sens inverse (le corps sort, puis la tête se dresse) ; sous terre, seuls les arceaux et les épines du dos
    // dépassent, et la terre se soulève sur son passage
    let wormPitch = 0;
    if (worm) {
      const under = packing === 1 ? packT : packing === 2 ? 1 - packT : flags & UF.DEPLOYED ? 1 : 0;
      wormPitch = smooth(Math.min(1, under / 0.6)) * WORM_PITCH;
      bob -= smooth(Math.max(0, (under - 0.3) / 0.7)) * WORM_SINK * km.scale * grow;
      // remontée : la tête dépasse la verticale puis revient (fin de la remontée)
      if (packing === 2 && packT > 0.7) wormPitch -= 0.3 * Math.sin((Math.PI * (packT - 0.7)) / 0.3);
      if (under === 0) {
        // morsure : la tête s'abat sur la proie ; à l'arrêt, le corps respire lentement
        wormPitch += 0.45 * strikePhase(simT - (st.hit ?? -9), 1.1);
        if (walk < 0.05) grow *= 1 + 0.014 * Math.sin(simT * 1.6 + id);
      }
      if (dt > 0) {
        const hx = x + Math.cos(facing) * 2.4 * km.scale, hz = z + Math.sin(facing) * 2.4 * km.scale;
        if (packing && Math.random() < dt * 50) {
          // gerbe de terre le long du corps, plus haute à la tête
          const k = Math.random();
          fx.dirt(x + (hx - x) * k, z + (hz - z) * k, 1.4 + 1.2 * k);
        } else if (under === 1 && walk > 0.05 && Math.random() < dt * 14) {
          // sillon : la terre se soulève devant la tête et retombe le long du corps
          const k = Math.random() * 1.6 - 0.6;
          fx.dirt(x + (hx - x) * k, z + (hz - z) * k, 1.1);
        }
      }
    }
    // ver des dunes : il crève le sable en se dressant (remontée), se balance lentement dehors, puis s'enfonce tout
    // droit (plongée) ; le sable jaillit tout autour pendant qu'il monte ou descend
    if (dune) {
      const under = packing === 1 ? packT : packing === 2 ? 1 - packT : 0;
      bob -= smooth(under) * km.height * 1.05;
      const side = tmpV2.set(-Math.sin(facing), 0, Math.cos(facing));
      tmpQ.premultiply(tmpQ2.setFromAxisAngle(side, under === 0 ? 0.05 * Math.sin(simT * 1.3 + id) : -0.25 * under));
      if (dt > 0 && packing && Math.random() < dt * 40) {
        const a = Math.random() * Math.PI * 2;
        const d = (0.4 + Math.random() * 0.8) * (def.radius / TILE);
        fx.dirt(x + Math.cos(a) * d, z + Math.sin(a) * d, 2.4);
      }
    }
    // sortie de sa source (usine, couveuse, atelier, transport qui débarque…) : elle part du fond de la source, suit
    // son chemin de sortie, puis rejoint sa place ; avant son tour, elle attend cachée (sorties.ts)
    // pieds sur le relief : corps incliné selon la pente, pattes à cheville qui descendent à la relève (render/footing.ts)
    const fp = km.legs ? footprint(km.built) : null;
    const onGround = fp !== null && def.layer === Layer.Land && !e.emerging.has(id);
    const tilt = fp ? bodyTilt(st, e.map, fp, x, z, facing, km.scale * grow, dt, onGround) : null;
    const dip = onGround && fp.ik ? splayDip(st.phase, amp, hipY) : 0;
    bob -= dip;
    let px = x + Math.cos(facing) * surge;
    let py = y + bob;
    let pz = z + Math.sin(facing) * surge;
    let exitK = 1;
    const em = e.emerging.size ? e.emerging.get(id) : undefined;
    if (em) {
      END.x = px;
      END.y = py;
      END.z = pz;
      if (em.dur < 0) {
        em.egg = !!def.egg;
        if (def.factory === FACTORY_EXP && em.door && !em.door.unit) em.from = padFit(unitSize(def));
        em.dur = exitTime(pathLength(em.pts, END), def.speed / 10, em.egg);
        em.delay = em.rank * (em.egg ? EGG_GAP : EXIT_GAP);
        if (em.door) em.door.t1 = Math.max(em.door.t1, em.t0 + em.delay + em.dur * 0.75);
      }
      const pose = isBerthed(em) ? launchPose(em, em.berth.host, simT, END, facing, POSE) : emergePose(em, simT, END, POSE);
      if (!pose) e.emerging.delete(id);
      else {
        px = pose.x;
        py = pose.y;
        pz = pose.z;
        exitK = pose.waiting ? 0.001 : pose.scale;
        // ponte : la bouche lâche une gerbe de sève quand l'œuf en sort (au passage de l'ouverture, deuxième point)
        if (em.egg && !pose.waiting && !em.splash && visible && em.pts.length >= 6) {
          em.splash = true;
          fx.hatch(em.pts[3], em.pts[4] - 0.3 * 0.4, em.pts[5], 0.4);
        }
        if (!def.egg && !Number.isNaN(pose.dir)) tmpQ.setFromAxisAngle(UP, Math.PI / 2 - pose.dir);
      }
    }
    // avion, navire : roulis, assiette, houle ; fûts qui visent en hauteur (vehicles.ts)
    vehicleBody(e.data, def, f, id, kind, km.aim, x, z, py, def.layer === Layer.Air ? py - Math.max(groundHeight(e.map, px, pz), e.map.waterLevel * HSCALE) : 0, facing, per, walk, dt, simT, tmpQ, VEH);
    py += VEH.dy;
    st.owner = owner;
    st.face = facing;
    st.ly = y + bob;
    if (citeKey(def.key) && owner < e.citeId.length) {
      e.citeLy[owner] = st.ly;
      e.citeScale[owner] = km.scale;
      // chantier de bâtiment sur une dalle : monté comme les autres chantiers (entities/citeSites.ts)
      drawCiteSite(e, ctx, id, x, z, facing, st.ly, km, col);
    }
    // portes du modèle (« porte|… ») : ouvertes quand une unité en sort ou y monte
    const doorK = km.hasDoor && e.doors.length ? doorAt(e.doors, kind, true, x, z, simT, 3) : 0;
    // Chimère et son cocon : taille selon le nombre de sacrifiés (cinq : la taille du modèle ; trois : 86 %)
    const chim = def.key === "chimera" || def.key === "chimera_cocoon" ? chimeraScale(e.modViews.get(id)?.n ?? 5) : 1;
    const sc = km.scale * (0.05 + 0.95 * emerge) * grow * exitK * chim;
    // les origines des pivots sont à l'échelle du modèle : elles suivent l'unité quand elle grandit
    const og = sc / km.scale;
    if (tilt) tmpQ.premultiply(tiltQuat(facing, tilt, tmpQ3));
    tmpM.compose(tmpV.set(px, py, pz), tmpQ, tmpS.set(sc, sc, sc));
    km.body!.mesh.setMatrixAt(km.n, tmpM);
    setTeamColor(km.body!, km.n, emerge < 1 ? tmpC.copy(col).lerp(GHOST_TINT, 1 - emerge) : col);
    if (hull) drawHullShield(e, kind, km, st, buf[o + 6], flags, tmpM, col, simT);
    if (flagship) drawFlagship(e, kind, id, km, st, tmpM, px, py, pz, facing, sc, col, simT);
    if (cart && buf[o + 6] >>> 16 !== 0) cartLoad(e, tmpM, buf[o + 6] >>> 16, sc);
    // haut du corps : il tourne vers sa cible à vitesse limitée (au plus 6 radians par seconde)
    const aim = flags & UF.IDLE && !(flags & UF.FIRING) && turret === 0 ? 0 : facing - turret;
    let dA = Math.atan2(Math.sin(aim - st.torso), Math.cos(aim - st.torso));
    dA = Math.max(-6 * dt, Math.min(6 * dt, dA));
    st.torso += dA;
    // bipède : torse à contre-temps des hanches, bras, tête, recul du buste au tir, respiration (render/bipedRig.ts)
    const rig = km.legs ? bipedRig(km.built) : null;
    if (rig) bipedFrame(rig, st, st.phase, amp, simT - (st.hit ?? -9), aim, st.torso, dt, sc);
    // sulfateuse : le barillet accélère tant que l'arme a une cible, ralentit sans (render/barillet.ts)
    if (km.barrel) {
      if (km.spinW === undefined) km.spinW = spinWeaponOf(e.data, def);
      if (km.spinW) {
        st.spinV = barrelSpin(st.spinV ?? 0, (flags & UF.CHARGING) !== 0, dt, km.spinW);
        st.spinA = barrelAngle(st.spinA ?? 0, st.spinV, dt, km.spinW);
      }
    }
    // grande unité : la pièce d'un composant détruit n'est plus là (entities/pieces.ts)
    const parts = e.parts[kind];
    const view = parts ? e.modViews.get(id) : undefined;
    const lost = view?.down ?? 0;
    for (let pi = 0; pi < km.pivots.length; pi++) {
      const p = km.pivots[pi];
      const role = rig ? rig.roles[pi] : 0;
      // pièce d'une amélioration qui n'est pas installée : pas dessinée
      if (!condShown(p.cond, has)) continue;
      const at = p.cond ? p.n++ : km.n;
      // la tourelle tourne vers sa cible ; les rotors tournent en continu ; les jambes se balancent
      tmpM2.makeTranslation(p.origin.x * og, p.origin.y * og, p.origin.z * og);
      if (p.wave !== 0) {
        // ondulation : chaque anneau se décale sur le côté et s'oriente le long de la vague, avec un retard
        // croissant vers la queue (la tête, anneau 1, bouge à peine)
        const ph = now / 260 - p.wave * 0.9;
        const amp = Math.min(1, (p.wave - 1) * 0.35) * 0.45 * sc;
        tmpM2.multiply(tmpM3.makeTranslation(Math.sin(ph) * amp, Math.sin(ph * 0.5 + p.wave) * amp * 0.25, 0));
        tmpM2.multiply(tmpM3.makeRotationY(Math.cos(ph) * 0.35 * Math.min(1, (p.wave - 1) * 0.35)));
      } else if (p.strike) {
        // pièce qui frappe : portée par le haut du corps, elle tourne autour de son origine au moment du coup
        const t0 = km.turretAt;
        tmpM2.makeTranslation(t0.x * og, t0.y * og, t0.z * og).multiply(tmpM3.makeRotationY(st.torso)).multiply(tmpM3.makeTranslation((p.origin.x - t0.x) * og, (p.origin.y - t0.y) * og, (p.origin.z - t0.z) * og));
        const a = p.strike.rad * strikePhase(strikeAge, strikeTime(def.tier));
        tmpM2.multiply(strikeRotation(tmpM3, p.strike, a));
      } else if (p.recoil) {
        // canon qui recule : il vise avec sa tourelle (son origine est sur l'axe de celle-ci), part en arrière au
        // tir et revient en batterie
        tmpM2.multiply(tmpM3.makeRotationY(st.torso));
        if (VEH.slot >= 0) unitGunAim(tmpM2, p, VEH.slot, og);
        const k = recoilPhase(simT - (st.hit ?? -9), p.recoil.T) * sc;
        if (k > 0) tmpM2.multiply(tmpM3.makeTranslation(p.recoil.x * k, p.recoil.y * k, p.recoil.z * k));
      } else if (p.bite) {
        // mâchoire ou mandibule : elle s'ouvre au tir ou à la morsure, puis se referme d'un coup sec (render/creatures.ts)
        biteMatrix(tmpM2, p.bite, p.origin, km.turretAt, st.torso, bitePhase(strikeAge, km.melee ? strikeTime(def.tier) : BITE_TIME), og);
      } else if (p.breath) {
        // ventre ou sac qui respire, chaque unité à son rythme ; poche ou outre qui bat comme un cœur (render/creatures.ts)
        const b = p.pulse ? pulseScale(simT, id) : breathScale(simT, id);
        tmpM2.multiply(tmpM3.makeScale(b, b, b));
      } else if (p.wheel > 0) {
        // roue : elle tourne avec la distance parcourue
        tmpM2.multiply(tmpM3.makeRotationX(wheelAngle(st.dist ?? 0, p.wheel * sc)));
      } else if (p.splay) {
        // patte écartée : la hanche balaie autour de la verticale et lève la patte pendant le retour ; le genou,
        // porté par elle, s'ouvre et relève la pointe ; patte à cheville : pose tirée du pied visé (render/splayLegs.ts)
        tmpM2.identity();
        splayAngles(st.phase, p.leg, amp, SPLAY);
        splayMatrix(tmpM2, p.origin, p.hip, p.splay, SPLAY, og, p.knee, onGround && p.splay.ik ? footLift(p.splay.ik, SPLAY, tmpM, sc, e.map, y, py, dip) : 0);
      } else if (p.leg !== 0) {
        // jambes opposées (gauche / droite, avant / arrière) : la cuisse tourne à la hanche ; le tibia (pivot
        // « genou… ») est porté par elle et plie au genou ; la cheville (« cheville… »), portée par le tibia, garde
        // la semelle à plat (render/legChain.ts)
        legAngles(st.phase, p.leg, amp, LEG);
        LEG.ankle = rig ? anklePeel(st.phase, p.leg, amp) : 0;
        if (kneel > 0 && p.fold) {
          legFold(p.fold, kneel / km.scale, FOLD);
          LEG.hip += FOLD.hip;
          LEG.knee += FOLD.knee;
        }
        legMatrix(tmpM2, p.origin, p.hip, p.knee, LEG, og);
      } else if (p.mode === 1) {
        // boule du droïde : elle roule (un tour par circonférence parcourue)
        tmpM2.multiply(tmpM3.makeRotationX(st.phase * 0.9));
      } else if (p.mode === 2) {
        // pattes du droïde : elles se déplient depuis le centre
      } else if (p.door) {
        // porte (« porte|… ») : ouverte pendant qu'une unité sort ou monte à bord
        tmpM2.multiply(doorMatrix(p.door, doorK, sc));
      } else if (p.dep) {
        // déploiement décrit dans le modèle (rotations autour de l'origine du pivot, puis décalages)
        tmpM2.multiply(depMatrix(p.dep, depP, sc));
      } else if (p.slide > 0) {
        // crampons de chenille : ils avancent avec la distance parcourue, d'un pas par période (brin supérieur)
        tmpM2.multiply(tmpM3.makeTranslation(0, 0, ((((st.dist ?? 0) / Math.max(1e-6, sc)) % p.slide) - p.slide / 2) * sc));
      } else if (p.veh && VEH.slot >= 0) vehiclePivot(tmpM2, p, VEH.slot, st.torso, sc, og);
      else if (role >= ROLE_ARM_D) {
        // bras ou tête d'un bipède : portés par le torse, ils se balancent ou tournent sur eux-mêmes
        const arm = p.barrel ?? p.origin;
        limbMatrix(tmpM2, role, arm.x * og, arm.y * og, arm.z * og, rig!.torso.x * sc, rig!.torso.y * sc, rig!.torso.z * sc, st.torso, BIPED_POSE);
        // barillet de sulfateuse : porté par son bras, il tourne sur son axe
        if (p.barrel) tmpM2.multiply(tmpM3.makeTranslation((p.origin.x - arm.x) * og, (p.origin.y - arm.y) * og, (p.origin.z - arm.z) * og)).multiply(tmpM3.makeRotationZ(st.spinA ?? 0));
      } else if (p.slab >= 0) {
        // tête d'une tourelle de dalle de la Cité : elle vise la cible de sa tourelle (render/slabTurn.ts)
        tmpM2.multiply(tmpM3.makeRotationY(e.slabTurns.get(owner, p.slab)));
      } else if (!p.fixed) tmpM2.multiply(tmpM3.makeRotationY(p.spin ? (simT * 1000) / (p.cond ? 400 : 80) : st.torso));
      // haut du corps d'un bipède : il penche, tourne, recule au tir et respire autour de la taille
      if (role > 0) tmpM2.premultiply(UPPER);
      // ver-gouffre qui plonge ou remonte : la tête bascule vers l'avant, dans le sol
      // (son pivot est haut sur le cou : la tête descend aussi, pour s'enfoncer avec le reste du corps)
      if (p.tur && wormPitch !== 0) tmpM2.premultiply(tmpM3.makeTranslation(0, -WORM_DROP * Math.max(0, wormPitch / WORM_PITCH) * km.scale * og, 0)).multiply(tmpM3.makeRotationX(wormPitch));
      // droïde : la boule rentre quand il se déploie, les pièces déployées sortent
      const dep = st.dep ?? 0;
      const vis = p.mode === 1 ? Math.max(0.001, 1 - dep) : p.mode === 2 || p.mode === 3 ? Math.max(0.001, dep) : p.part !== 0 && (lost & p.part) === p.part ? 0.001 : 1;
      tmpM2.scale(tmpS.set(sc * vis, sc * vis, sc * vis));
      const base = PIV_BASE.copy(tmpM);
      base.scale(tmpS.set(1 / sc, 1 / sc, 1 / sc));
      base.multiply(tmpM2);
      p.tm.mesh.setMatrixAt(at, base);
      setTeamColor(p.tm, at, col);
    }
    km.n++;
    const hp = buf[o + 7];
    // vétérance : niveau 0 à 5 (+10 % de points de vie par niveau)
    const lvl = (buf[o + 1] >>> 24) & 7;
    const frac = Math.max(0, Math.min(1, hp / ((def.hp * (100 + 10 * lvl)) / 100)));
    // grosse unité endommagée : fumée, puis foyers qui s'allument un à un (places fixes, tirées de son identifiant ; vaisseau géant :
    // sur le dessus de sa coque, dont le corps est encore en `tmpM`) ; composants détruits ou visés
    if (frac < 0.4 && def.radius >= 200) fx.burning(id, x, y, z, km.height, def.radius / TILE, 1 - frac / 0.4, dt, giant ? e.hulls.spotsOf(kind, km, tmpM) : undefined);
    if (parts && view) drawParts(e, km, parts, view, tmpM, st.torso, dt);
    const r = Math.max(0.5, e.unitRadius(kind, id) / TILE + 0.15);
    if (giant) {
      if (selected.has(id)) giantRing(e, x, y, z, r, enemy);
    } else if (selected.has(id) && rings < 4000) {
      tmpM.compose(tmpV.set(x, y + 0.05, z), tmpQ.identity(), tmpS.set(r, 1, r));
      e.rings.setMatrixAt(rings, tmpM);
      e.rings.setColorAt(rings, enemy ? tmpC.setRGB(1, 0.3, 0.3) : tmpC.setRGB(0.5, 1, 0.6));
      rings++;
      // dalle de la Cité choisie en sous-sélection : son propre cercle, plus fin et doré, posé sur la dalle
      const sub = e.sub;
      if (sub && sub.host === id && sub.kind === "dalle" && citeKey(def.key) && e.subRings.count < e.subRings.instanceMatrix.count) {
        // centre de la dalle : même calcul que slabCenter (game/subSelect.ts), sans objet par image
        const at = slabPlace(sub.index);
        const a = (at.angle * Math.PI) / 180;
        const lx = at.dist * Math.sin(a);
        const lz = at.dist * Math.cos(a);
        const th = Math.PI / 2 - facing;
        const sx = x + (lx * Math.cos(th) + lz * Math.sin(th)) * km.scale;
        const sz = z + (-lx * Math.sin(th) + lz * Math.cos(th)) * km.scale;
        const sr = at.radius * km.scale * 1.12;
        tmpM.compose(tmpV.set(sx, (st.ly ?? y) + SLAB_TOP * km.scale + 0.05, sz), tmpQ.identity(), tmpS.set(sr, 1, sr));
        e.subRings.setMatrixAt(e.subRings.count++, tmpM);
      }
    }
    if (lvl > 0 && !enemy && nr + lvl <= 3000) {
      // losanges dorés au-dessus de l'unité
      const sz = Math.max(0.22, Math.min(0.6, iconScale * 0.25));
      for (let k = 0; k < lvl; k++) {
        tmpM.compose(tmpV.set(x + (k - (lvl - 1) / 2) * sz * 1.25, y + 1.45 + r * 0.6, z + r), camQ, tmpS.set(sz, sz, sz));
        e.ranks.setMatrixAt(nr++, tmpM);
      }
    }
    // Cité des Anciens : sa bulle (charge et niveau), montrée sous sa propre barre de vie (pas sur ses dalles) ; vaisseau
    // amiral : son bouclier, de même
    const cite = citeKey(def.key);
    const blue = cite || flagship;
    const bubble = cite ? citeBubbleOf(e, ctx, owner, CITE_BUB) : flagship && flagshipShield(e, id, CITE_BUB);
    if ((selected.has(id) || frac < 0.999 || (blue && (!bubble || CITE_BUB.charge < 0.999))) && bars < 5895) {
      // (9 cases au plus : au-delà, celle d'un vaisseau géant le barrerait de part en part)
      const wdt = Math.max(0.8, Math.min(9, r * 1.6));
      tmpM.compose(tmpV.set(x, y + 1.2 + r * 0.6, z + r), tmpQ.identity(), tmpS.set(wdt, 1, 1));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, tmpC.setRGB(0.1, 0.1, 0.1));
      bars++;
      tmpM.compose(tmpV.set(x - (wdt * (1 - frac)) / 2, y + 1.22 + r * 0.6, z + r), tmpQ.identity(), tmpS.set(wdt * frac, 1, 0.8));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, tmpC.setRGB(1 - frac, 0.25 + frac * 0.7, 0.2));
      bars++;
      if (blue) {
        // barre bleue juste sous la barre de vie (vide : bulle percée), un carré par niveau à sa gauche
        const k = bubble ? CITE_BUB.charge : 0;
        const yb = y + 1.03 + r * 0.6;
        tmpM.compose(tmpV.set(x, yb, z + r), tmpQ.identity(), tmpS.set(wdt, 1, 0.8));
        e.bars.setMatrixAt(bars, tmpM);
        e.bars.setColorAt(bars, tmpC.setRGB(0.05, 0.09, 0.16));
        bars++;
        tmpM.compose(tmpV.set(x - (wdt * (1 - k)) / 2, yb + 0.02, z + r), tmpQ.identity(), tmpS.set(wdt * k, 1, 0.6));
        e.bars.setMatrixAt(bars, tmpM);
        e.bars.setColorAt(bars, tmpC.setRGB(0.35, 0.78, 1));
        bars++;
        const lv = bubble ? CITE_BUB.level : 0;
        for (let n = 0; n < lv; n++) {
          tmpM.compose(tmpV.set(x - wdt / 2 - 0.14 - n * 0.16, yb + 0.02, z + r), tmpQ.identity(), tmpS.set(0.11, 1, 0.9));
          e.bars.setMatrixAt(bars, tmpM);
          e.bars.setColorAt(bars, tmpC.setRGB(0.55, 0.88, 1));
          bars++;
        }
      }
    }
    // chrysalide de notre équipe : barre de maturation sous la barre de vie (vert acide ; grise quand elle dort ou
    // attend de la sève)
    if (def.chrysalis && !enemy && bars < 5900) {
      const m = (buf[o + 6] >>> 16) & 0xffff;
      const k = Math.min(1, (m & 0x3ff) / 1000);
      const wdt = Math.max(0.8, r * 1.6);
      const yb = y + 1.05 + r * 0.6;
      tmpM.compose(tmpV.set(x, yb, z + r), tmpQ.identity(), tmpS.set(wdt, 1, 0.8));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, tmpC.setRGB(0.08, 0.06, 0.1));
      bars++;
      tmpM.compose(tmpV.set(x - (wdt * (1 - k)) / 2, yb + 0.02, z + r), tmpQ.identity(), tmpS.set(wdt * k, 1, 0.6));
      e.bars.setMatrixAt(bars, tmpM);
      e.bars.setColorAt(bars, m & CHRYSALIS_STILL ? tmpC.setRGB(0.45, 0.45, 0.42) : tmpC.setRGB(0.55, 1, 0.2));
      bars++;
    }
    // rayon de construction des ingénieurs (pas de la Souche : ses ouvriers travaillent sur place, voir plus haut)
    if (flags & UF.WORKING && !digging) {
      const aux = buf[o + 8];
      const tx = (aux & 0xfff) + 0.5;
      const tz = ((aux >> 12) & 0xfff) + 0.5;
      if (aux >>> 24 === ORDER_STUDY) {
        // navette de recherche des Anciens : faisceau d'étude sur l'artefact (render/studyBeam.ts)
        e.studyBeams.add(x, y, z, tx, groundHeight(e.map, tx, tz), tz, simT, id % 17);
      } else if (collector) {
        // collecteur des Anciens : son transfert vers la Cité est dessiné par render/transfer.ts (plus haut)
      } else if (aux >>> 24 === ORDER_HARVEST) {
        // récolte du commandant : rayon d'extraction orangé vers le gisement, fonderie dorsale allumée
        if (Math.random() < 0.35) e.addBeam(new THREE.Vector3(x, y + 0.5, z), new THREE.Vector3(tx + (Math.random() - 0.5) * 1.4, groundHeight(e.map, tx, tz) + 0.1, tz + (Math.random() - 0.5) * 1.4), 0xff8a2a, 0.14);
        // bouche du four (modèle : 0, 1,32, -0,78) et cheminées du sac dorsal (2,7, -0,66), vers l'arrière
        const fwx = Math.cos(facing) * km.scale;
        const fwz = Math.sin(facing) * km.scale;
        fx.smelting(x - fwx * 0.78, y + 1.32 * km.scale, z - fwz * 0.78, x - fwx * 0.66, y + 2.7 * km.scale, z - fwz * 0.66, tx, tz, dt);
      } else if (Math.random() < 0.5) e.addBeam(new THREE.Vector3(x, y + 0.6, z), new THREE.Vector3(tx + (Math.random() - 0.5), groundHeight(e.map, tx, tz) + 0.5, tz + (Math.random() - 0.5)), 0x7df9ff, 0.12);
    }
  }
  ctx.rings = rings;
  ctx.bars = bars;
  ctx.nr = nr;
}

/** Racines d'une Reine enracinée : six grosses racines sortent du sol autour d'elle et y replongent. */
function queenRoots(e: Entities, x: number, y: number, z: number, k: number, height: number, slot: number): void {
  const seg = e.rootSeg;
  if (!seg) return;
  for (let i = 0; i < 6; i++) {
    seg.ensure(seg.n + 1);
    const a = (i / 6) * Math.PI * 2 + 0.35;
    // longues et minces, la pointe piquée dans le sol (inclinées) ; elles montent du sol en grandissant
    const len = seg.scale * height * (2.5 + (i % 2) * 0.6);
    const thick = seg.scale * height * 0.85;
    tmpQ2.setFromAxisAngle(UP, a).multiply(tmpQ3.setFromAxisAngle(ZAXIS, -0.2));
    tmpM2.compose(tmpV.set(x, y + (0.2 - 0.6 * (1 - k)) * height, z), tmpQ2, tmpS.set(len * (0.35 + 0.65 * k), thick, thick));
    seg.body!.mesh.setMatrixAt(seg.n, tmpM2);
    setTeamColor(seg.body!, seg.n, e.teamColors[slot]);
    seg.n++;
  }
}

/** Unités qui viennent de disparaître d'ici (porte, anneaux, téléportation). */
export function drawGhosts(e: Entities, ctx: FrameCtx): void {
  const { now } = ctx;
  // ----- fantômes : unités qui viennent de passer une porte ou des anneaux ; elles s'effacent sur place
  // (dans une porte : en avançant dans l'horizon) -----
  e.ghosts = e.ghosts.filter((g) => now - g.t0 < 350);
  for (const g of e.ghosts) {
    const t = (now - g.t0) / 350;
    const km = e.unitMeshes[g.kind];
    km.ensure(km.n + 1);
    const sc = km.scale * (1 - t * 0.95);
    const adv = g.fwd * t * 0.9;
    tmpQ.setFromAxisAngle(UP, Math.PI / 2 - g.facing);
    tmpM.compose(tmpV.set(g.x + Math.cos(g.facing) * adv, g.y, g.z + Math.sin(g.facing) * adv), tmpQ, tmpS.set(sc, sc, sc));
    km.body!.mesh.setMatrixAt(km.n, tmpM);
    const c = tmpC.copy(g.col).lerp(GHOST_TINT, t);
    setTeamColor(km.body!, km.n, c);
    for (const p of km.pivots) {
      if (p.cond?.on) continue;
      const at = p.cond ? p.n++ : km.n;
      tmpM2.makeTranslation(p.origin.x, p.origin.y, p.origin.z).scale(tmpS.set(sc, sc, sc));
      const base = PIV_BASE.copy(tmpM);
      base.scale(tmpS.set(1 / sc, 1 / sc, 1 / sc));
      base.multiply(tmpM2);
      p.tm.mesh.setMatrixAt(at, base);
      setTeamColor(p.tm, at, c);
    }
    km.n++;
  }
}

/**
 * Unités qui montent à bord (disparues de l'image) : dessinées de leur place jusqu'au fond de leur transport, par son
 * chemin de sortie pris à l'envers (sorties.ts) ; oubli des sorties, entrées et portes passées.
 */
export function drawBoarding(e: Entities, ctx: FrameCtx): void {
  const { strategic, cslot, simT, vx0, vz0, vx1, vz1 } = ctx;
  // (une entrée datée de plus de deux secondes dans le futur vient d'une partie précédente)
  if (e.boarding.length) e.boarding = e.boarding.filter((b) => simT - b.t0 < b.dur && simT - b.t0 > -2);
  if (e.doors.length) e.doors = e.doors.filter((d) => doorLive(d, simT));
  if (e.emerging.size) for (const [id, em] of e.emerging) if (simT - em.t0 > 8 || simT - em.t0 < -2) e.emerging.delete(id);
  if (strategic) return;
  for (const b of e.boarding) {
    const pose = isBerthed(b) ? dockPose(b, b.berth.host, simT, POSE) : boardPose(b, simT, POSE);
    // (en altitude, il se voit de plus loin)
    const edge = 4 + Math.max(0, pose?.y ?? 0);
    if (!pose || pose.x < vx0 - edge || pose.x > vx1 + edge || pose.z < vz0 - edge || pose.z > vz1 + edge) continue;
    const km = e.unitMeshes[b.kind];
    if (!km) continue;
    const sc = km.scale;
    tmpQ.setFromAxisAngle(UP, Math.PI / 2 - (Number.isNaN(pose.dir) ? b.facing : pose.dir));
    addStill(km, tmpM.compose(tmpV.set(pose.x, pose.y, pose.z), tmpQ, tmpS.set(sc, sc, sc)), sc, e.teamColors[cslot(b.owner)]);
  }
}

/** Coques vides des œufs éclos (et oubli des éclosions passées). */
export function drawHusks(e: Entities, ctx: FrameCtx): void {
  const { strategic, cslot, simT, vx0, vz0, vx1, vz1 } = ctx;
  // ----- coques vides des œufs éclos : les lèvres s'affaissent, le cœur s'éteint, elles rentrent dans le sol -----
  // (une entrée datée de plus d'une seconde dans le futur vient d'une partie précédente)
  e.hatches = e.hatches.filter((h) => simT - h.t0 < 1 && simT - h.t0 > -1);
  e.husks = e.husks.filter((h) => simT - h.t0 < HUSK_LIFE && simT - h.t0 > -1);
  if (!strategic) {
    for (const h of e.husks) {
      if (h.x < vx0 - 4 || h.x > vx1 + 4 || h.z < vz0 - 4 || h.z > vz1 + 4) continue;
      const pose = huskPose(Math.max(0, simT - h.t0));
      const km = e.unitMeshes[h.kind];
      km.ensure(km.n + 1);
      const sc = km.scale * pose.scale;
      const col = e.teamColors[cslot(h.owner)];
      tmpQ.setFromAxisAngle(UP, Math.PI / 2 - h.facing);
      tmpM.compose(tmpV.set(h.x, e.unitHeight(h.kind, h.x, h.z) - pose.sink * km.height, h.z), tmpQ, tmpS.set(sc, sc, sc));
      km.body!.mesh.setMatrixAt(km.n, tmpM);
      setTeamColor(km.body!, km.n, col);
      for (const p of km.pivots) {
        tmpM2.makeTranslation(p.origin.x * pose.scale, p.origin.y * pose.scale, p.origin.z * pose.scale);
        if (p.dep) tmpM2.multiply(depMatrix(p.dep, pose.dep, sc));
        tmpM2.scale(tmpS.set(sc, sc, sc));
        const base = PIV_BASE.copy(tmpM);
        base.scale(tmpS.set(1 / sc, 1 / sc, 1 / sc));
        base.multiply(tmpM2);
        p.tm.mesh.setMatrixAt(km.n, base);
        setTeamColor(p.tm, km.n, col);
      }
      km.n++;
    }
  }
}

/** Relève un chariot de convoi chargé (`load` : objet | places remplies << 8) : la passe des objets dessine son
 * chargement dans la benne (cargo.ts, drawItems). */
function cartLoad(e: Entities, m: THREE.Matrix4, load: number, scale: number): void {
  let r = e.cartLoads[e.nCartLoads];
  if (!r) e.cartLoads.push((r = { m: new THREE.Matrix4(), item: 0, n: 0, scale: 1 }));
  r.m.copy(m);
  r.item = load & 0xff;
  r.n = (load >> 8) & 0xff;
  r.scale = scale;
  e.nCartLoads++;
}
