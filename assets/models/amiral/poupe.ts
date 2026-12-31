// Vaisseau amiral des Anciens : la poupe. Deux grandes tuyères à pétales, quatre moyennes et six petites sur un bloc
// moteur blindé ; au-dessus, radiateurs et conduites ; de chaque côté, une dérive en flèche à la couleur du joueur.
import type { Part, Vec3 } from "../types.ts";
import { aeration, faisceau } from "../details.ts";
import { anneau, bloc, boite, coque, dalle, fin, miroir, plaquer, PONT, q, rotDe, sym, type Contour, type Pan } from "./commun.ts";

const DEG = Math.PI / 180;
/** Pièce d'axe y couchée vers l'arrière. */
const ARRIERE: Vec3 = [-90, 0, 0];

/** Tuyère d'axe z (bouche vers l'arrière), base en `z` : carter à bagues, pétales, cloche, anneau et cœur lumineux, cône. */
function tuyere(x: number, y: number, z: number, r: number, petales: number, grande = false): Part[] {
  const t = (profile: [number, number][], color: Part["color"], sides: number, dz = 0, extra: Partial<Part> = {}): Part => ({
    shape: "lathe", sides, pos: [x, y, q(z - dz * r)], rot: ARRIERE, color, profile: profile.map(([a, b]): [number, number] => [q(a * r), q(b * r)]), ...miroir, ...extra,
  });
  const s = grande ? 28 : 18;
  const out: Part[] = [
    t([[0.8, 0], [1.12, 0.04], [1.18, 0.3], [1.08, 0.42], [1.12, 0.7], [1.2, 0.8], [1.2, 1.0], [1.02, 1.1], [0.98, 1.5], [0.9, 1.52], [0.86, 0.9]], "steel", s),
    t([[0.88, 0], [0.8, 0.02], [0.3, 0.1], [0, 0.12]], "glow", s, 0.92),
    t([[0.4, 0], [0.34, 0.25], [0.16, 0.6], [0, 0.72]], "dark", 14, 0.92),
    { shape: "torus", sides: s, radius: q(r * 1.13), tube: q(r * 0.05), tubeSides: 6, pos: [x, y, q(z - r * 0.55)], rot: [90, 0, 0], color: "copper", ...miroir },
    { shape: "torus", sides: s, radius: q(r * 1.2), tube: q(r * 0.04), tubeSides: 6, pos: [x, y, q(z - r * 0.9)], rot: [90, 0, 0], color: "light", ...miroir, ...fin },
  ];
  // pétales : lames claires autour de la bouche
  for (let i = 0; i < petales; i++) {
    const a = (i + 0.5) * (360 / petales);
    const l = 2 * Math.sin(Math.PI / petales) * r * 1.02;
    const p = (d: number, dz: number): Vec3 => [q(x + d * r * Math.cos(a * DEG)), q(y + d * r * Math.sin(a * DEG)), q(z - dz * r)];
    out.push({ shape: "extrude", profile: [[-l * 0.5, 0], [l * 0.5, 0], [l * 0.47, r * 0.46], [l * 0.3, r * 0.66], [-l * 0.3, r * 0.66], [-l * 0.47, r * 0.46]], depth: q(r * 0.07), bevel: q(r * 0.02), pos: p(1.06, 1.02), rot: petale(a), color: i % 2 ? "light" : "steel", ...miroir });
    if (grande) out.push({ shape: "box", size: [q(l * 0.16), q(r * 0.09), q(r * 0.5)], pos: p(1.2, 0.2), rot: [0, 0, q(a - 90)], color: "dark", ...miroir, ...fin });
  }
  return out;
}
/** Lame dessinée debout (x, y) couchée le long de −z, dos vers l'extérieur, à l'angle `a` autour de l'axe z, un peu refermée. */
function petale(a: number): Vec3 {
  // axes : largeur tangente, longueur vers l'arrière, épaisseur radiale ; Euler XYZ de la matrice [t, −z, r]
  const c = Math.cos(a * DEG), s = Math.sin(a * DEG);
  // colonnes : x → (−s, c, 0) ; y → (0, 0, −1) ; z → (−c, −s, 0) (dos vers l'axe : même forme des deux côtés)
  return [q(Math.atan2(s, 0) / DEG), q(Math.asin(-c) / DEG), q(Math.atan2(0, -s) / DEG)];
}

/** Bloc moteur : contour (moitié droite), derrière la coque. */
const BLOC: Contour = [[1.0, -5.42], [1.5, -5.28], [1.58, -4.7], [1.3, -4.5]];

/** Dérive en flèche, inclinée vers l'extérieur : profil (z, hauteur le long de la dérive). */
const DERIVE: Contour = [[-3.9, 0], [-4.95, 1.02], [-5.75, 1.3], [-5.62, 0.95], [-5.3, 0.42], [-5.2, 0]];
const PENTE = 24;

