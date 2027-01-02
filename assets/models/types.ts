// Format des descriptions de modèles (kit de formes simples). Voir docs/SPEC.md, section Modèles 3D.
// Repère du modèle : +x à droite, +y en haut, +z vers l'avant. L'échelle est libre :
// le jeu redimensionne chaque modèle pour qu'il occupe la taille de l'unité ou du bâtiment.

export type Vec3 = [number, number, number];

export type ColorName =
  | "faction" | "metal" | "dark" | "light" | "glow" | "amber" | "hazard" | "glass" | "red" | "black" | "ore"
  // couleurs naturelles des décorations du sol (decor.ts)
  | "leaf" | "leaf_dark" | "wood" | "dry" | "rock" | "snow" | "ice" | "crystal" | "flower" | "rust"
  // matières supplémentaires : cuivre (tuyauteries, bobines), acier clair poli, caoutchouc (pneus, chenilles, joints), béton (socles, bunkers)
  | "copper" | "steel" | "rubber" | "concrete"
  // sève luminescente de la Souche (vert acide)
  | "acid"
  // verre clair des Anciens, bleu ciel (« glass » est un verre fumé sombre)
  | "vitre";
// glow (cyan), amber (voyants) et acid (sève de la Souche) sont lumineux : ils nourrissent le halo du rendu ;
// crystal a un léger éclat propre.

