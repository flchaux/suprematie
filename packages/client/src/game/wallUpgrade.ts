// Murs et portails des Industriels : amélioration sur place (mur → blindé → réactif, `data.wallUpgrades`), pour un
// bâtiment seul (fiche) ou toute une ligne sélectionnée d'un coup (ordre UPGRADE_ALL). Module pur, testé dans
// packages/client/test/wallUpgrade.test.ts.
import type { GameData } from "@supreme/shared";

/** Bâtiment de la sélection, tel que le relève l'interface (state.svelte.ts, `selBuildings`). */
export interface SelWall {
  ref: number;
  kind: number;
  owner: number;
  built?: boolean;
  /** amélioration en cours */
  upg?: boolean;
}

/** Amélioration d'un mur ou d'un portail de type `kind` : [type visé, durée (s)], ou null. */
export function wallUpgradeOf(d: GameData, kind: number): [number, number] | null {
  const u = (d.wallUpgrades ?? []).find((x) => x[0] === kind);
  return u ? [u[1], u[2]] : null;
}

/** Portail (mur que franchit l'équipe de son joueur) ? */
export function isWallGate(d: GameData, kind: number): boolean {
  return (d.wallGates ?? []).includes(kind);
}

/** Ce qu'apporte le modèle `to` : ses points de vie, et le renvoi des tirs directs d'un mur réactif. */
export function wallGain(d: GameData, from: number, to: number): string {
  const a = d.buildings[from];
  const b = d.buildings[to];
  const reactive = b.key.startsWith("reactive");
  return `${a.hp} → ${b.hp} points de vie${reactive ? `, renvoie ${d.reflectPct ?? 25} % des tirs directs reçus au tireur` : ""}`;
}

export interface WallPlan {
  /** murs et portails à améliorer maintenant */
  refs: number[];
  /** coût total (somme des modèles visés) */
  cost: [number, number][];
  /** noms des modèles visés, sans doublon */
  targets: string[];
  /** durée la plus longue (s) */
  time: number;
  /** déjà en amélioration (laissés tels quels) */
  busy: number;
  /** recherche manquante : nombre, et la première recherche qui manque (-1 : aucune) */
  locked: number;
  tech: number;
}

/**
 * Murs et portails du joueur `me`, terminés, de la sélection, qui ont un modèle suivant : ceux qu'on peut améliorer
 * d'un coup (recherche faite, pas d'amélioration en cours), leur coût total, et ce qui reste de côté.
 */
export function wallUpgradePlan(d: GameData, sel: SelWall[], me: number, hasTech: (t: number) => boolean): WallPlan {
  const plan: WallPlan = { refs: [], cost: [], targets: [], time: 0, busy: 0, locked: 0, tech: -1 };
  const sum = new Map<number, number>();
  for (const b of sel) {
    if (b.owner !== me || b.built === false) continue;
    const u = wallUpgradeOf(d, b.kind);
    if (!u) continue;
    const to = d.buildings[u[0]];
    if (b.upg) {
      plan.busy++;
      continue;
    }
    if (!hasTech(to.tech)) {
      plan.locked++;
      if (plan.tech < 0) plan.tech = to.tech;
      continue;
    }
    plan.refs.push(b.ref);
    plan.time = Math.max(plan.time, u[1]);
    if (!plan.targets.includes(to.name)) plan.targets.push(to.name);
    for (const [it, n] of to.cost) sum.set(it, (sum.get(it) ?? 0) + n);
  }
  plan.cost = [...sum.entries()];
  return plan;
}
