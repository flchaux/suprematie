// Contrôleur de partie, constructions prévues (fantômes) : sélection d'un ou plusieurs fantômes, et déplacement
// au Maj + glisser (aperçu à la nouvelle place, vert si posable, rouge sinon, puis ordre MOVE_PLANS).
//
// Logique sans affichage : planMove.ts. Méthodes de GameClient sorties en fonctions libres : le client est leur
// premier paramètre, `c`.
import * as Ord from "@supreme/shared/orders.ts";
import { ui } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { addPlans, dragGroup, dragOffset, planAt, plansOf, previewArgs, previewGroups, shiftPlannedList, shiftPlans, togglePlan, type Plan } from "./planMove.ts";

/** Délai pendant lequel la liste locale des plans, corrigée après un déplacement, prime sur celle de la simulation (ms). */
const MOVE_GRACE = 1500;

function dims(c: GameClient) {
  return (k: number) => c.data?.buildings[k];
}

/** Plans de notre camp (liste rafraîchie avec l'affichage). */
export function plans(c: GameClient): Plan[] {
  return plansOf(c.planned);
}

/** Fantôme qui couvre la case (tx, tz). */
export function planUnder(c: GameClient, tx: number, tz: number): Plan | null {
  return planAt(plans(c), dims(c), tx, tz);
}

/** Fixe la sélection de fantômes (la fiche montre le premier) et met à jour leur teinte. */
export function setPlanSel(c: GameClient, sel: Plan[]): void {
  ui.selPlans = sel;
  ui.selPlan = sel[0] ?? null;
  c.scene?.overlay?.setPlanned(c.planned, sel);
}

/** Liste des plans relue de la simulation : les fantômes sélectionnés disparus (chantier posé, annulé…) en sortent. */
export function refreshPlanned(c: GameClient, list: Int32Array | number[]): void {
  // juste après un déplacement, la simulation n'a pas encore exécuté l'ordre : la liste corrigée prime
  if (performance.now() - c.planMoveAt < MOVE_GRACE) return;
  c.planned = list;
  const all = plans(c);
  const sel = ui.selPlans.filter((p) => all.some((q) => q.kind === p.kind && q.x === p.x && q.y === p.y && q.dir === p.dir));
  if (sel.length !== ui.selPlans.length) setPlanSel(c, sel);
  else c.scene?.overlay?.setPlanned(c.planned, ui.selPlans);
}

/** Fantômes dont le centre est dans le rectangle d'écran (pixels). */
export function plansInRect(c: GameClient, ax: number, ay: number, bx: number, by: number, groundY: (x: number, z: number) => number): Plan[] {
  const sc = c.scene;
  const out: Plan[] = [];
  if (!sc) return out;
  const p = { x: 0, y: 0 };
  for (const pl of plans(c)) {
    const d = c.data?.buildings[pl.kind];
    if (!d) continue;
    const x = pl.x + (pl.dir & 1 ? d.h : d.w) / 2;
    const z = pl.y + (pl.dir & 1 ? d.w : d.h) / 2;
    if (sc.project(x, groundY(x, z) + 0.3, z, p) && p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) out.push(pl);
  }
  return out;
}

/** Ajoute (Maj) ou fixe la sélection de fantômes après un cadre ; vrai s'il y en avait. */
export function selectPlans(c: GameClient, found: Plan[], add: boolean): boolean {
  if (!found.length) return false;
  setPlanSel(c, add ? addPlans(ui.selPlans, found) : found);
  ui.selDeposit = null;
  return true;
}

/**
 * Bouton gauche enfoncé avec Maj, hors de tout mode : sur un fantôme, le geste devient un déplacement de plans
 * (ou, sans glisser, un Maj + clic qui l'ajoute à la sélection de fantômes). Vrai si le geste est pris. L'appelant
 * vérifie d'abord qu'aucune de nos unités n'est sous le curseur (Maj + clic l'ajoute alors à la sélection).
 */