export interface Part {
  /**
   * Forme de base. Formes composées (packages/client/src/models/shapes.ts) : `loft` (coque par sections, voir
   * `sections`) ; `capsule` (rayon `radius`, hauteur totale `height` bouts compris, axe y) ; `grille` (persiennes face à
   * +z dans `size` : cadre de largeur `bevel`, défaut 12 % du plus petit côté, 0 sans cadre, et `count` lames
   * inclinées) ; `truss` (poutre en treillis le long de z dans `size`, `sides` 3 : section triangulaire, ou 4, défaut ;
   * `count` travées, barres de demi-largeur `radius`) ; `gear` (couronne dentée d'axe y : rayon `radius` au sommet
   * des dents, épaisseur `height`, `count` dents de profondeur `tooth`, trou `inner`).
   */
  shape?: "box" | "bevel" | "cylinder" | "cone" | "wedge" | "sphere" | "lathe" | "extrude" | "tube" | "torus"
    | "loft" | "capsule" | "grille" | "truss" | "gear";
  /** Ou un sous-ensemble réutilisable du kit (voir kit.ts). */
  use?: string;
  size?: Vec3; // box, bevel, wedge ; grille (largeur, hauteur, profondeur) ; truss (largeur, hauteur, longueur le long de z)
  /**
   * bevel : largeur du chanfrein de toutes les arêtes (défaut : 18 % de la plus petite dimension).
   * cylinder et extrude : chanfrein des arêtes des deux faces (défaut : aucun).
   */
  bevel?: number;
  /**
   * lathe : profil (rayon, hauteur) de bas en haut, tourné autour de l'axe y (cuves, réservoirs, tuyères, dômes).
   * extrude : contour (x, y) fermé, dans le plan xy, extrudé sur `depth` le long de z (poutres en I, flancs, carénages).
   */
  profile?: [number, number][];
  /** extrude : épaisseur le long de z (centrée sur l'origine) */
  depth?: number;
  /**
   * extrude : l'occlusion ambiante suit son contour exact, et non la boîte qui l'entoure (grande dalle ou coque dessinée
   * vue de dessus, dont la boîte déborde largement).
   */
  outline?: boolean;
  /**
   * extrude : le chanfrein est un flanc incliné, pas une arête : ni usure, ni retrait au niveau de détail réduit
   * (vaut `outline`).
   */
  slope?: boolean;
  /** tube : points du tracé (tuyaux, câbles, garde-corps), coudes arrondis de rayon `bend` (défaut : 2 x radius) */
  path?: Vec3[];
  bend?: number;
  /** torus : anneau horizontal (axe y) de rayon `radius`, tube de rayon `tube` (brides, jantes, bagues) */
  tube?: number;
  /** lathe et torus : angle balayé en degrés (défaut 360) */
  arc?: number;
  /**
   * Ombrage lissé (les facettes de moins de 40° se fondent) : par défaut pour lathe, tube, torus et
   * les cylindres de 10 côtés ou plus. false garde les facettes.
   */
  smooth?: boolean;
  /**
   * Pièce de détail fin (boulons, rambardes, échelles, petits tuyaux) : retirée quand la caméra est
   * loin (niveau de détail réduit). Hérité par les pièces d'un sous-ensemble `use`.
   */
  fine?: boolean;
  /**
   * Pièce du seul niveau de détail réduit : elle remplace de loin un groupe de pièces fines (une rangée de fenêtres
   * devient un trait de lumière). N'existe pas de près.
   */
  far?: boolean;
  /**
   * loft : coque profilée le long de z, par sections (z, demi-largeur, demi-hauteur, hauteur du centre facultative),
   * de l'arrière vers l'avant ; chaque section est une superellipse à `sides` points (défaut 12), reliée à la
   * suivante, bouchée aux deux bouts. Une section de demi-largeur ou de demi-hauteur nulle fait une pointe ou une arête.
   * Fuselages, carènes, torses, capots, cuisses : bien plus de volume qu'un bloc pour 2·sides triangles par tronçon.
   */
  sections?: [number, number, number, number?][];
  /** loft : forme des sections, 2 ellipse (défaut), 3 à 4 rectangle aux coins arrondis, 8 et plus presque carré */
  round?: number;
  /**
   * grille : nombre de lames (défaut 4 ; 0 : cadre seul) ; truss : nombre de travées (défaut 4) ;
   * gear : nombre de dents (défaut 12).
   */
  count?: number;
  /** gear : rayon du trou central (défaut : 0,6 x radius ; 0 : disque plein) */
  inner?: number;
  /** gear : profondeur des dents (défaut : 0,15 x radius) */
  tooth?: number;
  /**
   * Répétition de la pièce (ou du sous-ensemble) : `count` copies, la copie i décalée de i x `step` puis tournée de
   * i x `turn` degrés autour de l'axe y du parent (par son origine : une pièce posée au rayon r fait le tour).
   * Rangées de rivets, de lames, de hublots, couronnes de tubes. Seule la première copie porte l'origine d'un pivot.
   * `start` : angle (degrés) dont toutes les copies, la première comprise, tournent d'abord autour de l'axe y du parent
   * (`count` 1 : une pièce inclinée par `rot` puis tournée autour de l'axe du modèle, ce que l'ordre XYZ de `rot` ne
   * permet pas). Les angles vont de +z vers +x.
   */
  repeat?: { count: number; step?: Vec3; turn?: number; start?: number };
  /** sphere : finesse (0 : 20 faces, 1 : 80 faces, 2 : 320 faces) */
  detail?: number;
  /** torus : côtés de la section du tube (défaut : le quart de `sides`) */
  tubeSides?: number;
  /** tube : points par coude (défaut 3 ; le générateur en met 6 aux grosses unités) */
  bendSteps?: number;
  radius?: number; // cylinder (bas), cone, sphere, tube, torus, capsule, gear (sommet des dents) ; truss : demi-largeur des barres
  radiusTop?: number; // cylinder (haut), par défaut = radius
  height?: number; // cylinder, cone
  sides?: number; // cylinder, cone : 5, 6 ou 8 (défaut 6) ; 3 ou 4 pour les brins fins des décorations ; lathe, torus : 16 ; tube : 8
  pos?: Vec3;
  rot?: Vec3; // degrés, ordre XYZ
  scale?: number | Vec3; // pour `use`
  color?: ColorName;
  mirror?: boolean; // ajoute la copie symétrique en x
  pivot?: string; // pièce mobile : le jeu la fait tourner autour de sa position
  parent?: string; // pièce portée par une pièce mobile
  /**
   * Bouche de fumée (cheminée, échappement, tour de refroidissement) : la pièce n'a pas de forme, sa position
   * (`pos`) et son rayon (`radius`, défaut 0,12) marquent d'où sort la fumée quand le bâtiment travaille.
   * « noire » : fumée de combustion, « vapeur » : panache blanc. Ignorée sous un pivot conditionnel (« si: »).
   */
  fumee?: "noire" | "vapeur";
}

