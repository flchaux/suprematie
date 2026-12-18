// Chimère de la Souche : nom composé, pièces du modèle selon les traits, bouton « Fusionner », fiche (game/chimere.ts,
// @supreme/shared chimere.ts ; règles dans sim/src/chimere.rs).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, CHIMERA_TRAITS, chimeraHas, chimeraKeys, chimeraName, fusionPreview, isChimeraKey, traitsOfKinds, FUSE_REFUSAL, type GameData } from "@supreme/shared";
import { buildModel, condShown, parseCond } from "../src/models/generator.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { chimeraLines, fuseRefusalText, fuseState, traitsWord } from "../src/game/chimere.ts";

let d: GameData;
const kind = (key: string): number => d.units.findIndex((u) => u.key === key);
/** Mot de traits depuis des niveaux par clé. */
const word = (lv: Partial<Record<(typeof CHIMERA_TRAITS)[number], number>>): number => CHIMERA_TRAITS.reduce((a, k, t) => a | ((lv[k] ?? 0) << (2 * t)), 0);

beforeAll(async () => {
  const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
  d = JSON.parse(sim.dataJson()) as GameData;
});

describe("nom composé", () => {
  it("adjectifs puis compléments, les traits les plus forts d'abord ; « Grande » pour cinq sacrifiés", () => {
    expect(chimeraName(0)).toBe("Chimère");
    expect(chimeraName(word({ cuirasse: 1, piquants: 1 }), 3)).toBe("Chimère cuirassée à dards");
    expect(chimeraName(word({ griffes: 1, vrilles: 2 }), 3)).toBe("Chimère fouisseuse à vrilles");
    expect(chimeraName(word({ acide: 1, cuirasse: 2, crocs: 1 }), 4)).toBe("Chimère cuirassée et cracheuse à crocs");
    expect(chimeraName(word({ acide: 1, cuirasse: 1, griffes: 1, piquants: 1, vrilles: 1 }), 5)).toBe("Grande Chimère cracheuse, cuirassée et fouisseuse à dards et vrilles");
    expect(chimeraName(word({ sang: 1, glandes: 1 }), 3)).toBe("Chimère explosive et nourricière");
  });
});

describe("pièces du modèle", () => {
  it("les clés suivent les traits et leurs niveaux", () => {
    const t = word({ acide: 2, crocs: 1 });
    expect(chimeraKeys(t, 4)).toEqual(["t_acide", "t_acide2", "t_crocs", "t_n4"]);
    expect([chimeraHas(t, 4, "t_acide"), chimeraHas(t, 4, "t_acide2"), chimeraHas(t, 4, "t_acide3"), chimeraHas(t, 4, "t_cuirasse"), chimeraHas(t, 4, "t_n5")]).toEqual([true, true, false, false, false]);
    expect(chimeraKeys(0, 3)).toEqual(["t_nu"]);
    expect(chimeraHas(t, 4, "ark_plate2")).toBe(false);
    expect(chimeraKeys(word({ glandes: 3 }), 5).every(isChimeraKey)).toBe(true);
  });

  it("le modèle a des pièces pour chaque trait et chaque niveau, et n'affiche que celles de ses traits", () => {
    const built = buildModel(UNIT_MODELS.chimera);
    const conds = built.pivots.map((p) => parseCond(p.name)).filter((c) => c !== null);
    const keys = new Set(conds.flatMap((c) => c!.all.flatMap((t) => t.keys)));
    for (const k of CHIMERA_TRAITS) for (const s of ["", "2", "3"]) expect(keys.has(`t_${k}${s}`), `t_${k}${s}`).toBe(true);
    expect([...keys].every(isChimeraKey)).toBe(true);
    const shown = (traits: number) => built.pivots.filter((p) => condShown(parseCond(p.name), (k) => chimeraHas(traits, 3, k))).map((p) => parseCond(p.name)?.base ?? p.name);
    // corps nu : pas une pièce de trait, les mandibules de base
    const nu = shown(0);
    expect(nu.filter((n) => /poche|cuirasse|piquants|vrille|griffe|crocs|sang|glandes/.test(n))).toEqual([]);
    expect(nu.some((n) => n.includes("#machoire_d"))).toBe(true);
    // crocs : les sabres remplacent les mandibules
    const crocs = shown(word({ crocs: 1 }));
    expect(crocs.some((n) => n.includes("#crocs_d"))).toBe(true);
    expect(crocs.some((n) => n.includes("#machoire_d"))).toBe(false);
    expect(crocs.some((n) => n.includes("crocs3"))).toBe(false);
    // poche d'acide de niveau 2 : la poche, le conduit et les sacs jumeaux, pas le troisième sac
    const acide = shown(word({ acide: 2, cuirasse: 1 }));
    expect(acide.filter((n) => /poche/.test(n)).sort()).toEqual(["souffle_pouls_poche", "souffle_pouls_poche_d", "souffle_pouls_poche_g"]);
    expect(acide.some((n) => n === "fixe_cuirasse_d")).toBe(true);
    // chaque trait seul n'affiche que ses pièces (et le corps)
    for (const [t, k] of CHIMERA_TRAITS.entries()) {
      const extra = shown(3 << (2 * t)).filter((n) => !nu.includes(n));
      expect(extra.length, k).toBeGreaterThan(0);
    }
  });
});

