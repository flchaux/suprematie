// La Souche, géants de fin de partie : pilonneur (siège), ruche errante (forme supérieure de la matrone), ver-gouffre
// (forme supérieure du fouisseur), méduse céleste (forme supérieure de la raie). Voir docs/spec/races.md, « Géants de la
// Souche », et souche.ts pour le style.
//
// Mêmes matières que les autres organismes : chitine noire luisante (black), os (dry), chair rouille et verte
// (rust, leaf_dark), écorce (wood), sève vert acide lumineuse (acid), yeux ambrés ; la couleur du joueur sur les
// grandes plaques, les bandes et les lèvres. Le jeu met chaque modèle à la taille de son unité d'après sa plus grande
// largeur au sol : ce sont la hauteur et la silhouette qui font le géant (bouche à feu dressée, dôme haut sur pattes,
// avant du ver levé).
//
// Pivots : pattes articulées, cuisse « patte… », tibia « pgenou… » et tarse « pcheville… » (trépied alterné) ; « tourelle » (bouche à feu du pilonneur, tête de la ruche, avant
// dressé du ver) ; anneaux « ondule… » du corps du ver couché au sol (de la nuque vers la queue). Méduse céleste : poche
// qui respire (« souffle », et sa membrane translucide « souffle_voile »), deux faisceaux de filaments qui se balancent (« ondule2 », « ondule3 »), quatre bras
// buccaux qui se referment sur la proie à chaque prise (« croc|… »).
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { D, SIX_PATTES, add, along, bille, blob, chaine, corne, courbe, cross, effile, eul, frame, lame, levres, meridien, oeuf, plaque, pol, r3, respire, sixPattes, sub, unit, V, vivants, yeux } from "./souche.ts";

type Prof = [number, number][];

/** Cône posé par sa base en `p`, dirigé selon `d`. */
const epine = (p: Vec3, d: Vec3, r: number, h: number, color: ColorName = "dry", extra: Partial<Part> = {}, sides = 5): Part =>
  ({ shape: "cone", sides, radius: r, height: h, pos: add(p, unit(d), h / 2), rot: along(d), color, ...extra });

/** Pièces de détail (retirées de loin). */
const fin = (ps: Part[]): Part[] => ps.map((p): Part => ({ ...p, fine: true }));

const TOUR: Partial<Part> = { parent: "tourelle" };

/** Rayon d'un profil tourné à la hauteur `y` (interpolé). */
function rayonA(p: Prof, y: number): number {
  for (let i = 1; i < p.length; i++) {
    const [r0, y0] = p[i - 1], [r1, y1] = p[i];
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1);
  }
  return p[p.length - 1][0];
}

/** Deux vecteurs perpendiculaires à `d` (repère d'un anneau ou d'une bouche) : le premier reste horizontal. */
function base2(d: Vec3): [Vec3, Vec3] {
  const u = Math.abs(d[1]) > 0.99 ? ([1, 0, 0] as Vec3) : unit([d[2], 0, -d[0]]);
  return [u, unit(cross(d, u))];
}

// =====================================================================================================
// Pilonneur
// =====================================================================================================

// colosse de siège : corps massif de chair rouille, voûté, sous un dos de plaques de chitine et d'équipe ; sur la
// croupe, une énorme poche de fiel lumineux serrée de côtes noires et d'une sangle d'équipe ; sur le garrot, une
// bouche à feu vivante (pivot « tourelle ») : un long fût de chair annelé de chitine, dressé vers l'avant et le haut,
// gueule cerclée d'équipe hérissée d'os où luit le fiel ; tête basse de bélier à cornes d'os ; six pattes trapues
const POCHE: Prof = [[0, 0], [0.52, 0.05], [0.74, 0.3], [0.78, 0.62], [0.64, 0.94], [0.34, 1.12], [0, 1.16]];
const PO0: Vec3 = [0, 1.45, -0.9];
const FUT: Vec3[] = [[0, 1.95, 0.05], [0, 2.45, 0.32], [0, 2.95, 0.72], [0, 3.3, 1.18]];
const BOUCHE: Vec3 = FUT[3];
const BOUCHE_D = unit(sub(FUT[3], FUT[2]));
/** Hauteur du dos du pilonneur (corps ellipsoïde) en (x, z). */
const poY = (x: number, z: number): number => 1.22 + 0.78 * Math.sqrt(Math.max(0, 1 - x * x - ((z + 0.1) / 1.55) ** 2));
/** Point du flanc droit du pilonneur à la hauteur `y` et à l'abscisse `z`, décalé de `off` vers l'extérieur. */
const poF = (y: number, z: number, off = 0): Vec3 => V(Math.sqrt(Math.max(0, 1 - ((y - 1.22) / 0.78) ** 2 - ((z + 0.1) / 1.55) ** 2)) + off, y, z);
/**
 * Bande de carapace en travers du dos (coque `loft` couchée le long de x) : épouse le dos à l'abscisse `z`, de -X à X,
 * plus épaisse au milieu ; bord arrière relevé de `tilt` degrés, pour que chaque bande chevauche la suivante.
 */
