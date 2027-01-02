// Morts animées, logique pure (sans scène) : pose de l'épave, effondrement d'un marcheur, vrille d'un appareil abattu,
// chute d'un vaisseau géant, naufrage d'un navire ou plongée d'un sous-marin, tourelle arrachée, organisme qui se
// dégonfle. Le dessin est dans render/entities/deaths.ts. Temps : secondes de simulation depuis la mort (l'animation se
// fige en pause).
import * as THREE from "three/webgpu";

const ANG = (Math.PI * 2) / 65536;
const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number): number => t * t * (3 - 2 * t);
// temporaires (aucune allocation par image)
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E = new THREE.Euler();
const WP = new THREE.Vector3();
const WQ = new THREE.Quaternion();
const WS = new THREE.Vector3();
const XA = new THREE.Vector3(1, 0, 0);
const ZA = new THREE.Vector3(0, 0, 1);

/**
 * Pose d'une épave (render/entities/wrecks.ts) : carcasse tassée (hauteur × 0,72), un peu enfoncée (0,18 de la hauteur
 * du modèle) et penchée d'un angle tiré de sa place ; tractée par un mécano : soulevée de `lift` au-dessus du sol.
 * (x, z) : place (cases) ; `g` : hauteur du sol ; `rot` : orientation de la simulation (1/65 536 de tour).
 */
export function wreckPose(out: THREE.Matrix4, x: number, z: number, g: number, rot: number, sc: number, height: number, towed = false, lift = 0): THREE.Matrix4 {
  const yaw = Math.PI / 2 - rot * ANG;
  const h1 = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const r1 = h1 - Math.floor(h1);
  const r2 = (h1 * 7.13) - Math.floor(h1 * 7.13);
  Q.setFromEuler(E.set((r1 - 0.5) * 0.22, yaw, (r2 - 0.5) * 0.22, "YXZ"));
  return out.compose(V.set(x, g - (towed ? -lift : height * 0.18), z), Q, S.set(sc, sc * 0.72, sc));
}

/** Orientation de la simulation (1/65 536 de tour) d'un cap en radians (avant : (cos, sin) dans le plan x, z). */
export function rotOf(face: number): number {
  return ((Math.round(face / ANG) % 65536) + 65536) % 65536;
}

/**
 * Pose entre un départ (position, orientation `q`, échelle uniforme `s`) et la matrice d'épave `wreck`, à l'avancement
 * `k` (0 : le départ, 1 : l'épave elle-même, à l'identique).
 */
export function blendPose(out: THREE.Matrix4, k: number, x: number, y: number, z: number, q: THREE.Quaternion, s: number, wreck: THREE.Matrix4): THREE.Matrix4 {
  if (k >= 1) return out.copy(wreck);
  wreck.decompose(WP, WQ, WS);
  V.set(x, y, z).lerp(WP, k);
  Q.copy(q).slerp(WQ, k);
  S.set(s, s, s).lerp(WS, k);
  return out.compose(V, Q, S);
}

// ---------- marcheur qui s'effondre ----------
/** Durée de l'effondrement d'un marcheur (s). */
export const COLLAPSE_TIME = 0.8;
/** Jambes repliées : la cuisse part en avant (genou devant), le tibia se replie dessous (radians, voir gait.ts). */
export const FOLD_HIP = -0.85;
export const FOLD_KNEE = 1.75;
/** Pattes écartées : elles s'étalent (levée autour de l'axe de la patte, radians). */
export const SPLAY_SPREAD = 0.55;
/** Avancement de l'effondrement (0 à 1) : le corps tombe en accélérant, sous son poids. */
export function collapseK(t: number): number {
  const u = clamp01(t / COLLAPSE_TIME);
  return u * u;
}

// ---------- épave sans double dans la simulation (appareil abattu) ----------
/** Une épave que la simulation n'a pas (appareil abattu) reste LINGER secondes, puis s'enfonce en FADE secondes. */
export const LINGER = 20;
export const FADE = 2;
/** Enfoncement (0 à 1) d'une épave du client, `t` secondes après sa pose. */
export function fadeK(t: number, linger = LINGER, fade = FADE): number {
  return smooth(clamp01((t - linger) / fade));
}

