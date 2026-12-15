// La Souche, Chimère : fusion de trois à cinq organismes vétérans (voir sim/src/chimere.rs et docs/spec/races.md,
// « Chimère ») et son cocon.
//
// Un seul modèle pour toutes les Chimères : un corps de base, et à chaque point d'attache une pièce par trait, qui
// n'est dessinée que si la Chimère a ce trait (pivots « si:t_clé#… ») ; une pièce de plus aux niveaux 2 et 3
// (« si:t_clé2#… », « si:t_clé3#… »). Le rendu instancié n'affiche que les pièces de ses traits (comme les
// améliorations des Transhumants : `chimeraHas`, packages/shared/src/chimere.ts). Chaque point d'attache est à part,
// pour que chaque pièce tienne quelle que soit la combinaison voisine :
// - croupe (dessus de l'abdomen) : poche d'acide (acide), sacs jumeaux au niveau 2, troisième sac et évents au 3 ;
// - garrot (dessus du thorax) : piquants (piquants), qui se hérissent quand elle frappe (pivots « croc|… ») ;
// - flancs et épaules : cuirasse (plaques, épaulières ; casque au niveau 2, éperons et gorgerin au 3) ;
// - avant des épaules, sous le cou : vrilles (tentacules qui fouettent au coup, pivots « coup|… ») ;
// - sous la tête : griffes fouisseuses (deux pelles d'os qui creusent au coup) ;
// - tête : crocs (sabres d'os à la place des mandibules de base ; défenses, seconde paire) ;
// - queue : sang explosif (outres ambrées qui battent comme un cœur) ;
// - ventre et bas des flancs : glandes (grappes lumineuses de nourrice, qui respirent).
//
// Corps de base : hexapode massif et bas, tête basse sur un cou épais, thorax de chair rouille et abdomen vert sombre
// cousus l'un à l'autre (couture de sève et agrafes d'os : c'est une chimère), échine de vertèbres d'os, plaques de
// chitine noire, trois arceaux à la couleur du joueur en travers du dos, yeux dépareillés, queue annelée.
// Pivots : pattes articulées (cuisse « patte… », tibia « pgenou… », tarse « pcheville… ») ; tête « tourelle »
// (elle vise) ; mâchoires « croc|… » ; « souffle_pouls… » (poche, outres : elles battent), « souffle… » (glandes).
//
// Cocon : grande masse basse et irrégulière, trois lobes soudés, d'où dépassent des restes des sacrifiés (épines,
// griffe, plaque) ; quatre valves articulées sur une ceinture d'équipe (pivots « dep|… », comme une chrysalide :
// render/eggAnim.ts la fait battre puis s'ouvrir), veines de sève, fils de soie.
import type { ColorName, Model, Part, Vec3 } from "./types.ts";
import { D, add, along, bille, blob, corne, effile, lame, plaque, pol, r3, sixPattes, sub, unit, V, vivants, yeux } from "./souche.ts";

/** Cône posé par sa base en `p`, dirigé selon `d`. */
const epine = (p: Vec3, d: Vec3, r: number, h: number, color: ColorName = "dry", extra: Partial<Part> = {}, sides = 5): Part =>
  ({ shape: "cone", sides, radius: r, height: h, pos: add(p, unit(d), h / 2), rot: along(d), color, ...extra });

/** Pièces de détail (retirées de loin). */
const fin = (ps: Part[]): Part[] => ps.map((p): Part => ({ ...p, fine: true }));

/**
 * Pièces d'un pivot (la première porte le pivot `nom` : son origine est la position de la première pièce, les
 * suivantes lui sont attachées). `nom` : « si:t_acide#fixe_poche »…
 */
const piece = (nom: string, parts: Part[]): Part[] => parts.map((p, i): Part => (i === 0 ? { ...p, pivot: nom } : { ...p, parent: nom }));

/** Copie en miroir (x → -x) d'une liste de pièces, pour un pivot de l'autre côté. */
const miroir = (ps: Part[]): Part[] =>
  ps.map((p): Part => {
    const q: Part = { ...p };
    if (p.pos) q.pos = [-p.pos[0], p.pos[1], p.pos[2]];
    if (p.rot) q.rot = [p.rot[0], -p.rot[1], -p.rot[2]];
    if (p.path) q.path = p.path.map((v): Vec3 => [-v[0], v[1], v[2]]);
    return q;
  });