function bandeDos(z: number, X: number, d: number, t: number, color: ColorName, extra: Partial<Part> = {}, tilt = 7): Part {
  const y0 = poY(0, z);
  const sections = [-1, -0.8, -0.5, 0, 0.5, 0.8, 1].map((u): [number, number, number, number] => {
    const x = u * X;
    const k = 1 - 0.45 * u * u;
    return [r3(x), r3(d * (1 - 0.3 * u * u)), r3(t * k), r3(poY(x * 0.97, z) + t * 0.55 - y0)];
  });
  return { shape: "loft", sides: 10, round: 2.4, sections, pos: [0, r3(y0), z], rot: [tilt, 90, 0], color, ...extra };
}
/** Plaques de cuisse (chitine d'équipe) des six pattes du pilonneur, portées par leur cuisse (« patte… »). */
const PO_HIPS: [Vec3, number][] = [[[0.85, 1.0, 0.8], -32], [[0.95, 0.98, -0.1], 0], [[0.85, 0.98, -1.0], 32]];
const cuissards = (): Part[] => PO_HIPS.flatMap(([hip, yaw], i) => ([1, -1] as const).flatMap((s): Part[] => {
  const [h, k] = chaine(hip, yaw, [[28, 0.55]]).map((p): Vec3 => [p[0] * s, p[1], p[2]]);
  const f = sub(k, h);
  const mid = add(add(h, f, 0.55), [0.04 * s, 0.15, 0]);
  const parent = `patte_${SIX_PATTES[i][s > 0 ? 0 : 1]}`;
  return [
    plaque(0.24, mid, [0.35 * s, 1, 0], f, [0.95, 0.38, 1.35], i === 1 ? "black" : "faction", { parent, fine: i === 1 }),
    epine(add(mid, [0, 0.07, 0]), add(f, [0, 0.9, 0], 0.5), 0.05, 0.22, "dry", { parent, fine: true }, 4),
  ];
}));
const pounder: Model = {
  parts: [
    // corps voûté et ventre
    blob(1.0, [0, 1.22, -0.1], [1.0, 0.78, 1.55], "rust"),
    blob(0.7, [0, 0.82, 0.1], [1.15, 0.6, 1.5], "leaf_dark"),
    // dos : bandes de carapace segmentée qui se chevauchent (et la nuque), plaques de flanc
    ...[0.75, 0.25, -0.25].flatMap((z, i): Part[] => [
      bandeDos(z, 0.84, 0.29, 0.1, i % 2 ? "faction" : "black"),
      plaque(0.36, [0.72, 1.5, z], [0.85, 0.55, 0], [0, 0, 1], [1, 0.32, 1.1], i % 2 ? "black" : "faction", { mirror: true, fine: i === 2 }),
      epine(poF(poY(0.62, z) + 0.06, z - 0.08, 0) as Vec3, [0.7, 1, -0.5], 0.05, 0.3, "dry", { mirror: true, fine: i !== 1 }, 4),
    ]),
    bandeDos(1.12, 0.62, 0.2, 0.08, "black", { fine: true }),
    // nuque : bourrelets de chair entre la tête et le dos
    blob(0.3, [0, 1.38, 1.18], [1.5, 0.55, 0.7], "rust", { fine: true }),
    // flancs de la croupe : côtes d'os, glandes à fiel en capsule à lèvres noires
    ...[-0.7, -1.08].map((z): Part => ({ shape: "tube", radius: 0.05, sides: 5, path: [poF(1.78, z, 0.02), poF(1.45, z, 0.05), poF(1.08, z - 0.05, 0.03)], bend: 0.2, color: "dry", mirror: true, fine: true })),
    { shape: "capsule", radius: 0.17, height: 0.62, sides: 10, pos: [0.7, 1.58, -0.95], rot: [90, 0, 0], color: "acid", mirror: true },
    { shape: "torus", radius: 0.15, tube: 0.035, sides: 10, pos: [0.7, 1.58, -0.7], rot: [90, 0, 0], color: "black", mirror: true, fine: true, repeat: { count: 2, step: [0, 0, -0.5] } },
    { shape: "capsule", radius: 0.11, height: 0.38, sides: 8, pos: [0.56, 1.3, -1.42], rot: [90, 0, 0], color: "acid", mirror: true, fine: true },
    // pores de sève le long du bas des flancs, entre les pattes
    bille(0.045, poF(1.2, 0.42, -0.01), [0.6, 1, 1], "acid", { mirror: true, fine: true, repeat: { count: 2, step: [0, 0.12, -0.12] } }),
    bille(0.045, poF(1.22, -0.5, -0.01), [0.6, 1, 1], "acid", { mirror: true, fine: true, repeat: { count: 2, step: [0, 0.12, -0.12] } }),
    // plaques de cuisse
    ...cuissards(),
    // poche de fiel
    { shape: "lathe", sides: 16, profile: POCHE, pos: PO0, color: "acid" },
    ...[0, 60, 120, 180, 240, 300].map((a, i) => meridien(POCHE, PO0, a + 30, 0.02, 1, 5, 0.07, "black", { fine: i % 2 === 1 })),
    { shape: "torus", radius: 0.78, tube: 0.09, sides: 16, pos: add(PO0, [0, 0.55, 0]), color: "faction" },
    { shape: "lathe", sides: 12, profile: [[0.36, 1.08], [0.2, 1.2], [0, 1.24]], pos: PO0, color: "black" },
    ...[30, 150, 270].map((a): Part => epine(add(PO0, pol(0.3, a, 1.12)), add(pol(0.7, a, 0), [0, 1, 0]), 0.07, 0.45)),
    // bouche à feu sur le garrot
    bille(0.48, [0, 1.85, 0.0], [1, 0.8, 1], "black", { pivot: "tourelle" }),
    { shape: "tube", radius: 0.3, sides: 10, path: FUT, bend: 0.4, color: "rust", ...TOUR },
    ...[0.2, 0.45, 0.7].map((t, i): Part => {
      const k = Math.min(2, Math.floor(t * 3));
      const p = add(FUT[k], sub(FUT[k + 1], FUT[k]), t * 3 - k);
      return { shape: "torus", radius: 0.31, tube: 0.07, sides: 12, pos: p, rot: along(sub(FUT[k + 1], FUT[k])), color: "black", ...TOUR, fine: i === 1 };
    }),
    // bourrelets de chair entre les anneaux, veines de fiel au dos du fût
    ...[0.08, 0.33, 0.58, 0.83].map((t): Part => {
      const k = Math.min(2, Math.floor(t * 3));
      const p = add(FUT[k], sub(FUT[k + 1], FUT[k]), t * 3 - k);
      return { shape: "torus", radius: 0.29, tube: 0.045, sides: 12, pos: p, rot: along(sub(FUT[k + 1], FUT[k])), color: "rust", ...TOUR, fine: true };
    }),
    ...[[1, 0.036, 0], [-1, 0.026, 1]].map(([s, r, i]): Part => {
      const c = courbe(FUT, 8);
      return {
        shape: "tube", radius: r, sides: 5, bend: 0.06, color: "acid", ...TOUR, fine: i > 0,
        path: c.slice(i, 7 - i).map((p, j): Vec3 => {
          const d = unit(sub(c[Math.min(7, i + j + 1)], c[Math.max(0, i + j - 1)]));
          return add(add(p, [0, d[2], -d[1]], 0.275), [s * (0.05 + 0.08 * Math.sin((j + i) * 1.9)), 0, 0]);
        }),
      };
    }),
    { shape: "lathe", sides: 14, profile: [[0.3, -0.1], [0.42, 0.1], [0.5, 0.28], [0.44, 0.34]], pos: BOUCHE, rot: along(BOUCHE_D), color: "black", ...TOUR },
    { shape: "torus", radius: 0.45, tube: 0.08, sides: 14, pos: add(BOUCHE, BOUCHE_D, 0.32), rot: along(BOUCHE_D), color: "faction", ...TOUR },
    bille(0.28, add(BOUCHE, BOUCHE_D, 0.22), [1, 0.5, 1], "acid", { rot: along(BOUCHE_D), ...TOUR }),
    ...[0, 60, 120, 180, 240, 300].map((a, i): Part => {
      const [u, v] = base2(BOUCHE_D);
      const r = add(add([0, 0, 0], u, Math.cos(a * D)), v, Math.sin(a * D));
      return epine(add(add(BOUCHE, BOUCHE_D, 0.3), r, 0.44), add(r, BOUCHE_D, 0.8), 0.06, 0.4, "dry", { ...TOUR, fine: i % 2 === 1 });
    }),
    // côtes qui tiennent le fût
    ...[-1, 1].map((s): Part => ({ shape: "tube", radius: 0.08, sides: 5, path: [[s * 0.45, 1.75, -0.15], [s * 0.4, 2.3, 0.15], [s * 0.3, 2.62, 0.48]], bend: 0.2, color: "dry", ...TOUR })),
    // tête de bélier
    blob(0.5, [0, 1.02, 1.5], [1.05, 0.8, 1.05], "black"),
    plaque(0.45, [0, 1.32, 1.62], [0, 1, 0.6], [0, -0.5, 1], [1.2, 0.4, 1.1], "dry"),
    ...corne([[0.34, 1.3, 1.5], [0.82, 1.42, 1.38], [0.98, 1.0, 1.7], [0.7, 0.72, 2.0]], 0.15, 2, "dry", { mirror: true }),
    yeux(0.26, 1.12, 1.95, 0.06),
    yeux(0.4, 1.0, 1.85, 0.045, "amber", { fine: true }),
    bille(0.18, [0, 0.82, 1.98], [1.4, 0.6, 0.8], "acid"),
    // crocs autour de la gueule, joues de chitine, arcade d'os
    epine([-0.18, 0.95, 1.97], [0, -1, 0.25], 0.035, 0.16, "dry", { fine: true, repeat: { count: 4, step: [0.12, 0, 0] } }, 4),
    epine([-0.12, 0.7, 1.95], [0, 1, 0.3], 0.03, 0.12, "dry", { fine: true, repeat: { count: 3, step: [0.12, 0, 0] } }, 4),
    plaque(0.26, [0.4, 1.0, 1.66], [1, 0.25, 0.35], [0, -0.3, 1], [0.8, 0.35, 1.2], "black", { mirror: true }),
    { shape: "tube", radius: 0.045, sides: 5, path: [[0.12, 1.22, 1.96], [0.26, 1.2, 1.9], [0.36, 1.13, 1.78]], bend: 0.1, color: "dry", mirror: true, fine: true },
    // queue courte, bourrelets et épines
    ...effile([[0, 1.0, -1.55], [0, 0.85, -2.0], [0, 0.6, -2.3]], 0.3, 0.16, "black"),
    { shape: "torus", radius: 0.26, tube: 0.05, sides: 10, pos: [0, 0.94, -1.76], rot: [70, 0, 0], color: "rust", fine: true },
    epine([0, 1.22, -1.7], [0, 1, -0.9], 0.05, 0.24, "dry", { fine: true, repeat: { count: 2, step: [0, -0.2, -0.3] } }, 4),
    // six pattes trapues
    ...sixPattes([[0.85, 1.0, 0.8], [0.95, 0.98, -0.1], [0.85, 0.98, -1.0]], [-32, 0, 32], [[28, 0.55], [-80, 0]], 0.17, "black", "rust", "dry", "dry", true),
  ],
};

