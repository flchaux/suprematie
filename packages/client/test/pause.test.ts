// Pause de la production : ce qui se met en pause dans la sélection et les textes du bouton (game/pause.ts), l'ordre
// envoyé et l'état affiché tout de suite (clientBuildings.ts), le bouton lui-même (ui/PauseButton.svelte).
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "svelte/compiler";
import type { ArkInfo, GameData, ModInfo } from "@supreme/shared";
import type { GameClient } from "../src/game/client.ts";

vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../src/render/terrain.ts", () => ({ groundHeight: () => 0 }));
// l'état de l'interface est un module Svelte (runes) : remplacé par un objet simple
type Sel = { ref: number; kind: number; owner: number; paused?: boolean; built?: boolean };
const ui = {
  me: 0,
  selForeign: -1,
  selUnits: [] as { kind: number; count: number; ids: number[] }[],
  selBuilding: null as Sel | null,
  selBuildings: [] as Sel[],
  buildingInfo: null as Record<string, unknown> | null,
  unitInfo: null as { mods?: ModInfo | null } | null,
  groupMods: null as { info: ModInfo; refs: number[] } | null,
  citeDock: null as { ref: number; info: Record<string, unknown> | null; prod: number } | null,
};
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: () => {}, hasTechUI: () => true }));

const { Sim, O, BClass, Factory, pausable } = await import("@supreme/shared");
const { pausableSelection, togglePauseSelected } = await import("../src/game/clientBuildings.ts");
const { ARK_WORDS, CITE_WORDS, pauseLabel, pauseTip, pauseWords } = await import("../src/game/pause.ts");
const { workshopUnitKinds } = await import("../src/game/catalog.ts");

let d: GameData;
const bkind = (key: string): number => d.buildings.findIndex((b) => b.key === key);
const ukind = (key: string): number => d.units.findIndex((u) => u.key === key);
let sent: number[][] = [];
const client = () => {
  const c = { data: d, cmd: (o: number[]) => sent.push(o), pausableSelection: () => pausableSelection(c) } as unknown as GameClient;
  return c;
};
/** Fiche d'une Arche : avec ou sans atelier embarqué. */
const arkMods = (shop: boolean, paused: boolean): ModInfo =>
  ({ mods: [0, 0, shop ? d.mods.findIndex((m) => m.key === "ark_workshop") : 0], ark: { queue: [], paused } as unknown as ArkInfo }) as unknown as ModInfo;

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});
beforeEach(() => {
  sent = [];
  Object.assign(ui, { me: 0, selForeign: -1, selUnits: [], selBuilding: null, selBuildings: [], buildingInfo: null, unitInfo: null, groupMods: null, citeDock: null });
});

describe("ce qui se met en pause", () => {
  it("tout bâtiment qui produit des unités", () => {
    const makers = d.buildings.filter((b) => (b.factory !== Factory.None && workshopUnitKinds(d, b.factory, b.race ?? 0).length > 0) || b.key === "nest" || b.key === "cocoon");
    const keys = makers.map((b) => b.key);
    // une usine de chaque race au moins, l'aire de pose cachée de la Cité, l'avant-poste, le nid greffé, le cocon
    expect(keys).toEqual(expect.arrayContaining(["land_factory", "air_factory", "naval_factory", "gantry", "seed_heart", "brood", "spawnery", "sylvan_root", "t_workshop", "cite_dock", "l_avant_poste", "nest", "cocoon"]));
    expect(makers.filter((b) => !pausable(b)).map((b) => b.key)).toEqual([]);
  });

  it("les machines aussi, pas les autres bâtiments", () => {
    for (const cls of [BClass.Extractor, BClass.Crafter]) expect(pausable({ cls, key: "x" })).toBe(true);
    for (const key of ["matrix", "ganglion", "turret_light", "depot", "lab", "belt"].filter((k) => bkind(k) >= 0)) expect(pausable(d.buildings[bkind(key)]), key).toBe(false);
  });
});

