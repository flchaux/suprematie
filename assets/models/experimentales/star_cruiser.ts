// star_cruiser : cuirassé stellaire, inspiré du croiseur impérial de Star Wars. Une partie par fichier dans cuirasse/, cotes et
// outils dans cuirasse/commun.ts : coque en coin à grands pans bardés de plaques claires ; tranchée de machines tout autour ;
// superstructure en terrasses à hublots ; tour de commandement à passerelle en losange, deux dômes et un radar tournant ; soutes
// éclairées et dôme du réacteur sous le ventre ; neuf tuyères à la poupe ; huit batteries jumelées qui pivotent et huit
// tourelles antiaériennes, un affût par canon (`mounts`).
//
// Son échelle en jeu vient de sa longueur, du bout de la tuyère centrale (z = −5,87) à la pointe (z = 5,2) : la changer
// décalerait les composants, qui sont à la place des armes, des tuyères et de la tour (`CUIRASSE`, sim/src/composants/plans.rs).
import type { Model } from "../types.ts";
import { AFFUTS, armes, BATTERIES, DEFENSES, defenseAt } from "./cuirasse/armes.ts";
import { aretes, dessousDeCoque, dessusDeCoque, installations } from "./cuirasse/coque.ts";
import { poupe } from "./cuirasse/poupe.ts";
import { superstructure } from "./cuirasse/superstructure.ts";
import { tour } from "./cuirasse/tour.ts";
import { tranchee } from "./cuirasse/tranchee.ts";
import { ventre } from "./cuirasse/ventre.ts";

/** Pieds des armes (x, z, rayon) : rien d'autre ne s'y pose. */
const PIEDS: [number, number, number][] = [
  ...BATTERIES.filter(([, x]) => x > 0).map(([, x, , z]): [number, number, number] => [x, z, 0.34]),
  ...DEFENSES.map((z): [number, number, number] => [defenseAt(z)[0], z, 0.16]),
];

export const star_cruiser: Model = {
  simpleAo: true,
  parts: [
    ...dessusDeCoque(), ...installations(PIEDS), ...aretes(),
    ...dessousDeCoque(),
    ...tranchee(),
    ...superstructure(),
    ...tour(),
    ...ventre(),
    ...poupe(),
    ...armes(),
  ],
  mounts: AFFUTS,
};
