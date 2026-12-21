// Artefacts des Anciens (sim/src/legataires/artefacts.rs) : grands vestiges posés sur la carte, que les navettes de
// recherche étudient. Ce sont des clins d'œil à des genres de la science-fiction (porte de pierre, vaisseaux échoués,
// machines de guerre, monstres géants, jeux vidéo), dessinés ici avec leurs propres formes et couleurs.
//
// Ces pièces sont le repli des modèles Sculta (assets/sculta/art_*.sculta), qui les dessinent en jeu.
//
// Repère : une unité vaut une case, x est la plus grande dimension du bâtiment (le jeu met la plus grande largeur du
// modèle à la largeur du bâtiment), sol en y = 0.
import type { Model, Part, Vec3 } from "./types.ts";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Point (x, y, z) tourné de `a` degrés autour de l'axe x, puis décalé de `o`. */
function rotX(p: Vec3, a: number, o: Vec3 = [0, 0, 0]): Vec3 {
  const c = Math.cos(rad(a));
  const s = Math.sin(rad(a));
  return [r3(p[0] + o[0]), r3(p[1] * c - p[2] * s + o[1]), r3(p[1] * s + p[2] * c + o[2])];
}

/** Tas de sable ou de terre : dôme aplati de rayon `r`, de hauteur `h`. */
const mound = (pos: Vec3, r: number, h: number, color: Part["color"] = "dry"): Part => ({
  shape: "lathe",
  profile: [[r, 0], [r * 0.8, h * 0.4], [r * 0.45, h * 0.85], [0, h]],
  pos,
  color,
});

/** Éboulis : quelques blocs de pierre posés autour du centre, places fixes. */
const rubble = (spots: [number, number, number][], color: Part["color"] = "rock"): Part[] =>
  spots.map(([x, z, s], i) => ({ shape: "bevel", size: [s, s * 0.6, s * 0.8], pos: [x, s * 0.25, z], rot: [i * 7, i * 37, i * 11], bevel: s * 0.15, color }));

// ---------- Anneau de pierre à runes (6 × 4) ----------

/** Centre et rayon de l'anneau dressé. */
const RING_Y = 2.75;
const RING_R = 1.95;

const porte: Model = {
  skin: "legat",
  parts: [
    // estrade à trois marches vers l'avant
    { shape: "bevel", size: [5.6, 0.35, 2.4], pos: [0, 0.175, -0.4], bevel: 0.06, color: "rock" },
    { shape: "bevel", size: [4.2, 0.3, 0.5], pos: [0, 0.15, 1.05], bevel: 0.05, color: "rock" },
    { shape: "bevel", size: [3.4, 0.18, 0.4], pos: [0, 0.09, 1.45], bevel: 0.04, color: "concrete" },
    // socles de l'anneau
    { shape: "wedge", size: [1.0, 0.9, 1.1], pos: [-1.55, 0.8, -0.4], color: "rock" },
    { shape: "wedge", size: [1.0, 0.9, 1.1], pos: [1.55, 0.8, -0.4], rot: [0, 180, 0], color: "rock" },
    // anneau de pierre, dressé (axe le long de z), et sa bague intérieure sombre
    { shape: "torus", radius: RING_R, tube: 0.36, sides: 40, tubeSides: 8, pos: [0, RING_Y, -0.4], rot: [90, 0, 0], color: "concrete" },
    { shape: "torus", radius: RING_R - 0.3, tube: 0.1, sides: 40, pos: [0, RING_Y, -0.4], rot: [90, 0, 0], color: "dark" },
    // voile lumineux dans l'anneau
    { shape: "cylinder", sides: 32, radius: RING_R - 0.38, height: 0.06, pos: [0, RING_Y, -0.4], rot: [90, 0, 0], color: "glow" },
    // blocs de pierre sertis tout autour, runes lumineuses entre eux
    ...Array.from({ length: 12 }, (_, i): Part[] => {
      const a = (i / 12) * 360;
      const x = Math.sin(rad(a)) * (RING_R + 0.05);
      const y = Math.cos(rad(a)) * (RING_R + 0.05);
      const b = ((i + 0.5) / 12) * 360;
      return [
        { shape: "bevel", size: [0.55, 0.42, 0.95], pos: [r3(x), r3(RING_Y + y), -0.4], rot: [0, 0, -a], bevel: 0.06, color: "rock" },
        { shape: "box", size: [0.12, 0.2, 0.82], pos: [r3(Math.sin(rad(b)) * (RING_R + 0.2)), r3(RING_Y + Math.cos(rad(b)) * (RING_R + 0.2)), -0.4], rot: [0, 0, -b], color: "glow" },
      ];
    }).flat(),
    // borne de pierre à la console lumineuse, de côté
    { shape: "cylinder", sides: 8, radius: 0.32, radiusTop: 0.24, height: 1.0, pos: [2.3, 0.85, 0.7], color: "rock" },
    { shape: "cylinder", sides: 8, radius: 0.45, height: 0.14, pos: [2.3, 1.4, 0.7], rot: [-20, 0, 0], color: "concrete" },
    { shape: "sphere", radius: 0.14, detail: 1, pos: [2.3, 1.5, 0.72], color: "glow" },
    // pierres tombées
    ...rubble([[-2.5, 1.2, 0.4], [-2.2, -1.5, 0.3], [2.6, -1.4, 0.35]]),
  ],
};

// ---------- Épave de vaisseau organique (12 × 7) ----------

