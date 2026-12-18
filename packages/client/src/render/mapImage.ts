// Image de la carte vue de dessus : fond de la minicarte en partie, aperçu de la carte dans le salon.
// Eau, lave (orange vif), rivage, sommets enneigés, sol de chaque biome (render/biomes.ts) assombri pour que les unités ressortent,
// gisements en points de 2 × 2 pixels ; en option, un ombrage du relief (lumière du nord-ouest).
import { biomeMap } from "./biomes.ts";
import { DEPOSIT_COLORS, type MapData } from "./terrain.ts";

/** Image de S × S pixels de la carte `m` ; `shade` : relief ombré (aperçu du salon). */
export function paintMap(m: MapData, S: number, shade = false): ImageData {
  const img = new ImageData(S, S);
  const bm = biomeMap(m);
  const lc: [number, number, number] = [0, 0, 0];
  const at = (x: number, z: number) => m.heights[Math.min(m.h - 1, Math.max(0, z)) * m.w + Math.min(m.w - 1, Math.max(0, x))];
  // pas de l'ombrage : environ un pixel de l'image
  const st = Math.max(1, Math.round(m.w / S));
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = Math.floor((i / S) * m.w);
      const z = Math.floor((j / S) * m.h);
      const h = m.heights[z * m.w + x];
      let r: number, g: number, b: number;
      if (m.lava?.[z * m.w + x]) [r, g, b] = [235, 92, 22];
      else if (h < m.waterLevel) [r, g, b] = [30, 70, 105];
      else if (h - m.waterLevel < 3) [r, g, b] = [150, 140, 100]; // (carte plate : la terre est 4 au-dessus de l'eau)
      else if (h > 205) [r, g, b] = [190, 190, 195];
      else {
        const p = bm.pairAt(x + 0.5, z + 0.5);
        bm.colorAt(bm.chainAt(x + 0.5, z + 0.5, h, p), p, lc);
        [r, g, b] = lc.map((v) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 200)) as [number, number, number];
      }
      if (shade && h >= m.waterLevel && !m.lava?.[z * m.w + x]) {
        // pente vers la lumière (nord-ouest) : plus clair face à elle, plus sombre derrière
        const k = Math.min(1.45, Math.max(0.6, 1 + ((at(x - st, z - st) - at(x + st, z + st)) * 0.045) / st));
        r *= k;
        g *= k;
        b *= k;
      }
      const o = (j * S + i) * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  // lave : chaque case marque son pixel (un petit lac reste visible sur une image plus petite que la carte)
  if (m.lava) {
    for (let k = 0; k < m.lava.length; k++) {
      if (!m.lava[k]) continue;
      const o = (Math.floor(((Math.floor(k / m.w) + 0.5) / m.h) * S) * S + Math.floor((((k % m.w) + 0.5) / m.w) * S)) * 4;
      img.data[o] = 235;
      img.data[o + 1] = 92;
      img.data[o + 2] = 22;
    }
  }
  for (const s of m.spots) {
    const c = DEPOSIT_COLORS[s.kind] ?? 0xffffff;
    const i = Math.min(S - 2, Math.floor((s.x / m.w) * S));
    const j = Math.min(S - 2, Math.floor((s.y / m.h) * S));
    for (let d = 0; d < 4; d++) {
      const o = ((j + (d >> 1)) * S + i + (d & 1)) * 4;
      img.data[o] = (c >> 16) & 255;
      img.data[o + 1] = (c >> 8) & 255;
      img.data[o + 2] = c & 255;
    }
  }
  return img;
}
