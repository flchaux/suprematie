// Cuirassé stellaire : le ventre. Deux soutes ouvertes dans la quille, éclairées, avec leurs chasseurs suspendus ; derrière
// elles, le dôme du réacteur dans son anneau.
import type { Part, Vec3 } from "../../types.ts";
import { BAS, boite, fin, miroir, q, quille } from "./commun.ts";
import { SOUTES } from "./coque.ts";

/** Chasseur suspendu au plafond d'une soute : boule et deux voilures. */
const chasseur = (x: number, y: number, z: number, x2 = miroir): Part[] => [
  { shape: "sphere", radius: 0.028, detail: 0, pos: [x, y, z], color: "light", ...x2, ...fin },
  ...[-0.05, 0.05].map((d): Part => ({ shape: "cylinder", sides: 6, radius: 0.046, height: 0.006, pos: [q(x + d), y, z], rot: [0, 0, 90], color: "steel", ...x2, ...fin })),
  boite(x, y, z, 0.1, 0.01, 0.014, "steel", { ...x2, ...fin }),
  boite(x, y + 0.04, z, 0.01, 0.07, 0.01, "steel", { ...x2, ...fin }),
];

/** Soute : parois, plafond éclairé, poutres, feux du seuil. */
function soute([w, z0, z1]: [number, number, number]): Part[] {
  const l = z1 - z0, zc = (z0 + z1) / 2, haut = BAS;
  const bas = (z: number) => quille(0, z);
  const flanc = quille(w, zc);
  return [
    boite(w + 0.015, (flanc + haut) / 2 + 0.02, zc, 0.03, haut - flanc + 0.12, l, "metal", miroir),
    ...[[z0 - 0.015, bas(z0)], [z1 + 0.015, bas(z1)]].map(([z, y]): Part => boite(0, (y + haut) / 2, z, 2 * w, haut - y, 0.03, "metal")),
    boite(0, haut - 0.012, zc, 2 * w, 0.02, l, "dark"),
    boite(w * 0.5, haut - 0.028, zc, w * 0.16, 0.016, l * 0.9, "glow", miroir),
    boite(0, haut - 0.04, z0 + l * 0.12, 2 * w, 0.04, 0.03, "steel", { repeat: { count: 5, step: [0, 0, q(l * 0.19)] } }),
    boite(w + 0.004, haut - 0.1, zc, 0.012, 0.02, l * 0.86, "glow", miroir),
    boite(w - 0.01, flanc + 0.02, z0 + 0.06, 0.03, 0.03, 0.03, "amber", { ...miroir, ...fin, repeat: { count: 6, step: [0, 0, q((l - 0.12) / 5)] } }),
  ];
}

export function ventre(): Part[] {
  const [grande, petite] = SOUTES;
  const z = -3.35, y = quille(0, z);
  const c: Vec3 = [0, q(y + 0.16), z];
  return [
    ...soute(grande), ...soute(petite),
    ...[-1.85, -1.55, -1.25, -0.95].flatMap((zz) => chasseur(0.3, BAS - 0.13, zz)),
    ...[0.72, 0.95].flatMap((zz) => chasseur(0.14, BAS - 0.12, zz)),
    // dôme du réacteur : bulbe à facettes, collerette, filet lumineux, griffes
    { shape: "lathe", sides: 16, pos: [0, 0, z], color: "steel", profile: [[0.5, y - 0.09], [0.6, y - 0.07], [0.64, y + 0.1]].map(([a, b]): [number, number] => [a, q(b)]) },
    { shape: "sphere", radius: 0.47, detail: 2, smooth: false, pos: c, color: "light" },
    { shape: "lathe", sides: 16, pos: [0, 0, z], color: "glow", profile: [[0.475, y - 0.06], [0.51, y - 0.095]].map(([a, b]): [number, number] => [a, q(b)]) },
    ...Array.from({ length: 10 }, (_, i): Part => {
      const a = ((i + 0.5) * Math.PI) / 5;
      return { shape: "box", size: [0.06, 0.05, 0.16], pos: [q(0.58 * Math.sin(a)), q(y - 0.07), q(z + 0.58 * Math.cos(a))], rot: [0, q((a * 180) / Math.PI), 0], color: "dark", ...fin };
    }),
  ];
}
