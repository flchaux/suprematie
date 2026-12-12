// Bouvier des Transhumants (drover) : bipède d'assaut bâti de ferraille, fin et voûté, de taille moyenne. Jambes
// digitigrades en Z (pivots « jambe_d », « jambe_g », origine à la hanche) : cuisse vers l'avant, genou marqué, tibia
// vers l'arrière, cheville haute, métatarse et pied à trois orteils et ergot, vérins et durites ; petit bassin bas,
// colonne et couronne de taille ; buste (pivot « tourelle », sur l'axe) modelé droit puis penché de 14° vers l'avant :
// cuve couchée en travers sous des plaques en proue, petite tête basse à œil unique, épaulières de trois lames, bloc
// moteur et deux pots inclinés au dos ; bras qui descendent vers l'avant, avant-bras canons (pivot de frappe
// « coup|… » au coude : ils remontent au tir). Chaque jambe est découpée au genou (jambeGenou, matin.ts) : la cuisse
// tourne à la hanche, le tibia (pivot « genou… ») plie au genou ; genoux fléchis et pieds longs pour que le pas se lise.
// Équipements : arme, châssis, équipement (voir sim/src/ameliorations/table.rs et docs/spec/races.md).
// Repère : +x à droite, +y en haut, +z vers l'avant. Les pièces « si: » ne comptent pas dans la taille du modèle.
import type { Part, Vec3 } from "../types.ts";
import { q, allege, coffre, penche, penchePt, suit, surSeg } from "./commun.ts";
import { entre, jambeGenou, porte } from "./matin.ts";
import { variantesBouvier } from "./variantes.ts";
import { aeration, antenne, boulons, faisceau } from "../details.ts";

const fin = (p: Part): Part => ({ ...p, fine: true });

// ——— Aides de finition (partagées avec gardian.ts et berger.ts) ———

