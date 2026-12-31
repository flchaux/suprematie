// Contrôleur de partie, ordres aux unités : clic droit contextuel et curseur qui l'annonce, modes d'ordre (attaque,
// patrouille, récolte, navette…), récolte, apprivoisement, livraison, déploiement, Arche et améliorations.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import * as Ord from "@supreme/shared/orders.ts";
import { cursorCss, type CursorKind } from "../ui/cursors.ts";
import { ARTEFACT_WORDS, CITE_ACT, SEVE, BUILDING_WORDS, WRECK_WORDS, BClass, Layer, hasTech, smeltRecipe, NATURE_TEAM, LINK_FAIL, LINK_MECH, carryOf } from "@supreme/shared";
import { ui, pushMessage } from "./state.svelte.ts";
import { sfx } from "../audio/sound.ts";
import type { GameClient } from "./client.ts";
import { TILE, O } from "./clientConsts.ts";
import { ownedUnitAt, spotAt } from "./clientSelection.ts";
import { planUnder } from "./clientPlans.ts";
import { planMoveCursor } from "./planMove.ts";
import { harvestYield, isCollector, isHarvester, isMiner } from "./harvest.ts";
import { canRequest } from "./requests.ts";
import { linkFailText, sourceMech, targetFits, type LinkEnd } from "./linkFail.ts";
import { startDeploy, resetLine } from "./clientPlacement.ts";
import { FERRY_MIN_GAP, ferryRefusal } from "./ferryRoutes.ts";
import { stanceBuilding } from "./stances.ts";
import { minesClick } from "./clientGuerilla.ts";
import { hasRamp, rampButton } from "./soute.ts";
import { recallList, recycles } from "./cite.ts";
import { droneCarriers } from "./citeDrones.ts";
import { hasModes } from "../render/unitMode.ts";
import { buildingDamaged, mecanosOf, unitDamaged } from "./mecanoRepair.ts";

// ---------- mécano des Transhumants : réparation des alliés ----------
/** Mécanos de la sélection (identifiants). */
function selMecanos(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return mecanosOf(units, (k) => c.data?.units[k]?.key);
}
/**
 * Allié abîmé qu'un mécano peut réparer sous le clic (sim/src/mecano.rs, `fix`) : l'unité visée, sinon le bâtiment achevé
 * (référence), ou -1 ; une unité intacte sous le clic ne renvoie pas au bâtiment en dessous.
 */
function mecanoFixTarget(c: GameClient, unit: { id: number; kind: number; owner: number } | null, tb: { ref: number; kind: number; owner: number; build: number; hp: number } | null): number {
  const d = c.data;
  const f = c.frame;
  if (!d || !f || ui.me < 0) return -1;
  const team = c.teamOf(ui.me);
  if (unit) return c.teamOf(unit.owner) === team && unitDamaged(f.buf, f.unitOff, f.nUnits, unit.id, d.units[unit.kind].hp) ? unit.id : -1;
  if (tb && c.teamOf(tb.owner) === team && buildingDamaged(tb.build, tb.hp, d.buildings[tb.kind].hp)) return tb.ref;
  return -1;
}

// ---------- navette de transport ----------
/** Clic des modes de la navette : l'embarquement, puis le débarquement. */
export function ferryClick(c: GameClient, x: number, z: number, queue: boolean): void {
  if (ui.mode === "ferryFrom") {
    c.ferryFrom = { x, z };
    ui.mode = "ferryTo";
    c.scene?.addMarker(x, z, 0xc07dff);
    sfx.click();
    c.updateCursor(true);
    return;
  }
  const a = c.ferryFrom;
  if (!a) return c.cancelMode();
  const ids = c.selectedUnits().filter((u) => c.data!.units[u.kind].carry > 0 && c.data!.units[u.kind].layer === Layer.Air).map((u) => u.id);
  // mêmes règles que l'aperçu rouge de la route (ferryRoutes.ts, `units::ferry_ok`)
  const why = ferryRefusal(c.map, a.x, a.z, x, z);
  if (why) {
    pushMessage(why === "near" ? `Navette : le débarquement doit être à plus de ${FERRY_MIN_GAP} cases de l'embarquement` : "Navette : pas de terre ferme près de ce point", "alert");
    sfx.error();
    return;
  }
  if (ids.length) c.cmd(Ord.ferry(ids, Math.round(a.x * TILE), Math.round(a.z * TILE), Math.round(x * TILE), Math.round(z * TILE), queue));
  c.scene?.addMarker(x, z, 0xc07dff);
  pushMessage("Navette : les unités de combat qui attendent à l'embarquement (8 cases) sont portées au débarquement ; réglez-y le ralliement de vos usines", "info");
  sfx.confirm();
  c.cancelMode();
}

export function setMode(c: GameClient, mode: string): void {
  if (ui.mode === "copy" || ui.mode === "paste") c.plans.clear();
  ui.mode = mode;
  if (mode !== "build") c.scene?.hideGhost();
  sfx.click();
  c.updateCursor(true);
}
export function cancelMode(c: GameClient): void {
  c.deployUnits = [];
  c.poleGen = null;
  c.ferryFrom = null;
  c.minesFrom = null;
  c.beaconUnits = [];
  c.relayUnits = [];
  ui.mode = "";
  ui.buildKind = -1;
  ui.lineCost = null;
  ui.placeWhy = null;
  ui.grass = null;
  resetLine(c);
  c.scene?.hideGhost();
  c.plans.clear();
  c.updateCursor(true);
}

/** Installer une amélioration sur les porteurs `refs` (payée tout de suite). */
export function installMod(c: GameClient, mod: number, refs: number[]): void {
  c.cmd(Ord.installMod(mod, refs));
  sfx.confirm();
}
export function cancelMod(c: GameClient, refs: number[]): void {
  c.cmd(Ord.cancelMod(refs));
  sfx.click();
}
/** Transhumants : enregistrer le gabarit `k` (0 à 2) d'un type d'unité. */
export function kitSet(c: GameClient, kind: number, k: number, set: number[]): void {
  c.cmd(Ord.kitSet(kind, k, set));
  sfx.click();
}
/** Gabarit de production d'un type d'unité (1 à 3 ; 0 : aucun). */
export function kitActive(c: GameClient, kind: number, k: number): void {
  c.cmd(Ord.kitActive(kind, k));
  sfx.confirm();
}
/** Équiper les unités `refs` (un emplacement à 0 reste comme il est). */
export function kitApply(c: GameClient, set: number[], refs: number[]): void {
  c.cmd(Ord.kitApply(set, refs));
  sfx.confirm();
}
/** Transhumants : épave `id` gardée par l'atelier `shop` : réparer (0), annuler la réparation (1), supprimer (2). */
export function hulk(c: GameClient, shop: number, id: number, action: 0 | 1 | 2): void {
  c.cmd(Ord.hulk(shop, id, action));
  sfx.confirm();
}
/** Arches sélectionnées. */
function arks(c: GameClient): number[] {
  return c.selectedUnits().filter((u) => c.data!.units[u.kind].key === "ark").map((u) => u.id);
}
/** Tourelles de l'Arche : 0 replier, 1 déployer, 2 suivre l'Arche, 3 tenir la place. */
export function arkTurrets(c: GameClient, action: 0 | 1 | 2 | 3): void {
  const a = arks(c);
  if (a.length) c.cmd(Ord.arkTurrets(a, action));
  sfx.click();
}
/** Type voulu de la tourelle `k` (-1 : toutes) de l'Arche sélectionnée. */
export function arkTurretType(c: GameClient, k: number, kind: number): void {
  const a = arks(c);
  if (a.length) c.cmd(Ord.arkTurretType(a[0], k, kind));
  sfx.click();
}
/** « Déployer » (`anchor` vrai) l'Arche sélectionnée : elle devient un bâtiment, son camp en file se redéploie ;
 *  « Replier » (`anchor` faux) : le camp entier repart (les modules reliés à elle se replient et la suivent en file). */
