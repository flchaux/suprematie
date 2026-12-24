// Amélioration sur place qui change le bâtiment de modèle (« <nom> niveau N » : assembleurs, murs et portails,
// tourelles ; `data.kindUpgrades`, sim/src/data.rs KIND_UPGRADES) : coût = différence des prix des deux modèles,
// recherche du modèle visé. Pour un bâtiment seul (fiche) ou toute une sélection d'un coup (ordre UPGRADE_ALL).
// Module pur, testé dans packages/client/test/kindUpgrade.test.ts.
import type { GameData } from "@supreme/shared";

/** Bâtiment de la sélection, tel que le relève l'interface (state.svelte.ts, `selBuildings`). */
export interface SelBuilding {
  ref: number;
  kind: number;
  owner: number;
  built?: boolean;
  /** amélioration en cours */
  upg?: boolean;
}

/** Amélioration du type `kind` vers le modèle suivant : [type visé, durée (s), coût (différence des prix)], ou null. */
export function kindUpgradeOf(d: GameData, kind: number): [number, number, [number, number][]] | null {
  const u = (d.kindUpgrades ?? []).find((x) => x[0] === kind);
  return u ? [u[1], u[2], u[3]] : null;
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

/** Ce qu'apporte le modèle `to` à un bâtiment de type `from`, en clair (infobulle du bouton d'amélioration). */
export function upgradeGain(d: GameData, from: number, to: number): string {
  const a = d.buildings[from];
  const b = d.buildings[to];
  if (wallUpgradeOf(d, from)) return wallGain(d, from, to);
  const wa = a.weapon >= 0 ? d.weapons[a.weapon] : undefined;
  const wb = b.weapon >= 0 ? d.weapons[b.weapon] : undefined;
  if (wa && wb) {
    const dps = (w: typeof wa) => Math.round((w.dmg * 20) / Math.max(1, w.cooldown));
    return `${a.hp} → ${b.hp} points de vie, portée ${wa.range} → ${wb.range}, ${dps(wa)} → ${dps(wb)} dégâts par seconde`;
  }
  return `vitesse ×${(b.speed / Math.max(1, a.speed)).toFixed(2)}, ${b.powerUse} kW`;
}

export interface UpgradePlan {
  /** bâtiments à améliorer maintenant */
  refs: number[];
  /** coût total (somme des différences de prix) */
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
  /** tous des murs ou des portails (ils restent debout pendant le chantier) */
  walls: boolean;
}

/**
 * Bâtiments du joueur `me`, terminés, de la sélection, qui ont un modèle suivant : ceux qu'on peut améliorer d'un coup
 * (recherche faite, pas d'amélioration en cours), leur coût total, et ce qui reste de côté.
 */
export function upgradePlan(d: GameData, sel: SelBuilding[], me: number, hasTech: (t: number) => boolean): UpgradePlan {
  const plan: UpgradePlan = { refs: [], cost: [], targets: [], time: 0, busy: 0, locked: 0, tech: -1, walls: true };
  const sum = new Map<number, number>();
  for (const b of sel) {
    if (b.owner !== me || b.built === false) continue;
    const u = kindUpgradeOf(d, b.kind);
    if (!u) continue;
    const to = d.buildings[u[0]];
    if (!wallUpgradeOf(d, b.kind)) plan.walls = false;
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
    for (const [it, n] of u[2]) sum.set(it, (sum.get(it) ?? 0) + n);
  }
  plan.cost = [...sum.entries()];
  return plan;
}

/**
 * Nom affiché d'un bâtiment qui s'améliore en gardant son type (extracteur, fonderie, dépôt, générateurs, usines des
 * Industriels, couveuse) : « <nom> niveau N » à partir du niveau 2, comme les modèles de `kindUpgrades`.
 */
export function levelTitle(name: string, level: number): string {
  return level > 0 ? `${name} niveau ${level + 1}` : name;
}