/** Le vecteur `v` tourné comme une pièce de rotation `rot` (degrés, ordre XYZ). */
export function tournePt(rot: Vec3 | undefined, v: Vec3): Vec3 {
  const [a, b, c] = (rot ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  let [x, y, z] = v;
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  return [x, y, z];
}

/** Point `l` du repère d'une pièce `base` (sa position et sa rotation), dans le repère de son parent. */
export function dansPiece(base: Part, l: Vec3): Vec3 {
  const o = base.pos ?? [0, 0, 0];
  const r = tournePt(base.rot, l);
  return [q(o[0] + r[0]), q(o[1] + r[1]), q(o[2] + r[2])];
}

/**
 * Rangée de `n` rivets (têtes cubiques de demi-largeur `r`, pièce fine répétée) posée sur une pièce `base`, de `a` à `b`
 * dans son repère local ; symétrique avec elle.
 */
export function rivets(base: Part, a: Vec3, b: Vec3, n: number, r = 0.014, color: Part["color"] = "steel"): Part {
  const pa = dansPiece(base, a);
  const pb = dansPiece(base, b);
  const k = n > 1 ? 1 / (n - 1) : 0;
  const w = q(r * 2);
  return {
    shape: "box", size: [w, w, w], pos: pa, rot: base.rot, color, fine: true, mirror: base.mirror,
    ...(n > 1 ? { repeat: { count: n, step: [q((pb[0] - pa[0]) * k), q((pb[1] - pa[1]) * k), q((pb[2] - pa[2]) * k)] as Vec3 } } : {}),
  };
}

/** Pièce répétée dépliée en copies (une jambe passée par `cote` doit retourner chaque copie, pas un pas commun). */
export function deplie(p: Part): Part[] {
  const r = p.repeat;
  if (!r || r.turn || r.start) return [p];
  const s = r.step ?? [0, 0, 0];
  const o = p.pos ?? [0, 0, 0];
  const { repeat: _r, ...seul } = p;
  return Array.from({ length: r.count }, (_, i): Part => ({ ...seul, pos: [q(o[0] + s[0] * i), q(o[1] + s[1] * i), q(o[2] + s[2] * i)] }));
}

/**
 * Plaque (ou grille) posée à plat sur le flanc extérieur (+x) d'un membre de `a` à `b` (segment dans le plan yz), de la
 * fraction `t0` à `t1`, décalée de `n` vers l'avant, à l'écart `dx` du segment : `w` de large (en travers du membre),
 * `ep` d'épaisseur ; une grille y regarde vers +x.
 */
export function flanc(a: Vec3, b: Vec3, t0: number, t1: number, n: number, dx: number, w: number, ep: number, p: Part): Part {
  const c0 = surSeg(a, b, t0, n, dx);
  const c1 = surSeg(a, b, t1, n, dx);
  const vy = c1[1] - c0[1];
  const vz = c1[2] - c0[2];
  return { ...p, size: [w, q(Math.hypot(vy, vz)), ep], pos: [q((c0[0] + c1[0]) / 2), q((c0[1] + c1[1]) / 2), q((c0[2] + c1[2]) / 2)], rot: [q((Math.atan2(vz, vy) * 180) / Math.PI), 90, 0] };
}

/** `penche`, avec le pas des pièces répétées penché comme elles (le pas est donné dans le repère du parent). */
export function pencheR(o: Vec3, deg: number, parts: Part[]): Part[] {
  return penche(o, deg, parts).map((p): Part => (p.repeat?.step ? { ...p, repeat: { ...p.repeat, step: penchePt([0, 0, 0], deg, p.repeat.step) } } : p));
}

// ——— Articulations ———
const HANCHE: Vec3 = [0.34, 1.8, -0.14];
/** Genou (en avant), cheville (haute, en arrière) et plante du pied de la jambe droite. */
const GENOU: Vec3 = [0.4, 1.24, 0.3];
const CHEVILLE: Vec3 = [0.42, 0.58, -0.26];
const PLANTE: Vec3 = [0.42, 0.14, -0.04];
/** Axe du buste, qui se penche autour de lui. */
export const AXE_BOUVIER: Vec3 = [0, 2.14, -0.08];
/** Buste voûté : degrés vers l'avant. */
export const VOUTE_BOUVIER = 14;
/** Épaule droite (buste modelé droit) et sa place une fois le buste penché. */
const EPAULE: Vec3 = [0.48, 2.86, -0.06];
const EPAULE_P = penchePt(AXE_BOUVIER, VOUTE_BOUVIER, EPAULE);
/** Coude droit : origine des avant-bras canons (repère du modèle, pas penché : les canons restent à l'horizontale). */
const COUDE: Vec3 = [0.6, 2.24, 0.3];
const RECUL = "coup|x,-7";

const voute = (parts: Part[]): Part[] => pencheR(AXE_BOUVIER, VOUTE_BOUVIER, parts);

// ——— Jambes (côté droit ; le côté gauche en miroir) ———

function jambe(): Part[] {
  const [H, K, A, P] = [HANCHE, GENOU, CHEVILLE, PLANTE];
  return [
    { shape: "cylinder", sides: 10, radius: 0.14, height: 0.26, pos: H, rot: [0, 0, 90], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.08, height: 0.04, pos: [q(H[0] + 0.14), H[1], H[2]], rot: [0, 0, 90], color: "dark", fine: true },
    // cuisse : caisson entre deux flasques de poutrelle, plaques d'équipe et d'acier superposées devant
    entre(surSeg(H, K, 0.1), surSeg(H, K, 0.9), 0.12, 0.18, { shape: "box", color: "dark" }),
    entre(surSeg(H, K, 0, 0, 0.08), surSeg(H, K, 1, 0, 0.08), 0.035, 0.26, { shape: "box", color: "rust" }),
    fin(entre(surSeg(H, K, 0, 0, -0.08), surSeg(H, K, 1, 0, -0.08), 0.035, 0.22, { shape: "box", color: "rust" })),
    entre(surSeg(H, K, 0.12, 0.12), surSeg(H, K, 0.78, 0.12), 0.2, 0.05, { shape: "box", color: "faction" }),
    fin(entre(surSeg(H, K, 0.55, 0.15, 0.02), surSeg(H, K, 0.95, 0.15, 0.02), 0.16, 0.04, { shape: "box", color: "steel" })),
    // vérin de cuisse, sa tige va au tibia
    entre(surSeg(H, K, 0.18, -0.12), surSeg(H, K, 0.72, -0.12), 0.05, 0, { shape: "cylinder", sides: 6, color: "dark" }),
    fin(entre(surSeg(H, K, 0.68, -0.12), surSeg(K, A, 0.3, -0.1), 0.026, 0, { shape: "cylinder", sides: 6, color: "light" })),
    // genou : moyeu, rotule de tôle, cœur de danger
    { shape: "cylinder", sides: 6, radius: 0.12, height: 0.26, pos: K, rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.06, height: 0.3, pos: K, rot: [0, 0, 90], color: "hazard", fine: true },
    { shape: "box", size: [0.2, 0.2, 0.07], pos: [K[0], q(K[1] + 0.03), q(K[2] + 0.12)], rot: [-22, 0, 0], color: "rust" },
    // tibia vers l'arrière, jambière, cheville haute
    entre(surSeg(K, A, 0.08), surSeg(K, A, 0.92), 0.12, 0.15, { shape: "box", color: "metal" }),
    entre(surSeg(K, A, 0.1, 0.1), surSeg(K, A, 0.72, 0.1), 0.16, 0.05, { shape: "box", color: "steel" }),
    { shape: "cylinder", sides: 6, radius: 0.09, height: 0.22, pos: A, rot: [0, 0, 90], color: "steel" },
    fin(entre(surSeg(K, A, 0.45, -0.09), surSeg(A, P, 0.55, -0.08), 0.022, 0, { shape: "cylinder", sides: 6, color: "copper" })),
    // métatarse et pied : semelle, trois orteils écartés, ergot arrière
    entre(A, P, 0.1, 0.12, { shape: "box", color: "dark" }),
    fin(entre(surSeg(A, P, 0.1, 0.07), surSeg(A, P, 0.85, 0.07), 0.13, 0.035, { shape: "box", color: "rust" })),
    { shape: "box", size: [0.26, 0.1, 0.3], pos: [P[0], 0.07, P[2]], color: "dark" },
    ...[-1, 0, 1].map((s): Part => ({ shape: "wedge", size: [0.09, 0.09, 0.3], pos: [q(P[0] + s * 0.1), 0.055, q(P[2] + 0.27 - Math.abs(s) * 0.05)], rot: [0, s * 24, 0], color: "steel" })),
    { shape: "wedge", size: [0.08, 0.08, 0.22], pos: [P[0], 0.05, q(P[2] - 0.23)], rot: [0, 180, 0], color: "metal" },
    // durite de la hanche au genou
    fin({ shape: "tube", radius: 0.022, sides: 4, path: [surSeg(H, K, 0.05, -0.08, 0.1), surSeg(H, K, 0.55, -0.11, 0.11), surSeg(K, A, 0.15, -0.08, 0.1)], bend: 0.08, color: "copper" }),
    // finitions : couronnes dentées de la hanche, du genou et de la cheville ; rivets des flasques, de la jambière et du
    // pied ; grille du tibia ; flexibles derrière la cuisse et le long du métatarse
    { shape: "gear", radius: 0.17, inner: 0.085, height: 0.03, count: 8, tooth: 0.03, pos: [q(H[0] + 0.135), H[1], H[2]], rot: [0, 0, 90], color: "dark", fine: true },
    ...[0.09, -0.09].flatMap((n) => boulons(surSeg(H, K, 0.16, n, 0.1), surSeg(H, K, 0.84, n, 0.1), 3, "x", 0.015)),
    ...boulons(surSeg(K, A, 0.16, 0.13), surSeg(K, A, 0.66, 0.13), 3, "z", 0.013),
    flanc(K, A, 0.3, 0.62, -0.005, 0.062, 0.1, 0.012, { shape: "box", color: "black", fine: true }),
    flanc(K, A, 0.3, 0.62, -0.005, 0.068, 0.12, 0.025, { shape: "grille", count: 4, color: "steel", fine: true }),
    ...[-0.09, 0.09].flatMap((dx) => boulons([q(P[0] + dx), 0.125, q(P[2] - 0.08)], [q(P[0] + dx), 0.125, q(P[2] + 0.08)], 2, "y", 0.014)),
    ...faisceau([surSeg(H, K, 0.12, -0.1, -0.08), surSeg(H, K, 0.5, -0.13, -0.08), surSeg(H, K, 0.88, -0.1, -0.08)], 2, 0.015, 0.035, [0, 0, 1], "rubber", { fine: true }),
    fin({ shape: "tube", radius: 0.016, sides: 4, path: [surSeg(A, P, 0.1, -0.07, 0.04), surSeg(A, P, 0.9, -0.07, 0.04)], color: "rubber" }),
  ];
}

/** Servomoteurs : gros moteur de cuivre à la hanche, second vérin sur le flanc de la cuisse, ressort au tibia. */
function servo(): Part[] {
  const [H, K, A] = [HANCHE, GENOU, CHEVILLE];
  const ressort: Vec3[] = [];
  for (let i = 0; i <= 8; i++) ressort.push(surSeg(K, A, q(0.2 + i * 0.07), i % 2 ? -0.03 : 0.03, 0.1));
  return [
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.16, pos: [q(H[0] + 0.2), H[1], H[2]], rot: [0, 0, 90], color: "copper" },
    { shape: "torus", radius: 0.2, tube: 0.035, sides: 10, pos: [q(H[0] + 0.28), H[1], H[2]], rot: [0, 0, 90], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.08, height: 0.04, pos: [q(H[0] + 0.29), H[1], H[2]], rot: [0, 0, 90], color: "hazard" },
    entre(surSeg(H, K, 0.2, 0.02, 0.15), surSeg(H, K, 0.72, 0.02, 0.15), 0.055, 0, { shape: "cylinder", sides: 8, color: "dark" }),
    entre(surSeg(H, K, 0.7, 0.02, 0.15), surSeg(K, A, 0.25, 0, 0.13), 0.03, 0, { shape: "cylinder", sides: 6, color: "light" }),
    { shape: "tube", radius: 0.03, sides: 4, path: ressort, bend: 0.02, color: "steel" },
    fin({ shape: "tube", radius: 0.025, sides: 4, path: [[q(H[0] + 0.1), q(H[1] + 0.14), q(H[2] - 0.12)], [q(H[0] + 0.24), q(H[1] + 0.02), q(H[2] - 0.16)], surSeg(H, K, 0.4, -0.06, 0.16)], bend: 0.08, color: "copper" }),
  ];
}

