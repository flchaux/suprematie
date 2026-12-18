// Journal des événements de la partie : ce qui arrive au joueur (attaques, pertes, chantiers et recherches
// terminés, machines à l'arrêt, énergie…), avec l'heure de partie et le lieu. Les répétitions proches
// (même genre, même lieu, moins de 30 s d'écart) se regroupent en une ligne (« 3 unités perdues… »).
//
// Module pur (ni Svelte, ni horloge) : les événements viennent de clientEvents.ts, l'affichage de
// ui/Journal.svelte. Test : packages/client/test/journal.test.ts.

/** Genres de lignes. */
export type JKind =
  | "attack" // base attaquée
  | "cmdAttack" // commandant attaqué
  | "allyAttack" // un allié est attaqué
  | "unitLost"
  | "buildingLost"
  | "built" // chantier terminé
  | "research"
  | "factoryStalled" // usine à l'arrêt faute de composants
  | "machineStalled" // fabricant à l'arrêt faute d'ingrédient
  | "fuelDry"
  | "wellFloor" // puits d'hydrocarbure au plancher
  | "oreEmpty" // gisement de minerai vidé : son extracteur s'arrête
  | "oreLow" // gisement de minerai presque vidé (15 % restants)
  | "power" // énergie insuffisante (total du joueur)
  | "spent" // Souche : frondaison lente
  | "water" // Souche : besoin en eau des organismes au-dessus de l'apport
  | "drying" // Souche : organismes qui se dessèchent (l'eau manque depuis 30 s)
  | "nuke"
  | "orbital"
  | "eliminated"
  | "eppz"
  | "tamed"
  | "behemoth"
  | "chimera" // Souche : une Chimère est née
  | "modDone"
  | "shards"
  | "gift"
  | "worm" // ver des dunes : présage sous nos unités
  | "wormKilled" // ver des dunes abattu
  | "invasion" // invasion : un cylindre tombe sur nos unités
  | "tripodKilled" // tripode abattu
  | "empMine" // une de nos mines IEM a sauté
  | "shapedMine" // une de nos mines à charge creuse a sauté
  | "ping";

export type Severity = "alert" | "warn" | "good" | "info";
/** Familles du filtre du journal. */
export type Family = "combat" | "eco" | "other";

const SEV: Record<JKind, Severity> = {
  attack: "alert", cmdAttack: "alert", unitLost: "alert", buildingLost: "alert", nuke: "alert", orbital: "alert", fuelDry: "alert", eliminated: "alert", drying: "alert", worm: "alert", invasion: "alert",
  factoryStalled: "warn", machineStalled: "warn", wellFloor: "warn", oreEmpty: "warn", oreLow: "info", allyAttack: "warn", power: "warn", spent: "warn", water: "warn",
  built: "good", research: "good", eppz: "good", tamed: "good", behemoth: "good", chimera: "good", modDone: "good", shards: "good", gift: "good", wormKilled: "good", tripodKilled: "good",
  ping: "info", empMine: "info", shapedMine: "info",
};
const FAMILY: Record<JKind, Family> = {
  attack: "combat", cmdAttack: "combat", unitLost: "combat", buildingLost: "combat", nuke: "combat", orbital: "combat", eliminated: "combat", behemoth: "combat", chimera: "combat", ping: "combat", worm: "combat", wormKilled: "combat", invasion: "combat", tripodKilled: "combat", empMine: "combat", shapedMine: "combat",
  factoryStalled: "eco", machineStalled: "eco", fuelDry: "eco", wellFloor: "eco", oreEmpty: "eco", oreLow: "eco", allyAttack: "combat", power: "eco", spent: "eco", water: "eco", drying: "eco", built: "eco", research: "eco", modDone: "eco", shards: "eco", eppz: "eco", tamed: "eco", gift: "eco",
};
export const severityOf = (k: JKind): Severity => SEV[k];
export const familyOf = (k: JKind): Family => FAMILY[k];

