// Contrôleur de partie, état pour l'interface : mise à jour de `ui` d'après l'image (ressources, joueurs,
// sélection, fiches), requêtes périodiques (économie de la zone, disponible pour construire).
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import * as Ord from "@supreme/shared/orders.ts";
import { UNIT_WORDS, BUILDING_WORDS, BF, UF, BClass, SEVE, SELS, EAU, RACE_LEGAT, MASSE, ENERGIE, armSurplusOf, NATURE_TEAM, pausableClass, prioOf, realPlayers, upgradeOf } from "@supreme/shared";
import type { ModInfo, ZoneEconomy } from "@supreme/shared";
import type { GameScene } from "../render/scene.ts";
import { DEAD_COLOR } from "../render/power.ts";
import { ui, type HarvestInfo, type PickupInfo, type DeliverInfo } from "./state.svelte.ts";
import { kb } from "./keys.svelte.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import { prodOf } from "../render/siteBars.ts";
import { setMusicRace } from "../audio/music.ts";
import { setVoiceRace } from "../audio/voice.ts";
import { quickCounts, scanQuick } from "./quickSelect.ts";
import { refreshQuickFactories } from "./clientSelection.ts";
import { selectionLosses } from "./fogMemory.ts";
import { stanceRefs } from "./clientOrders.ts";
import { stanceMask } from "./stances.ts";
import { hasRamp } from "./soute.ts";
import { subStillValid } from "./subSelect.ts";
import { hasModes, modeFlies } from "../render/unitMode.ts";
import { FlowMeter } from "./legatFlow.ts";
import { refreshCampaign } from "./clientCampaign.ts";

/** Tick de la dernière demande des artefacts des Anciens. */
let artefactsTick = -100;
/** Anciens : débits du compte de masse et d'énergie (bandeau des ressources). */
const legatFlow = new FlowMeter([MASSE, ENERGIE]);
let legatFlowOf = -1;

/** Barre des ressources : économie de la zone électrique au centre de l'écran (4 fois par seconde au plus,
 * une requête à la fois). */
export function queryZone(c: GameClient, sc: GameScene): void {
  // une requête à la fois (sans réponse au bout de 2 s, le Worker n'avait pas encore de partie : on relance)
  const now = performance.now();
  if (now - c.zoneSent < 2000 || !c.frame || ui.me < 0 || ui.spectator) return;
  c.zoneSent = now;
  const me = ui.me;
  const at: [number, number] = [Math.floor(sc.target.x), Math.floor(sc.target.z)];
  void c.query<ZoneEconomy | null>("zoneEconomy", [me, ...at]).then((z) => {
    c.zoneSent = 0;
    if (!z || ui.me !== me) return;
    const color = z.zone === 2 ? DEAD_COLOR : (sc.power?.colorOf.get(z.net ?? 0) ?? 0x8a96a8);
    ui.zone = { ...z, color, at };
  });
}

/**
 * Disponible pour payer une construction en un lieu (voir sim render::reach_stock) : stocks à moins de
 * `r` cases de la case (x, y), réseau des relais qui la couvrent, soutes des constructeurs `ids`.
 */
export async function reachStock(c: GameClient, x: number, y: number, r: number, ids: number[]): Promise<number[] | null> {
  const key = `${x},${y},${r},${ids.join(",")}`;
  const now = performance.now();
  // même lieu interrogé il y a moins de 250 ms : réponse connue
  if (key === c.reachKey && now - c.reachAt < 250 && ui.buildReach) return ui.buildReach;
  c.reachKey = key;
  c.reachAt = now;
  return (await c.query<number[] | null>("reachStock", [ui.me, x, y, r, ...ids])) ?? null;
}
/** Hors de la pose : disponible autour du premier constructeur choisi (son rayon de ravitaillement), sinon
 * autour du centre de l'écran (rayon des paiements immédiats). Une requête à la fois. */
export function queryBuildReach(c: GameClient, sc: GameScene): void {
  const now = performance.now();
  if (now - c.reachSent < 2000 || !c.frame || !c.data || ui.me < 0 || ui.spectator) return;
  c.reachSent = now;
  const me = ui.me;
  const b = c.selectedUnits().find((u) => c.data!.units[u.kind].buildPower > 0);
  const near = c.data.depot?.near ?? 30;
  const at = b ? { x: Math.floor(b.x / TILE), y: Math.floor(b.y / TILE), r: Math.max(near, c.data.units[b.kind].supply), ids: c.engineers() } : { x: Math.floor(sc.target.x), y: Math.floor(sc.target.z), r: near, ids: [] };
  void reachStock(c, at.x, at.y, at.r, at.ids).then((v) => {
    c.reachSent = 0;
    if (!v || ui.me !== me || (ui.mode === "build" && c.ghostCells.length)) return;
    ui.buildReach = v;
    ui.buildReachAt = b ? "builder" : "view";
  });
}