/** Blindage lourd, jambes : flanc de cuisse épais, grosse genouillère, plaque de tibia. */
function cuissard(): Part[] {
  const [H, K, A] = [HANCHE, GENOU, CHEVILLE];
  return [
    entre(surSeg(H, K, 0.12, 0.02, 0.12), surSeg(H, K, 0.88, 0.02, 0.12), 0.06, 0.3, { shape: "bevel", bevel: 0.02, color: "steel" }),
    { shape: "bevel", size: [0.3, 0.3, 0.1], pos: [K[0], q(K[1] + 0.05), q(K[2] + 0.17)], rot: [-16, 0, 0], bevel: 0.03, color: "metal" },
    { shape: "box", size: [0.22, 0.05, 0.11], pos: [K[0], q(K[1] + 0.16), q(K[2] + 0.2)], rot: [-16, 0, 0], color: "hazard", fine: true },
    entre(surSeg(K, A, 0.12, 0.14), surSeg(K, A, 0.85, 0.14), 0.24, 0.07, { shape: "bevel", bevel: 0.02, color: "steel" }),
  ];
}

// ——— Bassin et buste ———

function bassin(): Part[] {
  const tablier: Part = { shape: "box", size: [0.26, 0.28, 0.08], pos: [0, 1.72, 0.1], rot: [-14, 0, 0], color: "faction" };
  return [
    { shape: "box", size: [0.48, 0.28, 0.4], pos: [0, 1.86, -0.12], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.07, height: 0.52, pos: [0, 1.8, -0.14], rot: [0, 0, 90], color: "steel" },
    tablier,
    { shape: "box", size: [0.34, 0.34, 0.04], pos: [0, 1.72, -0.36], rot: [10, 0, 0], color: "dry" },
    // colonne et couronne de taille, faisceaux de câbles
    { shape: "cylinder", sides: 6, radius: 0.11, height: 0.24, pos: [0, 2.04, -0.1], color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.06, pos: [0, 2.13, -0.08], color: "steel" },
    // finitions : couronne dentée de taille, rivets du tablier, grilles des flancs du bassin
    { shape: "gear", radius: 0.235, inner: 0.15, height: 0.035, count: 10, tooth: 0.04, pos: [0, 2.085, -0.08], color: "dark", fine: true },
    rivets(tablier, [0.1, 0.11, 0.045], [0.1, -0.11, 0.045], 3),
    rivets(tablier, [-0.1, 0.11, 0.045], [-0.1, -0.11, 0.045], 3),
    ...aeration([0, 1.94, -0.325], [0.3, 0.09, 0.03], 3, [0, 180, 0], "steel", { fine: true }),
  ];
}

