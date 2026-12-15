// Faune sauvage (voir sim/src/nature.rs) : le mordeur, bête à six pattes, et son nid ; le ver des dunes (ver.rs).
//
// Mordeur : corps bas en trois parties (tête, thorax, abdomen annelé). Carapace en plaques chanfreinées
// à la couleur de la faune (brun), ventre sombre, épines d'os le long du dos, tête à crête avec quatre
// yeux ambrés lumineux, mandibules en crochets qui se referment devant une gueule rouge, palpes. Six
// pattes écartées à trois articulations (render/splayLegs.ts) : hanche et fémur (pivot « patte… »), tibia porté
// par le genou (« pgenou… », le point le plus haut), griffe portée par la cheville (« pcheville… ») et posée au sol ;
// trépied alterné (avant droite, milieu gauche et arrière droite ensemble ; le milieu porte « _ar » pour être en
// opposition de phase avec l'avant). Trois stades de la même bête : le grand mordeur gagne des
// cornes, des épines doubles et des plaques d'épaules.
//
// Nid : monticule de terre et de chitine percé de terriers, côtes d'os recourbées, grappes d'œufs ambrés
// lumineux, plaques de carapace à la couleur de la faune ; à l'avant, la gueule de sortie à quatre lèvres (pivots
// « porte|… », ouvertes quand une bête ou un œuf sort).
import type { Model, Part, Vec3 } from "./types.ts";
import { tripode } from "./tripode.ts";
import { levres, respire } from "./souche.ts";

const r3 = (v: number): number => +v.toFixed(3);

/** Segment d'une patte (côté droit) : départ, direction, lacet et pente en degrés, longueur. */
interface Seg {
  a: Vec3;
  d: Vec3;
  n: Vec3;
  yaw: number;
  tilt: number;
  len: number;
  b: Vec3;
}

/**
 * Chaîne de segments depuis `from` : `yaw` autour de y (négatif : vers l'avant), puis pour chaque
 * segment [pente en degrés (positive : vers le haut), longueur].
 */
function chaine(from: Vec3, yaw: number, segs: [number, number][]): Seg[] {
  const out: Seg[] = [];
  let p = from;
  const ay = (yaw * Math.PI) / 180;
  for (const [tilt, len] of segs) {
    const t = (tilt * Math.PI) / 180;
    const d: Vec3 = [Math.cos(t) * Math.cos(ay), Math.sin(t), -Math.cos(t) * Math.sin(ay)];
    const n: Vec3 = [-Math.sin(t) * Math.cos(ay), Math.cos(t), Math.sin(t) * Math.sin(ay)];
    const b: Vec3 = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
    out.push({ a: p, d, n, yaw, tilt, len, b });
    p = b;
  }
  return out;
}

/**
 * Pose une pièce sur un segment, à la fraction `t` de sa longueur, décalée de `up` selon sa normale.
 * « long » : boîte dont la longueur (x) suit le segment ; « tube » : cylindre ou cône dans l'axe, pointe
 * vers le bout ; « moyeu » : cylindre en travers (articulation).
 */
function sur(s: Seg, t: number, up: number, p: Part, axe: "long" | "tube" | "moyeu" | "aucun"): Part {
  const k = t * s.len;
  const pos: Vec3 = [0, 1, 2].map((i) => r3(s.a[i] + s.d[i] * k + s.n[i] * up)) as Vec3;
  const rot: Vec3 | undefined = axe === "long" ? [0, s.yaw, s.tilt] : axe === "tube" ? [0, s.yaw, s.tilt - 90] : axe === "moyeu" ? [0, s.yaw + 90, 90] : p.rot;
  return { ...p, pos, rot };
}

/** Copie d'une pièce du côté droit vers le côté gauche (symétrie en x). */
function gauche(p: Part): Part {
  const pos = p.pos ?? [0, 0, 0];
  const rot = p.rot ?? [0, 0, 0];
  return { ...p, pos: [-pos[0], pos[1], pos[2]], rot: [rot[0], -rot[1], -rot[2]] };
}

/**
 * Patte de mordeur de suffixe `k`, côté droit, hanche en (x, y, z), lacet `yaw` (négatif : vers l'avant) : hanche et
 * fémur (pivot « patte_k »), tibia (« pgenou_k », au genou), griffe (« pcheville_k », à la cheville), dont la pointe
 * touche le sol (y = 0). `side` = -1 : copie pour la gauche.
 */
