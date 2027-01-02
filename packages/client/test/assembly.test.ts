// Usine géante : unités expérimentales montées pièce par pièce (models/assembly.ts, render/entities/assembly.ts).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { Sim } from "../../shared/src/sim.ts";
import { BClass, RACE_SOUCHE, type GameData } from "../../shared/src/data.ts";
import { ASSEMBLY_LAYERS, assemblyOrder, buildAssembly, liftsOf, MAX_LIFTS, pieceArrival, pieceAt, pieceDone, pieceStage, pieceStart, siteAttributes, SITE_MIN_PIECES, type Assembly, type PieceStage } from "../src/models/assembly.ts";
import { buildingScale, buildingSize, buildModel, unitSize } from "../src/models/generator.ts";
import { Assemblies, PAD_MAX, padFit } from "../src/render/entities/assembly.ts";
import { emergePose, type Emerging } from "../src/render/sorties.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { BUILDING_MODELS, USINE_GEANTE } from "../../../assets/models/buildings.ts";

const data = JSON.parse((await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)))).dataJson()) as GameData;
/** usine des unités expérimentales (FactoryKind::Exp) */
const EXP = 4;
const giant = data.buildings.find((b) => b.key === "gantry")!;
const experimentals = data.units.filter((u) => u.factory === EXP);

const box = (y0: number, y1: number, x = 0): THREE.Box3 => new THREE.Box3(new THREE.Vector3(x - 0.1, y0, -0.1), new THREE.Vector3(x + 0.1, y1, 0.1));

describe("montage pièce par pièce", () => {
  it("l'usine géante fait 9 × 9 cases et fabrique les expérimentales", () => {
    expect([giant.w, giant.h]).toEqual([9, 9]);
    expect(giant.factory).toBe(EXP);
    expect(experimentals.length).toBeGreaterThanOrEqual(8);
  });

  it("les pièces se posent de bas en haut, puis du milieu vers les bords", () => {
    const whole = new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 8, 2));
    // haut ; au sol : bord, puis milieu ; tranche juste au-dessus, au milieu
    const order = assemblyOrder([box(7, 8), box(0.1, 1, 1.5), box(0.2, 0.5), box(1.2, 2)], whole);
    expect(order).toEqual([2, 1, 3, 0]);
    expect(ASSEMBLY_LAYERS).toBeGreaterThan(1);
  });

  it("chaque expérimentale a son montage : toutes ses pièces, rangées, l'avancement réparti jusqu'au bout", () => {
    for (const u of experimentals) {
      const model = UNIT_MODELS[u.key];
      expect(model, u.key).toBeTruthy();
      const a = buildAssembly(model, unitSize(u));
      expect(a.n, u.key).toBeGreaterThan(20);
      const vertices = a.geo.getAttribute("position").count;
      expect(a.ends[a.n - 1], u.key).toBe(vertices);
      for (let k = 1; k < a.n; k++) {
        expect(a.ends[k], u.key).toBeGreaterThan(a.ends[k - 1]);
        expect(a.cum[k], u.key).toBeGreaterThan(a.cum[k - 1]);
      }
      expect(a.cum[a.n - 1]).toBe(1);
      // le montage a la taille de l'unité du jeu (même boîte que son modèle, pièces mobiles comprises)
      const built = buildModel(model, unitSize(u));
      expect(a.box.max.y - a.box.min.y, u.key).toBeCloseTo(built.box.max.y - built.box.min.y, 1);
      // les attributs du matériau partagé des modèles
      for (const name of ["position", "normal", "color", "mask", "mat"]) expect(a.geo.getAttribute(name), `${u.key} ${name}`).toBeTruthy();
      // aucune valeur invalide
      expect(Array.from(a.centers).every(Number.isFinite), u.key).toBe(true);
    }
  });

  it("un modèle aux milliers de pièces monte par lots de voisines ; les autres, une pièce à la fois", () => {
    const pieces = (key: string) => {
      const u = experimentals.find((e) => e.key === key)!;
      return { u, n: buildAssembly(UNIT_MODELS[key], unitSize(u)).n };
    };
    const { u, n } = pieces("star_cruiser");
    expect(n).toBeGreaterThan(MAX_LIFTS / 2);
    expect(n).toBeLessThanOrEqual(MAX_LIFTS + ASSEMBLY_LAYERS);
    // une levée toutes les 0,3 s au moins : la grue ne clignote pas
    expect(u.build / n).toBeGreaterThan(0.3);
    // six pièces, deux par lot : les voisines ensemble, dans leur tranche, chacune une fois ; l'ordre est celui des premières
    const whole = new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 8, 2));
    const boxes = [box(0.1, 1, 0), box(0.1, 1, 1.5), box(0.1, 1, 0.2), box(0.1, 1, 1.3), box(7, 8, 0), box(0.1, 1, -1.9)];
    const order = assemblyOrder(boxes, whole);
    expect(liftsOf(order, boxes, whole, 3)).toEqual([[0, 2], [3, 1], [5], [4]]);
    expect(liftsOf(order, boxes, whole, 6)).toEqual(order.map((k) => [k]));
  });

  it("dans l'usine, un montage se prépare en plusieurs images, et donne le même", () => {
    const kind = data.units.findIndex((u) => u.key === "star_cruiser");
    const shop = new Assemblies(new THREE.Group(), data, 1);
    expect(shop.assembly(kind)).toBeNull();
    let a: Assembly | null = null;
    for (let image = 0; image < 20000 && !a; image++) a = shop.assembly(kind);
    const b = buildAssembly(UNIT_MODELS.star_cruiser, unitSize(data.units[kind]));
    expect([a?.n, a?.ends[a.n - 1]]).toEqual([b.n, b.ends[b.n - 1]]);
    expect(shop.assembly(kind)).toBe(a);
  });

  it("l'avancement donne la pièce en cours et sa part faite", () => {
    const u = experimentals[0];
    const a = buildAssembly(UNIT_MODELS[u.key], unitSize(u));
    const at = { k: -1, frac: -1 };
    expect(pieceAt(a, 0, at)).toEqual({ k: 0, frac: 0 });
    pieceAt(a, 1, at);
    expect(at.k).toBe(a.n - 1);
    expect(at.frac).toBe(1);
    let last = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      pieceAt(a, p, at);
      expect(at.k).toBeGreaterThanOrEqual(last);
      expect(at.frac).toBeGreaterThanOrEqual(0);
      expect(at.frac).toBeLessThanOrEqual(1);
      last = at.k;
    }
    // à mi-chemin, à peu près la moitié du travail est posée
    pieceAt(a, 0.5, at);
    expect(pieceStart(a, at.k)).toBeGreaterThan(0);
    expect(pieceStart(a, at.k)).toBeLessThan(a.ends[a.n - 1]);
  });

  it("le pont roulant passe au-dessus de la plus haute expérimentale posée sur l'aire", () => {
    const model = BUILDING_MODELS.gantry;
    const built = buildModel(model, buildingSize(giant.w));
    const sc = buildingScale(giant.w, built.box.max.x - built.box.min.x, built.box.max.z - built.box.min.z);
    const names = built.pivots.map((p) => p.name);
    expect(names).toContain("grue_pont");
    expect(names).toContain("grue_chariot");
    // le chemin de sortie part de l'aire de montage, au milieu
    const pad = built.exits![0][0];
    expect(Math.hypot(pad[0], pad[2])).toBeLessThan(0.5);
    // bas du chariot et de sa moufle (monde) au-dessus du sommet de chaque expérimentale, à la taille où elle est montée sur l'aire
    const chariot = built.pivots.find((p) => p.name === "grue_chariot")!;
    chariot.geometry.computeBoundingBox();
    const craneLow = (chariot.origin.y + chariot.geometry.boundingBox!.min.y) * sc;
    for (const u of experimentals) {
      const a = buildAssembly(UNIT_MODELS[u.key], unitSize(u));
      const usc = (unitSize(u) * padFit(unitSize(u))) / Math.max(a.box.max.x - a.box.min.x, a.box.max.z - a.box.min.z);
      const top = pad[1] * sc + Math.max(0, -a.box.min.y * usc) + a.box.max.y * usc;
      expect(craneLow, u.key).toBeGreaterThan(top);
    }
    expect(USINE_GEANTE.hookY * sc).toBeGreaterThan(craneLow - 1);
  });
});