/** Buste modelé droit (il est penché ensuite) : cuve, plaques en proue, tête, épaulières, bloc moteur et pots. */
function torse(): Part[] {
  const proue: Part = { shape: "bevel", size: [0.3, 0.46, 0.09], pos: [0.15, 2.74, 0.2], rot: [-6, 20, 0], bevel: 0.025, color: "faction", mirror: true };
  const basse: Part = { shape: "box", size: [0.5, 0.16, 0.1], pos: [0, 2.48, 0.14], rot: [18, 0, 0], color: "steel" };
  const epauliere: Part = { shape: "bevel", size: [0.32, 0.08, 0.46], pos: [0.53, 3.03, -0.05], rot: [0, 0, -16], bevel: 0.025, color: "faction", mirror: true };
  const lame: Part = { shape: "box", size: [0.28, 0.07, 0.42], pos: [0.66, 2.93, -0.05], rot: [0, 0, -38], color: "rust", mirror: true };
  return [
    // finitions : rivets de la proue, de la plaque basse et des épaulières ; grille du bloc moteur ; deux réservoirs
    // cerclés aux flancs du bloc ; flexibles vers les épaules ; volant de vanne au bout de la cuve
    rivets(proue, [0.115, 0.18, 0.047], [0.115, -0.18, 0.047], 3),
    rivets(proue, [-0.1, 0.18, 0.047], [-0.1, -0.18, 0.047], 3),
    rivets(basse, [-0.21, 0, 0.052], [0.21, 0, 0.052], 5),
    rivets(epauliere, [0.06, 0.042, -0.19], [0.06, 0.042, 0.19], 4),
    rivets(lame, [0, 0.037, -0.17], [0, 0.037, 0.17], 3, 0.013),
    ...aeration([0, 2.7, -0.655], [0.36, 0.26, 0.04], 5, [0, 180, 0], "steel", { fine: true }),
    { shape: "capsule", radius: 0.075, height: 0.38, sides: 8, pos: [0.31, 2.7, -0.5], color: "metal", mirror: true },
    { shape: "cylinder", sides: 6, radius: 0.081, height: 0.022, pos: [0.31, 2.6, -0.5], color: "copper", mirror: true, fine: true, repeat: { count: 2, step: [0, 0.2, 0] } },
    fin({ shape: "tube", radius: 0.016, sides: 4, path: [[0.12, 2.92, -0.46], [0.24, 3.0, -0.3], [0.34, 2.95, -0.16]], color: "rubber", mirror: true }),
    { shape: "cylinder", sides: 8, radius: 0.07, height: 0.016, pos: [-0.43, 2.58, -0.14], rot: [0, 0, 90], color: "red", fine: true },
    { shape: "box", size: [0.012, 0.13, 0.016], pos: [-0.43, 2.58, -0.14], color: "red", fine: true },
    { shape: "box", size: [0.03, 0.04, 0.04], pos: [-0.42, 2.58, -0.14], color: "steel", fine: true },
    { shape: "cylinder", sides: 10, radius: 0.17, height: 0.12, pos: [0, 2.2, -0.08], color: "dark" },
    // ventre étroit à lames, cuve couchée en travers cerclée de cuivre
    { shape: "box", size: [0.42, 0.3, 0.38], pos: [0, 2.38, -0.06], color: "metal" },
    fin({ shape: "box", size: [0.44, 0.035, 0.4], pos: [0, 2.36, -0.06], color: "dark" }),
    { shape: "cylinder", sides: 10, radius: 0.32, height: 0.82, pos: [0, 2.76, -0.12], rot: [0, 0, 90], color: "metal" },
    { shape: "torus", radius: 0.32, tube: 0.035, sides: 10, pos: [0.33, 2.76, -0.12], rot: [0, 0, 90], color: "copper" },
    { shape: "box", size: [0.04, 0.5, 0.06], pos: [-0.3, 2.76, 0.17], rot: [-6, 0, 0], color: "rust", fine: true },
    // proue : deux plaques d'équipe en V, arête rouillée, plaque basse, pièce rapportée
    proue,
    { shape: "box", size: [0.08, 0.46, 0.07], pos: [0, 2.74, 0.27], rot: [-6, 0, 0], color: "rust" },
    basse,
    fin({ shape: "box", size: [0.15, 0.13, 0.03], pos: [-0.18, 2.86, 0.235], rot: [-6, -20, 0], color: "rust" }),
    { shape: "wedge", size: [0.5, 0.12, 0.3], pos: [0, 3.08, -0.04], color: "dark" },
    // tête basse : caisson, visière, œil unique, capteurs de joue
    { shape: "bevel", size: [0.24, 0.18, 0.26], pos: [0, 3.04, 0.3], bevel: 0.04, color: "dark" },
    { shape: "wedge", size: [0.27, 0.06, 0.22], pos: [0, 3.15, 0.32], color: "faction" },
    { shape: "cylinder", sides: 6, radius: 0.06, height: 0.05, pos: [0, 3.03, 0.44], rot: [90, 0, 0], color: "amber" },
    fin({ shape: "cylinder", sides: 6, radius: 0.035, height: 0.08, pos: [0.14, 3.0, 0.37], rot: [90, 0, 0], color: "steel", mirror: true }),
    fin({ shape: "box", size: [0.16, 0.05, 0.14], pos: [0, 2.94, 0.36], color: "steel" }),
    // épaules : support, roulement, épaulière de trois lames superposées
    { shape: "box", size: [0.18, 0.16, 0.22], pos: [0.36, 2.86, -0.08], color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.16, pos: EPAULE, rot: [0, 0, 90], color: "steel", mirror: true },
    epauliere,
    lame,
    fin({ shape: "box", size: [0.22, 0.05, 0.36], pos: [0.74, 2.8, -0.05], rot: [0, 0, -58], color: "metal", mirror: true }),
    // dos : bloc moteur, grille, deux pots inclinés vers l'arrière, durites vers les épaules
    { shape: "bevel", size: [0.46, 0.4, 0.26], pos: [0, 2.7, -0.52], bevel: 0.04, color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.05, height: 0.6, pos: [0.15, 3.04, -0.62], rot: [-24, 0, 0], color: "rust", mirror: true },
    fin({ shape: "cylinder", sides: 6, radius: 0.056, height: 0.03, pos: [0.15, 3.315, -0.742], rot: [-24, 0, 0], color: "amber", mirror: true }),
    fin({ shape: "tube", radius: 0.025, sides: 4, path: [[0.2, 2.62, -0.42], [0.42, 2.8, -0.16]], color: "copper", mirror: true }),
  ];
}

