// Pièces mobiles des avions, animées en jeu (packages/client/src/render/entities/vehicles.ts ; noms des pivots :
// docs/spec/rendu.md, « Véhicules ») : élevons au bord de fuite des ailes, gouverne de profondeur, flamme des
// réacteurs, train d'atterrissage. Positions en unités du modèle, nez vers +z, côté gauche de l'appareil en +x.
import type { ColorName, Part } from "./types.ts";

export interface PiecesAvion {
  /**
   * Élevons (ailerons qui servent aussi de profondeur) au bord de fuite : de la demi-envergure x0 à x1, charnière à
   * la hauteur y et en z, corde (vers l'arrière). Pivots « aileron_g » (+x) et « aileron_d » (-x).
   */
  ailerons?: { x0: number; x1: number; y: number; z: number; corde: number; color?: ColorName };
  /** Gouverne de profondeur de l'empennage (pivot « profondeur ») : de x0 à x1 de chaque côté, charnière en (y, z). */
  profondeur?: { x0: number; x1: number; y: number; z: number; corde: number; color?: ColorName };
  /** Sorties des tuyères (x > 0 : de chaque côté), rayon : flamme qui s'allonge avec la poussée (« postcombustion… »). */
  tuyeres?: { x: number; y: number; z: number; r: number }[];
  /**
   * Train : jambes fixées à la hauteur y, longues de `long` (jusqu'au sol, y = 0), roues de rayon r ; roulette avant
   * en z `av`, jambes principales en (±x, z). Pivots « train_av », « train_pr_g », « train_pr_d ».
   */
  train?: { y: number; long: number; r: number; av: number; x: number; z: number };
}

/** Gouverne qui pivote sur sa charnière (bord d'attaque), plan d'équipe et liseré sombre. */
function gouverne(pivot: string, x: number, w: number, y: number, z: number, corde: number, color: ColorName): Part[] {
  return [
    { use: "axe", pos: [x, y, z], pivot },
    { shape: "box", size: [w, 0.03, corde], pos: [x, y, z - corde / 2], color, parent: pivot },
    { shape: "box", size: [w, 0.036, 0.02], pos: [x, y, z - 0.01], color: "dark", parent: pivot, fine: true },
  ];
}

/** Jambe de train : fût d'acier, compas, roue (pneu sombre, moyeu) ; repliée vers l'arrière en vol. */
function jambe(pivot: string, x: number, y: number, z: number, long: number, r: number): Part[] {
  const bas = y - long + r;
  return [
    { use: "axe", pos: [x, y, z], pivot },
    { shape: "cylinder", sides: 6, radius: r * 0.22, height: long - r, pos: [x, (y + bas) / 2, z], color: "steel", parent: pivot },
    { shape: "box", size: [r * 0.3, r * 0.3, r * 0.9], pos: [x, (y + bas) / 2, z - r * 0.4], rot: [30, 0, 0], color: "dark", parent: pivot, fine: true },
    { shape: "cylinder", sides: 10, radius: r, height: r * 0.7, pos: [x, bas, z], rot: [0, 0, 90], color: "black", parent: pivot },
    { shape: "cylinder", sides: 8, radius: r * 0.45, height: r * 0.75, pos: [x, bas, z], rot: [0, 0, 90], color: "metal", parent: pivot, fine: true },
  ];
}

/** Pièces mobiles d'un avion (voir PiecesAvion). */
export function piecesAvion(a: PiecesAvion): Part[] {
  const out: Part[] = [];
  if (a.ailerons) {
    const { x0, x1, y, z, corde, color = "light" } = a.ailerons;
    out.push(...gouverne("aileron_g", (x0 + x1) / 2, x1 - x0, y, z, corde, color), ...gouverne("aileron_d", -(x0 + x1) / 2, x1 - x0, y, z, corde, color));
  }
  if (a.profondeur) {
    const { x0, x1, y, z, corde, color = "light" } = a.profondeur;
    out.push({ use: "axe", pos: [0, y, z], pivot: "profondeur" });
    out.push({ shape: "box", size: [x1 - x0, 0.03, corde], pos: [(x0 + x1) / 2, y, z - corde / 2], color, mirror: true, parent: "profondeur" });
  }
  (a.tuyeres ?? []).forEach((t, i) => {
    const pivot = i ? `postcombustion${i + 1}` : "postcombustion";
    out.push({ use: "axe", pos: [t.x, t.y, t.z], pivot });
    out.push({ shape: "cone", sides: 8, radius: t.r * 0.7, height: t.r * 2.2, pos: [t.x, t.y, t.z - t.r * 1.1], rot: [-90, 0, 0], color: "glow", mirror: t.x > 0, parent: pivot });
  });
  if (a.train) {
    const { y, long, r, av, x, z } = a.train;
    out.push(...jambe("train_av", 0, y, av, long, r * 0.8), ...jambe("train_pr_g", x, y, z, long, r), ...jambe("train_pr_d", -x, y, z, long, r));
  }
  return out;
}
