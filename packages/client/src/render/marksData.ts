// Traces au sol (render/marks.ts) : la logique pure, sans Three.js (testée sous Node). Moyen de déplacement de
// chaque unité (chenilles, roues, pieds…), surfaces du sol et leur façon de garder une trace, estompage, foulée
// des empreintes, réserve circulaire des décalques. Rien ici ne touche à la simulation : c'est de l'affichage.
import { Layer } from "@supreme/shared";
import type { Surface } from "./biomes.ts";

/**
 * Moyen de déplacement, pour les traces : chenilles (deux bandes crantées), roues (sillons fins), pieds
 * (empreintes de machines), pattes (empreintes d'organismes ou de bêtes), reptation (traînée continue molle),
 * glisseur (pas de trace, un souffle de poussière ; sillage sur l'eau), navire (sillage), plongée (sous-marin :
 * rien), air (rien), rail (sur ses rails : rien), immobile (œufs, chrysalides).
 */
export type Locomotion = "chenilles" | "roues" | "pieds" | "pattes" | "reptation" | "glisseur" | "navire" | "plongee" | "air" | "rail" | "immobile";
/** Forme d'une empreinte : botte (robot bipède), semelle (gros marcheur, plateforme à pattes), griffe (organisme de
 * la Souche, insecte), coussinet (chien de fer, bête). */
export type Foot = "botte" | "semelle" | "griffe" | "coussinet";

export interface LocoSpec {
  loco: Locomotion;
  foot?: Foot;
  /** roues : 4 sillons (roues jumelées, porteurs lourds) au lieu de 2 */
  grooves?: 2 | 4;
  /** moteur thermique : fumée d'échappement quand il roule */
  exhaust?: boolean;
}

const tracks: LocoSpec = { loco: "chenilles", exhaust: true };
const wheels: LocoSpec = { loco: "roues", exhaust: true };
const wheels4: LocoSpec = { loco: "roues", grooves: 4, exhaust: true };
const boot: LocoSpec = { loco: "pieds", foot: "botte" };
const sole: LocoSpec = { loco: "pieds", foot: "semelle" };
const claw: LocoSpec = { loco: "pattes", foot: "griffe" };
const paw: LocoSpec = { loco: "pattes", foot: "coussinet" };
const hover: LocoSpec = { loco: "glisseur" };

/**
 * Moyen de déplacement des unités terrestres et amphibies, par clé (d'après leurs modèles, assets/models/ : pièces
 * chenille, roue, jambe). Les unités aériennes, navales et sous-marines prennent celui de leur couche (voir
 * locomotionOf). Une unité terrestre nouvelle s'ajoute ici (test : packages/client/test/marks.test.ts).
 */
