// Pattes écartées (araignée) : réglage tiré du modèle (axe de levée, balayage) et matrice d'un pivot « patte… » ou
// « pgenou… » à une pose donnée. Partagé par le jeu (render/entities/units.ts), le visualiseur en ligne
// (src/visualiseur/animate.ts) et l'outil de capture (tools/viewer). Règles du pas : render/gait.ts.
import * as THREE from "three/webgpu";
import { parseCond, type BuiltModel } from "../models/generator.ts";
import { isHip, kneeHip, splayOf, type Splay, type SplayAngles } from "./gait.ts";

const base = (n: string): string => parseCond(n)?.base ?? n;

/** Écart de hauteur (unités du modèle) en deçà duquel un sommet compte parmi les plus bas de la patte : le pied. */
export const FOOT_EPS = 0.005;

/**
 * Réglage de chaque patte écartée du modèle, par nom de pivot (cuisse « patte… » et son genou « pgenou… ») : le pied est
 * le centre des points les plus bas de la patte (géométries des deux pivots, rapportées à leur origine).
 */
export function splayLegs(built: BuiltModel): Map<string, Splay> {
  const out = new Map<string, Splay>();
  const hips = built.pivots.filter((p) => isHip(base(p.name)));
  if (!hips.some((p) => /^patte/.test(base(p.name)))) return out;
  const y0 = built.box.min.y;
  const hipY = hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length;
  for (const h of built.pivots) {
    const name = base(h.name);
    if (!/^patte/.test(name)) continue;
    const knee = built.pivots.find((k) => kneeHip(base(k.name)) === name);
    const legs = knee ? [h, knee] : [h];
    let fy = Infinity;
    for (const p of legs) {
      const pos = p.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) fy = Math.min(fy, pos.getY(i) + p.origin.y);
    }
    // pied : centre des sommets les plus bas (une semelle plate en a tout un cercle ; un seul d'entre eux, au bord,
    // fausserait la direction du pied d'une grosse semelle)
    let fx = 0;
    let fz = 0;
    let n = 0;
    for (const p of legs) {
      const pos = p.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) + p.origin.y > fy + FOOT_EPS) continue;
        fx += pos.getX(i) + p.origin.x;
        fz += pos.getZ(i) + p.origin.z;
        n++;
      }
    }
    fx = n ? fx / n : h.origin.x;
    fz = n ? fz / n : h.origin.z;
    const k = knee?.origin ?? h.origin;
    const s = splayOf(h.origin.x, h.origin.z, k.x, k.z, fx, fz, hipY);
    out.set(name, s);
    if (knee) out.set(base(knee.name), s);
  }
  return out;
}

const AXIS = new THREE.Vector3();
const M = new THREE.Matrix4();

/**
 * Matrice d'un pivot de patte écartée dans le repère du modèle, multipliée dans `out` (qui porte déjà ce qui précède :
 * l'unité placée) : `origin` est l'origine du pivot, `hip` celle de sa cuisse pour un genou (null pour la cuisse), à
 * l'échelle `k`. Cuisse : balayage autour de la verticale, puis levée autour de l'axe de la patte ; genou : porté par
 * la cuisse, ouvert vers l'extérieur (pointe relevée).
 */
export function splayMatrix(out: THREE.Matrix4, origin: THREE.Vector3, hip: THREE.Vector3 | null, s: Splay, a: SplayAngles, k: number): THREE.Matrix4 {
  AXIS.set(s.ax, 0, s.az);
  const h = hip ?? origin;
  out.multiply(M.makeTranslation(h.x * k, h.y * k, h.z * k));
  out.multiply(M.makeRotationY(s.sweep * a.sweep));
  out.multiply(M.makeRotationAxis(AXIS, a.lift));
  if (hip) {
    out.multiply(M.makeTranslation((origin.x - hip.x) * k, (origin.y - hip.y) * k, (origin.z - hip.z) * k));
    out.multiply(M.makeRotationAxis(AXIS, a.knee));
  }
  return out;
}
