// La Souche, profondeur : organismes des paliers supérieurs et organes avancés (voir docs/spec/races.md et souche.ts
// pour le style).
//
// Mêmes matières que les autres organismes : chitine noire luisante (black), os (dry), chair rouille et verte
// (rust, leaf_dark), écorce (wood), sève vert acide lumineuse (acid), yeux ambrés ; la couleur du joueur tient les
// grandes plaques du dos, les bandes et les crêtes. Chaque forme supérieure garde la silhouette de son rôle, en plus
// lourd : le grand cracheur porte trois sacs d'acide et un col cracheur élargi, l'étrangleur une couronne de
// tentacules en éventail, le broyeur un dôme de plaques épaisses et une gueule à mâchoires broyeuses, la raie de
// grandes ailes plates et une queue à dard, la matrone l'abdomen à mamelles de la nourrice sous une collerette.
//
// Pivots : pattes « jambe… » (trépied alterné, quatre pattes au trot ; broyeur et matrone : cuisse « patte… », tibia « pgenou… » et tarse « pcheville… ») ; « tourelle » (cou du grand cracheur,
// tentacules de l'étrangleur, tête du broyeur et de la matrone, gueule de la glande à fiel) ; lobes « lobes » du
// ganglion, qui tournent quand il travaille. La raie n'a pas de pivot : le jeu n'anime pas ses ailes. Ichneumon : sa
// longue tarière se balance derrière lui (« ondule3 »), ses ailes ne battent pas.
//
// Bâtiments (unités de case, centrés, sol à y = 0, avant vers +z) : ganglion, glande à fiel (tourelle), dôme de
// membrane (le jeu dessine lui-même la bulle de son bouclier).
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { SOUCHE_GIANT_MODELS } from "./souche-geants.ts";
import { SOUCHE_CHIMERA_MODELS } from "./souche-chimere.ts";
import { SOUCHE_SYLVAN_BUILDING_MODELS, SOUCHE_SYLVAN_UNIT_MODELS } from "./souche-sylve.ts";
import { D, Rx, Rz, SIX_PATTES, add, along, app, bille, blob, chaine, corne, effile, eul, feuille, frame, grappe, lame, mandibules, meridien, mul, plaque, pol, r3, racine, respire, sixPattes, sub, tentacule, tertre, unit, V, vivants, yeux } from "./souche.ts";

type Prof = [number, number][];

/** Cône posé par sa base en `p`, dirigé selon `d`. */
const epine = (p: Vec3, d: Vec3, r: number, h: number, color: ColorName = "dry", extra: Partial<Part> = {}, sides = 5): Part =>
  ({ shape: "cone", sides, radius: r, height: h, pos: add(p, unit(d), h / 2), rot: along(d), color, ...extra });

/** Pièces de détail (retirées de loin). */
const fin = (ps: Part[]): Part[] => ps.map((p): Part => ({ ...p, fine: true }));

const TOUR: Partial<Part> = { parent: "tourelle" };

// =====================================================================================================
// Grand cracheur
// =====================================================================================================

// artillerie acide lourde : corps vert sombre et trapu sur six pattes épaisses, cuirassé d'épaulières de chitine et
// d'une plaque d'équipe ; sur le dos, trois sacs d'acide lumineux en trèfle sous des calottes de chitine à bague
// d'équipe, serrés de côtes noires ; long cou épais (pivot « tourelle ») à col cracheur en double éventail d'équipe
// hérissé d'os, tête cuirassée, large gueule lumineuse cerclée de chair
const ACIDE: Prof = [[0, 0], [0.3, 0.03], [0.46, 0.2], [0.5, 0.42], [0.43, 0.64], [0.25, 0.78], [0, 0.8]];
const CALOTTE: Prof = [[0.47, 0.5], [0.45, 0.62], [0.3, 0.78], [0.12, 0.86], [0, 0.87]];
const GS_SACS: [Vec3, number][] = [[[0, 1.02, -0.62], 1], [[0.42, 0.92, -0.18], 0.78], [[-0.42, 0.92, -0.18], 0.78]];
const GS_COL: Vec3 = [0, 1.78, 1.12];
const sac = (o: Vec3, k: number, fineAll: boolean): Part[] => {
  const sc = (p: Prof): Prof => p.map(([r, y]): [number, number] => [r3(r * k), r3(y * k)]);
  return [
    { shape: "lathe", sides: 14, profile: sc(ACIDE), pos: o, color: "acid" },
    ...[0, 90, 180, 270].map((a, i) => meridien(sc(ACIDE), o, a + 45, 0.02, 1, 5, 0.05 * k, "black", { fine: fineAll || i % 2 === 1 })),
    { shape: "lathe", sides: 12, profile: sc(CALOTTE), pos: o, color: "black" },
    { shape: "torus", radius: r3(0.42 * k), tube: r3(0.05 * k), sides: 12, pos: add(o, [0, 0.58 * k, 0]), color: "faction" },
    ...[0, 120, 240].map((a): Part => ({ shape: "cone", sides: 5, radius: 0.05 * k, height: 0.28 * k, pos: add(o, pol(0.28 * k, a + 30, 0.86 * k)), rot: along(add(pol(0.8, a + 30, 0), [0, 1, 0])), color: "dry", fine: true })),
  ];
};
const greatSpitter: Model = {
  parts: [
    blob(0.62, [0, 0.78, -0.2], [1.0, 0.66, 1.25], "leaf_dark"),
    plaque(0.34, [0.36, 0.98, 0.3], [0.6, 1, 0.3], [0, 0, 1], [0.9, 0.35, 1.1], "black", { mirror: true }),
    plaque(0.3, [0, 0.98, 0.42], [0, 1, 0.4], [0, -0.3, 1], [1.1, 0.3, 0.9], "faction"),
    plaque(0.26, [0.56, 0.72, -0.5], [1, 0.5, -0.2], [0, 0, 1], [0.8, 0.35, 1.2], "black", { mirror: true, fine: true }),
    // sacs d'acide qui respirent (pivots « souffle… », render/creatures.ts)
    ...GS_SACS.flatMap(([o, k], i) => respire(sac(o, k, i > 0), i ? `souffle_${i + 1}` : "souffle")),
    // côtes noires qui serrent les sacs
    ...[-1, 1].map((s): Part => ({ shape: "tube", radius: 0.06, sides: 5, path: [[s * 0.6, 0.86, 0.1], [s * 0.72, 1.4, -0.3], [s * 0.36, 1.72, -0.66], [0, 1.8, -0.7]], bend: 0.2, color: "black", fine: true })),
    // cou et tête
    bille(0.26, [0, 0.92, 0.48], 1, "leaf_dark", { pivot: "tourelle" }),
    { shape: "tube", radius: 0.15, sides: 8, path: [[0, 0.92, 0.48], [0, 1.45, 0.66], [0, 1.76, 0.9], [0, 1.8, 1.18]], bend: 0.3, color: "leaf_dark", ...TOUR },
    ...[0.62, 0.78, 0.95].map((z, i): Part => ({ shape: "torus", radius: 0.16, tube: 0.04, sides: 10, pos: [0, 1.2 + i * 0.22, z], rot: [70 - i * 20, 0, 0], color: "black", ...TOUR, fine: i > 0 })),
    ...[[0, 1.4, 0.6], [0, 1.66, 0.76]].map((p): Part => ({ shape: "cone", sides: 4, radius: 0.05, height: 0.24, pos: add(p as Vec3, [0, 0.14, -0.05]), rot: along([0, 1, -0.6]), color: "dry", ...TOUR, fine: true })),
    // col en double éventail
    ...[-120, -90, -60, -30, 0, 30, 60, 90, 120].flatMap((a, i): Part[] => {
      const r = unit([Math.sin(a * D), Math.cos(a * D), -0.38]);
      const t: Vec3 = [Math.cos(a * D), -Math.sin(a * D), 0];
      const base = add(GS_COL, r, 0.1);
      return [
        { shape: "extrude", profile: [[0, -0.09], [0.32, -0.15], [0.6, 0], [0.32, 0.15], [0, 0.09]], depth: 0.04, pos: base, rot: eul(frame(r, t)), color: i % 2 ? "rust" : "faction", ...TOUR },
        { shape: "cone", sides: 4, radius: 0.035, height: 0.22, pos: add(base, r, 0.66), rot: along(r), color: "dry", ...TOUR, fine: true },
      ];
    }),
    blob(0.27, [0, 1.82, 1.38], [0.95, 0.75, 1.3], "black", TOUR),
    plaque(0.2, [0, 2.0, 1.36], [0, 1, 0.2], [0, 0, 1], [1.1, 0.3, 1.2], "faction", TOUR),
    yeux(0.13, 1.95, 1.56, 0.045, "amber", TOUR),
    yeux(0.2, 1.88, 1.48, 0.035, "amber", { ...TOUR, fine: true }),
    { shape: "torus", radius: 0.13, tube: 0.055, sides: 10, pos: [0, 1.76, 1.66], rot: [80, 0, 0], color: "rust", ...TOUR },
    bille(0.11, [0, 1.76, 1.67], [1.1, 1, 0.6], "acid", TOUR),
    lame([0.14, 1.7, 1.56], [0.2, -0.1, 1], [-1, 0, 0], 0.34, 0.12, 0.45, 0.04, "dry", { ...TOUR, mirror: true, fine: true }),
    ...sixPattes([[0.46, 0.76, 0.34], [0.56, 0.74, -0.12], [0.5, 0.74, -0.6]], [-36, 2, 38], [[40, 0.52], [-76, 0]], 0.085, "black", "leaf_dark", "dry", "dry", "genou"),
  ],
};