/** Un événement à noter (positions en cases ; NaN ou absent : sans lieu). */
export interface JEvent {
  kind: JKind;
  /** tick de la simulation */
  tick: number;
  x?: number;
  z?: number;
  /** ce dont il s'agit : type d'unité ou de bâtiment, recherche, amélioration (-1 : rien) */
  sub?: number;
  /** objet en cause (ingrédient, composant) */
  item?: number;
  /** joueur en cause (ping, élimination, don, tir) */
  who?: number;
  /** nombre à ajouter (fragments, unités reçues) ; 1 par défaut */
  n?: number;
}

/** Une ligne du journal : un événement, ou plusieurs regroupés. */
export interface JEntry {
  id: number;
  kind: JKind;
  sev: Severity;
  /** tick du premier et du dernier événement de la ligne */
  first: number;
  last: number;
  /** nombre d'événements regroupés (ou somme de leurs `n`) */
  count: number;
  /** lieu du dernier événement (cases ; NaN : sans lieu) */
  x: number;
  z: number;
  /** nombre par sorte (`sub`), dans l'ordre d'arrivée */
  subs: [number, number][];
  item: number;
  who: number;
}

/** Écart maximal entre deux événements regroupés : 30 s. */
export const GROUP_TICKS = 600;
/** Distance maximale entre deux événements regroupés (cases). */
export const GROUP_DIST = 32;
/** Lignes gardées. */
export const MAX_ENTRIES = 200;
/** Lignes récentes où l'on cherche un groupe. */
const LOOKBACK = 16;

/** Ce qui doit être pareil pour regrouper deux événements : le genre, plus la sorte ou l'objet selon le genre. */
export function groupKey(e: JEvent): string {
  switch (e.kind) {
    case "built":
    case "modDone":
      return `${e.kind}:${e.sub ?? -1}`;
    case "factoryStalled":
    case "machineStalled":
      return `${e.kind}:${e.item ?? -1}`;
    case "fuelDry":
      return `${e.kind}:${e.sub ?? -1}`;
    case "ping":
    case "gift":
      return `${e.kind}:${e.who ?? -1}`;
    case "research":
    case "eliminated":
    case "eppz":
    case "nuke":
      // chacun sa ligne
      return `${e.kind}:${e.sub ?? -1}:${e.who ?? -1}:${e.tick}`;
    default:
      return e.kind;
  }
}

const hasPos = (x: number, z: number) => Number.isFinite(x) && Number.isFinite(z);

export class Journal {
  /** lignes, la plus récente (dernier événement) en premier */
  entries: JEntry[] = [];
  /** lignes d'alerte ou d'avertissement nouvelles ou relancées depuis la dernière lecture */
  unread = 0;
  /** change à chaque modification (l'interface s'y abonne) */
  version = 0;
  private nextId = 1;
  private keys = new Map<number, string>();

  clear(): void {
    this.entries = [];
    this.keys.clear();
    this.unread = 0;
    this.version++;
  }

  markRead(): void {
    if (this.unread) {
      this.unread = 0;
      this.version++;
    }
  }