describe("unité plus grande que l'aire de montage", () => {
  it("y est montée plus petite et prend sa taille en sortant ; les autres sont montées à la leur", () => {
    const size = (key: string) => unitSize(data.units.find((u) => u.key === key)!);
    expect(size("star_cruiser") * padFit(size("star_cruiser"))).toBeCloseTo(PAD_MAX, 5);
    expect(experimentals.filter((u) => padFit(unitSize(u)) < 1).map((u) => u.key)).toEqual(["star_cruiser"]);
    const em: Emerging = { t0: 0, delay: 1, dur: 5, pts: [0, 0, 0, 10, 0, 0], egg: false, from: 0.7 };
    const at = (t: number, e = em) => emergePose(e, t, { x: 10, y: 5, z: 0 }, { x: 0, y: 0, z: 0, dir: 0, scale: 1, waiting: false })!.scale;
    const sizes = [0, 1, 2, 3.5, 5, 5.99].map((t) => at(t));
    expect(sizes[0]).toBe(0.7);
    expect(sizes[1]).toBe(0.7);
    for (let i = 2; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    expect(sizes[5]).toBeGreaterThan(0.99);
    expect(at(2, { ...em, from: undefined })).toBe(1);
  });
});

describe("chantiers montés pièce par pièce", () => {
  // bâtiments montés (render/entities/sites.ts) : pas les tapis, rails ni bras, au moins SITE_MIN_PIECES pièces
  const sites = data.buildings
    .filter((b) => BUILDING_MODELS[b.key] && b.cls !== BClass.Belt && b.cls !== BClass.Rail && b.cls !== BClass.Inserter)
    .map((b) => ({ b, a: buildAssembly(BUILDING_MODELS[b.key], buildingSize(b.w), true) }))
    .filter(({ a }) => a.n >= SITE_MIN_PIECES);
  const stage = (): PieceStage => ({ k: 0, frac: 0, start: 0, end: 0, total: 0, placed: 0 });

  it("dans une tranche de hauteur, les grosses pièces se posent avant les petites", () => {
    const whole = new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 8, 2));
    const small = box(0.1, 0.3);
    const big = new THREE.Box3(new THREE.Vector3(1, 0.2, -0.8), new THREE.Vector3(1.9, 0.9, 0.8));
    // usine géante : du milieu vers les bords ; chantier : la grosse pièce d'abord, même au bord
    expect(assemblyOrder([small, big], whole)).toEqual([0, 1]);
    expect(assemblyOrder([small, big], whole, true)).toEqual([1, 0]);
    // la hauteur passe toujours avant la taille
    expect(assemblyOrder([box(5, 7.9), small], whole, true)).toEqual([1, 0]);
  });

  it("les bâtiments des trois peuples ont leur chantier monté", () => {
    expect(sites.length).toBeGreaterThan(20);
    for (const race of [0, 1, 2]) expect(sites.some(({ b }) => (b.race ?? 0) === race), `peuple ${race}`).toBe(true);
  });

  it("rien n'est posé à 0 %, tout l'est à 100 %, et les pièces posées ne font que croître", () => {
    for (const { b, a } of sites) {
      const st = stage();
      expect(pieceStage(a, 0, st).placed, b.key).toBe(0);
      expect(st.start, b.key).toBe(0);
      expect(pieceStage(a, 1, st).placed, b.key).toBe(a.n);
      expect(st.end, b.key).toBe(st.total);
      let last = 0;
      for (let p = 0; p <= 1.0001; p += 0.005) {
        pieceStage(a, p, st);
        expect(st.placed, `${b.key} ${p}`).toBeGreaterThanOrEqual(last);
        last = st.placed;
      }
      // de bas en haut : le pied de chaque pièce n'est jamais dans une tranche plus basse que la précédente
      const h = a.box.max.y - a.box.min.y;
      // (pied recalculé depuis le centre et la demi-taille : une marge pour les arrondis en bord de tranche)
      const layer = (k: number, eps: number) => Math.max(0, Math.min(ASSEMBLY_LAYERS - 1, Math.floor(((a.centers[k * 3 + 1] - a.halves[k * 3 + 1] - a.box.min.y) / h) * ASSEMBLY_LAYERS + eps)));
      for (let k = 1; k < a.n; k++) expect(layer(k, 1e-3), `${b.key} ${k}`).toBeGreaterThanOrEqual(layer(k - 1, -1e-3));
    }
  });

  it("le nuanceur cache chaque sommet à 0 % et les montre tous à leur place à 100 %", () => {
    for (const { b, a } of sites) {
      const organic = b.race === RACE_SOUCHE;
      const { piece, poff } = siteAttributes(a, organic);
      const n = a.geo.getAttribute("position").count;
      expect(piece.length, b.key).toBe(n * 4);
      expect(poff.length, b.key).toBe(n * 3);
      // sommets en défaut (comparés comme toBe, par Object.is), relevés dans une boucle simple (un expect par sommet, sur les dizaines de milliers de
      // sommets des modèles Sculta, prend à lui seul plus d'une minute)
      const bad: string[] = [];
      const check = (ok: boolean, v: number, what: string) => {
        if (!ok && bad.length < 10) bad.push(`sommet ${v} : ${what}`);
      };
      for (let v = 0; v < n; v++) {
        const s = piece[v * 4];
        const e = piece[v * 4 + 1];
        check(Object.is(pieceDone(s, e, 0), 0), v, "visible à 0 %");
        check(Object.is(pieceDone(s, e, 1), 1), v, "pas fini à 100 %");
        check(Object.is(pieceArrival(pieceDone(s, e, 1)), 1), v, "pas à sa place à 100 %");
        // Souche : la pièce sort du sol ; sinon elle descend d'au-dessus de sa place
        check(Object.is(Math.sign(piece[v * 4 + 2]), organic ? -1 : 1), v, "sens d'arrivée");
        check(Object.is(piece[v * 4 + 3], organic ? 1 : 0), v, "drapeau organique");
      }
      // à mi-chemin : les pièces d'avant la pièce en cours sont toutes à leur place, celles d'après cachées
      const st = pieceStage(a, 0.5, stage());
      for (let v = 0; v < st.start; v++) check(Object.is(pieceArrival(pieceDone(piece[v * 4], piece[v * 4 + 1], 0.5)), 1), v, "pas à sa place à 50 %");
      for (let v = st.end; v < st.total; v++) check(Object.is(pieceDone(piece[v * 4], piece[v * 4 + 1], 0.5), 0), v, "visible trop tôt à 50 %");
      expect(bad, b.key).toEqual([]);
      // le chantier a la taille du bâtiment (même boîte que son modèle)
      const built = buildModel(BUILDING_MODELS[b.key], buildingSize(b.w));
      expect(a.box.max.y - a.box.min.y, b.key).toBeCloseTo(built.box.max.y - built.box.min.y, 1);
    }
  });
});
