// Chimère de la Souche (double des règles de sim/src/chimere.rs utiles à l'interface et au rendu) : traits et leurs
// niveaux, nom composé, pièces du modèle, aperçu d'une fusion. Voir docs/spec/races.md, « Chimère ».
import type { GameData } from "./data.ts";

/** Clés des traits, dans l'ordre de la simulation (TRAIT_KEYS) : pièces du modèle « si:t_clé#… », « si:t_clé2#… »… */
export const CHIMERA_TRAITS = ["acide", "cuirasse", "piquants", "vrilles", "griffes", "crocs", "sang", "glandes"] as const;
export type ChimeraTrait = (typeof CHIMERA_TRAITS)[number];
/** Niveau le plus haut d'un trait (trois sacrifiés de la même famille). */
export const CHIMERA_MAX_LEVEL = 3;

/** Niveau (0 à 3) du trait `t` dans le mot de traits (deux bits par trait). */
export function traitLevel(traits: number, t: number): number {
  return (traits >>> (2 * t)) & 3;
}

/** Niveaux des huit traits. */
export function traitLevels(traits: number): number[] {
  return CHIMERA_TRAITS.map((_, t) => traitLevel(traits, t));
}

/** Mot de traits d'une fusion des espèces `kinds` (familles : `families`, [type, trait]). */
export function traitsOfKinds(kinds: number[], families: [number, number][]): number {
  const lv = CHIMERA_TRAITS.map(() => 0);
  for (const k of kinds) {
    const f = families.find((x) => x[0] === k);
    if (f) lv[f[1]] = Math.min(CHIMERA_MAX_LEVEL, lv[f[1]] + 1);
  }
  return lv.reduce((a, l, t) => a | (l << (2 * t)), 0);
}

/**
 * Pièce conditionnelle du modèle : « t_clé » est vraie si la Chimère a ce trait, « t_clé2 » (« t_clé3 ») s'il est au
 * moins au niveau 2 (3) ; « t_nu » si elle n'a aucun trait ; « t_n4 », « t_n5 » : au moins quatre, cinq sacrifiés.
 */
export function chimeraHas(traits: number, n: number, key: string): boolean {
  if (!key.startsWith("t_")) return false;
  if (key === "t_nu") return traits === 0;
  const m = /^t_n(\d)$/.exec(key);
  if (m) return n >= Number(m[1]);
  const last = key.charCodeAt(key.length - 1);
  const digit = last >= 48 && last <= 57;
  const lvl = digit ? last - 48 : 1;
  const t = CHIMERA_TRAITS.indexOf((digit ? key.slice(2, -1) : key.slice(2)) as ChimeraTrait);
  return t >= 0 && traitLevel(traits, t) >= lvl;
}

/** Clé de pièce d'une Chimère (« t_acide », « t_acide2 », « t_nu », « t_n5 »…) : ce n'est pas une amélioration. */
export function isChimeraKey(k: string): boolean {
  return k === "t_nu" || k === "t_n4" || k === "t_n5" || CHIMERA_TRAITS.some((t) => k === "t_" + t || k === "t_" + t + "2" || k === "t_" + t + "3");
}

/** Clés vraies d'une Chimère (celles que montre son modèle). */
export function chimeraKeys(traits: number, n: number): string[] {
  const out: string[] = traits === 0 ? ["t_nu"] : [];
  CHIMERA_TRAITS.forEach((k, t) => {
    for (let l = 1; l <= traitLevel(traits, t); l++) out.push(l === 1 ? "t_" + k : "t_" + k + l);
  });
  for (let k = 4; k <= n; k++) out.push("t_n" + k);
  return out;
}

/** Ce que chaque trait donne au nom : un adjectif (« cuirassée ») ou un complément (« à dards »). */
const ADJ: Partial<Record<ChimeraTrait, string>> = { acide: "cracheuse", cuirasse: "cuirassée", griffes: "fouisseuse", sang: "explosive", glandes: "nourricière" };
const COMP: Partial<Record<ChimeraTrait, string>> = { piquants: "dards", vrilles: "vrilles", crocs: "crocs" };

/** « a », « a et b », « a, b et c ». */
function list(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : xs.slice(0, -1).join(", ") + " et " + xs[xs.length - 1];
}

/**
 * Nom composé d'une Chimère : ses adjectifs puis ses compléments, les traits les plus forts d'abord (« Chimère
 * cuirassée à dards », « Chimère fouisseuse à vrilles », « Grande Chimère cracheuse et cuirassée à crocs ») ; « Grande »
 * pour cinq sacrifiés.
 */
export function chimeraName(traits: number, n = 0): string {
  const order = CHIMERA_TRAITS.map((k, t) => ({ k, l: traitLevel(traits, t), t })).filter((x) => x.l > 0).sort((a, b) => b.l - a.l || a.t - b.t);
  const adj = order.map((x) => ADJ[x.k]).filter((x): x is string => !!x);
  const comp = order.map((x) => COMP[x.k]).filter((x): x is string => !!x);
  let name = n >= 5 ? "Grande Chimère" : "Chimère";
  if (adj.length) name += " " + list(adj);
  if (comp.length) name += " à " + list(comp);
  return name;
}

/** Aperçu d'une fusion des espèces `kinds` : traits, points de vie de base, dégâts (%), incubation (ticks). */
export function fusionPreview(data: GameData, kinds: number[]): { traits: number; hp: number; dmg: number; time: number } | null {
  const c = data.chimera;
  if (!c) return null;
  const sum = kinds.reduce((a, k) => a + (data.units[k]?.hp ?? 0), 0);
  const hp = Math.min(c.hpMax, Math.max(c.hpMin, Math.trunc((sum * c.hpPct) / 100)));
  const dmg = Math.min(c.dmgMax, Math.max(c.dmgMin, c.dmgMin + Math.trunc((sum * c.dmgSlope) / c.dmgRef)));
  return { traits: traitsOfKinds(kinds, c.families), hp, dmg, time: c.base + c.per * Math.max(0, kinds.length - c.min) };
}

/** Trait que donne l'espèce `kind` à une Chimère (-1 : elle ne fusionne pas). */
export function fusionFamily(data: GameData, kind: number): number {
  return data.chimera?.families.find((f) => f[0] === kind)?.[1] ?? -1;
}
