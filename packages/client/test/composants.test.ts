// Composants des grandes unités, côté interface (game/composants.ts) : leurs noms, le panneau qui les liste, ce que visent nos tirs et
// l'annonce de ceux qui tombent. Les tables sont celles de la simulation ; leur place sur les modèles : composantsPlace.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HANGAR_PART, O, RACE_LEGAT, Sim, UNIT_WORDS, berthSlot, frameMods, parseFrame, partDown, type GameData } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { AIM_NONE, aimOf, aimText, covers, coversSlab, partNews, partsOf, partsTables, partsView, roleLost, shownAim, type PartsInfo, type PartsTable, type PartsView } from "../src/game/composants.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const table = (key: string): PartsTable => partsOf(data, data.units.findIndex((u) => u.key === key))!;
const KIND = data.units.findIndex((u) => u.key === "l_amiral");
const t = table("l_amiral");
const HULL = { hp: data.units[KIND].hp, max: data.units[KIND].hp };
const full = (t: PartsTable): number[] => t.parts.map((p) => t.kinds[p[0]].hp);
const MAX = full(t);
const fresh = (t: PartsTable): PartsInfo => ({ hp: full(t), max: full(t), down: [], marks: [] });
/** Fiche de l'unité dont les composants `ks` sont détruits. */
const wrecked = (t: PartsTable, ...ks: number[]): PartsInfo => ({ ...fresh(t), hp: full(t).map((m, k) => (ks.includes(k) ? 0 : m)), down: ks });
const mask = (ks: readonly number[]): number => ks.reduce((n, k) => n + 2 ** k, 0);
const ranks = (t: PartsTable, key: string): number[] => t.parts.map((_, k) => k).filter((k) => t.kinds[t.parts[k][0]].key === key);
const kindOf = (t: PartsTable, key: string): number => t.kinds.findIndex((k) => k.key === key);
const rows = (v: PartsView) => v.groups.flatMap((g) => g.rows);
const cells = (v: PartsView) => rows(v).flatMap((r) => r.sides.flatMap((s) => s.cells));
/** Espaces fines des nombres. */
const thin = (s: string): string => s.replace(/(\d) (\d)/g, "$1\u202f$2");

describe("les noms", () => {
  const names = (key: string) => table(key).names;

  it("bâbord et tribord sur un vaisseau, gauche et droite sur un marcheur ou un organisme, accordés", () => {
    expect([names("l_amiral")[1], names("l_amiral")[2], names("l_amiral")[32]]).toEqual(["Batterie à plasma bâbord 1", "Batterie à plasma tribord 1", "Hangar bâbord"]);
    expect(names("star_cruiser").slice(16)).toEqual(["Propulseur central", "Propulseur bâbord", "Propulseur tribord", "Tour de commandement"]);
    expect([names("spider")[3], names("spider")[6], names("spider")[1]]).toEqual(["Patte avant gauche", "Patte centrale droite", "Affût antiaérien gauche"]);
    expect(names("hyper_cruiser").slice(0, 2)).toEqual(["Tourelle laser avant", "Tourelle laser arrière"]);
    expect(names("dragon")[2]).toBe("Anneau du corps 1");
    expect(names("behemoth")[3]).toBe("Patte avant droite");
  });

  it("tous différents sur une même unité", () => {
    for (const t of partsTables(data)) if (t) expect(new Set(t.names).size, t.unit).toBe(t.names.length);
  });

  it("seules les grandes unités en ont ; la Cité, posée ou en vol, sous le même nom", () => {
    expect(partsTables(data).filter((t) => t)).toHaveLength(20);
    expect(partsOf(data, data.units.findIndex((u) => u.key === "l_prisme"))).toBeNull();
    expect([table("cite").unit, table("cite_vol").unit]).toEqual(["Cité", "Cité"]);
  });
});

