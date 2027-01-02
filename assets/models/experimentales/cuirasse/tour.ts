// Cuirassé stellaire : la tour de commandement. Un col en trapèze, aussi large que le bloc qui le porte ; une passerelle en
// losange, deux fois plus large ; deux dômes à facettes sur ses bouts, et entre eux le radar tournant.
import type { ColorName, Part, Vec3 } from "../../types.ts";
import { bloc, boite, bouts, coque, coupe, dessus, fenetres, fin, flancs, fut, leve, miroir, mur, pan, plaquer, plat, poser, q, rangee, rentrer, semis, sym, tronc, zoneDe, type Contour, type Extra, type Pan } from "./commun.ts";

/** Col : base (y, demi-largeur, z arrière et avant), haut. */
const COL = { y0: 2.9, y1: 3.66, w0: 0.56, w1: 0.44, ar0: -4.76, ar1: -4.7, av0: -3.86, av1: -4.04 };
/** Passerelle vue de dessus (moitié droite, de la poupe vers la proue), bas et haut, retrait de ses pans. */
const PASSERELLE: Contour = [[1.08, -4.84], [1.27, -4.68], [1.27, -4.36], [0.98, -4.06], [0.36, -3.9]];
const BAS_P = 3.6, HAUT_P = 4.14, RETRAIT = 0.17;
/** Dômes : x, hauteur du centre, z, rayon. */
const DOME = [0.8, 4.47, -4.45, 0.265] as const;
/** Radar tournant (composant « Tour de commandement ») : base, z. */
const RADAR = [4.38, -4.4] as const;

/** Face d'un col en tronc de pyramide : de `a` à `b` (au pied), rentrée de `r` en haut. */
function col(): Part[] {
  const { y0, y1, w0, w1, ar0, ar1, av0, av1 } = COL;
  const h = y1 - y0, zm = (ar0 + av0) / 2, zh = (ar1 + av1) / 2;
  const av = pan([-w0, av0], [w0, av0], y0, y1, av0 - av1), ar = pan([w0, ar0], [-w0, ar0], y0, y1, ar1 - ar0), fl = pan([w0, av0], [w0, ar0], y0, y1, w0 - w1);
  // (pans de flanc : la face est un trapèze, rentré de `av0 - av1` à l'avant et de `ar1 - ar0` à l'arrière)
  const pg = av0 - av1, pd = ar1 - ar0, t = w0 - w1;
  return [
    tronc(0, y0, zm, [2 * w0, av0 - ar0], [2 * w1, av1 - ar1], h, zh - zm, "metal"),
    // face avant : puits central vitré entre deux panneaux, montants d'angle
    ...plaquer(av, zoneDe(av, 0.02, t, t).map(([s, v]) => [Math.min(s, av.l / 2 - 0.13), v]), { cote: 0.3, graine: 321, couleurs: ["light"], e: [0.02, 0.035], joint: 0.012 }),
    ...plaquer(av, zoneDe(av, 0.02, t, t).map(([s, v]) => [Math.max(s, av.l / 2 + 0.13), v]), { cote: 0.3, graine: 323, couleurs: ["light"], e: [0.02, 0.035], joint: 0.012 }),
    poser(av, av.l / 2, av.h / 2, 0.2, av.h, 0.05, "steel"),
    ...[-0.045, 0.045].map((d) => rangeeV(av, av.l / 2 + d, 0.08, av.h - 0.08, 12, 0.03, 0.02, 0.056, "glow")),
    ...[-0.045, 0.045].map((d) => poser(av, av.l / 2 + d, av.h / 2, 0.014, av.h * 0.86, 0.054, "glow", { far: true })),
    // flancs : nervures, caissons, hublots
    ...mur({ ...fl, h: fl.h * 0.5 }, 331, { pas: 0.17, e: 0.04, g: pg * 0.5, d: pd * 0.5, extra: miroir }),
    ...mur({ ...fl, o: sommet(fl, 0.5), h: fl.h * 0.5 }, 337, { pas: 0.15, e: 0.035, g: pg, d: pd, extra: miroir }),
    ...mur(ar, 341, { pas: 0.16, e: 0.03, g: t, d: t }),
    // conduites de dos, du pont à la passerelle
    ...[0.1, 0.16, 0.22].map((x): Part => ({ shape: "tube", radius: 0.018, sides: 6, path: [[x, y0, q(ar0 - 0.03)], [x, y1, q(ar1 - 0.03)]], color: x === 0.16 ? "copper" : "steel", ...miroir })),
  ];
}
/** Point du pan à la part `k` de sa hauteur. */
const sommet = (p: Pan, k: number): Vec3 => [p.o[0] + p.v[0] * p.h * k, p.o[1] + p.v[1] * p.h * k, p.o[2] + p.v[2] * p.h * k];
/** Colonne de `n` fenêtres, de `t0` à `t1`. */
function rangeeV(p: Pan, s: number, t0: number, t1: number, n: number, l: number, h: number, e: number, color: ColorName, extra: Extra = {}): Part {
  const pas = (t1 - t0) / (n - 1);
  return poser(p, s, t0, l, h, e, color, { fine: true, repeat: { count: n, step: [q(p.v[0] * pas), q(p.v[1] * pas), q(p.v[2] * pas)] }, ...extra });
}