export function arkAnchor(c: GameClient, anchor: boolean): void {
  const a = arks(c);
  if (a.length) c.cmd(Ord.arkAnchor(a, anchor));
  sfx.confirm();
}
/** Anciens : ordre à la Cité du joueur (curseurs, mode, surcharge, croissance…). */
export function citeOrder(c: GameClient, action: number, args: number[] = []): void {
  c.cmd(Ord.cite(action, args));
  sfx.click();
}
/** Anciens : rappel des vaisseaux sélectionnés auprès de la Cité (recherche Rappel). */
export function recallSelected(c: GameClient): void {
  const { ids } = recallList(c.data!.units, c.selectedUnits(), Layer.Air);
  if (!ids.length) return;
  c.cmd(Ord.recall(ids));
  sfx.confirm();
}
/** Anciens : les vaisseaux sélectionnés retiennent leurs drones (`on`) ou les tirent (sim legataires/munitions.rs). */
export function rackHoldSelected(c: GameClient, on: boolean): void {
  const { ids } = droneCarriers(c.data!.units, c.selectedUnits());
  if (!ids.length) return;
  c.cmd(Ord.rackHold(on, ids));
  sfx.confirm();
}
/** Anciens : les unités sélectionnées qui ont deux modes volent (`fly`) ou rasent le sol (render/unitMode.ts). */
export function unitModeSelected(c: GameClient, fly: boolean): void {
  const ids = c.selectedUnits().filter((u) => hasModes(c.data!.units[u.kind])).map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.unitMode(fly, ids));
  sfx.confirm();
}
export function arkBoost(c: GameClient): void {
  const a = arks(c);
  if (a.length) c.cmd(Ord.arkBoost(a));
  sfx.confirm();
}
/** File de l'atelier embarqué de l'Arche sélectionnée. */
/** Recette de l'Arche déployée (fonderie ou assembleur ; RECIPE_NONE : rien), ordre de recette à son bâtiment. */
export function arkCraft(c: GameClient, dockRef: number, recipe: number): void {
  if (dockRef) c.cmd(Ord.setRecipe(dockRef, recipe));
  sfx.click();
}
export function arkQueue(c: GameClient, kind: number, delta: number): void {
  const a = arks(c);
  if (a.length) c.cmd(Ord.arkQueue(a[0], kind, delta));
  sfx.click();
}

// ---------- curseur contextuel ----------
/** Met à jour la forme du curseur selon ce qu'un clic ferait sous la souris (au plus 20 fois par seconde). */
export function updateCursor(c: GameClient, force = false): void {
  const el = c.canvasEl;
  if (!el) return;
  const now = performance.now();
  if (!force && now - c.cursorAt < 50) return;
  c.cursorAt = now;
  const kind = cursorIntent(c, c.mouse.x, c.mouse.y);
  if (kind !== c.cursorKind) {
    c.cursorKind = kind;
    el.style.cursor = cursorCss(kind);
  }
}

/**
 * Ce que ferait un clic à l'écran (x, y), pour le curseur : mêmes règles que le clic droit
 * (contextCommand) et que les modes d'ordre (modeClick).
 */
function cursorIntent(gc: GameClient, x: number, y: number): CursorKind {
  if (gc.middle.active) return "grab";
  // fantôme saisi (Maj + glisser) : quadruple flèche jusqu'au relâchement
  if (gc.planDrag) return "movePlan";
  if (gc.mouse.down && gc.mouse.button === 2 && gc.mouse.dragging) return gc.formStart ? "move" : "grab";
  if (!gc.data || !gc.frame) return "default";
  const mode = ui.mode;
  // (une démo qui transmet les ordres du joueur se joue : le curseur dit ce que fera le clic droit)
  const playing = ui.me >= 0 && ((!ui.spectator && !ui.replay) || gc.demoOrders);
  if (mode === "build" || mode === "paste") return gc.ghostCells.some((c) => !c.ok) ? "invalid" : "build";
  if (mode === "copy") return "select";
  const g = gc.groundAt(x, y);
  if (!g) return mode ? "invalid" : "default";
  const unit = ownedUnitAt(gc, x, y, true);
  const tb = gc.buildingAtTile(Math.floor(g.x), Math.floor(g.z));
  const mine = (owner: number) => owner === ui.me;
  const enemy = (owner: number) => gc.teamOf(owner) !== gc.teamOf(ui.me);
  if (mode) {
    switch (mode) {
      case "attackMove":
        return "attackMove";
      case "patrol":
        return "patrol";
      case "reclaim":
        return "reclaim";
      case "harvest": {
        const s = spotAt(gc, Math.floor(g.x), Math.floor(g.z));
        return s && harvestersFor(gc, gc.selectedUnits(), s.kind).length ? "harvest" : "invalid";
      }
      case "unload":
        return "unload";
      case "ferryTo":
        return gc.ferryFrom && ferryRefusal(gc.map, gc.ferryFrom.x, gc.ferryFrom.z, g.x, g.z) ? "invalid" : "unload";
      case "tame":
        return wildNestAt(gc, g.x, g.z) ? "load" : "invalid";
      case "ferryFrom":
        return "load";
      case "ping":
        return "ping";
      case "assist":
        return (unit && !enemy(unit.owner)) || (tb && !enemy(tb.owner)) ? "assist" : "invalid";
      case "mecanoRepair": {
        const mecs = selMecanos(gc, gc.selectedUnits());
        const t = mecanoFixTarget(gc, unit, tb);
        return mecs.length && t >= 0 && !mecs.includes(t) ? "repair" : "invalid";
      }
      default:
        return "target";
    }
  }
  // Maj au-dessus d'un de nos fantômes : le glisser le déplacera
  const shift = gc.keys.has("ShiftLeft") || gc.keys.has("ShiftRight");
  if (playing && shift && planMoveCursor({ dragging: false, shift, mode: "", ownUnit: !!unit && mine(unit.owner), overPlan: !!planUnder(gc, Math.floor(g.x), Math.floor(g.z)) })) return "movePlan";
  const units = playing ? gc.selectedUnits() : [];
  if (!units.length) {
    // rien de sélectionné (ou spectateur) : ce qui peut être sélectionné sous la souris
    if (playing && ui.selBuilding && mine(ui.selBuilding.owner) && (gc.data.buildings[ui.selBuilding.kind]?.cls === BClass.Factory || gc.data.buildings[ui.selBuilding.kind]?.key === "nest")) return "rally";
    if (unit && (mine(unit.owner) || !playing)) return "select";
    if (tb && (mine(tb.owner) || !playing)) return "select";
    return "default";
  }
  const ids = units.map((u) => u.id);
  if (unit && enemy(unit.owner)) return "attack";
  if (!unit && citeDockOf(gc, units) >= 0) return "rally";
  // Reine de la Souche sur un nid de mordeurs sauvage : elle l'apprivoise
  if (tb && wildNest(gc, tb) && units.some((u) => gc.data!.units[u.kind].key === "queen")) return "load";
  if (tb && enemy(tb.owner)) return "attack";
  // mécanos des Transhumants sur un allié abîmé : ils le réparent (une épave reste à récupérer, plus bas)
  {
    const mecs = selMecanos(gc, units);
    const t = mecs.length ? mecanoFixTarget(gc, unit, tb) : -1;
    if (t >= 0 && !mecs.includes(t)) return "repair";
  }
  const engs = units.some((u) => gc.data!.units[u.kind].buildPower > 0);
  // chenillards sur notre Arche : ils s'y attellent
  if (unit && mine(unit.owner) && !ids.includes(unit.id) && gc.data.units[unit.kind].key === "ark" && units.some((u) => (gc.data!.units[u.kind].deploys ?? -1) >= 0)) return "load";
  const carts = units.some((u) => gc.data!.units[u.kind].key === "t_cart");
  // chariots de convoi sur notre Arche : ils s'y rattachent
  if (unit && mine(unit.owner) && carts && gc.data.units[unit.kind].key === "ark") return "load";
  if (unit && mine(unit.owner) && !ids.includes(unit.id)) return carryOf(gc.data.units[unit.kind]) > 0 ? "load" : "assist";
  if (tb && hungryHeart(gc, tb) && units.some((u) => sacrificeValue(gc, u.kind) > 0)) return "load";
  if (tb && mine(tb.owner)) {
    const def = gc.data.buildings[tb.kind];
    if (def.cls === BClass.Gate) return "move";
    if (engs && (tb.build < 65536 || tb.hp < def.hp)) return "repair";
    // semeurs sur un organe qui produit : ils l'aident
    if (aidable(gc, tb) && units.some((u) => gc.data!.units[u.kind].key === "sower")) return "assist";
    if (def.cls === BClass.Belt && tb.owner === ui.me && harvestersOf(gc, units).length) return "load";
    if (canPickup(gc, def.cls, tb.build) && holdersOf(gc, units).length) return "load";
    if (carts && (canHaul(def.cls, tb.build) || (def.key === "t_hold" && tb.build >= 65536))) return "load";
  }
  if (!tb && minersOf(gc, units).length) {
    const s = spotAt(gc, Math.floor(g.x), Math.floor(g.z));
    if (s && harvestersFor(gc, units, s.kind).length) return "harvest";
  }
  // chenillard foreuse sur un gisement libre, chenillard générateur sur un geyser : il s'y rend et s'y déploie
  if (!tb && units.some((u) => ["ch_drill", "ch_generator"].includes(gc.data!.units[u.kind].key))) {
    const s = spotAt(gc, Math.floor(g.x), Math.floor(g.z));
    if (s && units.some((u) => gc.data!.units[u.kind].key === crawlerFor(s.kind))) return "harvest";
  }
  if (engs || units.some((u) => recycles(gc.data!.units[u.kind]))) {
    const f = gc.frame;
    for (let i = 0, o = f.wreckOff; i < f.nWrecks; i++, o += WRECK_WORDS) {
      if (Math.hypot(f.buf[o] / TILE - g.x, f.buf[o + 1] / TILE - g.z) < 1.5) return "reclaim";
    }
  }
  return "move";
}