describe("fusion", () => {
  it("aperçu : traits, points de vie et dégâts comme la simulation", () => {
    const crusher = kind("crusher");
    expect(fusionPreview(d, [crusher, crusher, crusher, crusher, crusher])).toEqual({ traits: word({ cuirasse: 3 }), hp: 26250, dmg: 40 + Math.trunc((21000 * 60) / 20000), time: 1800 + 600 * 2 });
    expect(traitsOfKinds([kind("shell"), kind("dart"), kind("vine")], d.chimera!.families)).toBe(word({ cuirasse: 1, piquants: 1, vrilles: 1 }));
    expect(traitsOfKinds([kind("queen"), kind("sower")], d.chimera!.families)).toBe(0);
  });

  it("bouton « Fusionner » : vétérans, nombre, recherche", () => {
    const shell = kind("shell"), dart = kind("dart");
    const tech = d.techs.findIndex((t) => t.key === "s_chimeras");
    const yes = (t: number) => t === tech;
    const vets = [{ kind: shell, count: 2, lvls: [[2, 2, 1]] as [number, number, number][] }, { kind: dart, count: 1, lvls: [[3, 1, 2]] as [number, number, number][] }];
    const ok = fuseState(d, vets, yes);
    expect([ok.show, ok.ok, ok.why]).toEqual([true, true, ""]);
    expect(ok.title).toContain("Chimère cuirassée à dards");
    expect(fuseState(d, vets, () => false).why).toContain("Chimères");
    const green = [{ kind: shell, count: 3, lvls: [[2, 2, 1], [1, 1, 5]] as [number, number, number][] }];
    expect(fuseState(d, green, yes).why).toContain("vétérance 2");
    const many = [{ kind: shell, count: 6, lvls: [[2, 6, 1]] as [number, number, number][] }];
    expect(fuseState(d, many, yes).ok).toBe(false);
    expect(fuseState(d, [{ kind: kind("queen"), count: 1, lvls: [[0, 1, 9]] }], yes).show).toBe(false);
    expect(fuseRefusalText(d, FUSE_REFUSAL.SOIL, 3, shell)).toContain("terreau");
  });

  it("fiche : nom, traits, sacrifiés", () => {
    const shell = kind("shell");
    const l = chimeraLines(d, { traits: [0, 2, 1, 0, 0, 0, 0, 0], from: [shell, shell, kind("dart")], hp: 4000, dmg: 61 });
    expect(l.name).toBe("Chimère cuirassée à dards");
    expect(l.traits).toBe("Cuirasse ◆◆, Piquants ◆");
    expect(l.from).toBe("Carapace ×2, Dard");
    expect(traitsWord([0, 2, 1, 0, 0, 0, 0, 0])).toBe(word({ cuirasse: 2, piquants: 1 }));
  });
});
