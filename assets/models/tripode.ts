// Invasion (voir sim/src/invasion.rs) : le tripode, marcheur venu du ciel, et la mine IEM des Transhumants.
//
// Tripode : capot lenticulaire d'acier poli posé très haut sur trois longues jambes grêles. Le dessous est sombre,
// une couronne de plaques à la couleur de la faune ceint le capot, des fentes vert acide lumineuses courent sur son
// pourtour et une rangée d'yeux regarde vers l'avant. Chaque jambe, patte écartée à trois articulations
// (render/splayLegs.ts) : rotule et cuisse fuselée qui monte un peu vers l'extérieur (pivot « patte… »), genou à bague
// lumineuse et longue tige qui plonge vers le sol (« pgenou… »), cheville, pointe et pied en disque à trois griffes
// posé au sol (« pcheville… »). Sous le capot pendent des câbles articulés. À l'avant, sur un bras replié,
// le projecteur du rayon ardent (pivot « laser », origine du rayon) : boîtier à ailettes et lentille.
//
// Mine IEM : galette roulante basse sur quatre roues, dôme à bobines de cuivre, antenne et voyant ; à l'arrêt elle
// s'enfouit (le jeu l'enfonce), seul le dôme dépasse.
import type { Model, Part, Vec3 } from "./types.ts";

const r3 = (v: number): number => +v.toFixed(3);

/** Segment d'une jambe : départ, direction, longueur ; lacet et pente en degrés. */
interface Seg {
  a: Vec3;
  b: Vec3;
  d: Vec3;
  yaw: number;
  tilt: number;
  len: number;
}

/** Chaîne de segments depuis `from`, lacet `yaw` autour de y (0 : vers +x), [pente en degrés, longueur] chacun. */
function chaine(from: Vec3, yaw: number, segs: [number, number][]): Seg[] {
  const ay = (yaw * Math.PI) / 180;
  const out: Seg[] = [];
  let p = from;
  for (const [tilt, len] of segs) {
    const t = (tilt * Math.PI) / 180;
    const d: Vec3 = [Math.cos(t) * Math.cos(ay), Math.sin(t), -Math.cos(t) * Math.sin(ay)];
    const b: Vec3 = [r3(p[0] + d[0] * len), r3(p[1] + d[1] * len), r3(p[2] + d[2] * len)];
    out.push({ a: p, b, d, yaw, tilt, len });
    p = b;
  }
  return out;
}

/** Point du segment à la fraction `t`. */
const at = (s: Seg, t: number): Vec3 => [r3(s.a[0] + s.d[0] * s.len * t), r3(s.a[1] + s.d[1] * s.len * t), r3(s.a[2] + s.d[2] * s.len * t)];

/** Pièce allongée le long du segment (boîte en x, cylindre ou fuseau dans l'axe). */
function long(s: Seg, t: number, p: Part): Part {
  const tube = p.shape === "cylinder" || p.shape === "cone" || p.shape === "lathe";
  return { ...p, pos: at(s, t), rot: tube ? [0, s.yaw, r3(s.tilt - 90)] : [0, s.yaw, s.tilt] };
}