// ---------- corps de base ----------
/** Centre et demi-axes du thorax (avant) et de l'abdomen (arrière). */
const TH: Vec3 = [0, 0.86, 0.5];
const THR: Vec3 = [0.74, 0.56, 0.74];
const AB: Vec3 = [0, 0.92, -0.78];
const ABR: Vec3 = [0.84, 0.62, 0.92];
/** Hauteur du dos en (x, z) : le plus haut des deux ellipsoïdes. */
function dos(x: number, z: number): number {
  const e = (c: Vec3, r: Vec3): number => {
    const k = 1 - (x / r[0]) ** 2 - ((z - c[2]) / r[2]) ** 2;
    return k > 0 ? c[1] + r[1] * Math.sqrt(k) : 0;
  };
  return Math.max(e(TH, THR), e(AB, ABR));
}
/** Point du flanc droit à la hauteur `y` et à l'abscisse `z` (ellipsoïde le plus large), décalé de `off`. */
function flanc(y: number, z: number, off = 0): Vec3 {
  const e = (c: Vec3, r: Vec3): number => {
    const k = 1 - ((y - c[1]) / r[1]) ** 2 - ((z - c[2]) / r[2]) ** 2;
    return k > 0 ? r[0] * Math.sqrt(k) : 0;
  };
  return V(Math.max(e(TH, THR), e(AB, ABR)) + off, y, z);
}
/** Tracé qui fait le tour du dos à l'abscisse `z`, d'un flanc à l'autre par-dessus, `e` au-dessus de la peau. */
function couture(z: number, e: number): Vec3[] {
  return [-90, -60, -30, 0, 30, 60, 90].map((a): Vec3 => {
    const y = 0.62 + (dos(0, z) - 0.62) * Math.cos(a * D);
    const x = flanc(Math.max(0.62, y), z)[0] * Math.sign(a) * (Math.abs(a) > 1 ? 1 : 0);
    return V(x + e * Math.sin(a * D), y + e * Math.cos(a * D), z);
  });
}
/** Arceau d'équipe en travers du dos, à l'abscisse `z` : demi-tore qui épouse le dos, d'un flanc à l'autre. */
function arceau(z: number, r: number, color: ColorName, extra: Partial<Part> = {}): Part {
  const top = dos(0, z);
  const w = flanc(0.62, z)[0];
  return { shape: "torus", radius: r3(w + 0.02), tube: r, arc: 180, sides: 14, pos: [0, 0.6, z], scale: [1, 1, r3((top + 0.03 - 0.6) / (w + 0.02))], rot: [-90, 0, 0], color, ...extra };
}
/** Tête (pivot « tourelle ») : son origine, où le cou la porte. */
const TETE: Vec3 = [0, 0.66, 1.42];
const TOUR: Partial<Part> = { parent: "tourelle" };
/** Hanches des six pattes (côté droit), d'avant en arrière, et leur lacet. */
const HANCHES: [Vec3, Vec3, Vec3] = [[0.62, 0.72, 0.82], [0.78, 0.72, 0.02], [0.74, 0.74, -0.92]];

