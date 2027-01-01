// Vaisseau amiral des Anciens : les deux hangars latéraux, un de chaque bord, reliés à la coque par trois bras. Chacun
// porte quatre vaisseaux d'attaque garés le nez vers le large sur un pont d'envol à ciel ouvert (balisage, catapultes,
// numéros), entre des arceaux ; un mur intérieur à fenêtres et sa tour de contrôle les séparent de la coque ; dessous,
// une galerie de portes éclairées, puis une carène à sa quille et sa tuyère.
//
// Les places sont celles de la simulation (sim/src/legataires/porteur.rs, `berth`) : rangs `RANGS` de l'avant vers
// l'arrière, place paire à droite (+x), impaire à gauche.
import type { Part, Vec3 } from "../types.ts";
import { aeration, antenne, cable, caisse, chevrons, echappement, faisceau, numero } from "../details.ts";
import { anneau, bloc, boite, carre, coque, cotes, dalle, dessus, ENVOL, fenetres, fin, flancs, galerie, GARE_X, HANGAR_X as X, miroir, pan, plaquer, plat, poser, q, RANGS, semer, zoneDe, type Contour, type XZ } from "./commun.ts";

/** Contour d'un hangar vu de dessus : bord extérieur de la poupe à la proue, puis bord intérieur en retour. */
const EXT: Contour = [[3.42, -4.72], [3.92, -4.62], [4.22, -4.2], [4.3, -3.7], [4.3, 2.55], [4.14, 3.2], [3.8, 3.86], [3.52, 4.06]];
const INT: Contour = [[3.24, 3.7], [2.98, 3.06], [2.88, 2.55], [2.88, -3.7], [2.98, -4.24]];
/** Le même contour rentré (ou sorti) de `r`, à peu près. */
const contour = (r: number): Contour => [...EXT, ...INT].map(([x, z]): XZ => [q(x - Math.sign(x - 3.55) * Math.min(r, Math.abs(x - 3.55) * 0.9)), q(z - Math.sign(z) * (Math.abs(z) > 3 ? r : 0))]);
/** Hauteurs : quille, carène, galerie, dalle du pont d'envol. */
const H0 = 0.52, H1 = 0.94, H2 = 1.2;
/** Séparations entre les places, et bouts du pont. */
const TRAVEES = [2.567, 1.1, -0.367, -1.833, -3.3];
/** Face extérieure du mur intérieur. */
const MUR = 3.0;

/** Arceau en travers du pont d'envol, à la hauteur `z` du vaisseau. */
function arceau(z: number, w: number): Part[] {
  const y = ENVOL;
  const p: Contour = [[2.94, y - 0.02], [2.94, y + 0.5], [3.06, y + 0.68], [3.3, y + 0.76], [3.62, y + 0.72], [3.95, y + 0.55], [4.2, y + 0.24], [4.27, y - 0.1], [4.2, y - 0.1], [4.12, y + 0.2], [3.9, y + 0.46], [3.6, y + 0.62], [3.32, y + 0.66], [3.12, y + 0.59], [3.03, y + 0.46], [3.03, y - 0.02]];
  const lueur: Contour = [[3.32, y + 0.662], [3.6, y + 0.622], [3.9, y + 0.462], [4.12, y + 0.202], [4.1, y + 0.185], [3.885, y + 0.44], [3.592, y + 0.598], [3.326, y + 0.636]];
  return [
    { shape: "extrude", profile: p, depth: w, bevel: 0.012, outline: true, pos: [0, 0, z], color: "light", ...miroir },
    { shape: "extrude", profile: lueur, depth: q(w * 0.5), pos: [0, 0, z], color: "glow", ...miroir, ...fin },
    bloc(4.25, y - 0.02, z, 0.09, 0.2, w + 0.06, "steel", 0.02, miroir),
    { shape: "sphere", radius: 0.02, pos: [4.29, q(y + 0.1), z], color: "amber", ...miroir, ...fin },
  ];
}