export const LOCOMOTION: Record<string, LocoSpec> = {
  // Industriels : chars à chenilles
  light_tank: tracks, ion_cannon: tracks, guardian: tracks, flame_tank: tracks, deploy_turret: tracks, heavy_tank: tracks,
  // véhicules à roues (2 sillons ; porteurs à 8 roues ou à roues jumelées : 4)
  artillery: wheels, mobile_aa: wheels, mobile_shield: wheels, jammer: wheels, missile_launcher: wheels, rocket_battery: wheels,
  drone_launcher: wheels4, flak: wheels4,
  // glisseurs et drones ingénieurs en vol bas (souffle des rotors)
  moto: hover, hover_tank: hover, eng1: hover, eng3: hover, eng5: hover,
  // robots bipèdes
  commander: boot, line_robot: boot, minigun_robot: boot, commando: boot, shock_robot: boot, disruptor: boot,
  // gros marcheurs et plateformes à pattes
  sonde: sole, assault_walker: sole, siege_walker: sole, heavy_artillery: sole, spider: sole, roach: sole, fortress: sole, colossus: sole, mastodon: sole, hauler: sole,
  // anciens : droïde roulant (une boule : un seul sillon continu), réplicateur (insecte à six pattes)
  roll_droid: { loco: "reptation" }, t_roll_droid: { loco: "reptation" }, replicator: claw,
  // faune : bêtes à pattes
  beast_s: paw, beast_m: paw, beast_l: paw,
  // ver des dunes : son corps n'existe que hors du sable, immobile (son cratère et ses ondulations : effects.ts)
  dune_worm: { loco: "immobile" },
  // tripode de l'invasion : trois pieds en disque à griffes
  tripod: sole,
  // trains blindés : sur leurs rails
  armored_loco: { loco: "rail" }, flak_wagon: { loco: "rail" }, gun_wagon: { loco: "rail" },
  // Souche : organismes à pattes ; œufs et chrysalides immobiles
  queen: claw, sower: claw, gnawer: claw, spitter: claw, shell: claw, vine: claw, burster: claw, dart: claw, burrower: claw,
  nurse: claw, leviathan: claw, behemoth: claw, great_spitter: claw, strangler: claw, crusher: claw, matron: claw,
  pounder: claw, hive: claw, chasm_worm: { loco: "reptation" }, chimera: claw,
  // Sylve errante : racines-pattes griffues ; sangsue : corps rampant (un sillon continu)
  sylvan: claw, leech: { loco: "reptation" },
  egg_s: { loco: "immobile" }, egg_m: { loco: "immobile" }, egg_l: { loco: "immobile" }, chrysalis: { loco: "immobile" }, chrysalis_l: { loco: "immobile" },
  chimera_cocoon: { loco: "immobile" },
  // Transhumants : l'Arche, ses remorques et ses chenillards, droïdes et chars à chenilles
  ark: tracks, ark_car: tracks, ch_drill: tracks, ch_furnace: tracks, ch_assembler: tracks, ch_refinery: tracks, ch_generator: tracks,
  ch_hold: tracks, ch_lab: tracks, ch_workshop: tracks, ch_bastion: tracks, mecano: { loco: "chenilles" }, rider: tracks, harrow: tracks,
  ram: tracks, towed_gun: tracks, turret_gun: tracks, turret_aa: tracks, turret_mortar: tracks,
  // Transhumants : buggy et chariots à roues
  tracker: wheels, t_cart: { loco: "roues" }, t_shield_cart: { loco: "roues" }, emp_mine: { loco: "roues" },
  t_shaped_mine: { loco: "roues" }, t_mine_cart: { loco: "roues" },
  // Transhumants : chien de fer, bipèdes d'assaut, marcheur géant
  mastiff: paw, drover: boot, herder: boot, shepherd: sole,
  // Anciens : la Cité se pose et vole, sans trace au sol
  cite: hover, l_arpenteur: hover, l_egide: hover, l_char: hover,
  // bâtiment de dalle : porté par la Cité, rien au sol
  l_dalle: { loco: "immobile" },
};

/** Défaut par couche, pour une clé absente de la table. */
export function defaultLocomotion(layer: number, altitude: number): LocoSpec {
  switch (layer) {
    case Layer.Air:
      return { loco: "air" };
    case Layer.Naval:
      return { loco: "navire" };
    case Layer.Sub:
      return { loco: "plongee" };
    case Layer.Hover:
      return altitude > 0 ? hover : tracks;
    default:
      return wheels;
  }
}

/** Moyen de déplacement d'une unité : la table pour les unités terrestres et amphibies, sinon celui de sa couche. */
export function locomotionOf(def: { key: string; layer: number; altitude: number }): LocoSpec {
  if (def.layer === Layer.Air || def.layer === Layer.Naval || def.layer === Layer.Sub) return defaultLocomotion(def.layer, def.altitude);
  return LOCOMOTION[def.key] ?? defaultLocomotion(def.layer, def.altitude);
}

/** Codes des moyens de déplacement (tableau par type d'unité, sans chaîne de caractères à chaque image). */
export const LOCO_CODE: Record<Locomotion, number> = { chenilles: 0, roues: 1, pieds: 2, pattes: 3, reptation: 4, glisseur: 5, navire: 6, plongee: 7, air: 8, rail: 9, immobile: 10 };
export const FOOT_CODE: Record<Foot, number> = { botte: 0, semelle: 1, griffe: 2, coussinet: 3 };

// ---------------------------------------------------------------- surfaces

