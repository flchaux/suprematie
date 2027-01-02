// Stand de tir du visualiseur : le modèle affiché tire sur une cible posée devant lui (+z), avec les projectiles, rayons,
// éclairs, traînées et explosions du jeu. Les tirs sont créés comme dans la simulation (shots.ts) à 20 ticks par seconde,
// puis dessinés par la passe des projectiles du jeu (render/entities/projectiles.ts) et les effets (render/effects.ts),
// sur une carte plate où le tireur est au centre. Les composants d'une grande unité (grandeUnite.ts) y brûlent et s'y entourent,
// stand ouvert ou non.
import * as THREE from "three/webgpu";
import { PROJ_WORDS, DRONE_BOUNCE, type GameData, type WeaponDef } from "@supreme/shared";
import { buildModel, fallbackModel, unitSize, buildingSize, buildingScale } from "../models/generator.ts";
import { UNIT_MODELS } from "../../../../assets/models/units.ts";
import { BUILDING_MODELS } from "../../../../assets/models/buildings.ts";
import { groundHeight, type MapData } from "../render/terrain.ts";
import { Effects } from "../render/effects.ts";
import { AIR_MID } from "../render/shotHeight.ts";
import { sendInstances } from "../render/entities/common.ts";
import { partRings, type PartsHost } from "../render/entities/pieces.ts";
import { drawProjectiles, projectileMeshes, type ProjHost, type ProjModel } from "../render/entities/projectiles.ts";
import type { Mounted } from "./composants.ts";
import { drawUnit, type ShownUnit } from "./grandeUnite.ts";
import { fireWeapon, inReach, airOnly, P_BITE, SPECIAL_BEAM, TILE, writeShots, type Shot } from "./shots.ts";
import { SPIN_DECAY, spinCooldown } from "../render/barillet.ts";

const TPS = 20;
const MAX_SHOTS = 2000;
/** hauteur du sol de la carte plate (en hauteurs de la carte : au-dessus de l'eau, qui est à 0) */
const FLOOR = 8;

/** Modèle d'une sorte d'unité ou de bâtiment, construit à la première demande (comme KindMesh). */
function lazyModel(make: () => ReturnType<typeof buildModel>, scaleOf: (b: ReturnType<typeof buildModel>) => number): ProjModel {
  let built: ReturnType<typeof buildModel> | null = null;
  let scale = 0;
  const get = () => {
    if (!built) {
      built = make();
      scale = scaleOf(built);
    }
    return built;
  };
  return {
    get built() {
      return get();
    },
    get scale() {
      get();
      return scale;
    },
    get height() {
      const b = get();
      return (b.box.max.y - b.box.min.y) * scale;
    },
  };
}

/** Arme donnée au stand : son indice dans data.weapons, ou l'indice et un réglage propre (drones des Anciens : portée,
 * salve et cadence de legataires/munitions.rs, qui ne sont pas ceux de la table des armes ; tourelle d'une dalle de la
 * Cité : `at`, sa bouche hors du centre du modèle, [x, z] en cases et hauteur en 1/256 de case, `slab`, sa dalle, de 0 ;
 * `gun` : rang du canon dans `UnitDef.weapons`, quand la liste du stand n'est pas celle de l'unité). */
export type StandGun = number | { wi: number; w: WeaponDef; hp?: number; at?: [number, number, number]; slab?: number; gun?: number };

/** Une seule arme de l'unité au stand : les canons de l'arme `wi` parmi `weapons` (`UnitDef.weapons`), chacun à son rang,
 * donc à son affût. */
export function gunsOf(data: GameData, weapons: readonly number[], wi: number): StandGun[] {
  const w = data.weapons[wi];
  return weapons.flatMap((g, gun): StandGun[] => (g === wi && w ? [{ wi, w, gun }] : []));
}

/** Arme que le stand fait tirer : son indice et le temps (secondes) avant son prochain tir. */
interface Gun extends Mounted {
  wi: number;
  w: WeaponDef;
  wait: number;
  /** arme à lancée : ticks de lancée (render/barillet.ts, spinCooldown) */
  spin: number;
  /** tourelle d'une dalle de la Cité : sa bouche ([x, z] en cases, hauteur en 1/256 de case), null : le tireur */
  at: [number, number, number] | null;
}

