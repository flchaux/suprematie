// Annonces vocales : une voix par race, et repli sur la voix des Industriels pour une ligne qu'une race n'a pas.
import { describe, it, expect } from "vitest";
import { voiceUrl, type Line } from "../src/audio/voice.ts";

const LINES: Line[] = ["commandant", "attaque", "recherche", "energie", "eau", "dessechement", "ver", "missile", "orbitale", "gisement", "gisementBas", "allie", "signal", "tripodes"];

describe("voix des annonces", () => {
  it("les Industriels ont toutes les lignes, chacune son fichier", () => {
    const urls = LINES.map((l) => voiceUrl(0, l));
    expect(urls.every((u) => typeof u === "string" && u.length > 0)).toBe(true);
    expect(new Set(urls).size).toBe(LINES.length);
  });
  it("la Souche et les Transhumants parlent avec leur propre voix", () => {
    for (const l of ["commandant", "attaque", "recherche", "missile", "orbitale", "allie", "signal", "tripodes"] as Line[]) {
      expect(voiceUrl(1, l)).toContain("souche/");
      expect(voiceUrl(2, l)).toContain("transhumants/");
    }
    for (const l of ["eau", "dessechement", "ver"] as Line[]) expect(voiceUrl(1, l)).toContain("souche/");
  });
  it("une ligne qu'une race n'a pas, ou une race inconnue, prend la voix des Industriels", () => {
    expect(voiceUrl(1, "gisement")).toBe(voiceUrl(0, "gisement"));
    expect(voiceUrl(2, "ver")).toBe(voiceUrl(0, "ver"));
    expect(voiceUrl(-1, "attaque")).toBe(voiceUrl(0, "attaque"));
    expect(voiceUrl(7, "attaque")).toBe(voiceUrl(0, "attaque"));
  });
});
