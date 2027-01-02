// Composants des grandes unités au visualiseur (src/visualiseur/composants.ts, grandeUnite.ts, stand.ts) : on les détruit et on les
// répare, la souris les montre sur le modèle, ceux qui sont détruits brûlent et leurs armes se taisent au stand de tir.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { Sim, type GameData } from "@supreme/shared";
import { slotKey } from "../../../assets/models/legataires.ts";
import { UNIT_MODELS } from "../../../assets/models/units.ts";
import { AIM_NONE, partsTables } from "../src/game/composants.ts";
import { buildModel, unitSize, type BuiltModel } from "../src/models/generator.ts";
import { EVERYTHING, shownParts, type ShownParts } from "../src/visualiseur/composants.ts";
import { codeAt, partAtRest, shownUnit, slabPoint, type ShownUnit } from "../src/visualiseur/grandeUnite.ts";
import { Stand, type StandGun } from "../src/visualiseur/stand.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const kindOf = (key: string) => data.units.findIndex((u) => u.key === key);
const partsFor = (key: string): ShownParts => shownParts(data, kindOf(key))!;
/** Grandes unités (la Cité en vol a le modèle et la table de la Cité posée). */
const BIG = partsTables(data).flatMap((t, kind) => (t && data.units[kind].key !== "cite_vol" ? [data.units[kind].key] : []));
/** Les deux bâtiments de la Cité au stand : tourelle de défense de la dalle 1, batterie antiaérienne de la dalle 6. */
const atStand = () => [{ slot: 0, kind: 2, gone: false }, { slot: 5, kind: 6, gone: false }];

const BUILT = new Map<string, BuiltModel>();
function unitOf(key: string, parts = partsFor(key)): ShownUnit {
  const size = unitSize(data.units[kindOf(key)]);
  let built = BUILT.get(key);
  if (!built) BUILT.set(key, (built = buildModel(UNIT_MODELS[key], size)));
  const s = built.box.getSize(new THREE.Vector3());
  return shownUnit(parts, key, built, size / Math.max(s.x, s.z));
}

describe("composants au visualiseur", () => {
  it("une unité ordinaire n'en a pas ; une grande les a tous en service, avec les points de vie d'une unité neuve", () => {
    expect(shownParts(data, kindOf("light_tank"))).toBeNull();
    for (const key of BIG) {
      const parts = partsFor(key);
      const v = parts.view(AIM_NONE);
      expect([v.up, parts.broken, parts.stands(EVERYTHING)], key).toEqual([v.n, false, true]);
      expect(v.bars[0], key).toMatchObject({ hp: data.units[kindOf(key)].hp, max: data.units[kindOf(key)].hp });
      expect(v.bars[1].hp, key).toBe(v.bars[1].max);
    }
  });

  it("se détruisent et se réparent un par un, par sorte, par groupe ou tous ensemble", () => {
    for (const key of BIG) {
      const parts = partsFor(key);
      const { t } = parts;
      const own = parts.covered(EVERYTHING).ranks;
      for (const k of own) {
        const code = t.codes[k];
        expect(parts.set(code, true).ranks, `${key} ${t.names[k]}`).toEqual([k]);
        expect([parts.down, parts.stands(code), parts.broken, parts.label(code)], key).toEqual([2 ** k, false, true, `${t.names[k]} : hors service`]);
        expect(parts.view(AIM_NONE).up, key).toBe(own.length - 1);
        expect(parts.set(code, true).ranks, key).toEqual([]);
        parts.set(code, false);
        expect([parts.down, parts.label(code)], key).toEqual([0, t.names[k]]);
      }
      parts.set(t.aimArms, true);
      const armed = own.filter((k) => k < t.arms);
      expect([parts.down, parts.stands(t.aimArms)], key).toEqual([armed.reduce((n, k) => n + 2 ** k, 0), false]);
      // (le reste seulement : ce qui l'était déjà n'explose pas de nouveau)
      expect(parts.set(EVERYTHING, true).ranks, key).toEqual(own.filter((k) => k >= t.arms));
      const v = parts.view(AIM_NONE);
      expect([v.up, v.bars[1].hp], key).toEqual([0, 0]);
      parts.set(EVERYTHING, false);
      expect([parts.down, parts.broken], key).toEqual([0, false]);
    }
  });

  it("le pied du cadre dit ce qu'on perd avec ce qui est choisi, et rien quand rien ne l'est", () => {
    const parts = partsFor("l_amiral");
    const { t } = parts;
    const engine = t.kinds.findIndex((k) => k.role === "drive");
    expect(parts.text(AIM_NONE)).toBe("");
    expect(parts.label(AIM_NONE)).toBe("");
    const one = t.codes[t.parts.findIndex(([kind]) => kind === engine)];
    expect(parts.text(one)).toContain(t.kinds[engine].lost);
    // (pas d'adversaire ici : la bulle ne parle pas de tirs)
    expect(parts.text(one)).not.toContain("Clic");
    expect(parts.text(t.aimKind + engine)).toContain(t.kinds[engine].plural);
    expect(parts.text(t.aimArms)).toBe(`Armes : ${t.arms} sur ${t.arms} en service.`);
    expect(parts.label(t.aimArms)).toBe("");
  });

  it("Cité : les bâtiments de dalle montrés au stand sont dans la liste, et la dalle reste vide quand on les détruit", () => {
    const parts = partsFor("cite");
    const { t } = parts;
    const rows = () => parts.view(AIM_NONE).groups.flatMap((g) => g.rows).filter((r) => r.slab);
    expect(rows()).toEqual([]);
    expect(parts.has(t.aimSlab)).toBe(false);
    parts.slabs = atStand();
    expect(rows().map((r) => r.code)).toEqual([t.aimSlabs + 2, t.aimSlabs + 6]);
    expect(parts.view(AIM_NONE).bars[2]).toMatchObject({ hp: 6000, max: 6000 });
    expect(parts.label(t.aimSlab)).toBe("Tourelle (dalle 1)");
    expect(parts.set(t.aimSlab, true)).toMatchObject({ ranks: [], slabs: [{ slot: 0 }] });
    expect(rows().map((r) => r.code)).toEqual([t.aimSlabs + 6]);
    expect([parts.has(t.aimSlab), parts.stands(t.aimSlab), parts.text(t.aimSlab)]).toEqual([true, false, "Tourelle (dalle 1) : la dalle est vide."]);
    parts.set(EVERYTHING, false);
    expect(rows().length).toBe(2);
  });
});

