// Favoris de la barre des ressources (game/zoneBarFav.ts, ui/ZoneBar.svelte) : choix par défaut par race, ajout et
// retrait au clic, gardés dans le navigateur par race, retour au choix par défaut.
import { describe, it, expect } from "vitest";
import { RACE_INDUS, RACE_TRANSH, RELEVES, METAL_ORE, SEVE, MASSE } from "@supreme/shared";
import { defaultFavs, readFavs, hasCustomFavs, toggleFav, resetFavs, barColumns, barItems, favKey } from "../src/game/zoneBarFav.ts";

const IRON_PLATE = 6, COPPER_PLATE = 7, STEEL = 8, WAFER = 9, GEAR = 10, CABLE = 11, CIRCUIT = 12, ENGINE = 13, AMMO = 14, PROCESSOR = 15, COMPOSITE = 17;

function memStore() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const none = () => false;

describe("choix par défaut de la barre réduite", () => {
  it("Industriels : plaques, acier, engrenages, circuits, puis moteurs, munitions, processeurs, composite", () => {
    expect(defaultFavs(RACE_INDUS)).toEqual([IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT, ENGINE, AMMO, PROCESSOR, COMPOSITE]);
    expect(defaultFavs(RACE_INDUS)).not.toContain(CABLE);
  });

  it("Transhumants : relevés et minerai métallique en tête, puis plaques, acier, engrenages, circuits, munitions, moteurs", () => {
    expect(defaultFavs(RACE_TRANSH)).toEqual([RELEVES, METAL_ORE, IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT, ENGINE, AMMO]);
  });

  it("une ressource qui n'existe pas encore reste cachée ; celles du début se montrent à zéro", () => {
    const st = memStore();
    // début de partie : rien dans la zone
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), none, false, false)).toEqual([IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT]);
    expect(barColumns(RACE_TRANSH, readFavs(RACE_TRANSH, st), none, false, false)).toEqual([RELEVES, IRON_PLATE, COPPER_PLATE, STEEL, GEAR, CIRCUIT]);
    // processeurs en stock dans la zone, Fonte mixte faite
    const proc = (id: number) => id === PROCESSOR;
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), proc, false, false)).toContain(PROCESSOR);
    expect(barColumns(RACE_TRANSH, readFavs(RACE_TRANSH, st), none, true, false).slice(0, 2)).toEqual([RELEVES, METAL_ORE]);
    // les câbles, même en stock, ne sont pas dans la barre réduite par défaut, mais dans la barre dépliée
    const cable = (id: number) => id === CABLE;
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), cable, false, false)).not.toContain(CABLE);
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), cable, false, true)).toContain(CABLE);
  });

  it("ni les réserves de la Souche ni le compte des Anciens ; relevés et minerai métallique aux seuls Transhumants", () => {
    for (const r of [RACE_INDUS, RACE_TRANSH]) {
      expect(barItems(r)).not.toContain(SEVE);
      expect(barItems(r)).not.toContain(MASSE);
    }
    expect(barItems(RACE_INDUS)).not.toContain(RELEVES);
    expect(barItems(RACE_INDUS)).not.toContain(METAL_ORE);
    expect(barItems(RACE_TRANSH)).toContain(METAL_ORE);
  });
});

describe("favoris", () => {
  it("un clic ajoute une ressource à la barre réduite, un second l'en retire", () => {
    const st = memStore();
    const all = () => true;
    expect(hasCustomFavs(RACE_INDUS, st)).toBe(false);
    toggleFav(RACE_INDUS, CABLE, st);
    expect(hasCustomFavs(RACE_INDUS, st)).toBe(true);
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), all, false, false)).toContain(CABLE);
    toggleFav(RACE_INDUS, STEEL, st);
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), all, false, false)).not.toContain(STEEL);
    toggleFav(RACE_INDUS, CABLE, st);
    expect(readFavs(RACE_INDUS, st)).not.toContain(CABLE);
    // l'ordre reste celui de la table, quel que soit l'ordre des clics
    toggleFav(RACE_INDUS, WAFER, st);
    const f = readFavs(RACE_INDUS, st);
    expect(f).toEqual([...f].sort((a, b) => a - b));
  });

  it("gardés par race dans le stockage du navigateur, relus après un rechargement", () => {
    const st = memStore();
    toggleFav(RACE_TRANSH, RELEVES, st);
    toggleFav(RACE_INDUS, AMMO, st);
    // rechargement : nouvelle lecture du même stockage
    expect(readFavs(RACE_TRANSH, st)).not.toContain(RELEVES);
    expect(readFavs(RACE_TRANSH, st)).toContain(AMMO);
    expect(readFavs(RACE_INDUS, st)).not.toContain(AMMO);
    expect(st.m.get(favKey(RACE_TRANSH))).toBeDefined();
    expect(st.m.get(favKey(RACE_INDUS))).toBeDefined();
    expect(favKey(RACE_TRANSH)).not.toEqual(favKey(RACE_INDUS));
    // retirer tous les favoris est un choix : la barre réduite reste vide, pas le choix par défaut
    for (const id of readFavs(RACE_INDUS, st)) toggleFav(RACE_INDUS, id, st);
    expect(readFavs(RACE_INDUS, st)).toEqual([]);
    expect(barColumns(RACE_INDUS, readFavs(RACE_INDUS, st), () => true, false, false)).toEqual([]);
  });

  it("retour au choix par défaut ; une valeur illisible vaut le choix par défaut", () => {
    const st = memStore();
    toggleFav(RACE_TRANSH, GEAR, st);
    expect(readFavs(RACE_TRANSH, st)).not.toEqual(defaultFavs(RACE_TRANSH));
    expect(resetFavs(RACE_TRANSH, st)).toEqual(defaultFavs(RACE_TRANSH));
    expect(readFavs(RACE_TRANSH, st)).toEqual(defaultFavs(RACE_TRANSH));
    expect(hasCustomFavs(RACE_TRANSH, st)).toBe(false);
    st.setItem(favKey(RACE_INDUS), "pas du json");
    expect(readFavs(RACE_INDUS, st)).toEqual(defaultFavs(RACE_INDUS));
    // objets d'une autre race ignorés
    st.setItem(favKey(RACE_INDUS), JSON.stringify([RELEVES, SEVE, GEAR]));
    expect(readFavs(RACE_INDUS, st)).toEqual([GEAR]);
  });

  it("sans stockage (navigation privée bloquée) : le choix par défaut, sans erreur", () => {
    expect(readFavs(RACE_INDUS, null)).toEqual(defaultFavs(RACE_INDUS));
    expect(() => toggleFav(RACE_INDUS, CABLE, null)).not.toThrow();
  });
});