  /** Note un événement : regroupé avec une ligne récente du même genre, au même endroit, ou nouvelle ligne. */
  add(e: JEvent): JEntry {
    const key = groupKey(e);
    const x = e.x ?? NaN;
    const z = e.z ?? NaN;
    const n = e.n ?? 1;
    const sub = e.sub ?? -1;
    for (let i = 0; i < Math.min(LOOKBACK, this.entries.length); i++) {
      const g = this.entries[i];
      if (this.keys.get(g.id) !== key || e.tick - g.last > GROUP_TICKS) continue;
      if (hasPos(x, z) && hasPos(g.x, g.z) && Math.hypot(x - g.x, z - g.z) > GROUP_DIST) continue;
      g.count += n;
      g.last = Math.max(g.last, e.tick);
      if (hasPos(x, z)) {
        g.x = x;
        g.z = z;
      }
      if (sub >= 0) bump(g.subs, sub, n);
      // la ligne relancée remonte en tête
      if (i > 0) {
        this.entries.splice(i, 1);
        this.entries.unshift(g);
      }
      if (g.sev === "alert" || g.sev === "warn") this.unread++;
      this.version++;
      return g;
    }
    const g: JEntry = { id: this.nextId++, kind: e.kind, sev: SEV[e.kind], first: e.tick, last: e.tick, count: n, x, z, subs: sub >= 0 ? [[sub, n]] : [], item: e.item ?? -1, who: e.who ?? -1 };
    this.keys.set(g.id, key);
    this.entries.unshift(g);
    if (this.entries.length > MAX_ENTRIES) for (const old of this.entries.splice(MAX_ENTRIES)) this.keys.delete(old.id);
    if (g.sev === "alert" || g.sev === "warn") this.unread++;
    this.version++;
    return g;
  }
}

function bump(subs: [number, number][], sub: number, n: number): void {
  const s = subs.find((p) => p[0] === sub);
  if (s) s[1] += n;
  else subs.push([sub, n]);
}

// ---------- textes ----------

/** Heure de partie d'un tick (20 ticks par seconde) : « 4:07 », « 1:02:09 ». */
export function gameTime(tick: number): string {
  const s = Math.max(0, Math.floor(tick / 20));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const DIRS = ["à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest", "au nord", "au nord-est"];

/**
 * Lieu d'un point par rapport à la base (départ du joueur), en cases : « dans votre base » à moins de
 * 24 cases, sinon « à 45 cases au nord-est de votre base » (le nord est en haut de l'écran, z décroissant).
 */
export function placeText(x: number, z: number, base: [number, number] | null | undefined): string {
  if (!hasPos(x, z) || !base) return "";
  const dx = x - base[0];
  const dz = z - base[1];
  const d = Math.hypot(dx, dz);
  if (d < 24) return "dans votre base";
  const a = Math.atan2(dz, dx); // 0 : est, π/2 : sud
  const k = (Math.round(a / (Math.PI / 4)) + 8) % 8;
  return `à ${Math.round(d / 5) * 5} cases ${DIRS[k]} de votre base`;
}

/** Noms dont le texte a besoin (données de la partie). */
export interface JNames {
  unit(k: number): string;
  building(k: number): string;
  item(i: number): string;
  tech(t: number): string;
  mod(m: number): string;
  player(p: number): string;
  me: number;
}

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);
/** « Moto ×2, Char léger » */
const subList = (subs: [number, number][], name: (k: number) => string) => subs.map(([k, n]) => (n > 1 ? `${name(k)} ×${n}` : name(k))).join(", ");

