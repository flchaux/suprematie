// Contrôle des IA : parties sans affichage entre IA, mêmes mécanismes que le serveur (décision tous les
// 10 ticks, ordres exécutés 3 ticks plus tard). Pour chaque IA, relève des jalons et vérifie qu'ils
// arrivent à temps : l'économie ne doit pas rester bloquée et l'armée doit attaquer.
//
//   node tools/bench/ai-check.ts [--games 2] [--minutes 25] [--size 512] [--players 4] [--seed S]
//                                [--level normal] [--verbose] [--souche 0,2] [--souche-games N]
//                                [--transh 0,2] [--transh-games N] [--fauna-games N] [--solo-games N] [--solo-minutes 240]
//                                [--map N] (carte dessinée 1 à 10, voir sim/src/cartes.rs ; défaut : au hasard, avec eau)
//                                [--aix 100..300] [--count clé,clé…] (par IA : nombre maximal de ces bâtiments achevés et unités, et
//                                bâtiments alimentés ; minute du premier ; recherche : minute où elle est faite)
//
// --solo-games N : d'abord, N parties où un bot des Industriels est seul sur la carte (partie d'entraînement : graine S,
// puis S + 101…), jusqu'à --solo-minutes (240 par défaut ; la partie s'arrête dès que tout est fait). Il doit faire
// toutes les recherches des Industriels (jalon « recherches ») et produire au moins une fois chacune de leurs ressources,
// les entrées et sorties de leurs recettes, minerais compris (jalon « ressources ») ; les manquantes sont listées
// (`npm run test:ai` : 1, demande du 24 décembre 2026).
//
// --souche : places jouées par la Souche (les autres par les Industriels) ; --souche-games N : après les parties des
// Industriels (inchangées), N parties de plus où les places paires jouent la Souche, en équipe contre les Industriels
// des places impaires (`npm run test:ai` : 2) ; dans celles-ci, seuls les jalons de la Souche sont exigés, et ceux qui
// tombent après la victoire d'une équipe ne le sont plus. --transh, --transh-games : de même pour les Transhumants
// (leurs parties : mêmes graines que celles des Industriels, `npm run test:ai` : 2).
//
// --fauna-games N : N duels de plus, avec la faune normale (le réglage par défaut du salon), où un bot des Industriels
// (place 1) affronte un joueur passif (place 0 : un commandant qui ne fait rien, comme un humain qui construit sans
// attaquer). La faune pose une colonie de nids au milieu de chaque paire de départs voisins, donc sur la ligne droite
// d'une attaque : le bot doit quand même arriver chez l'adversaire (jalon « arrivée »). Premier duel : la partie du 13
// décembre 2026 (graine 205562593, niveau facile, Adaptive, sans brouillard), où seize attaques sont mortes dans la
// colonie sans jamais arriver ; le deuxième : graine 8506 au niveau facile (Tech, brouillard), où la faune tuait le bot à
// la 18e minute (16 décembre 2026 : son commandant, parti bâtir une centrale près d'une colonie, fuyait loin de sa base,
// et une horde rasait une base entière ; voir « Repli » dans docs/spec/faune.md) ; les suivants : graines et
// personnalités des parties des Industriels, niveau --level (`npm run test:ai` : 4). Les autres parties se jouent sans
// faune.
//
// Jalons (minutes de jeu, niveau normal) :
//   ingénieur       premier drone ingénieur
//   usine           première usine terminée
//   armée           au moins 5 unités de combat en même temps
//   attaque         premier peloton lancé sur un adversaire (attaque ou raid)
//   blindé          première unité terrestre de combat qui coûte de l'acier (char léger, robot mitrailleur, artillerie… :
//                   toutes celles de l'usine terrestre sauf le robot de ligne et la moto, que sa cellule suffit à
//                   fabriquer). Partie du 13 décembre 2026 : dix usines terrestres, aucune n'avait d'acier ni de munitions
//                   à sa portée, et le bot n'alignait que des robots de ligne à la 128e minute.
//   pertes          premiers dégâts infligés : au moins une unité ou un bâtiment ennemi détruit
//   palier 2        première recherche du palier 2 faite (Électronique, le plus souvent)
//   arrivée         (duels avec faune, à la place de « pertes », qui compterait les bêtes tuées) une unité de combat du
//                   bot à moins de 20 cases d'un bâtiment de l'adversaire
//   faune           (duels avec faune) le bot n'est pas éliminé avant la fin du duel (colonne : minute de l'élimination,
//                   « — » s'il vit) ; seule la faune le peut : le joueur d'en face est passif
// Jalons d'une IA de la Souche :
//   organe          premier organe de production poussé (frondaison ou racine saline)
//   portée          premier œuf pondu par une graine-mère
//   armée           au moins 5 organismes de combat en même temps
//   attaque         premier peloton lancé sur un adversaire (attaque ou raid)
//   survie          toujours en vie à l'échéance (colonne : minute de l'élimination, « — » si elle vit)
// Jalons d'une IA des Transhumants :
//   campement       quatre modules déployés
//   chariot         premier chariot de convoi en navette (ou en collecte)
//   recherche       première recherche faite
//   armée           au moins 5 unités de combat en même temps (hors éclaireurs : tous les pisteurs comptent)
//   attaque         premier peloton lancé sur un adversaire
//   pertes          premier ennemi détruit
//   migration       le campement entier a migré (gisement de fer de l'ancrage épuisé)
//   survie          toujours en vie à l'échéance, même si la partie a fini avant (défaite de son équipe)
// À chaque tranche de 10 minutes après la 10e, l'IA doit donner au moins un ordre qui n'est ni un déplacement, ni un
// arrêt, ni un ralliement (construction, production, recherche, attaque… : sinon « ✗ inactif », colonne blocages ;
// les parties entre bots finissent le plus souvent avant 25 minutes ; pour une partie plus longue : --minutes 60) ;
// un module des Industriels ne doit pas rester plein avec un plan non fini (« ✗ plan gelé », deux minutes de suite : ce
// qui reste d'un plan qui ne tient plus est reporté sur un autre module ou abandonné, voir `spillRest` ; partie du 13
// décembre 2026, où les lots 3 du module technologique n'ont jamais été posés) ;
// et, à chaque tranche de 3 minutes après la 3e, la production totale de l'IA doit augmenter
// (économie bloquée sinon ; sauf pour des Transhumants qui n'ont plus aucun générateur ou plus aucun atelier, ni posé ni
// replié : économie détruite par l'adversaire, pas un blocage du bot ; l'atelier de secours de l'Arche coûte 40 plaques
// de fer, 16 engrenages et 12 plaques de cuivre, que plus rien ne fond une fois le campement rasé). Sortie 1 si un jalon manque. Une IA partie sur une île (aucun adversaire
// joignable à pied) n'est pas tenue aux jalons d'attaque et de pertes, et c'est affiché.
import { readFileSync } from "node:fs";
import { Sim, pack, parseBotDump, hasTech, ORDER_DELAY, BUILD_FULL, O } from "../../packages/shared/src/index.ts";
import type { GameData, Cmd } from "../../packages/shared/src/index.ts";
import { createBot, type MapInfo } from "../../packages/server/src/bots/index.ts";
import { landComponents, type SkirmishAI } from "../../packages/server/src/bots/ai.ts";
import type { TranshAI } from "../../packages/server/src/bots/transh/ai.ts";