/** Une place du pont d'envol, au rang `z` : dalle d'appontage, balisage, catapulte, sabots, porte du mur, bras de ravitaillement. */
function place(z: number, rang: number): Part[] {
  const y = ENVOL;
  const oct: Contour = [[3.1, z - 0.4], [3.26, z - 0.58], [4.0, z - 0.58], [4.18, z - 0.44], [4.18, z + 0.44], [4.0, z + 0.58], [3.26, z + 0.58], [3.1, z + 0.4]];
  const petit: Contour = oct.map(([x, zz]): XZ => [q(3.64 + (x - 3.64) * 0.9), q(z + (zz - z) * 0.92)]);
  const plat90: Vec3 = [-90, 0, 0];
  return [
    dalle(oct, y, y + 0.012, "light", 0, miroir),
    dalle(petit, y + 0.004, y + 0.018, "rubber", 0, miroir),
    // catapulte : rainure, rail d'acier et filet lumineux jusqu'au bord
    boite(3.72, y + 0.019, z, 0.98, 0.008, 0.16, "black", miroir),
    boite(3.72, y + 0.024, z, 0.98, 0.01, 0.04, "steel", miroir),
    boite(3.76, y + 0.024, z + 0.07, 0.9, 0.008, 0.012, "glow", { ...miroir, ...fin }),
    boite(3.76, y + 0.024, z - 0.07, 0.9, 0.008, 0.012, "glow", { ...miroir, ...fin }),
    // feux de guidage et bande de danger au bord du vide
    boite(3.2, y + 0.024, z + 0.525, 0.03, 0.016, 0.03, "glow", { ...miroir, ...fin, repeat: { count: 9, step: [0.105, 0, 0] } }),
    boite(3.2, y + 0.024, z - 0.525, 0.03, 0.016, 0.03, "glow", { ...miroir, ...fin, repeat: { count: 9, step: [0.105, 0, 0] } }),
    ...chevrons([4.235, y + 0.004, z], 1.05, 0.06, 0.07, [-90, 0, 90], ["hazard", "black"], miroir),
    // sabots qui tiennent le vaisseau, chariot derrière lui
    ...[0.49, -0.49].map((d): Part => bloc(GARE_X - 0.1, y + 0.05, z + d, 0.28, 0.08, 0.06, "steel", 0.012, { ...miroir, ...fin })),
    ...[0.49, -0.49].map((d): Part => boite(GARE_X - 0.1, y + 0.095, z + d * 0.95, 0.22, 0.012, 0.035, "hazard", { ...miroir, ...fin })),
    // porte dans le mur : cadre, sas sombre, vitre, feu, bras de ravitaillement
    bloc(MUR + 0.012, y + 0.18, z, 0.04, 0.36, 0.62, "steel", 0.012, miroir),
    boite(MUR + 0.03, y + 0.16, z, 0.02, 0.3, 0.52, "black", miroir),
    boite(MUR + 0.036, y + 0.26, z, 0.02, 0.05, 0.44, "vitre", { ...miroir, ...fin }),
    boite(MUR + 0.036, y + 0.02, z, 0.05, 0.02, 0.5, "hazard", { ...miroir, ...fin }),
    boite(MUR + 0.042, y + 0.334, z, 0.02, 0.022, 0.36, rang % 2 ? "amber" : "glow", { ...miroir, ...fin }),
    { shape: "tube", radius: 0.016, sides: 6, path: [[MUR, y + 0.34, z + 0.36], [MUR + 0.14, y + 0.36, z + 0.34], [MUR + 0.2, y + 0.2, z + 0.24]], color: "copper", ...miroir, ...fin },
    bloc(MUR + 0.03, y + 0.34, z + 0.36, 0.07, 0.08, 0.08, "steel", 0.012, { ...miroir, ...fin }),
    // numéro de la place, lu du large (pas de copie miroir : les chiffres seraient à l'envers)
    ...numero([3.2, y + 0.021, q(z + 0.34)], 0.17, String(2 * rang + 1), [plat90[0], 0, 90], "light"),
    ...numero([-3.2, y + 0.021, q(z - 0.34)], 0.17, String(2 * rang + 2), [plat90[0], 0, -90], "light"),
  ];
}

