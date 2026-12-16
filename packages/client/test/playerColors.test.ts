// Couleurs des joueurs en jeu : celles transmises au lancement (choisies au salon) s'appliquent à la couleur d'un
// propriétaire (modèles, minicarte, interface) et aux statistiques ; la faune garde la sienne ; une partie sans
// couleurs (replay d'avant le choix, démonstration) reprend celles de chaque numéro de place.
import { describe, it, expect, afterEach, vi } from "vitest";
import { NATURE_COLOR, NATURE_TEAM, PLAYER_COLORS } from "@supreme/shared";
import { setPlayerColors, playerColorOf, ownerColor, ownerHex } from "../src/game/colors.ts";
import { playerColor } from "../src/ui/stats.ts";

vi.mock("../src/game/state.svelte.ts", () => ({ ui: {} }));

afterEach(() => setPlayerColors(undefined));

describe("couleurs des joueurs en jeu", () => {
  it("par défaut : la couleur de chaque numéro de joueur, comme avant le choix", () => {
    setPlayerColors(undefined);
    for (let p = 0; p < 8; p++) expect(playerColorOf(p)).toBe(PLAYER_COLORS[p]);
    expect(playerColor(1)).toBe("#ef4444");
  });

  it("couleurs choisies : propriétaires, minicarte et statistiques les suivent ; la faune garde la sienne", () => {
    setPlayerColors([5, 0, 1]);
    const players = [{ team: 0 }, { team: 1 }, { team: 1 }, { team: NATURE_TEAM }];
    expect(ownerColor(0, players)).toBe(PLAYER_COLORS[5]);
    expect(ownerColor(1, players)).toBe(PLAYER_COLORS[0]);
    expect(ownerHex(2, players)).toBe("#" + PLAYER_COLORS[1].toString(16).padStart(6, "0"));
    expect(ownerColor(3, players)).toBe(NATURE_COLOR);
    expect(playerColor(0)).toBe("#f97316");
    // les places sans joueur n'empruntent pas une couleur prise
    const rest = [3, 4, 5, 6, 7].map(playerColorOf);
    expect(new Set([...rest, PLAYER_COLORS[5], PLAYER_COLORS[0], PLAYER_COLORS[1]]).size).toBe(8);
  });
});