const BOT_EVERY = 10;
const MIN = 1200;

function arg(name: string, def: string): string {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith("--") ? "1" : v;
}
const games = Number(arg("games", "2"));
const minutes = Number(arg("minutes", "25"));
const size = Number(arg("size", "512")) >= 1024 ? 1024 : 512;
const nSeats = Math.max(2, Math.min(8, Number(arg("players", "4"))));
const seed0 = Number(arg("seed", "7001"));
const level = arg("level", "normal");
// AIx (triche des bots, ressources et vitesse de construction, en %) : 100 à 300
const aix = Math.max(100, Math.min(300, Number(arg("aix", "100"))));
const verbose = process.argv.includes("--verbose");
// diagnostic : --dump 24000:2 affiche les bâtiments et les unités du joueur 2 au tick 24000 (première partie)
const dump = arg("dump", "").split(":").map(Number);
const countKeys = arg("count", "").split(",").filter((v) => v !== "");
const soucheSeats = arg("souche", "").split(",").filter((v) => v !== "").map(Number);
const soucheGames = Number(arg("souche-games", "0"));
const transhSeats = arg("transh", "").split(",").filter((v) => v !== "").map(Number);
const transhGames = Number(arg("transh-games", "0"));
const faunaGames = Number(arg("fauna-games", "0"));
const soloGames = Number(arg("solo-games", "0"));
const soloMinutes = Number(arg("solo-minutes", "240"));

/** Échéances (minutes) par jalon. */
// Calibrées sur des parties de contrôle : une IA saine les tient avec de la marge ; une IA bloquée
// (usine jamais placée, commandant inactif, armée coincée) les dépasse de plusieurs minutes.
const DEADLINES: Record<string, number> = {
  ingénieur: 11,
  usine: 11,
  armée: 14,
  attaque: 18,
  // premier char léger entre 9 et 16 minutes sur 21 bots des graines de contrôle (8001…)
  blindé: 16,
  pertes: 21,
  // première recherche du palier 2 (Électronique, le plus souvent) : antiaérien, artillerie mobile, aviation en
  // dépendent. Avant le 23 décembre 2026, ses lots 2 ne venaient que du module technologique, fondé vers 8 minutes et
  // bâti vers 13 faute de fer : Électronique entre 18 et 29 minutes, ou jamais en 30 minutes (Rush sans module
  // technologique) ; depuis, une cellule de lots 2 dans le module principal (`mainPack2`) : 10,4 à 16,3 minutes
  // (graines 7001 et 7102, cartes de test:ai)
  "palier 2": 18,
};
const MILESTONES = Object.keys(DEADLINES);
/** Duels avec faune contre un joueur passif : « arrivée » à la place de « pertes ». Échéances de tous les niveaux : le
 * niveau facile lance sa première attaque 1,6 fois plus tard (`attackDelay`), dans les échéances du niveau normal. */
