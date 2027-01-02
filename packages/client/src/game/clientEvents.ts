// Contrôleur de partie, événements : événements de la simulation portés par chaque image (effets, sons, messages,
// alertes), attaque subie, pings de l'équipe.
//
// Méthodes de GameClient (client.ts) sorties en fonctions libres : le client est leur premier paramètre, `c`
// (`gc` dans les fonctions qui ont déjà une variable `c`).
import { SLOT_KINDS } from "./cite.ts";
import * as THREE from "three/webgpu";
import { EV, BClass, Layer, RACE_SOUCHE, RACE_TRANSH, WORM_PHASE, INVASION_PHASE, ORE_LOW_FLAG, CHIMERA_PHASE, ATTACKED_COMMANDER, ATTACKED_HOME, CAMP_MODULES, frameMods } from "@supreme/shared";
import type { Frame } from "@supreme/shared";
import { groundHeight } from "../render/terrain.ts";
import { buildingDied, unitDied } from "../render/entities/deaths.ts";
import { explosionHeight, explosionRadius, flyHeight } from "../render/shotHeight.ts";
import { ownerColor, ownerHex } from "./colors.ts";
import { ui, pushMessage } from "./state.svelte.ts";
import { say } from "../audio/voice.ts";
import { sfx } from "../audio/sound.ts";
import { weaponSounds } from "../audio/weaponSounds.ts";
import { musicAttacked } from "../audio/music.ts";
import { keyOf } from "./keys.svelte.ts";
import { ADAPT_FAMILIES } from "./traits.ts";
import type { GameClient } from "./client.ts";
import { TILE } from "./clientConsts.ts";
import type { JEvent } from "./journal.ts";
import { energyMessage } from "./energyAlerts.ts";
import { linkFailText } from "./linkFail.ts";
import { fuseRefusalText } from "./chimere.ts";
import { partNews, partsOf } from "./composants.ts";
import type { AlertKind } from "./alertPings.ts";
import { PROJ_BITE } from "../render/meleeStrike.ts";
import { shieldHit } from "../render/shieldImpacts.ts";
import { ArkSoundTracker, type ArkSoundSink } from "./arkSound.ts";

/** Son du déploiement et du repli des Arches (game/arkSound.ts), suivi d'une image à l'autre. */
const arkSound = new ArkSoundTracker();
const ARK_SINK: ArkSoundSink = {
  start: (id, near, pan, fold, vent) => sfx.arkStart(id, near, pan, fold, vent),
  move: (id, near, pan) => sfx.arkMove(id, near, pan),
  stop: (id, done) => sfx.arkStop(id, done),
};

// ---------- pings ----------
/** Signale un point (cases) à son équipe ; dans une démo, seulement à soi. */
export function sendPing(c: GameClient, x: number, z: number): void {
  if (c.demoOrders) return showPing(c, ui.me, x, z);
  if (ui.me < 0 || ui.replay || ui.spectator) return;
  c.send({ t: "mark", x, z });
}
export function showPing(c: GameClient, slot: number, x: number, z: number): void {
  const f = c.frame;
  if (!f || !c.scene?.pings) return;
  c.scene.pings.add(x, z, new THREE.Color(ownerHex(slot, f.players)).getHex());
  sfx.ping();
  c.alertPos = { x, z };
  if (slot !== ui.me) {
    say("signal");
    note(c, { kind: "ping", tick: f.tick, x, z, who: slot });
    syncJournal(c);
    const k = keyOf("alert");
    pushMessage(`${ui.names[slot] ?? "Un allié"} signale un point${k ? ` (${k} pour y aller)` : ""}`, "info", { x, z });
  }
}

// ---------- pings d'alerte de la minicarte ----------
/**
 * Ping d'alerte sur la minicarte (alertPings.ts), né du même événement que le message ou l'annonce : seulement pour un
 * joueur (pas en spectateur), regroupé par zone et par délai. Un ping né devient la « dernière alerte » (touche Espace).
 */
function alertPing(c: GameClient, kind: AlertKind, x: number, z: number, tick: number): void {
  if (ui.spectator || ui.me < 0) return;
  if (c.alertPings.add(kind, x, z, tick)) c.alertPos = { x, z };
}

// ---------- journal des événements ----------
/** Note un événement dans le journal (voir journal.ts). */
function note(c: GameClient, e: JEvent): void {
  c.journal.add(e);
}
/** Recopie l'état du journal dans l'interface, si quelque chose a changé ; panneau ouvert : tout est lu. */
export function syncJournal(c: GameClient): void {
  const j = c.journal;
  if (ui.showJournal) j.markRead();
  if (j.version === ui.journalVersion) return;
  ui.journalVersion = j.version;
  ui.journalUnread = j.unread;
}