const ruche: Model = {
  parts: [
    // sable amoncelé contre la coque
    mound([0.5, 0, 0], 5.4, 0.7),
    mound([-4.0, 0, 1.6], 2.0, 0.5),
    // coque nervurée, couchée le long de x, l'avant enfoncé dans le sol
    {
      shape: "loft",
      sections: [[-5.8, 0.4, 0.3, 0.3], [-4.6, 1.6, 1.0, 0.9], [-2.4, 2.6, 1.6, 1.3], [0.4, 3.0, 1.8, 1.4], [2.8, 2.5, 1.5, 1.1], [4.6, 1.5, 0.9, 0.6], [5.8, 0.3, 0.2, 0.1]],
      sides: 16,
      rot: [0, 90, 0],
      color: "dark",
    },
    // nervures transversales
    ...[-3.6, -2.2, -0.8, 0.6, 2.0, 3.4].map((x, i): Part => ({ shape: "torus", radius: [1.5, 2.1, 2.4, 2.4, 2.0, 1.5][i], tube: 0.14, sides: 24, arc: 200, pos: [x, [0.95, 1.2, 1.35, 1.35, 1.15, 0.85][i], 0], rot: [0, 0, 90], color: "black" })),
    // épines sur le dos, plus longues au milieu
    ...[-4.0, -2.8, -1.6, -0.4, 0.8, 2.0, 3.2, 4.2].map((x, i): Part => ({ shape: "cone", sides: 5, radius: 0.28, height: [0.9, 1.4, 1.9, 2.3, 2.1, 1.6, 1.1, 0.7][i], pos: [x, [2.1, 2.7, 3.2, 3.4, 3.3, 2.8, 2.3, 1.6][i], 0], rot: [0, 0, -15 + i * 3], color: "dark" })),
    // épines de flanc
    ...[-2.6, -0.2, 2.2].map((x): Part => ({ shape: "cone", sides: 5, radius: 0.22, height: 1.6, pos: [x, 1.3, 2.4], rot: [70, 0, 0], color: "black", mirror: false })),
    ...[-2.6, -0.2, 2.2].map((x): Part => ({ shape: "cone", sides: 5, radius: 0.22, height: 1.6, pos: [x, 1.3, -2.4], rot: [-70, 0, 0], color: "black" })),
    // alvéoles lumineuses le long des flancs
    ...[-3.2, -1.8, -0.4, 1.0, 2.4].flatMap((x): Part[] => [
      { shape: "sphere", radius: 0.22, detail: 1, pos: [x, 1.6, 1.95], color: "amber" },
      { shape: "sphere", radius: 0.22, detail: 1, pos: [x, 1.6, -1.95], color: "amber" },
    ]),
    // nageoire arrachée, posée de travers à côté
    { shape: "wedge", size: [2.4, 0.25, 1.4], pos: [3.8, 0.4, 2.7], rot: [0, 30, 12], color: "dark" },
    ...rubble([[-5.2, -2.6, 0.5], [4.8, -2.8, 0.4], [1.2, 3.1, 0.45]], "dark"),
  ],
};

// ---------- Pyramide d'atterrissage (8 × 8) ----------