function patte(k: string, side: 1 | -1, hip: Vec3, yaw: number, big: boolean): Part[] {
  const [hanche, genou, cheville] = [`patte_${k}`, `pgenou_${k}`, `pcheville_${k}`];
  const [femur, tibia] = chaine(hip, yaw, [
    [38, 0.78],
    [-62, 0.92],
  ]);
  const [tarse] = chaine(tibia.b, yaw, [[-84, tibia.b[1] / Math.sin((84 * Math.PI) / 180)]]);
  const parts: Part[] = [
    // hanche (pivot) et fémur : âme sombre sous une plaque de carapace
    sur(femur, 0, 0, { shape: "box", size: [0.2, 0.2, 0.2], color: "dark", pivot: hanche }, "long"),
    sur(femur, 0.5, 0, { shape: "box", size: [0.8, 0.15, 0.14], color: "dark", parent: hanche }, "long"),
    sur(femur, 0.45, 0.08, { shape: "box", size: [0.6, 0.07, 0.19], color: "faction", parent: hanche }, "long"),
    // genou (pivot) et tibia effilé, de la couleur de la carapace au genou
    sur(tibia, 0, 0, { shape: "box", size: [0.15, 0.15, 0.15], color: "dark", pivot: genou }, "long"),
    sur(tibia, 0.5, 0, { shape: "cylinder", sides: 4, radius: 0.08, radiusTop: 0.05, height: 0.94, color: "dark", parent: genou }, "tube"),
    // cheville (pivot) et griffe
    sur(tarse, 0, 0, { shape: "box", size: [0.09, 0.09, 0.09], color: "dark", pivot: cheville }, "long"),
    sur(tarse, 0.5, 0, { shape: "cone", sides: 4, radius: 0.06, height: r3(tarse.len), color: "light", parent: cheville }, "tube"),
  ];
  // grand mordeur : épine sur le fémur
  if (big) parts.push(sur(femur, 0.6, 0.12, { shape: "cone", sides: 4, radius: 0.05, height: 0.24, color: "light", parent: hanche }, "long"));
  return side === 1 ? parts : parts.map(gauche);
}

/**
 * Mandibule du mordeur, côté droit (`side` = 1) ou gauche : charnière (pivot « croc|y,±28#… », render/creatures.ts)
 * à la base du crochet ; la pointe part vers l'extérieur à la morsure.
 */
function mandibule(side: 1 | -1): Part[] {
  const name = `croc|y,${28 * side}#mandibule_${side === 1 ? "d" : "g"}`;
  const parts: Part[] = [
    { use: "axe", pos: [0.22, 0.62, 1.0], pivot: name },
    { shape: "cylinder", sides: 4, radius: 0.08, radiusTop: 0.06, height: 0.32, pos: [0.22, 0.62, 1.16], rot: [90, 0, 18], color: "dark", parent: name },
    { shape: "cone", sides: 4, radius: 0.065, height: 0.36, pos: [0.15, 0.62, 1.46], rot: [90, 0, 48], color: "light", parent: name },
  ];
  return side === 1 ? parts : parts.map(gauche);
}