describe("composants montrés par la souris au visualiseur", () => {
  const W = 1000, H = 800;
  const P = new THREE.Vector3();
  /** Caméra de la page, à `dist` cases de l'unité, tournée de `yaw`. */
  function eye(dist: number, yaw: number): THREE.PerspectiveCamera {
    const camera = new THREE.PerspectiveCamera(35, W / H, 0.01, 5000);
    camera.position.set(dist * 0.6 * Math.sin(yaw), dist * 0.8, dist * 0.6 * Math.cos(yaw));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
  }
  const at = (u: ShownUnit, camera: THREE.PerspectiveCamera, p: THREE.Vector3) => {
    p.project(camera);
    return codeAt(u, camera, ((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H, W, H);
  };

  it("chaque composant se montre, en service ou détruit, le haut du corps de face ou tourné", () => {
    for (const key of BIG) {
      const u = unitOf(key);
      const size = unitSize(data.units[kindOf(key)]);
      for (const torso of [0, 0.7]) {
        u.torso = torso;
        for (const lost of [false, true]) {
          u.parts.set(EVERYTHING, lost);
          const eyes = Array.from({ length: 8 }, (_, i) => eye(size * 2.2, (i * Math.PI) / 4));
          const hidden = u.parts.covered(EVERYTHING).ranks.filter((k) => !eyes.some((c) => at(u, c, partAtRest(u, k, P)) === u.parts.t.codes[k]));
          expect(hidden.map((k) => u.parts.t.names[k]), `${key} ${torso} ${lost}`).toEqual([]);
        }
      }
    }
  });

  it("rien à côté du modèle ; un bâtiment de dalle de la Cité, debout ou non", () => {
    const u = unitOf("cite");
    u.parts.slabs = atStand();
    const size = unitSize(data.units[kindOf("cite")]);
    const camera = eye(size * 2.2, 0);
    expect(codeAt(u, camera, 2, 2, W, H)).toBe(AIM_NONE);
    for (const s of u.parts.slabs) {
      expect(at(u, camera, slabPoint(u, s.slot, P))).toBe(u.parts.t.aimSlab + s.slot);
      s.gone = true;
      expect(at(u, camera, slabPoint(u, s.slot, P))).toBe(u.parts.t.aimSlab + s.slot);
    }
  });
});

describe("composants au stand de tir", () => {
  const camera = new THREE.PerspectiveCamera();
  /** Stand qui montre l'unité `key`, armée de `guns`, et le nombre de tirs et d'anneaux. */
  function stage(key: string, guns: StandGun[] = data.units[kindOf(key)].weapons, parts = partsFor(key)) {
    const stand = new Stand(data);
    const u = unitOf(key, parts);
    stand.silent = (g) => parts.silent(g);
    stand.show(u);
    stand.setWeapons(guns, kindOf(key));
    const shots = { n: 0 };
    stand.onFire = () => shots.n++;
    const meshes = stand.group.children[0].children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
    const run = (secs: number) => {
      shots.n = 0;
      for (let t = 0; t < secs; t += 1 / 30) stand.update(1 / 30, camera);
      return shots.n;
    };
    return { stand, u, parts, run, rings: meshes[5], effects: () => (stand as unknown as { fx: { count: number } }).fx.count };
  }

  it("les composants détruits brûlent et ceux qu'on désigne s'entourent, même sans tirer ; tout s'éteint avec un autre modèle", () => {
    for (const key of BIG) {
      const { stand, u, parts, run, rings, effects } = stage(key);
      const { t } = parts;
      run(0.5);
      expect([stand.group.visible, rings.count, effects()], key).toEqual([true, 0, 0]);
      u.aims = [t.aimArms, AIM_NONE];
      parts.set(EVERYTHING, true);
      run(1.5);
      // (un composant détruit s'entoure aussi)
      expect(rings.count, key).toBe(parts.covered(t.aimArms).ranks.length);
      expect(effects(), key).toBeGreaterThan(0);
      const m = new THREE.Matrix4();
      rings.getMatrixAt(0, m);
      const first = new THREE.Vector3().setFromMatrixPosition(m).add(stand.group.children[0].position);
      expect(first.distanceTo(partAtRest(u, parts.covered(t.aimArms).ranks[0], new THREE.Vector3())), key).toBeLessThan(1e-3);
      stand.show(null);
      expect([stand.group.visible, effects()], key).toEqual([false, 0]);
    }
  });

  it("une arme détruite se tait, les autres tirent encore ; réparée, elle tire de nouveau", () => {
    const { stand, parts, run } = stage("star_cruiser");
    const { t } = parts;
    stand.setDist(10);
    stand.setOn(true);
    const all = run(6);
    expect([stand.firing() > 1, stand.disarmed()]).toEqual([true, false]);
    parts.set(t.codes[0], true);
    const fewer = run(6);
    expect(fewer).toBeGreaterThan(0);
    expect(fewer).toBeLessThan(all);
    parts.set(t.aimArms, true);
    expect([run(6), stand.firing(), stand.disarmed()]).toEqual([0, 0, true]);
    parts.set(t.aimArms, false);
    expect(run(6)).toBeGreaterThan(fewer);
  });

  it("les drones se taisent avec leur forge, une tourelle de dalle avec son bâtiment", () => {
    const amiral = data.units[kindOf("l_amiral")];
    const wi = data.weapons.findIndex((w) => w.drone);
    const [, salvo, range, cooldown, hp] = amiral.droneBay!;
    const drones = stage("l_amiral", [{ wi, w: { ...data.weapons[wi], salvo, range, cooldown }, hp }]);
    drones.stand.setDist(10);
    drones.stand.setOn(true);
    expect(drones.run(4)).toBeGreaterThan(0);
    const forge = drones.parts.t.kinds.findIndex((k) => k.role === "forge");
    drones.parts.set(drones.parts.t.aimKind + forge, true);
    expect(drones.run(4)).toBe(0);

    const cite = partsFor("cite");
    cite.slabs = atStand();
    const gun = data.citeGuns!.slab[1][0];
    const slab = stage("cite", [{ wi: gun, w: data.weapons[gun], at: [0, 2, 200], slab: 0 }], cite);
    slab.stand.setDist(10);
    slab.stand.setOn(true);
    expect(slab.run(4)).toBeGreaterThan(0);
    cite.set(cite.t.aimSlab, true);
    expect(slab.run(4)).toBe(0);
  });

  it("les pièces des deux bâtiments de la Cité au stand existent dans son modèle", () => {
    const names = unitOf("cite").model.built.pivots.map((p) => p.name);
    for (const s of atStand()) expect(names.some((n) => n.startsWith(`si:${slotKey(s.slot + 1, s.kind)}#`)), slotKey(s.slot + 1, s.kind)).toBe(true);
  });
});
