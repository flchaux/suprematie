// Stand de tir du visualiseur : tirs créés comme dans la simulation (combat::fire) et dessinés par la passe des
// projectiles du jeu.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Sim, PROJ_WORDS, DRONE_BOUNCE, projShooter, type GameData } from "@supreme/shared";
import * as THREE from "three/webgpu";
import { fireWeapon, inReach, airOnly, writeShots, SPECIAL_BEAM, TILE, FACE_FORWARD } from "../src/visualiseur/shots.ts";
import { Stand, bounceShot, gunsOf, type StandGun } from "../src/visualiseur/stand.ts";

const sim = await Sim.load(readFileSync(new URL("../public/sim.wasm", import.meta.url)));
const data = JSON.parse(sim.dataJson()) as GameData;
const unit = (key: string) => data.units.find((u) => u.key === key)!;
const half = () => 0.5;

describe("stand de tir : tirs", () => {
  it("durée de vol d'après la vitesse de l'arme, un tick de plus par projectile de la salve", () => {
    // canon du commandant : 40 cases/s, soit 512/256 de case par tick ; 20 cases : 10 ticks
    const [p] = fireWeapon(data.weapons[0], 0, 0, 0, 0, 20 * TILE, 0, half);
    expect([p.total, p.special, p.tx, p.ty]).toEqual([10, 0, 0, 20 * TILE]);
    const salvo = fireWeapon(data.weapons[46], 46, 0, 0, 0, 30 * TILE, 0, Math.random);
    expect(salvo.length).toBe(16);
    // dispersion : chaque roquette dans le carré de 900/256 de case autour du point visé
    for (const r of salvo) expect(Math.max(Math.abs(r.tx), Math.abs(r.ty - 30 * TILE))).toBeLessThanOrEqual(900);
    expect(new Set(salvo.map((r) => r.tx)).size).toBeGreaterThan(1);
  });

  it("rayon prolongé : un seul tir qui dure `sustain` ticks ; morsure : aucun projectile", () => {
    const wi = unit("colossus").weapons.find((w) => data.weapons[w].sustain > 0)!;
    const shots = fireWeapon(data.weapons[wi], wi, 0, 0, 0, 10 * TILE, 0, half);
    expect(shots.map((s) => [s.special, s.total])).toEqual([[SPECIAL_BEAM, data.weapons[wi].sustain]]);
    expect(fireWeapon(data.weapons[56], 56, 0, 0, 0, TILE, 0, half)).toEqual([]);
  });

  it("portée : minimale contre le sol seulement", () => {
    const art = data.weapons[5];
    expect([inReach(art, 5), inReach(art, 20), inReach(art, 40)]).toEqual([false, true, false]);
    expect(airOnly(data.weapons[6])).toBe(true);
    expect(airOnly(data.weapons[0])).toBe(false);
  });

  it("écrit les mots du tampon de rendu comme sim/src/render.rs", () => {
    const buf = new Int32Array(PROJ_WORDS * 2);
    const n = writeShots([{ x0: 1, y0: 2, tx: 3, ty: 4, t: 5, total: 60, weapon: 28, special: 3, h0: 0, h1: 768, shooter: 31 }], buf, PROJ_WORDS);
    expect(n).toBe(1);
    expect([...buf.slice(0, PROJ_WORDS)]).toEqual([1, 2, 3, 4, 5 | (60 << 16), 28 | (3 << 16) | (32 << 24), 768 << 16, FACE_FORWARD << 16]);
    expect(projShooter(buf[5])).toBe(31);
  });
});

