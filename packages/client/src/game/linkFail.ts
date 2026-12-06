// Ajout d'un véhicule de fret qui échoue (« Ajouter un train vers… », drone de fret, train blindé) : le message qui dit
// au joueur pourquoi. La simulation envoie l'événement EV.LINK_FAILED (raisons : LINK_FAIL, sim/src/logistics.rs) ;
// clientEvents.ts l'affiche, clientOrders.ts reprend le cas « ce n'est pas une gare » sans attendre la simulation.
import { LINK_FAIL } from "@supreme/shared";

/** Véhicule de l'événement : 0 train, 1 drone de fret, 2 train blindé. */
export const V_TRAIN = 0, V_DRONE = 1, V_ARMORED = 2;

/**
 * Texte du message. `itemName` : nom d'un objet ; `near` : rayon (cases) des dépôts qui paient un véhicule
 * (NEAR_SUPPLY, `data.depot.near`).
 */
export function linkFailText(why: number, vehicle: number, detail: number, itemName: (i: number) => string | undefined, near = 30): string {
  const drone = vehicle === V_DRONE;
  const what = vehicle === V_ARMORED ? "Train blindé" : drone ? "Drone de fret" : "Train";
  const here = drone ? "cet héliport" : "cette gare";
  const there = drone ? "l'héliport d'arrivée" : "la gare d'arrivée";
  switch (why) {
    case LINK_FAIL.NOT_STATION:
      return `${what} : cliquez ${drone ? "un autre héliport, le vôtre ou celui d'un allié" : "une autre gare, la vôtre ou celle d'un allié"}`;
    case LINK_FAIL.SRC_BUILDING:
      return `${what} non ajouté : ${here} est encore en chantier`;
    case LINK_FAIL.DST_BUILDING:
      return `${what} non ajouté : ${there} est encore en chantier`;
    case LINK_FAIL.FOREIGN:
      return `${what} non ajouté : ${there} n'est ni à vous ni à un allié`;
    case LINK_FAIL.FULL:
      return drone
        ? `${what} non ajouté : ${detail} drones partent déjà de cet héliport, c'est le maximum`
        : `${what} non ajouté : ${detail} trains partent déjà de cette gare (trains blindés compris), c'est le maximum`;
    case LINK_FAIL.COST: {
      const item = itemName(detail & 0xff)?.toLowerCase() ?? "un objet";
      return `${what} non ajouté : il manque ${detail >> 8} × ${item} dans vos dépôts à moins de ${near} cases de ${here} (ou dans le réseau de ses relais)`;
    }
    case LINK_FAIL.UNIT_CAP:
      return `${what} non ajouté : plafond de ${detail} unités atteint (chaque voiture compte pour une unité)`;
    case LINK_FAIL.NO_TRACK: {
      const gap = detail === 1 ? "aucun rail terminé ne touche cette gare" : detail === 2 ? "aucun rail terminé ne touche la gare d'arrivée" : "aucune voie terminée ne relie les deux gares";
      return `${what} ajouté, mais ${gap} : il attend à quai`;
    }
    default:
      return `${what} non ajouté`;
  }
}