const DUEL_DEADLINES: Record<string, number> = {
  ingénieur: DEADLINES.ingénieur,
  usine: DEADLINES.usine,
  armée: DEADLINES.armée,
  attaque: DEADLINES.attaque,
  blindé: DEADLINES.blindé,
  arrivée: 22,
  // en vie à la fin du duel (la durée de la partie : 25 min par défaut)
  faune: 99,
};
const DUEL_MILESTONES = Object.keys(DUEL_DEADLINES);
/** distance (cases) d'un bâtiment adverse à laquelle une unité de combat est « arrivée » */
const ARRIVAL = 20;
/** Duel avec faune : niveau du bot (place 1), brouillard de guerre de la partie. */
interface Duel {
  level: string;
  fog: boolean;
  /** jalons affichés mais non exigés (échéances calibrées au niveau normal ; graine 8506 : un bot au niveau facile y
   * lance sa première attaque tard) */
  free?: string[];
}
/** Souche : échéances (minutes) par jalon ; « survie » : en vie à cette minute. */
const SOUCHE_DEADLINES: Record<string, number> = {
  organe: 3,
  portée: 4,
  armée: 12,
  attaque: 16,
  survie: 20,
};
const SOUCHE_MILESTONES = Object.keys(SOUCHE_DEADLINES);
/** Transhumants : échéances (minutes) par jalon. */
const TRANSH_DEADLINES: Record<string, number> = {
  campement: 4,
  chariot: 6,
  recherche: 8,
  armée: 13,
  attaque: 18,
  pertes: 21,
  migration: 25,
  // 20 minutes depuis le 15 décembre 2026 (25 min avant) : les Industriels alignent des chars légers dès la 10e minute (`armyInputs`) et gagnent deux
  // des six parties de contrôle (graines 8001…), où les Transhumants en gagnaient trois ; cinq Transhumants y tombent
  // entre 18 et 24,9 min, un seul avant
  survie: 20,
};
const TRANSH_MILESTONES = Object.keys(TRANSH_DEADLINES);
const RACE_LABEL = ["IA           ", "Souche       ", "Transhumants "];

const root = new URL("../../", import.meta.url).pathname;
const wasm = readFileSync(root + "packages/client/public/sim.wasm");

interface Track {
  /** « IA », ou « passif » (joueur sans bot des duels) */
  label: string;
  souche: boolean;
  /** race jouée (0 Industriels, 1 Souche, 2 Transhumants) */
  race: number;
  /** --count : par clé, [nombre maximal, alimentés au maximum, minute du premier] */
  counts?: Record<string, [number, number, number, boolean]>;
  /** Transhumants : détails affichés après les jalons */
  extra?: string;
  at: Record<string, number>;
  produced: number[];
  /** Transhumants : relevé par relevé, plus aucun générateur ou plus aucun atelier (posé ou replié) */
  ruined: boolean[];
  stalls: number[];
  /** ordres actifs (ni déplacement, ni arrêt, ni ralliement) par tranche de 10 minutes */
  active: number[];
  /** tranches de 10 minutes (minute de fin) sans ordre actif */
  idle: number[];
  /** Industriels : module resté plein avec un plan non fini (deux minutes de suite) */
  frozen?: string;
  /** minute de l'élimination */
  dead?: number;
  /** départ sur une île : aucun adversaire joignable à pied (attaque et pertes non exigées) */
  island?: boolean;
  /** duel avec faune : le joueur passif (aucun jalon) */
  passive?: boolean;
}

/** équipe gagnante de la dernière partie (-1 : aucune, -2 : nul ; chacun pour soi : l'équipe est la place) */
let lastWinner = -1;
/** minute de la fin de la dernière partie (une équipe a gagné), Infinity si elle a duré jusqu'au bout */
let lastEnd = Infinity;

