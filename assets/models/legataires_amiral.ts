// l_amiral : vaisseau amiral des Anciens, unique et énorme (16,4 cases de long en jeu). Croisement des grands vaisseaux
// de Stargate : la coque en fer de lance et la proue fourchue des vaisseaux de ligne anciens, les hangars latéraux des
// croiseurs terriens, la cité étagée à flèche d'une cité volante, et sur l'avant-pont un anneau à neuf chevrons.
//
// Ses parties, une par fichier de `amiral/` :
//   coque.ts    coque centrale bardée de plaques, ponts en gradins, sabords des drones, antigravité
//   proue.ts    mandibules, lentille du rayon lourd, anneau de l'avant-pont
//   cite.ts     pyramide habitée, passerelle, flèche, tours, dôme
//   hangars.ts  deux ponts d'envol de quatre places, galeries, tours de contrôle, bras ; chemins de sortie
//   armes.ts    huit batteries jumelées pivotantes, dix canons de flanc, douze tourelles antiaériennes ; affûts
//   poupe.ts    tuyères, radiateurs, dérives
//   commun.ts   hauteurs des ponts, contours, pans, plaques, fenêtres, semis de petites installations
//
// Modèle unique au monde par joueur : son nombre de triangles n'est pas compté comme celui des autres unités
// (packages/client/src/models/budget.ts, `flagship`).
import type { Model, Vec3 } from "./types.ts";
import { AFFUTS, armes } from "./amiral/armes.ts";
import { cite } from "./amiral/cite.ts";
import { coqueCentrale, dessousDeCoque, SABORDS } from "./amiral/coque.ts";
import { hangars, SORTIES } from "./amiral/hangars.ts";
import { poupe } from "./amiral/poupe.ts";
import { BOUCHE_RAYON, proue } from "./amiral/proue.ts";

/** Sabords des drones, droite puis gauche ; d'un départ au suivant, 7 sabords plus loin : ils ne sortent pas en file. */
const drones = SABORDS.flatMap((_, i): { at: Vec3; tips: Vec3[] }[] => {
  const [x, y, z] = SABORDS[(i * 7) % SABORDS.length];
  return [{ at: [x, y, z], tips: [[0, 0, 0]] }, { at: [-x, y, z], tips: [[0, 0, 0]] }];
});

export const amiral: Model = {
  skin: "legat_satin",
  simpleAo: true,
  parts: [...coqueCentrale(), ...dessousDeCoque(), ...proue(), ...cite(), ...hangars(), ...poupe(), ...armes()],
  // rang 0 : le rayon lourd ; les autres armes ont un affût par canon, les drones leurs sabords
  muzzles: { "0": [BOUCHE_RAYON] },
  mounts: { ...AFFUTS, drones },
  // une sortie par place de hangar, dans l'ordre des places de la simulation (porteur.rs)
  exits: SORTIES,
};
