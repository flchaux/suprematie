// Annonces vocales (voix générées avec ElevenLabs, voir assets/audio/LISEZMOI.md), une voix par race, chacune avec
// son traitement à la lecture :
// - Industriels : voix posée rendue robotique (modulation en anneau discrète, filtre en peigne court, bande resserrée) ;
// - Souche : voix chuchotée doublée en chœur (deux copies retardées qui ondulent, graves relevés) : la ruche parle ;
// - Transhumants : voix humaine passée par une radio de caravane (bande téléphonique, légère saturation, souffle
//   d'ouverture) ;
// - Anciens : voix grave et lente qui résonne comme sous une voûte (réverbération longue, graves relevés). Ils n'ont
//   que leurs propres lignes (artefact étudié) ; les autres prennent la voix des Industriels, avec son traitement.
// Une ligne qu'une race n'a pas prend la voix des Industriels. Une seule annonce à la fois ; une annonce identique
// déjà en cours est ignorée.
import commandantUrl from "../assets/audio/voix/commandant.mp3?url";
import attaqueUrl from "../assets/audio/voix/attaque.mp3?url";
import rechercheUrl from "../assets/audio/voix/recherche.mp3?url";
import energieUrl from "../assets/audio/voix/energie.mp3?url";
import eauUrl from "../assets/audio/voix/eau.mp3?url";
import dessechementUrl from "../assets/audio/voix/dessechement.mp3?url";
import verUrl from "../assets/audio/voix/ver.mp3?url";
import missileUrl from "../assets/audio/voix/missile.mp3?url";
import orbitaleUrl from "../assets/audio/voix/orbitale.mp3?url";
import gisementUrl from "../assets/audio/voix/gisement.mp3?url";
import gisementBasUrl from "../assets/audio/voix/gisement-bas.mp3?url";
import allieUrl from "../assets/audio/voix/allie.mp3?url";
import signalUrl from "../assets/audio/voix/signal.mp3?url";
import tripodesUrl from "../assets/audio/voix/tripodes.mp3?url";
import sCommandantUrl from "../assets/audio/voix/souche/commandant.mp3?url";
import sAttaqueUrl from "../assets/audio/voix/souche/attaque.mp3?url";
import sRechercheUrl from "../assets/audio/voix/souche/recherche.mp3?url";
import sEnergieUrl from "../assets/audio/voix/souche/energie.mp3?url";
import sEauUrl from "../assets/audio/voix/souche/eau.mp3?url";
import sDessechementUrl from "../assets/audio/voix/souche/dessechement.mp3?url";
import sVerUrl from "../assets/audio/voix/souche/ver.mp3?url";
import sMissileUrl from "../assets/audio/voix/souche/missile.mp3?url";
import sOrbitaleUrl from "../assets/audio/voix/souche/orbitale.mp3?url";
import sAllieUrl from "../assets/audio/voix/souche/allie.mp3?url";
import sSignalUrl from "../assets/audio/voix/souche/signal.mp3?url";
import sTripodesUrl from "../assets/audio/voix/souche/tripodes.mp3?url";
import tCommandantUrl from "../assets/audio/voix/transhumants/commandant.mp3?url";
import tAttaqueUrl from "../assets/audio/voix/transhumants/attaque.mp3?url";
import tRechercheUrl from "../assets/audio/voix/transhumants/recherche.mp3?url";
import tEnergieUrl from "../assets/audio/voix/transhumants/energie.mp3?url";
import tMissileUrl from "../assets/audio/voix/transhumants/missile.mp3?url";
import tOrbitaleUrl from "../assets/audio/voix/transhumants/orbitale.mp3?url";
import tAllieUrl from "../assets/audio/voix/transhumants/allie.mp3?url";
import tSignalUrl from "../assets/audio/voix/transhumants/signal.mp3?url";
import tTripodesUrl from "../assets/audio/voix/transhumants/tripodes.mp3?url";
import aArtefactUrl from "../assets/audio/voix/anciens/artefact.mp3?url";
import { audioContext, sfxVolume } from "./sound.ts";

export type Line =
  | "commandant"
  | "attaque"
  | "recherche"
  | "energie"
  | "eau"
  | "dessechement"
  | "ver"
  | "missile"
  | "orbitale"
  | "gisement"
  | "gisementBas"
  | "allie"
  | "signal"
  | "tripodes"
  | "artefact";

/** Voix des Industriels : toutes les lignes communes (et repli des autres races) ; pas celles propres à une race. */
const BASE: Partial<Record<Line, string>> = {
  commandant: commandantUrl, attaque: attaqueUrl, recherche: rechercheUrl, energie: energieUrl, eau: eauUrl, dessechement: dessechementUrl,
  ver: verUrl, missile: missileUrl, orbitale: orbitaleUrl, gisement: gisementUrl, gisementBas: gisementBasUrl, allie: allieUrl, signal: signalUrl, tripodes: tripodesUrl,
};
/**
 * Voix de chaque race (indice de race : Industriels, Souche, Transhumants, Anciens). La Souche n'extrait pas de
 * minerai (pas de gisement) ; le ver des dunes ignore les Transhumants, qui n'ont ni eau ni minerai qui s'épuise. Les
 * Anciens n'ont que l'annonce de leurs artefacts.
 */
