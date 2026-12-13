// Visualiseur en ligne : un appui dans la vue fait tourner la caméra (glisser), sauf sur les réglages posés par-dessus
// (cases à cocher, curseurs, listes, boutons du panneau #opts) : sinon la vue capture le pointeur et le clic n'arrive
// jamais au réglage.

/** Élément (ou cible d'événement) dont on peut chercher un ancêtre. */
type Target = { closest?: (selector: string) => unknown } | null;

/** Réglages de la vue : un appui sur eux ne fait pas tourner la caméra. */
export const CONTROLS = "#opts, input, select, button, label, a, textarea";

/** L'appui qui commence sur `target` fait-il tourner la caméra ? */
export function startsOrbit(target: EventTarget | Target): boolean {
  const el = target as Target;
  return !el?.closest?.(CONTROLS);
}
