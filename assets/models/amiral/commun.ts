// Vaisseau amiral des Anciens : hauteurs des ponts, contours et outils de pose partagés par ses parties (proue.ts,
// coque.ts, cite.ts, hangars.ts, armes.ts, poupe.ts). Repère : +x à droite, +y en haut, +z vers l'avant ; 12 unités de
// long, soit 16,4 cases en jeu (1,36 case par unité).
//
// Méthode : chaque pont est un contour vu de dessus (`Contour`), épaissi en dalle ou en coque à flancs inclinés, de
// couleur sombre ; des plaques claires découpées à son contour le recouvrent (`plaquer`), et le sombre qui reste entre
// elles dessine les joints. Un pan (`Pan`) est un repère posé sur une face, plate ou inclinée : plaques, fenêtres,
// grilles et marquages s'y posent en coordonnées (s, t) de la face.
import type { ColorName, Part, Vec3 } from "../types.ts";

export type Extra = Partial<Part>;
export type XZ = [number, number];
export type Contour = XZ[];

export const q = (v: number): number => +v.toFixed(3);
const q3 = (v: Vec3): Vec3 => [q(v[0]), q(v[1]), q(v[2])];

// ---- hauteurs ----
/** Coque centrale : dessous, dessus (pont principal). */
export const QUILLE = 0.5;
export const PONT = 1.7;
/** Dessus de la terrasse des batteries et du socle de la cité. */
export const TERRASSE = 1.96;
export const SOCLE = 2.2;
/** Hangars latéraux : axe de leur carène ; place d'un vaisseau garé (à 5,25 cases de l'axe du vaisseau : `DECK` de la
 * simulation) ; pont d'envol. */
export const HANGAR_X = 3.596;
export const GARE_X = 3.85;
export const ENVOL = 1.42;
/** Rangs de places d'un hangar (z), de l'avant vers l'arrière : tous les deux cases (sim/src/legataires/porteur.rs). */
export const RANGS = [1.833, 0.367, -1.1, -2.567];

// ---- contours et dalles ----
/** Contour symétrique en x, donné par sa moitié droite (x ≥ 0), de la poupe vers la proue. */
export const sym = (moitie: Contour): Contour => [...moitie, ...moitie.map(([x, z]): XZ => [-x, z]).reverse()];

/** Dalle de contour `c`, de la hauteur `y0` à `y1`, arêtes chanfreinées de `b`. */
export const dalle = (c: Contour, y0: number, y1: number, color: ColorName, b = 0.02, extra: Extra = {}): Part => ({
  shape: "extrude", profile: c, depth: q(y1 - y0), bevel: b, outline: true, pos: [0, q((y0 + y1) / 2), 0], rot: [90, 0, 0], color, ...extra,
});

/** Part de la hauteur d'une coque prise par chacun de ses deux pans inclinés (le reste : ceinture verticale). */
const PENTE = 0.42;

/** Coque à flancs en losange : contour `c` à mi-hauteur, dessus et dessous rentrés de `b` (chanfrein étiré en hauteur). */
export const coque = (c: Contour, y0: number, y1: number, b: number, color: ColorName, extra: Extra = {}): Part => {
  const d = b / PENTE;
  return { shape: "extrude", profile: c, depth: q(d), bevel: q(b), slope: true, pos: [0, q((y0 + y1) / 2), 0], rot: [90, 0, 0], scale: [1, 1, q((y1 - y0) / d)], color, ...extra };
};

// ---- pans ----
/** Face plane : origine, axes `u` (s) et `v` (t) dans la face, normale `n` (u × v = n), longueur le long de `u`, de `v`. */
export interface Pan { o: Vec3; u: Vec3; v: Vec3; n: Vec3; l: number; h: number }

const plus = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const vect = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norme = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Angles (degrés, ordre XYZ) qui amènent les axes x, y, z d'une pièce sur `u`, `v`, `n`. */
export function angles(u: Vec3, v: Vec3, n: Vec3): Vec3 {
  const D = 180 / Math.PI;
  const y = Math.asin(Math.max(-1, Math.min(1, n[0])));
  if (Math.abs(n[0]) < 0.99999) return q3([Math.atan2(-n[1], n[2]) * D, y * D, Math.atan2(-v[0], u[0]) * D]);
  return q3([Math.atan2(v[2], v[1]) * D, y * D, 0]);
}

/** Point (s, t) d'un pan, soulevé de `e` le long de sa normale. */
export const sur = (p: Pan, s: number, t: number, e = 0): Vec3 => q3(plus(plus(plus(p.o, p.u, s), p.v, t), p.n, e));
export const rotDe = (p: Pan): Vec3 => angles(p.u, p.v, p.n);