describe("stand de tir : rendu", () => {
  const camera = new THREE.PerspectiveCamera();
  /** fait tirer les armes de l'unité `key` à `d` cases pendant `secs` secondes ; nombre max d'instances de chaque maillage */
  function run(weapons: StandGun[], d: number, secs: number) {
    const stand = new Stand(data);
    stand.setWeapons(weapons);
    stand.setDist(d);
    stand.setOn(true);
    let fired = 0;
    let hits = 0;
    stand.onFire = () => fired++;
    stand.onHit = () => hits++;
    const inner = stand.group.children[0];
    const meshes = inner.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
    const peak = meshes.map(() => 0);
    for (let t = 0; t < secs; t += 1 / 30) {
      stand.update(1 / 30, camera);
      meshes.forEach((m, i) => (peak[i] = Math.max(peak[i], m.count)));
    }
    // ordre des maillages : lueurs, gouttes, ogives, cœur et halo des rayons
    return { fired, hits, glow: peak[0], drops: peak[1], slugs: peak[2], beams: peak[3] };
  }

  it("une seule arme choisie : ses canons gardent leur rang, donc leur affût (vaisseau amiral)", () => {
    const { weapons } = unit("l_amiral");
    const aa = weapons[weapons.length - 1];
    const stand = new Stand(data);
    stand.setWeapons(gunsOf(data, weapons, aa), data.units.indexOf(unit("l_amiral")));
    stand.setDist(20);
    stand.setOn(true);
    const seen = new Set<number>();
    for (let t = 0; t < 4; t += 1 / 30) {
      stand.update(1 / 30, camera);
      for (const s of stand["shots"]) seen.add(s.gun!);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(weapons.flatMap((w, i) => (w === aa ? [i] : [])));
  });

  it("drones des Anciens : la soute du croiseur et de l'amiral (data_json), tirée à la cadence de la simulation", () => {
    expect(unit("l_prisme").droneBay).toEqual([6, 1, 30, 10, 1200]);
    expect(unit("l_amiral").droneBay).toEqual([24, 1, 52, 10, 1200]);
    expect(unit("l_lame").droneBay?.[0]).toBe(2);
    expect(unit("cite").droneBay?.[2]).toBe(45);
    expect(data.units[0].droneBay ?? null).toBeNull();
    const wi = data.weapons.findIndex((w) => w.drone);
    expect(unit("l_prisme").weapons).not.toContain(wi);
    expect(data.weapons[wi].aoe).toBe(0);
    // un drone toutes les 0,5 s (le premier après 0,15 s) : en 3 s, six drones ; chacun a 1 200 PV et perd ses 400
    // dégâts à chaque contact (la cible du stand ne meurt pas) : trois contacts par drone (16 cases par seconde : 0,6 s
    // jusqu'à la cible à 10 cases, 0,25 s par rebond de 4 cases) : l'avant-dernier, parti à 2,15 s, n'en fait qu'un
    // (à 2,75 s ; le suivant tombe à 3 s, hors de l'essai), et le dernier, parti à 2,65 s, n'arrive pas avant 3 s
    const [n, salvo, range, period, hp] = unit("l_prisme").droneBay!;
    expect(n).toBe(6);
    expect(data.weapons[wi].speed).toBe(16);
    const drone = { wi, w: { ...data.weapons[wi], salvo, range, cooldown: period }, hp };
    const r = run([drone], 10, 3);
    expect(r.fired).toBe(6);
    expect(r.hits).toBe(4 * 3 + 1);
    expect(r.glow).toBeGreaterThan(0);
  });

  it("drone qui repart : du point d'impact, vers un point à côté de la cible, puis de nouveau la cible", () => {
    const wi = data.weapons.findIndex((w) => w.drone);
    const w = data.weapons[wi];
    const [p] = fireWeapon(w, wi, 0, 0, 0, 20 * TILE, 0, half, 3);
    const a = bounceShot(w, p, 800, 0);
    expect([a.x0, a.y0, a.ty, a.t, a.hp, a.gun]).toEqual([0, 20 * TILE, 20 * TILE, 0, 800, DRONE_BOUNCE]);
    expect(Math.abs(a.tx)).toBe(4 * TILE);
    const b = bounceShot(w, { ...a, t: a.total }, 400, 0);
    expect([b.x0, b.tx, b.ty]).toEqual([a.tx, 0, 20 * TILE]);
  });

  it("roquettes : ogives en vol puis explosions à l'impact", () => {
    const r = run([46], 25, 4);
    expect(r.fired).toBeGreaterThan(0);
    expect(r.slugs).toBeGreaterThanOrEqual(8);
    expect(r.hits).toBeGreaterThanOrEqual(16);
  });

  it("double laser de la tourelle laser : deux rayons à la fois", () => {
    const r = run([data.buildings.find((b) => b.key === "laser_turret")!.weapon], 15, 3);
    expect(r.beams).toBeGreaterThanOrEqual(2);
  });

  it("colosse : le rayon du laser et les balles de la sulfateuse, qui accélère", () => {
    const r = run(unit("colossus").weapons, 15, 3);
    expect(r.beams).toBeGreaterThanOrEqual(1);
    expect(r.slugs).toBeGreaterThanOrEqual(1);
    // lancée : 4 s de tir pour passer d'un tir toutes les 0,8 s à dix par seconde ; en 6 s, bien plus que 6 / 0,8
    const gatling = unit("colossus").weapons.find((wi) => data.weapons[wi].spin)!;
    expect(run([gatling], 15, 6).fired).toBeGreaterThan(25);
    expect(run([gatling], 15, 1).fired).toBeLessThanOrEqual(2);
  });

  it("araignée de siège : le rayon part de la bouche de son long canon, pas du centre", () => {
    const stand = new Stand(data);
    stand.setWeapons([unit("spider").weapons[0]]);
    stand.setDist(20);
    stand.setOn(true);
    const inner = stand.group.children[0];
    const core = inner.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)[3];
    for (let i = 0; i < 20 && core.count === 0; i++) stand.update(1 / 20, camera);
    expect(core.count).toBe(1);
    const m = new THREE.Matrix4();
    core.getMatrixAt(0, m);
    const a = new THREE.Vector3().setFromMatrixPosition(m).add(inner.position);
    // le tireur est à l'origine, la cible devant lui (+z) : la bouche est loin devant le centre et en hauteur
    expect(Math.abs(a.x)).toBeLessThan(0.01);
    expect(a.z).toBeGreaterThan(2);
    expect(a.y).toBeGreaterThan(1.5);
  });

  it("plasma : gouttes ; hors de portée : aucun tir", () => {
    expect(run([1], 20, 2).drops).toBeGreaterThan(0);
    const far = run([1], 40, 2);
    expect([far.fired, far.drops]).toEqual([0, 0]);
  });
});