/**
 * Aire de pose de la Cité quand la sélection n'est qu'une Cité posée à nous (référence, -1 sinon) : ses ordres de
 * production (file, ralliement) vont à ce bâtiment caché, qui fabrique ses unités.
 */
export function citeDockOf(c: GameClient, units: readonly { id: number; kind: number }[]): number {
  if (units.length !== 1 || c.data?.units[units[0].kind]?.key !== "cite") return -1;
  const cd = ui.citeDock;
  return cd && ui.unitInfo?.cite?.dock === cd.ref ? cd.ref : -1;
}

// ---------- ordres ----------
export function contextCommand(c: GameClient, x: number, y: number, queue: boolean): void {
  const g = c.groundAt(x, y);
  if (!g || !c.data || ui.me < 0) return;
  const units = c.selectedUnits();
  const gx = Math.round(g.x * TILE);
  const gy = Math.round(g.z * TILE);
  // usines sélectionnées : point de ralliement
  if (!units.length) {
    if (ui.selBuilding && ui.selBuilding.owner === ui.me) {
      const def = c.data.buildings[ui.selBuilding.kind];
      if (def.cls === BClass.Factory || def.key === "nest") {
        c.cmd(Ord.rally(ui.selBuilding.ref, gx, gy));
        {
          const h = c.buildingAtTile(Math.floor(g.x), Math.floor(g.z));
          if (h && hungryHeart(c, h)) pushMessage("Ralliement sur la graine-mère : les organismes nés ici iront s'y sacrifier", "info");
        }
        c.scene?.addMarker(g.x, g.z, 0x7dff9a);
        sfx.confirm();
      }
    }
    return;
  }
  const ids = units.map((u) => u.id);
  const target = ownedUnitAt(c, x, y, true);
  // Cité posée seule : un clic droit sur le terrain règle le ralliement de ses unités (elle ne se déplace qu'en vol)
  const dock = citeDockOf(c, units);
  if (dock >= 0 && !target) {
    c.cmd(Ord.rally(dock, gx, gy));
    c.scene?.addMarker(g.x, g.z, 0x7dff9a);
    sfx.confirm();
    return;
  }
  if (target && c.teamOf(target.owner) !== c.teamOf(ui.me)) {
    c.cmd(Ord.target(O.ATTACK, ids, target.id, queue));
    c.scene?.addMarker(g.x, g.z, 0xff5050);
    sfx.confirm();
    return;
  }
  const tb = c.buildingAtTile(Math.floor(g.x), Math.floor(g.z));
  const engs = units.filter((u) => c.data!.units[u.kind].buildPower > 0).map((u) => u.id);
  const others = units.filter((u) => c.data!.units[u.kind].buildPower === 0);
  // Reine sur un nid de mordeurs sauvage : elle l'apprivoise (les autres unités restent à l'écart)
  if (tb && wildNest(c, tb) && tameNest(c, units, tb.ref, queue)) return;
  // navettes de recherche des Anciens sur un artefact : elles l'étudient (les autres unités restent à l'écart)
  if (tb && isArtefact(c, tb.kind) && studyArtefact(c, units, tb.ref, queue)) {
    c.scene?.addMarker(g.x, g.z, 0x9ff3ff);
    return;
  }
  // organismes sur une graine-mère en croissance : ils s'y sacrifient
  if (tb && hungryHeart(c, tb)) {
    const fodder = units.filter((u) => sacrificeValue(c, u.kind) > 0);
    if (fodder.length) {
      c.cmd(Ord.target(O.SACRIFICE, fodder.map((u) => u.id), tb.ref, queue));
      const seve = fodder.reduce((n, u) => n + sacrificeValue(c, u.kind), 0);
      c.scene?.addMarker(g.x, g.z, 0x8cff30);
      pushMessage(`${fodder.length} organisme${fodder.length > 1 ? "s vont" : " va"} se sacrifier dans la graine-mère : +${seve} sève`, "info");
      sfx.confirm();
      return;
    }
  }
  if (tb && c.teamOf(tb.owner) !== c.teamOf(ui.me)) {
    c.cmd(Ord.target(O.ATTACK, ids, tb.ref, queue));
    c.scene?.addMarker(g.x, g.z, 0xff5050);
    sfx.confirm();
    return;
  }
  // mécanos des Transhumants sur un allié abîmé : ils le réparent, sans coût ; les autres l'escortent (une unité à
  // nous) ou s'y rendent
  {
    const mecs = selMecanos(c, units);
    const fixT = mecs.length ? mecanoFixTarget(c, target, tb) : -1;
    if (fixT >= 0 && !mecs.includes(fixT)) {
      c.cmd(Ord.target(O.ASSIST, mecs, fixT, queue));
      const rest = units.filter((u) => !mecs.includes(u.id));
      if (rest.length) {
        if (target && target.owner === ui.me && !ids.includes(target.id)) c.cmd(Ord.target(O.ASSIST, rest.map((u) => u.id), target.id, queue));
        else c.cmd(Ord.move(rest, gx, gy, queue));
      }
      c.scene?.addMarker(g.x, g.z, 0x5dff8f);
      sfx.confirm();
      return;
    }
  }
  if (target && target.owner === ui.me && !ids.includes(target.id)) {
    const td = c.data.units[target.kind];
    // chenillards sur notre Arche : ils s'attellent à son convoi (les autres unités l'escortent)
    if (td.key === "ark" && towSelected(c, target.id, queue)) {
      const rest = units.filter((u) => (c.data!.units[u.kind].deploys ?? -1) < 0).map((u) => u.id);
      if (rest.length) c.cmd(Ord.target(O.ASSIST, rest, target.id, queue));
      return;
    }
    // chariots de convoi sur notre Arche : ils s'y rattachent (six au plus), y rentrent et déchargent
    const arkCarts = td.key === "ark" ? units.filter((u) => c.data!.units[u.kind].key === "t_cart").map((u) => u.id) : [];
    if (arkCarts.length) {
      c.cmd(Ord.haul(arkCarts, target.id, false));
      const rest = units.filter((u) => !arkCarts.includes(u.id)).map((u) => u.id);
      if (rest.length) c.cmd(Ord.target(O.ASSIST, rest, target.id, queue));
      pushMessage("Convoi : les chariots s'attellent à l'Arche ; à l'arrêt, elle leur sert de soute", "info");
      sfx.confirm();
      return;
    }
    if (carryOf(td) > 0) {
      c.cmd(Ord.load(target.id, ids));
      sfx.confirm();
      return;
    }
    // escorte / réparation
    c.cmd(Ord.target(O.ASSIST, ids, target.id, queue));
    sfx.confirm();
    return;
  }
  if (tb && tb.owner === ui.me) {
    const def = c.data.buildings[tb.kind];
    if (def.cls === BClass.Gate) {
      c.cmd(Ord.move(units, (tb.x + def.w / 2) * TILE, (tb.y + def.h / 2) * TILE, queue, false, false));
      sfx.confirm();
      return;
    }
    if (engs.length && (tb.build < 65536 || tb.hp < def.hp)) {
      c.cmd(Ord.target(O.ASSIST, engs, tb.ref, queue));
      if (others.length) c.cmd(Ord.move(others, gx, gy, queue));
      sfx.confirm();
      return;
    }
    // semeurs sur un organe qui produit : ils s'y postent et l'aident (voir sim/src/aide.rs)
    const sowers = units.filter((u) => c.data!.units[u.kind].key === "sower").map((u) => u.id);
    if (sowers.length && aidable(c, tb)) {
      c.cmd(Ord.target(O.ASSIST, sowers, tb.ref, queue));
      const rest = units.filter((u) => !sowers.includes(u.id));
      if (rest.length) c.cmd(Ord.move(rest, gx, gy, queue));
      c.scene?.addMarker(g.x, g.z, 0x7dff9a);
      pushMessage(`${sowers.length} semeur${sowers.length > 1 ? "s aident" : " aide"} : ${def.name.toLowerCase()}`, "info");
      sfx.confirm();
      return;
    }
    // commandant ou ingénieurs sur un de nos tapis : ils s'y postent et récupèrent les objets qui passent (dans leur soute)
    const collectors = harvestersOf(c, units);
    if (def.cls === BClass.Belt && collectors.length) {
      c.cmd(Ord.target(O.COLLECT, collectors, tb.ref, queue));
      const rest = units.filter((u) => !collectors.includes(u.id));
      if (rest.length) c.cmd(Ord.move(rest, gx, gy, queue, false));
      c.scene?.addMarker(g.x, g.z, 0xffd060);
      pushMessage("Collecte : les objets du tapis vont dans la soute (celle d'un ingénieur, ses drones la vident dans un dépôt)", "info");
      sfx.confirm();
      return;
    }
    // chariots de convoi sur un de nos modules éloignés : navette avec leur soute (Maj : livrer à ce fabricant)
    // sur une soute : lui porter ce que la leur a de plus (la leur : rentrer et décharger)
    const carts = units.filter((u) => c.data!.units[u.kind].key === "t_cart").map((u) => u.id);
    const hold = def.key === "t_hold" && tb.build >= 65536;
    if (carts.length && (hold || canHaul(def.cls, tb.build))) {
      const feed = hold || (queue && def.cls === BClass.Crafter);
      c.cmd(Ord.haul(carts, tb.ref, feed));
      const rest = units.filter((u) => !carts.includes(u.id));
      if (rest.length) c.cmd(Ord.move(rest, gx, gy, queue, false));
      c.scene?.addMarker(g.x, g.z, 0xffc83c);
      const name = def.name.toLowerCase();
      pushMessage(
        hold ? "Convoi : la soute du chariot porte à celle-ci ce qu'elle a de plus, jusqu'à égalité"
        : feed ? `Convoi : la soute livre à ${name} les ingrédients de sa recette`
        : def.cls === BClass.Power || def.cls === BClass.Factory ? `Convoi : la soute porte à ${name} ce qu'il demande (${def.cls === BClass.Power ? "combustible" : "composants de sa file"})`
        : `Convoi : la soute porte à ${name} ce qu'il demande et en rapporte la production (Maj+clic droit sur un fabricant : seulement le livrer)`,
        "info",
      );
      sfx.confirm();
      return;
    }
    // commandant ou ingénieur sur un extracteur ou un fabricant terminé : il ramasse ce qui sort, dans sa soute
    const holders = holdersOf(c, units);
    if (canPickup(c, def.cls, tb.build) && holders.length) {
      c.cmd(Ord.pickup(holders, tb.ref, queue));
      const rest = units.filter((u) => !holders.includes(u.id));
      if (rest.length) c.cmd(Ord.move(rest, gx, gy, queue, false));
      c.scene?.addMarker(g.x, g.z, 0xffd060);
      pushMessage(`Ramassage : ce qui sort de ${def.name.toLowerCase()} va dans la soute`, "info");
      sfx.confirm();
      return;
    }
  }
  // chenillard foreuse sur un gisement libre, chenillard générateur sur un geyser : il s'y rend et s'y déploie
  if (!tb && crawlerDeployAt(c, units, g.x, g.z, queue)) return;
  // commandant ou ingénieur sur un gisement libre (sans extracteur) : récolte (fonderie intégrée du commandant)
  if (!tb && harvestAt(c, units, g.x, g.z, queue, false)) return;
  // épave (ingénieurs, et collecteurs des Anciens qui la recyclent en masse)
  const recyclers = units.filter((u) => recycles(c.data!.units[u.kind])).map((u) => u.id);
  if (recyclers.length && c.frame) {
    const f = c.frame;
    for (let i = 0, o = f.wreckOff; i < f.nWrecks; i++, o += WRECK_WORDS) {
      if (Math.hypot(f.buf[o] / TILE - g.x, f.buf[o + 1] / TILE - g.z) < 1.5) {
        // référence d'épave : on la retrouve côté simulation par position → ordre de recyclage par zone
        void reclaimNear(c, recyclers, g.x, g.z, queue);
        const rest = units.filter((u) => !recyclers.includes(u.id));
        if (rest.length) c.cmd(Ord.move(rest, gx, gy, queue));
        return;
      }
    }
  }
  // Maj + clic droit : formation en file (rangées au premier point, disposition gardée ensuite)
  if (queue && units.length > 1) c.cmd(Ord.moveQueuedFormation(units.map((u) => u.id), gx, gy));
  else c.cmd(Ord.move(units, gx, gy, queue, false));
  c.scene?.addMarker(g.x, g.z, 0x7dff9a);
  sfx.confirm();
}

