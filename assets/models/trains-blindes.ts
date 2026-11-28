// Train blindé des Industriels (voir « Trains blindés » dans docs/spec/logistique.md) : locomotive blindée, wagon
// antiaérien, wagon canon. Même famille que le train de fret (vehicles.ts : bogies à longerons sombres et roues
// d'acier, châssis noir, filets cyan, toit d'équipe), en blindé : caisses à pans inclinés, jupes sur les bogies,
// rivets, fentes de vision. Avant vers +z. Le jeu met chaque voiture à 2,3 rayons de long (la locomotive ≈ 2,2
// cases, un wagon ≈ 1,8) : les longueurs ci-dessous gardent ce rapport, comme les attelages entre voitures.
import type { Model, Part, Vec3 } from "./types.ts";
import { bogie } from "./vehicles.ts";

/** Pièce placée le long d'un axe incliné de `elev` degrés (canon relevé), à `d` de `base`. */
function incl(base: Vec3, elev: number, d: number, p: Part): Part {
  const a = (elev * Math.PI) / 180;
  const r = p.rot ?? [0, 0, 0];
  const pos: Vec3 = [base[0], +(base[1] + Math.sin(a) * d).toFixed(3), +(base[2] + Math.cos(a) * d).toFixed(3)];
  return { ...p, pos, rot: [r[0] - elev, r[1], r[2]] };
}

/** Profil (rayon, longueur) d'un fût : culasse, fût, frein de bouche. */
function fut(r: number, l: number): [number, number][] {
  const q = (v: number) => +v.toFixed(3);
  return [[0, 0], [q(r * 1.5), 0], [q(r * 1.5), q(l * 0.08)], [q(r), q(l * 0.12)], [q(r), q(l * 0.86)], [q(r * 1.45), q(l * 0.88)], [q(r * 1.45), q(l)], [0, q(l)]];
}

/** Châssis commun d'une voiture de longueur `len` : longeron noir, plancher sombre, deux bogies sous jupes blindées,
 * tampons et attelages aux deux bouts. */
function chassis(len: number, bz: number): Part[] {
  const h = len / 2;
  return [
    { shape: "box", size: [0.4, 0.08, len - 0.1], pos: [0, 0.16, 0], color: "black" },
    { shape: "bevel", size: [0.86, 0.12, len - 0.16], pos: [0, 0.25, 0], bevel: 0.03, color: "dark" },
    ...bogie(bz),
    ...bogie(-bz),
    // jupes blindées sur les bogies, rivets
    { shape: "box", size: [0.035, 0.2, len - 0.5], pos: [0.45, 0.3, 0], color: "metal", mirror: true },
    ...[-0.36, -0.12, 0.12, 0.36].map((k): Part => ({ shape: "box", size: [0.02, 0.025, 0.025], pos: [0.47, 0.36, +(k * (len - 0.6)).toFixed(3)], color: "steel", mirror: true, fine: true })),
    // attelages et tampons
    { shape: "box", size: [0.12, 0.08, 0.12], pos: [0, 0.24, h - 0.03], color: "dark" },
    { shape: "box", size: [0.12, 0.08, 0.12], pos: [0, 0.24, -h + 0.03], color: "dark" },
    { shape: "cylinder", sides: 6, radius: 0.045, height: 0.06, pos: [0.26, 0.28, h - 0.05], rot: [90, 0, 0], color: "steel", mirror: true, fine: true },
    { shape: "cylinder", sides: 6, radius: 0.045, height: 0.06, pos: [0.26, 0.28, -h + 0.05], rot: [90, 0, 0], color: "steel", mirror: true, fine: true },
  ];
}

/** Caisse blindée d'un wagon (longueur `len`) : flancs à pans inclinés, bord supérieur d'équipe, filet cyan. */
function caisse(len: number, top: number): Part[] {
  return [
    { shape: "extrude", profile: [[-0.42, 0.3], [0.42, 0.3], [0.44, 0.5], [0.36, top], [-0.36, top], [-0.44, 0.5]], depth: len - 0.3, bevel: 0.03, color: "dark" },
    { shape: "extrude", profile: [[-0.37, top - 0.04], [0.37, top - 0.04], [0.34, top + 0.04], [-0.34, top + 0.04]], depth: len - 0.36, bevel: 0.015, color: "faction" },
    { shape: "box", size: [0.02, 0.03, len - 0.5], pos: [0.435, 0.52, 0], color: "glow", mirror: true },
    { shape: "box", size: [0.03, 0.05, 0.03], pos: [0.3, 0.55, len / 2 - 0.16], color: "amber", mirror: true },
    { shape: "box", size: [0.03, 0.05, 0.03], pos: [0.3, 0.55, -len / 2 + 0.16], color: "amber", mirror: true },
  ];
}

