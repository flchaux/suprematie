// Cuirassé stellaire : la tranchée qui fait le tour de la coque entre ses deux arêtes. Une paroi sombre en retrait,
// couverte de machines, de conduites et de hublots ; une encoche d'amarrage au milieu de chaque bord ; l'éperon de la proue.
import type { ColorName, Part, Vec3 } from "../../types.ts";
import { BAS, BORD, boite, bord, dalle, ENCOCHE, enZ, ETAMBOT, fin, larg, leve, LIVET, long, miroir, pan, poser, PROUE, q, rangee, suite, sym, type Contour, type Extra } from "./commun.ts";

/** Dessous du rebord haut, dessus du rebord bas ; retrait de la paroi. */
const HAUT = 1.1, SEUIL = 0.9;
const RETRAIT = 0.17;
/** Le rebord bas déborde un peu l'autre : vue de dessus, la tranchée reste visible. */
const DEBORD = 0.045;

/** Rebord : dalle au contour de la coque, encoches comprises. */
function rebord(d: number, y0: number, y1: number, color: ColorName, encoche: boolean, pointe: number): Part {
  const [e0, e1, ed] = ENCOCHE;
  const c: Contour = [[larg(ETAMBOT) - d, ETAMBOT], ...(encoche ? [bord(e1, d), bord(e1, ed), bord(e0, ed), bord(e0, d)] : []), [0.02, pointe]];
  return dalle(sym(c), y0, y1, color, 0.012);
}

/** Machines de la paroi, de la longueur `s0` à `s1` du bord droit : caissons sur un ou deux rangs, grilles, réservoirs, hublots. */
function machines(s0: number, s1: number, graine: number): Part[] {
  const r = suite(graine);
  const p = pan(bord(s0, RETRAIT), bord(s1, RETRAIT), SEUIL, HAUT);
  const H = HAUT - SEUIL, out: Part[] = [], x: Extra = miroir, xf: Extra = { ...miroir, ...fin };
  let s = 0.02;
  while (s < p.l - 0.06) {
    const w = Math.min(p.l - s, 0.07 + 0.2 * r() * r()), c = s + w / 2, l = w - 0.014, v = r(), k = r();
    const ton: ColorName = k < 0.38 ? "steel" : k < 0.72 ? "light" : "metal";
    if (v < 0.4) {
      const h = H * (0.45 + 0.5 * r());
      out.push(poser(p, c, h / 2, l, h, 0.03 + 0.1 * r(), ton, l > 0.16 ? x : xf));
    } else if (v < 0.58) {
      const e = 0.04 + 0.08 * r();
      out.push(poser(p, c, H * 0.24, l, H * 0.42, e, ton, xf), poser(p, c, H * 0.74, l * 0.8, H * 0.36, e * 0.55, k < 0.5 ? "metal" : "steel", xf));
    } else if (v < 0.78) {
      const n = Math.max(1, Math.floor(l / 0.045));
      for (const t of [0.3, 0.68]) out.push(rangee(p, c - ((n - 1) * 0.045) / 2, c + ((n - 1) * 0.045) / 2, n, H * t, 0.024, 0.018, 0.01, k < 0.75 ? "glow" : "amber", x));
    } else if (v < 0.9) {
      const n = Math.max(2, Math.round(l / 0.04));
      out.push(rangee(p, s + 0.018, s + w - 0.018, n, H / 2, 0.016, H * 0.9, 0.05, "steel", x));
    } else {
      const [cx, cz] = bord(s0 + c, RETRAIT - 0.045);
      out.push({ shape: "capsule", radius: 0.036, height: q(Math.max(0.09, l)), sides: 6, pos: [q(cx), SEUIL + 0.05, q(cz)], rot: [90, 0, -BORD], color: k < 0.5 ? "copper" : "light", ...xf });
    }
    s += w;
  }
  // de loin, un trait de hublots
  out.push(poser(p, p.l / 2, H * 0.5, p.l - 0.2, 0.008, 0.012, "glow", { ...x, far: true }));
  return out;
}