/**
 * Recette de fonderie utilisée par la récolte du commandant sur un gisement de la ressource `raw`,
 * ou -1 (hydrocarbure, cristal, ou recette pas encore débloquée : la plaquette de silicium demande
 * l'électronique). Même règle que la simulation (units::harvest_recipe).
 */
export function harvestRecipe(c: GameClient, raw: number): number {
  if (!c.data) return -1;
  const r = smeltRecipe(c.data, raw);
  if (r < 0) return -1;
  const me = c.frame?.players[ui.me];
  return !me || hasTech(me, c.data.recipes[r].tech) ? r : -1;
}

/** Sorte de gisement des geysers (`GEYSER` dans sim/src/data.rs). */
const GEYSER = 250;

/** Chenillard qui se déploie sur un gisement de cette sorte : le générateur sur un geyser, la foreuse ailleurs. */
function crawlerFor(spotKind: number): string {
  return spotKind === GEYSER ? "ch_generator" : "ch_drill";
}

/**
 * Transhumants : le chenillard foreuse sélectionné le plus proche du gisement libre sous (x, z) y roule et s'y
 * déploie ; sur un geyser, le chenillard générateur (sa turbine à vapeur s'en sert). Les autres unités s'y rendent.
 * Faux s'il n'y a pas de gisement là, ou pas de chenillard qui s'y déploie.
 */