// locomotive blindée : longue caisse d'équipe à capot incliné et étrave de danger, casemate centrale à pans,
// cabine à fentes de vision cyan, ventilateurs et échappements ; mitrailleuse de défense sur tourelleau (pivot)
const LOCO_LEN = 4.3;
const armored_loco: Model = {
  parts: [
    ...chassis(LOCO_LEN, 1.35),
    // caisse à capot incliné vers l'avant, étrave
    { shape: "extrude", profile: [[-2.05, 0.3], [1.85, 0.3], [2.12, 0.44], [2.12, 0.56], [1.72, 0.88], [-1.95, 0.88], [-2.08, 0.7]], depth: 0.84, bevel: 0.04, rot: [0, -90, 0], color: "faction" },
    { shape: "extrude", profile: [[1.9, 0.18], [2.2, 0.22], [2.2, 0.36], [1.92, 0.42]], depth: 0.7, bevel: 0.02, rot: [0, -90, 0], color: "hazard" },
    ...[-0.2, 0.0, 0.2].map((x): Part => ({ shape: "box", size: [0.02, 0.2, 0.05], pos: [x, 0.3, 2.13], rot: [-20, 0, 0], color: "black", fine: true })),
    // phares et filets
    { shape: "box", size: [0.12, 0.08, 0.04], pos: [0.28, 0.52, 2.12], color: "glow", mirror: true },
    { shape: "box", size: [0.02, 0.03, 3.6], pos: [0.425, 0.62, -0.1], color: "glow", mirror: true },
    // casemate à pans inclinés (plaques de blindage), rivets
    { shape: "extrude", profile: [[-0.42, 0.86], [0.42, 0.86], [0.32, 1.14], [-0.32, 1.14]], depth: 2.2, bevel: 0.03, pos: [0, 0, -0.55], color: "dark" },
    ...[-1.45, -0.95, -0.45, 0.05, 0.45].map((z): Part => ({ shape: "box", size: [0.015, 0.02, 0.02], pos: [0.39, 0.97, z], rot: [0, 0, 20], color: "steel", mirror: true, fine: true })),
    // grilles de ventilation et ventilateurs du capot avant
    { shape: "box", size: [0.5, 0.02, 0.6], pos: [0, 0.89, 1.05], color: "black" },
    { shape: "cylinder", sides: 12, radius: 0.15, height: 0.04, pos: [0, 0.9, 1.5], color: "dark" },
    { shape: "box", size: [0.26, 0.012, 0.03], pos: [0, 0.925, 1.5], color: "black", fine: true },
    // cabine blindée à l'avant de la casemate : fentes de vision
    { shape: "bevel", size: [0.66, 0.24, 0.6], pos: [0, 1.25, 0.25], bevel: 0.05, color: "light" },
    { shape: "box", size: [0.5, 0.04, 0.02], pos: [0, 1.28, 0.56], color: "glass" },
    { shape: "box", size: [0.02, 0.04, 0.36], pos: [0.335, 1.28, 0.25], color: "glass", mirror: true },
    { shape: "sphere", radius: 0.03, pos: [0.22, 1.39, 0.25], color: "amber" },
    // échappements jumelés à l'arrière
    { shape: "cylinder", sides: 6, radius: 0.05, height: 0.3, pos: [0.14, 1.25, -1.45], color: "steel", mirror: true },
    { shape: "cylinder", sides: 6, radius: 0.065, height: 0.04, pos: [0.14, 1.41, -1.45], color: "black", mirror: true, fine: true },
    // tourelleau de défense rapprochée (pivot) et mitrailleuse
    { shape: "cylinder", sides: 8, radius: 0.2, height: 0.12, bevel: 0.02, pos: [0, 1.2, -0.75], color: "steel", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.17, 0], [0.17, 0], [0.13, 0.16], [-0.13, 0.16]], depth: 0.34, bevel: 0.02, pos: [0, 1.26, -0.75], color: "faction", parent: "tourelle" },
    { shape: "cylinder", sides: 6, radius: 0.025, height: 0.5, pos: [0, 1.34, -0.42], rot: [90, 0, 0], color: "steel", parent: "tourelle" },
    { shape: "box", size: [0.06, 0.06, 0.12], pos: [0.1, 1.36, -0.66], color: "dark", parent: "tourelle", fine: true },
  ],
};

