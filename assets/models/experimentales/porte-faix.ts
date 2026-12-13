// hauler : Porte-faix (expérimentale). Marcheur de transport d'assaut : coque ventrue et basse en loft arrondi, comme un
// wagon blindé, ceinturée de bandes de renfort ; passerelle vitrée large et basse intégrée au nez (caisson à vitres en
// façade et sur les côtés, montants, visière, projecteurs) ; soute arrière à porte éclairée, fermée par une rampe à charnière qui s'abaisse au débarquement ;
// nacelles de roquettes sur les flancs ; tourelle dorsale de mitrailleuses jumelées (pivot « tourelle ») à bouclier et
// caisse à munitions ; cheminées, rambardes, antennes. Quatre jambes lourdes à cheville sous les flancs (jambeLourde du
// Mastodonte : cuisse « jambe… », tibia « genou… », pied « cheville… » qui reste à plat), plus courtes et trapues ;
// marche au trot (avant droite avec arrière gauche). Pour débarquer, il s'agenouille : les jambes plient, le ventre se
// pose (render/legChain.ts, kneelDrop), puis la rampe s'abaisse.
import type { Model, Part, Vec3 } from "../types.ts";
import { antenne, boulons, cable, phare } from "../details.ts";
import { jambeLourde } from "./mastodon.ts";

const r3 = (v: number): number => +v.toFixed(3);

/** Hanches (côté droit) : x, hauteur, z des jambes avant et arrière. */
const HX = 1.38;
const HY = 2.45;
const HZ = 1.6;

const jambe = (nom: string, z: number, s: 1 | -1): Part[] => jambeLourde(nom, [HX, HY, z], [1.46, 1.45, r3(z + 0.28)], [1.46, 0.42, z], s);

/** Charnière de la rampe arrière (bas de la porte de la soute) et nom de son pivot. */
const CHARNIERE: Vec3 = [0, 2.26, -2.38];
/**
 * Rampe : modélisée ouverte, abaissée de 88° vers l'arrière autour de sa charnière (pente vers le sol quand le
 * Porte-faix est agenouillé) ; repliée, elle remonte de 88° contre la porte, sur la seconde moitié de l'agenouillement.
 */
const RAMPE_DEG = 88;
const RAMPE = `dep|r:x,${RAMPE_DEG}:0.55:1#rampe`;

/** Pièce de la rampe donnée fermée, ramenée à la pose ouverte (tournée de -RAMPE_DEG autour de la charnière). */
function ouverte(p: Part): Part {
  const t = (-RAMPE_DEG * Math.PI) / 180;
  const [x, y, z] = p.pos ?? [0, 0, 0];
  const dy = y - CHARNIERE[1];
  const dz = z - CHARNIERE[2];
  const rot = p.rot ?? [0, 0, 0];
  return {
    ...p,
    pos: [x, r3(CHARNIERE[1] + dy * Math.cos(t) - dz * Math.sin(t)), r3(CHARNIERE[2] + dy * Math.sin(t) + dz * Math.cos(t))],
    rot: [rot[0] - RAMPE_DEG, rot[1], rot[2]],
    parent: RAMPE,
  };
}