/** Bras (repère du modèle) : de l'épaule penchée au coude, plaque de bras, vérin, coude. */
function bras(): Part[] {
  const [E, C] = [EPAULE_P, COUDE];
  const plaque = entre(surSeg(E, C, 0.12, 0.01, 0.075), surSeg(E, C, 0.7, 0.01, 0.075), 0.035, 0.19, { shape: "box", color: "faction", mirror: true });
  const l = plaque.size?.[1] ?? 0.3;
  return [
    entre(E, C, 0.13, 0.15, { shape: "box", color: "metal", mirror: true }),
    plaque,
    // finitions : rivets de la plaque de bras, couronne dentée du coude, flexible le long du bras
    rivets(plaque, [0.02, q(l * 0.38), 0], [0.02, q(-l * 0.38), 0], 3, 0.013),
    fin({ shape: "tube", radius: 0.016, sides: 4, path: [surSeg(E, C, 0.1, -0.09, -0.02), surSeg(E, C, 0.5, -0.1, -0.03), surSeg(E, C, 0.92, -0.08, -0.02)], color: "rubber", mirror: true }),
    fin(entre(surSeg(E, C, 0.55, 0.02, 0.08), surSeg(E, C, 0.9, 0.02, 0.08), 0.03, 0.16, { shape: "box", color: "rust", mirror: true })),
    fin(entre(surSeg(E, C, 0.1, 0.08), surSeg(E, C, 0.85, 0.08), 0.022, 0, { shape: "cylinder", sides: 6, color: "light", mirror: true })),
    { shape: "cylinder", sides: 6, radius: 0.09, height: 0.2, pos: C, rot: [0, 0, 90], color: "dark", mirror: true },
  ];
}

function buste(): Part[] {
  // antenne fouet derrière la tête, d'aplomb (elle suit le buste penché sans se pencher)
  return porte("tourelle", AXE_BOUVIER, [...voute(torse()), ...bras(), ...suit(AXE_BOUVIER, VOUTE_BOUVIER, [-0.1, 3.13, 0.17], antenne([-0.1, 3.13, 0.17], 0.34, "amber"))]);
}

// ——— Armes (avant-bras, origine au coude ; elles suivent le buste) ———

