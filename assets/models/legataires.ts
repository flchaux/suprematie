// Les Anciens (voir docs/propositions/anciens.md) : la Cité, ses hangars, le collecteur, la Pointe et la navette.
// Héritiers d'un peuple savant : métal gris très clair, poli, en plaques hexagonales minces ; des filets lumineux cyan
// courent le long des joints ; la couleur du joueur ne fait qu'un liseré. Rien de rouillé, peu de pièces apparentes.
// Beaucoup de verre : façades vitrées à meneaux minces, fenêtres allumées. Jeu de matières « legat » (métal et verre
// polis, presque des miroirs).
// Tous leurs vaisseaux volent par antigravité : pas d'ailes ni de tuyères, des anneaux et des disques émetteurs.
// La Cité : un cœur hexagonal portant une haute flèche à étages, six aiguilles et des gradins. Elle commence ainsi,
// sans extension. Ses extensions (ameliorations/table.rs, emplacement « extensions », 36 stades en chaîne) la font
// grandir d'une passerelle et d'une dalle par stade : trois rangs sur six grandes branches, puis trois rangs sur six
// branches intermédiaires (règle de placement : `extPlace`). Ses évolutions (même table, emplacements défense,
// capteurs, structure) ajoutent des pièces sur le cœur, sans ajouter de section : pivots « si:clé#fixe_… ».
// Repère : +x à droite, +y en haut, +z vers l'avant ; le jeu met chaque modèle à la taille de son unité ou de son emprise.
import type { Model, Part } from "./types.ts";
import { LEGAT_ANNEAUX_MODELS, LEGAT_COMBAT_MODELS } from "./legataires_unites.ts";
import { LEGAT_OUTPOST_BUILDING_MODELS, LEGAT_OUTPOST_UNIT_MODELS } from "./legataires_avant_postes.ts";

/** Pièce posée sur +z, répétée en tournant autour de l'axe du modèle (six branches : une par côté du cœur). */
const autour = (p: Part, count = 6, start = 30): Part => ({ ...p, repeat: { count, turn: 360 / count, start } });
/** `count` copies de `p` en cercle de rayon `r` autour du point (0, y, `z`), chacune tournée face au dehors. */
function cercle(p: Part, count: number, r: number, y: number, z: number, start = 0): Part[] {
  return Array.from({ length: count }, (_, i) => {
    const a = start + (i * 360) / count;
    const t = (a * Math.PI) / 180;
    return { ...p, pos: [r * Math.sin(t), y, z + r * Math.cos(t)], rot: [0, a, 0] };
  });
}

/**
 * Façade vitrée en anneau de rayon `r` autour de (0, `y`, `z`) (centre de la bande, hauteur `h`) : `count` meneaux
 * minces, un plancher par étage de hauteur `etage` environ, et des fenêtres allumées, une vitre sur trois en
 * quinconce d'un étage à l'autre. Le verre lui-même est une autre pièce. Tout est fin : la vue de loin garde le verre seul.
 */
function facade(r: number, y: number, h: number, z: number, count: number, etage: number): Part[] {
  const floors = Math.max(1, Math.round(h / etage));
  const fh = h / floors;
  const pane = (2 * Math.PI * r) / count;
  // plancher à 12 côtés, tangent au cercle du verre (sinon il rentre dans le verre entre deux sommets)
  const ring = (r + 0.003) / Math.cos(Math.PI / 12);
  const out: Part[] = cercle({ shape: "box", size: [0.006, h, 0.008], color: "steel", fine: true }, count, r + 0.002, y, z);
  for (let i = 1; i < floors; i++) {
    out.push({ shape: "cylinder", sides: 12, radius: ring, height: 0.005, pos: [0, y - h / 2 + i * fh, z], color: "steel", fine: true });
  }
  for (let i = 0; i < floors; i++) {
    const lit = cercle({ shape: "box", size: [pane * 0.55, fh * 0.5, 0.004], color: "glow", fine: true }, count, r + 0.001, y - h / 2 + (i + 0.5) * fh, z, 180 / count);
    out.push(...lit.filter((_, j) => (j + i * 2) % 3 === 0));
  }
  return out;
}

/** Cœur : rayon (hexagone pointe vers +z, côtés plats face aux branches) et hauteur du dessus. */
const COEUR_R = 1;
const COEUR_Y = 0.42;
/** Branches : longueur entre le bord du cœur et celui de la dalle du bout, largeur, hauteur du tablier. */
const BRANCHE_L = 0.6;
const BRANCHE_W = 0.26;
const BRANCHE_Y = 0.36;
/** Dalles du bout des branches : rayon, hauteur du dessus, distance de leur centre au centre de la Cité. */
const DALLE_R = 0.66;
export const DALLE_Y = 0.36;
const COS30 = Math.cos(Math.PI / 6);
const BOUT = COEUR_R * COS30 + BRANCHE_L + DALLE_R * COS30;

/** Dalle hexagonale mince : plaque, sous-face effilée, liseré du joueur, filet lumineux, terrasse. `y` : dessus. */
function dalle(z: number, y: number, r: number): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: r * 0.98, radiusTop: r * 0.95, height: 0.07, pos: [0, y - 0.035, z], bevel: 0.015, color: "light" },
    { shape: "cylinder", sides: 6, radius: r * 0.7, radiusTop: r * 0.96, height: 0.09, pos: [0, y - 0.115, z], color: "steel" },
    { shape: "cylinder", sides: 6, radius: r, height: 0.014, pos: [0, y - 0.07, z], color: "faction" },
    { shape: "torus", sides: 6, radius: r * 0.82, tube: 0.007, pos: [0, y + 0.003, z], color: "glow", fine: true },
    { shape: "cylinder", sides: 6, radius: r * 0.56, radiusTop: r * 0.55, height: 0.025, pos: [0, y + 0.012, z], rot: [0, 30, 0], color: "light", fine: true },
    { shape: "cylinder", sides: 6, radius: r * 0.975, radiusTop: r * 0.955, height: 0.03, pos: [0, y - 0.035, z], color: "vitre", fine: true },
  ];
}

/** Tour vitrée basse d'une dalle du bout, posée sur le dessus `y`, au centre `z`. */
function tourVitree(z: number, y: number): Part[] {
  return [
    { shape: "lathe", sides: 16, pos: [0, y, z], color: "light", profile: [[0, 0], [0.2, 0], [0.19, 0.05], [0.14, 0.08], [0.125, 0.42], [0.16, 0.48], [0.16, 0.53], [0.11, 0.6], [0.1, 0.86], [0.13, 0.92], [0.08, 1.0], [0.03, 1.14], [0, 1.18]] },
    { shape: "cylinder", sides: 16, radius: 0.132, height: 0.3, pos: [0, y + 0.26, z], color: "vitre" },
    { shape: "cylinder", sides: 16, radius: 0.108, height: 0.24, pos: [0, y + 0.73, z], color: "vitre" },
    { shape: "torus", sides: 16, radius: 0.16, tube: 0.01, pos: [0, y + 0.505, z], color: "glow" },
    // tête de la tourelle : couronne qui tourne autour de la tour, deux canons vers sa cible (pivot « tete »)
    { shape: "cylinder", sides: 16, radius: 0.185, height: 0.07, pos: [0, y + 0.62, z], bevel: 0.01, color: "steel", pivot: "tete" },
    { shape: "box", size: [0.15, 0.08, 0.12], pos: [0, y + 0.62, z + 0.2], bevel: 0.012, color: "light", pivot: "tete" },
    ...[-1, 1].map((sx): Part => ({ shape: "cylinder", sides: 8, radius: 0.018, height: 0.3, pos: [sx * 0.04, y + 0.63, z + 0.4], rot: [90, 0, 0], color: "steel", pivot: "tete" })),
    ...[-1, 1].map((sx): Part => ({ shape: "sphere", radius: 0.022, pos: [sx * 0.04, y + 0.63, z + 0.55], color: "glow", fine: true, pivot: "tete" })),
    ...facade(0.132, y + 0.26, 0.3, z, 8, 0.1),
    ...facade(0.108, y + 0.73, 0.24, z, 6, 0.12),
    { shape: "cylinder", sides: 6, radius: 0.007, height: 0.2, pos: [0, y + 1.26, z], color: "steel", fine: true },
    { shape: "sphere", radius: 0.022, detail: 1, pos: [0, y + 1.37, z], color: "glow" },
    // deux tourelles basses de part et d'autre
    ...[-1, 1].map((sx): Part => ({ shape: "lathe", sides: 10, pos: [sx * 0.36, y, z + 0.18], color: "light", fine: true, profile: [[0, 0], [0.075, 0], [0.07, 0.26], [0.09, 0.3], [0.05, 0.37], [0.012, 0.46], [0, 0.47]] })),
    ...[-1, 1].map((sx): Part => ({ shape: "cylinder", sides: 10, radius: 0.073, height: 0.05, pos: [sx * 0.36, y + 0.2, z + 0.18], color: "vitre", fine: true })),
  ];
}

/** Hall à coupole d'une dalle du bout : socle à gradins, bandeau vitré, coupole, colonnade. */
function hall(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: 0.42, radiusTop: 0.4, height: 0.1, pos: [0, y + 0.05, z], bevel: 0.012, color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.34, height: 0.09, pos: [0, y + 0.145, z], color: "vitre" },
    ...cercle({ shape: "box", size: [0.006, 0.09, 0.008], color: "steel", fine: true }, 12, 0.3, y + 0.145, z),
    { shape: "cylinder", sides: 6, radius: 0.37, radiusTop: 0.33, height: 0.04, pos: [0, y + 0.21, z], color: "light" },
    // coupole de verre, couronne claire au sommet
    { shape: "lathe", sides: 24, pos: [0, y + 0.23, z], color: "vitre", profile: [[0.3, 0], [0.295, 0.05], [0.26, 0.13], [0.2, 0.2], [0.12, 0.245], [0, 0.265]] },
    { shape: "cylinder", sides: 12, radius: 0.07, radiusTop: 0.05, height: 0.03, pos: [0, y + 0.49, z], color: "light", fine: true },
    { shape: "torus", sides: 24, radius: 0.3, tube: 0.008, pos: [0, y + 0.235, z], color: "glow", fine: true },
    ...cercle({ shape: "cylinder", sides: 6, radius: 0.014, height: 0.11, color: "light", fine: true }, 12, 0.38, y + 0.155, z),
  ];
}

/** Petit pavillon le long d'une passerelle, à la distance `z` du centre. */
function pavillon(z: number, sx: number): Part[] {
  return [
    { shape: "box", size: [0.13, 0.07, 0.24], pos: [sx * 0.07, BRANCHE_Y + 0.035, z], bevel: 0.015, color: "light", fine: true },
    { shape: "box", size: [0.135, 0.022, 0.2], pos: [sx * 0.07, BRANCHE_Y + 0.05, z], color: "vitre", fine: true },
  ];
}