function corps(): Part[] {
  return [
    // thorax de chair rouille, abdomen vert sombre : deux bêtes cousues
    blob(1, TH, THR, "rust"),
    blob(1, AB, ABR, "leaf_dark"),
    // couture de la taille : bourrelet de cicatrice, sève qui suinte, agrafes d'os
    { shape: "tube", radius: 0.06, sides: 6, path: couture(-0.16, 0.02), bend: 0.08, color: "black" },
    { shape: "tube", radius: 0.025, sides: 4, path: couture(-0.08, 0.035), bend: 0.08, color: "acid", fine: true },
    ...[-60, -30, 0, 30, 60].map((a): Part => {
      const p = couture(-0.1, 0.05)[Math.round((a + 90) / 30)];
      return { shape: "box", size: [0.05, 0.04, 0.26], pos: p, rot: [0, 0, -a], color: "dry", fine: Math.abs(a) > 45 };
    }),
    // seconde couture, en long sur le flanc gauche de l'abdomen (greffe d'une autre peau)
    blob(0.42, [-0.5, 0.86, -0.9], [0.9, 1, 1.4], "wood"),
    { shape: "tube", radius: 0.025, sides: 4, path: [[-0.62, 1.12, -0.42], [-0.74, 0.98, -0.8], [-0.74, 0.86, -1.18], [-0.62, 0.74, -1.46]], bend: 0.1, color: "acid", fine: true },
    ...[-0.6, -0.9, -1.2].map((z): Part => ({ shape: "box", size: [0.2, 0.035, 0.04], pos: flanc(0.94 - (z + 0.6) * 0.3, z, -0.08).map((v, i) => (i === 0 ? -v : v)) as Vec3, rot: [0, 0, 70], color: "dry", fine: true })),
    // chitine du dos : plaques noires sur le thorax et l'abdomen
    ...[0.86, 0.5, 0.16].map((z): Part => plaque(0.26, V(0, dos(0, z) - 0.04, z), [0, 1, 0.15], [0, 0, 1], [1.5, 0.3, 0.9], "black")),
    ...[-0.4, -0.78, -1.18, -1.5].map((z): Part => plaque(0.3, V(0, dos(0, z) - 0.05, z), [0, 1, -0.2], [0, 0, 1], [1.6, 0.3, 0.85], "black")),
    // arceaux à la couleur du joueur, en travers du dos
    arceau(0.58, 0.07, "faction"),
    arceau(-0.52, 0.08, "faction"),
    arceau(-1.22, 0.065, "faction"),
    // échine : vertèbres d'os le long du dos, de la nuque à la queue
    ...[1.02, 0.74, 0.44, 0.14, -0.2, -0.54, -0.88, -1.2, -1.5].map((z, i): Part => bille(0.075 - i * 0.002, V(0, dos(0, z) + 0.03, z), [1, 0.8, 1.3], "dry")),
    ...fin([0.74, 0.14, -0.54, -1.2].map((z): Part => epine(V(0, dos(0, z) + 0.06, z), [0, 1, -0.5], 0.04, 0.16, "dry", {}, 4))),
    // plaques de flanc (chitine) et pores de sève
    ...[0.52, -0.62].map((z, i): Part => plaque(0.3, flanc(0.86, z, -0.04), [1, 0.15, 0], [0, 0, 1], [0.5, 0.3, 1.2], "black", { mirror: true, fine: i === 1 })),
    ...fin([0.3, -0.3, -1.0].map((z): Part => bille(0.045, flanc(0.68, z, -0.01), [0.6, 1, 1], "acid", { mirror: true }))),
    // cou épais, collier de chitine
    { shape: "tube", radius: 0.3, sides: 10, path: [[0, 0.92, 0.95], [0, 0.82, 1.2], [0, 0.7, 1.42]], bend: 0.2, color: "rust" },
    { shape: "torus", radius: 0.32, tube: 0.06, sides: 12, pos: [0, 0.8, 1.22], rot: [72, 0, 0], color: "black" },
    // queue annelée, basse
    ...corne([[0, 0.95, -1.6], [0, 0.82, -1.98], [0, 0.6, -2.28], [0, 0.42, -2.52]], 0.17, 4, "black", {}, "dry"),
    ...fin([-1.75, -2.0, -2.22].map((z, i): Part => ({ shape: "torus", radius: 0.15 - i * 0.025, tube: 0.025, sides: 8, pos: [0, 0.9 - i * 0.16, z], rot: [70 - i * 15, 0, 0], color: "dry" }))),
    // tête basse (pivot « tourelle ») : crâne de chitine, front d'os à plaque d'équipe, yeux dépareillés
    bille(0.2, TETE, 1, "black", { pivot: "tourelle" }),
    blob(0.38, [0, 0.66, 1.66], [1.1, 0.72, 1.15], "black", TOUR),
    plaque(0.24, [0, 0.86, 1.58], [0, 1, 0.35], [0, -0.2, 1], [1.1, 0.3, 1.1], "black", TOUR),
    { shape: "tube", radius: 0.04, sides: 5, path: [[0, 0.9, 1.38], [0, 0.95, 1.58], [0, 0.88, 1.82]], bend: 0.1, color: "faction", ...TOUR },
    epine([0, 0.96, 1.5], [0, 1, -0.6], 0.05, 0.2, "dry", { ...TOUR, fine: true }, 4),
    yeux(0.22, 0.78, 1.92, 0.05, "amber", TOUR),
    yeux(0.3, 0.72, 1.82, 0.04, "acid", TOUR),
    yeux(0.14, 0.86, 1.84, 0.032, "amber", { ...TOUR, fine: true }),
    bille(0.11, [0, 0.52, 1.98], [1.6, 0.6, 0.7], "acid", TOUR),
    ...corne([[0.26, 0.74, 1.56], [0.42, 0.86, 1.46], [0.52, 0.98, 1.24]], 0.045, 2, "dry", { ...TOUR, mirror: true, fine: true }),
    // mâchoires de base (sans crocs) : une paire de mandibules d'os qui mordent
    ...[1, -1].map((s): Part => lame([s * 0.2, 0.5, 1.92], [s * 0.18, -0.04, 1], [-s, 0.1, 0], 0.46, 0.22, 0.5, 0.07, "dry", { pivot: `sauf:t_crocs#croc|y,${s * 24},tete#machoire_${s > 0 ? "d" : "g"}` })),
    // six pattes articulées, épaisses
    ...sixPattes(HANCHES, [-30, 0, 32], [[30, 0.6], [-76, 0]], 0.12, "black", "rust", "dry", "dry", true),
  ];
}

// ---------- traits ----------

