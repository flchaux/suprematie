// Arche déployée (sim/src/ancrage.rs, docs/spec/races.md) : ce qu'elle sort en se déployant, et le campement de 4 × 4
// cases posé sous elle (bâtiment « ark_dock » : générateur, soute du camp, atelier des chenillards).
// Déploiement (pivots « dep|… », avancement 0 en route, 1 déployée ; 15 s, repli 10 s) : les quatre stabilisateurs
// sortent des flancs puis descendent leur patin au sol ; les volets blindés du pont s'abattent en auvent, puis leurs
// jambes de force descendent ; le mât télescopique de proue monte en deux tronçons, fanion et lanterne en tête.
// Les pièces sont décrites déployées ; chaque étape dit le décalage ou la rotation à l'état replié.
// Repère de l'Arche : +x à droite, +y en haut, +z vers l'avant ; pont à y = 0,97, bord du pont à x = ±1,05.
import type { Part, Vec3 } from "../types.ts";
import { q, coffre } from "./commun.ts";
import { cable } from "../details.ts";

/** Stabilisateurs : longitudinale (z) et sens (s = 1 à droite, -1 à gauche) de chacun. */
const STABS: [number, 1 | -1, string][] = [
  [1.62, 1, "ad"],
  [1.62, -1, "ag"],
  [-1.72, 1, "rd"],
  [-1.72, -1, "rg"],
];

/** Ce que l'Arche sort en se déployant (à ajouter à son modèle). */
export function deploiementArche(): Part[] {
  const p: Part[] = [];
  // stabilisateurs : poutre sous le bord du pont et fourreau de vérin ; tige et patin dans le fourreau, en route
  for (const [z, s, nom] of STABS) {
    const sortie = `dep|t:${q(-s * 0.78)},0,0:0:0.45#stab_${nom}`;
    const patin = `dep|t:${q(-s * 0.78)},0,0:0:0.45|t:0,0.42,0:0.45:0.8#stabp_${nom}`;
    const x = q(s * 1.78);
    p.push(
      { shape: "box", size: [0.9, 0.12, 0.16], pos: [q(s * 1.36), 0.84, z], color: "hazard", pivot: sortie },
      { shape: "box", size: [0.86, 0.03, 0.17], pos: [q(s * 1.36), 0.915, z], color: "dark", fine: true, pivot: sortie },
      { shape: "cylinder", sides: 8, radius: 0.085, height: 0.46, pos: [x, 0.66, z], color: "metal", pivot: sortie },
      { shape: "cylinder", sides: 8, radius: 0.1, height: 0.05, pos: [x, 0.9, z], color: "dark", fine: true, pivot: sortie },
      { shape: "cylinder", sides: 6, radius: 0.05, height: 0.42, pos: [x, 0.25, z], color: "steel", pivot: patin },
      { shape: "cylinder", sides: 8, radius: 0.2, radiusTop: 0.13, height: 0.06, pos: [x, 0.03, z], color: "rust", pivot: patin },
      { shape: "box", size: [0.3, 0.015, 0.04], pos: [x, 0.065, z], color: "hazard", fine: true, pivot: patin },
    );
  }
  // volets blindés des flancs, abattus en auvent (charnière au bord du pont) ; dessous rayé, liseré aux couleurs
  for (const s of [1, -1] as const) {
    const volet = `dep|r:z,${s * 102}:0:0.5#volet_${s > 0 ? "d" : "g"}`;
    const z = 0.95;
    p.push(
      { use: "axe", pos: [q(s * 1.05), 0.95, z], pivot: volet },
      { shape: "box", size: [0.9, 0.035, 1.2], pos: [q(s * 1.5), 0.86, z], rot: [0, 0, s * -12], color: "metal", parent: volet },
      { shape: "box", size: [0.86, 0.01, 1.14], pos: [q(s * 1.5), 0.837, z], rot: [0, 0, s * -12], color: "dry", parent: volet, fine: true },
      { shape: "box", size: [0.04, 0.05, 1.2], pos: [q(s * 1.94), 0.77, z], color: "faction", parent: volet },
      ...[-0.4, 0, 0.4].map((dz): Part => ({ shape: "box", size: [0.82, 0.012, 0.05], pos: [q(s * 1.5), 0.882, q(z + dz)], rot: [0, 0, s * -12], color: "rust", parent: volet, fine: true })),
    );
    // jambes de force sous le bord de l'auvent : rangées derrière le volet relevé, elles descendent ensuite
    const etai = `dep|t:${q(-s * 0.86)},0.5,0:0.5:0.85#etai_${s > 0 ? "d" : "g"}`;
    for (const dz of [-0.52, 0.52]) {
      p.push(
        { shape: "cylinder", sides: 6, radius: 0.03, height: 0.76, pos: [q(s * 1.9), 0.38, q(z + dz)], color: "steel", pivot: etai },
        { shape: "cylinder", sides: 6, radius: 0.07, height: 0.03, pos: [q(s * 1.9), 0.015, q(z + dz)], color: "dark", pivot: etai, fine: true },
      );
    }
  }
  // mât télescopique de proue (côté droit) : fourreau fixe, deux tronçons qui montent l'un après l'autre
  const mx = 0.86;
  const mz = 1.98;
  const t2 = "dep|t:0,-0.8,0:0.4:0.75#mat_2";
  const t3 = "dep|t:0,-1.6,0:0.4:1#mat_3";
  p.push(
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.55, pos: [mx, 1.24, mz], color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.1, height: 0.05, pos: [mx, 1.5, mz], color: "hazard", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.06, height: 0.85, pos: [mx, 1.88, mz], color: "steel", pivot: t2 },
    { shape: "cylinder", sides: 8, radius: 0.072, height: 0.04, pos: [mx, 2.29, mz], color: "dark", pivot: t2, fine: true },
    { shape: "cylinder", sides: 6, radius: 0.04, height: 0.85, pos: [mx, 2.7, mz], color: "metal", pivot: t3 },
    { shape: "box", size: [0.02, 0.26, 0.44], pos: [mx, 2.92, q(mz - 0.23)], color: "faction", pivot: t3, fine: true },
    { shape: "box", size: [0.36, 0.03, 0.03], pos: [mx, 3.0, mz], color: "steel", pivot: t3, fine: true },
    { shape: "sphere", radius: 0.07, pos: [mx, 3.17, mz], color: "amber", pivot: t3 },
    { shape: "cylinder", sides: 5, radius: 0.012, height: 0.36, pos: [q(mx + 0.16), 3.2, mz], color: "steel", pivot: t3, fine: true },
  );
  return p;
}