/** Aiguilles du cœur : distance au centre, et sommet de trois d'entre elles (canon contre le sol, tiré par chacune à son tour). */
const AIGUILLE_R = 0.58;
const AIGUILLES: [number, number, number][] = [30, 150, 270].map((a) => [AIGUILLE_R * Math.sin((a * Math.PI) / 180), COEUR_Y + 0.74, AIGUILLE_R * Math.cos((a * Math.PI) / 180)]);

/**
 * Croissance (ameliorations/table.rs, emplacement « extensions », stades 1 à 36 en chaîne). Six cercles de six stades,
 * chacun dans l'ordre avant, arrière, droite, gauche, puis les deux dernières directions :
 * - cercles 1 à 3 : les six grandes branches, qui partent des côtés plats du cœur. Le cercle 1 pose la passerelle et
 *   la grande dalle du premier rang, les cercles 2 et 3 prolongent la branche d'une passerelle et d'une dalle plus petite ;
 * - cercles 4 à 6 : six branches intermédiaires, qui partent des coins du cœur, à mi-chemin entre deux grandes branches.
 *   Leurs dalles sont à mi-distance entre deux rangs des grandes branches (la troisième, un demi-pas au-delà du dernier
 *   rang) : elles tombent dans les vides, sans toucher les voisines.
 * Il n'y a pas de quatrième rang. Le stade n montre les dalles 1 à n : la dalle k se voit dès le stade k
 * (pivot « si:cite_extk+…+cite_ext36 »). La dalle pousse vide. Le joueur y bâtit ensuite des hangars, une tourelle
 * ou un laboratoire (sim legataires/batiments.rs) : chaque bâtiment possible est une pièce à part, montrée seulement
 * s'il est bâti sur cette dalle (pivot « si:dallek_h », « _d » ou « _s », voir `slotKey` et le tampon de rendu,
 * CITE_VIEW_FLAG de packages/shared/src/render.ts).
 */
const EXT_L = 0.35;
const EXT_R = 0.5;
const STAGES = 36;
/** Angle (degrés autour de l'axe) des grandes branches, dans l'ordre des stades d'un cercle. */
const EXT_ANGLES = [30, 210, 90, 270, 150, 330];
/** Rayon de la dalle d'un rang de grande branche (1 à 3) : la première est la grande dalle du bout. */
const rayonRang = (r: number): number => (r === 1 ? DALLE_R : EXT_R);
/** Centre de la dalle du rang `r` (1 à 3) d'une grande branche (distance au centre de la Cité). */
function rangMain(r: number): number {
  let c = BOUT;
  for (let i = 2; i <= r; i++) c += rayonRang(i - 1) * COS30 + EXT_L + EXT_R * COS30;
  return c;
}
/** Centre de la dalle du rang `r` (1 à 3) d'une branche intermédiaire : à mi-distance entre deux rangs voisins. */
const rangInter = (r: number): number => (r < 3 ? (rangMain(r) + rangMain(r + 1)) / 2 : rangMain(3) + (rangMain(3) - rangMain(2)) / 2);

/** Place de la dalle du stade `n` (1 à 36). */
export interface ExtPlace {
  /** Angle de sa branche (degrés autour de l'axe, 0 vers +z). */
  angle: number;
  /** Distance de son centre au centre de la Cité, et son rayon. */
  dist: number;
  radius: number;
  /** Rang sur la branche (1 à 3), et branche intermédiaire ou non. */
  rank: number;
  inter: boolean;
  /** Début de sa passerelle (bord du cœur ou de la dalle précédente sur la branche). */
  from: number;
}

/** Règle de placement des dalles de croissance (voir le commentaire de la croissance). */
export function extPlace(n: number): ExtPlace {
  const k = (n - 1) % 6;
  const ring = Math.floor((n - 1) / 6) + 1;
  const inter = ring > 3;
  const rank = inter ? ring - 3 : ring;
  const radius = inter ? EXT_R : rayonRang(rank);
  const dist = inter ? rangInter(rank) : rangMain(rank);
  let from: number;
  if (inter) from = rank === 1 ? COEUR_R : rangInter(rank - 1) + EXT_R * COS30;
  else from = rank === 1 ? COEUR_R * COS30 : rangMain(rank - 1) + rayonRang(rank - 1) * COS30;
  return { angle: EXT_ANGLES[k] - (inter ? 30 : 0), dist, radius, rank, inter, from };
}

/**
 * Bâtiments d'une dalle, dans l'ordre de la simulation (1 hangars, 2 défense, 3 savoir, 4 réacteur, 5 silo de masse,
 * 6 antiaérien, 7 forge à drones, 8 anneaux, 9 dock amiral, 10 canon à longue portée, 11 brûleur de masse,
 * 12 synthétiseur de masse) : lettre de leur clé (CITE_SLOT_LETTERS du code partagé).
 */
const SLOT_LETTERS = "hdsrmafnqcby";
/** Clé de condition du bâtiment `kind` (1 à 12) sur la dalle du stade `n` : « dalle7_d ». */
export const slotKey = (n: number, kind: number): string => `dalle${n}_${SLOT_LETTERS[kind - 1]}`;

/**
 * Contour (x, y) d'une voûte en arc brisé (ogive) posée sur y = 0 : demi-largeur `hw` au pied, hauteur `hh` à la
 * pointe, flancs verticaux au pied. `t` > 0 : arc seul, d'épaisseur `t` vers le dehors (nervure, cadre) ; sinon la
 * voûte pleine. `n` : points par flanc.
 */
function voute(hw: number, hh: number, t = 0, n = 7): [number, number][] {
  const r = (hw * hw + hh * hh) / (2 * hw);
  const c = hw - r; // centre de l'arc du flanc droit, en x (au-delà de l'axe : la pointe)
  const flanc = (rr: number): [number, number][] => {
    const top = Math.acos(-c / rr);
    const right = Array.from({ length: n + 1 }, (_, i): [number, number] => [c + rr * Math.cos((i * top) / n), rr * Math.sin((i * top) / n)]);
    right[n][0] = 0;
    return [...right, ...right.slice(0, n).reverse().map(([x, y]): [number, number] => [-x, y])];
  };
  return t > 0 ? [...flanc(r + t), ...flanc(r).reverse()] : flanc(r);
}

/**
 * Hangars d'une dalle d'extension : nef à trois voûtes emboîtées qui baissent vers l'arrière (joints lumineux), baie
 * vitrée cerclée de lumière ouverte vers le bout de la dalle (+z), sas latéral, mât de contrôle, et une piste d'envol
 * dont les rails lumineux convergent vers la pointe de la dalle.
 */
function quartierHangars(z: number, y: number): Part[] {
  const s = y + 0.035; // dessus du socle
  // voûtes, de l'avant vers l'arrière : centre en z, profondeur, demi-largeur, hauteur
  const nef: [number, number, number, number][] = [[0.06, 0.16, 0.2, 0.24], [-0.09, 0.16, 0.172, 0.195], [-0.22, 0.12, 0.142, 0.15]];
  const out: Part[] = [
    { shape: "cylinder", sides: 6, radius: 0.38, radiusTop: 0.366, height: 0.035, pos: [0, y + 0.0175, z], bevel: 0.006, color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.383, height: 0.008, pos: [0, y + 0.016, z], color: "faction" },
  ];
  nef.forEach(([cz, d, hw, hh], i) => {
    out.push({ shape: "extrude", profile: voute(hw, hh), depth: d, bevel: 0.008, pos: [0, s, z + cz], color: "light" });
    // arête lumineuse au faîte, nervure d'acier au milieu
    out.push({ shape: "box", size: [0.012, 0.006, d - 0.03], pos: [0, s + hh + 0.002, z + cz], color: "glow", fine: true });
    out.push({ shape: "extrude", profile: voute(hw - 0.002, hh - 0.002, 0.008, 5), depth: 0.014, pos: [0, s, z + cz + (i === 0 ? -0.03 : 0)], color: "steel", fine: true });
    // joint lumineux à la sortie de la voûte de devant
    if (i > 0) out.push({ shape: "extrude", profile: voute(hw - 0.002, hh - 0.002, 0.007, 5), depth: 0.01, pos: [0, s, z + cz + d / 2 - 0.016], color: "glow" });
  });
  out.push(
    // baie de devant : cadre d'acier en saillie, liseré lumineux, verre, joint du sas au milieu, seuil lumineux
    { shape: "extrude", profile: voute(0.192, 0.232, 0.02), depth: 0.06, bevel: 0.006, pos: [0, s, z + 0.15], color: "steel" },
    { shape: "extrude", profile: voute(0.172, 0.212), depth: 0.006, pos: [0, s, z + 0.141], color: "glow" },
    { shape: "extrude", profile: voute(0.155, 0.195), depth: 0.006, pos: [0, s, z + 0.143], color: "vitre" },
    { shape: "box", size: [0.008, 0.19, 0.006], pos: [0, s + 0.095, z + 0.147], color: "steel", fine: true },
    ...[-1, 1].map((sx): Part => ({ shape: "box", size: [0.004, 0.14, 0.004], pos: [sx * 0.08, s + 0.07, z + 0.147], color: "steel", fine: true })),
    { shape: "box", size: [0.3, 0.008, 0.012], pos: [0, s + 0.004, z + 0.15], color: "glow" },
    // piste d'envol : plaque, rails lumineux qui convergent vers la pointe, chevrons, feux de bord
    { shape: "box", size: [0.2, 0.006, 0.15], pos: [0, s + 0.003, z + 0.235], color: "light" },
    ...[-1, 1].map((sx): Part => ({ shape: "box", size: [0.01, 0.008, 0.17], pos: [sx * 0.058, s + 0.006, z + 0.235], rot: [0, -sx * 15.5, 0], color: "glow" })),
    ...[0, 1, 2].map((i): Part => ({ shape: "cylinder", sides: 3, radius: 0.022 - i * 0.004, height: 0.004, pos: [0, s + 0.007, z + 0.19 + i * 0.045], color: "glow", fine: true })),
    ...[0, 1, 2].flatMap((i) => [-1, 1].map((sx): Part => ({ shape: "sphere", radius: 0.009, pos: [sx * (0.105 - i * 0.022), s + 0.006, z + 0.17 + i * 0.065], color: "amber", fine: true }))),
    // aileron dorsal sur la voûte arrière, filet lumineux au bord de fuite
    { shape: "extrude", profile: [[0.15, 0], [0.29, 0], [0.29, 0.03], [0.27, 0.085]], depth: 0.012, bevel: 0.003, pos: [0, s + 0.14, z], rot: [0, 90, 0], color: "light" },
    { shape: "box", size: [0.008, 0.07, 0.008], pos: [0, s + 0.19, z - 0.282], rot: [-20, 0, 0], color: "glow", fine: true },
    // sas latéral, à droite : module bas vitré, porte lumineuse
    { shape: "box", size: [0.08, 0.085, 0.12], pos: [0.215, s + 0.0425, z - 0.085], bevel: 0.015, color: "light" },
    { shape: "box", size: [0.084, 0.022, 0.09], pos: [0.215, s + 0.06, z - 0.085], color: "vitre" },
    { shape: "box", size: [0.004, 0.045, 0.03], pos: [0.257, s + 0.023, z - 0.085], color: "glow", fine: true },
    // mât de contrôle, à gauche, feux de balisage
    { shape: "cylinder", sides: 8, radius: 0.022, radiusTop: 0.016, height: 0.05, pos: [-0.2, s + 0.025, z - 0.2], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.007, height: 0.24, pos: [-0.2, s + 0.17, z - 0.2], color: "steel" },
    { shape: "sphere", radius: 0.016, pos: [-0.2, s + 0.295, z - 0.2], color: "glow" },
    { shape: "sphere", radius: 0.01, pos: [-0.2, s + 0.18, z - 0.2], color: "amber", fine: true },
    ...[-1, 1].map((sx): Part => ({ shape: "sphere", radius: 0.011, pos: [sx * 0.2, s + 0.005, z - 0.31], color: "amber", fine: true })),
  );
  return out;
}

