// Composants du vaisseau amiral des Anciens, côté interface (game/composants.ts) : le panneau qui les liste, ce que visent nos
// tirs, le composant sous le curseur et l'annonce de ceux qui tombent. La table est celle de la simulation.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HANGAR_PART, O, Sim, berthSlot, frameMods, parseFrame, partDown, type GameData } from "@supreme/shared";
import * as Ord from "@supreme/shared/orders.ts";
import { AIM_NONE, aimCode, aimOf, aimText, covers, partAt, partName, partNews, partPivot, partsView, shownAim, type PartsInfo } from "../src/game/composants.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const t = data.shipParts!;
const KIND = data.units.findIndex((u) => u.key === "l_amiral");
const MAX = t.parts.map((p) => t.kinds[p[0]].hp);
const fresh = (): PartsInfo => ({ hp: [...MAX], max: [...MAX], down: [], marks: [] });
/** Fiche du vaisseau dont les composants `ks` sont détruits. */
const wrecked = (...ks: number[]): PartsInfo => ({ hp: MAX.map((m, k) => (ks.includes(k) ? 0 : m)), max: [...MAX], down: ks, marks: [] });
const mask = (ks: readonly number[]): number => ks.reduce((n, k) => n + 2 ** k, 0);
const kindOf = (key: string): number => t.kinds.findIndex((k) => k.key === key);
const ranks = (key: string): number[] => t.parts.map((_, k) => k).filter((k) => t.parts[k][0] === kindOf(key));