/** Mordeur au stade 1 (petit), 2 (adulte) ou 3 (grand). */
function mordeur(stade: 1 | 2 | 3): Model {
  const big = stade === 3;
  const parts: Part[] = [
    // ---- abdomen annelé, qui respire (pivot « souffle », render/creatures.ts) ----
    ...respire([
      { shape: "sphere", radius: 0.62, detail: 0, pos: [0, 0.78, -0.95], scale: [0.95, 0.72, 1.3], color: "dark" },
      { shape: "box", size: [1.0, 0.2, 0.46], pos: [0, 1.16, -0.55], rot: [-4, 0, 0], color: "faction" },
      { shape: "box", size: [0.9, 0.2, 0.44], pos: [0, 1.1, -0.98], rot: [-14, 0, 0], color: "faction" },
      { shape: "box", size: [0.7, 0.18, 0.4], pos: [0, 0.94, -1.38], rot: [-34, 0, 0], color: "faction" },
      // jointure claire entre les anneaux
      { shape: "box", size: [0.86, 0.06, 0.06], pos: [0, 1.2, -0.77], color: "rust" },
      // dard de queue
      { shape: "cone", sides: 4, radius: 0.12, height: 0.42, pos: [0, 0.66, -1.72], rot: [-110, 0, 0], color: "light" },
    ]),
    // ---- thorax ----
    { shape: "sphere", radius: 0.5, detail: 0, pos: [0, 0.84, 0.1], scale: [1.0, 0.78, 0.95], color: "rust" },
    { shape: "bevel", size: [0.98, 0.22, 0.78], pos: [0, 1.18, 0.1], color: "faction", bevel: 0.08 },
    // ventre sombre
    { shape: "box", size: [0.6, 0.16, 1.5], pos: [0, 0.5, -0.35], color: "black" },
    // épines d'os le long du dos
    { shape: "cone", sides: 4, radius: 0.08, height: 0.34, pos: [0, 1.42, 0.12], rot: [-22, 0, 0], color: "light" },
    { shape: "cone", sides: 4, radius: 0.08, height: 0.3, pos: [0, 1.36, -0.55], rot: [-28, 0, 0], color: "light" },
    { shape: "cone", sides: 4, radius: 0.07, height: 0.26, pos: [0, 1.24, -1.0], rot: [-38, 0, 0], color: "light" },
    // ---- tête ----
    { shape: "bevel", size: [0.72, 0.46, 0.58], pos: [0, 0.82, 0.78], rot: [12, 0, 0], color: "dark", bevel: 0.1 },
    { shape: "wedge", size: [0.76, 0.2, 0.56], pos: [0, 1.08, 0.74], rot: [8, 0, 0], color: "faction" },
    // yeux ambrés lumineux
    { shape: "box", size: [0.13, 0.1, 0.06], pos: [0.2, 0.95, 1.06], rot: [0, 20, 0], color: "amber", mirror: true },
    // gueule et mandibules (crochets qui se referment vers l'avant ; ils s'ouvrent quand la bête mord)
    { shape: "box", size: [0.3, 0.16, 0.1], pos: [0, 0.64, 1.07], color: "red" },
    ...mandibule(1),
    ...mandibule(-1),
    // ---- six pattes (trépied alterné) ----
    ...patte("t_d", 1, [0.42, 0.82, 0.42], -38, big),
    ...patte("t_g", -1, [0.42, 0.82, 0.42], -38, big),
    ...patte("ar_m_d", 1, [0.46, 0.82, 0.0], 4, big),
    ...patte("ar_m_g", -1, [0.46, 0.82, 0.0], 4, big),
    ...patte("q_d", 1, [0.42, 0.8, -0.42], 42, big),
    ...patte("q_g", -1, [0.42, 0.8, -0.42], 42, big),
  ];
  if (stade >= 2) {
    // adulte : épines latérales sur le thorax et l'abdomen, palpes
    parts.push(
      { shape: "cone", sides: 4, radius: 0.06, height: 0.26, pos: [0.36, 1.26, 0.1], rot: [0, 0, -40], color: "light", mirror: true },
      { shape: "cone", sides: 4, radius: 0.06, height: 0.24, pos: [0.38, 1.2, -0.55], rot: [-10, 0, -44], color: "light", mirror: true },
      { shape: "box", size: [0.05, 0.05, 0.34], pos: [0.3, 0.56, 1.0], rot: [24, -20, 0], color: "rust", mirror: true },
    );
  }
  if (big) {
    // grand mordeur : cornes, plaques d'épaules
    parts.push(
      { shape: "cone", sides: 4, radius: 0.1, height: 0.62, pos: [0.24, 1.22, 0.7], rot: [-35, 0, -24], color: "light", mirror: true },
      { shape: "box", size: [0.36, 0.14, 0.62], pos: [0.5, 1.12, 0.12], rot: [0, 0, -26], color: "faction", mirror: true },
    );
  }
  return { parts };
}

/** Côte d'os recourbée du nid (deux segments), pied en (x, z), penchée vers l'extérieur selon `a` (degrés). */
function cote(x: number, z: number, a: number, h: number): Part[] {
  const ar = (a * Math.PI) / 180;
  const ox = Math.cos(ar);
  const oz = Math.sin(ar);
  const yaw = -a;
  return [
    { shape: "cylinder", sides: 5, radius: 0.11, radiusTop: 0.08, height: h, pos: [r3(x + ox * 0.12), r3(0.55 + h / 2), r3(z + oz * 0.12)], rot: [0, yaw, -14], color: "light" },
    { shape: "cone", sides: 5, radius: 0.08, height: h * 0.6, pos: [r3(x + ox * 0.42), r3(0.55 + h + h * 0.22), r3(z + oz * 0.42)], rot: [0, yaw, -48], color: "light" },
  ];
}

