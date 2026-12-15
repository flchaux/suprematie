// Chimère de la Souche, côté interface : le bouton « Fusionner » (ce que donnerait la fusion de la sélection, pourquoi
// elle serait refusée) et la fiche d'un cocon ou d'une Chimère. Logique pure, testée dans Node (test/chimere.test.ts) ;
// les règles sont dans sim/src/chimere.rs (doubles dans @supreme/shared, chimere.ts).
import { CHIMERA_TRAITS, FUSE_REFUSAL, chimeraName, fusionFamily, fusionPreview, traitLevels, type GameData } from "@supreme/shared";

/** Groupe de la sélection (state.svelte.ts, SelUnitGroup) : type, nombre, et par vétérance [niveau, unités, l'une d'elles]. */
export interface FuseGroup {
  kind: number;
  count: number;
  lvls?: [number, number, number][];
}

/** Bouton « Fusionner » : montré si la sélection compte un organisme qui fusionne ; `ok` : la fusion serait acceptée. */
export interface FuseState {
  show: boolean;
  ok: boolean;
  /** raison d'un refus ("" : acceptée) */
  why: string;
  /** infobulle : la règle, et ce que donnerait la fusion */
  title: string;
}

/** Durée (ticks) lisible : « 1 min 30 », « 45 s ». */
export function duree(ticks: number): string {
  const s = Math.ceil(ticks / 20);
  return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, "0")}` : ""}` : `${s} s`;
}

/** Traits d'une Chimère, lisibles : « Cuirasse ◆◆, Piquants ◆ ». */
export function traitsText(d: GameData, traits: number): string {
  const lv = traitLevels(traits);
  return CHIMERA_TRAITS.map((_, t) => (lv[t] ? `${d.chimera?.traits[t]?.name ?? CHIMERA_TRAITS[t]} ${"◆".repeat(lv[t])}` : ""))
    .filter(Boolean)
    .join(", ");
}

/** État du bouton « Fusionner » pour la sélection `groups` (`hasTech` : recherche acquise). */
export function fuseState(d: GameData, groups: FuseGroup[], hasTech: (t: number) => boolean): FuseState {
  const c = d.chimera;
  const fus = groups.filter((g) => fusionFamily(d, g.kind) >= 0);
  if (!c || !fus.length) return { show: false, ok: false, why: "", title: "" };
  const total = fus.reduce((a, g) => a + g.count, 0);
  // vétérans de chaque type (ceux qui fusionneront), dans l'ordre des types
  const kinds: number[] = [];
  for (const g of fus) {
    const vets = (g.lvls ?? []).filter(([l]) => l >= c.lvl).reduce((a, [, n]) => a + n, 0);
    for (let k = 0; k < vets; k++) kinds.push(g.kind);
  }
  const tech = d.units[c.chimera]?.tech ?? 0;
  let why = "";
  if (tech && !hasTech(tech)) why = `Il faut d'abord la recherche ${d.techs[tech]?.name ?? "Chimères"}`;
  else if (kinds.length < c.min) why = total >= c.min ? `Pas assez vétérans : vétérance ${c.lvl} exigée de chacun (${kinds.length} sur ${total})` : `Sélectionnez de ${c.min} à ${c.max} organismes vétérans`;
  else if (kinds.length > c.max) why = `${c.max} organismes au plus (${kinds.length} vétérans sélectionnés)`;
  const rule = `Fusionner en Chimère : ${c.min} à ${c.max} organismes vétérans (vétérance ${c.lvl}) se rejoignent et se fondent dans un cocon, sur votre terreau (${duree(c.base)} à ${duree(c.base + c.per * (c.max - c.min))}) ; tué, tout est perdu. Un trait par famille sacrifiée, renforcé par les sacrifiés de la même famille.`;
  const p = kinds.length >= c.min && kinds.length <= c.max ? fusionPreview(d, kinds) : null;
  const what = p ? `\n→ ${chimeraName(p.traits, kinds.length)} : ${p.hp} PV de base, dégâts ${p.dmg} %, cocon ${duree(p.time)}\nTraits : ${traitsText(d, p.traits)}` : "";
  return { show: true, ok: !why, why, title: `${rule}${what}` };
}

/** Fiche d'un cocon ou d'une Chimère (sim chimere::info). */
export interface ChimeraInfo {
  traits?: number[];
  from?: number[];
  hp?: number;
  dmg?: number;
  left?: number;
  total?: number;
  sleep?: boolean;
  /** organisme en route vers une fusion : organismes du rassemblement */
  gather?: number;
}

/** Mot de traits (deux bits par trait) depuis les niveaux de la fiche. */
export function traitsWord(levels: number[]): number {
  return levels.reduce((a, l, t) => a | ((l & 3) << (2 * t)), 0);
}

/** Lignes de la fiche : nom composé, traits, sacrifiés, puissance. */
export function chimeraLines(d: GameData, ci: ChimeraInfo): { name: string; traits: string; from: string; power: string } {
  const w = traitsWord(ci.traits ?? []);
  const n = ci.from?.length ?? 0;
  const counts = new Map<number, number>();
  for (const k of ci.from ?? []) counts.set(k, (counts.get(k) ?? 0) + 1);
  const from = [...counts.entries()].map(([k, m]) => `${d.units[k]?.name ?? "?"}${m > 1 ? ` ×${m}` : ""}`).join(", ");
  return { name: chimeraName(w, n), traits: traitsText(d, w), from, power: ci.hp !== undefined ? `${ci.hp} PV de base, dégâts ${ci.dmg ?? 100} %` : "" };
}

/** Message d'une fusion refusée (EV.FUSE_REFUSED : raison FUSE_REFUSAL, organismes en cause, type du premier). */
export function fuseRefusalText(d: GameData, reason: number, n: number, kind: number): string {
  const c = d.chimera;
  const who = n > 1 ? `${n} organismes` : (d.units[kind]?.name ?? "Cet organisme");
  switch (reason) {
    case FUSE_REFUSAL.TECH:
      return `Fusion : il faut d'abord la recherche ${d.techs[d.units[c?.chimera ?? -1]?.tech ?? -1]?.name ?? "Chimères"}`;
    case FUSE_REFUSAL.FEW:
      return `Fusion : il faut de ${c?.min ?? 3} à ${c?.max ?? 5} organismes de combat (${n} sélectionné${n > 1 ? "s" : ""})`;
    case FUSE_REFUSAL.MANY:
      return `Fusion : ${c?.max ?? 5} organismes au plus (${n} vétérans sélectionnés)`;
    case FUSE_REFUSAL.LEVEL:
      return `Fusion : ${who} ${n > 1 ? "ne sont pas" : "n'est pas"} assez vétéran${n > 1 ? "s" : ""} (vétérance ${c?.lvl ?? 2} exigée de chacun)`;
    case FUSE_REFUSAL.SOIL:
      return "Fusion seulement sur votre terreau : leur point de rendez-vous en est hors";
    default:
      return "Fusion impossible";
  }
}
