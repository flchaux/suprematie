// Favoris de la barre des ressources (ui/ZoneBar.svelte) : les objets montrés barre réduite, par race, gardés dans
// le stockage local du navigateur (31 décembre 2026, demandé : « réfléchis aux ressources qu'il faut afficher dans la
// barre de ressource pour les transhumants et les industriels et mets en place un système de favoris qui permet au
// clic d'afficher ou non dans la barre réduite »). Souche et Anciens n'en ont pas : la Souche a ses trois réserves,
// les Anciens leur propre bandeau (ui/TopBar.svelte).
import { RACE_TRANSH, RELEVES, METAL_ORE, SEVE, SELS, ADN, EAU, MASSE, ENERGIE } from "@supreme/shared";

// identifiants des objets (sim/src/data.rs, ITEMS)
const IRON_PLATE = 6, COPPER_PLATE = 7, STEEL = 8, GEAR = 10, CIRCUIT = 12, ENGINE = 13, AMMO = 14, PROCESSOR = 15, COMPOSITE = 17;
const LAST_ITEM = ENERGIE;

/**
 * Choix par défaut d'une race : `always`, montrés dès le début de la partie (même à zéro : ce sont eux qu'on attend) ;
 * `when`, seulement quand la zone en a (stock, production ou consommation), puisqu'avant la recherche ou l'usine qui
 * les fait ils n'existent pas pour le joueur. Le minerai métallique suit sa propre règle (`showsMetalOre`).
 *
 * Industriels (comptés sur les coûts de leurs unités, bâtiments et améliorations, sim/src/data.rs) :
 * - plaques de fer et de cuivre : tout en sort, et les bâtiments du début s'en paient ;
 * - acier : l'objet le plus demandé des coûts (108 fois) ;
 * - engrenages et circuits : dans presque toutes les unités et machines ;
 * - moteurs, processeurs, composite : les coûts du milieu et de la fin de partie (véhicules, avions, expérimentales) ;
 * - munitions : tourelles et artillerie.
 * Laissés de côté : minerais (le stock des plaques dit déjà si les fonderies suivent), câbles et plaquettes
 * (n'entrent que dans les circuits et les processeurs), carburant, cristal et données de recherche (l'énergie et la
 * recherche ont leur panneau à côté).
 *
 * Transhumants :
 * - relevés : la monnaie de leur recherche et de leurs améliorations ;
 * - minerai métallique : après la Fonte mixte, il remplace le minerai de fer et de cuivre et limite les fonderies ;
 * - plaques de fer et de cuivre, engrenages : le prix des modules, des chenillards et des chariots ;
 * - acier, circuits : les unités de combat ;
 * - munitions, moteurs : l'atelier lourd et ses améliorations.
 * Laissés de côté : minerais de fer et de cuivre (ils disparaissent à la Fonte mixte), câbles, processeurs (deux coûts).
 */
const DEFAULTS: Record<"indus" | "transh", { always: number[]; when: number[] }> = {
  indus: { always: [IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT], when: [ENGINE, AMMO, PROCESSOR, COMPOSITE] },
  transh: { always: [RELEVES, IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT], when: [METAL_ORE, AMMO, ENGINE] },
};
const set = (race: number) => (race === RACE_TRANSH ? DEFAULTS.transh : DEFAULTS.indus);

/** Choix par défaut de la barre réduite, dans l'ordre d'affichage. */
export function defaultFavs(race: number): number[] {
  const s = set(race);
  return order([...s.always, ...s.when]);
}

/** Objets que la barre peut montrer pour cette race (sans les réserves de la Souche ni le compte des Anciens). */
export function barItems(race: number): number[] {
  const out: number[] = [];
  for (let id = 1; id <= LAST_ITEM; id++) {
    if (id === SEVE || id === SELS || id === ADN || id === EAU || id === MASSE || id === ENERGIE) continue;
    if ((id === RELEVES || id === METAL_ORE) && race !== RACE_TRANSH) continue;
    out.push(id);
  }
  return order(out);
}

/** Ordre de la barre : relevés, minerai métallique, puis les objets dans l'ordre de la table. */
function order(ids: number[]): number[] {
  const rank = (id: number) => (id === RELEVES ? -2 : id === METAL_ORE ? -1 : id);
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
}

export const favKey = (race: number) => `supreme.zoneBarFav.${race === RACE_TRANSH ? RACE_TRANSH : 0}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
function store(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Favoris enregistrés, ou null (rien d'enregistré, ou une valeur illisible). */
function saved(race: number, st: Store | null): number[] | null {
  try {
    const raw = st?.getItem(favKey(race));
    if (raw == null) return null;
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    const ok = barItems(race);
    return order(v.filter((x): x is number => typeof x === "number" && ok.includes(x)));
  } catch {
    return null;
  }
}

/** Favoris de la race : ceux du joueur s'il en a enregistré, sinon le choix par défaut. */
export function readFavs(race: number, st: Store | null = store()): number[] {
  return saved(race, st) ?? defaultFavs(race);
}

/** Le joueur a-t-il ses propres favoris pour cette race ? */
export function hasCustomFavs(race: number, st: Store | null = store()): boolean {
  return saved(race, st) !== null;
}

/** Ajoute l'objet aux favoris de la race, ou l'en retire ; renvoie les nouveaux favoris (gardés dans le navigateur). */
export function toggleFav(race: number, id: number, st: Store | null = store()): number[] {
  const cur = readFavs(race, st);
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : order([...cur, id]);
  try {
    st?.setItem(favKey(race), JSON.stringify(next));
  } catch {
    /* stockage indisponible : le choix vaut pour cette page */
  }
  return next;
}

/** Oublie les favoris de la race : la barre réduite reprend le choix par défaut. */
export function resetFavs(race: number, st: Store | null = store()): number[] {
  try {
    st?.removeItem(favKey(race));
  } catch {
    /* rien à oublier */
  }
  return defaultFavs(race);
}

/**
 * Colonnes de la barre. `present(id)` : la zone a un stock, une production ou une consommation de l'objet ;
 * `metalOre` : le minerai métallique existe pour le joueur (`showsMetalOre`). Un objet qui n'existe pas encore dans la
 * partie reste caché, favori ou non : seuls les objets `always` de la race se montrent à zéro.
 * Barre dépliée : tous les objets de la race qui existent ; réduite : ceux d'entre eux qui sont favoris.
 */
export function barColumns(race: number, favs: number[], present: (id: number) => boolean, metalOre: boolean, all: boolean): number[] {
  const always = set(race).always;
  const exists = (id: number) => (id === METAL_ORE ? metalOre : always.includes(id) || present(id));
  const shown = barItems(race).filter(exists);
  return all ? shown : shown.filter((id) => favs.includes(id));
}
