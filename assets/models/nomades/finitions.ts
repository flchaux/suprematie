// Finitions des unités de combat courantes des Transhumants (pisteur, cavalier, herse, canon tracté, bélier), à la
// manière du Colosse des Industriels mais dans le langage de récupération du peuple nomade : rivets de tôles
// rapportées, roue de clan peinte à la main (jante claire, fond d'équipe, rayons), encoches de victoires (traits clairs
// barrés par cinq), treuil, sièges et volant visibles dans la caisse ouverte, frettes des fûts, vérins de pointage,
// feux arrière, anneaux de remorquage, fanions. Toutes les pièces sont fines (retirées au loin), sauf les verres des
// phares de la herse. Aucune ne crée de pivot : elles reprennent ceux du modèle (tourelle, armes, recul, variantes).
// Les pièces restent dans la boîte du modèle d'origine (le jeu met le modèle à la taille de son emprise).
// Repère : +x à droite, +y en haut, +z vers l'avant. Un motif peint est posé sur la face +z de son repère local `rot`
// (voir details.ts) : [0, 90, 0] pour le flanc +x, [-90, 0, 0] pour un dessus. Un anneau (torus) a l'axe y.
import type { Part, Vec3 } from "../types.ts";
import { q, incl, recul, reculIncl } from "./commun.ts";
import type { C } from "./commun.ts";
import { aeration, boulons, cable, frettes, phare, verin } from "../details.ts";
import { ARME_CANON, ARME_CAVALIER, ARME_HERSE, BOUCLIER_CANON, PLAGE_CAVALIER, groupe } from "./equipement.ts";
import { saufVariantes } from "./variantes.ts";
import { dansPiece } from "./bouvier.ts";

type Extra = Partial<Part>;
type Pt = [number, number];

/** Contour peint à plat, très mince (épaisseur `depth`, centré sur la face), fin. */
const motif = (profile: Pt[], pos: Vec3, rot: Vec3, color: C, extra: Extra, depth = 0.012): Part => ({
  shape: "extrude", profile: profile.map(([x, y]): Pt => [q(x), q(y)]), depth, pos, rot, color, fine: true, ...extra,
});

/** Polygone régulier de rayon `r` à `n` côtés. */
const polygone = (r: number, n: number): Pt[] => Array.from({ length: n }, (_, i): Pt => [Math.cos((i * 2 * Math.PI) / n) * r, Math.sin((i * 2 * Math.PI) / n) * r]);

/** Trait de `a` à `b`, de largeur `w`. */
const trait = (a: Pt, b: Pt, w: number): Pt[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = (-(b[1] - a[1]) / l) * (w / 2);
  const ny = ((b[0] - a[0]) / l) * (w / 2);
  return [[a[0] + nx, a[1] + ny], [a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny]];
};

/**
 * Roue de clan peinte, rayon `r` : jante claire, fond d'équipe, six rayons clairs, moyeu sombre (chaque couche dépasse
 * un peu de la précédente). La roue de chariot est la marque des Transhumants.
 */
export function roueClan(pos: Vec3, r: number, rot: Vec3, extra: Extra = {}): Part[] {
  return [
    motif(polygone(r, 12), pos, rot, "light", extra, 0.012),
    motif(polygone(r * 0.8, 12), pos, rot, "faction", extra, 0.02),
    ...[0, 60, 120].map((d): Part => {
      const a = (d * Math.PI) / 180;
      const l = r * 0.74;
      return motif(trait([-Math.cos(a) * l, -Math.sin(a) * l], [Math.cos(a) * l, Math.sin(a) * l], r * 0.14), pos, rot, "light", extra, 0.026);
    }),
    motif(polygone(r * 0.2, 6), pos, rot, "dark", extra, 0.032),
  ];
}

/**
 * Encoches de victoires : `n` traits de hauteur `h` (axe y local), le cinquième de chaque groupe barrant les quatre
 * précédents en biais.
 */
export function encoches(pos: Vec3, h: number, n: number, rot: Vec3, color: C = "light", extra: Extra = {}): Part[] {
  const w = h * 0.14;
  const pas = h * 0.3;
  const groupe = pas * 5;
  const traits: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const g = Math.floor(i / 5);
    const k = i % 5;
    const x0 = g * groupe;
    if (k < 4) traits.push(trait([x0 + k * pas, -h / 2], [x0 + k * pas, h / 2], w));
    else traits.push(trait([x0 - pas * 0.6, -h * 0.32], [x0 + pas * 3.6, h * 0.32], w));
  }
  const xs = traits.flat().map((p) => p[0]);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  return traits.map((t) => motif(t.map(([x, y]): Pt => [x - mid, y]), pos, rot, color, extra));
}

