// Vaisseau amiral des Anciens : la coque centrale. Long fer de lance à flancs inclinés, sombre, bardé de plaques claires
// découpées ; de chaque bord, une tranchée de fenêtres entre deux rangs de plaques, et sous la ceinture les sabords des
// drones. Dessus, le pont principal, puis la terrasse des batteries et le socle de la cité, chacun en retrait du
// précédent. Dessous, la quille et les anneaux d'antigravité.
import type { Part, Vec3 } from "../types.ts";
import { anneau, bouts, boite, coque, dalle, dessus, fenetres, fin, flancs, fut, miroir, plaquer, plat, poser, PONT, QUILLE, q, rangee, semer, SOCLE, sur, sym, TERRASSE, zoneDe, angles, type Contour, type Extra, type Flanc, type Pan } from "./commun.ts";

/** Coque vue de dessus (moitié droite, de la poupe vers la proue). */
export const COQUE: Contour = [[1.28, -5.2], [1.6, -4.9], [1.62, -4.1], [1.84, -3.75], [1.88, -1.3], [1.64, -0.85], [1.6, 0.7], [1.36, 1.5], [1.16, 2.7], [0.98, 3.5], [0.7, 4.25]];
/** Retrait du dessus de la coque. */
const TALUS = 0.34;
/** Pont principal, terrasse des batteries, socle de la cité (moitiés droites). */
export const PONT_P: Contour = [[1.0, -5.0], [1.24, -4.72], [1.26, -4.0], [1.46, -3.62], [1.5, -1.38], [1.27, -0.95], [1.23, 0.6], [1.0, 1.4], [0.82, 2.7], [0.66, 3.4], [0.42, 3.95]];
export const TERRASSE_P: Contour = [[0.92, -4.9], [1.08, -4.6], [1.2, -3.5], [1.22, -1.5], [1.0, -1.0], [0.96, 0.35], [0.66, 1.25]];
export const SOCLE_P: Contour = [[0.74, -4.3], [0.94, -4.05], [0.98, -1.75], [0.8, -1.3], [0.72, -0.5], [0.45, 0.1]];

/** Sabords des drones, dans les longs pans du bas : écart de l'un à l'autre, nombre et place du premier le long du pan `b`. */
const PAS = 0.17;
const file = (b: Pan): { n: number; s0: number } => {
  const n = b.l > 1.1 ? Math.floor((b.l - 0.3) / PAS) : 0;
  return { n, s0: (b.l - (n - 1) * PAS) / 2 };
};
/** Bouches des sabords du côté droit, de la proue vers la poupe : les drones en partent (`mounts.drones` du modèle). */
export const SABORDS: Vec3[] = flancs(COQUE, QUILLE, PONT, TALUS).flatMap(({ bas }) => {
  const { n, s0 } = file(bas);
  return Array.from({ length: n }, (_, i) => sur(bas, s0 + i * PAS, bas.h * 0.66, 0.06));
});

/** Bardage d'un côté de coque : deux rangs de plaques, la tranchée de fenêtres entre eux. */
function barder(f: Flanc, graine: number): Part[] {
  const p = f.haut;
  const m = 0.42 * p.h, M = 0.58 * p.h;
  return [
    ...plaquer(p, zoneDe(p, 0.012, f.g, f.d, 0, m), { cote: 0.46, graine, couleurs: ["light", "steel", "faction"], part: 0.8, extra: miroir }),
    ...plaquer(p, zoneDe(p, 0.012, f.g, f.d, M, p.h), { cote: 0.4, graine: graine + 77, couleurs: ["light", "steel", "copper"], part: 0.82, extra: miroir }),
    ...fenetres(p, (m + M) / 2, 0.115, 0.066, 0.03, 0.1, "glow", miroir),
  ];
}

