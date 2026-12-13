// Bouches des armes des unités : d'où partent visiblement leurs tirs (render/entities/projectiles.ts), en unités du
// modèle, tourelle tournée vers l'avant (+z). Données par le modèle (Model.muzzles, par rang d'arme ou clé
// d'amélioration), sinon calculées : bout avant des pièces qui reculent au tir (« recul|… »), sinon du pivot « laser »
// ou « lanceur », de la tourelle déployée du droïde, de la tourelle, du torse, et à défaut du corps (l'arme de rang k
// prend la k-ième de ces familles présentes dans le modèle : canon, puis lanceur…) ; un bout fait d'éléments séparés (canons jumelés,
// bras-canons) donne une bouche par élément. Partagé par le jeu, le visualiseur en ligne et l'outil de capture.
import * as THREE from "three/webgpu";
import { parseCond, type BuiltModel } from "../models/generator.ts";

const base = (n: string): string => parseCond(n)?.base ?? n;

/** Épaisseur de la tranche avant retenue, en part de la longueur du modèle. */
export const TIP_DEPTH = 0.025;
/** Écart (en part de la largeur du modèle) au-delà duquel deux points du bout avant sont deux bouches. */
export const TIP_GAP = 0.05;
/**
 * Familles de pièces qui portent une arme, de la plus précise à la plus large : canon qui recule, émetteur de rayon,
 * lanceur, tourelle déployée du droïde, tourelle (ou tourelles), torse d'un robot.
 */
const FAMILIES = [/^recul\|/, /^laser/, /^lanceur/, /^deplie_tourelle/, /^tourelle/, /^torse/];

/** Bouches calculées au plus (une salve passe de l'une à l'autre). */
export const MAX_MUZZLES = 6;

/**
 * Bouches du bout avant des géométries (chacune avec son origine, repère du modèle) : la tranche des points les plus
 * en avant, d'épaisseur `depth`, partagée en groupes séparés en x de plus de `gap` ; le centre de chaque groupe.
 */
export function frontTips(parts: { g: THREE.BufferGeometry; o: THREE.Vector3 }[], depth: number, gap: number): THREE.Vector3[] {
  let maxZ = -Infinity;
  for (const { g, o } of parts) {
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) maxZ = Math.max(maxZ, pos.getZ(i) + o.z);
  }
  if (!Number.isFinite(maxZ)) return [];
  const pts: THREE.Vector3[] = [];
  for (const { g, o } of parts) {
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) + o.z;
      if (z >= maxZ - depth) pts.push(new THREE.Vector3(pos.getX(i) + o.x, pos.getY(i) + o.y, z));
    }
  }
  pts.sort((a, b) => a.x - b.x);
  const out: THREE.Vector3[] = [];
  let sum = new THREE.Vector3();
  let n = 0;
  let last = -Infinity;
  const flush = () => {
    if (n) out.push(sum.divideScalar(n).setZ(maxZ));
    sum = new THREE.Vector3();
    n = 0;
  };
  for (const p of pts) {
    if (p.x - last > gap) flush();
    sum.add(p);
    n++;
    last = p.x;
  }
  flush();
  // trop de groupes (bout avant large et découpé) : le seul centre
  if (out.length > MAX_MUZZLES) return [out.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(out.length)];
  return out;
}

/**
 * Bouches de l'arme `key` (rang de l'arme, ou clé de l'amélioration qui la donne) : celles du modèle, sinon calculées.
 * Arme d'amélioration : les pièces de cette amélioration (pivots « si:clé#… ») d'abord.
 */
export function muzzlesOf(built: BuiltModel, key: string): THREE.Vector3[] {
  const given = built.muzzles?.[key];
  if (given?.length) return given.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const size = built.box.getSize(new THREE.Vector3());
  const depth = Math.max(0.01, size.z * TIP_DEPTH);
  const gap = Math.max(0.02, size.x * TIP_GAP);
  const mod = !/^\d+$/.test(key);
  const shown = built.pivots.filter((p) => {
    const c = parseCond(p.name);
    return mod ? !c || c.all.some((t) => t.on && t.keys.includes(key)) : !c || !c.all.some((t) => t.on);
  });
  const ofMod = mod ? shown.filter((p) => parseCond(p.name)) : [];
  const pool = ofMod.length ? ofMod : shown;
  // familles de pièces armées présentes, dans l'ordre ; l'arme de rang k prend la k-ième (la dernière au-delà)
  const fams = FAMILIES.map((re) => pool.filter((p) => re.test(base(p.name)))).filter((ps) => ps.length);
  const ps = fams[Math.min(mod ? 0 : Number(key), fams.length - 1)];
  if (ps) return frontTips(ps.map((p) => ({ g: p.geometry, o: p.origin })), depth, gap);
  return frontTips([{ g: built.body, o: new THREE.Vector3() }], depth, gap);
}