export class Stand {
  /** à ajouter à la scène : projectiles, effets et cible, placés pour que le tireur soit à l'origine */
  group = new THREE.Group();
  private host: ProjHost;
  private fx: Effects;
  private shots: Shot[] = [];
  private buf = new Int32Array(MAX_SHOTS * PROJ_WORDS);
  private guns: Gun[] = [];
  private acc = 0;
  private simT = 0;
  private c: number;
  private ground: number;
  private target = new THREE.Group();
  private ring: THREE.Mesh;
  private post: THREE.Mesh;
  private plane: THREE.Mesh;
  /** distance de la cible (cases), hauteur de la cible au-dessus du sol (1/256 de case) */
  dist = 10;
  private h1 = 0;
  private airH: number;
  on = false;
  /** appelé à chaque tir (animation de recul, son) et à chaque impact (son) */
  onFire: (w: WeaponDef) => void = () => {};
  /** type de l'unité montrée, qui tire (-1 : un bâtiment) : ses tirs partent des bouches de ses armes */
  private shooter = -1;
  /** ticks joués depuis l'ouverture (les canons d'une arme à plusieurs bouches tirent chacun leur tour) */
  private tickN = 0;
  onHit: (r: number, kind: number, power: number) => void = () => {};
  /** l'arme est-elle hors service ? (le composant ou le bâtiment de dalle qui la porte est détruit) */
  silent: (g: Mounted) => boolean = () => false;
  /** grande unité montrée (null : une autre, sans composants), et ce qui reçoit ses feux et ses anneaux */
  private unit: ShownUnit | null = null;
  private parts: PartsHost;
  private origin: THREE.Vector3;

