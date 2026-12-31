// Vaisseau amiral des Anciens : la cité, sur le socle au milieu du pont. Pyramide à quatre étages aux murs inclinés,
// percés de rangées de fenêtres ; devant, la passerelle en surplomb et sa verrière, au-dessus du grand vitrail ; au
// sommet, la flèche ; autour, des tours de toutes tailles, des galeries de verre, un dôme d'observation, des paraboles.
import type { ColorName, Part, Vec3 } from "../types.ts";
import { aeration, antenne, cable, faisceau } from "../details.ts";
import { anneau, bloc, boite, bouts, coque, dalle, dessus, fenetres, fin, flancs, fut, galerie, miroir, pan, plaquer, plat, poser, q, rangee, SOCLE, sym, TERRASSE, zoneDe, type Contour, type Extra, type Flanc, type Pan } from "./commun.ts";

/** Étage de la pyramide : contour (moitié droite, au pied des murs), hauteurs, fruit des murs. */
interface Etage { c: Contour; y0: number; y1: number; r: number }
const ETAGES: Etage[] = [
  { c: [[0.62, -4.12], [0.8, -3.92], [0.84, -1.95], [0.62, -1.5], [0.32, -1.28]], y0: SOCLE, y1: 2.5, r: 0.12 },
  { c: [[0.48, -3.96], [0.62, -3.82], [0.66, -2.12], [0.48, -1.74], [0.26, -1.56]], y0: 2.5, y1: 2.78, r: 0.11 },
  { c: [[0.34, -3.78], [0.46, -3.66], [0.48, -2.34], [0.34, -2.02], [0.2, -1.9]], y0: 2.78, y1: 3.04, r: 0.1 },
  { c: [[0.22, -3.56], [0.32, -3.46], [0.33, -2.66], [0.22, -2.42], [0.12, -2.34]], y0: 3.04, y1: 3.26, r: 0.08 },
];
/** Axe (z) et pied de la flèche. */
const FLECHE_Z = -3.04;

/** Hauteur entière de la coque dont le pan incliné du haut fait les murs d'un étage. */
const plein = (e: Etage): number => (e.y1 - e.y0) / 0.42;

function etage(e: Etage, i: number): Part[] {
  const bas = e.y1 - plein(e);
  const out: Part[] = [coque(sym(e.c), bas, e.y1, e.r, "dark")];
  // toit : corniche claire et plaques
  const toit: Contour = e.c.map(([x, z], k) => [x - e.r - 0.02, k === 0 ? z + e.r : k === e.c.length - 1 ? z - e.r : z]);
  out.push(dalle(sym(e.c.map(([x, z], k): [number, number] => [x - e.r + 0.012, k === 0 ? z + e.r * 0.9 : k === e.c.length - 1 ? z - e.r * 0.9 : z])), e.y1 - 0.02, e.y1 + 0.02, "light", 0.012));
  out.push(...plaquer(dessus(e.y1 + 0.02), plat([...toit, [0.01, toit[toit.length - 1][1]], [0.01, toit[0][1]]]), { cote: 0.26, graine: 401 + i, couleurs: ["steel", "light", "metal", "copper"], part: 0.5, extra: miroir }));
  // murs : bandeau de plaques en bas, deux rangées de fenêtres, bandeau en haut
  const mur = (f: Flanc, extra: Extra): Part[] => {
    const p = f.haut;
    return [
      ...plaquer(p, zoneDe(p, 0.008, f.g, f.d, 0, p.h * 0.34), { cote: 0.24, graine: 431 + i * 9 + Math.round(p.l * 50), couleurs: ["light", "steel"], part: 0.85, extra }),
      ...plaquer(p, zoneDe(p, 0.008, f.g, f.d, p.h * 0.8, p.h), { cote: 0.3, graine: 471 + i * 9, couleurs: ["light"], extra }),
      ...fenetres(p, p.h * 0.46, 0.072, 0.036, 0.034, 0.07, "glow", extra),
      ...fenetres(p, p.h * 0.66, 0.072, 0.036, 0.034, 0.08, i % 2 ? "amber" : "glow", extra),
    ];
  };
  const [avant, arriere] = bouts(e.c, bas, e.y1, e.r);
  out.push(...flancs(e.c, bas, e.y1, e.r).flatMap((f) => mur(f, miroir)), ...(i > 1 ? mur(avant, {}) : []), ...mur(arriere, {}));
  return out;
}