/** Fanion d'équipe au bout d'une perche fine de hauteur `h` (posée en `pos`), flottant vers l'arrière. */
function fanion(pos: Vec3, h: number, extra: Extra = {}): Part[] {
  const [x, y, z] = pos;
  return [
    { shape: "cylinder", sides: 4, radius: 0.01, height: h, pos: [x, q(y + h / 2), z], color: "steel", fine: true, ...extra },
    { shape: "box", size: [0.008, 0.08, 0.14], pos: [x, q(y + h - 0.05), q(z - 0.07)], color: "faction", fine: true, ...extra },
  ];
}

/** Anneau de remorquage sur sa patte, tourné vers `dir` (+1 : l'avant, -1 : l'arrière). */
function anneau(pos: Vec3, dir: 1 | -1, extra: Extra = {}): Part[] {
  const [x, y, z] = pos;
  return [
    { shape: "box", size: [0.07, 0.07, 0.08], pos, color: "dark", fine: true, ...extra },
    { shape: "torus", radius: 0.045, tube: 0.013, sides: 8, pos: [x, q(y - 0.03), q(z + dir * 0.06)], rot: [0, 0, 90], color: "steel", fine: true, ...extra },
  ];
}

/** Feu arrière (rouge) sur une face -z. */
const feu = (pos: Vec3, extra: Extra = {}): Part => ({ shape: "box", size: [0.09, 0.05, 0.02], pos, color: "red", fine: true, ...extra });

// ——— Pisteur (tracker) : caisse ouverte d'équipe (x ±0,41, dessus du capot y ≈ 0,553), mât en (0, -0,3) ———

export function finitionsPisteur(): Part[] {
  return [
    // rivets du haut des flancs ; roue de clan sur le capot et petites roues sur les flancs ; encoches à droite
    ...boulons([0.415, 0.52, -0.9], [0.415, 0.52, 0.8], 9, "x", 0.014, { mirror: true }),
    ...roueClan([0, 0.556, 0.78], 0.13, [-90, 0, 0]),
    ...roueClan([0.416, 0.41, -0.12], 0.09, [0, 90, 0], { mirror: true }),
    ...encoches([0.416, 0.42, 0.24], 0.1, 4, [0, 90, 0]),
    // poste d'équipage sous le pare-soleil : deux sièges, tableau de bord, volant à gauche
    { shape: "bevel", size: [0.22, 0.08, 0.22], pos: [0.16, 0.65, 0.08], bevel: 0.02, color: "dark", mirror: true, fine: true },
    { shape: "box", size: [0.22, 0.22, 0.05], pos: [0.16, 0.77, -0.05], rot: [-12, 0, 0], color: "dry", mirror: true, fine: true },
    { shape: "box", size: [0.66, 0.08, 0.06], pos: [0, 0.66, 0.48], color: "dark", fine: true },
    cable([[-0.16, 0.66, 0.46], [-0.16, 0.77, 0.37]], 0.015, "dark"),
    { shape: "torus", radius: 0.075, tube: 0.012, sides: 10, pos: [-0.16, 0.79, 0.35], rot: [-45, 0, 0], color: "steel", fine: true },
    // treuil à l'avant : patte, tambour, câble enroulé, crochet ; visières des phares
    { shape: "box", size: [0.34, 0.1, 0.1], pos: [0, 0.32, 0.925], color: "dark", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.055, height: 0.26, pos: [0, 0.33, 0.975], rot: [0, 0, 90], color: "steel", fine: true },
    { shape: "torus", radius: 0.055, tube: 0.018, sides: 8, pos: [-0.075, 0.33, 0.975], rot: [0, 0, 90], color: "rubber", fine: true, repeat: { count: 4, step: [0.05, 0, 0] } },
    { shape: "box", size: [0.03, 0.08, 0.03], pos: [0, 0.25, 1.02], color: "steel", fine: true },
    { shape: "box", size: [0.1, 0.015, 0.04], pos: [0.3, 0.54, 1.0], color: "dark", mirror: true, fine: true },
    // arrière : feux, rouleau de corde sur le plancher
    feu([0.3, 0.44, -1.022], { mirror: true }),
    { shape: "torus", radius: 0.085, tube: 0.026, sides: 10, pos: [0.2, 0.63, -0.62], color: "dry", fine: true },
    // mât : câble de l'optique, colliers
    cable([[0.04, 0.7, -0.26], [0.04, 1.4, -0.26], [0.03, 1.92, -0.26]], 0.012, "rubber", { parent: "tourelle" }),
    ...[0.95, 1.35].map((y): Part => ({ shape: "torus", radius: 0.044, tube: 0.012, sides: 8, pos: [0, y, -0.3], color: "steel", fine: true, parent: "tourelle" })),
  ];
}