describe("le panneau", () => {
  const view = (info: PartsInfo, click = false) => partsView(t, info, HULL, AIM_NONE, click);

  it("liste les 38 composants : 32 armes puis 6 systèmes, autant de points de vie que la coque", () => {
    const v = view(fresh(t));
    expect(v.groups.map((g) => [g.label, g.code, g.up, g.n])).toEqual([["Armes", t.aimArms, 32, 32], ["Systèmes", AIM_NONE, 6, 6]]);
    expect(rows(v).map((r) => `${r.name} ${r.up}/${r.n}`)).toEqual([
      "Rayon de proue 1/1",
      "Batteries à plasma 8/8",
      "Canons de flanc 10/10",
      "Tourelles antiaériennes 12/12",
      "Forge à drones 1/1",
      "Hangars 2/2",
      "Générateur de bouclier 1/1",
      "Propulseurs 2/2",
      "Passerelle 1/1",
    ]);
    expect([v.up, v.n]).toEqual([38, 38]);
    expect(v.bars.map((b) => [b.label, b.hp, b.max])).toEqual([["Coque", HULL.hp, HULL.max], ["Composants", HULL.hp, HULL.max]]);
    // chaque composant a sa case, une seule
    expect(cells(v).map((c) => c.code).sort((a, b) => a - b)).toEqual([...t.codes].sort((a, b) => a - b));
  });

  it("bâbord, l'axe puis tribord, de la proue à la poupe", () => {
    const at = (code: number) => t.parts[t.codes.indexOf(code)];
    for (const r of rows(view(fresh(t)))) {
      expect(r.sides.map((s) => s.tag), r.name).toEqual(r.n > 1 ? ["b", "t"] : [""]);
      r.sides.forEach((s, i) => {
        if (r.n > 1) for (const c of s.cells) expect(Math.sign(at(c.code)[2]), r.name).toBe(i ? 1 : -1);
        const f = s.cells.map((c) => at(c.code)[1]);
        expect(f).toEqual([...f].sort((a, b) => b - a));
      });
    }
    // une sorte dont l'un est dans l'axe : trois côtés
    const star = table("star_cruiser");
    const v = partsView(star, fresh(star), HULL, AIM_NONE, false);
    expect(rows(v).find((r) => r.name === "Propulseurs")!.sides.map((s) => [s.tag, s.title, s.cells.length])).toEqual([["b", "bâbord", 1], ["·", "dans l'axe", 1], ["t", "tribord", 1]]);
  });

  it("une case dit l'état de son composant, et ce qu'on perd avec", () => {
    const [a, b, c] = ranks(t, "batterie");
    const info = fresh(t);
    info.hp[a] = MAX[a] * 0.5;
    info.hp[b] = MAX[b] * 0.2;
    info.hp[c] = MAX[c] * 0.25;
    info.down = [c];
    const v = view(info);
    const row = rows(v)[1];
    const cell = (v: PartsView, k: number) => cells(v).find((x) => x.code === t.codes[k])!;
    expect([a, b, c].map((k) => cell(v, k).state)).toEqual(["mid", "low", "down"]);
    expect(cell(v, a).tip).toBe(thin("Batterie à plasma bâbord 1 : 3 000 / 6 000 PV. À zéro : elle ne tire plus."));
    // détruit : hors du compte, et sa réparation
    expect(cell(v, c).tip).toBe("Batterie à plasma bâbord 2 : hors service (elle ne tire plus). Réparation : 25 %, de retour en service à 50 %.");
    expect(cell(view(wrecked(t, c)), c).tip).toMatch(/Réparation dans le lien de la Cité\.$/);
    // seul de sa sorte : la ligne dit la même chose que sa case
    const [beam] = rows(view(fresh(t), true));
    expect(beam.tip).toBe(beam.sides[0].cells[0].tip);
    expect([row.up, row.n, v.groups[0].up, v.up]).toEqual([7, 8, 31, 37]);
    expect(v.bars[1].hp).toBe(HULL.hp - MAX[a] * 0.5 - MAX[b] * 0.8 - MAX[c]);
  });

  it("toutes ses armes détruites : zéro sur 32, ses systèmes restent", () => {
    const v = view(wrecked(t, ...t.parts.keys().filter((k) => k < t.arms)), true);
    expect(v.groups.map((g) => g.up)).toEqual([0, 6]);
    expect(v.groups[0].rows.every((r) => r.up === 0)).toBe(true);
    expect(rows(v)[1].tip).toBe("Batteries à plasma : hors service.");
  });

  it("une unité ennemie se vise : la bulle le dit, et la visée se voit", () => {
    expect(rows(view(fresh(t), true))[5].tip).toMatch(/Clic/);
    expect(rows(view(fresh(t)))[5].tip).not.toMatch(/Clic/);
    const [a] = ranks(t, "batterie");
    const v = partsView(t, wrecked(t, a), HULL, t.aimKind + kindOf(t, "batterie"), true);
    expect(cells(v).filter((c) => c.aimed).map((c) => c.code)).toEqual(ranks(t, "batterie").slice(1).sort((x, y) => t.side[x] - t.side[y] || x - y));
  });

  it("un équipement que l'unité ne porte pas n'y est pas ; un organisme a un corps", () => {
    const herder = table("shepherd");
    const info = fresh(herder);
    for (const k of [1, 5]) info.hp[k] = info.max[k] = 0;
    const v = partsView(herder, info, HULL, AIM_NONE, false);
    expect(rows(v).map((r) => r.name)).toEqual(["Bras émetteur", "Jambes", "Émetteur de commandement"]);
    expect([v.up, v.n, v.bars[1].max]).toEqual([4, 4, info.max.reduce((n, x) => n + x, 0)]);
    expect(rows(v)[1].sides.map((s) => s.title)).toEqual(["à gauche", "à droite"]);
    const beast = table("behemoth");
    expect(partsView(beast, fresh(beast), HULL, AIM_NONE, false).bars[0].label).toBe("Corps");
  });
});

