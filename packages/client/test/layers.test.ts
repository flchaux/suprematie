import { describe, expect, it } from "vitest";
import { defaultBindings, detectLayout, Keymap } from "../src/game/keymap.ts";
import {
  DEF_AIR, DEF_BARE, DEF_BOTH, DEF_ENEMY, DEF_GROUND, INTEL_DETECT, INTEL_JAM, INTEL_RADAR, INTEL_SEEN, INTEL_UNEXPLORED, LAYERS,
  ORE_EMPTY, ORE_ENDLESS, ORE_FULL, ORE_LOW, ORE_UNKNOWN, ORE_USED, TER_CLIFF, TER_DEPOSIT, TER_SAFE_SAND, TER_SAND, TER_VOLCANO, TER_WATER,
  defenseLayer, fillDisc, intelClass, intelLayer, isCliff, isEdge, layerAvailable, layerMinimap, layerTipAt, oreLayer, oreState, pickLayer,
  terrainLayer, weaponReach, type OreInput,
} from "../src/game/layers.ts";

describe("sélecteur de calques", () => {
  it("un seul calque du sol à la fois ; un deuxième appui le masque", () => {
    let s = pickLayer({ layer: "", bottleneck: false }, "ores");
    expect(s).toEqual({ layer: "ores", bottleneck: false });
    s = pickLayer(s, "defense");
    expect(s).toEqual({ layer: "defense", bottleneck: false });
    expect(pickLayer(s, "defense")).toEqual({ layer: "", bottleneck: false });
  });

  it("les goulots se combinent avec l'électricité seulement", () => {
    let s = pickLayer({ layer: "power", bottleneck: false }, "bottleneck");
    expect(s).toEqual({ layer: "power", bottleneck: true });
    // un autre calque retire les goulots
    expect(pickLayer(s, "terrain")).toEqual({ layer: "terrain", bottleneck: false });
    // les goulots retirent un autre calque que l'électricité
    s = pickLayer({ layer: "intel", bottleneck: false }, "bottleneck");
    expect(s).toEqual({ layer: "", bottleneck: true });
    expect(pickLayer(s, "power")).toEqual({ layer: "power", bottleneck: true });
    expect(pickLayer(s, "bottleneck")).toEqual({ layer: "", bottleneck: false });
  });

  it("propose à chacun les calques qui le concernent", () => {
    const ids = (player: boolean, race: number) => LAYERS.filter((l) => layerAvailable(l.id, player, race)).map((l) => l.id);
    expect(ids(true, 0)).toEqual(["bottleneck", "power", "logistics", "ores", "defense", "intel", "terrain"]);
    // relais et robots : Industriels seulement
    expect(ids(true, 2)).not.toContain("logistics");
    expect(ids(false, 0)).toEqual(["bottleneck", "ores", "terrain"]);
  });

  it("chaque calque a un raccourci par défaut, sans conflit, en QWERTY et en AZERTY", () => {
    for (const layout of [detectLayout(null, "en-US"), detectLayout(null, "fr-FR")]) {
      const km = new Keymap(layout);
      for (const l of LAYERS) {
        expect(defaultBindings(layout)[l.action]?.length, l.action).toBeGreaterThan(0);
        expect(km.conflictsOf(l.action).filter((c) => c.kind === "conflit"), l.action).toEqual([]);
      }
    }
  });
});