/** Pont d'envol : dalle sombre, bordure claire, marquages, arceaux, places. */
function pontDEnvol(): Part[] {
  const y = ENVOL;
  return [
    // (revêtement mat, antidérapant : une dalle polie de cette taille éblouirait au soleil)
    dalle(contour(0), H2, y, "rubber", 0.03, miroir),
    dalle(contour(-0.03), y - 0.1, y - 0.03, "light", 0.02, miroir),
    // plaques entre les places et sur les plages avant et arrière
    ...TRAVEES.slice(1, -1).flatMap((z, i) => plaquer(dessus(y), carre(3.06, z - 0.09, 4.22, z + 0.09), { cote: 0.34, graine: 700 + i, couleurs: ["steel", "metal", "copper"], part: 0.6, e: [0.008, 0.014], extra: miroir })),
    ...plaquer(dessus(y), plat([[3.0, 2.62], [4.2, 2.62], [4.06, 3.2], [3.76, 3.76], [3.53, 3.92], [3.3, 3.62], [3.06, 3.04]]), { cote: 0.3, graine: 720, couleurs: ["light", "steel", "metal"], part: 0.6, extra: miroir }),
    ...plaquer(dessus(y), plat([[3.44, -4.6], [3.88, -4.52], [4.14, -4.16], [4.2, -3.38], [3.0, -3.38], [3.08, -4.2]]), { cote: 0.3, graine: 730, couleurs: ["light", "steel", "metal"], part: 0.6, extra: miroir }),
    // feux sous la bordure, tout le long du bord extérieur
    boite(4.31, y - 0.13, -3.62, 0.016, 0.026, 0.07, "glow", { ...miroir, repeat: { count: 48, step: [0, 0, 0.13] } }),
    ...TRAVEES.flatMap((z, i) => arceau(z, i === 0 || i === TRAVEES.length - 1 ? 0.1 : 0.06)),
    ...RANGS.flatMap(place),
  ];
}

/** Mur intérieur : épine blindée à fenêtres, toit plaqué, tour de contrôle, conduites. */
function mur(): Part[] {
  const y = ENVOL;
  // face tournée vers la coque (normale vers −x), de l'arrière vers l'avant
  const dos = pan([2.84, -3.6], [2.84, 2.55], y - 0.02, y + 0.46);
  const tz = TRAVEES[2];
  return [
    boite(2.92, y + 0.21, -0.52, 0.16, 0.46, 6.15, "dark", miroir),
    bloc(2.91, y + 0.46, -0.52, 0.24, 0.06, 6.24, "light", 0.018, miroir),
    ...plaquer(dessus(y + 0.49), carre(2.8, -3.62, 3.02, 2.58), { cote: 0.42, graine: 741, couleurs: ["steel", "light", "faction"], part: 0.55, e: [0.01, 0.018], extra: miroir }),
    // dos : deux rangées de fenêtres, plaques, conduites
    ...plaquer(dos, zoneDe(dos, 0.01, 0, 0, 0, 0.14), { cote: 0.4, graine: 751, couleurs: ["light", "steel"], part: 0.75, extra: miroir }),
    ...fenetres(dos, 0.22, 0.11, 0.06, 0.036, 0.1, "glow", miroir),
    ...fenetres(dos, 0.33, 0.11, 0.06, 0.036, 0.1, "amber", miroir),
    { shape: "tube", radius: 0.026, sides: 6, path: [[2.8, y + 0.41, -3.4], [2.8, y + 0.41, 2.4]], color: "copper", ...miroir },
    // tour de contrôle, entre les places du milieu
    bloc(2.92, y + 0.6, tz, 0.3, 0.24, 0.42, "light", 0.03, miroir),
    bloc(2.92, y + 0.76, tz, 0.22, 0.12, 0.3, "steel", 0.02, miroir),
    dalle([[2.72, tz - 0.24], [3.08, tz - 0.26], [3.2, tz - 0.14], [3.2, tz + 0.14], [3.08, tz + 0.26], [2.72, tz + 0.24]], y + 0.82, y + 0.86, "light", 0.012, miroir),
    dalle([[2.75, tz - 0.21], [3.07, tz - 0.23], [3.17, tz - 0.12], [3.17, tz + 0.12], [3.07, tz + 0.23], [2.75, tz + 0.21]], y + 0.86, y + 1.0, "vitre", 0, miroir),
    dalle([[2.7, tz - 0.25], [3.09, tz - 0.28], [3.22, tz - 0.15], [3.22, tz + 0.15], [3.09, tz + 0.28], [2.7, tz + 0.25]], y + 1.0, y + 1.05, "light", 0.015, miroir),
    dalle([[2.78, tz - 0.14], [3.04, tz - 0.16], [3.04, tz + 0.16], [2.78, tz + 0.14]], y + 1.05, y + 1.07, "faction", 0, miroir),
    boite(3.176, y + 0.875, tz, 0.02, 0.014, 0.24, "glow", { ...miroir, ...fin }),
    ...antenne([2.82, y + 1.05, tz - 0.12], 0.34, "amber", miroir),
    { shape: "lathe", sides: 12, pos: [2.98, y + 1.07, tz + 0.06], color: "light", profile: [[0.055, 0], [0.05, 0.025], [0.03, 0.05], [0, 0.058]], ...miroir },
    // cabine de l'officier d'appontage à l'avant, réservoirs à l'arrière
    bloc(2.93, y + 0.56, TRAVEES[1], 0.2, 0.14, 0.26, "steel", 0.02, miroir),
    boite(3.03, y + 0.57, TRAVEES[1], 0.02, 0.06, 0.2, "vitre", { ...miroir, ...fin }),
    ...[-1.563, -1.833, -2.103].map((z): Part => ({ shape: "capsule", radius: 0.07, height: 0.24, pos: [2.91, y + 0.58, z], rot: [0, 0, 90], color: "copper", ...miroir, ...fin })),
  ];
}

