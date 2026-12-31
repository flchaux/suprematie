// Visée de la caméra : l'inclinaison de la vue et le point du sol à viser. Module pur, sans three.js (test :
// packages/client/test/cameraAim.test.ts).

/** Inclinaison de la vue (radians) réglée à `tilt`, à `distance` cases : plus on s'éloigne, plus elle se redresse vers le dessus. */
export function viewPitch(tilt: number, distance: number): number {
  return tilt + (1.45 - tilt) * Math.min(1, Math.max(0, (distance - 40) / 300));
}

/**
 * Point du sol que vise une caméra de cap `yaw` et d'inclinaison `pitch` quand ce qui vole à `h` cases au-dessus de (x, z) est
 * au milieu de l'écran : un appareil en altitude se dessine plus haut à l'écran que sa place au sol.
 */
export function groundAim(x: number, z: number, h: number, yaw: number, pitch: number): { x: number; z: number } {
  const back = h / Math.tan(pitch);
  return { x: x - Math.sin(yaw) * back, z: z - Math.cos(yaw) * back };
}
