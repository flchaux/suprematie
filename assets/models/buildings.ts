// Descriptions des bâtiments. Clé = clé du bâtiment dans les données du jeu (sim/src/data.rs).
// Le modèle est redimensionné pour couvrir son emprise au sol (w x h cases) ; +z = avant (sortie).
// Style (comme les unités refaites) : volumes à arêtes chanfreinées (bevel), blindage clair et acier,
// couleur d'équipe sur le dessus (toits, bandeaux), filets cyan (glow) et voyants ambre.
import type { Model, Part, Vec3 } from "./types.ts";
import { aeration, antenne, boulons, cable, caisse, echappement, faisceau, frettes, joints, phare, plaques, verin } from "./details.ts";
import { NEST_MODELS } from "./faune.ts";
import { GEO_MODELS } from "./geothermie.ts";
import { ANCIENT_BUILDING_MODELS } from "./anciens.ts";
import { SOUCHE_BUILDING_MODELS } from "./souche.ts";
import { SOUCHE_ORGAN_MODELS } from "./souche-organes.ts";
import { SOUCHE_TIER_BUILDING_MODELS } from "./souche-paliers.ts";
import { TRANSH_BUILDING_MODELS } from "./transhumants.ts";
import { LEGAT_BUILDING_MODELS } from "./legataires.ts";
import { ARTEFACT_MODELS } from "./legataires_artefacts.ts";
import { DEFENSE_BUILDING_MODELS } from "./defenses.ts";
import { WALL_BUILDING_MODELS } from "./murs.ts";

/** Socle chanfreiné de w x d cases (dessus à y = 0.25), sans dépasser de l'emprise. 88 triangles. */
function socle(w: number, d = w): Part[] {
  return [
    { shape: "bevel", size: [w, 0.16, d], pos: [0, 0.08, 0], bevel: 0.06, color: "dark" },
    { shape: "bevel", size: [w - 0.16, 0.1, d - 0.16], pos: [0, 0.2, 0], bevel: 0.04, color: "metal" },
  ];
}

/**
 * Contour d'une voûte en demi-ellipse (largeur 2 x rx, hauteur ry) posée sur y = 0, à extruder : pleine
 * si `ep` = 0, sinon arc d'épaisseur `ep` (nervure).
 */
function arc(rx: number, ry: number, ep: number, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    out.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  if (ep <= 0) return out;
  for (let i = n; i >= 0; i--) {
    const a = (i / n) * Math.PI;
    out.push([Math.cos(a) * (rx - ep), Math.sin(a) * (ry - ep)]);
  }
  return out;
}

/** Filets lumineux sur le chant du socle : avant et côtés (48 triangles), ou avant seul (24). */
function filets(w: number, d = w, cotes = true): Part[] {
  const l = Math.min(w, d) * 0.28;
  const out: Part[] = [{ shape: "box", size: [l, 0.04, 0.03], pos: [w * 0.27, 0.09, d / 2 - 0.016], color: "glow", mirror: true }];
  if (cotes) out.push({ shape: "box", size: [0.03, 0.04, l], pos: [w / 2 - 0.016, 0.09, -d * 0.2], color: "glow", mirror: true });
  return out;
}

/**
 * Robot de soudage posé à (x, z) sur une dalle haute de `y`, bras tendu vers (dx, dz) (vecteur unité au sol) :
 * socle tourné, épaule d'équipe, bras et avant-bras en tubes clairs, coude d'acier, torche à pointe lumineuse,
 * flexible (fin). Environ 230 triangles.
 */
function robotSoudeur(x: number, y: number, z: number, dx: number, dz: number): Part[] {
  const q = (v: number) => Math.round(v * 1000) / 1000;
  const at = (d: number, h: number): Vec3 => [q(x + dx * d), q(y + h), q(z + dz * d)];
  const S = at(0, 0.25);
  const E = at(0.25, 0.75);
  const W = at(0.65, 0.6);
  const T = at(0.73, 0.36);
  return [
    { shape: "cylinder", sides: 12, radius: 0.2, height: 0.1, pos: at(0, 0.05), color: "dark" },
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.16, pos: at(0, 0.18), color: "faction" },
    { shape: "tube", radius: 0.06, sides: 6, path: [S, E], color: "light" },
    { shape: "sphere", radius: 0.075, pos: E, color: "steel" },
    { shape: "tube", radius: 0.045, sides: 6, path: [E, W], color: "light" },
    { shape: "tube", radius: 0.028, sides: 5, path: [W, T], color: "steel" },
    { shape: "sphere", radius: 0.035, pos: T, color: "glow", fine: true },
    { shape: "box", size: [0.06, 0.04, 0.03], pos: at(-0.14, 0.12), rot: [0, q((Math.atan2(dx, dz) * 180) / Math.PI), 0], color: "amber", fine: true },
    cable([at(-0.05, 0.2), at(0.05, 0.62), at(0.3, 0.82), at(0.6, 0.68)], 0.018, "rubber"),
  ];
}

/** Tapis roulant étroit (0,62 case, au plus 100 triangles) : surface plate, rebords clairs, flèche de sens. */
function tapis(surface: Part["color"], fleche: Part["color"], filet: Part["color"], lf: number): Model {
  return {
    parts: [
      { shape: "box", size: [0.62, 0.06, 1], pos: [0, 0.03, 0], color: "dark" },
      { shape: "box", size: [0.5, 0.03, 0.98], pos: [0, 0.075, 0], color: surface },
      { shape: "box", size: [0.06, 0.12, 1], pos: [0.28, 0.06, 0], color: "light", mirror: true },
      { shape: "box", size: [0.03, 0.02, lf], pos: [0.28, 0.13, 0], color: filet, mirror: true },
      { shape: "wedge", size: [0.03, 0.2, 0.26], pos: [0.1, 0.1, 0.02], color: fleche, rot: [0, 0, -90], mirror: true },
    ],
  };
}

/**
 * Tapis droit rejoint par le côté (jonction en T) : le rebord s'ouvre du côté de l'arrivée (-x pour
 * `g`, +x pour `d`, les deux), et une languette de tapis bordée prolonge la surface jusqu'au bord de la
 * case, à la rencontre du tapis qui arrive.
 */
function tapisJonction(surface: Part["color"], fleche: Part["color"], filet: Part["color"], lf: number, cotes: (-1 | 1)[]): Model {
  const parts: Part[] = [
    { shape: "box", size: [0.62, 0.06, 1], pos: [0, 0.03, 0], color: "dark" },
    { shape: "box", size: [0.5, 0.03, 0.98], pos: [0, 0.075, 0], color: surface },
    { shape: "wedge", size: [0.03, 0.2, 0.26], pos: [0.1, 0.1, 0.02], color: fleche, rot: [0, 0, -90], mirror: true },
  ];
  for (const sx of [-1, 1] as const) {
    if (!cotes.includes(sx)) {
      parts.push(
        { shape: "box", size: [0.06, 0.12, 1], pos: [sx * 0.28, 0.06, 0], color: "light" },
        { shape: "box", size: [0.03, 0.02, lf], pos: [sx * 0.28, 0.13, 0], color: filet },
      );
      continue;
    }
    // rebord coupé : deux montants de part et d'autre de l'ouverture
    parts.push(
      { shape: "box", size: [0.06, 0.12, 0.19], pos: [sx * 0.28, 0.06, 0.405], color: "light" },
      { shape: "box", size: [0.06, 0.12, 0.19], pos: [sx * 0.28, 0.06, -0.405], color: "light" },
      // languette : socle, surface et rebords dans le prolongement du tapis qui arrive
      { shape: "box", size: [0.2, 0.06, 0.62], pos: [sx * 0.405, 0.03, 0], color: "dark" },
      { shape: "box", size: [0.26, 0.03, 0.5], pos: [sx * 0.375, 0.075, 0], color: surface },
      { shape: "box", size: [0.25, 0.12, 0.06], pos: [sx * 0.375, 0.06, 0.28], color: "light" },
      { shape: "box", size: [0.25, 0.12, 0.06], pos: [sx * 0.375, 0.06, -0.28], color: "light" },
      { shape: "box", size: [0.2, 0.02, 0.03], pos: [sx * 0.39, 0.13, 0.28], color: filet },
      { shape: "box", size: [0.2, 0.02, 0.03], pos: [sx * 0.39, 0.13, -0.28], color: filet },
    );
  }
  return { parts };
}

/**
 * Tapis en virage : quart de cercle de rayon 1/2 case centré sur le coin d'entrée, en 6 segments.
 * Les objets entrent par le côté (côté gauche du modèle si `side` = -1, droit si +1) et sortent vers +z,
 * comme sur un tapis droit. Tapis étroit (0,62 case) bordé de rebords intérieur et extérieur.
 */
function tapisVirage(surface: Part["color"], fleche: Part["color"], filet: Part["color"], side: -1 | 1): Model {
  const parts: Part[] = [];
  const n = 6;
  const cx = side * 0.5; // coin (centre du quart de cercle), côté entrée, bord de sortie
  const cz = 0.5;
  const r = (k: number) => Math.round(k * 1000) / 1000;
  for (let i = 0; i < n; i++) {
    // angle depuis le coin : de l'entrée (vers -z) à la sortie (vers le côté opposé à l'entrée)
    const phi = (-90 + ((i + 0.5) * 90) / n) * (Math.PI / 180);
    const ux = -side * Math.cos(phi);
    const uz = Math.sin(phi);
    // tangente (sens de marche) : rotation autour de y qui aligne +z sur la tangente
    const yaw = Math.round((Math.atan2(-side * -Math.sin(phi), Math.cos(phi)) * 180) / Math.PI);
    const at = (rad: number, y: number): [number, number, number] => [r(cx + ux * rad), y, r(cz + uz * rad)];
    parts.push(
      { shape: "box", size: [0.62, 0.06, 0.24], pos: at(0.5, 0.03), rot: [0, yaw, 0], color: "dark" },
      { shape: "box", size: [0.5, 0.03, 0.21], pos: at(0.5, 0.075), rot: [0, yaw, 0], color: i === 2 || i === 3 ? fleche : surface },
      { shape: "box", size: [0.06, 0.12, 0.23], pos: at(0.78, 0.06), rot: [0, yaw, 0], color: "light" },
      { shape: "box", size: [0.03, 0.02, 0.17], pos: at(0.78, 0.13), rot: [0, yaw, 0], color: filet },
      { shape: "box", size: [0.06, 0.12, 0.07], pos: at(0.22, 0.06), rot: [0, yaw, 0], color: "light" },
    );
  }
  return { parts };
}

/** Hauteur d'un niveau de tapis surélevé, en cases du monde (le rendu pose les tapis à niveau × cette hauteur). */
export const NIVEAU_TAPIS = 1.6;

/**
 * Quai d'un ascenseur de tapis : tronçon de tapis de 3/8 de case, du bord arrière de la case (z = -0,5)
 * à la colonne de l'ascenseur (z = -0,125), aux couleurs du tapis. Le jeu en pose un au niveau d'entrée
 * et un au niveau de sortie (tourné vers l'avant) : pas de flèche, il se lit dans les deux sens. Seuil
 * rayé du côté de la colonne.
 */
function tapisQuai(surface: Part["color"], filet: Part["color"]): Model {
  return {
    parts: [
      { shape: "box", size: [0.62, 0.06, 0.375], pos: [0, 0.03, -0.3125], color: "dark" },
      { shape: "box", size: [0.5, 0.03, 0.375], pos: [0, 0.075, -0.3125], color: surface },
      { shape: "box", size: [0.06, 0.12, 0.375], pos: [0.28, 0.06, -0.3125], color: "light", mirror: true },
      { shape: "box", size: [0.03, 0.02, 0.27], pos: [0.28, 0.13, -0.325], color: filet, mirror: true },
      { shape: "box", size: [0.5, 0.012, 0.03], pos: [0, 0.094, -0.142], color: "hazard" },
    ],
  };
}

/** Écart du mât de l'ascenseur de tapis à l'axe du tapis (le jeu y fait courir ses traits lumineux). */
export const ASCENSEUR_MAT = 0.39;

/**
 * Usine géante (modèle `gantry`, unités du modèle) : course du chariot en x et du pont roulant en z de part et
 * d'autre du milieu, et hauteur du crochet de la moufle (le jeu y accroche la pièce en cours, render/entities/assembly.ts).
 */
export const USINE_GEANTE = { railX: 3.0, railZ: 3.1, hookY: 7.32 };

/**
 * Ascenseur de tapis : un mât fin dressé sur le côté du tapis (en +x), au milieu de la case. Les objets
 * montent ou descendent d'un niveau dans le quart central de la case, sur un plateau d'un quart de case
 * (ascenseur_plateau) qui coulisse le long du mât ; le reste de la case est du tapis (quais). Les
 * hauteurs sont en cases du monde (le jeu ne met à l'échelle que le plan) : palier bas à y = 0, palier
 * haut à NIVEAU_TAPIS. Petite embase, coiffe aux couleurs de l'équipe. Symétrique d'avant en arrière :
 * le jeu le retourne pour dresser le mât de l'autre côté quand la file arrive par ce côté-ci.
 */
function ascenseur(): Model {
  const h = NIVEAU_TAPIS;
  const top = Math.round((h + 0.3) * 1000) / 1000;
  const x = ASCENSEUR_MAT;
  const r = (k: number) => Math.round(k * 1000) / 1000;
  return {
    parts: [
      { shape: "box", size: [0.05, top, 0.07], pos: [x, r(top / 2), 0], color: "metal" },
      // embase
      { shape: "box", size: [0.1, 0.04, 0.14], pos: [x, 0.02, 0], color: "dark" },
      // coiffe et voyant
      { shape: "box", size: [0.08, 0.06, 0.1], pos: [x, r(top + 0.03), 0], color: "faction" },
      { shape: "box", size: [0.04, 0.03, 0.04], pos: [x, r(top + 0.075), 0], color: "amber", fine: true },
      // glissière du chariot, face au tapis
      { shape: "box", size: [0.012, r(top - 0.16), 0.03], pos: [r(x - 0.031), r(top / 2), 0], color: "steel", fine: true },
    ],
  };
}

/**
 * Turbine couchée du générateur (axe avant-arrière, hélice vers +z) posée sur le socle, à l'échelle `k`
 * (1 : turbine du générateur de base). 236 triangles.
 */
function turbine(x: number, z: number, k: number): Part[] {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const y = r(0.25 + 0.7 * k);
  const at = (dz: number): Vec3 => [x, y, r(z + dz * k)];
  const pale = (angle: number): Part => ({ shape: "box", size: [r(0.78 * k), r(0.09 * k), 0.02], pos: at(0.63), rot: [0, 0, angle], color: "metal" });
  return [
    { shape: "bevel", size: [r(1.0 * k), r(0.3 * k), r(1.3 * k)], pos: [x, r(0.25 + 0.15 * k), z], color: "light" },
    { shape: "cylinder", sides: 8, radius: r(0.5 * k), height: r(1.2 * k), pos: at(0), rot: [90, 0, 0], color: "light" },
    { shape: "cylinder", sides: 8, radius: r(0.53 * k), height: r(0.4 * k), pos: at(-0.2), rot: [90, 0, 0], color: "faction" },
    { shape: "cylinder", sides: 8, radius: r(0.54 * k), height: r(0.08 * k), pos: at(0.1), rot: [90, 0, 0], color: "dark" },
    { shape: "cylinder", sides: 8, radius: r(0.43 * k), height: r(0.04 * k), pos: at(0.6), rot: [90, 0, 0], color: "black" },
    pale(20),
    pale(80),
    pale(140),
    { shape: "cylinder", sides: 8, radius: r(0.09 * k), height: r(0.08 * k), pos: at(0.65), rot: [90, 0, 0], color: "amber" },
  ];
}

/**
 * Bobine du générateur : noyau sombre de hauteur `h` posé sur le socle, `n` anneaux lumineux espacés de 0,2
 * à partir de y = 0,55, coiffe (avec pastille sombre, par défaut si elle est aux couleurs du camp).
 */
function bobine(x: number, z: number, rayon: number, h: number, n: number, coiffe: Part["color"], pastille = coiffe === "faction"): Part[] {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const out: Part[] = [{ shape: "cylinder", sides: 8, radius: rayon, height: h, pos: [x, r(0.3 + h / 2), z], color: "dark" }];
  for (let i = 0; i < n; i++) out.push({ shape: "cylinder", sides: 8, radius: r(rayon + 0.03), height: 0.07, pos: [x, r(0.55 + 0.2 * i), z], color: "glow" });
  out.push({ shape: "cylinder", sides: 8, radius: r(rayon + 0.06), height: 0.14, pos: [x, r(0.35 + h), z], color: coiffe });
  if (pastille) out.push({ shape: "cylinder", sides: 8, radius: r((rayon * 2) / 3), height: 0.06, pos: [x, r(0.44 + h), z], color: "dark" });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Lot A (production et logistique) : fonctions d'aide des extracteurs, fonderies, assembleurs,
// dépôts, bras et répartiteurs (préfixe lotA).
// ---------------------------------------------------------------------------------------------

/** Lot A : arrondi au millième des positions calculées. */
const lotAr = (v: number): number => Math.round(v * 1000) / 1000;

/** Câble électrique le long des rails : écart au centre de la voie (au pied du ballast) et rayon, en cases. */
const RAIL_CABLE = { x: 0.465, r: 0.016 };

/** Degrés vers radians (traverses rayonnantes du rail en virage). */
const RAIL_DEG = Math.PI / 180;

/** Lot A : rangée de `n` pièces fines identiques réparties de `a` à `b` (lames de grille, nervures, boulons). */
function lotARang(n: number, part: Omit<Part, "pos">, a: Vec3, b: Vec3): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    out.push({ ...part, pos: [lotAr(a[0] + (b[0] - a[0]) * t), lotAr(a[1] + (b[1] - a[1]) * t), lotAr(a[2] + (b[2] - a[2]) * t)], fine: true });
  }
  return out;
}

/** Lot A : contour d'un carré de côté `c` aux coins coupés de `k` (à extruder : dalles, socles octogonaux). */
function lotACarre(c: number, k: number): [number, number][] {
  const h = c / 2;
  return [[-h + k, -h], [h - k, -h], [h, -h + k], [h, h - k], [h - k, h], [-h + k, h], [-h, h - k], [-h, -h + k]];
}

/** Lot A : contour d'une porte en arc (largeur `w`, montants droits de `hs`, arc de flèche `f`), base à y = 0. */
function lotAArche(w: number, hs: number, f: number, n = 6): [number, number][] {
  const out: [number, number][] = [[w / 2, 0], [w / 2, hs]];
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI;
    out.push([lotAr((Math.cos(a) * w) / 2), lotAr(hs + Math.sin(a) * f)]);
  }
  out.push([-w / 2, hs], [-w / 2, 0]);
  return out;
}

/**
 * Lot A : rotation (degrés, ordre XYZ du générateur) d'une pièce allongée selon +z, inclinée de `pitch`
 * (positif : l'avant descend) puis tournée de `yaw` autour de y (0 : vers +z, 90 : vers +x).
 */
function lotARot(yaw: number, pitch: number): Vec3 {
  const d = Math.PI / 180;
  const sy = Math.sin(yaw * d);
  const cy = Math.cos(yaw * d);
  const st = Math.sin(pitch * d);
  const ct = Math.cos(pitch * d);
  const q = (v: number) => Math.round((v / d) * 100) / 100;
  return [q(Math.atan2(st, cy * ct)), q(Math.asin(sy * ct)), q(Math.atan2(-sy * st, cy))];
}

/**
 * Lot A : bras robotisé articulé des assembleurs, posé sur le caisson en (x, z) ; avec `pivot`, c'est le
 * bras animé « bras » (origine du pivot en (x, 1,38 + lift, z), comme le bras d'origine). Tourelle d'acier,
 * épaule, bras et avant-bras coudés, poignet et pince ; vérin, durite et voyant en pièces fines.
 */
function lotABras(x: number, z: number, pivot: boolean, o: { yaw?: number; reach?: number; lift?: number } = {}): Part[] {
  const p = pivot ? { parent: "bras" } : {};
  const yaw = o.yaw ?? 0;
  const k = o.reach ?? 1;
  const dy = o.lift ?? 0;
  const sy = Math.sin((yaw * Math.PI) / 180);
  const cy = Math.cos((yaw * Math.PI) / 180);
  const at = (d: number, y: number, t = 0): Vec3 => [lotAr(x + d * k * sy + t * cy), lotAr(y + dy), lotAr(z + d * k * cy - t * sy)];
  // épaule (y 1,44) -> coude (d 0,42, y 1,6) -> poignet (d 0,8, y 1,48)
  const up = (Math.atan2(0.16, 0.42 * k) * 180) / Math.PI;
  const down = (Math.atan2(0.12, 0.38 * k) * 180) / Math.PI;
  return [
    { shape: "lathe", sides: 12, pos: at(0, 0.97), color: "steel", profile: [[0, 0], [0.22, 0], [0.22, 0.05], [0.18, 0.09], [0.16, 0.26], [0, 0.26]] },
    { shape: "torus", radius: 0.19, tube: 0.02, sides: 12, pos: at(0, 1.05), color: "hazard", fine: true },
    { shape: "bevel", size: [0.3, 0.22, 0.32], pos: at(0, 1.38), rot: [0, yaw, 0], color: "light", ...(pivot ? { pivot: "bras" } : {}) },
    { shape: "cylinder", sides: 10, radius: 0.08, height: 0.36, pos: at(0, 1.44), rot: [0, yaw, 90], color: "dark", ...p },
    { shape: "bevel", size: [0.13, 0.13, lotAr(Math.hypot(0.42 * k, 0.16) + 0.06)], pos: at(0.21, 1.52), rot: lotARot(yaw, -up), color: "faction", ...p },
    { shape: "cylinder", sides: 10, radius: 0.07, height: 0.2, pos: at(0.42, 1.6), rot: [0, yaw, 90], color: "steel", ...p },
    { shape: "bevel", size: [0.1, 0.1, lotAr(Math.hypot(0.38 * k, 0.12) + 0.04)], pos: at(0.61, 1.54), rot: lotARot(yaw, down), color: "light", ...p },
    { shape: "cylinder", sides: 8, radius: 0.04, height: 0.22, pos: at(0.8, 1.38), color: "steel", ...p },
    { shape: "box", size: [0.26, 0.06, 0.12], pos: at(0.8, 1.25), rot: [0, yaw, 0], color: "dark", ...p },
    { shape: "box", size: [0.03, 0.12, 0.07], pos: at(0.8, 1.17, 0.1), rot: [0, yaw, 0], color: "steel", fine: true, ...p },
    { shape: "box", size: [0.03, 0.12, 0.07], pos: at(0.8, 1.17, -0.1), rot: [0, yaw, 0], color: "steel", fine: true, ...p },
    { shape: "tube", radius: 0.018, sides: 5, path: [at(0.04, 1.4, 0.09), at(0.3, 1.58, 0.09)], color: "steel", fine: true, ...p },
    { shape: "tube", radius: 0.02, sides: 5, path: [at(0, 1.5, -0.1), at(0.2, 1.64, -0.09), at(0.42, 1.66, -0.1)], bend: 0.08, color: "copper", fine: true, ...p },
    { shape: "box", size: [0.05, 0.04, 0.03], pos: at(0.12, 1.58, 0), rot: lotARot(yaw, -up), color: "amber", ...p },
  ];
}

/** Lot A : hélice (tracé de tube) autour de l'axe y en (x, z), de y0 à y1, rayon r0 -> r1, `tours` tours. */
function lotAHelice(x: number, z: number, y0: number, y1: number, r0: number, r1: number, tours: number, n: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * tours * 2 * Math.PI;
    const r = r0 + (r1 - r0) * t;
    out.push([lotAr(x + Math.cos(a) * r), lotAr(y0 + (y1 - y0) * t), lotAr(z + Math.sin(a) * r)]);
  }
  return out;
}

/**
 * Lot A : extracteur (2 x 2), niveaux 1 à 3. Base : puits à lèvre de minerai, foret hélicoïdal (pivot
 * « foret »), tête motrice, tour de forage effilée à blindages clairs et coiffe d'équipe, cuve claire et
 * réservoir à bande de minerai, conduite vers la trémie de sortie, flèches de sortie ambre à l'avant.
 * Niveau 2 : anneau lumineux au puits, bandes de danger, troisième cuve, rehausse de la tour à balise.
 * Niveau 3 : derrick à treillis lumineux, couronne d'équipe et antenne, bobines autour du foret, second foret.
 */
function lotAExtracteur(n: 1 | 2 | 3): Part[] {
  const p: Part[] = [
    ...socle(2),
    ...filets(2),
    // sortie : flèches ambre devant les deux cases de la face avant (le minerai sort par là)
    { shape: "box", size: [0.62, 0.08, 0.36], pos: [0.5, 0.29, 0.8], color: "dark", mirror: true },
    { shape: "wedge", size: [0.04, 0.26, 0.32], pos: [0.63, 0.355, 0.8], color: "amber", rot: [0, 0, -90], mirror: true },
    { shape: "wedge", size: [0.04, 0.26, 0.32], pos: [-0.37, 0.355, 0.8], color: "amber", rot: [0, 0, -90], mirror: true },
    // puits : lèvre de minerai (teintée selon la ressource), fond sombre, éclats de minerai
    { shape: "lathe", sides: 12, pos: [0, 0.25, 0.3], color: "ore", profile: [[0.34, 0], [0.52, 0], [0.52, 0.03], [0.46, 0.07], [0.39, 0.07], [0.34, 0.04]] },
    { shape: "cylinder", sides: 12, radius: 0.36, height: 0.03, pos: [0, 0.265, 0.3], color: "black" },
    { shape: "box", size: [0.09, 0.06, 0.07], pos: [0.36, 0.3, 0.62], rot: [12, 30, 8], color: "ore", fine: true },
    { shape: "box", size: [0.07, 0.05, 0.08], pos: [-0.42, 0.29, 0.5], rot: [-8, 50, 10], color: "ore", fine: true },
    // foret (tourne en continu) : mèche d'acier et filet d'hélice sombre
    { shape: "lathe", sides: 12, pos: [0, 0.74, 0.3], color: "steel", pivot: "foret", profile: [[0, -0.46], [0.07, -0.34], [0.15, -0.12], [0.21, 0.12], [0.25, 0.34], [0.26, 0.46], [0, 0.46]] },
    { shape: "tube", radius: 0.028, sides: 4, path: lotAHelice(0, 0.3, 0.38, 1.12, 0.08, 0.27, 1.75, 7), bend: 0.03, color: "dark", parent: "foret", fine: true },
    { shape: "box", size: [0.5, 0.05, 0.07], pos: [0, 0.95, 0.3], rot: [0, 0, 12], color: "dark", parent: "foret" },
    { shape: "box", size: [0.07, 0.05, 0.36], pos: [0, 0.68, 0.3], rot: [12, 0, 0], color: "dark", parent: "foret" },
    // tête motrice : collier d'acier, carter clair, tambour de cuivre
    { shape: "cylinder", sides: 12, radius: 0.3, height: 0.14, bevel: 0.03, pos: [0, 1.27, 0.3], color: "dark" },
    { shape: "torus", radius: 0.3, tube: 0.025, sides: 12, pos: [0, 1.2, 0.3], color: "hazard", fine: true },
    { shape: "bevel", size: [0.46, 0.26, 0.46], pos: [0, 1.46, 0.14], color: "light" },
    { shape: "cylinder", sides: 12, radius: 0.1, height: 0.32, pos: [0, 1.66, 0.16], rot: [0, 0, 90], color: "copper" },
    { shape: "cylinder", sides: 8, radius: 0.12, height: 0.04, pos: [0.17, 1.66, 0.16], rot: [0, 0, 90], color: "dark", mirror: true, fine: true },
    ...lotARang(3, { shape: "box", size: [0.3, 0.02, 0.03], color: "black" }, [0, 1.6, 0.38], [0, 1.4, 0.38]),
    // tour de forage effilée : fût sombre, blindages clairs, hublot de minerai, coiffe d'équipe, voyants
    { shape: "extrude", profile: [[-0.33, 0], [0.33, 0], [0.3, 1.5], [0.27, 1.76], [-0.27, 1.76], [-0.3, 1.5]], depth: 0.5, bevel: 0.03, pos: [0, 0.25, -0.4], color: "dark" },
    { shape: "bevel", size: [0.16, 1.1, 0.46], pos: [0.38, 1.3, -0.38], rot: [0, 0, -1.2], color: "light", mirror: true },
    ...lotARang(4, { shape: "cylinder", sides: 6, radius: 0.022, height: 0.02, rot: [0, 0, 90], color: "steel" }, [0.465, 0.85, -0.2], [0.465, 1.75, -0.2]),
    { shape: "box", size: [0.36, 0.56, 0.04], pos: [0, 1.8, -0.15], color: "dark" },
    { shape: "box", size: [0.3, 0.5, 0.03], pos: [0, 1.8, -0.135], color: "ore" },
    { shape: "box", size: [0.3, 0.025, 0.02], pos: [0, 1.8, -0.12], color: "dark", fine: true },
    { shape: "bevel", size: [0.68, 0.22, 0.56], pos: [0, 2.12, -0.4], color: "faction" },
    { shape: "box", size: [0.08, 0.05, 0.03], pos: [0.2, 2.12, -0.11], color: "amber", mirror: true },
    { use: "echelle", pos: [0, 0.25, -0.67], rot: [0, 180, 0], scale: [1, 1.75, 1] },
    // cuve gauche : cuve claire, bandeau d'équipe, trappe de minerai, échelle
    { use: "cuve", pos: [-0.66, 0.25, -0.1], scale: [0.54, 0.86, 0.54] },
    { shape: "cylinder", sides: 12, radius: 0.285, height: 0.12, pos: [-0.66, 0.92, -0.1], color: "faction" },
    { shape: "lathe", sides: 12, pos: [-0.66, 1.08, -0.1], color: "ore", profile: [[0, 0], [0.14, 0], [0.14, 0.05], [0.1, 0.13], [0.05, 0.16], [0, 0.17]] },
    { shape: "box", size: [0.08, 0.05, 0.03], pos: [-0.66, 0.7, 0.18], color: "amber" },
    // réservoir droit : fût clair à bande de minerai et dôme d'acier, cerclages
    { shape: "lathe", sides: 12, pos: [0.66, 0.25, -0.5], color: "light", profile: [[0, 0], [0.27, 0], [0.27, 0.05], [0.25, 0.07], [0.25, 0.5], [0, 0.5]] },
    { shape: "cylinder", sides: 12, radius: 0.265, height: 0.1, pos: [0.66, 0.62, -0.5], color: "ore" },
    { shape: "lathe", sides: 12, pos: [0.66, 0.75, -0.5], color: "steel", profile: [[0, 0], [0.255, 0], [0.24, 0.08], [0.18, 0.17], [0.09, 0.22], [0, 0.23]] },
    { shape: "torus", radius: 0.255, tube: 0.018, sides: 12, pos: [0.66, 0.42, -0.5], color: "metal", fine: true },
    // conduite vers la trémie de sortie (avant droit), brides ; câble de cuivre vers la tête
    { shape: "tube", radius: 0.06, path: [[0.66, 0.5, -0.24], [0.66, 0.4, -0.15], [0.66, 0.4, 0.5]], bend: 0.1, color: "metal" },
    { shape: "torus", radius: 0.07, tube: 0.02, sides: 10, pos: [0.66, 0.4, 0.1], rot: [90, 0, 0], color: "steel", fine: true },
    { shape: "box", size: [0.3, 0.22, 0.3], pos: [0.66, 0.36, 0.62], color: "metal" },
    { shape: "box", size: [0.2, 0.02, 0.2], pos: [0.66, 0.475, 0.62], color: "black" },
    { shape: "tube", radius: 0.025, sides: 5, path: [[-0.2, 1.1, -0.14], [-0.2, 1.4, -0.05], [-0.12, 1.55, 0.0]], bend: 0.08, color: "copper", fine: true },
  ];
  if (n === 1) {
    // évent sur la coiffe
    p.push(
      { shape: "lathe", sides: 12, pos: [0, 2.23, -0.45], color: "steel", profile: [[0, 0], [0.15, 0], [0.15, 0.04], [0.11, 0.07], [0.11, 0.22], [0.14, 0.24], [0.14, 0.27], [0.09, 0.27], [0.09, 0.21], [0, 0.21]] },
      ...lotARang(3, { shape: "box", size: [0.03, 0.02, 0.42], color: "black" }, [-0.24, 2.235, -0.4], [-0.16, 2.235, -0.4]),
    );
    return p;
  }
  // niveau 2 et plus : anneau lumineux au puits, bandes de danger sur la tour
  p.push(
    { shape: "torus", radius: 0.55, tube: 0.025, sides: 12, pos: [0, 0.27, 0.3], color: "glow" },
    { shape: "box", size: [0.68, 0.1, 0.54], pos: [0, 0.85, -0.4], color: "hazard" },
    { shape: "box", size: [0.64, 0.1, 0.54], pos: [0, 1.55, -0.4], color: "hazard" },
  );
  if (n === 2) {
    p.push(
      // troisième cuve à l'avant gauche, couronne lumineuse, conduite
      { use: "cuve", pos: [-0.66, 0.25, 0.58], scale: [0.4, 0.5, 0.4] },
      { shape: "torus", radius: 0.2, tube: 0.025, sides: 12, pos: [-0.66, 0.66, 0.58], color: "glow" },
      { shape: "tube", radius: 0.045, path: [[-0.66, 0.36, 0.38], [-0.66, 0.36, 0.06], [-0.66, 0.45, -0.1]], bend: 0.08, color: "copper" },
      // rehausse de la tour : fût d'acier à ouïes, filets cyan, coiffe d'équipe, balise ambre, rambarde
      { shape: "bevel", size: [0.5, 0.7, 0.42], pos: [0, 2.58, -0.4], color: "metal" },
      { shape: "box", size: [0.04, 0.5, 0.03], pos: [0.18, 2.58, -0.18], color: "glow", mirror: true },
      ...lotARang(4, { shape: "box", size: [0.02, 0.03, 0.3], color: "black" }, [0.255, 2.38, -0.4], [0.255, 2.74, -0.4]),
      ...lotARang(4, { shape: "box", size: [0.02, 0.03, 0.3], color: "black" }, [-0.255, 2.38, -0.4], [-0.255, 2.74, -0.4]),
      { shape: "bevel", size: [0.6, 0.16, 0.5], pos: [0, 3.0, -0.4], color: "faction" },
      { shape: "lathe", sides: 12, pos: [0, 3.08, -0.4], color: "amber", profile: [[0, 0], [0.07, 0], [0.1, 0.04], [0.1, 0.1], [0.06, 0.16], [0, 0.17]] },
      { use: "garde_corps", pos: [0, 2.23, -0.12], scale: [0.62, 0.8, 1] },
      { use: "garde_corps", pos: [0.33, 2.23, -0.4], rot: [0, 90, 0], scale: [0.5, 0.8, 1], mirror: true },
    );
    return p;
  }
  p.push(
    // derrick : quatre montants à filet cyan, entretoises et croisillons, couronne d'équipe, antenne
    ...[[-0.44, -0.12], [0.44, -0.12], [-0.44, -0.68], [0.44, -0.68]].flatMap(([x, z]): Part[] => [
      { shape: "box", size: [0.08, 3.0, 0.08], pos: [x, 1.75, z], color: "metal" },
      ...(z > -0.5 ? [{ shape: "box", size: [0.03, 2.4, 0.03], pos: [lotAr(x + Math.sign(x) * 0.05), 1.8, z], color: "glow" } as Part] : []),
    ]),
    ...[1.7, 2.5].flatMap((y): Part[] => [
      { shape: "box", size: [0.92, 0.06, 0.06], pos: [0, y, -0.12], color: "dark" },
      { shape: "box", size: [0.92, 0.06, 0.06], pos: [0, y, -0.68], color: "dark" },
      { shape: "box", size: [0.06, 0.06, 0.6], pos: [0.44, y, -0.4], color: "dark", mirror: true },
    ]),
    ...[[0.5, 1.7], [1.7, 2.5]].flatMap(([y0, y1]): Part[] => [
      { shape: "tube", radius: 0.018, sides: 4, path: [[-0.44, y0, -0.68], [0.44, y1, -0.68]], color: "steel", fine: true },
      { shape: "tube", radius: 0.018, sides: 4, path: [[0.44, y0, -0.68], [-0.44, y1, -0.68]], color: "steel", fine: true },
      { shape: "tube", radius: 0.018, sides: 4, path: [[0.44, y0, -0.12], [0.44, y1, -0.68]], color: "steel", fine: true },
      { shape: "tube", radius: 0.018, sides: 4, path: [[-0.44, y0, -0.68], [-0.44, y1, -0.12]], color: "steel", fine: true },
    ]),
    { shape: "box", size: [0.06, 1.0, 0.06], pos: [0.22, 2.1, -0.12], rot: [0, 0, 28], color: "metal", mirror: true },
    { shape: "lathe", sides: 12, pos: [0, 3.18, -0.4], color: "faction", profile: [[0, 0], [0.46, 0], [0.5, 0.04], [0.5, 0.18], [0.44, 0.22], [0, 0.22]] },
    { shape: "torus", radius: 0.51, tube: 0.03, sides: 12, pos: [0, 3.22, -0.4], color: "glow" },
    { shape: "cone", sides: 8, radius: 0.3, height: 0.4, pos: [0, 3.6, -0.4], color: "light" },
    { shape: "cylinder", sides: 5, radius: 0.025, height: 0.6, pos: [0, 4.05, -0.4], color: "metal" },
    { shape: "torus", radius: 0.08, tube: 0.012, sides: 8, pos: [0, 4.0, -0.4], color: "steel", fine: true },
    { shape: "sphere", radius: 0.08, pos: [0, 4.38, -0.4], color: "amber" },
    // bobines d'énergie autour du foret : deux anneaux lumineux sur montants, spires de cuivre
    { shape: "torus", radius: 0.4, tube: 0.025, sides: 12, pos: [0, 0.62, 0.3], color: "glow" },
    { shape: "torus", radius: 0.4, tube: 0.025, sides: 12, pos: [0, 0.98, 0.3], color: "glow" },
    { shape: "box", size: [0.06, 0.5, 0.06], pos: [0.42, 0.8, 0.3], color: "metal", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.05, height: 0.3, pos: [0.42, 0.8, 0.3], color: "copper", mirror: true, fine: true },
    // second foret (tourne aussi) à l'avant gauche, sous une tête d'équipe
    { shape: "cylinder", sides: 12, radius: 0.2, height: 0.08, pos: [-0.62, 0.32, 0.62], color: "dark" },
    { shape: "cylinder", sides: 12, radius: 0.22, height: 0.02, pos: [-0.62, 0.37, 0.62], color: "glow" },
    { shape: "cone", sides: 6, radius: 0.15, height: 0.5, pos: [-0.62, 0.6, 0.62], rot: [180, 0, 0], color: "steel", pivot: "foret2" },
    { shape: "box", size: [0.3, 0.05, 0.05], pos: [-0.62, 0.7, 0.62], rot: [0, 0, 12], color: "dark", parent: "foret2" },
    { shape: "box", size: [0.05, 0.05, 0.24], pos: [-0.62, 0.55, 0.62], rot: [12, 0, 0], color: "dark", parent: "foret2" },
    { shape: "cylinder", sides: 12, radius: 0.16, height: 0.12, bevel: 0.02, pos: [-0.62, 0.92, 0.62], color: "faction" },
    { shape: "box", size: [0.05, 0.3, 0.05], pos: [-0.62, 0.71, 0.47], color: "metal", fine: true },
    { shape: "tube", radius: 0.03, sides: 6, path: [[-0.62, 0.98, 0.62], [-0.62, 1.05, 0.4], [-0.3, 1.05, 0.25]], bend: 0.08, color: "copper", fine: true },
  );
  return p;
}

/** Lot A : contour du bras (socle à pans coupés) des bras logistiques. */
const LOTA_SOCLE_BRAS = lotACarre(0.28, 0.06);

/**
 * Lot A : répartiteurs (1 x 1) — plateau d'acier, caisson à pans coupés (couleur `dessus`), rails latéraux
 * clairs, fente d'entrée à l'arrière ; `fleches` : couleur des flèches avant, gauche, droite (null : éteinte,
 * remplacée par un cache sombre ; false : absente). Moyeu, boulons et filets en pièces fines.
 */
function lotARepartiteur(dessus: Part["color"], fleches: (Part["color"] | null | false)[], petites = false): Part[] {
  const s: Vec3 = petites ? [0.16, 0.05, 0.18] : [0.22, 0.06, 0.25];
  const p: Part[] = [
    { shape: "box", size: [0.95, 0.12, 0.95], pos: [0, 0.06, 0], color: "metal" },
    { shape: "extrude", profile: lotACarre(0.72, 0.12), depth: 0.2, pos: [0, 0.2, 0], rot: [90, 0, 0], color: dessus },
    { shape: "box", size: [0.08, 0.18, 0.95], pos: [0.47, 0.1, 0], color: "light", mirror: true },
    { shape: "box", size: [0.4, 0.02, 0.12], pos: [0, 0.305, -0.28], color: "black" },
    // pièces fines : moyeu, boulons des coins, filets des rails, lèvre de la fente
    { shape: "cylinder", sides: 6, radius: 0.07, height: 0.03, pos: [0, 0.31, 0], color: "steel", fine: true },
    { shape: "box", size: [0.045, 0.02, 0.045], pos: [0.25, 0.305, 0.25], color: "steel", mirror: true, fine: true },
    { shape: "box", size: [0.045, 0.02, 0.045], pos: [0.25, 0.305, -0.25], color: "steel", mirror: true, fine: true },
    { shape: "box", size: [0.03, 0.02, 0.6], pos: [0.47, 0.2, 0], color: "glow", mirror: true, fine: true },
    { shape: "box", size: [0.44, 0.03, 0.03], pos: [0, 0.31, -0.35], color: "hazard", fine: true },
  ];
  const rots: Vec3[] = [[0, 0, 0], [0, -90, 0], [0, 90, 0]];
  const poss: Vec3[] = [[0, 0.33, 0.3], [-0.3, 0.33, 0], [0.3, 0.33, 0]];
  fleches.forEach((c, i) => {
    if (c === false) return;
    if (c) p.push({ shape: "wedge", size: i === 0 ? [0.22, 0.06, 0.25] : s, pos: poss[i], rot: rots[i], color: c });
    else p.push({ shape: "box", size: [0.06, 0.05, 0.24], pos: [poss[i][0], 0.32, poss[i][2]], color: "dark" });
  });
  return p;
}

/** Lot A : cheminée tournée (embase d'acier, fût sombre, lèvre évasée, braise au sommet) posée en (x, y, z). */
function lotACheminee(x: number, y: number, z: number, h: number, r: number, feu: Part["color"]): Part[] {
  return [
    { shape: "lathe", sides: 12, pos: [x, y, z], color: "steel", profile: [[0, 0], [lotAr(r + 0.07), 0], [lotAr(r + 0.07), 0.08], [lotAr(r + 0.02), 0.13], [0, 0.13]] },
    { shape: "lathe", sides: 12, pos: [x, lotAr(y + 0.12), z], color: "dark", profile: [[lotAr(r), 0], [lotAr(r * 0.82), lotAr(h - 0.1)], [lotAr(r * 1.08), lotAr(h - 0.04)], [lotAr(r * 1.08), h], [lotAr(r * 0.7), h], [lotAr(r * 0.7), lotAr(h - 0.03)], [0, lotAr(h - 0.03)]] },
    { shape: "cylinder", sides: 12, radius: lotAr(r * 0.72), height: 0.02, pos: [x, lotAr(y + 0.12 + h - 0.035), z], color: feu },
    { shape: "torus", radius: lotAr(r * 0.93), tube: 0.018, sides: 12, pos: [x, lotAr(y + 0.12 + h * 0.4), z], color: "metal", fine: true },
    { fumee: "noire", pos: [x, lotAr(y + 0.12 + h), z], radius: lotAr(r * 0.7) },
  ];
}

/**
 * Lot A : fonderie (2 x 2), niveaux 1 à 3. Four de briques sombre aux parois droites près du bord (trappes),
 * plinthe de béton, piliers d'angle clairs, gueule en arc à braise ambre et grille, toit d'équipe au centre
 * dégagé (icône de la recette), cheminée tournée. Niveau 2 : échangeurs ambrés sur les flancs, seconde
 * cheminée, soufflerie (pivot « rotor »). Niveau 3 : four à induction rehaussé, ailettes, bobines de cuivre
 * à cœur cyan aux coins du toit, haute cheminée.
 */
function lotAFonderie(n: 1 | 2 | 3): Part[] {
  const h = n === 3 ? 1.36 : 1.2; // hauteur du four
  const yc = lotAr(0.25 + h / 2);
  const top = lotAr(0.25 + h); // dessus du four
  const roof = lotAr(top + 0.07); // milieu du toit
  const mw = n === 1 ? 0.98 : 1.04; // largeur de la gueule
  const p: Part[] = [
    ...socle(2),
    ...filets(2, 2, n === 3),
    { shape: "bevel", size: [1.86, 0.12, 1.8], pos: [0, 0.31, -0.06], bevel: 0.03, color: "concrete" },
    { shape: "bevel", size: [1.76, h, 1.66], pos: [0, yc, -0.07], bevel: 0.05, color: "dark" },
    // assises de briques (lignes fines) et bandeaux d'acier sur les flancs et l'arrière
    { shape: "box", size: [1.79, 0.05, 1.5], pos: [0, lotAr(0.25 + h * 0.36), -0.07], color: "metal" },
    { shape: "box", size: [1.5, 0.05, 1.69], pos: [0, lotAr(0.25 + h * 0.36), -0.07], color: "metal" },
    ...lotARang(3, { shape: "box", size: [1.775, 0.012, 1.3], color: "black" }, [0, lotAr(0.25 + h * 0.55), -0.12], [0, lotAr(0.25 + h * 0.85), -0.12]),
    // piliers d'angle clairs (blindage), voyants
    { shape: "bevel", size: [0.34, lotAr(h - 0.14), 0.34], pos: [0.74, lotAr(yc - 0.06), 0.6], color: "light", mirror: true },
    { shape: "bevel", size: [0.34, lotAr(h - 0.14), 0.34], pos: [0.74, lotAr(yc - 0.06), -0.74], color: "light", mirror: true },
    { shape: "box", size: [0.08, 0.05, 0.03], pos: [0.74, lotAr(top - 0.1), 0.775], color: n === 3 ? "glow" : "amber", mirror: true },
    ...lotARang(3, { shape: "box", size: [0.35, 0.03, 0.02], color: "hazard" }, [0.74, 0.4, 0.775], [0.74, 0.56, 0.775]),
    ...lotARang(3, { shape: "box", size: [0.35, 0.03, 0.02], color: "hazard" }, [-0.74, 0.4, 0.775], [-0.74, 0.56, 0.775]),
    // gueule du four : arc clair, foyer noir, braise ambre, grille d'acier, seuil de danger, linteau
    { shape: "extrude", profile: lotAArche(mw, 0.5, 0.26), depth: 0.1, pos: [0, 0.31, 0.8], color: "light" },
    { shape: "extrude", profile: lotAArche(lotAr(mw - 0.18), 0.44, 0.2), depth: 0.1, pos: [0, 0.33, 0.81], color: "black" },
    // braise : elle bat au rythme de la recette (éclat à chaque lingot) et s'éteint quand le four s'arrête
    { shape: "extrude", profile: lotAArche(lotAr(mw - 0.3), 0.38, 0.14), depth: 0.02, pos: [0, 0.35, 0.86], color: "amber", pivot: "lueur|0.12#braise" },
    ...lotARang(5, { shape: "box", size: [0.025, 0.46, 0.025], color: "steel" }, [-0.26, 0.6, 0.875], [0.26, 0.6, 0.875]),
    { shape: "box", size: [lotAr(mw - 0.1), 0.04, 0.14], pos: [0, 0.33, 0.9], color: "hazard" },
    { shape: "bevel", size: [lotAr(mw + 0.08), 0.16, 0.22], pos: [0, lotAr(top - 0.05), 0.76], color: "light" },
    { shape: "box", size: [0.04, 0.04, 0.9], pos: [0.885, lotAr(top - 0.22), -0.12], color: "glow", mirror: true },
    // regards de flanc (braise derrière un hublot)
    { shape: "cylinder", sides: 10, radius: 0.08, height: 0.04, pos: [0.885, 0.5, -0.06], rot: [0, 0, 90], color: "steel", mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.05, height: 0.02, pos: [0.9, 0.5, -0.06], rot: [0, 0, 90], color: n === 3 ? "glow" : "amber", mirror: true },
    // toit aux couleurs de l'équipe (centre dégagé pour l'icône de la recette), rebord d'acier
    { shape: "bevel", size: [1.56, 0.14, 1.44], pos: [0, roof, -0.08], color: "faction" },
    { shape: "box", size: [1.6, 0.03, 0.03], pos: [0, lotAr(roof + 0.075), 0.645], color: "metal", fine: true },
    { shape: "box", size: [0.03, 0.03, 1.44], pos: [0.785, lotAr(roof + 0.075), -0.08], color: "metal", mirror: true, fine: true },
  ];
  const yt = lotAr(roof + 0.07); // dessus du toit
  if (n === 1) {
    p.push(
      // soufflet à l'avant gauche (caisson à ouïes qui se gonfle et se vide quand le four chauffe), tuyau de cuivre
      // vers la cheminée
      { use: "axe", pos: [-0.56, yt, 0.48], pivot: "va|e:1,1.9,1|f:0.8#soufflet" },
      { shape: "bevel", size: [0.3, 0.1, 0.26], pos: [-0.56, lotAr(yt + 0.05), 0.48], color: "metal", parent: "va|e:1,1.9,1|f:0.8#soufflet" },
      ...lotARang(4, { shape: "box", size: [0.24, 0.02, 0.025], color: "black", parent: "va|e:1,1.9,1|f:0.8#soufflet" }, [-0.56, lotAr(yt + 0.105), 0.39], [-0.56, lotAr(yt + 0.105), 0.57]),
      ...lotACheminee(0.54, yt, -0.56, 0.5, 0.17, "amber"),
      { shape: "box", size: [0.07, 0.05, 0.03], pos: [0.54, lotAr(yt + 0.3), -0.395], color: "amber" },
      { shape: "tube", radius: 0.03, sides: 6, path: [[0.36, lotAr(yt + 0.04), -0.56], [0.0, lotAr(yt + 0.04), -0.66], [-0.5, lotAr(yt + 0.04), -0.66], [-0.56, lotAr(yt + 0.04), 0.3]], bend: 0.1, color: "copper", fine: true },
    );
    return p;
  }
  if (n === 2) {
    p.push(
      // échangeurs de chaleur sur les flancs : caisson d'acier, ailettes ambrées, tuyaux de cuivre
      { shape: "bevel", size: [0.12, 0.7, 0.9], pos: [0.91, 0.8, -0.1], color: "metal", mirror: true },
      ...[0.22, -0.02, -0.26, -0.42].map((z, i): Part => ({ shape: "box", size: [0.03, 0.5, 0.04], pos: [0.975, 0.8, z], color: "amber", mirror: true, ...(i === 3 ? { fine: true } : {}) })),
      { shape: "tube", radius: 0.035, sides: 6, path: [[0.91, 1.15, 0.2], [0.91, 1.42, 0.2], [0.8, 1.55, 0.2]], bend: 0.08, color: "copper", mirror: true, fine: true },
      { shape: "box", size: [1.2, 0.03, 0.03], pos: [0, lotAr(yt + 0.01), 0.6], color: "amber" },
      // deux cheminées aux coins arrière
      ...lotACheminee(0.54, yt, -0.56, 0.62, 0.15, "amber"),
      ...lotACheminee(-0.54, yt, -0.56, 0.62, 0.15, "amber"),
      // soufflerie à l'avant gauche du toit : virole, rotor à pales (pivot « rotor »)
      { shape: "lathe", sides: 16, pos: [-0.5, 1.59, 0.42], color: "metal", profile: [[0.16, 0], [0.22, 0], [0.22, 0.13], [0.19, 0.15], [0.16, 0.15]] },
      { shape: "cylinder", sides: 12, radius: 0.16, height: 0.02, pos: [-0.5, 1.64, 0.42], color: "black" },
      { shape: "cylinder", sides: 6, radius: 0.05, height: 0.05, pos: [-0.5, 1.72, 0.42], color: "dark", pivot: "rotor" },
      ...[0, 120, 240].map((a): Part => ({ shape: "box", size: [0.3, 0.012, 0.06], pos: [-0.5, 1.71, 0.42], rot: [10, a, 0], color: "steel", parent: "rotor" })),
    );
    return p;
  }
  p.push(
    // ailettes de refroidissement sur les flancs
    ...[0.3, 0.06, -0.18, -0.42].map((z): Part => ({ shape: "box", size: [0.1, 0.9, 0.06], pos: [0.9, 0.86, z], color: "steel", mirror: true })),
    { shape: "box", size: [0.04, 0.04, 0.86], pos: [0.93, 1.33, -0.06], color: "glow", mirror: true },
    { shape: "box", size: [0.86, 0.04, 0.07], pos: [0, 0.45, 0.9], color: "glow" },
    // bobines d'induction aux trois coins libres : embase, cœur cyan, spires de cuivre, coiffe
    ...([[-0.56, 0.44], [0.56, 0.44], [-0.56, -0.62]] as const).flatMap(([x, z]): Part[] => [
      { shape: "lathe", sides: 12, pos: [x, yt, z], color: "steel", profile: [[0, 0], [0.17, 0], [0.17, 0.05], [0.12, 0.08], [0, 0.08]] },
      { shape: "cylinder", sides: 12, radius: 0.09, height: 0.36, pos: [x, lotAr(yt + 0.24), z], color: "glow" },
      { shape: "torus", radius: 0.12, tube: 0.03, sides: 12, pos: [x, lotAr(yt + 0.15), z], color: "copper" },
      { shape: "torus", radius: 0.12, tube: 0.03, sides: 12, pos: [x, lotAr(yt + 0.24), z], color: "copper" },
      { shape: "torus", radius: 0.12, tube: 0.03, sides: 12, pos: [x, lotAr(yt + 0.33), z], color: "copper", fine: true },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.05, bevel: 0.015, pos: [x, lotAr(yt + 0.43), z], color: "dark" },
    ]),
    { shape: "tube", radius: 0.025, sides: 5, path: [[-0.56, lotAr(yt + 0.03), 0.26], [-0.56, lotAr(yt + 0.03), -0.44]], color: "copper", fine: true },
    { shape: "tube", radius: 0.025, sides: 5, path: [[-0.38, lotAr(yt + 0.03), 0.44], [0.38, lotAr(yt + 0.03), 0.44]], color: "copper", fine: true },
    // haute cheminée dans le coin arrière droit
    ...lotACheminee(0.6, yt, -0.62, 0.8, 0.14, "glow"),
  );
  return p;
}

/**
 * Lot A : caisson commun des assembleurs (3 x 3) : parois droites près du bord (trappes), plinthe de béton,
 * piliers d'angle clairs cerclés de danger et coiffés d'un voyant (couleur `voyant`), cadre supérieur d'équipe,
 * sas d'entrée à rouleaux à l'avant, grilles d'aération sur les flancs et l'arrière, plateau de travail au
 * centre (dégagé pour l'icône de la recette).
 */
function lotACaisson(voyant: Part["color"]): Part[] {
  return [
    ...socle(3),
    ...filets(3),
    { shape: "bevel", size: [2.86, 0.1, 2.86], pos: [0, 0.3, 0], bevel: 0.03, color: "concrete" },
    { shape: "bevel", size: [2.78, 0.72, 2.78], pos: [0, 0.6, 0], bevel: 0.06, color: "dark" },
    // piliers d'angle
    { shape: "bevel", size: [0.62, 0.92, 0.62], pos: [1.1, 0.7, 1.1], color: "light", mirror: true },
    { shape: "bevel", size: [0.62, 0.92, 0.62], pos: [1.1, 0.7, -1.1], color: "light", mirror: true },
    { shape: "box", size: [0.64, 0.07, 0.64], pos: [1.1, 0.48, 1.1], color: "hazard", mirror: true },
    { shape: "box", size: [0.64, 0.07, 0.64], pos: [1.1, 0.48, -1.1], color: "hazard", mirror: true },
    { shape: "box", size: [0.4, 0.02, 0.4], pos: [-1.1, 1.165, -1.1], color: "steel", fine: true },
    { shape: "cylinder", sides: 10, radius: 0.07, height: 0.06, pos: [1.1, 1.19, 1.1], color: voyant, mirror: true },
    { shape: "cylinder", sides: 10, radius: 0.07, height: 0.06, pos: [1.1, 1.19, -1.1], color: voyant },
    // sas d'entrée avant : cadre clair, ouverture noire à rouleaux, filet cyan, voyants ambre
    { shape: "box", size: [1.16, 0.52, 0.04], pos: [0, 0.53, 1.4], color: "light" },
    { shape: "box", size: [0.96, 0.4, 0.04], pos: [0, 0.51, 1.41], color: "black" },
    ...lotARang(3, { shape: "cylinder", sides: 6, radius: 0.025, height: 0.92, rot: [0, 0, 90], color: "steel" }, [0, 0.36, 1.42], [0, 0.6, 1.42]),
    { shape: "box", size: [0.9, 0.04, 0.03], pos: [0, 0.83, 1.4], color: "glow" },
    { shape: "box", size: [0.1, 0.06, 0.03], pos: [0.66, 0.5, 1.4], color: "amber", mirror: true },
    // grilles d'aération : flancs (filet cyan au-dessus) et arrière
    { shape: "box", size: [0.04, 0.4, 1.2], pos: [1.39, 0.6, 0], color: "metal", mirror: true },
    ...lotARang(5, { shape: "box", size: [0.02, 0.03, 1.1], color: "black", mirror: true }, [1.41, 0.46, 0], [1.41, 0.74, 0]),
    { shape: "box", size: [0.03, 0.04, 0.8], pos: [1.4, 0.86, 0], color: "glow", mirror: true },
    { shape: "box", size: [1.2, 0.4, 0.04], pos: [0, 0.6, -1.39], color: "metal" },
    ...lotARang(5, { shape: "box", size: [1.1, 0.03, 0.02], color: "black" }, [0, 0.46, -1.41], [0, 0.74, -1.41]),
    // cadre supérieur d'équipe, plateau de travail à glissières
    { shape: "bevel", size: [2.4, 0.16, 0.4], pos: [0, 1.04, 1.05], color: "faction" },
    { shape: "bevel", size: [2.4, 0.16, 0.4], pos: [0, 1.04, -1.05], color: "faction" },
    { shape: "bevel", size: [0.4, 0.16, 1.7], pos: [1.05, 1.04, 0], color: "faction", mirror: true },
    { shape: "box", size: [1.8, 0.04, 1.8], pos: [0, 0.97, 0], color: "metal" },
    { shape: "box", size: [1.7, 0.025, 0.04], pos: [0, 1.0, 0.45], color: "steel", fine: true },
    { shape: "box", size: [1.7, 0.025, 0.04], pos: [0, 1.0, -0.45], color: "steel", fine: true },
    { shape: "box", size: [0.03, 0.02, 1.6], pos: [0.86, 1.125, 0], color: "glow", mirror: true, fine: true },
  ];
}

/**
 * Lot A : dépôt (2 x 2), niveaux 1 et 2. Conteneur blindé sombre aux parois droites près du bord (trappes),
 * tôle nervurée (pièces fines), rideau à lames à l'avant, blindages clairs aux coins, toit d'équipe à trappe
 * et anneaux de levage. Niveau 2 : étage de stockage à hublots, deux goulottes de sortie filtrée, toit plat
 * cerclé d'une rambarde (les objets filtrés s'y affichent).
 */
function lotADepot(n: 1 | 2): Part[] {
  const p: Part[] = [
    ...socle(2),
    ...filets(2),
    { shape: "bevel", size: [1.86, 0.08, 1.8], pos: [0, 0.29, -0.06], bevel: 0.025, color: "concrete" },
    { shape: "bevel", size: [1.82, 0.95, 1.7], pos: [0, 0.72, -0.07], color: "dark" },
    // tôle nervurée des flancs et de l'arrière
    ...lotARang(6, { shape: "box", size: [0.03, 0.62, 0.035], color: "metal", mirror: true }, [0.915, 0.62, -0.62], [0.915, 0.62, 0.42]),
    ...lotARang(6, { shape: "box", size: [0.035, 0.62, 0.03], color: "metal" }, [-0.55, 0.62, -0.925], [0.55, 0.62, -0.925]),
    // rideau à lames, cadre, filet cyan, voyants
    { shape: "bevel", size: [1.12, 0.84, 0.08], pos: [0, 0.68, 0.79], bevel: 0.025, color: "light" },
    { shape: "box", size: [0.96, 0.7, 0.04], pos: [0, 0.64, 0.83], color: "black" },
    // rideau : il s'enroule vers le haut quand du fret passe (dépôt en marche)
    { use: "axe", pos: [0, 0.97, 0.85], pivot: "ouvre|e:1,0.1,1#rideau" },
    { shape: "box", size: [0.92, 0.64, 0.02], pos: [0, 0.65, 0.85], color: "metal", parent: "ouvre|e:1,0.1,1#rideau" },
    ...lotARang(5, { shape: "box", size: [0.92, 0.035, 0.03], color: "dark", parent: "ouvre|e:1,0.1,1#rideau" }, [0, 0.38, 0.86], [0, 0.9, 0.86]),
    { shape: "box", size: [0.06, 0.66, 0.05], pos: [0.5, 0.64, 0.84], color: "steel", mirror: true },
    { shape: "box", size: [1.0, 0.04, 0.03], pos: [0, 1.09, 0.78], color: "glow" },
    { shape: "box", size: [0.9, 0.035, 0.1], pos: [0, 0.33, 0.9], color: "hazard" },
    // blindage clair aux coins supérieurs, panneaux latéraux à filet cyan
    { shape: "bevel", size: [0.4, 0.5, 0.4], pos: [0.73, 1.0, 0.62], color: "light", mirror: true },
    { shape: "bevel", size: [0.4, 0.5, 0.4], pos: [0.73, 1.0, -0.74], color: "light", mirror: true },
    { shape: "box", size: [0.04, 0.3, 0.7], pos: [0.92, 0.95, -0.07], color: "metal", mirror: true },
    { shape: "box", size: [0.03, 0.04, 0.6], pos: [0.94, 1.0, -0.07], color: "glow", mirror: true },
  ];
  if (n === 1) {
    p.push(
      { shape: "box", size: [0.08, 0.06, 0.03], pos: [0.62, 0.4, 0.8], color: "amber", mirror: true },
      // toit d'équipe, trappe claire, anneaux de levage, évent
      { shape: "bevel", size: [1.16, 0.14, 1.36], pos: [0, 1.26, -0.07], color: "faction" },
      { shape: "bevel", size: [0.56, 0.12, 0.38], pos: [0, 1.38, -0.07], color: "light" },
      { shape: "box", size: [0.3, 0.06, 0.4], pos: [0, 1.45, -0.07], color: "dark" },
      ...lotARang(3, { shape: "box", size: [0.26, 0.015, 0.03], color: "black" }, [0, 1.485, -0.2], [0, 1.485, 0.06]),
      { shape: "torus", radius: 0.05, tube: 0.014, sides: 8, pos: [0.4, 1.36, 0.45], rot: [90, 0, 0], color: "steel", mirror: true, fine: true },
      { shape: "torus", radius: 0.05, tube: 0.014, sides: 8, pos: [0.4, 1.36, -0.59], rot: [90, 0, 0], color: "steel", mirror: true, fine: true },
    );
    return p;
  }
  p.push(
    // goulottes de sortie filtrée de part et d'autre du rideau
    { shape: "extrude", profile: [[-0.12, 0], [0.12, 0], [0.12, 0.42], [0.06, 0.5], [-0.12, 0.5]], depth: 0.24, pos: [0.71, 0.3, 0.81], rot: [0, -90, 0], color: "light", mirror: true },
    { shape: "box", size: [0.16, 0.05, 0.04], pos: [0.71, 0.42, 0.94], color: "amber", mirror: true },
    { shape: "box", size: [0.16, 0.05, 0.04], pos: [0.71, 0.66, 0.94], color: "glow", mirror: true },
    // ceinture entre les deux étages
    { shape: "bevel", size: [1.9, 0.14, 1.78], pos: [0, 1.24, -0.07], color: "metal" },
    { shape: "box", size: [1.6, 0.05, 0.03], pos: [0, 1.24, 0.825], color: "amber" },
    // étage de stockage, hublots lumineux, nervures, blindages
    { shape: "bevel", size: [1.72, 0.86, 1.6], pos: [0, 1.74, -0.07], color: "dark" },
    { shape: "bevel", size: [0.36, 0.6, 0.36], pos: [0.74, 1.72, 0.6], color: "light", mirror: true },
    { shape: "bevel", size: [0.36, 0.6, 0.36], pos: [0.74, 1.72, -0.74], color: "light", mirror: true },
    ...[-0.26, 0.26].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.04, pos: [x, 1.78, 0.73], rot: [90, 0, 0], color: "steel" },
      { shape: "cylinder", sides: 12, radius: 0.1, height: 0.03, pos: [x, 1.78, 0.745], rot: [90, 0, 0], color: "glow" },
    ]),
    { shape: "box", size: [0.04, 0.6, 1.1], pos: [0.87, 1.74, -0.07], color: "metal", mirror: true },
    { shape: "box", size: [0.03, 0.04, 0.9], pos: [0.89, 1.98, -0.07], color: "glow", mirror: true },
    ...lotARang(4, { shape: "box", size: [0.02, 0.4, 0.03], color: "dark", mirror: true }, [0.89, 1.68, -0.47], [0.89, 1.68, 0.33]),
    // toit plat d'équipe et rambarde (montants ambre)
    { shape: "bevel", size: [1.78, 0.12, 1.62], pos: [0, 2.23, -0.07], color: "faction" },
    { shape: "box", size: [1.7, 0.1, 0.04], pos: [0, 2.36, 0.7], color: "metal" },
    { shape: "box", size: [1.7, 0.1, 0.04], pos: [0, 2.36, -0.84], color: "metal" },
    { shape: "box", size: [0.04, 0.1, 1.5], pos: [0.85, 2.36, -0.07], color: "metal", mirror: true },
    { shape: "box", size: [0.12, 0.22, 0.12], pos: [0.78, 2.4, 0.64], color: "amber", mirror: true },
    { shape: "box", size: [0.1, 0.18, 0.1], pos: [0.79, 2.38, -0.78], color: "metal", mirror: true, fine: true },
  );
  return p;
}

/**
 * Générateur principal (3 × 3) : halle à murs d'équipe où repose une grande turbine tournée, cuve
 * d'hydrocarbure à jauge ambre, deux cheminées évasées, transformateur, et un mât émetteur haubané (sa grande
 * zone d'alimentation). Niveau 2 (zone agrandie) : mât rehaussé à cinq anneaux, couronne d'émetteurs
 * lumineux, plateforme cerclée d'une bande de danger et quatre antennes relais aux coins.
 */
function generateurPrincipal(n: 1 | 2): Part[] {
  return [
    ...socle(3),
    ...filets(3),
    // halle : plancher, murs sombres à chaperon d'équipe, filet
    { shape: "box", size: [1.3,0.12,2.2], pos: [-0.65,0.31,0.1], color: "concrete" },
    { shape: "bevel", size: [0.22,0.9,2.2], pos: [-1.19,0.7,0.1], bevel: 0.04, color: "dark" },
    { shape: "bevel", size: [0.22,0.9,2.2], pos: [-0.11,0.7,0.1], bevel: 0.04, color: "dark" },
    { shape: "extrude", profile: [[-0.14,0],[0.14,0],[0.14,0.06],[0.02,0.16],[-0.14,0.16]], depth: 2.2, bevel: 0.015, pos: [-1.19,1.15,0.1], color: "faction" },
    { shape: "extrude", profile: [[-0.14,0],[0.14,0],[0.14,0.16],[-0.02,0.16],[-0.14,0.06]], depth: 2.2, bevel: 0.015, pos: [-0.11,1.15,0.1], color: "faction" },
    { shape: "box", size: [0.03,0.06,1.8], pos: [-1.31,0.6,0.1], color: "glow" },
    ...[-0.6, 0.1, 0.8].map((z): Part => ({ shape: "box", size: [0.04,0.8,0.08], pos: [-1.31,0.7,z], color: "light", fine: true })),
    // turbine : carter tourné, cerclages, prise d'air à hélice
    { shape: "lathe", sides: 16, pos: [-0.65,1.0,0.1], rot: [90,0,0], color: "light", profile: [[0,-1.0],[0.22,-0.98],[0.36,-0.88],[0.44,-0.74],[0.46,-0.6],[0.46,0.9],[0.5,0.95],[0.5,1.12],[0.46,1.18],[0.42,1.18],[0.42,1.08],[0,1.08]] },
    ...[-0.3, 0.3].map((z): Part => ({ shape: "cylinder", sides: 16, radius: 0.47, height: 0.08, pos: [-0.65,1.0,z], rot: [90,0,0], color: "dark" })),
    ...[-0.6, 0.0, 0.6].map((z): Part => ({ shape: "torus", radius: 0.46, tube: 0.02, sides: 16, pos: [-0.65,1.0,z], rot: [90,0,0], color: "steel", fine: true })),
    { shape: "box", size: [0.04,0.03,1.3], pos: [-0.65,1.465,0.0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.42, height: 0.02, pos: [-0.65,1.0,1.19], rot: [90,0,0], color: "black" },
    { use: "axe", pos: [-0.65,1.0,1.23], pivot: "tourne|z,1.2#turbine" },
    ...[10, 55, 100, 145].map((a): Part => ({ shape: "box", size: [0.76,0.08,0.015], pos: [-0.65,1.0,1.23], rot: [0,0,a], color: "steel", parent: "tourne|z,1.2#turbine" })),
    { shape: "cone", sides: 10, radius: 0.1, height: 0.14, pos: [-0.65,1.0,1.27], rot: [90,0,0], color: "steel", parent: "tourne|z,1.2#turbine" },
    { shape: "box", size: [0.05,0.05,0.03], pos: [-0.65,1.0,1.345], color: "amber" },
    // cuve d'hydrocarbure à l'arrière droite : bandeau d'équipe, jauge ambre, échelle, rambarde
    { use: "cuve", pos: [0.85,0.25,-0.8], scale: [0.84,1.15,0.84] },
    { shape: "cylinder", sides: 16, radius: 0.43, height: 0.14, pos: [0.85,0.95,-0.8], color: "faction" },
    { shape: "cylinder", sides: 16, radius: 0.45, height: 0.08, bevel: 0.02, pos: [0.85,0.33,-0.8], color: "dark" },
    { shape: "box", size: [0.06,0.5,0.03], pos: [0.85,0.62,-0.37], color: "amber" },
    { shape: "box", size: [0.1,0.56,0.02], pos: [0.85,0.62,-0.38], color: "dark" },
    { use: "echelle", pos: [1.27,0.33,-0.8], rot: [0,90,0], scale: [1,0.95,1] },
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.06, pos: [0.85,1.41,-0.8], color: "steel" },
    // deux cheminées évasées à bague lumineuse
    { shape: "lathe", sides: 12, pos: [-1.1,0,-1.22], color: "steel", profile: [[0.17,0.25],[0.17,0.36],[0.13,0.42],[0.12,2.23],[0.16,2.3],[0.16,2.42],[0.11,2.42],[0.11,2.3]] },
    { shape: "cylinder", sides: 12, radius: 0.125, height: 0.06, pos: [-1.1,1.95,-1.22], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.13, height: 0.16, pos: [-1.1,1.3,-1.22], color: "faction" },
    { shape: "lathe", sides: 12, pos: [-0.72,0,-1.22], color: "steel", profile: [[0.15,0.25],[0.15,0.36],[0.11,0.42],[0.1,1.93],[0.14,2.0],[0.14,2.12],[0.09,2.12],[0.09,2.0]] },
    { shape: "cylinder", sides: 12, radius: 0.105, height: 0.06, pos: [-0.72,1.7,-1.22], color: "glow" },
    { shape: "cylinder", sides: 12, radius: 0.11, height: 0.14, pos: [-0.72,1.1,-1.22], color: "faction" },
    ...[[-1.1,2.38],[-0.72,2.08]].map(([x, y]): Part => ({ shape: "cylinder", sides: 6, radius: 0.1, height: 0.02, pos: [x,y,-1.22], color: "black" })),
    { fumee: "noire", pos: [-1.1,2.42,-1.22], radius: 0.11 },
    { fumee: "noire", pos: [-0.72,2.12,-1.22], radius: 0.09 },
    ...(n === 1 ? mastN1() : mastN2()),
    // transformateur à l'avant droit, ailettes, écran
    { shape: "bevel", size: [0.9,0.34,0.36], pos: [0.65,0.42,1.2], bevel: 0.04, color: "light" },
    { shape: "box", size: [0.8,0.03,0.28], pos: [0.65,0.6,1.2], color: "faction" },
    ...[0.35, 0.5, 0.65, 0.8, 0.95].map((x): Part => ({ shape: "box", size: [0.03,0.26,0.38], pos: [x,0.42,1.2], color: "metal", fine: true })),
    { shape: "box", size: [0.3,0.1,0.01], pos: [0.45,0.45,1.385], color: "glow" },
    // conduite cuve → halle (cuivre, brides, vanne), câble halle → mât
    { shape: "tube", radius: 0.06, path: [[0.43,0.5,-0.8],[0.15,0.5,-0.8],[0.0,0.5,-0.62]], bend: 0.12, color: "copper" },
    { shape: "torus", radius: 0.075, tube: 0.018, sides: 10, pos: [0.3,0.5,-0.8], rot: [0,0,90], color: "steel", fine: true },
    { use: "vanne", pos: [0.2,0.55,-0.8] },
    { shape: "tube", radius: 0.05, path: [[0.0,0.9,0.4],[0.2,0.75,0.5],[0.4,0.6,0.55]], bend: 0.1, color: "rubber" },
    { shape: "box", size: [0.1,0.06,0.03], pos: [0.3,0.4,1.49], color: "amber", mirror: true },
    ...finitionsGenerateur(),
  ];
}

function mastN1(): Part[] {
  return [
    // mât émetteur : embase claire, fût effilé, anneaux lumineux à rayons, haubans, coiffe d'équipe et feu
    { shape: "bevel", size: [0.7,0.4,0.7], pos: [0.75,0.45,0.55], bevel: 0.06, color: "light" },
    { shape: "box", size: [0.5,0.06,0.5], pos: [0.75,0.67,0.55], color: "faction" },
    { shape: "lathe", sides: 10, pos: [0.75,0.65,0.55], color: "steel", profile: [[0.15,0],[0.15,0.1],[0.11,0.16],[0.06,2.15],[0,2.15]] },
    ...[[1.3,0.34],[1.85,0.26],[2.35,0.18]].map(([y, r]): Part => ({ shape: "torus", radius: r, tube: 0.03, sides: 12, pos: [0.75,y,0.55], color: "glow" })),
    ...[[1.3,0.34],[1.85,0.26],[2.35,0.18]].flatMap(([y, r]): Part[] => [0, 90].map((a): Part => ({ shape: "box", size: [r * 2,0.02,0.02], pos: [0.75,y,0.55], rot: [0,a + 45,0], color: "steel", fine: true }))),
    ...[[0.42,0.22],[1.08,0.22],[0.42,0.88],[1.08,0.88]].map(([x, z]): Part => ({ shape: "tube", radius: 0.008, sides: 4, path: [[x,0.66,z],[0.75,2.1,0.55]], color: "dark", fine: true })),
    { shape: "cone", sides: 8, radius: 0.14, height: 0.3, pos: [0.75,2.95,0.55], color: "faction" },
    { shape: "sphere", radius: 0.08, pos: [0.75,3.14,0.55], color: "amber" },
  ];
}

// mât du niveau 2 : embase élargie à bande de danger, fût plus haut à cinq anneaux lumineux, couronne de
// quatre bras émetteurs à pointe lumineuse, haubans, coiffe d'équipe et feu ; antennes relais aux coins
function mastN2(): Part[] {
  const rings: [number, number][] = [[1.25,0.4],[1.7,0.34],[2.15,0.28],[2.6,0.23],[3.05,0.18]];
  return [
    { shape: "bevel", size: [0.76,0.44,0.76], pos: [0.75,0.47,0.55], bevel: 0.06, color: "light" },
    { shape: "box", size: [0.8,0.05,0.8], pos: [0.75,0.71,0.55], color: "hazard" },
    { shape: "box", size: [0.56,0.06,0.56], pos: [0.75,0.74,0.55], color: "faction" },
    { shape: "lathe", sides: 10, pos: [0.75,0.7,0.55], color: "steel", profile: [[0.17,0],[0.17,0.1],[0.13,0.16],[0.06,2.85],[0,2.85]] },
    ...rings.map(([y, r]): Part => ({ shape: "torus", radius: r, tube: 0.03, sides: 12, pos: [0.75,y,0.55], color: "glow" })),
    ...rings.flatMap(([y, r]): Part[] => [0, 90].map((a): Part => ({ shape: "box", size: [r * 2,0.02,0.02], pos: [0.75,y,0.55], rot: [0,a + 45,0], color: "steel", fine: true }))),
    ...[[0.4,0.2],[1.1,0.2],[0.4,0.9],[1.1,0.9]].map(([x, z]): Part => ({ shape: "tube", radius: 0.008, sides: 4, path: [[x,0.74,z],[0.75,2.8,0.55]], color: "dark", fine: true })),
    // couronne : quatre bras émetteurs, pointes lumineuses
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.1, pos: [0.75,3.35,0.55], color: "dark" },
    ...[0, 90, 180, 270].flatMap((a): Part[] => {
      const dx = 0.32 * Math.cos((a * Math.PI) / 180);
      const dz = 0.32 * Math.sin((a * Math.PI) / 180);
      return [
        { shape: "box", size: [0.6,0.035,0.035], pos: [0.75,3.35,0.55], rot: [0,a,0], color: "steel" },
        { shape: "sphere", radius: 0.055, pos: [0.75 + dx,3.35,0.55 + dz], color: "glow" },
      ];
    }),
    { shape: "cone", sides: 8, radius: 0.14, height: 0.32, pos: [0.75,3.56,0.55], color: "faction" },
    { shape: "sphere", radius: 0.08, pos: [0.75,3.76,0.55], color: "amber" },
    // antennes relais aux quatre coins : pied d'équipe, tige, feu lumineux
    ...[[-1.4,-1.4],[1.4,-1.4],[-1.4,1.4],[1.4,1.4]].flatMap(([x, z]): Part[] => [
      { shape: "cylinder", sides: 6, radius: 0.07, height: 0.12, pos: [x,0.31,z], color: "faction" },
      { shape: "cylinder", sides: 6, radius: 0.022, height: 0.8, pos: [x,0.77,z], color: "steel", fine: true },
      { shape: "torus", radius: 0.06, tube: 0.012, sides: 8, pos: [x,0.95,z], color: "glow", fine: true },
      { shape: "sphere", radius: 0.04, pos: [x,1.19,z], color: "glow" },
    ]),
  ];
}

// ---------------------------------------------------------------------------------------------
// Finitions des bâtiments clés des Industriels (usines, générateur principal, tourelles lourdes) : persiennes,
// treillis, couronnes dentées, conduites, réservoirs, rivets. Les trappes se posent sur les parois à 0,1 à 0,5 case
// du sol, face à chaque case de bord : ce qui est ajouté sur les murs extérieurs reste plus haut, ou entre deux cases.
// ---------------------------------------------------------------------------------------------

/**
 * Lanterneau : persiennes à plat sur la facette `k` (de 0 à n - 1, depuis le pied) d'une voûte `arc(rx, ry, 0, n)`
 * posée en (x0, y0), du côté `s` ; `w` le long de la pente, `l` le long de z, centré en `z`.
 */
function lanterneau(x0: number, y0: number, rx: number, ry: number, n: number, k: number, s: 1 | -1, z: number, w: number, l: number): Part[] {
  const a0 = (k / n) * Math.PI;
  const a1 = ((k + 1) / n) * Math.PI;
  const p0 = [rx * Math.cos(a0), ry * Math.sin(a0)];
  const p1 = [rx * Math.cos(a1), ry * Math.sin(a1)];
  const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const nx = (p1[1] - p0[1]) / tl;
  const ny = (p0[0] - p1[0]) / tl;
  const b = (Math.atan2(nx, ny) * 180) / Math.PI;
  const pos: Vec3 = [lotAr(x0 + s * ((p0[0] + p1[0]) / 2 + nx * 0.008)), lotAr(y0 + (p0[1] + p1[1]) / 2 + ny * 0.008), z];
  return aeration(pos, [w, l, 0.04], 4, [-90, lotAr(s * b), 0]);
}

/** Réservoir couché en capsule le long de z, sur deux berceaux, bande d'équipe et rivets (fins). */
function capsuleCouchee(x: number, y: number, z: number, r: number, l: number, extra: Partial<Part> = {}): Part[] {
  return [
    { shape: "capsule", radius: r, height: l, sides: 12, pos: [x, y, z], rot: [90, 0, 0], color: "light", ...extra },
    { shape: "cylinder", sides: 12, radius: lotAr(r * 1.04), height: lotAr(l * 0.12), pos: [x, y, z], rot: [90, 0, 0], color: "faction", ...extra },
    ...[-1, 1].map((s): Part => ({ shape: "bevel", size: [lotAr(r * 2.1), lotAr(y - 0.25), 0.07], pos: [x, lotAr((y + 0.25) / 2 - r * 0.25), lotAr(z + s * l * 0.3)], bevel: 0.015, color: "dark", ...extra })),
    ...[-1, 1].map((s): Part => ({ shape: "torus", radius: lotAr(r * 1.01), tube: 0.012, sides: 12, pos: [x, y, lotAr(z + s * l * 0.3)], rot: [90, 0, 0], color: "steel", fine: true, ...extra })),
  ];
}

/** Mât d'éclairage en treillis (section triangulaire) posé en (x, z), projecteur tourné de `yaw` degrés. */
function matEclairage(x: number, z: number, h: number, yaw: number, extra: Partial<Part> = {}): Part[] {
  const dz = lotAr(-0.07 * Math.cos((yaw * Math.PI) / 180));
  const dx = lotAr(-0.07 * Math.sin((yaw * Math.PI) / 180));
  return [
    { shape: "box", size: [0.26, 0.05, 0.26], pos: [x, 0.275, z], color: "concrete", ...extra },
    { shape: "truss", size: [0.15, 0.15, h], sides: 3, count: Math.round(h / 0.22), radius: 0.011, pos: [x, lotAr(0.3 + h / 2), z], rot: [-90, 0, 0], color: "steel", ...extra },
    { shape: "bevel", size: [0.26, 0.1, 0.1], pos: [x, lotAr(0.36 + h), z], rot: [0, yaw, 0], bevel: 0.02, color: "dark", ...extra },
    { shape: "box", size: [0.21, 0.06, 0.02], pos: [lotAr(x + dx * 0.75), lotAr(0.35 + h), lotAr(z + dz * 0.75)], rot: [0, yaw, 0], color: "glow", ...extra },
    { shape: "box", size: [0.02, 0.06, 0.02], pos: [x, lotAr(0.44 + h), z], color: "amber", fine: true, ...extra },
  ];
}

/** Isolateur de porcelaine à ailettes (pièce tournée, ~110 triangles) posé en `pos`, haut de `h`. */
function isolateur(pos: Vec3, h: number, extra: Partial<Part> = {}): Part {
  const p: [number, number][] = [[0.045, 0], [0.045, 0.03]];
  for (let i = 0; i < 3; i++) p.push([0.075, lotAr(0.05 + i * 0.045)], [0.035, lotAr(0.07 + i * 0.045)]);
  p.push([0.03, h], [0, h]);
  return { shape: "lathe", sides: 8, pos, color: "light", profile: p, ...extra };
}


/**
 * Vantaux du portail de l'usine terrestre : deux portes à lames (gonds en x = ±1), fermées dans le plan z = 1,6 ; pivots
 * « porte|… » qui s'ouvrent de 100° vers l'extérieur quand une unité sort (render/sorties.ts).
 */
function vantauxUsine(): Part[] {
  return ([-1, 1] as const).flatMap((s): Part[] => {
    const pv = s < 0 ? "porte|r:y,-100#vantail_g" : "porte|r:y,100#vantail_d";
    const cx = -s * 0.5 + s * 1.0;
    return [
      { shape: "cylinder", sides: 6, radius: 0.035, height: 1.5, pos: [s * 0.99, 1.02, 1.6], color: "steel", pivot: pv },
      { shape: "box", size: [0.98, 1.55, 0.05], pos: [cx, 1.02, 1.6], color: "black", parent: pv },
      ...[0.45, 0.7, 0.95, 1.2, 1.45].map((y): Part => ({ shape: "box", size: [0.94, 0.04, 0.04], pos: [cx, y, 1.64], color: "metal", parent: pv, fine: true })),
      { shape: "box", size: [0.04, 1.4, 0.03], pos: [s * 0.03, 1.0, 1.64], color: "amber", parent: pv },
    ];
  });
}

/** Usine terrestre : persiennes des murs et de la voûte, réservoirs latéraux, mâts d'éclairage, conduites, rivets. */
function finitionsUsineTerre(): Part[] {
  return [
    // persiennes hautes des murs latéraux (entre deux cases de trappes) et du mur arrière
    ...aeration([1.912, 0.86, -1.1], [0.4, 0.34, 0.05], 4, [0, 90, 0], "metal", { mirror: true }),
    ...aeration([0.88, 0.86, -2.062], [0.6, 0.34, 0.05], 5, [0, 180, 0], "metal", { mirror: true }),
    // lanterneaux à persiennes sur les flancs de la voûte, entre les arcs
    ...[-1.35, -0.35, 0.65].flatMap((z) => [1, -1].flatMap((s) => lanterneau(0, 1.24, 1.85, 0.95, 9, 2, s as 1 | -1, z, 0.42, 0.62))),
    // réservoirs couchés en capsule le long des murs latéraux (entre deux cases de trappes)
    ...capsuleCouchee(2.2, 0.47, -0.9, 0.17, 0.85, { mirror: true }),
    // mâts d'éclairage en treillis aux angles avant, projecteurs tournés vers le parvis
    ...matEclairage(2.28, 2.28, 1.55, -135, { mirror: true }),
    // conduites de cuivre le long du mur droit vers la machinerie arrière, colliers
    ...faisceau([[2.0, 0.97, 0.12], [2.0, 0.97, -1.95], [1.85, 0.97, -2.12], [1.5, 0.97, -2.12]], 2, 0.028, 0.08, [0, 1, 0], "copper", { bend: 0.1 }),
    ...[-0.5, -1.2].map((z): Part => ({ shape: "box", size: [0.1, 0.22, 0.05], pos: [1.96, 1.0, z], color: "dark", fine: true })),
    // rivets des piliers du portail
    ...[1.09, 1.31].flatMap((x) => boulons([x, 0.45, 1.785], [x, 1.9, 1.785], 7, "z", 0.02, { mirror: true })),
    // antenne sur le module de ventilation
    ...antenne([-2.3, 1.35, 1.62], 0.7),
  ];
}

/** Avion de décor de l'usine aérienne : sur un ascenseur, il s'enfonce sous la dalle quand un appareil sort. */
const AVION_USINE = "porte|t:0,-1.1,0#avion";

/**
 * Rideau du portail du hangar de l'usine aérienne : cinq lames (pivots « porte|… ») qui montent se ranger dans le
 * linteau quand un appareil sort, la plus basse de plus loin (rideau qui se lève).
 */
function rideauHangar(): Part[] {
  return [0, 1, 2, 3, 4].flatMap((i): Part[] => {
    const y = lotAr(0.36 + i * 0.19);
    const pv = `porte|t:0,${lotAr(1.37 - y)},0#rideau${i}`;
    const out: Part[] = [{ shape: "box", size: [1.14,0.18,0.05], pos: [1.3,y,1.9], color: "black", pivot: pv }];
    if (i < 4) out.push({ shape: "box", size: [1.1,0.035,0.04], pos: [1.3,lotAr(y + 0.085),1.94], color: "metal", parent: pv, fine: true });
    return out;
  });
}

/** Usine aérienne : lanterneaux du hangar, pylône en treillis, faisceau de la tour, contrefiches de la vigie, joints de la piste. */
function finitionsUsineAir(): Part[] {
  return [
    // lanterneaux à persiennes sur les flancs de la voûte du hangar
    ...[0.375, 1.025].flatMap((z) => [1, -1].flatMap((s) => lanterneau(1.3, 0.87, 0.95, 0.46, 9, 2, s as 1 | -1, z, 0.22, 0.46))),
    // joints des dalles de la piste
    joints([-1.88, 0.352, -2.0], [-0.12, 0.352, -2.0], 8, [0, 0, 0.55]),
    // missiles sous les ailes de l'avion
    ...[-0.55, 0.55].flatMap((dx): Part[] => [
      { shape: "cylinder", sides: 6, radius: 0.025, height: 0.34, pos: [-1.0 + dx, 0.52, -0.05], rot: [90, 0, 0], color: "light", fine: true, parent: AVION_USINE },
      { shape: "cone", sides: 6, radius: 0.025, height: 0.06, pos: [-1.0 + dx, 0.52, 0.15], rot: [90, 0, 0], color: "red", fine: true, parent: AVION_USINE },
    ]),
    // flexible d'avitaillement des réservoirs vers l'avion (il descend avec lui)
    cable([[0.48, 0.42, -0.24], [0.2, 0.37, -0.3], [-0.6, 0.37, -0.32], [-0.84, 0.5, -0.32]], 0.022, "rubber", { parent: AVION_USINE }),
    // pylône radio en treillis à l'angle arrière droit, antenne au sommet
    { shape: "box", size: [0.26, 0.05, 0.26], pos: [2.3, 0.275, -2.3], color: "concrete" },
    { shape: "truss", size: [0.16, 0.16, 2.3], sides: 3, count: 10, radius: 0.011, pos: [2.3, 1.45, -2.3], rot: [-90, 0, 0], color: "steel" },
    ...antenne([2.3, 2.6, -2.3], 0.6),
    // tour : faisceau de câbles au dos du fût, contrefiches sous la vigie, antenne sur le toit
    ...faisceau([[1.4, 0.7, -1.865], [1.4, 2.38, -1.865]], 3, 0.022, 0.06, [1, 0, 0], "rubber"),
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => {
      const s = Math.sin((a * Math.PI) / 180);
      const c = Math.cos((a * Math.PI) / 180);
      return { shape: "tube", radius: 0.018, sides: 4, path: [[lotAr(1.4 + 0.43 * s), 2.0, lotAr(-1.4 + 0.43 * c)], [lotAr(1.4 + 0.66 * s), 2.4, lotAr(-1.4 + 0.66 * c)]], color: "steel", fine: a % 90 !== 0 };
    }),
    ...antenne([1.6, 2.93, -1.1], 0.45),
    // persiennes de l'embase de la tour et du fond du hangar (entre deux cases de trappes)
    ...aeration([1.1, 0.47, -2.162], [0.4, 0.2, 0.04], 3, [0, 180, 0]),
    ...aeration([2.162, 0.47, -1.0], [0.4, 0.2, 0.04], 3, [0, 90, 0]),
    ...[1.6, 2.05].flatMap((x) => aeration([x, 0.56, -0.112], [0.34, 0.24, 0.04], 3, [0, 180, 0])),
    // portique d'entretien en treillis au-dessus de la piste, palan et flexible, feux
    ...[-2.05, 0.05].map((x): Part => ({ shape: "truss", size: [0.14, 0.14, 1.15], count: 5, radius: 0.012, pos: [x, 0.905, -1.3], rot: [-90, 0, 0], color: "steel" })),
    { shape: "truss", size: [0.14, 0.16, 2.24], count: 9, radius: 0.012, pos: [-1.0, 1.55, -1.3], rot: [0, 90, 0], color: "faction" },
    ...[-2.05, 0.05].map((x): Part => ({ shape: "box", size: [0.2, 0.05, 0.2], pos: [x, 0.355, -1.3], color: "dark" })),
    { shape: "bevel", size: [0.2, 0.12, 0.18], pos: [-1.0, 1.41, -1.3], bevel: 0.02, color: "hazard" },
    cable([[-1.0, 1.35, -1.3], [-1.0, 0.95, -1.2], [-1.0, 0.8, -0.95]], 0.02),
    ...[-2.05, 0.05].map((x): Part => ({ shape: "sphere", radius: 0.035, pos: [x, 1.66, -1.3], color: "amber", fine: true })),
    // groupe de parc au bord de la piste, câble vers l'avion
    ...caisse([-1.75, 0.43, 0.6], [0.22, 0.16, 0.3], "light"),
    cable([[-1.64, 0.42, 0.6], [-1.3, 0.37, 0.45], [-1.12, 0.55, 0.3]], 0.015, "rubber", { parent: AVION_USINE }),
  ];
}

/** Coque en chantier de l'usine navale : elle s'enfonce sous l'eau quand un navire neuf sort de la cale. */
const COQUE_USINE = "porte|t:0,-1.25,0#coque";

/** Usine navale : flèches des grues en treillis, couronnes d'orientation, persiennes des quais, réservoirs, rivets. */
function finitionsUsineNavale(): Part[] {
  return [
    // flèches des grues en treillis (remplacent les poutres pleines), couronne dentée d'orientation
    { shape: "truss", size: [0.26, 0.22, 1.5], count: 6, radius: 0.016, pos: [1.4, 2.35, -0.8], rot: [0, 90, 0], color: "dark", mirror: true },
    { shape: "box", size: [1.5, 0.02, 0.06], pos: [1.4, 2.47, -0.8], color: "steel", mirror: true, fine: true },
    { shape: "gear", radius: 0.31, inner: 0.2, height: 0.05, count: 20, tooth: 0.035, pos: [1.95, 2.215, -0.8], color: "dark", mirror: true },
    // persiennes des quais : côté bassin, et côté extérieur entre deux cases de trappes
    ...[-0.3, 0.7, 1.6].flatMap((z) => aeration([1.465, 0.62, z], [0.36, 0.24, 0.05], 3, [0, -90, 0], "metal", { mirror: true })),
    ...[-0.88, 0.88].flatMap((z) => aeration([2.435, 0.62, z], [0.5, 0.26, 0.05], 3, [0, 90, 0], "metal", { mirror: true })),
    // rivets du couronnement des quais
    ...boulons([2.32, 1.205, -2.1], [2.32, 1.205, 2.1], 12, "y", 0.022, { mirror: true }),
    // réservoirs couchés sur le fond du bassin, conduite vers le poste de commande
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "capsule", radius: 0.14, height: 0.6, sides: 12, pos: [s * 1.05, 1.36, -1.95], rot: [0, 0, 90], color: "light" },
      { shape: "cylinder", sides: 12, radius: 0.145, height: 0.07, pos: [s * 1.05, 1.36, -1.95], rot: [0, 0, 90], color: "faction" },
      ...[0.88, 1.22].map((x): Part => ({ shape: "bevel", size: [0.06, 0.12, 0.3], pos: [s * x, 1.26, -1.95], bevel: 0.015, color: "dark" })),
      cable([[s * 0.75, 1.36, -1.95], [s * 0.62, 1.4, -1.95]], 0.03, "copper"),
    ]),
    // projecteurs des têtes de quai, antenne sur le fond du bassin
    ...phare([2.28, 1.28, 2.25], 0.045, 1, "glow", { mirror: true }),
    ...antenne([-0.8, 1.2, -2.3], 0.8),
  ];
}

/** Générateur principal : persiennes de la halle, pont roulant sur la turbine, aéroréfrigérant, isolateurs, conduites. */
function finitionsGenerateur(): Part[] {
  const fl = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
  return [
    // persiennes de la halle : mur extérieur (gauche) et mur côté mât
    ...[-0.25, 0.45].flatMap((z) => aeration([-1.31, 0.86, z], [0.3, 0.28, 0.04], 3, [0, -90, 0])),
    ...[-0.55, 0.12].flatMap((z) => aeration([0.01, 0.78, z], [0.34, 0.3, 0.04], 3, [0, 90, 0], "metal", { fine: true })),
    // pont roulant sur la turbine : chemins de roulement en treillis sur les murs, pont, palan et crochet
    ...[-1.19, -0.11].map((x): Part => ({ shape: "truss", size: [0.1, 0.12, 1.9], count: 7, radius: 0.01, pos: [x, 1.38, 0.1], color: "steel" })),
    { shape: "truss", size: [0.12, 0.12, 1.2], count: 5, radius: 0.011, pos: [-0.65, 1.5, 0.35], rot: [0, 90, 0], color: "faction" },
    { shape: "bevel", size: [0.18, 0.1, 0.16], pos: [-0.5, 1.6, 0.35], bevel: 0.02, color: "hazard" },
    { shape: "box", size: [0.012, 0.16, 0.012], pos: [-0.5, 1.48, 0.35], color: "dark", fine: true },
    // boulons de la bride d'entrée de la turbine
    ...fl.map((a): Part => ({ shape: "box", size: [0.035, 0.035, 0.02], pos: [lotAr(-0.65 + 0.48 * Math.cos((a * Math.PI) / 180)), lotAr(1.0 + 0.48 * Math.sin((a * Math.PI) / 180)), 1.225], color: "steel", fine: true })),
    // frettes des cheminées
    ...[0.85, 1.6].map((y): Part => ({ shape: "torus", radius: 0.128, tube: 0.014, sides: 12, pos: [-1.1, y, -1.22], color: "steel", fine: true })),
    ...[0.85, 1.45].map((y): Part => ({ shape: "torus", radius: 0.108, tube: 0.013, sides: 12, pos: [-0.72, y, -1.22], color: "steel", fine: true })),
    { shape: "truss", size: [0.07, 0.07, 0.28], sides: 3, count: 2, radius: 0.009, pos: [-0.91, 1.55, -1.22], rot: [0, 90, 0], color: "dark", fine: true },
    // aéroréfrigérant entre la cuve et le mât : caisson, grille de dessus, ventilateur
    { shape: "bevel", size: [0.62, 0.3, 0.38], pos: [0.55, 0.4, -0.08], bevel: 0.03, color: "light" },
    { shape: "box", size: [0.64, 0.04, 0.4], pos: [0.55, 0.47, -0.08], color: "faction" },
    { shape: "grille", size: [0.5, 0.3, 0.04], count: 5, pos: [0.55, 0.56, -0.08], rot: [-90, 0, 0], color: "metal" },
    { shape: "box", size: [0.46, 0.02, 0.27], pos: [0.55, 0.545, -0.08], color: "black" },
    { shape: "cylinder", sides: 10, radius: 0.1, height: 0.03, pos: [0.55, 0.585, -0.08], color: "dark" },
    // isolateurs sur le transformateur, câbles vers la halle
    ...[0.4, 0.65, 0.9].map((x) => isolateur([x, 0.615, 1.2], 0.2)),
    ...[0.4, 0.65, 0.9].map((x) => cable([[x, 0.81, 1.2], [lotAr((x + 0.02) / 2), 0.95, 1.12], [0.02, 1.02, 1.0]], 0.012, "copper")),
    // conduites de la cuve vers la halle, colliers
    ...faisceau([[0.45, 0.66, -1.0], [0.1, 0.66, -1.0], [0.0, 0.66, -0.95]], 2, 0.03, 0.08, [0, 1, 0], "copper", { bend: 0.06 }),
    { shape: "box", size: [0.05, 0.2, 0.08], pos: [0.25, 0.7, -1.0], color: "dark", fine: true },
    // collecteur d'échappement de la turbine vers les cheminées, bride
    { shape: "tube", radius: 0.07, sides: 10, path: [[-0.65, 1.0, -0.96], [-0.65, 1.0, -1.22], [-1.1, 1.0, -1.22]], bend: 0.14, color: "dark" },
    { shape: "torus", radius: 0.08, tube: 0.016, sides: 10, pos: [-0.65, 1.0, -1.06], rot: [90, 0, 0], color: "steel", fine: true },
    // boulons des cerclages de la turbine
    ...[-0.3, 0.3].flatMap((z) => fl.map((a): Part => ({ shape: "box", size: [0.03, 0.03, 0.1], pos: [lotAr(-0.65 + 0.475 * Math.cos((a * Math.PI) / 180)), lotAr(1.0 + 0.475 * Math.sin((a * Math.PI) / 180)), z], rot: [0, 0, a], color: "steel", fine: true }))),
    // portique en treillis au-dessus du transformateur (départ de ligne)
    ...[0.27, 1.03].map((x): Part => ({ shape: "truss", size: [0.08, 0.08, 0.6], count: 3, radius: 0.009, pos: [x, 0.915, 1.2], rot: [-90, 0, 0], color: "steel" })),
    { shape: "truss", size: [0.08, 0.1, 0.86], count: 4, radius: 0.009, pos: [0.65, 1.2, 1.2], rot: [0, 90, 0], color: "steel" },
    ...[0.4, 0.65, 0.9].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.12, pos: [x, 1.1, 1.2], color: "light", fine: true })),
    // cuve : évents et antenne sur le dôme
    ...[[0.62, -0.72], [1.02, -0.62]].map(([x, z]): Part => ({ shape: "tube", radius: 0.022, sides: 6, path: [[x, 1.3, z], [x, 1.48, z], [lotAr(x + 0.06), 1.5, z]], bend: 0.04, color: "steel", fine: true })),
    ...antenne([0.85, 1.4, -0.8], 0.5),
  ];
}

/** Tourelle lourde : couronne dentée, persiennes du bunker et de la tourelle, plaques des jupes, rivets, frettes, caisses. */
function finitionsTourelleLourde(): Part[] {
  return [
    { shape: "gear", radius: 0.77, inner: 0.6, height: 0.05, count: 28, tooth: 0.035, pos: [0, 0.575, 0], color: "dark" },
    ...aeration([0, 0.45, 0.79], [0.34, 0.13, 0.04], 3, [-26.6, 0, 0], "metal", { repeat: { count: 3, turn: 90, start: 90 } }),
    ...aeration([0, 1.13, -0.862], [0.5, 0.2, 0.04], 4, [0, 180, 0], "metal", { parent: "tourelle" }),
    ...plaques([0.665, 0.92, -0.68], [0.03, 0.3, 0.24], 3, [0, 0, 0.27], [1, 0, 0], 0.008, [0, 0, 0], "light", { mirror: true, parent: "tourelle" }),
    ...boulons([0.18, 0.84, 0.375], [0.18, 1.12, 0.375], 4, "z", 0.018, { mirror: true, parent: "tourelle" }),
    ...frettes([0, 0.98, 0.3], [0.2, 0.32], 0.125, 0.014, "steel", { parent: "tourelle" }),
    ...caisse([0.78, 0.34, -0.8], [0.22, 0.17, 0.16], "dark", { mirror: true, rot: [0, 45, 0] }),
  ];
}

/** Artillerie fixe : couronne dentée, persiennes des coins et de la tourelle, plaques des jupes, frettes du tube, caisses. */
function finitionsArtillerie(): Part[] {
  const tube = (t: number): Vec3 => [0, lotAr(1.45 + 0.342 * t), lotAr(0.3 + 0.94 * t)];
  return [
    { shape: "gear", radius: 1.08, inner: 0.9, height: 0.06, count: 32, tooth: 0.04, pos: [0, 0.68, 0], color: "dark" },
    ...[1.0, -1.0].flatMap((z) => aeration([1.312, 0.6, z], [0.34, 0.2, 0.04], 3, [0, 90, 0], "metal", { mirror: true })),
    ...aeration([0, 1.42, -1.062], [0.6, 0.3, 0.04], 5, [0, 180, 0], "metal", { parent: "tourelle" }),
    ...plaques([0.752, 1.22, -0.85], [0.03, 0.22, 0.3], 3, [0, 0, 0.37], [1, 0, 0], 0.008, [0, 0, 0], "light", { mirror: true, parent: "tourelle" }),
    ...([[0.4, 0.106], [0.8, 0.096], [0.92, 0.096]] as const).map(([t, r]): Part => ({ shape: "torus", radius: r, tube: 0.014, sides: 12, pos: tube(t), rot: [70, 0, 0], color: "steel", parent: "tourelle", fine: true })),
    ...caisse([0.45, 0.36, -1.36], [0.3, 0.2, 0.2], "dark", { mirror: true }),
  ];
}

/** Silo à missile : pivot du missile, tassé (15 % de sa hauteur) et abaissé dans le puits quand les trappes sont fermées (render/workAnim.ts). */
const SILO_MISSILE = "ogive|t:0,-0.4,0:0:0.5|e:0.9,0.15,0.9:0:0.5#missile";
/**
 * Trappes du silo à missile, modélisées ouvertes (dressées, penchées de 20° vers l'extérieur, charnière en z = ±0,8 à
 * y = 0,7) ; fermées, elles tournent de 110° autour de l'axe x et se couchent sur le puits, bord à bord au centre.
 * Panneau clair, bandeau d'équipe en haut, bande de danger et voyant sur la face extérieure.
 */
function trappesSilo(): Part[] {
  return ([1, -1] as const).flatMap((s): Part[] => {
    const piv = s > 0 ? "silo|r:x,-110:0.5:1#trappe_av" : "silo|r:x,110:0.5:1#trappe_ar";
    // le long de la trappe (du) et vers l'extérieur (dn), depuis la charnière
    const at = (du: number, dn: number): Vec3 => [0, lotAr(0.7 + du * 0.94 - dn * 0.342), lotAr(s * (0.8 + du * 0.342 + dn * 0.94))];
    const rot: Vec3 = [s * 20, 0, 0];
    return [
      { use: "axe", pos: [0, 0.7, s * 0.8], pivot: piv },
      { shape: "bevel", size: [1.6, 0.8, 0.1], pos: at(0.4, 0), rot, bevel: 0.025, color: "light", parent: piv },
      { shape: "bevel", size: [1.62, 0.12, 0.05], pos: at(0.73, 0.06), rot, bevel: 0.015, color: "faction", parent: piv },
      { shape: "box", size: [0.9, 0.05, 0.03], pos: at(0.42, 0.06), rot, color: "hazard", parent: piv },
      { shape: "box", size: [0.1, 0.06, 0.03], pos: at(0.18, 0.06), rot, color: "amber", parent: piv },
    ];
  });
}

export const BUILDING_MODELS: Record<string, Model> = {
  // extractor : tour de forage effilée à coiffe d'équipe, foret hélicoïdal tournant au-dessus d'un puits à lèvre de
  // minerai, tête motrice à tambour de cuivre, cuve claire et réservoir à bande de minerai, trémie de sortie
  extractor: { parts: lotAExtracteur(1) },
  // extractor_n2 : niveau 2, tour rehaussée d'un fût à ouïes et cerclée de bandes de danger, balise, rambarde,
  // anneau lumineux au puits, troisième cuve à l'avant gauche
  extractor_n2: { parts: lotAExtracteur(2) },
  // extractor_n3 : niveau 3, derrick à treillis lumineux autour de la tour, couronne d'équipe et antenne,
  // bobines d'énergie autour du foret, second foret à l'avant gauche
  extractor_n3: { parts: lotAExtracteur(3) },
  // belt1 : rebords clairs, flèche sombre, voyants ambre (96 triangles)
  belt1: tapis("metal", "dark", "amber", 0.3),
  // collector : collecteur de surplus, tapis surmonté d'un portique et d'une trémie qui aspire le surplus ;
  // capot profilé clair, bouche ambrée, toit d'équipe, trémie tournée et sa gaine de cuivre
  collector: {
    parts: [
      ...tapis("metal", "dark", "amber", 0.3).parts,
      // quatre pieds courts de part et d'autre du tapis, platines et goussets
      { shape: "box", size: [0.07, 0.42, 0.07], pos: [0.37, 0.21, 0.28], color: "steel", mirror: true },
      { shape: "box", size: [0.07, 0.42, 0.07], pos: [0.37, 0.21, -0.28], color: "steel", mirror: true },
      { shape: "box", size: [0.12, 0.02, 0.12], pos: [0.37, 0.01, 0.28], color: "dark", mirror: true, fine: true },
      { shape: "box", size: [0.12, 0.02, 0.12], pos: [0.37, 0.01, -0.28], color: "dark", mirror: true, fine: true },
      { shape: "box", size: [0.075, 0.06, 0.075], pos: [0.37, 0.15, 0.28], color: "hazard", mirror: true, fine: true },
      { shape: "box", size: [0.075, 0.06, 0.075], pos: [0.37, 0.15, -0.28], color: "hazard", mirror: true, fine: true },
      // capot profilé au-dessus du tapis, bouche d'aspiration ambrée dessous, filets sur les flancs
      { shape: "extrude", profile: [[-0.42, 0.42], [0.42, 0.42], [0.42, 0.57], [0.32, 0.66], [-0.32, 0.66], [-0.42, 0.57]], depth: 0.7, bevel: 0.015, color: "light" },
      { shape: "box", size: [0.56, 0.02, 0.5], pos: [0, 0.415, 0], color: "amber" },
      { shape: "bevel", size: [0.6, 0.07, 0.46], pos: [0, 0.69, 0], color: "faction" },
      { shape: "box", size: [0.02, 0.05, 0.5], pos: [0.425, 0.53, 0], color: "glow", mirror: true },
      ...lotARang(3, { shape: "box", size: [0.56, 0.015, 0.012], color: "black" }, [0, 0.47, 0.356], [0, 0.59, 0.356]),
      // trémie de réserve sur le capot, gaine de cuivre, voyant
      { shape: "lathe", sides: 12, pos: [0.12, 0.72, -0.08], color: "metal", profile: [[0, 0], [0.1, 0], [0.1, 0.05], [0.16, 0.17], [0.17, 0.2], [0.14, 0.2], [0, 0.1]] },
      { shape: "torus", radius: 0.12, tube: 0.012, sides: 10, pos: [0.12, 0.83, -0.08], color: "dark", fine: true },
      { shape: "tube", radius: 0.025, sides: 5, path: [[-0.06, 0.82, -0.08], [-0.2, 0.82, -0.08], [-0.24, 0.75, 0.05]], bend: 0.06, color: "copper", fine: true },
      { shape: "box", size: [0.1, 0.04, 0.03], pos: [-0.2, 0.75, 0.24], color: "amber" },
    ],
  },
  // belt1_virage_g / _d : virage (objets entrant par la gauche / la droite du sens de marche)
  belt1_virage_g: tapisVirage("metal", "dark", "amber", -1),
  belt1_virage_d: tapisVirage("metal", "dark", "amber", 1),
  // belt1_jonction_g / _d / _gd : tapis droit rejoint par le côté gauche (-x), droit (+x) ou les deux
  belt1_jonction_g: tapisJonction("metal", "dark", "amber", 0.3, [-1]),
  belt1_jonction_d: tapisJonction("metal", "dark", "amber", 0.3, [1]),
  belt1_jonction_gd: tapisJonction("metal", "dark", "amber", 0.3, [-1, 1]),
  // belt2 : tapis sombre, flèche jaune, filets cyan (96 triangles)
  belt2: tapis("dark", "hazard", "glow", 0.4),
  // belt2_virage_g / _d : virage (objets entrant par la gauche / la droite du sens de marche)
  belt2_virage_g: tapisVirage("dark", "hazard", "glow", -1),
  belt2_virage_d: tapisVirage("dark", "hazard", "glow", 1),
  // belt2_jonction_g / _d / _gd : tapis droit rejoint par le côté gauche (-x), droit (+x) ou les deux
  belt2_jonction_g: tapisJonction("dark", "hazard", "glow", 0.4, [-1]),
  belt2_jonction_d: tapisJonction("dark", "hazard", "glow", 0.4, [1]),
  belt2_jonction_gd: tapisJonction("dark", "hazard", "glow", 0.4, [-1, 1]),
  // belt3 : tapis sombre, flèche et longs filets cyan (96 triangles)
  belt3: tapis("dark", "glow", "glow", 0.8),
  // belt3_virage_g / _d : virage (objets entrant par la gauche / la droite du sens de marche)
  belt3_virage_g: tapisVirage("dark", "glow", "glow", -1),
  belt3_virage_d: tapisVirage("dark", "glow", "glow", 1),
  // belt3_jonction_g / _d / _gd : tapis droit rejoint par le côté gauche (-x), droit (+x) ou les deux
  belt3_jonction_g: tapisJonction("dark", "glow", "glow", 0.8, [-1]),
  belt3_jonction_d: tapisJonction("dark", "glow", "glow", 0.8, [1]),
  belt3_jonction_gd: tapisJonction("dark", "glow", "glow", 0.8, [-1, 1]),
  // ascenseur : mât d'ascenseur de tapis (entre deux niveaux voisins), commun à tous les tapis
  ascenseur: ascenseur(),
  // ascenseur_plateau : plateau d'un quart de case qui porte un objet (dessus à y = 0), son bras et son
  // chariot sur le mât (en +x, à ASCENSEUR_MAT de l'axe)
  ascenseur_plateau: {
    parts: [
      { shape: "box", size: [0.25, 0.03, 0.25], pos: [0, -0.015, 0], color: "light" },
      { shape: "box", size: [0.25, 0.012, 0.03], pos: [0, 0.004, 0.11], color: "hazard" },
      { shape: "box", size: [0.25, 0.012, 0.03], pos: [0, 0.004, -0.11], color: "hazard" },
      { shape: "box", size: [0.26, 0.03, 0.05], pos: [0.24, -0.045, 0], color: "steel" },
      { shape: "box", size: [0.1, 0.1, 0.12], pos: [ASCENSEUR_MAT, -0.03, 0], color: "dark" },
    ],
  },
  // <tapis>_quai : quai d'ascenseur aux couleurs du tapis (belt1 ambre, belt2 et belt3 cyan, collecteur comme belt1)
  belt1_quai: tapisQuai("metal", "amber"),
  belt2_quai: tapisQuai("dark", "glow"),
  belt3_quai: tapisQuai("dark", "glow"),
  collector_quai: tapisQuai("metal", "amber"),
  // inserter : petit socle rond à liseré cyan, embase d'équipe à pans coupés, colonne d'acier, bras (pivot) à
  // rotule et pince à deux doigts ; rotule, doigts et voyant en pièces fines
  inserter: {
    parts: [
      { shape: "cylinder", sides: 6, radius: 0.24, height: 0.08, pos: [0, 0.04, 0], color: "dark" },
      { shape: "box", size: [0.34, 0.02, 0.34], pos: [0, 0.09, -0.04], color: "glow" },
      { shape: "extrude", profile: LOTA_SOCLE_BRAS, depth: 0.12, pos: [0, 0.16, -0.04], rot: [90, 0, 0], color: "faction" },
      { shape: "cylinder", sides: 6, radius: 0.05, height: 0.26, pos: [0, 0.34, -0.04], color: "steel" },
      { shape: "box", size: [0.04, 0.03, 0.02], pos: [0, 0.18, 0.105], color: "amber", fine: true },
      { shape: "box", size: [0.06, 0.06, 0.66], pos: [0, 0.48, 0.2], color: "light", pivot: "bras" },
      { shape: "cylinder", sides: 6, radius: 0.05, height: 0.12, pos: [0, 0.48, -0.04], rot: [0, 0, 90], color: "steel", parent: "bras", fine: true },
      { shape: "box", size: [0.03, 0.025, 0.5], pos: [0, 0.52, 0.22], color: "hazard", parent: "bras", fine: true },
      { shape: "box", size: [0.16, 0.07, 0.07], pos: [0, 0.44, 0.53], color: "dark", parent: "bras" },
      { shape: "box", size: [0.03, 0.08, 0.05], pos: [0.065, 0.37, 0.53], color: "steel", parent: "bras", mirror: true, fine: true },
    ],
  },
  // long_inserter : bras long (prise et dépose à 2 cases) ; liseré ambre, colonne haute pour passer par-dessus un
  // tapis, moyeu au centre (pivot) et flèche de 1,6 case à membrure de treillis, contrepoids et pince à doigts
  long_inserter: {
    parts: [
      { shape: "cylinder", sides: 6, radius: 0.26, height: 0.08, pos: [0, 0.04, 0], color: "dark" },
      { shape: "box", size: [0.36, 0.02, 0.36], pos: [0, 0.09, 0], color: "amber" },
      { shape: "extrude", profile: LOTA_SOCLE_BRAS, depth: 0.12, pos: [0, 0.16, 0], rot: [90, 0, 0], color: "faction" },
      { shape: "cylinder", sides: 6, radius: 0.055, height: 0.42, pos: [0, 0.43, 0], color: "steel" },
      { shape: "cylinder", sides: 6, radius: 0.08, height: 0.05, pos: [0, 0.3, 0], color: "metal", fine: true },
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.1, pos: [0, 0.66, 0], color: "light", pivot: "bras" },
      { shape: "box", size: [0.06, 0.06, 1.6], pos: [0, 0.7, 0.72], color: "light", parent: "bras" },
      { shape: "box", size: [0.03, 0.02, 1.2], pos: [0, 0.74, 0.62], color: "amber", parent: "bras" },
      { shape: "box", size: [0.06, 0.06, 0.3], pos: [0, 0.7, -0.2], color: "dark", parent: "bras" },
      { shape: "box", size: [0.14, 0.1, 0.12], pos: [0, 0.7, -0.36], color: "dark", parent: "bras" },
      // membrure inférieure en treillis (fine)
      { shape: "box", size: [0.025, 0.025, 1.25], pos: [0, 0.62, 0.78], color: "steel", parent: "bras", fine: true },
      ...[0.25, 0.65, 1.05].map((z): Part => ({ shape: "box", size: [0.02, 0.11, 0.02], pos: [0, 0.66, z], rot: [40, 0, 0], color: "steel", parent: "bras", fine: true })),
      { shape: "box", size: [0.05, 0.2, 0.05], pos: [0, 0.6, 1.5], color: "metal", parent: "bras" },
      { shape: "box", size: [0.18, 0.07, 0.08], pos: [0, 0.48, 1.5], color: "dark", parent: "bras" },
      { shape: "box", size: [0.03, 0.08, 0.05], pos: [0.07, 0.41, 1.5], color: "steel", parent: "bras", mirror: true, fine: true },
    ],
  },
  // furnace : four de briques sombre à piliers d'angle clairs, gueule en arc à braise ambre et grille, toit
  // d'équipe (centre dégagé pour l'icône de la recette), cheminée tournée rougeoyante
  furnace: { parts: lotAFonderie(1) },
  // furnace_n2 : fonderie améliorée (automatisation) : échangeurs de chaleur ambrés sur les flancs, seconde
  // cheminée et soufflerie sur le toit
  furnace_n2: { parts: lotAFonderie(2) },
  // furnace_n3 : fonderie à induction (électronique) : four rehaussé, ailettes de refroidissement, bobines de
  // cuivre à cœur cyan aux coins du toit, haute cheminée
  furnace_n3: { parts: lotAFonderie(3) },

  // assembler1 : caisson à coins clairs, couvercle ouvert à l'arrière sur charnière et vérins, bras robotisé
  // articulé sur le pilier arrière gauche, tourné en diagonale (le centre du toit reste dégagé pour l'icône de
  // la recette), armoire de commande à écran sur le pilier avant droit
  assembler1: {
    parts: [
      ...lotACaisson("amber"),
      ...lotABras(-1.1, -1.1, true, { yaw: 45, reach: 0.85, lift: 0.19 }),
      { shape: "cylinder", sides: 12, radius: 0.05, height: 1.6, pos: [0.1, 1.09, -0.98], rot: [0, 0, 90], color: "steel" },
      { shape: "bevel", size: [1.7, 0.08, 0.9], pos: [0.1, 1.47, -1.1], rot: [70, 0, 0], color: "light" },
      { shape: "box", size: [1.2, 0.03, 0.05], pos: [0.1, 1.75, -1.12], rot: [70, 0, 0], color: "glow" },
      { shape: "box", size: [0.05, 0.03, 0.8], pos: [-0.45, 1.47, -1.13], rot: [70, 0, 0], color: "metal", mirror: true, fine: true },
      { shape: "tube", radius: 0.02, sides: 5, path: [[0.75, 1.1, -0.82], [0.75, 1.55, -1.08]], color: "steel", fine: true },
      { shape: "tube", radius: 0.02, sides: 5, path: [[-0.55, 1.1, -0.82], [-0.55, 1.55, -1.08]], color: "steel", fine: true },
      { shape: "bevel", size: [0.42, 0.26, 0.36], pos: [1.1, 1.29, 1.08], color: "light" },
      { shape: "box", size: [0.32, 0.14, 0.02], pos: [1.1, 1.33, 1.265], rot: [-12, 0, 0], color: "glow" },
      { shape: "box", size: [0.1, 0.05, 0.03], pos: [1.1, 1.2, 1.27], color: "amber" },
      { shape: "box", size: [0.3, 0.02, 0.24], pos: [1.1, 1.43, 1.06], color: "dark", fine: true },
      { shape: "tube", radius: 0.012, sides: 4, path: [[1.24, 1.42, 0.98], [1.24, 1.75, 0.98]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.03, pos: [1.24, 1.76, 0.98], color: "amber", fine: true },
    ],
  },
  // assembler2 : plateau vitré à croix lumineuse dans un cadre noir, deux bras articulés de part et d'autre,
  // voyants ambre sur les piliers, bacs de pièces sur le cadre avant
  assembler2: {
    parts: [
      ...lotACaisson("amber"),
      { shape: "bevel", size: [1.2, 0.1, 1.2], pos: [0, 1.02, 0.1], bevel: 0.04, color: "black" },
      { shape: "box", size: [1.0, 0.04, 1.0], pos: [0, 1.08, 0.1], color: "glass" },
      { shape: "box", size: [1.0, 0.03, 0.06], pos: [0, 1.1, 0.1], color: "glow" },
      { shape: "box", size: [0.06, 0.03, 1.0], pos: [0, 1.1, 0.1], color: "glow" },
      ...lotARang(4, { shape: "box", size: [0.03, 0.025, 1.1], color: "steel" }, [-0.42, 1.085, 0.1], [0.42, 1.085, 0.1]).filter((_, i) => i === 0 || i === 3),
      ...lotABras(0.82, -0.45, true),
      ...lotABras(-0.82, -0.45, false),
      { shape: "bevel", size: [0.34, 0.12, 0.24], pos: [0.5, 1.17, 1.05], bevel: 0.02, color: "light", mirror: true },
      { shape: "box", size: [0.28, 0.02, 0.18], pos: [0.5, 1.23, 1.05], color: "copper", mirror: true, fine: true },
    ],
  },
  // assembler3 : disque holographique à cubes lumineux sur couronne cyan, émetteurs, écran à l'arrière sur
  // pieds d'acier, bras articulé, voyants cyan sur les piliers
  assembler3: {
    parts: [
      ...lotACaisson("glow"),
      { shape: "lathe", sides: 16, pos: [0, 0.97, 0.2], color: "dark", profile: [[0, 0], [0.62, 0], [0.62, 0.07], [0.56, 0.1], [0, 0.1]] },
      { shape: "torus", radius: 0.5, tube: 0.025, sides: 16, pos: [0, 1.08, 0.2], color: "glow" },
      { shape: "cylinder", sides: 12, radius: 0.36, height: 0.02, pos: [0, 1.075, 0.2], color: "glass" },
      ...[0, 120, 240].map((a): Part => ({ shape: "cone", sides: 6, radius: 0.05, height: 0.12, pos: [lotAr(Math.sin((a * Math.PI) / 180) * 0.56), 1.14, lotAr(0.2 + Math.cos((a * Math.PI) / 180) * 0.56)], color: "steel", fine: true })),
      { shape: "box", size: [0.18, 0.18, 0.18], pos: [0.1, 1.25, 0.2], rot: [0, 30, 0], color: "glow" },
      { shape: "box", size: [0.14, 0.14, 0.14], pos: [-0.16, 1.2, 0.3], rot: [0, 15, 0], color: "glow" },
      { shape: "box", size: [0.12, 0.12, 0.12], pos: [-0.02, 1.42, 0.12], rot: [20, 40, 0], color: "glow" },
      { shape: "bevel", size: [1.3, 0.7, 0.1], pos: [0.1, 1.45, -0.85], bevel: 0.03, color: "dark" },
      { shape: "box", size: [1.14, 0.56, 0.03], pos: [0.1, 1.45, -0.79], color: "glow" },
      ...lotARang(3, { shape: "box", size: [1.0, 0.02, 0.01], color: "faction" }, [0.1, 1.3, -0.774], [0.1, 1.6, -0.774]),
      { shape: "box", size: [1.1, 0.46, 0.03], pos: [0.1, 1.42, -0.915], color: "steel", fine: true },
      ...lotABras(-0.85, -0.3, true),
    ],
  },
  // refinery : colonne de distillation à plateformes, colonne claire à dôme, ballon couché sur berceaux de béton,
  // tuyauteries coudées en cuivre à brides, pupitre ; pièces fines : rambardes, échelles, vannes, cerclages
  refinery: {
    parts: [
      ...socle(3),
      ...filets(3),
      // dalles de béton sous les colonnes
      { shape: "bevel", size: [1.25,0.08,1.25], pos: [-0.62,0.29,-0.62], bevel: 0.03, color: "concrete" },
      { shape: "bevel", size: [0.9,0.08,0.9], pos: [0.55,0.29,-0.75], bevel: 0.03, color: "concrete" },
      // grande colonne : jupe, fût, bandeau d'équipe, dôme, évent
      { shape: "lathe", sides: 16, pos: [-0.62,0,-0.62], color: "faction", profile: [[0,0.33],[0.42,0.33],[0.42,2.05],[0.38,2.22],[0.27,2.36],[0.12,2.42],[0.12,2.56],[0.15,2.58],[0.15,2.64],[0,2.64]] },
      { shape: "cylinder", sides: 16, radius: 0.5, radiusTop: 0.46, height: 0.24, bevel: 0.03, pos: [-0.62,0.45,-0.62], color: "dark" },
      { shape: "cylinder", sides: 16, radius: 0.44, height: 0.3, bevel: 0.02, pos: [-0.62,1.85,-0.62], color: "dark" },
      { shape: "torus", radius: 0.43, tube: 0.025, sides: 16, pos: [-0.62,0.95,-0.62], color: "metal" },
      { shape: "torus", radius: 0.43, tube: 0.025, sides: 16, pos: [-0.62,1.35,-0.62], color: "metal", fine: true },
      { shape: "box", size: [0.05,0.9,0.03], pos: [-0.62,1.25,-0.2], color: "glow" },
      { shape: "box", size: [0.1,0.06,0.03], pos: [-0.62,2.12,-0.24], color: "amber" },
      // plateforme circulaire et sa rambarde, échelle
      { shape: "lathe", sides: 16, pos: [-0.62,0,-0.62], color: "metal", profile: [[0.42,1.56],[0.64,1.56],[0.64,1.61],[0.42,1.61]] },
      { shape: "torus", radius: 0.63, tube: 0.015, sides: 16, pos: [-0.62,1.8,-0.62], color: "hazard", fine: true },
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "box", size: [0.025,0.2,0.025], pos: [-0.62 + 0.62 * Math.sin((a * Math.PI) / 180),1.7,-0.62 + 0.62 * Math.cos((a * Math.PI) / 180)], color: "light", fine: true })),
      { use: "echelle", pos: [-0.62,0.56,-0.17], scale: [1,1.0,1], rot: [0,0,0] },
      // colonne claire (sous-ensemble cuve), bandeau d'équipe et feu
      { use: "cuve", pos: [0.55,0.33,-0.75], scale: [0.66,1.6,0.66] },
      { shape: "cylinder", sides: 16, radius: 0.34, height: 0.22, bevel: 0.015, pos: [0.55,1.2,-0.75], color: "faction" },
      { shape: "box", size: [0.04,0.24,0.03], pos: [0.55,0.8,-0.41], color: "glow" },
      { shape: "sphere", radius: 0.07, pos: [0.55,1.95,-0.75], color: "amber", pivot: "lueur|0.35#torchere" },
      { use: "echelle", pos: [0.21,0.33,-0.75], rot: [0,-90,0], scale: [1,1.3,1] },
      // petite colonne
      { use: "cuve", pos: [0.15,0.25,0.15], scale: [0.42,0.8,0.42] },
      { shape: "sphere", radius: 0.06, pos: [0.15,1.08,0.15], color: "amber" },
      // rack de tuyauteries à l'arrière : deux portiques, trois conduites parallèles
      { shape: "box", size: [0.06,0.95,0.06], pos: [-0.05,0.75,-1.3], color: "dark" },
      { shape: "box", size: [0.06,0.95,0.06], pos: [-0.05,0.75,-0.95], color: "dark", fine: true },
      { shape: "box", size: [0.06,0.06,0.45], pos: [-0.05,1.2,-1.12], color: "dark" },
      { shape: "tube", radius: 0.04, path: [[-0.6,1.27,-1.25],[0.55,1.27,-1.25]], color: "copper" },
      { shape: "tube", radius: 0.04, path: [[-0.6,1.27,-1.12],[0.55,1.27,-1.12]], color: "metal" },
      { shape: "tube", radius: 0.04, path: [[-0.6,1.27,-0.99],[0.55,1.27,-0.99]], color: "steel", fine: true },
      // ballon couché sur deux berceaux de béton
      { shape: "lathe", sides: 16, pos: [-0.72,0.66,0.62], rot: [0,0,90], color: "light", profile: [[0,-0.68],[0.14,-0.66],[0.26,-0.6],[0.33,-0.48],[0.33,0.48],[0.26,0.6],[0.14,0.66],[0,0.68]] },
      { shape: "cylinder", sides: 16, radius: 0.345, height: 0.14, pos: [-0.5,0.66,0.62], rot: [0,0,90], color: "faction" },
      { shape: "torus", radius: 0.335, tube: 0.02, sides: 16, pos: [-1.0,0.66,0.62], rot: [0,0,90], color: "metal", fine: true },
      { shape: "extrude", profile: [[-0.3,0],[0.3,0],[0.3,0.3],[0.2,0.3],[0.12,0.2],[-0.12,0.2],[-0.2,0.3],[-0.3,0.3]], depth: 0.14, bevel: 0.02, pos: [-1.05,0.25,0.62], rot: [0,90,0], color: "concrete" },
      { shape: "extrude", profile: [[-0.3,0],[0.3,0],[0.3,0.3],[0.2,0.3],[0.12,0.2],[-0.12,0.2],[-0.2,0.3],[-0.3,0.3]], depth: 0.14, bevel: 0.02, pos: [-0.4,0.25,0.62], rot: [0,90,0], color: "concrete" },
      { shape: "cylinder", sides: 12, radius: 0.24, height: 0.04, pos: [-1.41,0.66,0.62], rot: [0,0,90], color: "glow" },
      // tuyauteries coudées en cuivre, brides et vannes
      { shape: "tube", radius: 0.055, path: [[-0.2,0.75,-0.62],[0.15,0.75,-0.62],[0.15,0.75,-0.1],[0.15,0.95,0.15]], bend: 0.12, color: "copper" },
      { shape: "tube", radius: 0.055, path: [[-0.62,1.45,-0.2],[-0.62,1.45,0.0],[0.0,1.45,0.0],[0.25,1.45,-0.75]], bend: 0.15, color: "copper" },
      { shape: "tube", radius: 0.05, path: [[-0.72,1.0,0.62],[-0.72,1.25,0.62],[-0.72,1.25,0.0],[-0.62,1.25,-0.2]], bend: 0.12, color: "metal" },
      { shape: "tube", radius: 0.05, path: [[0.89,0.9,-0.75],[1.1,0.9,-0.75],[1.1,0.45,-0.75],[1.1,0.45,0.3],[0.6,0.45,0.6]], bend: 0.15, color: "metal" },
      { shape: "torus", radius: 0.07, tube: 0.02, sides: 10, pos: [0.15,0.75,-0.35], rot: [90,0,0], color: "steel", fine: true },
      { shape: "torus", radius: 0.07, tube: 0.02, sides: 10, pos: [-0.3,1.45,0.0], rot: [0,0,90], color: "steel", fine: true },
      { shape: "torus", radius: 0.065, tube: 0.02, sides: 10, pos: [1.1,0.45,-0.2], rot: [90,0,0], color: "steel", fine: true },
      { use: "vanne", pos: [0.15,0.8,-0.5] },
      { use: "vanne", pos: [1.1,0.5,0.05] },
      // pupitre de commande à écran
      { shape: "bevel", size: [0.9,0.3,0.6], pos: [0.55,0.4,0.85], color: "light" },
      { shape: "bevel", size: [0.7,0.22,0.08], pos: [0.55,0.62,0.7], rot: [-25,0,0], bevel: 0.02, color: "dark" },
      { shape: "box", size: [0.6,0.15,0.02], pos: [0.55,0.63,0.745], rot: [-25,0,0], color: "glow" },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.85,0.42,1.16], color: "amber" },
    ],
  },
  // chemical : usine chimique — muret de rétention en béton au bord de l'emprise (trappes), bloc arrière d'équipe
  // à ouïes et deux cheminées, réservoir d'acier à anneau lumineux, réservoir clair à dôme et rambarde, fiole
  // vitrée, deux cuves ouvertes au liquide lumineux brassé par un agitateur, tuyauteries de cuivre à brides
  chemical: {
    parts: [
      ...socle(3),
      ...filets(3),
      // muret de rétention
      { shape: "box", size: [2.9, 0.22, 0.08], pos: [0, 0.36, 1.41], color: "concrete" },
      { shape: "box", size: [2.9, 0.22, 0.08], pos: [0, 0.36, -1.41], color: "concrete" },
      { shape: "box", size: [0.08, 0.22, 2.74], pos: [1.41, 0.36, 0], color: "concrete", mirror: true },
      { shape: "box", size: [0.6, 0.03, 0.09], pos: [0.9, 0.47, 1.41], color: "hazard", fine: true },
      // bloc arrière aux couleurs de l'équipe, ouïes, deux cheminées
      { shape: "bevel", size: [1.2, 0.6, 0.7], pos: [-0.5, 0.55, -0.95], color: "faction" },
      ...lotARang(4, { shape: "box", size: [0.8, 0.025, 0.02], color: "black" }, [-0.5, 0.44, -0.595], [-0.5, 0.68, -0.595]),
      { shape: "lathe", sides: 12, pos: [-0.75, 0.85, -0.95], color: "light", profile: [[0, 0], [0.2, 0], [0.17, 0.1], [0.15, 1.3], [0.18, 1.35], [0.18, 1.43], [0, 1.43]] },
      { shape: "cylinder", sides: 12, radius: 0.175, height: 0.12, pos: [-0.75, 1.6, -0.95], color: "dark" },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.02, pos: [-0.75, 2.28, -0.95], color: "black" },
      { shape: "lathe", sides: 12, pos: [-0.3, 0.85, -1.0], color: "light", profile: [[0, 0], [0.16, 0], [0.13, 0.1], [0.12, 0.92], [0.15, 0.97], [0.15, 1.03], [0, 1.03]] },
      { shape: "cylinder", sides: 12, radius: 0.1, height: 0.02, pos: [-0.3, 1.88, -1.0], color: "black" },
      { shape: "torus", radius: 0.125, tube: 0.02, sides: 12, pos: [-0.3, 1.4, -1.0], color: "dark", fine: true },
      { use: "echelle", pos: [-0.75, 0.87, -0.78], scale: [0.8, 1.1, 1], rot: [0, 180, 0] },
      // réservoir d'acier à anneau lumineux, voyant
      { shape: "lathe", sides: 16, pos: [-1.08, 0.25, -0.25], color: "steel", profile: [[0, 0], [0.34, 0], [0.34, 0.06], [0.32, 0.08], [0.32, 0.95], [0.26, 1.03], [0.12, 1.07], [0, 1.08]] },
      { shape: "torus", radius: 0.33, tube: 0.03, sides: 12, pos: [-1.08, 1.0, -0.25], color: "glow" },
      { shape: "torus", radius: 0.325, tube: 0.02, sides: 16, pos: [-1.08, 0.55, -0.25], color: "dark", fine: true },
      { shape: "box", size: [0.1, 0.06, 0.03], pos: [-1.08, 0.6, 0.08], color: "amber" },
      // réservoir clair à dôme : bandeau d'équipe, rambarde et trou d'homme sur le dôme
      { shape: "lathe", sides: 16, pos: [-0.5, 0.25, 0.3], color: "light", profile: [[0, 0], [0.47, 0], [0.47, 0.08], [0.45, 0.1], [0.45, 0.6], [0.42, 0.72], [0.33, 0.83], [0.18, 0.9], [0, 0.92]] },
      { shape: "cylinder", sides: 16, radius: 0.46, height: 0.1, pos: [-0.5, 0.45, 0.3], color: "faction" },
      { shape: "torus", radius: 0.38, tube: 0.012, sides: 16, pos: [-0.5, 1.03, 0.3], color: "hazard", fine: true },
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "box", size: [0.02, 0.17, 0.02], pos: [lotAr(-0.5 + Math.sin((a * Math.PI) / 180) * 0.38), 0.95, lotAr(0.3 + Math.cos((a * Math.PI) / 180) * 0.38)], color: "light", fine: true })),
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.06, pos: [-0.5, 1.18, 0.3], color: "steel" },
      // fiole vitrée à liquide lumineux
      { shape: "lathe", sides: 12, pos: [-0.85, 0.25, 0.95], color: "glow", profile: [[0, 0], [0.12, 0], [0.18, 0.08], [0.19, 0.18], [0.14, 0.3], [0.07, 0.36], [0, 0.36]] },
      { shape: "lathe", sides: 12, pos: [-0.85, 0.6, 0.95], color: "glass", profile: [[0.075, 0], [0.075, 0.15], [0.095, 0.17], [0, 0.17]] },
      { shape: "torus", radius: 0.19, tube: 0.015, sides: 12, pos: [-0.85, 0.43, 0.95], color: "steel", fine: true },
      // cuves ouvertes : fût d'acier, lèvre, liquide lumineux, anneau au pied, agitateur sur passerelle
      ...([[0.55, 0.55, 0.5, 0.62], [0.75, -0.6, 0.46, 0.57]] as const).flatMap(([x, z, r, h]): Part[] => [
        { shape: "lathe", sides: 16, pos: [x, 0.25, z], color: "steel", profile: [[0, 0], [lotAr(r + 0.02), 0], [lotAr(r + 0.02), 0.06], [r, 0.08], [r, h], [lotAr(r - 0.05), h], [lotAr(r - 0.05), lotAr(h - 0.08)], [0, lotAr(h - 0.08)]] },
        { shape: "torus", radius: lotAr(r - 0.02), tube: 0.035, sides: 12, pos: [x, lotAr(0.25 + h), z], color: "metal" },
        { shape: "cylinder", sides: 16, radius: lotAr(r - 0.045), height: 0.02, pos: [x, lotAr(0.25 + h - 0.07), z], color: "glow" },
        { shape: "cylinder", sides: 16, radius: lotAr(r + 0.015), height: 0.04, pos: [x, 0.36, z], color: "glow" },
        { shape: "box", size: [lotAr(2 * r + 0.06), 0.05, 0.1], pos: [x, lotAr(0.25 + h + 0.05), z], color: "dark" },
        { shape: "cylinder", sides: 10, radius: 0.08, height: 0.14, pos: [x, lotAr(0.25 + h + 0.14), z], color: "faction" },
        // agitateur : arbre et pale au ras du liquide, ils tournent quand l'usine produit
        { use: "axe", pos: [x, lotAr(0.25 + h - 0.05), z], pivot: x > 0.6 ? "tourne|y,0.7#agitateur_b" : "tourne|y,-0.9#agitateur_a" },
        { shape: "cylinder", sides: 6, radius: 0.02, height: 0.36, pos: [x, lotAr(0.25 + h - 0.12), z], color: "steel", fine: true, parent: x > 0.6 ? "tourne|y,0.7#agitateur_b" : "tourne|y,-0.9#agitateur_a" },
        { shape: "box", size: [lotAr(1.3 * r), 0.02, 0.06], pos: [x, lotAr(0.25 + h - 0.05), z], color: "steel", parent: x > 0.6 ? "tourne|y,0.7#agitateur_b" : "tourne|y,-0.9#agitateur_a" },
      ]),
      // tuyauteries de cuivre à brides, vannes
      { shape: "tube", radius: 0.05, path: [[-0.62, 0.42, 0.3], [0.05, 0.42, 0.3], [0.05, 0.42, 0.0], [0.45, 0.42, -0.45]], bend: 0.12, color: "copper" },
      { shape: "tube", radius: 0.05, path: [[-1.08, 0.75, 0.05], [-1.08, 0.75, 0.3], [-0.97, 0.75, 0.3]], bend: 0.1, color: "copper" },
      { shape: "tube", radius: 0.045, path: [[-0.4, 0.4, 1.2], [0.55, 0.4, 1.2], [0.55, 0.4, 1.0]], bend: 0.1, color: "metal" },
      { shape: "tube", radius: 0.04, path: [[0.1, 0.55, -0.62], [0.1, 0.9, -0.62], [0.1, 0.9, -0.9], [-0.1, 0.75, -0.9]], bend: 0.1, color: "metal" },
      { shape: "torus", radius: 0.065, tube: 0.02, sides: 10, pos: [-0.25, 0.42, 0.3], rot: [0, 0, 90], color: "steel", fine: true },
      { shape: "torus", radius: 0.06, tube: 0.02, sides: 10, pos: [0.2, 0.4, 1.2], rot: [0, 0, 90], color: "steel", fine: true },
      { use: "vanne", pos: [0.05, 0.45, 0.15] },
      { use: "vanne", pos: [-0.1, 0.43, 1.2] },
      { shape: "box", size: [0.1, 0.06, 0.03], pos: [1.1, 0.4, 1.36], color: "amber" },
    ],
  },
  // lab : caisson carré (ses parois portent les trappes) à grilles fines, coins clairs, liseré cyan ; anneau
  // tourné clair et bandeau d'équipe, dôme vitré à nervures sur un cœur lumineux, lanterne d'équipe ;
  // pupitre holographique et râtelier d'éprouvettes sur deux coins du caisson
  lab: {
    parts: [
      ...socle(3),
      ...filets(3),
      // caisson : parois droites jusqu'au bord de l'emprise, coins chanfreinés clairs, liseré haut, grilles
      { shape: "bevel", size: [2.84, 0.6, 2.84], pos: [0, 0.55, 0], bevel: 0.08, color: "dark" },
      { shape: "bevel", size: [0.36, 0.66, 0.36], pos: [1.26, 0.56, 1.26], bevel: 0.06, color: "light", mirror: true },
      { shape: "bevel", size: [0.36, 0.66, 0.36], pos: [1.26, 0.56, -1.26], bevel: 0.06, color: "light", mirror: true },
      { shape: "box", size: [2.3, 0.04, 0.03], pos: [0, 0.8, 1.43], color: "glow" },
      { shape: "box", size: [0.03, 0.04, 2.3], pos: [1.43, 0.8, 0], color: "glow", mirror: true },
      { shape: "box", size: [2.3, 0.04, 0.03], pos: [0, 0.8, -1.43], color: "glow" },
      { shape: "box", size: [2.0, 0.03, 0.02], pos: [0, 0.34, 1.425], color: "hazard", fine: true },
      ...lotARang(4, { shape: "box", size: [0.02, 0.025, 1.6], color: "black", mirror: true }, [1.425, 0.45, 0], [1.425, 0.66, 0]),
      ...lotARang(4, { shape: "box", size: [1.6, 0.025, 0.02], color: "black" }, [0, 0.45, -1.425], [0, 0.66, -1.425]),
      // anneau tourné posé sur le caisson, liseré lumineux, bandeau d'équipe
      { shape: "lathe", sides: 16, pos: [0, 0.85, 0], color: "light", profile: [[0.9, 0], [1.3, 0], [1.3, 0.04], [1.24, 0.24], [1.2, 0.3], [0.9, 0.3]] },
      { shape: "torus", radius: 1.3, tube: 0.03, sides: 16, pos: [0, 0.88, 0], color: "glow" },
      { shape: "lathe", sides: 16, pos: [0, 1.12, 0], color: "faction", profile: [[0.95, 0], [1.22, 0], [1.22, 0.08], [0.95, 0.08]] },
      // dôme vitré, nervures, cœur lumineux sur colonne d'acier
      { shape: "lathe", sides: 16, pos: [0, 1.18, 0], color: "glass", profile: [[1.0, 0], [0.97, 0.17], [0.87, 0.36], [0.71, 0.5], [0.5, 0.62], [0.26, 0.69], [0, 0.72]] },
      ...[0, 45, 90, 135].map((a): Part => ({ shape: "extrude", profile: arc(1.02, 0.74, 0.04, 8), depth: 0.05, pos: [0, 1.17, 0], rot: [0, a, 0], color: "light" })),
      { shape: "torus", radius: 0.93, tube: 0.025, sides: 16, pos: [0, 1.46, 0], color: "light" },
      { shape: "torus", radius: 0.68, tube: 0.025, sides: 16, pos: [0, 1.7, 0], color: "light", fine: true },
      { shape: "cylinder", sides: 10, radius: 0.08, height: 0.3, pos: [0, 1.3, 0], color: "steel", fine: true },
      { shape: "sphere", radius: 0.2, detail: 1, pos: [0, 1.52, 0], color: "glow", pivot: "lueur|0.18#coeur" },
      { shape: "lathe", sides: 12, pos: [0, 1.88, 0], color: "faction", profile: [[0, 0], [0.34, 0], [0.34, 0.06], [0.26, 0.11], [0, 0.11]] },
      { shape: "cylinder", sides: 12, radius: 0.18, height: 0.04, pos: [0, 2.0, 0], color: "glow" },
      // antenne tournante sur la lanterne : bras, parabole, feu ; elle tourne quand le laboratoire cherche
      { shape: "cylinder", sides: 8, radius: 0.035, height: 0.2, pos: [0, 2.12, 0], color: "steel", pivot: "tourne|y,0.35#antenne" },
      { shape: "box", size: [0.5, 0.035, 0.05], pos: [0, 2.22, 0], color: "light", parent: "tourne|y,0.35#antenne" },
      { shape: "lathe", sides: 10, pos: [0.25, 2.22, 0], rot: [0, 0, -70], color: "light", parent: "tourne|y,0.35#antenne", profile: [[0, 0], [0.08, 0.015], [0.13, 0.045], [0.14, 0.06], [0, 0.025]] },
      { shape: "sphere", radius: 0.035, pos: [-0.25, 2.24, 0], color: "glow", parent: "tourne|y,0.35#antenne" },
      // pupitre holographique sur le coin arrière droit
      { shape: "lathe", sides: 12, pos: [1.1, 0.85, -1.1], color: "light", profile: [[0, 0], [0.25, 0], [0.25, 0.05], [0.18, 0.1], [0.18, 0.32], [0.27, 0.36], [0.27, 0.43], [0, 0.43]] },
      { shape: "torus", radius: 0.24, tube: 0.015, sides: 12, pos: [1.1, 1.27, -1.1], color: "glow" },
      { shape: "cone", sides: 8, radius: 0.28, height: 0.5, pos: [1.1, 1.53, -1.1], rot: [180, 0, 0], color: "glow" },
      // râtelier d'éprouvettes lumineuses sur le coin avant gauche
      { shape: "bevel", size: [0.44, 0.12, 0.26], pos: [-1.12, 0.92, 1.12], rot: [0, -45, 0], bevel: 0.02, color: "light" },
      ...lotARang(4, { shape: "cylinder", sides: 6, radius: 0.03, height: 0.16, color: "glow" }, [-1.233, 1.04, 1.007], [-1.007, 1.04, 1.233]),
    ],
  },
  // depot : conteneur blindé sombre à tôle nervurée, rideau à lames à l'avant, coins clairs, toit d'équipe à
  // trappe et anneaux de levage
  depot: { parts: lotADepot(1) },
  // depot_n2 : dépôt amélioré, rehaussé d'un étage de stockage à hublots, deux goulottes de sortie filtrée à
  // l'avant, toit plat cerclé d'une rambarde où s'affichent les objets filtrés
  depot_n2: { parts: lotADepot(2) },
  // generator : turbine couchée à carter tourné (bandeau d'équipe, prise d'air à hélice et ogive ambre) sur
  // berceaux de béton, échappement coudé, deux bobines de cuivre à anneaux lumineux et coiffes, câbles gainés,
  // coffret de commande ; pièces fines : cerclages, traversées isolantes, presse-étoupes
  generator: {
    parts: [
      ...socle(2),
      ...filets(2),
      // dalle et berceaux de béton
      { shape: "bevel", size: [1.1,0.06,1.5], pos: [-0.38,0.28,-0.07], bevel: 0.02, color: "concrete" },
      ...[-0.42, 0.28].map((z): Part => ({ shape: "extrude", profile: [[-0.4,0],[0.4,0],[0.4,0.34],[0.32,0.34],[0.28,0.27],[0.14,0.2],[-0.14,0.2],[-0.28,0.27],[-0.32,0.34],[-0.4,0.34]], depth: 0.14, bevel: 0.02, pos: [-0.38,0.31,z], color: "concrete" })),
      // turbine : carter tourné (axe avant-arrière), bandeau d'équipe, cerclages, filet
      { shape: "lathe", sides: 16, pos: [-0.38,0.95,0], rot: [90,0,0], color: "light", profile: [[0,-0.72],[0.2,-0.7],[0.34,-0.62],[0.43,-0.5],[0.46,-0.36],[0.46,0.3],[0.5,0.34],[0.5,0.5],[0.46,0.56],[0.42,0.56],[0.42,0.47],[0,0.47]] },
      { shape: "cylinder", sides: 16, radius: 0.48, height: 0.42, pos: [-0.38,0.95,-0.12], rot: [90,0,0], color: "faction" },
      ...[-0.42, 0.2].map((z): Part => ({ shape: "torus", radius: 0.465, tube: 0.022, sides: 16, pos: [-0.38,0.95,z], rot: [90,0,0], color: "steel", fine: true })),
      { shape: "box", size: [0.03,0.05,0.6], pos: [-0.85,0.95,-0.05], color: "glow" },
      { shape: "bevel", size: [0.3,0.05,0.3], pos: [-0.38,1.42,-0.12], bevel: 0.015, color: "dark" },
      ...[-0.22, -0.12, -0.02].map((z): Part => ({ shape: "box", size: [0.24,0.02,0.04], pos: [-0.38,1.45,z], color: "black", fine: true })),
      // prise d'air : fond noir, pales d'acier, ogive (elles tournent quand le générateur produit)
      { shape: "cylinder", sides: 16, radius: 0.42, height: 0.02, pos: [-0.38,0.95,0.48], rot: [90,0,0], color: "black" },
      { use: "axe", pos: [-0.38,0.95,0.52], pivot: "tourne|z,1.6#turbine" },
      ...[10, 55, 100, 145].map((a): Part => ({ shape: "box", size: [0.76,0.08,0.015], pos: [-0.38,0.95,0.52], rot: [0,0,a], color: "steel", parent: "tourne|z,1.6#turbine" })),
      { shape: "lathe", sides: 10, pos: [-0.38,0.95,0.49], rot: [90,0,0], color: "steel", parent: "tourne|z,1.6#turbine", profile: [[0,0],[0.1,0],[0.1,0.04],[0.08,0.09],[0.04,0.13],[0,0.14]] },
      { shape: "sphere", radius: 0.04, pos: [-0.38,0.95,0.63], color: "amber" },
      // échappement coudé à l'arrière
      { shape: "tube", radius: 0.07, sides: 10, path: [[-0.38,0.95,-0.66],[-0.38,0.95,-0.84],[-0.38,1.3,-0.84]], bend: 0.12, color: "steel" },
      { shape: "torus", radius: 0.075, tube: 0.018, sides: 10, pos: [-0.38,1.26,-0.84], color: "dark", fine: true },
      { fumee: "noire", pos: [-0.38,1.32,-0.84], radius: 0.07 },
      // bobine arrière : embase, enroulement de cuivre, anneaux lumineux, coiffe d'équipe, traversée isolante
      { shape: "cylinder", sides: 12, radius: 0.34, height: 0.06, bevel: 0.015, pos: [0.55,0.28,-0.45], color: "steel" },
      { shape: "cylinder", sides: 12, radius: 0.28, height: 0.88, pos: [0.55,0.75,-0.45], color: "copper" },
      ...[0.55, 0.75, 0.95].map((y): Part => ({ shape: "cylinder", sides: 12, radius: 0.305, height: 0.05, pos: [0.55,y,-0.45], color: "glow" })),
      { shape: "cylinder", sides: 12, radius: 0.36, height: 0.14, bevel: 0.03, pos: [0.55,1.25,-0.45], color: "faction" },
      { shape: "cylinder", sides: 8, radius: 0.2, height: 0.05, pos: [0.55,1.33,-0.45], color: "dark" },
      { shape: "lathe", sides: 8, pos: [0.55,1.34,-0.45], color: "light", fine: true, profile: [[0.06,0],[0.085,0.02],[0.06,0.04],[0.085,0.06],[0.06,0.08],[0.04,0.12],[0,0.13]] },
      { shape: "box", size: [0.08,0.05,0.03], pos: [0.55,1.25,-0.09], color: "amber" },
      // bobine avant, coiffe claire
      { shape: "cylinder", sides: 12, radius: 0.31, height: 0.06, bevel: 0.015, pos: [0.6,0.28,0.4], color: "steel" },
      { shape: "cylinder", sides: 12, radius: 0.25, height: 0.66, pos: [0.6,0.64,0.4], color: "copper" },
      ...[0.55, 0.78].map((y): Part => ({ shape: "cylinder", sides: 12, radius: 0.275, height: 0.05, pos: [0.6,y,0.4], color: "glow" })),
      { shape: "cylinder", sides: 12, radius: 0.32, height: 0.12, bevel: 0.03, pos: [0.6,1.03,0.4], color: "light" },
      { shape: "cylinder", sides: 8, radius: 0.16, height: 0.04, pos: [0.6,1.1,0.4], color: "faction" },
      { shape: "lathe", sides: 8, pos: [0.6,1.11,0.4], color: "light", fine: true, profile: [[0.05,0],[0.075,0.02],[0.05,0.04],[0.075,0.06],[0.05,0.08],[0.035,0.11],[0,0.12]] },
      // câbles gainés de la turbine aux bobines, presse-étoupes
      { shape: "tube", radius: 0.045, path: [[0.0,1.12,-0.4],[0.12,1.3,-0.42],[0.3,1.3,-0.45]], bend: 0.1, color: "rubber" },
      { shape: "tube", radius: 0.045, path: [[0.04,0.7,0.12],[0.22,0.7,0.2],[0.38,0.7,0.36]], bend: 0.1, color: "rubber" },
      { shape: "tube", radius: 0.04, path: [[0.55,0.36,-0.15],[0.55,0.36,0.0],[0.6,0.36,0.12]], bend: 0.08, color: "rubber" },
      { shape: "cylinder", sides: 8, radius: 0.06, height: 0.06, pos: [0.29,1.3,-0.45], rot: [0,0,90], color: "steel", fine: true },
      { shape: "cylinder", sides: 8, radius: 0.06, height: 0.06, pos: [0.37,0.7,0.35], rot: [0,0,90], color: "steel", fine: true },
      // coffret de commande à écran et voyant
      { shape: "bevel", size: [0.3,0.36,0.2], pos: [0.12,0.45,0.8], bevel: 0.03, color: "light" },
      { shape: "box", size: [0.2,0.08,0.01], pos: [0.12,0.52,0.905], color: "glow" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [0.12,0.38,0.9], color: "amber" },
      { shape: "box", size: [0.26,0.03,0.16], pos: [0.12,0.645,0.8], color: "faction" },
    ],
  },
  // generator_n2 : niveau 2, turbine agrandie à anneau lumineux d'entrée d'air, carter cerclé et radiateur à
  // ailettes sur le dessus, trois bobines de cuivre en rang (dont une haute à quatre anneaux), câbles épais à
  // colliers ambre ; pièces fines : cerclages, conduites du radiateur, traversées isolantes
  generator_n2: {
    parts: [
      ...socle(2),
      ...filets(2),
      { shape: "bevel", size: [1.16,0.06,1.56], pos: [-0.33,0.28,-0.08], bevel: 0.02, color: "concrete" },
      ...[-0.45, 0.3].map((z): Part => ({ shape: "extrude", profile: [[-0.42,0],[0.42,0],[0.42,0.36],[0.33,0.36],[0.3,0.3],[0.15,0.22],[-0.15,0.22],[-0.3,0.3],[-0.33,0.36],[-0.42,0.36]], depth: 0.14, bevel: 0.02, pos: [-0.33,0.31,z], color: "concrete" })),
      // turbine agrandie, anneau lumineux d'entrée d'air
      { shape: "lathe", sides: 16, pos: [-0.33,1.006,0], rot: [90,0,0], color: "light", profile: [[0,-0.78],[0.22,-0.76],[0.37,-0.67],[0.46,-0.54],[0.5,-0.39],[0.5,0.32],[0.54,0.37],[0.54,0.54],[0.5,0.6],[0.45,0.6],[0.45,0.51],[0,0.51]] },
      { shape: "cylinder", sides: 16, radius: 0.515, height: 0.3, pos: [-0.33,1.006,-0.05], rot: [90,0,0], color: "faction" },
      ...[-0.3, 0.2].map((z): Part => ({ shape: "cylinder", sides: 16, radius: 0.52, height: 0.05, pos: [-0.33,1.006,z], rot: [90,0,0], color: "dark" })),
      ...[-0.5, 0.27].map((z): Part => ({ shape: "torus", radius: 0.5, tube: 0.02, sides: 16, pos: [-0.33,1.006,z], rot: [90,0,0], color: "steel", fine: true })),
      { shape: "torus", radius: 0.49, tube: 0.03, sides: 16, pos: [-0.33,1.006,0.6], rot: [90,0,0], color: "glow" },
      { shape: "box", size: [0.03,0.05,0.6], pos: [-0.84,1.006,-0.05], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.45, height: 0.02, pos: [-0.33,1.006,0.52], rot: [90,0,0], color: "black" },
      { use: "axe", pos: [-0.33,1.006,0.56], pivot: "tourne|z,1.6#turbine" },
      ...[10, 55, 100, 145].map((a): Part => ({ shape: "box", size: [0.82,0.09,0.015], pos: [-0.33,1.006,0.56], rot: [0,0,a], color: "steel", parent: "tourne|z,1.6#turbine" })),
      { shape: "lathe", sides: 10, pos: [-0.33,1.006,0.53], rot: [90,0,0], color: "steel", parent: "tourne|z,1.6#turbine", profile: [[0,0],[0.11,0],[0.11,0.04],[0.09,0.1],[0.045,0.14],[0,0.15]] },
      { shape: "sphere", radius: 0.045, pos: [-0.33,1.006,0.68], color: "amber" },
      { shape: "tube", radius: 0.075, sides: 10, path: [[-0.33,1.0,-0.72],[-0.33,1.0,-0.88],[-0.33,1.4,-0.88]], bend: 0.13, color: "steel" },
      { fumee: "noire", pos: [-0.33,1.42,-0.88], radius: 0.075 },
      // radiateur à ailettes sur le carter, conduites
      { shape: "bevel", size: [0.5,0.16,0.62], pos: [-0.33,1.56,-0.22], bevel: 0.03, color: "dark" },
      ...[-0.2, -0.1, 0, 0.1, 0.2].map((dx): Part => ({ shape: "box", size: [0.04,0.12,0.56], pos: [-0.33 + dx,1.65,-0.22], color: "steel" })),
      { shape: "box", size: [0.46,0.02,0.03], pos: [-0.33,1.62,0.1], color: "glow" },
      ...[-0.53, -0.13].map((x): Part => ({ shape: "tube", radius: 0.03, path: [[x,1.4,-0.45],[x,1.52,-0.45]], color: "copper", fine: true })),
      // bobines en rang sur la droite
      ...[[0.6,-0.58,0.27,1.1],[0.62,0.04,0.25,0.85],[0.62,0.63,0.23,0.6]].flatMap(([x, z, r, h], i): Part[] => [
        { shape: "cylinder", sides: 12, radius: r + 0.06, height: 0.06, bevel: 0.015, pos: [x,0.28,z], color: "steel" },
        { shape: "cylinder", sides: 12, radius: r, height: h, pos: [x,0.31 + h / 2,z], color: "copper" },
        ...[0.55, 0.75, 0.95, 1.15].filter((y) => y < 0.25 + h).map((y): Part => ({ shape: "cylinder", sides: 12, radius: r + 0.025, height: 0.05, pos: [x,y,z], color: "glow" })),
        { shape: "cylinder", sides: 12, radius: r + 0.06, height: 0.14, bevel: 0.03, pos: [x,0.38 + h,z], color: i === 2 ? "light" : "faction" },
        { shape: "cylinder", sides: 8, radius: r * 0.6, height: 0.04, pos: [x,0.46 + h,z], color: i === 2 ? "faction" : "dark" },
        { shape: "lathe", sides: 8, pos: [x,0.47 + h,z], color: "light", fine: true, profile: [[0.05,0],[0.075,0.02],[0.05,0.04],[0.075,0.06],[0.05,0.08],[0.035,0.11],[0,0.12]] },
      ]),
      // câbles épais, colliers ambre
      { shape: "tube", radius: 0.06, path: [[-0.05,1.38,-0.5],[0.15,1.44,-0.5],[0.33,1.44,-0.56]], bend: 0.1, color: "rubber" },
      { shape: "tube", radius: 0.06, path: [[0.04,1.18,0.04],[0.36,1.18,0.04]], color: "rubber" },
      { shape: "tube", radius: 0.05, path: [[0.0,0.75,0.4],[0.2,0.75,0.55],[0.4,0.75,0.6]], bend: 0.1, color: "rubber" },
      { shape: "box", size: [0.06,0.16,0.16], pos: [0.2,1.44,-0.51], color: "amber" },
      { shape: "box", size: [0.06,0.16,0.16], pos: [0.24,1.18,0.04], color: "amber" },
      // coffret de commande
      { shape: "bevel", size: [0.26,0.34,0.18], pos: [0.1,0.44,0.83], bevel: 0.03, color: "light" },
      { shape: "box", size: [0.18,0.07,0.01], pos: [0.1,0.5,0.925], color: "glow" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [0.1,0.37,0.92], color: "amber" },
    ],
  },
  // generator_n3 : niveau 3, turbine double sous un carénage à évents lumineux, tour de refroidissement
  // hyperbolique fumante, haute bobine de cuivre à cinq anneaux, cheminée à bagues, plaque cerclée d'un rebord
  // blindé à bande de danger ; pièces fines : boulons, louvres, cerclages, échelle, traversées
  generator_n3: {
    parts: [
      ...socle(2),
      ...filets(2),
      // plaque renforcée : rebord blindé, bande de danger à l'avant, coins boulonnés
      { shape: "box", size: [0.1,0.08,1.84], pos: [0.9,0.29,0], color: "steel", mirror: true },
      { shape: "box", size: [1.84,0.08,0.1], pos: [0,0.29,-0.9], color: "steel" },
      { shape: "box", size: [1.5,0.06,0.1], pos: [0,0.28,0.9], color: "hazard" },
      { shape: "box", size: [0.2,0.14,0.2], pos: [0.88,0.32,0.88], color: "light", mirror: true },
      { shape: "box", size: [0.2,0.14,0.2], pos: [0.88,0.32,-0.88], color: "light", mirror: true },
      ...[[0.84,0.84],[0.92,0.92],[0.84,-0.84],[0.92,-0.92]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.022, height: 0.03, pos: [x,0.4,z], color: "dark", mirror: true, fine: true })),
      // turbine double : carters tournés, anneaux lumineux d'entrée d'air, pales, ogives
      { shape: "box", size: [1.8,0.08,1.0], pos: [0,0.29,0.24], color: "concrete" },
      { shape: "lathe", sides: 16, pos: [0.45,0.796,0.3], rot: [90,0,0], color: "light", mirror: true, profile: [[0,-0.56],[0.22,-0.52],[0.33,-0.42],[0.36,-0.28],[0.36,0.23],[0.39,0.27],[0.39,0.44],[0,0.44]] },
      { shape: "torus", radius: 0.36, tube: 0.025, sides: 16, pos: [0.45,0.796,0.74], rot: [90,0,0], color: "glow", mirror: true },
      { shape: "cylinder", sides: 16, radius: 0.33, height: 0.02, pos: [0.45,0.796,0.745], rot: [90,0,0], color: "black", mirror: true },
      // roues des deux turbines (un pivot chacune : une pièce symétrique ne peut pas tourner à part)
      ...([[0.45, "tourne|z,1.7#turbine_d"], [-0.45, "tourne|z,-1.5#turbine_g"]] as const).flatMap(([x, piv]): Part[] => [
        { use: "axe", pos: [x,0.796,0.76], pivot: piv },
        ...[10, 70, 130].map((a): Part => ({ shape: "box", size: [0.6,0.07,0.015], pos: [x,0.796,0.76], rot: [0,0,x > 0 ? a : -a], color: "steel", parent: piv })),
        { shape: "cone", sides: 10, radius: 0.08, height: 0.12, pos: [x,0.796,0.81], rot: [90,0,0], color: "steel", parent: piv },
      ]),
      { shape: "box", size: [0.05,0.05,0.03], pos: [0.45,0.796,0.875], color: "amber", mirror: true },
      { shape: "extrude", profile: [[-0.3,0],[0.3,0],[0.3,0.2],[0.2,0.2],[0.12,0.13],[-0.12,0.13],[-0.2,0.2],[-0.3,0.2]], depth: 0.12, pos: [0.45,0.33,0.62], color: "concrete", mirror: true, fine: true },
      // carénage profilé, dessus d'équipe, évents lumineux
      { shape: "extrude", profile: [[-0.91,0],[0.91,0],[0.91,0.34],[0.76,0.5],[-0.76,0.5],[-0.91,0.34]], depth: 0.56, bevel: 0.03, pos: [0,0.75,0.04], color: "dark" },
      { shape: "bevel", size: [1.5,0.08,0.46], pos: [0,1.28,0.04], bevel: 0.025, color: "faction" },
      { shape: "box", size: [0.5,0.05,0.03], pos: [0,1.1,0.335], color: "glow" },
      { shape: "box", size: [0.5,0.05,0.03], pos: [0,0.96,0.335], color: "glow" },
      ...[-0.1, 0.04, 0.18].map((z): Part => ({ shape: "box", size: [1.2,0.04,0.06], pos: [0,1.33,z], color: "glow" })),
      ...[-0.03, 0.11].map((z): Part => ({ shape: "box", size: [1.24,0.05,0.03], pos: [0,1.34,z], color: "black", fine: true })),
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.7,1.0,0.335], color: "amber", mirror: true },
      // tour de refroidissement hyperbolique, bandeau d'équipe, panache
      { shape: "lathe", sides: 16, pos: [-0.52,0,-0.56], color: "light", profile: [[0.35,0.25],[0.31,0.6],[0.27,0.95],[0.26,1.2],[0.28,1.5],[0.31,1.72],[0.32,1.77],[0.28,1.77],[0.26,1.62]] },
      { shape: "cylinder", sides: 12, radius: 0.27, height: 0.02, pos: [-0.52,1.62,-0.56], color: "black" },
      { shape: "cylinder", sides: 12, radius: 0.275, height: 0.14, pos: [-0.52,1.15,-0.56], color: "faction" },
      { shape: "torus", radius: 0.285, tube: 0.022, sides: 16, pos: [-0.52,0.98,-0.56], color: "glow" },
      { shape: "sphere", radius: 0.27, detail: 1, pos: [-0.52,1.86,-0.56], scale: [1,0.45,1], color: "light" },
      { fumee: "vapeur", pos: [-0.52,1.9,-0.56], radius: 0.28 },
      { use: "echelle", pos: [-0.52,0.3,-0.23], scale: [0.7,1.2,1] },
      // haute bobine à cinq anneaux, sphère lumineuse
      { shape: "cylinder", sides: 12, radius: 0.32, height: 0.06, bevel: 0.015, pos: [0.55,0.28,-0.56], color: "steel" },
      { shape: "cylinder", sides: 12, radius: 0.26, height: 1.3, pos: [0.55,0.96,-0.56], color: "copper" },
      ...[0.55, 0.75, 0.95, 1.15, 1.35].map((y): Part => ({ shape: "cylinder", sides: 12, radius: 0.285, height: 0.05, pos: [0.55,y,-0.56], color: "glow" })),
      { shape: "cylinder", sides: 12, radius: 0.32, height: 0.14, bevel: 0.03, pos: [0.55,1.65,-0.56], color: "faction" },
      { shape: "sphere", radius: 0.1, pos: [0.55,1.78,-0.56], color: "glow" },
      ...[0, 120, 240].map((a): Part => ({ shape: "box", size: [0.03,0.12,0.03], pos: [0.55 + 0.2 * Math.sin((a * Math.PI) / 180),1.78,-0.56 + 0.2 * Math.cos((a * Math.PI) / 180)], color: "steel", fine: true })),
      // cheminée à bagues
      { shape: "lathe", sides: 10, pos: [0.03,0,-0.75], color: "steel", profile: [[0.13,0.25],[0.13,0.36],[0.1,0.42],[0.1,2.24],[0.12,2.26],[0.12,2.35],[0.08,2.35],[0.08,2.22]] },
      { shape: "cylinder", sides: 10, radius: 0.115, height: 0.2, pos: [0.03,1.9,-0.75], color: "faction" },
      ...[1.6, 2.1].map((y): Part => ({ shape: "cylinder", sides: 10, radius: 0.115, height: 0.05, pos: [0.03,y,-0.75], color: "glow" })),
      { shape: "cylinder", sides: 8, radius: 0.08, height: 0.02, pos: [0.03,2.3,-0.75], color: "black" },
      { fumee: "noire", pos: [0.03,2.35,-0.75], radius: 0.08 },
      // câbles des turbines vers la bobine
      { shape: "tube", radius: 0.05, path: [[0.6,1.0,-0.2],[0.6,1.2,-0.3],[0.55,1.25,-0.3]], bend: 0.08, color: "rubber", fine: true },
      { shape: "tube", radius: 0.045, path: [[-0.3,1.0,-0.2],[-0.3,1.1,-0.4],[-0.36,1.1,-0.5]], bend: 0.08, color: "rubber", fine: true },
    ],
  },
  // main_generator : générateur de départ (3 × 3), voir generateurPrincipal
  main_generator: { parts: generateurPrincipal(1) },
  // main_generator_n2 : zone électrique agrandie (+50 %) : mât rehaussé à cinq anneaux et couronne
  // d'émetteurs, plateforme à bande de danger, quatre antennes relais aux coins
  main_generator_n2: { parts: generateurPrincipal(2) },
  // pylon : pied de béton et embase d'équipe, mât effilé haubané de jambes de force, traverse à isolateurs à
  // disques lumineux, feu ambre (pièces fines : jambes de force, disques, boulons)
  pylon: {
    parts: [
      { shape: "box", size: [0.6,0.1,0.6], pos: [0,0.05,0], color: "concrete" },
      { shape: "cylinder", sides: 6, radius: 0.22, radiusTop: 0.15, height: 0.26, pos: [0,0.23,0], rot: [0,30,0], color: "faction" },
      { shape: "cylinder", sides: 6, radius: 0.1, radiusTop: 0.045, height: 1.55, pos: [0,1.13,0], color: "steel" },
      { shape: "box", size: [0.74,0.07,0.08], pos: [0,1.4,0], color: "light" },
      { shape: "box", size: [0.42,0.06,0.06], pos: [0,1.12,0], color: "metal" },
      { shape: "cylinder", sides: 6, radius: 0.035, height: 0.16, pos: [0.32,1.29,0], color: "glow", mirror: true },
      ...[1.33, 1.28, 1.23].map((y): Part => ({ shape: "cylinder", sides: 6, radius: 0.065, height: 0.02, pos: [0.32,y,0], color: "light", mirror: true, fine: true })),
      { shape: "box", size: [0.03,0.6,0.03], pos: [0.17,0.6,0], rot: [0,0,14], color: "metal", fine: true },
      { shape: "box", size: [0.03,0.6,0.03], pos: [-0.17,0.6,0], rot: [0,0,-14], color: "metal", fine: true },
      { shape: "box", size: [0.03,0.6,0.03], pos: [0,0.6,0.17], rot: [-14,0,0], color: "metal", fine: true },
      { shape: "box", size: [0.03,0.6,0.03], pos: [0,0.6,-0.17], rot: [14,0,0], color: "metal", fine: true },
      { shape: "cone", sides: 5, radius: 0.08, height: 0.22, pos: [0,1.85,0], color: "faction" },
      { shape: "sphere", radius: 0.07, pos: [0,1.98,0], color: "amber" },
    ],
  },
  // hydro_plant : deux tours de refroidissement hyperboliques fumantes (bandeau d'équipe, anneau lumineux),
  // cheminée à bagues, trois conduites de cuivre et d'acier à brides sur berceaux de béton, station de pompage,
  // petit dôme ; pièces fines : brides, vannes, échelles, rambardes
  hydro_plant: {
    parts: [
      ...socle(3),
      ...filets(3),
      // dalles de béton sous les tours
      { shape: "cylinder", sides: 16, radius: 0.62, height: 0.06, pos: [-0.3,0.28,-0.6], color: "concrete" },
      { shape: "cylinder", sides: 16, radius: 0.66, height: 0.06, pos: [0.72,0.28,-0.3], color: "concrete" },
      // tour de refroidissement arrière gauche
      { shape: "lathe", sides: 16, pos: [-0.3,0,-0.6], color: "light", profile: [[0.55,0.3],[0.5,0.55],[0.45,0.85],[0.42,1.12],[0.43,1.38],[0.46,1.6],[0.48,1.68],[0.44,1.68],[0.42,1.52]] },
      ...[0, 60, 120, 180, 240, 300].map((a): Part => ({ shape: "box", size: [0.06,0.12,0.06], pos: [-0.3 + 0.55 * Math.sin((a * Math.PI) / 180),0.33,-0.6 + 0.55 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "concrete", fine: true })),
      { shape: "cylinder", sides: 12, radius: 0.42, height: 0.02, pos: [-0.3,1.52,-0.6], color: "black" },
      { shape: "cylinder", sides: 16, radius: 0.435, height: 0.16, pos: [-0.3,1.1,-0.6], color: "faction" },
      { shape: "torus", radius: 0.46, tube: 0.025, sides: 16, pos: [-0.3,0.9,-0.6], color: "glow" },
      { shape: "sphere", radius: 0.32, detail: 1, pos: [-0.3,1.76,-0.6], scale: [1,0.45,1], color: "light" },
      { shape: "sphere", radius: 0.2, detail: 1, pos: [-0.22,1.84,-0.66], scale: [1,0.5,1], color: "light" },
      { use: "echelle", pos: [-0.3,0.3,-0.06], scale: [0.7,1.3,1] },
      // tour de refroidissement droite
      { shape: "lathe", sides: 16, pos: [0.72,0,-0.3], color: "light", profile: [[0.6,0.28],[0.54,0.5],[0.48,0.78],[0.46,1.02],[0.47,1.25],[0.51,1.46],[0.52,1.55],[0.48,1.55],[0.46,1.4]] },
      ...[0, 60, 120, 180, 240, 300].map((a): Part => ({ shape: "box", size: [0.06,0.12,0.06], pos: [0.72 + 0.6 * Math.sin((a * Math.PI) / 180),0.33,-0.3 + 0.6 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "concrete", fine: true })),
      { shape: "cylinder", sides: 12, radius: 0.46, height: 0.02, pos: [0.72,1.4,-0.3], color: "black" },
      { shape: "cylinder", sides: 16, radius: 0.475, height: 0.16, pos: [0.72,1.02,-0.3], color: "faction" },
      { shape: "torus", radius: 0.5, tube: 0.025, sides: 16, pos: [0.72,0.82,-0.3], color: "glow" },
      { shape: "sphere", radius: 0.36, detail: 1, pos: [0.72,1.63,-0.3], scale: [1,0.45,1], color: "light" },
      { shape: "sphere", radius: 0.22, detail: 1, pos: [0.82,1.72,-0.36], scale: [1,0.5,1], color: "light" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [0.72,1.02,0.18], color: "amber" },
      // cheminée à bagues
      { shape: "lathe", sides: 12, pos: [-1.08,0,-1.0], color: "steel", profile: [[0.22,0.25],[0.22,0.34],[0.18,0.4],[0.17,1.5],[0.21,1.54],[0.21,1.63],[0.15,1.63],[0.15,1.5]] },
      { shape: "cylinder", sides: 12, radius: 0.185, height: 0.06, pos: [-1.08,1.3,-1.0], color: "glow" },
      { shape: "cylinder", sides: 12, radius: 0.185, height: 0.14, pos: [-1.08,1.0,-1.0], color: "faction" },
      { shape: "cylinder", sides: 8, radius: 0.15, height: 0.02, pos: [-1.08,1.6,-1.0], color: "black" },
      // station de pompage à l'avant gauche (toit d'équipe, grille)
      { shape: "bevel", size: [0.5,0.5,1.0], pos: [-1.18,0.5,0.8], bevel: 0.04, color: "dark" },
      { shape: "bevel", size: [0.54,0.08,1.04], pos: [-1.18,0.78,0.8], bevel: 0.025, color: "faction" },
      ...[0.5, 0.8, 1.1].map((z): Part => ({ shape: "box", size: [0.03,0.24,0.18], pos: [-0.92,0.5,z], color: "black", fine: true })),
      { shape: "box", size: [0.03,0.04,0.8], pos: [-0.925,0.68,0.8], color: "glow" },
      // volant d'inertie de la pompe (axe x) sur deux paliers : il tourne quand la centrale produit
      ...[0.62, 0.98].map((z): Part => ({ shape: "bevel", size: [0.1,0.24,0.06], pos: [-1.18,0.94,z], bevel: 0.015, color: "steel" })),
      { shape: "cylinder", sides: 8, radius: 0.025, height: 0.42, pos: [-1.18,1.04,0.8], rot: [90,0,0], color: "dark" },
      { shape: "torus", radius: 0.2, tube: 0.035, sides: 16, pos: [-1.18,1.04,0.8], rot: [0,0,90], color: "steel", pivot: "tourne|x,0.9#volant" },
      ...[0, 60, 120].map((a): Part => ({ shape: "box", size: [0.03,0.4,0.035], pos: [-1.18,1.04,0.8], rot: [a,0,0], color: "metal", parent: "tourne|x,0.9#volant" })),
      { shape: "cylinder", sides: 10, radius: 0.05, height: 0.08, pos: [-1.18,1.04,0.8], rot: [0,0,90], color: "faction", parent: "tourne|x,0.9#volant" },
      { shape: "box", size: [0.05,0.07,0.07], pos: [-1.18,1.24,0.8], color: "hazard", parent: "tourne|x,0.9#volant" },
      // deux pistons de part et d'autre du volant, en quinconce, au rythme du volant
      ...([[0.42, "va|t:0,0.09,0|f:0.9#piston_a"], [1.18, "va|t:0,0.09,0|f:0.9|p:0.5#piston_b"]] as const).flatMap(([z, piv]): Part[] => [
        { shape: "cylinder", sides: 10, radius: 0.065, height: 0.14, bevel: 0.015, pos: [-1.18,0.89,z], color: "metal" },
        { shape: "cylinder", sides: 8, radius: 0.028, height: 0.2, pos: [-1.18,1.02,z], color: "steel", pivot: piv },
        { shape: "cylinder", sides: 8, radius: 0.045, height: 0.04, bevel: 0.01, pos: [-1.18,1.12,z], color: "faction", parent: piv },
      ]),
      // trois conduites à brides sur berceaux de béton
      ...[[0.45,"copper"],[0.8,"steel"],[1.15,"copper"]].map(([z, c]): Part => ({ shape: "tube", radius: 0.13, sides: 12, path: [[-0.93,0.48,z as number],[0.2,0.48,z as number]], color: c as Part["color"] })),
      ...[0.45, 0.8, 1.15].flatMap((z): Part[] => [-0.65, -0.05].map((x): Part => ({ shape: "torus", radius: 0.14, tube: 0.025, sides: 12, pos: [x,0.48,z], rot: [0,0,90], color: "dark", fine: true }))),
      ...[-0.75, -0.15].map((x): Part => ({ shape: "extrude", profile: [[-0.48,0],[0.48,0],[0.48,0.16],[0.42,0.16],[0.35,0.1],[0.28,0.16],[0.07,0.16],[0,0.1],[-0.07,0.16],[-0.28,0.16],[-0.35,0.1],[-0.42,0.16],[-0.48,0.16]], depth: 0.1, pos: [x,0.25,0.8], rot: [0,90,0], color: "concrete" })),
      { shape: "cylinder", sides: 12, radius: 0.15, height: 0.05, pos: [0.22,0.48,0.8], rot: [0,0,90], color: "glow" },
      { use: "vanne", pos: [-0.35,0.6,0.45] },
      { use: "vanne", pos: [-0.35,0.6,1.15] },
      // petit dôme avant droit sur embase, anneau lumineux
      { shape: "cylinder", sides: 16, radius: 0.34, height: 0.14, bevel: 0.03, pos: [0.85,0.32,0.8], color: "dark" },
      { shape: "lathe", sides: 16, pos: [0.85,0.38,0.8], color: "light", profile: [[0,0],[0.32,0],[0.29,0.12],[0.22,0.22],[0.12,0.28],[0,0.3]] },
      { shape: "torus", radius: 0.32, tube: 0.02, sides: 16, pos: [0.85,0.4,0.8], color: "glow" },
      { shape: "cylinder", sides: 10, radius: 0.08, height: 0.05, pos: [0.85,0.69,0.8], color: "faction" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [0.85,0.36,1.15], color: "amber" },
      { use: "garde_corps", pos: [0.85,0.25,1.42], scale: [1.0,0.8,1] },
    ],
  },
  // land_factory : hangar à voûte d'équipe sur arcs clairs et verrière, grand portail à rideau métallique,
  // parvis de béton, module de ventilation à hélice, cuve et conduites, cheminée évasée ; pièces fines :
  // pilastres, lames du rideau, échelle, garde-corps, antenne
  land_factory: {
    parts: [
      ...socle(5),
      ...filets(5),
      // parvis de béton et rampe de sortie
      { shape: "bevel", size: [2.6,0.06,0.95], pos: [0,0.28,2.0], bevel: 0.02, color: "concrete" },
      { shape: "box", size: [2.0,0.03,0.5], pos: [0,0.32,2.05], color: "hazard" },
      // hall : murs sombres, pilastres clairs, filets
      { shape: "bevel", size: [3.8,1.0,3.5], pos: [0,0.75,-0.3], color: "dark" },
      ...[-1.6, -0.75, 0.1, 0.95].map((z): Part => ({ shape: "box", size: [0.1,0.95,0.14], pos: [1.92,0.75,z], color: "light", mirror: true, fine: true })),
      { shape: "box", size: [0.04,0.05,3.0], pos: [1.92,1.12,-0.35], color: "glow", mirror: true },
      // voûte d'équipe, quatre arcs clairs, verrière lumineuse au faîte
      { shape: "extrude", profile: arc(1.85, 0.95, 0, 9), depth: 3.3, pos: [0,1.24,-0.35], color: "faction" },
      ...[-1.85, -0.85, 0.15, 1.15].map((z): Part => ({ shape: "extrude", profile: arc(1.92, 1.02, 0.12, 9), depth: 0.12, pos: [0,1.24,z], color: "light" })),
      { shape: "bevel", size: [0.5,0.06,3.1], pos: [0,2.19,-0.35], bevel: 0.02, color: "glass" },
      { shape: "box", size: [0.04,0.03,3.0], pos: [0,2.23,-0.35], color: "glow" },
      // portail : piliers, linteau à bandeau d'équipe, rideau métallique à lames, filets
      { shape: "bevel", size: [0.4,1.95,0.55], pos: [1.2,1.2,1.5], color: "light", mirror: true },
      { shape: "bevel", size: [2.8,0.42,0.6], pos: [0,2.05,1.5], color: "light" },
      { shape: "bevel", size: [2.4,0.14,0.08], pos: [0,2.07,1.82], bevel: 0.02, color: "faction" },
      // (fond du hall, sombre, derrière les vantaux)
      { shape: "box", size: [2.0,1.55,0.04], pos: [0,1.02,1.47], color: "black" },
      // vantaux : deux portes à lames sur gonds verticaux, qui s'ouvrent vers l'extérieur quand une unité sort
      ...vantauxUsine(),
      { shape: "box", size: [1.9,0.05,0.03], pos: [0,1.72,1.66], color: "glow" },
      { shape: "box", size: [0.04,1.4,0.03], pos: [0.97,1.0,1.66], color: "glow", mirror: true },
      { shape: "cylinder", sides: 10, radius: 0.07, height: 0.08, pos: [1.2,2.3,1.5], color: "amber", mirror: true },
      // module gauche : ventilation à hélice (pivot), grille
      { shape: "bevel", size: [0.8,1.0,1.6], pos: [-2.05,0.75,1.0], color: "light" },
      { shape: "bevel", size: [0.66,0.1,1.4], pos: [-2.05,1.3,1.0], color: "faction" },
      { shape: "lathe", sides: 16, pos: [-2.05,1.3,1.0], color: "dark", profile: [[0.24,0],[0.3,0],[0.3,0.16],[0.26,0.16],[0.26,0.04],[0.24,0.04]] },
      { shape: "cylinder", sides: 10, radius: 0.06, height: 0.12, pos: [-2.05,1.4,1.0], color: "metal", pivot: "rotor_v" },
      ...[0, 120, 240].map((a): Part => ({ shape: "box", size: [0.42,0.015,0.08], pos: [-2.05,1.42,1.0], rot: [12,a,0], color: "steel", parent: "rotor_v" })),
      ...[0.55, 0.75, 0.95].map((y): Part => ({ shape: "box", size: [0.03,0.05,0.9], pos: [-2.46,y,1.0], color: "black", fine: true })),
      { shape: "box", size: [0.03,0.05,1.2], pos: [-2.46,1.12,1.0], color: "glow" },
      // module droit : cuve, conduite coudée vers le hall
      { shape: "bevel", size: [0.8,0.7,1.7], pos: [2.05,0.6,1.0], color: "dark" },
      { use: "cuve", pos: [2.05,0.95,1.25], scale: [0.6,0.9,0.6] },
      { shape: "cylinder", sides: 16, radius: 0.31, height: 0.12, pos: [2.05,1.35,1.25], color: "faction" },
      { shape: "tube", radius: 0.05, path: [[2.05,1.2,0.9],[2.05,1.2,0.5],[1.9,1.2,0.3]], bend: 0.12, color: "copper" },
      { shape: "torus", radius: 0.065, tube: 0.018, sides: 10, pos: [2.05,1.2,0.65], rot: [90,0,0], color: "steel", fine: true },
      { shape: "box", size: [0.08,0.06,0.03], pos: [2.05,0.75,1.86], color: "amber" },
      // arrière : machinerie, cheminée évasée, échelle, antenne
      { shape: "bevel", size: [1.3,0.55,0.6], pos: [0.95,1.55,-1.85], color: "metal" },
      ...[0.55, 0.95, 1.35].map((x): Part => ({ shape: "box", size: [0.25,0.04,0.5], pos: [x,1.84,-1.85], color: "dark", fine: true })),
      { shape: "box", size: [0.08,0.06,0.03], pos: [0.95,1.6,-1.54], color: "amber" },
      { shape: "lathe", sides: 16, pos: [-1.45,1.2,-1.75], color: "dark", profile: [[0,0],[0.26,0],[0.26,0.1],[0.2,0.16],[0.2,1.25],[0.27,1.42],[0.27,1.5],[0.22,1.5],[0.22,1.44],[0,1.44]] },
      { shape: "cylinder", sides: 16, radius: 0.215, height: 0.08, pos: [-1.45,2.05,-1.75], color: "glow" },
      { shape: "torus", radius: 0.21, tube: 0.02, sides: 12, pos: [-1.45,1.75,-1.75], color: "metal", fine: true },
      { use: "echelle", pos: [-1.45,1.25,-1.54], scale: [0.8,1.1,1] },
      { use: "garde_corps", pos: [0.95,1.83,-2.12], scale: [1.3,1,1] },
      { shape: "tube", radius: 0.015, sides: 4, path: [[1.5,1.8,-1.85],[1.5,2.65,-1.85]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.045, pos: [1.5,2.68,-1.85], color: "amber" },
      ...finitionsUsineTerre(),
    ],
    // du fond du hall, par le portail, jusqu'au bas du parvis
    exits: [[[0, 0.3, -0.6], [0, 0.3, 1.2], [0, 0.32, 2.35]]],
  },
  // air_factory : piste de béton balisée et déflecteur, avion de chasse tourné (ailes d'équipe, verrière), hangar
  // à voûte d'équipe sur arcs clairs (même famille que land_factory), réservoirs de kérosène, tour de contrôle à
  // fût tourné, vigie vitrée et parabole ; pièces fines : marquages, balises, train, rambardes, antenne
  air_factory: {
    parts: [
      ...socle(5),
      ...filets(5),
      // piste : dalle de béton, bande sombre, balisage lumineux, marquages
      { shape: "bevel", size: [2.3,0.08,4.7], pos: [-1.0,0.29,0], bevel: 0.03, color: "concrete" },
      { shape: "box", size: [1.8,0.02,4.5], pos: [-1.0,0.34,0], color: "dark" },
      { shape: "box", size: [0.04,0.03,4.3], pos: [-2.0,0.35,0], color: "glow" },
      { shape: "box", size: [0.04,0.03,4.3], pos: [0.0,0.35,0], color: "glow" },
      { shape: "box", size: [0.12,0.02,0.4], pos: [-1.0,0.355,2.0], color: "light" },
      { shape: "box", size: [0.12,0.02,0.4], pos: [-1.0,0.355,-1.3], color: "light" },
      ...[-0.8, -0.3, 1.2, 1.55].map((z): Part => ({ shape: "box", size: [0.08,0.01,0.25], pos: [-1.0,0.355,z], color: "light", fine: true })),
      ...[-1.55, -1.4, -0.6, -0.45].map((x): Part => ({ shape: "box", size: [0.08,0.01,0.3], pos: [x,0.355,2.1], color: "light", fine: true })),
      ...[-1.6, -0.6, 0.4, 1.4].map((z): Part => ({ shape: "box", size: [0.05,0.05,0.05], pos: [-2.08,0.37,z], color: "amber", fine: true })),
      // déflecteur de souffle incliné, étais
      { shape: "box", size: [1.8,0.55,0.06], pos: [-1.0,0.55,-2.05], rot: [-35,0,0], color: "steel" },
      { shape: "box", size: [1.7,0.08,0.02], pos: [-1.0,0.7,-2.15], rot: [-35,0,0], color: "hazard" },
      ...[-1.7, -1.0, -0.3].map((x): Part => ({ shape: "box", size: [0.05,0.4,0.05], pos: [x,0.5,-2.3], rot: [30,0,0], color: "dark", fine: true })),
      { shape: "box", size: [0.1,0.06,0.03], pos: [-1.6,0.37,-1.79], color: "amber" },
      // avion de décor, sur un ascenseur : il s'enfonce sous la dalle pendant une sortie (la piste est libre)
      { use: "axe", pos: [-1.0, 0.35, 0.4], pivot: AVION_USINE },
      // joints de l'ascenseur, de part et d'autre de l'avion
      { shape: "box", size: [0.02, 0.01, 2.75], pos: [-1.94, 0.352, 0.475], color: "black", fine: true },
      { shape: "box", size: [0.02, 0.01, 2.75], pos: [-0.06, 0.352, 0.475], color: "black", fine: true },
      // avion : fuselage tourné, verrière, ailes et empennage d'équipe, dérives claires, tuyère
      { shape: "lathe", sides: 12, pos: [-1.0,0.62,-0.62], rot: [90,0,0], color: "light", profile: [[0,0],[0.12,0],[0.17,0.2],[0.17,1.3],[0.13,1.68],[0.06,1.92],[0,2.02]], parent: AVION_USINE },
      { shape: "lathe", sides: 8, pos: [-1.0,0.74,0.56], rot: [90,0,0], scale: [0.75,1,1], color: "glass", profile: [[0,0],[0.1,0.02],[0.14,0.12],[0.14,0.34],[0.1,0.48],[0,0.54]], parent: AVION_USINE },
      { shape: "extrude", profile: [[0.12,0.3],[0.95,-0.12],[0.95,-0.3],[0.12,-0.3]], depth: 0.05, bevel: 0.01, pos: [-1.0,0.58,0.0], rot: [90,0,0], color: "faction", parent: AVION_USINE },
      { shape: "extrude", profile: [[-0.12,0.3],[-0.95,-0.12],[-0.95,-0.3],[-0.12,-0.3]], depth: 0.05, bevel: 0.01, pos: [-1.0,0.58,0.0], rot: [90,0,0], color: "faction", parent: AVION_USINE },
      { shape: "box", size: [0.15,0.03,0.04], pos: [-0.12,0.585,-0.21], rot: [0,90,0], color: "glow", parent: AVION_USINE },
      { shape: "box", size: [0.15,0.03,0.04], pos: [-1.88,0.585,-0.21], rot: [0,90,0], color: "glow", parent: AVION_USINE },
      { shape: "extrude", profile: [[-0.45,0.0],[0.45,0.0],[0.45,-0.12],[0.1,-0.22],[-0.1,-0.22],[-0.45,-0.12]], depth: 0.04, pos: [-1.0,0.64,-0.4], rot: [90,0,0], color: "faction", parent: AVION_USINE },
      ...[-1, 1].map((s): Part => ({ shape: "box", size: [0.04,0.3,0.28], pos: [-1.0 + s * 0.1,0.85,-0.52], rot: [0,0,-s * 15], color: "light", parent: AVION_USINE })),
      { shape: "cylinder", sides: 10, radius: 0.12, height: 0.08, pos: [-1.0,0.62,-0.64], rot: [90,0,0], color: "steel", parent: AVION_USINE },
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.02, pos: [-1.0,0.62,-0.69], rot: [90,0,0], color: "glow", parent: AVION_USINE },
      ...[[-1.0,0.95],[-0.8,0.0],[-1.2,0.0]].map(([x, z]): Part => ({ shape: "box", size: [0.03,0.18,0.03], pos: [x,0.44,z], color: "dark", fine: true, parent: AVION_USINE })),
      ...[[-1.0,0.95],[-0.8,0.0],[-1.2,0.0]].map(([x, z]): Part => ({ shape: "cylinder", sides: 8, radius: 0.04, height: 0.03, pos: [x,0.38,z], rot: [0,0,90], color: "rubber", fine: true, parent: AVION_USINE })),
      // hangar : murs sombres, voûte d'équipe sur arcs clairs, verrière, portail à rideau (murs et voûte s'arrêtent
      // derrière le portail : fond sombre en retrait, bouts de mur sous les piliers)
      { shape: "bevel", size: [2.0,0.62,1.74], pos: [1.3,0.56,0.77], color: "dark" },
      { shape: "box", size: [0.1,0.62,0.4], pos: [0.36,0.56,1.82], color: "dark" },
      { shape: "box", size: [0.1,0.62,0.4], pos: [2.24,0.56,1.82], color: "dark" },
      { shape: "box", size: [1.16,1.02,0.04], pos: [1.3,0.76,1.665], color: "black" },
      { shape: "extrude", profile: arc(0.95, 0.46, 0, 9), depth: 1.7, pos: [1.3,0.87,0.8], color: "faction" },
      ...[0.05, 0.7, 1.35].map((z): Part => ({ shape: "extrude", profile: arc(1.0, 0.5, 0.09, 7), depth: 0.1, pos: [1.3,0.87,z], color: "light" })),
      { shape: "box", size: [0.3,0.05,1.8], pos: [1.3,1.33,0.9], color: "glass" },
      { shape: "box", size: [0.03,0.03,1.7], pos: [1.3,1.36,0.9], color: "glow" },
      ...[0.4, 0.75, 1.1, 1.45].map((z): Part => ({ shape: "box", size: [0.08,0.5,0.1], pos: [2.31,0.55,z], color: "light", fine: true })),
      { shape: "box", size: [0.03,0.05,1.6], pos: [2.31,0.85,0.95], color: "glow" },
      { shape: "bevel", size: [0.36,1.1,0.4], pos: [2.06,0.8,1.8], bevel: 0.05, color: "light" },
      { shape: "bevel", size: [0.36,1.1,0.4], pos: [0.54,0.8,1.8], bevel: 0.05, color: "light" },
      { shape: "bevel", size: [1.9,0.22,0.4], pos: [1.3,1.38,1.8], bevel: 0.04, color: "light" },
      { shape: "box", size: [1.6,0.08,0.06], pos: [1.3,1.4,2.01], color: "faction" },
      ...rideauHangar(),
      { shape: "box", size: [1.1,0.04,0.03], pos: [1.3,1.21,1.97], color: "glow" },
      { shape: "cylinder", sides: 10, radius: 0.06, height: 0.07, pos: [2.06,1.53,1.8], color: "amber" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [2.06,0.6,2.01], color: "amber" },
      // réservoirs de kérosène couchés entre hangar et tour
      ...[-0.24, -0.5].map((z): Part => ({ shape: "lathe", sides: 12, pos: [0.5,0.48,z], rot: [0,0,-90], color: "light", profile: [[0,0],[0.1,0],[0.14,0.08],[0.14,0.84],[0.1,0.92],[0,0.92]] })),
      ...[-0.24, -0.5].map((z): Part => ({ shape: "cylinder", sides: 12, radius: 0.145, height: 0.1, pos: [0.95,0.48,z], rot: [0,0,90], color: "faction" })),
      ...[0.65, 1.25].map((x): Part => ({ shape: "extrude", profile: [[-0.28,0],[0.28,0],[0.28,0.12],[0.2,0.12],[0.15,0.09],[0.1,0.12],[-0.1,0.12],[-0.15,0.09],[-0.2,0.12],[-0.28,0.12]], depth: 0.08, pos: [x,0.25,-0.37], rot: [0,90,0], color: "concrete", fine: true })),
      { shape: "tube", radius: 0.03, path: [[1.42,0.48,-0.37],[1.6,0.48,-0.37],[1.6,0.48,-0.1]], bend: 0.06, color: "copper", fine: true },
      // tour de contrôle : embase, fût tourné à anneaux lumineux, ascenseur vitré, vigie, toit d'équipe
      { shape: "bevel", size: [1.5,0.4,1.5], pos: [1.4,0.45,-1.4], bevel: 0.06, color: "light" },
      { shape: "box", size: [1.2,0.05,1.2], pos: [1.4,0.67,-1.4], color: "concrete" },
      { shape: "lathe", sides: 12, pos: [1.4,0,-1.4], color: "light", profile: [[0,0.65],[0.55,0.65],[0.55,0.72],[0.48,0.8],[0.44,1.1],[0.42,2.42],[0,2.42]] },
      ...[1.1, 1.7].map((y): Part => ({ shape: "torus", radius: 0.44, tube: 0.03, sides: 12, pos: [1.4,y,-1.4], color: "glow" })),
      { shape: "box", size: [0.2,1.6,0.06], pos: [1.4,1.6,-0.98], color: "dark" },
      { shape: "box", size: [0.12,1.5,0.02], pos: [1.4,1.6,-0.945], color: "glass" },
      { shape: "lathe", sides: 12, pos: [1.4,0,-1.4], color: "dark", profile: [[0,2.38],[0.5,2.38],[0.72,2.52],[0.72,2.58],[0,2.58]] },
      { shape: "cylinder", sides: 12, radius: 0.7, radiusTop: 0.64, height: 0.2, pos: [1.4,2.68,-1.4], color: "glass" },
      ...[0, 45, 90, 135].map((a): Part => ({ shape: "box", size: [1.36,0.2,0.025], pos: [1.4,2.68,-1.4], rot: [0,a + 22.5,0], color: "dark", fine: true })),
      { shape: "cylinder", sides: 12, radius: 0.68, height: 0.1, bevel: 0.03, pos: [1.4,2.83,-1.4], color: "faction" },
      { shape: "cylinder", sides: 10, radius: 0.24, height: 0.06, pos: [1.4,2.9,-1.4], color: "light" },
      // parabole et antenne
      { shape: "box", size: [0.05,0.3,0.05], pos: [1.25,3.02,-1.45], color: "dark" },
      { shape: "lathe", sides: 12, pos: [1.25,3.12,-1.45], rot: [30,0,0], color: "light", profile: [[0,0],[0.15,0.02],[0.3,0.09],[0.33,0.12],[0.29,0.11],[0.15,0.05],[0,0.03]] },
      { shape: "tube", radius: 0.012, sides: 4, path: [[1.75,2.9,-1.6],[1.75,3.47,-1.6]], color: "dark", fine: true },
      { shape: "box", size: [0.06,0.06,0.06], pos: [1.75,3.5,-1.6], color: "amber" },
      ...finitionsUsineAir(),
    ],
    // du fond du hangar, par le portail, sur le parvis vers la piste, qu'il descend sur sa moitié droite ; demi-tour au
    // bout, puis décollage vers l'avant (derniers points de plus en plus hauts, le dernier au-dessus du bout de la piste)
    exits: [[
      [1.3,0.27,0.5], [1.3,0.27,1.95], [1.22,0.27,2.2], [1.0,0.27,2.3], [0.3,0.3,2.3], [-0.15,0.35,2.25], [-0.35,0.35,2.05],
      [-0.42,0.35,1.7], [-0.42,0.35,-0.2], [-0.5,0.35,-0.47], [-0.71,0.35,-0.62], [-0.92,0.35,-0.53], [-1.0,0.35,-0.3],
      [-1.0,0.37,0.8], [-1.0,0.6,1.6], [-1.0,1.15,2.4],
    ]],
  },
  // naval_factory : cale sèche en U sur l'eau, coque profilée en chantier (membrures nues à l'étrave, pont
  // partiel, superstructure), quais à couronnement d'équipe garnis de bittes et de défenses, deux grues à flèche
  // en treillis, poste de commande à l'arrière ; pièces fines : membrures, bittes, défenses, treillis, conteneurs
  naval_factory: {
    parts: [
      ...socle(5),
      ...filets(5),
      // bassin, tins, et coque en chantier : elle s'enfonce sous l'eau pendant qu'un navire neuf sort de la cale
      { use: "axe", pos: [0, 0.27, 0.5], pivot: COQUE_USINE },
      { shape: "box", size: [2.9,0.04,3.9], pos: [0,0.27,0.45], color: "glass" },
      // bateau-porte à l'entrée de la cale (avant) : il coule au fond pour laisser passer le navire
      { shape: "bevel", size: [2.88,0.36,0.2], pos: [0,0.43,2.28], bevel: 0.03, color: "dark", pivot: "porte|t:0,-0.72,0#bateau_porte" },
      { shape: "box", size: [2.8,0.05,0.22], pos: [0,0.6,2.28], color: "hazard", parent: "porte|t:0,-0.72,0#bateau_porte" },
      { shape: "box", size: [2.4,0.04,0.02], pos: [0,0.45,2.385], color: "glow", parent: "porte|t:0,-0.72,0#bateau_porte" },
      ...[-0.3, 0.6, 1.5].map((z): Part => ({ shape: "box", size: [0.5,0.12,0.18], pos: [0,0.33,z], color: "concrete" })),
      { shape: "extrude", profile: [[-0.4,-0.45],[0.4,-0.45],[0.42,0.9],[0.28,1.4],[0,1.62],[-0.28,1.4],[-0.42,0.9]], depth: 0.32, bevel: 0.03, pos: [0,0.54,0], rot: [90,0,0], color: "metal", parent: COQUE_USINE },
      { shape: "extrude", profile: [[-0.38,-0.42],[0.38,-0.42],[0.4,0.6],[-0.4,0.6]], depth: 0.04, pos: [0,0.71,0], rot: [90,0,0], color: "light", parent: COQUE_USINE },
      { shape: "box", size: [0.86,0.05,1.2], pos: [0,0.45,0.1], color: "faction", parent: COQUE_USINE },
      ...[0.75, 0.95, 1.15, 1.35].map((z, i): Part => ({ shape: "box", size: [0.8 - i * 0.12,0.16,0.035], pos: [0,0.76,z], color: "steel", fine: true, parent: COQUE_USINE })),
      { shape: "box", size: [0.04,0.06,0.9], pos: [0,0.82,1.1], color: "steel", fine: true, parent: COQUE_USINE },
      { shape: "bevel", size: [0.44,0.3,0.55], pos: [0,0.88,0.05], bevel: 0.04, color: "light", parent: COQUE_USINE },
      { shape: "box", size: [0.36,0.06,0.02], pos: [0,0.94,0.33], color: "glass", parent: COQUE_USINE },
      { shape: "box", size: [0.3,0.08,0.35], pos: [0,1.07,0.0], color: "faction", parent: COQUE_USINE },
      { shape: "sphere", radius: 0.04, pos: [0.18,0.82,1.02], color: "amber", fine: true, parent: COQUE_USINE },
      // quais latéraux : couronnement d'équipe, filets, défenses de caoutchouc, bittes
      { shape: "bevel", size: [0.95,0.85,4.8], pos: [1.95,0.67,0], color: "dark", mirror: true },
      { shape: "bevel", size: [0.85,0.12,4.6], pos: [1.95,1.14,0], bevel: 0.04, color: "faction", mirror: true },
      { shape: "box", size: [0.03,0.06,4.0], pos: [1.46,0.9,0.2], color: "glow", mirror: true },
      { shape: "box", size: [0.03,0.06,0.1], pos: [1.46,0.6,1.2], color: "amber", mirror: true },
      ...[-0.8, 0.2, 1.2, 2.0].map((z): Part => ({ shape: "cylinder", sides: 8, radius: 0.07, height: 0.3, pos: [1.47,0.55,z], rot: [0,0,0], color: "rubber", mirror: true, fine: true })),
      ...[-0.3, 0.7, 1.7].map((z): Part => ({ shape: "lathe", sides: 8, pos: [1.62,1.2,z], color: "steel", mirror: true, fine: true, profile: [[0,0],[0.06,0],[0.045,0.04],[0.045,0.1],[0.065,0.12],[0,0.13]] })),
      { shape: "box", size: [0.03,0.02,4.4], pos: [2.15,1.21,0], color: "steel", mirror: true },
      { shape: "box", size: [0.9,0.3,0.7], pos: [1.95,1.3,1.9], color: "light", mirror: true },
      { shape: "box", size: [0.5,0.08,0.02], pos: [1.95,1.33,2.26], color: "glow", mirror: true },
      { shape: "box", size: [0.95,0.25,0.04], pos: [1.95,0.6,2.41], color: "hazard", mirror: true },
      ...[0.6, 1.0].map((z): Part => ({ shape: "bevel", size: [0.32,0.22,0.5], pos: [2.05,1.31,z], bevel: 0.02, color: z > 0.8 ? "faction" : "metal", mirror: true, fine: true })),
      // fond du bassin, poste de commande
      { shape: "bevel", size: [3.0,0.85,0.95], pos: [0,0.67,-1.95], color: "dark" },
      { shape: "bevel", size: [2.8,0.12,0.85], pos: [0,1.14,-1.95], bevel: 0.04, color: "light" },
      { shape: "bevel", size: [1.2,0.5,0.6], pos: [0,1.45,-2.0], bevel: 0.05, color: "metal" },
      { shape: "box", size: [0.8,0.12,0.03], pos: [0,1.5,-1.69], color: "glow" },
      { shape: "box", size: [1.1,0.06,0.5], pos: [0,1.72,-2.0], color: "faction" },
      { shape: "box", size: [2.6,0.04,0.03], pos: [0,1.0,-1.47], color: "glow" },
      { use: "garde_corps", pos: [0,1.2,-1.55], scale: [2.6,0.8,1] },
      { shape: "tube", radius: 0.012, sides: 4, path: [[0.45,1.75,-2.15],[0.45,2.2,-2.15]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.04, pos: [0.45,2.22,-2.15], color: "amber" },
      // grues : fût clair, cabine vitrée, flèche en treillis, contrepoids, câble et moufle
      { shape: "bevel", size: [0.35,1.1,0.35], pos: [1.95,1.75,-0.8], color: "light", mirror: true },
      { shape: "cylinder", sides: 10, radius: 0.26, height: 0.08, pos: [1.95,2.24,-0.8], color: "steel", mirror: true },
      { shape: "box", size: [0.3,0.22,0.3], pos: [1.75,2.05,-0.58], color: "faction", mirror: true },
      { shape: "box", size: [0.26,0.1,0.02], pos: [1.75,2.08,-0.43], color: "glass", mirror: true },
      { shape: "box", size: [1.2,0.03,0.03], pos: [1.4,2.35,-0.66], color: "glow", mirror: true },
      { shape: "bevel", size: [0.4,0.3,0.4], pos: [2.15,2.35,-0.8], bevel: 0.04, color: "metal", mirror: true },
      { shape: "box", size: [0.03,0.6,0.03], pos: [0.8,1.95,-0.8], color: "dark", mirror: true },
      { shape: "box", size: [0.16,0.12,0.16], pos: [0.8,1.6,-0.8], color: "hazard", mirror: true },
      { shape: "torus", radius: 0.05, tube: 0.015, sides: 8, arc: 270, pos: [0.8,1.5,-0.8], rot: [90,0,0], color: "steel", mirror: true, fine: true },
      { shape: "box", size: [0.06,0.06,0.03], pos: [1.95,2.0,-0.62], color: "amber", mirror: true },
      ...finitionsUsineNavale(),
    ],
    // de la place de la coque en chantier, le long du bassin, par l'entrée de la cale (avant), jusqu'à l'eau devant
    exits: [[[0,0.27,-0.3], [0,0.27,1.0], [0,0.27,2.2], [0,0.12,2.65]]],
  },
  // gantry (usine géante, 9 × 9) : chantier à ciel ouvert. Aire de montage de béton au milieu, quatre tours en
  // treillis aux coins, longerons de roulement à près de 9 cases de haut (au-dessus de la plus haute expérimentale), pont
  // roulant (pivot « grue_pont ») et son chariot à moufle (« grue_chariot ») que le jeu fait glisser au-dessus de la
  // pièce en cours ; armoires et tambours de câble sur les flancs, cabine de commande, robots de soudage au bord de
  // l'aire. L'avant (+z) est ouvert : l'unité achevée sort par là. Le montage lui-même : render/entities/assembly.ts.
  gantry: {
    parts: [
      ...socle(9),
      ...filets(9),
      // aire de montage : dalle de béton, filets lumineux, rails de guidage, couronne, bande de danger à l'avant
      { shape: "bevel", size: [7.4,0.12,7.6], pos: [0,0.31,0.1], bevel: 0.05, color: "concrete" },
      { shape: "box", size: [6.8,0.03,0.06], pos: [0,0.38,3.7], color: "glow" },
      { shape: "box", size: [6.8,0.03,0.06], pos: [0,0.38,-3.5], color: "glow" },
      { shape: "box", size: [0.06,0.03,7.0], pos: [3.4,0.38,0.1], color: "glow", mirror: true },
      { shape: "box", size: [0.12,0.02,6.4], pos: [1.2,0.375,0.1], color: "steel", mirror: true },
      { shape: "torus", radius: 2.2, tube: 0.04, sides: 48, arc: 360, pos: [0,0.39,0], rot: [90,0,0], color: "glow" },
      { shape: "box", size: [4.4,0.02,0.4], pos: [0,0.27,4.25], color: "hazard" },
      ...[-2.6, 2.6].map((z): Part => ({ shape: "box", size: [0.5,0.02,0.5], pos: [2.9,0.38,z], color: "hazard", mirror: true })),
      // tours en treillis aux coins : semelle boulonnée, treillis d'acier, jupe claire, bande de danger, feu à éclats
      ...[3.75, -3.75].flatMap((z): Part[] => [
        { shape: "box", size: [1.0,0.45,1.0], pos: [3.95,0.42,z], color: "metal", mirror: true },
        { shape: "truss", size: [0.85,0.85,8.1], sides: 4, count: 16, radius: 0.045, pos: [3.95,4.7,z], rot: [-90,0,0], color: "steel", mirror: true },
        { shape: "box", size: [0.5,8.0,0.5], pos: [3.95,4.65,z], color: "dark", mirror: true },
        { shape: "box", size: [0.95,1.2,0.95], pos: [3.95,1.25,z], color: "light", mirror: true },
        { shape: "box", size: [0.97,0.1,0.97], pos: [3.95,1.9,z], color: "hazard", mirror: true },
        { shape: "box", size: [0.05,2.6,0.05], pos: [3.5,5.0,z], color: "glow", mirror: true },
        { shape: "sphere", radius: 0.09, pos: [3.95,9.15,z], color: "amber", mirror: true },
      ]),
      ...[3.75, -3.75].flatMap((z) => boulons([3.6,0.66,z + 0.38], [4.3,0.66,z + 0.38], 4, "x", 0.03, { mirror: true })),
      ...[1.95, 4.75].map((y): Part => ({ use: "echelle", pos: [3.95,y,4.25], scale: [1.4,2.8,1], mirror: true })),
      // longerons de roulement sur les tours, rails, traverses avant et arrière (poutres en I)
      { shape: "bevel", size: [0.8,0.6,8.4], pos: [3.95,8.75,0], color: "faction", mirror: true },
      { shape: "box", size: [0.12,0.08,8.2], pos: [3.75,9.09,0], color: "steel", mirror: true },
      { shape: "box", size: [0.03,0.06,7.4], pos: [3.54,8.75,0], color: "glow", mirror: true },
      ...[-3.6, -1.8, 0, 1.8, 3.6].map((z): Part => ({ shape: "box", size: [0.5,0.02,0.7], pos: [4.1,9.06,z], color: "black", mirror: true, fine: true })),
      ...[3.75, -3.75].map((z): Part => ({ shape: "extrude", profile: [[-0.3,-0.25],[0.3,-0.25],[0.3,-0.17],[0.08,-0.17],[0.08,0.17],[0.3,0.17],[0.3,0.25],[-0.3,0.25],[-0.3,0.17],[-0.08,0.17],[-0.08,-0.17],[-0.3,-0.17]], depth: 7.2, bevel: 0.02, pos: [0,8.8,z], rot: [0,90,0], color: "metal" })),
      { shape: "box", size: [6.0,0.05,0.03], pos: [0,8.8,4.06], color: "glow" },
      ...[3.75, -3.75].flatMap((z) => boulons([-3.2,9.06,z], [3.2,9.06,z], 11, "y", 0.03)),
      // jambes de force des tours aux longerons et aux traverses
      ...[3.75, -3.75].flatMap((z): Part[] => [
        { shape: "tube", radius: 0.07, sides: 6, path: [[3.95,6.2,z - Math.sign(z) * 0.4],[3.95,8.45,z - Math.sign(z) * 2.0]], color: "metal", mirror: true },
        { shape: "tube", radius: 0.07, sides: 6, path: [[3.55,6.2,z],[1.9,8.55,z]], color: "metal", mirror: true },
      ]),
      // projecteurs sous les traverses et sur les tours, tournés vers l'aire
      ...[-2.2, 0, 2.2].flatMap((x) => [...phare([x,8.4,3.45], 0.11, -1), ...phare([x,8.4,-3.45], 0.11, 1)]),
      ...phare([3.6,6.2,3.3], 0.1, -1, "glow", { mirror: true }),
      // flancs : armoires électriques à grilles, toit d'équipe, tambours de câble en cuivre, pots d'échappement
      { shape: "bevel", size: [0.85,1.3,2.6], pos: [4.0,0.9,0], color: "light", mirror: true },
      { shape: "box", size: [0.7,0.12,2.2], pos: [4.0,1.6,0], color: "faction", mirror: true },
      { shape: "box", size: [0.03,0.05,2.2], pos: [4.44,1.2,0], color: "glow", mirror: true },
      ...[-0.8, -0.5, 0.5, 0.8].map((z): Part => ({ shape: "box", size: [0.03,0.6,0.16], pos: [3.56,0.85,z], color: "black", mirror: true, fine: true })),
      { shape: "cylinder", sides: 14, radius: 0.32, height: 0.7, pos: [4.0,2.05,0.0], rot: [90,0,0], color: "copper", mirror: true },
      ...[-0.37, 0.37].map((z): Part => ({ shape: "cylinder", sides: 14, radius: 0.38, height: 0.05, pos: [4.0,2.05,z], rot: [90,0,0], color: "steel", mirror: true, fine: true })),
      cable([[4.0,2.4,0.4],[4.0,3.6,1.5],[4.0,5.6,3.1],[3.95,8.4,3.5]], 0.04, "copper", { mirror: true }),
      ...echappement([4.2,1.2,-1.45], 0.07, 0.3, -1, { mirror: true }),
      // cabine de commande accrochée à la tour arrière gauche : vitrage vers l'aire, toit, antenne
      { shape: "bevel", size: [1.1,0.75,0.9], pos: [-3.3,4.6,-3.2], color: "light" },
      { shape: "box", size: [0.03,0.32,0.7], pos: [-2.74,4.65,-3.2], color: "glass" },
      { shape: "box", size: [0.9,0.03,0.03], pos: [-3.3,4.65,-2.74], color: "glass" },
      { shape: "box", size: [1.0,0.08,0.8], pos: [-3.3,5.02,-3.2], color: "faction" },
      { shape: "box", size: [0.9,0.05,0.7], pos: [-3.3,4.2,-3.2], color: "dark" },
      { shape: "tube", radius: 0.015, sides: 4, path: [[-3.6,5.06,-3.4],[-3.6,5.7,-3.4]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.035, pos: [-3.6,5.72,-3.4], color: "amber", fine: true },
      // robots de soudage au bord de l'aire, bras tendus vers le milieu ; caisses, poutrelles
      ...[-2.0, 2.0].flatMap((z) => [...robotSoudeur(3.55, 0.37, z, -1, 0), ...robotSoudeur(-3.55, 0.37, z, 1, 0)]),
      ...caisse([3.0,0.62,-3.9], [0.6,0.5,0.45], "dark"),
      ...caisse([-3.0,0.58,-3.95], [0.45,0.42,0.38], "metal"),
      ...[0.44, 0.52, 0.6].map((y, i): Part => ({ shape: "box", size: [1.1,0.07,0.1], pos: [-1.2,y,-4.05 + (i % 2) * 0.04], rot: [0,i * 3,0], color: "steel" })),
      // pont roulant : poutre-caisson entre les longerons, sommiers à galets, filet ; il glisse le long de z
      { shape: "bevel", size: [7.5,0.5,0.75], pos: [0,8.4,0], color: "light", pivot: "grue_pont" },
      { shape: "box", size: [7.3,0.05,0.6], pos: [0,8.68,0], color: "faction", parent: "grue_pont" },
      { shape: "box", size: [6.6,0.04,0.03], pos: [0,8.4,0.39], color: "glow", parent: "grue_pont" },
      { shape: "box", size: [6.6,0.04,0.03], pos: [0,8.4,-0.39], color: "glow", parent: "grue_pont" },
      ...[-0.25, 0.25].map((z): Part => ({ shape: "box", size: [7.0,0.03,0.05], pos: [0,8.72,z], color: "steel", parent: "grue_pont", fine: true })),
      { shape: "box", size: [0.5,0.4,1.3], pos: [3.75,9.2,0], color: "dark", mirror: true, parent: "grue_pont" },
      ...[-0.45, 0.45].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.12, height: 0.1, pos: [3.75,9.1,z], rot: [0,0,90], color: "steel", mirror: true, parent: "grue_pont", fine: true })),
      { shape: "box", size: [0.12,0.08,0.03], pos: [3.75,9.25,0.66], color: "amber", mirror: true, parent: "grue_pont" },
      // chariot du pont : treuil, tambour, câbles et moufle à crochet ; il glisse en x et en z
      { shape: "bevel", size: [1.1,0.55,1.1], pos: [0,8.0,0], color: "dark", pivot: "grue_chariot" },
      { shape: "cylinder", sides: 12, radius: 0.2, height: 0.8, pos: [0,8.02,0], rot: [0,0,90], color: "copper", parent: "grue_chariot" },
      { shape: "box", size: [0.12,0.06,0.03], pos: [0.25,8.05,0.56], color: "amber", mirror: true, parent: "grue_chariot" },
      { shape: "box", size: [0.04,0.14,0.04], pos: [0.14,7.68,0], color: "metal", mirror: true, parent: "grue_chariot" },
      { shape: "box", size: [0.55,0.24,0.42], pos: [0,7.55,0], color: "hazard", parent: "grue_chariot" },
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.46, pos: [0,7.57,0], rot: [0,0,90], color: "steel", parent: "grue_chariot" },
      { shape: "torus", radius: 0.12, tube: 0.035, sides: 10, arc: 270, pos: [0,7.32,0], rot: [90,0,0], color: "steel", parent: "grue_chariot" },
    ],
    // du milieu de l'aire de montage, où l'unité a été montée, vers l'avant entre les deux tours avant
    exits: [[[0,0.37,0], [0,0.37,3.9], [0,0.27,5.2]]],
  },
  // radar : socle étagé à anneau lumineux, piédestal tourné, grande parabole tournante (pivot radar) à jante
  // d'équipe et source portée par trois bras, contrepoids ; armoire à grilles, radôme, antennes fouet (fines)
  radar: {
    parts: [
      ...socle(2),
      ...filets(2),
      { shape: "bevel", size: [1.3,0.32,1.3], pos: [0,0.4,0], bevel: 0.06, color: "light" },
      { shape: "bevel", size: [1.0,0.08,1.0], pos: [0,0.6,0], bevel: 0.03, color: "faction" },
      ...[[0.56,0.56],[0.56,-0.56]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.04, pos: [x,0.57,z], color: "steel", mirror: true, fine: true })),
      { shape: "lathe", sides: 16, pos: [0,0.64,0], color: "steel", profile: [[0,0],[0.44,0],[0.44,0.06],[0.4,0.1],[0.36,0.26],[0.2,0.3],[0.15,0.34],[0.14,0.78],[0,0.78]] },
      { shape: "torus", radius: 0.42, tube: 0.025, sides: 16, pos: [0,0.72,0], color: "glow" },
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "box", size: [0.08,0.12,0.03], pos: [0.36 * Math.sin((a * Math.PI) / 180),0.84,0.36 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "dark", fine: true })),
      // parabole (tourne en continu) : coque tournée, jante d'équipe, bras de source, source lumineuse
      { shape: "lathe", sides: 16, pos: [0,1.62,0], rot: [40,0,0], color: "light", pivot: "radar", profile: [[0,-0.1],[0.2,-0.085],[0.42,-0.04],[0.62,0.04],[0.78,0.14],[0.79,0.16],[0.75,0.16],[0.6,0.08],[0.4,0.01],[0.2,-0.03],[0,-0.045]] },
      { shape: "torus", radius: 0.77, tube: 0.025, sides: 16, pos: [0,1.727,0.096], rot: [40,0,0], color: "faction", parent: "radar" },
      { shape: "bevel", size: [0.5,0.24,0.24], pos: [0,1.42,-0.05], bevel: 0.04, color: "dark", parent: "radar" },
      ...[-1, 1].map((s): Part => ({ shape: "box", size: [0.04,0.3,0.14], pos: [s * 0.2,1.45,0], color: "steel", parent: "radar" })),
      ...[[0,1.262,0.613],[-0.606,1.937,-0.191],[0.606,1.937,-0.191]].map((p): Part => ({ shape: "tube", radius: 0.014, sides: 4, path: [p as Vec3,[0,2.04,0.354]], color: "dark", parent: "radar", fine: true })),
      { shape: "cylinder", sides: 8, radius: 0.05, height: 0.2, pos: [0,1.98,0.3], rot: [40,0,0], color: "dark", parent: "radar" },
      { shape: "sphere", radius: 0.06, pos: [0,2.06,0.37], color: "glow", parent: "radar" },
      // armoire à grilles, radôme, antennes fouet
      { shape: "bevel", size: [0.36,0.3,0.3], pos: [-0.7,0.4,0.68], bevel: 0.03, color: "dark" },
      { shape: "box", size: [0.2,0.04,0.03], pos: [-0.7,0.46,0.84], color: "glow" },
      ...[0.34, 0.39].map((y): Part => ({ shape: "box", size: [0.26,0.02,0.02], pos: [-0.7,y,0.84], color: "black", fine: true })),
      { shape: "box", size: [0.3,0.03,0.24], pos: [-0.7,0.565,0.68], color: "faction" },
      { shape: "lathe", sides: 10, pos: [0.72,0.25,0.7], color: "light", profile: [[0,0],[0.14,0],[0.14,0.1],[0.12,0.18],[0.07,0.24],[0,0.26]] },
      { shape: "tube", radius: 0.012, sides: 4, path: [[0.72,0.25,-0.62],[0.72,0.72,-0.62]], color: "dark", fine: true },
      { shape: "box", size: [0.05,0.08,0.05], pos: [0.72,0.72,-0.62], color: "amber" },
      { shape: "tube", radius: 0.012, sides: 4, path: [[0.82,0.25,-0.48],[0.82,0.6,-0.48]], color: "dark", fine: true },
      { shape: "box", size: [0.05,0.08,0.05], pos: [0.82,0.6,-0.48], color: "amber" },
      { shape: "bevel", size: [0.26,0.08,0.26], pos: [0.77,0.29,-0.55], bevel: 0.02, color: "metal" },
    ],
  },
  // wall : semelle de béton, poteau sombre cerclé d'acier, chaperon d'équipe, filets cyan ; pièces fines : boulons
  // de la semelle, voyant du chaperon
  wall: {
    // poteau fin au centre de la case ; le jeu ajoute un pan (wall_seg) vers chaque mur voisin du même camp
    parts: [
      { shape: "bevel", size: [0.5,0.12,0.5], pos: [0,0.06,0], bevel: 0.03, color: "concrete" },
      { shape: "bevel", size: [0.36,0.98,0.36], pos: [0,0.57,0], bevel: 0.04, color: "dark" },
      { shape: "box", size: [0.38,0.06,0.38], pos: [0,0.3,0], color: "steel" },
      { shape: "box", size: [0.38,0.05,0.38], pos: [0,0.92,0], color: "steel" },
      { shape: "bevel", size: [0.44,0.1,0.44], pos: [0,1.06,0], bevel: 0.03, color: "faction" },
      { shape: "box", size: [0.03,0.5,0.03], pos: [0.13,0.6,0.185], color: "glow", mirror: true },
      ...[[0.2,0.2],[0.2,-0.2]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.03, pos: [x,0.13,z], color: "steel", mirror: true, fine: true })),
      { shape: "box", size: [0.06,0.03,0.06], pos: [0,1.12,0], color: "amber", fine: true },
      { shape: "box", size: [0.1,0.04,0.02], pos: [0,0.8,0.185], color: "amber", fine: true },
    ],
  },
  // goulotte : petit tapis incliné entre la sortie d'un extracteur et le tapis voisin (étiré par le jeu) ;
  // auge claire à rebords, fond sombre, rouleaux fins, filets ambre
  goulotte: {
    parts: [
      { shape: "extrude", profile: [[-0.25, 0], [0.25, 0], [0.25, 0.1], [0.2, 0.1], [0.185, 0.04], [-0.185, 0.04], [-0.2, 0.1], [-0.25, 0.1]], depth: 1, color: "light" },
      { shape: "box", size: [0.37, 0.02, 0.98], pos: [0, 0.05, 0], color: "dark" },
      ...lotARang(5, { shape: "box", size: [0.36, 0.015, 0.05], color: "steel" }, [0, 0.065, -0.4], [0, 0.065, 0.4]),
      { shape: "box", size: [0.025, 0.02, 0.5], pos: [0.225, 0.11, 0], color: "amber", mirror: true },
    ],
  },
  // wall_seg : pan de mur fin, du centre de la case vers le bord +x (tourné vers chaque voisin) — semelle de béton,
  // voile clair à fruit, chaperon d'équipe, lisses sombres ; pièces fines : joints, couvre-joint
  wall_seg: {
    parts: [
      { shape: "box", size: [0.5,0.1,0.32], pos: [0.25,0.05,0], color: "concrete" },
      { shape: "extrude", profile: [[-0.125,0],[0.125,0],[0.1,0.78],[-0.1,0.78]], depth: 0.5, pos: [0.25,0.08,0], rot: [0,90,0], color: "light" },
      { shape: "box", size: [0.5,0.07,0.24], pos: [0.25,0.9,0], color: "faction" },
      { shape: "box", size: [0.5,0.04,0.02], pos: [0.25,0.62,0.106], color: "dark" },
      { shape: "box", size: [0.5,0.04,0.02], pos: [0.25,0.62,-0.106], color: "dark" },
      { shape: "box", size: [0.02,0.5,0.02], pos: [0.25,0.33,0.11], rot: [-1.5,0,0], color: "dark", fine: true },
      { shape: "box", size: [0.02,0.5,0.02], pos: [0.25,0.33,-0.11], rot: [1.5,0,0], color: "dark", fine: true },
      { shape: "box", size: [0.5,0.02,0.02], pos: [0.25,0.26,0.115], color: "glow", fine: true },
      { shape: "box", size: [0.5,0.02,0.02], pos: [0.25,0.26,-0.115], color: "glow", fine: true },
    ],
  },
  // light_turret : socle rond de béton à segments clairs et anneau cyan, tourelle à pans (dessus d'équipe) portant
  // deux nacelles à deux canons tournés à manchon et cache-flamme ; pièces fines : boulons, lance-fumigènes, antenne
  light_turret: {
    parts: [
      ...socle(2),
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "concrete", profile: [[0,0.25],[0.92,0.25],[0.92,0.38],[0.88,0.44],[0.62,0.5],[0,0.5]] },
      { shape: "torus", radius: 0.925, tube: 0.025, sides: 16, pos: [0,0.34,0], color: "glow" },
      { shape: "bevel", size: [0.5,0.16,0.24], pos: [0,0.5,0.72], bevel: 0.03, color: "light" },
      { shape: "bevel", size: [0.5,0.16,0.24], pos: [0,0.5,-0.72], bevel: 0.03, color: "light" },
      { shape: "bevel", size: [0.24,0.16,0.5], pos: [0.72,0.5,0], bevel: 0.03, color: "light", mirror: true },
      { shape: "box", size: [0.08,0.05,0.03], pos: [0.5,0.42,0.6], rot: [0,45,0], color: "amber", mirror: true },
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [0.75 * Math.sin((a * Math.PI) / 180),0.47,0.75 * Math.cos((a * Math.PI) / 180)], color: "steel", fine: true })),
      // tourelle : couronne d'acier, caisse à pans, dessus d'équipe, filets
      { shape: "cylinder", sides: 16, radius: 0.5, height: 0.2, pos: [0,0.6,0], color: "steel", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.32,-0.5],[0.32,-0.5],[0.36,0.02],[0.22,0.3],[-0.22,0.3],[-0.36,0.02]], depth: 0.44, bevel: 0.05, pos: [0,0.92,-0.12], rot: [90,0,0], color: "light", parent: "tourelle" },
      { shape: "extrude", profile: [[-0.32,-0.5],[0.32,-0.5],[0.36,0.02],[0.22,0.3],[-0.22,0.3],[-0.36,0.02]], depth: 0.05, bevel: 0.015, pos: [0,1.16,-0.14], rot: [90,0,0], scale: [0.8,0.8,1], color: "faction", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.04, bevel: 0.012, pos: [-0.12,1.19,-0.35], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.092, height: 0.015, pos: [-0.12,1.18,-0.35], color: "glass", parent: "tourelle" },
      { shape: "box", size: [0.16,0.12,0.03], pos: [0,0.95,0.19], color: "glow", parent: "tourelle" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.2,1.04,0.19], color: "amber", mirror: true, parent: "tourelle" },
      { shape: "bevel", size: [0.5,0.14,0.16], pos: [0,0.86,-0.66], bevel: 0.03, color: "dark", parent: "tourelle" },
      // nacelles et canons
      { shape: "bevel", size: [0.26,0.36,0.6], pos: [0.42,0.9,0.05], bevel: 0.04, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.4], pos: [0.56,0.98,0.05], color: "glow", mirror: true, parent: "tourelle" },
      ...[0.98, 0.82].map((y): Part => ({ shape: "lathe", sides: 8, pos: [0.42,y,0.32], rot: [90,0,0], color: "steel", mirror: true, parent: "tourelle", profile: [[0,0],[0.07,0],[0.07,0.2],[0.055,0.24],[0.05,0.56],[0.066,0.58],[0.066,0.66],[0,0.66]] })),
      { shape: "bevel", size: [0.2,0.32,0.08], pos: [0.42,0.9,0.82], bevel: 0.02, color: "metal", mirror: true, parent: "tourelle" },
      ...[0, 1].map((i): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.12, pos: [0.3,1.1,-0.3 - i * 0.08], rot: [-50,0,-30], color: "dark", mirror: true, parent: "tourelle", fine: true })),
    ],
  },
  // aa_turret : base octogonale de béton à coins blindés, tourelle à pans (dessus d'équipe) et radar de veille,
  // deux nacelles à canons jumelés tournés dressés à 45°, chargeurs à tambour ; pièces fines : boulons, antennes
  aa_turret: {
    parts: [
      ...socle(2),
      { shape: "cylinder", sides: 8, radius: 0.85, height: 0.25, bevel: 0.04, pos: [0,0.37,0], rot: [0,22.5,0], color: "concrete" },
      { shape: "cylinder", sides: 8, radius: 0.6, height: 0.02, pos: [0,0.5,0], rot: [0,22.5,0], color: "dark" },
      { shape: "bevel", size: [0.4,0.2,0.3], pos: [0.55,0.45,0.55], rot: [0,45,0], color: "light", mirror: true },
      { shape: "bevel", size: [0.4,0.2,0.3], pos: [0.55,0.45,-0.55], rot: [0,-45,0], color: "light", mirror: true },
      { shape: "box", size: [0.3,0.04,0.03], pos: [0.5,0.4,0.68], rot: [0,45,0], color: "glow", mirror: true },
      { shape: "box", size: [0.1,0.05,0.03], pos: [0,0.42,0.79], color: "amber" },
      ...[[0.62,0.0],[0,0.62],[0,-0.62]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [x,0.5,z], color: "steel", mirror: true, fine: true })),
      // tourelle : couronne d'acier, caisse à pans, dessus d'équipe, radar de veille
      { shape: "cylinder", sides: 16, radius: 0.55, height: 0.2, pos: [0,0.6,0], color: "steel", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.3,-0.4],[0.3,-0.4],[0.36,-0.2],[0.36,0.2],[0.28,0.32],[-0.28,0.32],[-0.36,0.2],[-0.36,-0.2]], depth: 0.55, bevel: 0.05, pos: [0,0.97,-0.05], rot: [90,0,0], color: "light", parent: "tourelle" },
      { shape: "extrude", profile: [[-0.3,-0.4],[0.3,-0.4],[0.36,-0.2],[0.36,0.2],[0.28,0.32],[-0.28,0.32],[-0.36,0.2],[-0.36,-0.2]], depth: 0.05, bevel: 0.015, pos: [0,1.27,-0.07], rot: [90,0,0], scale: [0.78,0.78,1], color: "faction", parent: "tourelle" },
      { shape: "box", size: [0.36,0.06,0.03], pos: [0,1.04,0.28], color: "glow", parent: "tourelle" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.22,0.86,0.28], color: "amber", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.04,0.2,0.04], pos: [0,1.36,-0.32], color: "dark", parent: "tourelle" },
      { shape: "bevel", size: [0.42,0.16,0.04], pos: [0,1.46,-0.35], rot: [-20,0,0], bevel: 0.015, color: "dark", parent: "tourelle" },
      { shape: "box", size: [0.36,0.02,0.02], pos: [0,1.5,-0.33], rot: [-20,0,0], color: "glow", parent: "tourelle" },
      // nacelles, chargeurs à tambour, canons jumelés dressés à 45°
      { shape: "bevel", size: [0.3,0.45,0.6], pos: [0.5,1.0,0], bevel: 0.04, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.35], pos: [0.66,1.08,0], color: "glow", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 12, radius: 0.15, height: 0.08, pos: [0.68,0.98,-0.12], rot: [0,0,90], color: "steel", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.06, height: 0.02, pos: [0.725,0.98,-0.12], rot: [0,0,90], color: "faction", mirror: true, parent: "tourelle" },
      // (canons : ils visent en hauteur et reculent au tir, vehicles.ts)
      { use: "axe", pos: [0,1.097,0], pivot: "recul|0,-0.04,-0.04#canons" },
      ...[0.43, 0.57].map((x): Part => ({ shape: "lathe", sides: 8, pos: [x,1.097,0.097], rot: [45,0,0], color: "steel", mirror: true, parent: "recul|0,-0.04,-0.04#canons", profile: [[0,0],[0.06,0],[0.06,0.3],[0.045,0.34],[0.042,0.72],[0.055,0.74],[0.055,0.82],[0,0.82]] })),
      { shape: "bevel", size: [0.26,0.12,0.12], pos: [0.5,1.5,0.5], rot: [45,0,0], bevel: 0.02, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "tube", radius: 0.01, sides: 4, path: [[-0.2,1.24,-0.3],[-0.2,1.55,-0.32]], color: "light", parent: "tourelle", fine: true },
    ],
  },
  // aa_turret2 : tourelle antiaérienne niveau 2 ; bunker octogonal de béton surélevé à plaques claires, couronne
  // large, tourelle à pans plus haute (dessus d'équipe) avec deux radars de veille, deux grosses nacelles blindées à
  // trois canons tournés plus longs dressés à 45°, chargeurs à double tambour ; pièces fines : boulons, antennes
  aa_turret2: {
    parts: [
      ...socle(2),
      { shape: "lathe", sides: 8, pos: [0,0,0], rot: [0,22.5,0], color: "concrete", profile: [[0,0.25],[0.92,0.25],[0.92,0.36],[0.82,0.52],[0,0.52]] },
      { shape: "cylinder", sides: 8, radius: 0.64, height: 0.02, pos: [0,0.53,0], rot: [0,22.5,0], color: "dark" },
      { shape: "bevel", size: [0.45,0.22,0.3], pos: [0.58,0.46,0.58], rot: [0,45,0], bevel: 0.03, color: "light", mirror: true },
      { shape: "bevel", size: [0.45,0.22,0.3], pos: [0.58,0.46,-0.58], rot: [0,-45,0], bevel: 0.03, color: "light", mirror: true },
      { shape: "box", size: [0.34,0.04,0.03], pos: [0.53,0.42,0.72], rot: [0,45,0], color: "glow", mirror: true },
      { shape: "box", size: [0.1,0.05,0.03], pos: [0.12,0.42,0.84], color: "amber", mirror: true },
      { shape: "torus", radius: 0.72, tube: 0.02, sides: 16, pos: [0,0.535,0], color: "steel", fine: true },
      ...[[0.66,0.0],[0,0.66],[0,-0.66]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [x,0.53,z], color: "steel", mirror: true, fine: true })),
      // tourelle : couronne d'acier, caisse à pans plus haute, dessus d'équipe, deux radars de veille
      { shape: "cylinder", sides: 16, radius: 0.62, height: 0.2, pos: [0,0.63,0], color: "steel", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.34,-0.44],[0.34,-0.44],[0.4,-0.22],[0.4,0.22],[0.3,0.36],[-0.3,0.36],[-0.4,0.22],[-0.4,-0.22]], depth: 0.62, bevel: 0.05, pos: [0,1.05,-0.05], rot: [90,0,0], color: "light", parent: "tourelle" },
      { shape: "extrude", profile: [[-0.34,-0.44],[0.34,-0.44],[0.4,-0.22],[0.4,0.22],[0.3,0.36],[-0.3,0.36],[-0.4,0.22],[-0.4,-0.22]], depth: 0.05, bevel: 0.015, pos: [0,1.42,-0.07], rot: [90,0,0], scale: [0.78,0.78,1], color: "faction", parent: "tourelle" },
      { shape: "box", size: [0.4,0.06,0.03], pos: [0,1.12,0.32], color: "glow", parent: "tourelle" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.24,0.92,0.32], color: "amber", mirror: true, parent: "tourelle" },
      ...[-0.18, 0.18].map((x): Part => ({ shape: "box", size: [0.04,0.22,0.04], pos: [x,1.52,-0.34], color: "dark", parent: "tourelle" })),
      ...[-0.18, 0.18].map((x): Part => ({ shape: "bevel", size: [0.3,0.14,0.04], pos: [x,1.63,-0.37], rot: [-20,0,0], bevel: 0.015, color: "dark", parent: "tourelle" })),
      ...[-0.18, 0.18].map((x): Part => ({ shape: "box", size: [0.26,0.02,0.02], pos: [x,1.67,-0.35], rot: [-20,0,0], color: "glow", parent: "tourelle" })),
      // nacelles blindées, chargeurs à double tambour, trois canons par nacelle dressés à 45°
      { shape: "bevel", size: [0.36,0.52,0.7], pos: [0.56,1.06,0], bevel: 0.05, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "bevel", size: [0.06,0.4,0.6], pos: [0.76,1.06,0], bevel: 0.02, color: "light", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.42], pos: [0.8,1.18,0], color: "glow", mirror: true, parent: "tourelle" },
      ...[-0.2, 0.06].map((z): Part => ({ shape: "cylinder", sides: 12, radius: 0.13, height: 0.08, pos: [0.83,0.98,z], rot: [0,0,90], color: "steel", mirror: true, parent: "tourelle" })),
      ...[-0.2, 0.06].map((z): Part => ({ shape: "cylinder", sides: 8, radius: 0.05, height: 0.02, pos: [0.875,0.98,z], rot: [0,0,90], color: "faction", mirror: true, parent: "tourelle" })),
      // (canons : ils visent en hauteur et reculent au tir, vehicles.ts)
      { use: "axe", pos: [0,1.16,0], pivot: "recul|0,-0.04,-0.04#canons" },
      ...[0.44, 0.56, 0.68].map((x): Part => ({ shape: "lathe", sides: 8, pos: [x,1.16,0.12], rot: [45,0,0], color: "steel", mirror: true, parent: "recul|0,-0.04,-0.04#canons", profile: [[0,0],[0.055,0],[0.055,0.3],[0.042,0.34],[0.038,0.9],[0.05,0.92],[0.05,1.0],[0,1.0]] })),
      { shape: "bevel", size: [0.4,0.12,0.12], pos: [0.56,1.6,0.6], rot: [45,0,0], bevel: 0.02, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "tube", radius: 0.01, sides: 4, path: [[-0.3,1.4,-0.3],[-0.3,1.75,-0.32]], color: "light", parent: "tourelle", fine: true },
    ],
  },
  // heavy_turret : bunker octogonal de béton à plaques claires, grosse tourelle à pans (dessus d'équipe, trappe),
  // masque et canon unique tourné à manchon lumineux et frein de bouche ; pièces fines : fentes du frein,
  // lance-fumigènes, épiscopes, antenne
  heavy_turret: {
    parts: [
      ...socle(2),
      { shape: "lathe", sides: 8, pos: [0,0,0], rot: [0,22.5,0], color: "concrete", profile: [[0,0.25],[0.9,0.25],[0.9,0.35],[0.8,0.55],[0,0.55]] },
      { shape: "bevel", size: [0.55,0.2,0.3], pos: [0.55,0.5,0.62], bevel: 0.03, color: "light", mirror: true },
      { shape: "bevel", size: [0.3,0.2,0.55], pos: [0.65,0.5,-0.45], bevel: 0.03, color: "light", mirror: true },
      { shape: "box", size: [0.1,0.05,0.03], pos: [0.55,0.42,0.86], color: "amber", mirror: true },
      { shape: "box", size: [0.03,0.04,0.4], pos: [0.86,0.36,0.1], color: "glow", mirror: true },
      { shape: "torus", radius: 0.7, tube: 0.02, sides: 16, pos: [0,0.555,0], color: "steel", fine: true },
      // tourelle : couronne, caisse à pans, jupes sombres, dessus d'équipe, trappe, épiscopes
      { shape: "cylinder", sides: 16, radius: 0.68, height: 0.2, pos: [0,0.65,0], color: "steel", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.5,-0.55],[0.5,-0.55],[0.56,0.0],[0.36,0.42],[-0.36,0.42],[-0.56,0.0]], depth: 0.55, bevel: 0.06, pos: [0,1.0,-0.3], rot: [90,0,0], color: "light", parent: "tourelle" },
      { shape: "bevel", size: [0.14,0.4,0.8], pos: [0.58,0.95,-0.4], bevel: 0.03, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "extrude", profile: [[-0.5,-0.55],[0.5,-0.55],[0.56,0.0],[0.36,0.42],[-0.36,0.42],[-0.56,0.0]], depth: 0.05, bevel: 0.015, pos: [0,1.29,-0.33], rot: [90,0,0], scale: [0.8,0.8,1], color: "faction", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.14, height: 0.05, bevel: 0.015, pos: [-0.2,1.335,-0.5], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.1, height: 0.04, pos: [0.22,1.32,-0.55], color: "dark", parent: "tourelle", fine: true },
      { shape: "box", size: [0.04,0.25,0.03], pos: [0.3,1.0,0.11], color: "glow", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.5,1.1,0.04], rot: [0,-40,0], color: "amber", mirror: true, parent: "tourelle" },
      { shape: "bevel", size: [0.6,0.16,0.18], pos: [0,0.92,-0.88], bevel: 0.03, color: "dark", parent: "tourelle" },
      // masque et canon
      { shape: "bevel", size: [0.46,0.42,0.3], pos: [0,0.98,0.22], bevel: 0.05, color: "dark", parent: "tourelle" },
      { shape: "lathe", sides: 12, pos: [0,0.98,0.3], rot: [90,0,0], color: "steel", parent: "tourelle", profile: [[0,0],[0.16,0],[0.16,0.08],[0.13,0.12],[0.12,0.42],[0.14,0.44],[0.14,0.5],[0.115,0.52],[0.115,0.57],[0.17,0.59],[0.17,0.7],[0,0.7]] },
      { shape: "torus", radius: 0.125, tube: 0.025, sides: 12, pos: [0,0.98,0.5], rot: [90,0,0], color: "glow", parent: "tourelle" },
      ...[-1, 1].map((s): Part => ({ shape: "box", size: [0.04,0.06,0.07], pos: [s * 0.16,0.98,0.94], color: "black", parent: "tourelle", fine: true })),
      ...[0, 1, 2].map((i): Part => ({ shape: "cylinder", sides: 6, radius: 0.035, height: 0.14, pos: [0.46,1.18,-0.05 - i * 0.09], rot: [-60,0,-25], color: "dark", mirror: true, parent: "tourelle", fine: true })),
      { shape: "tube", radius: 0.012, sides: 4, path: [[0.3,1.3,-0.7],[0.3,1.36,-0.72]], color: "light", parent: "tourelle", fine: true },
      ...finitionsTourelleLourde(),
    ],
  },
  // fixed_artillery : base de béton à coins blindés, couronne d'acier, tourelle à pans (dessus d'équipe) et long tube
  // tourné relevé à 20° (manchons, frein de bouche) sur culasse, deux freins de recul ; pièces fines : boulons,
  // obus du râtelier, antenne
  fixed_artillery: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "bevel", size: [2.4,0.4,2.4], pos: [0,0.45,0], bevel: 0.08, color: "concrete" },
      { shape: "bevel", size: [0.6,0.5,0.6], pos: [1.0,0.6,1.0], bevel: 0.06, color: "light", mirror: true },
      { shape: "bevel", size: [0.6,0.5,0.6], pos: [1.0,0.6,-1.0], bevel: 0.06, color: "light", mirror: true },
      { shape: "box", size: [0.5,0.04,0.5], pos: [1.0,0.86,1.0], color: "faction", mirror: true },
      { shape: "box", size: [0.5,0.04,0.5], pos: [1.0,0.86,-1.0], color: "faction", mirror: true },
      { shape: "box", size: [0.12,0.06,0.03], pos: [1.0,0.6,1.31], color: "amber", mirror: true },
      { shape: "box", size: [0.03,0.05,0.8], pos: [1.21,0.5,0], color: "glow", mirror: true },
      { shape: "cylinder", sides: 16, radius: 1.0, height: 0.25, bevel: 0.04, pos: [0,0.77,0], color: "steel" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [0.95 * Math.sin((a * Math.PI) / 180),0.9,0.95 * Math.cos((a * Math.PI) / 180)], color: "dark", fine: true })),
      // tourelle
      { shape: "cylinder", sides: 16, radius: 0.9, height: 0.25, pos: [0,0.95,0], color: "metal", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.6,-0.7],[0.6,-0.7],[0.62,0.25],[0.38,0.6],[-0.38,0.6],[-0.62,0.25]], depth: 0.75, bevel: 0.06, pos: [0,1.4,-0.35], rot: [90,0,0], color: "light", parent: "tourelle" },
      { shape: "bevel", size: [0.16,0.6,1.1], pos: [0.66,1.35,-0.45], bevel: 0.03, color: "dark", mirror: true, parent: "tourelle" },
      { shape: "extrude", profile: [[-0.6,-0.7],[0.6,-0.7],[0.62,0.25],[0.38,0.6],[-0.38,0.6],[-0.62,0.25]], depth: 0.06, bevel: 0.015, pos: [0,1.8,-0.38], rot: [90,0,0], scale: [0.82,0.82,1], color: "faction", parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.8], pos: [0.75,1.45,-0.45], color: "glow", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.4,1.2,0.26], color: "amber", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.14, height: 0.05, bevel: 0.015, pos: [-0.3,1.85,-0.75], color: "light", parent: "tourelle" },
      ...[-0.15, 0, 0.15].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.05, height: 0.3, pos: [x,1.88,-0.38], rot: [0,0,90], color: "copper", parent: "tourelle", fine: true })),
      { shape: "tube", radius: 0.012, sides: 4, path: [[0.45,1.83,-0.9],[0.45,2.0,-0.92]], color: "light", parent: "tourelle", fine: true },
      // culasse, freins de recul, tube relevé à 20°
      { shape: "bevel", size: [0.5,0.45,0.35], pos: [0,1.42,0.3], bevel: 0.05, color: "dark", parent: "tourelle" },
      // (tube : il se lève vers la cible, selon la distance, et recule au tir, vehicles.ts)
      { use: "axe", pos: [0,1.45,0], pivot: "recul|0,-0.103,-0.282#tube" },
      ...[-0.15, 0.15].map((x): Part => ({ shape: "cylinder", sides: 10, radius: 0.05, height: 0.5, pos: [x,1.536,0.535], rot: [70,0,0], color: "steel", parent: "recul|0,-0.103,-0.282#tube" })),
      { shape: "lathe", sides: 12, pos: [0,1.45,0.3], rot: [70,0,0], color: "steel", parent: "recul|0,-0.103,-0.282#tube", profile: [[0,0],[0.17,0],[0.17,0.22],[0.12,0.27],[0.1,0.6],[0.115,0.62],[0.115,0.66],[0.095,0.68],[0.09,1.02],[0.15,1.05],[0.15,1.19],[0.12,1.21],[0,1.21]] },
      { shape: "box", size: [0.03,0.04,0.8], pos: [0,1.74,0.78], rot: [-20,0,0], color: "glow", parent: "recul|0,-0.103,-0.282#tube" },
      ...[-1, 1].map((s): Part => ({ shape: "box", size: [0.04,0.06,0.08], pos: [s * 0.15,1.83,1.38], rot: [-20,0,0], color: "black", parent: "recul|0,-0.103,-0.282#tube", fine: true })),
      ...finitionsArtillerie(),
    ],
  },
  // shield_gen : générateur étagé octogonal (bas sombre, étage clair, contreforts), bobines de cuivre et anneaux
  // lumineux, anneau au sol, émetteur tournant (sphère lumineuse et deux anneaux gyroscopiques) ; pièces fines :
  // griffes de l'émetteur, boulons
  shield_gen: {
    parts: [
      ...socle(2),
      { shape: "torus", radius: 0.92, tube: 0.025, sides: 16, pos: [0,0.27,0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.86, height: 0.05, pos: [0,0.275,0], color: "dark" },
      { shape: "lathe", sides: 8, pos: [0,0,0], rot: [0,22.5,0], color: "dark", profile: [[0,0.3],[0.72,0.3],[0.72,0.58],[0.6,0.66],[0,0.66]] },
      { shape: "bevel", size: [0.5,0.34,0.24], pos: [0,0.56,0.62], bevel: 0.04, color: "light" },
      { shape: "bevel", size: [0.5,0.34,0.24], pos: [0,0.56,-0.62], bevel: 0.04, color: "light" },
      { shape: "bevel", size: [0.24,0.34,0.5], pos: [0.62,0.56,0], bevel: 0.04, color: "light", mirror: true },
      { shape: "box", size: [0.3,0.03,0.2], pos: [0,0.745,0.62], color: "faction" },
      { shape: "box", size: [0.3,0.03,0.2], pos: [0,0.745,-0.62], color: "faction" },
      { shape: "box", size: [0.2,0.03,0.3], pos: [0.62,0.745,0], color: "faction", mirror: true },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.45,0.45,0.66], color: "amber", mirror: true },
      // étage clair, bobines de cuivre, dessus d'équipe
      { shape: "lathe", sides: 8, pos: [0,0,0], rot: [0,22.5,0], color: "light", profile: [[0,0.64],[0.5,0.64],[0.5,0.96],[0.38,1.04],[0,1.04]] },
      ...[0.74, 0.86].map((y): Part => ({ shape: "torus", radius: 0.5, tube: 0.035, sides: 16, pos: [0,y,0], color: "copper" })),
      { shape: "box", size: [0.5,0.05,0.03], pos: [0,0.92,0.47], color: "glow" },
      { shape: "cylinder", sides: 8, radius: 0.36, height: 0.05, pos: [0,1.05,0], rot: [0,22.5,0], color: "faction" },
      { shape: "cylinder", sides: 12, radius: 0.28, height: 0.2, bevel: 0.03, pos: [0,1.15,0], color: "steel" },
      { shape: "torus", radius: 0.29, tube: 0.025, sides: 16, pos: [0,1.22,0], color: "glow" },
      ...[0, 120, 240].map((a): Part => ({ shape: "bevel", size: [0.06,0.22,0.08], pos: [0.24 * Math.sin((a * Math.PI) / 180),1.3,0.24 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], bevel: 0.015, color: "light", fine: true })),
      // émetteur (tourne) : sphère lumineuse, anneaux gyroscopiques
      { shape: "sphere", radius: 0.24, detail: 1, pos: [0,1.42,0], color: "glow", pivot: "emetteur" },
      { shape: "torus", radius: 0.28, tube: 0.022, sides: 16, pos: [0,1.42,0], rot: [60,0,0], color: "light", parent: "emetteur" },
      { shape: "torus", radius: 0.28, tube: 0.022, sides: 16, pos: [0,1.42,0], rot: [60,90,0], color: "steel", parent: "emetteur" },
    ],
  },
  // transfer : plateforme ronde praticable (octogone chanfreiné), marche tournée d'acier, anneaux lumineux et
  // lentille vitrée au centre, couronne de segments clairs et d'équipe à boulons, trois bornes à pupitre vitré
  // incliné, écran cyan et câble vers le centre
  transfer: {
    parts: [
      { shape: "cylinder", sides: 8, radius: 1.5, height: 0.15, bevel: 0.03, pos: [0, 0.075, 0], color: "dark" },
      { shape: "lathe", sides: 16, pos: [0, 0.14, 0], color: "metal", profile: [[0, 0], [1.08, 0], [1.08, 0.07], [1.03, 0.12], [0, 0.12]] },
      { shape: "cylinder", sides: 16, radius: 0.92, height: 0.03, pos: [0, 0.265, 0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.76, height: 0.03, pos: [0, 0.275, 0], color: "dark" },
      { shape: "cylinder", sides: 16, radius: 0.6, height: 0.03, pos: [0, 0.285, 0], color: "glow" },
      ...[0, 45, 90, 135].map((a): Part => ({ shape: "box", size: [1.1, 0.012, 0.03], pos: [0, 0.296, 0], rot: [0, a, 0], color: "metal", fine: true })),
      { shape: "lathe", sides: 16, pos: [0, 0.28, 0], color: "glass", profile: [[0, 0], [0.3, 0], [0.3, 0.03], [0.2, 0.06], [0, 0.075]] },
      { shape: "cylinder", sides: 12, radius: 0.1, height: 0.02, pos: [0, 0.35, 0], color: "glow" },
      // couronne : segments clairs et segments aux couleurs de l'équipe, boulons
      { shape: "bevel", size: [0.9, 0.2, 0.36], pos: [0, 0.25, 1.25], color: "light" },
      { shape: "bevel", size: [0.9, 0.2, 0.36], pos: [0, 0.25, -1.25], color: "light" },
      { shape: "bevel", size: [0.9, 0.2, 0.36], pos: [1.25, 0.25, 0], rot: [0, 90, 0], color: "light", mirror: true },
      { shape: "bevel", size: [0.9, 0.2, 0.36], pos: [0.884, 0.25, 0.884], rot: [0, 45, 0], color: "faction", mirror: true },
      { shape: "bevel", size: [0.9, 0.2, 0.36], pos: [0.884, 0.25, -0.884], rot: [0, 135, 0], color: "faction", mirror: true },
      ...[0, 90, 180, 270].flatMap((a): Part[] => [-0.3, 0.3].map((t): Part => {
        const r = (a * Math.PI) / 180;
        return { shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [lotAr(Math.sin(r) * 1.25 + Math.cos(r) * t), 0.36, lotAr(Math.cos(r) * 1.25 - Math.sin(r) * t)], color: "steel", fine: true };
      })),
      { shape: "box", size: [0.12, 0.05, 0.03], pos: [0.25, 0.25, 1.44], color: "amber", mirror: true },
      { shape: "box", size: [0.03, 0.04, 0.5], pos: [1.44, 0.25, 0], color: "glow", mirror: true },
      // bornes à l'arrière : fût sombre à dessus incliné vers le centre, pupitre vitré, écran cyan, coiffe d'équipe
      ...([[0, -1.32, 0], [1.143, -0.66, -60], [-1.143, -0.66, 60]] as const).flatMap(([x, z, a]): Part[] => {
        const r = (a * Math.PI) / 180;
        // avant de la borne (vers le centre) : (sin a, cos a)
        const at = (d: number, y: number): Vec3 => [lotAr(x + Math.sin(r) * d), y, lotAr(z + Math.cos(r) * d)];
        return [
          { shape: "extrude", profile: [[-0.16, 0], [0.16, 0], [0.16, 0.7], [-0.12, 0.92], [-0.16, 0.9]], depth: 0.32, pos: at(0, 0.2), rot: [0, a - 90, 0], color: "dark" },
          { shape: "box", size: [0.24, 0.015, 0.3], pos: at(0.02, 1.02), rot: lotARot(a, 38), color: "glass" },
          { shape: "box", size: [0.2, 0.3, 0.02], pos: at(0.165, 0.55), rot: [0, a, 0], color: "glow" },
          { shape: "bevel", size: [0.36, 0.06, 0.1], pos: at(-0.13, 1.12), rot: [0, a, 0], color: "faction" },
          { shape: "tube", radius: 0.02, sides: 5, path: [at(0.17, 0.3), at(0.5, 0.3)], color: "copper", fine: true },
        ];
      }),
    ],
  },
  // gate : grand anneau vertical (tore d'équipe à huit colliers sombres à filets), portail lumineux concentrique
  // vitré, pieds blindés à contreforts sur dalle, coiffe à feu ambre ; pièces fines : câbles, boulons, marches
  gate: {
    parts: [
      { shape: "bevel", size: [3.6,0.2,1.4], pos: [0,0.1,0], bevel: 0.06, color: "concrete" },
      { shape: "bevel", size: [2.6,0.12,1.8], pos: [0,0.26,0], bevel: 0.04, color: "metal" },
      { shape: "box", size: [1.2,0.03,0.2], pos: [0,0.33,0.75], color: "hazard" },
      { shape: "box", size: [1.2,0.03,0.2], pos: [0,0.33,-0.75], color: "hazard" },
      { shape: "box", size: [0.03,0.04,0.8], pos: [1.79,0.1,0], color: "glow", mirror: true },
      // pieds latéraux à contreforts
      { shape: "bevel", size: [0.7,0.6,1.3], pos: [1.45,0.45,0], bevel: 0.06, color: "dark", mirror: true },
      { shape: "bevel", size: [0.5,0.4,0.9], pos: [1.45,0.9,0], bevel: 0.05, color: "light", mirror: true },
      { shape: "extrude", profile: [[-0.3,0],[0.3,0],[0.3,0.1],[0.08,0.5],[-0.08,0.5],[-0.3,0.1]], depth: 0.12, pos: [1.45,0.75,0.5], color: "light", mirror: true },
      { shape: "extrude", profile: [[-0.3,0],[0.3,0],[0.3,0.1],[0.08,0.5],[-0.08,0.5],[-0.3,0.1]], depth: 0.12, pos: [1.45,0.75,-0.5], color: "light", mirror: true },
      { shape: "box", size: [0.1,0.06,0.03], pos: [1.45,0.5,0.66], color: "amber", mirror: true },
      ...[[1.2,0.5],[1.7,0.5],[1.2,-0.5],[1.7,-0.5]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [x,0.76,z], color: "steel", mirror: true, fine: true })),
      ...[0.36, 0.44].map((y, i): Part => ({ shape: "box", size: [0.8,0.04,0.14 - i * 0.06], pos: [0,y - 0.04,0.82 - i * 0.03], color: "metal", fine: true })),
      // anneau : tore d'équipe, colliers sombres à filets, filet intérieur
      { shape: "torus", radius: 1.5, tube: 0.22, sides: 24, pos: [0,2.1,0], rot: [90,0,0], color: "faction" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "bevel", size: [0.5,0.55,0.7], pos: [1.5 * Math.sin((a * Math.PI) / 180),2.1 + 1.5 * Math.cos((a * Math.PI) / 180),0], rot: [0,0,-a], bevel: 0.06, color: a % 90 === 0 ? "light" : "dark" })),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "box", size: [0.3,0.04,0.03], pos: [1.5 * Math.sin((a * Math.PI) / 180),2.1 + 1.5 * Math.cos((a * Math.PI) / 180),0.36], rot: [0,0,-a], color: "glow" })),
      { shape: "box", size: [0.06,0.12,0.03], pos: [1.5,2.1,0.36], color: "amber", mirror: true },
      { shape: "torus", radius: 1.28, tube: 0.04, sides: 24, pos: [0,2.1,0], rot: [90,0,0], color: "glow" },
      { shape: "bevel", size: [0.9,0.3,0.7], pos: [0,3.85,0], bevel: 0.06, color: "light" },
      { shape: "bevel", size: [0.6,0.04,0.5], pos: [0,3.99,0], bevel: 0.015, color: "faction" },
      // portail lumineux : voile vitré, anneaux, cœur
      { shape: "cylinder", sides: 24, radius: 1.26, height: 0.04, pos: [0,2.1,0], rot: [90,0,0], color: "glass" },
      { shape: "torus", radius: 0.92, tube: 0.035, sides: 16, pos: [0,2.1,0], rot: [90,0,0], color: "glow" },
      { shape: "torus", radius: 0.55, tube: 0.045, sides: 16, pos: [0,2.1,0], rot: [90,0,0], color: "glow" },
      { shape: "sphere", radius: 0.2, detail: 1, pos: [0,2.1,0], scale: [1,1,0.4], color: "glow" },
      // câbles des pieds à l'anneau
      { shape: "tube", radius: 0.035, path: [[1.3,1.1,0.32],[1.3,1.4,0.3],[1.18,1.6,0.24]], bend: 0.12, color: "rubber", mirror: true, fine: true },
      // boulons des colliers, faisceau de câbles le long de l'anneau (arrière), vérins des pieds
      ...[0, 45, 90, 135, 180, 225, 270, 315].flatMap((a) => {
        const sa = Math.sin((a * Math.PI) / 180);
        const ca = Math.cos((a * Math.PI) / 180);
        const r = (v: number) => Math.round(v * 1000) / 1000;
        return boulons([r(1.5 * sa - 0.16 * ca),r(2.1 + 1.5 * ca + 0.16 * sa),0.355], [r(1.5 * sa + 0.16 * ca),r(2.1 + 1.5 * ca - 0.16 * sa),0.355], 2, "z", 0.028);
      }),
      cable([20, 50, 80, 110, 140, 160].map((a): Vec3 => [Math.round(1.72 * Math.sin((a * Math.PI) / 180) * 1000) / 1000, Math.round((2.1 + 1.72 * Math.cos((a * Math.PI) / 180)) * 1000) / 1000, -0.3]), 0.04, "copper", { mirror: true }),
      ...verin([1.45,1.1,-0.36], [1.2,1.62,-0.26], 0.04, { mirror: true }),
      ...echappement([1.6,0.5,-0.65], 0.045, 0.2, -1, { mirror: true }),
      ...phare([1.45,1.0,0.47], 0.06, 1, "glow", { mirror: true }),
      ...caisse([0.82,0.47,-0.62], [0.34,0.26,0.3], "dark", { mirror: true }),
      // antennes de la coiffe et feu de balisage
      { shape: "tube", radius: 0.014, sides: 4, path: [[0.32,4.0,-0.2],[0.32,4.32,-0.2]], color: "dark", mirror: true, fine: true },
      { shape: "sphere", radius: 0.035, pos: [0.32,4.34,-0.2], color: "amber", mirror: true, fine: true },
      { shape: "cylinder", sides: 10, radius: 0.08, height: 0.08, pos: [0,4.05,0.12], color: "steel" },
      { shape: "sphere", radius: 0.06, pos: [0,4.12,0.12], color: "amber" },
    ],
  },
  // area_shield : base étagée (dessus d'équipe), colonne d'émission octogonale à noyau lumineux, coupe tournée
  // à lèvre lumineuse, émetteur tournant (sphère et couronne), deux pylônes à isolateurs et anneaux lumineux ;
  // pièces fines : câbles, boulons, disques des isolateurs
  area_shield: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "bevel", size: [2.4,0.35,2.4], pos: [0,0.42,0], bevel: 0.08, color: "dark" },
      { shape: "bevel", size: [2.0,0.08,2.0], pos: [0,0.63,0], bevel: 0.03, color: "faction" },
      { shape: "bevel", size: [0.8,0.3,0.4], pos: [0,0.5,1.12], bevel: 0.04, color: "light" },
      { shape: "bevel", size: [0.4,0.3,0.8], pos: [1.12,0.5,0.3], bevel: 0.04, color: "light", mirror: true },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.3,0.5,1.33], color: "amber", mirror: true },
      ...[[0.9,0.9],[0.9,-0.9]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.035, height: 0.03, pos: [x,0.68,z], color: "steel", mirror: true, fine: true })),
      // colonne octogonale, contreforts clairs, noyau lumineux
      { shape: "cylinder", sides: 8, radius: 0.5, radiusTop: 0.44, height: 1.2, bevel: 0.04, pos: [0,1.25,0], rot: [0,22.5,0], color: "dark" },
      { shape: "bevel", size: [0.16,1.0,0.6], pos: [0.48,1.2,0], bevel: 0.04, color: "light", mirror: true },
      { shape: "bevel", size: [0.5,0.64,0.08], pos: [0,1.2,0.46], bevel: 0.03, color: "black" },
      { shape: "box", size: [0.36,0.5,0.03], pos: [0,1.2,0.5], color: "glow" },
      ...[0.98, 1.2, 1.42].map((y): Part => ({ shape: "box", size: [0.4,0.025,0.02], pos: [0,y,0.52], color: "dark", fine: true })),
      { shape: "torus", radius: 0.47, tube: 0.03, sides: 16, pos: [0,1.8,0], color: "steel" },
      // coupe émettrice tournée à lèvre lumineuse
      { shape: "lathe", sides: 16, pos: [0,1.85,0], color: "light", profile: [[0,0],[0.35,0],[0.55,0.14],[0.8,0.34],[0.86,0.4],[0.8,0.42],[0.55,0.26],[0.3,0.2],[0,0.2]] },
      { shape: "torus", radius: 0.83, tube: 0.025, sides: 16, pos: [0,2.26,0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.5, height: 0.02, pos: [0,2.13,0], color: "glow" },
      // émetteur (tourne) : sphère, couronne sombre, deux globes
      { shape: "sphere", radius: 0.3, detail: 1, pos: [0,2.45,0], color: "glow", pivot: "emetteur" },
      { shape: "torus", radius: 0.38, tube: 0.03, sides: 16, pos: [0,2.45,0], color: "dark", parent: "emetteur" },
      { shape: "box", size: [0.9,0.05,0.08], pos: [0,2.45,0], color: "dark", parent: "emetteur" },
      { shape: "sphere", radius: 0.06, pos: [0.45,2.45,0], color: "amber", mirror: true, parent: "emetteur" },
      // pylônes : fût d'acier, isolateurs à disques, anneaux lumineux, coiffe et feu
      { shape: "cylinder", sides: 10, radius: 0.28, height: 0.12, bevel: 0.03, pos: [1.0,0.72,-0.6], color: "steel", mirror: true },
      { shape: "cylinder", sides: 10, radius: 0.16, radiusTop: 0.12, height: 1.0, pos: [1.0,1.25,-0.6], color: "light", mirror: true },
      ...[0.95, 1.15, 1.35].map((y): Part => ({ shape: "torus", radius: 0.22, tube: 0.035, sides: 12, pos: [1.0,y,-0.6], color: "glow", mirror: true })),
      ...[1.05, 1.25, 1.45, 1.6].map((y): Part => ({ shape: "cylinder", sides: 8, radius: 0.18, height: 0.025, pos: [1.0,y,-0.6], color: "dark", mirror: true, fine: true })),
      { shape: "cylinder", sides: 10, radius: 0.24, height: 0.12, bevel: 0.03, pos: [1.0,1.76,-0.6], color: "faction", mirror: true },
      { shape: "box", size: [0.04,0.2,0.04], pos: [1.0,1.92,-0.6], color: "metal", mirror: true },
      { shape: "sphere", radius: 0.07, pos: [1.0,2.05,-0.6], color: "amber", mirror: true },
      { shape: "tube", radius: 0.03, path: [[0.8,0.72,-0.6],[0.6,0.72,-0.5],[0.5,0.9,-0.3]], bend: 0.1, color: "rubber", mirror: true, fine: true },
    ],
  },
  // crystal_reactor : cristal cyan géant (cristal) tenu par quatre griffes profilées au-dessus d'un cœur d'acier
  // tourné à anneau lumineux, couronne de segments clairs à pans inclinés (dessus d'équipe) et de segments sombres
  // à isolateurs, soubassement de béton cerclé de lumière ; pièces fines : conduites de cuivre, boulons
  crystal_reactor: {
    parts: [
      ...socle(4),
      ...filets(4),
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "concrete", profile: [[0,0.25],[1.9,0.25],[1.9,0.45],[1.82,0.55],[0,0.55]] },
      { shape: "torus", radius: 1.9, tube: 0.03, sides: 16, pos: [0,0.42,0], color: "glow" },
      // couronne : segments clairs à face intérieure inclinée, dessus d'équipe, filets
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "extrude", profile: [[-0.25,0],[0.25,0],[0.25,0.5],[0.05,0.8],[-0.25,0.8]], depth: 1.0, bevel: 0.03, pos: [1.5 * Math.sin((a * Math.PI) / 180),0.55,1.5 * Math.cos((a * Math.PI) / 180)], rot: [0,90 + a,0], color: "light" })),
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "bevel", size: [0.92,0.1,0.32], pos: [1.6 * Math.sin((a * Math.PI) / 180),1.38,1.6 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], bevel: 0.03, color: "faction" })),
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "box", size: [0.6,0.05,0.03], pos: [1.27 * Math.sin((a * Math.PI) / 180),1.12,1.27 * Math.cos((a * Math.PI) / 180)], rot: [-38,a,0], color: "glow" })),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "bevel", size: [0.8,0.6,0.5], pos: [1.5 * Math.sin((a * Math.PI) / 180),0.85,1.5 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "dark" })),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "box", size: [0.12,0.06,0.03], pos: [1.76 * Math.sin((a * Math.PI) / 180),0.9,1.76 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "amber" })),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "lathe", sides: 8, pos: [1.5 * Math.sin((a * Math.PI) / 180),1.15,1.5 * Math.cos((a * Math.PI) / 180)], color: "light", profile: [[0,0],[0.1,0],[0.1,0.05],[0.07,0.07],[0.12,0.1],[0.07,0.14],[0.12,0.17],[0.06,0.22],[0,0.24]] })),
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "tube", radius: 0.045, path: [[1.25 * Math.sin((a * Math.PI) / 180),0.75,1.25 * Math.cos((a * Math.PI) / 180)],[0.98 * Math.sin((a * Math.PI) / 180),0.75,0.98 * Math.cos((a * Math.PI) / 180)]], color: "copper", fine: true })),
      // cœur d'acier tourné, anneau lumineux, griffes
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "steel", profile: [[0,0.55],[1.0,0.55],[1.0,0.9],[0.9,1.02],[0.62,1.08],[0,1.08]] },
      { shape: "torus", radius: 0.78, tube: 0.04, sides: 16, pos: [0,1.06,0], color: "glow" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [0.95 * Math.sin((a * Math.PI) / 180),0.91,0.95 * Math.cos((a * Math.PI) / 180)], color: "dark", fine: true })),
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "extrude", profile: [[-1.0,1.0],[-0.82,1.0],[-0.62,1.55],[-0.42,1.98],[-0.5,2.05],[-0.75,1.65]], depth: 0.2, bevel: 0.02, rot: [0,90 + a,0], color: "light" })),
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "box", size: [0.04,0.4,0.03], pos: [0.74 * Math.sin((a * Math.PI) / 180),1.45,0.74 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "glow" })),
      // cristal (tourne)
      { shape: "cone", sides: 6, radius: 0.62, height: 1.8, pos: [0,2.3,0], color: "glow", pivot: "cristal" },
      { shape: "cone", sides: 6, radius: 0.62, height: 0.7, pos: [0,1.05,0], rot: [180,0,0], color: "glow", parent: "cristal" },
      { shape: "cone", sides: 5, radius: 0.25, height: 1.1, pos: [0.42,1.85,0.15], rot: [0,0,-25], color: "glow", parent: "cristal" },
      { shape: "cone", sides: 5, radius: 0.22, height: 0.9, pos: [-0.4,1.75,-0.2], rot: [10,0,25], color: "glow", parent: "cristal" },
      { shape: "cone", sides: 5, radius: 0.2, height: 0.8, pos: [0.05,1.7,0.45], rot: [25,0,0], color: "glow", parent: "cristal" },
      { shape: "cone", sides: 5, radius: 0.16, height: 0.6, pos: [-0.2,1.62,0.38], rot: [20,0,20], color: "crystal", parent: "cristal" },
      { shape: "cone", sides: 5, radius: 0.15, height: 0.55, pos: [0.3,1.6,-0.38], rot: [-22,0,-15], color: "crystal", parent: "cristal" },
      // éclats en orbite autour du cristal (tournent avec lui)
      ...[0, 60, 120, 180, 240, 300].map((a, i): Part => ({ shape: "cone", sides: 4, radius: 0.06, height: 0.22, pos: [Math.round(0.95 * Math.sin((a * Math.PI) / 180) * 1000) / 1000,2.2 + (i % 2) * 0.25,Math.round(0.95 * Math.cos((a * Math.PI) / 180) * 1000) / 1000], rot: [i * 25,0,i * 15], color: "crystal", parent: "cristal", fine: true })),
      // vérins des griffes, conduites de refroidissement entre les segments sombres
      ...[0, 90, 180, 270].flatMap((a) => {
        const sa = Math.sin((a * Math.PI) / 180);
        const ca = Math.cos((a * Math.PI) / 180);
        const r = (v: number) => Math.round(v * 1000) / 1000;
        return [-0.2, 0.2].flatMap((t) => verin([r(1.0 * sa + t * ca),1.0,r(1.0 * ca - t * sa)], [r(0.66 * sa + t * ca),1.55,r(0.66 * ca - t * sa)], 0.035));
      }),
      ...[0, 90, 180, 270].map((a) => cable([50, 70, 90, 110, 130].map((d): Vec3 => [Math.round(1.8 * Math.sin(((a + d) * Math.PI) / 180) * 1000) / 1000,0.62,Math.round(1.8 * Math.cos(((a + d) * Math.PI) / 180) * 1000) / 1000]), 0.04, "copper", { sides: 6 })),
      // coins : bornes de mesure à feu lumineux, caisses de pièces
      ...[[1.72,1.72],[-1.72,-1.72]].flatMap(([x, z]): Part[] => [
        { shape: "cylinder", sides: 8, radius: 0.06, height: 0.6, pos: [x,0.55,z], color: "steel" },
        { shape: "box", size: [0.18,0.14,0.06], pos: [x,0.7,z + Math.sign(z) * 0.06], color: "dark" },
        { shape: "sphere", radius: 0.06, pos: [x,0.88,z], color: "glow" },
      ]),
      ...caisse([1.7,0.42,-1.7], [0.32,0.3,0.32], "dark"),
      ...caisse([-1.7,0.42,1.7], [0.32,0.3,0.32], "metal"),
      ...[0, 90, 180, 270].flatMap((a) => boulons([Math.round((1.6 * Math.sin((a * Math.PI) / 180) - 0.36 * Math.cos((a * Math.PI) / 180)) * 1000) / 1000,1.44,Math.round((1.6 * Math.cos((a * Math.PI) / 180) + 0.36 * Math.sin((a * Math.PI) / 180)) * 1000) / 1000], [Math.round((1.6 * Math.sin((a * Math.PI) / 180) + 0.36 * Math.cos((a * Math.PI) / 180)) * 1000) / 1000,1.44,Math.round((1.6 * Math.cos((a * Math.PI) / 180) - 0.36 * Math.sin((a * Math.PI) / 180)) * 1000) / 1000], 3, "y", 0.024)),
    ],
  },
  // missile_silo : ogive tournée (bande rouge, ailerons) dressée dans un puits à collerette de béton cerclée de
  // lumière, quatre portes blindées ouvertes sur charnières et vérins (dessus d'équipe), blocs d'angle à évents ;
  // pièces fines : vérins, bras ombilicaux, boulons, feux de balisage
  missile_silo: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "concrete", profile: [[0,0.25],[1.4,0.25],[1.4,0.55],[1.3,0.65],[0.8,0.66],[0.75,0.62],[0,0.62]] },
      { shape: "torus", radius: 1.41, tube: 0.03, sides: 16, pos: [0,0.42,0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.76, height: 0.02, pos: [0,0.63,0], color: "black" },
      { shape: "torus", radius: 0.78, tube: 0.025, sides: 16, pos: [0,0.655,0], color: "hazard" },
      // missile : corps tourné, bandes, ailerons, bras ombilicaux ; dressé au tir, abaissé dans le puits sinon
      { use: "axe", pos: [0,0.6,0], pivot: SILO_MISSILE },
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "light", parent: SILO_MISSILE, profile: [[0,0.6],[0.26,0.6],[0.3,0.66],[0.32,0.72],[0.32,1.5],[0.3,1.66],[0.24,1.88],[0.15,2.08],[0.06,2.24],[0,2.3]] },
      { shape: "cylinder", sides: 16, radius: 0.325, height: 0.1, pos: [0,1.2,0], color: "red", parent: SILO_MISSILE },
      { shape: "cylinder", sides: 16, radius: 0.325, height: 0.08, pos: [0,1.45,0], color: "faction", parent: SILO_MISSILE },
      { shape: "cylinder", sides: 16, radius: 0.305, height: 0.04, pos: [0,1.68,0], color: "dark", parent: SILO_MISSILE },
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "extrude", profile: [[-0.3,0],[-0.44,0],[-0.44,0.12],[-0.3,0.34]], depth: 0.03, pos: [0,0.68,0], rot: [0,90 + a,0], color: "dark", parent: SILO_MISSILE })),
      ...[0, 180].map((a): Part => ({ shape: "box", size: [0.04,0.04,0.42], pos: [0.52 * Math.sin((a * Math.PI) / 180),0.95,0.52 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "steel", fine: true, parent: SILO_MISSILE })),
      // deux trappes à charnière (avant, arrière) : ouvertes au tir, couchées sur le puits sinon ; axes des charnières
      ...trappesSilo(),
      ...[0.8, -0.8].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.06, height: 1.5, pos: [0,0.7,z], rot: [0,0,90], color: "steel" })),
      ...[0.3, -0.3].map((x): Part => ({ shape: "tube", radius: 0.025, path: [[x,0.66,1.28],[x,1.2,1.2]], color: "steel", fine: true })),
      ...[0.3, -0.3].map((x): Part => ({ shape: "tube", radius: 0.025, path: [[x,0.66,-1.28],[x,1.2,-1.2]], color: "steel", fine: true })),
      ...[0.3, -0.3].map((z): Part => ({ shape: "tube", radius: 0.025, path: [[1.28,0.66,z],[1.2,1.2,z]], color: "steel", mirror: true, fine: true })),
      // blocs d'angle à évents et filets
      { shape: "bevel", size: [0.5,0.55,0.5], pos: [0.98,0.7,0.98], rot: [0,45,0], color: "metal", mirror: true },
      { shape: "bevel", size: [0.5,0.55,0.5], pos: [0.98,0.7,-0.98], rot: [0,45,0], color: "metal", mirror: true },
      { shape: "box", size: [0.25,0.04,0.03], pos: [1.15,0.8,1.15], rot: [0,45,0], color: "glow", mirror: true },
      ...[0.98, -0.98].map((z): Part => ({ shape: "box", size: [0.34,0.03,0.34], pos: [0.98,0.985,z], rot: [0,45,0], color: "faction", mirror: true })),
      ...[0.98, -0.98].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.08, height: 0.1, pos: [0.98,1.02,z], color: "dark", mirror: true, fine: true })),
      ...[[1.35,1.35],[1.35,-1.35]].map(([x, z]): Part => ({ shape: "sphere", radius: 0.04, pos: [x,0.3,z], color: "amber", mirror: true, fine: true })),
    ],
  },
  // antimissile : base sombre à plaques claires et capteurs latéraux, affût tournant d'acier portant quatre tubes
  // de lancement tournés cerclés de colliers (coiffes d'équipe à filet lumineux) ; pièces fines : boulons,
  // conduites, coiffes de tir
  antimissile: {
    parts: [
      ...socle(2),
      ...filets(2, 2, false),
      { shape: "bevel", size: [1.6,0.3,1.4], pos: [0,0.4,0], bevel: 0.06, color: "dark" },
      { shape: "bevel", size: [1.3,0.05,1.1], pos: [0,0.565,0], bevel: 0.02, color: "light" },
      { shape: "lathe", sides: 10, pos: [0.75,0.55,0.15], rot: [90,0,0], color: "light", mirror: true, profile: [[0,0],[0.13,0],[0.13,0.3],[0.11,0.36],[0,0.38]] },
      { shape: "cylinder", sides: 10, radius: 0.09, height: 0.03, pos: [0.75,0.55,0.52], rot: [90,0,0], color: "amber", mirror: true },
      { shape: "box", size: [0.03,0.04,0.5], pos: [0.81,0.36,-0.2], color: "glow", mirror: true },
      ...[[0.62,0.55],[0.62,-0.55]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.03, pos: [x,0.6,z], color: "steel", mirror: true, fine: true })),
      // affût tournant
      { shape: "cylinder", sides: 16, radius: 0.55, height: 0.2, pos: [0,0.65,0], color: "steel", pivot: "tourelle" },
      { shape: "bevel", size: [1.0,0.25,0.9], pos: [0,0.85,0], bevel: 0.05, color: "dark", parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.6], pos: [0.5,0.85,0], color: "glow", mirror: true, parent: "tourelle" },
      // tubes de lancement, colliers, coiffes d'équipe
      ...[0.2, -0.2].map((z): Part => ({ shape: "lathe", sides: 12, pos: [0.21,0,z], color: "light", mirror: true, parent: "tourelle", profile: [[0,0.95],[0.17,0.95],[0.17,2.2],[0.15,2.23],[0,2.23]] })),
      ...[1.25, 1.85].map((y): Part => ({ shape: "bevel", size: [0.86,0.09,0.86], pos: [0,y,0], bevel: 0.025, color: "dark", parent: "tourelle" })),
      ...[0.2, -0.2].map((z): Part => ({ shape: "cylinder", sides: 12, radius: 0.175, height: 0.1, bevel: 0.025, pos: [0.21,2.28,z], color: "faction", mirror: true, parent: "tourelle" })),
      ...[0.2, -0.2].map((z): Part => ({ shape: "cylinder", sides: 8, radius: 0.08, height: 0.02, pos: [0.21,2.33,z], color: "dark", mirror: true, parent: "tourelle", fine: true })),
      { shape: "box", size: [0.05,0.5,0.03], pos: [0.21,1.55,0.385], color: "glow", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.21,2.1,0.385], color: "amber", mirror: true, parent: "tourelle" },
      { shape: "box", size: [0.05,1.1,0.05], pos: [0.42,1.55,0.42], color: "dark", mirror: true, parent: "tourelle" },
      { shape: "tube", radius: 0.025, path: [[0.0,0.98,-0.42],[0.0,1.6,-0.42],[0.0,2.0,-0.4]], color: "copper", parent: "tourelle", fine: true },
    ],
  },
  // tac_launcher : dalle de béton à blocs d'angle sombres et anneau lumineux, affût tournant d'acier (plateau d'équipe)
  // portant un caisson clair incliné de quatre tubes de lancement aux ogives claires à pointe rouge, bandeau d'équipe,
  // vérins de pointage, radar de conduite de tir ; pièces fines : feux, pointes des ogives, câble
  tac_launcher: {
    parts: [
      ...socle(2),
      ...filets(2),
      { shape: "bevel", size: [1.7,0.2,1.7], pos: [0,0.35,0], bevel: 0.08, color: "concrete" },
      { shape: "bevel", size: [0.36,0.32,0.36], pos: [0.72,0.4,0.72], bevel: 0.05, color: "dark", mirror: true },
      { shape: "bevel", size: [0.36,0.32,0.36], pos: [0.72,0.4,-0.72], bevel: 0.05, color: "dark", mirror: true },
      { shape: "box", size: [0.2,0.04,0.03], pos: [0.72,0.5,0.9], color: "amber", mirror: true },
      { shape: "torus", radius: 0.64, tube: 0.025, sides: 16, pos: [0,0.46,0], color: "glow" },
      // affût tournant
      { shape: "cylinder", sides: 16, radius: 0.6, height: 0.16, bevel: 0.03, pos: [0,0.53,0], color: "steel", pivot: "tourelle" },
      { shape: "bevel", size: [1.0,0.2,1.0], pos: [0,0.7,-0.05], bevel: 0.05, color: "dark", parent: "tourelle" },
      { shape: "bevel", size: [0.9,0.05,0.9], pos: [0,0.82,-0.05], bevel: 0.02, color: "faction", parent: "tourelle" },
      // berceau : deux flasques et l'axe de pointage
      { shape: "bevel", size: [0.08,0.5,0.6], pos: [0.5,1.0,-0.1], bevel: 0.02, color: "steel", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.07, height: 1.1, pos: [0,1.1,-0.15], rot: [0,0,90], color: "dark", parent: "tourelle" },
      // caisson incliné (35°) et ses tubes
      { shape: "bevel", size: [0.86,0.6,1.5], pos: [0,1.2,0.05], rot: [-35,0,0], bevel: 0.05, color: "light", parent: "tourelle" },
      { shape: "bevel", size: [0.88,0.62,0.16], pos: [0.0,1.315,0.214], rot: [-35,0,0], bevel: 0.02, color: "faction", parent: "tourelle" },
      { shape: "bevel", size: [0.88,0.62,0.08], pos: [0.0,0.942,-0.319], rot: [-35,0,0], bevel: 0.02, color: "dark", parent: "tourelle" },
      { shape: "box", size: [0.03,0.04,0.9], pos: [0.44,1.2,0.05], rot: [-35,0,0], color: "glow", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.08, pos: [0.2,1.762,0.609], rot: [55,0,0], color: "dark", parent: "tourelle" },
      { shape: "sphere", radius: 0.1, pos: [0.2,1.774,0.625], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.105, height: 0.02, pos: [0.2,1.791,0.65], rot: [55,0,0], color: "red", parent: "tourelle", fine: true },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.08, pos: [-0.2,1.762,0.609], rot: [55,0,0], color: "dark", parent: "tourelle" },
      { shape: "sphere", radius: 0.1, pos: [-0.2,1.774,0.625], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.105, height: 0.02, pos: [-0.2,1.791,0.65], rot: [55,0,0], color: "red", parent: "tourelle", fine: true },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.08, pos: [0.2,1.533,0.769], rot: [55,0,0], color: "dark", parent: "tourelle" },
      { shape: "sphere", radius: 0.1, pos: [0.2,1.544,0.786], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.105, height: 0.02, pos: [0.2,1.561,0.81], rot: [55,0,0], color: "red", parent: "tourelle", fine: true },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.08, pos: [-0.2,1.533,0.769], rot: [55,0,0], color: "dark", parent: "tourelle" },
      { shape: "sphere", radius: 0.1, pos: [-0.2,1.544,0.786], color: "light", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.105, height: 0.02, pos: [-0.2,1.561,0.81], rot: [55,0,0], color: "red", parent: "tourelle", fine: true },
      // vérins de pointage
      { shape: "tube", radius: 0.045, path: [[0.3,0.84,0.3],[0.3,1.212,0.591]], color: "steel", mirror: true, parent: "tourelle" },
      // radar de conduite de tir à l'arrière
      { shape: "cylinder", sides: 8, radius: 0.04, height: 0.55, pos: [-0.38,1.05,-0.5], color: "steel", parent: "tourelle" },
      { shape: "cylinder", sides: 12, radius: 0.16, height: 0.03, pos: [-0.38,1.36,-0.47], rot: [70,0,0], color: "light", parent: "tourelle" },
      { shape: "sphere", radius: 0.035, pos: [-0.38,1.37,-0.4], color: "amber", parent: "tourelle", fine: true },
      { shape: "tube", radius: 0.02, path: [[0.38,0.84,-0.5],[0.38,0.84,-0.3],[0.38,0.913,-0.36]], color: "copper", parent: "tourelle", fine: true },
    ],
  },
  // tac_defense : petit socle à dalle ronde de béton et anneau lumineux, tête tournante claire (dessus d'équipe)
  // portant deux canons courts et un capteur à parabole ; pièces fines : bouches, voyant
  tac_defense: {
    parts: [
      ...socle(1),
      { shape: "cylinder", sides: 12, radius: 0.4, height: 0.14, bevel: 0.03, pos: [0,0.32,0], color: "concrete" },
      { shape: "torus", radius: 0.38, tube: 0.018, sides: 12, pos: [0,0.36,0], color: "glow" },
      { shape: "cylinder", sides: 12, radius: 0.18, height: 0.24, pos: [0,0.5,0], color: "steel" },
      // tête tournante
      { shape: "cylinder", sides: 12, radius: 0.24, height: 0.08, pos: [0,0.64,0], color: "dark", pivot: "tourelle" },
      { shape: "bevel", size: [0.42,0.24,0.4], pos: [0,0.8,0], bevel: 0.05, color: "light", parent: "tourelle" },
      { shape: "bevel", size: [0.36,0.04,0.32], pos: [0,0.93,-0.01], bevel: 0.015, color: "faction", parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.04, height: 0.36, pos: [0.09,0.82,0.36], rot: [90,0,0], color: "steel", mirror: true, parent: "tourelle" },
      { shape: "cylinder", sides: 10, radius: 0.05, height: 0.05, pos: [0.09,0.82,0.54], rot: [90,0,0], color: "dark", mirror: true, parent: "tourelle", fine: true },
      { shape: "box", size: [0.03,0.03,0.2], pos: [0.215,0.82,0.02], color: "glow", mirror: true, parent: "tourelle" },
      // capteur à parabole
      { shape: "cylinder", sides: 6, radius: 0.025, height: 0.16, pos: [0,1.0,-0.14], color: "steel", parent: "tourelle" },
      { shape: "cylinder", sides: 12, radius: 0.13, height: 0.025, pos: [0,1.1,-0.12], rot: [60,0,0], color: "light", parent: "tourelle" },
      { shape: "sphere", radius: 0.025, pos: [0,1.12,-0.07], color: "amber", parent: "tourelle", fine: true },
    ],
  },
  // beacon : socle étagé de béton à anneau lumineux, quatre contreforts clairs profilés, colonne tournée à bandeau
  // d'équipe, disque lumineux à anneaux, feu tournant (feu) à faisceau et volets ; pièces fines : boulons, câbles
  beacon: {
    parts: [
      ...socle(2),
      { shape: "cylinder", sides: 16, radius: 0.9, height: 0.2, bevel: 0.04, pos: [0,0.35,0], color: "concrete" },
      { shape: "torus", radius: 0.78, tube: 0.025, sides: 16, pos: [0,0.46,0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.75, height: 0.2, bevel: 0.03, pos: [0,0.55,0], color: "light" },
      { shape: "cylinder", sides: 16, radius: 0.55, height: 0.2, pos: [0,0.75,0], color: "steel" },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.35,0.35,0.85], color: "amber", mirror: true },
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "cylinder", sides: 6, radius: 0.03, height: 0.03, pos: [0.65 * Math.sin((a * Math.PI) / 180),0.66,0.65 * Math.cos((a * Math.PI) / 180)], color: "dark", fine: true })),
      // contreforts profilés
      ...[0, 90, 180, 270].map((a): Part => ({ shape: "extrude", profile: [[-0.72,0.65],[-0.42,0.65],[-0.22,1.45],[-0.3,1.5],[-0.72,0.8]], depth: 0.12, bevel: 0.02, rot: [0,90 + a,0], color: "light" })),
      // colonne tournée
      { shape: "lathe", sides: 12, pos: [0,0,0], color: "light", profile: [[0,0.75],[0.27,0.75],[0.27,0.86],[0.23,0.92],[0.2,2.1],[0.24,2.14],[0,2.16]] },
      { shape: "cylinder", sides: 12, radius: 0.25, height: 0.22, pos: [0,1.9,0], color: "faction" },
      { shape: "cylinder", sides: 12, radius: 0.24, height: 0.08, pos: [0,1.3,0], color: "dark" },
      { shape: "box", size: [0.04,0.5,0.03], pos: [0,1.55,0.225], color: "glow" },
      { shape: "box", size: [0.06,0.05,0.03], pos: [0.12,1.6,0.2], color: "amber", mirror: true },
      { shape: "tube", radius: 0.02, path: [[0.22,0.85,0.0],[0.22,1.25,0.0]], color: "copper", mirror: true, fine: true },
      // disque lumineux à anneaux
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "light", profile: [[0,2.15],[0.32,2.15],[0.62,2.27],[0.68,2.3],[0.62,2.32],[0,2.32]] },
      { shape: "torus", radius: 0.62, tube: 0.025, sides: 16, pos: [0,2.32,0], color: "glow" },
      { shape: "cylinder", sides: 16, radius: 0.48, height: 0.02, pos: [0,2.33,0], color: "dark" },
      { shape: "torus", radius: 0.33, tube: 0.025, sides: 16, pos: [0,2.34,0], color: "glow" },
      // feu (tourne) : globe, faisceau, volets
      { shape: "sphere", radius: 0.16, detail: 1, pos: [0,2.45,0], color: "glow", pivot: "feu" },
      { shape: "cylinder", sides: 8, radius: 0.04, radiusTop: 0.01, height: 0.7, pos: [0,2.85,0], color: "glow", parent: "feu" },
      { shape: "box", size: [0.03,0.24,0.16], pos: [0.19,2.45,0], color: "steel", mirror: true, parent: "feu" },
      { shape: "torus", radius: 0.19, tube: 0.015, sides: 12, pos: [0,2.45,0], color: "steel", parent: "feu", fine: true },
    ],
  },
  // orbital : canon géant tourné incliné à anneaux lumineux et manchons (canon), tourelle d'équipe à pans et joues
  // claires, couronne de béton, coins blindés (toits d'équipe, radômes), bancs de condensateurs ; pièces fines :
  // ailettes du fût, câbles, antennes, boulons
  orbital: {
    parts: [
      ...socle(5),
      ...filets(5),
      { shape: "lathe", sides: 16, pos: [0,0,0], color: "concrete", profile: [[0,0.25],[2.0,0.25],[2.0,0.5],[1.9,0.6],[0,0.6]] },
      { shape: "torus", radius: 1.62, tube: 0.04, sides: 16, pos: [0,0.6,0], color: "steel" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "cylinder", sides: 6, radius: 0.04, height: 0.04, pos: [1.82 * Math.sin((a * Math.PI) / 180),0.61,1.82 * Math.cos((a * Math.PI) / 180)], color: "dark", fine: true })),
      { shape: "bevel", size: [0.9,0.8,0.9], pos: [1.9,0.65,1.9], color: "light", mirror: true },
      { shape: "bevel", size: [0.9,0.8,0.9], pos: [1.9,0.65,-1.9], color: "light", mirror: true },
      { shape: "box", size: [0.7,0.1,0.7], pos: [1.9,1.1,1.9], color: "faction", mirror: true },
      { shape: "lathe", sides: 12, pos: [1.9,1.05,-1.9], color: "light", mirror: true, profile: [[0,0],[0.32,0],[0.3,0.1],[0.22,0.2],[0.1,0.26],[0,0.27]] },
      { shape: "box", size: [0.5,0.05,0.03], pos: [1.9,0.75,2.36], color: "glow", mirror: true },
      { shape: "box", size: [0.1,0.06,0.03], pos: [1.9,0.5,2.36], color: "amber", mirror: true },
      // bancs de condensateurs latéraux, bloc arrière, antennes
      { shape: "box", size: [0.6,0.5,1.1], pos: [1.95,0.6,0], color: "dark", mirror: true },
      { shape: "box", size: [0.03,0.05,0.8], pos: [2.26,0.65,0], color: "glow", mirror: true },
      ...[-0.3, 0, 0.3].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.1, height: 0.2, pos: [1.95,0.93,z], color: "copper", mirror: true })),
      ...[-0.3, 0, 0.3].map((z): Part => ({ shape: "cylinder", sides: 8, radius: 0.06, height: 0.03, pos: [1.95,1.04,z], color: "light", mirror: true, fine: true })),
      { shape: "box", size: [1.1,0.4,0.5], pos: [0,0.55,-2.05], color: "light" },
      { shape: "box", size: [0.9,0.03,0.3], pos: [0,0.765,-2.05], color: "faction" },
      { shape: "tube", radius: 0.015, sides: 4, path: [[0.9,0.25,-2.1],[0.9,1.15,-2.1]], color: "dark", fine: true },
      { shape: "tube", radius: 0.012, sides: 4, path: [[1.15,0.25,-2.15],[1.15,0.85,-2.15]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.04, pos: [0.9,1.17,-2.1], color: "amber" },
      // tourelle (pivot canon) : couronne, caisse d'équipe à pans, joues claires
      { shape: "cylinder", sides: 16, radius: 1.3, height: 0.3, pos: [0,0.75,0], color: "steel", pivot: "canon" },
      { shape: "torus", radius: 1.3, tube: 0.03, sides: 16, pos: [0,0.82,0], color: "glow", parent: "canon" },
      { shape: "extrude", profile: [[-0.7,-0.75],[0.7,-0.75],[0.75,0.3],[0.5,0.75],[-0.5,0.75],[-0.75,0.3]], depth: 1.1, bevel: 0.06, pos: [0,1.45,-0.35], rot: [90,0,0], color: "faction", parent: "canon" },
      { shape: "bevel", size: [0.3,0.9,1.3], pos: [0.78,1.4,-0.35], color: "light", mirror: true, parent: "canon" },
      { shape: "box", size: [0.1,0.06,0.03], pos: [0.4,1.7,0.41], color: "amber", mirror: true, parent: "canon" },
      { shape: "bevel", size: [0.8,0.3,0.4], pos: [0,2.05,-0.85], bevel: 0.04, color: "dark", parent: "canon" },
      ...[-0.25, 0, 0.25].map((x): Part => ({ shape: "box", size: [0.12,0.03,0.34], pos: [x,2.21,-0.85], color: "black", parent: "canon", fine: true })),
      // fût incliné de 20° vers l'avant : profil tourné, anneaux lumineux, manchon, bouche
      { shape: "lathe", sides: 12, pos: [0,1.803,-0.201], rot: [20,0,0], color: "light", parent: "canon", profile: [[0,0],[0.52,0],[0.52,0.3],[0.48,0.4],[0.44,0.45],[0.44,1.1],[0.47,1.12],[0.47,1.25],[0.41,1.28],[0.4,2.4],[0.43,2.42],[0.43,2.55],[0.37,2.58],[0.36,3.05],[0.42,3.1],[0.42,3.4],[0.3,3.45],[0,3.45]] },
      ...[0.95, 2.0].map((h): Part => ({ shape: "torus", radius: h < 1 ? 0.45 : 0.41, tube: 0.04, sides: 16, pos: [0,1.803 + h * 0.9397,-0.201 + h * 0.342], rot: [20,0,0], color: "glow", parent: "canon" })),
      { shape: "cylinder", sides: 16, radius: 0.45, height: 0.3, pos: [0,1.803 + 1.55 * 0.9397,-0.201 + 1.55 * 0.342], rot: [20,0,0], color: "dark", parent: "canon" },
      { shape: "cylinder", sides: 16, radius: 0.43, height: 0.3, pos: [0,1.803 + 3.22 * 0.9397,-0.201 + 3.22 * 0.342], rot: [20,0,0], color: "dark", parent: "canon" },
      { shape: "cylinder", sides: 16, radius: 0.25, height: 0.04, pos: [0,1.803 + 3.46 * 0.9397,-0.201 + 3.46 * 0.342], rot: [20,0,0], color: "glow", parent: "canon" },
      ...[2.75, 2.85, 2.95].map((h): Part => ({ shape: "torus", radius: 0.38, tube: 0.02, sides: 16, pos: [0,1.803 + h * 0.9397,-0.201 + h * 0.342], rot: [20,0,0], color: "steel", parent: "canon", fine: true })),
      { shape: "box", size: [0.05,2.2,0.04], pos: [0,3.261,0.765], rot: [20,0,0], color: "glow", parent: "canon" },
      { shape: "bevel", size: [0.14,1.8,0.5], pos: [0.42,2.928,0.21], rot: [20,0,0], color: "dark", mirror: true, parent: "canon" },
      { shape: "tube", radius: 0.04, path: [[0.55,1.9,-0.7],[0.55,2.3,-0.45],[0.5,2.6,-0.1]], bend: 0.12, color: "rubber", mirror: true, parent: "canon", fine: true },
      // vérins de pointage du fût, boulons de la couronne, projecteurs des joues
      ...verin([0.56,1.0,0.32], [0.5,2.95,0.22], 0.06, { mirror: true, parent: "canon" }),
      ...Array.from({ length: 16 }, (_, i): Part => ({ shape: "box", size: [0.06,0.036,0.06], pos: [Math.round(1.2 * Math.sin((i * Math.PI) / 8) * 1000) / 1000,0.918,Math.round(1.2 * Math.cos((i * Math.PI) / 8) * 1000) / 1000], rot: [0,i * 22.5,0], color: "steel", parent: "canon", fine: true })),
      ...phare([0.78,1.62,0.31], 0.07, 1, "glow", { mirror: true, parent: "canon" }),
      ...[1.15, 1.25, 1.35].map((h): Part => ({ shape: "torus", radius: 0.475, tube: 0.018, sides: 16, pos: [0,Math.round((1.803 + h * 0.9397) * 1000) / 1000,Math.round((-0.201 + h * 0.342) * 1000) / 1000], rot: [20,0,0], color: "dark", parent: "canon", fine: true })),
      // conduites des condensateurs vers la tourelle, échappements et caisses des coins, parabole arrière
      cable([[1.95,1.0,0.32],[1.7,0.86,0.32],[1.5,0.66,0.3]], 0.035, "copper", { mirror: true }),
      cable([[1.95,1.0,-0.32],[1.7,0.86,-0.32],[1.5,0.66,-0.3]], 0.035, "copper", { mirror: true }),
      ...echappement([1.9,0.8,-2.36], 0.05, 0.12, -1, { mirror: true }),
      ...boulons([1.55,1.17,2.25], [2.25,1.17,2.25], 4, "y", 0.025, { mirror: true }),
      ...caisse([2.1,0.42,1.08], [0.3,0.32,0.3], "dark", { mirror: true }),
      ...caisse([2.12,0.4,-1.1], [0.26,0.28,0.4], "metal", { mirror: true }),
      { shape: "lathe", sides: 12, pos: [-0.3,0.88,-2.05], rot: [-35,0,0], color: "light", profile: [[0,0],[0.06,0],[0.2,0.06],[0.26,0.12],[0.24,0.13],[0.18,0.08],[0,0.04]] },
      { shape: "box", size: [0.05,0.12,0.05], pos: [-0.3,0.8,-2.05], color: "steel" },
      { shape: "sphere", radius: 0.025, pos: [-0.3,1.05,-1.95], color: "glow", fine: true },
    ],
  },
  // warehouse : entrepôt d'équipe (3 x 3) — hall aux parois droites près du bord (trappes), toit à deux pans
  // d'équipe et lanterneau vitré, rideau à lames sur quai de béton, deux silos clairs à toit conique, échelles,
  // caisses cerclées de danger
  warehouse: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "bevel", size: [2.86, 0.08, 1.85], pos: [0, 0.29, -0.55], bevel: 0.025, color: "concrete" },
      { shape: "bevel", size: [2.8, 1.1, 1.74], pos: [0, 0.8, -0.58], color: "dark" },
      ...lotARang(7, { shape: "box", size: [0.035, 0.9, 0.03], color: "metal" }, [-1.2, 0.75, -1.46], [1.2, 0.75, -1.46]),
      ...lotARang(5, { shape: "box", size: [0.03, 0.9, 0.035], color: "metal", mirror: true }, [1.41, 0.75, -1.3], [1.41, 0.75, 0.1]),
      { shape: "bevel", size: [0.4, 1.0, 0.4], pos: [1.12, 0.75, 0.1], color: "light", mirror: true },
      // toit à deux pans, lanterneau vitré au faîte, filet cyan
      { shape: "extrude", profile: [[-0.92, 0], [0.92, 0], [0.92, 0.08], [0, 0.46], [-0.92, 0.08]], depth: 2.9, pos: [0, 1.35, -0.58], rot: [0, 90, 0], color: "faction" },
      { shape: "box", size: [2.5, 0.08, 0.24], pos: [0, 1.79, -0.58], color: "glass" },
      { shape: "box", size: [2.4, 0.03, 0.03], pos: [0, 1.84, -0.58], color: "glow" },
      ...lotARang(6, { shape: "box", size: [0.03, 0.04, 1.0], color: "metal" }, [-1.25, 1.6, -0.58], [1.25, 1.6, -0.58]),
      { shape: "box", size: [2.2, 0.04, 0.03], pos: [0, 1.28, 0.31], color: "glow" },
      // rideau à lames sur quai de béton, bandeau de danger
      { shape: "bevel", size: [1.3, 0.12, 0.4], pos: [0, 0.31, 0.5], bevel: 0.03, color: "concrete" },
      { shape: "bevel", size: [1.1, 0.8, 0.1], pos: [0, 0.76, 0.3], bevel: 0.03, color: "black" },
      ...lotARang(4, { shape: "box", size: [1.0, 0.035, 0.035], color: "dark" }, [0, 0.5, 0.35], [0, 0.98, 0.35]),
      { shape: "box", size: [1.1, 0.1, 0.1], pos: [0, 1.2, 0.3], color: "hazard" },
      { shape: "box", size: [1.0, 0.025, 0.04], pos: [0, 0.375, 0.67], color: "hazard", fine: true },
      // silos : fût clair cerclé, anneau cyan, toit conique d'équipe, échelle, voyant
      ...[0.9, -0.9].flatMap((x): Part[] => [
        { shape: "lathe", sides: 16, pos: [x, 0.25, 0.85], color: "light", profile: [[0, 0], [0.4, 0], [0.4, 0.12], [0.38, 0.14], [0.38, 1.47], [0, 1.47]] },
        { shape: "torus", radius: 0.385, tube: 0.04, sides: 16, pos: [x, 1.3, 0.85], color: "glow" },
        { shape: "torus", radius: 0.385, tube: 0.018, sides: 16, pos: [x, 0.75, 0.85], color: "metal", fine: true },
        { shape: "torus", radius: 0.385, tube: 0.018, sides: 16, pos: [x, 1.05, 0.85], color: "metal", fine: true },
        { shape: "lathe", sides: 16, pos: [x, 1.72, 0.85], color: "faction", profile: [[0, 0], [0.42, 0], [0.42, 0.04], [0.12, 0.33], [0.06, 0.37], [0, 0.37]] },
        { shape: "cylinder", sides: 10, radius: 0.05, height: 0.06, pos: [x, 2.1, 0.85], color: "steel", fine: true },
        { use: "echelle", pos: [lotAr(x * 1.47), 0.25, 0.85], rot: [0, x > 0 ? 90 : -90, 0], scale: [1, 1.45, 1] },
        { shape: "box", size: [0.08, 0.06, 0.03], pos: [x, 0.85, 1.24], color: "amber" },
      ]),
      { shape: "tube", radius: 0.045, path: [[0.9, 1.55, 0.5], [0.9, 1.55, 0.35], [0.62, 1.47, 0.2]], bend: 0.1, color: "copper", mirror: true },
      // caisses cerclées de danger
      { shape: "bevel", size: [0.45, 0.3, 0.45], pos: [0, 0.4, 1.0], color: "metal" },
      { shape: "box", size: [0.3, 0.06, 0.3], pos: [0, 0.58, 1.0], color: "hazard" },
      { shape: "box", size: [0.47, 0.04, 0.06], pos: [0, 0.4, 1.0], color: "hazard", fine: true },
      { shape: "bevel", size: [0.26, 0.2, 0.26], pos: [0.3, 0.35, 1.28], rot: [0, 20, 0], color: "light", fine: true },
    ],
  },
  // rail (1 x 1) : ballast de béton, trois traverses sombres, deux rails d'acier profilés dans l'axe (+z) ;
  // pièces fines : selles de fixation, câbles électriques posés au sol au pied du ballast, de chaque côté (la voie
  // porte le réseau électrique, voir docs/spec/energie.md ; des deux côtés pour rester continus dans les virages)
  rail: {
    parts: [
      { shape: "cylinder", sides: 6, radius: RAIL_CABLE.r, height: 1.0, pos: [RAIL_CABLE.x, RAIL_CABLE.r + 0.002, 0], rot: [90, 0, 0], color: "dark", mirror: true, fine: true },
      { shape: "extrude", profile: [[-0.45,0],[0.45,0],[0.4,0.05],[-0.4,0.05]], depth: 0.98, color: "concrete" },
      ...[-0.33, 0, 0.33].map((z): Part => ({ shape: "box", size: [0.8,0.06,0.15], pos: [0,0.08,z], color: "dark" })),
      { shape: "extrude", profile: [[-0.035,0],[0.035,0],[0.013,0.05],[0.03,0.08],[-0.03,0.08],[-0.013,0.05]], depth: 1.0, pos: [0.22,0.11,0], color: "steel", mirror: true },
      ...[-0.33, 0, 0.33].map((z): Part => ({ shape: "box", size: [0.12,0.02,0.1], pos: [0.22,0.12,z], color: "metal", mirror: true, fine: true })),
    ],
  },
  // rail_virage : rail en virage, quart de cercle de rayon 1/2 case autour du coin (-x, -z) ; relie le milieu
  // du bord arrière (-z) au milieu du bord gauche (-x). Mêmes ballast, traverses (rayonnantes), profils de
  // rail (écartement 0,44 : rayons 0,28 et 0,72) et selles que le rail droit, pour une voie continue.
  rail_virage: {
    parts: [
      // câbles au sol : quart de cercle intérieur (rayon 0,5 − x) et extérieur (0,5 + x), raccordés aux droits
      ...[0.5 - RAIL_CABLE.x, 0.5 + RAIL_CABLE.x].map((rr): Part => ({ shape: "lathe", profile: [[rr - RAIL_CABLE.r, 0.002], [rr + RAIL_CABLE.r, 0.002], [rr + RAIL_CABLE.r * 0.7, RAIL_CABLE.r * 2], [rr - RAIL_CABLE.r * 0.7, RAIL_CABLE.r * 2], [rr - RAIL_CABLE.r, 0.002]].map(([x, y]): [number, number] => [lotAr(x), lotAr(y)]), sides: 8, arc: 90, smooth: false, pos: [-0.5, 0, -0.5], color: "dark", fine: true })),
      { shape: "lathe", profile: [[0.05,0],[0.95,0],[0.9,0.05],[0.1,0.05],[0.05,0]], sides: 12, arc: 90, smooth: false, pos: [-0.5,0,-0.5], color: "concrete" },
      ...[15, 45, 75].map((a): Part => ({ shape: "box", size: [0.8,0.06,0.15], pos: [lotAr(-0.5 + 0.5 * Math.sin(a * RAIL_DEG)), 0.08, lotAr(-0.5 + 0.5 * Math.cos(a * RAIL_DEG))], rot: [0, a - 90, 0], color: "dark" })),
      ...[0.28, 0.72].map((rr): Part => ({ shape: "lathe", profile: [[rr - 0.035,0],[rr + 0.035,0],[rr + 0.013,0.05],[rr + 0.03,0.08],[rr - 0.03,0.08],[rr - 0.013,0.05],[rr - 0.035,0]].map(([x, y]): [number, number] => [lotAr(x), y]), sides: 12, arc: 90, smooth: false, pos: [-0.5,0.11,-0.5], color: "steel" })),
      ...[15, 45, 75].flatMap((a) => [0.28, 0.72].map((rr): Part => ({ shape: "box", size: [0.12,0.02,0.1], pos: [lotAr(-0.5 + rr * Math.sin(a * RAIL_DEG)), 0.12, lotAr(-0.5 + rr * Math.cos(a * RAIL_DEG))], rot: [0, a - 90, 0], color: "metal", fine: true }))),
    ],
  },
  // station : gare (3 x 3) — quai de béton à bordure de danger, auvent d'équipe profilé sur poteaux d'acier
  // (verrière, lampes), bâtiment à baies vitrées, conteneurs nervurés sur le toit ; pièces fines : lampes, bancs,
  // nervures, mât à feu
  station: {
    parts: [
      ...socle(3),
      { shape: "bevel", size: [2.8,0.35,1.2], pos: [0,0.35,0.7], bevel: 0.05, color: "concrete" },
      { shape: "box", size: [2.8,0.04,0.2], pos: [0,0.54,1.2], color: "light" },
      { shape: "box", size: [2.8,0.06,0.15], pos: [0,0.55,1.28], color: "hazard" },
      { shape: "box", size: [2.4,0.04,0.03], pos: [0,0.38,1.31], color: "glow" },
      ...[-0.9, 0.9].map((x): Part => ({ shape: "box", size: [0.5,0.1,0.14], pos: [x,0.58,0.75], color: "metal", fine: true })),
      // auvent : poteaux d'acier, toit d'équipe profilé, verrière, lampes
      ...[0.3, 1.15].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.06, height: 1.3, pos: [1.25,1.18,z], color: "steel", mirror: true })),
      ...[0.3, 1.15].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.09, height: 0.06, bevel: 0.015, pos: [1.25,0.56,z], color: "dark", mirror: true, fine: true })),
      { shape: "extrude", profile: [[-0.62,0],[0.62,0],[0.62,0.06],[0.3,0.2],[-0.3,0.2],[-0.62,0.06]], depth: 2.9, bevel: 0.02, pos: [0,1.8,0.72], rot: [0,90,0], color: "faction" },
      { shape: "box", size: [2.6,0.03,0.4], pos: [0,2.01,0.72], color: "glass" },
      { shape: "box", size: [2.6,0.04,0.03], pos: [0,1.8,1.32], color: "glow" },
      ...[-0.8, 0, 0.8].map((x): Part => ({ shape: "box", size: [0.3,0.03,0.08], pos: [x,1.78,0.72], color: "glow", fine: true })),
      // bâtiment : murs sombres, piliers clairs, baies vitrées, porte, voyants
      { shape: "bevel", size: [2.2,1.0,1.0], pos: [0,0.75,-0.75], color: "dark" },
      { shape: "bevel", size: [0.36,0.9,0.36], pos: [0.95,0.75,-0.4], color: "light", mirror: true },
      { shape: "box", size: [1.4,0.28,0.02], pos: [0,1.0,-0.245], color: "glass" },
      ...[-0.35, 0, 0.35].map((x): Part => ({ shape: "box", size: [0.03,0.28,0.03], pos: [x,1.0,-0.24], color: "dark", fine: true })),
      { shape: "box", size: [0.3,0.15,0.04], pos: [0.45,0.7,-0.24], color: "glow" },
      { shape: "box", size: [0.08,0.06,0.03], pos: [-0.45,0.7,-0.24], color: "amber" },
      { shape: "box", size: [2.1,0.04,0.9], pos: [0,1.27,-0.75], color: "metal" },
      // extracteurs d'air sur le toit : virole, hélice qui tourne (la gare est toujours en marche)
      ...([[-0.6, "tourne|y,1.3#vent_g"], [0.4, "tourne|y,-1.1#vent_d"]] as const).flatMap(([x, piv]): Part[] => [
        { shape: "lathe", sides: 12, pos: [x,1.29,-0.4], color: "dark", profile: [[0.1,0],[0.13,0],[0.13,0.07],[0.11,0.08],[0.1,0.08]] },
        { shape: "cylinder", sides: 12, radius: 0.1, height: 0.01, pos: [x,1.31,-0.4], color: "black" },
        { use: "axe", pos: [x,1.34,-0.4], pivot: piv },
        ...[0, 60, 120].map((a): Part => ({ shape: "box", size: [0.19,0.012,0.04], pos: [x,1.34,-0.4], rot: [10,a,0], color: "steel", parent: piv })),
      ]),
      // conteneurs nervurés sur le toit
      { shape: "bevel", size: [0.7,0.5,0.55], pos: [-0.6,1.54,-0.8], bevel: 0.03, color: "hazard" },
      { shape: "bevel", size: [0.7,0.5,0.55], pos: [0.4,1.54,-0.8], bevel: 0.03, color: "faction" },
      ...[-0.85, -0.6, -0.35, 0.15, 0.4, 0.65].map((x): Part => ({ shape: "box", size: [0.03,0.44,0.57], pos: [x,1.54,-0.8], color: x < 0 ? "dark" : "light", fine: true })),
      ...[-0.6, 0.4].map((x): Part => ({ shape: "box", size: [0.6,0.02,0.45], pos: [x,1.8,-0.8], color: "dark", fine: true })),
      // mât à feu
      { shape: "tube", radius: 0.015, sides: 4, path: [[1.2,1.3,-1.1],[1.2,1.95,-1.1]], color: "dark", fine: true },
      { shape: "sphere", radius: 0.045, pos: [1.2,1.97,-1.1], color: "amber" },
    ],
  },
  // cargo_pad : héliport de fret (3 x 3) — aire tournée de béton à anneau cyan et marquage, balises d'angle, petite
  // tour à vigie vitrée et toit d'équipe, réservoir couché sur berceaux, caisses ; pièces fines : feux de bord,
  // tuyau, échelle, antenne
  cargo_pad: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "lathe", sides: 16, pos: [0,0,0.1], color: "concrete", profile: [[0,0.25],[1.25,0.25],[1.25,0.33],[1.2,0.36],[0,0.36]] },
      { shape: "torus", radius: 1.12, tube: 0.025, sides: 16, pos: [0,0.365,0.1], color: "glow" },
      { shape: "cylinder", sides: 12, radius: 1.02, height: 0.02, pos: [0,0.37,0.1], color: "dark", smooth: false },
      { shape: "box", size: [0.15,0.03,1.1], pos: [-0.35,0.39,0.1], color: "light" },
      { shape: "box", size: [0.15,0.03,1.1], pos: [0.35,0.39,0.1], color: "light" },
      { shape: "box", size: [0.7,0.03,0.15], pos: [0,0.39,0.1], color: "light" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "box", size: [0.06,0.03,0.06], pos: [1.18 * Math.sin((a * Math.PI) / 180),0.37,0.1 + 1.18 * Math.cos((a * Math.PI) / 180)], color: "amber", fine: true })),
      // balises d'angle
      ...[1.1, -0.9].map((z): Part => ({ shape: "cylinder", sides: 8, radius: 0.08, height: 0.12, pos: [1.1,0.31,z], color: "dark", mirror: true })),
      ...[1.1, -0.9].map((z): Part => ({ shape: "lathe", sides: 8, pos: [1.1,0.37,z], color: "glow", mirror: true, profile: [[0,0],[0.07,0],[0.06,0.08],[0,0.12]] })),
      // tour : fût clair, échelle, vigie vitrée, toit d'équipe, antenne
      { shape: "bevel", size: [0.5,1.3,0.5], pos: [1.1,0.85,-1.15], bevel: 0.05, color: "light" },
      { shape: "box", size: [0.04,1.1,0.03], pos: [0.84,0.85,-1.15], color: "glow" },
      { use: "echelle", pos: [1.1,0.25,-0.89], scale: [1,1.2,1] },
      { shape: "bevel", size: [0.66,0.08,0.66], pos: [1.1,1.48,-1.15], bevel: 0.02, color: "dark" },
      { shape: "box", size: [0.6,0.24,0.6], pos: [1.1,1.64,-1.15], color: "glass" },
      ...[[0.81,-0.86],[1.39,-0.86],[0.81,-1.44],[1.39,-1.44]].map(([x, z]): Part => ({ shape: "box", size: [0.04,0.24,0.04], pos: [x,1.64,z], color: "dark", fine: true })),
      { shape: "bevel", size: [0.68,0.1,0.68], pos: [1.1,1.81,-1.15], bevel: 0.03, color: "faction" },
      { shape: "tube", radius: 0.012, sides: 4, path: [[1.25,1.86,-1.25],[1.25,2.24,-1.25]], color: "dark", fine: true },
      { shape: "box", size: [0.06,0.06,0.06], pos: [1.25,2.27,-1.25], color: "amber" },
      // réservoir de carburant sur berceaux, tuyau vers l'aire
      { shape: "lathe", sides: 12, pos: [-1.35,0.47,-1.15], rot: [0,0,-90], color: "light", profile: [[0,0],[0.14,0],[0.2,0.08],[0.2,0.62],[0.14,0.7],[0,0.7]] },
      { shape: "cylinder", sides: 12, radius: 0.21, height: 0.06, pos: [-1.0,0.47,-1.15], rot: [0,0,90], color: "faction" },
      ...[-1.2, -0.8].map((x): Part => ({ shape: "box", size: [0.08,0.12,0.36], pos: [x,0.31,-1.15], color: "concrete" })),
      { shape: "tube", radius: 0.025, path: [[-0.65,0.47,-1.15],[-0.5,0.3,-1.0],[-0.4,0.3,-0.7]], bend: 0.1, color: "rubber", fine: true },
      // caisses de fret
      { shape: "bevel", size: [0.36,0.3,0.36], pos: [-1.2,0.4,1.15], bevel: 0.03, color: "metal" },
      { shape: "box", size: [0.3,0.02,0.3], pos: [-1.2,0.56,1.15], color: "hazard" },
      { shape: "bevel", size: [0.3,0.22,0.3], pos: [-1.2,0.66,1.15], rot: [0,20,0], bevel: 0.03, color: "faction" },
    ],
  },
  // splitter : répartiteur (1 x 1) — entrée à l'arrière (-z), sorties : avant (+z), gauche (-x), droite (+x)
  splitter: { parts: lotARepartiteur("faction", ["glow", "glow", "glow"]) },
  // splitter_n2 : répartiteur réglé « gauche et avant » (flèche de droite éteinte)
  splitter_n2: { parts: lotARepartiteur("faction", ["glow", "glow", null]) },
  // splitter_n3 : répartiteur réglé « droite et avant » (flèche de gauche éteinte)
  splitter_n3: { parts: lotARepartiteur("faction", ["glow", null, "glow"]) },
  // sorter : trieur (1 x 1) — entrée à l'arrière (-z), sorties : avant (+z), gauche (-x), droite (+x) ;
  // caisson de danger, fenêtre de filtre vitrée sur cadre sombre
  sorter: {
    parts: [
      ...lotARepartiteur("hazard", ["glow", "glow", false]),
      { shape: "box", size: [0.29, 0.03, 0.29], pos: [0, 0.315, -0.15], color: "dark", fine: true },
      { shape: "box", size: [0.25, 0.1, 0.25], pos: [0, 0.36, -0.15], color: "glass" },
    ],
  },
  // overflow : débordement (1 x 1) — entrée à l'arrière (-z), sorties : avant (+z), gauche (-x), droite (+x)
  overflow: { parts: lotARepartiteur("dark", ["glow", "light", "light"], true) },
  // gift_portal : portail de don (3 x 3) — arche aux piliers d'équipe profilés, linteau clair, arc et filets
  // lumineux, paquets-cadeaux à rubans d'équipe sur les piliers, plateforme vitrée à anneaux et cœur lumineux ;
  // pièces fines : runes lumineuses, boulons
  gift_portal: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "cylinder", sides: 16, radius: 1.2, height: 0.08, bevel: 0.02, pos: [0,0.29,0], color: "light" },
      { shape: "cylinder", sides: 16, radius: 1.05, height: 0.03, pos: [0,0.34,0], color: "glass" },
      { shape: "torus", radius: 0.9, tube: 0.025, sides: 16, pos: [0,0.355,0], color: "glow" },
      { shape: "cylinder", sides: 12, radius: 0.35, height: 0.04, pos: [0,0.36,0], color: "glow" },
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a): Part => ({ shape: "box", size: [0.12,0.02,0.04], pos: [0.65 * Math.sin((a * Math.PI) / 180),0.36,0.65 * Math.cos((a * Math.PI) / 180)], rot: [0,a,0], color: "glow", fine: true })),
      // piliers d'équipe profilés, socles clairs, filets
      { shape: "extrude", profile: [[-0.17,0],[0.17,0],[0.14,2.25],[-0.14,2.25]], depth: 0.4, bevel: 0.03, pos: [1.25,0.2,0], color: "faction", mirror: true },
      { shape: "bevel", size: [0.44,0.3,0.5], pos: [1.25,0.4,0], bevel: 0.04, color: "light", mirror: true },
      { shape: "box", size: [0.12,1.9,0.12], pos: [1.08,1.3,0], color: "glow", mirror: true },
      { shape: "box", size: [0.03,1.4,0.03], pos: [1.25,1.4,0.205], color: "glow", mirror: true },
      // linteau, filet, arc lumineux
      { shape: "bevel", size: [2.8,0.3,0.42], pos: [0,2.55,0], bevel: 0.05, color: "light" },
      { shape: "box", size: [2.4,0.06,0.44], pos: [0,2.6,0], color: "faction" },
      { shape: "box", size: [2.2,0.1,0.15], pos: [0,2.3,0], color: "glow" },
      { shape: "torus", radius: 1.08, tube: 0.04, sides: 24, arc: 180, pos: [0,1.2,0], rot: [-90,0,0], color: "glow" },
      ...[[0.9,0.215],[-0.9,0.215]].map(([x, z]): Part => ({ shape: "cylinder", sides: 6, radius: 0.025, height: 0.02, pos: [x,2.55,z], rot: [90,0,0], color: "steel", fine: true })),
      // paquets-cadeaux : boîte claire, rubans d'équipe
      { shape: "bevel", size: [0.5,0.5,0.5], pos: [1.25,2.9,0], bevel: 0.04, color: "light", mirror: true },
      { shape: "box", size: [0.1,0.51,0.5], pos: [1.25,2.9,0], color: "faction", mirror: true },
      { shape: "box", size: [0.5,0.51,0.1], pos: [1.25,2.9,0], color: "faction", mirror: true },
      { shape: "box", size: [0.14,0.02,0.14], pos: [1.25,3.15,0], rot: [0,45,0], color: "amber", mirror: true },
    ],
  },
  // roboport : base de robots logistiques (3 x 3) — tour d'acier à quatre baies de recharge lumineuses, pont
  // d'équipe, aire d'appontage tournée à croix de danger et anneau cyan, drone posé, balises d'angle, mât
  // d'antenne à parabole et feu cyan
  roboport: {
    parts: [
      ...socle(3),
      ...filets(3),
      { shape: "bevel", size: [2.4, 1.2, 2.4], pos: [0, 0.85, 0], color: "metal" },
      // baies de recharge sur les quatre faces : alcôve noire, cadre lumineux, plaque d'équipe
      ...[0, 90, 180, 270].flatMap((a): Part[] => {
        const r = (a * Math.PI) / 180;
        const at = (d: number, y: number, t = 0): Vec3 => [lotAr(Math.sin(r) * d + Math.cos(r) * t), y, lotAr(Math.cos(r) * d - Math.sin(r) * t)];
        return [
          { shape: "box", size: [0.9, 0.6, 0.04], pos: at(1.2, 0.8), rot: [0, a, 0], color: "black" },
          { shape: "box", size: [1.0, 0.04, 0.05], pos: at(1.2, 1.12), rot: [0, a, 0], color: "glow" },
          { shape: "box", size: [0.04, 0.64, 0.05], pos: at(1.2, 0.8, 0.5), rot: [0, a, 0], color: "light" },
          { shape: "box", size: [0.04, 0.64, 0.05], pos: at(1.2, 0.8, -0.5), rot: [0, a, 0], color: "light" },
          { shape: "box", size: [0.5, 0.05, 0.1], pos: at(1.2, 0.52), rot: [0, a, 0], color: "steel" },
          { shape: "box", size: [0.26, 0.04, 0.02], pos: at(1.215, 0.92), rot: [0, a, 0], color: "amber", fine: true },
        ];
      }),
      // pont d'équipe, aire d'appontage
      { shape: "bevel", size: [2.7, 0.15, 2.7], pos: [0, 1.5, 0], color: "faction" },
      { shape: "lathe", sides: 16, pos: [0, 1.575, 0], color: "dark", profile: [[0, 0], [0.86, 0], [0.86, 0.04], [0.8, 0.07], [0, 0.07]] },
      { shape: "torus", radius: 0.82, tube: 0.025, sides: 16, pos: [0, 1.645, 0], color: "glow" },
      { shape: "box", size: [0.12, 0.03, 0.9], pos: [0, 1.66, 0], color: "hazard" },
      { shape: "box", size: [0.9, 0.03, 0.12], pos: [0, 1.66, 0], color: "hazard" },
      // drone posé : coque claire, quatre rotors (fins), patins
      { shape: "lathe", sides: 10, pos: [0.42, 1.66, 0.42], color: "light", profile: [[0, 0], [0.12, 0], [0.16, 0.05], [0.12, 0.11], [0, 0.13]] },
      { shape: "box", size: [0.5, 0.025, 0.04], pos: [0.42, 1.74, 0.42], rot: [0, 45, 0], color: "dark" },
      { shape: "box", size: [0.5, 0.025, 0.04], pos: [0.42, 1.74, 0.42], rot: [0, -45, 0], color: "dark" },
      ...[45, 135, 225, 315].map((a): Part => ({ shape: "cylinder", sides: 10, radius: 0.08, height: 0.01, pos: [lotAr(0.42 + Math.sin((a * Math.PI) / 180) * 0.24), 1.765, lotAr(0.42 + Math.cos((a * Math.PI) / 180) * 0.24)], color: "steel", fine: true })),
      { shape: "sphere", radius: 0.035, pos: [0.42, 1.8, 0.42], color: "glow", fine: true },
      // balises d'angle : socle d'acier, lanterne cyan
      ...[[1.2, 1.2], [1.2, -1.2], [-1.2, 1.2]].flatMap(([x, z]): Part[] => [
        { shape: "cylinder", sides: 10, radius: 0.1, height: 0.06, pos: [x, 1.6, z], color: "steel" },
        { shape: "cylinder", sides: 8, radius: 0.07, height: 0.12, pos: [x, 1.69, z], color: "glow" },
        { shape: "cylinder", sides: 8, radius: 0.08, height: 0.02, pos: [x, 1.76, z], color: "dark", fine: true },
      ]),
      // mât d'antenne à l'angle arrière gauche : fût effilé, haubans, parabole, feu cyan
      { shape: "cylinder", sides: 10, radius: 0.13, height: 0.08, pos: [-1.0, 1.615, -1.0], color: "dark" },
      { shape: "cylinder", sides: 8, radius: 0.06, radiusTop: 0.035, height: 1.2, pos: [-1.0, 2.2, -1.0], color: "light" },
      { shape: "torus", radius: 0.06, tube: 0.015, sides: 8, pos: [-1.0, 2.2, -1.0], color: "steel", fine: true },
      { shape: "tube", radius: 0.01, sides: 4, path: [[-1.0, 2.5, -1.0], [-1.2, 1.6, -0.8]], color: "steel", fine: true },
      { shape: "tube", radius: 0.01, sides: 4, path: [[-1.0, 2.5, -1.0], [-0.75, 1.6, -1.15]], color: "steel", fine: true },
      { use: "axe", pos: [-1.0, 2.35, -1.0], pivot: "tourne|y,0.25#parabole" },
      { shape: "lathe", sides: 12, pos: [-0.92, 2.35, -0.92], rot: [-50, 45, 0], color: "light", parent: "tourne|y,0.25#parabole", profile: [[0, 0], [0.12, 0.02], [0.2, 0.06], [0.22, 0.08], [0, 0.03]] },
      { shape: "sphere", radius: 0.14, pos: [-1.0, 2.83, -1.0], color: "glow" },
    ],
  },
  // logistic_relay : relais logistique (2 x 2, dessiné sur 3) — socle de béton à quatre berceaux d'appontage
  // aux angles (drone posé dans chacun, anneau cyan), fût hexagonal d'acier à bandeau d'équipe, mât effilé
  // haubané, couronne d'émetteurs tournante (pivot « emetteur » : quatre paraboles ambre vers les relais
  // voisins), feu cyan au sommet
  logistic_relay: {
    parts: [
      ...socle(3),
      ...filets(3),
      // fût central hexagonal, bandeau d'équipe, trappe de service
      { shape: "cylinder", sides: 6, radius: 0.62, radiusTop: 0.5, height: 0.9, pos: [0, 0.7, 0], bevel: 0.04, color: "metal" },
      { shape: "cylinder", sides: 6, radius: 0.54, height: 0.14, pos: [0, 1.2, 0], color: "faction" },
      { shape: "torus", radius: 0.56, tube: 0.025, sides: 16, pos: [0, 1.29, 0], color: "glow" },
      { shape: "box", size: [0.36, 0.44, 0.04], pos: [0, 0.62, 0.55], color: "black" },
      { shape: "box", size: [0.3, 0.03, 0.05], pos: [0, 0.88, 0.56], color: "amber", fine: true },
      // berceaux d'appontage aux quatre angles : plot d'acier, aire sombre à anneau cyan, drone posé
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([sx, sz]): Part[] => {
        const x = lotAr(sx * 0.98);
        const z = lotAr(sz * 0.98);
        return [
          { shape: "cylinder", sides: 8, radius: 0.36, height: 0.16, pos: [x, 0.33, z], bevel: 0.03, color: "steel" },
          { shape: "cylinder", sides: 12, radius: 0.3, height: 0.03, pos: [x, 0.425, z], color: "dark" },
          { shape: "torus", radius: 0.3, tube: 0.018, sides: 12, pos: [x, 0.44, z], color: "glow" },
          { shape: "box", size: [0.42, 0.012, 0.06], pos: [x, 0.445, z], rot: [0, 45 * sx * sz, 0], color: "hazard", fine: true },
          { shape: "lathe", sides: 10, pos: [x, 0.45, z], color: "light", profile: [[0, 0], [0.11, 0], [0.14, 0.04], [0.1, 0.09], [0, 0.11]] },
          { shape: "box", size: [0.42, 0.02, 0.035], pos: [x, 0.52, z], rot: [0, 45, 0], color: "dark" },
          { shape: "box", size: [0.42, 0.02, 0.035], pos: [x, 0.52, z], rot: [0, -45, 0], color: "dark" },
          ...[45, 135, 225, 315].map((a): Part => ({ shape: "cylinder", sides: 10, radius: 0.065, height: 0.01, pos: [lotAr(x + Math.sin((a * Math.PI) / 180) * 0.2), 0.54, lotAr(z + Math.cos((a * Math.PI) / 180) * 0.2)], color: "steel", fine: true })),
          { shape: "sphere", radius: 0.03, pos: [x, 0.57, z], color: "faction", fine: true },
          // passerelle du fût au berceau
          { shape: "box", size: [0.08, 0.05, 0.7], pos: [lotAr(sx * 0.6), 0.34, lotAr(sz * 0.6)], rot: [0, 45 * sx * sz, 0], color: "dark", fine: true },
        ];
      }),
      // mât effilé à bagues, haubans vers les plots
      { shape: "cylinder", sides: 8, radius: 0.16, radiusTop: 0.08, height: 1.7, pos: [0, 2.15, 0], color: "light" },
      { shape: "torus", radius: 0.14, tube: 0.02, sides: 8, pos: [0, 1.65, 0], color: "steel", fine: true },
      { shape: "torus", radius: 0.11, tube: 0.02, sides: 8, pos: [0, 2.35, 0], color: "steel", fine: true },
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]): Part => ({ shape: "tube", radius: 0.012, sides: 4, path: [[0, 2.5, 0], [lotAr(sx * 0.8), 0.42, lotAr(sz * 0.8)]], color: "steel", fine: true })),
      // couronne d'émetteurs tournante : moyeu, anneau cyan, quatre paraboles ambre
      { shape: "cylinder", sides: 8, radius: 0.18, height: 0.14, pos: [0, 2.9, 0], color: "dark", pivot: "emetteur" },
      { shape: "torus", radius: 0.42, tube: 0.03, sides: 16, pos: [0, 2.9, 0], color: "glow", parent: "emetteur" },
      ...[0, 90, 180, 270].flatMap((a): Part[] => {
        const r = (a * Math.PI) / 180;
        const dx = lotAr(Math.sin(r));
        const dz = lotAr(Math.cos(r));
        return [
          { shape: "box", size: [0.04, 0.04, 0.42], pos: [lotAr(dx * 0.21), 2.9, lotAr(dz * 0.21)], rot: [0, a, 0], color: "steel", parent: "emetteur" },
          { shape: "lathe", sides: 12, pos: [lotAr(dx * 0.48), 2.9, lotAr(dz * 0.48)], rot: [90, 0, -a], color: "light", parent: "emetteur", profile: [[0, 0], [0.1, 0.01], [0.17, 0.05], [0.19, 0.07], [0, 0.02]] },
          { shape: "sphere", radius: 0.035, pos: [lotAr(dx * 0.56), 2.9, lotAr(dz * 0.56)], color: "amber", parent: "emetteur", fine: true },
        ];
      }),
      // feu cyan au sommet
      { shape: "cylinder", sides: 8, radius: 0.06, height: 0.3, pos: [0, 3.12, 0], color: "steel" },
      { shape: "sphere", radius: 0.12, pos: [0, 3.32, 0], color: "glow" },
    ],
  },
  // faune : nid de mordeurs (voir faune.ts)
  ...NEST_MODELS,
  ...GEO_MODELS,
  ...ANCIENT_BUILDING_MODELS,
  ...SOUCHE_BUILDING_MODELS,
  ...SOUCHE_ORGAN_MODELS,
  ...SOUCHE_TIER_BUILDING_MODELS,
  ...TRANSH_BUILDING_MODELS,
  ...LEGAT_BUILDING_MODELS,
  ...ARTEFACT_MODELS,
  // défenses : lance-flammes, ions, laser, station de réparation, mur blindé (voir defenses.ts)
  ...DEFENSE_BUILDING_MODELS,
  ...WALL_BUILDING_MODELS,
};

/**
 * Usine d'unités améliorée (niveaux 2 et 3, voir FACTORY_LEVELS dans sim/src/data.rs) : ajouts lisibles de haut
 * sur le modèle de base. Niveau 2 : chevron lumineux d'équipe au-dessus du portail, atelier blindé à évents sur
 * le toit, plaques de danger aux angles du socle. Niveau 3 : deux chevrons, atelier rehaussé d'une couronne
 * lumineuse et d'un dôme de verre, mât à parabole et feu ambré. `portail` : haut du portail (face avant, +z) ;
 * `toit` : centre du dessus de l'atelier de toit et sa taille (x, z) ; `mat` : pied du mât.
 */
function usineNiveau(n: 2 | 3, portail: Vec3, toit: Vec3, taille: [number, number], mat: Vec3): Part[] {
  const [px, py, pz] = portail;
  const [tx, ty, tz] = toit;
  const [tw, td] = taille;
  const [mx, my, mz] = mat;
  const haut = n === 3 ? 0.5 : 0.32;
  const parts: Part[] = [
    // chevrons de niveau : plaque d'équipe, un chevron lumineux par niveau gagné
    { shape: "bevel", size: [0.9, 0.18 + 0.2 * (n - 1), 0.08], pos: [px, py + 0.1 + 0.1 * (n - 1), pz], bevel: 0.02, color: "faction" },
    ...Array.from({ length: n - 1 }, (_, k): Part[] => [-1, 1].map((s): Part => ({ shape: "box", size: [0.34, 0.07, 0.04], pos: [px + s * 0.14, py + 0.14 + k * 0.2, pz + 0.05], rot: [0, 0, -s * 28], color: "glow" }))).flat(),
    // atelier blindé sur le toit : caisson d'équipe, bandeau sombre, évents et filets lumineux
    { shape: "bevel", size: [tw, haut, td], pos: [tx, ty + haut / 2, tz], bevel: 0.05, color: n === 3 ? "light" : "faction" },
    { shape: "box", size: [tw + 0.04, 0.08, td + 0.04], pos: [tx, ty + haut * 0.7, tz], color: "dark" },
    { shape: "box", size: [0.04, 0.05, td * 0.8], pos: [tx + tw / 2 + 0.03, ty + haut * 0.4, tz], color: "glow", mirror: tx === 0 },
    ...[-0.25, 0, 0.25].map((f): Part => ({ shape: "box", size: [tw * 0.7, 0.04, 0.08], pos: [tx, ty + haut + 0.02, tz + f * td], color: "black", fine: true })),
    // plaques de danger aux angles du socle
    ...[-1, 1].map((s): Part => ({ shape: "box", size: [0.5, 0.06, 0.5], pos: [2.15, 0.27, s * 2.15], color: "hazard", mirror: true })),
  ];
  if (n === 3) {
    parts.push(
      // couronne lumineuse et dôme de verre sur l'atelier
      { shape: "cylinder", sides: 16, radius: Math.min(tw, td) * 0.34, height: 0.12, pos: [tx, ty + haut + 0.06, tz], color: "faction" },
      { shape: "torus", radius: Math.min(tw, td) * 0.34, tube: 0.03, sides: 16, pos: [tx, ty + haut + 0.13, tz], color: "glow" },
      { shape: "lathe", sides: 16, pos: [tx, ty + haut + 0.12, tz], color: "glass", profile: [[0, 0], [Math.min(tw, td) * 0.28, 0], [Math.min(tw, td) * 0.24, 0.14], [Math.min(tw, td) * 0.12, 0.24], [0, 0.27]] },
      // mât à parabole et feu ambré
      { shape: "cylinder", sides: 8, radius: 0.07, height: 1.3, pos: [mx, my + 0.65, mz], color: "dark" },
      { shape: "torus", radius: 0.1, tube: 0.025, sides: 10, pos: [mx, my + 0.9, mz], color: "glow" },
      { shape: "lathe", sides: 12, pos: [mx, my + 1.25, mz], rot: [35, 0, 0], color: "light", profile: [[0, 0], [0.15, 0.02], [0.3, 0.09], [0.33, 0.12], [0.29, 0.11], [0.15, 0.05], [0, 0.03]] },
      { shape: "sphere", radius: 0.06, pos: [mx, my + 1.36, mz], color: "amber" },
    );
  }
  return parts;
}

// land_factory_n2, land_factory_n3 : usine terrestre améliorée (atelier sur la voûte, chevrons au portail)
// air_factory_n2, air_factory_n3 : usine aérienne améliorée (atelier sur le hangar, mât près de la tour)
// naval_factory_n2, naval_factory_n3 : usine navale améliorée (atelier sur le poste de commande, mât sur un quai)
const USINES_NIVEAUX: [string, Vec3, Vec3, [number, number], Vec3][] = [
  ["land_factory", [0, 2.26, 1.82], [0, 2.2, -0.75], [1.1, 1.6], [2.05, 1.0, 0.35]],
  ["air_factory", [1.3, 1.49, 2.02], [1.3, 1.36, 0.6], [0.8, 0.9], [0.4, 0.55, -2.0]],
  ["naval_factory", [1.95, 1.45, 2.27], [0, 1.78, -2.0], [1.0, 0.45], [-1.95, 1.2, 1.2]],
];
for (const [key, portail, toit, taille, mat] of USINES_NIVEAUX) {
  for (const n of [2, 3] as const) BUILDING_MODELS[`${key}_n${n}`] = { ...BUILDING_MODELS[key], parts: [...BUILDING_MODELS[key].parts, ...usineNiveau(n, portail, toit, taille, mat)] };
}
