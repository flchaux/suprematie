// Rendu des entités : modèle d'une sorte d'entité (unité, bâtiment, objet, véhicule) et ses maillages
// instanciés, le corps et un maillage par pièce mobile.
import * as THREE from "three/webgpu";
import { modelTop, parseCond, parseDep, parseDoor, parseRecoil, parseStrike, parseWheel, type buildModel, type DepStep, type PivotCond, type Recoil, type Strike } from "../../models/generator.ts";
import { isVeil, setTeamColor, teamGeometry, teamInstancedMesh, type TeamMesh } from "../materials.ts";
import { ankleKnee, isHip, kneeHip, legCode, surgeMax, type LegFold, type Splay } from "../gait.ts";
import { kneelDrop, legFolds } from "../legChain.ts";
import { splayLegs } from "../splayLegs.ts";
import { isBreath, isPulse, parseBite, type Bite } from "../creatures.ts";
import { sendRange } from "./common.ts";
import { parseWork, type WorkPivot } from "../workAnim.ts";
import { vehPivot, type VehPivot } from "../vehicleAnim.ts";
import type { SpinWeapon } from "../barillet.ts";
import { hingeOf } from "./vehicles.ts";
import type { MeleeGate } from "../meleeStrike.ts";
import { slabPivotSlot } from "../slabTurn.ts";
import { partPivot, turnPivot } from "../../game/composantsPlace.ts";
import { drain, type Steps } from "../../models/steps.ts";

export type Built = ReturnType<typeof buildModel>;

/** Axe (modèle à l'échelle `scale`) de la pièce de l'unité `key` qui porte ses composants tournés vers la cible ; null : aucune. */
export function turnAxis(built: Built, key: string, scale: number): THREE.Vector3 | null {
  const on = turnPivot(key);
  return built.pivots.find((p) => (parseCond(p.name)?.base ?? p.name) === on)?.origin.clone().multiplyScalar(scale) ?? null;
}

/**
 * Modèle d'une sorte d'entité et ses maillages instanciés. Le modèle peut être construit à la demande
 * (première apparition de la sorte à l'écran) : `built` et `scale` sont alors des fonctions, évaluées
 * une fois au premier accès (le chargement d'une partie ne construit pas les modèles qu'on ne voit pas).
 */
