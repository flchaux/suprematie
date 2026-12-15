// spider : Araignée de siège (expérimentale). Marcheur lourd sur six pattes épaisses : coque basse et large en loft à
// pans, plaques de blindage du camp, tête avant à grappe d'yeux cyan et mandibules ; tourelle dorsale (pivot
// « tourelle ») qui porte le canon laser de siège : long fût à bobines dentées sous un treillis de maintien,
// condensateurs lumineux, radiateurs à persiennes, bouche évasée à lentille (départ du rayon : TWIN_MUZZLES de
// render/entities/projectiles.ts) ; deux affûts antiaériens jumelés sur les épaules ; trois réservoirs de
// refroidissement suspendus à l'arrière. Pattes : moyeu de hanche en tambour, cuisse blindée qui monte haut (genou
// bien au-dessus de la tourelle) avec vérin, genou à ergot et feu ambre, tibia long et effilé à filet cyan, patin au
// sol à griffes. Chaque patte a trois pivots : la cuisse « patte… », le tibia « pgenou… » porté par elle et le tarse
// « pcheville… » (cheville, patin et griffes) porté par le tibia. La pose se calcule depuis la place du pied
// (render/splayLegs.ts, `splayIK`) : le pied posé recule en ligne droite et reste à plat, la patte se replie et se lève
// au retour ; marche en trépied (avant et arrière d'un côté avec le milieu de l'autre).
import type { Model, Part, Vec3 } from "../types.ts";
import { aeration, antenne, plaques } from "../details.ts";

const r3 = (v: number): number => +v.toFixed(3);

/** Repère d'un segment (côté droit) : départ, direction, normale (haut du segment), latérale. */
interface Seg {
  a: Vec3;
  b: Vec3;
  d: Vec3;
  n: Vec3;
  l: Vec3;
  yaw: number;
  tilt: number;
  len: number;
}

/**
 * Chaîne de segments depuis `from` : `yaw` en degrés autour de y (négatif : vers l'avant), puis pour
 * chaque segment [pente en degrés (positive : vers le haut), longueur].
 */
function chaine(from: Vec3, yaw: number, segs: [number, number][]): Seg[] {
  const ay = (yaw * Math.PI) / 180;
  const out: Seg[] = [];
  let p = from;
  for (const [tilt, len] of segs) {
    const t = (tilt * Math.PI) / 180;
    const d: Vec3 = [Math.cos(t) * Math.cos(ay), Math.sin(t), -Math.cos(t) * Math.sin(ay)];
    const n: Vec3 = [-Math.sin(t) * Math.cos(ay), Math.cos(t), Math.sin(t) * Math.sin(ay)];
    const l: Vec3 = [Math.sin(ay), 0, Math.cos(ay)];
    const b: Vec3 = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
    out.push({ a: p, b, d, n, l, yaw, tilt, len });
    p = b;
  }
  return out;
}

/**
 * Pose une pièce sur un segment : à la fraction `t` de sa longueur, décalée de `up` selon sa normale et
 * de `lat` sur le côté. Orientation : « long » (boîte, longueur en x), « tube » (cylindre ou cône dans
 * l'axe, pointe vers le bout), « moyeu » (cylindre en travers, axe latéral) ; sinon la rotation de la pièce.
 */
function sur(s: Seg, t: number, up: number, lat: number, p: Part, axe?: "long" | "tube" | "moyeu"): Part {
  const k = t * s.len;
  const pos: Vec3 = [0, 1, 2].map((i) => r3(s.a[i] + s.d[i] * k + s.n[i] * up + s.l[i] * lat)) as Vec3;
  const rot: Vec3 | undefined =
    axe === "long" ? [0, s.yaw, s.tilt] : axe === "tube" ? [0, s.yaw, s.tilt - 90] : axe === "moyeu" ? [0, s.yaw + 90, 90] : p.rot;
  return { ...p, pos, rot };
}

/** Point d'un segment à la fraction `t`, décalé de `up` selon sa normale et de `lat` sur le côté. */
const point = (s: Seg, t: number, up: number, lat: number): Vec3 =>
  [0, 1, 2].map((i) => r3(s.a[i] + s.d[i] * t * s.len + s.n[i] * up + s.l[i] * lat)) as Vec3;

