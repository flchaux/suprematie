// Pings d'alerte de la minicarte : un cercle qui s'élargit et s'efface là où arrive un événement important pour le
// joueur (attaque subie, allié attaqué, invasion, ver des dunes, missile ennemi en vue, gisement épuisé).
//
// Logique sans affichage (testée sous Node : test/alertPings.test.ts) ; les pings naissent dans clientEvents.ts, des
// mêmes événements que les messages et les annonces vocales, et sont dessinés par clientMinimap.ts. Le temps est
// celui de la simulation (ticks) : un ping se fige en pause.

export type AlertKind = "attack" | "ally" | "invasion" | "worm" | "nuke" | "ore";

/** Couleur de chaque sorte de ping. */
export const ALERT_COLORS: Record<AlertKind, string> = {
  attack: "#ff3b30", // nos unités ou bâtiments (commandant compris) touchés
  ally: "#ff9f1c", // un allié touché
  invasion: "#c77dff", // cylindre de tripodes qui tombe sur nos unités
  worm: "#ffd166", // présage du ver des dunes sous nos unités
  nuke: "#ff4dd2", // missile stratégique ennemi qui vise un lieu en vue
  ore: "#ffb547", // gisement épuisé (son extracteur s'arrête)
};

/** Durée de vie d'un ping (ticks : 2,5 s). */
export const ALERT_PING_TICKS = 50;
/** Regroupement : pas de second ping de la même sorte à moins de `ALERT_ZONE` cases d'un autre né depuis moins de `ALERT_GAP` ticks (6 s). */
export const ALERT_ZONE = 20;
export const ALERT_GAP = 120;
/** Pings gardés au plus (les plus anciens partent). */
const MAX = 16;

export interface AlertPing {
  kind: AlertKind;
  /** lieu (cases) */
  x: number;
  z: number;
  /** tick de naissance */
  born: number;
}

export class AlertPings {
  list: AlertPing[] = [];
  /** dernier ping accepté (repris par la touche « Aller à la dernière alerte ») */
  last: AlertPing | null = null;
  /** naissances récentes, pour le regroupement (gardées plus longtemps que les pings affichés) */
  private recent: AlertPing[] = [];

  /**
   * Un événement de cette sorte arrive en (x, z) au tick `tick` : nouveau ping, sauf si un ping de la même sorte est
   * né depuis moins de 6 s à moins de 20 cases. Rend le ping créé, ou null s'il est regroupé avec un autre.
   */
  add(kind: AlertKind, x: number, z: number, tick: number): AlertPing | null {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    this.recent = this.recent.filter((p) => tick - p.born < ALERT_GAP && p.born <= tick);
    for (const p of this.recent) {
      if (p.kind === kind && Math.hypot(p.x - x, p.z - z) < ALERT_ZONE) return null;
    }
    const p: AlertPing = { kind, x, z, born: tick };
    this.recent.push(p);
    this.list.push(p);
    if (this.list.length > MAX) this.list.shift();
    this.last = p;
    return p;
  }

  /** Retire les pings finis (ou nés « après » `tick` : replay revenu en arrière, nouvelle partie). */
  prune(tick: number): void {
    if (!this.list.length) return;
    this.list = this.list.filter((p) => tick - p.born < ALERT_PING_TICKS && p.born <= tick);
  }

  /** Ping vivant le plus proche de (x, z), à moins de `r` cases ; null sinon. */
  near(x: number, z: number, r: number, tick: number): AlertPing | null {
    let best: AlertPing | null = null;
    let bd = r;
    for (const p of this.list) {
      if (tick - p.born >= ALERT_PING_TICKS || p.born > tick) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  clear(): void {
    this.list = [];
    this.recent = [];
    this.last = null;
  }
}

/**
 * Aspect d'un ping à l'instant `t` (ticks, fraction comprise) : avancée de 0 à 1, rayon de l'onde (pixels de la
 * minicarte) et opacité ; null s'il est fini. L'onde part d'un point et s'élargit jusqu'à `maxR` en s'effaçant.
 */
export function pingLook(p: AlertPing, t: number, maxR: number): { f: number; r: number; alpha: number } | null {
  const f = (t - p.born) / ALERT_PING_TICKS;
  if (f < 0 || f >= 1) return null;
  // élargissement rapide au début, puis lent (1 - (1 - f)²)
  const r = 2 + (maxR - 2) * (1 - (1 - f) * (1 - f));
  return { f, r, alpha: 1 - f };
}