const pyramide: Model = {
  parts: [
    // socle et quatre gradins de pierre jaune (pyramide égyptienne inachevée)
    { shape: "bevel", size: [8, 0.3, 8], pos: [0, 0.15, 0], bevel: 0.08, color: "rock" },
    { shape: "cylinder", sides: 4, radius: 5.2, radiusTop: 4.2, height: 1.1, pos: [0, 0.85, 0], rot: [0, 45, 0], color: "hazard" },
    { shape: "cylinder", sides: 4, radius: 4.2, radiusTop: 3.2, height: 1.1, pos: [0, 1.95, 0], rot: [0, 45, 0], color: "hazard" },
    { shape: "cylinder", sides: 4, radius: 3.2, radiusTop: 2.3, height: 1.0, pos: [0, 3.0, 0], rot: [0, 45, 0], color: "hazard" },
    { shape: "cylinder", sides: 4, radius: 2.3, radiusTop: 1.7, height: 0.8, pos: [0, 3.9, 0], rot: [0, 45, 0], color: "hazard" },
    // bandeaux sombres entre les gradins
    ...[1.42, 2.52, 3.52].map((y, i): Part => ({ shape: "cylinder", sides: 4, radius: [4.25, 3.25, 2.35][i], height: 0.08, pos: [0, y, 0], rot: [0, 45, 0], color: "rock" })),
    // aire de pose au sommet, cercle lumineux et repères
    { shape: "cylinder", sides: 4, radius: 1.75, height: 0.12, pos: [0, 4.36, 0], rot: [0, 45, 0], color: "concrete" },
    { shape: "torus", radius: 0.8, tube: 0.06, sides: 24, pos: [0, 4.44, 0], color: "amber" },
    ...[0, 90, 180, 270].map((a): Part => ({ shape: "box", size: [0.12, 0.06, 0.4], pos: [r3(Math.sin(rad(a)) * 1.05), 4.44, r3(Math.cos(rad(a)) * 1.05)], rot: [0, a, 0], color: "amber" })),
    // grand escalier sur la face avant
    ...Array.from({ length: 8 }, (_, i): Part => ({ shape: "box", size: [1.3, 0.5, 0.5], pos: [0, r3(0.5 + i * 0.5), r3(3.95 - i * 0.42)], color: "concrete" })),
    // obélisques aux quatre coins
    ...[[3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [-3.5, -3.5]].flatMap(([x, z]): Part[] => [
      { shape: "cylinder", sides: 4, radius: 0.3, radiusTop: 0.18, height: 2.0, pos: [x, 1.3, z], rot: [0, 45, 0], color: "rock" },
      { shape: "cone", sides: 4, radius: 0.18, height: 0.35, pos: [x, 2.47, z], rot: [0, 45, 0], color: "amber" },
    ]),
  ],
};

// ---------- Station sphérique écrasée (8 × 8) ----------

/** Rayon de la sphère, hauteur de son centre (en partie sous le sol). */
const SPH_R = 3.4;
const SPH_Y = 1.6;

const station: Model = {
  parts: [
    // cratère : bourrelet de terre autour
    { shape: "torus", radius: 3.6, tube: 0.4, sides: 32, pos: [0, 0.1, 0], color: "rock" },
    mound([0, 0, 0], 4.0, 0.4, "dry"),
    // coque sphérique grise, enfoncée
    { shape: "lathe", profile: [[SPH_R * 0.94, -SPH_R * 0.34], [SPH_R, 0], [SPH_R * 0.87, SPH_R * 0.5], [SPH_R * 0.5, SPH_R * 0.87], [0, SPH_R]].map(([r, y]) => [r3(r), r3(y)] as [number, number]), pos: [0, SPH_Y, 0], color: "metal" },
    // deux anneaux d'amarrage autour de la coque, l'un brisé
    { shape: "torus", radius: SPH_R + 0.25, tube: 0.16, sides: 40, pos: [0, SPH_Y + 0.5, 0], rot: [8, 0, 4], color: "steel" },
    { shape: "torus", radius: SPH_R * 0.8, tube: 0.12, sides: 32, arc: 250, pos: [0, SPH_Y + 2.2, 0], rot: [-6, 30, 0], color: "steel" },
    // plaques sombres en couronnes sur la coque
    ...[25, 50].flatMap((lat, k): Part[] => [
      {
        shape: "box",
        size: [0.9, 0.12, 0.6],
        pos: [0, r3(SPH_Y + Math.sin(rad(lat)) * SPH_R), r3(Math.cos(rad(lat)) * SPH_R)],
        rot: [90 - lat, 0, 0],
        color: "dark",
        repeat: { count: k ? 8 : 12, turn: k ? 45 : 30, start: k * 15 },
      },
    ]),
    // fentes lumineuses (fissures de la chute)
    { shape: "box", size: [0.1, 1.6, 0.1], pos: [1.6, SPH_Y + 1.5, 2.5], rot: [30, 0, 40], color: "glow" },
    { shape: "box", size: [0.1, 1.2, 0.1], pos: [-2.2, SPH_Y + 1.0, 2.2], rot: [-20, 0, -35], color: "glow" },
    // antennes tordues au sommet
    { shape: "cylinder", sides: 6, radius: 0.08, height: 1.8, pos: [0.4, SPH_Y + SPH_R + 0.8, 0.2], rot: [0, 0, 18], color: "steel" },
    { shape: "cylinder", sides: 6, radius: 0.06, height: 1.2, pos: [-0.5, SPH_Y + SPH_R + 0.5, -0.3], rot: [25, 0, -10], color: "steel" },
    { shape: "sphere", radius: 0.16, detail: 1, pos: [0.68, SPH_Y + SPH_R + 1.65, 0.2], color: "red" },
    // panneaux arrachés autour
    ...rubble([[3.7, 1.8, 0.5], [-3.5, -2.0, 0.6], [2.6, -3.3, 0.45], [-1.5, 3.7, 0.4]], "metal"),
  ],
};

// ---------- Épave de croiseur en flèche (12 × 5) ----------

/** Coque en pointe de flèche vue de dessus (x vers la pointe, z de côté), extrudée en hauteur. */
const HULL: [number, number][] = [[5.8, 0], [-4.6, 2.4], [-5.6, 2.0], [-5.6, -2.0], [-4.6, -2.4]];

const croiseur: Model = {
  parts: [
    // sable : la pointe s'enfonce
    mound([4.8, 0, 0], 1.8, 0.8),
    mound([-1.0, 0, 2.6], 2.2, 0.4),
    // coque basse, puis coque haute plus petite (profil dans le plan xy, extrudé selon z, puis couché)
    { shape: "extrude", profile: HULL.map(([x, z]) => [x, z] as [number, number]), depth: 0.9, pos: [0, 0.75, 0], rot: [90, 0, 0], bevel: 0.08, color: "light" },
    { shape: "extrude", profile: HULL.map(([x, z]) => [r3(x * 0.72 - 1.0), r3(z * 0.62)] as [number, number]), depth: 0.6, pos: [0, 1.45, 0], rot: [90, 0, 0], bevel: 0.06, color: "concrete" },
    // arête centrale et nervures
    { shape: "wedge", size: [6.0, 0.5, 0.7], pos: [-0.4, 1.95, 0], rot: [0, 90, 0], color: "light" },
    ...[-3.4, -2.0, -0.6, 0.8].map((x): Part => ({ shape: "box", size: [0.14, 0.18, 3.0 - (x + 3.4) * 0.35], pos: [x, 1.8, 0], color: "dark" })),
    // ailerons latéraux, l'un cassé
    { shape: "wedge", size: [2.2, 0.2, 1.2], pos: [-3.6, 0.9, 2.9], rot: [0, 0, 0], color: "concrete" },
    { shape: "wedge", size: [1.2, 0.2, 0.9], pos: [-3.9, 0.5, -2.8], rot: [20, 0, 0], color: "concrete" },
    // bloc moteur à l'arrière, trois tuyères éteintes
    { shape: "bevel", size: [1.2, 1.6, 3.4], pos: [-5.0, 1.3, 0], bevel: 0.12, color: "metal" },
    ...[-1.0, 0, 1.0].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.42, radiusTop: 0.3, height: 0.7, pos: [-5.85, 1.3, z], rot: [0, 0, 90], color: "dark" })),
    ...[-1.0, 0, 1.0].map((z): Part => ({ shape: "cylinder", sides: 10, radius: 0.24, height: 0.05, pos: [-6.2, 1.3, z], rot: [0, 0, 90], color: "amber" })),
    // passerelle de commandement basse, vitrée
    { shape: "bevel", size: [1.4, 0.7, 1.6], pos: [-3.2, 2.5, 0], bevel: 0.1, color: "light" },
    { shape: "box", size: [0.08, 0.16, 1.3], pos: [-2.5, 2.6, 0], color: "glass" },
    // cassure : une fissure lumineuse au milieu de la coque
    { shape: "box", size: [0.12, 0.2, 3.2], pos: [0.6, 1.3, 0], rot: [0, 18, 0], color: "glow" },
    ...rubble([[1.5, 2.6, 0.5], [-2.0, -2.8, 0.4], [3.3, -1.9, 0.35]], "metal"),
  ],
};