export class KindMesh {
  body: TeamMesh | null = null;
  pivots: { tm: TeamMesh; /** instances de cette image, pour une pièce d'amélioration (les autres : `n` du modèle) */ n: number; origin: THREE.Vector3; spin: boolean; leg: number; wave: number; mode: number; slide: number; dep: DepStep[] | null; cond: PivotCond | null; fixed: boolean; strike: Strike | null; /** recul d'un canon (« recul|x,y,z#… »), null sinon */ recoil: Recoil | null; /** roue (« roue|R#… ») : son rayon, 0 sinon */ wheel: number; /** pivot « tourelle » (haut du corps) */ tur: boolean; /** genou ou cheville : origine de sa cuisse (pivot « jambe… » du même suffixe, à l'échelle), null sinon */ hip: THREE.Vector3 | null; /** cheville : origine de son tibia (« genou… », à l'échelle), null sinon */ knee: THREE.Vector3 | null; /** jambe à cheville : cuisse et tibia vus de côté, pour l'agenouillement (gait.ts, legFold), null sinon */ fold: LegFold | null; /** battant de portail : 1 « battant_g » (gond à gauche), -1 « battant_d », 0 sinon */ leaf: number; /** patte écartée (« patte… », « pgenou… », gait.ts), null sinon */ splay: Splay | null; /** porte (« porte|… ») : ses étapes d'ouverture, null sinon (render/sorties.ts) */ door: DepStep[] | null; /** usine géante : 1 pont roulant (« grue_pont », glisse en z), 2 son chariot (« grue_chariot », en x et z), 0 sinon (entities/assembly.ts) */ crane: number; /** pièce qu'anime le travail du bâtiment (« va|… », « tourne|… », « lueur|… »…, render/workAnim.ts), null sinon */ work: WorkPivot | null; /** pièce de véhicule (gouverne, train, flamme, hélice, périscope, fût qui vise en hauteur : vehicleAnim.ts), null sinon */ veh: VehPivot | null; /** fût qui vise en hauteur : sa charnière (repère du pivot, à l'échelle), null sinon */ hinge: THREE.Vector3 | null; /** mâchoire ou mandibule (« croc|… », render/creatures.ts), null sinon */ bite: Bite | null; /** ventre ou sac qui respire (« souffle… ») */ breath: boolean; /** poche ou outre qui bat comme un cœur (« souffle_pouls… ») */ pulse: boolean; /** barillet de sulfateuse (« bras_d_barillet ») : origine du bras qui le porte (« bras_d », à l'échelle), null sinon (render/barillet.ts) */ barrel: THREE.Vector3 | null; /** tête d'une tourelle de dalle de la Cité (« vise_dallen… ») : sa dalle (de 0), -1 sinon (render/slabTurn.ts) */ slab: number; /** grande unité : composants dont il est la pièce, un bit par rang ; il n'est plus dessiné quand ils sont tous détruits (0 : aucun ; game/composantsPlace.ts) */ part: number }[] = [];
  /** unité : sa clé, pour les pièces de ses composants (vide : pas une unité) ; à régler avant le premier `ensure` */
  unitKey = "";
  /** grande unité : axe de la pièce qui porte ses composants tournés vers la cible (à l'échelle), null : aucun ; où brûlent ses
   * composants détruits, chacun relevé à sa première perte (entities/pieces.ts) */
  turn: THREE.Vector3 | null = null;
  hearths: (readonly number[])[] = [];
  /** le modèle a un barillet de sulfateuse (render/barillet.ts) */
  barrel = false;
  /** son arme à lancée (lue une fois dans les données de l'unité ; undefined : pas encore lue) */
  spinW: SpinWeapon | null | undefined = undefined;
  /** coup au corps-à-corps parmi d'autres armes (Béhémoth) : frappe et gueule sur la morsure seule ; calculé au premier tir (render/meleeStrike.ts) */
  melee: MeleeGate | null | undefined = undefined;
  /** axe du haut du corps (origine du pivot « tourelle », à l'échelle) : les pivots de frappe tournent autour */
  turretAt = new THREE.Vector3();
  /** fûts qui visent en hauteur (render/entities/vehicles.ts) : 0 aucun, 1 oui, 2 tir plongeant (modélisés au-dessus de 45°) */
  aim = 0;
  /** pied fondu dans le sol (Model.fondu : artefacts des Anciens, render/groundBlend.ts) ; à régler avant le premier `ensure` */
  blend = false;
  cap = 0;
  n = 0;
  private builtV: Built | null;
  private scaleV: number | null;
  constructor(
    public scene: THREE.Object3D,
    private builtSrc: Built | (() => Built),
    private scaleSrc: number | ((b: Built) => number),
    /** répétitions de texture par case du monde */
    public texPerTile = 0,
    /** ombres portées (désactivées pour les objets des tapis, très nombreux) */
    public shadows = true,
    /** force de l'habillage selon le biome (neige, sable, mousse ; 0 : aucun, voir habillageNode.ts) */
    public hab = 0,
    /** habillage d'une unité terrestre : surtout au bas du modèle (bande en part de sa hauteur), suit l'unité */
    public habUnit = false,
  ) {
    this.builtV = typeof builtSrc === "function" ? null : builtSrc;
    this.scaleV = typeof scaleSrc === "function" ? null : scaleSrc;
  }
  /** construction par étapes en cours (`warm`) */
  private run: Steps<Built> | null = null;
  get built(): Built {
    // (demandé pendant sa construction par étapes : elle se termine d'un trait)
    if (!this.builtV) this.builtV = this.run ? drain(this.run) : (this.builtSrc as () => Built)();
    return this.builtV;
  }
  /** Construit un très gros modèle par étapes (`steps`), en tâche de fond : render/warmUp.ts. */
  *warm(steps: Steps<Built>): Steps<void> {
    this.run = steps;
    while (!this.builtV) {
      const r = steps.next();
      if (r.done) this.builtV = r.value;
      else yield;
    }
    this.run = null;
  }
  get scale(): number {
    if (this.scaleV === null) this.scaleV = (this.scaleSrc as (b: Built) => number)(this.built);
    return this.scaleV;
  }
  /** hauteur du modèle à l'échelle (pour placer la fumée au sommet) */
  get height(): number {
    return (this.built.box.max.y - this.built.box.min.y) * this.scale;
  }
  private topV: number | null = null;
  /** hauteur du point le plus haut du modèle à l'échelle, pièces mobiles et d'amélioration comprises (voir modelTop) */
  get top(): number {
    if (this.topV === null) this.topV = modelTop(this.built) * this.scale;
    return this.topV;
  }
  private hipYV: number | null = null;
  /** le modèle a des jambes articulées (pivots « jambe… ») */
  get legs(): boolean {
    return this.hipY > 0;
  }
  /** hauteur moyenne des hanches au-dessus du pied du modèle, à l'échelle (0 : pas de jambes ; voir gait.ts) */
  get hipY(): number {
    if (this.hipYV === null) {
      const hips = this.built.pivots.filter((p) => isHip(parseCond(p.name)?.base ?? p.name));
      const y0 = this.built.box.min.y;
      this.hipYV = hips.length ? Math.max(0.01, (hips.reduce((a, p) => a + p.origin.y - y0, 0) / hips.length) * this.scale) : 0;
    }
    return this.hipYV;
  }
  private kneelV: number | null = null;
  /** descente du corps quand le modèle s'agenouille (jambes à cheville), à l'échelle ; 0 : il ne s'agenouille pas */
  get kneel(): number {
    if (this.kneelV === null) this.kneelV = kneelDrop(this.built) * this.scale;
    return this.kneelV;
  }
  private splayV: boolean | null = null;
  /** les jambes sont des pattes écartées (« patte… ») : le corps ne descend pas au bout du pas */
  get splayed(): boolean {
    if (this.splayV === null) this.splayV = this.built.pivots.some((p) => /^patte/.test(parseCond(p.name)?.base ?? p.name));
    return this.splayV;
  }
  private surgeV: number | null = null;
  /** poussée au plus du corps en marche (gait.ts, surgeMax : pattes écartées, quatre jambes ou plus, bipède) */
  get surge(): number {
    if (this.surgeV === null) this.surgeV = surgeMax(this.built.pivots.filter((p) => isHip(parseCond(p.name)?.base ?? p.name)).length, this.splayed);
    return this.surgeV;
  }
  private doorV: boolean | null = null;
  /** le modèle a des portes (pivots « porte|… ») qui s'ouvrent quand une unité en sort ou y entre */
  get hasDoor(): boolean {
    if (this.doorV === null) this.doorV = this.built.pivots.some((p) => parseDoor(parseCond(p.name)?.base ?? p.name) !== null);
    return this.doorV;
  }
  /** niveau de détail réduit (caméra lointaine) : géométries sans les pièces fines */
  lo = false;
  private bodyGeo(): THREE.BufferGeometry {
    return (this.lo && this.built.bodyLo) || this.built.body;
  }
  private pivotGeo(i: number): THREE.BufferGeometry {
    const p = this.built.pivots[i];
    return (this.lo && p.geometryLo) || p.geometry;
  }
  /** Change le niveau de détail : on échange seulement les géométries (mêmes attributs, mêmes instances). */
  setLod(lo: boolean): void {
    if (lo === this.lo) return;
    this.lo = lo;
    // modèle pas encore construit (ou sans version allégée) : rien à échanger, ensure() prendra la bonne
    if (!this.builtV?.bodyLo) return;
    if (this.body) this.body.mesh.geometry = teamGeometry(this.body, this.bodyGeo());
    this.pivots.forEach((p, i) => (p.tm.mesh.geometry = teamGeometry(p.tm, this.pivotGeo(i))));
  }
  ensure(need: number): void {
    if (need <= this.cap) return;
    const cap = Math.max(16, this.cap * 2, need);
    if (this.body) this.scene.remove(this.body.mesh);
    for (const p of this.pivots) this.scene.remove(p.tm.mesh);
    // habillage : hauteur au-dessus du pied du modèle, en cases (pièce mobile : depuis son origine)
    const y0 = this.built.box.min.y;
    const unitH = this.habUnit ? Math.max(this.built.box.max.y - y0, 0.01) : 0;
    const hab = (oy: number) => (this.hab > 0 ? { k: this.hab, scale: this.scale, y0: y0 - oy, unitH } : null);
    this.body = teamInstancedMesh(this.bodyGeo(), cap, this.texPerTile * this.scale, hab(0), false, false, this.blend);
    this.body.mesh.castShadow = this.shadows;
    this.scene.add(this.body.mesh);
    const splays = splayLegs(this.built);
    const folds = legFolds(this.built);
    this.pivots = this.built.pivots.map((p, i) => {
      // pièce d'une amélioration des Transhumants (« si:… », « sauf:… ») : dessinée selon ce qui est installé
      const cond = parseCond(p.name);
      const name = cond?.base ?? p.name;
      // membrane translucide (« …voile… ») : son propre matériau, transparent
      const tm = teamInstancedMesh(this.pivotGeo(i), cap, this.texPerTile * this.scale, hab(p.origin.y), false, isVeil(name), this.blend);
      this.scene.add(tm.mesh);
      // jambe (cuisse « jambe… » ou tibia « genou… ») : 1 ou 2 selon la phase (gauche ou arrière décalée d'un
      // demi-pas), 0 sinon ; un genou est porté par la cuisse du même suffixe
      const leg = legCode(name);
      const hipName = kneeHip(name);
      const hipP = hipName ? this.built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === hipName) : undefined;
      const kneeName = ankleKnee(name);
      const kneeP = kneeName ? this.built.pivots.find((h) => (parseCond(h.name)?.base ?? h.name) === kneeName) : undefined;
      // anneau d'un corps qui ondule (« ondule1 », « ondule2 »… de la tête vers la queue), 0 sinon
      const wave = Number(/^ondule(\d+)/.exec(p.name)?.[1] ?? 0);
      // droïde roulant : 1 « boule » (roulé), 2 « deplie… » (déployé), 3 « deplie_tourelle » (déployé, vise), aussi
      // derrière une condition d'amélioration (« si:t_droid_twin#deplie_tourelle_jumeles ») ;
      // 4 « eppz… » : l'EPPZ d'une ruine, visible tant qu'elle le garde (bâtiment en service)
      const mode = /^boule/.test(name) ? 1 : /^deplie_tourelle/.test(name) ? 3 : /^deplie/.test(name) ? 2 : /^eppz/.test(name) ? 4 : 0;
      // « chenille_p0.25 » : crampons du brin supérieur d'une chenille, qui glissent vers l'avant quand l'unité
      // roule, d'un pas (0,25 unité du modèle) par période ; 0 sinon
      const slide = Number(/^chenille_p([\d.]+)/.exec(name)?.[1] ?? 0);
      const veh = vehPivot(name);
      const hinge = veh && !Number.isNaN(veh.elev) ? hingeOf(p.geometry, veh.elev).multiplyScalar(this.scale) : null;
      return { tm, n: 0, origin: p.origin.clone().multiplyScalar(this.scale), spin: /rotor|helice|foret|radar|cristal|feu/.test(name) || (!cond && /emetteur/.test(name)), leg, wave, mode, slide, dep: parseDep(name), cond, fixed: !!cond && /^fixe/.test(name), strike: parseStrike(name), recoil: parseRecoil(name), wheel: parseWheel(name), tur: name === "tourelle", hip: hipP ? hipP.origin.clone().multiplyScalar(this.scale) : null, knee: kneeP ? kneeP.origin.clone().multiplyScalar(this.scale) : null, fold: folds.get(name) ?? null, leaf: /^battant_g/.test(name) ? 1 : /^battant_d/.test(name) ? -1 : 0, splay: splays.get(name) ?? null, door: parseDoor(name), crane: /^grue_pont/.test(name) ? 1 : /^grue_chariot/.test(name) ? 2 : 0, work: parseWork(name), veh, hinge, bite: parseBite(name), breath: isBreath(name), pulse: isPulse(name), barrel: barrelArm(this.built, name, this.scale), slab: slabPivotSlot(name), part: partPivot(this.unitKey, p.name) };
    });
    this.barrel = this.pivots.some((p) => p.barrel);
    const tur = this.built.pivots.find((p) => (parseCond(p.name)?.base ?? p.name) === "tourelle");
    this.aim = this.pivots.reduce((a, p) => (p.hinge ? Math.max(a, p.veh!.elev > Math.PI / 4 ? 2 : 1) : a), 0);
    this.turretAt.copy(tur?.origin ?? this.turretAt.set(0, 0, 0)).multiplyScalar(this.scale);
    this.turn = turnAxis(this.built, this.unitKey, this.scale);
    this.cap = cap;
  }
  begin(): void {
    this.n = 0;
    for (const p of this.pivots) p.n = 0;
  }
  end(): void {
    if (!this.body) return;
    commit(this.body, this.n, this.shadows);
    // pièce d'une amélioration : seulement les porteurs qui l'ont. Aucun : rien à dessiner (ne pas passer par
    // `visible` : un maillage invisible à sa première image n'apparaissait plus ensuite)
    for (const p of this.pivots) commit(p.tm, p.cond ? p.n : this.n, true);
  }
}