/** Copie d'une pièce du côté droit vers le côté `side` (symétrie en x). */
function cote(p: Part, side: 1 | -1): Part {
  if (side === 1) return p;
  const pos = p.pos ?? [0, 0, 0];
  const rot = p.rot ?? [0, 0, 0];
  const q: Part = { ...p, pos: [-pos[0], pos[1], pos[2]], rot: [rot[0], -rot[1], -rot[2]] };
  if (p.repeat?.step) q.repeat = { ...p.repeat, step: [-p.repeat.step[0], p.repeat.step[1], p.repeat.step[2]] };
  if (p.path) {
    q.path = p.path.map((v) => [-v[0], v[1], v[2]] as Vec3);
    delete q.pos;
  }
  return q;
}

/**
 * Patte épaisse de l'araignée, en trois pivots : cuisse « patte… » au moyeu de hanche, tibia « pgenou… » au genou,
 * porté par elle, et tarse « pcheville… » à la cheville, porté par le tibia (render/splayLegs.ts). Hanche donnée côté
 * droit, `side` = -1 pour la copie gauche ; `nom` : suffixe des trois pivots (« d1 », « g_2_ar »…).
 */
function patte(nom: string, side: 1 | -1, hip: Vec3, yaw: number): Part[] {
  const hanche = `patte_${nom}`;
  const genou = `pgenou_${nom}`;
  const cheville = `pcheville_${nom}`;
  const [coxa, femur, tibia, tarse] = chaine(hip, yaw, [[20, 0.4], [70, 2.0], [-76, 3.1], [-86, 1.08]]);
  const pied = tarse.b;
  const cuisse: Part[] = [
    // moyeu de hanche (pivot) en tambour, coxa
    sur(coxa, 0, 0, 0, { shape: "cylinder", sides: 12, radius: 0.27, height: 0.42, color: "steel", pivot: hanche }, "moyeu"),
    sur(coxa, 0, 0, 0.22, { shape: "gear", radius: 0.3, inner: 0.12, height: 0.05, count: 12, tooth: 0.05, color: "dark", fine: true }, "moyeu"),
    sur(coxa, 0.6, 0, 0, { shape: "bevel", size: [0.5, 0.32, 0.34], color: "dark" }, "long"),
    // cuisse : âme sombre, gros blindage du camp à pans, plaque de recouvrement, filet cyan, vérin sous la cuisse
    sur(femur, 0.5, 0, 0, { shape: "box", size: [2.0, 0.24, 0.22], color: "dark" }, "long"),
    sur(femur, 0.42, 0.1, 0, { shape: "bevel", size: [1.5, 0.26, 0.38], color: "faction" }, "long"),
    sur(femur, 0.82, 0.14, 0, { shape: "bevel", size: [0.42, 0.18, 0.3], color: "faction", fine: true }, "long"),
    sur(femur, 0.42, 0.225, 0, { shape: "box", size: [1.15, 0.025, 0.07], color: "glow" }, "long"),
    sur(femur, 0.42, 0.1, 0.19, { shape: "box", size: [0.7, 0.12, 0.03], color: "light", fine: true }, "long"),
    sur(femur, 0.3, -0.2, 0, { shape: "cylinder", sides: 8, radius: 0.08, height: 0.85, color: "dark" }, "tube"),
    sur(femur, 0.66, -0.2, 0, { shape: "cylinder", sides: 8, radius: 0.045, height: 0.75, color: "steel", fine: true }, "tube"),
    sur(femur, 0.1, 0.12, 0.185, { shape: "box", size: [0.04, 0.04, 0.025], color: "steel", fine: true, repeat: { count: 8, step: femur.d.map((v) => r3(v * 0.22)) as Vec3 } }, "long"),
    // ergot dressé au bout de la cuisse
    sur(femur, 1, 0.26, 0, { shape: "cone", sides: 6, radius: 0.1, height: 0.5, color: "dark" }, "tube"),
  ];
  const jambe: Part[] = [
    // genou (pivot, porté par la cuisse) : gros moyeu, feu ambre
    sur(tibia, 0, 0, 0, { shape: "cylinder", sides: 12, radius: 0.22, height: 0.44, color: "steel", pivot: genou }, "moyeu"),
    sur(tibia, 0, 0, 0.23, { shape: "gear", radius: 0.24, inner: 0.1, height: 0.04, count: 10, tooth: 0.04, color: "dark", fine: true }, "moyeu"),
    sur(tibia, 0, 0.05, 0.25, { shape: "box", size: [0.1, 0.1, 0.03], color: "amber", fine: true }, "long"),
    // tibia : âme d'acier, blindage du camp sur le haut, filet cyan, flexible de cuivre
    sur(tibia, 0.5, 0, 0, { shape: "box", size: [3.1, 0.17, 0.17], color: "metal" }, "long"),
    sur(tibia, 0.28, 0.05, 0, { shape: "bevel", size: [1.45, 0.22, 0.28], color: "faction" }, "long"),
    sur(tibia, 0.3, 0.16, 0, { shape: "box", size: [1.1, 0.025, 0.06], color: "glow" }, "long"),
    sur(tibia, 0.62, 0, 0, { shape: "torus", radius: 0.11, tube: 0.025, sides: 10, color: "dark", fine: true }, "tube"),
    { shape: "tube", radius: 0.03, sides: 5, path: [point(tibia, 0.03, -0.14, 0.1), point(tibia, 0.12, -0.12, 0.1), point(tibia, 0.7, -0.1, 0.08)], bend: 0.1, color: "copper", fine: true },
    // chape de la cheville au bout du tibia : deux joues de part et d'autre de la rotule
    ...[-1, 1].map((k): Part => sur(tibia, 0.985, 0, k * 0.1, { shape: "bevel", size: [0.26, 0.2, 0.05], color: "dark" }, "long")),
  ];
  const tarseP: Part[] = [
    // cheville (pivot, portée par le tibia) : rotule sur son axe, feu ambre, tarse effilé tourné et son collier, patin
    // et griffes
    sur(tarse, 0, 0, 0, { shape: "cylinder", sides: 10, radius: 0.12, height: 0.16, color: "steel", pivot: cheville }, "moyeu"),
    sur(tarse, 0, 0, 0, { shape: "sphere", radius: 0.12, detail: 0, color: "steel" }),
    sur(tarse, 0, 0, 0.09, { shape: "box", size: [0.06, 0.06, 0.02], color: "amber", fine: true }, "long"),
    sur(tarse, 0, 0, 0, { shape: "lathe", sides: 8, color: "light", profile: [[0.1, -0.04], [0.09, 0.2], [0.05, 0.95]] }, "tube"),
    sur(tarse, 0.45, 0.1, 0, { shape: "torus", radius: 0.075, tube: 0.02, sides: 8, color: "dark", fine: true }, "tube"),
    { shape: "cylinder", sides: 10, radius: 0.24, radiusTop: 0.18, height: 0.08, pos: [r3(pied[0]), 0.04, r3(pied[2])], color: "dark" },
    ...[-40, 0, 40].map((a): Part => ({ shape: "wedge", size: [0.1, 0.08, 0.3], pos: [r3(pied[0] + Math.cos(((yaw + a) * Math.PI) / 180) * 0.22), 0.04, r3(pied[2] - Math.sin(((yaw + a) * Math.PI) / 180) * 0.22)], rot: [0, yaw + a + 90, 0], color: "steel", fine: true })),
  ];
  return [
    ...cuisse.map((p, i) => (i === 0 ? p : { ...p, parent: hanche })),
    ...jambe.map((p, i) => (i === 0 ? p : { ...p, parent: genou })),
    ...tarseP.map((p, i) => (i === 0 ? p : { ...p, parent: cheville })),
  ].map((p) => cote(p, side));
}

