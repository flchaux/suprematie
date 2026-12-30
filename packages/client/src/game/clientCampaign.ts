// Contrôleur de partie, campagne : état de la mission demandé deux fois par seconde à la simulation, messages de la
// mission, lieux montrés sur le terrain et la minicarte, victoire notée dans le navigateur.
import { campaignText, parseCampaign } from "@supreme/shared";
import { saveWin } from "./campaignProgress.ts";
import type { GameClient } from "./client.ts";
import { pushMessage, ui } from "./state.svelte.ts";

const EVERY = 500; // ms
let askedAt = 0;
/** messages déjà montrés (-1 : partie qui commence ou reprend, ceux d'avant ne sont pas redits) */
let shown = -1;
let noted = false;

export function resetCampaign(): void {
  askedAt = 0;
  shown = -1;
  noted = false;
  ui.campaign = null;
}

export function refreshCampaign(c: GameClient): void {
  const now = performance.now();
  if (now - askedAt < EVERY) return;
  askedAt = now;
  const start = c.start;
  void c.query<number[] | null>("campaign", []).then((r) => {
    // (réponse d'une partie quittée entre-temps)
    if (c.start !== start) return;
    const info = parseCampaign(r ?? []);
    if (JSON.stringify(info) !== JSON.stringify(ui.campaign)) ui.campaign = info;
    if (!info) return;
    if (shown < 0) shown = info.msgs.length;
    for (const m of info.msgs.slice(shown)) {
      const t = campaignText(m.id);
      if (t) pushMessage(t.text, t.alert ? "alert" : "good");
    }
    shown = info.msgs.length;
    // lieux à atteindre : le repère des artefacts (cristal et anneau), [x, y, état, avancement, référence]
    c.scene?.artefacts?.set(info.marks.filter((m) => m.state < 2).flatMap((m) => [m.x, m.y, 1, m.state * 500, 0]));
    c.scene?.sites?.set(info);
    if (info.state === 1 && !noted && !ui.spectator && !ui.replay) {
      noted = true;
      saveWin(localStorage, info.mission, info.kept);
    }
  });
}

const MARK_COLOR = ["#ffd24a", "#58d8ff", "#5be37d", "#ff4d4d"];

/** Minicarte : lieux de la mission (cercle à la couleur de leur état) et front des cendres. */
export function drawCampaign(ctx: CanvasRenderingContext2D, k: number, size: number): void {
  const m = ui.campaign;
  if (!m) return;
  if (m.front >= 0) {
    ctx.fillStyle = "rgba(255,90,40,0.28)";
    ctx.fillRect(0, 0, m.front * k, size);
    ctx.fillStyle = "#ff5a28";
    ctx.fillRect(m.front * k - 1, 0, 2, size);
  }
  ctx.lineWidth = 2;
  for (const p of m.marks) {
    ctx.strokeStyle = MARK_COLOR[p.state] ?? MARK_COLOR[0];
    ctx.beginPath();
    ctx.arc(p.x * k, p.y * k, Math.max(4, p.r * k), 0, Math.PI * 2);
    ctx.stroke();
  }
}
