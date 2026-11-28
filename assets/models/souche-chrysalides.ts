// Chrysalides de la Souche : cocons de la métamorphose (voir sim/src/metamorphose.rs et docs/spec/races.md,
// Métamorphose).
//
// Une chrysalide se distingue d'un œuf au premier coup d'œil : elle est haute et fuselée (deux fois et demie plus
// haute que large, l'œuf est trapu), annelée comme une nymphe, ceinte de fils de soie pâle qui s'enroulent en
// spirale, et plantée droite dans un tertre d'où partent des racines-ancres. Comme l'œuf, elle s'ouvre par le haut :
// une coupe basse reste au sol, quatre valves articulées sur la ceinture (pivots « dep|… », avancement 1 fermée,
// 0,4 ouverte, 0 affaissée) laissent sortir la forme supérieure. Entre les valves, des fentes de sève vert acide
// laissent voir le cœur lumineux ; le jeu fait battre la chrysalide de plus en plus vite à mesure qu'elle mûrit
// (render/eggAnim.ts, chrysalisPose). La couleur du joueur est sur la ceinture et l'arête de chaque valve.
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { vivants } from "./souche.ts";

const D = Math.PI / 180;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;
/** Point sur un cercle horizontal : angle `a` en degrés (0 : vers +z, 90 : vers +x). */
const pol = (r: number, a: number, y: number): Vec3 => [r3(r * Math.sin(a * D)), r3(y), r3(r * Math.cos(a * D))];