function crawlerDeployAt(c: GameClient, units: { id: number; kind: number; x: number; y: number }[], x: number, z: number, queue: boolean): boolean {
  const spot = spotAt(c, Math.floor(x), Math.floor(z));
  if (!spot) return false;
  const key = crawlerFor(spot.kind);
  const crawlers = units.filter((u) => c.data!.units[u.kind].key === key);
  if (!crawlers.length) return false;
  // centre du gisement (2 × 2 cases) : le chenillard s'y arrête, son module le couvre
  const cx = (spot.x + 1) * TILE;
  const cz = (spot.y + 1) * TILE;
  const best = crawlers.reduce((a, b) => (Math.hypot(b.x - cx, b.y - cz) < Math.hypot(a.x - cx, a.y - cz) ? b : a));
  c.cmd(Ord.deployAt([best.id], cx, cz, queue));
  const rest = units.filter((u) => u.id !== best.id);
  if (rest.length) c.cmd(Ord.move(rest, Math.round(x * TILE), Math.round(z * TILE), queue, false));
  c.scene?.addMarker(spot.x + 1, spot.y + 1, 0xff9a3c);
  if (spot.kind === GEYSER) pushMessage("Chenillard générateur : il se rend sur le geyser et s'y déploie (avec la turbine à vapeur, il y produit sans combustible)", "info");
  else pushMessage(`Chariot foreuse : il se rend sur le gisement de ${c.data!.items[spot.kind]?.name.toLowerCase() ?? "minerai"} et s'y déploie`, "info");
  sfx.confirm();
  return true;
}

/** Nid de mordeurs de la faune (pas une ruche) : apprivoisable par la Reine de la Souche. */
function wildNest(c: GameClient, tb: { kind: number; owner: number }): boolean {
  return c.data?.buildings[tb.kind]?.key === "nest" && c.frame?.players[tb.owner]?.team === NATURE_TEAM;
}

/** Notre graine-mère (Souche) encore en croissance : elle se nourrit de sacrifices. */
/** Bâtiments de la Souche que des semeurs peuvent aider (même liste que `helps` dans sim/src/aide.rs). */
const AIDABLE = new Set(["leaves", "root", "taproot", "seed_heart", "brood", "matrix", "spawnery"]);

/** Notre bâtiment terminé que des semeurs peuvent aider. */
function aidable(c: GameClient, tb: { kind: number; owner: number; build: number }): boolean {
  return tb.owner === ui.me && tb.build >= 65536 && AIDABLE.has(c.data?.buildings[tb.kind]?.key ?? "");
}

function hungryHeart(c: GameClient, tb: { kind: number; owner: number; build: number }): boolean {
  return tb.owner === ui.me && tb.build < 65536 && c.data?.buildings[tb.kind]?.key === "seed_heart";
}
/** Sève que rapporte un organisme sacrifié (souche::sacrifice_value). */
function sacrificeValue(c: GameClient, kind: number): number {
  const u = c.data?.units[kind];
  if (!u || u.race !== 1 || u.commander || u.egg || u.chrysalis) return 0;
  return u.cost.find(([it]) => it === SEVE)?.[1] ?? 0;
}
/** Nid de mordeurs sauvage visé au sol : celui de la case, sinon le plus proche à moins de 4 cases du point. */
function wildNestAt(c: GameClient, x: number, z: number): number {
  const tb = c.buildingAtTile(Math.floor(x), Math.floor(z));
  if (tb && wildNest(c, tb)) return tb.ref;
  const f = c.frame;
  let best = 0;
  let bd = 4;
  if (f && c.data) {
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
      const kind = f.buf[o + 1] & 0xff;
      if (!wildNest(c, { kind, owner: (f.buf[o + 1] >> 8) & 0xff })) continue;
      const def = c.data.buildings[kind];
      const d = Math.hypot((f.buf[o + 2] & 0xffff) + def.w / 2 - x, (f.buf[o + 2] >>> 16) + def.h / 2 - z);
      if (d < bd) {
        bd = d;
        best = f.buf[o] >>> 0;
      }
    }
  }
  return best;
}

/** Bouton ou touche « Apprivoiser » de la Reine : choisir un nid (refus si la limite est atteinte). */
export function tameMode(c: GameClient): void {
  if (!c.selectedUnits().some((u) => c.data!.units[u.kind].key === "queen")) return;
  const { have, max } = c.denLimit();
  if (have >= max) {
    pushMessage(`Nids greffés : ${have} / ${max}. Chaque mutation acquise permet d'en greffer un de plus`, "alert");
    sfx.error();
    return;
  }
  c.setMode("tame");
}

/** Nids greffés au plus : un, plus un par mutation acquise (souche::den_limit). */
export function denLimit(c: GameClient): { have: number; max: number } {
  const me = c.frame?.players[ui.me];
  let max = 1;
  if (me && c.data) for (let t = 0; t < c.data.techs.length; t++) if (c.data.techs[t].race === 1 && c.data.techs[t].excl && hasTech(me, t)) max++;
  let have = 0;
  const f = c.frame;
  if (f) for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) if (((f.buf[o + 1] >> 8) & 0xff) === ui.me && c.data?.buildings[f.buf[o + 1] & 0xff]?.key === "nest") have++;
  return { have, max };
}

/** Artefact des Anciens (sim legataires/artefacts.rs) : un vestige de la carte, clé `art_…`. */
export function isArtefact(c: GameClient, kind: number): boolean {
  return c.data?.buildings[kind]?.key.startsWith("art_") ?? false;
}

/** État de l'artefact `ref` pour ce joueur (0 non repéré, 1 repéré, 2 étudié ; -1 inconnu). */
export function artefactState(ref: number): number {
  for (let i = 0; i + ARTEFACT_WORDS - 1 < ui.artefacts.length; i += ARTEFACT_WORDS) {
    if (ui.artefacts[i + 4] === ref) return ui.artefacts[i + 2];
  }
  return -1;
}

