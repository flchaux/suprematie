// Membres des bipèdes (render/bipedPose.ts, render/bipedRig.ts) : bras qui se balancent à l'épaule (pivots « bras_d »
// côté +x et « bras_g », portés par le torse), tête (« tete », origine au cou) et pied à cheville (« cheville_d »,
// « cheville_g », porté par le tibia « genou… » du même suffixe : render/legChain.ts).
import type { Part, Vec3 } from "./types.ts";

/**
 * Copie réfléchie (plan x = 0) d'une pièce décrite côté +x, exactement comme la copie `mirror` du générateur, mais
 * pièce à part entière : elle peut avoir son propre parent. Position et rotations y, z changent de signe, l'échelle en x
 * aussi (vraie réflexion : les formes non symétriques sont retournées) ; une rangée (`repeat`) est reflétée de même.
 */
export function reflet(p: Part, parent?: string): Part {
  const q: Part = { ...p };
  delete q.mirror;
  const pos = p.pos ?? [0, 0, 0];
  const rot = p.rot ?? [0, 0, 0];
  const sc = p.scale ?? 1;
  const s: Vec3 = typeof sc === "number" ? [sc, sc, sc] : sc;
  q.pos = [-pos[0], pos[1], pos[2]];
  q.rot = [rot[0], -rot[1], -rot[2]];
  q.scale = [-s[0], s[1], s[2]];
  if (p.repeat) {
    const r = { ...p.repeat };
    if (r.step) r.step = [-r.step[0], r.step[1], r.step[2]];
    if (r.turn) r.turn = -r.turn;
    if (r.start) r.start = -r.start;
    q.repeat = r;
  }
  if (parent) q.parent = parent;
  return q;
}

/**
 * Deux bras pivotants à partir de pièces décrites côté +x : l'origine de chaque bras à l'épaule (`epaule`, côté +x ;
 * repère vide du kit), une pièce `mirror` donne la pièce droite (« bras_d ») et sa copie réfléchie (« bras_g ») ; une
 * pièce sans `mirror` va au bras du côté où elle est (x positif : droite), telle quelle.
 */
export function deuxBras(epaule: Vec3, parts: Part[]): Part[] {
  const out: Part[] = [
    { use: "axe", pos: epaule, pivot: "bras_d" },
    { use: "axe", pos: [-epaule[0], epaule[1], epaule[2]], pivot: "bras_g" },
  ];
  for (const p of parts) {
    if (p.mirror) {
      const d: Part = { ...p, parent: "bras_d" };
      delete d.mirror;
      out.push(d, reflet(p, "bras_g"));
    } else out.push({ ...p, parent: (p.pos?.[0] ?? p.path?.[0]?.[0] ?? 0) >= 0 ? "bras_d" : "bras_g" });
  }
  return out;
}

/** Pièces d'une tête (origine du pivot « tete » au cou), portée par le torse. */
export function tete(cou: Vec3, parts: Part[]): Part[] {
  return [{ use: "axe", pos: cou, pivot: "tete" }, ...parts.map((p): Part => ({ ...p, parent: "tete" }))];
}