// ---------- Marcheur géant renversé (10 × 4) ----------

/** Patte du marcheur couché sur le flanc : de la hanche `h` vers le haut et de côté, genou `k`, pied `f`. */
function patte(h: Vec3, k: Vec3, f: Vec3): Part[] {
  return [
    { shape: "tube", path: [h, k], radius: 0.24, color: "metal" },
    { shape: "tube", path: [k, f], radius: 0.2, color: "metal" },
    { shape: "sphere", radius: 0.32, detail: 1, pos: k, color: "dark" },
    { shape: "cylinder", sides: 8, radius: 0.5, height: 0.25, pos: f, rot: [70, 0, 0], color: "dark" },
  ];
}

const marcheur: Model = {
  parts: [
    // neige tassée autour
    ...[[-1.5, 0, 4.0], [2.5, 0.4, 3.2], [-3.8, -0.3, 2.2]].map(([x, z, r]): Part => ({ shape: "cylinder", sides: 14, radius: r, height: 0.06, pos: [x, 0.03, z], color: "snow" })),
    // caisse du corps, couchée sur le flanc gauche
    { shape: "loft", sections: [[-2.8, 1.0, 0.9, 1.0], [-1.8, 1.25, 1.05, 1.05], [1.6, 1.25, 1.05, 1.05], [2.6, 0.9, 0.85, 1.0]], sides: 12, round: 5, rot: [0, 90, 0], color: "metal" },
    // plaques de blindage et hublots
    ...[-1.4, -0.2, 1.0].map((x): Part => ({ shape: "bevel", size: [1.0, 0.12, 1.5], pos: [x, 2.05, -0.1], bevel: 0.04, color: "concrete" })),
    ...[-1.6, -0.6, 0.4, 1.4].map((x): Part => ({ shape: "cylinder", sides: 8, radius: 0.14, height: 0.06, pos: [x, 1.0, -1.07], rot: [90, 0, 0], color: "amber" })),
    // tourelle de capteurs (dôme) au bout d'un cou court, couchée vers +x
    { shape: "cylinder", sides: 8, radius: 0.35, height: 0.9, pos: [3.0, 1.0, 0], rot: [0, 0, 90], color: "dark" },
    { shape: "lathe", profile: [[0, -0.4], [0.7, -0.35], [0.9, 0], [0.85, 0.3], [0.55, 0.75], [0, 0.9]], pos: [3.95, 1.0, 0], rot: [0, 0, -90], color: "metal" },
    { shape: "torus", radius: 0.78, tube: 0.06, sides: 20, pos: [3.95, 1.0, 0], rot: [0, 0, 90], color: "red" },
    // quatre pattes en l'air, sur le flanc +z
    ...patte([-2.0, 1.3, 0.9], [-2.6, 2.5, 2.0], [-2.3, 2.2, 3.2]),
    ...patte([-1.2, 1.3, 0.9], [-0.8, 2.9, 1.7], [-1.3, 3.2, 2.9]),
    ...patte([1.2, 1.3, 0.9], [1.6, 2.6, 1.9], [1.2, 2.3, 3.1]),
    ...patte([2.0, 1.3, 0.9], [2.6, 3.0, 1.6], [2.9, 3.4, 2.7]),
    ...rubble([[-4.4, -1.2, 0.5], [4.6, 1.3, 0.4]], "metal"),
  ],
};

// ---------- Chasseur écrasé (5 × 5) ----------

/** Centre du chasseur, et son piqué (degrés) : le nez s'enfonce dans le sol. */
const FC: Vec3 = [0, 1.5, -0.3];
const DIVE = 40;
const fc = (p: Vec3): Vec3 => rotX(p, DIVE, FC);