// =====================================================================================================
// Étrangleur
// =====================================================================================================

// entrave de zone : gros bulbe vert sombre à côtes d'équipe et plaques de chitine, couronné d'une gueule de crocs ;
// une couronne de huit longs tentacules barbelés étalés en éventail tout autour de l'avant (pivot « tourelle »),
// crochets d'os au bout ; huit vrilles de chitine pour pattes
const ETR: Prof = [[0, 0], [0.55, 0.06], [0.72, 0.32], [0.66, 0.72], [0.44, 1.02], [0.24, 1.14], [0.18, 1.15]];
const ET0: Vec3 = [0, 0.5, -0.1];
const strangler: Model = {
  parts: [
    { shape: "lathe", sides: 16, profile: ETR, pos: ET0, color: "leaf_dark" },
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => meridien(ETR, ET0, a + 22, 0.014, 1, 5, 0.045, "faction", { fine: i % 2 === 1 })),
    ...[60, 180, 300].map((a): Part => plaque(0.3, add(ET0, pol(0.62, a, 0.5)), add(pol(1, a, 0), [0, 0.3, 0]), [0, 1, 0], [0.9, 0.3, 1.2], "black", { fine: a === 180 })),
    // gueule
    ...[0, 60, 120, 180, 240, 300].map((a, i): Part => lame(add(ET0, pol(0.2, a, 1.12)), add(pol(0.3, a, 0), [0, 1, 0]), pol(1, a, -0.2), 0.52, 0.26, 0.55, 0.05, "black", { fine: i % 2 === 1 })),
    { shape: "torus", radius: 0.2, tube: 0.06, sides: 12, pos: add(ET0, [0, 1.16, 0]), color: "rust" },
    bille(0.15, add(ET0, [0, 1.13, 0]), [1, 0.55, 1], "acid"),
    ...fin([0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "cone", sides: 4, radius: 0.035, height: 0.18, pos: add(ET0, pol(0.17, a, 1.22)), rot: along(add(pol(-0.7, a, 0), [0, 1, 0])), color: "dry" }))),
    // couronne de tentacules en éventail
    bille(0.26, [0, 0.95, 0.42], [1.5, 0.8, 0.8], "leaf_dark", { pivot: "tourelle" }),
    ...[-80, -40, 0, 40, 80].flatMap((a, i): Part[] => {
      const o: Vec3 = [Math.sin(a * D) * 0.24, 1.02, 0.46];
      const d = (r: number, y: number): Vec3 => add(o, [Math.sin(a * D) * r, y, Math.cos(a * D) * r * 0.7 + r * 0.3]);
      return tentacule([o, d(0.3, 0.55), d(0.7, 0.85), d(1.05, 0.7), d(1.2, 0.36)], i === 2 ? 0.07 : 0.06, [1, 2, 3]);
    }),
    ...[-60, 60, -20, 20].flatMap((a): Part[] => {
      const o: Vec3 = [Math.sin(a * D) * 0.18, 1.08, 0.44];
      const d = (r: number, y: number): Vec3 => add(o, [Math.sin(a * D) * r, y, Math.cos(a * D) * r]);
      return tentacule([o, d(0.2, 0.7), d(0.5, 1.0), d(0.78, 0.86)], 0.04, [1], { fine: true });
    }),
    yeux(0.16, 1.1, 0.6, 0.045, "amber", TOUR),
    // vrilles
    ...sixPattes([[0.42, 0.6, 0.26], [0.5, 0.58, -0.1], [0.44, 0.58, -0.44]], [-45, 0, 45], [[24, 0.38], [-35, 0.34], [-95, 0]], 0.055, "black", "leaf_dark", "dry", undefined, "cheville"),
  ],
};