/** Grappe d'œufs ambrés lumineux. */
function oeufs(x: number, y: number, z: number, s: number): Part[] {
  return [
    { shape: "sphere", radius: 0.17 * s, detail: 0, pos: [x, y, z], scale: [1, 1.25, 1], color: "amber" },
    { shape: "sphere", radius: 0.13 * s, detail: 0, pos: [r3(x + 0.2 * s), r3(y - 0.04), r3(z + 0.08 * s)], scale: [1, 1.25, 1], color: "amber" },
    { shape: "sphere", radius: 0.12 * s, detail: 0, pos: [r3(x - 0.12 * s), r3(y - 0.05), r3(z + 0.18 * s)], scale: [1, 1.25, 1], color: "amber" },
  ];
}

/** Terrier : bouche sombre sur le flanc du monticule, bordée d'un bourrelet. */
function terrier(x: number, z: number, a: number): Part[] {
  const yaw = 90 - a;
  return [
    { shape: "sphere", radius: 0.42, detail: 0, pos: [x, 0.42, z], rot: [0, yaw, 0], scale: [1.1, 0.8, 0.55], color: "rust" },
    { shape: "sphere", radius: 0.3, detail: 0, pos: [r3(x + Math.cos((a * Math.PI) / 180) * 0.14), 0.4, r3(z + Math.sin((a * Math.PI) / 180) * 0.14)], rot: [0, yaw, 0], scale: [1.05, 0.75, 0.45], color: "black" },
  ];
}

const nid: Model = {
  parts: [
    // monticule de terre et de chitine
    { shape: "sphere", radius: 1.5, detail: 1, pos: [0, 0.15, 0], scale: [1.0, 0.5, 1.0], color: "dry" },
    { shape: "sphere", radius: 1.05, detail: 1, pos: [0.1, 0.55, -0.05], scale: [1.0, 0.62, 0.95], color: "faction" },
    { shape: "sphere", radius: 0.7, detail: 1, pos: [-0.85, 0.3, 0.55], scale: [1.0, 0.6, 0.9], color: "rust" },
    { shape: "sphere", radius: 0.62, detail: 1, pos: [0.9, 0.28, 0.6], scale: [1.0, 0.55, 1.0], color: "faction" },
    { shape: "sphere", radius: 0.66, detail: 1, pos: [0.55, 0.3, -0.95], scale: [1.0, 0.55, 0.9], color: "rust" },
    { shape: "sphere", radius: 0.55, detail: 0, pos: [-0.8, 0.26, -0.8], scale: [1.0, 0.6, 1.0], color: "dark" },
    // cheminée centrale, gueule sombre
    { shape: "cylinder", sides: 6, radius: 0.48, radiusTop: 0.3, height: 0.55, pos: [0.05, 1.05, 0], color: "rust" },
    { shape: "cylinder", sides: 6, radius: 0.24, height: 0.08, pos: [0.05, 1.33, 0], color: "black" },
    // terriers
    ...terrier(1.2, -0.1, 0),
    ...terrier(-0.6, 1.1, 115),
    ...terrier(-0.75, -1.05, 235),
    // côtes d'os recourbées
    ...cote(0.5, 0.35, 35, 0.9),
    ...cote(-0.45, 0.4, 140, 0.8),
    ...cote(-0.3, -0.5, 230, 1.0),
    ...cote(0.4, -0.45, 315, 0.75),
    // plaques de carapace sur le dôme
    { shape: "bevel", size: [0.6, 0.12, 0.5], pos: [-0.35, 0.95, 0.05], rot: [0, 20, 22], color: "faction", bevel: 0.04 },
    { shape: "bevel", size: [0.5, 0.12, 0.45], pos: [0.45, 0.92, 0.2], rot: [0, -30, -24], color: "faction", bevel: 0.04 },
    // œufs lumineux
    ...oeufs(0.95, 0.62, 0.25, 1.2),
    ...oeufs(-0.95, 0.55, 0.15, 1.0),
    ...oeufs(0.1, 0.62, -1.0, 1.1),
    ...oeufs(-0.62, 0.58, 0.95, 0.9),
    // gueule de sortie à l'avant : bourrelet de chair, quatre lèvres de carapace qui s'écartent quand une bête sort
    { shape: "sphere", radius: 0.5, detail: 1, pos: [0.2, 0.4, 1.08], scale: [1.0, 0.82, 0.8], color: "rust" },
    ...levres("gueule", [0.2, 0.42, 1.42], [0, 0, 1], [0, 1, 0], 4, 0.28, 0.25, [80, 55, 50, 55], ["faction", "dark"], "rust", "black"),
    // éclats d'os au sol
    { shape: "cone", sides: 4, radius: 0.08, height: 0.4, pos: [1.35, 0.12, 0.95], rot: [0, 0, -70], color: "light" },
    { shape: "cone", sides: 4, radius: 0.07, height: 0.35, pos: [-1.3, 0.1, -0.2], rot: [10, 0, 75], color: "light" },
  ],
  // bêtes et œufs sortent du fond du nid par la gueule avant
  exits: [[[0.2, 0.4, 0.45], [0.2, 0.4, 1.44], [0.2, 0.28, 1.8], [0.2, 0, 2.05]]],
};

