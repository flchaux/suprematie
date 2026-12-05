// Place des notifications : jamais sur la fiche de sélection ni sur les panneaux du bas.
import { describe, it, expect } from "vitest";
import { placeMessages, MSG_LEFT, type Box, type MsgPlaceIn } from "../src/game/msgPlace.ts";

// barre du bas : minicarte de 230 px à gauche, à 8 px du bas
const scene = (vw: number, vh: number, panels: Box[]): MsgPlaceIn => ({
  vw, vh, topbar: 100,
  minimap: { left: 8, top: vh - 8 - 230, right: 238 },
  panels,
});
/** zone occupée par la colonne : [haut, bas] et [gauche, droite] */
const area = (p: ReturnType<typeof placeMessages>, vh: number) => ({ top: vh - p.bottom - p.maxH, bottom: vh - p.bottom, left: MSG_LEFT, right: MSG_LEFT + p.width });
const overlaps = (a: ReturnType<typeof area>, b: Box, vh: number) => a.left < b.right && b.left < a.right && a.top < vh && b.top < a.bottom;

describe("notifications", () => {
  it("fiche basse : colonne large juste au-dessus de la fiche", () => {
    const fiche = { left: 246, top: 1080 - 8 - 260, right: 246 + 400 };
    const p = placeMessages(scene(1920, 1080, [fiche]));
    expect(p.narrow).toBe(false);
    expect(p.width).toBe(480);
    expect(1080 - p.bottom).toBeLessThanOrEqual(fiche.top);
    expect(overlaps(area(p, 1080), fiche, 1080)).toBe(false);
  });

  it("fiche d'usine haute : colonne étroite au-dessus de la minicarte, à gauche de la fiche", () => {
    const fiche = { left: 246, top: 100 + 12, right: 246 + 540 };
    const p = placeMessages(scene(1920, 800, [fiche]));
    expect(p.narrow).toBe(true);
    expect(MSG_LEFT + p.width).toBeLessThanOrEqual(fiche.left);
    expect(overlaps(area(p, 800), fiche, 800)).toBe(false);
    expect(800 - p.bottom).toBeLessThanOrEqual(800 - 8 - 230);
    expect(p.maxH).toBeGreaterThan(0);
  });

  it("écran étroit : la colonne ne déborde pas de l'écran et évite la fiche", () => {
    const fiche = { left: 246, top: 600 - 8 - 380, right: 700 };
    const p = placeMessages(scene(720, 600, [fiche]));
    expect(MSG_LEFT + p.width).toBeLessThanOrEqual(720);
    expect(overlaps(area(p, 600), fiche, 600)).toBe(false);
  });

  it("un panneau loin à droite (menu de construction) ne déplace pas la colonne", () => {
    const build = { left: 1200, top: 300, right: 1900 };
    const p = placeMessages(scene(1920, 1080, [build]));
    expect(p.narrow).toBe(false);
    expect(1080 - p.bottom).toBe(1080 - 8 - 230 - 8);
  });

  it("sans place au-dessus, la hauteur est bornée par la barre du haut", () => {
    const p = placeMessages(scene(1920, 1080, [{ left: 246, top: 112, right: 786 }]));
    expect(1080 - p.bottom - p.maxH).toBeGreaterThanOrEqual(100);
  });
});