// ---------- événements de la simulation ----------
export function handleEvents(gc: GameClient, f: Frame, extra?: Int32Array | null): void {
  const sc = gc.scene;
  if (!sc) return;
  const tick = f.tick;
  const b = f.buf;
  const cam = sc.target;
  // proximité d'un son (0 à 1) : distance au point regardé, et hauteur de la caméra (de haut, la
  // bataille s'entend comme de loin : assourdie, avec l'écho du terrain)
  const high = 1 - 0.5 * Math.min(1, Math.max(0, (sc.distance - 30) / 220));
  const near = (x: number, z: number) => {
    const d = Math.hypot(x - cam.x, z - cam.z);
    return Math.max(0, 1 - d / (sc.distance * 1.2 + 20)) * high;
  };
  // placement gauche-droite d'un son : position à l'écran (hors écran : au bord)
  const el = gc.canvasEl;
  const pp = { x: 0, y: 0 };
  const pan = (x: number, z: number) => {
    if (!el || !gc.map || !sc.project(x, groundHeight(gc.map, x, z), z, pp)) return 0;
    return Math.max(-1, Math.min(1, (pp.x / Math.max(1, el.clientWidth)) * 2 - 1));
  };
  const myTeam = f.players[ui.me]?.team ?? -1;
  // les effets et les sons ne trahissent pas ce qui se passe sous le brouillard de guerre
  const vis = f.vis;
  const vw = f.visW;
  const seen = (x: number, z: number) => {
    if (ui.spectator || !ui.fog || !vis) return true;
    const cx = Math.min(vw - 1, Math.max(0, (x / 4) | 0));
    const cz = Math.min(vw - 1, Math.max(0, (z / 4) | 0));
    return (vis[cz * vw + cx] & 1) !== 0;
  };
  const fx = sc.entities?.effects; // absent en mode sans rendu
  const units = gc.data!.units;
  arkSound.update(f, TILE, (k) => units[k]?.key === "ark", near, pan, seen, ARK_SINK);
  // événements des ticks joués sans image (rattrapage, vitesse accélérée), puis ceux de l'image
  const nExtra = extra ? (extra.length / 5) | 0 : 0;
  let noSkimShown = false;
  let partShown = "";
  for (let i = 0, o = 0, n = nExtra + f.nEvents; i < n; i++, o += 5) {
    if (i === nExtra) o = f.eventOff;
    const src: ArrayLike<number> = i < nExtra ? extra! : b;
    const [type, a, c, d, e] = [src[o], src[o + 1], src[o + 2], src[o + 3], src[o + 4]];
    switch (type) {
      case EV.EXPLOSION: {
        const x = a / TILE;
        const z = c / TILE;
        // genre (bits 0-7) et puissance (dégâts ou points de vie détruits, bits 8 et suivants) ; rayon (bits 0-15 de d)
        // et hauteur d'une explosion en vol (bits 16 et suivants)
        const kind = e & 0xff;
        const r = explosionRadius(d);
        if (seen(x, z) || kind === 3) {
          sc.entities?.addExplosion(x, z, r, kind, explosionHeight(d));
          sfx.explosion(r, kind, near(x, z), pan(x, z), e >>> 8);
        }
        break;
      }
      case EV.BEAM: {
        const x0 = a / TILE, z0 = c / TILE, x1 = d / TILE, z1 = e / TILE;
        const y0 = groundHeight(gc.map!, x0, z0) + 1.2;
        const y1 = groundHeight(gc.map!, x1, z1) + 0.5;
        if (!seen(x0, z0) && !seen(x1, z1)) break;
        sc.entities?.addBeam(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), 0xff4040, 0.12);
        fx?.sparks(x1, y1, z1, [4, 0.8, 0.6], 4);
        sfx.strike(Math.max(near(x0, z0), near(x1, z1)), pan(x1, z1));
        break;
      }
      case EV.FIRE: {
        const w = gc.data!.weapons[a];
        // morsure : notée pour l'animation du mordeur (le Béhémoth ne frappe des faux que sur ses griffes, pas sur
        // ses dards : render/meleeStrike.ts) ; seul un mordeur visible s'en sert
        if (w?.proj === PROJ_BITE) sc.entities?.addMelee(a, e, c / TILE, d / TILE, tick);
        // tir (au tireur ; morsure : au point mordu) : rien à entendre sous le brouillard
        if (!seen(c / TILE, d / TILE)) break;
        // (corps-à-corps de la Souche : mandibules d'insecte, voir weaponSounds)
        if (w) sfx.fire(weaponSounds(gc.data!)[a], near(c / TILE, d / TILE), pan(c / TILE, d / TILE));
        // morsure (proj 12) : pas de projectile, un éclat au point mordu ; griffes qui balaient une zone (Béhémoth) :
        // le sol est fauché sur tout le rayon du coup
        // onde du disrupteur des Anciens : elle part du tireur (legataires/disrupteur.rs)
        if (w?.onde) fx?.disrupt(c / TILE, d / TILE, w.aoe / TILE);
        if (w?.proj === PROJ_BITE) {
          const x = c / TILE;
          const z = d / TILE;
          fx?.bite(x, groundHeight(gc.map!, x, z) + 0.4, z, w.dmg > 60 ? 1.6 : w.dmg > 20 ? 1.2 : 0.8);
          if (w.aoe > 0) fx?.clawSweep(x, z, w.aoe / TILE);
        }
        break;
      }
      case EV.BUILT:
        if (a === ui.me) {
          sfx.built();
          // tapis, bras, murs et poteaux : trop nombreux pour le journal
          // (x, y : coin de l'emprise, en cases) ; tick 0 : bâtiments posés au départ, pas des chantiers
          const bd = gc.data!.buildings[c];
          if (bd && tick > 0 && !JOURNAL_QUIET.has(bd.cls)) note(gc, { kind: "built", tick, x: d + bd.w / 2, z: e + bd.h / 2, sub: c });
        }
        break;
      case EV.ATTACKED:
        if (a === ui.me) {
          const cmd = (e & ATTACKED_COMMANDER) !== 0;
          note(gc, { kind: cmd ? "cmdAttack" : "attack", tick, x: c / TILE, z: d / TILE });
          onAttacked(gc, c / TILE, d / TILE, cmd);
          alertPing(gc, "attack", c / TILE, d / TILE, tick);
          // musique de combat (audio/music.ts : deux attaques en 15 s, retour au calme 45 s après la dernière)
          musicAttacked(performance.now());
        } else if ((e & ATTACKED_HOME) !== 0 && myTeam >= 0 && !ui.spectator && f.players[a]?.team === myTeam) {
          // un allié n'est « attaqué » que chez lui : ses troupes touchées loin de ses bâtiments, c'est lui qui attaque
          onAllyAttacked(gc, a, tick, c / TILE, d / TILE);
          alertPing(gc, "ally", c / TILE, d / TILE, tick);
        }
        break;
      case EV.MACHINE_STALLED:
        // fabricant à l'arrêt faute d'ingrédient depuis 30 s : journal seulement (pas de message)
        if (a === ui.me) note(gc, { kind: "machineStalled", tick, x: c / TILE, z: d / TILE, sub: e & 0xffff, item: e >>> 16 });
        break;
      case EV.FUEL_DRY:
        // générateur à sec : journal seulement, pas de message à l'écran (seule « Énergie insuffisante » s'affiche :
        // energyAlerts.ts ; plus d'alerte « moins d'une minute de combustible » depuis le 15 décembre 2026)
        if (a === ui.me) note(gc, { kind: "fuelDry", tick, x: c / TILE, z: d / TILE, sub: e });
        break;
      case EV.ORE_EMPTY:
        // gisement de minerai vidé (son extracteur s'arrête) ou presque vide (e : indice | ORE_LOW_FLAG, 15 % restants) ;
        // message à l'écran, journal et annonce vocale (au plus une par minute) ; sim gisements.rs
        if (a === ui.me) {
          const low = (e & ORE_LOW_FLAG) !== 0;
          const kind = gc.map?.spots[e & ~ORE_LOW_FLAG]?.kind ?? -1;
          note(gc, { kind: low ? "oreLow" : "oreEmpty", tick, x: c / TILE, z: d / TILE, item: kind });
          const name = (gc.data?.items[kind]?.name ?? "minerai").toLowerCase();
          const at = { x: c / TILE, z: d / TILE };
          if (low) pushMessage(`Gisement presque épuisé (${name}) : préparez-en un autre, ou creusez plus profond (Forage profond)`, "info", at);
          else {
            pushMessage(`Gisement épuisé (${name}) : son extracteur s'arrête. Ouvrez-en un autre, ou creusez plus profond (Forage profond)`, "alert", at);
            alertPing(gc, "ore", at.x, at.z, tick);
          }
          const now = performance.now();
          if (now - gc.lastOreVoice > 60000) {
            gc.lastOreVoice = now;
            say(low ? "gisementBas" : "gisement");
          }
        }
        break;
      case EV.WELL_FLOOR:
        // puits d'hydrocarbure au plancher : journal seulement, pas de message à l'écran
        if (a === ui.me) note(gc, { kind: "wellFloor", tick, x: c / TILE, z: d / TILE });
        break;
      case EV.EPPZ:
        // EPPZ capturé dans une ruine des Anciens
        if (a === ui.me || seen(c / TILE, d / TILE)) note(gc, { kind: "eppz", tick, x: c / TILE, z: d / TILE, who: a });
        if (a === ui.me) {
          pushMessage("EPPZ capturé ! Posez un socle à EPPZ (Énergie) : 25 000 kW sans combustible", "good");
          sfx.research();
        } else if (seen(c / TILE, d / TILE)) pushMessage(`${ui.names[a] ?? "Un joueur"} a capturé un EPPZ`, "alert");
        break;
      case EV.TAMED:
        if (seen(c / TILE, d / TILE)) fx?.tamed(c / TILE, d / TILE, new THREE.Color(ownerColor(a, gc.frame!.players)));
        // nid de mordeurs apprivoisé par une Reine de la Souche
        if (a === ui.me) {
          note(gc, { kind: "tamed", tick, x: c / TILE, z: d / TILE });
          pushMessage("Nid apprivoisé : il est greffé à votre essaim et fait naître des mordeurs pour vous", "good");
          sfx.research();
        } else if (seen(c / TILE, d / TILE)) pushMessage(`${ui.names[a] ?? "Un joueur"} a apprivoisé un nid de mordeurs`, "alert");
        break;
      case EV.NO_DEPOT:
        // livraison de la soute : aucun de nos dépôts n'a de place pour cet objet
        if (a === ui.me) {
          pushMessage(`Livraison impossible : ${ui.race === RACE_TRANSH ? "aucune de vos soutes" : "aucun de vos dépôts"} n'a de place pour ${gc.data!.items[e]?.name.toLowerCase() ?? "cet objet"} (il reste dans la soute)`, "alert");
          sfx.error();
        }
        break;
      case EV.PACKING: {
        // chenillard des Transhumants qui se déploie ou se replie : bruit des vérins, s'il est vu
        const x = a / TILE;
        const z = c / TILE;
        if (gc.data!.units[d]?.race === RACE_TRANSH && seen(x, z)) sfx.deploy(near(x, z) * 0.85, pan(x, z), e >> 8 === 2);
        break;
      }
      case EV.DEPLOY_FAILED:
        // Reine de la Souche hors de son terreau, ou chenillard des Transhumants qui n'a pas trouvé la
        // place de se déployer
        if (a === ui.me && gc.data!.units[e]?.key === "queen") {
          pushMessage("La Reine ne s'enracine que sur votre terreau", "alert");
          sfx.error();
        } else if (a === ui.me) {
          const u = gc.data!.units[e];
          const drill = (u?.deploys ?? -1) >= 0 && gc.data!.buildings[u.deploys].deposit !== 0;
          const camp = (u?.deploys ?? -1) >= 0 && CAMP_MODULES.has(gc.data!.buildings[u.deploys].key);
          const why = drill ? " (une foreuse se déploie sur un gisement, à 3 cases au plus)" : camp ? " (collé au camp d'une Arche déployée, terrain plat et libre)" : " (terrain plat et libre, hors de l'eau)";
          pushMessage(`${u?.name ?? "Chenillard"} : pas la place de se déployer ici${why}`, "alert");
          sfx.error();
        }
        break;
      case EV.CITE_NO_LAND:
        if (a === ui.me) {
          pushMessage("Cité : pas la place de se poser ici (6 × 6 cases libres sous elle). Elle reste en vol", "alert");
          sfx.error();
        }
        break;
      case EV.CITE_NO_LIFT:
        if (a === ui.me) {
          pushMessage(`Cité : décoller demande ${e} d'énergie. Elle reste posée`, "alert");
          sfx.error();
        }
        break;
      case EV.CITE_FORCED_LAND:
        if (a === ui.me) pushMessage("Cité : la réserve d'énergie ne paie plus le vol. Elle va se poser à la place libre la plus proche", "alert", { x: c / TILE, z: d / TILE });
        break;
      case EV.CITE_SLOT_LOST:
        // [joueur, x, y, bâtiment] : bâtiment de dalle détruit (la dalle redevient vide)
        if (a === ui.me) {
          pushMessage(`Cité : bâtiment de dalle détruit (${SLOT_KINDS.find((k) => k.kind === e)?.name ?? "bâtiment"}). La dalle est vide`, "alert", { x: c / TILE, z: d / TILE });
          sfx.error();
        }
        break;
      case EV.PART: {
        // [unité, composant | joueur << 8 | retour en service << 16 | type d'unité << 17, x, y] : composants d'une grande unité, la
        // nôtre ou une ennemie en vue ; un même texte une seule fois par image (plusieurs canons détruits d'un coup)
        const t = partsOf(gc.data!, c >>> 17);
        const owner = (c >> 8) & 0xff;
        const own = owner === ui.me;
        if (!t || ui.me < 0 || (!own && (gc.teamOf(owner) === gc.teamOf(ui.me) || !seen(d / TILE, e / TILE)))) break;
        const k = c & 0xff;
        const back = ((c >>> 16) & 1) === 1;
        // (l'image porte l'état d'après ; ce que visaient nos tirs est encore dans la précédente)
        const view = frameMods(f).get(a >>> 0);
        const text = partNews(t, k, view?.down ?? 0, view?.mods, back, own, sc.entities?.modViews.get(a >>> 0)?.aim === t.codes[k]);
        if (!text || text === partShown) break;
        partShown = text;
        pushMessage(text, own && !back ? "alert" : "good", { x: d / TILE, z: e / TILE });
        if (own && !back) sfx.error();
        break;
      }
      case EV.DEBRIS:
        // [joueur, x, y, secondes] : reconstruction refusée sur des décombres
        if (a === ui.me) {
          pushMessage(`Décombres d'un bâtiment détruit : reconstruction possible dans ${e} s`, "alert", { x: c / TILE, z: d / TILE });
          sfx.error();
        }
        break;
      case EV.L_RELAY_BLOCKED:
        // [joueur, x, y, bâtiment] : le collecteur n'a pas pu poser le relai (ou la tourelle de garde) à cet endroit
        if (a === ui.me) {
          const garde = ui.data?.buildings[e]?.key === "l_garde";
          pushMessage(garde ? "Tourelle de garde impossible ici : recherche Tourelles de garde, terre ferme et libre, 2 × 2 cases" : "Relai impossible ici : terre ferme et libre, 2 × 2 cases", "alert", { x: c / TILE, z: d / TILE });
          sfx.error();
        }
        break;
      case EV.L_OUTPOST_BLOCKED:
        // [joueur, x, y, raison] : fondation refusée (0 place prise, 1 trois avant-postes déjà, 2 recherche manquante)
        if (a === ui.me) {
          pushMessage(e === 1 ? "Avant-poste : trois au plus. Le vaisseau de colonisation attend" : e === 2 ? "Avant-poste : il faut la recherche Avant-postes" : "Avant-poste impossible ici : terre ferme et libre, 4 × 4 cases", "alert", { x: c / TILE, z: d / TILE });
          sfx.error();
        }
        break;
      case EV.L_OUTPOST:
        // [joueur, x, y, bâtiment] : le vaisseau de colonisation s'est posé, le chantier de l'avant-poste commence
        if (a === ui.me) pushMessage("Avant-poste fondé : son chantier se monte seul en 60 s", "info", { x: c / TILE, z: d / TILE });
        break;
      case EV.L_NO_SKIM:
        // [joueur, unité, x, y] : un vaisseau n'a pas pu descendre (un seul message par image, même pour un groupe)
        if (a === ui.me && !noSkimShown) {
          noSkimShown = true;
          pushMessage("Raser le sol : impossible ici (relief, bâtiment ou autre obstacle). L'unité reste en vol", "alert", { x: d / TILE, z: e / TILE });
          sfx.error();
        }
        break;
      case EV.CITE_DISCHARGE:
        // [joueur, x, y, dégâts] : décharge de la Cité (le rayon est dessiné par EV.BEAM)
        if (a === ui.me) pushMessage(`Décharge de la Cité : ${e} dégâts sur 3 cases`, "good", { x: c / TILE, z: d / TILE });
        break;
      case EV.ARTEFACT_SEEN:
        if (a === ui.me) {
          pushMessage("Artefact repéré : clic droit dessus avec une navette de recherche pour l'étudier (80 s)", "info", { x: c / TILE, z: d / TILE });
          sfx.confirm();
        }
        break;
      case EV.ARTEFACT:
        if (a === ui.me) {
          pushMessage("Artefact étudié : avance de recherche (1 500 énergie) et +3 % d'énergie au cœur de la Cité", "good", { x: c / TILE, z: d / TILE });
          sfx.confirm();
          say("artefact");
        }
        break;
      case EV.ANCHOR_FAILED:
        if (a === ui.me) {
          pushMessage("Arche : pas la place de se déployer ici (4 × 4 cases libres et plates sous elle)", "alert");
          sfx.error();
        }
        break;
      case EV.MOD_DONE:
        // Transhumants : amélioration installée
        if (a === ui.me) {
          const m = gc.data!.mods[c];
          note(gc, { kind: "modDone", tick, x: d / TILE, z: e / TILE, sub: c });
          pushMessage(`${m?.name ?? "Amélioration"} : installation terminée (${gc.data!.units[m?.host]?.name ?? "unité"})`, "good");
          sfx.research();
          sc.addMarker(d / TILE, e / TILE, 0xffb547);
        }
        break;
      case EV.REPAIRED:
        // Transhumants : unité réparée par l'atelier (une amélioration perdue, une fois sur deux)
        if (a === ui.me) {
          const u = gc.data!.units[e & 0xffff];
          const lost = e >>> 16 ? gc.data!.mods[e >>> 16] : undefined;
          pushMessage(`${u?.name ?? "Unité"} réparée${lost ? ` : ${lost.name} perdu à la réparation` : " avec toutes ses améliorations"}`, lost ? "info" : "good");
          sc.addMarker(c / TILE, d / TILE, 0x6fe3ff);
        }
        break;
      case EV.TURRET_LOST:
        if (a === ui.me) {
          pushMessage(`${gc.data!.units[e]?.name ?? "Tourelle"} détruite : l'Arche la reconstruit (30 s)`, "alert", { x: c / TILE, z: d / TILE });
          gc.alertPos = { x: c / TILE, z: d / TILE };
        }
        break;
      case EV.CAR_LOST:
        if (a === ui.me) {
          const m = gc.data!.mods[e];
          pushMessage(`Remorque détruite : ${m?.name ?? "amélioration"} hors service, l'Arche la reconstruit (45 s)`, "alert", { x: c / TILE, z: d / TILE });
          gc.alertPos = { x: c / TILE, z: d / TILE };
        }
        break;
      case EV.ARK_BOOST:
        if (seen(a / TILE, c / TILE)) fx?.sparks(a / TILE, groundHeight(gc.map!, a / TILE, c / TILE) + 1.2, c / TILE, [3, 1.6, 0.4], 14);
        if (d === ui.me) sfx.confirm();
        break;
      case EV.SHARDS:
        // nid détruit : fragments d'énergie gagnés
        if (a === ui.me) {
          note(gc, { kind: "shards", tick, n: e });
          pushMessage(`Nid détruit : ${e} fragment${e > 1 ? "s" : ""} d'énergie récupéré${e > 1 ? "s" : ""} (surcadençage des machines, dans leur fiche)`, "info");
          sfx.confirm();
        }
        break;
      case EV.FACTORY_STARVED:
        // usine à l'arrêt faute de composants (au plus une annonce toutes les 30 s)
        if (a === ui.me) note(gc, { kind: "factoryStalled", tick, x: c / TILE, z: d / TILE, item: e });
        if (a === ui.me && performance.now() - gc.lastStarveAlert > 30000) {
          gc.lastStarveAlert = performance.now();
          const item = gc.data!.items[e]?.name ?? "?";
          pushMessage(ui.race === RACE_TRANSH ? `Atelier à l'arrêt, composant manquant : ${item} (aucune soute à moins de 30 cases n'en a)` : `Usine à l'arrêt, composant manquant : ${item} (collez un dépôt à l'usine ou amenez un tapis)`, "alert", { x: c / TILE, z: d / TILE });
          gc.alertPos = { x: c / TILE, z: d / TILE };
        }
        break;
      case EV.RESEARCH:
        if (a === ui.me) {
          note(gc, { kind: "research", tick, sub: c });
          sfx.research();
          say("recherche");
          pushMessage(`Recherche terminée : ${gc.data!.techs[c].name}`, "good");
        }
        break;
      case EV.NUKE: {
        // (c, d : point visé) ; ping : missile ennemi qui vise un lieu que l'on voit (rien de caché n'est révélé)
        const enemy = myTeam >= 0 && !ui.spectator && f.players[a]?.team !== myTeam;
        note(gc, { kind: "nuke", tick, x: c / TILE, z: d / TILE, who: a });
        sfx.nuke();
        if (enemy) say("missile");
        pushMessage(a === ui.me ? "Missile stratégique lancé" : "ALERTE : missile stratégique ennemi lancé !", "alert", a === ui.me || seen(c / TILE, d / TILE) ? { x: c / TILE, z: d / TILE } : undefined);
        gc.alertPos = { x: c / TILE, z: d / TILE };
        if (enemy && seen(c / TILE, d / TILE)) alertPing(gc, "nuke", c / TILE, d / TILE, tick);
        break;
      }
      case EV.ORBITAL:
        note(gc, { kind: "orbital", tick, who: a });
        if (myTeam >= 0 && !ui.spectator && f.players[a]?.team !== myTeam) say("orbitale");
        pushMessage(a === ui.me ? "Frappe orbitale en cours" : "ALERTE : frappe orbitale !", "alert");
        break;
      case EV.ELIMINATED:
        note(gc, { kind: "eliminated", tick, who: a });
        pushMessage(`${ui.names[a] ?? "Joueur"} est éliminé`, a === ui.me ? "alert" : "info");
        break;
      case EV.HATCH: {
        // éclosion d'un œuf de la Souche : sa coque vide se fane sur place, l'organisme en sort
        const x = a / TILE, z = c / TILE;
        const egg = d & 0xff;
        if (seen(x, z)) {
          sc.entities?.addHatch(x, z, egg, e & 0xff, (((e >> 8) & 0xffff) * Math.PI * 2) / 65536, f.tick);
          fx?.hatch(x, groundHeight(gc.map!, x, z), z, Math.max(0.7, (gc.data!.units[egg]?.radius ?? 60) / 60));
          sfx.hatch(near(x, z), pan(x, z));
        }
        break;
      }
      case EV.UNIT_OUT:
        // une unité sort de sa source (usine, couveuse, transport…) : elle part du fond et suit son chemin de sortie
        if (seen(d / TILE, e / TILE)) sc.entities?.addEmerge(a, c, d, e, f.tick);
        break;
      case EV.UNIT_IN:
        // une unité monte à bord : on la dessine encore jusqu'au fond du transport
        if (seen(d / TILE, e / TILE)) sc.entities?.addBoard(a, c, d, e, f.tick);
        break;
      case EV.ACID: {
        // flaque d'acide de la Souche : nappe au sol pour toute sa durée
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) fx?.acid(x, z, d / TILE, (e >>> 8) / 20);
        break;
      }
      case EV.ADAPTED:
        if (a === ui.me) {
          pushMessage(`Caractère acquis : toute l'espèce subit 20 % de dégâts en moins (${ADAPT_FAMILIES[c] ?? "?"})`, "good");
          sfx.confirm();
        }
        break;
      case EV.COCOON: {
        // cocon mûr : il crève en gerbe, le Béhémoth en sort en grandissant
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) {
          sc.entities?.addBirth(x, z, f.tick);
          fx?.hatch(x, groundHeight(gc.map!, x, z) + 1, z, 7, true);
          fx?.warp(x, z);
          sfx.hatch(near(x, z), pan(x, z));
        }
        if ((e & 0xff) === ui.me || seen(x, z)) note(gc, { kind: "behemoth", tick, x, z, who: e & 0xff });
        pushMessage((e & 0xff) === ui.me ? "Le cocon s'est ouvert : un Béhémoth est né" : "Un Béhémoth vient de naître", (e & 0xff) === ui.me ? "good" : "alert", (e & 0xff) === ui.me || seen(x, z) ? { x, z } : undefined);
        gc.alertPos = { x, z };
        break;
      }
      case EV.LINK_FAILED:
        // ajout d'un train (drone de fret, train blindé) refusé, ou train acheté qu'aucune voie ne relie à sa gare d'arrivée
        if (a !== ui.me) break;
        pushMessage(linkFailText(c, d, e, (i) => gc.data!.items[i]?.name, gc.data!.depot?.near), "alert");
        sfx.error();
        break;
      case EV.MORPH_REFUSED: {
        // métamorphose refusée : hors du terreau, sans la recherche de la forme supérieure, ou pas assez vétéran
        if (a !== ui.me) break;
        const u = gc.data!.units[e];
        const to = gc.data!.units[u?.evolves ?? -1];
        const who = d > 1 ? `${d} organismes` : (u?.name ?? "Cet organisme");
        if (c === 3) pushMessage(`Métamorphose : ${who} ${d > 1 ? "ne sont pas" : "n'est pas"} assez vétéran${d > 1 ? "s" : ""} (vétérance ${u?.morphLevel ?? 1} exigée pour devenir ${to?.name ?? "sa forme supérieure"})`, "alert");
        else if (c === 2) pushMessage(`Métamorphose : il faut d'abord la recherche ${gc.data!.techs[to?.tech ?? -1]?.name ?? "de sa forme supérieure"}`, "alert");
        else if (c === 1) pushMessage(`Métamorphose seulement sur votre terreau : ${who} ${d > 1 ? "sont" : "est"} hors du terreau`, "alert");
        else pushMessage(`${u?.name ?? "Cet organisme"} n'a pas de forme supérieure`, "alert");
        sfx.error();
        break;
      }
      case EV.EMERGE: {
        // chrysalide éclose : sa coque s'ouvre et se fane, la forme supérieure en sort en grandissant
        const x = a / TILE, z = c / TILE;
        const kind = d & 0xff, to = (d >> 8) & 0xff, owner = e & 0xff;
        if (seen(x, z)) {
          sc.entities?.addHatch(x, z, kind, owner, (((e >> 8) & 0xffff) * Math.PI * 2) / 65536, f.tick);
          fx?.hatch(x, groundHeight(gc.map!, x, z), z, Math.max(1, (gc.data!.units[kind]?.radius ?? 150) / 60), true);
          sfx.hatch(near(x, z), pan(x, z));
        }
        if (owner === ui.me) pushMessage(`Métamorphose achevée : ${gc.data!.units[to]?.name ?? "un organisme"} est sorti de sa chrysalide`, "good");
        break;
      }
      case EV.FUSE_REFUSED:
        // fusion en Chimère refusée : recherche, nombre, vétérance, terreau
        if (a !== ui.me) break;
        pushMessage(fuseRefusalText(gc.data!, c, d, e), "alert");
        sfx.error();
        break;
      case EV.CHIMERA: {
        // fusion en Chimère : le cocon se forme (les sacrifiés s'y dissolvent), la Chimère en sort (le cocon crève en
        // gerbe, elle sort en grandissant et rugit), ou le rassemblement est abandonné
        const x = a / TILE, z = c / TILE;
        const phase = d & 15, n = (d >> 4) & 7, owner = e & 0xff;
        const mine = owner === ui.me;
        if (phase === CHIMERA_PHASE.COCOON) {
          if (seen(x, z)) {
            fx?.hatch(x, groundHeight(gc.map!, x, z) + 0.6, z, 5, true);
            sfx.hatch(near(x, z), pan(x, z));
          }
          if (mine) pushMessage(`Fusion : ${n} organismes se fondent dans un cocon`, "good");
        } else if (phase === CHIMERA_PHASE.BORN) {
          if (seen(x, z)) {
            sc.entities?.addHatch(x, z, gc.data!.chimera?.cocoon ?? -1, owner, (((e >> 8) & 0xffff) * Math.PI * 2) / 65536, f.tick);
            fx?.hatch(x, groundHeight(gc.map!, x, z) + 1, z, 8, true);
            fx?.hatch(x, groundHeight(gc.map!, x, z) + 0.3, z, 5, true);
            fx?.warp(x, z);
            sfx.hatch(near(x, z), pan(x, z));
            sfx.roar(near(x, z), pan(x, z));
          }
          if (mine || seen(x, z)) note(gc, { kind: "chimera", tick, x, z, who: owner });
          pushMessage(mine ? "Le cocon s'est ouvert : une Chimère est née" : "Une Chimère ennemie vient de naître", mine ? "good" : "alert", mine || seen(x, z) ? { x, z } : undefined);
          gc.alertPos = { x, z };
        } else if (mine) pushMessage(`Fusion abandonnée : il ne reste que ${n} organisme${n > 1 ? "s" : ""} au rendez-vous`, "alert");
        break;
      }
      case EV.SACRIFICE: {
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) {
          fx?.hatch(x, groundHeight(gc.map!, x, z), z, Math.max(1, (gc.data!.units[d]?.radius ?? 90) / 70), true);
          sfx.hatch(near(x, z), pan(x, z));
        }
        break;
      }
      case EV.WATER: {
        // Souche : besoin en eau au-dessus de l'apport (au plus une annonce par minute), puis organismes qui se
        // dessèchent (au plus toutes les 30 s) ; le lieu est un puits ou une graine-mère
        if (d !== ui.me) break;
        const x = a / TILE, z = c / TILE;
        const now = performance.now();
        if (e === 1) {
          note(gc, { kind: "drying", tick, x, z });
          if (now - gc.lastDryAlert > 30000) {
            gc.lastDryAlert = now;
            say("dessechement");
            pushMessage("Nos organismes se dessèchent : plus d'eau dans les réseaux (creusez des forages, construisez des puits, ou pondez moins)", "alert", { x, z });
            gc.alertPos = { x, z };
          }
        } else if (now - gc.lastWaterAlert > 60000) {
          gc.lastWaterAlert = now;
          note(gc, { kind: "water", tick, x, z });
          say("eau");
          pushMessage("Eau insuffisante : vos organismes boivent plus que l'apport, creusez des forages et construisez des puits", "alert", { x, z });
          gc.alertPos = { x, z };
        }
        break;
      }
      case EV.TERRAFORMED:
        if (e === ui.me) {
          gc.alertPos = { x: a / TILE, z: c / TILE };
          pushMessage("Terraformation achevée : tout est prairie autour du terraformeur", "good", { x: a / TILE, z: c / TILE });
        }
        break;
      case EV.GRAZE:
        if (seen(a / TILE, c / TILE)) fx?.graze(a / TILE, c / TILE);
        break;
      case EV.SPENT:
        // organes épuisés : une annonce groupée, au plus toutes les 8 s
        if (e === ui.me) {
          note(gc, { kind: "spent", tick, x: a / TILE, z: c / TILE, sub: d });
          gc.spent.set(d, (gc.spent.get(d) ?? 0) + 1);
          gc.alertPos = { x: a / TILE, z: c / TILE };
          if (!gc.spentTimer) {
            gc.spentTimer = window.setTimeout(() => {
              const list = [...gc.spent].map(([, n]) => `${n} frondaison${n > 1 ? "s" : ""} lente${n > 1 ? "s" : ""}`).join(", ");
              pushMessage(`${list} : l'herbe est loin, étendez votre réseau (Espace pour y aller)`, "alert");
              gc.spent.clear();
              gc.spentTimer = 0;
            }, 1500);
          }
        }
        break;
      case EV.DIGEST: {
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) fx?.digest(x, z, (d & 0xffff) + 1, ((d >>> 16) & 0xffff) + 1);
        break;
      }
      case EV.WORM: {
        // ver des dunes (sim/src/ver.rs) : présage, frappe, plongée, mort ; d : phase | rayon (cases) << 4 | durée << 12,
        // e : joueurs alertés (présage) ou tueur (mort)
        const x = a / TILE, z = c / TILE;
        const phase = d & 15, r = (d >> 4) & 0xff, len = d >>> 12;
        const mine = ui.me >= 0 && ((e >>> ui.me) & 1) !== 0;
        if (phase === WORM_PHASE.WARN) {
          if (seen(x, z) || mine) sc.entities?.addSandSign(x, z, r, tick, tick + len);
          if (mine) {
            note(gc, { kind: "worm", tick, x, z });
            gc.alertPos = { x, z };
            const k = keyOf("alert");
            pushMessage(`Le sable tremble : un ver des dunes va surgir sous vos unités. Immobilisez-les ou sortez-les du cercle${k ? ` (${k} pour y aller)` : ""}`, "alert", { x, z });
            alertPing(gc, "worm", x, z, tick);
            sfx.error();
            if (performance.now() - gc.lastWormVoice > 20000) {
              gc.lastWormVoice = performance.now();
              say("ver");
            }
          }
        } else if (phase === WORM_PHASE.STRIKE || phase === WORM_PHASE.DIVE) {
          if (seen(x, z)) {
            fx?.sandBurst(x, z, r, phase === WORM_PHASE.STRIKE ? 1 : 0.6);
            if (phase === WORM_PHASE.STRIKE) sfx.explosion(r, 2, near(x, z), pan(x, z), 1500);
          }
        } else if (phase === WORM_PHASE.CALM) {
          sc.entities?.calmSandSign(x, z);
          if (mine) pushMessage("Le sable se calme : le ver guette sous vos unités immobiles, il surgira si elles bougent", "info");
        } else if (phase === WORM_PHASE.DEATH && mine) {
          note(gc, { kind: "wormKilled", tick, x, z, n: len });
          pushMessage(`Ver des dunes abattu : ${len} fragments d'énergie récupérés (surcadençage des machines, dans leur fiche)`, "good");
          sfx.confirm();
        }
        break;
      }
      case EV.HORDE_RETREAT: {
        // horde de la faune qui rentre à son nid, assez repue ou trop décimée (sim/src/repli.rs)
        // (a, c : centre de la horde ; d : joueur attaqué ; e : bâtiments abattus | unités tuées << 16)
        if (d === ui.me) {
          const razed = e & 0xffff, killed = e >>> 16;
          const what = [razed ? `${razed} bâtiment${razed > 1 ? "s" : ""}` : "", killed ? `${killed} unité${killed > 1 ? "s" : ""}` : ""].filter(Boolean).join(" et ");
          pushMessage(`La horde se replie vers son nid${what ? ` après avoir détruit ${what}` : ""} : la faune vous laisse en paix un moment`, "info", { x: a / TILE, z: c / TILE });
        }
        break;
      }
      case EV.INVASION: {
        // invasion de tripodes (sim/src/invasion.rs) : annonce, impact, départ, tripode abattu, invasion repoussée ;
        // d : phase | rayon de la zone (cases) << 4 | durée << 12 ; e : joueurs qui ont des unités dans la zone, ou tueur
        const x = a / TILE, z = c / TILE;
        const phase = d & 15, r = (d >> 4) & 0xff, len = d >>> 12;
        const mine = ui.me >= 0 && ((e >>> ui.me) & 1) !== 0;
        if (phase === INVASION_PHASE.FALL) {
          // (la boule de feu se voit de loin : on la montre partout)
          sc.entities?.addPodFall(x, z, r, tick, tick + len);
          if (mine) {
            note(gc, { kind: "invasion", tick, x, z });
            gc.alertPos = { x, z };
            const k = keyOf("alert");
            pushMessage(`Un cylindre tombe du ciel sur vos unités : des tripodes vont en sortir. Ils épargnent bâtiments et commandant, et repartent quand plus aucune unité n'est dans la zone${k ? ` (${k} pour y aller)` : ""}`, "alert", { x, z });
            alertPing(gc, "invasion", x, z, tick);
            sfx.alert();
            if (performance.now() - gc.lastInvasionVoice > 20000) {
              gc.lastInvasionVoice = performance.now();
              say("tripodes");
            }
          }
        } else if (phase === INVASION_PHASE.LAND) {
          if (seen(x, z)) {
            fx?.podImpact(x, z);
            sfx.explosion(6, 3, near(x, z), pan(x, z), 3000);
          }
        } else if (phase === INVASION_PHASE.DEATH && mine) {
          note(gc, { kind: "tripodKilled", tick, x, z, n: len });
          pushMessage(`Tripode abattu : ${len} fragments d'énergie récupérés (surcadençage des machines, dans leur fiche)`, "good");
          sfx.confirm();
        } else if (phase === INVASION_PHASE.REPELLED && mine) {
          pushMessage("Invasion repoussée : tous les tripodes sont abattus", "good");
        } else if (phase === INVASION_PHASE.CANCEL) {
          // invasions coupées par le menu d'administration pendant l'annonce : le cylindre ne tombe plus
          sc.entities?.removePodFall(x, z);
          if (mine) pushMessage("Invasion annulée : le cylindre ne tombera pas", "info");
        }
        break;
      }
      case EV.EMP: {
        // mine IEM qui saute (sim/src/mine.rs) : (x, y, rayon en cases, joueur de la mine)
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) {
          fx?.emp(x, z, d);
          sfx.explosion(1, 0, near(x, z), pan(x, z), 600);
        }
        if (e === ui.me) note(gc, { kind: "empMine", tick, x, z });
        break;
      }
      case EV.SHAPED_MINE: {
        // mine à charge creuse qui saute (sim/src/mine.rs) : l'explosion arrive par EV.EXPLOSION ; ici, le journal
        if (e === ui.me) note(gc, { kind: "shapedMine", tick, x: a / TILE, z: c / TILE });
        break;
      }
      case EV.SMOKE: {
        // fumigènes lancés (sim/src/guerilla.rs) : bouffée de départ ; le nuage lui-même vient de l'image (smokes)
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) {
          fx?.smokeBurst(x, z, d);
          sfx.explosion(0, 0, near(x, z) * 0.5, pan(x, z), 300);
        }
        break;
      }
      case EV.BURROW:
        // passage d'un terrier : la terre se soulève aux deux bouts
        if (seen(a / TILE, c / TILE)) fx?.dirt(a / TILE, c / TILE);
        if (seen(d / TILE, e / TILE)) fx?.dirt(d / TILE, e / TILE);
        break;
      case EV.UNIT_DIED: {
        const owner = e;
        // une vessie de la Souche crève en frappant : ce n'est pas une perte
        if (owner === ui.me && gc.data!.units[d]?.key !== "burster") note(gc, { kind: "unitLost", tick, x: a / TILE, z: c / TILE, sub: d });
        if (seen(a / TILE, c / TILE)) {
          const def = gc.data!.units[d];
          // une vessie ou un œuf de la Souche crève : la sève gicle, pas de débris
          if (def?.key === "burster") fx?.hatch(a / TILE, groundHeight(gc.map!, a / TILE, c / TILE), c / TILE, 2.6, true);
          else if (def?.egg) fx?.hatch(a / TILE, groundHeight(gc.map!, a / TILE, c / TILE), c / TILE, Math.max(0.7, def.radius / 60), true);
          else if (def && def.layer !== Layer.Sub) fx?.wreckage(a / TILE, c / TILE, Math.max(0.5, (def.radius * 2) / TILE), new THREE.Color(ownerColor(owner, gc.frame?.players)), false, flyHeight(def), !def.bio);
          // mort animée : effondrement, vrille, naufrage, tourelle arrachée (render/entities/deaths.ts)
          if (sc.entities) unitDied(sc.entities, f, a, c, d, owner);
        }
        void owner;
        break;
      }
      case EV.BUILDING_DIED:
        if (e === ui.me) note(gc, { kind: "buildingLost", tick, x: a / TILE, z: c / TILE, sub: d });
        if (seen(a / TILE, c / TILE)) {
          const def = gc.data!.buildings[d];
          if (def && def.cls !== BClass.Belt && def.cls !== BClass.Inserter) fx?.wreckage(a / TILE, c / TILE, Math.max(def.w, def.h), new THREE.Color(ownerColor(e, gc.frame?.players)), true, 0, def.race !== RACE_SOUCHE);
          if (sc.entities) buildingDied(sc.entities, f, a, c, d, e);
        }
        break;
      case EV.PROMOTED: {
        // montée en grade : éclat doré ; message pour nos unités (au plus un toutes les 5 s)
        const x = a / TILE, z = c / TILE;
        if (seen(x, z)) fx?.sparks(x, groundHeight(gc.map!, x, z) + 1.5, z, [3, 2.4, 0.6], 8);
        if (e === ui.me && performance.now() - gc.lastPromo > 5000) {
          gc.lastPromo = performance.now();
          pushMessage(`Unité promue : vétérance ${"★".repeat(d)}`, "good");
        }
        break;
      }
      case EV.LOOT: {
        // Transhumants : butin pris sur une victime détruite ; un message toutes les 3 s au plus
        if (d === ui.me) {
          sc.addMarker(a / TILE, c / TILE, 0xffc83c);
          gc.loot += e;
          if (!gc.lootTimer) {
            gc.lootTimer = window.setTimeout(() => {
              pushMessage(`Butin : ${gc.loot} objet${gc.loot > 1 ? "s" : ""} pris à l'ennemi, rapporté${gc.loot > 1 ? "s" : ""} à votre réserve la plus proche`, "good");
              gc.loot = 0;
              gc.lootTimer = 0;
            }, 3000);
          }
        }
        break;
      }
      case EV.GIFT: {
        // dons par portail : regroupés en un message par seconde
        if (d === ui.me || e === ui.me) {
          const k = `${d}:${e}`;
          gc.gifts.set(k, (gc.gifts.get(k) ?? 0) + 1);
          if (!gc.giftTimer) {
            gc.giftTimer = window.setTimeout(() => {
              for (const [key, n] of gc.gifts) {
                const [from, to] = key.split(":").map(Number);
                if (to === ui.me) note(gc, { kind: "gift", tick: gc.frame?.tick ?? 0, who: from, n });
                if (to === ui.me) pushMessage(`Renforts : ${n} unité${n > 1 ? "s" : ""} reçue${n > 1 ? "s" : ""} de ${ui.names[from] ?? "un allié"}`, "good");
                else pushMessage(`${n} unité${n > 1 ? "s" : ""} donnée${n > 1 ? "s" : ""} à ${ui.names[to] ?? "un allié"}`, "info");
              }
              gc.gifts.clear();
              gc.giftTimer = 0;
            }, 1000);
          }
        }
        break;
      }
      case EV.TELEPORT:
        if (seen(a / TILE, c / TILE) || seen(d / TILE, e / TILE)) sfx.teleport(Math.max(near(a / TILE, c / TILE), near(d / TILE, e / TILE)));
        if (seen(a / TILE, c / TILE)) fx?.warp(a / TILE, c / TILE);
        if (seen(d / TILE, e / TILE)) fx?.warp(d / TILE, e / TILE);
        break;
      case EV.INTERCEPT:
        sc.entities?.addBeam(new THREE.Vector3(a / TILE, groundHeight(gc.map!, a / TILE, c / TILE) + 2, c / TILE), new THREE.Vector3(d / TILE, 40, e / TILE), 0x80ffff, 0.6);
        pushMessage("Missile intercepté", "good");
        break;
      case EV.TAC_INTERCEPT: {
        // missile tactique abattu : trait de la défense (case x | case y << 16) au missile, éclat en l'air à sa hauteur
        const bx = (a & 0xffff) + 0.5;
        const bz = (a >>> 16) + 0.5;
        const mx = c / TILE;
        const mz = d / TILE;
        if (!seen(bx, bz) && !seen(mx, mz)) break;
        const h = 1 + e / TILE;
        const my = groundHeight(gc.map!, mx, mz) + h;
        sc.entities?.addBeam(new THREE.Vector3(bx, groundHeight(gc.map!, bx, bz) + 1.3, bz), new THREE.Vector3(mx, my, mz), 0x9fe8ff, 0.25);
        sc.entities?.addExplosion(mx, mz, 1.1, 0, h);
        fx?.sparks(mx, my, mz, [3.2, 2.2, 1], 8);
        sfx.explosion(1.1, 0, Math.max(near(bx, bz), near(mx, mz)), pan(mx, mz), 300);
        break;
      }
      case EV.SHIELD_HIT:
        // (a, c) : point où le tir entre dans la bulle ; (d, e) : son centre
        if (fx && sc.entities && seen(a / TILE, c / TILE)) {
          shieldHit(fx.shieldHits, f, gc.map!, sc.entities.teamColors, a, c, d, e);
          if (Math.random() < 0.4) fx.sparks(a / TILE, groundHeight(gc.map!, a / TILE, c / TILE) + 1, c / TILE, [1.2, 2.6, 4], 3);
        }
        break;
    }
  }
  void myTeam;
  // énergie insuffisante : annonce au passage sous la demande (au plus une fois par minute)
  const me = f.players[ui.me];
  if (me) {
    const low = me.powerUse > me.powerProd && me.powerUse > 0;
    if (low && !gc.powerWasLow) note(gc, { kind: "power", tick });
    const msg = energyMessage("power");
    if (msg && low && !gc.powerWasLow && performance.now() - gc.lastPowerAlert > 60000) {
      gc.lastPowerAlert = performance.now();
      say("energie");
      pushMessage(msg, "alert");
    }
    gc.powerWasLow = low;
  }
  syncJournal(gc);
}