// ---------- appareil abattu : vrille ----------
export interface Spiral {
  sx: number; sy: number; sz: number;
  /** point d'impact (cases) et hauteur du sol (ou de l'eau) */
  ex: number; ey: number; ez: number;
  r0: number; th0: number; side: number; turns: number; rolls: number;
  face: number; dur: number; heavy: boolean;
  /** décalage du départ par rapport au cercle (gros appareil : il part de sa place et tombe vers l'épave) */
  ox: number; oz: number;
}
export interface FlightPose { x: number; y: number; z: number; heading: number; roll: number; pitch: number }
export const newSpiral = (): Spiral => ({ sx: 0, sy: 0, sz: 0, ex: 0, ey: 0, ez: 0, r0: 0, th0: 0, side: 1, turns: 0, rolls: 0, face: 0, dur: 1, heavy: false, ox: 0, oz: 0 });

/**
 * Trajectoire d'un appareil abattu en (sx, sy, sz), cap `face`. Appareil ordinaire : vrille, spirale qui se resserre
 * vers un point pris sur le côté (le premier virage prolonge sa course), roulis de plus en plus rapide, nez qui
 * plonge ; gros appareil (`heavy`) : il bascule et tombe sans tourner vers (wx, wz), où la simulation pose son épave.
 * `ground` : hauteur du sol ou de l'eau en un point.
 */
export function planSpiral(out: Spiral, sx: number, sy: number, sz: number, face: number, heavy: boolean, seed: number, wx: number, wz: number, ground: (x: number, z: number) => number): Spiral {
  out.side = seed & 1 ? 1 : -1;
  out.heavy = heavy;
  out.r0 = heavy ? 0 : 2.2 + (seed % 5) * 0.2;
  out.ex = heavy ? wx : sx + Math.cos(face + (out.side * Math.PI) / 2) * out.r0;
  out.ez = heavy ? wz : sz + Math.sin(face + (out.side * Math.PI) / 2) * out.r0;
  out.th0 = Math.atan2(sz - out.ez, sx - out.ex);
  out.ox = sx - (out.ex + Math.cos(out.th0) * out.r0);
  out.oz = sz - (out.ez + Math.sin(out.th0) * out.r0);
  out.ey = ground(out.ex, out.ez);
  out.sx = sx;
  out.sy = Math.max(sy, out.ey);
  out.sz = sz;
  out.face = face;
  out.turns = heavy ? 0 : 1.5;
  out.rolls = heavy ? 0.15 : 2;
  const h = out.sy - out.ey;
  out.dur = Math.min(4, heavy ? 2.4 + 0.2 * h : 1.5 + 0.22 * h);
  return out;
}

/** Pose de l'appareil `t` secondes après sa mort ; vrai une fois au sol (à `s.dur` : il touche alors le sol). */
export function spiralPose(s: Spiral, t: number, out: FlightPose): boolean {
  const u = clamp01(t / s.dur);
  const R = s.r0 * (1 - u);
  const w = 2 * Math.PI * s.turns;
  const th = s.th0 + s.side * w * (0.4 * u + 0.6 * u * u);
  out.x = s.ex + Math.cos(th) * R + s.ox * (1 - u);
  out.z = s.ez + Math.sin(th) * R + s.oz * (1 - u);
  out.y = u >= 1 ? s.ey : s.ey + (s.sy - s.ey) * (1 - u * u);
  if (s.r0 > 0.05) {
    // direction du mouvement : rayon qui se resserre et rotation qui s'accélère
    const dth = s.side * w * (0.4 + 1.2 * u);
    const dx = -s.r0 * Math.cos(th) - R * dth * Math.sin(th);
    const dz = -s.r0 * Math.sin(th) + R * dth * Math.cos(th);
    out.heading = Math.atan2(dz, dx);
  } else out.heading = s.face;
  out.roll = s.side * (Math.min(1, u * 4) * 0.6 + s.rolls * 2 * Math.PI * u * u);
  out.pitch = 0.12 + (s.heavy ? 0.35 : 0.6) * u;
  return t >= s.dur;
}

