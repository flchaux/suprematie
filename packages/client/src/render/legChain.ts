// Jambes sous le corps (« jambe… », « genou… », « cheville… ») : matrice d'un pivot à une pose donnée. Partagé par le
// jeu (render/entities/units.ts), le visualiseur en ligne (src/visualiseur/animate.ts) et l'outil de capture
// (tools/viewer). Règles du pas : render/gait.ts. Agenouillement (Porte-faix qui débarque) : `legFolds`, `kneelDrop`.
import * as THREE from "three/webgpu";
import { parseCond, type BuiltModel } from "../models/generator.ts";
import type { LegAngles, LegFold } from "./gait.ts";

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
  return out.multiply(T.makeTranslation((o.x - knee.x) * k, (o.y - knee.y) * k, (o.z - knee.z) * k)).multiply(R.makeRotationX(-a.hip - a.knee + (a.ankle ?? 0)));
}

const base = (n: string): string => parseCond(n)?.base ?? n;

/**
 * Jambes à cheville du modèle, par nom de pivot (« jambe… », « genou… », « cheville… » du même suffixe, les trois
 * présents) : cuisse et tibia vus de côté, pour l'agenouillement (gait.ts, legFold).
 */
export function legFolds(built: BuiltModel): Map<string, LegFold> {
  const out = new Map<string, LegFold>();
  const at = new Map(built.pivots.map((p) => [base(p.name), p.origin]));
  for (const [name, a] of at) {
    const m = /^cheville(.*)$/.exec(name);
    if (!m) continue;
    const h = at.get(`jambe${m[1]}`);
    const k = at.get(`genou${m[1]}`);
    if (!h || !k) continue;
    const f: LegFold = { ty: k.y - h.y, tz: k.z - h.z, sy: a.y - k.y, sz: a.z - k.z };
    for (const n of [`jambe${m[1]}`, `genou${m[1]}`, name]) out.set(n, f);
  }
  return out;
}

/** Marge laissée sous le ventre d'un modèle agenouillé (unités du modèle). */
export const KNEEL_GAP = 0.08;

/**
 * Descente du corps d'un modèle à jambes à cheville qui s'agenouille (unités du modèle) : jusqu'à poser le ventre (bas
 * du corps, pièces mobiles exclues) à KNEEL_GAP du sol ; 0 sans jambes à cheville.
 */
export function kneelDrop(built: BuiltModel): number {
  if (!built.pivots.some((p) => /^cheville/.test(base(p.name)))) return 0;
  // (un bipède ne s'agenouille pas : ses chevilles ne servent qu'au pas, render/bipedPose.ts)
  if (new Set(built.pivots.map((p) => base(p.name)).filter((n) => /^jambe/.test(n))).size < 3) return 0;
  if (!built.body.boundingBox) built.body.computeBoundingBox();
  return Math.max(0, built.body.boundingBox!.min.y - built.box.min.y - KNEEL_GAP);
}