/** Tourelle de défense d'une dalle d'extension : fût vitré, tête tournante (pivot « tete », tournée vers la cible de
 * la tourelle), deux canons fins. */
function quartierDefense(z: number, y: number): Part[] {
  return [
    { shape: "lathe", sides: 12, pos: [0, y, z], color: "light", profile: [[0, 0], [0.2, 0], [0.19, 0.04], [0.12, 0.08], [0.11, 0.3], [0.15, 0.34], [0.15, 0.36], [0, 0.36]] },
    { shape: "cylinder", sides: 12, radius: 0.113, height: 0.16, pos: [0, y + 0.18, z], color: "vitre" },
    ...facade(0.113, y + 0.18, 0.16, z, 6, 0.08),
    { shape: "torus", sides: 12, radius: 0.15, tube: 0.008, pos: [0, y + 0.37, z], color: "glow" },
    ...cercle({ shape: "box", size: [0.08, 0.05, 0.03], color: "steel", fine: true }, 3, 0.36, y + 0.025, z, 60),
    // tête : coupole à pans sur l'axe du fût, bloc des canons vers l'avant
    { shape: "lathe", sides: 12, pos: [0, y + 0.36, z], color: "light", pivot: "tete", profile: [[0.15, 0], [0.15, 0.04], [0.1, 0.1], [0, 0.11]] },
    { shape: "box", size: [0.13, 0.06, 0.08], pos: [0, y + 0.4, z + 0.1], bevel: 0.01, color: "steel", pivot: "tete" },
    { shape: "cylinder", sides: 8, radius: 0.016, height: 0.34, pos: [0.04, y + 0.4, z + 0.2], rot: [90, 0, 0], color: "steel", pivot: "tete" },
    { shape: "cylinder", sides: 8, radius: 0.016, height: 0.34, pos: [-0.04, y + 0.4, z + 0.2], rot: [90, 0, 0], color: "steel", pivot: "tete" },
    { shape: "sphere", radius: 0.02, pos: [0.04, y + 0.4, z + 0.37], color: "glow", fine: true, pivot: "tete" },
    { shape: "sphere", radius: 0.02, pos: [-0.04, y + 0.4, z + 0.37], color: "glow", fine: true, pivot: "tete" },
  ];
}

/** Laboratoire d'une dalle d'extension : rotonde vitrée, coupole de verre, aiguille à capteur. */
function quartierSavoir(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 12, radius: 0.27, radiusTop: 0.26, height: 0.05, pos: [0, y + 0.025, z], bevel: 0.01, color: "light" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.12, pos: [0, y + 0.11, z], color: "vitre" },
    ...facade(0.2, y + 0.11, 0.12, z, 12, 0.06),
    { shape: "cylinder", sides: 16, radius: 0.23, radiusTop: 0.21, height: 0.025, pos: [0, y + 0.18, z], color: "light" },
    { shape: "lathe", sides: 20, pos: [0, y + 0.19, z], color: "vitre", profile: [[0.2, 0], [0.19, 0.06], [0.15, 0.12], [0.08, 0.165], [0, 0.18]] },
    { shape: "torus", sides: 20, radius: 0.2, tube: 0.007, pos: [0, y + 0.195, z], color: "glow" },
    { shape: "cylinder", sides: 6, radius: 0.008, height: 0.3, pos: [0, y + 0.52, z], color: "steel", fine: true },
    { shape: "sphere", radius: 0.02, pos: [0, y + 0.68, z], color: "glow" },
    ...cercle({ shape: "cylinder", sides: 6, radius: 0.01, height: 0.13, color: "light", fine: true }, 8, 0.25, y + 0.115, z),
  ];
}

/** Réacteur d'une dalle : cœur lumineux dans une enveloppe de verre, anneaux de confinement empilés, quatre pylônes. */
function quartierReacteur(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 12, radius: 0.26, radiusTop: 0.24, height: 0.05, pos: [0, y + 0.025, z], bevel: 0.01, color: "light" },
    { shape: "torus", sides: 12, radius: 0.24, tube: 0.007, pos: [0, y + 0.052, z], color: "glow", fine: true },
    { shape: "sphere", radius: 0.09, detail: 1, pos: [0, y + 0.2, z], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.13, height: 0.26, pos: [0, y + 0.18, z], color: "vitre" },
    ...[0, 1, 2].map((i): Part => ({ shape: "torus", sides: 16, radius: 0.15, tube: 0.016, tubeSides: 6, pos: [0, y + 0.1 + i * 0.08, z], color: i === 1 ? "steel" : "light" })),
    { shape: "lathe", sides: 16, pos: [0, y + 0.31, z], color: "light", profile: [[0.15, 0], [0.15, 0.02], [0.08, 0.06], [0.02, 0.1], [0, 0.1]] },
    { shape: "cylinder", sides: 6, radius: 0.012, height: 0.12, pos: [0, y + 0.47, z], color: "steel", fine: true },
    { shape: "sphere", radius: 0.022, pos: [0, y + 0.54, z], color: "glow", fine: true },
    ...cercle({ shape: "box", size: [0.035, 0.3, 0.035], bevel: 0.008, color: "light" }, 4, 0.21, y + 0.2, z, 45),
    ...cercle({ shape: "box", size: [0.01, 0.26, 0.01], color: "glow", fine: true }, 4, 0.23, y + 0.2, z, 45),
  ];
}

/** Silo de masse d'une dalle : trois réservoirs trapus à coupole, cerclés du liseré du joueur, reliés au centre. */
function quartierSilo(z: number, y: number): Part[] {
  const out: Part[] = [{ shape: "cylinder", sides: 6, radius: 0.28, radiusTop: 0.27, height: 0.03, pos: [0, y + 0.015, z], rot: [0, 30, 0], color: "steel" }];
  for (let i = 0; i < 3; i++) {
    const t = ((i * 120 + 30) * Math.PI) / 180;
    const [x, zz] = [0.15 * Math.sin(t), z + 0.15 * Math.cos(t)];
    out.push(
      { shape: "cylinder", sides: 12, radius: 0.1, height: 0.15, pos: [x, y + 0.105, zz], color: "light" },
      { shape: "lathe", sides: 12, pos: [x, y + 0.18, zz], color: "light", profile: [[0.1, 0], [0.09, 0.04], [0.05, 0.07], [0, 0.08]] },
      { shape: "cylinder", sides: 12, radius: 0.103, height: 0.02, pos: [x, y + 0.12, zz], color: "faction" },
      { shape: "cylinder", sides: 12, radius: 0.102, height: 0.04, pos: [x, y + 0.07, zz], color: "vitre" },
      { shape: "box", size: [0.03, 0.03, 0.12], pos: [x / 2, y + 0.06, (zz + z) / 2], rot: [0, i * 120 + 30, 0], color: "steel", fine: true },
    );
  }
  out.push({ shape: "cylinder", sides: 8, radius: 0.05, height: 0.12, pos: [0, y + 0.09, z], color: "steel" }, { shape: "sphere", radius: 0.025, pos: [0, y + 0.16, z], color: "glow", fine: true });
  return out;
}

/** Batterie antiaérienne d'une dalle : socle à pans, deux tourelles rondes, chacune à quatre tubes fins pointés vers le
 * ciel ; chaque tourelle tourne vers la cible de la batterie (pivots « tete_g » et « tete_d »). */
function quartierAntiaerien(z: number, y: number): Part[] {
  const out: Part[] = [
    { shape: "cylinder", sides: 6, radius: 0.28, radiusTop: 0.24, height: 0.06, pos: [0, y + 0.03, z], bevel: 0.01, color: "light" },
    { shape: "torus", sides: 6, radius: 0.24, tube: 0.006, pos: [0, y + 0.062, z], color: "glow", fine: true },
  ];
  for (const x of [-0.12, 0.12]) {
    const pivot = x < 0 ? "tete_g" : "tete_d";
    out.push(
      { shape: "cylinder", sides: 10, radius: 0.07, height: 0.08, pos: [x, y + 0.1, z], color: "steel", pivot },
      { shape: "sphere", radius: 0.075, detail: 1, pos: [x, y + 0.16, z], scale: [1, 0.8, 1], color: "light", pivot },
      { shape: "box", size: [0.09, 0.02, 0.004], pos: [x, y + 0.17, z + 0.073], color: "vitre", fine: true, pivot },
    );
    for (const [dx, dy] of [[-0.022, 0], [0.022, 0], [-0.022, 0.03], [0.022, 0.03]]) {
      out.push({ shape: "cylinder", sides: 6, radius: 0.008, height: 0.22, pos: [x + dx, y + 0.24 + dy, z + 0.1], rot: [40, 0, 0], color: "steel", fine: true, pivot });
    }
    out.push({ shape: "sphere", radius: 0.014, pos: [x, y + 0.33, z + 0.17], color: "glow", fine: true, pivot });
  }
  return out;
}

/** Forge à drones d'une dalle : rotonde vitrée d'assemblage, anneau de lancement sur trois bras, six drones jaunes. */
function quartierForge(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: 0.27, radiusTop: 0.26, height: 0.04, pos: [0, y + 0.02, z], rot: [0, 30, 0], color: "light" },
    { shape: "lathe", sides: 16, pos: [0, y + 0.04, z], color: "light", profile: [[0, 0], [0.16, 0], [0.15, 0.02], [0.13, 0.03], [0.13, 0.12], [0.15, 0.13], [0.1, 0.15], [0, 0.16]] },
    { shape: "cylinder", sides: 16, radius: 0.132, height: 0.08, pos: [0, y + 0.11, z], color: "vitre" },
    ...facade(0.132, y + 0.11, 0.08, z, 8, 0.08),
    ...cercle({ shape: "box", size: [0.025, 0.26, 0.03], rot: [12, 0, 0], color: "light" }, 3, 0.15, y + 0.3, z),
    { shape: "torus", sides: 24, radius: 0.19, tube: 0.014, tubeSides: 6, pos: [0, y + 0.43, z], color: "light" },
    { shape: "torus", sides: 24, radius: 0.19, tube: 0.006, pos: [0, y + 0.415, z], color: "glow", fine: true },
    { shape: "sphere", radius: 0.035, pos: [0, y + 0.33, z], color: "glow" },
    ...cercle({ shape: "sphere", radius: 0.016, scale: [0.7, 0.6, 1.8], color: "amber", fine: true }, 6, 0.19, y + 0.45, z, 30),
  ];
}

