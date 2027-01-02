// Cuirassé stellaire : la poupe. Une paroi en retrait entre les deux coques, couverte de machines ; trois grandes tuyères
// en ligne et six petites. Le bout de la tuyère centrale est le point le plus reculé du modèle.
import type { Part, Vec3 } from "../../types.ts";
import { BAS, boite, ETAMBOT, fin, larg, LIVET, miroir, mur, pan, POUPE, q, quille, semis, sol, tronc, type Contour, type Extra } from "./commun.ts";

const ARRIERE: Vec3 = [-90, 0, 0];
/** Face de la paroi, face du bloc moteur. */
const PAROI = POUPE + 0.02, BLOC = PAROI - 0.06;

/**
 * Tuyère d'axe z, bouche vers l'arrière, base en `z` : bride, cloche évasée à bagues, paroi sombre, cœur lumineux, côtes le
 * long de la cloche ; les grandes ont devant le cœur un moyeu, une couronne et des aubes.
 */
function tuyere(x: number, y: number, z: number, r: number, l: number, cotes: number): Part[] {
  const m: Extra = x ? miroir : {}, grande = cotes > 8;
  const t = (profile: [number, number][], color: Part["color"], extra: Extra = {}): Part => ({
    shape: "lathe", sides: grande ? 20 : 12, pos: [x, y, z], rot: ARRIERE, color, profile: profile.map(([a, b]): [number, number] => [q(a * r), q(b * l)]), ...m, ...extra,
  });
  const out: Part[] = [
    t(grande ? [[1.26, 0], [1.26, 0.07], [1.08, 0.13], [0.9, 0.16]] : [[1.26, 0], [1.2, 0.1], [0.9, 0.16]], "steel"),
    t(grande ? [[0.86, 0.14], [0.91, 0.42], [1.0, 0.43], [1.0, 0.52], [0.93, 0.53], [1.02, 0.9], [1.09, 0.92], [1.07, 1], [0.97, 1]] : [[0.88, 0.14], [0.98, 0.8], [1.08, 0.84], [1.06, 1], [0.94, 1]], "light"),
    t([[0.96, 1], [0.86, 0.6]], "dark"),
    t(grande ? [[0.88, 0.62], [0.5, 0.56], [0, 0.56]] : [[0.88, 0.64], [0, 0.56]], "glow"),
  ];
  // moyeu, couronne à mi-rayon, bague au fond de la cloche
  if (grande) out.push(
    t([[0.24, 0.5], [0.2, 0.72], [0, 0.78]], "metal", { sides: 8, ...fin }),
    t([[0.58, 0.6], [0.56, 0.7], [0.5, 0.7]], "steel", { sides: 16, ...fin }),
    t([[0.9, 0.66], [0.8, 0.68], [0.78, 0.62]], "steel", { sides: 16, ...fin }),
  );
  for (let i = 0; i < cotes; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / cotes, c = Math.cos(a), s = Math.sin(a), deg = q((a * 180) / Math.PI - 90);
    out.push({ shape: "box", size: [q(r * 0.08), q(r * 0.14), q(l * 0.3)], pos: [q(x + c * r * 0.92), q(y + s * r * 0.92), q(z - l * 0.27)], rot: [0, 0, deg], color: i % 2 ? "steel" : "dark", ...m, ...fin });
    if (grande && i % 2) out.push({ shape: "box", size: [q(r * 0.045), q(r * 0.68), q(l * 0.05)], pos: [q(x + c * r * 0.54), q(y + s * r * 0.54), q(z - l * 0.66)], rot: [0, 0, deg], color: "metal", ...m, ...fin });
  }
  return out;
}

/** Tuyères : x, y, rayon, longueur ; la centrale et ses deux voisines, puis les petites (côté droit). */
const GRANDES: [number, number, number, number][] = [[0, 1.05, 0.46, 0.83], [1.24, 1.05, 0.4, 0.72]];
const PETITES: [number, number, number, number][] = [[0.64, 1.45, 0.14, 0.34], [0.64, 0.68, 0.14, 0.34], [1.93, 1.02, 0.19, 0.42]];