const chasseur: Model = {
  parts: [
    // cratère
    { shape: "torus", radius: 1.9, tube: 0.35, sides: 24, pos: [0, 0.05, 0.9], color: "rock" },
    { shape: "cylinder", sides: 20, radius: 1.8, height: 0.04, pos: [0, 0.02, 0.9], color: "black" },
    // fuselage, nez vers +z avant le piqué
    { shape: "loft", sections: [[-1.6, 0.32, 0.3], [-0.6, 0.42, 0.38], [0.8, 0.35, 0.32], [1.9, 0.12, 0.12]], sides: 12, round: 3, pos: FC, rot: [DIVE, 0, 0], color: "light" },
    // verrière
    { shape: "sphere", radius: 0.3, detail: 1, pos: fc([0, 0.32, 0.3]), color: "vitre" },
    // ailes delta et dérives jumelles
    { shape: "wedge", size: [2.6, 0.08, 1.6], pos: fc([1.4, 0, -0.7]), rot: [DIVE, 0, 0], color: "concrete" },
    { shape: "wedge", size: [2.6, 0.08, 1.6], pos: fc([-1.4, 0, -0.7]), rot: [DIVE, 180, 0], color: "concrete" },
    { shape: "wedge", size: [0.08, 0.8, 0.9], pos: fc([0.35, 0.6, -1.2]), rot: [DIVE, 0, 0], color: "light" },
    { shape: "wedge", size: [0.08, 0.8, 0.9], pos: fc([-0.35, 0.6, -1.2]), rot: [DIVE, 0, 0], color: "light" },
    // réacteur arrière, encore chaud
    { shape: "loft", sections: [[-0.3, 0.24, 0.24], [0.3, 0.24, 0.24]], sides: 10, pos: fc([0, 0, -1.8]), rot: [DIVE, 0, 0], color: "dark" },
    { shape: "sphere", radius: 0.18, detail: 1, pos: fc([0, 0, -2.1]), color: "amber" },
    // bandes de couleur sur les ailes
    { shape: "box", size: [0.9, 0.1, 0.18], pos: fc([1.6, 0.03, -0.9]), rot: [DIVE, 0, 0], color: "red" },
    { shape: "box", size: [0.9, 0.1, 0.18], pos: fc([-1.6, 0.03, -0.9]), rot: [DIVE, 0, 0], color: "red" },
    // terre projetée
    mound([0, 0, 2.1], 1.0, 0.5, "rock"),
    ...rubble([[1.9, 2.0, 0.3], [-1.8, 1.6, 0.35], [2.2, -1.6, 0.25]]),
  ],
};

// ---------- Carcasse de robot chromé (10 × 4) ----------

const robot: Model = {
  parts: [
    // terre remuée sous lui
    mound([0, 0, 0], 4.6, 0.35, "rock"),
    // crâne couché vers +x, visière d'un seul œil rouge
    { shape: "loft", sections: [[-0.6, 0.55, 0.6], [0, 0.7, 0.72], [0.6, 0.6, 0.55], [0.8, 0.35, 0.3]], sides: 12, round: 3, pos: [3.9, 0.75, 0], rot: [0, 90, 0], color: "steel" },
    { shape: "box", size: [0.12, 0.16, 0.9], pos: [4.65, 0.95, 0], color: "red" },
    { shape: "bevel", size: [0.6, 0.3, 0.8], pos: [4.1, 0.3, 0], bevel: 0.06, color: "metal" },
    // cou et colonne vertébrale
    { shape: "tube", path: [[3.3, 0.7, 0], [2.4, 0.7, 0], [0, 0.65, 0], [-2.2, 0.6, 0]], radius: 0.18, color: "metal" },
    ...Array.from({ length: 9 }, (_, i): Part => ({ shape: "cylinder", sides: 8, radius: 0.28, height: 0.14, pos: [r3(2.4 - i * 0.55), 0.68, 0], rot: [0, 0, 90], color: "steel" })),
    // côtes : arceaux sur le torse
    ...Array.from({ length: 5 }, (_, i): Part => ({ shape: "torus", radius: 0.85, tube: 0.07, sides: 20, arc: 180, pos: [r3(2.2 - i * 0.4), 0.7, 0], rot: [0, 90, 90], color: "steel" })),
    // plaque de poitrine et cœur d'énergie
    { shape: "bevel", size: [1.4, 0.2, 1.2], pos: [1.6, 1.5, 0], bevel: 0.05, color: "metal" },
    { shape: "sphere", radius: 0.22, detail: 1, pos: [1.6, 1.6, 0], color: "red" },
    // bassin et jambes couchées vers -x
    { shape: "bevel", size: [0.7, 0.5, 1.4], pos: [-2.4, 0.6, 0], bevel: 0.08, color: "metal" },
    { shape: "tube", path: [[-2.6, 0.55, 0.45], [-3.6, 0.5, 0.6], [-4.7, 0.45, 0.5]], radius: 0.16, color: "steel" },
    { shape: "tube", path: [[-2.6, 0.55, -0.45], [-3.7, 0.5, -0.7], [-4.6, 0.35, -1.1]], radius: 0.16, color: "steel" },
    { shape: "sphere", radius: 0.22, detail: 1, pos: [-3.6, 0.5, 0.6], color: "metal" },
    { shape: "sphere", radius: 0.22, detail: 1, pos: [-3.7, 0.5, -0.7], color: "metal" },
    { shape: "bevel", size: [0.3, 0.3, 0.6], pos: [-4.8, 0.4, 0.55], bevel: 0.05, color: "metal" },
    // bras gauche couché, bras droit levé vers le ciel, main ouverte
    { shape: "tube", path: [[2.3, 0.7, -1.0], [1.4, 0.5, -1.7], [0.3, 0.45, -1.9]], radius: 0.13, color: "steel" },
    { shape: "tube", path: [[2.3, 0.8, 1.0], [2.2, 1.6, 1.5], [2.4, 3.0, 1.4]], radius: 0.13, color: "steel" },
    { shape: "sphere", radius: 0.2, detail: 1, pos: [2.2, 1.6, 1.5], color: "metal" },
    { shape: "bevel", size: [0.3, 0.35, 0.18], pos: [2.4, 3.2, 1.4], bevel: 0.04, color: "metal" },
    ...[-0.1, 0, 0.1].map((dz, i): Part => ({ shape: "tube", path: [[2.4, 3.35, 1.4 + dz], [2.45 + i * 0.05, 3.7, 1.4 + dz * 2]], radius: 0.035, color: "steel" })),
    ...rubble([[-0.6, 1.6, 0.35], [0.8, -1.7, 0.3], [-4.0, 1.5, 0.4]]),
  ],
};