/** Surface visible du sol : celle de `surfaceAt` (render/biomes.ts). */
export type { Surface } from "./biomes.ts";
export { SURFACES } from "./biomes.ts";

/**
 * Comment une surface garde les traces : `tint` (couleur multipliée au fond de la trace : < 1 assombrit), `depth`
 * (force de la trace, 0 à 1), `life` (secondes avant l'effacement), `dust` (couleur de la poussière soulevée, linéaire)
 * et `dustRate` (0 à 1), `wear` (usure ajoutée à chaque passage, voir la carte d'usure).
 */
export interface SurfaceStyle {
  tint: [number, number, number];
  depth: number;
  life: number;
  dust: [number, number, number];
  dustRate: number;
  wear: number;
}

export const SURFACE_STYLE: Record<Surface, SurfaceStyle> = {
  // sable : traces nettes et durables, poussière ocre
  sable: { tint: [0.66, 0.6, 0.5], depth: 0.85, life: 240, dust: [0.62, 0.5, 0.33], dustRate: 1, wear: 4 },
  // neige : sillons nets aux ombres bleutées, neige soulevée, très durables
  neige: { tint: [0.58, 0.64, 0.78], depth: 0.9, life: 300, dust: [0.9, 0.92, 0.96], dustRate: 0.7, wear: 6 },
  // boue : sombres et profondes, peu de poussière
  boue: { tint: [0.38, 0.32, 0.26], depth: 1, life: 210, dust: [0.24, 0.2, 0.15], dustRate: 0.08, wear: 5 },
  // herbe : herbe couchée (plus jaune, à peine plus sombre), discrète
  herbe: { tint: [0.8, 0.78, 0.55], depth: 0.65, life: 90, dust: [0.36, 0.32, 0.22], dustRate: 0.12, wear: 3 },
  herbe_haute: { tint: [0.78, 0.76, 0.52], depth: 0.72, life: 120, dust: [0.34, 0.32, 0.2], dustRate: 0.08, wear: 3 },
  // terre, steppe : trace moyenne, poussière soulevée
  terre: { tint: [0.64, 0.57, 0.48], depth: 0.72, life: 160, dust: [0.5, 0.42, 0.31], dustRate: 0.8, wear: 4 },
  gravier: { tint: [0.8, 0.78, 0.74], depth: 0.45, life: 80, dust: [0.55, 0.53, 0.49], dustRate: 0.45, wear: 2 },
  cendre: { tint: [0.45, 0.44, 0.43], depth: 0.8, life: 200, dust: [0.3, 0.29, 0.28], dustRate: 0.9, wear: 4 },
  // roche : presque rien, un peu de poussière
  roche: { tint: [0.88, 0.87, 0.86], depth: 0.22, life: 25, dust: [0.5, 0.49, 0.47], dustRate: 0.25, wear: 0 },
  // eau : pas de trace au sol (sillage)
  eau: { tint: [1, 1, 1], depth: 0, life: 8, dust: [1, 1, 1], dustRate: 0, wear: 0 },
};

// ---------------------------------------------------------------- estompage, foulée

/** Part de la trace qui reste visible à l'âge `age` (secondes) pour une durée de vie `life` : pleine pendant le
 * premier tiers, puis s'efface en douceur ; 0 avant sa création et après sa fin. (Même courbe dans le shader.) */
export function markFade(age: number, life: number): number {
  if (!(life > 0) || age < 0 || age >= life) return 0;
  const t = Math.max(0, Math.min(1, (age / life - 0.3) / 0.7));
  return 1 - t * t * (3 - 2 * t);
}

/** Taille d'une empreinte (longueur, largeur, en cases) et foulée (distance entre deux empreintes successives, gauche
 * puis droite) et écartement des pieds, selon le rayon de l'unité (cases) et la forme du pied. */