/** Puits central : il monte du bord de la coque à la passerelle, devant les reculs des terrasses. */
function puits(): Part[] {
  const y0 = 1.96, h = 1.62, z = -4.9;
  const dos = pan([0.27, z - 0.13], [-0.27, z - 0.13], y0, y0 + h, 0.06);
  return [
    tronc(0, y0, z, [0.6, 0.26], [0.44, 0.3], h, 0.11, "metal"),
    ...mur({ ...dos, h: h * 0.48 }, 411, { pas: 0.13, e: 0.035, g: 0.02, d: 0.02 }),
    ...mur({ ...dos, o: [0.25, y0 + h * 0.5, z - 0.1], l: 0.5, h: h * 0.48 }, 413, { pas: 0.12, e: 0.03, g: 0.02, d: 0.02 }),
    // contreforts : deux arêtes inclinées de chaque côté, pied large
    { shape: "extrude", profile: [[-5.02, y0 - 0.06], [-4.72, y0 - 0.06], [-4.72, 3.3], [-4.82, 3.3], [-5.02, 2.3]].map(([a, b]): [number, number] => [q(a), q(b)]), depth: 0.06, bevel: 0.01, pos: [0.36, 0, 0], rot: [0, -90, 0], color: "light", ...miroir },
  ];
}

export function poupe(): Part[] {
  const z = BLOC;
  const e = ETAMBOT + 0.01;
  // la paroi suit la coupe de la coque ; les bords des deux coques la débordent
  const coupeCoque: Contour = [[larg(POUPE) - 0.05, LIVET - 0.03], [0, sol(0, POUPE) - 0.03], [-(larg(POUPE) - 0.05), LIVET - 0.03], [-(larg(POUPE) - 0.05), BAS + 0.03], [0, quille(0, POUPE) + 0.03], [larg(POUPE) - 0.05, BAS + 0.03]];
  const moteur: Contour = [[2.3, 0.84], [2.3, 1.2], [1.95, 1.38], [0.3, 1.84], [-0.3, 1.84], [-1.95, 1.38], [-2.3, 1.2], [-2.3, 0.84], [-1.95, 0.68], [-0.3, 0.36], [0.3, 0.36], [1.95, 0.68]];
  const dos = pan([2.2, z], [-2.2, z], 0.3, 1.9);
  const libre = (x: number, y: number, r: number): [number, number, number, number] => [2.2 - x - r, y - 0.3 - r, 2.2 - x + r, y - 0.3 + r];
  const trous = [...GRANDES, ...PETITES].flatMap(([x, y, r]) => (x ? [libre(x, y, r * 1.28), libre(-x, y, r * 1.28)] : [libre(x, y, r * 1.28)]));
  const zone = moteur.map(([x, y]): [number, number] => [2.2 - x * 0.97, y - 0.3]);
  return [
    { shape: "extrude", profile: coupeCoque, depth: 0.06, outline: true, pos: [0, 0, q(PAROI + 0.03)], color: "dark" },
    { shape: "extrude", profile: moteur, depth: 0.07, bevel: 0.015, outline: true, pos: [0, 0, q(PAROI - 0.025)], color: "metal" },
    // tranches des deux coques, à l'étambot
    { shape: "extrude", profile: [[0, sol(0, e) + 0.01], [larg(e), LIVET + 0.01], [larg(e), LIVET - 0.07], [0, sol(0, e) - 0.08]], depth: 0.03, pos: [0, 0, q(e)], color: "light", ...miroir },
    { shape: "extrude", profile: [[0, quille(0, e) - 0.01], [larg(e), BAS - 0.01], [larg(e), BAS + 0.08], [0, quille(0, e) + 0.08]], depth: 0.03, pos: [0, 0, q(e)], color: "light", ...miroir },
    // machines entre les tuyères
    ...semis(dos, zone, { n: 64, graine: 401, taille: 1, trous }),
    // longerons, conduites de carburant d'une tuyère à l'autre
    ...[[1.24, 0.62], [1.49, 0.62]].map(([y, x]): Part => boite(x, y, z - 0.03, 0.34, 0.05, 0.05, "steel", miroir)),
    ...[0.94, 1.05, 1.16].map((y): Part => ({ shape: "tube", radius: 0.022, sides: 6, path: [[0.5, y, q(z - 0.03)], [0.82, y, q(z - 0.03)]], color: y === 1.05 ? "copper" : "steel", ...miroir })),
    ...puits(),
    // feux de poupe
    ...[LIVET - 0.02, BAS + 0.02].map((y) => boite(larg(e) - 0.05, y, e - 0.02, 0.06, 0.05, 0.03, "amber", miroir)),
    ...GRANDES.flatMap(([x, y, r, l], i) => tuyere(x, y, z, r, l, i ? 12 : 14)),
    ...PETITES.flatMap(([x, y, r, l]) => tuyere(x, y, z, r, l, 6)),
  ];
}