/** Canons d'origine : caisson, tube à manchon, frein de bouche, poignée, bande de munitions. */
function canons(): Part[] {
  const [x, y, z] = COUDE;
  const flasque: Part = { shape: "box", size: [0.03, 0.15, 0.34], pos: [q(x + 0.095), q(y - 0.01), q(z + 0.16)], color: "rust", mirror: true, fine: true };
  return porte(`sauf:drover_rotary+drover_breach#${RECUL}#canons`, COUDE, [
    { shape: "bevel", size: [0.17, 0.2, 0.5], pos: [x, q(y - 0.02), q(z + 0.2)], bevel: 0.03, color: "dark", mirror: true },
    { shape: "box", size: [0.18, 0.035, 0.4], pos: [x, q(y + 0.095), q(z + 0.2)], color: "faction", mirror: true },
    flasque,
    // finitions : rivets de la flasque, bagues de refroidissement du tube, frette d'équipe du manchon, chargeur
    // tambour sous le caisson, joints du capot
    rivets(flasque, [0.017, 0.05, -0.14], [0.017, 0.05, 0.14], 4, 0.012),
    { shape: "cylinder", sides: 6, radius: 0.05, height: 0.022, pos: [x, y, q(z + 0.84)], rot: [90, 0, 0], color: "dark", mirror: true, fine: true, repeat: { count: 2, step: [0, 0, 0.16] } },
    { shape: "cylinder", sides: 6, radius: 0.067, height: 0.03, pos: [x, y, q(z + 0.56)], rot: [90, 0, 0], color: "faction", mirror: true, fine: true },
    { shape: "cylinder", sides: 8, radius: 0.085, height: 0.1, pos: [x, q(y - 0.16), q(z + 0.08)], rot: [0, 0, 90], color: "rust", mirror: true, fine: true },
    { shape: "box", size: [0.012, 0.012, 0.36], pos: [q(x - 0.045), q(y + 0.114), q(z + 0.2)], color: "black", mirror: true, fine: true, repeat: { count: 2, step: [0.09, 0, 0] } },
    { shape: "cylinder", sides: 6, radius: 0.06, height: 0.32, pos: [x, y, q(z + 0.6)], rot: [90, 0, 0], color: "metal", mirror: true },
    { shape: "cylinder", sides: 6, radius: 0.038, height: 0.74, pos: [x, y, q(z + 0.86)], rot: [90, 0, 0], color: "steel", mirror: true },
    { shape: "box", size: [0.1, 0.075, 0.12], pos: [x, y, q(z + 1.22)], color: "dark", mirror: true },
    fin({ shape: "box", size: [0.11, 0.02, 0.06], pos: [x, y, q(z + 1.22)], color: "black", mirror: true }),
    fin({ shape: "box", size: [0.04, 0.12, 0.06], pos: [x, q(y - 0.16), q(z + 0.34)], rot: [15, 0, 0], color: "steel", mirror: true }),
    fin({ shape: "tube", radius: 0.025, sides: 4, path: [[q(x - 0.05), q(y - 0.11), q(z + 0.12)], [q(x - 0.07), q(y - 0.04), q(z - 0.08)]], color: "copper", mirror: true }),
  ]);
}

/** Canons rotatifs : six tubes autour d'un moyeu, carter, tambour de munitions sous l'avant-bras. */
function rotatifs(): Part[] {
  const [x, y, z] = COUDE;
  const tubes: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI;
    tubes.push({ shape: "cylinder", sides: 5, radius: 0.024, height: 0.62, pos: [q(x + Math.cos(a) * 0.06), q(y + Math.sin(a) * 0.06), q(z + 0.84)], rot: [90, 0, 0], color: "steel", mirror: true, fine: i % 2 === 1 });
  }
  return porte(`si:drover_rotary#coup|x,-4#rotatifs`, COUDE, [
    { shape: "bevel", size: [0.2, 0.22, 0.42], pos: [x, y, q(z + 0.18)], bevel: 0.03, color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.11, height: 0.16, pos: [x, y, q(z + 0.46)], rot: [90, 0, 0], color: "hazard", mirror: true },
    ...tubes,
    { shape: "torus", radius: 0.085, tube: 0.022, sides: 8, pos: [x, y, q(z + 1.12)], rot: [90, 0, 0], color: "dark", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.14, pos: [x, q(y - 0.21), q(z + 0.14)], rot: [0, 0, 90], color: "metal", mirror: true },
    { shape: "box", size: [0.08, 0.1, 0.14], pos: [x, q(y - 0.12), q(z + 0.28)], color: "copper", mirror: true, fine: true },
  ]);
}