/** Galerie basse, en retrait sous la dalle : portes éclairées au droit de chaque place, colonnes, conduites. */
function basse(): Part[] {
  const m = (H1 + H2) / 2, h = H2 - H1;
  const out: Part[] = [dalle(contour(0.12), H1 - 0.02, H2 + 0.02, "dark", 0, miroir)];
  for (const z of RANGS) {
    out.push(
      boite(4.19, m, z, 0.02, h * 0.8, 0.84, "steel", miroir),
      boite(4.2, m - 0.012, z, 0.02, h * 0.62, 0.74, "black", miroir),
      boite(4.206, H2 - 0.055, z, 0.02, 0.03, 0.7, "amber", miroir),
      boite(4.206, m - 0.03, z, 0.018, 0.012, 0.74, "steel", { ...miroir, ...fin, repeat: { count: 3, step: [0, 0.04, 0] } }),
      boite(4.24, H1 + 0.012, z, 0.12, 0.02, 0.76, "hazard", { ...miroir, ...fin }),
    );
  }
  for (const z of TRAVEES) out.push(bloc(4.22, m, z, 0.12, h + 0.02, 0.16, "light", 0.02, miroir), boite(4.283, m, z, 0.01, h * 0.6, 0.03, "glow", { ...miroir, ...fin }));
  // côté coque : rangée de hublots
  const dos = pan([2.99, -3.6], [2.99, 2.5], H1, H2);
  out.push(...fenetres(dos, h / 2, 0.13, 0.07, 0.05, 0.1, "glow", miroir));
  // fenêtres des bouts pointus
  const avant = pan([3.49, 3.92], [4.06, 3.1], H1, H2);
  out.push(...fenetres(avant, h / 2, 0.1, 0.055, 0.04, 0.1, "glow", miroir));
  return out;
}

