// Ajout d'un train (drone de fret, train blindé) qui échoue : le message dit pourquoi (événement EV.LINK_FAILED).
import { describe, it, expect } from "vitest";
import { LINK_FAIL } from "@supreme/shared";
import { linkFailText, V_ARMORED, V_DRONE, V_TRAIN } from "../src/game/linkFail.ts";

const IRON = 7;
const names: Record<number, string> = { [IRON]: "Plaque de fer" };
const item = (i: number) => names[i];

describe("ajout d'un véhicule de fret refusé", () => {
  it("dit ce qui manque et combien, près de la gare", () => {
    expect(linkFailText(LINK_FAIL.COST, V_TRAIN, IRON | (15 << 8), item, 30)).toBe("Train non ajouté : il manque 15 × plaque de fer dans vos dépôts à moins de 30 cases de cette gare (ou dans le réseau de ses relais)");
  });

  it("nomme le véhicule et sa gare (héliport pour un drone)", () => {
    expect(linkFailText(LINK_FAIL.DST_BUILDING, V_TRAIN, 0, item)).toBe("Train non ajouté : la gare d'arrivée est encore en chantier");
    expect(linkFailText(LINK_FAIL.SRC_BUILDING, V_DRONE, 0, item)).toBe("Drone de fret non ajouté : cet héliport est encore en chantier");
    expect(linkFailText(LINK_FAIL.FOREIGN, V_ARMORED, 0, item)).toBe("Train blindé non ajouté : la gare d'arrivée n'est ni à vous ni à un allié");
    expect(linkFailText(LINK_FAIL.NOT_STATION, V_DRONE, 0, item)).toContain("cliquez un autre héliport");
  });

  it("donne le maximum de véhicules et le plafond d'unités", () => {
    expect(linkFailText(LINK_FAIL.FULL, V_TRAIN, 4, item)).toContain("4 trains partent déjà de cette gare");
    expect(linkFailText(LINK_FAIL.FULL, V_DRONE, 6, item)).toContain("6 drones partent déjà de cet héliport");
    expect(linkFailText(LINK_FAIL.UNIT_CAP, V_ARMORED, 1000, item)).toContain("plafond de 1000 unités");
  });

  it("train acheté sans voie : il attend à quai, et le message dit quel rail manque", () => {
    expect(linkFailText(LINK_FAIL.NO_TRACK, V_TRAIN, 0, item)).toBe("Train ajouté, mais aucune voie terminée ne relie les deux gares : il attend à quai");
    expect(linkFailText(LINK_FAIL.NO_TRACK, V_TRAIN, 1, item)).toContain("aucun rail terminé ne touche cette gare");
    expect(linkFailText(LINK_FAIL.NO_TRACK, V_ARMORED, 2, item)).toContain("Train blindé ajouté, mais aucun rail terminé ne touche la gare d'arrivée");
  });
});