/** Plot d'ancrage d'un coin du campement : dalle, bitte d'amarrage, chaîne tendue vers l'Arche, liseré rayé. */
function plot(x: number, z: number): Part[] {
  const sx = Math.sign(x);
  const sz = Math.sign(z);
  return [
    { shape: "bevel", size: [0.5, 0.1, 0.5], pos: [x, 0.05, z], bevel: 0.03, color: "metal" },
    { shape: "box", size: [0.52, 0.02, 0.06], pos: [x, 0.11, q(z - sz * 0.22)], color: "hazard", fine: true },
    { shape: "cylinder", sides: 8, radius: 0.08, height: 0.22, pos: [x, 0.21, z], color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.11, height: 0.04, pos: [x, 0.33, z], color: "dark", fine: true },
    cable([[x, 0.25, z], [q(x - sx * 0.5), 0.12, q(z - sz * 0.5)], [q(x - sx * 0.9), 0.04, q(z - sz * 0.9)]], 0.02, "steel"),
  ];
}

/** Lampadaire de chantier : poteau, bras, lanterne. */
function lampe(pos: Vec3): Part[] {
  const [x, , z] = pos;
  return [
    { shape: "cylinder", sides: 6, radius: 0.035, height: 1.3, pos: [x, 0.65, z], color: "steel" },
    { shape: "box", size: [0.3, 0.03, 0.03], pos: [q(x - Math.sign(x) * 0.13), 1.28, z], color: "dark", fine: true },
    { shape: "sphere", radius: 0.07, pos: [q(x - Math.sign(x) * 0.26), 1.22, z], color: "glow" },
  ];
}

/**
 * Campement de l'Arche déployée (« ark_dock », 4 × 4 cases, ±2 ici) : l'Arche en occupe le milieu, quelle que soit son
 * orientation ; autour d'elle, au ras du sol, les plots d'ancrage des coins, le groupe électrogène et sa prise, la
 * soute du camp (caisses et fûts), un touret de câble, des lampadaires et des chemins de câbles jusqu'au milieu.
 */