function passerelle(): Part[] {
  const murs = flancs(PASSERELLE, BAS_P, HAUT_P, RETRAIT), [front, dos] = bouts(PASSERELLE, BAS_P, HAUT_P, RETRAIT);
  const toit = coupe(rentrer(sym(PASSERELLE), RETRAIT + 0.03), 1, 0, 0.004);
  const faces = [...murs.map((f) => ({ f, x: miroir as Extra })), { f: front, x: {} as Extra }, { f: dos, x: {} as Extra }];
  const out: Part[] = [coque(sym(PASSERELLE), BAS_P, HAUT_P, RETRAIT, "metal")];
  faces.forEach(({ f, x }, i) => {
    out.push(
      ...plaquer(f.haut, zoneDe(f.haut, 0.01, f.g, f.d), { cote: 0.34, graine: 351 + i, couleurs: ["light"], e: [0.012, 0.024], joint: 0.01, extra: x }),
      ...plaquer(f.bas, zoneDe(f.bas, 0.01, f.g, f.d, 0, f.bas.h, true), { cote: 0.3, graine: 361 + i, couleurs: ["light", "steel"], part: 0.8, e: [0.012, 0.026], joint: 0.01, extra: x }),
      poser(f.ceinture, f.ceinture.l / 2, f.ceinture.h / 2, f.ceinture.l, f.ceinture.h * 0.9, 0.006, "dark", x),
      ...fenetres(f.ceinture, f.ceinture.h / 2, 0.048, 0.026, 0.022, 0.03, "glow", x),
    );
  });
  const h = HAUT_P + 0.014;
  out.push(
    // toit : panneaux à la couleur du joueur, liseré clair, installations
    ...plaquer(dessus(HAUT_P), plat(toit), { cote: 0.46, graine: 371, couleurs: ["faction"], e: [0.012, 0.018], joint: 0.012, extra: miroir }),
    ...semis(dessus(h), plat([[0.17, -4.66], [0.52, -4.66], [0.52, -4.2], [0.17, -4.12]]), { n: 9, graine: 373, taille: 0.8, extra: miroir }),
    // pont de commandement : avancée vitrée au milieu du front
    coque(sym([[0.27, -4.2], [0.31, -3.95], [0.2, -3.84]]), 3.84, 4.16, 0.05, "light"),
    ...bouts([[0.27, -4.2], [0.31, -3.95], [0.2, -3.84]], 3.84, 4.16, 0.05).slice(0, 1).flatMap((f) => [
      poser(f.ceinture, f.ceinture.l / 2, 0.05, f.ceinture.l * 0.94, 0.05, 0.01, "glass"),
      rangee(leve(f.ceinture, 0.008), 0.04, f.ceinture.l - 0.04, 7, 0.05, 0.03, 0.028, 0.008, "amber"),
      poser(f.haut, f.haut.l / 2, f.haut.h * 0.45, f.haut.l * 0.8, 0.04, 0.02, "steel", fin),
    ]),
    // console sous la passerelle, feux de bout
    tronc(0, 3.52, -4.42, [0.94, 0.62], [1.3, 0.7], 0.14, 0, "steel"),
    bloc(1.262, 3.87, -4.52, 0.05, 0.13, 0.2, "steel", 0.014, miroir),
    boite(1.292, 3.87, -4.52, 0.012, 0.05, 0.1, "amber", miroir),
  );
  return out;
}