// ---------- Squelette de ver géant (12 × 5) ----------

/** Tracé de l'échine : sort du sable à -x, monte en arc et retombe vers la tête à +x. */
const SPINE: Vec3[] = Array.from({ length: 12 }, (_, i) => {
  const t = i / 11;
  return [r3(-5.4 + t * 9.6), r3(Math.sin(t * Math.PI * 0.85) * 3.2 + 0.2), r3(Math.sin(t * Math.PI * 2) * 0.4)];
});

const ver: Model = {
  parts: [
    // grande tache de sable orangé
    { shape: "cylinder", sides: 20, radius: 5.8, height: 0.06, pos: [0, 0.03, 0], color: "rust" },
    mound([-5.2, 0, 0.2], 1.4, 0.6),
    // échine
    { shape: "tube", path: SPINE, radius: 0.2, color: "light" },
    // vertèbres en anneaux, perpendiculaires à l'échine, de plus en plus grandes vers la tête
    ...SPINE.slice(1, 11).map((p, i): Part => {
      const q = SPINE[i + 2];
      const o = SPINE[i];
      const ang = deg(Math.atan2(-(q[0] - o[0]), q[1] - o[1]));
      return { shape: "torus", radius: r3(0.7 + i * 0.07), tube: 0.12, sides: 18, pos: p, rot: [0, 0, r3(ang)], color: "concrete" };
    }),
    // os de côtes saillants
    ...SPINE.slice(2, 10).flatMap((p): Part[] => [
      { shape: "cone", sides: 4, radius: 0.1, height: 0.8, pos: [p[0], r3(p[1] + 0.9), p[2]], color: "light" },
    ]),
    // tête : grande bouche ronde tournée vers +x, posée sur le sable
    { shape: "torus", radius: 1.35, tube: 0.32, sides: 28, pos: [4.6, 1.5, 0], rot: [0, 0, -90], color: "light" },
    { shape: "lathe", profile: [[1.6, -0.6], [1.5, 0], [1.2, 0.4]], pos: [4.25, 1.5, 0], rot: [0, 0, -90], color: "concrete" },
    // dents tournées vers le centre de la bouche
    ...Array.from({ length: 14 }, (_, i): Part => {
      const a = (i / 14) * 360;
      return { shape: "cone", sides: 4, radius: 0.12, height: 0.55, pos: [4.75, r3(1.5 + Math.cos(rad(a)) * 1.1), r3(Math.sin(rad(a)) * 1.1)], rot: [r3(a + 180), 0, 0], color: "light" };
    }),
    ...rubble([[2.0, 2.4, 0.35], [-2.4, -2.2, 0.3], [5.5, -1.9, 0.3]], "rock"),
  ],
};

// ---------- Coque biomécanique et son nid (10 × 8) ----------

const epave: Model = {
  parts: [
    // sol sombre du nid
    { shape: "cylinder", sides: 18, radius: 4.6, height: 0.05, pos: [0, 0.03, 0.3], color: "black" },
    // coque nervurée en forme de graine fendue, couchée le long de x, ouverte vers +z
    {
      shape: "loft",
      sections: [[-4.6, 0.3, 0.3, 0.6], [-3.4, 1.5, 1.4, 1.5], [-1.2, 2.2, 2.2, 2.2], [1.2, 2.2, 2.3, 2.3], [3.4, 1.5, 1.6, 1.7], [4.6, 0.3, 0.4, 0.8]],
      sides: 16,
      pos: [0, 0, -1.6],
      rot: [0, 90, 0],
      color: "dark",
    },
    // fente ouverte sur l'avant, lueur intérieure
    { shape: "box", size: [4.4, 0.14, 0.1], pos: [0, 2.6, 0.66], color: "acid" },
    { shape: "box", size: [3.6, 0.1, 0.1], pos: [0, 1.7, 0.66], color: "acid" },
    // côtes de la coque
    ...[-3.0, -1.8, -0.6, 0.6, 1.8, 3.0].map((x, i): Part => ({ shape: "torus", radius: [1.5, 2.1, 2.35, 2.35, 2.1, 1.5][i], tube: 0.13, sides: 24, arc: 220, pos: [x, [1.6, 2.1, 2.3, 2.3, 2.1, 1.7][i], -1.6], rot: [0, 0, 90], color: "black" })),
    // crêtes recourbées sur le dos
    ...[-2.4, -0.8, 0.8, 2.4].map((x): Part => ({ shape: "tube", path: [[x, 4.2, -1.8], [x + 0.2, 4.9, -2.4], [x + 0.5, 5.0, -3.1]], radius: 0.12, color: "dark" })),
    // nid de cocons lumineux devant l'ouverture
    ...[[-3.0, 2.0], [-2.0, 2.8], [-1.0, 1.9], [0, 2.9], [1.0, 2.0], [2.0, 2.8], [3.0, 1.9], [-0.5, 3.6], [1.5, 3.6], [-2.5, 3.5]].flatMap(([x, z], i): Part[] => [
      { shape: "lathe", profile: [[0, 0], [0.26, 0.1], [0.34, 0.4], [0.26, 0.7], [0.08, 0.82]], pos: [x, 0, z], rot: [0, i * 33, 0], color: "rust" },
      { shape: "sphere", radius: 0.1, detail: 0, pos: [x, 0.8, z], color: "acid" },
    ]),
    // filaments qui relient les cocons
    { shape: "tube", path: [[-3.0, 0.15, 2.0], [-1.0, 0.1, 1.9], [1.0, 0.15, 2.0], [3.0, 0.1, 1.9]], radius: 0.04, color: "dark" },
    { shape: "tube", path: [[-2.5, 0.12, 3.5], [-0.5, 0.1, 3.6], [1.5, 0.12, 3.6]], radius: 0.04, color: "dark" },
  ],
};