// Hanches (côté droit) et orientation des six pattes, de l'avant vers l'arrière
const HANCHES: [Vec3, number][] = [
  [[0.92, 2.05, 1.05], -42],
  [[1.0, 2.05, 0.0], 0],
  [[0.92, 2.05, -1.05], 42],
];

/** Bouche du canon laser (unités du modèle) : départ du rayon, voir TWIN_MUZZLES (render/entities/projectiles.ts). */
export const SPIDER_MUZZLE: Vec3 = [0, 2.98, 3.2];

export const spider: Model = {
  // bouches : canon laser de la tourelle ; affûts antiaériens jumelés des épaules (deux canons, fixés à la coque : bouts
  // des deux fûts inclinés vers le haut)
  muzzles: { "0": [SPIDER_MUZZLE] },
  mounts: { "1": [0.62, -0.62].map((x) => ({ at: [x, 2.78, 0.95], tips: [[0.06, 0.165, 0.585], [-0.06, 0.165, 0.585]] })) },
  parts: [
    // ----- coque : loft à pans, ventre, flancs, plaques du camp -----
    { shape: "loft", sides: 16, round: 4, color: "dark", sections: [[-1.75, 0.55, 0.28, 2.02], [-1.25, 0.92, 0.42, 2.0], [0.55, 1.02, 0.46, 2.02], [1.35, 0.82, 0.38, 1.96], [1.85, 0.42, 0.22, 1.9]] },
    { shape: "extrude", profile: [[-0.85, -0.1], [0.85, -0.1], [0.7, 0.1], [-0.7, 0.1]], depth: 1.0, bevel: 0.03, pos: [0, 2.44, 0.95], rot: [8, 0, 0], color: "faction" },
    { shape: "extrude", profile: [[-0.9, -0.1], [0.9, -0.1], [0.75, 0.1], [-0.75, 0.1]], depth: 1.1, bevel: 0.03, pos: [0, 2.46, -0.95], rot: [-6, 0, 0], color: "faction" },
    { shape: "bevel", size: [0.3, 0.5, 2.6], pos: [0.95, 2.02, 0], rot: [0, 0, -14], color: "faction", mirror: true },
    { shape: "box", size: [0.03, 0.05, 2.1], pos: [1.1, 2.12, 0], rot: [0, 0, -14], color: "glow", mirror: true },
    ...plaques([1.0, 1.78, 0.9], [0.06, 0.22, 0.5], 4, [0, 0, -0.6], [1, 0, 0], 0.01, [0, 0, -20], "light", { mirror: true, fine: true }),
    { shape: "bevel", size: [1.3, 0.3, 2.4], pos: [0, 1.6, 0], color: "metal" },
    ...[-0.8, 0, 0.8].map((z): Part => ({ shape: "box", size: [1.1, 0.06, 0.08], pos: [0, 1.44, z], color: "dark", fine: true })),
    // ----- tête : face à pans, grappe d'yeux, mandibules, capteurs -----
    { shape: "bevel", size: [1.0, 0.55, 0.6], pos: [0, 1.95, 1.75], rot: [8, 0, 0], color: "light" },
    { shape: "bevel", size: [0.82, 0.14, 0.5], pos: [0, 2.24, 1.7], rot: [12, 0, 0], color: "faction" },
    { shape: "sphere", radius: 0.12, detail: 1, pos: [0.17, 2.02, 2.06], color: "glow", mirror: true },
    { shape: "sphere", radius: 0.07, detail: 1, pos: [0.36, 2.1, 1.98], color: "glow", mirror: true },
    { shape: "sphere", radius: 0.05, detail: 0, pos: [0.1, 2.18, 2.0], color: "glow", mirror: true },
    { shape: "extrude", profile: [[-0.12, 0.14], [0.14, 0.12], [0.1, -0.14], [0.02, -0.36], [-0.03, -0.12]], depth: 0.16, bevel: 0.02, pos: [0.2, 1.66, 2.05], rot: [0, -90, 0], color: "steel", mirror: true },
    ...aeration([0.505, 1.95, 1.72], [0.4, 0.2, 0.04], 3, [0, 90, 0], "steel", { mirror: true, fine: true }),
    // ----- épaules : affûts antiaériens jumelés (fixes) -----
    { shape: "cylinder", sides: 10, radius: 0.2, height: 0.14, pos: [0.62, 2.62, 0.95], color: "steel", mirror: true },
    { shape: "bevel", size: [0.28, 0.2, 0.34], pos: [0.62, 2.78, 0.95], color: "faction", mirror: true },
    ...[0.06, -0.06].map((dx): Part => ({ shape: "cylinder", sides: 8, radius: 0.03, height: 0.5, pos: [0.62 + dx, 2.86, 1.3], rot: [70, 0, 0], color: "dark", mirror: true })),
    { shape: "box", size: [0.05, 0.05, 0.05], pos: [0.62, 2.9, 0.82], color: "amber", mirror: true, fine: true },
    // ----- arrière : trois réservoirs de refroidissement suspendus, colliers, culots lumineux -----
    { shape: "bevel", size: [1.25, 0.24, 0.5], pos: [0, 1.72, -1.6], color: "dark" },
    ...[[-0.44, 1.42], [0, 1.36], [0.44, 1.42]].flatMap(([x, y]): Part[] => [
      { shape: "capsule", radius: 0.22, height: 1.5, pos: [x, y, -2.05], rot: [90, 0, 0], color: "steel" },
      ...[-1.75, -2.3].map((z): Part => ({ shape: "torus", radius: 0.225, tube: 0.03, sides: 12, pos: [x, y, z], rot: [90, 0, 0], color: "faction" })),
      { shape: "cylinder", sides: 12, radius: 0.12, height: 0.04, pos: [x, y, -2.81], rot: [90, 0, 0], color: "glow" },
    ]),
    { shape: "box", size: [0.04, 0.04, 0.9], pos: [0.22, 1.63, -2.0], color: "copper", mirror: true, fine: true },
    { shape: "box", size: [0.12, 0.08, 0.04], pos: [0.7, 2.1, -1.88], color: "amber", mirror: true },
    ...aeration([0.5, 2.22, -1.86], [0.36, 0.18, 0.04], 3, [0, 180, 0], "steel", { mirror: true, fine: true }),
    // ----- pattes -----
    ...HANCHES.flatMap(([hip, yaw], i) => [
      ...patte(`d${i + 1}${i % 2 ? "_ar" : ""}`, 1, hip, yaw),
      ...patte(`g_${i + 1}${i % 2 ? "_ar" : ""}`, -1, hip, yaw),
    ]),
    // ----- tourelle dorsale (pivot « tourelle ») et canon laser de siège -----
    { shape: "lathe", sides: 20, pos: [0, 2.5, 0], color: "steel", pivot: "tourelle", profile: [[0.78, 0], [0.8, 0.06], [0.74, 0.14], [0.66, 0.16], [0.5, 0.16]] },
    { shape: "gear", radius: 0.86, inner: 0.7, height: 0.06, count: 30, tooth: 0.06, pos: [0, 2.5, 0], color: "dark" },
    { shape: "loft", sides: 16, round: 4, color: "faction", parent: "tourelle", sections: [[-1.15, 0.45, 0.22, 2.9], [-0.7, 0.66, 0.34, 2.92], [0.45, 0.66, 0.36, 2.95], [0.95, 0.4, 0.26, 2.95]] },
    { shape: "bevel", size: [0.2, 0.5, 1.2], pos: [0.62, 2.88, -0.1], rot: [0, 0, -12], color: "dark", parent: "tourelle", mirror: true },
    { shape: "box", size: [0.03, 0.05, 1.0], pos: [0.73, 3.06, -0.1], rot: [0, 0, -12], color: "glow", parent: "tourelle", mirror: true },
    { shape: "bevel", size: [0.7, 0.12, 0.8], pos: [0, 3.31, -0.2], color: "light", parent: "tourelle" },
    { shape: "box", size: [0.55, 0.02, 0.05], pos: [0, 3.38, 0.15], color: "hazard", parent: "tourelle", fine: true },
    // radiateurs à persiennes à l'arrière de la tourelle, condensateurs lumineux sur les flancs
    { shape: "grille", size: [0.8, 0.36, 0.1], count: 5, pos: [0, 2.92, -1.2], rot: [0, 180, 0], color: "steel", parent: "tourelle" },
    { shape: "capsule", radius: 0.08, height: 0.7, pos: [0.45, 3.28, 0.0], rot: [90, 0, 0], color: "glow", parent: "tourelle", mirror: true },
    ...[-0.3, 0.3].map((z): Part => ({ shape: "torus", radius: 0.085, tube: 0.02, sides: 8, pos: [0.45, 3.28, z], rot: [90, 0, 0], color: "steel", parent: "tourelle", mirror: true, fine: true })),
    // fût : manchon, tube à bobines dentées, treillis de maintien, bouche évasée, lentille
    { shape: "cylinder", sides: 16, radius: 0.3, height: 0.5, pos: [0, 2.98, 1.05], rot: [90, 0, 0], color: "steel", parent: "tourelle" },
    { shape: "cylinder", sides: 14, radius: 0.16, radiusTop: 0.14, height: 2.0, pos: [0, 2.98, 2.15], rot: [90, 0, 0], color: "metal", parent: "tourelle" },
    { shape: "gear", radius: 0.25, inner: 0.15, height: 0.07, count: 14, tooth: 0.04, pos: [0, 2.98, 1.45], rot: [90, 0, 0], color: "copper", parent: "tourelle", fine: true, repeat: { count: 6, step: [0, 0, 0.26] } },
    { shape: "truss", size: [0.22, 0.16, 1.8], sides: 3, count: 6, radius: 0.018, pos: [0, 3.25, 2.0], color: "dark", parent: "tourelle" },
    { shape: "box", size: [0.03, 0.03, 1.5], pos: [0, 3.15, 2.05], color: "glow", parent: "tourelle" },
    { shape: "lathe", sides: 16, pos: [0, 2.98, 2.95], rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: [[0.15, 0], [0.2, 0.06], [0.26, 0.18], [0.27, 0.24], [0.2, 0.26]] },
    { shape: "torus", radius: 0.265, tube: 0.03, sides: 16, pos: [0, 2.98, 3.14], rot: [90, 0, 0], color: "dark", parent: "tourelle", fine: true },
    { shape: "sphere", radius: 0.15, detail: 1, pos: SPIDER_MUZZLE, color: "glow", parent: "tourelle" },
    { shape: "box", size: [0.07, 0.05, 0.05], pos: [0.28, 3.2, 0.95], color: "amber", parent: "tourelle", mirror: true },
    ...antenne([0.38, 3.37, -0.75], 0.55, "amber", { parent: "tourelle", mirror: true }),
  ],
};