// =====================================================================================================
// Ruche errante
// =====================================================================================================

// ruche vivante : haut dôme d'écorce porté très haut sur six longues pattes arquées ; rangées d'alvéoles lumineuses
// cerclées de chitine, deux bandes d'équipe, côtes noires ; au sommet, une couronne de plaques d'équipe et trois
// cheminées d'où sort la sève ; sous le dôme, un abdomen pondeur de chair qui porte une grappe d'œufs et dépasse
// à l'arrière en une poche de mise bas (orifice à quatre lèvres « porte|… », d'où naissent les rongeurs) ; à l'avant, la
// tête de la matrone (pivot « tourelle ») sous sa collerette d'équipe
const DOME: Prof = [[0, 0], [1.1, 0.04], [1.5, 0.4], [1.62, 0.92], [1.46, 1.42], [1.08, 1.82], [0.56, 2.06], [0, 2.12]];
const DO0: Vec3 = [0, 1.75, -0.25];
const RZ = 1.12;
/** Point de la surface du dôme à l'angle `a` (degrés, 0 vers l'avant) et à la hauteur `y` du profil, poussé de `off`. */
const dome = (a: number, y: number, off = 0): Vec3 => {
  const r = rayonA(DOME, y) + off;
  return V(DO0[0] + Math.sin(a * D) * r, DO0[1] + y, DO0[2] + Math.cos(a * D) * r * RZ);
};
const domeN = (a: number, y: number): Vec3 => unit(sub(dome(a, y, 0.1), dome(a, y)));
const ALVEOLES: [number, number, number][] = [
  // hauteur, premier angle, pas
  [0.55, 0, 30], [1.05, 15, 30], [1.5, 0, 36],
];
const HT: Vec3 = [0, 2.3, 1.7];
const hive: Model = {
  parts: [
    { shape: "lathe", sides: 18, profile: DOME, pos: DO0, scale: [1, 1, RZ], color: "wood" },
    { shape: "lathe", sides: 16, profile: [[0, -0.32], [0.9, -0.2], [1.1, 0.04]], pos: DO0, scale: [1, 1, RZ], color: "rust" },
    ...[0.3, 1.25].map((y, i): Part => ({ shape: "torus", radius: r3(rayonA(DOME, y) + 0.02), tube: 0.09, sides: 18, pos: add(DO0, [0, y, 0]), scale: [1, 1, RZ], color: "faction", fine: i === 2 })),
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => meridien(DOME, DO0, a + 22, 0.015, 1, 6, 0.05, "black", { scale: [1, 1, RZ], fine: i % 2 === 1 })),
    // alvéoles lumineuses cerclées de chitine (l'arrière seulement en détail)
    ...ALVEOLES.flatMap(([y, a0, step], row) => {
      const out: Part[] = [];
      for (let a = a0; a < 360; a += step) {
        const back = a > 100 && a < 260;
        const n = domeN(a, y);
        out.push(plaque(0.16, dome(a, y, 0.01), n, [0, 1, 0], [1, 0.45, 1.1], "acid", { fine: back && row > 0 }));
        out.push({ shape: "torus", radius: 0.16, tube: 0.04, sides: 6, pos: dome(a, y, 0.03), rot: along(n), color: "black", fine: back || row === 2 });
      }
      return out;
    }),
    // couronne et cheminées
    ...[0, 72, 144, 216, 288].map((a, i): Part => plaque(0.34, dome(a + 36, 1.92, 0.02), domeN(a + 36, 1.92), [0, 1, 0], [0.9, 0.3, 1.2], i % 2 ? "black" : "faction")),
    ...[0, 120, 240].flatMap((a, i): Part[] => {
      const p = add(DO0, pol(0.42, a + 60, 2.0));
      return [
        { shape: "lathe", sides: 10, profile: [[0.24, 0], [0.2, 0.3], [0.15, 0.55], [0.2, 0.66], [0.13, 0.7]], pos: p, color: "black" },
        bille(0.13, add(p, [0, 0.66, 0]), [1, 0.5, 1], "acid", { fine: i > 0 }),
        ...fin([0, 120, 240].map((b): Part => epine(add(p, pol(0.16, b, 0.62)), add(pol(0.6, b, 0), [0, 1, 0]), 0.03, 0.2))),
      ];
    }),
    ...[30, 150, 270].map((a, i): Part => epine(dome(a, 1.62, -0.02), add(domeN(a, 1.62), [0, 0.6, 0]), 0.09, 0.8, "dry", { fine: i > 0 })),
    // abdomen pondeur et sa grappe d'œufs
    blob(0.6, [0, 1.25, -1.0], [0.9, 0.75, 1.35], "rust"),
    ...[-1.3, -0.7].map((z): Part => ({ shape: "torus", radius: 0.5, tube: 0.06, sides: 12, pos: [0, 1.22, z], rot: [90, 0, 0], scale: [1, 0.75, 1], color: "faction" })),
    ...oeuf([0, 0.42, -1.25], 0.85, "rust"),
    ...oeuf([0.34, 0.5, -0.92], 0.7, "rust"),
    ...oeuf([-0.3, 0.48, -1.6], 0.7, "rust").map((p): Part => ({ ...p, fine: true })),
    { shape: "tube", radius: 0.08, sides: 5, path: [[0, 0.95, -1.15], [0.05, 0.75, -1.2], [0, 0.65, -1.25]], bend: 0, color: "acid" },
    // poche de mise bas : dernier anneau de l'abdomen, qui dépasse du dôme vers l'arrière ; au bout, l'orifice à quatre
    // lèvres qui s'ouvrent quand naît un rongeur
    blob(0.42, [0, 1.1, -1.98], [0.78, 0.72, 1.0], "rust"),
    { shape: "torus", radius: 0.32, tube: 0.055, sides: 12, pos: [0, 1.1, -1.85], rot: [90, 0, 0], scale: [1, 0.9, 1], color: "faction" },
    plaque(0.3, [0, 1.36, -2.02], [0, 1, -0.2], [0, 0, 1], [0.9, 0.25, 1.1], "black"),
    ...levres("mise_bas", [0, 1.06, -2.34], [0, 0, -1], [0, 1, 0], 4, 0.25, 0.24, [75, 55, 50, 55], ["faction", "rust"], "black"),
    // vrilles nourricières sous le dôme
    ...fin([[0.8, 0.2], [0.6, -0.6], [-0.2, 0.5]].map(([x, z]): Part => ({ shape: "tube", radius: 0.05, sides: 4, path: [[x, 1.55, z], [x * 1.1, 1.0, z + 0.1], [x * 0.9, 0.7, z + 0.15]], bend: 0, color: "rust", mirror: true }))),
    // tête de matrone et collerette
    bille(0.5, HT, [1, 1, 1.1], "leaf_dark", { pivot: "tourelle" }),
    ...[-120, -80, -40, 0, 40, 80, 120].map((a, i): Part => {
      const r = unit([Math.sin(a * D), Math.cos(a * D), -0.4]);
      const t: Vec3 = [Math.cos(a * D), -Math.sin(a * D), 0];
      return { shape: "extrude", profile: [[0, -0.14], [0.36, -0.3], [0.7, -0.24], [0.82, 0], [0.7, 0.24], [0.36, 0.3], [0, 0.14]], depth: 0.06, pos: add(add(HT, [0, 0.1, -0.1]), r, 0.18), rot: eul(frame(r, t)), color: i % 2 ? "rust" : "faction", ...TOUR };
    }),
    blob(0.52, add(HT, [0, 0.0, 0.42]), [0.85, 1.0, 1.15], "dry", TOUR),
    plaque(0.36, add(HT, [0, 0.42, 0.42]), [0, 1, 0.3], [0, 0, 1], [1.2, 0.3, 1], "black", TOUR),
    yeux(0.22, HT[1] + 0.2, HT[2] + 0.84, 0.08, "amber", TOUR),
    { shape: "torus", radius: 0.17, tube: 0.07, sides: 10, pos: add(HT, [0, -0.14, 0.92]), rot: [80, 0, 0], color: "rust", ...TOUR },
    bille(0.13, add(HT, [0, -0.14, 0.93]), [1.1, 1, 0.6], "acid", TOUR),
    // six longues pattes arquées
    ...sixPattes([[1.05, 1.95, 0.8], [1.35, 1.95, -0.2], [1.05, 1.95, -1.15]], [-40, 0, 40], [[42, 0.95], [-28, 0.7], [-82, 0]], 0.2, "black", "rust", "dry", "dry", true),
  ],
  // les rongeurs naissent dans l'abdomen, sortent par l'orifice arrière et se laissent tomber derrière la ruche
  exits: [[[0, 1.22, -1.3], [0, 1.1, -1.98], [0, 1.06, -2.36], [0, 0.95, -2.75], [0, 0, -3.15]]],
};

