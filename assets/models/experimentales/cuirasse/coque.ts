// Cuirassé stellaire : les deux pans du dessus et les deux du dessous. Chaque pan est une tôle grise couverte de plaques
// claires, rangées en bandes parallèles au bord. Entre le liston et le reste du pan, une saignée où courent conduites et
// feux ; juste au-dessus, un trait à la couleur du joueur.
import type { Part } from "../../types.ts";
import { bande, bord, boite, coupe, DESSOUS, DESSUS, ENCOCHE, enZ, ETAMBOT, fin, larg, miroir, plaquer, poser, PROUE, q, quille, rotDe, semis, sol, suite, sur, surPan, type Contour, type Pan, type Placage } from "./commun.ts";

/** Tôle d'un pan : contour (x, z), posée sous les plaques. */
const tole = (p: Pan, c: Contour, e = 0.05): Part => ({
  shape: "extrude", profile: surPan(p, c).map(([a, b]) => [q(a), q(b)]), depth: e, outline: true, pos: sur(p, 0, 0, -e / 2), rot: rotDe(p), color: "metal", ...miroir,
});
/** Plaques d'une zone (x, z) d'un pan. */
const bardage = (p: Pan, c: Contour, o: Placage): Part[] => (c.length > 2 ? plaquer(p, surPan(p, c), { ...o, extra: { ...miroir, ...o.extra } }) : []);
/** z du point du bord à la longueur `s`. */
const zs = (s: number): number => bord(s, 0)[1];

/** Distances au bord : liston, saignée, trait du joueur. */
const LISTON = 0.235, SAIGNEE = 0.295, TRAIT = 0.435;
/** Pied de la première terrasse de la superstructure : distance au bord, z de son front ; proue du trait du joueur. */
const TERRASSE = 1.0, FRONT = 0.1, TRAIT_Z = 3.1;
const TONS: Omit<Placage, "graine" | "cote"> = { couleurs: ["light", "steel"], part: 0.96, e: [0.012, 0.026], joint: 0.011 };

export function dessusDeCoque(): Part[] {
  const p = DESSUS;
  const [e0, e1, ed] = ENCOCHE;
  return [
    tole(p, [[0, PROUE], bord(e0, 0), bord(e0, ed), bord(e1, ed), bord(e1, 0), [larg(ETAMBOT), ETAMBOT], [0, ETAMBOT]]),
    // liston, interrompu par l'encoche
    ...bardage(p, bande(0.01, LISTON, zs(e0 - 0.02)), { ...TONS, cote: 1.05, graine: 3 }),
    ...bardage(p, bande(0.01, LISTON, ETAMBOT, zs(e1 + 0.02)), { ...TONS, cote: 0.95, graine: 5 }),
    ...bardage(p, bande(ed + 0.01, LISTON, zs(e1 + 0.02), zs(e0 - 0.02)), { ...TONS, cote: 0.3, graine: 6 }),
    // trait du joueur, puis le champ jusqu'à l'arête ou au pied de la superstructure
    ...bardage(p, bande(SAIGNEE, TRAIT, TRAIT_Z), { ...TONS, cote: 0.8, graine: 12 }),
    ...bardage(p, bande(SAIGNEE, TRAIT, ETAMBOT, TRAIT_Z - 0.01), { ...TONS, couleurs: ["faction"], cote: 1.3, graine: 13 }),
    ...bardage(p, bande(TRAIT + 0.004, 4, 1.9), { ...TONS, cote: 0.6, graine: 15 }),
    ...bardage(p, bande(TRAIT + 0.004, 4, FRONT, 1.9), { ...TONS, cote: 0.68, graine: 17 }),
    ...bardage(p, bande(TRAIT + 0.004, TERRASSE, -2.6, FRONT), { ...TONS, cote: 0.62, graine: 21 }),
    ...bardage(p, bande(TRAIT + 0.004, TERRASSE, ETAMBOT, -2.6), { ...TONS, cote: 0.66, graine: 27 }),
    // étambot : ce que la superstructure laisse voir
    ...bardage(p, bande(TERRASSE, 4, ETAMBOT, -4.9), { ...TONS, cote: 0.6, graine: 29 }),
    ...saignee(),
  ];
}
/** La saignée : fond sombre, conduite, et boîtiers de longueurs inégales. */
function saignee(): Part[] {
  const p = DESSUS, r = suite(31), a = enZ(3.55), b = enZ(-4.95), t = (LISTON + SAIGNEE) * 0.5236, l = (SAIGNEE - LISTON) * 1.047;
  const out: Part[] = [poser(p, (a + b) / 2, t, b - a, l, 0.004, "dark", miroir), poser(p, (a + b) / 2, t + 0.012, b - a, 0.01, 0.018, "steel", { ...miroir, ...fin })];
  for (let s = a; s < b - 0.1;) {
    const w = 0.04 + 0.16 * r() * r(), v = r();
    out.push(poser(p, s + w / 2, t - l * 0.12, w, l * (0.35 + 0.35 * r()), 0.012 + 0.024 * r(), v < 0.45 ? "steel" : v < 0.8 ? "metal" : v < 0.93 ? "light" : "glow", { ...miroir, ...fin }));
    s += w + 0.03 + 0.1 * r();
  }
  return out;
}