// ---------- état pour l'interface ----------
export function updateUi(c: GameClient): void {
  const f = c.frame;
  if (!f || !c.data) return;
  ui.tick = f.tick;
  const me = f.players[Math.max(0, ui.me)];
  if (me && ui.me >= 0) {
    ui.stock = Array.from(me.stock);
    // Souche : sève et sels sont dans les réseaux de racines (réserve totale), pas dans le stock
    if (me.race === 1) {
      ui.stock[SEVE] = me.seve;
      ui.stock[SELS] = me.sels;
      ui.stock[EAU] = me.eau ?? 0;
    }
    ui.teamStock = Array.from(me.teamStock);
    ui.stockCap = me.stockCap;
    ui.shards = me.shards ?? 0;
    ui.eppz = me.eppz ?? 0;
    ui.produced = Array.from(me.produced);
    ui.consumed = Array.from(me.consumed);
    ui.powerProd = me.powerProd;
    ui.powerUse = me.powerUse;
    ui.unitCount = me.unitCount;
    ui.research = me.research;
    ui.researchProgress = me.researchProgress;
    // un nouveau tableau seulement quand une recherche change (sinon tout ce qui en dépend se recalculerait à chaque image)
    if (me.researched.length !== ui.researched.length || me.researched.some((x, k) => x !== ui.researched[k])) ui.researched = me.researched;
    ui.race = me.race;
    setMusicRace(me.race);
    setVoiceRace(me.race);
    ui.seve = me.seve;
    ui.sels = me.sels;
    ui.store = me.store;
    ui.eauNeed = me.eauNeed ?? 0;
    ui.eauSupply = me.eauSupply ?? 0;
    ui.eauDry = me.eauDry ?? 0;
    const lg = me.legat ?? [0, 0, 0, 0, 0];
    if (lg.some((v, k) => v !== ui.legat[k])) ui.legat = [lg[0], lg[1], lg[2], lg[3], lg[4]];
    if (me.race === RACE_LEGAT) {
      // un autre joueur suivi (démo, relecture) : ses relevés repartent de zéro
      if (legatFlowOf !== ui.me) {
        legatFlow.reset();
        legatFlowOf = ui.me;
        ui.legatFlow = [0, 0, 0, 0];
      }
      const r = legatFlow.push(f.tick, me.produced, me.consumed);
      if (r && r.some((v, k) => v !== ui.legatFlow[k])) ui.legatFlow = r;
    }
  }
  // barre de sélection rapide : nos ouvriers, commandants et usines (total, inactifs)
  // (un nouvel objet seulement quand un compteur change : la barre ne se redessine pas pour rien)
  // (usines : relues au plus une fois par seconde, `refreshQuickFactories`)
  if (ui.me >= 0 && performance.now() - c.quickFactoriesAt > 1000) void refreshQuickFactories(c);
  refreshCampaign(c);
  // Anciens : artefacts de la carte et leur état pour ce joueur, une fois par seconde de jeu
  if (ui.race === RACE_LEGAT && ui.me >= 0 && (f.tick - artefactsTick >= 20 || f.tick < artefactsTick)) {
    artefactsTick = f.tick;
    void c.query<number[] | null>("artefacts", [ui.me]).then((r) => {
      c.scene?.artefacts?.set(r);
      ui.artefacts = r ?? [];
    });
  }
  const quick = ui.me >= 0 ? quickCounts(scanQuick(c.data, f.buf, f.unitOff, f.nUnits, ui.me, c.quickFactories)) : null;
  if (JSON.stringify(quick) !== JSON.stringify(ui.quick)) ui.quick = quick;
  // la faune (joueur caché, le dernier) n'apparaît pas parmi les joueurs
  // démo : joueurs qu'on peut contrôler (une nouvelle liste seulement quand elle change)
  if (ui.demo) {
    const n = f.players.filter((p) => p.team !== NATURE_TEAM).length;
    if (n !== ui.demoPlayers.length) ui.demoPlayers = f.players.flatMap((p, slot) => (p.team === NATURE_TEAM ? [] : [{ slot, race: p.race }]));
  }
  const fauna = f.players.findIndex((p) => p.team === NATURE_TEAM);
  if (fauna !== ui.faunaSlot) ui.faunaSlot = fauna;
  if (f.invasionsOff !== ui.invasionsOff) ui.invasionsOff = f.invasionsOff;
  ui.players = realPlayers(f.players).map((p, i) => ({ name: ui.names[i] ?? `Joueur ${i + 1}`, alive: p.alive, team: p.team, units: p.unitCount, kills: p.kills, losses: p.losses, bot: p.bot, power: p.powerProd }));
  // sélection : retirer les morts, regrouper par type
  const groups = new Map<number, number[]>();
  const lvls = new Map<number, number>();
  // points de vie du groupe (somme) et, par niveau de vétérance, le nombre d'unités et l'une d'elles (refreshGroupHp)
  const hps = new Map<number, number>();
  const reps = new Map<number, [number, number, number][]>();
  // sélection : ce qui est dans l'image (`present`), et les ennemis que le joueur n'y voit pas (`hidden`, retirés)
  const present = new Set<number>();
  const hidden = new Set<number>();
  const myTeam = f.players[ui.me]?.team ?? -1;
  const fogged = !ui.spectator && ui.fog && f.vis && ui.me >= 0 ? f.vis : null;
  const sees = (x: number, z: number, bits: number) => !fogged || (fogged[Math.min(f.visW - 1, Math.max(0, (z / 4) | 0)) * f.visW + Math.min(f.visW - 1, Math.max(0, (x / 4) | 0))] & bits) !== 0;
  let foreign = -1;
  // Porte-faix du joueur dans la sélection : combien, posés ou en train de se baisser, posés (bouton de la rampe)
  let ramps = 0;
  let rampsDown = 0;
  let rampsOpen = 0;
  // unités des Anciens du joueur dans la sélection : combien volent, combien rasent le sol (boutons de mode)
  let modeFly = 0;
  let modeSkim = 0;
  // navettes de recherche du joueur dans la sélection : en exploration automatique (bit 30), à la main
  let autoOn = 0;
  let autoOff = 0;
  c.selOwn.clear();
  for (let i = 0, o = f.unitOff; i < f.nUnits; i++, o += UNIT_WORDS) {
    const id = f.buf[o] >>> 0;
    if (!c.selected.has(id)) continue;
    present.add(id);
    const own = (f.buf[o + 1] >> 8) & 0xff;
    // unité ennemie ni vue ni au radar (comme sur la carte et la minicarte) : plus sélectionnée
    if (fogged && c.teamOf(own) !== myTeam && !sees(f.buf[o + 2] / TILE, f.buf[o + 3] / TILE, 3)) {
      hidden.add(id);
      continue;
    }
    if (own === ui.me) c.selOwn.add(id);
    else foreign = own;
    const k = f.buf[o + 1] & 0xff;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(id);
    if (own === ui.me && hasRamp(c.data!.units[k].key)) {
      // (drapeau « déployé » : posé ; bit 29 : il se baisse, voir sim render.rs)
      const open = (((f.buf[o + 1] >>> 16) & 0xff) & UF.DEPLOYED) !== 0;
      ramps++;
      if (open) rampsOpen++;
      if (open || ((f.buf[o + 1] >>> 29) & 1) === 1) rampsDown++;
    }
    if (own === ui.me && hasModes(c.data!.units[k])) {
      if (modeFlies(c.data!.units[k], f.buf[o + 1] < 0)) modeFly++;
      else modeSkim++;
    }
    if (own === ui.me && c.data!.units[k].key === "l_navette") {
      if ((f.buf[o + 1] >>> 30) & 1) autoOn++;
      else autoOff++;
    }
    const lv = (f.buf[o + 1] >>> 24) & 7;
    lvls.set(k, Math.max(lvls.get(k) ?? 0, lv));
    hps.set(k, (hps.get(k) ?? 0) + f.buf[o + 4]);
    if (!reps.has(k)) reps.set(k, []);
    const rl = reps.get(k)!;
    const r = rl.find((x) => x[0] === lv);
    if (r) r[1]++;
    else rl.push([lv, 1, id]);
  }
  // bâtiments sélectionnés : un seul passage sur l'image quand il y en a beaucoup
  const selBs: SelBuildingState[] = [];
  let nb = 0;
  for (const id of c.selected) if (Ord.isBuildingRef(id)) nb++;
  const byRef = nb > 4 ? new Map<number, SelBuildingState>() : null;
  if (byRef) {
    for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) {
      const ref = f.buf[o] >>> 0;
      if (c.selected.has(ref)) byRef.set(ref, buildingState(c, f.buf, o));
    }
  }
  // (les bâtiments sélectionnés sont épinglés dans l'image, où qu'ils soient : voir selectionPins, clientView.ts)
  const pending: number[] = [];
  for (const id of c.selected) {
    if (Ord.isBuildingRef(id)) {
      const bw = byRef ? byRef.get(id) : findBuildingState(c, id);
      if (bw) {
        present.add(id);
        // bâtiment ennemi dont le centre n'est plus vu : plus sélectionné (sa mémoire reste, en fantôme)
        const def = c.data?.buildings[bw.kind];
        if (fogged && c.teamOf(bw.owner) !== myTeam && def && !sees(bw.x + def.w / 2, bw.y + def.h / 2, 1)) hidden.add(id);
        else selBs.push(bw);
      } else pending.push(id);
    }
  }
  // pas encore épinglé (sélection plus récente que l'image) : gardé ; une usine choisie par la barre de sélection
  // rapide a déjà sa fiche (liste du Worker, refreshQuickFactories ; détails par la requête `building`)
  for (const id of pending) {
    if (c.framePins?.has(id) || !c.pinsSent.has(id)) continue;
    const far = c.quickFactories.find((t) => t.id === id);
    if (far) selBs.push({ ref: id, kind: far.kind ?? 0, owner: ui.me, paused: false, built: true, prod: -1, x: 0, y: 0, prio: 0 });
  }
  const selB: typeof ui.selBuilding = selBs.length === 1 ? selBs[0] : null;
  const lost = selectionLosses(c.selected, {
    present: (id) => present.has(id),
    hidden: (id) => hidden.has(id),
    isBuilding: (id) => Ord.isBuildingRef(id),
    pinned: (ref) => !!c.framePins?.has(ref),
    pending: (ref) => c.pinsSent.has(ref),
  });
  for (const id of lost) c.selected.delete(id);
  ui.selUnits = [...groups.entries()].map(([kind, ids]) => ({ kind, count: ids.length, ids, lvl: lvls.get(kind) ?? 0, hp: hps.get(kind) ?? 0, lvls: reps.get(kind) ?? [] })).sort((a, b) => a.kind - b.kind);
  if (ui.ramps.n !== ramps || ui.ramps.down !== rampsDown || ui.ramps.open !== rampsOpen) ui.ramps = { n: ramps, down: rampsDown, open: rampsOpen };
  if (ui.modes.fly !== modeFly || ui.modes.skim !== modeSkim) ui.modes = { fly: modeFly, skim: modeSkim };
  if (ui.autoExplore.on !== autoOn || ui.autoExplore.off !== autoOff) ui.autoExplore = { on: autoOn, off: autoOff };
  ui.selBuilding = selB;
  ui.selBuildings = selBs;
  // unités d'un autre joueur (sans aucune des nôtres) : fiche de statistiques seulement
  ui.selForeign = c.selOwn.size === 0 && ui.selUnits.length ? foreign : -1;
  if (c.selected.size) {
    ui.selDeposit = null;
    ui.selPlan = null;
    if (ui.selPlans.length) {
      ui.selPlans = [];
      c.scene?.overlay?.setPlanned(c.planned, []);
    }
  }
  // une seule unité (la nôtre ou une autre) : ses points de vie (rafraîchis dans la boucle d'affichage)
  if (ui.selUnits.length === 1 && ui.selUnits[0].count === 1) refreshUnitInfo(c);
  else ui.unitInfo = null;
  // composant choisi : seulement tant que son hôte est seul sélectionné ; aire de pose de la Cité : Cité seule
  const only = ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0].ids[0] : -1;
  if (ui.sub && !subStillValid(ui.sub, only >= 0 ? [only] : [], -1)) ui.sub = null;
  if (ui.citeDock && (only < 0 || c.data?.units[ui.selUnits[0].kind]?.key !== "cite")) ui.citeDock = null;
  refreshGroupHp(c);
  refreshGroupMods(c);
  refreshStances(c);
  ui.canBuild = ui.selUnits.some((g) => c.data!.units[g.kind].buildPower > 0) && ui.me >= 0 && ui.selForeign < 0;
  if (!ui.canBuild && kb.buildStep) kb.buildStep = "";
  if (selB) {
    void c.query<Record<string, unknown> | null>("building", [selB.ref]).then((r) => (ui.buildingInfo = r));
  } else ui.buildingInfo = null;
  refreshWell(c);
  c.plans.tick();
  if (ui.gameOver === null && f.winner !== -1 && ui.replay) ui.gameOver = { winner: f.winner, replay: "", won: false };
}