// =====================================================================================================
// Ver-gouffre
// =====================================================================================================

// ver géant : long corps annelé couché au sol (anneaux « ondule… » qui se chevauchent, en deux tons de peau
// alternés), un arceau de chitine sur deux à la couleur d'équipe, une rangée d'épines d'os sur l'échine, de fines
// soies sur les flancs (pièces fines : pas au loin) ; l'avant se dresse très haut (pivot
// « tourelle ») et s'ouvre en une gueule ronde tournée vers l'avant : quatre grandes lèvres d'os en corolle, lèvre
// d'équipe, deux couronnes de crocs tournés vers l'intérieur, gorge de sève lumineuse ; queue effilée
/** Ligne du corps : centre de chaque anneau et rayon, de la gueule vers la queue. */
const VG: [Vec3, number][] = [
  [[0, 4.1, 1.15], 0.8], [[0, 3.05, 0.95], 0.86], [[0, 1.95, 0.55], 0.92], [[0.15, 0.9, -0.3], 0.92],
  [[0.32, 0.8, -1.3], 0.88], [[0.12, 0.74, -2.22], 0.8], [[-0.2, 0.66, -3.05], 0.68], [[-0.12, 0.55, -3.8], 0.52],
];
/** Anneaux dressés (portés par la tourelle) : les trois premiers ; les suivants ondulent. */
const DRESSES = 3;
function anneauVer(k: number): Part[] {
  const [p, r] = VG[k];
  const a = VG[Math.max(0, k - 1)][0], b = VG[Math.min(VG.length - 1, k + 1)][0];
  // t : vers l'avant du corps (vers la gueule)
  const t = unit(sub(a, b));
  const [u] = base2(t);
  const dos = unit(cross(u, t));
  const porte: Partial<Part> = k < DRESSES ? (k === DRESSES - 1 ? { pivot: "tourelle" } : TOUR) : { pivot: `ondule${k - DRESSES + 2}` };
  const suite: Partial<Part> = k < DRESSES ? TOUR : { parent: `ondule${k - DRESSES + 2}` };
  // anneaux plus longs que leur écart, aux bouts à peine resserrés : ils se chevauchent, le corps paraît continu
  const L = 1.25;
  return [
    { shape: "lathe", sides: 12, profile: [[r * 0.88, -L * 0.55], [r, -L * 0.28], [r * 0.98, L * 0.25], [r * 0.88, L * 0.55]].map(([x, y]): [number, number] => [r3(x), r3(y)]), pos: p, rot: along(t), color: k % 2 ? "wood" : "rust", ...porte },
    // arceau de chitine sur le dos (demi-anneau) et bourrelet
    { shape: "torus", radius: r3(r * 1.0), tube: r3(0.12 * r), sides: 14, arc: 200, pos: add(p, t, -0.18), rot: mulRot(t, dos), color: k % 2 ? "black" : "faction", ...suite },
    plaque(r * 0.55, add(p, dos, r * 0.92), dos, t, [1.3, 0.35, 1.0], "black", suite),
    epine(add(p, dos, r * 1.05), add(dos, t, -0.5), 0.09 * r, 0.75 * r, "dry", { ...suite, fine: k % 2 === 1 }),
    ...([1, -1] as const).map((c): Part => bille(0.11 * r, add(add(p, u, c * r * 0.93), dos, 0.15), [0.8, 1.3, 0.8], "acid", { ...suite, fine: true })),
    ...([1, -1] as const).map((c): Part => epine(add(add(p, u, c * r * 0.9), dos, -0.3 * r), add(add([0, 0, 0], u, c), t, -0.6), 0.04 * r, 0.38 * r, "dry", { ...suite, fine: true })),
  ];
}
/** Rotation d'un tore (axe y) pour qu'il ceinture le corps de direction `t`, son arc ouvert vers le ventre. */
function mulRot(t: Vec3, dos: Vec3): Vec3 {
  // axe y du tore le long du corps ; son départ d'arc (x local) vers le ventre, pour que l'arc couvre le dos
  const Y = unit(t);
  const X0 = unit(add([0, 0, 0], dos, -1));
  const Z = unit(cross(X0, Y));
  const X = cross(Y, Z);
  // arc de 200° depuis -dos : on décale de -10° pour le centrer sur le dos
  const c = Math.cos(-10 * D), s = Math.sin(-10 * D);
  const Xr: Vec3 = [X[0] * c + Z[0] * s, X[1] * c + Z[1] * s, X[2] * c + Z[2] * s];
  const Zr = unit(cross(Xr, Y));
  return eul([Xr[0], Y[0], Zr[0], Xr[1], Y[1], Zr[1], Xr[2], Y[2], Zr[2]]);
}
const GO = VG[0][0];
const GD: Vec3 = unit([0, 0.3, 1]);
const [GU, GV] = base2(GD);
const autour = (r: number, a: number, f: number): Vec3 => add(add(add(GO, GD, f), GU, r * Math.cos(a * D)), GV, r * Math.sin(a * D));
const chasmWorm: Model = {
  parts: [
    // mottes de terre au pied du corps (seules pièces fixes : tout le reste bouge)
    ...([[0.95, -0.2, 0.18], [-0.9, -0.9, 0.14], [0.7, -1.8, 0.12], [-0.6, 0.5, 0.15]] as Vec3[]).map(([x, z, r], i): Part => bille(r, [x, 0.12, z], [1.2, 0.7, 1], "rock", { fine: i > 1 })),
    ...VG.flatMap((_, k) => anneauVer(k)),
    // queue
    ...effile([VG[7][0], [0.05, 0.42, -4.4], [0.15, 0.3, -4.9]], 0.42, 0.22, "black", { parent: `ondule${VG.length - DRESSES + 1}` }, undefined, 6),
    // gueule : collet, lèvre d'équipe, gorge lumineuse
    { shape: "lathe", sides: 16, profile: [[0.78, -0.3], [0.9, 0.0], [0.94, 0.22], [0.86, 0.36]], pos: GO, rot: along(GD), color: "black", ...TOUR },
    { shape: "torus", radius: 0.86, tube: 0.12, sides: 16, pos: add(GO, GD, 0.38), rot: along(GD), color: "faction", ...TOUR },
    { shape: "lathe", sides: 14, profile: [[0, -0.1], [0.5, 0.0], [0.7, 0.3]], pos: add(GO, GD, 0.05), rot: along(GD), color: "rust", ...TOUR },
    blob(0.42, add(GO, GD, 0.12), [1, 0.45, 1], "acid", { rot: along(GD), ...TOUR }),
    // deux couronnes de crocs tournés vers la gorge
    ...[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a, i): Part => epine(autour(0.74, a, 0.4), add(add([0, 0, 0], sub(GO, autour(0.74, a, 0)), 1), GD, -0.2), 0.08, 0.5, "dry", { ...TOUR, fine: i % 2 === 1 })),
    ...fin([15, 75, 135, 195, 255, 315].map((a): Part => epine(autour(0.5, a, 0.28), add(sub(GO, autour(0.5, a, 0)), GD, -0.4), 0.06, 0.36, "dry", TOUR))),
    // quatre grandes lèvres d'os en corolle
    ...[45, 135, 225, 315].map((a, i): Part => {
      const r = unit(sub(autour(1, a, 0), GO));
      return lame(autour(0.84, a, 0.3), add(GD, r, 0.35), add([0, 0, 0], r, -1), 1.0, 0.62, 0.5, 0.09, "dry", { ...TOUR, fine: i > 1 });
    }),
    ...[0, 90, 180, 270].map((a): Part => plaque(0.3, autour(0.95, a, 0.05), unit(sub(autour(1, a, 0), GO)), GD, [1.2, 0.32, 1], "black", TOUR)),
    // petits yeux enfoncés sur la nuque
    ...fin([-1, 1].map((s): Part => bille(0.08, add(add(VG[1][0], GU, s * 0.78), [0, 0.2, 0.25]), 1, "amber", TOUR))),
  ],
};