/** Une jambe de suffixe `k` : hanche (pivot « patte_k ») sous le capot, au lacet `yaw` ; pied au sol (y = 0). */
function jambe(k: string, yaw: number): Part[] {
  const [name, genou, cheville] = [`patte_${k}`, `pgenou_${k}`, `pcheville_${k}`];
  const ay = (yaw * Math.PI) / 180;
  const hip: Vec3 = [r3(Math.cos(ay) * 0.62), 3.92, r3(-Math.sin(ay) * 0.62)];
  const [cuisse, tige] = chaine(hip, yaw, [[14, 1.35], [-74, 2.85]]);
  // pointe : jusqu'au sol
  const [pointe] = chaine(tige.b, yaw, [[-86, r3(tige.b[1] / Math.sin((86 * Math.PI) / 180))]]);
  const pied = pointe.b;
  const parts: Part[] = [
    // rotule (pivot) et manchon
    { shape: "sphere", radius: 0.24, detail: 1, pos: hip, color: "steel", pivot: name },
    long(cuisse, 0.12, { shape: "cylinder", sides: 8, radius: 0.2, height: 0.3, color: "dark" }),
    // cuisse fuselée, plaque de la faune, filet lumineux
    long(cuisse, 0.55, { shape: "lathe", sides: 8, color: "metal", profile: [[0.16, -0.6], [0.2, -0.3], [0.17, 0.3], [0.12, 0.62]] }),
    long(cuisse, 0.5, { shape: "box", size: [0.8, 0.08, 0.26], color: "faction" }),
    long(cuisse, 0.5, { shape: "box", size: [0.6, 0.03, 0.05], color: "acid" }),
    // genou (pivot) : bague lumineuse
    { shape: "sphere", radius: 0.19, detail: 1, pos: tige.a, color: "steel", pivot: genou },
    { ...long(tige, 0, { shape: "torus", radius: 0.2, tube: 0.04, sides: 10, color: "acid" }), rot: [0, yaw, r3(tige.tilt)] },
    // longue tige, gaine sombre puis acier poli vers le bas
    long(tige, 0.3, { shape: "cylinder", sides: 7, radius: 0.12, radiusTop: 0.14, height: 1.7, color: "dark" }),
    long(tige, 0.78, { shape: "cylinder", sides: 7, radius: 0.08, radiusTop: 0.1, height: 1.3, color: "steel" }),
    { shape: "torus", radius: 0.13, tube: 0.03, sides: 8, pos: at(tige, 0.6), rot: [0, yaw, r3(tige.tilt)], color: "metal", fine: true },
    // cheville (pivot) et pointe
    { shape: "sphere", radius: 0.1, detail: 1, pos: pointe.a, color: "steel", pivot: cheville },
    long(pointe, 0.5, { shape: "cone", sides: 6, radius: 0.08, height: pointe.len, color: "steel" }),
    // pied : disque et trois griffes
    { shape: "cylinder", sides: 10, radius: 0.34, radiusTop: 0.22, height: 0.12, pos: [pied[0], r3(pied[1] + 0.06), pied[2]], color: "dark" },
    ...[0, 120, 240].map((g): Part => {
      const a = ((yaw + g) * Math.PI) / 180;
      return { shape: "cone", sides: 4, radius: 0.07, height: 0.5, pos: [r3(pied[0] + Math.cos(a) * 0.38), r3(pied[1] + 0.05), r3(pied[2] - Math.sin(a) * 0.38)], rot: [0, yaw + g, -100], color: "metal", fine: true };
    }),
  ];
  // chaque pièce est portée par la dernière articulation qui la précède
  let cur = name;
  return parts.map((p) => {
    if (p.pivot) {
      cur = p.pivot;
      return p;
    }
    return { ...p, parent: cur };
  });
}

/** Câble articulé qui pend sous le capot, au lacet `yaw` (degrés). */
function cable(yaw: number, len: number): Part {
  const a = (yaw * Math.PI) / 180;
  const p = (r: number, y: number): Vec3 => [r3(Math.cos(a) * r), y, r3(-Math.sin(a) * r)];
  return { shape: "tube", radius: 0.04, sides: 5, path: [p(0.5, 3.85), p(0.62, 3.85 - len * 0.45), p(0.42, 3.85 - len * 0.8), p(0.5, 3.85 - len)], bend: 0.12, color: "black" };
}