/**
 * Ver des dunes (voir sim/src/ver.rs), dressé hors du sable comme au moment où il surgit. Corps annelé qui
 * monte d'un cratère de sable en se penchant vers l'avant : anneaux cuirassés couleur de sable, joints sombres,
 * ventre clair ; grande crête de nageoires dorsales (il nage dans le sable). Tête en pelle : un large museau
 * plat qui fend le sable, bordé de palpes, au-dessus d'une gueule en fente rouge que ferment deux crochets
 * latéraux ; trois paires de petits yeux ambrés sur les joues.
 */
function verDesDunes(): Model {
  const N = 8;
  // ligne du corps : du cratère (y = 0) vers le haut, de plus en plus penchée vers l'avant (+z)
  const P: Vec3[] = Array.from({ length: N + 1 }, (_, i): Vec3 => [0, r3(i * 0.78), r3(0.035 * i * i)]);
  const parts: Part[] = [
    // cratère : bourrelet de sable autour du corps, mottes éboulées
    { shape: "torus", radius: 1.55, tube: 0.42, sides: 16, pos: [0, 0.1, 0.1], scale: [1, 0.55, 1], color: "dry" },
    { shape: "sphere", radius: 2.0, detail: 1, pos: [0, -0.55, 0.1], scale: [1, 0.35, 1], color: "dry" },
    ...([[1.9, 0.6, 0.3], [-1.7, -0.9, 0.36], [0.4, -2.0, 0.28], [-0.9, 1.7, 0.32], [1.4, -1.4, 0.24]] as Vec3[]).map(
      ([x, z, r], i): Part => ({ shape: "sphere", radius: r, detail: 0, pos: [x, r3(r * 0.4), z], scale: [1.3, 0.6, 1.1], color: i % 2 ? "rock" : "dry", fine: i > 2 }),
    ),
  ];
  for (let k = 0; k < N; k++) {
    const a = P[k];
    const b = P[k + 1];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.hypot(dy, dz);
    const tilt = r3((Math.atan2(dz, dy) * 180) / Math.PI);
    const mid: Vec3 = [0, r3((a[1] + b[1]) / 2), r3((a[2] + b[2]) / 2)];
    const r = r3(0.98 - 0.035 * k);
    // anneau cuirassé, puis joint sombre au bas de l'anneau
    parts.push({ shape: "cylinder", sides: 10, radius: r, radiusTop: r3(r * 0.95), height: r3(len * 0.94), pos: mid, rot: [tilt, 0, 0], color: k % 2 ? "rust" : "dry", smooth: false });
    parts.push({ shape: "torus", radius: r3(r * 0.97), tube: 0.09, sides: 12, pos: a, rot: [tilt, 0, 0], color: "wood", fine: k > 5 });
    // ventre clair (côté avant)
    const t = Math.atan2(dz, dy);
    parts.push({ shape: "box", size: [r3(r * 1.1), r3(len * 0.8), 0.14], pos: [0, r3(mid[1] - Math.sin(t) * r * 0.9), r3(mid[2] + Math.cos(t) * r * 0.9)], rot: [tilt, 0, 0], color: "rock" });
    // nageoire dorsale (côté arrière), plus haute au milieu du corps
    const h = r3(0.5 + 0.45 * Math.sin(((k + 0.5) / N) * Math.PI));
    parts.push({ shape: "wedge", size: [0.12, h, r3(len * 0.9)], pos: [0, r3(mid[1] + Math.sin(t) * (r + h / 2)), r3(mid[2] - Math.cos(t) * (r + h / 2))], rot: [r3(tilt - 90), 0, 0], color: "faction" });
    // plaques de flanc
    if (k % 2 === 0) parts.push({ shape: "bevel", size: [0.16, r3(len * 0.7), r3(r * 0.9)], pos: [r3(r * 0.92), mid[1], mid[2]], rot: [tilt, 0, 0], color: "rust", bevel: 0.04, mirror: true });
  }
  // tête en pelle, au bout du corps, penchée vers l'avant
  const H = P[N];
  const hx = (dy: number, dz: number): Vec3 => [0, r3(H[1] + dy), r3(H[2] + dz)];
  parts.push(
    // crâne
    { shape: "sphere", radius: 0.86, detail: 1, pos: hx(0.15, 0.25), scale: [1.05, 0.8, 1.15], color: "dry" },
    // museau plat et large qui fend le sable
    { shape: "sphere", radius: 1, detail: 1, pos: hx(0.4, 1.0), rot: [24, 0, 0], scale: [0.95, 0.3, 0.95], color: "rust" },
    { shape: "wedge", size: [1.3, 0.24, 0.6], pos: hx(0.15, 1.75), rot: [32, 0, 0], color: "faction" },
    // arête au milieu du museau
    { shape: "box", size: [0.16, 0.16, 1.4], pos: hx(0.66, 0.95), rot: [24, 0, 0], color: "wood" },
    // gueule en fente sous le museau, gorge rouge
    { shape: "box", size: [1.3, 0.34, 0.9], pos: hx(-0.2, 1.1), rot: [24, 0, 0], color: "black" },
    { shape: "box", size: [1.0, 0.18, 0.6], pos: hx(-0.25, 1.2), rot: [24, 0, 0], color: "red" },
    // crochets latéraux qui ferment la gueule
    { shape: "cone", sides: 5, radius: 0.16, height: 0.9, pos: [0.72, r3(H[1] - 0.35), r3(H[2] + 1.35)], rot: [100, 0, 35], color: "snow", mirror: true },
    { shape: "cone", sides: 4, radius: 0.1, height: 0.5, pos: [0.45, r3(H[1] - 0.45), r3(H[2] + 1.6)], rot: [110, 0, 20], color: "snow", mirror: true, fine: true },
    // palpes au bord du museau
    { shape: "cone", sides: 4, radius: 0.06, height: 0.7, pos: [0.98, r3(H[1] + 0.25), r3(H[2] + 1.6)], rot: [70, 0, -40], color: "rust", mirror: true },
    { shape: "cone", sides: 4, radius: 0.05, height: 0.55, pos: [0.6, r3(H[1] + 0.5), r3(H[2] + 2.05)], rot: [80, 0, -20], color: "rust", mirror: true, fine: true },
    // yeux ambrés sur les joues
    ...[0, 1, 2].map((i): Part => ({ shape: "sphere", radius: 0.1 - i * 0.015, detail: 0, pos: [r3(0.78 - i * 0.05), r3(H[1] + 0.2 - i * 0.12), r3(H[2] + 0.55 - i * 0.3)], color: "amber", mirror: true })),
    // sable qui coule du museau
    { shape: "sphere", radius: 0.22, detail: 0, pos: hx(0.62, 0.4), scale: [1.4, 0.5, 1], color: "dry", fine: true },
  );
  return { parts };
}

export const BEAST_MODELS: Record<string, Model> = {
  beast_s: mordeur(1),
  beast_m: mordeur(2),
  beast_l: mordeur(3),
  dune_worm: verDesDunes(),
  // tripode de l'invasion (voir tripode.ts)
  tripod: tripode,
};

export const NEST_MODELS: Record<string, Model> = {
  nest: nid,
};