/** Façade avant de la pyramide : grand vitrail en pointe entre deux contreforts, sur la hauteur des deux premiers étages. */
function vitrail(): Part[] {
  const z = -1.27, y = SOCLE;
  const carreaux: [number, number, number][] = [[-0.16, 0.3, 0.1], [0, 0.46, 0.1], [0.16, 0.3, 0.1]];
  return [
    { shape: "extrude", profile: [[-0.3, 0], [0.3, 0], [0.3, 0.3], [0, 0.62], [-0.3, 0.3]], depth: 0.1, bevel: 0.02, pos: [0, y, z], color: "light" },
    { shape: "extrude", profile: [[-0.25, 0.03], [0.25, 0.03], [0.25, 0.28], [0, 0.55], [-0.25, 0.28]], depth: 0.11, pos: [0, y, z + 0.006], color: "vitre" },
    ...carreaux.map(([x, h]): Part => boite(x, y + h / 2 + 0.03, z + 0.066, 0.012, h, 0.012, "copper", fin)),
    boite(0, y + 0.16, z + 0.066, 0.48, 0.012, 0.012, "copper", fin),
    boite(0, y + 0.29, z + 0.066, 0.46, 0.012, 0.012, "copper", fin),
    ...[-0.2, -0.08, 0.08, 0.2].map((x): Part => boite(x, y + 0.1, z + 0.064, 0.07, 0.05, 0.008, "glow", fin)),
    ...[-0.08, 0.08].map((x): Part => boite(x, y + 0.23, z + 0.064, 0.07, 0.05, 0.008, "glow", fin)),
    // contreforts et perron
    { shape: "extrude", profile: [[0, 0], [0.34, 0], [0.12, 0.34], [0, 0.42]], depth: 0.08, pos: [0.36, y, z - 0.08], rot: [0, -90, 0], color: "steel", ...miroir },
    ...[0, 1, 2].map((k): Part => boite(0, y + 0.012 + k * 0.024, z + 0.3 - k * 0.07, 0.5 - k * 0.04, 0.024, 0.3, "steel", fin)),
  ];
}

/** Passerelle de commandement : bloc en surplomb, verrière sur tout l'avant, ailerons d'observation. */
function passerelle(): Part[] {
  const c: Contour = [[0.34, -2.5], [0.6, -2.38], [0.68, -2.16], [0.62, -1.9], [0.36, -1.66]];
  const y0 = 2.86, y1 = 3.18;
  const out: Part[] = [
    dalle(sym(c), y0, y0 + 0.08, "light", 0.025),
    dalle(sym(c.map(([x, z]): [number, number] => [x - 0.03, z - 0.02])), y0 + 0.08, y1 - 0.08, "vitre", 0),
    dalle(sym(c.map(([x, z]): [number, number] => [x + 0.02, z + 0.01])), y1 - 0.08, y1, "light", 0.03),
    dalle(sym(c.map(([x, z]): [number, number] => [x * 0.72, z * 0.9 - 0.21])), y1, y1 + 0.05, "faction", 0.015),
    // console en dessous, qui la porte
    { shape: "extrude", profile: [[-2.4, y0], [-1.72, y0], [-1.86, 2.66], [-2.1, 2.5], [-2.4, 2.5]], depth: 0.62, bevel: 0.03, rot: [0, -90, 0], color: "steel" },
  ];
  // montants et bandeau lumineux de la verrière
  for (const f of flancs(c.map(([x, z]): [number, number] => [x - 0.02, z - 0.01]), y0 + 0.08, y1 - 0.08, 0.0001)) {
    const p: Pan = { ...f.haut, o: [f.haut.o[0], y0 + 0.08, f.haut.o[2]], h: y1 - y0 - 0.16 };
    out.push(rangee(p, 0.02, p.l - 0.02, Math.max(2, Math.round(p.l / 0.1)), p.h / 2, 0.014, p.h, 0.02, "light", miroir));
    out.push(poser(p, p.l / 2, 0.025, p.l * 0.96, 0.016, 0.018, "glow", { ...miroir, ...fin }));
  }
  const p = pan([-0.36, -1.66], [0.36, -1.66], y0 + 0.08, y1 - 0.08);
  out.push(rangee(p, 0.04, 0.68, 7, 0.08, 0.014, 0.16, 0.02, "light"), poser(p, 0.36, 0.025, 0.68, 0.016, 0.018, "glow", fin));
  return [
    ...out,
    // toit : dômes de capteurs, antennes, grilles
    { shape: "lathe", sides: 16, pos: [0.4, y1, -2.16], color: "light", profile: [[0.09, 0], [0.085, 0.03], [0.055, 0.065], [0, 0.08]], ...miroir },
    anneau(0.4, y1 + 0.012, -2.16, 0.09, 0.01, "copper", { ...miroir, ...fin }),
    ...antenne([0.56, y1, -2.28], 0.42, "amber", miroir),
    ...antenne([0.5, y1, -2.4], 0.3, "glow", miroir),
    ...aeration([0.18, y1 + 0.052, -1.9], [0.2, 0.12, 0.02], 4, [-90, 0, 0], "steel", { ...miroir, ...fin }),
    // liserés à la proue de la passerelle
    boite(0, y0 + 0.03, -1.655, 0.5, 0.03, 0.02, "faction"),
  ];
}