// ——— Cavalier (rider) : tourelle en (0, -0,05) de y = 0,6 à 0,84, plage avant y = 0,605 ———

export function finitionsCavalier(): Part[] {
  return [
    // rivets des garde-chenilles et des jupes d'équipe (absentes de la variante 1, comme les jupes)
    ...boulons([0.43, 0.475, -0.95], [0.43, 0.475, 0.95], 10, "y", 0.013, { mirror: true }),
    ...saufVariantes([1], "jupes", boulons([0.838, 0.4, -0.7], [0.838, 0.4, 0.7], 8, "x", 0.013, { mirror: true })),
    // avant : anneaux de remorquage (sous la plaque du blindage), visières des phares
    ...anneau([0.3, 0.28, 1.04], 1, { mirror: true }),
    { shape: "box", size: [0.12, 0.015, 0.05], pos: [0.35, 0.49, 1.02], color: "dark", mirror: true, fine: true },
    // encoches sur la plage avant, à droite
    ...encoches([0.38, 0.607, 0.66], 0.1, 5, [-90, 0, 0]),
    // tourelle : rivets des bords avant et arrière, bloc de vision, roue de clan, fanion sur l'antenne
    ...boulons([-0.22, 0.845, 0.29], [0.22, 0.845, 0.29], 5, "y", 0.013, { parent: "tourelle" }),
    ...boulons([-0.32, 0.845, -0.44], [0.32, 0.845, -0.44], 6, "y", 0.013, { parent: "tourelle" }),
    { shape: "box", size: [0.13, 0.06, 0.08], pos: [0.18, 0.89, 0.16], color: "dark", parent: "tourelle", fine: true },
    { shape: "box", size: [0.1, 0.025, 0.01], pos: [0.18, 0.895, 0.201], color: "glass", parent: "tourelle", fine: true },
    ...roueClan([0.15, 0.872, -0.19], 0.085, [-90, 0, 0], { parent: "tourelle" }),
    { shape: "box", size: [0.008, 0.07, 0.13], pos: [0.22, 1.29, -0.485], color: "faction", parent: "tourelle", fine: true },
    // fût : deux frettes (elles reculent avec lui)
    ...recul(ARME_CAVALIER, [0, 0.72, -0.05], [0, 0, -0.14], "canon", frettes([0, 0.72, 0.34], [0.3, 0.7], 0.053, 0.012)).slice(1),
    // plage arrière : grille du moteur (remplacée par le moteur gonflé)
    ...groupe(PLAGE_CAVALIER, aeration([0, 0.585, -0.62], [0.44, 0.2, 0.03], 4, [-90, 0, 0], "metal", { fine: true })),
  ];
}

// ——— Herse (harrow) : tourelle en (0, -0,15), caisse de y = 0,7 à 1,0 ; cabine avant de y = 0,54 à 0,78 ———

export function finitionsHerse(): Part[] {
  return [
    // rivets des garde-chenilles et des jupes (absentes de la variante 2, comme les jupes)
    ...boulons([0.42, 0.475, -0.85], [0.42, 0.475, 0.85], 9, "y", 0.013, { mirror: true }),
    ...saufVariantes([2], "jupes", boulons([0.808, 0.4, -0.65], [0.808, 0.4, 0.65], 7, "x", 0.013, { mirror: true })),
    // phares de caisse à visière
    ...phare([0.32, 0.44, 0.985], 0.035, 1, "amber", { mirror: true }),
    // cabine : rivets du toit, trappe, roue de clan, encoches sur le flanc droit
    ...boulons([-0.38, 0.785, 0.765], [0.38, 0.785, 0.765], 7, "y", 0.013),
    { shape: "cylinder", sides: 8, radius: 0.075, height: 0.03, pos: [0.22, 0.79, 0.52], color: "dark", fine: true },
    ...roueClan([-0.2, 0.783, 0.58], 0.1, [-90, 0, 0]),
    ...encoches([0.452, 0.66, 0.6], 0.09, 4, [0, 90, 0]),
    // tourelle : rivets des bords, fanion à l'arrière ; flexibles d'alimentation vers les nacelles
    ...boulons([0.215, 1.005, -0.4], [0.215, 1.005, 0.02], 5, "y", 0.012, { parent: "tourelle", mirror: true }),
    ...fanion([-0.2, 1.0, -0.42], 0.5, { parent: "tourelle" }),
    cable([[0.285, 0.8, -0.02], [0.31, 0.82, -0.1], [0.33, 0.88, -0.2]], 0.018, "copper", { parent: ARME_HERSE, mirror: true }),
    // feux arrière
    feu([0.3, 0.42, -1.009], { mirror: true }),
  ];
}

