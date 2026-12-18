// Les Transhumants (voir docs/propositions/races.md) : modules déployés, chenillards et armée.
// Un peuple nomade dont toute l'industrie roule : larges chenilles de caoutchouc, châssis bas et longs, bâches
// ocre et sable sur arceaux, coffres sanglés, mâts repliables, peu de verre, métal patiné. La couleur du joueur
// court sur les jupes des chenilles et les bandes des bâches. Les modules déployés gardent leurs chenilles
// (relevées sur les côtés) et posent quatre stabilisateurs au sol : on voit un véhicule arrêté.
// Repère : +x à droite, +y en haut, +z vers l'avant ; le jeu met chaque modèle à la taille de son emprise.
import type { Model, Part, Vec3 } from "./types.ts";
import { q, incl, fut, chenille, coffre, bache, recul, reculIncl } from "./nomades/commun.ts";
import type { C } from "./nomades/commun.ts";
import { foreuseNomade } from "./nomades/foreuse.ts";
import { fonderieNomade } from "./nomades/fonderie.ts";
import { assembleurNomade } from "./nomades/assembleur.ts";
import { raffinerieNomade } from "./nomades/raffinerie.ts";
import { generateurNomade } from "./nomades/generateur.ts";
import { SORTIE_SOUTE, souteNomade } from "./nomades/soute.ts";
import { laboratoireNomade } from "./nomades/laboratoire.ts";
import { SORTIE_ATELIER, atelierNomade } from "./nomades/atelier.ts";
import { bastionNomade } from "./nomades/bastion.ts";
import { poteauNomade } from "./nomades/poteau.ts";
import { chariotConvoi } from "./nomades/convoi.ts";
import { chariotBouclier } from "./nomades/bouclier.ts";
import { mecano } from "./nomades/mecano.ts";
import { annexesAssembleur, annexesFonderie, annexesForeuse, annexesRaffinerie } from "./nomades/annexes-production.ts";
import { annexesAtelier, annexesBastion, annexesGenerateur, annexesLaboratoire, annexesSoute } from "./nomades/annexes-service.ts";
import { ameliorationsArche, CANON, FLAK, rampeArche, SORTIE_ARCHE, tourelleArche } from "./nomades/arche.ts";
import { campArche, deploiementArche } from "./nomades/arche-camp.ts";
import { SORTIE_REMORQUE, remorqueArche } from "./nomades/remorque.ts";
import { droideRoulant } from "./anciens.ts";
import { empMine } from "./tripode.ts";
import { baliseSismique, chariotMineur, mineCreuse, SORTIE_MINEUR } from "./nomades/guerilla.ts";
import { canonsDroideNomade, equipementDroideNomade } from "./nomades/droide.ts";
import { matin } from "./nomades/matin.ts";
import { berger, SORTIE_BERGER, TELESCOPE } from "./nomades/berger.ts";
import { bouvier, rivets } from "./nomades/bouvier.ts";
import { aeration, antenne, boulons, cable, joints } from "./details.ts";
import { gardian } from "./nomades/gardian.ts";
import { finitionsBelier, finitionsCanon, finitionsCavalier, finitionsHerse, finitionsPisteur } from "./nomades/finitions.ts";
import {
  ARME_CANON, ARME_CAVALIER, ARME_HERSE, ARME_PISTEUR, BOUCLIER_CANON, COFFRE_HERSE, DENTS_BELIER, PLAGE_CAVALIER, POUPE_BELIER,
  equipementBelier, equipementCanon, equipementCavalier, equipementHerse, equipementPisteur, groupe, noyau,
} from "./nomades/equipement.ts";
import {
  bacheCanon, gardesBelier, jupesCavalier, jupesHerse, toitPisteur, variantesBelier, variantesCanon, variantesCavalier, variantesChenillard,
  variantesHerse, variantesPisteur,
} from "./nomades/variantes.ts";

/**
 * Marque des modèles comme bâtis de récupération (`skin: "nomade"`, types.ts) : le générateur remplace pour eux les
 * matières des machines par celles des Transhumants. Tous leurs modèles y passent.
 */
const nomades = (models: Record<string, Model>): Record<string, Model> =>
  Object.fromEntries(Object.entries(models).map(([key, m]): [string, Model] => [key, { ...m, skin: "nomade" }]));

// ——— Bâtiments ———

export const TRANSH_BUILDING_MODELS: Record<string, Model> = nomades({
  // t_drill : foreuse nomade déployée ; même gréement que le chenillard foreuse (voir foreuseNomade), dans sa
  // pose finale : stabilisateurs posés, mât relevé à l'arrière, tige de forage plantée (pivot « foret »)
  t_drill: { parts: [...foreuseNomade(false), ...annexesForeuse(false)] },
  // t_furnace : voir nomades/fonderie.ts (même gréement que le chenillard, pose déployée)
  t_furnace: { parts: [...fonderieNomade(false), ...annexesFonderie(false)] },
  // t_assembler : voir nomades/assembleur.ts (même gréement que le chenillard, pose déployée)
  t_assembler: { parts: [...assembleurNomade(false), ...annexesAssembleur(false)] },
  // t_refinery : voir nomades/raffinerie.ts (même gréement que le chenillard, pose déployée)
  t_refinery: { parts: [...raffinerieNomade(false), ...annexesRaffinerie(false)] },
  // t_generator : voir nomades/generateur.ts (même gréement que le chenillard, pose déployée)
  t_generator: { parts: [...generateurNomade(false), ...annexesGenerateur(false)] },
  // t_hold : voir nomades/soute.ts (même gréement que le chenillard, pose déployée)
  t_hold: { parts: [...souteNomade(false), ...annexesSoute(false)], exits: SORTIE_SOUTE },
  // t_lab : voir nomades/laboratoire.ts (même gréement que le chenillard, pose déployée)
  t_lab: { parts: [...laboratoireNomade(false), ...annexesLaboratoire(false)] },
  // t_workshop : voir nomades/atelier.ts (même gréement que le chenillard, pose déployée)
  t_workshop: { parts: [...atelierNomade(false), ...annexesAtelier(false)], exits: SORTIE_ATELIER },
  // t_bastion : voir nomades/bastion.ts (même gréement que le chenillard, pose déployée)
  t_bastion: { parts: [...bastionNomade(false), ...annexesBastion(false)] },
  // t_pole : poteau relais planté par le générateur nomade (voir nomades/poteau.ts)
  t_pole: { parts: poteauNomade() },
  // t_beacon : balise sismique plantée par le pisteur, presque à ras du sol (voir nomades/guerilla.ts)
  t_beacon: { parts: baliseSismique() },
  // ark_dock : campement de l'Arche déployée, 4 × 4 cases sous elle (voir nomades/arche-camp.ts)
  ark_dock: { parts: campArche() },
});