/** Dessus plat à la hauteur `y` : s = x, t = −z. */
export const dessus = (y: number): Pan => ({ o: [0, y, 0], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], l: 0, h: 0 });

/** Pan vertical ou incliné du point `a` au point `b` (x, z ; vu de l'extérieur, `a` est à gauche), de `y0` à `y1`, rentré de `r` en haut. */
export function pan(a: XZ, b: XZ, y0: number, y1: number, r = 0): Pan {
  const u = norme([b[0] - a[0], 0, b[1] - a[1]]);
  // normale horizontale sortante : u × y
  const out = vect(u, [0, 1, 0]);
  const v = norme(plus([0, y1 - y0, 0], out, -r));
  return { o: [a[0], y0, a[1]], u, v, n: vect(u, v), l: Math.hypot(b[0] - a[0], b[1] - a[1]), h: Math.hypot(y1 - y0, r) };
}

/** Un côté d'une coque : pan du haut, ceinture, pan du bas ; bord du haut (et du bas) rentré de `g` et `d` aux coins. */
export interface Flanc { haut: Pan; ceinture: Pan; bas: Pan; g: number; d: number }

/** Côtés d'une coque de contour fermé `c` (`coque`, mêmes arguments), un par arête, dans le sens des aiguilles d'une montre vu de dessus (z en haut). */
export function cotes(c: Contour, y0: number, y1: number, b: number): Flanc[] {
  const p = aire(c) > 0 ? [...c].reverse() : c;
  const n = p.length, h = (y1 - y0) * PENTE;
  const cap = (i: number) => Math.atan2(p[(i + 1) % n][0] - p[i % n][0], p[(i + 1) % n][1] - p[i % n][1]);
  // retrait du bord du haut au coin `i` : le coin d'un contour rentré de `b` recule de b·tan(angle / 2) le long du côté
  const coin = (i: number): number => {
    const t = cap((i + n - 1) % n) - cap(i % n);
    return -b * Math.tan(Math.atan2(Math.sin(t), Math.cos(t)) / 2);
  };
  return p.map((a, i): Flanc => {
    const e = p[(i + 1) % n];
    const bas = pan(a, e, y0, y0 + h, -b);
    return { haut: pan(a, e, y1 - h, y1, b), ceinture: pan(a, e, y0 + h, y1 - h), bas: { ...bas, o: plus(bas.o, vect(bas.u, [0, 1, 0]), -b) }, g: coin(i), d: coin(i + 1) };
  });
}
/** Côtés du flanc droit d'une coque symétrique (moitié droite `m` de son contour), de la proue vers la poupe. */
export const flancs = (m: Contour, y0: number, y1: number, b: number): Flanc[] => cotes(sym(m), y0, y1, b).slice(m.length, 2 * m.length - 1);
/** Ses deux bouts : face avant, face arrière (d'un bord à l'autre : pas de copie miroir). */
export const bouts = (m: Contour, y0: number, y1: number, b: number): [Flanc, Flanc] => {
  const c = cotes(sym(m), y0, y1, b);
  return [c[m.length - 1], c[2 * m.length - 1]];
};
/** Pan soulevé de `e` le long de sa normale. */
export const leve = (p: Pan, e: number): Pan => ({ ...p, o: plus(p.o, p.n, e) });

// ---- pièces posées sur un pan ----
/** Bloc posé sur un pan, centré en (s, t) : `l` le long de s, `h` le long de t, `e` d'épaisseur ; `b` : chanfrein (0 : bloc simple). */
export const poser = (p: Pan, s: number, t: number, l: number, h: number, e: number, color: ColorName, extra: Extra = {}, b = 0): Part =>
  ({ ...(b > 0 ? { shape: "bevel" as const, bevel: b } : { shape: "box" as const }), size: [q(l), q(h), q(e)], pos: sur(p, s, t, e / 2), rot: rotDe(p), color, ...extra });

/** Rangée de `n` blocs (fenêtres, feux, nervures) de s0 à s1, à la hauteur `t`. */
export function rangee(p: Pan, s0: number, s1: number, n: number, t: number, l: number, h: number, e: number, color: ColorName, extra: Extra = {}): Part {
  const pas = n > 1 ? (s1 - s0) / (n - 1) : 0;
  return poser(p, n > 1 ? s0 : (s0 + s1) / 2, t, l, h, e, color, { fine: true, repeat: { count: n, step: q3([p.u[0] * pas, p.u[1] * pas, p.u[2] * pas]) }, ...extra });
}
/** Rangée de fenêtres allumées sur la longueur d'un pan (marges `m`), une tous les `pas` ; de loin, un trait de lumière. */
export const fenetres = (p: Pan, t: number, pas = 0.12, l = 0.07, h = 0.028, m = 0.08, color: ColorName = "glow", extra: Extra = {}): Part[] =>
  p.l < 2 * m + l ? [] : [
    rangee(p, m, p.l - m, Math.max(1, Math.round((p.l - 2 * m) / pas) + 1), t, l, h, 0.014, color, extra),
    poser(p, p.l / 2, t, p.l - 2 * m, h * 0.6, 0.012, color, { ...extra, far: true }),
  ];

