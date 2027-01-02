// Cuirassé stellaire : cotes de la coque et outils partagés par ses parties (coque.ts, tranchee.ts, superstructure.ts,
// tour.ts, ventre.ts, poupe.ts, armes.ts). Repère : +x à droite, +y en haut, +z vers l'avant ; 11,07 unités de long,
// soit 17,5 cases en jeu (1,58 case par unité).
//
// La coque est un coin : deux grands pans montent du bord vers l'arête dorsale, deux autres descendent vers la quille, une
// tranchée les sépare. Une place sur la coque se donne par (s, d) : longueur le long du bord droit depuis la pointe,
// distance à ce bord.
import type { ColorName, Part } from "../../types.ts";
import { angles, aplomb, boite, bouts, coque, coupe, dans, dessus, fin, flancs, fut, leve, miroir, pan, pied, plaquer, plat, poser, q, rangee, rentrer, suite, sur, sym, type Contour, type Extra, type Pan, type Placage, type XZ } from "../../pans.ts";

export * from "../../pans.ts";

// ---- cotes ----
/** Pointe, paroi de poupe, et bout des pans de coque qui la débordent. */
export const PROUE = 5.2;
export const POUPE = -5.0;
export const ETAMBOT = -5.14;
/** Demi-largeur gagnée par unité de longueur : 2,7 à la poupe. */
export const PENTE = 2.7 / (PROUE - POUPE);
const ANGLE = Math.atan(PENTE);
const COS = Math.cos(ANGLE), SIN = Math.sin(ANGLE);
/** Lacet (degrés) d'une pièce posée le long du bord droit. */
export const BORD = q((-ANGLE * 180) / Math.PI);
/** Demi-largeur, en z, d'un contour parallèle aux bords de la coque et dont la pointe serait en `pointe`. */
export const larg = (z: number, pointe = PROUE): number => PENTE * (pointe - z);

/** Arête de la coque haute, arête de la coque basse : la tranchée est entre les deux. */
export const LIVET = 1.22;
export const BAS = 0.78;
/** Montée du dessus et descente du dessous, par unité de largeur depuis le bord. */
const TOIT = 0.3;
const FOND = 0.2;
/** Hauteur de la coque haute, de la coque basse, à l'aplomb de (x, z). */
export const sol = (x: number, z: number): number => LIVET + TOIT * (larg(z) - Math.abs(x));
export const quille = (x: number, z: number): number => BAS - FOND * (larg(z) - Math.abs(x));
/** Pan droit du dessus (s depuis la pointe) et du dessous (s depuis la poupe). */
export const DESSUS: Pan = pan([0, PROUE], [2.7, POUPE], LIVET, LIVET + TOIT / COS, 1);
export const DESSOUS: Pan = pan([2.7, POUPE], [0, PROUE], BAS, BAS - FOND / COS, -1);

/** Point (x, z) de la coque, à la longueur `s` du bord droit depuis la pointe, à la distance `d` de ce bord. */
export const bord = (s: number, d: number): XZ => [SIN * s - COS * d, PROUE - COS * s - SIN * d];
/** Longueur `s` du point de la ligne parallèle au bord, à la distance `d`, qui est en `z`. */
export const enZ = (z: number, d = 0): number => (PROUE - z - SIN * d) / COS;
/** Bande de coque (x, z) entre les distances `d0` et `d1` du bord, et entre `z0` et `z1` ; coupée à l'arête dorsale et à l'étambot. */
export const bande = (d0: number, d1: number, z0 = ETAMBOT, z1 = PROUE): Contour => {
  const c: Contour = [bord(-2, d0), bord(14, d0), bord(14, d1), bord(-2, d1)];
  return coupe(coupe(coupe(c, 1, 0, 0), 0, 1, Math.max(z0, ETAMBOT)), 0, -1, -z1);
};
/** Contour (x, z) porté sur un pan de la coque. */
export const surPan = (p: Pan, c: Contour): Contour => c.map((v) => aplomb(p, v));

/** Encoche du bord, entre la deuxième et la troisième tourelle antiaérienne : de `s0` à `s1`, profondeur. */
export const ENCOCHE: [number, number, number] = [6.45, 7.0, 0.17];

// ---- murs ----
/** Habillage d'un mur : `pas` largeur moyenne d'un module, `e` saillie, `g` et `d` retrait du haut du mur à ses deux bouts. */
export interface Mur { pas?: number; e?: number; g?: number; d?: number; extra?: Extra; lumieres?: ColorName }

/**
 * Mur technique, du pied au sommet du pan : plinthe et corniche, et entre elles des modules de largeurs inégales (caissons,
 * rangs de hublots, nervures, niches à tuyaux). De loin restent la plinthe, la corniche et un trait de lumière.
 */