// ——— Unités ———

/**
 * Chenillard replié : gréement du module sur le châssis commun (`chariotNomade`, longueur `l`, largeur `w`), plus deux
 * variantes de pièces dépareillées (variante 0 : châssis d'origine ; voir nomades/variantes.ts), et le timon qu'il
 * sort quand il est attelé à l'Arche, jusqu'à `bout` (z de l'anneau, voir timonChenillard).
 */
function chenillard(parts: Part[], l = 2.5, w = 1.0, bout = 1.74): Model {
  return { parts: [...parts, ...variantesChenillard(l / 2, w / 2, q(-(w / 2 - 0.17))), ...timonChenillard(l / 2, w / 2, bout)], variants: 3 };
}

/**
 * Timon d'attelage d'un chenillard attelé à l'Arche (pivot « si:attele », dessiné seulement quand il l'est) : fourche de
 * tubes de l'avant du châssis à un anneau posé sur le crochet du véhicule qui le précède. L'anneau est au bout du timon
 * de la simulation (son rayon plus 120, `convoi::TOW_GAP`) ramené à l'échelle du modèle : z ≈ 329 × étendue / 480 pour
 * un chenillard de rayon 209 (1,74 ; foreuse 2,03 ; bastion 1,9), 2,34 pour l'atelier.
 */
function timonChenillard(hl: number, hw: number, bout: number): Part[] {
  const p = "si:attele#fixe_timon";
  return [
    // fourche, traverse sur l'avant du châssis
    { shape: "box", size: [q(hw * 1.3), 0.08, 0.08], pos: [0, 0.4, q(hl + 0.02)], color: "dark", pivot: p },
    { shape: "tube", radius: 0.045, sides: 5, path: [[q(hw * 0.6), 0.4, q(hl + 0.02)], [0.06, 0.42, q(bout - 0.22)]], color: "rust", mirror: true, pivot: p },
    // tête de timon et anneau
    { shape: "box", size: [0.16, 0.12, 0.26], pos: [0, 0.42, q(bout - 0.2)], color: "steel", pivot: p },
    { shape: "box", size: [0.22, 0.08, 0.14], pos: [0, 0.42, q(bout - 0.07)], color: "dark", pivot: p },
    // chaîne de sûreté
    { shape: "tube", radius: 0.02, sides: 4, path: [[0.12, 0.36, q(hl + 0.02)], [0.1, 0.3, q((hl + bout) / 2)], [0.08, 0.38, q(bout - 0.1)]], color: "steel", fine: true, pivot: p },
  ];
}

/** Projecteur de l'Arche tourné vers l'avant : boîtier à facettes, verre lumineux, visière (moins cher qu'un phare tourné). */
function projecteur(pos: Vec3, r: number, glow: C, mirror = false): Part[] {
  const [x, y, z] = pos;
  return [
    { shape: "cylinder", sides: 8, radius: q(r * 1.2), height: q(r * 1.4), pos: [x, y, q(z - r * 0.5)], rot: [90, 0, 0], color: "steel", mirror, fine: true },
    { shape: "cylinder", sides: 8, radius: r, height: 0.01, pos: [x, y, q(z + r * 0.22)], rot: [90, 0, 0], color: glow, mirror },
    { shape: "box", size: [q(r * 2.6), q(r * 0.18), q(r * 0.7)], pos: [x, q(y + r * 1.25), q(z + r * 0.1)], color: "dark", mirror, fine: true },
  ];
}

