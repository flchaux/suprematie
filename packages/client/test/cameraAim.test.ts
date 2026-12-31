// Visée de la caméra (game/cameraAim.ts) : centrée sur un appareil en altitude, elle le montre au milieu de l'écran.
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import { groundAim, viewPitch } from "../src/game/cameraAim.ts";

/** Place à l'écran (-1 à 1) du point (x, y, z), la caméra visant le sol en (tx, tz) comme render/scene.ts, updateCamera. */
function onScreen(x: number, y: number, z: number, tx: number, tz: number, yaw: number, tilt: number, d: number): THREE.Vector3 {
  const cam = new THREE.PerspectiveCamera(45, 1.6, 0.3, 4000);
  const pitch = viewPitch(tilt, d);
  cam.position.set(tx + Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, tz + Math.cos(yaw) * Math.cos(pitch) * d);
  cam.lookAt(tx, 0, tz);
  cam.updateMatrixWorld();
  return new THREE.Vector3(x, y, z).project(cam);
}

describe("visée de la caméra", () => {
  it("un vaisseau à 18 cases de haut se voit au milieu de l'écran, quels que soient le cap, l'inclinaison et la distance", () => {
    for (const [yaw, tilt, d] of [[0, 0.95, 60], [2.4, 0.55, 45], [-0.7, 1.3, 220]]) {
      const at = groundAim(100, 200, 18, yaw, viewPitch(tilt, d));
      const p = onScreen(100, 18, 200, at.x, at.z, yaw, tilt, d);
      expect(Math.abs(p.x)).toBeLessThan(1e-6);
      expect(Math.abs(p.y)).toBeLessThan(1e-6);
    }
    // centrée sur sa place au sol, la vue par défaut le montrait dans le haut de l'écran
    expect(onScreen(100, 18, 200, 100, 200, 0, 0.95, 60).y).toBeGreaterThan(0.5);
  });

  it("une unité au sol : la caméra vise sa place", () => {
    expect(groundAim(12, 34, 0, 1, 0.9)).toEqual({ x: 12, z: 34 });
  });

  it("la vue se redresse en s'éloignant, jusqu'à 1,45 radian", () => {
    expect(viewPitch(0.95, 40)).toBeCloseTo(0.95);
    expect(viewPitch(0.95, 190)).toBeCloseTo(1.2);
    expect(viewPitch(0.95, 900)).toBeCloseTo(1.45);
  });
});