/** Carène du hangar, plage avant et arrière, tuyère. */
function carene(): Part[] {
  const c = contour(0.02);
  const f = flancs([...EXT].map(([x, z]): XZ => [q(x - 0.02), z]), H0, H1, 0.2);
  return [
    coque(c, H0, H1, 0.2, "dark", miroir),
    dalle(contour(-0.01), H1 - 0.05, H1 + 0.01, "light", 0.015, miroir),
    ...f.flatMap(({ haut, bas }, i) => [
      ...plaquer(haut, zoneDe(haut, 0.012), { cote: 0.42, graine: 760 + i, couleurs: ["light", "steel", "faction"], part: 0.72, extra: miroir }),
      ...plaquer(bas, zoneDe(bas, 0.012), { cote: 0.5, graine: 780 + i, couleurs: ["steel", "metal", "light"], part: 0.7, extra: miroir }),
    ]),
    ...f.flatMap(({ ceinture }) => [poser(ceinture, ceinture.l / 2, ceinture.h / 2, ceinture.l * 0.98, 0.022, 0.014, "glow", miroir)]),
    // quille lumineuse et anneaux d'antigravité
    boite(X, H0 - 0.02, -0.6, 0.16, 0.05, 5.6, "steel", miroir),
    boite(X, H0 - 0.05, -0.6, 0.05, 0.02, 5.4, "glow", miroir),
    ...[1.7, -2.9].flatMap((z): Part[] => [
      anneau(X, H0 - 0.04, z, 0.3, 0.035, "light", { ...miroir, sides: 24 }),
      anneau(X, H0 - 0.07, z, 0.3, 0.014, "glow", { ...miroir, sides: 24 }),
    ]),
    // nez : dôme de capteurs et feu
    { shape: "lathe", sides: 16, pos: [3.52, ENVOL + 0.02, 3.5], color: "vitre", profile: [[0.13, 0], [0.125, 0.04], [0.08, 0.09], [0, 0.11]], ...miroir },
    anneau(3.52, ENVOL + 0.03, 3.5, 0.135, 0.012, "copper", { ...miroir, sides: 20 }),
    { shape: "sphere", radius: 0.03, pos: [3.56, H2 + 0.1, 4.05], color: "amber", ...miroir },
    { shape: "tube", radius: 0.014, sides: 4, path: [[3.55, H2 - 0.02, 4.02], [3.55, H2 - 0.03, 4.4]], color: "steel", ...miroir, ...fin },
    // tuyère de poupe
    { shape: "lathe", sides: 20, pos: [X, 0.98, -4.5], rot: [-90, 0, 0], color: "steel", profile: [[0.2, 0], [0.3, 0.02], [0.33, 0.12], [0.29, 0.2], [0.31, 0.34], [0.34, 0.42], [0.27, 0.44], [0.24, 0.3], [0, 0.24]], ...miroir },
    { shape: "lathe", sides: 16, pos: [X, 0.98, -4.76], rot: [-90, 0, 0], color: "glow", profile: [[0.22, 0], [0.18, 0.03], [0, 0.06]], ...miroir },
    anneau(X, 0.98, -4.8, 0.335, 0.018, "copper", { ...miroir, sides: 24, rot: [90, 0, 0] }),
    ...echappement([4.02, 1.08, -4.48], 0.045, 0.2, -1, miroir),
    // caisses et chariots des plages
    ...caisse([3.3, ENVOL + 0.07, -3.95], [0.14, 0.1, 0.2], "dark", miroir),
    ...caisse([3.34, ENVOL + 0.06, -4.2], [0.12, 0.08, 0.14], "steel", miroir),
    ...aeration([3.86, ENVOL + 0.024, -4.0], [0.3, 0.24, 0.02], 5, [-90, 0, 0], "steel", { ...miroir, ...fin }),
    ...caisse([3.2, ENVOL + 0.06, 2.86], [0.12, 0.09, 0.16], "steel", miroir),
    ...semer(dessus(ENVOL + 0.025), plat([[3.04, 2.68], [4.18, 2.68], [4.04, 3.2], [3.74, 3.72], [3.53, 3.88], [3.32, 3.6], [3.08, 3.04]]), { n: 22, graine: 21, taille: 0.72, trous: [[3.4, -3.2, 3.84, -2.76], [3.34, -3.68, 3.7, -3.32], [3.1, -3.0, 3.3, -2.74]], extra: miroir }),
    ...semer(dessus(ENVOL + 0.025), plat([[3.44, -4.56], [3.88, -4.48], [4.12, -4.14], [4.18, -3.42], [3.02, -3.42], [3.1, -4.2]]), { n: 20, graine: 22, taille: 0.72, trous: [[3.4, 3.8, 3.84, 4.24], [3.7, 3.86, 4.02, 4.14], [3.2, 3.84, 3.4, 4.3]], extra: miroir }),
  ];
}