// =====================================================================================================
// Broyeur
// =====================================================================================================

// char vivant lourd : haut dôme de chair sous cinq larges bandes de chitine noire et de grandes plaques d'équipe
// épaisses, rebord d'équipe, double crête d'épines d'os, évents lumineux ; tête basse cuirassée (pivot « tourelle »),
// énormes mâchoires d'os broyeuses (deux paires, en croissant, dents en rangées), frontal d'équipe, défenses ; six
// pattes courtes et très épaisses
const DOME: Prof = [[0, 0], [1.05, 0], [1.12, 0.14], [1.06, 0.48], [0.88, 0.84], [0.56, 1.1], [0, 1.2]];
const DO0: Vec3 = [0, 0.56, -0.1];
const domR = (z: number): number => Math.sqrt(Math.max(0.05, 1 - ((z - DO0[2]) / 1.35) ** 2));
/** Hauteur du dos du broyeur (au-dessus de DO0) à l'abscisse z, d'après le profil DOME étiré de 1,3 en z. */
const domTop = (z: number): number => {
  const rho = Math.abs(z - DO0[2]) / 1.3;
  for (let i = DOME.length - 1; i > 0; i--) {
    const [r0, y0] = DOME[i], [r1, y1] = DOME[i - 1];
    if (rho >= r0 && rho <= r1) return DO0[1] + y0 + ((y1 - y0) * (rho - r0)) / (r1 - r0 || 1);
  }
  return DO0[1] + 0.3;
};
/** Hauteur du dôme du broyeur en (x, z) (profil DOME tourné, étiré de 1,3 en z). */
const domH = (x: number, z: number): number => {
  const rho = Math.hypot(x, (z - DO0[2]) / 1.3);
  for (let i = DOME.length - 1; i > 0; i--) {
    const [r0, y0] = DOME[i], [r1, y1] = DOME[i - 1];
    if (rho >= r0 && rho <= r1) return DO0[1] + y0 + ((y1 - y0) * (rho - r0)) / (r1 - r0 || 1);
  }
  return DO0[1] + 0.14;
};
/** Demi-largeur du dôme du broyeur à la hauteur `y` et à l'abscisse `z` (flanc). */
const domX = (y: number, z: number): number => {
  const h = y - DO0[1];
  let R = DOME[1][0];
  for (let i = 2; i < DOME.length; i++) if (h >= DOME[i - 1][1] && h <= DOME[i][1]) R = DOME[i - 1][0] + ((DOME[i][0] - DOME[i - 1][0]) * (h - DOME[i - 1][1])) / (DOME[i][1] - DOME[i - 1][1]);
  return Math.sqrt(Math.max(0, R * R - ((z - DO0[2]) / 1.3) ** 2));
};
/**
 * Bande de carapace en travers du dôme (coque `loft` couchée le long de x) à l'abscisse `z`, jusqu'au rayon `rho`
 * du profil : épaisse au milieu, effilée aux bouts, bord arrière relevé de `tilt` degrés (les bandes se chevauchent).
 */