/** Bande verticale posée sur la face `k` (sur `n`) d'un prisme de rayon `r`. */
function bande(x: number, y: number, z: number, r: number, n: number, k: number, l: number, h: number, e: number, color: ColorName, extra: Extra = {}): Part {
  const a = ((k + 0.5) / n) * Math.PI * 2;
  const ap = r * Math.cos(Math.PI / n) + e / 2 - 0.002;
  return { shape: "box", size: [q(l), q(h), q(e)], pos: [q(x + Math.sin(a) * ap), q(y + h / 2), q(z + Math.cos(a) * ap)], rot: [0, q((a * 180) / Math.PI), 0], color, ...extra };
}

/**
 * Tour en (x, z), posée à la hauteur `y` : `n` pans, trois fûts de plus en plus fins, bandes vitrées sur les pans, planchers
 * lumineux, corniches, mât et feu.
 */
export function tour(x: number, z: number, y: number, r: number, h: number, n = 6, extra: Extra = {}): Part[] {
  const out: Part[] = [];
  const fut3: [number, number, number][] = [[1, 0.92, 0.46], [0.74, 0.66, 0.3], [0.48, 0.4, 0.16]];
  let yy = y;
  out.push(fut(x, y - 0.01, z, r * 1.18, r * 1.1, 0.045, n, "steel", extra));
  fut3.forEach(([a, b, k], i) => {
    const hh = h * k;
    out.push(fut(x, yy, z, r * a, r * b, hh, n, i === 1 ? "steel" : "light", extra));
    // bandes vitrées sur un pan sur deux, lignes d'étages
    const face = 2 * r * a * Math.sin(Math.PI / n);
    for (let f = 0; f < n; f++) {
      out.push(bande(x, yy + hh * 0.1, z, r * (a + b) / 2, n, f, face * 0.42, hh * 0.78, 0.014, i === 1 ? "copper" : "vitre", { ...fin, ...extra }));
      const et = Math.max(1, Math.round((hh * 0.7) / 0.075));
      if (i < 2) out.push(bande(x, yy + hh * 0.16, z, r * (a + b) / 2 + 0.008, n, f, face * 0.36, 0.02, 0.014, f % 3 === 1 ? "amber" : "glow", { ...fin, repeat: { count: et, step: [0, q((hh * 0.7) / et), 0] }, ...extra }));
    }
    yy += hh;
    out.push(fut(x, yy - 0.012, z, r * b * 1.16, r * b * 1.2, 0.026, n, i === 0 ? "light" : "copper", extra));
    if (i < 2) out.push(fut(x, yy + 0.014, z, r * b * 0.98, r * b * 0.98, 0.012, n, "glow", extra));
    yy += 0.02;
  });
  out.push({ shape: "cone", sides: n, radius: q(r * 0.4), height: q(h * 0.2), pos: [q(x), q(yy + h * 0.1), q(z)], color: "steel", ...extra });
  out.push(fut(x, yy + h * 0.16, z, 0.007, 0.004, h * 0.26, 4, "steel", { ...fin, ...extra }));
  out.push({ shape: "sphere", radius: 0.016, pos: [q(x), q(yy + h * 0.43), q(z)], color: "amber", ...fin, ...extra });
  return out;
}

