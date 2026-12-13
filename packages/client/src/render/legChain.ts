// Jambes sous le corps (« jambe… », « genou… », « cheville… ») : matrice d'un pivot à une pose donnée. Partagé par le
// jeu (render/entities/units.ts), le visualiseur en ligne (src/visualiseur/animate.ts) et l'outil de capture
// (tools/viewer). Règles du pas : render/gait.ts.
import * as THREE from "three/webgpu";
import type { LegAngles } from "./gait.ts";

const R = new THREE.Matrix4();
const T = new THREE.Matrix4();

/**
 * Matrice (repère du modèle, échelle `k`) d'un pivot de jambe d'origine `o` à la pose `a` :
 * - cuisse (`hip` null) : rotation `a.hip` autour de x à son origine ;
 * - tibia (`hip` : origine de sa cuisse, `knee` null) : porté par la cuisse, plié de `a.knee` ;
 * - cheville (`hip` et `knee` : origine de son tibia) : portée par le tibia, elle tourne de −(hanche + genou) pour que
 *   la semelle reste à plat pendant tout le pas.
 * Écrit dans `out` et le renvoie ; aucune allocation (appelé à chaque image pour chaque jambe).
 */
export function legMatrix(out: THREE.Matrix4, o: THREE.Vector3, hip: THREE.Vector3 | null, knee: THREE.Vector3 | null, a: LegAngles, k: number): THREE.Matrix4 {
  if (!hip) return out.makeTranslation(o.x * k, o.y * k, o.z * k).multiply(R.makeRotationX(a.hip));
  out.makeTranslation(hip.x * k, hip.y * k, hip.z * k).multiply(R.makeRotationX(a.hip));
  if (!knee) return out.multiply(T.makeTranslation((o.x - hip.x) * k, (o.y - hip.y) * k, (o.z - hip.z) * k)).multiply(R.makeRotationX(a.knee));
  out.multiply(T.makeTranslation((knee.x - hip.x) * k, (knee.y - hip.y) * k, (knee.z - hip.z) * k)).multiply(R.makeRotationX(a.knee));
  return out.multiply(T.makeTranslation((o.x - knee.x) * k, (o.y - knee.y) * k, (o.z - knee.z) * k)).multiply(R.makeRotationX(-a.hip - a.knee));
}