// wagon antiaérien : caisse blindée basse, plateforme à couronne d'acier (pivot) portant une tourelle à pans,
// deux nacelles de canons jumelés relevés, radar de conduite de tir ; caisses de munitions aux bouts
const WAGON_LEN = 3.6;
const FLAK_BASE: Vec3 = [0.3, 1.02, 0];
const flak_wagon: Model = {
  parts: [
    ...chassis(WAGON_LEN, 1.1),
    ...caisse(WAGON_LEN, 0.72),
    // caisses de munitions aux deux bouts du plancher
    ...[1.25, -1.25].flatMap((z): Part[] => [
      { shape: "bevel", size: [0.62, 0.18, 0.42], pos: [0, 0.84, z], bevel: 0.03, color: "hazard" },
      { shape: "box", size: [0.63, 0.02, 0.05], pos: [0, 0.86, z], color: "dark", fine: true },
    ]),
    // couronne et tourelle (pivot)
    { shape: "cylinder", sides: 12, radius: 0.4, height: 0.12, bevel: 0.02, pos: [0, 0.82, 0], color: "steel", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.28, -0.34], [0.28, -0.34], [0.34, -0.26], [0.34, 0.2], [0.22, 0.34], [-0.22, 0.34], [-0.34, 0.2], [-0.34, -0.26]], depth: 0.34, bevel: 0.04, pos: [0, 1.04, 0], rot: [90, 0, 0], color: "faction", parent: "tourelle" },
    { shape: "box", size: [0.3, 0.05, 0.03], pos: [0, 1.06, 0.33], color: "glow", parent: "tourelle" },
    { shape: "box", size: [0.12, 0.06, 0.02], pos: [-0.1, 1.24, 0.2], color: "glass", parent: "tourelle" },
    // radar de conduite de tir : mât et antenne plate
    { shape: "cylinder", sides: 6, radius: 0.025, height: 0.36, pos: [0, 1.38, -0.24], color: "steel", parent: "tourelle", fine: true },
    { shape: "box", size: [0.36, 0.16, 0.03], pos: [0, 1.58, -0.24], rot: [-15, 0, 0], color: "light", parent: "tourelle" },
    // nacelles relevées, canons jumelés, cache-flammes
    incl(FLAK_BASE, 38, 0.05, { shape: "bevel", size: [0.2, 0.26, 0.6], bevel: 0.05, color: "light", mirror: true, parent: "tourelle" }),
    incl([0.25, 1.06, 0], 38, 0.75, { shape: "cylinder", sides: 8, radius: 0.035, height: 1.05, rot: [90, 0, 0], color: "steel", mirror: true, parent: "tourelle" }),
    incl([0.35, 1.06, 0], 38, 0.75, { shape: "cylinder", sides: 8, radius: 0.035, height: 1.05, rot: [90, 0, 0], color: "steel", mirror: true, parent: "tourelle" }),
    incl([0.25, 1.06, 0], 38, 1.25, { shape: "cylinder", sides: 8, radius: 0.052, height: 0.12, rot: [90, 0, 0], color: "dark", mirror: true, parent: "tourelle", fine: true }),
    incl([0.35, 1.06, 0], 38, 1.25, { shape: "cylinder", sides: 8, radius: 0.052, height: 0.12, rot: [90, 0, 0], color: "dark", mirror: true, parent: "tourelle", fine: true }),
  ],
};

// wagon canon : caisse blindée haute, casemate tournante à pans (pivot) d'équipe, long obusier d'acier à frein de
// bouche et manchon de recul, filet cyan sur le fût ; bêches de calage repliées le long de la caisse
const GUN_PIVOT: Vec3 = [0, 1.12, -0.35];
const gun_wagon: Model = {
  parts: [
    ...chassis(WAGON_LEN, 1.1),
    ...caisse(WAGON_LEN, 0.8),
    ...[1.05, -1.05].map((z): Part => ({ shape: "box", size: [0.05, 0.1, 0.5], pos: [0.47, 0.6, z], color: "hazard", mirror: true })),
    // couronne et casemate tournante
    { shape: "cylinder", sides: 12, radius: 0.42, height: 0.1, bevel: 0.02, pos: [0, 0.88, -0.35], color: "steel", pivot: "tourelle" },
    { shape: "extrude", profile: [[-0.4, 0.92], [0.4, 0.92], [0.4, 1.12], [0.3, 1.3], [-0.3, 1.3], [-0.4, 1.12]], depth: 1.1, bevel: 0.04, pos: [0, 0, -0.45], color: "faction", parent: "tourelle" },
    { shape: "box", size: [0.62, 0.03, 0.7], pos: [0, 1.31, -0.5], color: "dark", parent: "tourelle" },
    { shape: "cylinder", sides: 10, radius: 0.1, height: 0.04, pos: [-0.15, 1.34, -0.7], color: "light", parent: "tourelle" },
    { shape: "box", size: [0.4, 0.04, 0.02], pos: [0, 1.04, 0.105], color: "glow", parent: "tourelle" },
    // obusier : mantelet, fût, frein de bouche, manchon de recul, filet cyan
    { shape: "bevel", size: [0.36, 0.3, 0.16], pos: [0, 1.12, 0.17], bevel: 0.04, color: "dark", parent: "tourelle" },
    incl(GUN_PIVOT, 10, 0.5, { shape: "lathe", sides: 10, rot: [90, 0, 0], color: "steel", parent: "tourelle", profile: fut(0.075, 1.6) }),
    incl(GUN_PIVOT, 10, 0.95, { shape: "cylinder", sides: 10, radius: 0.11, height: 0.4, rot: [90, 0, 0], color: "steel", parent: "tourelle" }),
    incl([0, 1.2, -0.35], 10, 1.4, { shape: "box", size: [0.016, 0.012, 0.7], color: "glow", parent: "tourelle", fine: true }),
  ],
};

export const TRAINS_BLINDES: Record<string, Model> = { armored_loco, flak_wagon, gun_wagon };