/** Ordre « Étudier » pour les navettes de recherche de la sélection ; faux s'il n'y en a pas. */
function studyArtefact(c: GameClient, units: { id: number; kind: number }[], art: number, queue: boolean): boolean {
  const ships = units.filter((u) => c.data!.units[u.kind].key === "l_navette").map((u) => u.id);
  if (!ships.length) return false;
  if (artefactState(art) === 2) {
    pushMessage("Artefact déjà étudié", "alert");
    sfx.error();
    return true;
  }
  c.cmd(Ord.study(ships, art, queue));
  pushMessage("Étude de l'artefact : 80 s près de lui. La navette doit rester sur place, sinon l'étude est perdue", "info");
  sfx.confirm();
  return true;
}

/** Anciens : exploration automatique des navettes sélectionnées, en marche (`on`) ou arrêtée. */
export function autoExploreSelected(c: GameClient, on: boolean): void {
  const ids = c.selectedUnits().filter((u) => c.data!.units[u.kind].key === "l_navette").map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.autoExplore(on, ids));
  sfx.confirm();
}

/** Ordre « Apprivoiser » pour les Reines de la sélection ; faux s'il n'y en a pas. */
function tameNest(c: GameClient, units: { id: number; kind: number }[], nest: number, queue: boolean): boolean {
  const queens = units.filter((u) => c.data!.units[u.kind].key === "queen").map((u) => u.id);
  if (!queens.length) return false;
  const { have, max } = c.denLimit();
  if (have >= max) {
    pushMessage(`Nids greffés : ${have} / ${max}. Chaque mutation acquise permet d'en greffer un de plus`, "alert");
    sfx.error();
    return true;
  }
  c.cmd(Ord.tame(queens, nest, queue));
  pushMessage("La Reine apprivoise le nid : 30 s à moins de 6 cases. Sa horde est calmée envers vous ; frapper le nid ou ses bêtes fait tout reprendre à zéro", "info");
  sfx.confirm();
  return true;
}

/** Constructeurs à soute (commandant, ingénieurs, Arche) parmi les unités. */
function holdersOf(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return units.filter((u) => (c.data!.units[u.kind].hold ?? 0) > 0).map((u) => u.id);
}

/** Un bâtiment de cette classe, à cet avancement, a-t-il une sortie à ramasser (extracteur, fabricant terminés) ? */
function canPickup(c: GameClient, cls: number, build: number): boolean {
  return (cls === BClass.Extractor || cls === BClass.Crafter) && build >= 65536;
}

/** Chariots de convoi : modules qu'ils desservent en navette (production rapportée, demande apportée ; voir chariots::haul_ok). */
function canHaul(cls: number, build: number): boolean {
  return (cls === BClass.Extractor || cls === BClass.Crafter || cls === BClass.Power || cls === BClass.Factory) && build >= 65536;
}

/**
 * Livraison : les constructeurs sélectionnés portent l'objet `item` de leur soute (0 : tout) au dépôt le
 * plus proche qui a de la place (Maj : en file).
 */
export function deliverSelected(c: GameClient, item: number, queue = false): void {
  const ids = holdersOf(c, c.selectedUnits());
  if (!ids.length || !c.data) return;
  c.cmd(Ord.deliver(ids, item, queue));
  const what = item ? c.data.items[item]?.name.toLowerCase() : "la soute";
  pushMessage(`Livraison : ${what} part au dépôt le plus proche qui a de la place`, "info");
  sfx.confirm();
}

/**
 * Demande de ravitaillement : les constructeurs à soute sélectionnés gardent `n` objets `item` dans leur soute (0 :
 * retirer la demande) ; leurs drones et les relais les apportent (sim/src/ravitaillement.rs).
 */
export function requestSelected(c: GameClient, item: number, n: number): void {
  if (!c.data) return;
  const d = c.data;
  const ids = c.selectedUnits().filter((u) => canRequest(d.units[u.kind])).map((u) => u.id);
  if (!ids.length || item <= 0) return;
  c.cmd(Ord.request(ids, item, n));
  const what = d.items[item]?.name.toLowerCase() ?? "objet";
  pushMessage(n > 0 ? `Demande : ${n} ${what} dans la soute` : `Demande retirée : ${what}`, "info");
  sfx.confirm();
}

/** Commandants parmi les unités. */
export function commandersOf(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return units.filter((u) => c.data!.units[u.kind].key === "commander").map((u) => u.id);
}

/** Unités qui récoltent les gisements et collectent sur nos tapis : commandant, ingénieurs (game/harvest.ts). */
export function harvestersOf(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return units.filter((u) => isHarvester(c.data!.units[u.kind])).map((u) => u.id);
}

/** Unités qui récoltent les gisements : commandant, ingénieurs, chariots de convoi (game/harvest.ts). */
export function minersOf(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return units.filter((u) => isMiner(c.data!.units[u.kind])).map((u) => u.id);
}

/** Unités de `units` qui récoltent un gisement de `raw` (commandant : recette de fonderie recherchée ; ingénieurs : tout gisement). */
function harvestersFor(c: GameClient, units: { id: number; kind: number }[], raw: number): number[] {
  const me = c.frame?.players[ui.me];
  return units.filter((u) => harvestYield(c.data!, c.data!.units[u.kind], raw, (t) => !me || hasTech(me, t))).map((u) => u.id);
}

/**
 * Ordre de récolte au point (x, z) de la carte pour le commandant et les ingénieurs de `units` (les autres
 * unités s'y rendent). Faux si rien n'est récoltable là ; `explain` dit alors pourquoi.
 */
function harvestAt(c: GameClient, units: { id: number; kind: number; x: number; y: number }[], x: number, z: number, queue: boolean, explain: boolean): boolean {
  const tx = Math.floor(x);
  const tz = Math.floor(z);
  const spot = spotAt(c, tx, tz);
  const fail = (msg: string): boolean => {
    if (explain) {
      pushMessage(msg, "alert");
      sfx.error();
    }
    return false;
  };
  if (!minersOf(c, units).length) return fail("Récolte : sélectionnez votre commandant, des ingénieurs, des collecteurs ou des chariots de convoi");
  if (!spot) return fail("Récolte : cliquez sur un gisement");
  const items = c.data!.items;
  const who = harvestersFor(c, units, spot.kind);
  if (!who.length) {
    // seul le commandant est choisi, et sa fonderie ne fond pas ce gisement (ou pas encore)
    const sr = smeltRecipe(c.data!, spot.kind);
    return fail(sr < 0 ? `Récolte : la fonderie du commandant ne sait pas fondre ${items[spot.kind]?.name.toLowerCase() ?? "ce gisement"} (un ingénieur, lui, le récolte brut)` : `Récolte : la recette « ${items[c.data!.recipes[sr].output[0]]?.name} » n'est pas encore recherchée (un ingénieur, lui, le récolte brut)`);
  }
  c.cmd(Ord.harvest(who, tx, tz, queue));
  const rest = units.filter((u) => !who.includes(u.id));
  if (rest.length) c.cmd(Ord.move(rest, Math.round(x * TILE), Math.round(z * TILE), queue, false));
  c.scene?.addMarker(x, z, 0xff9a3c);
  const name = items[spot.kind]?.name.toLowerCase();
  const cmdr = commandersOf(c, units).find((id) => who.includes(id)) !== undefined;
  const carts = units.filter((u) => who.includes(u.id) && c.data!.units[u.kind].key === "t_cart").length;
  const engs = who.length - (cmdr ? 1 : 0) - carts;
  const r = c.harvestRecipe(spot.kind);
  const collectors = who.filter((id) => units.some((u) => u.id === id && isCollector(c.data!.units[u.kind])));
  if (collectors.length === who.length) {
    const out = harvestYield(c.data!, c.data!.units[units.find((u) => u.id === who[0])!.kind], spot.kind, () => true)?.out ?? 0;
    pushMessage(`Collecte : ${spot.kind === 250 ? "geyser" : name}, changé en ${items[out]?.name.toLowerCase()} et envoyé à la Cité`, "info");
    sfx.confirm();
    return true;
  }
  pushMessage(
    cmdr && r >= 0
      ? `Récolte : ${name}, fondu en ${items[c.data!.recipes[r].output[0]]?.name.toLowerCase()} par le commandant${engs ? `, brut par ${engs > 1 ? `les ${engs} ingénieurs` : "l'ingénieur"}` : ""}`
      : carts && !engs && !cmdr
        ? `Récolte : ${name} brut, lentement (un dépannage) ; cale pleine, ${carts > 1 ? "les chariots le rapportent" : "le chariot le rapporte"} à la soute`
        : `Récolte : ${name} brut, dans la soute (ses drones la vident dans un dépôt)`,
    "info",
  );
  sfx.confirm();
  return true;
}