export function footprint(radius: number, foot: Foot): { len: number; wid: number; stride: number; gauge: number } {
  const r = Math.max(0.15, radius);
  switch (foot) {
    case "botte":
      return { len: clamp(r * 0.5, 0.13, 1.4), wid: clamp(r * 0.3, 0.08, 0.9), stride: clamp(r * 1.25, 0.28, 3.2), gauge: r * 0.55 };
    case "semelle":
      return { len: clamp(r * 0.42, 0.18, 1.6), wid: clamp(r * 0.38, 0.16, 1.5), stride: clamp(r * 0.9, 0.3, 3.6), gauge: r * 0.95 };
    case "griffe":
      return { len: clamp(r * 0.36, 0.12, 1.3), wid: clamp(r * 0.3, 0.1, 1.1), stride: clamp(r * 0.55, 0.16, 2.4), gauge: r * 0.8 };
    case "coussinet":
      return { len: clamp(r * 0.3, 0.1, 0.9), wid: clamp(r * 0.27, 0.09, 0.8), stride: clamp(r * 0.6, 0.18, 2), gauge: r * 0.6 };
  }
}

/** Largeur d'une trace continue (chenilles : les deux bandes ; roues : entre les sillons extérieurs ; reptation), en
 * cases, selon le rayon de l'unité. */
export function trackWidth(radius: number, loco: Locomotion): number {
  if (loco === "reptation") return clamp(radius * 0.7, 0.12, 2.5);
  if (loco === "roues") return clamp(radius * 1.35, 0.3, 4);
  return clamp(radius * 1.7, 0.3, 6);
}

/**
 * Bouffées de poussière par seconde derrière un véhicule : `surfRate` (dustRate du sol), `speed` (cases par
 * seconde), `radius` (cases), `turn` (vitesse de virage, radians par seconde : la chenille dérape, les roues
 * ripent), `accel` (cases par seconde², démarrage). Les chenilles en soulèvent le plus, puis la reptation et les
 * roues ; le sillon d'un ver sous terre, deux fois plus. Avant la qualité des effets.
 */
export function dustPerSecond(surfRate: number, speed: number, radius: number, turn: number, accel: number, loco: Locomotion, furrow = false): number {
  if (surfRate <= 0 || speed <= 0.05) return 0;
  const base = loco === "chenilles" ? 7 : loco === "reptation" ? 5 : 4.5;
  return surfRate * base * Math.min(1.3, speed / 1.8) * (0.6 + 0.8 * Math.min(2, radius)) * (1 + 0.8 * Math.min(2.5, turn) + 0.4 * Math.min(3, accel)) * (furrow ? 2 : 1);
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

/**
 * L'unité a-t-elle sauté (porte, anneaux, téléportation) plutôt que roulé ? `perTick` : déplacement d'un tick à
 * l'autre dans la trame (cases), `sinceMark` : distance depuis le dernier point marqué. Une image lente (rendu
 * logiciel, onglet chargé) couvre plusieurs ticks : la distance depuis la dernière trace peut alors dépasser
 * quelques cases sans que ce soit un saut.
 */
export function isJump(perTick: number, sinceMark: number): boolean {
  return perTick > 2 || sinceMark > 40;
}

// ---------------------------------------------------------------- réserve circulaire

/**
 * Réserve circulaire de `cap` emplacements : chaque nouveau décalque prend l'emplacement suivant et écrase le plus
 * ancien quand la réserve est pleine ; la mémoire ne grandit jamais. `used` : emplacements déjà servis (à dessiner) ;
 * `lo`, `hi` : plage modifiée depuis le dernier envoi à la carte graphique (`hi` < `lo` : rien).
 */
export class MarkRing {
  cursor = 0;
  used = 0;
  lo = 0;
  hi = -1;
  constructor(readonly cap: number) {}
  next(): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    if (this.used < this.cap) this.used++;
    if (this.hi < this.lo) {
      this.lo = i;
      this.hi = i;
    } else if (i < this.lo) {
      // la réserve a fait le tour pendant l'image : tout renvoyer
      this.lo = 0;
      this.hi = this.cap - 1;
    } else this.hi = Math.max(this.hi, i);
    return i;
  }
  /** Plage à envoyer, puis remise à zéro. */
  flush(): [number, number] | null {
    if (this.hi < this.lo) return null;
    const r: [number, number] = [this.lo, this.hi - this.lo + 1];
    this.lo = 0;
    this.hi = -1;
    return r;
  }
  clear(): void {
    this.cursor = 0;
    this.used = 0;
    this.lo = 0;
    this.hi = -1;
  }
}

