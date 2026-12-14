import { describe, expect, it } from "vitest";
import { publicPath } from "../src/public.ts";

describe("accès sans code", () => {
  it("ouvre le visualiseur et ce qu'il charge", () => {
    for (const p of ["/visualiseur", "/visualiseur/", "/visualiseur.html", "/wiki", "/wiki/", "/wiki.html", "/sim.wasm", "/assets/visualiseur-abc.js", "/assets/sprites/units/herder.webp"]) expect(publicPath(p)).toBe(true);
  });
  it("garde fermés le jeu, les API, les sauvegardes et les replays", () => {
    for (const p of ["/", "/index.html", "/api/status", "/api/saves", "/api/replays", "/replays/a.json", "/assets/", "/assets/../index.html", "/assets/../../data/key.txt", "/visualiseur/../api/status", "/wiki/../api/status", "/ws"]) expect(publicPath(p)).toBe(false);
  });
});