export function tranchee(): Part[] {
  const [e0, e1, ed] = ENCOCHE;
  const fond = enZ(ETAMBOT, RETRAIT);
  // conduites qui courent sur le rebord bas, d'un bout à l'autre du bord
  const conduite = (d: number, y: number, rad: number, a: number, b: number, color: ColorName, extra: Extra = {}): Part => {
    const pt = (s: number): Vec3 => { const [x, z] = bord(s, d); return [q(x), y, q(z)]; };
    return { shape: "tube", radius: rad, sides: 5, path: [pt(a), pt(b)], color, ...miroir, ...extra };
  };
  const encoche = pan(bord(e0, ed + 0.05), bord(e1, ed + 0.05), BAS + 0.12, LIVET);
  return [
    rebord(0, HAUT, LIVET, "light", true, PROUE),
    rebord(RETRAIT, BAS, HAUT + 0.02, "dark", false, PROUE - 0.7),
    rebord(-DEBORD, BAS, SEUIL, "light", false, PROUE - 0.02),
    // filet sombre et feux sur la tranche du rebord haut
    ...[[0.5, e0 - 0.08], [e1 + 0.08, enZ(ETAMBOT) - 0.1]].map(([a, b]) => long((a + b) / 2, -0.001, (HAUT + LIVET) / 2, 0.008, 0.018, b - a, "dark", miroir)),
    ...[[0.9, 5.9], [7.3, 10.3]].map(([a, b]): Part => ({ ...long(a, -0.003, (HAUT + LIVET) / 2, 0.012, 0.02, 0.05, "glow", { ...miroir, ...fin }), repeat: { count: Math.round((b - a) / 0.34), step: [q(0.2559 * 0.34), 0, q(-0.9667 * 0.34)] } })),
    // paroi : machines de part et d'autre de l'encoche, conduites sur le seuil
    ...machines(0.85, e0 - 0.02, 61),
    ...machines(e1 + 0.02, fond, 67),
    conduite(0.06, SEUIL + 0.018, 0.014, 1.2, e0 - 0.05, "steel"),
    conduite(0.06, SEUIL + 0.018, 0.014, e1 + 0.05, 10.55, "steel"),
    ...[[1.9, 2.7], [4.1, 4.9], [8.0, 8.6], [9.6, 10.2]].map(([a, b]) => conduite(0.025, SEUIL + 0.014, 0.011, a, b, "copper", fin)),
    // colliers de la conduite, boîtiers du seuil
    { ...long(1.5, 0.055, SEUIL + 0.016, 0.06, 0.036, 0.03, "metal", { ...miroir, ...fin }), repeat: { count: 11, step: [q(0.2559 * 0.46), 0, q(-0.9667 * 0.46)] } },
    { ...long(7.3, 0.055, SEUIL + 0.016, 0.06, 0.036, 0.03, "metal", { ...miroir, ...fin }), repeat: { count: 7, step: [q(0.2559 * 0.46), 0, q(-0.9667 * 0.46)] } },
    // encoche d'amarrage : fond éclairé, grue, feux d'approche
    poser(encoche, encoche.l / 2, encoche.h / 2, encoche.l, encoche.h, 0.03, "dark", miroir),
    poser(encoche, encoche.l / 2, encoche.h * 0.62, encoche.l * 0.7, 0.05, 0.04, "glow", miroir),
    poser(encoche, encoche.l / 2, encoche.h * 0.3, encoche.l * 0.36, encoche.h * 0.42, 0.045, "steel", miroir),
    ...[0.07, 0.93].map((k) => poser(encoche, encoche.l * k, encoche.h * 0.5, 0.05, encoche.h * 0.9, 0.15, "steel", miroir)),
    ...[0.07, 0.93].map((k) => poser(leve(encoche, 0.15), encoche.l * k, encoche.h * 0.4, 0.03, encoche.h * 0.5, 0.006, "hazard", { ...miroir, ...fin })),
    ...[e0 + 0.05, e1 - 0.05].map((s) => long(s, 0.03, LIVET + 0.004, 0.024, 0.014, 0.024, "amber", { ...miroir, ...fin })),
    // éperon : la proue est pleine entre les deux rebords, un peu en retrait ; joints, sabords des capteurs, feux
    dalle([[larg(4.42) - 0.016, 4.42], [0.012, PROUE - 0.06], [-0.012, PROUE - 0.06], [-larg(4.42) + 0.016, 4.42]], SEUIL - 0.01, HAUT + 0.01, "metal", 0.008),
    ...[0.24, 0.42, 0.6, 0.78].map((s, i) => long(s, 0.012, (SEUIL + HAUT) / 2, 0.018, 0.15, 0.15, i % 2 ? "steel" : "light", { ...miroir, ...(i % 2 ? fin : {}) })),
    ...[0.42, 0.78].map((s) => long(s, 0.001, (SEUIL + HAUT) / 2 + 0.01, 0.01, 0.04, 0.09, "dark", { ...miroir, ...fin })),
    ...[0.24, 0.6].map((s) => long(s, 0.002, (SEUIL + HAUT) / 2 + 0.03, 0.01, 0.016, 0.1, "glow", { ...miroir, ...fin })),
    boite(0, LIVET + 0.004, 5.1, 0.02, 0.016, 0.04, "amber", fin),
  ];
}