/** Recyclage : la simulation identifie l'épave la plus proche du point. */
async function reclaimNear(c: GameClient, engs: number[], x: number, z: number, queue: boolean): Promise<void> {
  const ref = await c.query<number>("wreckAt", [Math.round(x * TILE), Math.round(z * TILE)]);
  if (ref) {
    c.cmd(Ord.target(O.RECLAIM, engs, ref, queue));
    c.scene?.addMarker(x, z, 0xffd060);
    sfx.confirm();
  }
}

export async function modeClick(c: GameClient, x: number, y: number, queue: boolean): Promise<void> {
  const g = c.groundAt(x, y);
  if (!g || !c.data) return;
  const gx = Math.round(g.x * TILE);
  const gy = Math.round(g.z * TILE);
  const units = c.selectedUnits();
  const ids = units.map((u) => u.id);
  const mode = ui.mode;
  const tb = c.buildingAtTile(Math.floor(g.x), Math.floor(g.z));
  const tu = ownedUnitAt(c, x, y, true);
  switch (mode) {
    case "attackMove":
      c.cmd(Ord.move(units, gx, gy, queue, true));
      c.scene?.addMarker(g.x, g.z, 0xff9050);
      break;
    case "patrol":
      c.cmd(Ord.point(O.PATROL, ids, gx, gy, queue));
      c.scene?.addMarker(g.x, g.z, 0x50b0ff);
      break;
    case "attackGround":
      c.cmd(Ord.point(O.ATTACK_GROUND, ids, gx, gy, queue));
      c.scene?.addMarker(g.x, g.z, 0xff5050);
      break;
    case "tame": {
      const nest = wildNestAt(c, g.x, g.z);
      if (!nest) {
        pushMessage("Apprivoiser : cliquez un nid de mordeurs sauvage (les ruches de réplicateurs ne s'apprivoisent pas)", "alert");
        sfx.error();
        return;
      }
      if (tameNest(c, units, nest, queue)) c.scene?.addMarker(g.x, g.z, 0x9be05a);
      c.cancelMode();
      return;
    }
    case "ferryFrom":
    case "ferryTo":
      c.ferryClick(g.x, g.z, queue);
      return;
    case "minesFrom":
    case "minesTo":
      minesClick(c, g.x, g.z, queue);
      return;
    case "ping":
      c.sendPing(g.x, g.z);
      if (!queue) c.cancelMode();
      return;
    case "citeDischarge":
      // décharge de la Cité des Anciens : le point visé (la simulation refuse au-delà de sa portée)
      c.citeOrder(CITE_ACT.DISCHARGE, [gx, gy]);
      c.scene?.addMarker(g.x, g.z, 0x80e0ff);
      c.cancelMode();
      return;
    case "citeSat":
    case "citeStrike":
      // satellite de veille, frappe orbitale (la simulation refuse une frappe sur un point que l'équipe ne voit pas)
      c.citeOrder(ui.mode === "citeSat" ? CITE_ACT.SAT : CITE_ACT.STRIKE, [gx, gy]);
      c.scene?.addMarker(g.x, g.z, ui.mode === "citeSat" ? 0x80e0ff : 0xff6040);
      c.cancelMode();
      return;
    case "citeRings":
      // Anciens, fiche de la Cité (chambre d'anneaux) : une plateforme d'anneaux cliquée échange ses unités avec
      // l'aire de pose de la Cité (même ordre qu'une liaison partie de la plateforme ; refus : EV.LINK_FAILED)
      if (tb && tb.owner === ui.me && c.data.buildings[tb.kind]?.key === "l_anneaux" && ui.citeDock) {
        c.cmd(Ord.special(tb.ref, gx, gy, ui.citeDock.ref));
        c.cancelMode();
      } else {
        pushMessage("Cliquez une de vos plateformes d'anneaux", "alert");
        sfx.error();
      }
      return;
    case "unload":
      c.cmd(Ord.point(O.UNLOAD, ids, gx, gy, queue));
      c.scene?.addMarker(g.x, g.z, 0x50b0ff);
      break;
    case "reclaim": {
      const engs = c.engineers();
      if (tb && tb.owner === ui.me) c.cmd(Ord.target(O.RECLAIM, engs, tb.ref, queue));
      else await reclaimNear(c, engs, g.x, g.z, queue);
      break;
    }
    case "assist":
      if (tu) c.cmd(Ord.target(O.ASSIST, ids, tu.id, queue));
      else if (tb) c.cmd(Ord.target(O.ASSIST, c.engineers(), tb.ref, queue));
      break;
    case "mecanoRepair": {
      // bouton « Réparer » des mécanos : un allié abîmé, unité ou bâtiment (sim/src/mecano.rs)
      const mecs = selMecanos(c, units);
      const t = mecanoFixTarget(c, tu, tb);
      if (!mecs.length || t < 0 || mecs.includes(t)) {
        pushMessage("Réparer : cliquez une unité ou un bâtiment allié abîmé (les épaves se récupèrent d'un clic droit)", "alert");
        sfx.error();
        return;
      }
      c.cmd(Ord.target(O.ASSIST, mecs, t, queue));
      c.scene?.addMarker(g.x, g.z, 0x5dff8f);
      break;
    }
    case "harvest":
      if (!harvestAt(c, units, g.x, g.z, queue, true)) return;
      if (!queue) c.cancelMode();
      return;
    case "teleport":
    case "jump": {
      const src = units.find((u) => (mode === "teleport" ? c.data!.units[u.kind].key === "commander" : c.data!.units[u.kind].key === "hyper_cruiser"));
      // saut hyperespace : seulement vers une de nos balises (alimentée, vérifié par la simulation)
      if (mode === "jump" && !(tb && tb.owner === ui.me && c.data!.buildings[tb.kind]?.cls === BClass.Beacon)) {
        pushMessage(linkFailText(LINK_FAIL.NOT_TARGET, LINK_MECH.JUMP, 0, () => undefined), "alert");
        sfx.error();
        return;
      }
      if (src) c.cmd(Ord.special(src.id, gx, gy, tb ? tb.ref : 0));
      break;
    }
    case "link":
    case "transfer": {
      // l'arrivée d'une liaison (gare, héliport, porte de transit, terrier, plateforme d'anneaux) : un bâtiment du bon
      // type ; sinon le mode reste ouvert pour un autre clic. Les autres refus (chantier, propriétaire, distance,
      // énergie, quatre trains déjà, dépôts trop pauvres) viennent de la simulation (EV.LINK_FAILED).
      if (!ui.selBuilding) break;
      const end = (b: { ref: number; kind: number }): LinkEnd => ({ ref: b.ref, cls: c.data!.buildings[b.kind]?.cls ?? -1, key: c.data!.buildings[b.kind]?.key ?? "" });
      const src = end(ui.selBuilding);
      const mech = sourceMech(src);
      if (mech !== null && !targetFits(src, tb ? end(tb) : null)) {
        pushMessage(linkFailText(LINK_FAIL.NOT_TARGET, mech, 0, () => undefined), "alert");
        sfx.error();
        return;
      }
      c.cmd(Ord.special(ui.selBuilding.ref, gx, gy, tb ? tb.ref : 0));
      break;
    }
    case "launch":
    case "fire":
      if (!ui.selBuilding) break;
      // lanceur de missiles tactiques : une unité ou un bâtiment ennemi visé (-1 : le point du sol, refusé par la
      // simulation s'il est hors de portée ou dans la zone morte)
      if (c.data.buildings[ui.selBuilding.kind]?.cls === BClass.TacLauncher) {
        const foe = tu && tu.owner !== ui.me ? tu.id : tb && tb.owner !== ui.me ? tb.ref : -1;
        c.cmd(Ord.special(ui.selBuilding.ref, gx, gy, foe));
        break;
      }
      c.cmd(Ord.special(ui.selBuilding.ref, gx, gy, tb ? tb.ref : 0));
      break;
    case "armoredTrain":
      if (!ui.selBuilding || !tb || tb.ref === ui.selBuilding.ref || c.data.buildings[tb.kind]?.cls !== BClass.Station) {
        pushMessage(linkFailText(LINK_FAIL.NOT_TARGET, LINK_MECH.ARMORED, 0, () => undefined), "alert");
        sfx.error();
        return;
      }
      c.cmd(Ord.armoredTrain(ui.selBuilding.ref, tb.ref, ui.trainAA, ui.trainGun));
      break;
  }
  sfx.confirm();
  if (!queue) c.cancelMode();
}