function derives(): Part[] {
  const base: Vec3 = [1.3, PONT - 0.12, 0];
  const c = Math.cos(PENTE * DEG), s = Math.sin(PENTE * DEG);
  // repère de la dérive : u = arrière (−z), v = montée inclinée, n = face extérieure
  const pan: Pan = { o: base, u: [0, 0, -1], v: [s, c, 0], n: [c, -s, 0], l: 0, h: 0 };
  const pts = (k: Contour): Contour => k.map(([z, h]) => [-z, h]);
  const face = (e: number): Pan => ({ ...pan, o: [q(base[0] + pan.n[0] * e), q(base[1] + pan.n[1] * e), 0] });
  // (extrusion le long de la normale : x local = u, y local = v)
  const lame = (k: Contour, d: number, color: Part["color"], b: number): Part => ({ shape: "extrude", profile: pts(k), depth: d, bevel: b, pos: base, rot: rotDe(pan), color, ...miroir });
  const rentre: Contour = [[-4.2, 0.12], [-5.0, 0.9], [-5.5, 1.08], [-5.42, 0.92], [-5.1, 0.4], [-5.05, 0.12]];
  return [
    lame(DERIVE, 0.09, "light", 0.025),
    lame(rentre, 0.11, "faction", 0.012),
    // bord d'attaque d'acier, nervures, feux de bord et de sommet
    { shape: "tube", radius: 0.035, sides: 6, path: DERIVE.slice(0, 3).map(([z, h]): Vec3 => [q(base[0] + s * h), q(base[1] + c * h), z]), color: "steel", ...miroir },
    ...[0.25, 0.5, 0.75].map((h): Part => ({ shape: "box", size: [0.13, 0.014, q(0.95 - h * 0.45)], pos: [q(base[0] + s * h), q(base[1] + c * h), q(-4.72 - h * 0.42)], rot: [0, 0, -PENTE], color: "dark", ...miroir, ...fin })),
    { shape: "tube", radius: 0.014, sides: 4, path: [[q(base[0] + s * 0.44), q(base[1] + c * 0.44), -5.32], [q(base[0] + s * 0.95), q(base[1] + c * 0.95), -5.64], [q(base[0] + s * 1.26), q(base[1] + c * 1.26), -5.76]], color: "glow", ...miroir },
    { shape: "sphere", radius: 0.03, pos: [q(base[0] + s * 1.3), q(base[1] + c * 1.3), -5.75], color: "amber", ...miroir },
    // pied : carénage
    { shape: "loft", sides: 10, round: 3, color: "steel", sections: [[-5.35, 0.1, 0.1, 0], [-4.9, 0.14, 0.16, 0], [-4.1, 0.11, 0.12, 0], [-3.75, 0, 0, 0]], pos: [q(base[0] + 0.02), q(base[1] + 0.06), 0], ...miroir },
    ...plaquer(face(0.056), pts([[-4.0, 0.02], [-4.13, 0.1], [-5.15, 0.1], [-5.18, 0.02]]), { cote: 0.3, graine: 841, couleurs: ["steel", "copper"], part: 0.8, extra: { ...miroir, ...fin } }),
  ];
}

export function poupe(): Part[] {
  const y = PONT + 0.08;
  return [
    coque(sym(BLOC), 0.6, 1.72, 0.2, "dark"),
    dalle(sym(BLOC.map(([x, z]) => [x - 0.2, z + 0.06])), 1.7, 1.78, "light", 0.02),
    ...tuyere(0.56, 1.14, -5.32, 0.4, 14, true),
    ...tuyere(1.2, 1.36, -5.22, 0.19, 10),
    ...tuyere(1.2, 0.92, -5.22, 0.19, 10),
    // petites tuyères de manœuvre, entre les grandes et dessous
    ...[[0, 1.42], [0, 0.86], [0.56, 0.66]].map(([x, h]): Part => ({ shape: "lathe", sides: 12, pos: [x, h, -5.34], rot: ARRIERE, color: "steel", profile: [[0.05, 0], [0.09, 0.02], [0.08, 0.1], [0.1, 0.16], [0.075, 0.17], [0, 0.08]], ...(x ? miroir : {}) })),
    ...[[0, 1.42], [0, 0.86], [0.56, 0.66]].map(([x, h]): Part => ({ shape: "cylinder", sides: 10, radius: 0.07, height: 0.012, pos: [x, h, -5.45], rot: ARRIERE, color: "glow", ...(x ? miroir : {}), ...fin })),
    // radiateurs du pont arrière, conduites qui plongent dans le bloc moteur
    ...aeration([0.42, y + 0.02, -5.14], [0.5, 0.34, 0.03], 8, [-90, 0, 0], "steel", miroir),
    ...faisceau([[0.86, y + 0.02, -4.75], [0.86, y + 0.03, -5.1], [0.86, 1.5, -5.4]], 3, 0.02, 0.055, [1, 0, 0], "copper", miroir),
    bloc(0, y + 0.05, -5.12, 0.26, 0.14, 0.42, "steel", 0.03),
    boite(0, y + 0.126, -5.12, 0.05, 0.012, 0.36, "amber"),
    anneau(0, y + 0.1, -5.12, 0.1, 0.014, "copper", { sides: 16, ...fin }),
    ...derives(),
  ];
}