export const TRANSH_UNIT_MODELS: Record<string, Model> = nomades({
  // ark : l'Arche, chenillard-ville ; quatre trains de chenilles larges sous une caisse longue à jupes d'équipe,
  // tourelle de proue à canon (pivot « tourelle »), passerelle à fente vitrée, rangée de tentes sur arceaux et
  // cheminées, grue couchée, tourelle antiaérienne arrière à deux fûts (pivot « tourelle_aa »), coffres et mât
  ark: {
    parts: [
      ...chenille(1.0, 2.1, 0.66, 0.5, 0, 1.18, 0.3, true),
      ...chenille(1.0, 2.1, 0.66, 0.5, 0, -1.18, 0.3, true),
      { shape: "box", size: [0.14, 0.06, 4.6], pos: [0.79, 0.7, 0], color: "rust", mirror: true },
      { shape: "box", size: [0.04, 0.22, 4.1], pos: [1.29, 0.6, 0], color: "faction", mirror: true },
      // caisse longue à proue inclinée, pont
      { shape: "extrude", profile: [[-2.4, 0.24], [2.0, 0.24], [2.45, 0.55], [2.3, 0.92], [-2.3, 0.92], [-2.42, 0.6]], depth: 1.44, bevel: 0.04, rot: [0, -90, 0], color: "dark" },
      { shape: "box", size: [2.1, 0.06, 4.5], pos: [0, 0.94, -0.05], color: "metal" },
      ...[-0.7, 0, 0.7].map((x): Part => ({ shape: "box", size: [0.02, 0.012, 4.3], pos: [x, 0.975, -0.05], color: "dark", fine: true })),
      // tourelle de proue (pivot) : couronne, caisse à pans, fût
      { shape: "cylinder", sides: 12, radius: 0.46, height: 0.14, pos: [0, 1.04, 1.7], color: "steel", pivot: CANON },
      { shape: "extrude", profile: [[-0.38, -0.42], [0.38, -0.42], [0.44, 0.02], [0.3, 0.4], [-0.3, 0.4], [-0.44, 0.02]], depth: 0.32, bevel: 0.04, pos: [0, 1.26, 1.66], rot: [90, 0, 0], color: "metal", parent: CANON },
      { shape: "box", size: [0.5, 0.03, 0.5], pos: [0, 1.43, 1.64], color: "faction", parent: CANON },
      ...recul(CANON, [0, 1.04, 1.7], [0, 0, -0.2], "canon", [
        { shape: "cylinder", sides: 8, radius: 0.075, height: 0.9, pos: [0, 1.26, 2.43], rot: [90, 0, 0], color: "steel" },
        { shape: "cylinder", sides: 8, radius: 0.11, height: 0.14, pos: [0, 1.26, 2.86], rot: [90, 0, 0], color: "dark" },
      ]),
      { shape: "lathe", sides: 8, pos: [0, 1.26, 1.94], rot: [90, 0, 0], color: "dry", parent: CANON, profile: [[0, 0], [0.17, 0], [0.12, 0.12], [0, 0.14]] },
      // passerelle : caisse d'acier, fente vitrée, toit de bâche, gyrophare
      { shape: "bevel", size: [1.7, 0.5, 0.62], pos: [0, 1.22, 0.85], bevel: 0.05, color: "metal" },
      { shape: "box", size: [1.3, 0.1, 0.03], pos: [0, 1.36, 1.165], color: "glass" },
      { shape: "box", size: [1.8, 0.08, 0.72], pos: [0, 1.5, 0.85], color: "rust" },
      { shape: "sphere", radius: 0.05, pos: [0.6, 1.72, 0.85], color: "amber" },
      { shape: "box", size: [0.14, 0.07, 0.03], pos: [0.85, 0.72, 2.36], color: "amber", mirror: true },
      // rangée de tentes sur arceaux
      ...bache(-0.3, 0.97, -0.05, 0.62, 0.66, 0.95, "rust", 1, false),
      ...bache(0, 0.97, -1.22, 0.86, 0.74, 1.05, "dry", 1, false),
      // cheminées
      { shape: "lathe", sides: 10, pos: [0.62, 0.97, 0.38], color: "dark", profile: [[0, 0], [0.15, 0], [0.11, 0.12], [0.11, 1.25], [0.14, 1.36], [0, 1.36]] },
      { shape: "cylinder", sides: 6, radius: 0.18, height: 0.03, pos: [0.62, 2.42, 0.38], color: "rust" },
      { shape: "lathe", sides: 10, pos: [-0.75, 0.97, -0.68], color: "dark", profile: [[0, 0], [0.13, 0], [0.09, 0.12], [0.09, 1.0], [0.12, 1.1], [0, 1.1]] },
      { shape: "cylinder", sides: 6, radius: 0.16, height: 0.03, pos: [-0.75, 2.12, -0.68], color: "rust" },
      // grue couchée le long du flanc droit
      { shape: "cylinder", sides: 8, radius: 0.13, height: 0.24, pos: [0.82, 1.09, -2.0], color: "dark" },
      { shape: "truss", size: [0.14, 0.14, 1.7], sides: 3, count: 6, radius: 0.014, pos: [0.86, 1.24, -1.1], rot: [3, 0, 0], color: "faction" },
      { shape: "box", size: [0.1, 0.16, 0.12], pos: [0.86, 1.18, -0.24], color: "hazard" },
      // tourelle antiaérienne arrière (pivot) : socle, caisse, deux fûts relevés
      { shape: "cylinder", sides: 10, radius: 0.3, height: 0.14, pos: [0, 1.04, -2.02], color: "steel", pivot: FLAK },
      { shape: "box", size: [0.44, 0.26, 0.4], pos: [0, 1.24, -2.04], color: "metal", parent: FLAK },
      ...recul(FLAK, [0, 1.04, -2.02], reculIncl(0.08, 50), "futs", [
        incl([0.13, 1.3, -1.95], 50, 0.35, 0, { shape: "cylinder", sides: 6, radius: 0.04, height: 0.7, rot: [90, 0, 0], color: "steel", mirror: true }),
        incl([0.13, 1.3, -1.95], 50, 0.72, 0, { shape: "cylinder", sides: 8, radius: 0.055, height: 0.1, rot: [90, 0, 0], color: "dark", mirror: true, fine: true }),
      ]),
      { shape: "box", size: [0.3, 0.03, 0.2], pos: [0, 1.38, -2.1], color: "faction", parent: FLAK },
      // coffres sanglés sur le pont, mât à fanion
      ...coffre([-0.78, 1.08, 0.38], [0.36, 0.22, 0.4], "wood"),
      ...coffre([-0.78, 1.08, -2.0], [0.4, 0.22, 0.4], "rust"),
      { shape: "cylinder", sides: 6, radius: 0.025, height: 1.5, pos: [-0.45, 2.2, 0.75], color: "steel", fine: true },
      { shape: "box", size: [0.02, 0.22, 0.38], pos: [-0.45, 2.8, 0.56], color: "faction", fine: true },
      { shape: "sphere", radius: 0.04, pos: [-0.45, 2.96, 0.75], color: "amber", fine: true },
      // ——— finitions (formes composées) ———
      // couronnes dentées des deux tourelles, sur le pont
      { shape: "gear", radius: 0.53, inner: 0.42, height: 0.05, count: 14, tooth: 0.05, pos: [0, 0.99, 1.7], color: "dark", fine: true },
      { shape: "gear", radius: 0.36, inner: 0.27, height: 0.05, count: 10, tooth: 0.045, pos: [0, 0.99, -2.02], color: "dark", fine: true },
      // pont : joints des tôles en travers, rivets des bords, trappe à volant à l'avant gauche
      joints([-1.0, 0.975, 2.1], [1.0, 0.975, 2.1], 6, [0, 0, -0.8], 0.014),
      ...boulons([1.0, 0.975, 2.05], [1.0, 0.975, -2.15], 6, "y", 0.02, { mirror: true }),
      { shape: "cylinder", sides: 8, radius: 0.16, height: 0.04, pos: [-0.7, 0.99, 2.05], color: "metal" },
      { shape: "box", size: [0.2, 0.03, 0.03], pos: [-0.7, 1.02, 2.05], color: "steel", fine: true },
      // proue : phares, tôles rapportées sur le plan incliné
      ...projecteur([0.45, 0.8, 2.37], 0.06, "amber", true),
      { shape: "box", size: [0.42, 0.24, 0.03], pos: [0.0, 0.7, 2.4], rot: [-22, 0, 0], color: "rust", fine: true },
      // tourelle de proue : rivets du toit, épiscopes, tourelleau, lance-fumigènes, frettes du fût
      ...[-0.21, 0.21].map((z): Part => ({ ...rivets({ shape: "box", pos: [0, 1.43, 1.64] }, [-0.21, 0.02, z], [0.21, 0.02, z], 4, 0.018), parent: CANON })),
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.06, pos: [-0.14, 1.47, 1.56], color: "metal", parent: CANON },
      { shape: "box", size: [0.07, 0.05, 0.05], pos: [0.16, 1.47, 1.86], color: "glass", parent: CANON, fine: true, repeat: { count: 2, step: [-0.32, 0, 0] } },
      { shape: "cylinder", sides: 6, radius: 0.032, height: 0.14, pos: [0.4, 1.32, 1.84], rot: [-30, 0, 0], color: "dark", parent: CANON, fine: true, mirror: true, repeat: { count: 2, step: [0, 0.08, -0.05] } },
      // passerelle : grilles des flancs, rivets du toit, antenne fouet, projecteur, rambarde
      ...aeration([0.852, 1.18, 0.85], [0.36, 0.2, 0.03], 4, [0, 90, 0], "steel", { mirror: true, fine: true }),
      ...boulons([0.86, 1.545, 0.56], [0.86, 1.545, 1.14], 4, "y", 0.018, { mirror: true }),
      ...antenne([0.75, 1.54, 0.62], 0.8, "amber"),
      { shape: "box", size: [0.1, 0.08, 0.1], pos: [-0.62, 1.58, 1.1], color: "dark", fine: true },
      ...projecteur([-0.62, 1.68, 1.12], 0.06, "glow"),
      cable([[-0.86, 1.54, 0.55], [-0.86, 1.68, 0.55], [-0.86, 1.68, 1.15], [-0.86, 1.54, 1.15]], 0.012, "steel"),
      // tentes : haubans jusqu'au pont
      ...([[-0.3, -0.05, 0.62, 0.66], [0, -1.22, 0.86, 0.74]] as const).flatMap(([cx, z, rx, ry]) => [1, -1].flatMap((s) => [0.3, -0.3].map((dz) => cable([[q(cx + s * rx * 0.77), q(0.97 + ry * 0.64), q(z + dz)], [q(cx + s * (rx + 0.08)), 0.975, q(z + dz)]], 0.01, "dry")))),
      // cheminées : frettes ; grue : poulie, câble, crochet
      { shape: "cylinder", sides: 6, radius: 0.125, height: 0.04, pos: [0.62, 1.5, 0.38], color: "rust", fine: true, repeat: { count: 2, step: [0, 0.5, 0] } },
      { shape: "cylinder", sides: 6, radius: 0.105, height: 0.04, pos: [-0.75, 1.4, -0.68], color: "rust", fine: true, repeat: { count: 2, step: [0, 0.4, 0] } },
      { shape: "cylinder", sides: 8, radius: 0.07, height: 0.05, pos: [0.86, 1.28, -0.26], rot: [0, 0, 90], color: "steel", fine: true },
      cable([[0.86, 1.21, -0.24], [0.86, 1.06, -0.16]], 0.008, "black"),
      { shape: "box", size: [0.02, 0.06, 0.05], pos: [0.86, 1.03, -0.15], color: "steel", fine: true },
      // pont avant : fûts de carburant cerclés à droite, roue de rechange et caisse à gauche
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.26, pos: [0.82, 1.1, 1.36], color: "red", repeat: { count: 2, step: [0, 0, 0.23] } },
      { shape: "cylinder", sides: 8, radius: 0.104, height: 0.02, pos: [0.82, 1.15, 1.36], color: "dark", fine: true, repeat: { count: 2, step: [0, 0, 0.23] } },
      { shape: "cylinder", sides: 10, radius: 0.18, height: 0.08, pos: [-0.8, 1.02, 1.55], color: "rubber" },
      { shape: "cylinder", sides: 6, radius: 0.09, height: 0.09, pos: [-0.8, 1.02, 1.55], color: "steel", fine: true },
      // haubans du mât
      cable([[-0.45, 2.7, 0.75], [-0.84, 1.55, 1.12]], 0.008, "steel"),
      cable([[-0.45, 2.7, 0.75], [-0.1, 1.55, 0.58]], 0.008, "steel"),
      // rampe de débarquement du flanc gauche (pivot « porte|… »)
      ...rampeArche(),
      // déploiement : stabilisateurs, volets en auvent, mât télescopique (pivots « dep|… », voir nomades/arche-camp.ts)
      ...deploiementArche(),
      // améliorations installées : gaillard, bloc arrière, encorbellements (pivots « si:… », voir nomades/arche.ts)
      ...ameliorationsArche(),
    ],
    // unités produites (sans remorque atelier), tourelles qui sortent et rentrent, chariots de convoi : flanc gauche
    exits: SORTIE_ARCHE,
  },
  // ark_car : remorque du convoi de l'Arche, qui porte une amélioration de pont ou de soutien (voir nomades/remorque.ts)
  ark_car: { parts: remorqueArche(), exits: SORTIE_REMORQUE },
  // ch_drill : chariot foreuse, la foreuse repliée sur son chariot ; il se déploie en foreuse nomade (voir foreuseNomade).
  // Chenillards : trois variantes du châssis (voir chenillard), le module déployé n'en a pas
  ch_drill: chenillard([...foreuseNomade(true), ...annexesForeuse(true)], 2.5, 1.0, 2.03),
  ch_furnace: chenillard([...fonderieNomade(true), ...annexesFonderie(true)]),
  ch_assembler: chenillard([...assembleurNomade(true), ...annexesAssembleur(true)]),
  ch_refinery: chenillard([...raffinerieNomade(true), ...annexesRaffinerie(true)]),
  ch_generator: chenillard([...generateurNomade(true), ...annexesGenerateur(true)]),
  ch_hold: chenillard([...souteNomade(true), ...annexesSoute(true)]),
  ch_lab: chenillard([...laboratoireNomade(true), ...annexesLaboratoire(true)]),
  ch_workshop: chenillard([...atelierNomade(true), ...annexesAtelier(true)], 3.3, 1.5, 2.34),
  ch_bastion: chenillard([...bastionNomade(true), ...annexesBastion(true)], 2.5, 1.0, 1.9),
  // t_cart : chariot de convoi attelé à une soute (voir nomades/convoi.ts)
  t_cart: { parts: chariotConvoi() },
  // t_shield_cart : chariot bouclier, projecteur de bulle (voir nomades/bouclier.ts)
  t_shield_cart: { parts: chariotBouclier() },
  // mecano : droïde de l'atelier, émetteur de rayon tracteur sur le dos (voir nomades/mecano.ts)
  mecano: { parts: mecano() },
  // emp_mine : mine IEM roulante (voir tripode.ts)
  emp_mine: empMine,
  // t_shaped_mine : mine à charge creuse, la galette de la mine IEM coiffée d'un cône renversé (nomades/guerilla.ts)
  t_shaped_mine: mineCreuse,
  // t_mine_cart : chariot mineur, râtelier de six mines et goulotte de largage (nomades/guerilla.ts)
  t_mine_cart: { parts: chariotMineur(), exits: SORTIE_MINEUR },
  // t_roll_droid : le droïde roulant (voir anciens.ts) en métal rouillé ; déployé, une bâche roulée sanglée sur la
  // coque dorsale et un fanion d'équipe sur une antenne, comme les autres équipages nomades ; laser simple d'origine,
  // canons et équipement selon ses améliorations (nomades/droide.ts)
  t_roll_droid: droideRoulant("rust", [
    // noyau fixe (caché dans la roue, puis dans le bassin) : le corps du modèle n'est pas vide, et prend donc les
    // matières de récupération (un corps vide aurait un triangle de repli sans matière nomade)
    { shape: "sphere", radius: 0.09, detail: 0, pos: [0, 0.62, -0.14], color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.075, height: 0.36, pos: [0, 1.22, -0.44], rot: [0, 0, 90], color: "dry", parent: "deplie_tourelle" },
    { shape: "torus", radius: 0.08, tube: 0.012, sides: 8, pos: [0.1, 1.22, -0.44], rot: [0, 90, 0], color: "dark", mirror: true, parent: "deplie_tourelle" },
    { shape: "cylinder", sides: 4, radius: 0.012, height: 0.46, pos: [-0.14, 1.5, -0.3], color: "steel", fine: true, parent: "deplie_tourelle" },
    { shape: "box", size: [0.01, 0.1, 0.16], pos: [-0.14, 1.66, -0.38], color: "faction", parent: "deplie_tourelle" },
    // améliorations visibles (voir nomades/droide.ts)
    ...equipementDroideNomade(),
  ], canonsDroideNomade()),
  // tourelles déployables de l'Arche (voir nomades/arche.ts)
  turret_gun: { parts: tourelleArche(0) },
  turret_aa: { parts: tourelleArche(1) },
  turret_mortar: { parts: tourelleArche(2) },
  // tracker : pisteur, buggy léger ; quatre roues à pneus, caisse ouverte d'équipe, arceau de sécurité, pare-soleil
  // de toile, mât d'observation (pivot « tourelle ») à optique ambre et mitrailleuse, bidons
  tracker: {
    parts: [
      // roues : elles tournent avec la distance parcourue (origine des pivots sur les essieux)
      { use: "axe", pos: [0, 0.3, 0.7], pivot: "roue|0.3#av" },
      { use: "axe", pos: [0, 0.3, -0.7], pivot: "roue|0.3#ar" },
      { use: "roue_d", pos: [0.62, 0.3, 0.7], scale: [0.6, 0.6, 0.6], mirror: true, pivot: "roue|0.3#av" },
      { use: "roue_d", pos: [0.62, 0.3, -0.7], scale: [0.6, 0.6, 0.6], mirror: true, pivot: "roue|0.3#ar" },
      { shape: "box", size: [1.1, 0.06, 0.1], pos: [0, 0.3, 0.7], color: "dark" },
      { shape: "box", size: [1.1, 0.06, 0.1], pos: [0, 0.3, -0.7], color: "dark" },
      // caisse ouverte
      { shape: "extrude", profile: [[-1.0, 0.25], [0.85, 0.25], [1.05, 0.42], [0.95, 0.55], [-0.95, 0.58], [-1.02, 0.42]], depth: 0.82, bevel: 0.03, rot: [0, -90, 0], color: "faction" },
      { shape: "box", size: [0.6, 0.04, 0.9], pos: [0, 0.59, -0.05], color: "dark" },
      { shape: "box", size: [0.6, 0.12, 0.03], pos: [0, 0.68, 0.55], rot: [-30, 0, 0], color: "glass" },
      // arceau de sécurité, pare-soleil
      { shape: "tube", radius: 0.025, sides: 5, path: [[0.36, 0.58, 0.45], [0.33, 1.0, 0.25], [0.33, 1.0, -0.3], [0.36, 0.58, -0.5]], bend: 0.1, color: "steel", mirror: true },
      ...toitPisteur(),
      // phares, bidons et roue de secours
      { shape: "box", size: [0.08, 0.06, 0.03], pos: [0.3, 0.5, 1.03], color: "amber", mirror: true },
      ...[0.22, -0.22].map((x): Part => ({ shape: "bevel", size: [0.14, 0.2, 0.12], pos: [x, 0.66, -0.88], bevel: 0.02, color: "rust" })),
      { use: "roue_d", pos: [0, 0.68, -1.04], rot: [90, 0, 0], scale: [0.45, 0.45, 0.45] },
      // mât d'observation (pivot) : fût télescopique, tête optique, mitrailleuse
      { shape: "cylinder", sides: 8, radius: 0.09, height: 0.1, pos: [0, 0.65, -0.3], color: "steel", pivot: "tourelle" },
      { shape: "cylinder", sides: 6, radius: 0.035, height: 0.9, pos: [0, 1.1, -0.3], color: "rust", parent: "tourelle" },
      { shape: "cylinder", sides: 6, radius: 0.025, height: 0.5, pos: [0, 1.7, -0.3], color: "steel", parent: "tourelle" },
      { shape: "bevel", size: [0.22, 0.12, 0.14], pos: [0, 1.98, -0.3], bevel: 0.02, color: "dark", parent: "tourelle" },
      { shape: "cylinder", sides: 8, radius: 0.04, height: 0.04, pos: [0.06, 1.98, -0.22], rot: [90, 0, 0], color: "amber", mirror: true, parent: "tourelle" },
      // mitrailleuse d'origine (cachée par une autre arme)
      noyau(ARME_PISTEUR, [0, 0.78, -0.3]),
      { shape: "box", size: [0.1, 0.1, 0.24], pos: [0, 0.78, -0.25], color: "dark", parent: ARME_PISTEUR },
      ...recul(ARME_PISTEUR, [0, 0.78, -0.3], [0, 0, -0.06], "canon", [{ shape: "cylinder", sides: 6, radius: 0.025, height: 0.5, pos: [0, 0.8, 0.1], rot: [90, 0, 0], color: "steel" }]),
      ...finitionsPisteur(),
      ...equipementPisteur(),
      ...variantesPisteur(),
    ],
  },
  // rider : cavalier, char rapide à chenilles larges ; caisse basse à glacis, jupes d'équipe, tourelle plate à pans
  // (pivot « tourelle ») à canon moyen et masque de toile, rouleaux de bâche et bidons sur la plage arrière
  rider: {
    parts: [
      ...chenille(0.62, 2.2, 0.42, 0.36, 0, 0, 0.25, true),
      { shape: "bevel", size: [0.1, 0.04, 2.1], pos: [0.43, 0.45, 0], bevel: 0.015, color: "metal", mirror: true },
      ...jupesCavalier(),
      { shape: "extrude", profile: [[-1.1, 0.16], [0.8, 0.16], [1.15, 0.36], [0.9, 0.56], [-1.0, 0.58], [-1.12, 0.42]], depth: 0.86, bevel: 0.03, rot: [0, -90, 0], color: "dark" },
      { shape: "bevel", size: [1.2, 0.05, 0.6], pos: [0, 0.58, 0.55], bevel: 0.015, color: "metal" },
      { shape: "box", size: [0.1, 0.06, 0.03], pos: [0.35, 0.45, 1.06], color: "amber", mirror: true },
      // plage arrière : rouleaux de bâche, bidons
      ...groupe(PLAGE_CAVALIER, [
        { shape: "cylinder", sides: 8, radius: 0.09, height: 1.0, pos: [0, 0.68, -0.92], rot: [0, 0, 90], color: "dry" },
        { shape: "box", size: [0.06, 0.2, 0.2], pos: [0.25, 0.68, -0.92], color: "faction" },
        ...[0.35, -0.35].map((x): Part => ({ shape: "bevel", size: [0.14, 0.18, 0.12], pos: [x, 0.66, -0.7], bevel: 0.02, color: "rust" })),
        { shape: "tube", radius: 0.035, path: [[0.4, 0.5, -1.05], [0.4, 0.75, -1.12]], color: "rust" },
      ]),
      // tourelle (pivot)
      { shape: "extrude", profile: [[-0.4, -0.45], [0.4, -0.45], [0.46, 0.05], [0.28, 0.4], [-0.28, 0.4], [-0.46, 0.05]], depth: 0.24, bevel: 0.04, pos: [0, 0.72, -0.05], rot: [90, 0, 0], color: "metal", pivot: "tourelle" },
      { shape: "extrude", profile: [[-0.4, -0.45], [0.4, -0.45], [0.46, 0.05], [0.28, 0.4], [-0.28, 0.4], [-0.46, 0.05]], depth: 0.04, pos: [0, 0.85, -0.07], rot: [90, 0, 0], scale: [0.76, 0.76, 1], color: "faction", parent: "tourelle" },
      noyau(ARME_CAVALIER, [0, 0.72, -0.05]),
      { shape: "lathe", sides: 8, pos: [0, 0.72, 0.3], rot: [90, 0, 0], color: "dry", parent: ARME_CAVALIER, profile: [[0, 0], [0.15, 0], [0.11, 0.12], [0, 0.14]] },
      ...recul(ARME_CAVALIER, [0, 0.72, -0.05], [0, 0, -0.14], "canon", [{ shape: "lathe", sides: 10, pos: [0, 0.72, 0.34], rot: [90, 0, 0], color: "steel", profile: fut(0.05, 0.95) }]),
      { shape: "cylinder", sides: 8, radius: 0.09, height: 0.06, pos: [-0.15, 0.89, -0.2], color: "dark", parent: "tourelle" },
      { shape: "tube", radius: 0.01, sides: 4, path: [[0.22, 0.85, -0.35], [0.22, 1.35, -0.42]], color: "steel", parent: "tourelle", fine: true },
      ...finitionsCavalier(),
      ...equipementCavalier(),
      ...variantesCavalier(),
    ],
  },
  // harrow : herse, défense antiaérienne mobile ; chenillard léger, tourelle (pivot « tourelle ») portant quatre
  // canons relevés vers le ciel en deux nacelles, jupe de toile, viseur ambre
  harrow: {
    parts: [
      ...chenille(0.6, 2.0, 0.42, 0.34, 0, 0, 0.25, true),
      { shape: "bevel", size: [0.1, 0.04, 1.9], pos: [0.42, 0.45, 0], bevel: 0.015, color: "metal", mirror: true },
      ...jupesHerse(),
      { shape: "extrude", profile: [[-1.0, 0.16], [0.75, 0.16], [1.05, 0.36], [0.85, 0.56], [-0.9, 0.58], [-1.02, 0.42]], depth: 0.82, bevel: 0.03, rot: [0, -90, 0], color: "dark" },
      { shape: "bevel", size: [0.9, 0.24, 0.42], pos: [0, 0.66, 0.6], bevel: 0.03, color: "metal" },
      { shape: "box", size: [0.6, 0.06, 0.03], pos: [0, 0.72, 0.815], color: "glass" },
      ...groupe(COFFRE_HERSE, coffre([0, 0.68, -0.82], [0.7, 0.2, 0.3], "rust")),
      // tourelle (pivot) : couronne, caisse, jupe de toile
      { shape: "cylinder", sides: 12, radius: 0.4, height: 0.12, pos: [0, 0.64, -0.15], color: "steel", pivot: "tourelle" },
      { shape: "bevel", size: [0.56, 0.3, 0.6], pos: [0, 0.85, -0.18], bevel: 0.05, color: "metal", parent: "tourelle" },
      { shape: "lathe", sides: 8, pos: [0, 0.7, -0.18], rot: [0, 22.5, 0], color: "dry", parent: "tourelle", profile: [[0.42, 0], [0.46, 0], [0.38, 0.18], [0.34, 0.18]] },
      { shape: "box", size: [0.3, 0.03, 0.3], pos: [0, 1.01, -0.25], color: "faction", parent: "tourelle" },
      { shape: "box", size: [0.12, 0.08, 0.1], pos: [-0.12, 1.06, 0.02], color: "dark", parent: "tourelle" },
      { shape: "box", size: [0.08, 0.04, 0.02], pos: [-0.12, 1.06, 0.075], color: "amber", parent: "tourelle" },
      // deux nacelles relevées, deux fûts chacune (cachées par une autre arme)
      noyau(ARME_HERSE, [0, 0.85, -0.15]),
      incl([0.4, 0.9, -0.3], 52, 0.05, 0, { shape: "bevel", size: [0.18, 0.24, 0.5], bevel: 0.03, color: "rust", mirror: true, parent: ARME_HERSE }),
      incl([0.4, 0.9, -0.3], 52, 0.05, 0.125, { shape: "box", size: [0.14, 0.02, 0.36], color: "faction", mirror: true, parent: ARME_HERSE }),
      ...recul(ARME_HERSE, [0, 0.85, -0.15], reculIncl(0.1, 52), "futs", [
        incl([0.35, 0.92, -0.3], 52, 0.75, 0, { shape: "cylinder", sides: 6, radius: 0.03, height: 1.2, rot: [90, 0, 0], color: "steel", mirror: true }),
        incl([0.45, 0.92, -0.3], 52, 0.75, 0, { shape: "cylinder", sides: 6, radius: 0.03, height: 1.2, rot: [90, 0, 0], color: "steel", mirror: true }),
        incl([0.35, 0.92, -0.3], 52, 1.33, 0, { shape: "cylinder", sides: 6, radius: 0.045, height: 0.1, rot: [90, 0, 0], color: "dark", mirror: true, fine: true }),
        incl([0.45, 0.92, -0.3], 52, 1.33, 0, { shape: "cylinder", sides: 6, radius: 0.045, height: 0.1, rot: [90, 0, 0], color: "dark", mirror: true, fine: true }),
      ]),
      incl([0.4, 0.92, -0.3], 52, 0.62, 0, { shape: "box", size: [0.18, 0.06, 0.06], color: "dark", mirror: true, parent: ARME_HERSE, fine: true }),
      ...finitionsHerse(),
      ...equipementHerse(),
      ...variantesHerse(),
    ],
  },
  // towed_gun : canon tracté ; petit tracteur à chenilles et cabine bâchée à l'avant, affût à deux roues et flèches
  // jointes à l'arrière, long fût d'acier relevé (pivot « tourelle ») au-dessus du tracteur, bouclier de toile ;
  // béquilles écartées et bêches (pivot « deplie », visibles quand l'unité est déployée)
  towed_gun: {
    parts: [
      // tracteur
      ...chenille(0.45, 1.0, 0.36, 0.26, 0, 0.75, 0.25, true),
      { shape: "bevel", size: [0.66, 0.3, 1.0], pos: [0, 0.4, 0.75], bevel: 0.04, color: "dark" },
      { shape: "bevel", size: [0.66, 0.24, 0.42], pos: [0, 0.66, 0.92], bevel: 0.03, color: "metal" },
      { shape: "box", size: [0.5, 0.06, 0.03], pos: [0, 0.7, 1.135], color: "glass" },
      ...bacheCanon(bache(0, 0.78, 0.92, 0.35, 0.12, 0.44, "dry", 1)),
      { shape: "box", size: [0.08, 0.05, 0.03], pos: [0.24, 0.5, 1.255], color: "amber", mirror: true },
      ...coffre([0, 0.62, 0.42], [0.56, 0.16, 0.3], "rust"),
      // timon
      { shape: "tube", radius: 0.035, sides: 4, path: [[0, 0.3, 0.25], [0, 0.3, -0.1]], color: "steel" },
      // affût : essieu, deux roues, flèches jointes
      { use: "axe", pos: [0, 0.3, -0.35], pivot: "roue|0.3#affut" },
      { use: "roue_d", pos: [0.42, 0.3, -0.35], scale: [0.4, 0.6, 0.6], mirror: true, pivot: "roue|0.3#affut" },
      { shape: "box", size: [0.8, 0.08, 0.1], pos: [0, 0.3, -0.35], color: "dark" },
      { shape: "tube", radius: 0.04, sides: 4, path: [[0.12, 0.3, -0.4], [0.06, 0.12, -1.25]], color: "rust", mirror: true },
      { shape: "box", size: [0.24, 0.12, 0.06], pos: [0, 0.08, -1.27], color: "dark" },
      // pièce (pivot) : berceau, bouclier de toile, long fût relevé
      { shape: "cylinder", sides: 10, radius: 0.2, height: 0.1, pos: [0, 0.4, -0.35], color: "steel", pivot: "tourelle" },
      { shape: "bevel", size: [0.3, 0.2, 0.5], pos: [0, 0.55, -0.4], bevel: 0.03, color: "metal", parent: "tourelle" },
      noyau(BOUCLIER_CANON, [0, 0.55, -0.35]),
      { shape: "box", size: [0.7, 0.36, 0.04], pos: [0, 0.68, -0.18], rot: [-10, 0, 0], color: "dry", parent: BOUCLIER_CANON },
      { shape: "box", size: [0.7, 0.06, 0.045], pos: [0, 0.82, -0.2], rot: [-10, 0, 0], color: "faction", parent: BOUCLIER_CANON },
      noyau(ARME_CANON, [0, 0.55, -0.35]),
      ...recul(ARME_CANON, [0, 0.55, -0.35], reculIncl(0.25, 14), "canon", [incl([0, 0.62, -0.45], 14, 0, 0, { shape: "lathe", sides: 10, rot: [90, 0, 0], color: "steel", profile: fut(0.055, 2.0) })]),
      incl([0, 0.62, -0.45], 14, 0.4, -0.09, { shape: "cylinder", sides: 6, radius: 0.03, height: 0.6, rot: [90, 0, 0], color: "dark", parent: ARME_CANON, fine: true }),
      // béquilles écartées, vérins et bêches (déployé)
      { shape: "cylinder", sides: 6, radius: 0.05, height: 0.08, pos: [0, 0.3, -0.5], color: "dark", pivot: "deplie" },
      { shape: "tube", radius: 0.035, sides: 4, path: [[0.15, 0.3, -0.5], [0.75, 0.12, -1.0]], color: "rust", mirror: true, parent: "deplie" },
      { shape: "box", size: [0.22, 0.16, 0.05], pos: [0.78, 0.06, -1.03], rot: [0, -40, 0], color: "dark", mirror: true, parent: "deplie" },
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.04, pos: [0.5, 0.02, -0.25], color: "dark", mirror: true, parent: "deplie" },
      { shape: "cylinder", sides: 6, radius: 0.03, height: 0.26, pos: [0.5, 0.15, -0.25], color: "steel", mirror: true, parent: "deplie" },
      ...finitionsCanon(),
      ...equipementCanon(),
      ...variantesCanon(),
    ],
  },
  // ram : bélier, chenillard d'assaut blindé ; chenilles larges sous garde-chenilles épais, caisse à plaques
  // rouille inclinées, grande proue d'éperonnage d'acier en chevron à dents, jupes d'équipe, échappements,
  // poste de pilotage bas à fente
  ram: {
    parts: [
      ...chenille(0.7, 2.3, 0.5, 0.42, 0, 0, 0.25, true),
      ...gardesBelier(),
      { shape: "box", size: [0.04, 0.22, 1.4], pos: [0.94, 0.42, -0.25], color: "faction", mirror: true },
      // caisse : flancs inclinés, dos bombé
      { shape: "extrude", profile: [[-1.2, 0.2], [0.9, 0.2], [1.1, 0.4], [0.9, 0.82], [-1.0, 0.86], [-1.2, 0.6]], depth: 0.96, bevel: 0.04, rot: [0, -90, 0], color: "dark" },
      { shape: "extrude", profile: [[-0.56, 0.58], [0.56, 0.58], [0.4, 1.02], [-0.4, 1.02]], depth: 1.6, bevel: 0.04, pos: [0, 0, -0.25], color: "rust" },
      { shape: "box", size: [0.7, 0.04, 1.3], pos: [0, 1.03, -0.3], color: "metal" },
      { shape: "box", size: [0.18, 0.05, 1.32], pos: [0, 1.06, -0.3], color: "faction" },
      // poste de pilotage bas à fente
      { shape: "bevel", size: [0.6, 0.18, 0.3], pos: [0, 1.12, 0.38], bevel: 0.03, color: "metal" },
      { shape: "box", size: [0.4, 0.04, 0.02], pos: [0, 1.14, 0.535], color: "glass" },
      // proue d'éperonnage : chevron d'acier, arête, dents, rails de fixation
      { shape: "extrude", profile: [[-0.98, 0.9], [0.98, 0.9], [0.98, 1.05], [0.2, 1.62], [-0.2, 1.62], [-0.98, 1.05]], depth: 0.52, bevel: 0.03, pos: [0, 0.42, 0], rot: [90, 0, 0], color: "steel" },
      { shape: "wedge", size: [1.4, 0.36, 0.5], pos: [0, 0.86, 0.8], color: "dark" },
      { shape: "box", size: [0.06, 0.03, 0.62], pos: [0, 0.88, 0.8], rot: [36, 0, 0], color: "faction" },
      ...groupe(DENTS_BELIER, [[0, 1.62], [0.42, 1.34], [0.8, 1.1]].map(([x, z]): Part => ({ shape: "cone", sides: 5, radius: 0.1, height: 0.42, pos: [x, 0.42, q(z + 0.14)], rot: [90, 0, 0], color: "dark", mirror: x !== 0 }))),
      { shape: "box", size: [0.1, 0.14, 0.5], pos: [0.45, 0.68, 0.75], color: "dark", mirror: true },
      { shape: "box", size: [1.6, 0.04, 0.05], pos: [0, 0.6, 1.0], color: "hazard", fine: true },
      // échappements, coffres
      ...groupe(POUPE_BELIER, [
        { shape: "tube", radius: 0.045, path: [[0.38, 0.8, -1.05], [0.38, 1.1, -1.1], [0.38, 1.16, -1.2]], bend: 0.06, color: "rust", mirror: true },
        ...coffre([0, 0.95, -1.08], [0.4, 0.16, 0.2], "wood"),
      ]),
      ...finitionsBelier(),
      ...equipementBelier(),
      ...variantesBelier(),
    ],
  },
  // mastiff : Mâtin, quadrupède d'assaut (voir nomades/matin.ts)
  mastiff: { parts: matin() },
  // shepherd : Berger, marcheur géant de commandement (voir nomades/berger.ts) ; ses jambes télescopiques le soulèvent
  shepherd: { parts: berger(), lift: { shepherd_legs: TELESCOPE }, exits: SORTIE_BERGER },
  // drover : Bouvier, bipède d'assaut (voir nomades/bouvier.ts)
  drover: { parts: bouvier() },
  // herder : Gardian, grand bipède d'assaut à épaules armées (voir nomades/gardian.ts)
  herder: { parts: gardian() },
});