/**
 * Mémoire des derniers cratères : une explosion qui tombe dans un cratère récent au moins aussi grand ne pose pas de
 * nouveau décalque (les décalques se multiplient : une rafale au même endroit noircirait le sol jusqu'au noir).
 */
export class CraterMemory {
  private f: Float32Array;
  private cursor = 0;
  constructor(readonly cap = 48) {
    this.f = new Float32Array(cap * 4).fill(-1e9);
  }
  /** Vrai si (x, z), de rayon `r`, tombe dans un cratère posé depuis moins de `recent` secondes (à l'instant `t`). */
  covered(x: number, z: number, r: number, t: number, recent: number): boolean {
    const f = this.f;
    for (let i = 0; i < this.cap; i++) {
      const o = i * 4;
      if (t - f[o + 3] > recent || t < f[o + 3]) continue;
      const R = f[o + 2];
      if (r <= R * 1.2 && Math.hypot(x - f[o], z - f[o + 1]) < R * 0.6) return true;
    }
    return false;
  }
  add(x: number, z: number, r: number, t: number): void {
    const o = this.cursor * 4;
    this.cursor = (this.cursor + 1) % this.cap;
    this.f[o] = x;
    this.f[o + 1] = z;
    this.f[o + 2] = r;
    this.f[o + 3] = t;
  }
  clear(): void {
    this.f.fill(-1e9);
  }
}

// ---------------------------------------------------------------- carte d'usure

/**
 * Carte d'usure du sol à faible résolution (une valeur par bloc de `cell` cases, 0 à 255) : chaque passage d'une unité
 * au sol y ajoute l'usure de la surface (SurfaceStyle.wear, plus pour les grosses unités) ; elle s'efface d'un cran
 * toutes les `DECAY_S` secondes. Les passages répétés finissent par dessiner des pistes (herbe et neige foulées).
 */
export const WEAR_CELL = 2;
export const WEAR_DECAY_S = 4;
export class WearMap {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;
  dirty = false;
  private decayAcc = 0;
  constructor(mapW: number, mapH: number) {
    // (lignes de la texture : multiples de 4 octets, alignement par défaut de WebGL)
    this.w = Math.max(4, Math.ceil(Math.ceil(mapW / WEAR_CELL) / 4) * 4);
    this.h = Math.max(1, Math.ceil(mapH / WEAR_CELL));
    this.data = new Uint8Array(this.w * this.h);
  }
  /** Passage d'une unité de rayon `radius` (cases) au point (x, z) : usure `amount` (au centre), sur un disque. */
  add(x: number, z: number, radius: number, amount: number): void {
    if (amount <= 0) return;
    const cx = Math.floor(x / WEAR_CELL);
    const cz = Math.floor(z / WEAR_CELL);
    const rr = radius > 1.2 ? 1 : 0;
    for (let dz = -rr; dz <= rr; dz++) {
      const j = cz + dz;
      if (j < 0 || j >= this.h) continue;
      for (let dx = -rr; dx <= rr; dx++) {
        const i = cx + dx;
        if (i < 0 || i >= this.w) continue;
        const k = j * this.w + i;
        const a = dx === 0 && dz === 0 ? amount : amount >> 1;
        this.data[k] = Math.min(255, this.data[k] + a);
      }
    }
    this.dirty = true;
  }
  /** Fait passer `dt` secondes : l'usure s'efface d'un cran toutes les WEAR_DECAY_S secondes. */
  decay(dt: number): void {
    this.decayAcc += dt;
    if (this.decayAcc < WEAR_DECAY_S) return;
    this.decayAcc -= WEAR_DECAY_S;
    const d = this.data;
    let any = false;
    for (let i = 0; i < d.length; i++) {
      if (d[i] > 0) {
        d[i]--;
        any = true;
      }
    }
    if (any) this.dirty = true;
  }
  at(x: number, z: number): number {
    const i = Math.floor(x / WEAR_CELL);
    const j = Math.floor(z / WEAR_CELL);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0;
    return this.data[j * this.w + i];
  }
  clear(): void {
    this.data.fill(0);
    this.dirty = true;
  }
}