const VOICES: Partial<Record<Line, string>>[] = [
  BASE,
  {
    commandant: sCommandantUrl, attaque: sAttaqueUrl, recherche: sRechercheUrl, energie: sEnergieUrl, eau: sEauUrl, dessechement: sDessechementUrl,
    ver: sVerUrl, missile: sMissileUrl, orbitale: sOrbitaleUrl, allie: sAllieUrl, signal: sSignalUrl, tripodes: sTripodesUrl,
  },
  {
    commandant: tCommandantUrl, attaque: tAttaqueUrl, recherche: tRechercheUrl, energie: tEnergieUrl,
    missile: tMissileUrl, orbitale: tOrbitaleUrl, allie: tAllieUrl, signal: tSignalUrl, tripodes: tTripodesUrl,
  },
  { artefact: aArtefactUrl },
];
/** Anciens : seules leurs propres lignes passent par leur traitement ; les autres gardent celui des Industriels. */
const ANCIENS = 3;

/** Fichier d'une annonce pour une race : sa voix, sinon celle des Industriels (aucun si la ligne est propre à une
 * autre race). */
export function voiceUrl(race: number, line: Line): string | undefined {
  return VOICES[race]?.[line] ?? BASE[line];
}

/** Traitement d'une annonce : celui de la race, sauf pour une ligne que les Anciens empruntent aux Industriels. */
export function voiceChainRace(race: number, line: Line): number {
  return race === ANCIENS && !VOICES[ANCIENS][line] ? 0 : race;
}

/** priorité : une annonce plus importante passe devant celles en attente */
const PRIORITY: Record<Line, number> = {
  commandant: 3, missile: 3, orbitale: 3, attaque: 2, ver: 2, tripodes: 2,
  dessechement: 1, energie: 1, eau: 1, gisement: 1, allie: 1, artefact: 1, gisementBas: 0, signal: 0, recherche: 0,
};

const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<void>>();
const chains = new Map<number, AudioNode>();
let busyUntil = 0;
let current: Line | null = null;
let pending: Line | null = null;
let enabled = true;
let race = 0;

export function setVoiceEnabled(on: boolean): void {
  enabled = on;
}
export function voiceEnabled(): boolean {
  return enabled;
}
/** Race du joueur (indice de race) : choisit la voix des annonces. */
export function setVoiceRace(r: number): void {
  race = r >= 0 && r < VOICES.length ? r : 0;
}

function load(c: AudioContext, url: string): Promise<void> {
  let p = loading.get(url);
  if (!p) {
    p = fetch(url)
      .then((res) => res.arrayBuffer())
      .then((data) => c.decodeAudioData(data))
      .then((buf) => void buffers.set(url, buf))
      .catch(() => undefined);
    loading.set(url, p);
  }
  return p;
}

/** Industriels : chaîne « robot » (sortie = entrée de la chaîne). */
function robotChain(c: AudioContext): AudioNode {
  const input = c.createGain();
  // voix directe
  const dry = c.createGain();
  dry.gain.value = 0.75;
  // modulation en anneau à 45 Hz, mélangée faiblement
  const ring = c.createGain();
  ring.gain.value = 0;
  const osc = c.createOscillator();
  osc.frequency.value = 45;
  const depth = c.createGain();
  depth.gain.value = 1;
  osc.connect(depth).connect(ring.gain);
  osc.start();
  const ringMix = c.createGain();
  ringMix.gain.value = 0.3;
  // filtre en peigne : retard de 6 ms rebouclé (résonance métallique)
  const delay = c.createDelay(0.05);
  delay.delayTime.value = 0.006;
  const fb = c.createGain();
  fb.gain.value = 0.38;
  const comb = c.createGain();
  comb.gain.value = 0.35;
  // bande « radio » : coupe les graves et les aigus
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 220;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 5200;
  const out = c.createGain();
  out.gain.value = 1.1;
  input.connect(dry).connect(hp);
  input.connect(ring).connect(ringMix).connect(hp);
  input.connect(delay);
  delay.connect(fb).connect(delay);
  delay.connect(comb).connect(hp);
  hp.connect(lp).connect(out).connect(c.destination);
  return input;
}

/** Souche : chœur de chuchotements (voix directe et deux copies retardées de 21 et 34 ms qui ondulent lentement),
 * graves relevés ; la voix chuchotée, plus faible, est remontée. */