export function mur(p: Pan, graine: number, o: Mur = {}): Part[] {
  const r = suite(graine), h = p.h, e = o.e ?? 0.04, x = o.extra ?? {}, xf: Extra = { ...fin, ...x }, lum = o.lumieres ?? "glow";
  const pas = o.pas ?? 0.2, g = Math.max(0, o.g ?? 0), d = Math.max(0, o.d ?? 0);
  if (p.l < 0.08) return [];
  const out: Part[] = [
    poser(p, p.l / 2, h * 0.07, p.l, h * 0.14, e * 0.9, "steel", x),
    poser(p, (g + p.l - d) / 2, h * 0.92, p.l - g - d, h * 0.13, e * 1.1, "light", x),
  ];
  const t0 = h * 0.17, t1 = h * 0.83, H = t1 - t0, m = (t0 + t1) / 2;
  /** Rang de hublots centré en `c`, sur `l`, à la hauteur `t`, sur une face avancée de `z`. */
  const hublots = (c: number, l: number, t: number, z: number, color: ColorName): Part[] => {
    const n = Math.floor((l - 0.02) / 0.046);
    return n < 1 ? [] : [rangee(leve(p, z), c - ((n - 1) * 0.046) / 2, c + ((n - 1) * 0.046) / 2, n, t, 0.018, 0.012, 0.006, color, x)];
  };
  let s = 0.02 + g * 0.5;
  const fond = p.l - 0.02 - d * 0.5;
  while (s < fond - 0.04) {
    let w = pas * (0.55 + 1.1 * r());
    if (fond - s - w < pas * 0.4) w = fond - s;
    const c = s + w / 2, l = w - 0.016, v = r(), k = r();
    if (v < 0.6) {
      // caisson, parfois coiffé d'un second ; fente ou hublots sur sa face
      const ep = e * (0.4 + 0.8 * k), hh = H * (0.5 + 0.5 * r());
      out.push(poser(p, c, t0 + hh / 2, l, hh, ep, k < 0.62 ? "light" : "steel", xf));
      if (hh < H * 0.78) out.push(poser(p, c - l * 0.1, t0 + hh + (H - hh) * 0.42, l * 0.72, (H - hh) * 0.7, ep * 0.5, k < 0.5 ? "steel" : "light", xf));
      if (k < 0.25) out.push(poser(leve(p, ep), c, t0 + hh * 0.6, l * 0.55, 0.018, 0.005, "dark", xf));
      else if (k < 0.72) out.push(...hublots(c, l, t0 + hh * 0.64, ep, k < 0.62 ? lum : "amber"));
    } else if (v < 0.69) {
      // rangs de hublots sur un panneau sombre
      out.push(poser(p, c, m, l, H * 0.94, 0.008, "dark", xf));
      for (const t of H > 0.15 ? [0.2, 0.5, 0.8] : [0.28, 0.72]) out.push(...hublots(c, l, t0 + H * t, 0.006, k < 0.75 ? lum : "amber"));
    } else if (v < 0.9) {
      // nervures
      const n = Math.max(2, Math.round(l / 0.052));
      out.push(rangee(p, s + 0.02, s + w - 0.02, n, m, 0.018, H, e * 0.9, k < 0.6 ? "light" : "steel", x));
    } else {
      // niche à tuyaux
      out.push(poser(p, c, m, l, H, 0.008, "dark", xf));
      out.push(rangee(leve(p, 0.008), c - l * 0.28, c + l * 0.28, 3, m, 0.014, H, 0.02, k < 0.3 ? "copper" : "steel", x));
    }
    s += w;
  }
  out.push(poser(p, p.l / 2, m, Math.max(0.05, p.l - g - d - 0.1), 0.008, 0.01, lum, { ...x, far: true }));
  return out;
}

// ---- terrasses ----
/** Réglages d'une terrasse : retrait du haut des murs, plaques du dessus, murs, graine ; `avant` : false si le front est caché. */
export interface Terrasse { talus: number; graine: number; plaques: Omit<Placage, "graine">; mur?: Mur; avant?: boolean; arriere?: boolean }