/** Poche d'acide (croupe) : sac lumineux encagé de côtes noires, conduit cracheur vers l'avant, lèvres d'équipe. */
const POCHE: Vec3 = [0, 1.62, -0.86];
function acide(): Part[] {
  const sac = (c: Vec3, r: number, nom: string, fine = false): Part[] =>
    piece(nom, [
      blob(r, c, [1, 0.86, 1.15], "acid"),
      ...[-62, -22, 22, 62].map((a, i): Part[] => corne([add(c, [r * 1.02 * Math.sin(a * D), -r * 0.75, r * 0.95]), add(c, [r * 1.08 * Math.sin(a * D), r * 0.6, r * 0.35]), add(c, [r * 1.0 * Math.sin(a * D), r * 0.78, -r * 0.5]), add(c, [r * 0.85 * Math.sin(a * D), -r * 0.45, -r * 1.15])], r * 0.13, 3, "black", { fine: fine && i % 3 !== 0 })).flat(),
      ...fin([-40, 0, 40].map((a): Part => ({ shape: "tube", radius: r * 0.035, sides: 3, path: [-50, -10, 30, 70].map((e): Vec3 => add(c, [r * 1.01 * Math.cos(e * D) * Math.sin((a + 90) * D), r * 0.86 * Math.sin(e * D), r * 1.16 * Math.cos(e * D) * Math.cos((a + 90) * D)])), bend: 0, color: "black" }))),
      { shape: "torus", radius: r * 0.78, tube: r * 0.09, sides: 12, pos: add(c, [0, -r * 0.62, 0]), color: "faction" },
      ...fin([0.35, -0.35].map((k): Part => bille(r * 0.18, add(c, [r * 0.7, r * k, r * 0.5]), 1, "acid", { mirror: true }))),
    ]);
  return [
    ...sac(POCHE, 0.36, "si:t_acide#souffle_pouls_poche"),
    // conduit cracheur, le long du dos jusqu'au garrot, bouche d'équipe (le crachat part de là)
    ...piece("si:t_acide#fixe_conduit", [
      { shape: "tube", radius: 0.09, sides: 8, path: [[0, 1.72, -0.5], [0, 1.66, -0.1], [0, 1.6, 0.24], [0, 1.66, 0.5]], bend: 0.25, color: "rust" },
      { shape: "torus", radius: 0.11, tube: 0.035, sides: 10, pos: [0, 1.67, 0.52], rot: [80, 0, 0], color: "faction" },
      { shape: "cylinder", sides: 8, radius: 0.13, radiusTop: 0.08, height: 0.14, pos: [0, 1.68, 0.6], rot: [80, 0, 0], color: "black" },
      bille(0.06, [0, 1.69, 0.66], [1, 1, 0.5], "acid"),
      ...fin([0.2, -0.05].map((z): Part => ({ shape: "torus", radius: 0.1, tube: 0.02, sides: 8, pos: [0, 1.64 + z * 0.1, z], rot: [90, 0, 0], color: "black" }))),
    ]),
    // niveau 2 : deux sacs jumeaux, de part et d'autre
    ...sac([0.5, 1.4, -1.22], 0.28, "si:t_acide2#souffle_pouls_poche_d", true),
    ...sac([-0.5, 1.4, -1.22], 0.28, "si:t_acide2#souffle_pouls_poche_g", true),
    // niveau 3 : troisième sac à l'arrière, évents qui fument de sève
    ...sac([0, 1.42, -1.6], 0.3, "si:t_acide3#souffle_pouls_poche_ar", true),
    ...piece("si:t_acide3#fixe_events", [
      { shape: "cylinder", sides: 6, radius: 0.07, radiusTop: 0.04, height: 0.26, pos: [0.3, 1.86, -0.62], rot: [-20, 0, 18], color: "black" },
      { shape: "cylinder", sides: 6, radius: 0.07, radiusTop: 0.04, height: 0.26, pos: [-0.3, 1.86, -0.62], rot: [-20, 0, -18], color: "black" },
      bille(0.045, [0.34, 2.0, -0.66], 1, "acid"),
      bille(0.045, [-0.34, 2.0, -0.66], 1, "acid"),
    ]),
  ];
}

/** Cuirasse (flancs, épaules) : larges plaques d'équipe et de chitine ; casque (2) ; éperons et gorgerin (3). */
function cuirasse(): Part[] {
  const plaques = (d: number): Part[] => [
    ...[0.6, -0.1, -0.78].map((z, i): Part => plaque(0.46, flanc(0.9 + (i === 1 ? 0.05 : 0), z, 0.02), [1, 0.35, 0], [0, -0.1, 1], [0.62, 0.3, 1.25], i === 1 ? "faction" : "black")),
    plaque(0.42, flanc(1.08, 0.78, -0.1), [0.8, 0.8, 0.2], [0, 0, 1], [1, 0.36, 1], "black"),
    ...fin([0.6, -0.78].map((z): Part => epine(flanc(1.12, z, -0.06), [0.8, 0.6, -0.4], 0.05, 0.22 + d, "dry", {}, 4))),
  ];
  const d = plaques(0);
  return [
    ...piece("si:t_cuirasse#fixe_cuirasse_d", d),
    ...piece("si:t_cuirasse#fixe_cuirasse_g", miroir(d)),
    // niveau 2 : rang bas de plaques, casque d'équipe sur la tête (il la suit : pivot de morsure immobile)
    ...piece("si:t_cuirasse2#fixe_cuirasse2", [
      ...[0.4, -0.45, -1.1].map((z): Part => plaque(0.38, flanc(0.62, z, 0.03), [1, -0.3, 0], [0, 0, 1], [0.5, 0.3, 1.3], "black", { mirror: true })),
    ]),
    ...piece("si:t_cuirasse2#croc|y,0,tete#casque", [
      plaque(0.34, [0, 0.95, 1.56], [0, 1, 0.2], [0, -0.1, 1], [1.25, 0.42, 1.1], "faction"),
      ...[1, -1].map((s): Part => plaque(0.22, [s * 0.36, 0.78, 1.62], [s, 0.4, 0.2], [0, 0, 1], [0.8, 0.4, 1.3], "black")),
      epine([0, 1.04, 1.7], [0, 0.6, 1], 0.06, 0.28, "dry", {}, 4),
    ]),
    // niveau 3 : éperons d'os sur les épaulières, gorgerin autour du cou
    ...piece("si:t_cuirasse3#fixe_cuirasse3", [
      { shape: "torus", radius: 0.38, tube: 0.1, sides: 12, pos: [0, 0.86, 1.1], rot: [72, 0, 0], color: "faction" },
      ...[1, -1].flatMap((s): Part[] => [0, 1, 2].map((k): Part => epine(add(flanc(1.12, 0.86 - k * 0.2, -0.1), [0, 0.08, 0]).map((v, i) => (i === 0 ? v * s : v)) as Vec3, [0.7 * s, 0.9, -0.3], 0.07, 0.36 - k * 0.06, "dry", {}, 5))),
    ]),
  ];
}

