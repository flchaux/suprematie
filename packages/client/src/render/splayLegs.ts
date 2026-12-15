// Pattes écartées (araignée) : réglage tiré du modèle (axe de levée, balayage) et matrice d'un pivot « patte… »,
// « pgenou… » ou « pcheville… » à une pose donnée. Partagé par le jeu (render/entities/units.ts), le visualiseur en
// ligne (src/visualiseur/animate.ts) et l'outil de capture (tools/viewer). Règles du pas : render/gait.ts.
import * as THREE from "three/webgpu";
import { parseCond, type BuiltModel } from "../models/generator.ts";
import { isHip, SPLAY_LIFT, splayOf, splayStride, type Splay, type SplayAngles } from "./gait.ts";

const base = (n: string): string => parseCond(n)?.base ?? n;

/** Écart de hauteur (unités du modèle) en deçà duquel un sommet compte parmi les plus bas de la patte : le pied. */
export const FOOT_EPS = 0.005;

/** Levée du pied au milieu du retour, en part de la hauteur des hanches (patte à cheville) ; au moins IK_RISE_REACH de
 * la portée hanche-pied (vue de dessus), pour une patte longue sous un corps bas (Blatte). */
export const IK_RISE = 0.3;
export const IK_RISE_REACH = 0.3;
/** Pied ramené vers le corps au milieu du retour, en part de la portée hanche-pied (patte à cheville). */
export const IK_TUCK = 0.12;
/** Tarse replié au milieu du retour (radians, les griffes rentrent vers le corps ; patte à cheville). */
export const IK_FLICK = 0.3;

/**
 * Patte à cheville, dans son plan vertical (passant par la hanche et le pied) : ρ vers l'extérieur, y vers le haut,
 * en unités du modèle, depuis la hanche. Cuisse de la hanche au genou (L1), tibia du genou à la cheville (L2) ; le
 * tarse et le pied, de la cheville au pied, gardent l'orientation du repos.
 */
export interface SplayIK {
  /** direction horizontale de la patte au repos (unitaire) et son angle autour de y (sens de `makeRotationY`) */
  ux: number;
  uz: number;
  phi: number;
  l1: number;
  l2: number;
  /** pied au repos (ρ, y) */
  fr: number;
  fy: number;
  /** du pied à la cheville (ρ, y) */
  ar: number;
  ay: number;
  /** angles du repos dans le plan : cuisse (hanche → genou) et tibia (genou → cheville) */
  hip: number;
  tib: number;
  /** genou au-dessus (1) ou au-dessous (-1) de la droite hanche-cheville */
  side: number;
  /** recul du pied en appui de part et d'autre du repos (demi-pas / 2), levée et repli au milieu du retour */
  half: number;
  rise: number;
  tuck: number;
  /** hanche (repère du modèle) */
  hx: number;
  hy: number;
  hz: number;
  /** bornes du relèvement du pied visé (sol plus haut, IK_UP de la hauteur des hanches, moins si la patte n'y atteint
   * pas en appui) et de son abaissement (sol plus bas : jusqu'à la patte tendue) */
  up: number;
  down: number;
}

/** Angles d'une patte à cheville : rotation autour de y, puis hanche, genou et cheville dans le plan de la patte. */
export interface IKAngles {
  yaw: number;
  hip: number;
  knee: number;
  ankle: number;
}

/** Relèvement au plus du pied visé sur un sol plus haut que sous le centre de l'unité, en part de la hauteur des
 * hanches (patte à cheville ; render/footing.ts). */
export const IK_UP = 0.6;
/** Marge gardée sur la portée d'une patte à cheville dont le pied visé monte (repliée ou tendue), en part de l1 + l2. */
const FOLD_MARGIN = 0.03;

/** Écart du sol sous le pied visé, en unités du modèle, borné à ce que la patte peut atteindre (`up`, `down`). */
const clampDy = (ik: SplayIK, dy: number): number => Math.max(-ik.down, Math.min(ik.up, dy));

/**
 * Pose d'une patte à cheville d'après `a` (`splayAngles`) : `a.sweep` place le pied le long de la marche (1 : au plus
 * en arrière), `a.lift` dit où en est le retour (0 en appui, SPLAY_LIFT au milieu du retour). Le pied visé avance et
 * recule en ligne droite (parallèle à la marche) ; au retour il se lève et se rapproche du corps. Hanche et genou se
 * déduisent de la cheville, que le tarse garde au-dessus du pied : il ne tourne pas, sauf au retour, où il se replie
 * vers le corps. Une cheville hors d'atteinte est ramenée au bord de la portée. `dy` : hauteur du sol sous le pied visé
 * par rapport au sol plat du modèle (unités du modèle, render/footing.ts ; 0 : sol plat), bornée à la portée.
 */
