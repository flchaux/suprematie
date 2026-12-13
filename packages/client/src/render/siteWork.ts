// Chantiers qui avancent : le tampon de rendu donne l'avancement d'un chantier ou d'une amélioration, pas s'il
// progresse. On retient la dernière valeur vue de chaque bâtiment et l'heure (temps de jeu) où elle a changé :
// un chantier qui n'a pas bougé depuis WORK_HOLD secondes est à l'arrêt (pas d'ouvrier, pas de ressources).

/** secondes de jeu sans progrès avant de considérer un chantier à l'arrêt */
export const WORK_HOLD = 0.6;

export class SiteWork {
  private seen = new Map<number, { v: number; changed: number; at: number }>();
  private sweepAt = 0;

  /**
   * Avancement `v` du bâtiment `id` au temps `t` : vrai s'il a progressé il y a moins de WORK_HOLD secondes.
   * La première fois qu'un chantier est vu, il n'est pas encore compté comme actif.
   */
  active(id: number, v: number, t: number): boolean {
    let s = this.seen.get(id);
    if (!s) {
      this.seen.set(id, (s = { v, changed: -1e9, at: t }));
      return false;
    }
    s.at = t;
    if (v > s.v) s.changed = t;
    s.v = v;
    return t - s.changed < WORK_HOLD;
  }

  /** Oublie les bâtiments qu'on n'a plus vus depuis un moment (terminés, détruits, hors de vue). */
  sweep(t: number): void {
    if (t < this.sweepAt && t > this.sweepAt - 20) return;
    this.sweepAt = t + 5;
    for (const [id, s] of this.seen) if (t - s.at > 5 || s.at > t) this.seen.delete(id);
  }
}