/**
 * Instances de l'image d'un maillage : seules les `n` premières partent vers la carte graphique (le tampon a la
 * capacité du maillage, souvent bien plus grande). Un maillage vide ne projette pas d'ombre : la passe d'ombre de
 * three.js, qui refait tout le travail de préparation de chaque objet, le saute alors.
 */
function commit(tm: TeamMesh, n: number, shadows: boolean): void {
  const m = tm.mesh;
  m.count = n;
  m.castShadow = shadows && n > 0;
  if (n === 0) return;
  sendRange(m.instanceMatrix, n * 16);
  sendRange(tm.team, n * 3);
}

const STILL = new THREE.Matrix4();
const LOCAL = new THREE.Matrix4();
const SCALE = new THREE.Vector3();

/** Ajoute à l'image un exemplaire au repos du modèle `km` : corps en `at` (échelle `sc` comprise), pièces mobiles à leur
 * place, sans celles des améliorations. */
export function addStill(km: KindMesh, at: THREE.Matrix4, sc: number, col: THREE.Color): void {
  km.ensure(km.n + 1);
  km.body!.mesh.setMatrixAt(km.n, at);
  setTeamColor(km.body!, km.n, col);
  for (const p of km.pivots) {
    if (p.cond?.on) continue;
    const i = p.cond ? p.n++ : km.n;
    LOCAL.makeTranslation(p.origin.x, p.origin.y, p.origin.z).scale(SCALE.set(sc, sc, sc));
    STILL.copy(at).scale(SCALE.set(1 / sc, 1 / sc, 1 / sc)).multiply(LOCAL);
    p.tm.mesh.setMatrixAt(i, STILL);
    setTeamColor(p.tm, i, col);
  }
  km.n++;
}

/** Barillet de sulfateuse (« bras_d_barillet ») : origine du bras qui le porte (« bras_d »), à l'échelle ; null sinon. */
function barrelArm(built: ReturnType<typeof buildModel>, name: string, scale: number): THREE.Vector3 | null {
  const m = /^(bras_[dg])_barillet/.exec(name);
  const arm = m ? built.pivots.find((p) => p.name === m[1]) : undefined;
  return arm ? arm.origin.clone().multiplyScalar(scale) : null;
}