function bandeDome(z: number, rho: number, d: number, t: number, color: ColorName, extra: Partial<Part> = {}, tilt = 8): Part {
  const X = Math.sqrt(Math.max(0.04, rho * rho - ((z - DO0[2]) / 1.3) ** 2));
  const y0 = domH(0, z);
  const sections = [-1, -0.8, -0.45, 0, 0.45, 0.8, 1].map((u): [number, number, number, number] => {
    const x = u * X;
    return [r3(x), r3(d * (1 - 0.35 * u * u)), r3(t * (1 - 0.5 * u * u)), r3(domH(x, z) + t * 0.5 - y0)];
  });
  return { shape: "loft", sides: 10, round: 2.4, sections, pos: [0, r3(y0), z], rot: [tilt, 90, 0], color, ...extra };
}
/** Plaques de genou (chitine) des six pattes du broyeur, portées par leur tibia (« pgenou… » : elles couvrent le genou). */
const BR_HIPS: [Vec3, number][] = [[[0.85, 0.6, 0.62], -35], [[0.95, 0.6, -0.1], 0], [[0.85, 0.6, -0.8], 35]];
const genouilleres = (): Part[] => BR_HIPS.flatMap(([hip, yaw], i) => ([1, -1] as const).flatMap((s): Part[] => {
  const [h, k] = chaine(hip, yaw, [[14, 0.36]]).map((p): Vec3 => [p[0] * s, p[1], p[2]]);
  const f = sub(k, h);
  const parent = `pgenou_${SIX_PATTES[i][s > 0 ? 0 : 1]}`;
  return [
    plaque(0.2, add(k, [0.02 * s, 0.14, 0]), [0.5 * s, 1, 0], f, [1, 0.4, 1.1], i === 1 ? "faction" : "black", { parent, fine: i !== 1 }),
    epine(add(k, [0.05 * s, 0.2, 0]), add(f, [0, 1.2, 0], 0.6), 0.045, 0.2, "dry", { parent, fine: true }, 4),
  ];
}));
const crusher: Model = {
  parts: [
    bille(0.88, [0, 0.6, -0.1], [1, 0.5, 1.3], "rust"),
    { shape: "lathe", sides: 18, profile: DOME, pos: DO0, scale: [1, 1, 1.3], color: "wood" },
    { shape: "torus", radius: 1.1, tube: 0.11, sides: 16, pos: [0, 0.62, -0.1], scale: [1, 1, 1.3], color: "faction" },
    // carapace segmentée : bandes épaisses en travers du dôme (chitine et équipe), qui se chevauchent ; deux rangs de
    // plaques de flanc ; veines de sève dans les sillons entre les bandes
    ...[0.86, 0.4, -0.08, -0.56, -1.0].flatMap((z, i): Part[] => {
      const h = domTop(z);
      return [
        bandeDome(z, 0.96, 0.27, 0.11, i % 2 ? "faction" : "black"),
        plaque(0.34, V(0.86 * domR(z), DO0[1] + (h - DO0[1]) * 0.62, z), [0.8, 0.6, 0], [0, 0, 1], [1, 0.32, 1.1], i % 2 ? "black" : "faction", { mirror: true, fine: i === 4 }),
      ];
    }),
    ...[0.63, 0.16, -0.32, -0.78].map((z): Part => {
      const X = Math.sqrt(Math.max(0.04, 0.9 - ((z - DO0[2]) / 1.3) ** 2));
      return { shape: "tube", radius: 0.03, sides: 4, bend: 0.05, color: "acid", fine: true, path: [-1, -0.5, -0.15, 0.2, 0.55, 1].map((u, j): Vec3 => V(u * X, domH(u * X, z) - 0.005, z + (j % 2 ? 0.035 : -0.035))) };
    }),
    // pores de sève au bas des flancs, ourlet d'écailles sous le rebord arrière
    ...[0.24, 0.1, -0.04, -0.62, -0.76, -0.9].map((z, i): Part => bille(0.04, V(domX(0.8 + (i % 3) * 0.04, z) - 0.005, 0.8 + (i % 3) * 0.04, z), [0.6, 1, 1], "acid", { mirror: true, fine: true })),
    ...[152, 168, 192, 208].map((a): Part => plaque(0.15, V(1.12 * Math.sin(a * D), 0.5, -0.1 + 1.3 * 1.12 * Math.cos(a * D)), [Math.sin(a * D), -0.25, Math.cos(a * D)], [0, 1, 0], [1, 0.4, 1.3], "black", { fine: true })),
    // sacs de bile en capsule sous la croupe, lèvres de chitine
    { shape: "capsule", radius: 0.14, height: 0.5, sides: 10, pos: [0.42, 0.8, -1.48], rot: [0, 0, 90], color: "acid", mirror: true },
    { shape: "torus", radius: 0.135, tube: 0.03, sides: 10, pos: [0.3, 0.8, -1.48], rot: [0, 0, 90], color: "black", mirror: true, fine: true, repeat: { count: 2, step: [0.22, 0, 0] } },
    // genouillères de chitine
    ...genouilleres(),
    // grandes plaques d'équipe épaisses sur les flancs
    ...[0.6, -0.34].map((z, i): Part => plaque(0.42, V(domR(z) * 0.82, DO0[1] + domR(z) * 0.62, z), [0.8, 0.7, 0], [0, 0, 1], [0.95, 0.4, 1.15], "faction", { mirror: true, fine: i === 1 })),
    // double crête d'épines
    ...[0.62, 0.14, -0.34, -0.82].map((z, i): Part => epine(V(0.32, domTop(z) - 0.06, z), [0.25, 1, -0.45], 0.11, 0.5 - i * 0.04, "dry", { mirror: true })),
    ...[0.38, -0.58].map((z): Part => bille(0.14, [1.1, 0.5, z], [0.4, 0.55, 1.6], "acid", { mirror: true, fine: true })),
    // tête et mâchoires (la grande paire mord : pivots « croc|… », render/creatures.ts)
    bille(0.34, [0, 0.66, 1.2], 1, "black", { pivot: "tourelle" }),
    ...mandibules("machoire", 22, [0.32, 0.72, 1.72], [0.15, 0.02, 1], 0.78, 0.34, 0.55, 0.12, "dry", true),
    blob(0.46, [0, 0.7, 1.46], [1.15, 0.72, 0.9], "black", TOUR),
    plaque(0.38, [0, 0.98, 1.42], [0, 1, 0.5], [0, -0.3, 1], [1.2, 0.34, 0.95], "faction", TOUR),
    ...[-1, 1].flatMap((s): Part[] => [
      lame([s * 0.26, 0.48, 1.68], [s * 0.1, -0.12, 1], [-s, 0.2, 0], 0.62, 0.28, 0.5, 0.1, "dry", { ...TOUR, fine: true }),
      epine([s * 0.46, 0.62, 1.56], [s * 0.7, -0.2, 0.8], 0.09, 0.46, "dry", TOUR),
    ]),
    ...fin([0.12, 0.24, 0.36].flatMap((x): Part[] => [-1, 1].map((s): Part => epine([s * x, 0.56, 1.86], [0, 1, 0.3], 0.035, 0.14, "dry", TOUR)))),
    yeux(0.28, 0.82, 1.8, 0.05, "amber", TOUR),
    yeux(0.36, 0.76, 1.7, 0.04, "amber", { ...TOUR, fine: true }),
    bille(0.13, [0, 0.58, 1.84], [1.6, 0.6, 0.6], "acid", TOUR),
    // joues de chitine, crête du frontal, crocs du haut, palpes
    plaque(0.22, [0.47, 0.74, 1.46], [1, 0.25, 0.3], [0, -0.1, 1], [0.9, 0.4, 1.35], "black", { ...TOUR, mirror: true }),
    epine([0, 1.06, 1.56], [0, 1, -0.4], 0.045, 0.2, "dry", { ...TOUR, fine: true, repeat: { count: 2, step: [0, -0.01, -0.14] } }, 4),
    epine([-0.2, 0.69, 1.84], [0, -1, 0.3], 0.03, 0.13, "dry", { ...TOUR, fine: true, repeat: { count: 5, step: [0.1, 0, 0] } }, 4),
    ...corne([[0.2, 0.46, 1.62], [0.3, 0.34, 1.84], [0.28, 0.24, 1.98]], 0.04, 2, "black", { ...TOUR, mirror: true, fine: true }, "dry"),
    ...sixPattes([[0.85, 0.6, 0.62], [0.95, 0.6, -0.1], [0.85, 0.6, -0.8]], [-35, 0, 35], [[14, 0.36], [-82, 0]], 0.17, "black", "rust", "dry", "dry", true),
  ],
};

// =====================================================================================================
// Raie
// =====================================================================================================