// ---- plaques découpées au contour ----
/** Suite pseudo-aléatoire à graine (mêmes pièces à chaque construction). */
export function suite(graine: number): () => number {
  let g = graine | 0;
  return () => {
    g = (Math.imul(g, 1664525) + 1013904223) | 0;
    return ((g >>> 8) & 0xffff) / 0x10000;
  };
}

/** Partie d'un polygone du côté gauche de la droite (a, b, c) : a·x + b·y ≥ c. */
function coupe(poly: Contour, a: number, b: number, c: number): Contour {
  const out: Contour = [];
  poly.forEach((p, i) => {
    const r = poly[(i + poly.length - 1) % poly.length];
    const dp = a * p[0] + b * p[1] - c, dr = a * r[0] + b * r[1] - c;
    if (dp >= 0 !== dr >= 0) {
      const t = dr / (dr - dp);
      out.push([r[0] + (p[0] - r[0]) * t, r[1] + (p[1] - r[1]) * t]);
    }
    if (dp >= 0) out.push(p);
  });
  return out;
}
/** Aire signée : positive si le contour tourne dans le sens inverse des aiguilles d'une montre. */
function aire(c: Contour): number {
  return c.reduce((s, p, i) => s + p[0] * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * p[1], 0) / 2;
}

/** Polygone convexe rentré de `r` sur tous ses bords (vide s'il n'en reste rien). */
export function rentrer(c: Contour, r: number): Contour {
  const p = aire(c) < 0 ? [...c].reverse() : c;
  let out = p;
  for (let i = 0; i < p.length && out.length > 2; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length];
    const l = Math.hypot(x1 - x0, y1 - y0);
    if (l < 1e-6) continue;
    const a = -(y1 - y0) / l, b = (x1 - x0) / l;
    out = coupe(out, a, b, a * x0 + b * y0 + r);
  }
  return out.length > 2 && Math.abs(aire(out)) > 1e-4 ? out : [];
}

/** Réglages d'un placage : taille visée d'une plaque, joint, épaisseurs, couleurs tirées au sort (la première, le plus souvent). */
export interface Placage { cote: number; joint?: number; e?: [number, number]; couleurs?: ColorName[]; part?: number; graine: number; extra?: Extra; trous?: [number, number, number, number][]; fin?: number }

/**
 * Recouvre un polygone convexe (`zone`, en (s, t) du pan) de plaques de tailles inégales, découpées à son bord : il est
 * partagé en deux, puis chaque moitié de même, jusqu'à `cote` environ. `trous` (s0, t0, s1, t1) : plaques non posées si leur
 * centre y tombe. `part` : part des plaques de la première couleur. `fin` : part des plaques gardées de près seulement.
 */