/** La flèche : pied à quatre contreforts courbes, trois fûts, deux couronnes de capteurs, pointe. */
function fleche(): Part[] {
  const z = FLECHE_Z, y = 3.26;
  const out: Part[] = [
    fut(0, y, z, 0.27, 0.25, 0.06, 8, "light", { bevel: 0.015 }),
    fut(0, y + 0.06, z, 0.2, 0.15, 0.5, 8, "light"),
    fut(0, y + 0.56, z, 0.13, 0.105, 0.34, 8, "steel"),
    fut(0, y + 0.9, z, 0.085, 0.06, 0.24, 8, "light"),
    { shape: "cone", sides: 8, radius: 0.055, height: 0.3, pos: [0, y + 1.29, z], color: "steel" },
    // couronnes : plateau, garde-corps lumineux, consoles
    ...[[0.56, 0.2], [0.9, 0.14]].flatMap(([d, r]): Part[] => [
      { shape: "lathe", sides: 24, pos: [0, y + d, z], color: "light", profile: [[0, -0.05], [r * 0.55, -0.05], [r, 0], [r, 0.022], [0, 0.022]] },
      anneau(0, y + d + 0.028, z, r * 0.96, 0.008, "glow", { sides: 24, tubeSides: 4 }),
      anneau(0, y + d - 0.004, z, r * 0.99, 0.01, "copper", { sides: 24, tubeSides: 4, ...fin }),
    ]),
    // anneau de communication, porté par trois bras, autour du dernier fût
    anneau(0, y + 1.12, z, 0.17, 0.016, "steel", { sides: 32, tubeSides: 6 }),
    anneau(0, y + 1.135, z, 0.17, 0.007, "glow", { sides: 32, tubeSides: 4 }),
    ...[0, 120, 240].map((a): Part => ({ shape: "tube", radius: 0.008, sides: 4, path: [[0, y + 1.05, z], [q(0.17 * Math.sin((a * Math.PI) / 180)), y + 1.12, q(z + 0.17 * Math.cos((a * Math.PI) / 180))]], color: "steel", ...fin })),
    fut(0, y + 1.4, z, 0.008, 0.005, 0.3, 6, "steel"),
    { shape: "sphere", radius: 0.026, detail: 1, pos: [0, y + 1.7, z], color: "glow" },
  ];
  // contreforts courbes sur les quatre angles
  for (const a of [45, 135, 225, 315]) {
    out.push({ shape: "extrude", profile: [[0.15, 0], [0.42, 0], [0.4, 0.06], [0.28, 0.2], [0.2, 0.42], [0.17, 0.6], [0.13, 0.6], [0.14, 0.3]], depth: 0.045, bevel: 0.01, pos: [0, y, z], rot: [0, a, 0], color: "steel" });
    out.push({ shape: "box", size: [0.2, 0.012, 0.05], pos: [q(0.3 * Math.cos((a * Math.PI) / 180)), y + 0.17, q(z - 0.3 * Math.sin((a * Math.PI) / 180))], rot: [0, a, -52], color: "glow", ...fin });
  }
  // fenêtres des fûts
  for (let f = 0; f < 8; f++) {
    out.push(bande(0, y + 0.1, z, 0.182, 8, f, 0.05, 0.4, 0.012, "vitre", fin));
    out.push(bande(0, y + 0.13, z, 0.186, 8, f, 0.036, 0.018, 0.014, "glow", { ...fin, repeat: { count: 5, step: [0, 0.075, 0] } }));
    out.push(bande(0, y + 0.6, z, 0.12, 8, f, 0.03, 0.26, 0.012, f % 2 ? "vitre" : "copper", fin));
  }
  return out;
}