// grand bombardier volant : corps plat de chitine en losange, larges ailes de membrane rouille d'un seul tenant
// (bord d'attaque courbe, bord de fuite festonné), nervurées de sève et bordées d'un bourrelet d'équipe ; plaques
// d'équipe le long du dos, grappes de sacs de spores lumineux sous le ventre, tête plate à cornes céphaliques ;
// longue queue fouet terminée par un dard d'os
const RAIE: [number, number][] = [[0.3, 0.9], [0.9, 0.78], [1.5, 0.52], [2.1, 0.16], [2.6, -0.18], [2.3, -0.34], [1.9, -0.32], [1.6, -0.62], [1.2, -0.5], [0.85, -0.82], [0.5, -0.66], [0.26, -0.9]];
const ray: Model = {
  parts: [
    { shape: "extrude", profile: RAIE, depth: 0.04, pos: [0, 0.04, 0], rot: [90, 0, 0], color: "rust", mirror: true },
    { shape: "tube", radius: 0.06, sides: 5, path: [[0.3, 0.07, 0.9], [0.9, 0.07, 0.78], [1.5, 0.07, 0.52], [2.1, 0.07, 0.16], [2.6, 0.07, -0.18]], bend: 0.3, color: "faction", mirror: true },
    ...[[0.9, -0.82], [1.6, -0.62], [2.3, -0.34]].map(([x, z]): Part => ({ shape: "tube", radius: 0.03, sides: 4, path: [[0.35, 0.08, 0.3], [x * 0.6, 0.08, z * 0.2 + 0.4], [x, 0.08, z]], bend: 0.2, color: "black", mirror: true })),
    ...fin([[0.6, -0.5], [1.25, -0.4], [1.95, -0.1], [1.2, 0.5]].map(([x, z]): Part => ({ shape: "tube", radius: 0.016, sides: 3, path: [[0.35, 0.065, 0.1], [x * 0.7 + 0.1, 0.065, z * 0.6], [x, 0.065, z]], color: "acid", mirror: true }))),
    { shape: "cone", sides: 4, radius: 0.05, height: 0.3, pos: [2.68, 0.07, -0.24], rot: along([0.4, 0, -1]), color: "dry", mirror: true, fine: true },
    // corps
    blob(0.42, [0, 0.06, 0.0], [1.1, 0.42, 2.1], "black"),
    ...[0.5, 0.06, -0.38].map((z, i): Part => plaque(0.26 - i * 0.03, [0, 0.22 - i * 0.01, z], [0, 1, 0.05], [0, 0, 1], [1.3, 0.3, 1.1], "faction", { fine: i === 2 })),
    ...[0.28, -0.16].map((z): Part => epine([0, 0.3, z], [0, 1, -0.6], 0.05, 0.22, "dry", { fine: true })),
    // sacs de spores sous le ventre
    ...grappe([0.22, -0.18, 0.2], 1.3, "acid", 1),
    ...grappe([-0.22, -0.18, -0.2], 1.3, "acid", 1).map((p): Part => ({ ...p, fine: true })),
    bille(0.16, [0.42, -0.06, -0.1], [0.9, 0.7, 1.3], "acid", { mirror: true }),
    // tête et cornes céphaliques
    blob(0.26, [0, 0.06, 0.96], [1.1, 0.5, 1.0], "black"),
    ...[-1, 1].map((s): Part => lame([s * 0.24, 0.04, 1.08], [s * 0.3, 0, 1], [-s, 0, 0], 0.36, 0.14, 0.5, 0.04, "dry")),
    yeux(0.16, 0.14, 1.08, 0.045),
    bille(0.07, [0, 0.0, 1.22], [1.5, 0.6, 1], "acid", { fine: true }),
    // queue
    ...effile([[0, 0.04, -0.8], [0, 0.06, -1.4], [0, 0.1, -2.0], [0, 0.14, -2.5], [0, 0.16, -2.9]], 0.09, 0.03, "black"),
    lame([0, 0.16, -2.85], [0, 0.1, -1], [0, 1, 0], 0.4, 0.14, 0.3, 0.035, "dry"),
    ...fin([-1.5, -2.1].map((z): Part => epine([0, 0.12, z], [0, 1, -0.5], 0.03, 0.16, "dry"))),
  ],
};

// =====================================================================================================
// Matrone
// =====================================================================================================

// grande nourrice armée : long abdomen de chair rouille cerclé de trois bandes d'équipe, deux rangs de mamelles
// lumineuses cuirassées de chitine, frondes moussues sur le dos ; large collerette d'équipe hérissée d'os ; tête de
// chitine cracheuse (pivot « tourelle ») à masque d'os et gueule lumineuse ; vrilles nourricières ; six pattes
const MA0: Vec3 = [0, 0.95, -0.6];
const MAR: Vec3 = [0.72, 0.6, 1.1];
const ma = (a: number, z: number, k = 1): Vec3 => {
  const s = Math.sqrt(Math.max(0.05, 1 - ((z - MA0[2]) / MAR[2]) ** 2)) * k;
  return V(Math.sin(a * D) * MAR[0] * s, MA0[1] + Math.cos(a * D) * MAR[1] * s, z);
};
const maN = (a: number): Vec3 => [Math.sin(a * D), Math.cos(a * D), 0];
const MA_COLL: Vec3 = [0, 1.16, 0.56];
const matron: Model = {
  parts: [
    ...respire([
      { shape: "lathe", sides: 14, profile: [[0, -1.1], [0.32, -1.0], [0.58, -0.68], [0.72, -0.18], [0.68, 0.3], [0.5, 0.74], [0.3, 1.06]], pos: MA0, rot: [90, 0, 0], scale: [1, 1, 0.84], color: "rust" },
      ...[0.1, -0.56, -1.2].map((z, i): Part => ({ shape: "torus", radius: ma(90, z)[0], tube: 0.07, sides: 12, pos: [0, MA0[1], z], rot: [90, 0, 0], scale: [1, 1, 0.84], color: "faction", fine: i === 2 })),
      ...([[0.28, 0.13], [-0.24, 0.15], [-0.84, 0.14], [-1.36, 0.11]] as [number, number][]).flatMap(([z, r], i): Part[] => [
        bille(r, ma(58, z), 1, "acid", { mirror: true }),
        plaque(r * 1.25, add(ma(58, z), maN(58), -r * 0.25), maN(58), [0, 0, 1], [1, 0.35, 1], "black", { mirror: true, fine: i > 1 }),
      ]),
      ...([[-0.04, 0.11], [-0.6, 0.12], [-1.12, 0.1]] as [number, number][]).map(([z, r], i): Part => bille(r, ma(104, z, 1.02), [1, 1.2, 1], "acid", { mirror: true, fine: i === 2 })),
      ...[0.0, -0.4, -0.8, -1.2].map((z, i): Part => plaque(0.3, ma(0, z, 1.0), [0, 1, -0.1], [0, 0, 1], [1.1, 0.3, 0.9], i % 2 ? "black" : "leaf_dark", { fine: i === 3 })),
      ...fin([0.2, -0.3, -0.8].map((z): Part => epine(ma(0, z, 1.05), [0, 1, -0.6], 0.06, 0.3, "dry"))),
    ]),
    // vrilles nourricières
    ...([[0.62, 0.3, 0.08], [0.58, -1.0, -0.18]] as Vec3[]).flatMap(([x, z, dz], i): Part[] => {
      const path: Vec3[] = [[x * 0.8, 0.72, z], [x + 0.22, 0.64, z + dz], [x + 0.28, 0.4, z + dz], [x + 0.18, 0.24, z + dz * 1.4]];
      return [
        { shape: "tube", radius: 0.05, sides: 3, path, bend: 0, color: "rust", mirror: true, fine: i === 1 },
        bille(0.1, add(path[3], [0, -0.05, 0]), [0.9, 1.4, 0.9], "acid", { mirror: true, fine: i === 1 }),
      ];
    }),
    // collerette
    bille(0.4, [0, 1.0, 0.46], [0.95, 0.95, 1.1], "leaf_dark"),
    ...[-140, -105, -70, -35, 0, 35, 70, 105, 140].map((a, i): Part => {
      const r = unit([Math.sin(a * D), Math.cos(a * D), -0.34]);
      const t: Vec3 = [Math.cos(a * D), -Math.sin(a * D), 0];
      return { shape: "extrude", profile: [[0, -0.12], [0.3, -0.28], [0.58, -0.24], [0.68, 0], [0.58, 0.24], [0.3, 0.28], [0, 0.12]], depth: 0.05, pos: add(MA_COLL, r, 0.1), rot: eul(frame(r, t)), color: i % 2 ? "rust" : "faction" };
    }),
    ...[-122, -52, 0, 52, 122].map((a, i): Part => {
      const r = unit([Math.sin(a * D), Math.cos(a * D), -0.34]);
      return epine(add(MA_COLL, r, 0.14), r, 0.045, 0.76, "dry", { fine: i % 2 === 1 }, 4);
    }),
    // tête cracheuse
    bille(0.24, [0, 1.06, 0.7], 1, "leaf_dark", { pivot: "tourelle" }),
    blob(0.3, [0, 1.12, 0.96], [0.85, 1.05, 1.2], "dry", TOUR),
    plaque(0.2, [0, 1.38, 0.92], [0, 1, 0.3], [0, 0, 1], [1.2, 0.3, 1], "black", TOUR),
    yeux(0.13, 1.26, 1.2, 0.05, "amber", TOUR),
    yeux(0.2, 1.14, 1.14, 0.038, "amber", { ...TOUR, fine: true }),
    { shape: "torus", radius: 0.1, tube: 0.045, sides: 10, pos: [0, 1.02, 1.28], rot: [80, 0, 0], color: "rust", ...TOUR },
    bille(0.08, [0, 1.02, 1.29], [1.1, 1, 0.6], "acid", TOUR),
    ...sixPattes([[0.38, 0.8, 0.4], [0.52, 0.76, -0.2], [0.5, 0.76, -0.86]], [-44, 0, 34], [[30, 0.5], [-74, 0]], 0.09, "black", "rust", "dry", "dry", true),
  ],
};