/** Terrasse de la superstructure : socle à murs inclinés, murs techniques, plaques du dessus. `c` : moitié droite du contour au pied des murs, de la poupe vers la proue. */
export function terrasse(c: Contour, y0: number, y1: number, o: Terrasse): Part[] {
  const bas = pied(y0, y1);
  const out: Part[] = [coque(sym(c), bas, y1, o.talus, "metal")];
  flancs(c, bas, y1, o.talus).forEach((f, i) => out.push(...mur(f.haut, o.graine + i * 31, { ...o.mur, g: f.g, d: f.d, extra: miroir })));
  const [front, dos] = bouts(c, bas, y1, o.talus);
  if (o.avant ?? true) out.push(...mur(front.haut, o.graine + 7, { ...o.mur, g: front.g, d: front.d }));
  if (o.arriere ?? true) out.push(...mur(dos.haut, o.graine + 9, { ...o.mur, g: dos.g, d: dos.d }));
  // dessus : moitié droite du contour rentré, plaquée et recopiée en miroir
  const haut = coupe(rentrer(sym(c), o.talus + 0.012), 1, 0, 0.004);
  out.push(...plaquer(dessus(y1), plat(haut), { ...o.plaques, graine: o.graine + 3, extra: miroir }));
  return out;
}

// ---- quartiers et semis ----
/** Blocs techniques d'un pont : nombre, graine, côté et hauteur (au moins, au plus), zones à laisser libres (x0, z0, x1, z1). */
export interface Quartier { n: number; graine: number; cote: [number, number]; haut: [number, number]; trous?: [number, number, number, number][]; extra?: Extra }

/**
 * Quartier technique : blocs de tailles et de hauteurs inégales, serrés sur un pont plat de hauteur `y`, dans la zone
 * `zone` (x, z). Certains portent un second étage, une grille, un dôme ou un mât ; hublots sur la face avant et le flanc.
 */
export function quartier(y: number, zone: Contour, o: Quartier): Part[] {
  const r = suite(o.graine), x = o.extra ?? {}, xf: Extra = { ...fin, ...x };
  const xs = zone.map((v) => v[0]), zs = zone.map((v) => v[1]);
  const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, l = Math.max(...zs) - z0;
  const pris: [number, number, number, number][] = [...(o.trous ?? [])];
  const out: Part[] = [];
  let n = 0;
  for (let essai = 0; essai < o.n * 40 && n < o.n; essai++) {
    const cx = x0 + w * r(), cz = z0 + l * r();
    const t = 1 - n / o.n; // les grands d'abord
    const a = o.cote[0] + (o.cote[1] - o.cote[0]) * (0.25 + 0.75 * r()) * (0.35 + 0.65 * t);
    const b = a * (0.6 + 0.9 * r()), h = o.haut[0] + (o.haut[1] - o.haut[0]) * r() * (0.4 + 0.6 * t);
    const v = r(), k = r();
    const [ax, bx, az, bz] = [cx - a / 2, cx + a / 2, cz - b / 2, cz + b / 2];
    if (![[ax, az], [bx, az], [bx, bz], [ax, bz]].every(([i, j]) => dans(zone, i, j))) continue;
    if (pris.some(([i, j, e, f]) => ax < e + 0.012 && bx > i - 0.012 && az < f + 0.012 && bz > j - 0.012)) continue;
    pris.push([ax, az, bx, bz]);
    n++;
    const gros = a * b > 0.02;
    out.push(boite(cx, y + h / 2, cz, a, h, b, v < 0.62 ? "light" : v < 0.87 ? "steel" : "metal", gros ? x : xf));
    // hublots : face avant, flanc droit des plus gros
    const av = pan([ax, bz], [bx, bz], y, y + h), fl = pan([bx, bz], [bx, az], y, y + h);
    for (const f of gros ? [av, fl] : [av]) {
      const m = Math.floor((f.l - 0.02) / 0.05);
      if (h > 0.06 && m > 0 && r() < 0.8) out.push(rangee(f, f.l / 2 - ((m - 1) * 0.05) / 2, f.l / 2 + ((m - 1) * 0.05) / 2, m, h * (h > 0.12 ? 0.7 : 0.55), 0.022, 0.016, 0.008, k < 0.8 ? "glow" : "amber", x));
    }
    // dessus
    if (k < 0.3 && gros) {
      const e = h * (0.3 + 0.5 * r());
      out.push(boite(cx - a * 0.1, y + h + e / 2, cz - b * 0.12, a * 0.62, e, b * 0.6, "light", x), boite(cx - a * 0.1, y + h + e + 0.006, cz - b * 0.12, a * 0.4, 0.012, b * 0.4, "dark", xf));
    } else if (k < 0.45) {
      out.push(boite(cx, y + h + 0.005, cz, a * 0.7, 0.01, b * 0.66, "dark", xf), boite(cx, y + h + 0.012, q(cz - b * 0.22), a * 0.72, 0.012, b * 0.08, "steel", { ...xf, repeat: { count: 3, step: [0, 0, q(b * 0.22)] } }));
    } else if (k < 0.6) {
      out.push(fut(cx, y + h, cz, Math.min(a, b) * 0.36, Math.min(a, b) * 0.22, Math.min(a, b) * 0.26, 8, "light", xf));
    } else if (k < 0.72) {
      out.push({ shape: "cylinder", sides: 4, radius: 0.006, height: q(0.12 + 0.16 * r()), pos: [q(cx), q(y + h + 0.08), q(cz)], color: "steel", ...xf });
    } else out.push(boite(cx, y + h + 0.007, cz, a * 0.56, 0.014, b * 0.56, k < 0.9 ? "steel" : "metal", xf));
  }
  return out;
}

