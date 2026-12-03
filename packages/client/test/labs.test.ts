// Écran des recherches sans bâtiment de recherche (game/labs.ts) : types de bâtiments de chaque race, compte fait
// dans les données pour les bots (comme la requête `labs` du Worker), encadré qui nomme le bâtiment à construire.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, BClass, RACE_INDUS, RACE_SOUCHE, RACE_TRANSH, simParams, type LobbyState } from "@supreme/shared";
import type { GameData } from "@supreme/shared";
import { countLabs, labKinds, labNotice, labQuery } from "../src/game/labs.ts";

const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
let d: GameData;
const keys = (kinds: number[], list: { key: string }[]): string[] => kinds.map((i) => list[i].key);

function lobby(races: number[]): LobbyState {
  return {
    players: races.map((race, i) => ({ slot: i, name: `J${i}`, bot: false, team: i, race, connected: true, host: i === 0 })),
    mapSize: 512, water: false, seed: 9, fauna: "none", fog: true, running: false, tick: 0, save: null,
  };
}

beforeAll(async () => {
  const sim = await Sim.load(wasm);
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("bâtiments de recherche de chaque race", () => {
  it("Laboratoire, Matrice, Laboratoire nomade déployé par le chenillard laboratoire", () => {
    expect(keys(labKinds(d, RACE_INDUS).labs, d.buildings)).toEqual(["lab"]);
    expect(labKinds(d, RACE_INDUS).carriers).toEqual([]);
    expect(keys(labKinds(d, RACE_SOUCHE).labs, d.buildings)).toEqual(["matrix"]);
    expect(keys(labKinds(d, RACE_TRANSH).labs, d.buildings)).toEqual(["t_lab"]);
    expect(keys(labKinds(d, RACE_TRANSH).carriers, d.units)).toEqual(["ch_lab"]);
    // chaque race en a un, de la classe des laboratoires
    for (const race of [RACE_INDUS, RACE_SOUCHE, RACE_TRANSH]) expect(labKinds(d, race).labs.every((i) => d.buildings[i].cls === BClass.Lab)).toBe(true);
  });
});

describe("compte de nos bâtiments de recherche", () => {
  it("au départ, aucune race n'en a ; seul le joueur demandé compte", async () => {
    const s = await Sim.load(wasm);
    s.init(simParams(lobby([RACE_INDUS, RACE_SOUCHE, RACE_TRANSH])));
    s.step([]);
    const dump = s.botDump();
    for (const [me, race] of [[0, RACE_INDUS], [1, RACE_SOUCHE], [2, RACE_TRANSH]]) {
      const n = countLabs(dump, labQuery(me, labKinds(d, race)));
      expect([n.built, n.sites]).toEqual([0, 0]);
      expect(labNotice(d, race, n)).not.toBeNull();
    }
  });

  it("un laboratoire terminé est compté, et l'encadré disparaît", async () => {
    const s = await Sim.load(wasm);
    // démo du journal : le joueur 0 a un laboratoire et une recherche presque finie
    s.init(simParams(lobby([RACE_INDUS, RACE_INDUS])));
    s.journalDemo();
    s.step([]);
    const n = countLabs(s.botDump(), labQuery(0, labKinds(d, RACE_INDUS)));
    expect(n.built).toBeGreaterThan(0);
    expect(labNotice(d, RACE_INDUS, n)).toBeNull();
    // un autre joueur n'a pas ces laboratoires
    expect(countLabs(s.botDump(), labQuery(5, labKinds(d, RACE_INDUS))).built).toBe(0);
  });
});

describe("encadré sans bâtiment de recherche", () => {
  const none = { built: 0, sites: 0, packed: 0 };
  it("nomme le bâtiment de la race et où le trouver", () => {
    const indus = labNotice(d, RACE_INDUS, none)!;
    expect(indus.title).toBe("Aucun laboratoire : la recherche n'avance pas");
    expect(indus.text).toContain("Construisez un Laboratoire (menu de construction, onglet Production)");
    const souche = labNotice(d, RACE_SOUCHE, none)!;
    expect(souche.title).toBe("Aucune matrice : la recherche n'avance pas");
    expect(souche.text).toContain("Faites pousser une Matrice sur votre terreau (menu de construction, onglet Organes)");
    const transh = labNotice(d, RACE_TRANSH, none)!;
    expect(transh.title).toBe("Aucun laboratoire nomade déployé : la recherche n'avance pas");
    expect(transh.text).toBe("Fabriquez un chenillard laboratoire à l'atelier, puis déployez-le : il devient un laboratoire nomade.");
  });

  it("un chenillard laboratoire replié : le déployer ; un chantier : attendre qu'il finisse", () => {
    expect(labNotice(d, RACE_TRANSH, { ...none, packed: 1 })!.text).toBe("Déployez votre chenillard laboratoire : il devient un laboratoire nomade.");
    expect(labNotice(d, RACE_INDUS, { ...none, sites: 1 })!.title).toContain("en construction");
    expect(labNotice(d, RACE_SOUCHE, { ...none, sites: 1 })!.title).toContain("pousse");
    for (const race of [RACE_INDUS, RACE_SOUCHE, RACE_TRANSH]) expect(labNotice(d, race, { ...none, built: 2 })).toBeNull();
  });
});