/** Hauteur de la ceinture (charnière des valves) et rayon à cette hauteur. */
const BELT_Y = 0.34;
const BELT_R = 0.31;
/** Profil (rayon, hauteur) : la coupe, du tertre à la ceinture, puis une valve jusqu'à la pointe. */
const COUPE: [number, number][] = [[0, 0.02], [0.16, 0.05], [0.26, 0.15], [0.3, 0.26], [BELT_R, BELT_Y]];
const VALVE: [number, number][] = [[BELT_R, BELT_Y], [0.335, 0.52], [0.33, 0.74], [0.3, 0.96], [0.245, 1.16], [0.17, 1.33], [0.08, 1.46], [0, 1.52]];
/** Rayon du fuseau à la hauteur `y` (interpolé sur le profil de la valve). */
function rayon(y: number): number {
  for (let i = 1; i < VALVE.length; i++) {
    const [r0, y0] = VALVE[i - 1];
    const [r1, y1] = VALVE[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 0;
}
/** Point à la surface du fuseau, `e` au-dessus de la peau. */
const peau = (a: number, y: number, e: number): Vec3 => pol(rayon(y) + e, a, y);
/** Face intérieure d'une paroi : le même profil rentré de `e`, parcouru de haut en bas. */
const dedans = (p: [number, number][], e: number): [number, number][] => p.map(([r, y]): [number, number] => [r3(Math.max(0, r - e)), r3(y)]).reverse();

/** Ouverture d'une valve (degrés) : rabattue vers l'extérieur pour laisser sortir la forme supérieure, puis affaissée. */
const OUVRE = 80;
const FANE = 40;
/** Largeur d'une valve (degrés) : les fentes entre elles laissent voir le cœur. */
const ARC = 86;

/**
 * Valve centrée sur l'angle `a` (0, 90, 180 ou 270). Sa première pièce, la charnière, donne l'origine du pivot.
 * Anneaux de nymphe en relief, deux fils de soie qui la traversent en biais, arête à la couleur du joueur.
 */
function valve(i: number, a: number, coque: ColorName, soie: ColorName, epines: boolean): Part[] {
  const [axe, sens] = ([["x", 1], ["z", -1], ["x", -1], ["z", 1]] as const)[i];
  const nom = `dep|r:${axe},${sens * OUVRE}:0.4:1|r:${axe},${sens * FANE}:0:0.4#valve${i}`;
  const rot: Vec3 = [0, a - ARC / 2, 0];
  const parts: Part[] = [
    { shape: "box", size: [0.07, 0.07, 0.07], pos: pol(BELT_R, a, BELT_Y), rot: [0, a, 0], color: "dry", pivot: nom },
    { shape: "lathe", profile: VALVE, arc: ARC, sides: 6, rot, color: coque, parent: nom },
    { shape: "lathe", profile: dedans(VALVE, 0.03), arc: ARC, sides: 6, rot, color: "rust", parent: nom },
    // arête à la couleur du joueur, de la ceinture vers la pointe
    { shape: "tube", radius: 0.024, sides: 4, path: [0.4, 0.7, 1.0, 1.25].map((y) => peau(a, y, 0.012)), bend: 0, color: "faction", parent: nom },
    // fente luisante entre deux valves
    { shape: "tube", radius: 0.016, sides: 3, path: [0.38, 0.6, 0.85, 1.1, 1.32, 1.47].map((y) => peau(a - ARC / 2 - 1, y, -0.008)), bend: 0, color: "acid", parent: nom, fine: true },
  ];
  // anneaux de nymphe : bourrelets en travers de la valve
  for (const y of [0.56, 0.8, 1.04, 1.25]) {
    parts.push({ shape: "tube", radius: 0.022, sides: 4, path: [-34, -12, 12, 34].map((d) => peau(a + d, y, 0.004)), bend: 0, color: coque === "black" ? "dry" : "wood", parent: nom, fine: y > 1.2 });
  }
  // fils de soie en biais : ils s'enroulent en spirale d'une valve à l'autre
  parts.push({ shape: "tube", radius: 0.017, sides: 3, path: [0, 1, 2, 3, 4].map((k) => peau(a - 40 + k * 20, 0.42 + k * 0.17, 0.02)), bend: 0, color: soie, parent: nom });
  parts.push({ shape: "tube", radius: 0.013, sides: 3, path: [0, 1, 2, 3].map((k) => peau(a - 38 + k * 25, 0.9 + k * 0.13, 0.018)), bend: 0, color: soie, parent: nom, fine: true });
  if (epines) {
    // grande chrysalide : épines d'os couchées vers le haut
    for (const y of [0.66, 1.0]) parts.push({ shape: "cone", radius: 0.035, height: 0.16, sides: 4, pos: peau(a, y, 0.03), rot: [r3(Math.cos(a * D) * 55), 0, r3(-Math.sin(a * D) * 55)], color: "dry", parent: nom });
  }
  return parts;
}

/** Racine-ancre qui plante la chrysalide dans son tertre. */
const ancre = (a: number): Part => ({ shape: "tube", radius: 0.034, sides: 4, path: [pol(0.22, a, 0.12), pol(0.38, a + 10, 0.07), pol(0.5, a + 4, -0.02)], bend: 0, color: "wood", fine: true });

/** Chrysalide. `coque` : couleur des valves ; `soie` : couleur des fils ; `epines` : épines d'os (grande). */
function chrysalide(coque: ColorName, soie: ColorName, epines: boolean): Model {
  const parts: Part[] = [
    // tertre de terre retournée
    { shape: "lathe", profile: [[0, 0.06], [0.3, 0.06], [0.44, 0.03], [0.5, -0.02]], sides: 10, color: "wood" },
    // coupe et ceinture à la couleur du joueur
    { shape: "lathe", profile: COUPE, sides: 12, color: coque },
    { shape: "torus", radius: BELT_R + 0.01, tube: 0.032, sides: 12, pos: [0, BELT_Y, 0], color: "faction" },
    // cœur lumineux : la forme supérieure qui mûrit ; à l'éclosion il se retire au fond de la coque
    { shape: "sphere", radius: 0.24, detail: 0, smooth: true, pos: [0, 0.8, 0], scale: [1, 2.3, 1], color: "acid", pivot: "dep|t:0,-0.9,0:0.3:0.4#coeur" },
    ...[15, 105, 195, 285].map(ancre),
  ];
  for (let i = 0; i < 4; i++) parts.push(...valve(i, i * 90, coque, soie, epines));
  return { parts };
}

export const SOUCHE_CHRYSALIS_MODELS: Record<string, Model> = vivants({
  chrysalis: chrysalide("rust", "dry", false),
  chrysalis_l: chrysalide("black", "dry", true),
});
