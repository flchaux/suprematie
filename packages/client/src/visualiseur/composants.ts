// Composants de la grande unité montrée au visualiseur : ceux qu'on y a détruits, ce qu'en dit le cadre « Composants » et les armes que
// leur perte fait taire au stand de tir. Noms, bulles et liste sont ceux du jeu (game/composants.ts ; règles : sim/src/composants.rs).
// Module pur (test : packages/client/test/visualiseurComposants.test.ts).
import { partDown, type GameData } from "@supreme/shared";
import { SLOT_KINDS } from "../game/cite.ts";
import { covers, coversSlab, partsOf, partsView, roleLost, type PartsInfo, type PartsTable, type PartsView, type SlabLife } from "../game/composants.ts";
import { fitted } from "../game/composantsPlace.ts";

/** Désignation de tout : chaque composant, chaque bâtiment de dalle. */
export const EVERYTHING = -2;

/** Bâtiment d'une dalle de la Cité au stand de tir : sa dalle (de 0), sa sorte (game/cite.ts, SLOT_KINDS), détruit ou non. */
export interface SlabPart {
  slot: number;
  kind: number;
  gone: boolean;
}

/** Arme du stand, pour savoir ce qui la porte : rang dans `UnitDef.weapons`, points de vie d'un drone (0 : un projectile), dalle (-1 : aucune). */
export interface Mounted {
  gun: number;
  hp: number;
  slab: number;
}

/** Ce que couvre une désignation : des composants (leurs rangs) et des bâtiments de dalle. */
interface Covered {
  ranks: number[];
  slabs: SlabPart[];
}

export class ShownParts {
  /** composants détruits, un bit par rang (ModView.down : jusqu'à 38, plus qu'un masque de 32) */
  down = 0;
  /** bâtiments de dalle montrés (Cité au stand de tir) */
  slabs: SlabPart[] = [];

  /** `hull` : points de vie de la coque ; `slab` : points de vie et rayon d'un bâtiment de dalle. */
  constructor(readonly t: PartsTable, private hull: number, readonly slab: { hp: number; radius: number }) {}

  /** Ce que couvre `code`, en service ou non. L'unité sort de l'usine : sans les composants d'un équipement à installer. */
  covered(code: number): Covered {
    const all = code === EVERYTHING;
    return {
      ranks: this.t.parts.map((_, k) => k).filter((k) => fitted(this.t, k, undefined) && (all || covers(this.t, code, k))),
      slabs: this.slabs.filter((s) => all || coversSlab(this.t, code, s.slot, s.kind)),
    };
  }

  /** `code` désigne-t-il quelque chose de cette unité ? */
  has(code: number): boolean {
    const { ranks, slabs } = this.covered(code);
    return ranks.length + slabs.length > 0;
  }

  /** Reste-t-il en service une part de ce que couvre `code` ? */
  stands(code: number): boolean {
    const { ranks, slabs } = this.covered(code);
    return ranks.some((k) => !partDown(this.down, k)) || slabs.some((s) => !s.gone);
  }

  /** Quelque chose est-il détruit ? */
  get broken(): boolean {
    return this.down > 0 || this.slabs.some((s) => s.gone);
  }

  /** Détruit (`lost`) ou remet en service tout ce que couvre `code` ; rend ce qui a changé. */
  set(code: number, lost: boolean): Covered {
    const { ranks, slabs } = this.covered(code);
    const changed = { ranks: ranks.filter((k) => partDown(this.down, k) !== lost), slabs: slabs.filter((s) => s.gone !== lost) };
    for (const k of changed.ranks) this.down += lost ? 2 ** k : -(2 ** k);
    for (const s of changed.slabs) s.gone = lost;
    return changed;
  }

  private info(): PartsInfo {
    const { ranks } = this.covered(EVERYTHING);
    const max = this.t.parts.map(([kind], k) => (ranks.includes(k) ? this.t.kinds[kind].hp : 0));
    return { hp: max.map((hp, k) => (partDown(this.down, k) ? 0 : hp)), max, down: ranks.filter((k) => partDown(this.down, k)), marks: [] };
  }

  private slabLife(): SlabLife | null {
    if (!this.slabs.length) return null;
    const on = Array.from({ length: 1 + Math.max(...this.slabs.map((s) => s.slot)) }, (_, i) => this.slabs.find((s) => s.slot === i && !s.gone));
    return { slots: on.map((s) => s?.kind ?? 0), slotHp: on.map((s) => (s ? this.slab.hp : 0)), slotMax: this.slab.hp };
  }

  /** Le cadre « Composants », ce que couvre `aim` en doré. */
  view(aim: number): PartsView {
    return partsView(this.t, this.info(), { hp: this.hull, max: this.hull }, aim, false, this.slabLife());
  }

  /** L'arme `g` du stand est-elle hors service ? Un canon avec le composant de même rang, les drones avec leur forge, une tourelle de
   * dalle avec son bâtiment. */
  silent(g: Mounted): boolean {
    if (g.slab >= 0) return this.slabs.some((s) => s.slot === g.slab && s.gone);
    if (g.hp > 0) return roleLost(this.t, this.info(), "forge");
    return g.gun < this.t.arms && partDown(this.down, g.gun);
  }

  /** La seule chose que couvre `code`, en deux mots : son nom, et si elle est détruite ; vide : il en couvre plusieurs, ou aucune. */
  label(code: number): string {
    const { ranks, slabs } = this.covered(code);
    if (ranks.length + slabs.length !== 1) return "";
    const [s] = slabs;
    if (s) return `${SLOT_KINDS[s.kind - 1].name} (dalle ${s.slot + 1})${s.gone ? " : la dalle est vide" : ""}`;
    return this.t.names[ranks[0]] + (partDown(this.down, ranks[0]) ? " : hors service" : "");
  }

  /** Ce qu'il y a à savoir de ce que couvre `code` : la bulle de sa case ou de sa ligne dans la liste, le compte d'un groupe. */
  text(code: number): string {
    if (!this.has(code)) return "";
    for (const g of this.view(code).groups) {
      if (g.code === code) return `${g.label} : ${g.up} sur ${g.n} en service.`;
      for (const r of g.rows) for (const c of [r, ...r.sides.flatMap((s) => s.cells)]) if (c.code === code) return c.tip;
    }
    // (un bâtiment de dalle détruit n'est plus dans la liste)
    return `${this.label(code)}.`;
  }
}

/** Composants de l'unité de type `kind`, tous en service ; null : elle n'en a pas. */
export function shownParts(d: GameData, kind: number): ShownParts | null {
  const t = partsOf(d, kind);
  return t && new ShownParts(t, d.units[kind].hp, d.units.find((u) => u.key === "l_dalle") ?? { hp: 1, radius: 0 });
}