export interface Model {
  parts: Part[];
  /** Taille au sol voulue en proportion (facultatif). */
  footprint?: number;
  /**
   * Jeu de matières du modèle. Absent : matières des machines (blindage, métal, grilles…). « souche » :
   * matières vivantes (chitine, écorce, chair, os) à la place, pour les mêmes couleurs de pièce (table
   * SKIN_LAYER du générateur). Les couleurs et la teinte du joueur ne changent pas. « nomade » : matières de
   * récupération des Transhumants (plaques rapiécées, tôle, rouille, peinture écaillée, bâche, planches, cuivre).
   * « ver » : celles de la Souche, sauf la chair, remplacée par la peau annelée du ver-gouffre. « legat » :
   * métal clair et acier polis, verre miroir (Anciens). « legat_satin » : les mêmes, métaux satinés (vaisseau amiral :
   * polies, ses grandes surfaces planes éblouiraient face au soleil).
   */
  skin?: "souche" | "nomade" | "ver" | "legat" | "legat_satin";
  /**
   * Modèle aux milliers de petites pièces (vaisseau amiral des Anciens, cuirassé stellaire) : occlusion ambiante simplifiée,
   * pour le construire plus vite. Une petite pièce (fenêtre, coffre, écrou) reçoit une seule valeur par orientation de face,
   * une pièce lumineuse aucune (models/bakedAo.ts). En jeu, il se prépare par étapes, en tâche de fond (render/entities/prepare.ts).
   */
  simpleAo?: boolean;
  /**
   * Modèle fait avec Sculta : clé de sa source `assets/sculta/<clé>.sculta`, exportée en GLB par `npm run sculta`
   * (packages/client/src/models/sculta.ts). Quand le GLB est chargé, il remplace les pièces ; sinon les pièces
   * servent de repli. Le reste de la description (skin, bouches, sorties…) vaut pour les deux.
   */
  sculta?: string;
  /**
   * Pied fondu dans le sol (artefacts des Anciens) : le modèle n'a pas de sol dessiné ; en jeu, son bas prend peu à peu
   * la couleur du terrain sous lui, quel que soit le biome (render/groundBlend.ts).
   */
  fondu?: boolean;
  /**
   * Amélioration qui rehausse l'unité (échasses) : hauteur, en unités du modèle, dont tout le modèle est soulevé quand
   * elle est installée. Ses pièces « si:clé#… » descendent sous y = 0 de cette hauteur.
   */
  lift?: Record<string, number>;
  /**
   * Nombre de variantes (pièces dépareillées : pivots « si:vN#… », « sauf:vN#… », « var:N#… ») ; chaque unité reçoit
   * la sienne d'après son identifiant (variantOf, generator.ts). Absent : 4 si le modèle a des pièces de variante, 1 sinon.
   */
  variants?: number;
  /**
   * Bouches des armes (départ visible des tirs), en unités du modèle, tourelle tournée vers l'avant (+z) : par rang de
   * l'arme dans la définition de l'unité (« 0 », « 1 »…) ou par clé d'amélioration qui donne une arme. Plusieurs
   * bouches : les canons tirent chacun leur tour. Absent : calculées d'après le modèle (render/muzzles.ts).
   */
  muzzles?: Record<string, Vec3[]>;
  /**
   * Affûts des armes dont les canons sont répartis sur l'unité (batteries d'un vaisseau, tourelles secondaires), par rang
   * d'arme comme `muzzles` : un par canon, dans l'ordre des canons de l'arme (`UnitDef.weapons` répète l'arme pour chacun
   * de ses canons). `at` : centre de l'affût (son pivot), en unités du modèle, coque tournée vers l'avant (+z) ; `tips` :
   * bouches de l'affût par rapport à `at`, affût tourné vers l'avant (plusieurs : les fûts tirent chacun leur tour).
   * Le tir part de la bouche de l'affût du canon qui tire : l'affût suit l'orientation de l'unité au tir, la bouche la
   * direction du tir. Prime sur `muzzles` pour ce rang. Clé « drones » : les sabords d'où partent les drones de la soute
   * (`UnitDef.droneBay`, une arme hors de `weapons`), listés droite, gauche, droite… Voir render/muzzles.ts.
   */
  mounts?: Record<string, { at: Vec3; tips: Vec3[] }[]>;
  /**
   * Chemins de sortie (unités du modèle, avant +z, sol en y = 0) : une unité qui naît de ce bâtiment ou de cette unité
   * (usine, couveuse, porte-avions, transport qui débarque…) part du premier point, au fond, suit les suivants jusqu'au
   * pied de la porte ou de la rampe, puis rejoint sa place ; une unité qui monte à bord fait le chemin inverse. Plusieurs
   * chemins : chaque unité prend le sien (baies d'un hangar). Absent : du centre vers la façade (bâtiment) ou vers
   * l'arrière (unité). Les portes sont des pivots « porte|… » (voir parseDoor dans le générateur). Voir render/sorties.ts.
   */
  exits?: Vec3[][];
}