async function play(seed: number, races: number[], teams: boolean, duel?: Duel): Promise<Track[]> {
  const nPlayers = duel ? 2 : nSeats;
  const params = [seed, size, 1 | (Number(arg("map", "0")) << 8), nPlayers];
  const souche = races.map((r, i) => (r === 1 ? i : -1)).filter((i) => i >= 0);
  const other = races.some((r) => r !== 0);
  if (duel) {
    // les paramètres du salon (`simParams`) : un humain, un bot (économie à 80 % au niveau facile), faune normale
    const m = Math.round(aix * (duel.level === "facile" ? 0.8 : 1));
    params.push(0, 0, 100, 100, 1, 1, m, m, 2, duel.fog ? 1 : 0, 0, 0);
  } else {
    // teams : l'autre race en équipe contre les Industriels (sinon chacun pour soi)
    for (let i = 0; i < nPlayers; i++) params.push(teams ? (races[i] !== 0 ? 1 : 0) : i, 1, aix, aix);
    // races (après la faune et le brouillard) : seulement s'il y en a une autre que les Industriels (sinon, mêmes parties qu'avant)
    if (other) {
      params.push(0, 1);
      for (let i = 0; i < nPlayers; i++) params.push(races[i]);
    }
  }
  const sim = await Sim.load(wasm);
  sim.init(params);
  const data: GameData = JSON.parse(sim.dataJson());
  const info = sim.mapInfo();
  const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  // pureté de chaque gisement, dans le même ordre (turbine à vapeur des Transhumants : geysers normaux ou purs)
  for (let i = 0; i < ns && o < info.length; i++) map.spots[i].purity = info[o++];
  // (duel : la place 0 est le joueur passif, sans bot)
  const bots = Array.from({ length: nPlayers }, (_, i) => {
    if (duel && i === 0) return null;
    return { bot: createBot({ slot: i, aix, level: duel ? duel.level : level, sim, data, map, race: races[i] }) as SkirmishAI };
  });
  const tracks: Track[] = bots.map((b, i) => ({ label: b ? "IA" : "passif", passive: !b, souche: souche.includes(i), race: races[i], at: {}, produced: [], ruined: [], stalls: [], active: [], idle: [] }));
  const transhTechs = data.techs.map((t, i) => (t.race === 2 ? i : -1)).filter((i) => i >= 0);
  const transhModules = new Set(data.buildings.map((b, i) => (b.race === 2 && b.key !== "t_pole" && b.key !== "ark_dock" ? i : -1)).filter((i) => i >= 0));
  const cartKind = data.units.findIndex((u) => u.key === "t_cart");
  const comp = landComponents(map);
  const startComp = map.starts.map(([x, y]) => comp[y * map.w + x]);
  startComp.forEach((c, i) => {
    if (!startComp.some((o, j) => j !== i && o === c)) tracks[i].island = true;
  });
  const engKinds = new Set(data.units.map((u, i) => (u.buildPower > 0 && u.key !== "commander" ? i : -1)).filter((i) => i >= 0));
  const tGen = data.buildings.findIndex((b) => b.key === "t_generator");
  const chGen = data.units.findIndex((u) => u.key === "ch_generator");
  const tShop = data.buildings.findIndex((b) => b.key === "t_workshop");
  const chShop = data.units.findIndex((u) => u.key === "ch_workshop");
  const combat = new Set(data.units.map((u, i) => (u.weapons.length > 0 && u.buildPower === 0 && u.key !== "commander" ? i : -1)).filter((i) => i >= 0));
  // unités de combat de l'usine terrestre des Industriels qui coûtent de l'acier (jalon « blindé »)
  const steelItem = data.items.findIndex((it) => it.key === "steel");
  const armoured = new Set([...combat].filter((i) => data.units[i].factory === 1 && !data.units[i].race && data.units[i].cost.some(([it]) => it === steelItem)));
  // recherches du palier 2 des Industriels (jalon « palier 2 »)
  const tier2 = data.techs.map((t, i) => (t.tier === 2 && !t.race ? i : -1)).filter((i) => i >= 0);
  const factory = new Set(data.buildings.map((b, i) => (b.factory > 0 ? i : -1)).filter((i) => i >= 0));
  const organ = new Set(["leaves", "taproot"].map((k) => data.buildings.findIndex((b) => b.key === k)));
  const eggs = new Set(data.units.map((u, i) => (u.egg ? i : -1)).filter((i) => i >= 0));
  const startLosses = new Array(nPlayers).fill(0);
  /** par joueur : tick depuis lequel un de ses modules est plein avec un plan non fini (-1 : aucun) */
  const frozenSince = new Array(nPlayers).fill(-1);
  const pending: { tick: number; player: number; cmd: Cmd }[] = [];
  const mark = (p: number, key: string, tick: number) => {
    if (tracks[p].at[key] === undefined) tracks[p].at[key] = tick / MIN;
  };
  for (let tick = 0; tick < minutes * MIN; tick++) {
    if (tick % BOT_EVERY === 0) {
      const view = parseBotDump(sim.botDump());
      for (let i = 0; i < nPlayers; i++) {
        const b = bots[i];
        if (!b || !view.players[i]?.alive) continue;
        for (const cmd of b.bot.think(view)) {
          pending.push({ tick: tick + ORDER_DELAY, player: i, cmd });
          if (cmd[0] !== O.MOVE && cmd[0] !== O.STOP && cmd[0] !== O.RALLY) {
            const k = Math.floor(tick / (10 * MIN));
            tracks[i].active[k] = (tracks[i].active[k] ?? 0) + 1;
          }
        }
      }
      if (tick % 100 === 0) {
        const eng = new Array(nPlayers).fill(0);
        const army = new Array(nPlayers).fill(0);
        for (const u of view.units) {
          if (engKinds.has(u.kind)) eng[u.owner]++;
          if (combat.has(u.kind)) army[u.owner]++;
          if (eggs.has(u.kind)) mark(u.owner, "portée", tick);
        }
        const modules = new Array(nPlayers).fill(0);
        for (const u of view.units) if (u.kind === cartKind && (u.order === 22 || u.order === 26)) mark(u.owner, "chariot", tick);
        for (const b of view.buildings) {
          if (transhModules.has(b.kind) && b.build >= BUILD_FULL) modules[b.owner]++;
          if (factory.has(b.kind) && b.build >= BUILD_FULL) mark(b.owner, "usine", tick);
          if (organ.has(b.kind) && b.build >= BUILD_FULL) mark(b.owner, "organe", tick);
        }
        for (const k of countKeys) {
          const bk = data.buildings.findIndex((b) => b.key === k);
          const uk = data.units.findIndex((u) => u.key === k);
          const tk = bk < 0 && uk < 0 ? data.techs.findIndex((t) => t.key === k) : -1;
          for (let i = 0; i < nPlayers; i++) {
            let n = tk >= 0 && hasTech(view.players[i], tk) ? 1 : 0;
            let on = 0;
            for (const b of view.buildings) if (b.owner === i && b.kind === bk && b.build >= BUILD_FULL) {
              n++;
              if (!b.unpowered) on++;
            }
            for (const u of view.units) if (u.owner === i && u.kind === uk) n++;
            const c = (tracks[i].counts ??= {});
            const prev = c[k] ?? [0, 0, -1, bk >= 0];
            c[k] = [Math.max(prev[0], n), Math.max(prev[1], on), prev[2] < 0 && n > 0 ? tick / MIN : prev[2], bk >= 0];
          }
        }
        for (let i = 0; i < nPlayers; i++) {
          const b = bots[i];
          if (!b) continue;
          if (races[i] === 2) {
            const tb = b.bot as TranshAI;
            if (modules[i] >= 4) mark(i, "campement", tick);
            if (transhTechs.some((t) => hasTech(view.players[i], t))) mark(i, "recherche", tick);
            if (view.units.filter((u) => u.owner === i && tb.isCombat(u.kind)).length >= 5) mark(i, "armée", tick);
            if (tb.migrations > 0) mark(i, "migration", tick);
          }
          if (races[i] === 0) {
            if (tier2.some((t) => hasTech(view.players[i], t))) mark(i, "palier 2", tick);
            const stuck = b.bot.planner.modules.find((m) => m.full && (b.bot.pendingPlan.get(m)?.length ?? 0) > 0);
            if (!stuck) frozenSince[i] = -1;
            else if (frozenSince[i] < 0) frozenSince[i] = tick;
            else if (tick - frozenSince[i] >= 2 * MIN) tracks[i].frozen ??= `module ${stuck.id} depuis ${(frozenSince[i] / MIN).toFixed(1)} min, reste ${b.bot.pendingPlan.get(stuck)!.join(",")}`;
          }
          if (eng[i] > 0) mark(i, "ingénieur", tick);
          if (army[i] >= 5 && races[i] !== 2) mark(i, "armée", tick);
          if (races[i] === 0 && tracks[i].at.blindé === undefined && view.units.some((u) => u.owner === i && armoured.has(u.kind))) mark(i, "blindé", tick);
          if (b.bot.army.attacks > 0 || b.bot.army.platoons.some((p) => p.mission === "raid")) mark(i, "attaque", tick);
          // duel avec faune : une unité de combat arrivée près d'un bâtiment de l'adversaire
          if (duel && tracks[i].at.arrivée === undefined) {
            const foes = view.buildings.filter((o) => o.owner < nPlayers && o.owner !== i);
            const near = (u: { x: number; y: number }) => foes.some((o) => Math.hypot(u.x / 256 - o.x, u.y / 256 - o.y) < ARRIVAL);
            if (view.units.some((u) => u.owner === i && combat.has(u.kind) && near(u))) mark(i, "arrivée", tick);
          }
          // pertes infligées : destructions comptées par la simulation pour ce joueur
          if (view.players[i].kills > startLosses[i]) mark(i, "pertes", tick);
        }
      }
      if (dump.length === 2 && tick === dump[0]) {
        const pl = dump[1];
        const comp = landComponents(map);
        const count = (keys: string[]) => {
          const c: Record<string, number> = {};
          for (const k of keys) c[k] = (c[k] ?? 0) + 1;
          return Object.entries(c).map(([k, n]) => `${k} ${n}`).join(", ");
        };
        console.log(`  bâtiments : ${count(view.buildings.filter((b) => b.owner === pl).map((b) => data.buildings[b.kind].key))}`);
        console.log(`  unités : ${count(view.units.filter((u) => u.owner === pl).map((u) => data.units[u.kind].key))}`);
        for (const u of view.units) {
          if (u.owner !== pl || !combat.has(u.kind)) continue;
          const tx = Math.floor(u.x / 256), ty = Math.floor(u.y / 256);
          console.log(`  unité ${u.id} ${data.units[u.kind].key} (${tx},${ty}) terre ${comp[ty * map.w + tx]} ordre ${u.order} n ${u.nOrders} pv ${u.hp}`);
        }
      }
      if (tick % (3 * MIN) === 0) {
        // une IA éliminée ne produit plus : pas de relevé (pas de faux blocage)
        for (let i = 0; i < nPlayers; i++) {
          if (view.players[i].alive) {
            tracks[i].produced.push(Array.from(view.players[i].produced).reduce((a, b) => a + b, 0));
            const has = (bk: number, uk: number) => view.buildings.some((b) => b.owner === i && b.kind === bk) || view.units.some((u) => u.owner === i && u.kind === uk);
            tracks[i].ruined.push(races[i] === 2 && (!has(tGen, chGen) || !has(tShop, chShop)));
          }
          else if (tracks[i].dead === undefined) tracks[i].dead = tick / MIN;
        }
      }
    }
    const orders: number[] = [];
    let keep = 0;
    for (const p of pending) {
      if (p.tick <= tick) pack(p.player, p.cmd, orders);
      else pending[keep++] = p;
    }
    pending.length = keep;
    sim.step(orders);
    if (tick % 20 === 0 && sim.winner() !== -1) break;
  }
  lastWinner = sim.winner();
  // parties avec une autre race, duels : éliminées depuis le dernier relevé (partie finie entre deux)
  if (other || duel) {
    const end = parseBotDump(sim.botDump());
    for (let i = 0; i < nPlayers; i++) if (!end.players[i].alive && tracks[i].dead === undefined) tracks[i].dead = sim.tick() / MIN;
  }
  lastEnd = lastWinner !== -1 ? sim.tick() / MIN : Infinity;
  tracks.forEach((t, i) => {
    if (t.race !== 2) return;
    const tb = bots[i]!.bot as TranshAI;
    t.extra = `campements ${tb.camps}, avant-postes déplacés ${tb.hops}, réparations ${tb.repaired}, mécanos envoyés ${tb.mecanoFixes}, attaques ${tb.army.attacks}`;
  });
  const ended = Math.min(sim.tick(), minutes * MIN);
  for (const t of tracks) {
    // tranches de 10 minutes entières (à partir de la 2e) sans ordre actif, l'IA vivante jusqu'au bout de la tranche
    for (let k = 1; (k + 1) * 10 * MIN <= ended; k++) if (!(t.active[k] > 0) && !(t.dead !== undefined && t.dead < (k + 1) * 10)) t.idle.push((k + 1) * 10);
    // tranches de 3 minutes sans production supplémentaire (à partir de la 3e minute)
    for (let k = 2; k < t.produced.length; k++) if (t.produced[k] <= t.produced[k - 1] && !t.ruined[k]) t.stalls.push(k * 3);
  }
  return tracks;
}