/** Gisement sélectionné : réserve et débit d'un puits d'hydrocarbure (sim puits.rs), minerai restant d'un gisement de
 * minerai (sim gisements.rs) ; null pour les autres. */
function refreshWell(c: GameClient): void {
  const dep = ui.selDeposit;
  const spots = c.map?.spots;
  const key = dep ? c.data?.items[dep.kind]?.key : undefined;
  const ore = key === "iron_ore" || key === "copper_ore" || key === "silicon" || key === "crystal";
  const j = dep && spots && ore ? spots.findIndex((s) => s.x === dep.x && s.y === dep.y) : -1;
  if (j < 0) ui.selOre = null;
  else
    void c.query<number[] | null>("ores", [Math.max(0, ui.me)]).then((r) => {
      if (ui.selDeposit !== dep) return;
      ui.selOre = r && r.length >= 2 * j + 2 && r[2 * j + 1] >= 0 ? { left: r[2 * j], total: r[2 * j + 1] } : null;
    });
  const i = dep && spots && key === "hydrocarbon" ? spots.findIndex((s) => s.x === dep.x && s.y === dep.y) : -1;
  if (i < 0) {
    ui.selWell = null;
    return;
  }
  void c.query<number[] | null>("wells", []).then((r) => {
    if (ui.selDeposit !== dep) return;
    ui.selWell = r && r.length >= 2 * i + 2 ? { left: r[2 * i], rate: r[2 * i + 1] } : null;
  });
}

