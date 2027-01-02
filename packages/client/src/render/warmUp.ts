// Travaux en tâche de fond, pendant les temps morts du navigateur : les modèles pas encore apparus s'y construisent, et la
// première apparition d'une sorte d'entité ne fige pas l'image. Un très gros modèle (vaisseau amiral, cuirassé stellaire) avance
// par étapes (models/steps.ts). Liste des travaux : render/entities/prepare.ts.
import type { Steps } from "../models/steps.ts";

type Idle = { timeRemaining(): number };

/** Fin d'un temps mort laissée libre (ms), et durée d'une tranche d'un travail par étapes quand le temps mort n'en dit rien. */
const SPARE = 8;
const SLICE = 6;

/** Mène les travaux `jobs` l'un après l'autre (chacun d'un trait, ou par les étapes qu'il rend) : autant qu'il en tient dans
 * chaque temps mort, un ou une étape au moins. */
export function inBackground(jobs: (() => Steps<void> | null)[]): void {
  let i = 0;
  let run: Steps<void> | null = null;
  const idle: (cb: (d?: Idle) => void) => void =
    typeof requestIdleCallback === "function" ? (cb) => requestIdleCallback(cb, { timeout: 2000 }) : (cb) => setTimeout(cb, 30);
  const step = (d?: Idle) => {
    const until = performance.now() + SLICE;
    do {
      if (run) {
        if (run.next().done) run = null;
      } else {
        if (i >= jobs.length) return;
        run = jobs[i++]();
      }
    } while ((d && d.timeRemaining() > SPARE) || (run && performance.now() < until));
    idle(step);
  };
  idle(step);
}
