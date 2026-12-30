// Fiche d'un transport d'unités : ce qu'il a à bord, et le bouton de la rampe du Porte-faix (se baisser, se relever).
// Module pur (test : packages/client/test/soute.test.ts) ; règle : sim/src/rampe.rs.

/** Transport à rampe : il se pose, rampe ouverte, pour charger comme pour débarquer (sim `rampe::ramp`). */
export function hasRamp(key: string): boolean {
  return key === "hauler";
}

/** Chariots de convoi qu'une Arche des Transhumants emporte à bord (sim `chariots::CARTS_PER_HOLD`, arche_bord.rs). */
export const ARK_CARTS = 6;

/**
 * Places à bord montrées dans la fiche : celles d'un transport (`carry`), ou, pour l'Arche (pas un transport : ses
 * chariots seulement, au repli du camp), ARK_CARTS. 0 : rien à montrer.
 */
export function aboardCap(key: string, carry: number): number {
  return key === "ark" ? ARK_CARTS : carry;
}

/**
 * Passagers d'un transport regroupés par type : `kinds`, le type de chaque passager (requête `unit`, champ
 * `cargoKinds`). Un groupe par type, dans l'ordre des types (celui de la barre de sélection).
 */
export function cargoGroups(kinds: readonly number[]): { kind: number; count: number }[] {
  const by = new Map<number, number>();
  for (const k of kinds) by.set(k, (by.get(k) ?? 0) + 1);
  return [...by.entries()].map(([kind, count]) => ({ kind, count })).sort((a, b) => a.kind - b.kind);
}

/**
 * Bouton de la rampe pour `n` transports à rampe sélectionnés, dont `down` posés ou en train de se baisser et
 * `open` posés, rampe ouverte. Tant qu'il en reste un debout, le bouton les baisse tous (ceux qui sont posés le
 * restent) ; tous posés, il les relève.
 */
export function rampButton(n: number, down: number, open: number): { lower: boolean; label: string; state: string; title: string } {
  const lower = down < n;
  const one = n === 1;
  const state = one ? (open ? "posé, rampe ouverte" : down ? "se baisse…" : "debout") : `${open} sur ${n} posés`;
  return lower
    ? { lower, label: "Déployer", state, title: `Se baisser et ouvrir la rampe (1,5 s) : prêt${one ? "" : "s"} à charger et à décharger. Un ordre de déplacement ${one ? "le" : "les"} relève.` }
    : { lower, label: "Se relever", state, title: `Fermer la rampe et se relever${one ? "" : " (tous)"}` };
}