/** Marche d'un pont : dalle sombre de contour `c`, bord clair, plaques sur le dessus, fenêtres sur la tranche. */
function marche(c: Contour, y0: number, y1: number, graine: number, cote: number, trous: [number, number, number, number][] = []): Part[] {
  const out: Part[] = [dalle(sym(c), y0, y1, "dark", 0.03), dalle(sym(c.map(([x, z]) => [x + 0.02, z])), y1 - 0.045, y1 - 0.01, "light", 0.012)];
  const interieur = plat([...c.map(([x, z]): [number, number] => [x - 0.03, z]), [0.02, c[c.length - 1][1] - 0.02], [0.02, c[0][1] + 0.02]]);
  out.push(...plaquer(dessus(y1), interieur, { cote, graine, couleurs: ["light", "concrete", "steel", "concrete", "metal"], part: 0.5, trous, extra: miroir }));
  const tranche = (f: Flanc, extra: Extra): Part[] => fenetres({ ...f.haut, o: [f.haut.o[0], y0, f.haut.o[2]] }, (y1 - y0) * 0.42, 0.13, 0.075, 0.03, 0.07, "glow", extra);
  for (const f of flancs(c, y0, y1, 0.001)) out.push(...tranche(f, miroir));
  for (const f of bouts(c, y0, y1, 0.001)) out.push(...tranche(f, {}));
  return out;
}

export function coqueCentrale(): Part[] {
  const cotes = flancs(COQUE, QUILLE, PONT, TALUS);
  const out: Part[] = [
    coque(sym(COQUE), QUILLE, PONT, TALUS, "dark"),
    // ----- ponts en gradins -----
    ...marche(PONT_P, PONT, PONT + 0.08, 11, 0.5, [[-1, -3.2, 0.72, 4.6]]),
    ...marche(TERRASSE_P, PONT + 0.08, TERRASSE, 23, 0.42, [[-1, 0.0, 0.7, 4.2]]),
    ...marche(SOCLE_P, TERRASSE, SOCLE, 37, 0.36, [[-1, 0.9, 0.55, 4.0]]),
    // ----- semis de petites installations -----
    ...semer(dessus(PONT + 0.11), plat([[0.74, 1.2], [1.04, 0.9], [1.2, 0.5], [1.24, -0.9], [1.46, -1.4], [1.44, -3.6], [1.24, -4.0], [1.2, -4.3], [1.12, -4.3], [1.22, -3.5], [1.25, -1.5], [1.03, -0.95], [0.99, 0.4]]), { n: 46, graine: 11, taille: 0.62, trous: [[1.2, 1.2, 2, 2.1]], extra: miroir }),
    ...semer(dessus(TERRASSE + 0.03), plat([[0.05, 1.18], [0.66, 1.18], [0.94, 0.32], [0.98, -0.98], [0.84, -1.1], [0.74, -0.5], [0.47, 0.14], [0.05, 0.14]]), { n: 26, graine: 12, taille: 0.8, trous: [[0.14, -1.05, 0.82, -0.24], [0.76, 0.3, 1.0, 0.56]], extra: miroir }),
    ...semer(dessus(TERRASSE + 0.03), plat([[1.0, -1.45], [1.18, -1.55], [1.17, -3.5], [1.05, -4.5], [0.9, -4.85], [0.1, -4.85], [0.1, -4.4], [0.76, -4.34], [0.96, -4.06]]), { n: 34, graine: 13, taille: 0.72, trous: [[1.0, 1.7, 1.18, 3.4], [0.38, 4.4, 0.72, 4.76], [0.86, 4.02, 1.12, 4.3]], extra: miroir }),
    ...semer(dessus(SOCLE + 0.03), plat([[0.06, 0.02], [0.44, 0.02], [0.7, -0.52], [0.78, -1.3], [0.6, -1.3], [0.36, -1.2], [0.06, -1.2]]), { n: 18, graine: 14, taille: 0.7, trous: [[-1, 0.1, 0.34, 0.8], [0.48, 0.56, 0.78, 0.9], [-1, 0.8, 0.32, 1.3]], extra: miroir }),
  ];
  // ----- flancs -----
  cotes.forEach((f, i) => {
    out.push(...barder(f, 101 + i * 13));
    // ceinture : filet lumineux au fond, côtes d'acier par-dessus
    const c = f.ceinture;
    out.push(poser(c, c.l / 2, c.h / 2, c.l, 0.05, 0.012, "vitre", miroir));
    const n = Math.max(2, Math.round(c.l / 0.16));
    out.push(rangee(c, 0.04, c.l - 0.04, n, c.h / 2, 0.035, c.h * 0.96, 0.04, "steel", miroir));
    // dessous : grandes plaques d'acier
    out.push(...plaquer(f.bas, zoneDe(f.bas, 0.015, f.g, f.d, 0, f.bas.h, true), { cote: 0.55, graine: 301 + i * 7, couleurs: ["steel", "metal", "light"], part: 0.7, fin: 0.5, extra: miroir }));
    // sabords des drones : tubes d'acier à cœur d'ambre, dans les longs pans du bas
    const b = f.bas, { n: m, s0 } = file(b);
    if (m) {
      const axe = angles(b.u, b.n, [-b.v[0], -b.v[1], -b.v[2]]);
      const pas: [number, number, number] = [q(b.u[0] * PAS), q(b.u[1] * PAS), q(b.u[2] * PAS)];
      out.push(
        poser(b, b.l / 2, b.h * 0.66, m * PAS + 0.05, 0.15, 0.035, "steel", miroir, 0.01),
        { shape: "lathe", sides: 12, profile: [[0.056, 0], [0.056, 0.03], [0.042, 0.03], [0.042, 0.004], [0, 0.004]], pos: sur(b, s0, b.h * 0.66, 0.03), rot: axe, color: "dark", repeat: { count: m, step: pas }, ...miroir, ...fin },
        { shape: "cylinder", sides: 10, radius: 0.036, height: 0.012, pos: sur(b, s0, b.h * 0.66, 0.045), rot: axe, color: "amber", repeat: { count: m, step: pas }, ...miroir, ...fin },
      );
    }
  });
  // capsules de sauvetage, en file sous le bord du pont principal
  const c0 = cotes.find((f) => f.haut.l > 2)!.haut;
  out.push({ shape: "capsule", radius: 0.032, height: 0.15, pos: sur(c0, 0.2, c0.h * 0.95, 0.035), rot: [0, 0, 0], color: "hazard", repeat: { count: 14, step: [q(c0.u[0] * 0.155), 0, q(c0.u[2] * 0.155)] }, ...miroir, ...fin });
  return out;
}