/**
 * Un allié est attaqué chez lui (son événement d'attaque avec ATTACKED_HOME, au plus toutes les 2 s : un de ses
 * bâtiments, ou une de ses unités près de l'un d'eux ; pas ses troupes à l'assaut) : annonce vocale, message et journal, sauf
 * si une attaque d'allié a déjà été signalée sans interruption (délai de 30 s remis à zéro à chaque dégât).
 */
function onAllyAttacked(c: GameClient, who: number, tick: number, x: number, z: number): void {
  const now = performance.now();
  if (now - c.lastAllyHit > 30000) {
    note(c, { kind: "allyAttack", tick, x, z, who });
    const k = keyOf("alert");
    say("allie");
    pushMessage(`${ui.names[who] ?? "Un allié"} est attaqué${k ? ` (${k} pour y aller)` : ""}`, "info", { x, z });
    c.alertPos = { x, z };
  }
  c.lastAllyHit = now;
}

/** Bâtiments trop nombreux pour que leur fin de chantier aille au journal. */
const JOURNAL_QUIET = new Set<number>([BClass.Belt, BClass.Inserter, BClass.Router, BClass.Wall, BClass.Pylon, BClass.Rail, BClass.Pipe]);

/**
 * Attaque subie (événement de la simulation, au plus toutes les 2 s) : annonce vocale et message,
 * sauf si une attaque du même type a déjà été signalée sans interruption (délai remis à zéro à
 * chaque dégât : 20 s pour la base, 12 s pour le commandant).
 */
function onAttacked(c: GameClient, x: number, z: number, commander: boolean): void {
  const now = performance.now();
  if (commander) {
    if (now - c.lastCmdHit > 12000) {
      say("commandant");
      sfx.alert();
      pushMessage(["Le robot de commandement est attaqué !", "La Reine est attaquée !", "L'Arche est attaquée !", "La Cité est attaquée !"][ui.race] ?? "Votre commandant est attaqué !", "alert", { x, z });
      c.alertPos = { x, z };
    }
    c.lastCmdHit = now;
    return;
  }
  if (now - c.lastBaseHit > 20000) {
    const k = keyOf("alert");
    say("attaque");
    sfx.alert();
    pushMessage(k ? `Nous sommes attaqués (${k} pour y aller)` : "Nous sommes attaqués", "alert", { x, z });
    c.alertPos = { x, z };
  }
  c.lastBaseHit = now;
}