// ---------- Cube flottant sur sa colonne (4 × 4) ----------

const cube: Model = {
  parts: [
    // dalle et colonne cannelée
    { shape: "bevel", size: [4, 0.25, 4], pos: [0, 0.125, 0], bevel: 0.06, color: "concrete" },
    { shape: "cylinder", sides: 12, radius: 0.95, height: 1.9, pos: [0, 1.2, 0], color: "light" },
    ...Array.from({ length: 12 }, (_, i): Part => ({ shape: "box", size: [0.1, 1.8, 0.1], pos: [r3(Math.sin(rad(i * 30 + 15)) * 0.97), 1.2, r3(Math.cos(rad(i * 30 + 15)) * 0.97)], color: "concrete" })),
    { shape: "cylinder", sides: 12, radius: 1.2, height: 0.3, pos: [0, 2.3, 0], bevel: 0.05, color: "light" },
    { shape: "torus", radius: 1.0, tube: 0.06, sides: 24, pos: [0, 2.48, 0], color: "glow" },
    // cube de lumière qui flotte, posé sur une pointe, entouré de deux anneaux
    { shape: "bevel", size: [1.1, 1.1, 1.1], pos: [0, 3.7, 0], rot: [45, 0, 35], bevel: 0.08, color: "amber" },
    { shape: "torus", radius: 1.15, tube: 0.05, sides: 28, pos: [0, 3.7, 0], rot: [70, 0, 0], color: "glow" },
    { shape: "torus", radius: 1.3, tube: 0.04, sides: 28, pos: [0, 3.7, 0], rot: [0, 0, 70], color: "glow" },
    // quatre bornes aux coins
    ...[[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]].flatMap(([x, z]): Part[] => [
      { shape: "cylinder", sides: 6, radius: 0.16, height: 0.7, pos: [x, 0.6, z], color: "light" },
      { shape: "sphere", radius: 0.13, detail: 1, pos: [x, 1.0, z], color: "glow" },
    ]),
  ],
};

// ---------- Un artefact par film des deux premières trilogies de la saga spatiale (21 décembre 2026) ----------
// Repli seulement : silhouettes simples (voir les sources Sculta pour le modèle du jeu).

/** Bolide de course (10 × 5) : deux longs réacteurs reliés par des câbles à un petit habitacle. */
const bolide: Model = {
  parts: [
    mound([0, 0, 0], 4.6, 0.35),
    ...[-1.1, 1.1].flatMap((z): Part[] => [
      { shape: "cylinder", sides: 12, radius: 0.55, height: 4.2, pos: [1.6, 0.7, z], rot: [0, 0, 90], color: "light" },
      { shape: "cone", sides: 12, radius: 0.55, height: 0.9, pos: [-0.95, 0.7, z], rot: [0, 0, 90], color: "red" },
      { shape: "cylinder", sides: 12, radius: 0.4, height: 0.2, pos: [3.75, 0.7, z], rot: [0, 0, 90], color: "glow" },
    ]),
    { shape: "box", size: [3.6, 0.05, 0.05], pos: [-2.4, 0.7, -0.5], color: "dark" },
    { shape: "box", size: [3.6, 0.05, 0.05], pos: [-2.4, 0.7, 0.5], color: "dark" },
    { shape: "capsule", radius: 0.4, height: 1.2, pos: [-4.2, 0.45, 0], rot: [0, 0, 90], color: "faction" },
  ],
};

/** Canonnière abattue (9 × 7) : coque à soute ouverte, deux tourelles en bulle, ailes courtes. */
const canonniere: Model = {
  parts: [
    mound([0, 0, 0], 4.2, 0.3),
    { shape: "bevel", size: [6.5, 1.6, 2.0], pos: [0, 0.9, 0], bevel: 0.2, color: "light" },
    { shape: "bevel", size: [1.6, 1.1, 1.6], pos: [-3.9, 0.85, 0], bevel: 0.25, color: "light" },
    { shape: "box", size: [3.6, 0.15, 6.4], pos: [0.6, 1.5, 0], color: "light" },
    { shape: "sphere", radius: 0.45, detail: 1, pos: [0.6, 1.4, 2.9], color: "vitre" },
    { shape: "sphere", radius: 0.45, detail: 1, pos: [0.6, 1.4, -2.9], color: "vitre" },
    { shape: "box", size: [2.6, 1.1, 0.1], pos: [0, 0.9, 1.05], color: "dark" },
  ],
};

