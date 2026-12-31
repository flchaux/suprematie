// Feu : foyers des bâtiments et des unités endommagés (places fixes, allumés un à un selon les dégâts), foyers
// laissés par les destructions, réserve des flammes.
import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { Effects, FLAME_AT, hearthAt, hearthCount, hearthSpot } from "../src/render/effects.ts";
import { ParticlePool } from "../src/render/fxPools.ts";
import type { MapData } from "../src/render/terrain.ts";

function flatMap(water = 0, height = 40): MapData {
  return { w: 64, h: 64, waterLevel: water, heights: new Uint8Array(64 * 64).fill(height), starts: [], spots: [], biomes: new Uint8Array(0) } as unknown as MapData;
}
const camera = new THREE.PerspectiveCamera();
/** fait vivre un incendie `secs` secondes à 30 images par seconde ; rend ce qui brûle, en moyenne par image (tout est tiré
 * au hasard : à un instant donné, il arrive une fois sur huit qu'aucune lueur ne soit en vie) */
function burn(fx: Effects, secs: number, damage: number, r = 1.5): { flames: number; fire: number; glow: number } {
  const sum = { flames: 0, fire: 0, glow: 0 };
  let n = 0;
  for (let t = 0; t < secs; t += 1 / 30, n++) {
    fx.burning(1234, 32, 3.2, 32, 2, r, damage, 1 / 30);
    fx.update(1 / 30, camera);
    sum.flames += fx.flames.n;
    sum.fire += fx.fire.n;
    sum.glow += fx.glow.mesh.count;
  }
  return { flames: sum.flames / n, fire: sum.fire / n, glow: sum.glow / n };
}

describe("foyers d'une entité endommagée", () => {
  it("plus l'entité est large, plus elle a de foyers (2 à 5), allumés à des seuils croissants sous 1", () => {
    expect(hearthCount(0.4)).toBe(2);
    expect(hearthCount(1.5)).toBe(3);
    expect(hearthCount(6)).toBe(5);
    for (const n of [2, 3, 5]) {
      expect(hearthAt(0, n)).toBe(FLAME_AT);
      for (let k = 1; k < n; k++) expect(hearthAt(k, n)).toBeGreaterThan(hearthAt(k - 1, n));
      expect(hearthAt(n - 1, n)).toBeLessThan(0.95);
    }
  });

  it("chaque foyer a sa place, toujours la même, dans l'emprise et sous le sommet du modèle", () => {
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    for (const seed of [1, 77, 4096, 123456, 0x7fffffff]) {
      const seen = new Set<string>();
      for (let k = 0; k < 5; k++) {
        hearthSpot(seed, k, a);
        hearthSpot(seed, k, b);
        expect(a).toEqual(b);
        expect(Math.hypot(a[0], a[1])).toBeLessThanOrEqual(0.66);
        expect(a[2]).toBeGreaterThan(0.5);
        expect(a[2]).toBeLessThanOrEqual(0.9);
        // le premier au centre, les autres écartés
        if (k === 0) expect(Math.hypot(a[0], a[1])).toBeLessThan(0.16);
        else expect(Math.hypot(a[0], a[1])).toBeGreaterThan(0.29);
        seen.add(`${a[0].toFixed(3)},${a[1].toFixed(3)}`);
      }
      expect(seen.size).toBe(5);
    }
    // deux entités n'ont pas leurs foyers aux mêmes places
    hearthSpot(10, 1, a);
    hearthSpot(11, 1, b);
    expect(a).not.toEqual(b);
  });

  it("peu de dégâts : de la fumée, pas de flamme ni de lueur au sol", () => {
    const fx = new Effects(flatMap());
    burn(fx, 3, FLAME_AT * 0.6);
    expect(fx.smoke.n).toBeGreaterThan(0);
    expect(fx.flames.n).toBe(0);
    expect(fx.glow.mesh.count).toBe(0);
  });

  it("les flammes, les braises et la lueur viennent avec les dégâts, et le feu grossit", () => {
    const low = burn(new Effects(flatMap()), 3, FLAME_AT + 0.05);
    expect(low.flames).toBeGreaterThan(0);
    expect(low.glow).toBeGreaterThan(0);
    const fx = new Effects(flatMap());
    const high = burn(fx, 3, 1);
    expect(high.flames).toBeGreaterThan(low.flames * 2);
    expect(high.fire).toBeGreaterThan(low.fire);
    // borné : une entité près d'être détruite ne vide pas les réserves
    expect(fx.flames.n).toBeLessThan(80);
    expect(fx.smoke.n).toBeLessThan(80);
  });

  it("très grande unité : les foyers brûlent aux places données, un à un selon les dégâts", () => {
    // quatre places à dix cases les unes des autres, loin du centre
    const spots = Float32Array.from([22, 20, 22, 42, 21, 22, 22, 22, 42, 42, 23, 42]);
    const lit = (damage: number): number[] => {
      const fx = new Effects(flatMap());
      const seen = new Set<number>();
      const spawn = fx.flames.spawn.bind(fx.flames);
      fx.flames.spawn = (o) => {
        const k = [0, 1, 2, 3].find((i) => Math.hypot(o.x - spots[i * 3], o.z - spots[i * 3 + 2]) < 2 && Math.abs(o.y - spots[i * 3 + 1]) < 2);
        expect(k).toBeDefined();
        seen.add(k!);
        spawn(o);
      };
      for (let t = 0; t < 2; t += 1 / 30) fx.burning(6, 32, 18, 32, 9, 11, damage, 1 / 30, spots);
      return [...seen].sort();
    };
    // (l'identifiant 6 commence par la troisième place)
    expect(lit(FLAME_AT + 0.02)).toEqual([2]);
    expect(lit(1)).toEqual([0, 1, 2, 3]);
  });

  it("en pause (pas de temps nul) ou hors de la zone vue, rien n'est créé", () => {
    const fx = new Effects(flatMap());
    for (let i = 0; i < 200; i++) fx.burning(5, 32, 3.2, 32, 2, 1.5, 1, 0);
    fx.view = [0, 0, 10, 10];
    for (let i = 0; i < 200; i++) fx.burning(5, 32, 3.2, 32, 2, 1.5, 1, 1 / 30);
    expect(fx.count).toBe(0);
  });

  it("qualité réduite : moins de flammes", () => {
    const full = burn(new Effects(flatMap()), 4, 1);
    const fx = new Effects(flatMap());
    fx.quality = 0.4;
    const reduced = burn(fx, 4, 1);
    expect(reduced.flames).toBeLessThan(full.flames * 0.7);
    expect(reduced.flames).toBeGreaterThan(0);
  });
});