/** Piquants (garrot) : gerbes de dards d'os à pointe de sève, qui se hérissent quand elle frappe. */
function piquants(): Part[] {
  const gerbe = (s: number, n: number, y0: number, L: number): Part[] => {
    const base: Vec3 = V(0.26 * s, y0, 0.44);
    return [
      bille(0.14, base, [1, 0.55, 1.3], "black"),
      ...Array.from({ length: n }, (_, i): Part[] => {
        const a = -60 + (120 * i) / Math.max(1, n - 1);
        const d: Vec3 = [s * (0.45 + 0.25 * Math.sin(a * D)), 1, -0.6 + 0.5 * Math.cos(a * D)];
        const p = add(base, [s * 0.06 * Math.sin(a * D), 0.04, 0.08 * Math.cos(a * D)]);
        return [epine(p, d, 0.035, L * (0.8 + 0.2 * Math.cos(a * D)), "dry", {}, 4), bille(0.022, add(p, unit(d), L * (0.8 + 0.2 * Math.cos(a * D))), 1, "acid", { fine: true })];
      }).flat(),
    ];
  };
  return [
    ...piece("si:t_piquants#croc|z,-22#piquants_d", gerbe(1, 7, dos(0.26, 0.44) - 0.02, 0.72)),
    ...piece("si:t_piquants#croc|z,22#piquants_g", gerbe(-1, 7, dos(0.26, 0.44) - 0.02, 0.72)),
    // niveau 2 : rang central, plus long
    ...piece("si:t_piquants2#croc|x,-18#piquants2", [
      bille(0.12, V(0, dos(0, 0.2) - 0.01, 0.2), [1, 0.5, 1.4], "black"),
      ...[-0.1, 0, 0.1].map((x): Part => epine(V(x, dos(0, 0.2), 0.2 - Math.abs(x)), [x * 2, 1, -0.7], 0.04, 0.66, "dry", {}, 4)),
    ]),
    // niveau 3 : crête de grands dards sur les épaules, vers l'arrière
    ...piece("si:t_piquants3#croc|x,-14#piquants3", [
      bille(0.1, V(0, dos(0, 0.86) - 0.02, 0.86), [1.4, 0.5, 1], "black"),
      ...[1, -1].flatMap((s): Part[] => [0, 1].map((k): Part => epine(V(s * (0.16 + 0.1 * k), dos(0.2, 0.86) - 0.04, 0.86 - 0.08 * k), [s * 0.5, 1, -1], 0.045, 0.8 - 0.15 * k, "dry", {}, 4))),
    ]),
  ];
}

/** Vrilles (avant des épaules) : tentacules barbelés qui fouettent au coup (pivots « coup|… », d'un côté et de l'autre). */
function vrilles(): Part[] {
  const vrille = (pts: Vec3[], r: number): Part[] => {
    const n = pts.length - 1;
    const d = sub(pts[n], pts[n - 1]);
    return [
      bille(r * 1.8, pts[0], 1, "leaf_dark"),
      { shape: "tube", radius: r, sides: 5, path: pts, bend: 0.12, color: "rust" },
      { shape: "cone", sides: 5, radius: r * 1.1, height: r * 5, pos: add(pts[n], d, (r * 2) / Math.hypot(...d)), rot: along(d), color: "dry" },
      ...fin([1, 2].map((i): Part => ({ shape: "cone", sides: 4, radius: r * 0.7, height: r * 3.2, pos: add(pts[i], [0, r * 1.8, 0]), rot: along([pts[i][0] * 0.8, 1, -0.4]), color: "dry" }))),
      ...fin([1, 2, 3].map((i): Part => ({ shape: "torus", radius: r * 1.05, tube: r * 0.25, sides: 6, pos: pts[i], rot: along(sub(pts[i + 1] ?? pts[i], pts[i - 1])), color: "faction" }))),
    ];
  };
  const v1 = vrille([[0.42, 0.8, 1.08], [0.62, 0.74, 1.42], [0.68, 0.52, 1.84], [0.6, 0.3, 2.2], [0.52, 0.12, 2.46]], 0.055);
  const v2 = vrille([[0.62, 0.9, 0.78], [0.98, 0.98, 0.96], [1.18, 0.78, 1.26], [1.14, 0.46, 1.5], [0.98, 0.3, 1.66]], 0.045);
  const v3 = vrille([[0.3, 1.3, 0.84], [0.56, 1.62, 1.0], [0.74, 1.66, 1.36], [0.7, 1.4, 1.66], [0.52, 1.2, 1.82]], 0.04);
  return [
    ...piece("si:t_vrilles#coup|x,-55#vrille_d", v1),
    ...piece("si:t_vrilles#coup|x,-55#vrille_g", miroir(v1)),
    // niveau 2 : une seconde paire, plus haut sur les épaules
    ...piece("si:t_vrilles2#coup|z,40#vrille2_d", v2),
    ...piece("si:t_vrilles2#coup|z,-40#vrille2_g", miroir(v2)),
    // niveau 3 : deux grandes vrilles dorsales qui s'arquent par-dessus la tête
    ...piece("si:t_vrilles3#coup|x,45#vrille3_d", v3),
    ...piece("si:t_vrilles3#coup|x,45#vrille3_g", miroir(v3)),
  ];
}