/**
 * Partie solo : un bot des Industriels seul sur la carte. Minute où toutes leurs recherches sont faites, minute où
 * toutes leurs ressources ont été produites au moins une fois (undefined : pas dans la partie), et ce qui manque à la fin.
 */
async function playSolo(seed: number): Promise<{ research?: number; items?: number; tiers: string; missingTechs: string[]; missingItems: string[]; dead?: number }> {
  const sim = await Sim.load(wasm);
  // un seul joueur (équipe 0, AIx) : partie d'entraînement, finie seulement s'il est éliminé
  sim.init([seed, size, 1 | (Number(arg("map", "0")) << 8), 1, 0, 1, aix, aix]);
  const data: GameData = JSON.parse(sim.dataJson());
  const info = sim.mapInfo();
  const map: MapInfo = { w: info[0], h: info[1], waterLevel: info[2], starts: [], spots: [], heights: sim.mapHeights() };
  let o = 4;
  for (let i = 0; i < info[3]; i++, o += 2) map.starts.push([info[o], info[o + 1]]);
  const ns = info[o++];
  for (let i = 0; i < ns; i++, o += 3) map.spots.push({ kind: info[o], x: info[o + 1], y: info[o + 2] });
  for (let i = 0; i < ns && o < info.length; i++) map.spots[i].purity = info[o++];
  const bot = createBot({ slot: 0, aix, level, sim, data, map, race: 0 });
  // recherches des Industriels (hors l'entrée 0) ; ressources : entrées et sorties de leurs recettes
  const techs = data.techs.map((t, i) => (i > 0 && !t.race ? i : -1)).filter((i) => i >= 0);
  const itemSet = new Set<number>();
  for (const r of data.recipes) {
    if (data.techs[r.tech]?.race) continue;
    for (const [it] of r.inputs) itemSet.add(it);
    itemSet.add(r.output[0]);
  }
  const items = [...itemSet].filter((i) => i > 0).sort((a, b) => a - b);
  let research: number | undefined, made: number | undefined, dead: number | undefined;
  const pending: { tick: number; cmd: Cmd }[] = [];
  let view = parseBotDump(sim.botDump());
  for (let tick = 0; tick < soloMinutes * MIN; tick++) {
    if (tick % BOT_EVERY === 0) {
      view = parseBotDump(sim.botDump());
      const p = view.players[0];
      if (!p.alive) {
        dead = tick / MIN;
        break;
      }
      for (const cmd of bot.think(view)) pending.push({ tick: tick + ORDER_DELAY, cmd });
      if (tick % 600 === 0) {
        if (research === undefined && techs.every((t) => hasTech(p, t))) research = tick / MIN;
        if (made === undefined && items.every((i) => p.produced[i] > 0)) made = tick / MIN;
        if (research !== undefined && made !== undefined) break;
      }
    }
    const orders: number[] = [];
    let keep = 0;
    for (const q of pending) {
      if (q.tick <= tick) pack(0, q.cmd, orders);
      else pending[keep++] = q;
    }
    pending.length = keep;
    sim.step(orders);
  }
  const p = view.players[0];
  const byTier = new Map<number, [number, number]>();
  for (const t of techs) {
    const e = byTier.get(data.techs[t].tier) ?? [0, 0];
    byTier.set(data.techs[t].tier, [e[0] + (hasTech(p, t) ? 1 : 0), e[1] + 1]);
  }
  const tiers = [...byTier.entries()].sort((a, b) => a[0] - b[0]).map(([k, [n, m]]) => `palier ${k} ${n}/${m}`).join(", ");
  return {
    research,
    items: made,
    tiers,
    missingTechs: techs.filter((t) => !hasTech(p, t)).map((t) => data.techs[t].key),
    missingItems: items.filter((i) => !(p.produced[i] > 0)).map((i) => data.items[i].key),
    dead,
  };
}