describe("calque des gisements", () => {
  const items: Record<number, { key: string; name: string }> = { 1: { key: "iron_ore", name: "Minerai de fer" }, 2: { key: "hydrocarbon", name: "Hydrocarbure" } };
  const base = (over: Partial<OreInput> = {}): OreInput => ({
    w: 64, h: 64,
    spots: [
      { kind: 1, x: 4, y: 4, purity: 100 },
      { kind: 1, x: 20, y: 4, purity: 200 },
      { kind: 1, x: 36, y: 4, purity: 50 },
      { kind: 1, x: 52, y: 4, purity: 100 },
      { kind: 2, x: 4, y: 30, purity: 100 },
      { kind: 250, x: 20, y: 30, purity: 100 },
      { kind: 1, x: 36, y: 30, purity: 100 },
    ],
    item: (k) => items[k],
    // restant, contenu : plein, entamé, presque vide, épuisé, (puits), (geyser), sans fond
    ores: [700, 800, 400, 800, 100, 800, 0, 800, -1, -1, -1, -1, -1, -1],
    wells: [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 0, 250, 1000, 1000, 1000, 1000],
    explored: () => true,
    user: (i) => (i === 2 || i === 3 ? 1 : 0),
    ...over,
  });

  it("classe chaque gisement selon ce qui reste", () => {
    const inp = base();
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => oreState(inp, i).cls)).toEqual([ORE_FULL, ORE_USED, ORE_LOW, ORE_EMPTY, ORE_LOW, ORE_ENDLESS, ORE_ENDLESS]);
    expect(oreState(inp, 1).text).toBe("Reste 400 sur 800 · 50 %");
    expect(oreState(inp, 4).text).toContain("plancher");
  });

  it("puits d'hydrocarbure selon sa réserve", () => {
    const inp = base({ wells: [0, 0, 0, 0, 0, 0, 0, 0, 800, 880, 0, 0, 0, 0] });
    expect(oreState(inp, 4)).toEqual({ cls: ORE_FULL, text: "Réserve 80 % · débit 88 %" });
  });

  it("un gisement jamais exploré ne dit rien de son minerai", () => {
    const inp = base({ explored: (x) => x > 10 });
    expect(oreState(inp, 0)).toEqual({ cls: ORE_UNKNOWN, text: "Pas encore exploré" });
    expect(oreState(inp, 1).cls).toBe(ORE_USED);
  });

  it("peint une tache autour de chaque gisement, légende et infobulle", () => {
    const p = oreLayer(base());
    // centre du premier gisement (5, 5) : plein ; loin de tout : rien
    expect(p.cells[5 * 64 + 5]).toBe(ORE_FULL);
    expect(p.cells[5 * 64 + 21]).toBe(ORE_USED);
    expect(p.cells[15 * 64 + 12]).toBe(0);
    const row = (label: string) => p.legend.find((r) => r.label.startsWith(label))!;
    expect(row("Plein").value).toBe("1");
    expect(row("Bientôt vide").value).toBe("2 (1 à vous)");
    expect(row("Épuisé").value).toBe("1 (1 à vous)");
    expect(p.note).toContain("Vous exploitez 2 gisements, dont 2 bientôt vides ou épuisés");
    const tip = layerTipAt(p, 21.5, 5.2)!;
    expect(tip.title).toBe("Minerai de fer · pur");
    expect(tip.text).toBe("Reste 400 sur 800 · 50 % · libre");
    // entre deux gisements : pas d'infobulle
    expect(layerTipAt(p, 12, 15)).toBeNull();
  });
});

describe("calque de défense", () => {
  it("portées au sol et en l'air d'après les cibles des armes", () => {
    expect(weaponReach([{ range: 20, mask: 1 }, { range: 30, mask: 8 }])).toEqual({ ground: 20, air: 30 });
    expect(weaponReach([{ range: 24, mask: 1 | 2 | 8 }])).toEqual({ ground: 24, air: 24 });
    expect(weaponReach([{ range: 12, mask: 4 }])).toEqual({ ground: 0, air: 0 });
  });

  it("couverture, bâtiments à découvert et défenses ennemies", () => {
    const p = defenseLayer({
      w: 100, h: 60,
      own: [{ x: 20, z: 20, ground: 10, air: 0 }, { x: 26, z: 20, ground: 0, air: 10 }],
      enemy: [{ x: 80, z: 30, ground: 8, air: 0 }],
      buildings: [{ x: 12, y: 18, w: 3, h: 3 }, { x: 50, y: 50, w: 2, h: 2 }],
    });
    const at = (x: number, y: number) => p.cells[y * 100 + x];
    expect(at(13, 20)).toBe(DEF_GROUND);
    expect(at(23, 20)).toBe(DEF_BOTH);
    expect(at(34, 20)).toBe(DEF_AIR);
    expect(at(80, 30)).toBe(DEF_ENEMY);
    expect(at(50, 50)).toBe(DEF_BARE);
    // le bâtiment couvert garde la teinte de la couverture
    expect(at(13, 19)).toBe(DEF_GROUND);
    expect(p.legend.find((r) => r.label.startsWith("Bâtiment"))!.value).toBe("1");
    expect(p.legend.find((r) => r.label.startsWith("Portée des défenses ennemies"))!.value).toBe("1 défense");
  });

  it("disque : cases dont le centre est dans le cercle", () => {
    const got: number[] = [];
    fillDisc(10, 10, 5, 5, 1, (i) => got.push(i));
    expect(got.sort((a, b) => a - b)).toEqual([44, 45, 54, 55]);
  });
});

describe("calque du renseignement", () => {
  it("classe les cases de la grille de vision", () => {
    expect(intelClass(1 | 8)).toBe(INTEL_SEEN);
    expect(intelClass(2 | 8)).toBe(INTEL_RADAR);
    expect(intelClass(1 | 4 | 8)).toBe(INTEL_DETECT);
    expect(intelClass(1 | 32 | 8)).toBe(INTEL_JAM);
    expect(intelClass(0)).toBe(INTEL_UNEXPLORED);
    expect(intelClass(8)).toBe(0);
  });

  it("étend chaque case de vision à 4 × 4 cases, parts de la carte", () => {
    // grille 2 × 2 : vue, radar, explorée, jamais explorée
    const p = intelLayer(8, 8, new Uint8Array([1 | 8, 2 | 8, 8, 0]), 2);
    expect(p.cells[0]).toBe(INTEL_SEEN);
    expect(p.cells[3 * 8 + 3]).toBe(INTEL_SEEN);
    expect(p.cells[4]).toBe(INTEL_RADAR);
    expect(p.cells[5 * 8 + 1]).toBe(0);
    expect(p.cells[7 * 8 + 7]).toBe(INTEL_UNEXPLORED);
    expect(p.note).toBe("Carte vue 25 %, au radar 50 %, explorée 75 %.");
    expect(p.legend.find((r) => r.label.startsWith("Radar"))!.value).toBe("25 %");
  });
});