/** Anneaux d'une dalle : cuve cerclée de lumière, cinq anneaux fins empilés, trois bornes à cristal. */
function quartierAnneaux(z: number, y: number): Part[] {
  return [
    { shape: "cylinder", sides: 6, radius: 0.28, height: 0.03, pos: [0, y + 0.015, z], color: "steel" },
    { shape: "cylinder", sides: 24, radius: 0.22, height: 0.02, pos: [0, y + 0.035, z], color: "glow" },
    { shape: "cylinder", sides: 24, radius: 0.2, height: 0.022, pos: [0, y + 0.037, z], color: "light" },
    { shape: "lathe", sides: 16, pos: [0, y + 0.048, z], color: "vitre", profile: [[0, 0], [0.11, 0], [0.07, 0.014], [0, 0.016]] },
    ...[0, 1, 2, 3, 4].map((i): Part => ({ shape: "torus", sides: 24, radius: 0.17, tube: 0.009, pos: [0, y + 0.07 + i * 0.022, z], color: i % 2 ? "light" : "steel" })),
    ...cercle({ shape: "cylinder", sides: 6, radius: 0.016, height: 0.24, color: "light" }, 3, 0.25, y + 0.15, z, 30),
    ...cercle({ shape: "cone", sides: 6, radius: 0.02, height: 0.06, color: "glow", fine: true }, 3, 0.25, y + 0.3, z, 30),
  ];
}

/** Dock amiral d'une dalle : deux longs bras de berceau, un portique vitré qui les enjambe, une tour de contrôle. */
function quartierDock(z: number, y: number): Part[] {
  return [
    { shape: "box", size: [0.34, 0.03, 0.62], pos: [0, y + 0.015, z], bevel: 0.01, color: "steel" },
    ...[-0.13, 0.13].flatMap((x): Part[] => [
      { shape: "box", size: [0.05, 0.1, 0.58], pos: [x, y + 0.08, z], bevel: 0.012, color: "light" },
      { shape: "box", size: [0.012, 0.01, 0.54], pos: [x - Math.sign(x) * 0.026, y + 0.12, z], color: "glow", fine: true },
      { shape: "box", size: [0.054, 0.012, 0.58], pos: [x, y + 0.06, z], color: "faction", fine: true },
    ]),
    { shape: "box", size: [0.04, 0.3, 0.05], pos: [-0.17, y + 0.18, z + 0.1], color: "light" },
    { shape: "box", size: [0.04, 0.3, 0.05], pos: [0.17, y + 0.18, z + 0.1], color: "light" },
    { shape: "box", size: [0.38, 0.05, 0.08], pos: [0, y + 0.35, z + 0.1], bevel: 0.01, color: "light" },
    { shape: "box", size: [0.3, 0.025, 0.004], pos: [0, y + 0.35, z + 0.142], color: "vitre", fine: true },
    { shape: "box", size: [0.3, 0.006, 0.006], pos: [0, y + 0.322, z + 0.1], color: "glow", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.04, height: 0.2, pos: [0.2, y + 0.13, z - 0.24], color: "light" },
    { shape: "cylinder", sides: 8, radius: 0.043, height: 0.06, pos: [0.2, y + 0.2, z - 0.24], color: "vitre" },
    { shape: "sphere", radius: 0.015, pos: [0.2, y + 0.25, z - 0.24], color: "glow", fine: true },
  ];
}

/**
 * Canon à longue portée d'une dalle : socle à pans, tourelle basse à coque blanche, long tube à trois manchons et
 * bouche lumineuse, pointé vers l'avant de la dalle et un peu relevé.
 */
function quartierCanon(z: number, y: number): Part[] {
  // tourelle et tube (pivot « tete ») : tournés vers la cible du canon (legataires.ts, slotPivot) ; le socle reste fixe
  const t = 14; // élévation du tube (degrés)
  const r = (t * Math.PI) / 180;
  const at = (d: number): [number, number, number] => [0, y + 0.16 + d * Math.sin(r), z + 0.04 + d * Math.cos(r)];
  return [
    { shape: "cylinder", sides: 6, radius: 0.28, radiusTop: 0.25, height: 0.05, pos: [0, y + 0.025, z], rot: [0, 30, 0], bevel: 0.01, color: "steel" },
    { shape: "torus", sides: 6, radius: 0.25, tube: 0.006, pos: [0, y + 0.052, z], rot: [0, 30, 0], color: "glow", fine: true },
    { shape: "cylinder", sides: 16, radius: 0.15, radiusTop: 0.13, height: 0.06, pos: [0, y + 0.08, z], color: "light", pivot: "tete" },
    { shape: "sphere", radius: 0.14, detail: 1, pos: [0, y + 0.13, z - 0.02], scale: [1, 0.55, 1.2], color: "light", pivot: "tete" },
    { shape: "box", size: [0.16, 0.012, 0.004], pos: [0, y + 0.16, z + 0.12], color: "vitre", fine: true, pivot: "tete" },
    { shape: "box", size: [0.2, 0.014, 0.012], pos: [0, y + 0.11, z - 0.02], color: "faction", fine: true, pivot: "tete" },
    { shape: "cylinder", sides: 10, radius: 0.028, radiusTop: 0.022, height: 0.5, pos: at(0.25), rot: [90 - t, 0, 0], color: "light", pivot: "tete" },
    ...[0.08, 0.2, 0.34].map((d): Part => ({ shape: "cylinder", sides: 10, radius: 0.036, height: 0.03, pos: at(d), rot: [90 - t, 0, 0], color: "steel", pivot: "tete" })),
    { shape: "torus", sides: 12, radius: 0.026, tube: 0.006, pos: at(0.5), rot: [90 - t, 0, 0], color: "glow", fine: true, pivot: "tete" },
    { shape: "sphere", radius: 0.016, pos: at(0.5), color: "glow", fine: true, pivot: "tete" },
  ];
}

/**
 * Brûleur de masse d'une dalle : socle à pans, chambre de combustion ronde à hublots orangés sous une enveloppe de
 * verre, deux trémies de masse sur les côtés qui y descendent, et une cheminée cerclée d'anneaux d'où sort la lueur du
 * foyer.
 */
function quartierBruleur(z: number, y: number): Part[] {
  const s = y + 0.04; // dessus du socle
  const out: Part[] = [
    { shape: "cylinder", sides: 8, radius: 0.27, radiusTop: 0.25, height: 0.04, pos: [0, y + 0.02, z], rot: [0, 22.5, 0], bevel: 0.01, color: "steel" },
    { shape: "torus", sides: 8, radius: 0.25, tube: 0.006, pos: [0, s + 0.002, z], rot: [0, 22.5, 0], color: "faction", fine: true },
    // chambre : fût clair, bande de hublots orangés, coupole
    { shape: "cylinder", sides: 16, radius: 0.13, height: 0.16, pos: [0, s + 0.08, z], color: "light" },
    { shape: "cylinder", sides: 16, radius: 0.134, height: 0.035, pos: [0, s + 0.1, z], color: "amber" },
    { shape: "cylinder", sides: 16, radius: 0.138, height: 0.012, pos: [0, s + 0.125, z], color: "steel" },
    { shape: "lathe", sides: 16, pos: [0, s + 0.16, z], color: "vitre", profile: [[0.13, 0], [0.11, 0.04], [0.06, 0.07], [0, 0.08]] },
    // cheminée, ses anneaux et la lueur au sommet
    { shape: "cylinder", sides: 10, radius: 0.04, radiusTop: 0.032, height: 0.22, pos: [0, s + 0.31, z], color: "light" },
    ...[0.24, 0.32].map((h): Part => ({ shape: "torus", sides: 10, radius: 0.042, tube: 0.008, pos: [0, s + h, z], color: "steel" })),
    { shape: "cylinder", sides: 10, radius: 0.03, height: 0.02, pos: [0, s + 0.42, z], color: "amber", fine: true },
    { shape: "sphere", radius: 0.022, pos: [0, s + 0.44, z], color: "glow", fine: true },
  ];
  // trémies de masse, de part et d'autre, reliées à la chambre
  for (const side of [-1, 1]) {
    const x = side * 0.19;
    out.push(
      { shape: "cylinder", sides: 6, radius: 0.055, radiusTop: 0.075, height: 0.11, pos: [x, s + 0.075, z + 0.03], color: "light" },
      { shape: "cylinder", sides: 6, radius: 0.077, height: 0.012, pos: [x, s + 0.136, z + 0.03], color: "faction", fine: true },
      { shape: "box", size: [0.08, 0.025, 0.025], pos: [side * 0.13, s + 0.05, z + 0.03], color: "steel", fine: true },
    );
  }
  return out;
}

/**
 * Synthétiseur de masse d'une dalle : socle carré, presse à deux mâchoires lumineuses qui enserrent un lingot de masse
 * gris sombre posé sur un plateau, deux bobines cerclées qui l'alimentent, et un lit de petits lingots à côté.
 */