/** Griffes fouisseuses (sous la tête) : deux pelles d'os sur des bras courts, qui creusent au coup. */
function griffes(): Part[] {
  const pelle = (L: number, ext: number): Part[] => [
    bille(0.1, [0.34, 0.5, 1.2], 1, "black"),
    { shape: "tube", radius: 0.075, sides: 6, path: [[0.34, 0.5, 1.2], [0.5, 0.32, 1.5], [0.5, 0.16 - ext, 1.78 + ext]], bend: 0.1, color: "black" },
    lame([0.42, 0.16 - ext, 1.74 + ext], [0.1, -0.7, 1], [-1, 0, 0], L, 0.3, 0.55, 0.07, "dry"),
    lame([0.58, 0.18 - ext, 1.72 + ext], [0.25, -0.7, 1], [-1, 0, 0], L * 0.85, 0.26, 0.55, 0.06, "dry"),
    lame([0.5, 0.17 - ext, 1.73 + ext], [0.17, -0.7, 1], [-1, 0, 0], L * 0.92, 0.28, 0.55, 0.06, "dry", { fine: true }),
  ];
  const p1 = pelle(0.38, 0);
  const p2 = pelle(0.52, 0.04).slice(2);
  return [
    ...piece("si:t_griffes#croc|x,38#griffe_d", p1),
    ...piece("si:t_griffes#croc|x,38#griffe_g", miroir(p1)),
    // niveau 2 : lames plus longues (même mouvement)
    ...piece("si:t_griffes2#croc|x,38#griffe2_d", [{ use: "axe", pos: [0.34, 0.5, 1.2] } as Part, ...p2]),
    ...piece("si:t_griffes2#croc|x,38#griffe2_g", miroir([{ use: "axe", pos: [0.34, 0.5, 1.2] } as Part, ...p2])),
    // niveau 3 : groin de fouisseur (plaque d'os sur le museau) et ergots sur le dos, qui dépassent du sol enterrée
    ...piece("si:t_griffes3#croc|y,0,tete#groin", [
      plaque(0.22, [0, 0.62, 2.06], [0, 0.5, 1], [0, 1, 0], [1.3, 0.4, 0.9], "dry"),
      epine([0, 0.66, 2.12], [0, 0.2, 1], 0.06, 0.22, "dry", {}, 4),
    ]),
    ...piece("si:t_griffes3#fixe_ergots", fin([0.86, 0.28, -0.3, -1.0].flatMap((z): Part[] => [1, -1].map((s): Part => epine(V(0.32 * s, dos(0.32, z) - 0.05, z), [0.4 * s, 1, -0.5], 0.05, 0.34, "black", {}, 4))))),
  ];
}

/** Crocs (tête) : sabres d'os à la place des mandibules ; défenses (2) ; seconde paire intérieure (3). */
function crocs(): Part[] {
  const sabre = (s: number, L: number, W: number, y: number, z: number): Part =>
    lame([s * 0.22, y, z], [s * 0.2, -0.12, 1], [-s, 0.2, 0], L, W, 0.62, 0.09, "dry");
  return [
    ...piece("si:t_crocs#croc|y,30,tete#crocs_d", [sabre(1, 0.72, 0.3, 0.52, 1.88), ...fin([0.2, 0.4].map((k): Part => epine([0.3 + k * 0.1, 0.48, 1.98 + k * 0.4], [-1, 0.6, 0], 0.025, 0.1, "dry", {}, 4)))]),
    ...piece("si:t_crocs#croc|y,-30,tete#crocs_g", [sabre(-1, 0.72, 0.3, 0.52, 1.88), ...fin([0.2, 0.4].map((k): Part => epine([-0.3 - k * 0.1, 0.48, 1.98 + k * 0.4], [1, 0.6, 0], 0.025, 0.1, "dry", {}, 4)))]),
    // crocs du haut, qui tombent devant la gueule
    ...piece("si:t_crocs#croc|y,0,tete#crocs_haut", [
      effile([[0.12, 0.6, 1.98], [0.13, 0.44, 2.04], [0.1, 0.26, 2.06]], 0.05, 0.035, "dry")[0],
      ...effile([[0.12, 0.6, 1.98], [0.13, 0.44, 2.04], [0.1, 0.26, 2.06]], 0.05, 0.035, "dry").slice(1),
      ...effile([[-0.12, 0.6, 1.98], [-0.13, 0.44, 2.04], [-0.1, 0.26, 2.06]], 0.05, 0.035, "dry"),
    ]),
    // niveau 2 : défenses recourbées sur les joues
    ...piece("si:t_crocs2#croc|y,0,tete#defenses", [
      ...corne([[0.34, 0.6, 1.76], [0.56, 0.5, 2.0], [0.62, 0.62, 2.26], [0.54, 0.8, 2.36]], 0.06, 3, "dry"),
      ...corne([[-0.34, 0.6, 1.76], [-0.56, 0.5, 2.0], [-0.62, 0.62, 2.26], [-0.54, 0.8, 2.36]], 0.06, 3, "dry"),
    ]),
    // niveau 3 : seconde paire de sabres, à l'intérieur
    ...piece("si:t_crocs3#croc|y,22,tete#crocs3_d", [sabre(1, 0.56, 0.24, 0.6, 1.96)]),
    ...piece("si:t_crocs3#croc|y,-22,tete#crocs3_g", [sabre(-1, 0.56, 0.24, 0.6, 1.96)]),
  ];
}

