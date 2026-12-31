// Fiche d'un transport d'unités : ce qu'il a à bord, et le bouton de la rampe du Porte-faix (se baisser, se relever) ;
// mission d'un chariot de convoi. Module pur (test : packages/client/test/soute.test.ts) ; règles : sim/src/rampe.rs,
// sim/src/chariots/missions.rs.
import { FLAGSHIP } from "./hangar.ts";

/** Transport à rampe : il se pose, rampe ouverte, pour charger comme pour débarquer (sim `rampe::ramp`). */
export function hasRamp(key: string): boolean {
  return key === "hauler";
}

/** Chariots de convoi qu'une Arche des Transhumants emporte à bord sans recherche (sim `chariots::CARTS_PER_HOLD`). */
export const ARK_CARTS = 6;

/**
 * Places à bord montrées dans la fiche : celles d'un transport (`carry`), ou, pour l'Arche (pas un transport : ses
 * chariots seulement, au repli du camp), son plafond de chariots `cartsMax` (sim `chariots::carts_max` : 6, 9 ou 12
 * selon Attelages et Grands attelages ; ARK_CARTS s'il n'est pas connu). 0 : rien à montrer (le vaisseau amiral des
 * Anciens a sa propre ligne, ui/HangarRow.svelte).
 */
export function aboardCap(key: string, carry: number, cartsMax?: number): number {
  if (key === FLAGSHIP) return 0;
  return key === "ark" ? cartsMax || ARK_CARTS : carry;
}

/**
 * Bulle du bouton « Atteler un chariot » d'une soute ou de l'Arche : `payer`, ce qui paie d'abord (« cette soute »,
 * « la soute de l'Arche ») ; `carts` / `max` : attelés et plafond du foyer.
 */
export function hitchTitle(carts: number, max: number, payer: string): string {
  return `Atteler un chariot de convoi (${carts} / ${max}), payé par ${payer}, puis par les réserves à moins de 30 cases`;
}

/**
 * Foyer plein : ce qui relève le plafond, `techName` (nom de la prochaine recherche Attelages, vide : plus aucune ;
 * chaque palier en ajoute trois, sim `chariots::CARTS_PER_TECH`). Null : il reste de la place.
 */
export function cartsFullText(carts: number, max: number, techName: string): string | null {
  if (carts < max) return null;
  return techName ? `plafond atteint : ${max + 3} avec la recherche ${techName}` : "plafond atteint";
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

/**
 * Ligne de la fiche d'un chariot de convoi : sa mission en cours, `job` = [mission, sujet] (sim `chariots::job_info`) ;
 * mission 0 : sans ordre, -1 : ordre du joueur (rien à dire), 1 : chantier à livrer, 2 : module à vider ou à servir,
 * 3 : extraction ; sujet : nom du bâtiment (1, 2) ou de la ressource (3), donné par `name` (vide : inconnu). Null : rien à
 * montrer.
 */
export function cartJobText(job: readonly number[] | null | undefined, name: (job: number, of: number) => string): string | null {
  if (!job) return null;
  const [j, of] = job;
  const n = of > 0 ? name(j, of).toLowerCase() : "";
  switch (j) {
    case 0:
      return "Sans mission : il en cherche une";
    case 1:
      return n ? `Mission : livrer le chantier (${n})` : "Mission : livrer un chantier";
    case 2:
      return n ? `Mission : vider ou servir le module (${n})` : "Mission : vider ou servir un module";
    case 3:
      return n ? `Mission : extraire (${n}) faute de mieux` : "Mission : extraire faute de mieux";
    default:
      return null;
  }
}