/** Orientation d'un appareil en vol (cap, roulis autour de son axe, nez qui plonge). */
export function flightQuat(q: THREE.Quaternion, p: FlightPose): THREE.Quaternion {
  q.setFromAxisAngle(UP, Math.PI / 2 - p.heading);
  q.multiply(Q2.setFromAxisAngle(ZA, p.roll));
  return q.multiply(Q2.setFromAxisAngle(XA, p.pitch));
}

// ---------- navire qui coule, sous-marin qui plonge ----------
export const SINK_TIME = 4;
export const DIVE_TIME = 3;
/**
 * Navire qui coule (`sub` faux) : il gîte d'abord (sur le côté `side`), puis s'enfonce jusqu'à son épave, au fond ;
 * sous-marin : il pique du nez et plonge. Départ : (x0, y0, z0), cap du modèle `yaw` (radians, autour de y), échelle
 * `sc` ; arrivée : la matrice d'épave `wreck`, atteinte à l'identique au bout du temps. La hauteur ne fait que
 * descendre.
 */
export function sinkPose(out: THREE.Matrix4, t: number, sub: boolean, side: number, x0: number, y0: number, z0: number, yaw: number, sc: number, wreck: THREE.Matrix4): THREE.Matrix4 {
  const u = clamp01(t / (sub ? DIVE_TIME : SINK_TIME));
  const lean = Math.min(1, u / 0.35);
  // la fin rejoint l'épave (orientation et carcasse tassée), sous l'eau
  return settle(out, u, smooth(u), 0.7, sub ? 0 : side * 0.5 * lean, sub ? 0.45 * lean : 0, x0, y0, z0, yaw, sc, wreck);
}

/**
 * Pose, à l'avancement `u` (0 à 1), d'un vaisseau qui descend de (x0, y0, z0), cap `yaw`, vers son épave `wreck` : `e`, part
 * du trajet faite ; `roll` et `pitch`, gîte et piqué ; passé l'avancement `from`, il prend peu à peu l'orientation et la
 * carcasse tassée de l'épave, atteinte à l'identique à 1.
 */
function settle(out: THREE.Matrix4, u: number, e: number, from: number, roll: number, pitch: number, x0: number, y0: number, z0: number, yaw: number, sc: number, wreck: THREE.Matrix4): THREE.Matrix4 {
  if (u >= 1) return out.copy(wreck);
  wreck.decompose(WP, WQ, WS);
  const b = smooth(clamp01((u - from) / (1 - from)));
  Q.setFromAxisAngle(UP, yaw).multiply(Q2.setFromAxisAngle(ZA, roll)).multiply(Q2.setFromAxisAngle(XA, pitch)).slerp(WQ, b);
  S.set(sc, sc, sc).lerp(WS, b);
  const y1 = Math.min(y0, WP.y);
  return out.compose(V.set(x0 + (WP.x - x0) * e, y0 + (y1 - y0) * e, z0 + (WP.z - z0) * e), Q, S);
}

// ---------- vaisseau géant abattu ----------
/** Rayon (cases) d'un vaisseau géant (vaisseau amiral des Anciens, cuirassé stellaire ; entities/geants.ts) : abattu, il tombe sans
 * vriller. */
export const GIANT_R = 7;
/** Durée (s) de sa chute, de `h` cases de haut. */
export const giantFall = (h: number): number => Math.max(3, Math.min(7, 2.4 + 0.2 * h));
/**
 * Vaisseau géant, `t` secondes après sa mort, pour une chute de `dur` secondes : ses moteurs lâchent, il gîte (sur le côté
 * `side`) et pique du nez, tombe de plus en plus vite, puis se couche sur son épave `wreck`. Départ : voir sinkPose.
 */
export function giantPose(out: THREE.Matrix4, t: number, dur: number, side: number, x0: number, y0: number, z0: number, yaw: number, sc: number, wreck: THREE.Matrix4): THREE.Matrix4 {
  const u = clamp01(t / dur);
  const lean = smooth(Math.min(1, u / 0.6));
  return settle(out, u, u ** 2.4, 0.84, side * 0.3 * lean, 0.2 * lean, x0, y0, z0, yaw, sc, wreck);
}