// =====================================================================================================
// Ganglion
// =====================================================================================================

// amas nerveux sur un tertre d'écorce : cinq nœuds de chair luisants reliés par des nerfs noirs à un bulbe central,
// veines de sève qui plongent dans le sol ; au sommet, trois lobes de cervelle à plaques d'équipe et nœuds lumineux
// (pivot « lobes », qui tourne quand il change la sève en ADN), couronne de filaments
const ganglion: Model = {
  parts: [
    tertre(0.92, 0.18, "wood"),
    ...[20, 92, 164, 236, 308].flatMap((a) => racine(pol(0.55, a, 0.2), a, 0.42, 0.07, "black")),
    { shape: "lathe", sides: 14, profile: [[0.62, 0.05], [0.6, 0.22], [0.48, 0.42], [0.32, 0.56], [0, 0.6]], color: "rust" },
    ...[0, 72, 144, 216, 288].flatMap((a, i): Part[] => {
      const n = pol(0.7, a, 0.34);
      return [
        blob(0.17, n, [1, 0.9, 1], i % 2 ? "acid" : "rust"),
        { shape: "torus", radius: 0.12, tube: 0.035, sides: 10, pos: add(n, [0, 0.12, 0]), color: "faction", fine: i % 2 === 0 },
        { shape: "tube", radius: 0.04, sides: 4, path: [n, add(pol(0.45, a + 10, 0.62), [0, 0, 0]), [0, 0.8, 0]], bend: 0.12, color: "black" },
      ];
    }),
    ...[36, 108, 180, 252, 324].map((a) => meridien([[0.62, 0.05], [0.6, 0.22], [0.48, 0.42], [0.32, 0.56]], [0, 0, 0], a, 0.01, 0, 3, 0.03, "acid", { fine: true })),
    // lobes tournants
    { shape: "cylinder", sides: 8, radius: 0.14, height: 0.5, pos: [0, 0.82, 0], color: "black", pivot: "lobes" },
    ...[0, 120, 240].flatMap((a, i): Part[] => [
      blob(0.3, pol(0.26, a, 1.16), [1, 0.82, 1.2], "rust", { parent: "lobes", rot: [0, a, 0] }),
      plaque(0.24, pol(0.32, a, 1.34), add(pol(0.6, a, 0), [0, 1, 0]), [0, 1, 0], [0.9, 0.3, 1.1], "faction", { parent: "lobes" }),
      bille(0.1, pol(0.5, a + 30, 1.08), 1, "acid", { parent: "lobes" }),
      { shape: "tube", radius: 0.025, sides: 3, path: [pol(0.12, a, 1.24), pol(0.3, a + 40, 1.3), pol(0.48, a + 30, 1.1)], bend: 0, color: "acid", parent: "lobes", fine: i > 0 },
    ]),
    bille(0.15, [0, 1.42, 0], [1, 1.2, 1], "acid", { parent: "lobes" }),
    ...fin([0, 60, 120, 180, 240, 300].map((a): Part => ({ shape: "tube", radius: 0.018, sides: 3, path: [[0, 1.38, 0], pol(0.18, a, 1.58), pol(0.26, a + 20, 1.62)], bend: 0, color: "black", parent: "lobes" }))),
  ],
};

// =====================================================================================================
// Glande à fiel
// =====================================================================================================