describe("le panneau", () => {
  it("liste les 38 composants : 32 armes puis 6 systèmes, autant de points de vie que la coque", () => {
    const v = partsView(t, fresh(), false);
    expect([...v.arms, ...v.systems].map((r) => `${r.name} ${r.up}/${r.n}`)).toEqual([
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
    expect([v.armsUp, v.systemsUp]).toEqual([32, 6]);
    expect([v.hp, v.max]).toEqual([data.units[KIND].hp, data.units[KIND].hp]);
    // chaque composant a sa case, une seule
    const cells = [...v.arms, ...v.systems].flatMap((r) => r.sides.flat().map((c) => c.k));
    expect(cells.sort((a, b) => a - b)).toEqual(t.parts.map((_, k) => k));
  });

  it("bâbord puis tribord, de la proue à la poupe ; un seul rang dans l'axe", () => {
    const v = partsView(t, fresh(), false);
    for (const r of [...v.arms, ...v.systems]) {
      expect(r.sides).toHaveLength(r.n > 1 ? 2 : 1);
      r.sides.forEach((side, s) => {
        const at = side.map((c) => t.parts[c.k]);
        if (r.n > 1) for (const p of at) expect(Math.sign(p[2]), r.name).toBe(s ? 1 : -1);
        expect(at.map((p) => p[1])).toEqual(at.map((p) => p[1]).sort((a, b) => b - a));
      });
    }
  });

  it("une case dit l'état de son composant, et ce qu'on perd avec", () => {
    const [a, b, c] = ranks("batterie");
    const info = fresh();
    info.hp[a] = MAX[a] * 0.5;
    info.hp[b] = MAX[b] * 0.2;
    info.hp[c] = MAX[c] * 0.25;
    info.down = [c];
    const v = partsView(t, info, false);
    const row = v.arms[1];
    const cell = (k: number) => row.sides.flat().find((x) => x.k === k)!;
    expect([cell(a), cell(b), cell(c)].map((x) => x.state)).toEqual(["mid", "low", "down"]);
    expect(cell(a).tip).toBe("Batterie à plasma bâbord 1 : 3 000 / 6 000 PV. À zéro : elle ne tire plus.".replace(/(\d) (\d)/g, "$1\u202f$2"));
    // détruit : hors du compte, et sa réparation
    expect(cell(c).tip).toBe("Batterie à plasma bâbord 2 : hors service (elle ne tire plus). Réparation : 25 %, de retour en service à 50 %.");
    expect(partsView(t, wrecked(c), false).arms[1].sides.flat().find((x) => x.k === c)!.tip).toMatch(/Réparation dans le lien de la Cité\.$/);
    // seul de sa sorte : la ligne dit la même chose que sa case
    expect(partsView(t, fresh(), true).arms[0].tip).toBe(partsView(t, fresh(), true).arms[0].sides[0][0].tip);
    expect([row.up, row.n, v.armsUp]).toEqual([7, 8, 31]);
    expect(v.hp).toBe(data.units[KIND].hp - MAX[a] * 0.5 - MAX[b] * 0.8 - MAX[c]);
  });

  it("toutes ses armes détruites : zéro sur 32, ses systèmes restent", () => {
    const v = partsView(t, wrecked(...t.parts.keys().filter((k) => k < t.arms)), true);
    expect([v.armsUp, v.systemsUp]).toEqual([0, 6]);
    expect(v.arms.every((r) => r.up === 0)).toBe(true);
    expect(v.arms[1].tip).toBe("Batteries à plasma : hors service.");
  });

  it("un vaisseau ennemi se vise : la bulle le dit", () => {
    expect(partsView(t, fresh(), true).systems[1].tip).toMatch(/Clic/);
    expect(partsView(t, fresh(), false).systems[1].tip).not.toMatch(/Clic/);
  });
});

describe("la visée", () => {
  it("un composant, toute sa sorte, toutes les armes ou la coque", () => {
    const [b0, b1] = ranks("batterie");
    expect(partName(t, b0)).toBe("Batterie à plasma bâbord 1");
    expect(partName(t, b1)).toBe("Batterie à plasma tribord 1");
    expect(partName(t, HANGAR_PART)).toBe("Hangar bâbord");
    expect(partName(t, ranks("bouclier")[0])).toBe("Générateur de bouclier");
    expect(aimCode(t, b0)).toBe(b0);
    // seul de sa sorte : la sorte (un même lieu, un seul code)
    expect(aimCode(t, 0)).toBe(t.aimKind);
    expect([b1, t.aimKind + kindOf("batterie"), t.aimArms, t.aimHull].map((c) => aimText(t, c))).toEqual(["batterie à plasma tribord 1", "batteries à plasma", "toutes les armes", "la coque seule"]);
    const under = (code: number) => t.parts.filter((_, k) => covers(t, code, k)).length;
    expect([b0, t.aimKind + kindOf("batterie"), t.aimArms, t.aimHull, AIM_NONE].map(under)).toEqual([1, 8, 32, 0, 0]);
  });

  it("les noms sont tous différents", () => {
    expect(new Set(t.parts.map((_, k) => partName(t, k))).size).toBe(t.parts.length);
  });

  it("chaque joueur a la sienne ; un clic se voit sans attendre la simulation", () => {
    const info = { ...fresh(), marks: [0, 5, 2, t.aimArms] };
    expect([aimOf(info, 0), aimOf(info, 1), aimOf(info, 2)]).toEqual([5, AIM_NONE, t.aimArms]);
    const wish = { id: 7, code: 3, until: 1000 };
    expect(shownAim(5, wish, 7, 999)).toBe(3);
    expect(shownAim(5, wish, 7, 1000)).toBe(5);
    expect(shownAim(5, wish, 8, 0)).toBe(5);
    expect(shownAim(5, null, 7, 0)).toBe(5);
  });

  it("le rayon du curseur donne le composant qu'il montre, quel que soit le cap", () => {
    // inclinaison habituelle de la caméra, puis presque à la verticale
    for (const tilt of [0.95, 1.5]) {
      const d = { x: 0, y: -Math.sin(tilt), z: -Math.cos(tilt) };
      for (const facing of [0, 0.7, 2.4, -1.9]) {
        const c = Math.cos(facing), s = Math.sin(facing);
        /** Composant sous le curseur qui montre le point (f, r, h) du vaisseau, la coque étant touchée `before` cases plus tôt. */
        const at = (f: number, r: number, h: number, down = 0, before = 1) =>
          partAt(t, down, facing, { x: (f * c - r * s) / 256 - d.x * 60, y: h / 256 - d.y * 60, z: (f * s + r * c) / 256 - d.z * 60 }, d, 60 - before);
        t.parts.forEach(([, f, r, h], k) => {
          expect(at(f, r, h), partName(t, k)).toBe(k);
          // de l'autre côté du vaisseau : la coque le cache
          expect(at(f, r, h, 0, 6), partName(t, k)).not.toBe(k);
        });
        // le générateur de bouclier se vise sur toute la hauteur de sa flèche
        const gen = ranks("bouclier")[0];
        expect(at(t.parts[gen][1], 0, t.parts[gen][3] + 800)).toBe(gen);
        // coque nue entre deux, et à côté du vaisseau
        expect(at(1000, 900, 900)).toBe(-1);
        expect(at(0, 4000, 900)).toBe(-1);
        // détruit : plus rien à viser là
        expect(at(t.parts[0][1], 0, t.parts[0][3], mask([0]))).not.toBe(0);
      }
    }
  });
});

describe("les annonces", () => {
  const news = (k: number, down: readonly number[], o: { back?: boolean; own?: boolean; aimed?: boolean } = {}) => partNews(t, k, mask(down), o.back ?? false, o.own ?? true, o.aimed ?? false);
  const guns = ranks("canon");
  const arms = t.parts.map((_, k) => k).filter((k) => k < t.arms);

  it("un système perdu, toujours ; un canon parmi d'autres, seulement si l'on ne visait que lui", () => {
    const gen = ranks("bouclier")[0];
    expect(news(gen, [gen])).toBe("Vaisseau amiral : générateur de bouclier hors service (plus de bouclier)");
    expect(news(gen, [gen], { own: false })).toBe("Vaisseau amiral ennemi : générateur de bouclier hors service (plus de bouclier)");
    expect(news(guns[2], [guns[2]])).toBeNull();
    expect(news(guns[2], [guns[2]], { own: false, aimed: true })).toBe("Vaisseau amiral ennemi : canon de flanc bâbord 2 hors service");
  });

  it("le dernier d'une sorte, puis la dernière arme", () => {
    expect(news(guns[0], guns)).toBe("Vaisseau amiral : les 10 canons de flanc sont hors service");
    expect(news(0, arms, { own: false })).toBe("Vaisseau amiral ennemi : plus aucune arme");
  });

  it("de retour en service : les systèmes du nôtre", () => {
    const pont = ranks("passerelle")[0];
    expect(news(pont, [], { back: true })).toBe("Vaisseau amiral : passerelle de nouveau en service");
    expect(news(pont, [], { back: true, own: false })).toBeNull();
    expect(news(guns[0], [], { back: true })).toBeNull();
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
    expect(Ord.aimPart(9, t.aimArms)).toEqual([O.L_PART, 9, t.aimArms]);
    sim.init([4242, 512, 0, 2, 0, 0, 100, 100, 1, 0, 100, 100, 0, 1, 3, 0]);
    const send = (p: number, cmd: number[]) => sim.step([cmd.length + 1, cmd[0], p, ...cmd.slice(1)]);
    send(0, Ord.adminSpawn(KIND, 1, 200 * 256, 200 * 256, 1));
    // (la Cité du joueur a aussi son entrée : celle du vaisseau dit ce qu'il a à bord)
    const view = (p: number) => {
      const [id, v] = [...frameMods(parseFrame(sim.render(0, 0, 512, 512, 2, p, false)))].find(([, m]) => m.aboard !== undefined)!;
      return { id, v };
    };
    const { id, v } = view(-1);
    expect([v.down, v.aim]).toEqual([undefined, undefined]);
    // l'ordre demande de voir le vaisseau : une navette à nous, qu'il abat en moins d'une seconde
    const parts = () => (sim.infoUnit(id) as { parts: PartsInfo }).parts;
    send(0, Ord.aimPart(id, t.aimKind + 1));
    expect(aimOf(parts(), 0)).toBe(AIM_NONE);
    send(0, Ord.adminSpawn(data.units.findIndex((u) => u.key === "l_navette"), 0, 225 * 256, 200 * 256, 1));
    for (let i = 0; i < 10 && aimOf(parts(), 0) < 0; i++) send(0, Ord.aimPart(id, t.aimKind + 1));
    const info = parts();
    expect(aimOf(info, 0)).toBe(t.aimKind + 1);
    expect([view(0).v.aim, view(1).v.aim, view(-1).v.aim]).toEqual([t.aimKind + 1, undefined, undefined]);
    expect(info.hp).toEqual(MAX);
  });
});

it("le pivot d'une batterie du modèle est la sienne : proue d'abord, d à bâbord", () => {
  const bat = ranks("batterie");
  expect(bat.map((k) => partName(t, k))).toHaveLength(8);
  for (const k of bat) {
    const [, side, n] = /(bâbord|tribord) (\d)$/.exec(partName(t, k))!;
    expect(partPivot(`tourelle_${n}${side === "bâbord" ? "d" : "g"}`)).toBe(k);
  }
  expect([partPivot("tourelle"), partPivot("tourelle_5d"), partPivot("canon_1d")]).toEqual([-1, -1, -1]);
});
