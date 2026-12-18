// Menu d'administration (touche F6) : logique sans affichage. Le panneau est ui/Admin.svelte, les ordres partent par
// game/clientAdmin.ts. La simulation applique les ordres d'administration de n'importe quel joueur ; le serveur ne
// laisse passer que ceux de l'hôte et les annonce à tous (packages/server/src/game.ts, `submitFrom`).
import { adminSpawnable, RACE_NAMES, type GameData, type UnitDef } from "@supreme/shared";

/** Onglet du menu : une race, ou la faune (unités sans usine ni coût, hors commandants). */
export interface AdminGroup {
  id: string;
  label: string;
  /** types d'unités, par usine puis palier puis indice */
  kinds: number[];
}

/** Unité de la faune : ni usine, ni coût, et pas un commandant (bêtes, réplicateurs, ver des dunes). */
export function isFaunaUnit(u: UnitDef): boolean {
  return u.factory === 0 && u.cost.length === 0 && !u.commander;
}

/** Onglets du menu : une race par onglet, puis la faune ; seulement les types qui peuvent apparaître seuls. */
export function adminGroups(data: GameData): AdminGroup[] {
  const order = (a: number, b: number) => {
    const ua = data.units[a];
    const ub = data.units[b];
    return Number(ub.commander) - Number(ua.commander) || ua.factory - ub.factory || ua.tier - ub.tier || a - b;
  };
  const kinds = data.units.map((_, k) => k).filter((k) => adminSpawnable(data.units[k]));
  const out: AdminGroup[] = RACE_NAMES.map((label, race) => ({
    id: `race${race}`,
    label,
    kinds: kinds.filter((k) => data.units[k].race === race && !isFaunaUnit(data.units[k])).sort(order),
  }));
  out.push({ id: "fauna", label: "Faune", kinds: kinds.filter((k) => isFaunaUnit(data.units[k])).sort(order) });
  return out.filter((g) => g.kinds.length > 0);
}

/** Propriétaires possibles des unités apparues : les joueurs en vie, puis la faune s'il y en a une. */
export function adminOwners(players: readonly { name: string; alive: boolean }[], faunaSlot: number): { slot: number; name: string }[] {
  const out = players.flatMap((p, slot) => (p.alive ? [{ slot, name: p.name }] : []));
  if (faunaSlot >= 0) out.push({ slot: faunaSlot, name: "Faune" });
  return out;
}

/** Interrupteur des invasions de tripodes du menu : texte, bulle, et s'il est utilisable (il faut une faune). */
export function invasionSwitch(off: boolean, faunaSlot: number): { label: string; title: string; disabled: boolean } {
  if (faunaSlot < 0) return { label: "Tripodes : sans faune", title: "Pas de faune dans cette partie : aucune invasion de tripodes", disabled: true };
  if (off) return { label: "Tripodes : coupés", title: "Invasions de tripodes coupées pour toute la partie. Cliquer pour les rétablir : les paliers déjà franchis comptent comme payés", disabled: false };
  return { label: "Tripodes : actifs", title: "Cliquer pour couper les invasions de tripodes pour toute la partie : l'annonce en cours est annulée, les tripodes posés repartent", disabled: false };
}

/**
 * Droit d'administrer : null si permis, sinon la raison. Une démo locale l'est toujours ; une partie en réseau,
 * pour l'hôte seulement ; ni un replay, ni un spectateur, ni une partie finie.
 */
export function adminRefusal(s: { demo: boolean; host: boolean; replay: boolean; spectator: boolean; ended: boolean }): string | null {
  if (s.demo) return null;
  if (s.replay) return "Pas d'administration dans un replay";
  if (s.ended) return "La partie est finie";
  if (s.spectator) return "Un spectateur n'administre pas la partie";
  if (!s.host) return "Réservé à l'hôte de la partie";
  return null;
}
