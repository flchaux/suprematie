// Droïde roulant nomade des Transhumants : le droïde roulant des Industriels (anciens.ts, `droideRoulant`) en métal
// rouillé, qui sort nu de l'atelier (laser simple, sans bulle) et montre chacune de ses améliorations (voir
// sim/src/ameliorations/table.rs, « droïde roulant nomade »). Grammaire des pivots « si: » / « sauf: » : parseCond
// (generator.ts). Les pièces suivent les trois familles de pivots du droïde : « boule… » (roue, qui roule et rentre
// au déploiement), « deplie… » (pattes, qui sortent), « deplie_tourelle… » (haut du corps, qui sort et vise) ; chaque
// groupe commence par un noyau caché à l'origine du pivot d'origine de sa famille, pour tourner et grandir avec lui.
// Repère : +x à droite, +y en haut, +z vers l'avant.
import type { Part, Vec3 } from "../types.ts";
import { canonsJumeles } from "../anciens.ts";
import { groupe, noyau } from "./equipement.ts";

/** Origines des pivots du droïde (voir droideRoulant) : roue, bassin, haut du corps. */
const BOULE: Vec3 = [0, 0.52, 0];
const BASSIN: Vec3 = [0, 0.62, -0.14];
const BUSTE: Vec3 = [0, 1.06, -0.1];

/** Groupe d'une amélioration : noyau à l'origine `o`, puis les pièces, toutes sur le pivot `pivot`. */
const avec = (pivot: string, o: Vec3, parts: Part[]): Part[] => [noyau(pivot, o), ...groupe(pivot, parts)];

/** Canons au bout des bras : laser simple d'origine, canons jumelés ou laser lourd. */
export function canonsDroideNomade(): Part[] {
  // laser simple : un tube par bras, bobine de cuivre, lentille rouge
  const laser: Part[] = [
    { shape: "cylinder", sides: 6, radius: 0.03, height: 0.3, pos: [0.3, 0.9, 0.52], rot: [90, 0, 0], color: "dark", mirror: true },
    { shape: "torus", radius: 0.04, tube: 0.012, sides: 8, pos: [0.3, 0.9, 0.46], color: "copper", mirror: true },
    { shape: "cylinder", sides: 6, radius: 0.036, height: 0.04, pos: [0.3, 0.9, 0.68], rot: [90, 0, 0], color: "red", mirror: true },
  ];
  // laser lourd : long tube épais, trois bobines de cuivre, caisson de refroidissement, grosse lentille
  const lourd: Part[] = [
    { shape: "cylinder", sides: 8, radius: 0.045, height: 0.52, pos: [0.3, 0.9, 0.62], rot: [90, 0, 0], color: "steel", mirror: true },
    ...[0.44, 0.56, 0.68].map((z): Part => ({ shape: "torus", radius: 0.058, tube: 0.016, sides: 8, pos: [0.3, 0.9, z], color: "copper", mirror: true })),
    { shape: "box", size: [0.06, 0.12, 0.14], pos: [0.3, 0.98, 0.34], color: "metal", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.055, height: 0.05, pos: [0.3, 0.9, 0.9], rot: [90, 0, 0], color: "red", mirror: true },
  ];
  return [
    ...avec("sauf:t_droid_twin+t_droid_heavy#deplie_tourelle_laser", BUSTE, laser),
    ...avec("si:t_droid_twin#deplie_tourelle_jumeles", BUSTE, canonsJumeles().map((p) => ({ ...p, parent: undefined }))),
    ...avec("si:t_droid_heavy#deplie_tourelle_lourd", BUSTE, lourd),
  ];
}