/** Droïde araignée (7 × 7) : boule sur quatre longues pattes, canon dessus. */
const araignee: Model = {
  parts: [
    { shape: "sphere", radius: 1.3, detail: 2, pos: [0, 2.6, 0], color: "metal" },
    { shape: "cylinder", sides: 10, radius: 0.18, height: 2.2, pos: [0, 4.1, 0.6], rot: [70, 0, 0], color: "dark" },
    ...[45, 135, 225, 315].flatMap((a): Part[] => {
      const x = Math.sin(rad(a));
      const z = Math.cos(rad(a));
      return [
        { shape: "box", size: [0.3, 0.3, 2.4], pos: [r3(x * 1.8), 3.0, r3(z * 1.8)], rot: [-20, a, 0], color: "dark" },
        { shape: "box", size: [0.25, 3.0, 0.25], pos: [r3(x * 2.9), 1.5, r3(z * 2.9)], color: "metal" },
      ];
    }),
  ],
};

/** Forteresse à chenilles (12 × 7) : caisse haute et inclinée sur quatre chenilles. */
const chenillard: Model = {
  parts: [
    mound([0, 0, 0], 5.6, 0.4),
    ...[-4, -1.3, 1.3, 4].map((x): Part => ({ shape: "bevel", size: [2.2, 1.2, 5.6], pos: [x, 0.6, 0], bevel: 0.2, color: "dark" })),
    { shape: "bevel", size: [11, 2.4, 5.2], pos: [0, 2.3, 0], bevel: 0.15, color: "rust" },
    { shape: "bevel", size: [8.5, 2.2, 4.2], pos: [0.8, 4.5, 0], bevel: 0.15, color: "rust" },
    { shape: "wedge", size: [2.2, 3.4, 5.2], pos: [-5.4, 3.1, 0], rot: [0, 180, 0], color: "rust" },
  ],
};

/** Chasseur à ailes en croix (8 × 8) : fuselage incliné dans une mare, quatre ailes ouvertes. */
const croix: Model = {
  parts: [
    { shape: "cylinder", sides: 24, radius: 3.6, height: 0.08, pos: [0, 0.04, 0], color: "leaf_dark" },
    { shape: "bevel", size: [5.2, 0.8, 0.9], pos: [0.4, 0.9, 0], rot: [0, 0, 18], bevel: 0.15, color: "light" },
    ...[[30, 1], [-30, 1], [150, -1], [-150, -1]].map(([a]): Part => ({ shape: "box", size: [1.6, 0.1, 3.4], pos: [1.6, 1.4, 0], rot: [a, 0, 18], color: "light" })),
    { shape: "box", size: [0.9, 0.5, 0.5], pos: [-0.4, 1.0, 0], color: "vitre" },
  ],
};

/** Barge à voiles et fosse dentée (12 × 8) : coque échouée, mâts, fosse ronde à dents. */
const barge: Model = {
  parts: [
    mound([1.5, 0, 0], 4.8, 0.5),
    { shape: "bevel", size: [7.5, 1.4, 3.2], pos: [1.6, 0.9, 0.5], rot: [0, 0, -6], bevel: 0.2, color: "dry" },
    { shape: "bevel", size: [4.2, 1.0, 2.6], pos: [2.4, 2.0, 0.5], bevel: 0.15, color: "dry" },
    { shape: "box", size: [0.12, 3.6, 0.12], pos: [2.2, 4.0, 0.5], color: "wood" },
    { shape: "box", size: [2.6, 2.4, 0.05], pos: [2.2, 4.2, 0.6], color: "light" },
    { shape: "cylinder", sides: 24, radius: 1.9, height: 0.12, pos: [-3.9, 0.06, -0.8], color: "black" },
    ...Array.from({ length: 12 }, (_, i): Part => ({ shape: "cone", sides: 4, radius: 0.12, height: 0.5, pos: [r3(-3.9 + Math.sin(rad(i * 30)) * 1.8), 0.25, r3(-0.8 + Math.cos(rad(i * 30)) * 1.8)], color: "snow" })),
  ],
};

/**
 * Les artefacts sont dessinés avec Sculta (assets/sculta/<clé>.sculta, voir docs/spec/rendu.md) : les pièces ci-dessus
 * ne servent que de repli, si le modèle Sculta manque. Matières polies des Anciens (métal clair, acier, verre bleu ciel).
 */
const sculpted = (models: Record<string, Model>): Record<string, Model> =>
  Object.fromEntries(Object.entries(models).map(([k, m]) => [k, { ...m, skin: "legat", sculta: k }]));

export const ARTEFACT_MODELS: Record<string, Model> = sculpted({
  art_porte: porte,
  art_ruche: ruche,
  art_pyramide: pyramide,
  art_station: station,
  art_croiseur: croiseur,
  art_marcheur: marcheur,
  art_chasseur: chasseur,
  art_robot: robot,
  art_ver: ver,
  art_epave: epave,
  art_tuyau: cube,
  art_bolide: bolide,
  art_canonniere: canonniere,
  art_araignee: araignee,
  art_chenillard: chenillard,
  art_croix: croix,
  art_barge: barge,
});