// =====================================================================================================
// Méduse céleste
// =====================================================================================================

// immense poche de gaz qui dérive à basse altitude (le modèle est posé à son altitude : y = 0 sous l'ombrelle, les
// filaments descendent presque jusqu'au sol), créature des abysses plutôt que bête de chair : haute ombrelle bleu nuit
// translucide (membrane : couleur « glass », chair de la Souche) qui laisse voir son estomac cyan et ses quatre
// gonades vert acide, parcourue de veines cyan lumineuses et de côtes pâles, doublure
// bleu glacier, sommet coiffé d'une couronne de plaques de chitine d'équipe et de sacs de gaz vert acide (la sève de la
// Souche), bourrelet d'équipe au bord et collerette de lobes festonnés ; dessous, une gorge cyan lumineuse, quatre bras
// buccaux pâles frangés (ils se referment sur la proie) et une forêt de longs filaments pâles perlés de gouttes
// d'acide, qui se balancent en deux faisceaux
const OMBRELLE: Prof = [[1.92, -0.12], [1.98, 0.12], [1.9, 0.5], [1.68, 0.92], [1.32, 1.3], [0.86, 1.58], [0.4, 1.74], [0, 1.78]];
/** Point de la surface de l'ombrelle à l'angle `a` (degrés) et au rang `i` du profil, poussé de `off`. */
const omb = (a: number, i: number, off = 0): Vec3 => pol(OMBRELLE[i][0] + off, a, OMBRELLE[i][1]);
/** Filament : de l'ombrelle (rayon `r`, angle `a`) jusqu'à `bas`, ondulé ; perles d'acide le long et goutte au bout. */
function filament(r: number, a: number, bas: number, epais: number, pivot: string, k: number): Part[] {
  const pts: Vec3[] = [0, 1, 2, 3, 4].map((i): Vec3 => {
    const t = i / 4;
    const ondul = Math.sin(t * Math.PI * 1.6 + a * D * 3) * 0.12 * t;
    return pol(r * (1 - 0.12 * t) + ondul, a + 9 * t * (k % 2 ? 1 : -1), -0.05 + (bas + 0.05) * t);
  });
  return [
    { shape: "tube", radius: epais, sides: 4, path: pts, bend: 0.3, color: k % 3 === 0 ? "glass" : "ice", parent: pivot },
    ...[1, 3].map((i): Part => bille(epais * 1.9, pts[i], [1, 1.5, 1], "acid", { parent: pivot, fine: true })),
    bille(epais * 2.2, pts[4], [1, 1.8, 1], "acid", { parent: pivot }),
  ];
}
/** Bras buccal : ruban frangé qui pend du centre, charnière à la gorge (pivot de morsure). */
function brasBuccal(a: number, pivot: string): Part[] {
  const path: Vec3[] = [pol(0.32, a, -0.25), pol(0.42, a, -0.8), pol(0.34, a + 12, -1.4), pol(0.48, a - 8, -2.0), pol(0.4, a, -2.35)];
  return [
    // (la charnière : une bossette à la gorge porte le pivot)
    bille(0.13, path[0], 1, "ice", { pivot }),
    { shape: "tube", radius: 0.11, sides: 5, path, bend: 0.25, color: "ice", parent: pivot },
    ...[1, 2, 3].map((i): Part => ({ ...lame(path[i], pol(1, a, 0.2), pol(-1, a, 0), 0.4, 0.18, 0.4, 0.03, "faction"), parent: pivot, fine: i === 2 })),
    ...[1, 3].map((i): Part => bille(0.09, add(path[i], pol(0.1, a, 0)), 1, "acid", { parent: pivot, fine: true })),
  ];
}
const FIL_A = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const medusa: Model = {
  parts: [
    // ombrelle qui respire : membrane translucide bleu nuit et sa doublure glacier (pivot « souffle_voile », dessiné
    // transparent : voir isVeil, render/materials.ts) ; on voit au travers les organes lumineux du dedans
    ...respire([
      { shape: "lathe", sides: 20, profile: OMBRELLE, pos: [0, 0, 0], color: "glass" },
      { shape: "lathe", sides: 18, profile: [[1.7, -0.1], [1.3, 0.2], [0.7, 0.36], [0, 0.4]], pos: [0, 0, 0], color: "ice" },
    ], "souffle_voile"),
    // le reste de l'ombrelle respire avec elle : organes du dedans (estomac cyan, quatre gonades en fer à cheval vert
    // acide), veines cyan et côtes pâles à sa surface, bourrelet et lobes d'équipe au bord
    ...respire([
      blob(0.36, [0, 0.95, 0], [1, 0.75, 1], "crystal"),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "torus", radius: 0.3, tube: 0.075, sides: 12, arc: 250, pos: pol(0.62, a, 0.62), rot: [0, -a + 55, 0], scale: [1, 1.6, 1], color: "acid" })),
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "tube", radius: 0.035, sides: 4, path: [[0, 0.7, 0], pol(0.5, a, 0.55), pol(1.2, a, 0.75)], bend: 0.2, color: "crystal", fine: true })),
      ...FIL_A.map((a, i) => meridien(OMBRELLE, [0, 0, 0], a + 15, 0.015, 1, 6, 0.035, "crystal", { fine: i % 2 === 1 })),
      ...[0, 60, 120, 180, 240, 300].map((a) => meridien(OMBRELLE, [0, 0, 0], a, 0.02, 0, 5, 0.06, "ice")),
      { shape: "torus", radius: 1.95, tube: 0.1, sides: 20, pos: [0, -0.05, 0], color: "faction" },
      ...[0, 24, 48, 72, 96, 120, 144, 168, 192, 216, 240, 264, 288, 312, 336].map((a, i): Part => ({
        shape: "extrude", profile: [[-0.26, 0], [-0.2, -0.22], [0, -0.32], [0.2, -0.22], [0.26, 0]], depth: 0.04,
        pos: pol(1.95, a, -0.08), rot: [0, a, 0], color: i % 2 ? "ice" : "faction", fine: i % 3 === 2,
      })),
      // couronne du sommet : plaques d'équipe, épines d'os, sacs de gaz lumineux
      ...[0, 72, 144, 216, 288].map((a): Part => plaque(0.42, omb(a, 5, 0.02), add(pol(1, a, 0), [0, 1.6, 0]), pol(1, a, 0), [1, 0.3, 1.3], "faction")),
      ...[36, 108, 180, 252, 324].map((a, i): Part => epine(omb(a, 6, 0.02), add(sub(omb(a, 6, 0.1), omb(a, 6)), [0, 1.2, 0]), 0.06, 0.4, "dry", { fine: i % 2 === 1 })),
      blob(0.42, [0, 1.84, 0], [1, 0.7, 1], "acid"),
      ...[0, 120, 240].map((a): Part => bille(0.24, pol(0.55, a + 60, 1.72), [1, 1.2, 1], "acid")),
      ...[0, 120, 240].map((a): Part => ({ shape: "torus", radius: 0.22, tube: 0.04, sides: 10, pos: pol(0.55, a + 60, 1.66), color: "black", fine: true })),
      ...fin([[1.3, 0.3], [1.55, 0.6], [0.9, 1.0]].flatMap(([r, y]) => [20, 100, 160, 260, 320].map((a): Part => bille(0.08, pol(r + 0.18, a + r * 40, y + 0.32), 1, "crystal")))),
    ]),
    // gorge lumineuse sous l'ombrelle
    blob(0.5, [0, -0.1, 0], [1, 0.5, 1], "crystal"),
    { shape: "torus", radius: 0.5, tube: 0.07, sides: 14, pos: [0, -0.18, 0], color: "black" },
    // bras buccaux : ils se referment sur la proie à chaque prise
    ...brasBuccal(0, "croc|x,-24#bras_av"),
    ...brasBuccal(180, "croc|x,24#bras_ar"),
    ...brasBuccal(90, "croc|z,24#bras_d"),
    ...brasBuccal(270, "croc|z,-24#bras_g"),
    // filaments : un faisceau extérieur et un intérieur qui se balancent à contretemps (chaque faisceau tourne autour
    // de l'axe de l'ombrelle : une perle cachée dans la gorge porte son pivot)
    bille(0.05, [0, -0.05, 0], 1, "acid", { pivot: "ondule3" }),
    bille(0.05, [0, -0.06, 0], 1, "acid", { pivot: "ondule2" }),
    ...FIL_A.flatMap((a, k) => filament(1.72, a + 5, -3.55 + (k % 3) * 0.2, 0.045, "ondule3", k)),
    ...FIL_A.flatMap((a, k) => filament(1.1, a + 20, -3.1 + (k % 2) * 0.3, 0.035, "ondule2", k)).map((p, i): Part => (i > 30 ? { ...p, fine: true } : p)),
  ],
};

export const SOUCHE_GIANT_MODELS: Record<string, Model> = {
  ...vivants({ pounder, hive, medusa }),
  // peau annelée à lui (SKIN_LAYER « ver » : celles de la Souche, sauf la chair)
  chasm_worm: { ...chasmWorm, skin: "ver" },
};