export function campArche(): Part[] {
  const p: Part[] = [];
  // sol : tôles de roulement en croix sous l'Arche, bordées de rayures
  p.push(
    { shape: "box", size: [3.2, 0.02, 0.9], pos: [0, 0.01, 0], color: "rust" },
    { shape: "box", size: [0.9, 0.02, 3.2], pos: [0, 0.012, 0], color: "rust" },
    ...[-1, 1].flatMap((s): Part[] => [
      { shape: "box", size: [0.3, 0.025, 0.9], pos: [q(s * 1.75), 0.013, 0], color: "hazard", fine: true },
      { shape: "box", size: [0.9, 0.025, 0.3], pos: [0, 0.014, q(s * 1.75)], color: "hazard", fine: true },
    ]),
  );
  // plots d'ancrage des quatre coins
  for (const [x, z] of [[1.72, 1.72], [-1.72, 1.72], [1.72, -1.72], [-1.72, -1.72]] as const) p.push(...plot(x, z));
  // groupe électrogène (bord droit, à l'avant) : sur patins, capot rayé, prise de cuivre, échappement, voyant
  const g: Vec3 = [1.62, 0, 0.9];
  p.push(
    { shape: "box", size: [0.7, 0.06, 0.1], pos: [g[0], 0.03, q(g[2] + 0.24)], color: "rust" },
    { shape: "box", size: [0.7, 0.06, 0.1], pos: [g[0], 0.03, q(g[2] - 0.24)], color: "rust" },
    { shape: "bevel", size: [0.56, 0.34, 0.6], pos: [g[0], 0.23, g[2]], bevel: 0.05, color: "hazard" },
    { shape: "box", size: [0.58, 0.05, 0.28], pos: [g[0], 0.32, g[2]], color: "faction" },
    { shape: "box", size: [0.46, 0.03, 0.5], pos: [g[0], 0.415, g[2]], color: "dark", fine: true },
    { shape: "cylinder", sides: 10, radius: 0.13, height: 0.1, pos: [q(g[0] - 0.32), 0.22, g[2]], rot: [0, 0, 90], color: "copper" },
    { shape: "tube", radius: 0.03, sides: 5, path: [[q(g[0] + 0.12), 0.4, q(g[2] - 0.18)], [q(g[0] + 0.12), 0.68, q(g[2] - 0.18)], [q(g[0] + 0.18), 0.74, q(g[2] - 0.18)]], bend: 0.05, color: "rust" },
    { shape: "box", size: [0.08, 0.08, 0.02], pos: [q(g[0] - 0.1), 0.26, q(g[2] + 0.305)], color: "glow", fine: true },
    // câble du groupe jusqu'au milieu (sous l'Arche)
    cable([[q(g[0] - 0.38), 0.22, g[2]], [q(g[0] - 0.6), 0.03, q(g[2] - 0.1)], [0.6, 0.03, 0.35]], 0.03, "black"),
  );
  // soute du camp (bord gauche, à l'arrière) : caisses sanglées, palette, fûts cerclés
  p.push(
    { shape: "box", size: [0.7, 0.05, 0.5], pos: [-1.6, 0.025, -0.75], color: "wood" },
    ...coffre([-1.7, 0.2, -0.85], [0.32, 0.3, 0.3], "wood"),
    ...coffre([-1.45, 0.17, -0.6], [0.28, 0.24, 0.26], "rust"),
    ...coffre([-1.66, 0.43, -0.82], [0.24, 0.16, 0.22], "faction"),
    { shape: "cylinder", sides: 8, radius: 0.11, height: 0.3, pos: [-1.72, 0.15, 0.2], color: "red", repeat: { count: 3, step: [0, 0, 0.24] } },
    { shape: "cylinder", sides: 8, radius: 0.114, height: 0.02, pos: [-1.72, 0.22, 0.2], color: "dark", fine: true, repeat: { count: 3, step: [0, 0, 0.24] } },
  );
  // touret de câble (arrière droit), lampadaires (avant gauche, arrière droit)
  p.push(
    { shape: "cylinder", sides: 12, radius: 0.24, height: 0.05, pos: [1.25, 0.24, -1.72], rot: [90, 0, 0], color: "wood", repeat: { count: 2, step: [0, 0, 0.24] } },
    { shape: "cylinder", sides: 10, radius: 0.15, height: 0.2, pos: [1.25, 0.24, -1.6], rot: [90, 0, 0], color: "black" },
    ...lampe([-1.9, 0, 1.2]),
    ...lampe([1.9, 0, -1.15]),
  );
  // piquets de balisage aux milieux des bords, cordon entre eux et les plots
  for (const [x, z] of [[0, 1.92], [0, -1.92], [1.92, 0], [-1.92, 0]] as const) {
    p.push({ shape: "cylinder", sides: 5, radius: 0.03, height: 0.4, pos: [x, 0.2, z], color: "hazard" });
  }
  return p;
}