/** Sang explosif (queue) : outres ambrées veinées de noir qui battent ; d'autres le long de la queue (2), cloques (3). */
function sang(): Part[] {
  const outre = (c: Vec3, r: number, nom: string): Part[] =>
    piece(nom, [
      blob(r, c, [1, 0.9, 1.15], "amber"),
      ...[0, 60, 120, 180, 240, 300].map((a, i): Part => ({ shape: "tube", radius: r * 0.07, sides: 3, path: [-60, -20, 20, 60].map((e): Vec3 => add(c, [r * 1.01 * Math.cos(e * D) * Math.sin(a * D), r * 0.92 * Math.sin(e * D), r * 1.16 * Math.cos(e * D) * Math.cos(a * D)])), bend: 0, color: "black", fine: i % 2 === 1 })),
      { shape: "torus", radius: r * 0.55, tube: r * 0.12, sides: 10, pos: add(c, [0, 0, r * 0.95]), rot: [90, 0, 0], color: "faction" },
    ]);
  return [
    ...outre([0, 0.5, -2.72], 0.32, "si:t_sang#souffle_pouls_sang"),
    ...outre([0.22, 0.86, -2.1], 0.2, "si:t_sang2#souffle_pouls_sang2_d"),
    ...outre([-0.22, 0.86, -2.1], 0.2, "si:t_sang2#souffle_pouls_sang2_g"),
    ...piece("si:t_sang3#souffle_pouls_cloques", [
      bille(0.12, flanc(0.62, -1.3, -0.02), 1, "amber", { mirror: true }),
      ...[-0.9, -0.5].map((z): Part => bille(0.09, flanc(0.58, z, -0.02), 1, "amber", { mirror: true })),
      ...fin([-1.3, -0.9].map((z): Part => ({ shape: "torus", radius: 0.1, tube: 0.02, sides: 8, pos: flanc(0.62, z, 0.02), rot: [0, 0, 90], color: "black", mirror: true }))),
    ]),
  ];
}

/** Glandes (ventre, bas des flancs) : grappes lumineuses de nourrice qui respirent ; plus grosses aux niveaux 2 et 3. */
function glandes(): Part[] {
  const grappe = (c: Vec3, r: number, n: number): Part[] => [
    blob(r, c, [1.2, 0.7, 1], "rust"),
    ...Array.from({ length: n }, (_, i): Part => bille(r * 0.42, add(c, [r * 0.8 * Math.sin((i * 360) / n * D), -r * 0.35, r * 0.7 * Math.cos((i * 360) / n * D)]), [1, 1.3, 1], i % 2 ? "amber" : "acid")),
  ];
  return [
    ...piece("si:t_glandes#souffle_glandes", [...grappe([0, 0.4, -0.72], 0.3, 6), ...grappe([0, 0.42, 0.36], 0.22, 5)]),
    ...piece("si:t_glandes2#souffle_glandes2", [
      ...[0.4, -0.6].flatMap((z): Part[] => [bille(0.13, flanc(0.6, z, -0.03), [0.7, 1, 1.3], "acid", { mirror: true }), bille(0.06, flanc(0.72, z + 0.12, -0.01), 1, "amber", { mirror: true, fine: true })]),
    ]),
    ...piece("si:t_glandes3#souffle_glandes3", [
      blob(0.3, [0, 1.36, -1.42], [1, 0.8, 0.9], "rust"),
      ...[0, 72, 144, 216, 288].map((a): Part => bille(0.11, add([0, 1.4, -1.42], pol(0.26, a, 0.12)), 1, a % 144 ? "acid" : "amber")),
      { shape: "torus", radius: 0.3, tube: 0.04, sides: 12, pos: [0, 1.3, -1.42], color: "faction" },
    ]),
  ];
}

const chimera: Model = {
  parts: [...corps(), ...acide(), ...cuirasse(), ...piquants(), ...vrilles(), ...griffes(), ...crocs(), ...sang(), ...glandes()],
  // bouches : la morsure part de la gueule ; les armes des traits partent de leurs pièces (muzzles.ts)
  muzzles: { "0": [[0, 0.5, 2.1]], t_crocs: [[0, 0.5, 2.2]], t_acide: [[0, 1.69, 0.7]] },
};

