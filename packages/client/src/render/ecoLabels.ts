// Étiquettes des débits de la Souche et des Anciens dans la vue économique : une toile 2D posée sur la vue 3D (sans
// clic), redessinée à chaque image tant que la vue est ouverte. Chaque étiquette suit son groupe de lieux et d'unités
// (render/ecoRates.ts) : une ligne par objet, son icône, sa production en vert (« +60 ») et sa consommation en rouge
// (« −12 »), par minute ; puis ce que coûte l'armée (eau bue par la Souche, énergie d'entretien des Anciens) : icône de
// l'objet, consommation, icône de l'unité la plus nombreuse et leur nombre (« ×15 »).
// Mise en page (textes, largeurs, hauteur du sol) à chaque regroupement ; à chaque image, seulement la projection
// et le dessin, sans allocation.
import * as THREE from "three/webgpu";
import type { GameData } from "@supreme/shared";
import { sprite, type SpriteCat } from "../ui/sprites.ts";
import { armyTexts, lineTexts, type RateGroup } from "./ecoRates.ts";
import { groundHeight, type MapData } from "./terrain.ts";

const FONT = '600 11px "JetBrains Mono", ui-monospace, monospace';
const ICON = 14;
const ROW = 16;
const PAD = 4;
const GAP = 3;
const PROD = "#4dffb0";
const CONS = "#ff6b78";
const COUNT = "#c9d4e0";
const BG = "rgba(8, 12, 18, 0.82)";
const EDGE = "rgba(150, 255, 200, 0.22)";
/** au-dessus des dalles (PLATE_TOP 0,22) */
const LIFT = 0.4;

/** Couleur d'un objet (pastille de repli de son icône). */
const hex = (c: number | undefined): string => "#" + (c ?? 0x999999).toString(16).padStart(6, "0");

interface Placed {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  items: number[];
  /** pastille de repli de chaque objet (icône pas encore chargée) */
  colors: string[];
  texts: string[];
  widths: number[];
  /** ligne de l'armée : type d'organisme, textes (eau, nombre) et leurs largeurs */
  army: { item: number; kind: number; color: string; texts: [string, string]; widths: [number, number] } | null;
}

export class EcoLabels {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private placed: Placed[] = [];
  private icons = new Map<string, HTMLImageElement | null>();
  private v = new THREE.Vector3();
  private shown = false;

  constructor(parent: HTMLElement) {
    const c = document.createElement("canvas");
    c.className = "ecolabels";
    c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
    parent.appendChild(c);
    this.canvas = c;
    this.ctx = c.getContext("2d");
  }

  /** Nouveaux groupes : textes et tailles des étiquettes, hauteur du sol sous chacune. */
  layout(groups: readonly RateGroup[], map: MapData, data: GameData): void {
    const ctx = this.ctx;
    this.placed = [];
    if (!ctx) return;
    ctx.font = FONT;
    for (const g of groups) {
      const texts: string[] = [];
      const widths: number[] = [];
      const items: number[] = [];
      const colors: string[] = [];
      let w = 0;
      for (const l of g.lines) {
        const [p, c] = lineTexts(l);
        const wp = p ? ctx.measureText(p).width : 0;
        const wc = c ? ctx.measureText(c).width : 0;
        items.push(l.item);
        colors.push(hex(data.items[l.item]?.color));
        texts.push(p, c);
        widths.push(wp, wc);
        w = Math.max(w, ICON + GAP + wp + (p && c ? GAP + 2 : 0) + wc);
      }
      let army: Placed["army"] = null;
      if (g.army) {
        const t = armyTexts(g.army);
        const aw: [number, number] = [ctx.measureText(t[0]).width, ctx.measureText(t[1]).width];
        army = { item: g.army.item, kind: g.army.kind, color: hex(data.items[g.army.item]?.color), texts: t, widths: aw };
        w = Math.max(w, ICON + GAP + aw[0] + GAP + 2 + ICON + 1 + aw[1]);
      }
      const rows = g.lines.length + (army ? 1 : 0);
      this.placed.push({ x: g.x, y: groundHeight(map, g.x, g.z) + LIFT, z: g.z, w: Math.ceil(w) + PAD * 2, h: rows * ROW + PAD * 2 - 2, items, colors, texts, widths, army });
    }
  }

  /** Efface la toile (vue fermée). */
  clear(): void {
    if (!this.shown || !this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.shown = false;
  }

  /** Dessine les étiquettes vues par la caméra. */
  draw(camera: THREE.Camera, data: GameData): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = FONT;
    ctx.textBaseline = "middle";
    ctx.lineWidth = 1;
    this.shown = true;
    const v = this.v;
    for (const p of this.placed) {
      v.set(p.x, p.y, p.z).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const sx = ((v.x + 1) / 2) * cw;
      const sy = ((1 - v.y) / 2) * ch;
      const x0 = Math.round(sx - p.w / 2);
      const y0 = Math.round(sy - p.h / 2);
      if (x0 > cw || y0 > ch || x0 + p.w < 0 || y0 + p.h < 0) continue;
      ctx.fillStyle = BG;
      ctx.strokeStyle = EDGE;
      ctx.beginPath();
      ctx.roundRect(x0 + 0.5, y0 + 0.5, p.w, p.h, 4);
      ctx.fill();
      ctx.stroke();
      for (let k = 0; k < p.items.length; k++) {
        const cy = y0 + PAD + k * ROW + ROW / 2 - 1;
        let x = x0 + PAD;
        this.drawItem(ctx, p.items[k], p.colors[k], x, cy, data);
        x += ICON + GAP;
        const tp = p.texts[k * 2];
        const tc = p.texts[k * 2 + 1];
        if (tp) {
          ctx.fillStyle = PROD;
          ctx.fillText(tp, x, cy);
          x += p.widths[k * 2] + GAP + 2;
        }
        if (tc) {
          ctx.fillStyle = CONS;
          ctx.fillText(tc, x, cy);
        }
      }
      const a = p.army;
      if (a) {
        const cy = y0 + PAD + p.items.length * ROW + ROW / 2 - 1;
        let x = x0 + PAD;
        this.drawItem(ctx, a.item, a.color, x, cy, data);
        x += ICON + GAP;
        ctx.fillStyle = CONS;
        ctx.fillText(a.texts[0], x, cy);
        x += a.widths[0] + GAP + 2;
        const img = this.icon("units", data.units[a.kind]?.key);
        if (img) ctx.drawImage(img, x, cy - ICON / 2, ICON, ICON);
        x += ICON + 1;
        ctx.fillStyle = COUNT;
        ctx.fillText(a.texts[1], x, cy);
      }
    }
  }

  /** Icône d'un objet, ou sa pastille de couleur tant qu'elle n'est pas prête (ou si elle manque). */
  private drawItem(ctx: CanvasRenderingContext2D, item: number, color: string, x: number, cy: number, data: GameData): void {
    const img = this.icon("items", data.items[item]?.key);
    if (img) ctx.drawImage(img, x, cy - ICON / 2, ICON, ICON);
    else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + ICON / 2, cy, ICON / 2 - 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Icône (objet ou unité), chargée une fois ; null tant qu'elle n'est pas prête ou si elle manque. */
  private icon(cat: SpriteCat, key: string | undefined): HTMLImageElement | null {
    if (!key) return null;
    const id = cat + "/" + key;
    let img = this.icons.get(id);
    if (img === undefined) {
      const url = sprite(cat, key);
      img = url ? new Image() : null;
      if (img && url) img.src = url;
      this.icons.set(id, img);
    }
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  dispose(): void {
    this.canvas.remove();
  }
}
