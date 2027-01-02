// État du cadre « Composants » du visualiseur : main.ts l'écrit, Composants.svelte le montre.
import { AIM_NONE, type PartsView } from "../game/composants.ts";

interface Cadre {
  /** la liste ; null : l'unité montrée n'a pas de composants */
  v: PartsView | null;
  /** ce qui est choisi, et ce que montre la souris (AIM_NONE : rien) */
  aim: number;
  lit: number;
  /** ce qu'il y a à savoir de ce qui est choisi (vide : rien ne l'est), et s'il en reste en service */
  text: string;
  stands: boolean;
  /** quelque chose est détruit */
  broken: boolean;
}
export const cadre: Cadre = $state({ v: null, aim: AIM_NONE, lit: AIM_NONE, text: "", stands: false, broken: false });