/** Petites installations du champ : écoutilles, prises d'air, dômes ; `trous` : pieds des batteries. */
export function installations(trous: [number, number, number][]): Part[] {
  const p = DESSUS;
  const evite = trous.map(([x, z, r]): [number, number, number, number] => { const [s, t] = surPan(p, [[x, z]])[0]; return [s - r, t - r, s + r, t + r]; });
  const haut: Pan = { ...p, o: sur(p, 0, 0, 0.018) };
  const champ = (z0: number, z1: number, d1: number): Contour => surPan(p, bande(TRAIT + 0.03, d1, z0, z1));
  return [
    ...semis(haut, champ(-4.95, FRONT, TERRASSE - 0.04), { n: 30, graine: 35, taille: 0.8, trous: evite, extra: miroir }),
    ...semis(haut, champ(0.3, 3.2, 4), { n: 14, graine: 37, taille: 0.75, trous: [...evite, ...evitePan([[-0.3, 0.2, 0.3, 3.8]])], extra: miroir }),
    ...semis(haut, surPan(p, bande(0.02, LISTON, -4.95, 3.4)), { n: 16, graine: 39, taille: 0.6, trous: evite, extra: miroir }),
  ];
}
/** Rectangles (x0, z0, x1, z1) à éviter, portés sur le pan du dessus (leur boîte en (s, t)). */
const evitePan = (r: [number, number, number, number][]): [number, number, number, number][] => r.flatMap(([x0, z0, x1, z1]) => {
  const out: [number, number, number, number][] = [];
  for (let z = z0; z < z1; z += 0.3) {
    const c = surPan(DESSUS, [[x0, z], [x1, z], [x1, Math.min(z1, z + 0.3)], [x0, Math.min(z1, z + 0.3)]]);
    out.push([Math.min(...c.map((v) => v[0])), Math.min(...c.map((v) => v[1])), Math.max(...c.map((v) => v[0])), Math.max(...c.map((v) => v[1]))]);
  }
  return out;
});

/** Soutes du ventre (demi-largeur, z arrière, z avant) : hangar principal, soute avant. */
export const SOUTES: [number, number, number][] = [[0.5, -2.1, -0.5], [0.28, 0.5, 1.35]];

export function dessousDeCoque(): Part[] {
  const p = DESSOUS;
  const [[xa, a0, a1], [xb, b0, b1]] = SOUTES;
  const TON: Omit<Placage, "graine"> = { cote: 0.8, couleurs: ["light", "steel"], part: 0.85, joint: 0.014 };
  const hors = (c: Contour, x: number): Contour => coupe(c, 1, 0, x);
  const cadre = (x: number, z0: number, z1: number, graine: number): Part[] => [
    ([[x, z0 - 0.05], [x + 0.06, z0 - 0.05], [x + 0.06, z1 + 0.05], [x, z1 + 0.05]] as Contour),
    ([[0, z0 - 0.06], [x, z0 - 0.06], [x, z0], [0, z0]] as Contour),
    ([[0, z1], [x, z1], [x, z1 + 0.06], [0, z1 + 0.06]] as Contour),
  ].flatMap((c, i) => bardage(p, c, { cote: 9, graine: graine + i, couleurs: ["steel"], e: [0.05, 0.05], joint: 0 }));
  return [
    tole(p, [[0, PROUE], [larg(ETAMBOT), ETAMBOT], [0, ETAMBOT], [0, a0], [xa, a0], [xa, a1], [0, a1], [0, b0], [xb, b0], [xb, b1], [0, b1]]),
    ...bardage(p, bande(0.01, 0.3), { ...TON, cote: 1.1, graine: 41 }),
    ...bardage(p, bande(0.34, 4, b1 + 0.07), { ...TON, graine: 43 }),
    ...bardage(p, hors(bande(0.34, 4, b0 - 0.07, b1 + 0.06), xb + 0.07), { ...TON, graine: 45 }),
    ...bardage(p, bande(0.34, 4, a1 + 0.07, b0 - 0.08), { ...TON, graine: 47 }),
    ...bardage(p, hors(bande(0.34, 4, a0 - 0.07, a1 + 0.06), xa + 0.07), { ...TON, graine: 49 }),
    ...bardage(p, bande(0.34, 4, ETAMBOT, a0 - 0.08), { ...TON, graine: 51 }),
    ...cadre(xa, a0, a1, 53), ...cadre(xb, b0, b1, 57),
    ...semis({ ...p, o: sur(p, 0, 0, 0.02) }, surPan(p, hors(bande(0.36, 4, -4.9, 3.0), 0.62)), { n: 22, graine: 59, taille: 0.9, extra: miroir }),
  ];
}

/** Arête dorsale de la proue et quille : couvre-joints des deux pans. */
export function aretes(): Part[] {
  const angle = (z0: number, y0: number, z1: number, y1: number): number => q((Math.atan2(y0 - y1, z1 - z0) * 180) / Math.PI);
  const barre = (z0: number, z1: number, f: (x: number, z: number) => number, dy: number, w: number, h: number): Part => {
    const y0 = f(0, z0), y1 = f(0, z1);
    return { ...boite(0, (y0 + y1) / 2 + dy, (z0 + z1) / 2, w, h, Math.hypot(z1 - z0, y1 - y0), "light"), rot: [angle(z0, y0, z1, y1), 0, 0] };
  };
  return [
    barre(3.3, 5.1, sol, 0.022, 0.06, 0.03),
    barre(1.44, 4.9, quille, -0.02, 0.07, 0.03),
    barre(-0.42, 0.42, quille, -0.02, 0.07, 0.03),
    ...[3.85, 4.15, 4.45].map((z): Part => boite(0, sol(0, z) + 0.045, z, 0.03, 0.02, 0.06, "glow", fin)),
  ];
}