describe("foyers laissés par une destruction", () => {
  const step = (fx: Effects, secs: number) => {
    for (let t = 0; t < secs; t += 1 / 30) fx.update(1 / 30, camera);
  };

  it("une unité détruite brûle un moment, puis fume, puis plus rien", () => {
    const fx = new Effects(flatMap());
    fx.wreckage(32, 32, 1.2, new THREE.Color(1, 0, 0), false);
    step(fx, 2);
    expect(fx.flames.n).toBeGreaterThan(0);
    // au plus 10 + 3 × 1,2 s de feu, dont le dernier tiers en fumée seule
    step(fx, 13);
    expect(fx.flames.n).toBe(0);
    step(fx, 8);
    expect(fx.smoke.n).toBe(0);
  });

  it("un bâtiment détruit laisse plusieurs foyers ; rien pour un appareil abattu en vol, un organisme ou une épave sous l'eau", () => {
    const b = new Effects(flatMap());
    b.wreckage(32, 32, 4, new THREE.Color(), true);
    const u = new Effects(flatMap());
    u.wreckage(32, 32, 1, new THREE.Color(), false);
    step(b, 1.5);
    step(u, 1.5);
    expect(b.flames.n).toBeGreaterThan(u.flames.n);
    const organism = new Effects(flatMap());
    organism.wreckage(32, 32, 1.2, new THREE.Color(), false, 0, false);
    const sunk = new Effects(flatMap(200));
    sunk.wreckage(32, 32, 1.2, new THREE.Color(), false);
    for (const fx of [organism, sunk]) {
      step(fx, 1.5);
      expect(fx.flames.n).toBe(0);
    }
    // carte sèche : pas d'eau, le feu prend même au point le plus bas
    const dry = new Effects(flatMap(0, 0));
    dry.wreckage(32, 32, 1.2, new THREE.Color(), false);
    step(dry, 1.5);
    expect(dry.flames.n).toBeGreaterThan(0);
    const air = new Effects(flatMap());
    air.wreckage(32, 32, 1.2, new THREE.Color(), false, 6);
    step(air, 1.5);
    expect(air.flames.n).toBe(0);
  });

  it("un foyer noté hors de la zone vue brûle quand la caméra y revient", () => {
    const fx = new Effects(flatMap());
    fx.view = [0, 0, 8, 8];
    fx.wreckage(40, 40, 3, new THREE.Color(), true);
    step(fx, 1);
    expect(fx.flames.n).toBe(0);
    fx.view = [30, 30, 50, 50];
    step(fx, 1);
    expect(fx.flames.n).toBeGreaterThan(0);
  });
});

describe("lance-flammes et explosions", () => {
  it("le jet de feu part de la bouche et atteint le bout du rayon", () => {
    const fx = new Effects(flatMap());
    for (let t = 0; t < 1; t += 1 / 30) {
      fx.beam(20, 4, 32, 26, 4, 32, 10, 1 / 30, 1);
      fx.update(1 / 30, camera);
    }
    expect(fx.flames.n).toBeGreaterThan(8);
    let minX = Infinity;
    let maxX = -Infinity;
    const p = fx.flames;
    for (let i = 0; i < p.max; i++) {
      if (!p.alive[i]) continue;
      minX = Math.min(minX, p.f[i * ParticlePool.S]);
      maxX = Math.max(maxX, p.f[i * ParticlePool.S]);
    }
    expect(minX).toBeLessThan(22.5);
    expect(maxX).toBeGreaterThan(24.5);
    expect(maxX).toBeLessThan(27.5);
  });

  it("le jet est fourni (bouffées et langues), et son débit suit la montée du tir", () => {
    const jet = (k: number): number => {
      const fx = new Effects(flatMap());
      for (let t = 0; t < 1; t += 1 / 30) {
        fx.beam(20, 4, 32, 26, 4, 32, 10, 1 / 30, 1, k);
        fx.update(1 / 30, camera);
      }
      return fx.flames.n;
    };
    const full = jet(1);
    expect(full).toBeGreaterThan(30);
    expect(full).toBeLessThan(90);
    expect(jet(0.33)).toBeLessThan(full * 0.6);
  });

  it("une explosion fait ses boules de feu dans la réserve des flammes", () => {
    const fx = new Effects(flatMap());
    fx.explosion(32, 32, 2, 1);
    expect(fx.flames.n).toBeGreaterThan(3);
  });
});
