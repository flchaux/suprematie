// Écran des recherches : le joueur a-t-il un bâtiment qui fait avancer la recherche ? Sans lui, rien n'avance, et
// un encadré le dit en nommant le bâtiment à construire, propre à sa race (Laboratoire des Industriels, Matrice de
// la Souche, Laboratoire nomade des Transhumants, déployé par un chenillard). Fonctions pures : le compte se fait
// dans le Worker (requête `labs`, sur les données pour les bots, qui portent tous les bâtiments et toutes les
// unités, pas seulement ceux de l'écran) ; ui/Research.svelte affiche l'encadré. Voir docs/spec/rendu.md.
import { BClass, PLAYER_WORDS, RACE_SOUCHE, type GameData } from "@supreme/shared";
import { buildCats } from "./catalog.ts";

/** Bâtiments de recherche de la race (classe Lab) et unités qui en deviennent un une fois déployées. */
export interface LabKinds {
  labs: number[];
  carriers: number[];
}

export function labKinds(d: GameData, race: number): LabKinds {
  const labs: number[] = [];
  d.buildings.forEach((b, i) => {
    if (b.cls === BClass.Lab && (b.race ?? 0) === race) labs.push(i);
  });
  const carriers: number[] = [];
  d.units.forEach((u, i) => {
    if ((u.deploys ?? -1) >= 0 && labs.includes(u.deploys)) carriers.push(i);
  });
  return { labs, carriers };
}

/** Arguments de la requête `labs` : joueur, nombre de types de bâtiments, ces types, puis les types d'unités. */
export function labQuery(me: number, k: LabKinds): number[] {
  return [me, k.labs.length, ...k.labs, ...k.carriers];
}

/** Nos bâtiments de recherche terminés, en chantier, et nos unités qui en déploient un. */
export interface LabCount {
  built: number;
  sites: number;
  packed: number;
}

/** Chantier terminé : avancement de la construction (voir `Building::build`). */
const BUILT = 65536;

/**
 * Compte, dans les données pour les bots (`Sim.botDump`, mise en page de `parseBotDump`), ce que demande la requête
 * `labs` (`labQuery`). Un seul passage, sans objet par entité.
 */
export function countLabs(buf: Int32Array, a: readonly number[]): LabCount {
  const me = a[0];
  const n = a[1] ?? 0;
  const labs = new Set(a.slice(2, 2 + n));
  const carriers = new Set(a.slice(2 + n));
  const out: LabCount = { built: 0, sites: 0, packed: 0 };
  let o = 8 + buf[1] * PLAYER_WORDS;
  for (let i = 0; i < buf[2]; i++, o += 8) {
    const w = buf[o + 1];
    if (((w >> 8) & 0xff) === me && carriers.has(w & 0xff)) out.packed++;
  }
  for (let i = 0; i < buf[3]; i++, o += 8) {
    const w = buf[o + 1];
    if (((w >> 8) & 0xff) !== me || !labs.has(w & 0xff)) continue;
    if (buf[o + 5] >= BUILT) out.built++;
    else out.sites++;
  }
  return out;
}

/** Encadré de l'écran des recherches : titre et marche à suivre ; null s'il y a un bâtiment de recherche terminé. */
export interface LabNotice {
  title: string;
  text: string;
}

export function labNotice(d: GameData, race: number, n: LabCount): LabNotice | null {
  if (n.built > 0) return null;
  const k = labKinds(d, race);
  const lab = d.buildings[k.labs[0]];
  if (!lab) return null;
  // Transhumants : le laboratoire est un chenillard déployé (ils ne construisent rien)
  const carrier = d.units[k.carriers[0]];
  if (carrier) {
    const shop = d.buildings.find((b) => b.cls === BClass.Factory && (b.race ?? 0) === race && b.factory === carrier.factory);
    return {
      title: `Aucun ${lab.name.toLowerCase()} déployé : la recherche n'avance pas`,
      text: n.packed > 0
        ? `Déployez votre ${carrier.name.toLowerCase()} : il devient un ${lab.name.toLowerCase()}.`
        : `Fabriquez un ${carrier.name.toLowerCase()}${shop ? ` à l'${shop.name.toLowerCase()}` : ""}, puis déployez-le : il devient un ${lab.name.toLowerCase()}.`,
    };
  }
  // onglet du menu de construction où il se trouve
  const cat = buildCats(race).find((c) => c[2].includes(lab.key))?.[0];
  const where = cat ? ` (menu de construction, onglet ${cat})` : "";
  // la Matrice de la Souche est un organe : elle pousse sur le terreau
  if (race === RACE_SOUCHE) {
    return n.sites > 0
      ? { title: `Votre ${lab.name.toLowerCase()} pousse : la recherche n'avance pas encore`, text: "Elle fera avancer la recherche une fois poussée." }
      : { title: `Aucune ${lab.name.toLowerCase()} : la recherche n'avance pas`, text: `Faites pousser une ${lab.name} sur votre terreau${where}.` };
  }
  return n.sites > 0
    ? { title: `${lab.name} en construction : la recherche n'avance pas encore`, text: "Il fera avancer la recherche une fois terminé ; amenez-lui des lots de données par des bras." }
    : { title: `Aucun ${lab.name.toLowerCase()} : la recherche n'avance pas`, text: `Construisez un ${lab.name}${where}, puis amenez-lui des lots de données par des bras.` };
}