/** Bras qui portent les hangars : [z, demi-largeur à la coque, demi-largeur au hangar]. */
const BRAS: [number, number, number][] = [[1.62, 0.42, 0.3], [-0.55, 0.5, 0.36], [-2.72, 0.5, 0.36]];
/** Dessus des bras. */
export const BRAS_Y = 1.34;

function bras(): Part[] {
  const y0 = 0.9, y1 = BRAS_Y;
  return BRAS.flatMap(([z, a, b], i): Part[] => {
    const c: Contour = [[1.2, z - a], [2.2, z - (a + b) / 2 - 0.02], [3.0, z - b], [3.0, z + b], [2.2, z + (a + b) / 2 + 0.02], [1.2, z + a]];
    const haut: Contour = [[1.72, z - a + 0.15], [2.86, z - b + 0.12], [2.86, z + b - 0.12], [1.72, z + a - 0.15]];
    // flancs (avant et arrière) : les deux longues arêtes de chaque côté du contour
    const f = cotes(c, y0, y1, 0.1).filter(({ haut }) => Math.abs(haut.u[0]) > 0.8);
    return [
      coque(c, y0, y1, 0.1, "dark", miroir),
      ...plaquer(dessus(y1), plat(haut), { cote: 0.3, graine: 800 + i, couleurs: ["light", "steel", "metal"], part: 0.7, trous: [[1.0, -z - 0.09, 4, -z + 0.09]], extra: miroir }),
      ...f.flatMap(({ haut: h, ceinture, bas, g, d }, k) => [
        ...plaquer(h, zoneDe(h, 0.01, g, d), { cote: 0.32, graine: 810 + i * 8 + k, couleurs: ["light", "steel"], part: 0.8, extra: miroir }),
        ...plaquer(bas, zoneDe(bas, 0.01, g, d, 0, bas.h, true), { cote: 0.36, graine: 840 + i * 8 + k, couleurs: ["steel", "light"], part: 0.8, extra: miroir }),
        ...fenetres(ceinture, ceinture.h / 2, 0.1, 0.055, 0.034, 0.06, "glow", miroir),
      ]),
      // tube de tram vitré sur le dessus, conduites dessous, collier à chaque bout
      ...galerie(1.78, 2.84, y1 + 0.03, z, 0.085),
      bloc(2.86, y1 + 0.04, z, 0.12, 0.26, 0.3, "steel", 0.025, miroir),
      bloc(1.8, y1 + 0.05, z, 0.14, 0.28, 0.34, "steel", 0.03, miroir),
      ...faisceau([[1.5, y0 - 0.02, z], [2.95, y0 - 0.02, z]], 4, 0.024, 0.07, [0, 0, 1], "copper", miroir),
      // jambe de force en treillis dessous
      { shape: "truss", size: [0.2, 0.2, 1.3], count: 5, radius: 0.016, pos: [2.32, 0.76, z], rot: [0, 90, 0], color: "steel", ...miroir, ...fin },
    ];
  }).concat([
    // haubans entre les bras
    cable([[1.9, 1.3, 1.15], [2.82, 1.3, 0.1]], 0.012, "steel", miroir),
    cable([[1.9, 1.3, -1.1], [2.82, 1.3, -2.25]], 0.012, "steel", miroir),
  ]);
}

export const hangars = (): Part[] => [...carene(), ...basse(), ...pontDEnvol(), ...mur(), ...bras()];

/** Pont où repose un vaisseau garé (origine de son modèle, dont le ventre est un peu au-dessus). */
const POSE = q(ENVOL - 0.06);
/** Chemins de sortie, place par place : la place, le bord du pont, le large. */
export const SORTIES: Vec3[][] = RANGS.flatMap((z) => [1, -1].map((c): Vec3[] => [
  [q(c * GARE_X), POSE, z],
  [q(c * (GARE_X + 0.2)), q(POSE + 0.14), z],
  [q(c * 4.95), q(POSE + 0.16), z],
  [q(c * 5.85), q(POSE + 0.06), q(z + 0.35)],
]));
