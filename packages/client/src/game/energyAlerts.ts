// Alertes d'énergie annoncées par un message à l'écran (game/clientEvents.ts). Seule « Énergie insuffisante »
// s'affiche (et se dit) : le combustible des générateurs, bientôt à court ou à sec (`EV_FUEL_LOW`, `EV_FUEL_DRY`),
// ne va plus qu'au journal des événements, avec son lieu. Voir docs/spec/rendu.md.

/** Alertes d'énergie du joueur : générateur bientôt à court, générateur à sec, demande au-dessus de la production. */
export type EnergyAlert = "fuelLow" | "fuelDry" | "power";

/** Message à l'écran d'une alerte d'énergie ; null : journal seulement. */
export function energyMessage(kind: EnergyAlert): string | null {
  return kind === "power" ? "Énergie insuffisante : construisez des générateurs" : null;
}