function quartierSynthetiseur(z: number, y: number): Part[] {
  const s = y + 0.035; // dessus du socle
  const out: Part[] = [
    { shape: "box", size: [0.44, 0.035, 0.4], pos: [0, y + 0.0175, z], bevel: 0.012, color: "steel" },
    { shape: "box", size: [0.45, 0.008, 0.41], pos: [0, s + 0.001, z], color: "faction", fine: true },
    // plateau et lingot de masse
    { shape: "cylinder", sides: 6, radius: 0.09, height: 0.04, pos: [0, s + 0.02, z], color: "light" },
    { shape: "box", size: [0.1, 0.06, 0.07], pos: [0, s + 0.07, z], bevel: 0.01, color: "dark" },
    // mâchoires de la presse, de part et d'autre, et leur arche
    ...[-1, 1].map((side): Part => ({ shape: "box", size: [0.04, 0.16, 0.12], pos: [side * 0.1, s + 0.08, z], bevel: 0.01, color: "light" })),
    ...[-1, 1].map((side): Part => ({ shape: "box", size: [0.008, 0.11, 0.08], pos: [side * 0.078, s + 0.08, z], color: "glow", fine: true })),
    { shape: "box", size: [0.26, 0.035, 0.12], pos: [0, s + 0.175, z], bevel: 0.01, color: "light" },
    { shape: "box", size: [0.2, 0.01, 0.125], pos: [0, s + 0.16, z], color: "faction", fine: true },
    // bobines d'alimentation
    { shape: "cylinder", sides: 12, radius: 0.045, height: 0.2, pos: [0.15, s + 0.1, z - 0.11], color: "light" },
    { shape: "cylinder", sides: 12, radius: 0.045, height: 0.2, pos: [-0.15, s + 0.1, z - 0.11], color: "light" },
    // petits lingots faits, en pile
    { shape: "box", size: [0.07, 0.03, 0.045], pos: [0.13, s + 0.015, z + 0.13], color: "dark" },
    { shape: "box", size: [0.07, 0.03, 0.045], pos: [0.13, s + 0.015, z + 0.08], color: "dark" },
    { shape: "box", size: [0.07, 0.03, 0.045], pos: [0.13, s + 0.045, z + 0.105], color: "dark" },
  ];
  for (const x of [0.15, -0.15]) {
    for (const h of [0.05, 0.1, 0.15]) out.push({ shape: "torus", sides: 12, radius: 0.048, tube: 0.007, pos: [x, s + h, z - 0.11], color: "glow", fine: true });
    out.push({ shape: "sphere", radius: 0.02, pos: [x, s + 0.215, z - 0.11], color: "glow", fine: true });
  }
  return out;
}

/**
 * Passerelle de `from` à `to` (distances au centre) : tablier, quille, liseré, filets lumineux, garde-corps vitrés,
 * appui au sol. Une longue passerelle (plus d'une unité) porte deux pavillons.
 */
function passerelle(from: number, to: number, w: number): Part[] {
  const l = to - from;
  const mi = (from + to) / 2;
  const e = w / 2;
  const parts: Part[] = [
    { shape: "box", size: [w, 0.05, l + 0.24], pos: [0, BRANCHE_Y - 0.025, mi], bevel: 0.012, color: "light" },
    { shape: "box", size: [0.075, 0.065, l + 0.14], pos: [0, BRANCHE_Y - 0.08, mi], color: "steel" },
    { shape: "box", size: [w + 0.01, 0.012, l + 0.24], pos: [0, BRANCHE_Y - 0.035, mi], color: "faction", fine: true },
    { shape: "box", size: [0.011, 0.01, l], pos: [e - 0.03, BRANCHE_Y + 0.003, mi], color: "glow", fine: true },
    { shape: "box", size: [0.011, 0.01, l], pos: [0.03 - e, BRANCHE_Y + 0.003, mi], color: "glow", fine: true },
    { shape: "box", size: [0.006, 0.03, l + 0.14], pos: [e + 0.001, BRANCHE_Y - 0.03, mi], color: "vitre", fine: true },
    { shape: "box", size: [0.006, 0.03, l + 0.14], pos: [-e - 0.001, BRANCHE_Y - 0.03, mi], color: "vitre", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.038, radiusTop: 0.028, height: BRANCHE_Y - 0.11, pos: [0, (BRANCHE_Y - 0.11) / 2, mi], color: "steel" },
  ];
  if (l > 0.8) parts.push(...pavillon(mi - l * 0.22, 1), ...pavillon(mi + l * 0.22, -1));
  return parts;
}

/**
 * Passerelle et dalle vide du stade `n` (1 à 36), à sa place (`extPlace`), puis chacun des neuf bâtiments qu'elle
 * peut porter, montré seulement s'il y est bâti.
 */
/** Pièces possibles de la dalle du stade `n`, par bâtiment (1 à 12, rangés de 0) : la grande dalle du premier rang
 * porte une tour vitrée ou un hall à coupole, les autres un bâtiment plus petit. */
function slotMakers(n: number): ((z: number, y: number) => Part[])[] {
  const at = extPlace(n);
  const big = !at.inter && at.rank === 1;
  return [quartierHangars, ...(big ? [tourVitree, hall] : [quartierDefense, quartierSavoir]), quartierReacteur, quartierSilo, quartierAntiaerien, quartierForge, quartierAnneaux, quartierDock, quartierCanon, quartierBruleur, quartierSynthetiseur];
}

/**
 * Bâtiment `kind` (1 à 12) de la dalle du stade `n`, seul, posé à l'origine sur le plan y = 0 (pas sur la dalle) et
 * tourné comme dans la Cité moins l'angle de sa branche : le chantier d'une dalle le monte pièce par pièce comme les
 * autres bâtiments (render/entities/sites.ts, `drawModel`).
 */
export function slotBuildingModel(n: number, kind: number): Model {
  const make = slotMakers(n)[kind - 1];
  // (chantier : pièces fixes, la tête ne tourne pas)
  return { skin: "legat", parts: make ? make(0, 0).map((p): Part => ({ ...p, pivot: undefined })) : [] };
}

/**
 * Pivot d'une pièce du bâtiment `kind` de la dalle du stade `n` : montrée seulement s'il y est bâti ; la tête d'une
 * tourelle ou d'une batterie (pièce marquée « tete… » par son modèle) tourne vers la cible du bâtiment, pivot
 * « si:dallen_x#vise_dallen… » (render/entities/units.ts, `slabTurn`), les autres pièces sont fixes.
 */
function slotPivot(n: number, kind: number, p: Part): string {
  const cond = `si:${slotKey(n, kind)}`;
  return p.pivot?.startsWith("tete") ? `${cond}#vise_dalle${n}${p.pivot.slice(4)}` : `${cond}#fixe_bat${n}${SLOT_LETTERS[kind - 1]}`;
}

function extension(n: number): Part[] {
  const pivot = `si:${Array.from({ length: STAGES + 1 - n }, (_, i) => `cite_ext${n + i}`).join("+")}#fixe_ext${n}`;
  const at = extPlace(n);
  const z = at.dist;
  const r = at.radius;
  const big = !at.inter && at.rank === 1;
  const kinds = slotMakers(n);
  const parts: Part[] = [
    ...passerelle(at.from, z - r * COS30, big ? BRANCHE_W : BRANCHE_W * 0.85),
    ...dalle(z, DALLE_Y, r),
    { shape: "cone", sides: 6, radius: r * 0.66, height: 0.09, pos: [0, DALLE_Y - 0.2, z], rot: [180, 0, 0], color: "steel" },
    { shape: "cylinder", sides: 12, radius: r * 0.16, height: 0.014, pos: [0, DALLE_Y - 0.25, z], color: "glow", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.045, radiusTop: 0.03, height: DALLE_Y - 0.24, pos: [0, (DALLE_Y - 0.24) / 2, z], color: "steel" },
    { shape: "sphere", radius: 0.016, pos: [0, DALLE_Y + 0.02, z + r * 0.9], color: "amber", fine: true },
  ];
  const buildings = kinds.flatMap((make, k) => make(z, DALLE_Y).map((p): Part => ({ ...p, pivot: slotPivot(n, k + 1, p) })));
  return [...parts.map((p) => ({ ...p, pivot })), ...buildings].map((p) => autour(p, 1, at.angle));
}

