// Son du déploiement et du repli de l'Arche (game/arkSound.ts) : il part avec le déploiement (relâchement de pression
// au début), suit l'Arche, se tait quand le déploiement est interrompu, et se termine par la pose quand il va au bout.
import { describe, expect, it } from "vitest";
import { UF, UNIT_WORDS } from "@supreme/shared";
import { ArkSoundTracker, type ArkSoundSink } from "../src/game/arkSound.ts";

const TILE = 256;
const ARK = 7;

/** Trame d'une seule unité (Arche `id`, ou autre type), en (10, 20) cases ; `phase` 1 : bit 29, 2 : bit 30. */
function frame(units: { id: number; kind?: number; phase?: number; deployed?: boolean }[]) {
  const buf = new Int32Array(units.length * UNIT_WORDS);
  units.forEach((u, i) => {
    const o = i * UNIT_WORDS;
    buf[o] = u.id;
    buf[o + 1] = (u.kind ?? ARK) | ((u.deployed ? UF.DEPLOYED : 0) << 16) | (u.phase === 1 ? 1 << 29 : u.phase === 2 ? 1 << 30 : 0);
    buf[o + 2] = buf[o + 4] = 10 * TILE;
    buf[o + 3] = buf[o + 5] = 20 * TILE;
  });
  return { buf, nUnits: units.length, unitOff: 0 } as never;
}

function setup(visible = true) {
  const log: string[] = [];
  const sink: ArkSoundSink = {
    start: (id, _n, _p, fold, vent) => log.push(`start ${id}${fold ? " repli" : ""}${vent ? " souffle" : ""}`),
    move: (id) => log.push(`move ${id}`),
    stop: (id, done) => log.push(`stop ${id}${done ? " posée" : ""}`),
  };
  const t = new ArkSoundTracker();
  const step = (f: never) => t.update(f, TILE, (k) => k === ARK, () => 0.8, () => 0, () => visible, sink);
  return { log, step };
}

describe("son du déploiement de l'Arche", () => {
  it("dure tout le déploiement, du souffle du début à la pose", () => {
    const { log, step } = setup();
    step(frame([{ id: 1 }, { id: 2, kind: 3, phase: 1 }]));
    step(frame([{ id: 1, phase: 1 }]));
    step(frame([{ id: 1, phase: 1 }]));
    step(frame([{ id: 1, deployed: true }]));
    expect(log).toEqual(["start 1 souffle", "move 1", "stop 1 posée"]);
  });

  it("se tait si le déploiement est interrompu, et suit le repli", () => {
    const { log, step } = setup();
    step(frame([{ id: 1 }]));
    step(frame([{ id: 1, phase: 1 }]));
    // « Replier » pendant le déploiement : il l'annule (l'Arche repart sans s'être posée)
    step(frame([{ id: 1 }]));
    expect(log).toEqual(["start 1 souffle", "stop 1"]);
    log.length = 0;
    // repli du camp : même son, plus grave, jusqu'au départ
    step(frame([{ id: 1, deployed: true }]));
    step(frame([{ id: 1, phase: 2 }]));
    step(frame([{ id: 1 }]));
    expect(log).toEqual(["start 1 repli souffle", "stop 1 posée"]);
  });

  it("sans souffle pour une Arche découverte en plein déploiement ; coupé quand elle sort de la trame", () => {
    const { log, step } = setup();
    step(frame([{ id: 1, phase: 1 }]));
    step(frame([]));
    expect(log).toEqual(["start 1", "stop 1"]);
  });

  it("rien sous le brouillard", () => {
    const { log, step } = setup(false);
    step(frame([{ id: 1 }]));
    step(frame([{ id: 1, phase: 1 }]));
    expect(log).toEqual([]);
  });
});
