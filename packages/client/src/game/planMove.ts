// Constructions prévues (fantômes) : sélection et déplacement, logique sans affichage (testée sous Node).
//
// La simulation donne la liste plate des plans du joueur (type, x, y, octet de direction ; voir
// sim/src/plans.rs). Maj + glisser depuis un fantôme le déplace, avec les autres fantômes sélectionnés s'il en
// fait partie : tous de la même translation en cases, direction et niveau gardés.

/** Plan : type, case en haut à gauche, octet de direction (bits 0-1 : direction ; les autres viennent de la pose). */
export type Plan = { kind: number; x: number; y: number; dir: number };
/** Emprise d'un type de bâtiment (cases, direction 0). */
export type DimsOf = (kind: number) => { w: number; h: number } | undefined;

export function samePlan(a: Plan, b: Plan): boolean {
  return a.kind === b.kind && a.x === b.x && a.y === b.y && a.dir === b.dir;
}

/** Plans de la liste plate de la simulation. */
export function plansOf(list: ArrayLike<number>): Plan[] {
  const out: Plan[] = [];
  for (let i = 0; i + 3 < list.length; i += 4) out.push({ kind: list[i], x: list[i + 1], y: list[i + 2], dir: list[i + 3] });
  return out;
}

/** Emprise d'un plan à sa direction (cases). */
export function planSize(p: Plan, dims: DimsOf): { w: number; h: number } | null {
  const d = dims(p.kind);
  if (!d) return null;
  return p.dir & 1 ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

/** Plan qui couvre la case (tx, tz). */
export function planAt(plans: Plan[], dims: DimsOf, tx: number, tz: number): Plan | null {
  for (const p of plans) {
    const s = planSize(p, dims);
    if (s && tx >= p.x && tx < p.x + s.w && tz >= p.y && tz < p.y + s.h) return p;
  }
  return null;
}

/** Maj + clic sur un fantôme : il entre dans la sélection, ou en sort s'il y était. */
export function togglePlan(sel: Plan[], p: Plan): Plan[] {
  return sel.some((q) => samePlan(q, p)) ? sel.filter((q) => !samePlan(q, p)) : [...sel, p];
}

/** Ajoute des plans à une sélection, sans doublon. */
export function addPlans(sel: Plan[], more: Plan[]): Plan[] {
  const out = [...sel];
  for (const p of more) if (!out.some((q) => samePlan(q, p))) out.push(p);
  return out;
}

/** Plans déplacés par un glisser qui part de `grab` : la sélection s'il en fait partie, sinon lui seul. */
export function dragGroup(sel: Plan[], grab: Plan): Plan[] {
  return sel.some((q) => samePlan(q, grab)) ? sel : [grab];
}

/** Translation en cases entre la case de départ du glisser et celle du curseur (positions au sol, en cases). */
export function dragOffset(start: { x: number; z: number }, now: { x: number; z: number }): { dx: number; dy: number } {
  return { dx: Math.floor(now.x) - Math.floor(start.x), dy: Math.floor(now.z) - Math.floor(start.z) };
}

/** Plans après le déplacement : ceux qui peuvent aller à leur nouvelle place (`ok`) bougent, les autres restent. */
export function shiftPlans(plans: Plan[], dx: number, dy: number, ok: ArrayLike<boolean | number>): Plan[] {
  return plans.map((p, i) => (ok[i] ? { ...p, x: p.x + dx, y: p.y + dy } : p));
}

/**
 * Liste plate des plans, corrigée tout de suite après un déplacement (la simulation ne l'aura exécuté qu'après le
 * délai du réseau) : chaque plan déplacé prend sa nouvelle case.
 */
export function shiftPlannedList(list: ArrayLike<number>, moved: Plan[], dx: number, dy: number, ok: ArrayLike<boolean | number>): number[] {
  const out = Array.from(list);
  for (let i = 0; i + 3 < out.length; i += 4) {
    const p = { kind: out[i], x: out[i + 1], y: out[i + 2], dir: out[i + 3] };
    const k = moved.findIndex((q) => samePlan(q, p));
    if (k >= 0 && ok[k]) {
      out[i + 1] += dx;
      out[i + 2] += dy;
    }
  }
  return out;
}

/** Aperçu de la nouvelle place, groupé par type (format de `Scene.setGhosts`). */
export function previewGroups(plans: Plan[], dx: number, dy: number, ok: ArrayLike<boolean | number>): { kind: number; cells: { x: number; y: number; dir: number; ok: boolean; floor: number }[] }[] {
  const by = new Map<number, { x: number; y: number; dir: number; ok: boolean; floor: number }[]>();
  plans.forEach((p, i) => {
    if (!by.has(p.kind)) by.set(p.kind, []);
    by.get(p.kind)!.push({ x: p.x + dx, y: p.y + dy, dir: p.dir & 3, ok: !!ok[i], floor: (p.dir >> 3) & 3 });
  });
  return [...by].map(([kind, cells]) => ({ kind, cells }));
}

/** Arguments de la requête d'aperçu (« planMove ») : [joueur, dx, dy, puis type, x, y, direction par plan]. */
export function previewArgs(me: number, dx: number, dy: number, plans: Plan[]): number[] {
  const a = [me, dx, dy];
  for (const p of plans) a.push(p.kind, p.x, p.y, p.dir);
  return a;
}

/**
 * Curseur « déplacer » (quadruple flèche) : pendant un glisser de fantômes, ou Maj tenue au-dessus d'un de nos
 * fantômes hors de tout mode, sans une de nos unités sous la souris (Maj + clic la prendrait alors).
 */
export function planMoveCursor(s: { dragging: boolean; shift: boolean; mode: string; ownUnit: boolean; overPlan: boolean }): boolean {
  return s.dragging || (s.shift && !s.mode && !s.ownUnit && s.overPlan);
}