// défense lourde : socle de chitine bas cerné de griffes d'os et de plaques (une sur deux à la couleur d'équipe) ;
// tourelle (pivot « tourelle ») : grosse glande gonflée de fiel lumineux sous un réseau de veines noires, bandes
// d'équipe, deux sacs latéraux, et une gueule cracheuse charnue tendue vers l'avant et le haut, lèvres en corolle
const GLANDE: Prof = [[0, -0.6], [0.4, -0.52], [0.6, -0.24], [0.64, 0.12], [0.54, 0.44], [0.32, 0.64], [0, 0.7]];
const GL0: Vec3 = [0, 1.1, -0.18];
const BOUCHE_T = Rx(55);
const BO0: Vec3 = [0, 1.04, 0.32];
const bo = (r: number, a: number, y: number): Vec3 => add(BO0, app(BOUCHE_T, pol(r, a, y)));
const bileGland: Model = {
  parts: [
    tertre(0.98, 0.18, "wood"),
    { shape: "lathe", sides: 14, profile: [[0.8, 0.04], [0.78, 0.24], [0.64, 0.42], [0.5, 0.52], [0, 0.54]], color: "black" },
    ...[0, 60, 120, 180, 240, 300].flatMap((a, i): Part[] => [
      plaque(0.3, pol(0.7, a + 30, 0.36), add(pol(1, a + 30, 0), [0, 0.8, 0]), [0, 1, 0], [0.95, 0.3, 1.05], i % 2 ? "black" : "faction"),
      ...corne([pol(0.74, a, 0.3), pol(0.98, a + 4, 0.36), pol(1.08, a + 10, 0.1), pol(1.06, a + 14, -0.1)], 0.09, 1, "dry", { fine: i % 2 === 1 }),
    ]),
    // tourelle
    { shape: "lathe", sides: 12, pos: [0, 0.5, 0], profile: [[0.46, 0], [0.5, 0.08], [0.4, 0.2], [0, 0.22]], color: "rust", pivot: "tourelle" },
    { shape: "lathe", sides: 16, profile: GLANDE, pos: GL0, color: "acid", ...TOUR },
    ...[20, 80, 140, 200, 260, 320].map((a, i) => meridien(GLANDE, GL0, a, 0.02, 1, 5, 0.045, "black", { ...TOUR, fine: i % 2 === 1 })),
    ...[-0.2, 0.22].map((y, i): Part => ({ shape: "torus", radius: r3(0.62 - Math.abs(y) * 0.2), tube: 0.06, sides: 14, pos: add(GL0, [0, y, 0]), color: "faction", ...TOUR, fine: i === 1 })),
    { shape: "lathe", sides: 12, profile: [[0.34, 0.5], [0.2, 0.66], [0, 0.72]], pos: GL0, color: "black", ...TOUR },
    ...fin([0, 120, 240].map((a): Part => epine(add(GL0, pol(0.2, a, 0.68)), add(pol(0.5, a, 0), [0, 1, 0]), 0.05, 0.28, "dry", TOUR))),
    ...[-1, 1].map((s): Part => blob(0.22, [s * 0.6, 0.86, -0.22], [0.8, 1.0, 1.1], "acid", TOUR)),
    // gueule
    { shape: "lathe", sides: 12, profile: [[0.26, -0.1], [0.3, 0.2], [0.24, 0.44], [0.2, 0.6], [0.3, 0.74]], pos: BO0, rot: eul(BOUCHE_T), color: "rust", ...TOUR },
    ...[0.12, 0.38].map((y): Part => ({ shape: "torus", radius: 0.28, tube: 0.05, sides: 12, pos: bo(0, 0, y), rot: eul(BOUCHE_T), color: "black", ...TOUR })),
    blob(0.17, bo(0, 0, 0.66), [1, 0.6, 1], "acid", { rot: eul(BOUCHE_T), ...TOUR }),
    ...[0, 60, 120, 180, 240, 300].flatMap((a, i) => feuille(add(BO0, app(BOUCHE_T, pol(0.22, a, 0.7))), a, 38, 0.34, 0.3, i % 2 ? "rust" : "faction", undefined, TOUR, BOUCHE_T, BO0)),
    ...fin([30, 90, 150, 210, 270, 330].map((a): Part => epine(bo(0.3, a, 0.76), app(BOUCHE_T, add(pol(0.6, a, 0), [0, 1, 0])), 0.04, 0.2, "dry", TOUR))),
    yeux(0.2, 1.18, 0.4, 0.045, "amber", TOUR),
  ],
};

// =====================================================================================================
// Dôme de membrane
// =====================================================================================================

// bouclier vivant : bulbe-émetteur de chair sur un socle d'écorce à racines, cerclé d'une bague d'équipe ; six
// grands pétales de membrane rouille dressés en coupe, nervurés de sève et tenus par des côtes d'os courbes, plaques
// d'équipe au pied des côtes ; au cœur, une sphère de sève lumineuse sous une couronne de filaments
const SOCLE: Prof = [[0.7, 0.04], [0.68, 0.2], [0.5, 0.36], [0.3, 0.44], [0, 0.46]];
const BULBE: Prof = [[0, 0.3], [0.28, 0.36], [0.38, 0.6], [0.32, 0.86], [0.18, 1.0], [0, 1.04]];
const membraneDome: Model = {
  parts: [
    tertre(0.95, 0.16, "wood"),
    ...[0, 60, 120, 180, 240, 300].flatMap((a) => racine(pol(0.6, a + 30, 0.18), a + 30, 0.4, 0.07, "black")),
    { shape: "lathe", sides: 14, profile: SOCLE, color: "wood" },
    { shape: "lathe", sides: 14, profile: BULBE, color: "rust" },
    ...[0, 90, 180, 270].map((a) => meridien(BULBE, [0, 0, 0], a + 45, 0.01, 1, 4, 0.03, "acid", { fine: true })),
    { shape: "torus", radius: 0.36, tube: 0.06, sides: 14, pos: [0, 0.5, 0], color: "faction" },
    // pétales de membrane et côtes d'os
    ...[0, 60, 120, 180, 240, 300].flatMap((a, i): Part[] => [
      ...feuille(pol(0.32, a, 0.62), a, 62, 1.2, 0.95, "rust", "acid"),
      ...corne([pol(0.36, a + 2, 0.5), pol(0.62, a + 3, 0.92), pol(0.78, a + 3, 1.4), pol(0.74, a + 4, 1.72)], 0.05, 2, "dry", { fine: i % 2 === 1 }),
      plaque(0.2, pol(0.52, a, 0.44), add(pol(1, a, 0), [0, 0.8, 0]), [0, 1, 0], [0.9, 0.3, 1.1], i % 2 ? "black" : "faction"),
    ]),
    // cœur lumineux et filaments
    blob(0.26, [0, 1.16, 0], [1, 1.1, 1], "acid"),
    { shape: "torus", radius: 0.2, tube: 0.04, sides: 12, pos: [0, 1.0, 0], color: "black" },
    ...fin([0, 72, 144, 216, 288].flatMap((a): Part[] => [
      { shape: "tube", radius: 0.018, sides: 3, path: [[0, 1.3, 0], pol(0.14, a, 1.56), pol(0.2, a + 20, 1.72)], bend: 0, color: "black" },
      bille(0.045, pol(0.2, a + 20, 1.74), 1, "acid"),
    ])),
  ],
};

// =====================================================================================================
// Ichneumon
// =====================================================================================================