/** Bâtiment de l'image au mot `o` : type, joueur, en pause (bâtiment de production, BF.ENABLED éteint), terminé. */
/** Bâtiment sélectionné lu dans l'image (x, y : case du coin). */
type SelBuildingState = { ref: number; kind: number; owner: number; paused: boolean; built: boolean; prod: number; x: number; y: number; prio: number; upg?: boolean; /** bras réglé sur le surplus */ surplus?: boolean };
function buildingState(c: GameClient, buf: Int32Array, o: number): SelBuildingState {
  const kind = buf[o + 1] & 0xff;
  const cls = c.data?.buildings[kind]?.cls ?? -1;
  return { ref: buf[o] >>> 0, kind, owner: (buf[o + 1] >> 8) & 0xff, paused: pausableClass(cls) && !(((buf[o + 1] >> 20) & 0xff) & BF.ENABLED), built: buf[o + 4] >= 65536, prod: prodOf(buf, o, cls, c.data?.buildings[kind]?.key ?? "") ?? -1, x: buf[o + 2] & 0xffff, y: (buf[o + 2] >>> 16) & 0xffff, prio: prioOf(buf, o), upg: cls !== BClass.Belt && upgradeOf(buf, o) > 0, surplus: cls === BClass.Inserter && armSurplusOf(buf, o) };
}
function findBuildingState(c: GameClient, ref: number): SelBuildingState | null {
  const f = c.frame;
  if (!f) return null;
  for (let i = 0, o = f.buildingOff; i < f.nBuildings; i++, o += BUILDING_WORDS) if (f.buf[o] >>> 0 === ref) return buildingState(c, f.buf, o);
  return null;
}