function domes(): Part[] {
  const [x, y, z, r] = DOME;
  const base = HAUT_P;
  return [
    // embase octogonale, jambes, sphère géodésique, ceinture et calotte
    fut(x, base, z, 0.2, 0.17, 0.05, 8, "steel", miroir),
    fut(x, base + 0.05, z, 0.11, 0.13, 0.1, 8, "dark", miroir),
    ...[45, 135, 225, 315].map((a): Part => {
      const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
      return { shape: "tube", radius: 0.013, sides: 4, path: [[q(x + 0.17 * s), q(base + 0.04), q(z + 0.17 * c)], [q(x + 0.2 * s), q(y - 0.14), q(z + 0.2 * c)]], color: "light", ...miroir, ...fin };
    }),
    { shape: "sphere", radius: r, detail: 2, smooth: false, pos: [x, y, z], color: "light", ...miroir },
    fut(x, y - 0.01, z, r * 1.02, r * 1.02, 0.02, 20, "steel", { ...miroir, ...fin }),
    fut(x, y + r * 0.95, z, 0.05, 0.03, 0.05, 6, "steel", { ...miroir, ...fin }),
    boite(x, y + r * 0.95 + 0.06, z, 0.018, 0.018, 0.018, "amber", { ...miroir, ...fin }),
  ];
}

/** Radar tournant entre les dômes : mât, cadre en treillis, lames, émetteurs. */
function radar(): Part[] {
  const [y, z] = RADAR;
  const p = (part: Part): Part => ({ ...part, parent: "radar" });
  return [
    fut(0, HAUT_P, z, 0.14, 0.1, 0.16, 8, "steel"),
    { shape: "cylinder", sides: 8, radius: 0.05, height: 0.18, pos: [0, y, z], color: "dark", pivot: "radar" },
    p(bloc(0, y + 0.11, z, 0.16, 0.07, 0.12, "steel", 0.015)),
    p({ shape: "extrude", profile: [[-0.34, -0.05], [-0.28, -0.1], [0.28, -0.1], [0.34, -0.05], [0.34, 0.05], [0.28, 0.1], [-0.28, 0.1], [-0.34, 0.05]], depth: 0.03, bevel: 0.008, pos: [0, q(y + 0.24), z], rot: [-12, 0, 0], color: "light" }),
    p({ shape: "grille", size: [0.6, 0.17, 0.03], count: 5, bevel: 0.014, pos: [0, q(y + 0.245), q(z + 0.024)], rot: [-12, 0, 0], color: "steel" }),
    p({ shape: "box", size: [0.46, 0.022, 0.014], pos: [0, q(y + 0.25), q(z + 0.046)], rot: [-12, 0, 0], color: "glow" }),
    p({ shape: "truss", sides: 3, size: [0.07, 0.06, 0.56], count: 6, radius: 0.006, pos: [0, q(y + 0.23), q(z - 0.05)], rot: [0, 90, 0], color: "steel", ...fin }),
    ...[0.3, -0.3].map((x) => p(boite(x, y + 0.24, z - 0.03, 0.03, 0.14, 0.05, "dark", fin))),
  ];
}

/** Antennes, derrière le radar. */
const antennes = (): Part[] => [
  ...[[0.3, 0.44], [0.42, 0.3]].flatMap(([x, h]): Part[] => [
    { shape: "tube", radius: 0.009, sides: 4, path: [[x, HAUT_P, -4.7], [x, q(HAUT_P + h), -4.7]], color: "steel", ...miroir, ...fin },
    boite(x, HAUT_P + h, -4.7, 0.022, 0.022, 0.022, "amber", { ...miroir, ...fin }),
    boite(x, HAUT_P + h * 0.7, -4.7, 0.1, 0.008, 0.008, "steel", { ...miroir, ...fin }),
  ]),
];

export const tour = (): Part[] => [...col(), ...passerelle(), ...domes(), ...radar(), ...antennes()];