/** Canon de brèche : bras droit, gros tube à frein de bouche et culasse ; bras gauche, bouclier de tôle rivetée. */
function breche(): Part[] {
  const [x, y, z] = COUDE;
  return [
    ...porte(`si:drover_breach#coup|x,-10#breche`, COUDE, [
      { shape: "bevel", size: [0.26, 0.28, 0.5], pos: [x, y, q(z + 0.12)], bevel: 0.035, color: "dark" },
      { shape: "cylinder", sides: 10, radius: 0.085, height: 1.1, pos: [x, q(y + 0.02), q(z + 0.9)], rot: [90, 0, 0], color: "metal" },
      { shape: "cylinder", sides: 10, radius: 0.12, height: 0.28, pos: [x, q(y + 0.02), q(z + 0.48)], rot: [90, 0, 0], color: "steel" },
      { shape: "box", size: [0.24, 0.15, 0.2], pos: [x, q(y + 0.02), q(z + 1.48)], color: "dark" },
      { shape: "box", size: [0.26, 0.035, 0.1], pos: [x, q(y + 0.02), q(z + 1.48)], color: "black", fine: true },
      { shape: "torus", radius: 0.095, tube: 0.025, sides: 8, pos: [x, q(y + 0.02), q(z + 0.84)], rot: [90, 0, 0], color: "faction" },
      // chargeur d'obus sous le bras
      { shape: "box", size: [0.18, 0.18, 0.32], pos: [x, q(y - 0.21), z], color: "hazard" },
      ...[-0.06, 0.06].map((dz): Part => fin({ shape: "cone", sides: 6, radius: 0.035, height: 0.09, pos: [x, q(y - 0.07), q(z + dz)], color: "copper" })),
    ]),
    ...porte("si:drover_breach#tourelle", AXE_BOUVIER, [
      { shape: "bevel", size: [0.16, 0.18, 0.42], pos: [-x, y, q(z + 0.16)], bevel: 0.03, color: "dark" },
      { shape: "bevel", size: [0.07, 0.66, 0.6], pos: [q(-x - 0.13), q(y - 0.04), q(z + 0.36)], rot: [0, 8, 0], bevel: 0.025, color: "steel" },
      { shape: "box", size: [0.03, 0.58, 0.09], pos: [q(-x - 0.17), q(y - 0.04), q(z + 0.36)], rot: [0, 8, 0], color: "faction" },
      ...[0.22, -0.3].flatMap((dy): Part[] => [0.12, 0.6].map((dz): Part => fin({ shape: "sphere", radius: 0.025, pos: [q(-x - 0.17 + dz * 0.14), q(y + dy), q(z + dz)], color: "dark" }))),
    ]),
  ];
}

/** Nacelles de roquettes : deux caissons d'aplomb sur les épaulières, alvéoles noires. */
function roquettes(): Part[] {
  const p: Part[] = [];
  for (const s of [1, -1]) {
    const X = q(s * 0.56);
    const nacelle: Part[] = [
      { shape: "bevel", size: [0.28, 0.24, 0.42], pos: [X, 3.2, -0.08], bevel: 0.035, color: "rust" },
      { shape: "box", size: [0.3, 0.05, 0.34], pos: [X, 3.335, -0.08], color: "faction" },
      { shape: "box", size: [0.08, 0.14, 0.14], pos: [X, 3.04, -0.08], color: "dark" },
    ];
    for (const [dx, dy] of [[-0.07, 0.06], [0.07, 0.06], [-0.07, -0.06], [0.07, -0.06], [0, 0]]) nacelle.push({ shape: "cylinder", sides: 6, radius: 0.04, height: 0.04, pos: [q(X + dx), q(3.2 + dy), 0.14], rot: [90, 0, 0], color: "black", fine: dx === 0 });
    p.push(...suit(AXE_BOUVIER, VOUTE_BOUVIER, [X, 3.06, -0.05], nacelle));
  }
  return porte("si:drover_rockets#tourelle", AXE_BOUVIER, p);
}

// ——— Châssis, buste ———

/** Blindage lourd, buste : plaques d'acier épaisses sur la proue, le ventre et les épaulières. */
function plastronLourd(): Part[] {
  return porte("si:drover_plate#tourelle", AXE_BOUVIER, voute([
    { shape: "bevel", size: [0.62, 0.34, 0.1], pos: [0, 2.6, 0.28], rot: [6, 0, 0], bevel: 0.03, color: "steel" },
    { shape: "bevel", size: [0.26, 0.2, 0.08], pos: [0.16, 2.92, 0.26], rot: [-14, 20, 0], bevel: 0.025, color: "steel", mirror: true },
    { shape: "bevel", size: [0.36, 0.07, 0.5], pos: [0.55, 3.09, -0.05], rot: [0, 0, -16], bevel: 0.025, color: "steel", mirror: true },
    { shape: "bevel", size: [0.46, 0.2, 0.07], pos: [0, 2.36, 0.15], rot: [10, 0, 0], bevel: 0.02, color: "metal" },
    { shape: "box", size: [0.56, 0.04, 0.03], pos: [0, 2.68, 0.34], rot: [6, 0, 0], color: "hazard", fine: true },
  ]));
}

/** Plastron réactif : briques explosives en damier sur la proue et les épaulières. */
function reactif(): Part[] {
  const p: Part[] = [];
  [-0.21, -0.07, 0.07, 0.21].forEach((x, i) =>
    [2.66, 2.84].forEach((y, j) => p.push({ shape: "box", size: [0.13, 0.16, 0.07], pos: [x, y, q(0.31 - j * 0.02 - Math.abs(x) * 0.3)], rot: [-6, x > 0 ? 18 : -18, 0], color: (i + j) % 2 ? "rust" : "metal" })),
  );
  for (const z of [-0.12, 0.1]) p.push({ shape: "box", size: [0.16, 0.06, 0.18], pos: [0.56, 3.09, z], rot: [0, 0, -16], color: "metal", mirror: true });
  p.push({ shape: "box", size: [0.5, 0.03, 0.03], pos: [0, 2.75, 0.33], color: "dark", fine: true });
  return porte("si:drover_reactive#tourelle", AXE_BOUVIER, voute(p));
}

