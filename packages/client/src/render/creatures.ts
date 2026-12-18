// Bêtes et organismes (Souche, faune) : respiration au repos et morsure (rendu seul, module pur). Partagé par le jeu
// (render/entities/units.ts), le visualiseur en ligne (src/visualiseur/animate.ts) et l'outil de capture (tools/viewer).
//
// Respiration : un pivot « souffle » (ventre, sac, outre : la pièce qui porte le pivot et celles qui lui sont
// attachées) gonfle et dégonfle autour de son origine, de ±BREATH_AMP, sur une période de 2 à 4 s et une phase tirées
// de l'identifiant de l'unité (un groupe ne respire pas à l'unisson), au temps de la simulation (figé en pause).
//
// Morsure : un pivot « croc|AXE,DEG#nom » (mandibule, croc, mâchoire, modélisé fermé) tourne de DEG degrés autour de
// l'axe AXE par son origine (la charnière) quand l'unité tire ou mord : il s'ouvre vite au tick du tir, reste ouvert,
// puis se referme d'un coup sec (`bitePhase`). AXE : x, y, z, ou un vecteur « ax,ay,az » (repère du modèle). Suffixe
// « ,tete » (« croc|x,22,tete#machoire ») : la pièce est sur la tête, qui vise (pivot « tourelle ») ; elle la suit
// comme une pièce qui frappe (« coup|… »).
import * as THREE from "three/webgpu";

/** Pivot qui respire. */
export const BREATH_PIVOT = "souffle";
/** Gonflement au plus (part de la taille). */
export const BREATH_AMP = 0.03;
/** Période de la respiration (secondes), de 2 à 4 selon l'unité. */
export const BREATH_MIN = 2;
export const BREATH_MAX = 4;

/** Le pivot respire (« souffle », éventuellement suffixé : « souffle_sac »). */
export function isBreath(name: string): boolean {
  return /^souffle/.test(name);
}

/** Période de respiration d'une unité (secondes), tirée de son identifiant : entre BREATH_MIN et BREATH_MAX. */
export function breathPeriod(id: number): number {
  return BREATH_MIN + (((id >>> 0) * 37) % 17) * ((BREATH_MAX - BREATH_MIN) / 16);
}

/**
 * Échelle du pivot « souffle » de l'unité `id` au temps `t` (secondes de simulation) : 1 ± BREATH_AMP, sinusoïde de
 * période `breathPeriod(id)`, phase tirée de l'identifiant ; 1 en moyenne sur une période.
 */
export function breathScale(t: number, id: number): number {
  const ph = (((id >>> 0) * 0.618034) % 1) * Math.PI * 2;
  return 1 + BREATH_AMP * Math.sin((t * Math.PI * 2) / breathPeriod(id) + ph);
}

/**
 * Pivot qui bat comme un cœur (« souffle_pouls… » : poche d'acide, outres de sang de la Chimère) : double battement
 * (systole, puis un écho moitié moins fort) toutes les PULSE_T secondes, de PULSE_AMP au plus, phase tirée de
 * l'identifiant, au temps de la simulation.
 */
export const PULSE_AMP = 0.09;
export const PULSE_T = 1.1;
export function isPulse(name: string): boolean {
  return /^souffle_pouls/.test(name);
}
export function pulseScale(t: number, id: number): number {
  const ph = ((id >>> 0) * 0.381966) % 1;
  const u = (((t / PULSE_T + ph) % 1) + 1) % 1;
  const beat = Math.exp(-((u - 0.12) ** 2) / 0.003) + 0.5 * Math.exp(-((u - 0.3) ** 2) / 0.003);
  return 1 + PULSE_AMP * beat;
}

/** Morsure : axe de rotation (unitaire, repère du modèle), angle d'ouverture au plus (radians), pièce de la tête. */
export interface Bite {
  x: number;
  y: number;
  z: number;
  rad: number;
  head: boolean;
}

/** Lit un pivot « croc|AXE,DEG[,tete]#nom » ; null pour un autre pivot. */
export function parseBite(name: string): Bite | null {
  const m = /^croc\|(?:([xyz])|(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)),(-?[\d.]+)(,tete)?#/.exec(name);
  if (!m) return null;
  let [x, y, z] = m[1] ? [Number(m[1] === "x"), Number(m[1] === "y"), Number(m[1] === "z")] : [Number(m[2]), Number(m[3]), Number(m[4])];
  const l = Math.hypot(x, y, z) || 1;
  x /= l;
  y /= l;
  z /= l;
  return { x, y, z, rad: (Number(m[5]) * Math.PI) / 180, head: !!m[6] };
}

/** Durée d'une morsure (secondes) : ouverture, gueule ouverte, fermeture. */
export const BITE_TIME = 0.5;
/** Parts de la morsure : ouverture (rapide), puis gueule ouverte jusqu'à BITE_SHUT, puis fermeture sèche. */
export const BITE_OPEN = 0.14;
export const BITE_SHUT = 0.62;
export const BITE_SNAP = 0.08;

/**
 * Ouverture d'une mâchoire (0 fermée, 1 grande ouverte) `age` secondes après le tir : elle s'ouvre en BITE_OPEN de la
 * durée (adouci), reste ouverte, et se referme d'un coup en BITE_SNAP ; fermée au repos (âge négatif ou dépassé).
 */
export function bitePhase(age: number, T = BITE_TIME): number {
  if (age < 0 || age >= T) return 0;
  const u = age / T;
  if (u < BITE_OPEN) {
    const v = u / BITE_OPEN;
    return 1 - (1 - v) * (1 - v);
  }
  if (u < BITE_SHUT) return 1;
  return Math.max(0, 1 - (u - BITE_SHUT) / BITE_SNAP);
}

const M = new THREE.Matrix4();
const AX = new THREE.Vector3();

/**
 * Matrice (repère du modèle, échelle `k`) d'un pivot de morsure d'origine `o` (déjà à l'échelle du modèle, comme
 * `turretAt`) : sur la tête, il tourne d'abord avec le haut du corps (`torso`) autour de l'origine de la tourelle ;
 * puis il s'ouvre de `open` (bitePhase) autour de son axe. Écrit dans `out` ; aucune allocation.
 */
export function biteMatrix(out: THREE.Matrix4, b: Bite, o: THREE.Vector3, turretAt: THREE.Vector3, torso: number, open: number, k: number): THREE.Matrix4 {
  if (b.head) out.makeTranslation(turretAt.x * k, turretAt.y * k, turretAt.z * k).multiply(M.makeRotationY(torso)).multiply(M.makeTranslation((o.x - turretAt.x) * k, (o.y - turretAt.y) * k, (o.z - turretAt.z) * k));
  else out.makeTranslation(o.x * k, o.y * k, o.z * k);
  if (open > 0) out.multiply(M.makeRotationAxis(AX.set(b.x, b.y, b.z), b.rad * open));
  return out;
}