describe("bouton et raccourci de pause", () => {
  it("bâtiments sélectionnés : les nôtres, terminés, de production ; un clic arrête tout, le suivant relance tout", () => {
    const factory = bkind("land_factory");
    ui.selBuildings = [
      { ref: 1, kind: factory, owner: 0, built: true, paused: true },
      { ref: 2, kind: factory, owner: 0, built: true },
      { ref: 3, kind: factory, owner: 0, built: false },
      { ref: 4, kind: factory, owner: 1, built: true },
      { ref: 5, kind: bkind("depot"), owner: 0, built: true },
      { ref: 6, kind: bkind("nest"), owner: 0, built: true },
    ];
    togglePauseSelected(client());
    expect(sent).toEqual([[O.SET_PAUSE, 1, 3, 1, 2, 6]]);
    expect(ui.selBuildings.filter((b) => b.paused).map((b) => b.ref)).toEqual([1, 2, 6]);
    togglePauseSelected(client());
    expect(sent[1]).toEqual([O.SET_PAUSE, 0, 3, 1, 2, 6]);
    expect(ui.selBuildings.some((b) => b.paused)).toBe(false);
  });

  it("bâtiment seul : sa fiche suit tout de suite", () => {
    const b = { ref: 9, kind: bkind("cocoon"), owner: 0, built: true };
    ui.selBuilding = b;
    ui.selBuildings = [b];
    ui.buildingInfo = { enabled: true };
    togglePauseSelected(client());
    expect(sent).toEqual([[O.SET_PAUSE, 1, 1, 9]]);
    expect(ui.buildingInfo).toEqual({ enabled: false });
  });

  it("Cité sélectionnée : ses hangars, par l'aire de pose cachée", () => {
    ui.selUnits = [{ kind: ukind("cite"), count: 1, ids: [50] }];
    ui.citeDock = { ref: 0x40000007, info: { enabled: true, queue: [] }, prod: -1 };
    togglePauseSelected(client());
    expect(sent).toEqual([[O.SET_PAUSE, 1, 1, 0x40000007]]);
    expect(ui.citeDock.info?.enabled).toBe(false);
    togglePauseSelected(client());
    expect(sent[1]).toEqual([O.SET_PAUSE, 0, 1, 0x40000007]);
    // la Cité d'un autre joueur, ou en vol (pas d'aire de pose) : rien
    sent = [];
    ui.selForeign = 1;
    togglePauseSelected(client());
    ui.selForeign = -1;
    ui.citeDock = null;
    togglePauseSelected(client());
    expect(sent).toEqual([]);
  });

  it("Arche avec atelier embarqué : une ou plusieurs ; sans atelier, rien", () => {
    ui.selUnits = [{ kind: ukind("ark"), count: 1, ids: [70] }];
    ui.unitInfo = { mods: arkMods(false, false) };
    togglePauseSelected(client());
    expect(sent).toEqual([]);
    ui.unitInfo = { mods: arkMods(true, false) };
    togglePauseSelected(client());
    expect(sent).toEqual([[O.SET_PAUSE, 1, 1, 70]]);
    expect(ui.unitInfo.mods?.ark?.paused).toBe(true);
    ui.selUnits = [{ kind: ukind("ark"), count: 2, ids: [70, 71] }];
    ui.unitInfo = null;
    ui.groupMods = { info: arkMods(true, true), refs: [70, 71] };
    togglePauseSelected(client());
    expect(sent[1]).toEqual([O.SET_PAUSE, 0, 2, 70, 71]);
  });

  it("spectateur : rien n'est envoyé", () => {
    ui.me = -1;
    ui.selBuildings = [{ ref: 1, kind: bkind("land_factory"), owner: -1, built: true }];
    togglePauseSelected(client());
    expect(sent).toEqual([]);
  });
});

describe("textes et icône", () => {
  it("la bulle dit ce qui s'arrête, ce qui est gardé et le raccourci", () => {
    const { what, kept } = pauseWords(d.buildings[bkind("land_factory")]);
    expect(pauseLabel(false, what)).toBe("Mettre la production d'unités en pause");
    expect(pauseTip(false, what, kept, "Maj+P")).toBe("Mettre la production d'unités en pause : la file et l'unité en cours sont gardées (Maj+P)");
    expect(pauseTip(true, what, kept, "Maj+P")).toBe("Relancer la production d'unités : elle reprend où elle en était (Maj+P)");
    expect(pauseTip(false, what, kept, "")).not.toContain("(");
    expect(pauseLabel(false, pauseWords(d.buildings[bkind("nest")]).what)).toBe("Mettre la ponte en pause");
    expect(pauseWords(d.buildings[bkind("cocoon")]).status).toMatch(/^En pause : il ne mûrit plus/);
    expect(pauseWords(d.buildings[bkind("assembler1")]).what).toBe("la production");
    expect(CITE_WORDS.kept).toContain("le reste de la Cité continue");
    expect(ARK_WORDS.kept).toContain("le reste de l'Arche continue");
  });

  it("le bouton ne montre qu'une icône : son texte est dans sa bulle et dans son nom", () => {
    const ast = parse(readFileSync(new URL("../src/ui/PauseButton.svelte", import.meta.url), "utf8"), { modern: true });
    const button = ast.fragment.nodes.find((n) => n.type === "RegularElement" && n.name === "button");
    if (button?.type !== "RegularElement") throw new Error("bouton introuvable");
    const shown = button.fragment.nodes.filter((n) => n.type !== "Text" || n.data.trim());
    expect(shown.map((n) => (n.type === "Component" ? n.name : n.type))).toEqual(["Icon"]);
    expect(button.attributes.map((a) => ("name" in a ? a.name : ""))).toEqual(expect.arrayContaining(["aria-label", "title"]));
  });

  it("chaque fiche qui montre une production a ce bouton", () => {
    for (const f of ["Selection", "CiteFactory", "Upgrades", "DroneCard"]) expect(readFileSync(new URL(`../src/ui/${f}.svelte`, import.meta.url), "utf8"), f).toContain("<PauseButton ");
  });
});