export function plaquer(p: Pan, zone: Contour, o: Placage): Part[] {
  const r = suite(o.graine);
  const [e0, e1] = o.e ?? [0.018, 0.034];
  const cl = o.couleurs ?? ["light", "steel"];
  const rot = rotDe(p);
  const out: Part[] = [];
  const partage = (z: Contour): void => {
    const xs = z.map((v) => v[0]), ys = z.map((v) => v[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = x1 - x0, h = y1 - y0;
    if (Math.max(w, h) > o.cote * (1.15 + 0.5 * r())) {
      const f = 0.36 + 0.28 * r();
      if (w > h) {
        const c = x0 + w * f;
        partage(coupe(z, -1, 0, -c));
        partage(coupe(z, 1, 0, c));
      } else {
        const c = y0 + h * f;
        partage(coupe(z, 0, -1, -c));
        partage(coupe(z, 0, 1, c));
      }
      return;
    }
    const [cs, ct] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const e = q(e0 + (e1 - e0) * r());
    const teinte = r() < (o.part ?? 0.8) ? cl[0] : cl[1 + Math.floor(r() * (cl.length - 1))] ?? cl[0];
    const fin = r() < (o.fin ?? 0);
    if (o.trous?.some(([a, b, c, d]) => cs > a && cs < c && ct > b && ct < d)) return;
    const c = rentrer(z, (o.joint ?? 0.024) / 2);
    if (!c.length) return;
    out.push({ shape: "extrude", profile: c.map(([a, b]): XZ => [q(a), q(b)]), depth: e, bevel: q(Math.min(0.012, e * 0.4)), pos: sur(p, 0, 0, e / 2), rot, color: teinte, ...(fin ? { fine: true } : {}), ...o.extra });
  };
  if (Math.abs(aire(zone)) > 1e-4) partage(zone);
  return out;
}
/** Bande d'un pan entre `t0` et `t1`, en trapèze : bord du haut rentré de `g` à gauche et de `d` à droite (`bas` : celui du bas), marge `m`. */
export const zoneDe = (p: Pan, m = 0.02, g = 0, d = 0, t0 = 0, t1 = p.h, bas = false): Contour => {
  const en = (t: number, k: number) => (k * (bas ? p.h - t : t)) / p.h;
  return [[m + en(t0, g), t0 + m], [p.l - m - en(t0, d), t0 + m], [p.l - m - en(t1, d), t1 - m], [m + en(t1, g), t1 - m]];
};
/** Contour vu de dessus (x, z) dans les coordonnées (s, t) de `dessus`. */
export const plat = (c: Contour): Contour => c.map(([x, z]): XZ => [x, -z]);
/** Rectangle en (x, z) dans les coordonnées de `dessus`. */
export const carre = (x0: number, z0: number, x1: number, z1: number): Contour => plat([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);

// ---- petites pièces ----
export const boite = (x: number, y: number, z: number, w: number, h: number, l: number, color: ColorName, extra: Extra = {}): Part => ({ shape: "box", size: [q(w), q(h), q(l)], pos: [q(x), q(y), q(z)], color, ...extra });
export const bloc = (x: number, y: number, z: number, w: number, h: number, l: number, color: ColorName, b = 0.02, extra: Extra = {}): Part => ({ shape: "bevel", size: [q(w), q(h), q(l)], bevel: b, pos: [q(x), q(y), q(z)], color, ...extra });
/** Prisme ou fût vertical, posé en (x, y, z) sur sa base. */
export const fut = (x: number, y: number, z: number, r: number, rt: number, h: number, sides: number, color: ColorName, extra: Extra = {}): Part => ({ shape: "cylinder", sides, radius: q(r), radiusTop: q(rt), height: q(h), pos: [q(x), q(y + h / 2), q(z)], color, ...extra });
/** Anneau horizontal. */
export const anneau = (x: number, y: number, z: number, r: number, tube: number, color: ColorName, extra: Extra = {}): Part => ({ shape: "torus", sides: 24, radius: q(r), tube: q(tube), pos: [q(x), q(y), q(z)], color, ...extra });
export const miroir = { mirror: true } as const;
export const fin = { fine: true } as const;
/** Galerie de verre couchée de `a` à `b` le long de l'axe `axe`, à la hauteur `y`, `c` : son autre coordonnée. Berceau vitré, arceaux clairs, filet lumineux au faîte ; une de chaque bord. */
export function galerie(a: number, b: number, y: number, c: number, r: number, axe: "x" | "z" = "x"): Part[] {
  const l = b - a, n = Math.max(2, Math.round(l / 0.14)), m = (a + b) / 2;
  const en = (d: number, h: number): Vec3 => (axe === "x" ? [q(d), h, c] : [c, h, q(d)]);
  const rot: Vec3 = axe === "x" ? [0, 0, 90] : [90, 0, 0];
  const pas = q((l - 0.022) / (n - 1));
  return [
    { shape: "cylinder", sides: 12, radius: r, height: q(l), pos: en(m, y), rot, color: "vitre", ...miroir },
    { shape: "cylinder", sides: 12, radius: q(r * 1.07), height: 0.022, pos: en(a + 0.011, y), rot, color: "light", repeat: { count: n, step: axe === "x" ? [pas, 0, 0] : [0, 0, pas] }, ...miroir },
    { shape: "box", size: axe === "x" ? [q(l), 0.012, 0.02] : [0.02, 0.012, q(l)], pos: en(m, q(y + r * 1.05)), color: "glow", ...miroir, ...fin },
  ];
}

/** Le point est dans le contour. */
function dans(c: Contour, x: number, y: number): boolean {
  let ok = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [x0, y0] = c[j], [x1, y1] = c[i];
    if (y0 > y !== y1 > y && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0) ok = !ok;
  }
  return ok;
}

/** Réglages d'un semis : nombre de pièces, graine, taille (1 : 0,04 à 0,13), zones à éviter (s0, t0, s1, t1), reflet miroir ou autre. */
export interface Semis { n: number; graine: number; taille?: number; trous?: [number, number, number, number][]; extra?: Extra }

/**
 * Petites installations semées sur un pan, dans la zone `zone` (contour convexe ou non, en (s, t)), sans se toucher :
 * coffres, grilles d'aération, écoutilles, tuyaux coudés, dômes, blocs jumeaux, voyants. Toutes fines (retirées au loin).
 */
export function semer(p: Pan, zone: Contour, o: Semis): Part[] {
  const r = suite(o.graine);
  const k = o.taille ?? 1;
  const xs = zone.map((v) => v[0]), ys = zone.map((v) => v[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const pris: [number, number, number][] = [];
  const x: Extra = { ...fin, ...o.extra };
  const out: Part[] = [];
  for (let essai = 0; essai < o.n * 14 && pris.length < o.n; essai++) {
    const s = x0 + w * r(), t = y0 + h * r(), c = k * (0.045 + 0.085 * r() * r());
    const type = r(), v = r(), g = r();
    const m = c * 0.75;
    if (![[-m, -m], [m, -m], [m, m], [-m, m]].every(([a, b]) => dans(zone, s + a, t + b))) continue;
    if (o.trous?.some(([a, b, e, d]) => s > a - m && s < e + m && t > b - m && t < d + m)) continue;
    if (pris.some(([a, b, d]) => Math.hypot(a - s, b - t) < d + m + 0.012)) continue;
    pris.push([s, t, m]);
    const couleur: ColorName = v < 0.42 ? "steel" : v < 0.68 ? "light" : v < 0.84 ? "dark" : v < 0.95 ? "copper" : "hazard";
    if (type < 0.3) {
      // coffre, et son couvercle ou son voyant
      const e = c * (0.35 + 0.5 * g);
      out.push(poser(p, s, t, c * 1.3, c, e, couleur, x, 0.008));
      out.push(poser(leve(p, e), s - c * 0.3, t, c * 0.4, c * 0.6, 0.008, g < 0.3 ? "amber" : g < 0.55 ? "glow" : "dark", x));
    } else if (type < 0.5) {
      // grille d'aération : cadre, lames
      out.push(poser(p, s, t, c * 1.4, c * 1.1, 0.014, "steel", x), poser(leve(p, 0.012), s, t, c * 1.2, c * 0.9, 0.006, "black", x));
      out.push(poser(leve(p, 0.014), s - c * 0.45, t, c * 0.12, c * 0.9, 0.012, "steel", { ...x, repeat: { count: 4, step: q3([p.u[0] * c * 0.3, p.u[1] * c * 0.3, p.u[2] * c * 0.3]) } }));
    } else if (type < 0.66) {
      // écoutille ronde
      const haut = angles(p.u, p.n, [-p.v[0], -p.v[1], -p.v[2]]);
      out.push({ shape: "cylinder", sides: 10, radius: q(c * 0.62), height: 0.02, pos: sur(p, s, t, 0.01), rot: haut, color: "steel", ...x });
      out.push({ shape: "cylinder", sides: 8, radius: q(c * 0.4), height: 0.012, pos: sur(p, s, t, 0.025), rot: haut, color: v < 0.5 ? "dark" : "copper", ...x });
    } else if (type < 0.8) {
      // tuyau en épingle
      const a = sur(p, s - c * 0.6, t, 0), b = sur(p, s - c * 0.6, t, c * 0.5), d = sur(p, s + c * 0.6, t, c * 0.5), e = sur(p, s + c * 0.6, t, 0);
      out.push({ shape: "tube", radius: q(c * 0.13), sides: 5, path: [a, b, d, e], color: v < 0.6 ? "copper" : "steel", ...x });
      out.push(poser(p, s - c * 0.6, t, c * 0.4, c * 0.4, 0.014, "dark", x), poser(p, s + c * 0.6, t, c * 0.4, c * 0.4, 0.014, "dark", x));
    } else if (type < 0.9) {
      // dôme sur son socle
      out.push(poser(p, s, t, c * 1.1, c * 1.1, 0.016, "steel", x));
      out.push({ shape: "sphere", radius: q(c * 0.42), detail: 1, pos: sur(p, s, t, 0.016), color: v < 0.5 ? "light" : "vitre", ...x });
    } else {
      // blocs jumeaux
      for (const d of [-0.32, 0.32]) out.push(poser(p, s + d * c, t, c * 0.5, c * (0.8 + 0.4 * g), c * (0.4 + 0.4 * r()), couleur, x, 0.006));
    }
  }
  return out;
}