// ——— Équipement ———

/** Bras de réparation : bras de grue articulé sur l'épaule gauche, chalumeau cyan, trousse à croix rouge au dos. */
function reparation(): Part[] {
  return porte("si:drover_repair#tourelle", AXE_BOUVIER, voute([
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.1, pos: [-0.34, 3.0, -0.38], color: "dark" },
    entre([-0.34, 3.04, -0.38], [-0.46, 3.44, -0.16], 0.07, 0.07, { shape: "box", color: "hazard" }),
    entre([-0.46, 3.44, -0.16], [-0.56, 3.2, 0.26], 0.06, 0.06, { shape: "box", color: "hazard" }),
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.1, pos: [-0.46, 3.44, -0.16], rot: [0, 0, 90], color: "dark", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.035, height: 0.18, pos: [-0.57, 3.12, 0.32], rot: [40, 0, 0], color: "steel" },
    { shape: "sphere", radius: 0.045, pos: [-0.58, 3.05, 0.37], color: "glow" },
    fin({ shape: "tube", radius: 0.02, sides: 4, path: [[-0.3, 3.0, -0.44], [-0.44, 3.4, -0.24], [-0.55, 3.18, 0.22]], bend: 0.08, color: "black" }),
    ...coffre([0.24, 3.0, -0.52], [0.26, 0.2, 0.2], "light", "dark"),
    { shape: "box", size: [0.05, 0.14, 0.02], pos: [0.24, 3.0, -0.625], color: "red" },
    { shape: "box", size: [0.14, 0.05, 0.02], pos: [0.24, 3.0, -0.625], color: "red" },
  ]));
}

/** Bulle d'escorte : mât d'aplomb au dos, anneaux de cuivre, globe cyan, condensateurs. */
function bulle(): Part[] {
  return porte("si:drover_shield#tourelle", AXE_BOUVIER, [
    ...suit(AXE_BOUVIER, VOUTE_BOUVIER, [0, 2.9, -0.56], [
      { shape: "cylinder", sides: 6, radius: 0.045, height: 0.8, pos: [0, 3.3, -0.56], color: "steel" },
      ...[3.2, 3.38].map((y, i): Part => ({ shape: "torus", radius: q(0.16 - i * 0.03), tube: 0.035, sides: 10, pos: [0, y, -0.56], color: "copper" })),
      { shape: "sphere", radius: 0.12, detail: 1, pos: [0, 3.76, -0.56], color: "glow" },
      { shape: "torus", radius: 0.18, tube: 0.02, sides: 10, pos: [0, 3.76, -0.56], rot: [90, 0, 0], color: "steel", fine: true },
    ]),
    ...voute([-0.3, 0.3].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.065, height: 0.26, pos: [x, 2.62, -0.56], color: "hazard" }))),
  ]);
}

/** Télémètre : barre de visée stéréoscopique en travers au-dessus de la tête, optiques aux bouts, petite parabole. */
function telemetre(): Part[] {
  return porte("si:drover_scope#tourelle", AXE_BOUVIER, voute([
    { shape: "cylinder", sides: 8, radius: 0.045, height: 0.8, pos: [0, 3.22, 0.26], rot: [0, 0, 90], color: "dark" },
    ...[-0.4, 0.4].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.07, height: 0.12, pos: [x, 3.22, 0.26], rot: [0, 0, 90], color: "steel" })),
    ...[-0.4, 0.4].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.045, height: 0.04, pos: [x, 3.22, 0.34], rot: [90, 0, 0], color: "glass" })),
    { shape: "box", size: [0.06, 0.1, 0.06], pos: [0, 3.16, 0.26], color: "steel" },
    { shape: "lathe", sides: 10, profile: [[0, 0], [0.1, 0.025], [0.17, 0.08], [0.19, 0.08], [0.1, 0], [0, -0.025]], pos: [0.2, 3.3, -0.14], rot: [-50, 30, 0], color: "light" },
    { shape: "cylinder", sides: 4, radius: 0.015, height: 0.24, pos: [0.2, 3.2, -0.14], color: "steel", fine: true },
  ]));
}

/** Modèle complet du Bouvier. */
export function bouvier(): Part[] {
  const jambes = (pre: string, parts: () => Part[]): Part[] =>
    ([["jambe_d", 1], ["jambe_g", -1]] as [string, number][]).flatMap(([nom, s]) => jambeGenou(pre, nom, s, HANCHE, GENOU, parts()));
  return [
    ...jambes("", jambe),
    ...jambes("si:drover_servo#", servo),
    ...jambes("si:drover_plate#", cuissard),
    ...bassin(),
    ...buste(),
    ...canons(),
    ...rotatifs(),
    ...breche(),
    ...roquettes(),
    ...plastronLourd(),
    ...reactif(),
    ...reparation(),
    ...bulle(),
    ...telemetre(),
    ...voute(variantesBouvier(AXE_BOUVIER)),
  ].flatMap(allege);
}