export function splayIK(ik: SplayIK, a: SplayAngles, out: IKAngles, dy = 0): IKAngles {
  const sw = a.lift / SPLAY_LIFT;
  const r = ik.fr * (1 - ik.tuck * sw);
  const tx = ik.ux * r;
  const tz = ik.uz * r - ik.half * a.sweep;
  const ty = ik.fy + ik.rise * sw + clampDy(ik, dy);
  out.yaw = Math.atan2(-tz, tx) - ik.phi;
  const cr = Math.hypot(tx, tz) + ik.ar;
  const cy = ty + ik.ay;
  const d = Math.min(ik.l1 + ik.l2 - 1e-4, Math.max(Math.abs(ik.l1 - ik.l2) + 1e-4, Math.hypot(cr, cy)));
  const alpha = Math.acos(Math.max(-1, Math.min(1, (ik.l1 * ik.l1 + d * d - ik.l2 * ik.l2) / (2 * ik.l1 * d))));
  const hip = Math.atan2(cy, cr) + ik.side * alpha;
  const kr = ik.l1 * Math.cos(hip);
  const ky = ik.l1 * Math.sin(hip);
  // cheville ramenée à la portée : sur la droite hanche-cheville, à la distance d
  const k = d / (Math.hypot(cr, cy) || 1);
  const tib = Math.atan2(cy * k - ky, cr * k - kr);
  out.hip = hip - ik.hip;
  out.knee = tib - ik.tib - out.hip;
  out.ankle = -(out.hip + out.knee) - IK_FLICK * sw;
  return out;
}

/**
 * Pied visé d'une patte à cheville (repère du modèle) d'après `a`, à hauteur du sol plat (sans la levée du retour) :
 * là où se lit la hauteur du sol sous lui (render/footing.ts).
 */
export function splayTarget(ik: SplayIK, a: SplayAngles, out: THREE.Vector3): THREE.Vector3 {
  const r = ik.fr * (1 - (ik.tuck * a.lift) / SPLAY_LIFT);
  return out.set(ik.hx + ik.ux * r, ik.hy + ik.fy, ik.hz + ik.uz * r - ik.half * a.sweep);
}

/** Plus bas point (pied) d'un groupe de pivots : centre des sommets les plus bas, en unités du modèle. */
function lowest(legs: BuiltModel["pivots"], fallback: THREE.Vector3): THREE.Vector3 {
  let fy = Infinity;
  for (const p of legs) {
    const pos = p.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i) + p.origin.y);
  }
  // pied : centre des sommets les plus bas (une semelle plate en a tout un cercle ; un seul d'entre eux, au bord,
  // fausserait la direction du pied d'une grosse semelle)
  let fx = 0;
  let fz = 0;
  let n = 0;
  for (const p of legs) {
    const pos = p.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) + p.origin.y > fy + FOOT_EPS) continue;
      fx += pos.getX(i) + p.origin.x;
      fz += pos.getZ(i) + p.origin.z;
      n++;
    }
  }
  return n ? new THREE.Vector3(fx / n, fy, fz / n) : fallback.clone();
}

/** Réglage de la cinématique d'une patte à cheville (repos tiré des pivots, pied `f`), demi-pas `stride`. */
function legIK(h: THREE.Vector3, k: THREE.Vector3, a: THREE.Vector3, f: THREE.Vector3, stride: number, hipY: number): SplayIK {
  let ux = f.x - h.x;
  let uz = f.z - h.z;
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  const plane = (v: THREE.Vector3): [number, number] => [(v.x - h.x) * ux + (v.z - h.z) * uz, v.y - h.y];
  const [kr, ky] = plane(k);
  const [ar, ay] = plane(a);
  const [fr, fy] = plane(f);
  const hip = Math.atan2(ky, kr);
  const line = Math.atan2(ay, ar);
  const l1 = Math.hypot(kr, ky);
  const l2 = Math.hypot(ar - kr, ay - ky);
  // en appui, la cheville d'un pied visé plus haut monte d'autant : sur tout le balayage, elle reste à portée, avec une
  // marge, sans se replier sous |l1 - l2| (en dessous de la hanche) ni tendre la patte au-delà de l1 + l2
  const half = stride / 2;
  const fold = Math.abs(l1 - l2) + FOLD_MARGIN * (l1 + l2);
  const full = (1 - FOLD_MARGIN) * (l1 + l2);
  // (pied visé plus bas : la cheville descend jusqu'à la patte tendue, `bottom`)
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i <= 40; i++) {
    const c = Math.abs(Math.hypot(ux * fr, uz * fr - half * (i / 20 - 1)) + ar - fr);
    const span = Math.sqrt(Math.max(0, full * full - c * c));
    if (c < fold) top = Math.min(top, -Math.sqrt(fold * fold - c * c));
    top = Math.min(top, span);
    bottom = Math.max(bottom, -span);
  }
  return {
    ux,
    uz,
    phi: Math.atan2(-uz, ux),
    l1,
    l2,
    fr,
    fy,
    ar: ar - fr,
    ay: ay - fy,
    hip,
    tib: Math.atan2(ay - ky, ar - kr),
    side: hip >= line ? 1 : -1,
    half,
    rise: Math.max(hipY * IK_RISE, fr * IK_RISE_REACH),
    tuck: IK_TUCK,
    hx: h.x,
    hy: h.y,
    hz: h.z,
    up: Math.max(0, Math.min(hipY * IK_UP, top - ay)),
    down: Math.max(0, ay - bottom),
  };
}

