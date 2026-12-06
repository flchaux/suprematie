// Liaison d'une origine vers une destination refusée ou en attente : le message dit pourquoi (événement EV.LINK_FAILED),
// et un clic sur le mauvais type de bâtiment est repris sans attendre la simulation.
import { describe, it, expect } from "vitest";
import { BClass, LINK_COST_RESERVED, LINK_FAIL, LINK_MECH, LINK_WAIT } from "@supreme/shared";
import { linkFailText, sourceMech, targetFits } from "../src/game/linkFail.ts";

const IRON = 7;
const names: Record<number, string> = { [IRON]: "Plaque de fer" };
const item = (i: number) => names[i];
const M = LINK_MECH;
const R = LINK_FAIL;

describe("trains et drones de fret", () => {
  it("dit ce qui manque et combien, près de la gare, et quels stocks paient", () => {
    expect(linkFailText(R.COST, M.TRAIN, IRON | (15 << 8), item, 30)).toBe("Train non ajouté : il manque 15 × plaque de fer à moins de 30 cases de cette gare (dépôts, soute du robot de commandement, réseau de ses relais)");
  });

  it("le robot de commandement garde l'objet pour ses demandes : le message le dit", () => {
    expect(linkFailText(R.COST, M.TRAIN, IRON | (20 << 8) | LINK_COST_RESERVED, item, 30)).toBe("Train non ajouté : il manque 20 × plaque de fer à moins de 30 cases de cette gare (dépôts, soute du robot de commandement, réseau de ses relais) ; votre robot de commandement en a, mais le garde pour ses demandes (rubrique « Demandes » de sa fiche)");
  });

  it("nomme le véhicule et sa gare (héliport pour un drone)", () => {
    expect(linkFailText(R.DST_BUILDING, M.TRAIN, 0, item)).toBe("Train non ajouté : la gare d'arrivée est encore en chantier");
    expect(linkFailText(R.SRC_BUILDING, M.DRONE, 0, item)).toBe("Drone de fret non ajouté : cet héliport est encore en chantier");
    expect(linkFailText(R.FOREIGN, M.ARMORED, 0, item)).toBe("Train blindé non ajouté : la gare d'arrivée n'est ni à vous ni à un allié");
    expect(linkFailText(R.NOT_TARGET, M.DRONE, 0, item)).toContain("cliquez un autre héliport");
  });

  it("donne le maximum de véhicules et le plafond d'unités", () => {
    expect(linkFailText(R.FULL, M.TRAIN, 4, item)).toContain("4 trains partent déjà de cette gare");
    expect(linkFailText(R.FULL, M.DRONE, 6, item)).toContain("6 drones partent déjà de cet héliport");
    expect(linkFailText(R.UNIT_CAP, M.ARMORED, 1000, item)).toContain("plafond de 1000 unités");
  });

  it("train acheté sans voie : il attend à quai, et le message dit quel rail manque", () => {
    expect(linkFailText(R.WAITS, M.TRAIN, LINK_WAIT.CUT, item)).toBe("Train ajouté, mais aucune voie terminée ne relie les deux gares : il attend à quai");
    expect(linkFailText(R.WAITS, M.TRAIN, LINK_WAIT.NO_RAIL_SRC, item)).toContain("aucun rail terminé ne touche cette gare");
    expect(linkFailText(R.WAITS, M.ARMORED, LINK_WAIT.NO_RAIL_DST, item)).toContain("Train blindé ajouté, mais aucun rail terminé ne touche la gare d'arrivée");
  });
});