describe("la Cité des Anciens", () => {
  const ct = table("cite");
  const [HANGARS, TURRET, BATTERY, LONG_GUN, SYNTH] = [1, 2, 6, 10, 12];
  // dalles 1 à 8 : deux tourelles, dont une entamée, une batterie, deux hangars, un synthétiseur ; les dalles 2 et 4 sont vides
  const slabs = { slots: [TURRET, 0, BATTERY, 0, TURRET, HANGARS, HANGARS, SYNTH], slotHp: [3000, -1, 3000, -1, 600, 3000, 3000, 3000], slotMax: 3000 };
  const view = (aim = AIM_NONE, info = fresh(ct)) => partsView(ct, info, { hp: 12000, max: 12000 }, aim, true, slabs);

  it("ses six composants, puis les bâtiments de ses dalles, ceux qui tirent avec ses armes", () => {
    const v = view();
    expect(v.groups.map((g) => [g.label, g.rows.map((r) => `${r.name} ${r.n}`)])).toEqual([
      ["Armes", ["Canon central 1", "Antiaérien central 1", "Tourelles 2", "Batterie antiaérienne 1"]],
      ["Systèmes", ["Émetteur de la bulle 1", "Radar 1", "Moteurs 1", "Soute à drones 1"]],
      ["Bâtiments des dalles", ["Hangars 2", "Synthétiseur de masse 1"]],
    ]);
    // en service : ses composants, pas ses bâtiments
    expect([v.up, v.n]).toEqual([6, 6]);
    expect(v.bars.map((b) => [b.label, b.hp, b.max])).toEqual([["Coque", 12000, 12000], ["Composants", 4000, 4000], ["Bâtiments", 15600, 18000]]);
    const [, , turrets] = v.groups[0].rows;
    expect(turrets.sides[0].cells.map((c) => [c.code, c.state, c.frac])).toEqual([[ct.aimSlab, "ok", 1], [ct.aimSlab + 4, "low", 0.2]]);
    expect(turrets.sides[0].cells[1].tip).toContain(thin("Tourelle (dalle 5) : 600 / 3 000 PV. À zéro : la dalle est vide, il reste à rebâtir."));
  });

  it("une dalle, une sorte de bâtiment, toutes ses armes, sa coque : la visée les couvre et le dit", () => {
    const aimed = (aim: number) => cells(view(aim)).filter((c) => c.aimed).map((c) => c.code);
    expect(aimed(ct.aimSlab + 4)).toEqual([ct.aimSlab + 4]);
    expect(aimed(ct.aimSlabs + TURRET)).toEqual([ct.aimSlab, ct.aimSlab + 4]);
    expect(aimed(ct.aimArms)).toEqual([ct.codes[0], ct.codes[1], ct.aimSlab, ct.aimSlab + 4, ct.aimSlab + 2]);
    expect(aimed(ct.aimHull)).toEqual([]);
    expect([ct.aimSlab + 4, ct.aimSlabs + HANGARS, ct.aimKind + 2, ct.aimHull].map((c) => aimText(ct, c, slabs.slots))).toEqual(["tourelle de la dalle 5", "hangars", "émetteur de la bulle", "la coque seule"]);
    // une dalle vide n'est jamais couverte ; le canon à longue portée est une arme, le hangar non
    expect([coversSlab(ct, ct.aimSlab + 1, 1, 0), coversSlab(ct, ct.aimArms, 3, LONG_GUN), coversSlab(ct, ct.aimArms, 3, HANGARS)]).toEqual([false, true, false]);
  });

  it("sans bâtiment de dalle : ses composants seuls", () => {
    const v = partsView(ct, fresh(ct), { hp: 1, max: 1 }, AIM_NONE, false, { slots: [0, 0], slotHp: [-1, -1], slotMax: 3000 });
    expect([v.groups.length, v.bars.length]).toEqual([2, 2]);
  });

  it("dit si ce que fait un composant est perdu", () => {
    const shield = ranks(ct, "emetteur")[0];
    expect([roleLost(ct, fresh(ct), "shield"), roleLost(ct, wrecked(ct, shield), "shield"), roleLost(ct, null, "shield"), roleLost(ct, fresh(ct), "ramp")]).toEqual([false, true, false, false]);
    // plusieurs propulseurs : tous
    const [a, b] = ranks(t, "propulseur");
    expect([roleLost(t, wrecked(t, a), "drive"), roleLost(t, wrecked(t, a, b), "drive")]).toEqual([false, true]);
  });
});