function hiveChain(c: AudioContext): AudioNode {
  const input = c.createGain();
  const sum = c.createGain();
  sum.gain.value = 1;
  const dry = c.createGain();
  dry.gain.value = 0.7;
  input.connect(dry).connect(sum);
  for (const [ms, rate] of [
    [21, 0.31],
    [34, 0.47],
  ]) {
    const d = c.createDelay(0.1);
    d.delayTime.value = ms / 1000;
    const lfo = c.createOscillator();
    lfo.frequency.value = rate;
    const amt = c.createGain();
    amt.gain.value = 0.003;
    lfo.connect(amt).connect(d.delayTime);
    lfo.start();
    const g = c.createGain();
    g.gain.value = 0.5;
    input.connect(d).connect(g).connect(sum);
  }
  const low = c.createBiquadFilter();
  low.type = "lowshelf";
  low.frequency.value = 220;
  low.gain.value = 5;
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 80;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 7500;
  const out = c.createGain();
  out.gain.value = 1.5;
  sum.connect(low).connect(hp).connect(lp).connect(out).connect(c.destination);
  return input;
}

/** Courbe de saturation douce (tanh) pour la radio des Transhumants. */
function softClip(drive: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) curve[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * drive) / norm;
  return curve;
}

/** Transhumants : radio de caravane (bande 320 Hz – 3,4 kHz, présence vers 1,8 kHz, légère saturation). */
function radioChain(c: AudioContext): AudioNode {
  const input = c.createGain();
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 320;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3400;
  const peak = c.createBiquadFilter();
  peak.type = "peaking";
  peak.frequency.value = 1800;
  peak.Q.value = 0.9;
  peak.gain.value = 4;
  const shaper = c.createWaveShaper();
  shaper.curve = softClip(2.2);
  const out = c.createGain();
  out.gain.value = 1.0;
  input.connect(hp).connect(lp).connect(peak).connect(shaper).connect(out).connect(c.destination);
  return input;
}

/** Souffle d'ouverture de la radio (Transhumants) : 70 ms de bruit filtré, juste avant la voix. */
function squelch(c: AudioContext, into: AudioNode, at: number, gain: number): void {
  const len = Math.floor(c.sampleRate * 0.07);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = b;
  const g = c.createGain();
  g.gain.value = 0.35 * gain;
  src.connect(g).connect(into);
  src.start(at);
}

/** Réponse d'une grande voûte de pierre : bruit qui décroît en 2,2 s, un peu différent à gauche et à droite. */
function vaultImpulse(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 2.2);
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return b;
}

/** Anciens : voix d'une salle immense et ancienne (réverbération longue et sombre mêlée à la voix directe, graves
 * relevés, aigus adoucis). */
function vaultChain(c: AudioContext): AudioNode {
  const input = c.createGain();
  const sum = c.createGain();
  const dry = c.createGain();
  dry.gain.value = 0.85;
  input.connect(dry).connect(sum);
  // réverbération : un peu de retard avant la queue, assombrie
  const pre = c.createDelay(0.1);
  pre.delayTime.value = 0.03;
  const verb = c.createConvolver();
  verb.buffer = vaultImpulse(c);
  const dark = c.createBiquadFilter();
  dark.type = "lowpass";
  dark.frequency.value = 3200;
  const wet = c.createGain();
  wet.gain.value = 0.42;
  input.connect(pre).connect(verb).connect(dark).connect(wet).connect(sum);
  const low = c.createBiquadFilter();
  low.type = "lowshelf";
  low.frequency.value = 180;
  low.gain.value = 3;
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 60;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 8000;
  const out = c.createGain();
  out.gain.value = 1.1;
  sum.connect(low).connect(hp).connect(lp).connect(out).connect(c.destination);
  return input;
}

function chainFor(c: AudioContext, r: number): AudioNode {
  let ch = chains.get(r);
  if (!ch) {
    ch = r === 1 ? hiveChain(c) : r === 2 ? radioChain(c) : r === ANCIENS ? vaultChain(c) : robotChain(c);
    chains.set(r, ch);
  }
  return ch;
}

/** Annonce une ligne dans la voix de la race du joueur (sans effet si les annonces sont coupées ou le son à 0). */
export function say(line: Line): void {
  if (!enabled) return;
  const c = audioContext();
  if (!c) return;
  const r = race;
  const url = voiceUrl(r, line);
  if (!url) return;
  const buf = buffers.get(url);
  if (!buf) {
    // premier appel de cette ligne : on joue dès que le fichier est chargé (rien s'il est introuvable)
    if (!loading.has(url)) void load(c, url).then(() => buffers.has(url) && say(line));
    return;
  }
  const now = c.currentTime;
  if (now < busyUntil) {
    // une annonce est en cours : garder la plus importante pour la suite (sans répéter la même)
    if (line !== current && (pending === null || PRIORITY[line] > PRIORITY[pending])) pending = line;
    return;
  }
  const vol = sfxVolume();
  if (vol <= 0) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = Math.min(1, 0.4 + vol);
  const chain = chainFor(c, voiceChainRace(r, line));
  src.connect(g).connect(chain);
  let start = now + 0.02;
  if (r === 2) {
    squelch(c, chain, start, g.gain.value);
    start += 0.06;
  }
  src.start(start);
  current = line;
  busyUntil = start + buf.duration + 0.35;
  src.onended = () => {
    current = null;
    const next = pending;
    pending = null;
    if (next) setTimeout(() => say(next), 250);
  };
}