// guêpe parasite : corps de chitine noire très fin, taille de fil, long abdomen en faucille cerclé de bandes d'équipe,
// lourd d'œufs lumineux qu'on devine aux flancs ; tête à gros yeux ambrés et très longues antennes coudées ; deux paires
// d'ailes étroites de membrane sombre nervurées de sève, à tache d'équipe ; pattes grêles pendantes ; derrière, une
// tarière plus longue que le corps (pivot « ondule3 »), gaine d'os fendue, pointe lumineuse
const ICH_ABD: [Vec3, number][] = [[[0, 0.06, -0.42], 0.1], [[0, 0.0, -0.68], 0.15], [[0, -0.1, -0.94], 0.17], [[0, -0.24, -1.16], 0.15], [[0, -0.4, -1.32], 0.11]];
/** Aile étroite : contour (x, z) dans le plan horizontal, posée en `o`, inclinée de `up` degrés vers le haut. */
function aileIch(o: Vec3, contour: [number, number][], up: number, fine = false): Part[] {
  return [
    { shape: "extrude", profile: contour, depth: 0.02, pos: o, rot: eul(mul(Rz(up), Rx(90))), color: "leaf_dark", mirror: true, fine },
    { shape: "tube", radius: 0.022, sides: 3, path: contour.slice(0, 4).map(([x, z]): Vec3 => add(o, [x, 0.012, z])), bend: 0, color: "black", mirror: true, fine },
    { shape: "tube", radius: 0.012, sides: 3, path: [add(o, [0.05, 0.014, 0]), add(o, [contour[3][0] * 0.6, 0.014, contour[3][1] * 0.5]), add(o, [contour[3][0] * 0.95, 0.014, contour[3][1] * 0.9])], bend: 0, color: "acid", mirror: true, fine: true },
  ];
}
const ichneumon: Model = {
  // l'aiguillon part du bout de la tarière
  muzzles: { "0": [[0, -0.37, -2.8]] },
  parts: [
    // thorax et taille de fil
    blob(0.2, [0, 0.06, 0.12], [0.9, 0.9, 1.4], "black"),
    plaque(0.16, [0, 0.24, 0.14], [0, 1, 0.1], [0, 0, 1], [1.0, 0.35, 1.4], "faction"),
    { shape: "cylinder", sides: 5, radius: 0.035, height: 0.24, pos: [0, 0.07, -0.2], rot: [-90, 0, 0], color: "black" },
    // abdomen en faucille, cerclé d'équipe ; œufs lumineux aux flancs
    ...ICH_ABD.map(([p, r], i): Part => blob(r, p, [0.85, 0.9, 1.5], i % 2 ? "faction" : "black", { rot: [-12 - 14 * i, 0, 0] })),
    ...[1, 2, 3].map((i): Part => bille(0.055, add(ICH_ABD[i][0], [ICH_ABD[i][1] * 0.78, 0, 0]), [0.8, 0.8, 1.2], "acid", { mirror: true, fine: i === 3 })),
    // tarière qui se balance : gaine d'os, pointe lumineuse
    bille(0.05, [0, -0.5, -1.4], 1, "black", { pivot: "ondule3" }),
    { shape: "tube", radius: 0.022, sides: 4, path: [[0, -0.5, -1.4], [0, -0.56, -1.8], [0, -0.5, -2.3], [0, -0.38, -2.75]], bend: 0.3, color: "dry", parent: "ondule3" },
    ...[-1, 1].map((s): Part => ({ shape: "tube", radius: 0.012, sides: 3, path: [[s * 0.04, -0.5, -1.42], [s * 0.05, -0.55, -1.85], [s * 0.04, -0.49, -2.3]], bend: 0.3, color: "black", parent: "ondule3", fine: true })),
    bille(0.04, [0, -0.37, -2.8], [1, 1, 1.6], "acid", { parent: "ondule3" }),
    // ailes étroites
    ...aileIch([0.12, 0.2, 0.24], [[0, 0.06], [0.5, 0.06], [1.1, -0.06], [1.45, -0.26], [1.3, -0.36], [0.7, -0.24], [0, -0.1]], 10),
    ...aileIch([0.11, 0.16, 0.04], [[0, 0.04], [0.4, 0.0], [0.8, -0.12], [1.0, -0.3], [0.86, -0.36], [0.4, -0.22], [0, -0.1]], 4, true),
    { shape: "extrude", profile: [[1.0, -0.06], [1.45, -0.26], [1.3, -0.36], [0.98, -0.2]], depth: 0.03, pos: [0.12, 0.21, 0.24], rot: eul(mul(Rz(10), Rx(90))), color: "faction", mirror: true },
    // tête, yeux, antennes coudées
    blob(0.14, [0, 0.06, 0.46], [0.95, 0.9, 1.0], "black"),
    blob(0.09, [0.09, 0.1, 0.5], [0.8, 1.1, 1.1], "amber", { mirror: true, rot: [0, -20, 0] }),
    ...effile([[0.05, 0.16, 0.54], [0.14, 0.42, 0.74], [0.24, 0.48, 1.14], [0.3, 0.4, 1.4]], 0.018, 0.01, "black", { mirror: true, fine: true }, undefined, 4),
    lame([0.05, -0.02, 0.56], [0.2, -0.3, 1], [-1, 0, 0], 0.18, 0.07, 0.5, 0.025, "dry", { mirror: true, fine: true }),
    // pattes grêles pendantes
    ...[0.24, 0.1, -0.04].map((z, i): Part => ({ shape: "tube", radius: 0.018, sides: 3, path: [[0.1, -0.06, z], [0.26, -0.12, z + 0.06 - i * 0.08], [0.2, -0.36, z - 0.12], [0.16, -0.5, z - 0.3]], bend: 0, color: "black", mirror: true, fine: i > 0 })),
  ],
};

export const SOUCHE_TIER_UNIT_MODELS: Record<string, Model> = {
  ...vivants({
    great_spitter: greatSpitter,
    strangler,
    crusher,
    ray,
    matron,
    ichneumon,
  }),
  // géants de fin de partie (souche-geants.ts)
  ...SOUCHE_GIANT_MODELS,
  // Sylve errante et sangsue (souche-sylve.ts)
  ...SOUCHE_SYLVAN_UNIT_MODELS,
  // Chimère et son cocon (souche-chimere.ts)
  ...SOUCHE_CHIMERA_MODELS,
};

export const SOUCHE_TIER_BUILDING_MODELS: Record<string, Model> = {
  ...vivants({
    ganglion,
    bile_gland: bileGland,
    membrane_dome: membraneDome,
  }),
  // Sylve enracinée (souche-sylve.ts)
  ...SOUCHE_SYLVAN_BUILDING_MODELS,
};