/** Châssis et équipement : roue blindée, moteur de roue, bulle personnelle, déploiement éclair, bras de réparation. */
export function equipementDroideNomade(): Part[] {
  // roue blindée : bandage d'acier épais sur la bande de roulement, flasques de tôle ; déployé, un plastron
  const roueBlindee: Part[] = [
    { shape: "torus", radius: 0.5, tube: 0.075, sides: 16, pos: BOULE, rot: [0, 0, 90], color: "steel" },
    { shape: "cylinder", sides: 12, radius: 0.36, height: 0.03, pos: [0.215, 0.52, 0], rot: [0, 0, 90], color: "metal", mirror: true },
    ...[0, 60, 120].map((a): Part => ({ shape: "box", size: [0.05, 0.05, 0.74], pos: [0.235, 0.52, 0], rot: [a, 0, 0], color: "dark", mirror: true })),
  ];
  const plastron: Part[] = [
    { shape: "bevel", size: [0.34, 0.2, 0.05], pos: [0, 1.0, 0.1], rot: [-10, 0, 0], bevel: 0.02, color: "metal" },
    { shape: "box", size: [0.3, 0.02, 0.06], pos: [0, 1.08, 0.12], color: "rust" },
  ];
  // moteur de roue : gros moyeux de cuivre à ailettes sur les flancs ; déployé, un pot relevé dans le dos
  const moteur: Part[] = [
    { shape: "cylinder", sides: 10, radius: 0.17, height: 0.1, pos: [0.3, 0.52, 0], rot: [0, 0, 90], color: "copper", mirror: true },
    ...[0, 45, 90, 135].map((a): Part => ({ shape: "box", size: [0.04, 0.03, 0.4], pos: [0.36, 0.52, 0], rot: [a, 0, 0], color: "dark", mirror: true })),
  ];
  const pot: Part[] = [
    { shape: "cylinder", sides: 8, radius: 0.035, height: 0.3, pos: [0.12, 1.3, -0.4], rot: [-15, 0, 0], color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.045, height: 0.04, pos: [0.12, 1.45, -0.44], rot: [-15, 0, 0], color: "rust" },
  ];
  // bulle personnelle : petit mât projecteur derrière la tête, anneaux de cuivre et globe cyan
  const bulle: Part[] = [
    { shape: "cylinder", sides: 6, radius: 0.02, height: 0.3, pos: [0, 1.55, -0.2], color: "steel" },
    { shape: "torus", radius: 0.06, tube: 0.014, sides: 10, pos: [0, 1.6, -0.2], color: "copper" },
    { shape: "torus", radius: 0.045, tube: 0.012, sides: 10, pos: [0, 1.66, -0.2], color: "copper" },
    { shape: "sphere", radius: 0.05, detail: 1, pos: [0, 1.73, -0.2], color: "glow" },
  ];
  // déploiement éclair : vérins de cuivre le long des deux pattes avant
  const verins: Part[] = [48, -48].flatMap((a): Part[] => {
    const s = Math.sin((a * Math.PI) / 180);
    const c = Math.cos((a * Math.PI) / 180);
    const at = (d: number, y: number): Vec3 => [Math.round(s * d * 1000) / 1000, y, Math.round(c * d * 1000) / 1000];
    return [
      { shape: "tube", path: [at(0.14, 0.86), at(0.4, 1.02)], radius: 0.028, color: "copper" },
      { shape: "tube", path: [at(0.4, 1.02), at(0.5, 0.62)], radius: 0.02, color: "steel" },
    ];
  });
  // bras de réparation : petit bras soudeur replié sur l'épaule gauche, pointe ambre
  const reparation: Part[] = [
    { shape: "tube", path: [[-0.2, 1.12, -0.18], [-0.32, 1.28, -0.06], [-0.3, 1.2, 0.1]], radius: 0.022, bend: 0.05, color: "hazard" },
    { shape: "cone", sides: 6, radius: 0.03, height: 0.08, pos: [-0.3, 1.17, 0.14], rot: [100, 0, 0], color: "steel" },
    { shape: "sphere", radius: 0.022, detail: 0, pos: [-0.3, 1.15, 0.19], color: "amber" },
  ];
  return [
    ...avec("si:t_droid_plate#boule_blindage", BOULE, roueBlindee),
    ...avec("si:t_droid_plate#deplie_tourelle_plastron", BUSTE, plastron),
    ...avec("si:t_droid_motor#boule_moteur", BOULE, moteur),
    ...avec("si:t_droid_motor#deplie_tourelle_pot", BUSTE, pot),
    ...avec("si:t_droid_shield#deplie_tourelle_bulle", BUSTE, bulle),
    ...avec("si:t_droid_quick#deplie_verins", BASSIN, verins),
    ...avec("si:t_droid_repair#deplie_tourelle_soudeur", BUSTE, reparation),
  ];
}