/**
 * Petites installations semées sur un pan, sans se toucher : coffres, prises d'air, écoutilles, conduites, coupoles. Le même
 * usage que `semer` (pans.ts), en formes trois fois plus légères : le budget du cuirassé est compté. Toutes fines.
 */
export function semis(p: Pan, zone: Contour, o: { n: number; graine: number; taille?: number; trous?: [number, number, number, number][]; extra?: Extra }): Part[] {
  const r = suite(o.graine), k = o.taille ?? 1, x: Extra = { ...fin, ...o.extra };
  const xs = zone.map((v) => v[0]), ys = zone.map((v) => v[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const debout = angles(p.u, p.n, [-p.v[0], -p.v[1], -p.v[2]]);
  const pris: [number, number, number][] = [];
  const out: Part[] = [];
  for (let essai = 0; essai < o.n * 20 && pris.length < o.n; essai++) {
    const s = x0 + w * r(), t = y0 + h * r(), c = k * (0.05 + 0.08 * r() * r()), type = r(), v = r(), g = r();
    const m = c * 0.8;
    if (![[-m, -m], [m, -m], [m, m], [-m, m]].every(([a, b]) => dans(zone, s + a, t + b))) continue;
    if (o.trous?.some(([a, b, e, d]) => s > a - m && s < e + m && t > b - m && t < d + m)) continue;
    if (pris.some(([a, b, d]) => Math.hypot(a - s, b - t) < d + m + 0.012)) continue;
    pris.push([s, t, m]);
    const ton: ColorName = v < 0.5 ? "steel" : v < 0.86 ? "light" : "metal";
    if (type < 0.36) {
      // coffre et son couvercle
      const e = c * (0.3 + 0.5 * g);
      out.push(poser(p, s, t, c * 1.4, c, e, ton, x), poser(leve(p, e), s - c * 0.2, t, c * 0.6, c * 0.6, 0.006, g < 0.12 ? "amber" : g < 0.25 ? "glow" : "dark", x));
    } else if (type < 0.62) {
      // prise d'air : fond sombre, trois lames
      out.push(poser(p, s, t, c * 1.5, c * 1.1, 0.012, "dark", x), rangee(leve(p, 0.01), s - c * 0.45, s + c * 0.45, 3, t, c * 0.16, c * 1.1, 0.012, "steel", x));
    } else if (type < 0.8) {
      // écoutille ou coupole
      out.push({ shape: "cylinder", sides: 8, radius: q(c * 0.62), radiusTop: q(c * (g < 0.5 ? 0.56 : 0.32)), height: q(g < 0.5 ? 0.02 : c * 0.4), pos: sur(p, s, t, g < 0.5 ? 0.01 : c * 0.2), rot: debout, color: g < 0.5 ? "steel" : "light", ...x });
    } else {
      // conduite entre deux boîtiers
      out.push(poser(p, s, t, c * 2.2, c * 0.24, c * 0.3, v < 0.25 ? "copper" : "steel", x), poser(p, s - c, t, c * 0.5, c * 0.6, c * 0.42, "metal", x), poser(p, s + c, t, c * 0.5, c * 0.6, c * 0.42, "metal", x));
    }
  }
  return out;
}

/** Tronc de pyramide droit, posé en `y0` : côtés (x, z) de la base et du haut, hauteur, avancée du haut vers l'avant. */
export const tronc = (x: number, y0: number, z: number, base: XZ, haut: XZ, h: number, dz: number, color: ColorName, extra: Extra = {}): Part => ({
  shape: "loft", sides: 4, round: 400, smooth: false, sections: [[0, q(base[0] / 2), q(base[1] / 2), 0], [q(h), q(haut[0] / 2), q(haut[1] / 2), q(-dz)]], pos: [q(x), q(y0), q(z)], rot: [-90, 0, 0], color, ...extra,
});
/** Boîte couchée le long du bord droit, centrée à (s, d), sa hauteur donnée par `y` (centre). */
export const long = (s: number, d: number, y: number, w: number, h: number, l: number, color: ColorName, extra: Extra = {}): Part => {
  const [x, z] = bord(s, d);
  return { shape: "box", size: [q(w), q(h), q(l)], pos: [q(x), q(y), q(z)], rot: [0, BORD, 0], color, ...extra };
};