/**
 * Réglage de chaque patte écartée du modèle, par nom de pivot (cuisse « patte… », son genou « pgenou… » et, s'il y en
 * a une, sa cheville « pcheville… ») : le pied est le centre des points les plus bas de la patte (géométries de ses
 * pivots, rapportées à leur origine). Une patte à cheville a aussi sa cinématique (`ik`).
 */
export function splayLegs(built: BuiltModel): Map<string, Splay> {
  const out = new Map<string, Splay>();
  const hips = built.pivots.filter((p) => isHip(base(p.name)));
  if (!hips.some((p) => /^patte/.test(base(p.name)))) return out;
  const y0 = built.box.min.y;
  const hipY = hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length;
  for (const h of built.pivots) {
    const name = base(h.name);
    if (!/^patte/.test(name)) continue;
    const knee = built.pivots.find((k) => base(k.name) === name.replace(/^patte/, "pgenou"));
    const ankle = built.pivots.find((k) => base(k.name) === name.replace(/^patte/, "pcheville"));
    const legs = [h, ...(knee ? [knee] : []), ...(ankle ? [ankle] : [])];
    const f = lowest(legs, h.origin);
    const k = knee?.origin ?? h.origin;
    const s: Splay = splayOf(h.origin.x, h.origin.z, k.x, k.z, f.x, f.z, hipY);
    if (knee && ankle) s.ik = legIK(h.origin, knee.origin, ankle.origin, f, splayStride(hipY), hipY);
    out.set(name, s);
    if (knee) out.set(base(knee.name), s);
    if (ankle) out.set(base(ankle.name), s);
  }
  return out;
}

const AXIS = new THREE.Vector3();
const M = new THREE.Matrix4();
const IK: IKAngles = { yaw: 0, hip: 0, knee: 0, ankle: 0 };

/**
 * Matrice d'un pivot de patte écartée dans le repère du modèle, multipliée dans `out` (qui porte déjà ce qui précède :
 * l'unité placée) : `origin` est l'origine du pivot, `hip` celle de sa cuisse pour un genou ou une cheville (null pour
 * la cuisse), `knee` celle du genou pour une cheville (null sinon), à l'échelle `k`. Cuisse : balayage autour de la
 * verticale, puis levée autour de l'axe de la patte ; genou : porté par la cuisse, ouvert vers l'extérieur (pointe
 * relevée). Patte à cheville (`s.ik`) : rotation autour de la verticale vers le pied visé, puis hanche, genou et
 * cheville dans le plan de la patte (`splayIK`) ; `dy` : hauteur du sol sous le pied visé (unités du modèle,
 * render/footing.ts ; 0 : sol plat, comme dans le visualiseur).
 */
export function splayMatrix(out: THREE.Matrix4, origin: THREE.Vector3, hip: THREE.Vector3 | null, s: Splay, a: SplayAngles, k: number, knee: THREE.Vector3 | null = null, dy = 0): THREE.Matrix4 {
  const h = hip ?? origin;
  out.multiply(M.makeTranslation(h.x * k, h.y * k, h.z * k));
  if (s.ik) {
    const ik = splayIK(s.ik, a, IK, dy);
    // axe de la patte au repos (horizontal, perpendiculaire au plan) : un angle positif relève la patte
    AXIS.set(-s.ik.uz, 0, s.ik.ux);
    out.multiply(M.makeRotationY(ik.yaw));
    out.multiply(M.makeRotationAxis(AXIS, ik.hip));
    if (!hip) return out;
    const kn = knee ?? origin;
    out.multiply(M.makeTranslation((kn.x - hip.x) * k, (kn.y - hip.y) * k, (kn.z - hip.z) * k));
    out.multiply(M.makeRotationAxis(AXIS, ik.knee));
    if (!knee) return out;
    out.multiply(M.makeTranslation((origin.x - knee.x) * k, (origin.y - knee.y) * k, (origin.z - knee.z) * k));
    return out.multiply(M.makeRotationAxis(AXIS, ik.ankle));
  }
  AXIS.set(s.ax, 0, s.az);
  out.multiply(M.makeRotationY(s.sweep * a.sweep));
  out.multiply(M.makeRotationAxis(AXIS, a.lift));
  if (hip) {
    out.multiply(M.makeTranslation((origin.x - hip.x) * k, (origin.y - hip.y) * k, (origin.z - hip.z) * k));
    out.multiply(M.makeRotationAxis(AXIS, a.knee));
  }
  return out;
}