/** Chenillards (repliés) de la sélection. */
function chenillardsOf(c: GameClient, units: { id: number; kind: number }[]): number[] {
  return units.filter((u) => (c.data!.units[u.kind].deploys ?? -1) >= 0).map((u) => u.id);
}
/**
 * « Atteler à l'Arche » : les chenillards sélectionnés rejoignent la queue du convoi de notre Arche (le commandant des
 * Transhumants) et s'y accrochent ; neuf au plus. `ark` : une Arche précise (clic droit dessus).
 */
export function towSelected(c: GameClient, ark?: number, queue = false): boolean {
  const ids = chenillardsOf(c, c.selectedUnits());
  const a = ark ?? c.frame?.players[ui.me]?.commander;
  if (!ids.length || a === undefined || ui.race !== 2) return false;
  c.cmd(Ord.tow(ids, a, queue));
  pushMessage(`${ids.length > 1 ? `${ids.length} chenillards s'attellent` : "Le chenillard s'attelle"} à l'Arche, derrière ses remorques (neuf au plus ; −3 % de vitesse chacun). Un ordre de déplacement ou « Déployer » les dételle.`, "info");
  sfx.confirm();
  return true;
}
/** « Collecte » : les chariots de convoi sélectionnés font le tour des bâtiments de production autour de leur foyer. */
export function gatherSelected(c: GameClient, queue = false): void {
  const ids = c.selectedUnits().filter((u) => c.data!.units[u.kind].key === "t_cart").map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.gather(ids, queue));
  pushMessage(`${ids.length > 1 ? `${ids.length} chariots ramassent` : "Le chariot ramasse"} ce qui attend en sortie des bâtiments de production autour de leur soute ou de leur Arche, et l'y rapportent`, "info");
  sfx.confirm();
}
/** « Dételer » : les chenillards sélectionnés quittent le convoi et s'arrêtent là où ils sont. */
export function untowSelected(c: GameClient): void {
  const ids = chenillardsOf(c, c.selectedUnits());
  if (ids.length) c.cmd(Ord.stop(ids));
  sfx.click();
}
/** Ce qui prend une posture dans la sélection : nos unités, nos défenses et nos usines (sim/src/postures.rs). */
export function stanceRefs(c: GameClient): number[] {
  const d = c.data;
  if (!d || ui.me < 0) return [];
  const refs = c.selectedUnits().map((u) => u.id);
  for (const b of ui.selBuildings) if (b.owner === ui.me && d.buildings[b.kind] && stanceBuilding(d.buildings[b.kind])) refs.push(b.ref);
  return refs.slice(0, 2000);
}
/** Posture de combat de la sélection (boutons de la fiche, raccourcis) ; allumée tout de suite, la simulation suit. */
export function setStanceSelected(c: GameClient, k: number): void {
  const refs = stanceRefs(c);
  if (!refs.length) return;
  c.cmd(Ord.setStance(refs, k));
  ui.stances = 1 << k;
  c.stancesSentAt = performance.now();
  sfx.click();
}
export function stopSelected(c: GameClient): void {
  const ids = c.selectedUnits().map((u) => u.id);
  if (ids.length) c.cmd(Ord.stop(ids));
}
/** « Métamorphose » : les organismes sélectionnés qui ont une forme supérieure se mettent en cocon (la simulation
 * refuse ceux qui sont hors du terreau, et le dit par un événement). */
export function metamorphSelected(c: GameClient): void {
  const ids = c.selectedUnits().filter((u) => (c.data!.units[u.kind].evolves ?? -1) >= 0).map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.metamorph(ids));
  sfx.click();
}
/** « Fusionner » : les organismes sélectionnés qui fusionnent (trois à cinq vétérans) se rejoignent et se fondent en
 * une Chimère (la simulation refuse, et le dit par un événement : recherche, nombre, vétérance, terreau). */
export function fuseSelected(c: GameClient): void {
  const fam = c.data!.chimera?.families ?? [];
  const ids = c.selectedUnits().filter((u) => fam.some((f) => f[0] === u.kind)).map((u) => u.id);
  if (!ids.length) return;
  c.cmd(Ord.fuse(ids));
  sfx.click();
}
/**
 * Porte-faix sélectionnés : se baisser, rampe ouverte (prêts à charger et à décharger), ou se relever. Tant qu'il en
 * reste un debout, tous se baissent ; tous posés, tous se relèvent (soute.ts, `rampButton` ; sim rampe.rs).
 */
export function rampSelected(c: GameClient): void {
  const ids = c.selectedUnits().filter((u) => hasRamp(c.data!.units[u.kind].key)).map((u) => u.id);
  if (!ids.length || ui.me < 0 || ui.selForeign >= 0) return;
  c.cmd(Ord.kneel(ids, rampButton(ui.ramps.n, ui.ramps.down, ui.ramps.open).lower));
  sfx.click();
}
/**
 * Déployer : les chenillards des Transhumants passent en mode placement (fantôme du module : position et
 * sens, R pour tourner) ; l'Arche se déploie en bâtiment ou se replie, comme les autres unités déployables (sonde,
 * artillerie), sur place.
 */
export function deploySelected(c: GameClient): void {
  const sel = c.selectedUnits();
  const ch = sel.filter((u) => (c.data!.units[u.kind].deploys ?? -1) >= 0);
  const other = sel.filter((u) => !ch.includes(u) && !hasRamp(c.data!.units[u.kind].key)).map((u) => u.id);
  // Porte-faix : sa rampe
  rampSelected(c);
  if (other.length) c.cmd(Ord.deploy(other));
  if (ch.length) startDeploy(c, ch.map((u) => ({ id: u.id, kind: u.kind })));
}