let failures = 0;
const fmt = (v: number | undefined) => (v === undefined ? "  —  " : v.toFixed(1).padStart(5));
console.log(`contrôle des IA : ${soloGames ? `${soloGames} partie(s) solo de ${soloMinutes} min au plus, ` : ""}${games} partie(s)${soucheGames ? ` et ${soucheGames} avec la Souche` : ""}${transhGames ? ` et ${transhGames} avec les Transhumants` : ""}${faunaGames ? ` et ${faunaGames} duel(s) avec faune` : ""}, carte ${size}, ${nSeats} IA, ${minutes} min, niveau ${level}`);
const runs: { seed: number; races: number[]; teams: boolean; duel?: Duel }[] = [];
const seatRaces = Array.from({ length: nSeats }, (_, i) => (soucheSeats.includes(i) ? 1 : transhSeats.includes(i) ? 2 : 0));
for (let g = 0; g < games; g++) runs.push({ seed: seed0 + g * 101, races: seatRaces, teams: false });
// parties d'une autre race : places paires de cette race, en équipe contre les Industriels (places impaires)
const even = (r: number) => Array.from({ length: nSeats }, (_, i) => (i % 2 === 0 ? r : 0));
for (let g = 0; g < soucheGames; g++) runs.push({ seed: seed0 + 5000 + g * 101, races: even(1), teams: true });
for (let g = 0; g < transhGames; g++) runs.push({ seed: seed0 + g * 101, races: even(2), teams: true });
// duels avec faune contre un joueur passif : la partie du 13 décembre 2026, puis les graines des parties des Industriels
// (partie du 13 décembre 2026, puis graine 8506 au niveau facile, où la faune tuait le bot)
const FAUNA_CASES: { seed: number; duel: Duel }[] = [
  { seed: 205562593, duel: { level: "facile", fog: false } },
  { seed: 8506, duel: { level: "facile", fog: true, free: ["attaque", "arrivée"] } },
];
for (let g = 0; g < faunaGames; g++) {
  if (g < FAUNA_CASES.length) {
    runs.push({ seed: FAUNA_CASES[g].seed, races: [0, 0], teams: true, duel: FAUNA_CASES[g].duel });
    continue;
  }
  const seed = seed0 + (g - FAUNA_CASES.length) * 101;
  runs.push({ seed, races: [0, 0], teams: true, duel: { level, fog: true } });
}
for (let g = 0; g < soloGames; g++) {
  const t0 = performance.now();
  const seed = seed0 + g * 101;
  const r = await playSolo(seed);
  console.log(`\npartie solo ${g + 1} (graine ${seed}, un bot des Industriels seul sur la carte, ${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`  IA            recherches ressources`);
  const fails = (r.research === undefined ? 1 : 0) + (r.items === undefined ? 1 : 0);
  failures += fails;
  const cell = (v: number | undefined) => (v === undefined ? "✗" : " ") + fmt(v) + "/" + String(soloMinutes).padStart(3);
  console.log(`  J0 IA        ${cell(r.research)} ${cell(r.items)}${r.dead !== undefined ? `   (éliminée vers ${r.dead.toFixed(0)} min)` : ""}`);
  console.log(`      ${r.tiers}`);
  if (r.missingTechs.length) console.log(`      recherches manquantes : ${r.missingTechs.join(" ")}`);
  if (r.missingItems.length) console.log(`      jamais produites : ${r.missingItems.join(" ")}`);
}
const RACE_NAME = ["Industriels", "Souche", "Transhumants"];
for (const [g, run] of runs.entries()) {
  const t0 = performance.now();
  const tracks = await play(run.seed, run.races, run.teams, run.duel);
  const seats = (r: number) => run.races.map((x, i) => (x === r ? `J${i}` : "")).filter(Boolean).join(", ");
  const others = [1, 2].filter((r) => run.races.includes(r));
  console.log(`\npartie ${g + 1} (graine ${run.seed}${others.map((r) => `, ${RACE_NAME[r]} : ${seats(r)}`).join("")}${run.duel ? `, duel avec faune contre un joueur passif, niveau ${run.duel.level}` : ""}, ${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  // duel : seule la victoire du bot (équipe 1) dispense des jalons qui restent ; le joueur passif ne peut pas gagner
  // sans que la faune ait éliminé le bot
  const over = run.duel ? (lastWinner === 1 ? lastEnd : Infinity) : lastEnd;
  for (const race of [0, 1, 2]) {
    const group = tracks.map((t, i) => [t, i] as const).filter(([t]) => t.race === race && !t.passive);
    if (!group.length) continue;
    const ms = run.duel ? DUEL_MILESTONES : race === 1 ? SOUCHE_MILESTONES : race === 2 ? TRANSH_MILESTONES : MILESTONES;
    const dls = run.duel ? DUEL_DEADLINES : race === 1 ? SOUCHE_DEADLINES : race === 2 ? TRANSH_DEADLINES : DEADLINES;
    // partie avec une autre race : seuls ses jalons sont exigés (ceux des Industriels sont affichés pour mémoire)
    const required = race !== 0 || others.length === 0;
    console.log(`  ${RACE_LABEL[race]} ${ms.map((m) => m.padStart(10)).join("")}   blocages${required ? "" : "   (non exigés)"}`);
    for (const [t, i] of group) {
      let fails = 0;
      const cells = ms.map((m) => {
        const dl = dls[m] ?? 20;
        if (m === "faune") {
          // duel : seule la faune peut éliminer le bot, à toute minute de la partie
          const killed = t.dead !== undefined;
          if (killed) fails++;
          return (killed ? "✗" : " ") + fmt(t.dead) + "/" + String(Math.min(dl, minutes)).padStart(2);
        }
        if (m === "survie") {
          // Transhumants : une élimination avant l'échéance compte même si la partie a fini avant (défaite)
          const late = (race === 2 ? dl <= minutes : dl <= Math.min(minutes, lastEnd)) && t.dead !== undefined && t.dead < dl;
          if (late) fails++;
          return (late ? "✗" : " ") + fmt(t.dead) + "/" + String(dl).padStart(2);
        }
        const v = t.at[m];
        const exempt = (t.island === true && (m === "attaque" || m === "pertes" || m === "blindé")) || !!run.duel?.free?.includes(m);
        // partie gagnée avant l'échéance : le jalon n'est plus exigé
        const late = !exempt && dl <= Math.min(minutes, over) && (v === undefined || v > dl) && !(t.dead !== undefined && t.dead <= dl);
        if (late) fails++;
        return (late ? "✗" : " ") + fmt(v) + "/" + String(dl).padStart(2);
      });
      if (t.stalls.length || t.idle.length || t.frozen) fails++;
      if (required) failures += fails;
      console.log(`  J${i} ${t.label.padEnd(9)} ${cells.join("")}   ${t.stalls.length || t.idle.length || t.frozen ? `✗${t.stalls.length ? " min " + t.stalls.join(",") : ""}${t.idle.length ? " inactif min " + t.idle.join(",") : ""}${t.frozen ? ` plan gelé (${t.frozen})` : ""}` : "aucun"}${t.dead !== undefined ? `   (éliminée vers ${t.dead.toFixed(0)} min)` : ""}${t.island ? "   (île : pas d'adversaire joignable à pied)" : ""}${run.duel?.free ? `   (non exigés : ${run.duel.free.join(", ")})` : ""}`);
      if (t.extra) console.log(`      ${t.extra}`);
      if (t.counts) console.log(`      ${Object.entries(t.counts).map(([k, [n, on, m, bld]]) => `${k} ${n}${n > 0 && bld ? ` (alimentés ${on})` : ""}${m >= 0 ? ` dès ${m.toFixed(1)} min` : ""}`).join(", ")}`);
      if (verbose) console.log(`      production cumulée par tranche de 3 min : ${t.produced.join(" ")}`);
    }
  }
  if (others.length) console.log(`  ${lastWinner >= 0 ? `gagnant : ${run.teams ? (lastWinner === 1 ? `équipe ${others[0] === 1 ? "de la Souche" : "des Transhumants"}` : "équipe des Industriels") : `J${lastWinner}`}, à ${lastEnd.toFixed(1)} min` : "pas de gagnant"} ; ${tracks.map((t, i) => `J${i} ${RACE_NAME[t.race]}${t.dead !== undefined ? " éliminée" : ""}`).join(", ")}`);
}
console.log(failures ? `\n${failures} jalon(s) manqué(s)` : "\ntous les jalons sont atteints");
process.exit(failures ? 1 : 0);
