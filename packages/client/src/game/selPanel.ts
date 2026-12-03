// Fiche d'un bâtiment sélectionné (ui/Selection.svelte) : quand garde-t-elle une taille fixe ? Une usine, une
// machine qui produit ou une barre de progression affichée font apparaître et disparaître des lignes pendant la
// partie (file, avancement, ingrédients, installation) : le panneau ne doit pas changer de taille pour autant.
// Dimensions : `--fixed-panel-w` et `--fixed-panel-h` (ui/style.css). Voir docs/spec/rendu.md.
import { BClass } from "@supreme/shared";

/** Ce que la fiche montre du bâtiment, d'après sa définition, l'image et sa fiche (`ui.buildingInfo`). */
export interface SelPanelFacts {
  /** classe du bâtiment (`BClass`) et sa clé */
  cls: number;
  key: string;
  /** bâtiment du joueur local (la fiche d'un bâtiment étranger ne montre ni production ni réglages) */
  mine: boolean;
  /** avancement de ce qu'il produit (0 à 1 ; -1 : rien), lu dans l'image */
  prod: number;
  /** amélioration en cours (‰ ; 0 : aucune) */
  upgrade: number;
  /** Souche : graine-mère qui pousse (sacrifices) ; cocon de Béhémoth (ticks avant l'éclosion, -1 : aucun) */
  heart: boolean;
  hatch: number;
  /** Transhumants : amélioration en cours d'installation sur le module */
  modJob: boolean;
  /** nid de la faune en cours d'apprivoisement (barre visible par tous) */
  taming: boolean;
}

/** Classes dont la fiche porte une barre d'avancement de la production : usines, fabricants, extracteurs. */
const PRODUCERS: ReadonlySet<number> = new Set<number>([BClass.Factory, BClass.Crafter, BClass.Extractor]);
/** Organes producteurs de la Souche qui ont leur barre (frondaison, racine-puits). */
const PRODUCER_KEYS: ReadonlySet<string> = new Set(["leaves", "taproot"]);

/** Vrai : la fiche garde une largeur et une hauteur fixes, son contenu défile au besoin. */
export function fixedSelPanel(f: SelPanelFacts): boolean {
  // barre visible par tous (nid apprivoisé)
  if (f.taming) return true;
  if (!f.mine) return false;
  // usine, machine qui produit : toujours (la barre va et vient avec le travail)
  if (PRODUCERS.has(f.cls) || PRODUCER_KEYS.has(f.key)) return true;
  // autres bâtiments : tant qu'une barre de progression est affichée
  return f.prod >= 0 || f.upgrade > 0 || f.heart || f.hatch >= 0 || f.modJob;
}