// ---------- cocon ----------
const BELT_Y = 0.36;
const BELT_R = 0.62;
const COUPE: [number, number][] = [[0, 0.02], [0.32, 0.05], [0.52, 0.16], [0.6, 0.28], [BELT_R, BELT_Y]];
const VALVE: [number, number][] = [[BELT_R, BELT_Y], [0.66, 0.54], [0.64, 0.74], [0.56, 0.92], [0.44, 1.06], [0.28, 1.16], [0.12, 1.21], [0, 1.22]];
function rayonV(y: number): number {
  for (let i = 1; i < VALVE.length; i++) {
    const [r0, y0] = VALVE[i - 1];
    const [r1, y1] = VALVE[i];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 0;
}
const peau = (a: number, y: number, e: number): Vec3 => pol(rayonV(y) + e, a, y);
const ARC = 86;
const OUVRE = 75;
const FANE = 35;
/** Échelle du cocon (large et bas ; égale en x et en z : les valves tournent autour de y). */
const ETIRE: Vec3 = [1.15, 0.92, 1.15];
const etire = (p: Vec3): Vec3 => V(p[0] * ETIRE[0], p[1] * ETIRE[1], p[2] * ETIRE[2]);

function valveCocon(i: number, a: number): Part[] {
  const [axe, sens] = ([["x", 1], ["z", -1], ["x", -1], ["z", 1]] as const)[i];
  const nom = `dep|r:${axe},${sens * OUVRE}:0.4:1|r:${axe},${sens * FANE}:0:0.4#valve${i}`;
  const rot: Vec3 = [0, a - ARC / 2, 0];
  return [
    { shape: "box", size: [0.08, 0.08, 0.08], pos: etire(pol(BELT_R, a, BELT_Y)), rot: [0, a, 0], color: "dry", pivot: nom },
    { shape: "lathe", profile: VALVE, arc: ARC, sides: 7, rot, scale: ETIRE, color: i % 2 ? "black" : "rust", parent: nom },
    { shape: "tube", radius: 0.03, sides: 4, path: [0.44, 0.7, 0.95, 1.12].map((y) => etire(peau(a, y, 0.015))), bend: 0, color: "faction", parent: nom },
    { shape: "tube", radius: 0.02, sides: 3, path: [0.42, 0.62, 0.86, 1.04, 1.18].map((y) => etire(peau(a - ARC / 2 - 1, y, -0.01))), bend: 0, color: "acid", parent: nom, fine: true },
    // veines de sève et fils de soie en biais
    { shape: "tube", radius: 0.018, sides: 3, path: [0, 1, 2, 3].map((k) => etire(peau(a - 36 + k * 24, 0.46 + k * 0.17, 0.02))), bend: 0, color: "dry", parent: nom },
    ...[0.6, 0.86].map((y): Part => ({ shape: "tube", radius: 0.026, sides: 4, path: [-34, -12, 12, 34].map((d) => etire(peau(a + d, y, 0.006))), bend: 0, color: "wood", parent: nom, fine: true })),
    // restes des sacrifiés qui percent la coque : une épine, une griffe, une plaque d'équipe
    ...(i === 0 ? [{ shape: "cone", sides: 5, radius: 0.06, height: 0.34, pos: etire(peau(a + 12, 0.8, 0.12)), rot: [-35, 0, 0], color: "dry", parent: nom } as Part] : []),
    ...(i === 1 ? [plaque(0.2, etire(peau(a, 0.66, 0.02)), [1, 0.4, 0], [0, 1, 0], [0.4, 0.35, 1.2], "faction", { parent: nom })] : []),
    ...(i === 2 ? [lame(etire(peau(a - 10, 0.56, 0.04)), [0, -0.3, -1], [0, 1, 0], 0.36, 0.16, 0.5, 0.05, "dry", { parent: nom })] : []),
  ];
}

const chimera_cocoon: Model = {
  parts: [
    // tertre de terre retournée, racines-ancres
    { shape: "lathe", profile: [[0, 0.06], [0.62, 0.06], [0.86, 0.03], [0.98, -0.02]], sides: 12, scale: [1.3, 1, 1.3], color: "wood" },
    ...[20, 110, 200, 290].map((a): Part => ({ shape: "tube", radius: 0.05, sides: 4, path: [etire(pol(0.5, a, 0.12)), etire(pol(0.8, a + 10, 0.06)), etire(pol(0.98, a + 4, -0.03))], bend: 0, color: "wood", fine: true })),
    // deux lobes soudés de part et d'autre (les autres sacrifiés, encore distincts)
    blob(0.42, [0.62, 0.38, -0.5], [1, 0.82, 1.2], "leaf_dark"),
    blob(0.36, [-0.6, 0.34, 0.46], [1, 0.8, 1.1], "rust"),
    ...[[0.62, -0.5], [-0.6, 0.46]].map(([x, z]): Part => ({ shape: "tube", radius: 0.03, sides: 4, path: [[x * 0.55, 0.62, z * 0.6], [x * 0.9, 0.7, z], [x * 1.25, 0.4, z * 1.1]], bend: 0.1, color: "dry", fine: true })),
    bille(0.06, [0.82, 0.6, -0.4], 1, "acid", { fine: true }),
    bille(0.05, [-0.78, 0.52, 0.56], 1, "acid", { fine: true }),
    // coupe et ceinture à la couleur du joueur
    { shape: "lathe", profile: COUPE, sides: 14, scale: ETIRE, color: "black" },
    { shape: "torus", radius: BELT_R + 0.015, tube: 0.045, sides: 14, pos: [0, BELT_Y * ETIRE[1], 0], scale: [ETIRE[0], 1, ETIRE[2]], color: "faction" },
    // cœur : la Chimère qui prend forme ; à l'éclosion il se retire au fond
    { shape: "sphere", radius: 0.5, detail: 1, smooth: true, pos: [0, 0.66, 0], scale: [1, 0.9, 1.4], color: "acid", pivot: "dep|t:0,-0.8,0:0.3:0.4#coeur" },
    ...[0, 1, 2, 3].flatMap((i) => valveCocon(i, i * 90)),
  ],
};

export const SOUCHE_CHIMERA_MODELS: Record<string, Model> = vivants({ chimera, chimera_cocoon });