export const tripode: Model = {
  parts: [
    // capot lenticulaire : dessous sombre, coque d'acier poli, couronne de plaques de la faune
    { shape: "lathe", sides: 20, pos: [0, 3.9, 0], color: "dark", profile: [[0.01, -0.2], [0.55, -0.16], [1.1, -0.02], [1.42, 0.1]] },
    { shape: "lathe", sides: 20, pos: [0, 3.9, 0], color: "steel", profile: [[1.42, 0.1], [1.48, 0.2], [1.32, 0.42], [0.95, 0.62], [0.45, 0.74], [0.01, 0.76]] },
    { shape: "torus", radius: 1.4, tube: 0.07, sides: 20, pos: [0, 4.06, 0], color: "faction" },
    ...[0, 60, 120, 180, 240, 300].map((g): Part => {
      const a = (g * Math.PI) / 180;
      return { shape: "bevel", size: [0.55, 0.08, 0.32], pos: [r3(Math.cos(a) * 1.08), 4.42, r3(-Math.sin(a) * 1.08)], rot: [0, g, 18], color: "faction" };
    }),
    // fentes lumineuses autour du capot, dôme supérieur
    ...[30, 90, 150, 210, 270, 330].map((g): Part => {
      const a = (g * Math.PI) / 180;
      return { shape: "box", size: [0.04, 0.05, 0.42], pos: [r3(Math.cos(a) * 1.39), 4.14, r3(-Math.sin(a) * 1.39)], rot: [0, g, 0], color: "acid" };
    }),
    { shape: "lathe", sides: 14, pos: [0, 4.6, 0], color: "metal", profile: [[0.42, 0], [0.4, 0.12], [0.26, 0.24], [0.01, 0.28]] },
    { shape: "sphere", radius: 0.1, detail: 1, pos: [0, 4.92, 0], color: "acid" },
    // rangée d'yeux vers l'avant (+z)
    ...[-0.36, -0.12, 0.12, 0.36].map((x): Part => ({ shape: "sphere", radius: 0.075, detail: 0, pos: [x, 4.2, r3(1.36 - Math.abs(x) * 0.12)], color: "acid" })),
    // câbles qui pendent sous le capot
    cable(60, 1.6),
    cable(180, 1.3),
    cable(300, 1.8),
    // trois jambes (avant, arrière droite, arrière gauche)
    ...jambe("av", 90),
    ...jambe("d_ar", -30),
    ...jambe("g_ar", 210),
    // projecteur du rayon ardent sur un bras replié à l'avant (pivot « laser » : origine du rayon)
    { shape: "sphere", radius: 0.2, detail: 1, pos: [0, 4.55, 0.95], color: "steel", pivot: "laser" },
    { shape: "box", size: [0.14, 0.14, 0.7], pos: [0, 4.75, 1.2], rot: [-30, 0, 0], color: "dark", parent: "laser" },
    { shape: "bevel", size: [0.42, 0.36, 0.62], pos: [0, 4.95, 1.55], color: "metal", parent: "laser" },
    ...[-0.12, 0, 0.12].map((y, i): Part => ({ shape: "box", size: [0.5, 0.03, 0.4], pos: [0, r3(4.95 + y), 1.45], color: "dark", parent: "laser", ...(i === 1 ? {} : { fine: true }) })),
    { shape: "cylinder", sides: 10, radius: 0.15, height: 0.12, pos: [0, 4.95, 1.9], rot: [90, 0, 0], color: "steel", parent: "laser" },
    { shape: "sphere", radius: 0.11, detail: 1, pos: [0, 4.95, 1.95], color: "acid", parent: "laser" },
  ],
};

export const empMine: Model = {
  parts: [
    // galette basse et ses quatre roues
    { shape: "cylinder", sides: 12, radius: 0.5, radiusTop: 0.44, height: 0.18, pos: [0, 0.2, 0], color: "rust" },
    { shape: "torus", radius: 0.48, tube: 0.035, sides: 12, pos: [0, 0.2, 0], rot: [90, 0, 0], color: "dark", fine: true },
    ...([[0.36, 0.3], [-0.36, 0.3], [0.36, -0.3], [-0.36, -0.3]] as [number, number][]).map(([x, z]): Part => ({ shape: "cylinder", sides: 8, radius: 0.12, height: 0.08, pos: [x, 0.12, z], rot: [0, 0, 90], color: "rubber" })),
    // dôme à bobines de cuivre
    { shape: "lathe", sides: 12, pos: [0, 0.29, 0], color: "metal", profile: [[0.34, 0], [0.33, 0.08], [0.24, 0.18], [0.01, 0.22]] },
    ...[0.31, 0.38].map((y): Part => ({ shape: "torus", radius: 0.3 - (y - 0.31) * 1.2, tube: 0.03, sides: 12, pos: [0, y, 0], rot: [90, 0, 0], color: "copper" })),
    // plaque de l'équipe, antenne et voyant
    { shape: "box", size: [0.3, 0.02, 0.12], pos: [0, 0.3, -0.36], color: "faction" },
    { shape: "cylinder", sides: 4, radius: 0.012, height: 0.36, pos: [0.14, 0.62, -0.08], color: "steel", fine: true },
    { shape: "sphere", radius: 0.05, detail: 0, pos: [0, 0.52, 0], color: "glow" },
  ],
};