export function startPlanDrag(c: GameClient, x: number, y: number): boolean {
  c.planDrag = null;
  if (ui.me < 0 || (ui.spectator && !c.demoOrders) || !c.planned.length) return false;
  const g = c.groundAt(x, y);
  if (!g) return false;
  const grab = planUnder(c, Math.floor(g.x), Math.floor(g.z));
  if (!grab) return false;
  c.planDrag = { start: { x: g.x, z: g.z }, grab, plans: dragGroup(ui.selPlans, grab), dx: 0, dy: 0, ok: [], okAt: null, asked: false };
  return true;
}

/** Curseur déplacé pendant le glisser : nouvelle translation, aperçu demandé à la simulation (une requête à la fois). */
export function movePlanDrag(c: GameClient, x: number, y: number): void {
  const d = c.planDrag;
  if (!d) return;
  const g = c.groundAt(x, y);
  if (!g) return;
  const { dx, dy } = dragOffset(d.start, { x: g.x, z: g.z });
  if (dx === d.dx && dy === d.dy && d.okAt) return;
  d.dx = dx;
  d.dy = dy;
  void askPreview(c);
}

async function askPreview(c: GameClient): Promise<void> {
  const d = c.planDrag;
  if (!d || d.asked) return;
  d.asked = true;
  try {
    for (;;) {
      const { dx, dy } = d;
      const ok = dx === 0 && dy === 0 ? d.plans.map(() => true) : ((await c.query<boolean[] | null>("planMove", previewArgs(ui.me, dx, dy, d.plans))) ?? []);
      if (c.planDrag !== d) return;
      d.ok = ok;
      d.okAt = { dx, dy };
      c.scene?.setGhosts(previewGroups(d.plans, dx, dy, ok));
      // le curseur a bougé pendant la requête : redemander pour la dernière place
      if (d.dx === dx && d.dy === dy) return;
    }
  } finally {
    d.asked = false;
  }
}

/** Bouton relâché : déplacement envoyé (seuls les plans posables à leur nouvelle place bougent), ou Maj + clic. */
export function endPlanDrag(c: GameClient, dragging: boolean): void {
  const d = c.planDrag;
  c.planDrag = null;
  c.scene?.setGhosts([]);
  if (!d) return;
  if (!dragging) {
    // Maj + clic sur un fantôme : il entre dans la sélection de fantômes (ou en sort), qui ne se mêle pas aux unités
    c.selected.clear();
    ui.selDeposit = null;
    setPlanSel(c, togglePlan(ui.selPlans, d.grab));
    sfx.click();
    c.updateUi();
    return;
  }
  if (d.dx === 0 && d.dy === 0) return;
  // aperçu reçu pour cette place (sinon, relâché avant la réponse : la simulation tranche, l'affichage attend)
  const known = d.okAt?.dx === d.dx && d.okAt.dy === d.dy && d.ok.length === d.plans.length;
  if (known && !d.ok.some(Boolean)) {
    sfx.error();
    return;
  }
  c.cmd(Ord.movePlans(d.dx, d.dy, d.plans));
  c.selected.clear();
  if (known) {
    // affichage tout de suite à la nouvelle place, sans attendre l'exécution de l'ordre
    c.planned = shiftPlannedList(c.planned, d.plans, d.dx, d.dy, d.ok);
    c.planMoveAt = performance.now();
    setPlanSel(c, shiftPlans(d.plans, d.dx, d.dy, d.ok));
  } else setPlanSel(c, []);
  sfx.confirm();
  c.updateUi();
}

/** Annule les constructions prévues sélectionnées (touche Suppr ou bouton de leur fiche). */
export function cancelPlans(c: GameClient): void {
  const sel = ui.selPlans.length ? ui.selPlans : ui.selPlan ? [ui.selPlan] : [];
  if (!sel.length) return;
  for (const p of sel) c.cmd(Ord.cancelPlan(p.x, p.y));
  setPlanSel(c, []);
  sfx.confirm();
}