/** Parabole inclinée sur son pied. */
function parabole(x: number, y: number, z: number, r: number, rot: Vec3, extra: Extra = {}): Part[] {
  return [
    fut(x, y, z, r * 0.22, r * 0.14, r * 0.8, 6, "steel", extra),
    { shape: "lathe", sides: 20, pos: [x, q(y + r * 0.9), z], rot, color: "light", profile: [[0, 0], [r * 0.5, r * 0.07], [r * 0.9, r * 0.24], [r, r * 0.34], [r * 0.94, r * 0.36], [r * 0.5, r * 0.16], [0, r * 0.1]], ...extra },
    { shape: "tube", radius: q(r * 0.03), sides: 4, path: [[0, 0, 0], [0, q(r * 0.55), 0]], pos: [x, q(y + r * 0.9), z], rot, color: "steel", ...fin, ...extra },
  ];
}

export function cite(): Part[] {
  const S = SOCLE;
  return [
    ...ETAGES.flatMap(etage),
    ...vitrail(),
    ...passerelle(),
    ...fleche(),
    // ----- tours : quatre aux angles de la pyramide, deux au deuxième étage, deux à la poupe -----
    ...tour(0.8, -3.9, S, 0.13, 1.05, 6, miroir),
    ...tour(0.82, -2.02, S, 0.12, 0.72, 6, miroir),
    ...tour(0.6, -3.76, 2.5, 0.1, 1.0, 6, miroir),
    ...tour(0.84, -2.95, S, 0.095, 0.62, 8, miroir),
    ...tour(0.55, -4.58, TERRASSE, 0.13, 0.66, 8, miroir),
    // ----- dôme d'observation à l'avant du socle -----
    fut(0, S, -0.45, 0.3, 0.27, 0.06, 16, "light", { bevel: 0.015 }),
    { shape: "lathe", sides: 24, pos: [0, S + 0.06, -0.45], color: "vitre", profile: [[0.24, 0], [0.232, 0.06], [0.19, 0.13], [0.11, 0.18], [0, 0.198]] },
    anneau(0, S + 0.065, -0.45, 0.245, 0.011, "glow", { sides: 32, tubeSides: 4 }),
    ...[0, 30, 60, 90, 120, 150].map((a): Part => ({ shape: "tube", radius: 0.008, sides: 4, path: [[-0.238, 0, 0], [-0.19, 0.133, 0], [-0.11, 0.186, 0], [0, 0.205, 0], [0.11, 0.186, 0], [0.19, 0.133, 0], [0.238, 0, 0]], pos: [0, S + 0.06, -0.45], rot: [0, a, 0], color: "light", ...fin })),
    // ----- galeries de verre sur la terrasse, le long du socle -----
    ...galerie(-3.35, -1.75, TERRASSE + 0.02, 1.09, 0.075, "z"),
    // ----- machines du socle : grilles, conduites, réservoirs, paraboles -----
    ...faisceau([[0.3, S + 0.03, -0.1], [0.3, S + 0.03, -0.75], [0.52, S + 0.03, -1.05], [0.52, S + 0.03, -1.3]], 3, 0.016, 0.05, [1, 0, 0], "copper", miroir),
    ...aeration([0.62, S + 0.012, -1.02], [0.22, 0.16, 0.02], 4, [-90, 0, 0], "steel", { ...miroir, ...fin }),
    { shape: "capsule", radius: 0.055, height: 0.32, pos: [0.4, S + 0.06, -4.2], rot: [90, 0, 0], color: "copper", ...miroir, ...fin },
    ...parabole(0.62, S, -0.72, 0.1, [40, 0, -20], miroir),
    bloc(0.18, S + 0.05, -4.2, 0.16, 0.1, 0.2, "steel", 0.015, { ...miroir, ...fin }),
    cable([[0.82, 3.1, -3.9], [0.7, 2.95, -3.5], [0.33, 3.24, -3.1]], 0.006, "steel", miroir),
  ];
}