  constructor(public data: GameData) {
    const maxRange = Math.max(10, ...data.weapons.map((w) => w.range));
    const n = 2 * Math.ceil(maxRange) + 40;
    const map: MapData = { w: n, h: n, waterLevel: 0, heights: new Uint8Array(n * n).fill(FLOOR), starts: [], spots: [] };
    this.c = n / 2;
    this.ground = groundHeight(map, this.c, this.c);
    const meshes = projectileMeshes();
    this.host = {
      ...meshes,
      data,
      map,
      beamFrom: new Map(),
      muzzleFrom: new Map(),
      unitMeshes: data.units.map((u) => {
        const target = unitSize(u);
        return lazyModel(() => buildModel(UNIT_MODELS[u.key] ?? fallbackModel(0.5), target), (b) => target / Math.max(b.box.max.x - b.box.min.x, b.box.max.z - b.box.min.z, 0.01));
      }),
      buildingMeshes: data.buildings.map((b) => lazyModel(() => buildModel(BUILDING_MODELS[b.key] ?? fallbackModel(1), buildingSize(b.w)), (m) => buildingScale(b.w, m.box.max.x - m.box.min.x, m.box.max.z - m.box.min.z, b.reach))),
      unitHeight: (_k, x, z) => groundHeight(map, x, z),
    };
    this.fx = new Effects(map);
    // (sans eau : un navire brûle là où est son composant, même sous la ligne de flottaison)
    this.parts = { map: { waterLevel: -Infinity }, subRings: partRings(), effects: this.fx };
    this.origin = new THREE.Vector3(this.c, this.ground, this.c);
    const inner = new THREE.Group();
    inner.position.copy(this.origin).negate();
    inner.add(meshes.proj, meshes.drops, meshes.slugs, meshes.beamCore, meshes.beamGlow, this.fx.group, this.parts.subRings);
    // altitude d'un avion visé par une arme antiaérienne : la plus courante des unités volantes
    const alts = data.units.map((u) => u.altitude).filter((a) => a > 0).sort((a, b) => a - b);
    this.airH = alts[alts.length >> 1] ?? 3 * TILE;
    // cible : anneau au sol, piquet ; une cible en vol est un losange à son altitude
    const mat = new THREE.MeshBasicNodeMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.85, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), mat);
    this.ring.position.y = 0.02;
    this.post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardNodeMaterial({ color: 0xd8d0c0, roughness: 0.7 }));
    this.plane = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), new THREE.MeshStandardNodeMaterial({ color: 0xff8a5a, roughness: 0.5 }));
    this.target.add(this.ring, this.post, this.plane);
    this.group.add(inner, this.target);
    this.setOn(false);
  }

  /** Grande unité montrée ; null : une autre. Le feu et la fumée du modèle précédent ne restent pas. */
  show(unit: ShownUnit | null): void {
    if (unit?.model.unitKey !== this.unit?.model.unitKey) this.fx.clear();
    this.unit = unit;
    this.group.visible = this.on || !!unit;
  }

  /** Explosion de rayon `r` (cases) en `p`, dans le repère du modèle : un composant qu'on détruit. */
  burst(p: THREE.Vector3, r: number): void {
    this.fx.explosion(this.origin.x + p.x, this.origin.z + p.z, r, 0, Math.max(0.01, p.y));
  }

  /** Armes à faire tirer (indices dans data.weapons, ou arme et réglage propre : drones) ; une même arme peut revenir
   * (plusieurs canons). */
  setWeapons(list: readonly StandGun[], shooter = -1): void {
    // (le canon garde son rang dans la liste : affût du modèle, Model.mounts)
    this.guns = list.flatMap((g, i) => {
      const own = typeof g === "number" ? { wi: g, w: this.data.weapons[g] } : g;
      return own.w ? [{ wi: own.wi, gun: own.gun ?? i, w: own.w, wait: 0.15 + i * 0.12, spin: 0, hp: own.hp ?? 0, at: own.at ?? null, slab: own.slab ?? -1 }] : [];
    });
    this.shooter = shooter;
    this.host.beamFrom.clear();
    this.clear();
    this.place();
  }

  /** Distance d'un tir possible : la plus grande portée et la plus grande portée minimale des armes. */
  reach(): { min: number; max: number } {
    const ws = this.guns.map((g) => g.w);
    if (!ws.length) return { min: 1, max: 10 };
    return { min: Math.max(1, ...ws.map((w) => (airOnly(w) ? 0 : (w.minRange ?? 0)))), max: Math.max(...ws.map((w) => w.range)) };
  }

  /** Armes en service qui atteignent la cible à la distance courante. */
  private reached(): Gun[] {
    return this.guns.filter((g) => inReach(g.w, this.dist) && !this.silent(g));
  }

  /** Combien d'armes tirent ? */
  firing(): number {
    return this.reached().length;
  }

  /** Toutes les armes sont-elles hors service ? */
  disarmed(): boolean {
    return this.guns.length > 0 && this.guns.every((g) => this.silent(g));
  }

  setDist(d: number): void {
    this.dist = d;
    this.place();
  }

  setOn(on: boolean): void {
    this.on = on;
    this.group.visible = on || !!this.unit;
    this.target.visible = on;
    if (on) return;
    this.clear();
    this.fx.clear();
  }

  private clear(): void {
    this.shots.length = 0;
    this.acc = 0;
  }

  /** Cible : au sol, ou en vol si toutes les armes à portée ne visent que les avions. */
  private place(): void {
    const reached = this.reached();
    const air = reached.length > 0 && reached.every((g) => airOnly(g.w));
    this.h1 = air ? this.airH : 0;
    // (l'onde du disrupteur se centre sur le tireur, pas sur la cible)
    const r = Math.max(0.5, ...reached.map((g) => (g.w.onde ? 0 : g.w.aoe / TILE)));
    this.target.position.set(0, 0, this.dist);
    this.ring.scale.set(r, 1, r);
    const y = air ? this.h1 / TILE + AIR_MID + 1 : 1;
    this.post.scale.set(1, y, 1);
    this.plane.visible = air;
    this.plane.position.y = y;
  }

  /** Avance de `dt` secondes et dessine l'image. */
  update(dt: number, camera: THREE.Camera): void {
    let ticks = 0;
    if (this.on) {
      this.acc += dt * TPS;
      while (this.acc >= 1 && ticks < 10) {
        this.acc -= 1;
        ticks++;
        this.tick();
      }
      if (this.acc > 1) this.acc = 0;
      this.simT += dt;
    }
    const n = writeShots(this.shots, this.buf, PROJ_WORDS);
    drawProjectiles(this.host, {
      f: { projOff: 0, nProj: n, tick: this.tickN },
      buf: this.buf,
      alpha: this.on ? this.acc : 0,
      dt,
      spectator: true,
      seen: () => true,
      simT: this.simT,
      fx: this.fx,
      tickDelta: ticks,
    });
    const rings = this.parts.subRings;
    rings.count = 0;
    if (this.unit) drawUnit(this.parts, this.unit, this.origin, dt);
    sendInstances(rings);
    this.fx.update(dt, camera);
  }

  /** Un tick : avance des projectiles (impact à la fin du vol), puis tirs des armes prêtes. */
  private tick(): void {
    this.tickN++;
    const keep: Shot[] = [];
    for (const p of this.shots) {
      p.t++;
      // (un rayon dure jusqu'au tick `total` compris : combat::beam_tick)
      if (p.special === SPECIAL_BEAM ? p.t <= p.total : p.t < p.total) {
        keep.push(p);
        continue;
      }
      if (p.special === SPECIAL_BEAM) continue;
      // impact, comme l'explosion de la simulation (combat.rs) : rayon de la zone (sinon un quart de case)
      const w = this.data.weapons[p.weapon];
      const r = (w.aoe > 0 ? w.aoe : 64) / TILE;
      const kind = w.aoe > 600 ? 1 : 0;
      this.fx.explosion(p.tx / TILE, p.ty / TILE, r, kind, p.h1 / TILE);
      const dealt = p.hp ? Math.min(w.dmg, p.hp) : w.dmg;
      this.onHit(r, kind, dealt);
      // drone des Anciens (legataires/munitions.rs, strike) : la cible du stand ne meurt pas, il perd donc à chaque
      // contact ses dégâts entiers ; s'il lui reste des PV, il repart vers une autre cible : un point à quelques
      // cases à côté de la cible, puis de nouveau la cible
      if (p.hp) {
        const hp = p.hp - dealt;
        if (hp > 0) keep.push(bounceShot(w, p, hp, this.h1));
      }
    }
    this.shots = keep;
    const x = this.c * TILE;
    const y = this.c * TILE;
    const tx = x;
    const ty = y + Math.round(this.dist * TILE);
    for (const g of this.guns) {
      if (this.silent(g)) continue;
      g.wait -= 1 / TPS;
      // arme à lancée : elle accélère tant que la cible est à sa portée, ralentit sinon (comme la simulation)
      if (g.w.spin) g.spin = inReach(g.w, this.dist) ? Math.min(g.w.spin, g.spin + 1) : Math.max(0, g.spin - SPIN_DECAY);
      if (g.wait > 0 || !inReach(g.w, this.dist)) continue;
      g.wait += Math.max(1, spinCooldown(g.w, g.spin)) / TPS;
      if (g.w.proj === P_BITE) {
        this.fx.bite(tx / TILE, this.ground + 0.4, ty / TILE, 1);
      } else if (g.w.onde) {
        // onde du disrupteur des Anciens : elle part du tireur, sans projectile (legataires/disrupteur.rs)
        this.fx.disrupt(x / TILE, y / TILE, g.w.aoe / TILE);
        this.onHit(g.w.aoe / TILE, 0, g.w.dmg);
      } else if (this.shots.length < MAX_SHOTS - 16) {
        // (tourelle d'une dalle : de sa bouche, comme un tireur sans modèle)
        const at = g.at;
        const fired = at ? fireWeapon(g.w, g.wi, x + Math.round(at[0] * TILE), y + Math.round(at[1] * TILE), tx, ty, this.h1, Math.random) : fireWeapon(g.w, g.wi, x, y, tx, ty, this.h1, Math.random, this.shooter, g.gun);
        if (at) for (const s of fired) s.h0 = at[2];
        if (g.hp) for (const s of fired) s.hp = g.hp;
        this.shots.push(...fired);
      }
      this.onFire(g.w);
    }
  }
}

/** Écart de côté (cases) de la cible suivante d'un drone qui repart au stand. */
const BOUNCE_SIDE = 4;

/** Drone du stand qui repart du point d'impact de `p` avec `hp` points de vie, à la vitesse de l'arme, comme
 * munitions::relaunch : vers un point à BOUNCE_SIDE cases à côté de la cible s'il vient de la toucher, sinon de
 * nouveau vers la cible. */
export function bounceShot(w: WeaponDef, p: Shot, hp: number, h1: number): Shot {
  const side = p.tx >= p.x0 ? -1 : 1;
  const tx = p.tx + side * BOUNCE_SIDE * TILE;
  const ty = p.ty;
  const perTick = Math.max(1, Math.trunc(((w.speed ?? 0) * TILE) / 20));
  const total = Math.min(600, Math.max(1, Math.trunc(Math.hypot(tx - p.tx, ty - p.ty) / perTick)));
  return { ...p, x0: p.tx, y0: p.ty, tx, ty, t: 0, total, h0: p.h1, h1, gun: DRONE_BOUNCE, hp };
}