describe("calque du terrain", () => {
  const w = 40, h = 40;
  const heights = new Uint8Array(w * h).fill(50);
  // lac (sous le niveau 30) et marche de falaise
  for (let y = 5; y < 10; y++) for (let x = 5; x < 10; x++) heights[y * w + x] = 20;
  for (let y = 20; y < 40; y++) heights[y * w + 30] = 70;
  const biome = new Uint8Array(w * h);
  for (let y = 25; y < 35; y++) for (let x = 2; x < 20; x++) biome[y * w + x] = 2;
  biome[15 * w + 15] = 6;

  it("falaises comme la simulation : bord de la carte, écart de plus de 7 avec une voisine", () => {
    expect(isCliff(heights, w, h, 0, 12)).toBe(true);
    expect(isCliff(heights, w, h, 29, 25)).toBe(true);
    expect(isCliff(heights, w, h, 31, 25)).toBe(true);
    expect(isCliff(heights, w, h, 20, 12)).toBe(false);
  });

  it("eau, falaises, gisements, sable du ver, sable près d'un départ, terres volcaniques (Souche)", () => {
    const at = (p: ReturnType<typeof terrainLayer>, x: number, y: number) => p.cells[y * w + x];
    const inp = { w, h, heights, waterLevel: 30, biome, spots: [{ x: 22, y: 12 }], starts: [[2, 30]] as [number, number][], souche: false };
    const p = terrainLayer(inp);
    expect(at(p, 7, 7)).toBe(TER_WATER);
    expect(at(p, 30, 30)).toBe(TER_CLIFF);
    expect(at(p, 23, 13)).toBe(TER_DEPOSIT);
    expect(at(p, 18, 26)).toBe(TER_SAFE_SAND);
    // à plus de 48 cases du départ : le ver y chasse
    const far = terrainLayer({ ...inp, starts: [[120, 120]] });
    expect(at(far, 10, 30)).toBe(TER_SAND);
    // terres volcaniques : seulement pour la Souche
    expect(at(p, 15, 15)).toBe(0);
    expect(at(terrainLayer({ ...inp, souche: true }), 15, 15)).toBe(TER_VOLCANO);
    expect(p.legend.some((r) => r.label.startsWith("Terres volcaniques"))).toBe(false);
  });
});

describe("affichage des calques", () => {
  it("bord d'une classe : voisine d'une autre classe ou bord de la carte", () => {
    const cells = new Uint8Array(25);
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) cells[y * 5 + x] = 1;
    expect(isEdge(cells, 5, 5, 6)).toBe(true);
    expect(isEdge(cells, 5, 5, 12)).toBe(false);
  });

  it("minicarte : couleur de la classe, hachures un pixel sur deux, rien pour une classe de bord seulement", () => {
    const p = { w: 4, h: 4, cells: new Uint8Array([1, 1, 2, 2, 1, 1, 2, 2, 3, 3, 0, 0, 3, 3, 0, 0]), classes: [{ color: 0, label: "" }, { color: 0xff0000, label: "a" }, { color: 0x00ff00, label: "b", hatch: true }, { color: 0x0000ff, label: "c", edgeOnly: true }], legend: [], note: "" };
    const px = layerMinimap(p, 4);
    const rgba = (x: number, y: number) => Array.from(px.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4));
    expect(rgba(0, 0)).toEqual([255, 0, 0, 120]);
    expect(rgba(2, 0)).toEqual([0, 255, 0, 150]);
    expect(rgba(3, 0)[3]).toBe(0);
    expect(rgba(0, 2)[3]).toBe(0);
    expect(rgba(3, 3)[3]).toBe(0);
  });

  it("infobulle d'une case : nom de sa classe et explication", () => {
    const p = terrainLayer({ w: 10, h: 10, heights: new Uint8Array(100).fill(50), waterLevel: 0, spots: [], starts: [], souche: false });
    expect(layerTipAt(p, 0.5, 0.5)).toEqual({ title: "Falaise", text: "ni bâtiment, ni unité au sol", color: 0xff4a3d });
    expect(layerTipAt(p, 5, 5)).toBeNull();
  });
});
