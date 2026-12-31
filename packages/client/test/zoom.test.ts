// Zoom fluide de la caméra (game/zoom.ts) : approche exponentielle indépendante du nombre d'images par seconde, bornes,
// pas de molette proportionnels, seuil de la vue stratégique reculé (260 → 360 cases) et zone des ombres qui suit.
import { describe, it, expect } from "vitest";
import { DEFAULT_ICON_DISTANCE, KEY_FACTOR, MIN_DISTANCE, SmoothZoom, ZOOM_TAU, approach, iconDistanceSetting, maxDistance, wheelFactor } from "../src/game/zoom.ts";
import { shadowHalf } from "../src/render/gfx.ts";

/** Distance après `seconds` secondes de zoom vers `goal`, à `fps` images par seconde. */
function run(from: number, goal: number, seconds: number, fps: number): number {
  const z = new SmoothZoom();
  z.push(from, goal / from, MIN_DISTANCE, 1e6, null);
  let d = from;
  for (let i = 0; i < Math.round(seconds * fps); i++) d = z.step(d, 1 / fps) ?? d;
  return d;
}

describe("zoom fluide", () => {
  it("glisse vers la distance visée au lieu de sauter", () => {
    const z = new SmoothZoom();
    z.push(100, wheelFactor(100), MIN_DISTANCE, 640, null);
    const goal = z.goal!;
    expect(goal).toBeGreaterThan(100);
    const d = z.step(100, 1 / 60)!;
    // une image plus tard : en chemin, ni sur place ni arrivée
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(goal);
  });

  it("ne dépend pas du nombre d'images par seconde", () => {
    for (const t of [1 / 30, 0.1, 0.3]) {
      const a = run(100, 200, t, 30);
      const b = run(100, 200, t, 60);
      const c = run(100, 200, t, 240);
      expect(Math.abs(Math.log(a / b))).toBeLessThan(1e-6);
      expect(Math.abs(Math.log(b / c))).toBeLessThan(1e-6);
    }
    // deux demi-pas valent un pas
    expect(approach(approach(50, 300, 0.02), 300, 0.02)).toBeCloseTo(approach(50, 300, 0.04), 9);
  });

  it("reste réactif : 95 % du chemin (en rapport) en moins d'un quart de seconde, arrivé en moins d'une seconde", () => {
    const d = run(100, 200, 0.25, 60);
    expect(Math.log(d / 100) / Math.log(2)).toBeGreaterThan(0.95);
    expect(3 * ZOOM_TAU).toBeLessThanOrEqual(0.25);
    const z = new SmoothZoom();
    z.push(100, 2, MIN_DISTANCE, 1e6, null);
    let cur = 100;
    for (let i = 0; i < 60; i++) cur = z.step(cur, 1 / 60) ?? cur;
    expect(cur).toBe(200);
    expect(z.goal).toBeNull();
  });

  it("borne la distance visée : ni sous le minimum, ni au-delà de la carte entière, même en tournant la molette sans fin", () => {
    const max = maxDistance(512);
    const z = new SmoothZoom();
    for (let i = 0; i < 100; i++) z.push(300, wheelFactor(120), MIN_DISTANCE, max, null);
    expect(z.goal).toBe(max);
    // aussitôt dans l'autre sens : pas de réserve cachée au-delà du maximum
    z.push(300, 1 / wheelFactor(120), MIN_DISTANCE, max, null);
    expect(z.goal).toBeLessThan(max);
    for (let i = 0; i < 100; i++) z.push(300, wheelFactor(-120), MIN_DISTANCE, max, null);
    expect(z.goal).toBe(MIN_DISTANCE);
  });

  it("les crans s'additionnent pendant le glissement, depuis la distance visée", () => {
    const z = new SmoothZoom();
    z.push(100, 1.2, MIN_DISTANCE, 1e6, null);
    const d = z.step(100, 1 / 60)!;
    z.push(d, 1.2, MIN_DISTANCE, 1e6, null);
    expect(z.goal).toBeCloseTo(144, 9);
  });

  it("une distance posée d'ailleurs (marque-page, scénario) annule le zoom en cours", () => {
    const z = new SmoothZoom();
    z.push(100, 2, MIN_DISTANCE, 1e6, null);
    z.step(100, 1 / 60);
    expect(z.step(40, 1 / 60)).toBeNull();
    expect(z.goal).toBeNull();
    // le cran suivant repart de la nouvelle distance
    z.push(40, 1.5, MIN_DISTANCE, 1e6, null);
    expect(z.goal).toBeCloseTo(60, 9);
  });

  it("pas de molette proportionnels au défilement, plus petits qu'avant (×1,28 le cran de souris), plafonnés", () => {
    // cran de souris (100 px) : ×1,22 au lieu de ×1,28
    expect(wheelFactor(100)).toBeCloseTo(Math.exp(0.2), 9);
    expect(wheelFactor(100)).toBeLessThan(1.25);
    expect(wheelFactor(-100)).toBeCloseTo(1 / wheelFactor(100), 9);
    // pavé tactile : vingt petits pas de 5 px font un cran de 100 px
    expect(wheelFactor(5) ** 20).toBeCloseTo(wheelFactor(100), 9);
    // lignes (Firefox) et pages
    expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(99), 9);
    expect(wheelFactor(1, 2)).toBeCloseTo(Math.exp(0.4), 9);
    expect(wheelFactor(100000)).toBeCloseTo(Math.exp(0.4), 9);
    expect(KEY_FACTOR).toBeLessThan(1.3);
  });
});

describe("seuil de la vue stratégique", () => {
  it("reculé de 260 à 360 cases (+38 %)", () => {
    expect(DEFAULT_ICON_DISTANCE).toBe(360);
    expect(iconDistanceSetting(null)).toBe(360);
    // l'ancien défaut enregistré suit le nouveau ; un réglage choisi est gardé
    expect(iconDistanceSetting("260")).toBe(360);
    expect(iconDistanceSetting("180")).toBe(180);
    expect(iconDistanceSetting("500")).toBe(500);
    expect(iconDistanceSetting("n'importe quoi")).toBe(360);
    // la carte entière reste au-delà, en vue stratégique (cartes de 384 cases et plus)
    expect(maxDistance(384)).toBeGreaterThan(DEFAULT_ICON_DISTANCE);
  });

  it("la carte d'ombre couvre l'écran 16:9 entier jusqu'au seuil", () => {
    const d = DEFAULT_ICON_DISTANCE;
    // vue presque de dessus à cette distance (cameraAim.viewPitch) : demi-largeur vue ≈ d·tan(20°)·16/9
    const halfWidth = d * Math.tan((20 * Math.PI) / 180) * (16 / 9);
    expect(shadowHalf(d)).toBeGreaterThanOrEqual(halfWidth);
    expect(shadowHalf(60)).toBe(66);
    expect(shadowHalf(10)).toBe(24);
  });
});
