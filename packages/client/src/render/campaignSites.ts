// Lieux des missions de la campagne : une borne, un feu, un mât de halte… à l'endroit à atteindre, sous le repère qui
// flotte (render/artefacts.ts). Visuel seulement : rien dans la simulation, les unités passent au travers. Modèles :
// assets/models/nomades/campagne.ts et assets/models/campagne-industriels.ts ; matériau et maillages des unités et bâtiments (KindMesh). Voir docs/spec/campagne.md.
import * as THREE from "three/webgpu";
import { campaignOf, type CampaignInfo } from "@supreme/shared";
import { CAMPAGNE_INDUS_MODELS } from "../../../../assets/models/campagne-industriels.ts";
import { CAMPAGNE_MODELS } from "../../../../assets/models/nomades/campagne.ts";
import { buildModel } from "../models/generator.ts";
import { KindMesh } from "./entities/kindMesh.ts";
import { setTeamColor, TEX_PER_TILE_UNIT } from "./materials.ts";
import { groundHeight, type MapData } from "./terrain.ts";

export interface SitePiece { model: string; x: number; z: number; angle: number }
type Marks = Pick<CampaignInfo, "mission" | "marks">;

/** Place d'un feu ou d'un mât par rapport au centre du lieu, laissé libre pour l'Arche qui s'y déploie. */
const ASIDE = 9;
/** Piliers d'un passage : écart de chaque côté du centre. */
const GATE = 7;

export const SITE_MODELS = { ...CAMPAGNE_MODELS, ...CAMPAGNE_INDUS_MODELS };
/** Quart de tour : la façade d'un modèle (vers le sud) regarde l'est. */
const EAST = Math.PI / 2;

/** Modèles à dessiner pour les lieux d'une mission (ceux de la mission 5 ont déjà leurs dépôts et leurs épaves). */
export function sitePieces(c: Marks): SitePiece[] {
  const out: SitePiece[] = [];
  for (const [k, m] of c.marks.entries()) {
    const x = m.x + 0.5;
    const z = m.y + 0.5;
    const add = (model: string, dx = 0, dz = 0, angle = 0) => out.push({ model, x: x + dx, z: z + dz, angle });
    if (c.mission > 8) {
      indusSite(c.mission, k, m.state, add);
    } else if (c.mission === 1) {
      add("borne");
      if (m.state === 2) add("borne_lue");
    } else if (c.mission === 4) {
      add("yourte", -6, -2, 0.5);
      add("yourte", 0.5, -6.5);
      add("yourte", 6.5, -1.5, -0.6);
    } else if (c.mission === 6) add("halte", 0, -ASIDE);
    else if (c.mission === 7) {
      add("feu", 0, -ASIDE);
      if (m.state === 1) add("feu_flammes", 0, -ASIDE);
    } else if (c.mission !== 5) {
      // la route va vers l'est : un pilier au nord, un au sud
      add("passage", 0, -GATE);
      add("passage", 0, GATE);
    }
  }
  return out;
}

type Add = (model: string, dx?: number, dz?: number, angle?: number) => void;

/** Lieu `k` d'une mission des Industriels, dans l'état `state`, à côté des bâtiments que la simulation y a posés. */
function indusSite(mission: number, k: number, state: number, add: Add): void {
  if (mission === 9) {
    add("concession");
    if (state === 2) add("concession_allumee");
  } else if (mission === 10) {
    add("pompe", 0.5, -4);
    if (state === 1) add("pompe_active", 0.5, -4);
  } else if (mission === 11) add("grue", 0.5, -4.1);
  else if (mission === 12) {
    add("tunnelier", -7, 0.5, EAST);
    if (state === 1) add("tunnelier_actif", -7, 0.5, EAST);
  } else if (mission === 13) {
    // la voie arrive par l'ouest : ce côté reste libre
    for (const [dx, dz, a] of [[-4.5, -5.5, 0.2], [0.5, -6.5, 0], [7, 0, -EAST], [-4, 6.5, 3], [1, 7, Math.PI]]) add("maison", dx, dz, a);
  } else if (mission === 14) {
    if (k === 0) for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) add("piste", dx, dz);
    else for (const [dx, dz, a] of [[-5, -9, 0.3], [0.5, -10, 0], [6, -9, -0.3]]) add("tente", dx, dz, a);
  } else if (mission === 15) {
    add("radio");
    if (state === 2) add("radio_tenue");
  } else if (k === 1) {
    add("tour", 0, -GATE, -EAST);
    add("tour", 0, GATE, -EAST);
  }
}

/** Couleur des étoffes du clan et de la Compagnie. */
const COLORS = { transhumants: new THREE.Color(0xd9822b), industriels: new THREE.Color(0x2f7fd8) };

export class CampaignSites {
  group = new THREE.Group();
  private kinds = new Map<string, KindMesh>();
  private pieces: SitePiece[] = [];
  private key = "";
  private color = COLORS.transhumants;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(private map: MapData) {}

  /** Mission en cours ; null : partie ordinaire. */
  set(c: Marks | null): void {
    const pieces = c ? sitePieces(c) : [];
    const key = JSON.stringify(pieces);
    if (key === this.key) return;
    this.key = key;
    this.pieces = pieces;
    if (c) this.color = COLORS[campaignOf(c.mission).key];
    this.fill(0, true);
  }

  /** `time` : temps du rendu (s), pour les flammes. */
  update(time: number, show: boolean): void {
    this.group.visible = show;
    if (show && this.pieces.some((p) => p.model === "feu_flammes")) this.fill(time, false);
  }

  private fill(time: number, all: boolean): void {
    for (const [k, km] of this.kinds) if (all || k === "feu_flammes") km.begin();
    for (const p of this.pieces) {
      const flame = p.model === "feu_flammes";
      if (!all && !flame) continue;
      let km = this.kinds.get(p.model);
      if (!km) {
        // (à sa taille en cases : pas de mise à l'échelle)
        km = new KindMesh(this.group, () => buildModel(SITE_MODELS[p.model], 3), 1, TEX_PER_TILE_UNIT, !flame);
        this.kinds.set(p.model, km);
        km.begin();
      }
      km.ensure(this.pieces.length);
      const wide = flame ? 1 + 0.08 * Math.sin(time * 9 + p.x) : 1;
      this.s.set(wide, flame ? 1 + 0.14 * Math.sin(time * 13 + p.z) + 0.07 * Math.sin(time * 23) : 1, wide);
      this.q.setFromAxisAngle(this.up, flame ? time * 0.7 : p.angle);
      this.p.set(p.x, groundHeight(this.map, p.x, p.z), p.z);
      const body = km.body!;
      body.mesh.setMatrixAt(km.n, this.m.compose(this.p, this.q, this.s));
      setTeamColor(body, km.n, this.color);
      km.n++;
    }
    for (const [k, km] of this.kinds) if (all || k === "feu_flammes") km.end();
  }
}