/** Texte d'une ligne, sans le lieu ni l'heure. */
export function entryText(e: JEntry, nm: JNames): string {
  const n = e.count;
  const first = e.subs[0]?.[0] ?? -1;
  switch (e.kind) {
    case "attack":
      return n > 1 ? `Base attaquée (${n} alertes)` : "Base attaquée";
    case "cmdAttack":
      return n > 1 ? `Commandant attaqué (${n} alertes)` : "Commandant attaqué";
    case "unitLost":
      return n > 1 ? `${n} unités perdues : ${subList(e.subs, nm.unit)}` : `Unité perdue : ${nm.unit(first)}`;
    case "buildingLost":
      return n > 1 ? `${n} bâtiments détruits : ${subList(e.subs, nm.building)}` : `Bâtiment détruit : ${nm.building(first)}`;
    case "built":
      return n > 1 ? `${n} chantiers terminés : ${nm.building(first)}` : `Chantier terminé : ${nm.building(first)}`;
    case "research":
      return `Recherche terminée : ${nm.tech(first)}`;
    case "factoryStalled":
      return `${n > 1 ? `${n} usines à l'arrêt` : "Usine à l'arrêt"} : il manque ${nm.item(e.item).toLowerCase()}`;
    case "machineStalled":
      return `${n > 1 ? `${n} machines à l'arrêt (${subList(e.subs, nm.building)})` : `${nm.building(first)} à l'arrêt`} : il manque ${nm.item(e.item).toLowerCase()}`;
    case "fuelDry":
      return `${nm.building(first)} à sec : sa zone électrique est éteinte`;
    case "wellFloor":
      return n > 1 ? `${n} puits d'hydrocarbure au plancher : 25 % de leur débit` : "Puits d'hydrocarbure au plancher : 25 % de son débit, pour toujours";
    case "oreEmpty":
      return n > 1 ? `${n} gisements de minerai épuisés : leurs extracteurs s'arrêtent` : `Gisement épuisé (${nm.item(e.item).toLowerCase()}) : son extracteur s'arrête`;
    case "oreLow":
      return n > 1 ? `${n} gisements de minerai presque épuisés` : `Gisement presque épuisé (${nm.item(e.item).toLowerCase()}) : 15 % restants`;
    case "allyAttack":
      return `${nm.player(e.who)} est attaqué`;
    case "power":
      return "Énergie insuffisante : la demande dépasse la production";
    case "spent":
      return `${n} ${plural(n, "frondaison lente", "frondaisons lentes")} : l'herbe est loin`;
    case "water":
      return "Eau insuffisante : les organismes boivent plus que les puits n'apportent";
    case "drying":
      return "Nos organismes se dessèchent : plus d'eau dans les réseaux";
    case "nuke":
      return e.who === nm.me ? "Missile stratégique lancé" : "Missile stratégique ennemi lancé !";
    case "orbital":
      return e.who === nm.me ? "Frappe orbitale lancée" : "Frappe orbitale ennemie !";
    case "eliminated":
      return e.who === nm.me ? "Vous êtes éliminé" : `${nm.player(e.who)} est éliminé`;
    case "eppz":
      return e.who === nm.me ? "EPPZ capturé" : `${nm.player(e.who)} a capturé un EPPZ`;
    case "tamed":
      return n > 1 ? `${n} nids apprivoisés` : "Nid apprivoisé";
    case "behemoth":
      return "Un Béhémoth est né";
    case "chimera":
      return e.who === nm.me ? "Une Chimère est née" : `${nm.player(e.who)} a fait naître une Chimère`;
    case "modDone":
      return `Amélioration installée : ${nm.mod(first)}${n > 1 ? ` (×${n})` : ""}`;
    case "shards":
      return `Nid détruit : ${n} ${plural(n, "fragment", "fragments")} d'énergie`;
    case "gift":
      return `Renforts : ${n} ${plural(n, "unité reçue", "unités reçues")} de ${nm.player(e.who)}`;
    case "ping":
      return `${nm.player(e.who)} signale un point${n > 1 ? ` (×${n})` : ""}`;
    case "worm":
      return n > 1 ? `Le sable tremble sous nos unités (×${n}) : un ver des dunes surgit` : "Le sable tremble sous nos unités : un ver des dunes surgit";
    case "wormKilled":
      return `Ver des dunes abattu : ${n} ${plural(n, "fragment", "fragments")} d'énergie`;
    case "invasion":
      return n > 1 ? `Des tripodes tombent du ciel sur nos unités (×${n})` : "Des tripodes tombent du ciel sur nos unités";
    case "tripodKilled":
      return `Tripode abattu : ${n} ${plural(n, "fragment", "fragments")} d'énergie`;
    case "shapedMine":
      return n > 1 ? `Mines à charge creuse déclenchées (×${n})` : "Mine à charge creuse déclenchée";
    case "empMine":
      return n > 1 ? `Mines IEM déclenchées (×${n})` : "Mine IEM déclenchée";
  }
}