export const hauler: Model = {
  // chemin des passagers, Porte-faix agenouillé (ventre à KNEEL_GAP du sol : le sol est alors vers y = 2 du modèle) :
  // du fond de la soute, par la porte arrière, le long de la rampe ouverte jusqu'à son pied, puis un pas au sol
  exits: [[[0, 2.4, 0.6], [0, 2.36, -2.3], [0, 2.22, -2.98], [0, 2.06, -3.65], [0, 2.0, -4.2]]],
  // bouches : mitrailleuses jumelées de la tourelle, tubes des nacelles de roquettes des flancs
  muzzles: {
    "0": [[0.12, 4.12, 0.88], [-0.12, 4.12, 0.88]],
    "1": [[1.18, 3.4, 0.7], [-1.42, 3.58, 0.7], [1.42, 3.58, 0.7], [-1.18, 3.4, 0.7], [1.3, 3.58, 0.7], [-1.3, 3.4, 0.7]],
  },
  parts: [
    // ----- coque ventrue, ventre, bandes de renfort, plaques de flanc -----
    { shape: "loft", sides: 18, round: 2.6, color: "faction", sections: [[-2.5, 0.95, 0.55, 2.98], [-2.2, 1.18, 0.78, 2.98], [0.8, 1.22, 0.85, 3.0], [1.9, 1.1, 0.72, 2.96], [2.55, 0.72, 0.42, 2.88]] },
    { shape: "loft", sides: 14, round: 2.4, color: "dark", sections: [[-2.1, 0.8, 0.22, 2.3], [1.9, 0.85, 0.24, 2.3]] },
    ...[-1.45, -0.35, 0.75].map((z): Part => ({ shape: "bevel", size: [1.9, 0.07, 0.16], pos: [0, 3.84, z], color: "dark" })),
    ...[-1.45, -0.35, 0.75].map((z): Part => ({ shape: "bevel", size: [0.07, 0.9, 0.16], pos: [1.15, 3.2, z], rot: [0, 0, -14], color: "dark", mirror: true })),
    { shape: "bevel", size: [0.08, 0.5, 3.0], pos: [1.17, 2.95, -0.35], rot: [0, 0, -4], color: "light", mirror: true },
    { shape: "box", size: [0.03, 0.04, 2.6], pos: [1.22, 3.24, -0.35], color: "glow", mirror: true },
    ...boulons([1.22, 2.72, 1.0], [1.22, 2.72, -1.7], 6, "x", 0.022, { mirror: true }),
    // ----- passerelle vitrée intégrée au nez : caisson à vitres, montants, visière, projecteurs -----
    { shape: "loft", sides: 14, round: 3, color: "dark", sections: [[1.2, 0.95, 0.3, 3.34], [2.2, 0.9, 0.3, 3.34], [2.65, 0.7, 0.26, 3.3]] },
    { shape: "box", size: [1.15, 0.24, 0.04], pos: [0, 3.32, 2.66], color: "glass" },
    ...[-0.2, 0.2].map((x): Part => ({ shape: "box", size: [0.05, 0.28, 0.06], pos: [x, 3.32, 2.67], color: "dark" })),
    { shape: "box", size: [0.04, 0.22, 0.44], pos: [0.8, 3.32, 2.42], rot: [0, -24, 0], color: "glass", mirror: true },
    { shape: "box", size: [0.04, 0.2, 0.7], pos: [0.915, 3.32, 1.75], color: "glass", mirror: true },
    { shape: "bevel", size: [1.6, 0.09, 0.5], pos: [0, 3.62, 2.35], rot: [-6, 0, 0], color: "faction" },
    { shape: "box", size: [1.2, 0.03, 0.03], pos: [0, 3.12, 2.5], color: "glow", fine: true },
    ...phare([0.42, 2.82, 2.5], 0.08, 1, "glow", { mirror: true }),
    ...phare([0.75, 2.9, 2.32], 0.06, 1, "amber", { mirror: true }),
    // ----- soute arrière : porte sombre éclairée, rampe à charnière (pivot « dep|… » : elle s'abaisse quand le
    // Porte-faix, agenouillé, débarque ; modélisée ouverte, voir RAMPE), bandes de danger, feux -----
    { shape: "box", size: [1.36, 1.0, 0.06], pos: [0, 2.85, -2.47], rot: [-14, 0, 0], color: "black" },
    { shape: "box", size: [0.9, 0.05, 0.04], pos: [0, 3.3, -2.43], rot: [-14, 0, 0], color: "amber" },
    { shape: "cylinder", sides: 10, radius: 0.1, height: 1.5, pos: CHARNIERE, rot: [0, 0, 90], color: "steel", pivot: RAMPE },
    ouverte({ shape: "bevel", size: [1.6, 1.25, 0.12], pos: [0, 2.85, -2.5], rot: [-14, 0, 0], color: "light" }),
    ...[-0.5, -0.17, 0.17, 0.5].map((x): Part => ouverte({ shape: "box", size: [0.14, 1.0, 0.02], pos: [x, 2.85, -2.57], rot: [-14, 0, 20], color: "hazard", fine: true })),
    ...[-0.6, 0.6].map((x): Part => ouverte({ shape: "box", size: [0.06, 1.1, 0.05], pos: [x, 2.85, -2.58], rot: [-14, 0, 0], color: "steel" })),
    { shape: "box", size: [0.14, 0.08, 0.04], pos: [0.86, 3.45, -2.38], color: "red", mirror: true },
    // ----- nacelles de roquettes des flancs : caisson, tubes, glissière -----
    ...[1, -1].flatMap((s): Part[] => [
      { shape: "bevel", size: [0.42, 0.46, 1.05], pos: [s * 1.3, 3.5, 0.15], color: "dark" },
      { shape: "box", size: [0.12, 0.08, 0.9], pos: [s * 1.08, 3.5, 0.15], color: "steel" },
      ...[0, 1].flatMap((row): Part[] => [-0.12, 0, 0.12].map((dx): Part => ({ shape: "cylinder", sides: 6, radius: 0.045, height: 0.04, pos: [r3(s * 1.3 + dx), r3(3.4 + row * 0.18), 0.68], rot: [90, 0, 0], color: "black" }))),
      { shape: "box", size: [0.44, 0.03, 0.04], pos: [s * 1.3, 3.75, 0.62], color: "hazard", fine: true },
    ]),
    // ----- dos : cheminées, rambardes, antennes, trappe de toit -----
    ...[0.6, -0.6].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 10, radius: 0.1, height: 0.5, pos: [x, 3.95, -1.95], rot: [-15, 0, 0], color: "dark" },
      { shape: "torus", radius: 0.1, tube: 0.02, sides: 10, pos: [x, 4.05, -1.98], rot: [-15, 0, 0], color: "copper", fine: true },
    ]),
    { shape: "tube", radius: 0.02, sides: 4, path: [[0.82, 3.86, 0.6], [0.82, 4.0, 0.4], [0.82, 4.0, -1.2], [0.82, 3.86, -1.4]], color: "steel", mirror: true, fine: true },
    { shape: "bevel", size: [0.55, 0.06, 0.55], pos: [0, 3.86, 1.25], color: "metal" },
    ...antenne([0.55, 3.85, -1.1], 0.7, "amber", { mirror: true }),
    cable([[0.95, 3.5, -0.5], [1.05, 3.1, -0.9], [1.1, 2.75, -1.35]], 0.03, "copper", { mirror: true }),
    // ----- jambes -----
    ...jambe("av_d", HZ, 1),
    ...jambe("av_g", HZ, -1),
    ...jambe("ar_d", -HZ, 1),
    ...jambe("ar_g", -HZ, -1),
    // ----- tourelle dorsale (pivot « tourelle ») : couronne, affût, bouclier, mitrailleuses jumelées, munitions -----
    { shape: "cylinder", sides: 16, radius: 0.42, height: 0.12, pos: [0, 3.9, -0.3], color: "steel", pivot: "tourelle" },
    { shape: "bevel", size: [0.62, 0.34, 0.6], pos: [0, 4.1, -0.35], color: "faction", parent: "tourelle" },
    { shape: "bevel", size: [0.8, 0.36, 0.08], pos: [0, 4.14, 0.02], rot: [-10, 0, 0], color: "light", parent: "tourelle" },
    ...[0.12, -0.12].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.04, height: 0.85, pos: [x, 4.12, 0.42], rot: [90, 0, 0], color: "dark", parent: "tourelle" })),
    ...[0.12, -0.12].map((x): Part => ({ shape: "cylinder", sides: 6, radius: 0.055, height: 0.08, pos: [x, 4.12, 0.84], rot: [90, 0, 0], color: "steel", parent: "tourelle", fine: true })),
    { shape: "bevel", size: [0.3, 0.2, 0.3], pos: [0.42, 4.05, -0.45], color: "dark", parent: "tourelle" },
    { shape: "box", size: [0.06, 0.06, 0.06], pos: [0, 4.3, -0.15], color: "amber", parent: "tourelle", fine: true },
  ],
};