const cite: Model = {
  skin: "legat",
  // canon contre le sol : au sommet de trois aiguilles ; flak : au milieu de la flèche
  muzzles: { "0": AIGUILLES, "1": [[0, COEUR_Y + 1.2, 0.18]], cite_armes3: AIGUILLES },
  parts: [
    // ---- cœur
    ...dalle(0, COEUR_Y, COEUR_R),
    { shape: "lathe", sides: 24, pos: [0, 0, 0], color: "steel", profile: [[0, 0.12], [0.22, 0.11], [0.45, 0.15], [0.68, 0.24], [0.8, 0.3]] },
    { shape: "cylinder", sides: 24, radius: 0.16, height: 0.02, pos: [0, 0.11, 0], color: "glow" },
    { shape: "torus", sides: 24, radius: 0.46, tube: 0.012, pos: [0, 0.15, 0], color: "glow", fine: true },
    autour({ shape: "cylinder", sides: 6, radius: 0.07, radiusTop: 0.05, height: 0.22, pos: [0, 0.11, 0.55], color: "steel" }, 3, 0),
    // flèche centrale, haute et fine
    {
      shape: "lathe", sides: 24, pos: [0, COEUR_Y, 0], color: "light",
      profile: [[0, 0], [0.36, 0], [0.345, 0.06], [0.28, 0.1], [0.265, 0.36], [0.215, 0.4], [0.205, 0.82], [0.17, 0.86], [0.155, 1.38], [0.125, 1.42], [0.11, 1.95], [0.08, 1.99], [0.06, 2.45], [0.03, 2.75], [0.012, 2.95], [0, 3.0]],
    },
    // façades vitrées de la flèche : presque tout le fût entre deux bagues
    { shape: "cylinder", sides: 24, radius: 0.268, height: 0.22, pos: [0, COEUR_Y + 0.23, 0], color: "vitre" },
    { shape: "cylinder", sides: 24, radius: 0.208, height: 0.36, pos: [0, COEUR_Y + 0.61, 0], color: "vitre" },
    { shape: "cylinder", sides: 24, radius: 0.158, height: 0.44, pos: [0, COEUR_Y + 1.12, 0], color: "vitre" },
    { shape: "cylinder", sides: 24, radius: 0.113, height: 0.44, pos: [0, COEUR_Y + 1.685, 0], color: "vitre", fine: true },
    { shape: "cylinder", sides: 16, radius: 0.063, height: 0.36, pos: [0, COEUR_Y + 2.2, 0], color: "vitre", fine: true },
    ...facade(0.268, COEUR_Y + 0.23, 0.22, 0, 14, 0.11),
    ...facade(0.208, COEUR_Y + 0.61, 0.36, 0, 12, 0.12),
    ...facade(0.158, COEUR_Y + 1.12, 0.44, 0, 10, 0.11),
    ...facade(0.113, COEUR_Y + 1.685, 0.44, 0, 8, 0.11),
    { shape: "torus", sides: 24, radius: 0.25, tube: 0.014, pos: [0, COEUR_Y + 0.38, 0], color: "glow", fine: true },
    { shape: "torus", sides: 24, radius: 0.18, tube: 0.011, pos: [0, COEUR_Y + 0.84, 0], color: "glow", fine: true },
    { shape: "torus", sides: 24, radius: 0.135, tube: 0.009, pos: [0, COEUR_Y + 1.4, 0], color: "glow", fine: true },
    { shape: "torus", sides: 24, radius: 0.095, tube: 0.008, pos: [0, COEUR_Y + 1.97, 0], color: "glow", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.006, height: 0.4, pos: [0, COEUR_Y + 3.18, 0], color: "steel" },
    { shape: "sphere", radius: 0.035, detail: 1, pos: [0, COEUR_Y + 3.4, 0], color: "glow" },
    // contreforts minces de la flèche
    autour({ shape: "box", size: [0.025, 0.95, 0.07], pos: [0, COEUR_Y + 0.48, 0.26], rot: [-7, 0, 0], color: "steel" }, 6, 0),
    autour({ shape: "box", size: [0.01, 0.85, 0.01], pos: [0, COEUR_Y + 0.48, 0.3], rot: [-7, 0, 0], color: "glow", fine: true }, 6, 0),
    // six aiguilles basses autour de la flèche
    autour({ shape: "lathe", sides: 12, pos: [0, COEUR_Y, AIGUILLE_R], color: "light", profile: [[0, 0], [0.07, 0], [0.065, 0.3], [0.05, 0.33], [0.045, 0.56], [0.018, 0.7], [0, 0.74]] }, 6, 30),
    autour({ shape: "cylinder", sides: 12, radius: 0.052, height: 0.06, pos: [0, COEUR_Y + 0.33, AIGUILLE_R], color: "vitre", fine: true }, 6, 30),
    autour({ shape: "cylinder", sides: 12, radius: 0.0665, height: 0.22, pos: [0, COEUR_Y + 0.15, AIGUILLE_R], color: "vitre", fine: true }, 6, 30),
    autour({ shape: "sphere", radius: 0.016, pos: [0, COEUR_Y + 0.76, AIGUILLE_R], color: "glow", fine: true }, 6, 30),
    autour({ shape: "cylinder", sides: 6, radius: 0.014, height: 0.05, pos: [0, COEUR_Y + 0.025, 0.86], color: "glow", fine: true }, 12, 0),
    // gradins bas du cœur, face aux angles (entre les branches)
    autour({ shape: "box", size: [0.34, 0.07, 0.16], pos: [0, COEUR_Y + 0.035, 0.74], bevel: 0.012, color: "light", fine: true }, 6, 0),
    autour({ shape: "box", size: [0.3, 0.025, 0.165], pos: [0, COEUR_Y + 0.04, 0.74], color: "vitre", fine: true }, 6, 0),
    autour({ shape: "box", size: [0.22, 0.05, 0.1], pos: [0, COEUR_Y + 0.095, 0.7], bevel: 0.01, color: "light", fine: true }, 6, 0),

    // ==== évolutions (pivots conditionnels : ne coûtent rien tant qu'elles ne sont pas installées)
    // Défense I et II : un émetteur de bulle à chaque coin du cœur
    ...[
      { shape: "cylinder", sides: 6, radius: 0.06, radiusTop: 0.045, height: 0.04, pos: [0, COEUR_Y + 0.02, 0.9], color: "steel" },
      { shape: "cylinder", sides: 8, radius: 0.014, radiusTop: 0.008, height: 0.36, pos: [0, COEUR_Y + 0.2, 0.9], color: "light" },
      { shape: "sphere", radius: 0.035, detail: 1, pos: [0, COEUR_Y + 0.4, 0.9], color: "glow" },
      { shape: "torus", sides: 12, radius: 0.05, tube: 0.006, pos: [0, COEUR_Y + 0.3, 0.9], color: "glow" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_bulle1+cite_bulle2+cite_bulle3#fixe_emetteurs" }, 6, 0)),
    // Défense II : anneaux émetteurs autour de la flèche, tenus par des rayons
    ...[
      { shape: "torus", sides: 32, radius: 0.36, tube: 0.012, pos: [0, COEUR_Y + 1.0, 0], color: "glow" },
      { shape: "torus", sides: 32, radius: 0.28, tube: 0.01, pos: [0, COEUR_Y + 1.6, 0], color: "glow" },
      { shape: "torus", sides: 32, radius: 0.36, tube: 0.02, tubeSides: 6, pos: [0, COEUR_Y + 0.97, 0], color: "light" },
    ].map((p): Part => ({ ...(p as Part), pivot: "si:cite_bulle2+cite_bulle3#fixe_anneaux" })),
    autour({ shape: "box", size: [0.012, 0.012, 0.2], pos: [0, COEUR_Y + 0.97, 0.26], color: "steel", pivot: "si:cite_bulle2+cite_bulle3#fixe_anneaux" }, 6, 0),
    autour({ shape: "box", size: [0.01, 0.01, 0.16], pos: [0, COEUR_Y + 1.6, 0.2], color: "steel", pivot: "si:cite_bulle2+cite_bulle3#fixe_anneaux" }, 6, 30),
    // Capteurs I et II : une antenne parabolique au sommet de trois aiguilles
    ...[
      { shape: "cylinder", sides: 6, radius: 0.01, height: 0.12, pos: [0, COEUR_Y + 0.8, AIGUILLE_R], color: "steel" },
      { shape: "lathe", sides: 16, pos: [0, COEUR_Y + 0.86, AIGUILLE_R + 0.02], rot: [-35, 0, 0], color: "light", profile: [[0, 0], [0.06, 0.008], [0.11, 0.03], [0.13, 0.045], [0.125, 0.05], [0.1, 0.038], [0.05, 0.016], [0, 0.01]] },
      { shape: "cylinder", sides: 6, radius: 0.005, height: 0.08, pos: [0, COEUR_Y + 0.92, AIGUILLE_R + 0.05], rot: [-35, 0, 0], color: "steel" },
      { shape: "sphere", radius: 0.012, pos: [0, COEUR_Y + 0.95, AIGUILLE_R + 0.07], color: "glow" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_capteurs1+cite_capteurs2#fixe_antennes" }, 3, 90)),
    // Capteurs II : couronne de capteurs au sommet de la flèche, mâts sur les trois autres aiguilles
    { shape: "torus", sides: 24, radius: 0.15, tube: 0.01, pos: [0, COEUR_Y + 2.3, 0], color: "light", pivot: "si:cite_capteurs2#fixe_observatoire" },
    { shape: "torus", sides: 24, radius: 0.15, tube: 0.005, pos: [0, COEUR_Y + 2.28, 0], color: "glow", pivot: "si:cite_capteurs2#fixe_observatoire" },
    autour({ shape: "box", size: [0.008, 0.008, 0.18], pos: [0, COEUR_Y + 2.3, 0.2], rot: [-20, 0, 0], color: "steel", pivot: "si:cite_capteurs2#fixe_observatoire" }, 6, 0),
    autour({ shape: "sphere", radius: 0.014, pos: [0, COEUR_Y + 2.33, 0.29], color: "glow", pivot: "si:cite_capteurs2#fixe_observatoire" }, 6, 0),
    autour({ shape: "cylinder", sides: 6, radius: 0.006, height: 0.3, pos: [0, COEUR_Y + 0.88, AIGUILLE_R], color: "steel", pivot: "si:cite_capteurs2#fixe_observatoire" }, 3, 30),
    autour({ shape: "box", size: [0.1, 0.004, 0.004], pos: [0, COEUR_Y + 0.98, AIGUILLE_R], color: "steel", pivot: "si:cite_capteurs2#fixe_observatoire" }, 3, 30),
    // Structure I et II : plaques de blindage sur les six côtés du cœur, de part et d'autre des passerelles
    autour({ shape: "box", size: [0.26, 0.1, 0.03], pos: [0.29, COEUR_Y - 0.06, COEUR_R * COS30 + 0.015], bevel: 0.008, color: "steel", pivot: "si:cite_coque1+cite_coque2+cite_coque3#fixe_blindage" }, 6, 30),
    autour({ shape: "box", size: [0.22, 0.012, 0.035], pos: [0.29, COEUR_Y - 0.02, COEUR_R * COS30 + 0.02], color: "faction", pivot: "si:cite_coque1+cite_coque2+cite_coque3#fixe_blindage" }, 6, 30),
    autour({ shape: "box", size: [0.26, 0.1, 0.03], pos: [-0.29, COEUR_Y - 0.06, COEUR_R * COS30 + 0.015], bevel: 0.008, color: "steel", pivot: "si:cite_coque1+cite_coque2+cite_coque3#fixe_blindage" }, 6, 30),
    autour({ shape: "box", size: [0.22, 0.012, 0.035], pos: [-0.29, COEUR_Y - 0.02, COEUR_R * COS30 + 0.02], color: "faction", pivot: "si:cite_coque1+cite_coque2+cite_coque3#fixe_blindage" }, 6, 30),
    autour({ shape: "box", size: [0.5, 0.07, 0.03], pos: [0, COEUR_Y - 0.2, COEUR_R * COS30 - 0.14], rot: [-25, 0, 0], bevel: 0.006, color: "steel", pivot: "si:cite_coque1+cite_coque2+cite_coque3#fixe_blindage" }, 6, 30),
    // Structure II : cristaux réparateurs sur la terrasse du cœur, entre les aiguilles
    ...[
      { shape: "cone", sides: 5, radius: 0.035, height: 0.18, pos: [0.1, COEUR_Y + 0.09, 0.48], rot: [0, 0, -12], color: "glow" },
      { shape: "cone", sides: 5, radius: 0.025, height: 0.12, pos: [0.15, COEUR_Y + 0.06, 0.53], rot: [10, 0, -25], color: "glow" },
      { shape: "cone", sides: 5, radius: 0.03, height: 0.15, pos: [-0.1, COEUR_Y + 0.075, 0.48], rot: [0, 0, 14], color: "glow" },
      { shape: "cylinder", sides: 6, radius: 0.09, height: 0.02, pos: [0, COEUR_Y + 0.01, 0.5], color: "steel" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_coque2+cite_coque3#fixe_cristaux" }, 6, 0)),
    // ---- améliorations débloquées par la recherche (22 décembre 2026)
    // Défense III : deux accumulateurs au pied de chaque émetteur
    ...[-0.075, 0.075].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 8, radius: 0.026, height: 0.1, pos: [x, COEUR_Y + 0.05, 0.88], color: "steel", pivot: "si:cite_bulle3#fixe_accus" },
      { shape: "cylinder", sides: 8, radius: 0.028, height: 0.035, pos: [x, COEUR_Y + 0.065, 0.88], color: "glow", pivot: "si:cite_bulle3#fixe_accus" },
    ]).map((p) => autour(p, 6, 0)),
    // Structure III : un parapet blindé au-dessus des plaques, de part et d'autre des passerelles
    ...[-0.29, 0.29].flatMap((x): Part[] => [
      { shape: "box", size: [0.24, 0.07, 0.03], pos: [x, COEUR_Y + 0.03, COEUR_R * COS30 + 0.005], bevel: 0.008, color: "steel", pivot: "si:cite_coque3#fixe_parapet" },
      { shape: "box", size: [0.2, 0.012, 0.034], pos: [x, COEUR_Y + 0.055, COEUR_R * COS30 + 0.005], color: "faction", pivot: "si:cite_coque3#fixe_parapet" },
    ]).map((p) => autour(p, 6, 30)),
    // Armes I à III : frettes sur les six aiguilles
    ...[0.42, 0.5].map((y): Part => autour({ shape: "cylinder", sides: 12, radius: 0.062, height: 0.03, pos: [0, COEUR_Y + y, AIGUILLE_R], color: "steel", pivot: "si:cite_armes1+cite_armes2+cite_armes3#fixe_frettes" }, 6, 30)),
    // Armes II et III : deux condensateurs au pied de chaque aiguille
    ...[-0.1, 0.1].flatMap((x): Part[] => [
      { shape: "cylinder", sides: 8, radius: 0.026, height: 0.14, pos: [x, COEUR_Y + 0.07, AIGUILLE_R], color: "light", pivot: "si:cite_armes2+cite_armes3#fixe_condensateurs" },
      { shape: "cylinder", sides: 8, radius: 0.028, height: 0.02, pos: [x, COEUR_Y + 0.11, AIGUILLE_R], color: "glow", pivot: "si:cite_armes2+cite_armes3#fixe_condensateurs" },
    ]).map((p) => autour(p, 6, 30)),
    // Armes III : une lentille au sommet des trois aiguilles qui tirent
    ...[
      { shape: "torus", sides: 16, radius: 0.05, tube: 0.009, pos: [0, COEUR_Y + 0.74, AIGUILLE_R], color: "steel" },
      { shape: "torus", sides: 16, radius: 0.036, tube: 0.007, pos: [0, COEUR_Y + 0.8, AIGUILLE_R], color: "glow" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_armes3#fixe_lentilles" }, 3, 30)),
    // Moteurs : un propulseur sous chaque coin du cœur
    ...[
      { shape: "cylinder", sides: 12, radius: 0.08, radiusTop: 0.06, height: 0.16, pos: [0, COEUR_Y - 0.14, 0.99], color: "light" },
      { shape: "cylinder", sides: 12, radius: 0.085, height: 0.025, pos: [0, COEUR_Y - 0.13, 0.99], color: "faction" },
      { shape: "cylinder", sides: 12, radius: 0.06, height: 0.03, pos: [0, COEUR_Y - 0.23, 0.99], color: "glow" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_moteurs#fixe_moteurs" }, 6, 0)),
    // Soute : un casier à drones devant chaque aiguille, son couvercle jaune
    ...[
      { shape: "box", size: [0.2, 0.06, 0.1], pos: [0, COEUR_Y + 0.03, 0.74], bevel: 0.008, color: "steel" },
      { shape: "box", size: [0.16, 0.012, 0.07], pos: [0, COEUR_Y + 0.064, 0.74], color: "amber" },
    ].map((p): Part => autour({ ...(p as Part), pivot: "si:cite_soute#fixe_casiers" }, 6, 30)),
    // Croissance, stades 1 à 36 : une passerelle et une dalle de plus, avec son quartier (voir `extPlace`)
    ...Array.from({ length: STAGES }, (_, i) => i + 1).flatMap(extension),
  ],
};

/**
 * Collecteur : une machine d'extraction volante, pas une soucoupe. Au centre, la soute, un caisson hexagonal vitré
 * dont les jauges lumineuses montrent la charge ; dessous, la tête d'extraction : entonnoir, foreuse à spires et trois
 * pinces articulées qui se referment sur le gisement ; dessus, l'émetteur du faisceau vers la Cité, une lentille sur
 * fourche ; autour, trois nacelles d'antigravité sur bras, chacune avec sa jambe repliable et son patin.
 * Nacelles à 0°, 120° et 240° (l'une vers l'avant), pinces entre elles.
 */
const collecteur: Model = {
  skin: "legat",
  parts: [
    // soute : caisson hexagonal (sommet vers +z), nervures aux arêtes, vitres et jauges de charge sur les six faces
    { shape: "cylinder", sides: 6, radius: 0.42, height: 0.5, pos: [0, 0.8, 0], bevel: 0.03, color: "light" },
    { shape: "box", size: [0.045, 0.52, 0.045], pos: [0, 0.8, 0.42], color: "steel", repeat: { count: 6, turn: 60 } },
    { shape: "box", size: [0.24, 0.3, 0.02], pos: [0, 0.83, 0.362], color: "steel", repeat: { count: 6, turn: 60, start: 30 } },
    { shape: "box", size: [0.2, 0.26, 0.02], pos: [0, 0.83, 0.37], color: "vitre", repeat: { count: 6, turn: 60, start: 30 } },
    { shape: "box", size: [0.17, 0.05, 0.012], pos: [0, 0.73, 0.381], color: "glow", repeat: { count: 6, turn: 60, start: 30 } },
    { shape: "box", size: [0.17, 0.012, 0.01], pos: [0, 0.79, 0.381], color: "glow", fine: true, repeat: { count: 6, turn: 60, start: 30 } },
    { shape: "cylinder", sides: 6, radius: 0.44, height: 0.045, pos: [0, 1.02, 0], color: "faction" },
    { shape: "torus", sides: 6, radius: 0.44, tube: 0.009, pos: [0, 0.6, 0], rot: [0, 30, 0], color: "glow", fine: true },
    // toit en pointe de diamant, trappe et antenne
    { shape: "cylinder", sides: 6, radius: 0.41, radiusTop: 0.24, height: 0.12, pos: [0, 1.105, 0], color: "light" },
    { shape: "cylinder", sides: 6, radius: 0.2, height: 0.03, pos: [0, 1.18, 0], rot: [0, 30, 0], color: "steel" },
    { shape: "box", size: [0.12, 0.01, 0.025], pos: [0, 1.17, 0.27], rot: [-17, 0, 0], color: "glow", fine: true, repeat: { count: 3, turn: 120, start: 60 } },
    { shape: "cylinder", sides: 6, radius: 0.01, height: 0.32, pos: [0.12, 1.33, -0.14], color: "steel", fine: true },
    { shape: "sphere", radius: 0.022, detail: 1, pos: [0.12, 1.5, -0.14], color: "glow", fine: true },
    // émetteur du faisceau : mât, fourche, lentille tournée vers le haut et l'avant, foyer lumineux
    { shape: "cylinder", sides: 6, radius: 0.07, radiusTop: 0.05, height: 0.16, pos: [0, 1.27, 0], color: "steel" },
    { shape: "torus", sides: 12, radius: 0.075, tube: 0.012, pos: [0, 1.25, 0], color: "glow", fine: true },
    { shape: "box", size: [0.3, 0.04, 0.07], pos: [0, 1.36, 0], bevel: 0.01, color: "light" },
    { shape: "box", size: [0.035, 0.2, 0.06], pos: [0.135, 1.45, 0], color: "light", mirror: true },
    { shape: "cylinder", sides: 8, radius: 0.035, height: 0.05, pos: [0.115, 1.5, 0], rot: [0, 0, 90], color: "steel", fine: true, mirror: true },
    { shape: "cylinder", sides: 12, radius: 0.1, height: 0.05, pos: [0, 1.5, 0], rot: [55, 0, 0], color: "steel" },
    { shape: "torus", sides: 12, radius: 0.1, tube: 0.014, tubeSides: 6, pos: [0, 1.5, 0], rot: [55, 0, 0], color: "faction" },
    { shape: "cylinder", sides: 12, radius: 0.075, height: 0.02, pos: [0, 1.52, 0.015], rot: [55, 0, 0], color: "glow" },
    { shape: "cone", sides: 6, radius: 0.03, height: 0.12, pos: [0, 1.57, 0.06], rot: [55, 0, 0], color: "glow" },
    // tête d'extraction : collet, entonnoir, anneau de champ, foreuse à spires
    { shape: "cylinder", sides: 6, radius: 0.34, radiusTop: 0.42, height: 0.08, pos: [0, 0.51, 0], color: "steel" },
    { shape: "lathe", sides: 12, pos: [0, 0.26, 0], color: "light", fine: true, profile: [[0.1, 0], [0.13, 0.03], [0.24, 0.13], [0.3, 0.2], [0.33, 0.21]] },
    { shape: "torus", sides: 12, radius: 0.12, tube: 0.016, pos: [0, 0.27, 0], color: "glow", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.045, height: 0.28, pos: [0, 0.18, 0], color: "dark", fine: true },
    { shape: "gear", radius: 0.17, height: 0.025, count: 6, tooth: 0.05, pos: [0, 0.23, 0], color: "steel", fine: true },
    { shape: "gear", radius: 0.135, height: 0.025, count: 6, tooth: 0.045, pos: [0, 0.165, 0], rot: [0, 20, 0], color: "steel", fine: true },
    { shape: "gear", radius: 0.1, height: 0.025, count: 6, tooth: 0.035, pos: [0, 0.1, 0], rot: [0, 40, 0], color: "steel", fine: true },
    { shape: "cone", sides: 6, radius: 0.06, height: 0.13, pos: [0, 0.02, 0], rot: [180, 0, 0], color: "steel" },
    // trois pinces articulées, entre les nacelles : charnière sous le collet, bras qui s'écarte, coude, doigt qui se
    // referme vers la foreuse avec sa griffe lumineuse, vérin
    ...[
      { shape: "cylinder", sides: 8, radius: 0.04, height: 0.12, pos: [0, 0.5, 0.36], rot: [0, 0, 90], color: "steel", fine: true },
      { shape: "box", size: [0.075, 0.055, 0.34], pos: [0, 0.43, 0.51], rot: [25, 0, 0], bevel: 0.012, color: "light" },
      { shape: "box", size: [0.077, 0.014, 0.2], pos: [0, 0.462, 0.52], rot: [25, 0, 0], color: "faction" },
      { shape: "cylinder", sides: 8, radius: 0.04, height: 0.11, pos: [0, 0.36, 0.66], rot: [0, 0, 90], color: "steel", fine: true },
      { shape: "box", size: [0.06, 0.045, 0.44], pos: [0, 0.2, 0.51], rot: [133, 0, 0], bevel: 0.01, color: "light" },
      { shape: "wedge", size: [0.06, 0.05, 0.1], pos: [0, 0.12, 0.43], rot: [133, 0, 0], color: "steel", fine: true },
      { shape: "cone", sides: 6, radius: 0.03, height: 0.08, pos: [0, 0.066, 0.384], rot: [-137, 0, 0], color: "glow" },
      { shape: "cylinder", sides: 6, radius: 0.014, height: 0.34, pos: [0, 0.5, 0.42], rot: [116, 0, 0], color: "steel", fine: true },
    ].map((p): Part => ({ ...(p as Part), repeat: { count: 3, turn: 120, start: 60 } })),
    // trois nacelles d'antigravité sur bras, et leurs jambes à genou et patin
    ...[
      { shape: "box", size: [0.08, 0.06, 0.26], pos: [0, 0.86, 0.5], bevel: 0.015, color: "steel" },
      { shape: "box", size: [0.035, 0.035, 0.24], pos: [0, 0.68, 0.5], rot: [-25, 0, 0], color: "steel", fine: true },
      { shape: "cylinder", sides: 6, radius: 0.13, height: 0.3, pos: [0, 0.8, 0.72], color: "light" },
      { shape: "cylinder", sides: 6, radius: 0.136, height: 0.035, pos: [0, 0.89, 0.72], color: "faction" },
      { shape: "cylinder", sides: 6, radius: 0.13, radiusTop: 0.05, height: 0.08, pos: [0, 0.99, 0.72], color: "steel" },
      { shape: "cylinder", sides: 6, radius: 0.1, height: 0.025, pos: [0, 0.64, 0.72], color: "glow" },
      { shape: "torus", sides: 6, radius: 0.12, tube: 0.008, pos: [0, 0.72, 0.72], color: "glow", fine: true },
      { shape: "box", size: [0.055, 0.05, 0.33], pos: [0, 0.52, 0.83], rot: [57, 0, 0], color: "steel" },
      { shape: "cylinder", sides: 8, radius: 0.038, height: 0.08, pos: [0, 0.38, 0.92], rot: [0, 0, 90], color: "light", fine: true },
      { shape: "box", size: [0.045, 0.34, 0.045], pos: [0, 0.21, 0.935], rot: [-5, 0, 0], color: "steel" },
      { shape: "cylinder", sides: 6, radius: 0.075, radiusTop: 0.06, height: 0.03, pos: [0, 0.015, 0.95], color: "light" },
      { shape: "box", size: [0.05, 0.01, 0.012], pos: [0, 0.03, 1.0], color: "glow", fine: true },
    ].map((p): Part => ({ ...(p as Part), repeat: { count: 3, turn: 120 } })),
  ],
};

/** La Pointe : un fer de lance sans ailes, porté par un anneau d'antigravité ; deux lames émettrices à l'avant. */
const pointe: Model = {
  skin: "legat",
  parts: [
    // coque en fer de lance, section en losange arrondi
    { shape: "loft", sides: 16, color: "light", sections: [[-1.0, 0.3, 0.1, 0.5], [-0.75, 0.42, 0.16, 0.5], [-0.2, 0.4, 0.17, 0.51], [0.5, 0.25, 0.13, 0.5], [1.1, 0.1, 0.06, 0.48], [1.5, 0, 0, 0.47]] },
    { shape: "loft", sides: 12, color: "steel", sections: [[-0.95, 0.24, 0.06, 0.36], [-0.3, 0.32, 0.09, 0.37], [0.6, 0.14, 0.05, 0.38], [1.0, 0, 0, 0.4]] },
    // verrière et arête du joueur
    { shape: "sphere", radius: 1, detail: 2, pos: [0, 0.63, 0.15], scale: [0.13, 0.07, 0.42], color: "vitre" },
    { shape: "box", size: [0.03, 0.02, 0.9], pos: [0, 0.665, -0.45], color: "faction" },
    { shape: "box", size: [0.02, 0.012, 0.9], pos: [0.2, 0.6, -0.1], rot: [0, -12, 0], color: "glow", fine: true, mirror: true },
    // lames émettrices à l'avant : bras effilés, pointes lumineuses
    { shape: "loft", sides: 8, color: "steel", sections: [[-0.2, 0.06, 0.05, 0.5], [0.5, 0.05, 0.04, 0.5], [1.05, 0.02, 0.02, 0.5]], pos: [0.36, 0, 0], mirror: true },
    { shape: "sphere", radius: 0.04, detail: 1, pos: [0.36, 0.5, 1.07], color: "glow", mirror: true },
    { shape: "box", size: [0.018, 0.018, 0.5], pos: [0.36, 0.54, 0.6], color: "glow", fine: true, mirror: true },
    // anneau d'antigravité autour de l'arrière, sur deux bras
    { shape: "torus", sides: 32, radius: 0.62, tube: 0.04, tubeSides: 8, pos: [0, 0.5, -0.55], color: "light" },
    { shape: "torus", sides: 32, radius: 0.62, tube: 0.02, pos: [0, 0.46, -0.55], color: "glow" },
    { shape: "box", size: [0.3, 0.04, 0.1], pos: [0.48, 0.5, -0.55], color: "steel", mirror: true },
    // disque propulseur à l'arrière et émetteur sous la coque
    { shape: "cylinder", sides: 16, radius: 0.16, height: 0.04, pos: [0, 0.5, -1.0], rot: [90, 0, 0], color: "glow" },
    { shape: "cylinder", sides: 16, radius: 0.2, height: 0.03, pos: [0, 0.32, -0.2], color: "glow" },
  ],
};

/** Navette de recherche : coque courte à section presque carrée et arêtes vives, grand pare-brise à pans, deux nacelles
 * en caisson chanfreiné sur les flancs. */
const navette: Model = {
  skin: "legat",
  parts: [
    // coque : arrière droit (rampe), nez incliné vers le bas ; sections presque carrées, coins à peine adoucis
    { shape: "loft", sides: 28, round: 12, color: "light", sections: [[-1.15, 0.48, 0.36, 0.52], [-0.95, 0.52, 0.4, 0.52], [0.35, 0.52, 0.4, 0.52], [0.8, 0.46, 0.32, 0.48], [1.1, 0.34, 0.2, 0.42], [1.2, 0.22, 0.1, 0.4]] },
    // arêtes du toit : deux pans chanfreinés le long de la coque
    { shape: "box", size: [0.12, 0.03, 1.5], pos: [0.44, 0.9, -0.3], rot: [0, 0, -28], color: "steel", mirror: true },
    { shape: "box", size: [0.56, 0.025, 1.3], pos: [0, 0.93, -0.4], color: "light" },
    // pare-brise à pans et vitres latérales
    { shape: "loft", sides: 20, round: 10, color: "vitre", sections: [[0.4, 0.44, 0.06, 0.88], [0.78, 0.4, 0.05, 0.75], [1.05, 0.28, 0.04, 0.6]] },
    { shape: "box", size: [0.02, 0.012, 0.7], pos: [0, 0.83, 0.72], rot: [-22, 0, 0], color: "steel", fine: true },
    { shape: "box", size: [0.02, 0.1, 0.5], pos: [0.525, 0.66, 0.35], color: "vitre", mirror: true },
    // liseré du joueur et filets lumineux le long de la coque
    { shape: "box", size: [0.02, 0.05, 1.6], pos: [0.53, 0.5, -0.25], color: "faction", mirror: true },
    { shape: "box", size: [0.015, 0.015, 1.4], pos: [0.53, 0.42, -0.25], color: "glow", fine: true, mirror: true },
    { shape: "box", size: [0.5, 0.02, 0.03], pos: [0, 0.955, -0.3], color: "glow", fine: true },
    // rampe arrière, cadre à pans
    { shape: "bevel", size: [0.76, 0.6, 0.06], pos: [0, 0.5, -1.16], bevel: 0.03, color: "steel" },
    { shape: "box", size: [0.6, 0.02, 0.02], pos: [0, 0.8, -1.2], color: "glow", fine: true },
    // nacelles d'antigravité sur les flancs : caissons chanfreinés, nez en coin, deux pylônes
    { shape: "bevel", size: [0.26, 0.24, 1.1], pos: [0.72, 0.6, -0.3], bevel: 0.035, color: "light", mirror: true },
    { shape: "wedge", size: [0.26, 0.24, 0.3], pos: [0.72, 0.6, 0.4], color: "light", mirror: true },
    { shape: "bevel", size: [0.28, 0.26, 0.03], pos: [0.72, 0.6, 0.18], bevel: 0.01, color: "glow", mirror: true },
    { shape: "bevel", size: [0.28, 0.26, 0.03], pos: [0.72, 0.6, -0.74], bevel: 0.01, color: "glow", mirror: true },
    { shape: "box", size: [0.03, 0.02, 0.9], pos: [0.72, 0.47, -0.3], color: "glow", mirror: true },
    { shape: "box", size: [0.2, 0.08, 0.18], pos: [0.6, 0.6, 0.05], color: "steel", mirror: true },
    { shape: "box", size: [0.2, 0.08, 0.18], pos: [0.6, 0.6, -0.6], color: "steel", mirror: true },
    // quatre plaques émettrices sous la coque
    { shape: "bevel", size: [0.22, 0.03, 0.22], pos: [0.28, 0.14, 0.45], bevel: 0.02, color: "glow", mirror: true },
    { shape: "bevel", size: [0.22, 0.03, 0.22], pos: [0.28, 0.14, -0.75], bevel: 0.02, color: "glow", mirror: true },
    // capteurs de recherche : boîtier vitré sous le nez, deux antennes
    { shape: "bevel", size: [0.16, 0.08, 0.16], pos: [0, 0.22, 0.85], bevel: 0.02, color: "vitre" },
    { shape: "cylinder", sides: 6, radius: 0.012, height: 0.3, pos: [0.2, 1.05, -0.8], color: "steel", fine: true, mirror: true },
  ],
};

/** Aire de pose de la Cité posée (« cite_dock », 6 × 6 cases), sous la Cité, et ses balises. Ce n'est pas un hangar :
 * les hangars sont des bâtiments de dalle, sur les branches. */
const hangars: Model = {
  skin: "legat",
  parts: [
    { shape: "cylinder", sides: 6, radius: 2.15, height: 0.1, pos: [0, 0.05, 0], bevel: 0.03, color: "steel" },
    { shape: "cylinder", sides: 6, radius: 1.9, height: 0.03, pos: [0, 0.11, 0], color: "light" },
    { shape: "torus", sides: 6, radius: 1.7, tube: 0.02, pos: [0, 0.13, 0], color: "glow" },
    { shape: "torus", sides: 6, radius: 1.2, tube: 0.012, pos: [0, 0.13, 0], color: "glow", fine: true },
    autour({ shape: "sphere", radius: 0.06, pos: [0, 0.16, 2.0], color: "amber", fine: true }, 6, 0),
    autour({ shape: "box", size: [0.04, 0.02, 0.5], pos: [0, 0.13, 1.45], color: "steel", fine: true }, 6, 30),
  ],
  exits: [[[0, 0.2, 0], [0, 0.2, 1.6]]],
};

/**
 * Bâtiment de dalle (`l_dalle`) : cible de la Cité pour l'ennemi, jamais dessinée par ce modèle en jeu (le bâtiment est
 * une pièce de la Cité, render/entities/slabs.ts) ; ce modèle sert au visualiseur : une dalle et ses hangars.
 */
const batimentDalle: Model = { skin: "legat", parts: [...dalle(0, 0.14, 0.5), ...quartierHangars(0, 0.14)] };

export const LEGAT_UNIT_MODELS: Record<string, Model> = { cite, cite_vol: cite, l_collector: collecteur, l_pointe: pointe, l_navette: navette, l_dalle: batimentDalle, ...LEGAT_COMBAT_MODELS, ...LEGAT_OUTPOST_UNIT_MODELS };
export const LEGAT_BUILDING_MODELS: Record<string, Model> = { cite_dock: hangars, ...LEGAT_ANNEAUX_MODELS, ...LEGAT_OUTPOST_BUILDING_MODELS };
