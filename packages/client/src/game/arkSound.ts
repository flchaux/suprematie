// Son du déploiement et du repli des Arches des Transhumants (audio/sound.ts, sfx.arkStart) : relevé à chaque image
// d'après le mot des Arches de la trame (bit 29 : elle se déploie, 15 s ; bit 30 : elle se replie, le camp repart,
// 10 s ; drapeau « déployé » ensuite). Rien dans la simulation : le client suit seulement ces bits.
import { UF, UNIT_WORDS, type Frame } from "@supreme/shared";

/** Où vont les sons (sfx en jeu, un relevé dans les tests). */
export interface ArkSoundSink {
  /** `vent` : le relâchement de pression du début (pas pour une Arche découverte en plein déploiement) */
  start(id: number, near: number, pan: number, fold: boolean, vent: boolean): void;
  move(id: number, near: number, pan: number): void;
  /** `done` : arrivée au bout (l'Arche se pose), sinon interrompue ou perdue de vue */
  stop(id: number, done: boolean): void;
}

/** Phase d'une Arche d'après son mot d'unité : 0 rien, 1 elle se déploie, 2 elle se replie. */
export function arkPhase(word: number): number {
  return (word >>> 29) & 1 ? 1 : (word >>> 30) & 1 ? 2 : 0;
}

export class ArkSoundTracker {
  /** Arches dont le son est en cours, et sa phase */
  private playing = new Map<number, number>();
  /** Arches vues à l'image précédente, et leur phase */
  private last = new Map<number, number>();
  private now = new Map<number, number>();

  /**
   * Une image : `isArk` (type d'unité), `near` et `pan` (proximité et placement d'un point, cases), `seen` (hors du
   * brouillard), `tile` (sous-unités par case).
   */
  update(f: Frame, tile: number, isArk: (kind: number) => boolean, near: (x: number, z: number) => number, pan: (x: number, z: number) => number, seen: (x: number, z: number) => boolean, sink: ArkSoundSink): void {
    const buf = f.buf;
    this.now.clear();
    let o = f.unitOff;
    for (let i = 0; i < f.nUnits; i++, o += UNIT_WORDS) {
      if (!isArk(buf[o + 1] & 0xff)) continue;
      const id = buf[o] >>> 0;
      const x = buf[o + 2] / tile;
      const z = buf[o + 3] / tile;
      const phase = arkPhase(buf[o + 1]);
      const vis = seen(x, z);
      this.now.set(id, phase);
      const cur = this.playing.get(id) ?? 0;
      if (phase && vis) {
        if (cur === phase) {
          sink.move(id, near(x, z), pan(x, z));
          continue;
        }
        if (cur) sink.stop(id, false);
        // (vue à l'image d'avant sans bouger, ou qui changeait de phase : le début ; sinon, découverte en route)
        const before = this.last.get(id);
        sink.start(id, near(x, z), pan(x, z), phase === 2, before !== undefined && before !== phase);
        this.playing.set(id, phase);
      } else if (cur) {
        // déploiement fini : drapeau « déployé » ; un repli va toujours au bout (le camp repart)
        const flags = (buf[o + 1] >> 16) & 0xff;
        sink.stop(id, vis && !phase && (cur === 2 || (flags & UF.DEPLOYED) !== 0));
        this.playing.delete(id);
      }
    }
    // Arche sortie de la trame ou détruite : son coupé
    for (const id of [...this.playing.keys()]) {
      if (this.now.has(id)) continue;
      sink.stop(id, false);
      this.playing.delete(id);
    }
    [this.last, this.now] = [this.now, this.last];
  }
}