describe("portes, terriers, anneaux, saut et téléportation", () => {
  it("accorde le message à la mécanique", () => {
    expect(linkFailText(R.FOREIGN, M.GATE, 0, item)).toBe("Porte de transit non reliée : la porte d'arrivée n'est pas à vous");
    expect(linkFailText(R.NOT_TARGET, M.GATE, 0, item)).toBe("Porte de transit : cliquez une autre de vos portes de transit");
    expect(linkFailText(R.SRC_BUILDING, M.BURROW, 0, item)).toBe("Terrier non relié : ce terrier pousse encore");
    expect(linkFailText(R.DST_BUILDING, M.JUMP, 0, item)).toBe("Saut hyperespace impossible : la balise est encore en chantier");
  });

  it("terrier relié mais fermé : dit pourquoi", () => {
    expect(linkFailText(R.WAITS, M.BURROW, LINK_WAIT.OTHER_NET, item)).toBe("Terrier relié, mais le terrier de sortie n'est pas sur le même réseau de racines : il reste fermé");
    expect(linkFailText(R.WAITS, M.BURROW, LINK_WAIT.GROWING, item)).toContain("pousse encore : il s'ouvrira ensuite");
    expect(linkFailText(R.WAITS, M.BURROW, LINK_WAIT.OFF_NET, item)).toContain("ce terrier n'est sur aucun réseau de racines");
  });

  it("anneaux : recharge, énergie, déjà en marche, distance", () => {
    expect(linkFailText(R.RECHARGE, M.RINGS, 241, item)).toBe("Transfert impossible : les anneaux se rechargent encore 13 s");
    expect(linkFailText(R.UNPOWERED, M.RINGS, 1, item)).toBe("Transfert impossible : cette plateforme n'est pas alimentée");
    expect(linkFailText(R.BUSY, M.RINGS, 2, item)).toBe("Transfert impossible : les anneaux de la plateforme d'arrivée sont déjà en marche");
    expect(linkFailText(R.TOO_FAR, M.RINGS, 169 | (60 << 16), item)).toBe("Transfert impossible : la plateforme d'arrivée est à 169 cases (60 au plus ; au-delà, il faut une porte de transit)");
  });

  it("saut et téléportation", () => {
    expect(linkFailText(R.UNPOWERED, M.JUMP, 2, item)).toBe("Saut hyperespace impossible : la balise n'est pas alimentée");
    expect(linkFailText(R.GONE, M.JUMP, 0, item)).toBe("Saut hyperespace impossible : la balise a été détruite");
    expect(linkFailText(R.RECHARGE, M.TELEPORT, 1180, item)).toBe("Téléportation impossible : le commandant se recharge encore 59 s");
  });
});

describe("clic sur l'arrivée d'une liaison", () => {
  const at = (ref: number, cls: number, key: string) => ({ ref, cls, key });
  const gate = at(1, BClass.Gate, "gate");
  const burrow = at(2, BClass.Gate, "burrow");
  const station = at(3, BClass.Station, "station");
  const rings = at(4, BClass.Transfer, "transfer");

  it("mécanique selon le bâtiment de départ", () => {
    expect(sourceMech(gate)).toBe(M.GATE);
    expect(sourceMech(burrow)).toBe(M.BURROW);
    expect(sourceMech(station)).toBe(M.TRAIN);
    expect(sourceMech(at(5, BClass.CargoPad, "cargo_pad"))).toBe(M.DRONE);
    expect(sourceMech(rings)).toBe(M.RINGS);
    expect(sourceMech(at(6, BClass.Depot, "depot"))).toBeNull();
  });

  it("le bon type de bâtiment, jamais lui-même (sauf une gare : retirer ses véhicules)", () => {
    expect(targetFits(gate, at(9, BClass.Gate, "gate"))).toBe(true);
    expect(targetFits(gate, at(9, BClass.Gate, "burrow"))).toBe(false);
    expect(targetFits(burrow, at(9, BClass.Gate, "gate"))).toBe(false);
    expect(targetFits(burrow, at(9, BClass.Gate, "burrow"))).toBe(true);
    expect(targetFits(gate, gate)).toBe(false);
    expect(targetFits(rings, rings)).toBe(false);
    expect(targetFits(rings, null)).toBe(false);
    expect(targetFits(station, station)).toBe(true);
    expect(targetFits(station, at(9, BClass.CargoPad, "cargo_pad"))).toBe(false);
  });
});