// ——— Canon tracté (towed_gun) : tracteur de z = 0,25 à 1,25 (caisse x ±0,33), pièce en (0, -0,35) ———

/** Bouclier de toile de la pièce (même pièce que dans transhumants.ts) : repère des encoches. */
const BOUCLIER: Part = { shape: "box", size: [0.7, 0.36, 0.04], pos: [0, 0.68, -0.18], rot: [-10, 0, 0] };
/** Axe du fût (voir transhumants.ts) : origine et hausse. */
const FUT: Vec3 = [0, 0.62, -0.45];
const HAUSSE = 14;

export function finitionsCanon(): Part[] {
  return [
    // tracteur : rivets des flancs, roue de clan sur les flancs de la cabine, visières, cheminée
    ...boulons([0.335, 0.48, 0.32], [0.335, 0.48, 1.18], 8, "x", 0.013, { mirror: true }),
    ...roueClan([0.332, 0.66, 0.93], 0.085, [0, 90, 0], { mirror: true }),
    { shape: "box", size: [0.1, 0.015, 0.04], pos: [0.24, 0.535, 1.255], color: "dark", mirror: true, fine: true },
    { shape: "cylinder", sides: 6, radius: 0.03, height: 0.24, pos: [0.25, 0.68, 0.63], color: "steel", fine: true },
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.03, pos: [0.25, 0.8, 0.63], color: "dark", fine: true },
    // pièce : encoches sur le bouclier, vérins de pointage, frettes du fût (elles reculent avec lui)
    ...encoches(dansPiece(BOUCLIER, [0.2, -0.04, 0.026]), 0.1, 5, [-10, 0, 0], "light", { parent: BOUCLIER_CANON }),
    ...verin([0.1, 0.6, -0.2], incl(FUT, HAUSSE, 0.6, -0.07, { shape: "box" }).pos!, 0.028, { parent: ARME_CANON, mirror: true }),
    ...recul(ARME_CANON, [0, 0.55, -0.35], reculIncl(0.25, HAUSSE), "canon", [0.45, 0.8, 1.45].map((d) => incl(FUT, HAUSSE, d, 0, { shape: "torus", radius: 0.058, tube: 0.012, sides: 12, rot: [90, 0, 0], color: "steel", fine: true }))).slice(1),
    // affût : caisse de munitions sanglée sur les flèches
    { shape: "box", size: [0.22, 0.1, 0.18], pos: [0, 0.28, -0.85], color: "wood", fine: true },
    { shape: "box", size: [0.232, 0.112, 0.03], pos: [0, 0.28, -0.85], color: "black", fine: true },
  ];
}

// ——— Bélier (ram) : proue d'acier (dessus y = 0,68), casemate rouille aux flancs inclinés (x 0,56 → 0,4), dos y = 1,05 ———

/** Orientation d'un motif posé sur le flanc incliné droit de la casemate (normale (0,94 ; 0,34 ; 0)), axe y vers le haut. */
const CASEMATE: Vec3 = [-90, 70, 90];

export function finitionsBelier(): Part[] {
  return [
    // proue : rivets sombres le long des bords
    ...boulons([-0.14, 0.685, 1.56], [0.14, 0.685, 1.56], 3, "y", 0.02, { color: "dark" }),
    ...boulons([0.27, 0.685, 1.52], [0.86, 0.685, 1.08], 6, "y", 0.02, { color: "dark", mirror: true }),
    // casemate : rivets à mi-pente, roue de clan sur chaque flanc, encoches à droite
    ...boulons([0.485, 0.8, -0.95], [0.485, 0.8, 0.45], 10, "x", 0.016, { mirror: true }),
    ...roueClan([0.4945, 0.76, -0.35], 0.13, CASEMATE, { mirror: true }),
    ...encoches([0.4945, 0.76, 0.18], 0.12, 7, CASEMATE),
    // dos : trappe à poignée, petite roue de clan
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.03, pos: [0.24, 1.06, -0.08], color: "dark", fine: true },
    { shape: "box", size: [0.04, 0.02, 0.12], pos: [0.24, 1.08, -0.08], color: "steel", fine: true },
    ...roueClan([-0.22, 1.052, -0.05], 0.1, [-90, 0, 0]),
    // feux arrière
    feu([0.36, 0.52, -1.208], { mirror: true }),
  ];
}