/** Points de vie et vétérance de l'unité sélectionnée seule (fiche de sélection). */
export function refreshUnitInfo(c: GameClient): void {
  c.unitInfoAt = performance.now();
  const g = ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0] : null;
  if (!g) {
    ui.unitInfo = null;
    return;
  }
  const id = g.ids[0];
  void c.query<{ hp: number; maxHp: number; lvl: number; cloaked?: boolean; radarStealth?: boolean; harvest?: HarvestInfo | null; pack?: number; packLeft?: number; pickup?: PickupInfo | null; deliver?: DeliverInfo | null } | null>("unit", [id]).then((r) => {
    // la sélection a pu changer pendant la requête
    if (ui.selUnits.length === 1 && ui.selUnits[0].count === 1 && ui.selUnits[0].ids[0] === id) {
      ui.unitInfo = r;
      refreshCiteDock(c, id);
    }
  });
}

/**
 * Cité seule sélectionnée et posée : fiche de son aire de pose cachée (file, niveau, dock amiral) et avancement de l'unité
 * en cours, que sa fiche montre et commande. Sous-sélection : retirée si son hôte n'est plus seul sélectionné ou si le
 * composant n'existe plus.
 */
function refreshCiteDock(c: GameClient, id: number): void {
  const ct = (ui.unitInfo as { cite?: { dock?: number; slots?: number[] } | null } | null)?.cite;
  const ref = ct?.dock ?? -1;
  if (ui.sub && !subStillValid(ui.sub, [id], ct?.slots?.length ?? -1)) ui.sub = null;
  if (ref < 0) {
    ui.citeDock = null;
    return;
  }
  const prod = findBuildingState(c, ref)?.prod ?? -1;
  void c.query<Record<string, unknown> | null>("building", [ref]).then((info) => {
    const g = ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0] : null;
    ui.citeDock = g && g.ids[0] === id ? { ref, info, prod } : null;
  });
}