// ---------- tourelle arrachée ----------
/** Pesanteur de la tourelle qui retombe (cases/s²) ; elle reste au sol TOSS_LINGER s, puis s'enfonce en TOSS_FADE s. */
export const TOSS_G = 20;
export const TOSS_LINGER = 12;
export const TOSS_FADE = 2;
export interface Toss {
  x0: number; y0: number; z0: number;
  /** direction horizontale (unitaire) et distance du point de chute, depuis le départ */
  dx: number; dz: number; dist: number;
  vy: number; gy: number; T: number;
  spin: number; tilt: number;
  /** axe horizontal de la bascule */
  ax: number; az: number;
}
export interface TossPose { x: number; y: number; z: number; spin: number; tilt: number }
export const newToss = (): Toss => ({ x0: 0, y0: 0, z0: 0, dx: 1, dz: 0, dist: 0, vy: 0, gy: 0, T: 1, spin: 0, tilt: 0, ax: 1, az: 0 });

/**
 * Tourelle arrachée d'une coque de rayon `hullR` (cases), partie de (x0, y0, z0) : elle monte en tournoyant et retombe
 * hors de la coque, dans la direction `angle`, sur un sol à la hauteur `gy` ; `size` : sa taille (cases).
 */
export function planToss(out: Toss, x0: number, y0: number, z0: number, hullR: number, angle: number, gy: number, size: number, seed: number): Toss {
  out.x0 = x0;
  out.y0 = y0;
  out.z0 = z0;
  out.dx = Math.cos(angle);
  out.dz = Math.sin(angle);
  out.dist = hullR + 0.5 + 0.4 * size + (seed % 3) * 0.2;
  out.vy = 5 + 1.5 * Math.min(3, size);
  out.gy = gy;
  out.T = (out.vy + Math.sqrt(Math.max(0, out.vy * out.vy + 2 * TOSS_G * (y0 - gy)))) / TOSS_G;
  const side = seed & 2 ? 1 : -1;
  out.spin = side * Math.PI * 2 * (1 + (seed % 3) * 0.5);
  out.tilt = 0.8 + 0.25 * (seed % 4);
  // bascule autour d'un axe perpendiculaire à la direction du vol : elle retombe penchée vers l'extérieur
  out.ax = -out.dz;
  out.az = out.dx;
  return out;
}

/** Pose de la tourelle `t` secondes après la mort ; vrai une fois retombée (à `s.T`, sur le sol). */
export function tossPose(s: Toss, t: number, out: TossPose): boolean {
  const tt = Math.max(0, Math.min(t, s.T));
  const u = tt / s.T;
  out.x = s.x0 + s.dx * s.dist * u;
  out.z = s.z0 + s.dz * s.dist * u;
  out.y = t >= s.T ? s.gy : s.y0 + s.vy * tt - (TOSS_G * tt * tt) / 2;
  out.spin = s.spin * u;
  out.tilt = s.tilt * u;
  return t >= s.T;
}

// ---------- organisme qui se dégonfle ----------
export const DEFLATE_TIME = 1;
export const DEFLATE_REST = 2.5;
export const DEFLATE_SINK = 1.5;
export interface Deflate { k: number; sy: number; sxz: number; tilt: number; sink: number }
/**
 * Organisme qui meurt : il s'affaisse et se dégonfle (hauteur réduite de moitié, un peu élargi, penché), reste un
 * moment, puis rentre dans le sol (`sink` de 0 à 1). Faux une fois fini.
 */
export function deflatePose(t: number, out: Deflate): boolean {
  const u = clamp01(t / DEFLATE_TIME);
  const k = 1 - (1 - u) * (1 - u);
  out.k = k;
  out.sy = 1 - 0.55 * k;
  out.sxz = 1 + 0.15 * k;
  out.tilt = 0.22 * k;
  out.sink = smooth(clamp01((t - DEFLATE_TIME - DEFLATE_REST) / DEFLATE_SINK));
  return t < DEFLATE_TIME + DEFLATE_REST + DEFLATE_SINK;
}
