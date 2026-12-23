// Débits du compte des Anciens pour le bandeau des ressources (TopBar.svelte) : ce qui entre au compte et ce qui en
// sort, par seconde de jeu, pour la masse et l'énergie. Tirés des relevés cumulés que la simulation tient déjà pour
// chaque joueur (`produced` : sim/src/legataires.rs `credit` ; `consumed` : legataires/debit.rs `spend` et les
// dépenses directes de la Cité), moyennés sur les 10 dernières secondes de jeu. Rien n'est ajouté à la simulation.

/** Ticks de simulation par seconde de jeu. */
const TPS = 20;
/** Fenêtre de la moyenne (ticks) : 10 secondes de jeu. */
export const FLOW_WINDOW = 10 * TPS;
/** Un relevé tous les `FLOW_STEP` ticks. */
export const FLOW_STEP = 5;

type Sample = { t: number; p: number[]; c: number[] };

/** Moyenne glissante des entrées et sorties des objets `ids` d'un compte. */
export class FlowMeter {
  private hist: Sample[] = [];
  constructor(
    private readonly ids: readonly number[],
    private readonly window = FLOW_WINDOW,
  ) {}

  /**
   * Relevé du tick `t` (`produced`, `consumed` : relevés cumulés du joueur, par objet). Rend, pour chaque objet suivi,
   * [entrée, sortie] en dixièmes par seconde (à plat : [entrée du 1er, sortie du 1er, entrée du 2e…]), ou `null` quand
   * rien n'a changé (relevé trop proche du précédent, ou moins d'une seconde d'historique).
   */
  push(t: number, produced: ArrayLike<number>, consumed: ArrayLike<number>): number[] | null {
    const last = this.hist[this.hist.length - 1];
    // retour en arrière (relecture, nouvelle partie) ou saut de plus d'une fenêtre : l'historique ne vaut plus rien
    if (last && (t < last.t || t - last.t > this.window)) this.hist = [];
    else if (last && t - last.t < FLOW_STEP) return null;
    this.hist.push({ t, p: this.ids.map((id) => produced[id] ?? 0), c: this.ids.map((id) => consumed[id] ?? 0) });
    while (this.hist.length > 2 && t - this.hist[1].t >= this.window) this.hist.shift();
    const old = this.hist[0];
    const dt = t - old.t;
    if (dt < TPS) return null;
    const cur = this.hist[this.hist.length - 1];
    const out: number[] = [];
    for (let k = 0; k < this.ids.length; k++) {
      // (relevés sur 32 bits : `| 0` garde la bonne différence quand un compteur fait le tour ; une annulation rend ce
      // qui était payé et le retire des dépenses : jamais en dessous de zéro)
      out.push(perSec10((cur.p[k] - old.p[k]) | 0, dt), perSec10((cur.c[k] - old.c[k]) | 0, dt));
    }
    return out;
  }

  reset(): void {
    this.hist = [];
  }
}

/** `n` objets en `dt` ticks → dixièmes par seconde (arrondis, jamais négatifs). */
const perSec10 = (n: number, dt: number): number => Math.max(0, Math.round((n * TPS * 10) / dt));

/** Dixièmes par seconde → texte : une décimale sous 10, entier au-delà, « k » à partir de 10 000. */
export function flowText(v10: number): string {
  const v = Math.abs(v10) / 10;
  if (v >= 10000) return Math.round(v / 1000) + "k";
  if (v >= 10) return String(Math.round(v));
  return v.toFixed(1).replace(".", ",").replace(/,0$/, "");
}