describe("la visée", () => {
  it("un composant, toute sa sorte, toutes les armes ou la coque", () => {
    const [b0, b1] = ranks(t, "batterie");
    expect(t.codes[b0]).toBe(b0);
    // seul de sa sorte : la sorte (un même lieu, un seul code)
    expect(t.codes[0]).toBe(t.aimKind);
    expect([b1, t.aimKind + kindOf(t, "batterie"), t.aimArms, t.aimHull].map((c) => aimText(t, c))).toEqual(["batterie à plasma tribord 1", "batteries à plasma", "toutes les armes", "la coque seule"]);
    expect(aimText(table("medusa"), t.aimHull)).toBe("le corps seul");
    const under = (code: number) => t.parts.filter((_, k) => covers(t, code, k)).length;
    expect([b0, t.aimKind + kindOf(t, "batterie"), t.aimArms, t.aimHull, AIM_NONE].map(under)).toEqual([1, 8, 32, 0, 0]);
  });

  it("chaque joueur a la sienne ; un clic se voit sans attendre la simulation", () => {
    const info = { ...fresh(t), marks: [0, 5, 2, t.aimArms] };
    expect([aimOf(info, 0), aimOf(info, 1), aimOf(info, 2)]).toEqual([5, AIM_NONE, t.aimArms]);
    const wish = { id: 7, code: 3, until: 1000 };
    expect(shownAim(5, wish, 7, 999)).toBe(3);
    expect(shownAim(5, wish, 7, 1000)).toBe(5);
    expect(shownAim(5, wish, 8, 0)).toBe(5);
    expect(shownAim(5, null, 7, 0)).toBe(5);
  });
});

describe("les annonces", () => {
  const news = (t: PartsTable, k: number, down: readonly number[], o: { mods?: number[]; back?: boolean; own?: boolean; aimed?: boolean } = {}) => partNews(t, k, mask(down), o.mods, o.back ?? false, o.own ?? true, o.aimed ?? false);
  const guns = ranks(t, "canon");
  const arms = t.parts.map((_, k) => k).filter((k) => k < t.arms);

  it("un système perdu, toujours ; un canon parmi d'autres, seulement si l'on ne visait que lui", () => {
    const gen = ranks(t, "bouclier")[0];
    expect(news(t, gen, [gen])).toBe("Vaisseau amiral : générateur de bouclier hors service (plus de bouclier)");
    expect(news(t, gen, [gen], { own: false })).toBe("Vaisseau amiral ennemi : générateur de bouclier hors service (plus de bouclier)");
    expect(news(t, guns[2], [guns[2]])).toBeNull();
    expect(news(t, guns[2], [guns[2]], { own: false, aimed: true })).toBe("Vaisseau amiral ennemi : canon de flanc bâbord 2 hors service");
  });

  it("le dernier d'une sorte, puis la dernière arme", () => {
    expect(news(t, guns[0], guns)).toBe("Vaisseau amiral : les 10 canons de flanc sont hors service");
    expect(news(t, 0, arms, { own: false })).toBe("Vaisseau amiral ennemi : plus aucune arme");
    // une seule arme : on dit laquelle
    const hive = table("hive");
    expect(news(hive, 0, [0], { own: false })).toBe("Ruche errante ennemie : glande à acide hors service (elle ne crache plus)");
    // une arme qui n'est pas installée ne compte pas
    const herder = table("shepherd");
    const mortar = herder.kinds[1].needs!;
    expect(news(herder, 0, [0], { mods: [] })).toBe("Berger : plus aucune arme");
    expect(news(herder, 0, [0], { mods: [mortar[0]] })).toBe("Berger : bras émetteur hors service (il ne tire plus)");
  });

  it("deux jambes s'annoncent une à une, six pattes seulement à la dernière", () => {
    const [giant, spider] = [table("colossus"), table("spider")];
    expect(news(giant, 2, [2])).toBe("Colosse : jambe gauche hors service (vitesse à 60 %, puis à 25 % sans aucune)");
    const legs = ranks(spider, "patte");
    expect(news(spider, legs[0], [legs[0]])).toBeNull();
    expect(news(spider, legs[5], legs)).toBe("Araignée de siège : les 6 pattes sont hors service");
  });

  it("de retour en service : les systèmes du nôtre", () => {
    const pont = ranks(t, "passerelle")[0];
    expect(news(t, pont, [], { back: true })).toBe("Vaisseau amiral : passerelle de nouveau en service");
    expect(news(t, pont, [], { back: true, own: false })).toBeNull();
    expect(news(t, guns[0], [], { back: true })).toBeNull();
  });
});