export function dessousDeCoque(): Part[] {
  return [
    // quille et filet
    { shape: "extrude", profile: [[-0.1, 0], [0.1, 0], [0.035, -0.3], [-0.035, -0.3]], depth: 6.6, pos: [0, QUILLE, -0.9], color: "steel" },
    boite(0, QUILLE - 0.31, -0.9, 0.025, 0.02, 6.4, "glow"),
    // anneaux d'antigravité : un grand au milieu, deux paires
    anneau(0, QUILLE - 0.08, -1.6, 1.05, 0.07, "light", { sides: 40, tubeSides: 8 }),
    anneau(0, QUILLE - 0.13, -1.6, 1.05, 0.028, "glow", { sides: 40 }),
    fut(0, QUILLE - 0.12, -1.6, 0.4, 0.46, 0.1, 16, "glow"),
    ...[1.1, -3.9].flatMap((z): Part[] => [
      anneau(0.55, QUILLE - 0.06, z, 0.42, 0.045, "light", { ...miroir, sides: 32 }),
      anneau(0.55, QUILLE - 0.1, z, 0.42, 0.018, "glow", { ...miroir, sides: 32 }),
      fut(0.55, QUILLE - 0.08, z, 0.16, 0.18, 0.06, 12, "glow", miroir),
    ]),
  ];
}