/**
 * Plusieurs unités d'un seul type : somme de leurs points de vie maximaux (fiche de sélection). Le maximum dépend de la
 * vétérance et des recherches de la race (World::max_hp) : une unité par niveau de vétérance suffit à le connaître.
 * Requêtes refaites quand le groupe change de composition, sinon toutes les deux secondes (recherche terminée).
 */
export function refreshGroupHp(c: GameClient): void {
  const g = ui.selUnits.length === 1 && ui.selUnits[0].count > 1 ? ui.selUnits[0] : null;
  if (!g?.lvls?.length) {
    c.groupHpKey = "";
    if (ui.groupMaxHp) ui.groupMaxHp = 0;
    return;
  }
  const key = `${g.kind}:${g.lvls.map(([l, n]) => `${l}x${n}`).join(",")}`;
  const now = performance.now();
  if (key === c.groupHpKey && now - c.groupHpAt < 2000) return;
  if (key !== c.groupHpKey) ui.groupMaxHp = 0;
  c.groupHpKey = key;
  c.groupHpAt = now;
  const lvls = g.lvls.map((x) => [...x]);
  void Promise.all(lvls.map(([, , id]) => c.query<{ maxHp: number } | null>("unit", [id]))).then((rs) => {
    if (c.groupHpKey !== key || rs.some((r) => !r)) return;
    ui.groupMaxHp = rs.reduce((t, r, i) => t + r!.maxHp * lvls[i][1], 0);
  });
}

/** Postures de combat de la sélection (boutons allumés) : masque des postures présentes, redemandé à chaque mise à
 * jour de la fiche (quatre fois par seconde) ; juste après un ordre de posture, l'allumage local prime un instant. */
export function refreshStances(c: GameClient): void {
  const refs = stanceRefs(c);
  if (!refs.length) {
    if (ui.stances) ui.stances = 0;
    return;
  }
  if (performance.now() - c.stancesSentAt < 600) return;
  const key = refs.join(",");
  void c.query<number[] | null>("stances", refs).then((r) => {
    if (stanceRefs(c).join(",") !== key || performance.now() - c.stancesSentAt < 600) return;
    const m = stanceMask(r ?? []);
    if (m !== ui.stances) ui.stances = m;
  });
}

/** Transhumants : améliorations d'un groupe de porteurs du même type (plusieurs unités, ou plusieurs modules). */
export function refreshGroupMods(c: GameClient): void {
  c.groupModsAt = performance.now();
  const refs = modHosts(c);
  if (!c.data || refs.length < 2) {
    ui.groupMods = null;
    return;
  }
  const b = Ord.isBuildingRef(refs[0]);
  void c.query<Record<string, any> | null>(b ? "building" : "unit", [refs[0]]).then((r) => {
    const now = modHosts(c);
    if (now.length < 2 || now[0] !== refs[0]) return;
    const info = (b ? r?.transh?.mods : r?.mods) as ModInfo | null | undefined;
    ui.groupMods = info ? { info, refs: now } : null;
  });
}
/** Nos unités (ou nos modules) sélectionnés, s'ils sont d'un seul type qui a des améliorations. */
function modHosts(c: GameClient): number[] {
  const d = c.data;
  if (!d || ui.selForeign >= 0 || ui.me < 0) return [];
  if (ui.selUnits.length === 1) return d.mods.some((m) => m.host === ui.selUnits[0].kind) ? ui.selUnits[0].ids : [];
  const own = ui.selBuildings.filter((b) => b.owner === ui.me);
  if (!own.length || ui.selUnits.length || own.some((b) => b.kind !== own[0].kind) || d.buildings[own[0].kind].race !== 2) return [];
  return own.map((b) => b.ref);
}