describe("l'image et les ordres", () => {
  it("trente-huit composants dans un nombre, places des hangars qui restent", () => {
    const down = mask([0, 31, 32, 37]);
    expect(t.parts.map((_, k) => k).filter((k) => partDown(down, k))).toEqual([0, 31, 32, 37]);
    expect(partDown(undefined, 0)).toBe(false);
    const seats = (d: number | undefined) => [0, 1, 2].map((i) => berthSlot(d, i));
    expect(seats(undefined)).toEqual([0, 1, 2]);
    expect(seats(mask([HANGAR_PART]))).toEqual([1, 3, 5]);
    expect(seats(mask([HANGAR_PART + 1]))).toEqual([0, 2, 4]);
  });

  it("la désignation part à la simulation et revient dans la fiche et dans l'image de celui qui vise", () => {
    expect(Ord.aimPart(9, t.aimArms)).toEqual([O.PART, 9, t.aimArms]);
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, RACE_LEGAT, 0]);
    const send = (p: number, cmd: number[]) => sim.step([cmd.length + 1, cmd[0], p, ...cmd.slice(1)]);
    const mods = (p: number) => frameMods(parseFrame(sim.render(0, 0, 512, 512, 2, p, false)));
    // le vaisseau amiral des Anciens, et un cuirassé stellaire, qui n'a pas d'autre entrée dans l'image
    for (const [key, code] of [["l_amiral", t.aimKind + 1], ["star_cruiser", 1]] as const) {
      const before = new Set([...mods(-1).keys()]);
      const kind = data.units.findIndex((u) => u.key === key);
      send(0, Ord.adminSpawn(kind, 1, 200 * 256, 200 * 256, 1));
      const f = parseFrame(sim.render(0, 0, 512, 512, 2, -1, false));
      const at = Array.from({ length: f.nUnits }, (_, i) => f.unitOff + i * UNIT_WORDS).find((o) => (f.buf[o + 1] & 0xff) === kind)!;
      const id = f.buf[at] >>> 0;
      const parts = () => (sim.infoUnit(id) as { parts: PartsInfo }).parts;
      expect([mods(-1).get(id)?.aim, mods(-1).get(id)?.down ?? 0, before.has(id)], key).toEqual([undefined, 0, false]);
      // l'ordre demande de voir l'unité : une navette à nous, qu'elle abat en moins d'une seconde
      send(0, Ord.aimPart(id, code));
      if (key === "l_amiral") expect(aimOf(parts(), 0)).toBe(AIM_NONE);
      send(0, Ord.adminSpawn(data.units.findIndex((u) => u.key === "l_navette"), 0, 225 * 256, 200 * 256, 1));
      for (let i = 0; i < 10 && aimOf(parts(), 0) < 0; i++) send(0, Ord.aimPart(id, code));
      expect(aimOf(parts(), 0), key).toBe(code);
      expect([mods(0).get(id)?.aim, mods(1).get(id)?.aim, mods(-1).get(id)?.aim], key).toEqual([code, undefined, undefined]);
      expect(parts().hp, key).toEqual(full(table(key)));
    }
  });
});
