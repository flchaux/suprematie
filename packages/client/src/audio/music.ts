// Musique de fond (générée avec ElevenLabs Music, voir src/assets/audio/LISEZMOI.md) : les morceaux alternent,
// chacun se termine en fondu enchaîné avec le suivant, pour que le passage de l'un à l'autre ne s'entende pas.
// Elle démarre au premier geste du joueur (les navigateurs bloquent le son avant toute interaction).
// Deux morceaux communs, et trois par race : deux calmes, alternés avec les communs dès que la race du joueur est
// connue, et un morceau de combat, qui entre quand le joueur est attaqué et tourne en boucle jusqu'au retour au calme.
// Seul le premier morceau est attendu au démarrage ; les autres se téléchargent ensuite. Un morceau n'est décodé
// que peu avant d'entrer (un morceau décodé pèse une cinquantaine de Mo), et libéré quand il a fini.
import theme1Url from "../assets/audio/theme.mp3?url";
import theme2Url from "../assets/audio/theme2.mp3?url";
import industrielsUrl from "../assets/audio/theme-industriels.mp3?url";
import soucheUrl from "../assets/audio/theme-souche.mp3?url";
import transhumantsUrl from "../assets/audio/theme-transhumants.mp3?url";
import industriels2Url from "../assets/audio/theme-industriels-2.ogg?url";
import souche2Url from "../assets/audio/theme-souche-2.ogg?url";
import transhumants2Url from "../assets/audio/theme-transhumants-2.ogg?url";
import industrielsCombatUrl from "../assets/audio/combat-industriels.ogg?url";
import soucheCombatUrl from "../assets/audio/combat-souche.ogg?url";
import transhumantsCombatUrl from "../assets/audio/combat-transhumants.ogg?url";
import { audioContext } from "./sound.ts";

/** Tous les morceaux : les deux communs, puis par race (Industriels, Souche, Transhumants) le premier calme, le second calme, le combat. */
const TRACKS = [
  theme1Url,
  theme2Url,
  industrielsUrl,
  soucheUrl,
  transhumantsUrl,
  industriels2Url,
  souche2Url,
  transhumants2Url,
  industrielsCombatUrl,
  soucheCombatUrl,
  transhumantsCombatUrl,
];
/** Morceaux communs, dans leur ordre de passage. */
const COMMON = [0, 1];
/** Morceaux calmes de chaque race (indice de race → indices dans TRACKS). */
const RACE_CALM = [
  [2, 5],
  [3, 6],
  [4, 7],
];
/** Morceau de combat de chaque race (indice de race → indice dans TRACKS). */
const RACE_COMBAT = [8, 9, 10];
/** Ordre de passage hors combat : morceaux de la race (une fois connue) intercalés avec les morceaux communs. */
let playlist = COMMON;
/** Morceau de combat de la race du joueur (null : race inconnue). */
let combatTrack: number | null = null;
/** Le joueur est-il en combat (la musique de combat est voulue) ? */
let inCombat = false;
/** Dernier morceau calme programmé : après un combat, l'ordre de passage reprend au suivant. */
let lastCalm = -1;
/** Morceau à enchaîner au prochain passage, avant l'ordre de passage (morceau de la race qui vient d'être connue). */
let pending: number | null = null;
/** Durée du fondu enchaîné entre deux morceaux, et au retour au calme (secondes). */
const CROSSFADE = 6;
/** Fondu enchaîné vers la musique de combat (secondes) : plus court, l'attaque est là. */
const COMBAT_FADE = 3;
/** Fondu d'entrée au démarrage (secondes). */
const FADE_IN = 4;
/** Le morceau suivant est décodé ce délai avant son entrée (secondes). */
const PREPARE = 20;
/**
 * Entrée en combat : COMBAT_HITS attaques subies (événement de la simulation, au plus une toutes les 2 s par type et
 * par lieu) en COMBAT_WINDOW ms ; un coup isolé (éclaireur touché par une tourelle) ne change pas la musique.
 * Retour au calme CALM_AFTER ms après la dernière attaque subie.
 */
const COMBAT_HITS = 2;
const COMBAT_WINDOW = 15000;
const CALM_AFTER = 45000;

interface Pass {
  track: number;
  buffer: AudioBuffer;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

let volume = 0.35;
let out: GainNode | null = null;
/** Fichiers compressés, téléchargés une fois chacun (indexés comme TRACKS). */
const encoded: (Promise<ArrayBuffer | null> | undefined)[] = [];
let starting: Promise<void> | null = null;
let playing = false;
let timer = 0;
/** Minuterie du retour au calme après la dernière attaque subie. */
let calmTimer: ReturnType<typeof setTimeout> | undefined;
/** Instants (ms) des attaques subies récentes, pour l'entrée en combat. */
let hits: number[] = [];
/** Dernier passage programmé. */
let cur: Pass | null = null;
/** Nombre de passages programmés depuis le démarrage. */
let passes = 0;

export function musicVolume(): number {
  return volume;
}

/** La musique joue-t-elle ? (tests automatisés) */
export function musicPlaying(): boolean {
  return playing;
}

/**
 * Morceau programmé en dernier, sa durée, passages depuis le démarrage, morceaux demandés au serveur, nombre de
 * morceaux en tout et dans l'ordre de passage en cours, combat (tests).
 */
export function musicState(): {
  playing: boolean;
  track: number;
  duration: number;
  passes: number;
  requested: number;
  tracks: number;
  queue: number;
  combat: boolean;
} {
  const requested = encoded.filter(Boolean).length;
  return {
    playing,
    track: cur?.track ?? -1,
    duration: cur?.buffer.duration ?? 0,
    passes,
    requested,
    tracks: TRACKS.length,
    queue: playlist.length,
    combat: inCombat,
  };
}

/** Volume de la musique (0..1) ; à 0 elle est muette (et ne démarre pas si elle n'a pas commencé). */
export function setMusicVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  const c = out?.context;
  if (out && c) out.gain.setTargetAtTime(volume, c.currentTime, 0.15);
  if (volume > 0) void startMusic();
}

function fetchTrack(i: number): Promise<ArrayBuffer | null> {
  const p = (encoded[i] ??= fetch(TRACKS[i])
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null));
  // un échec sera retenté au prochain besoin
  void p.then((b) => {
    if (!b && encoded[i] === p) encoded[i] = undefined;
  });
  return p;
}

async function decode(c: AudioContext, i: number): Promise<AudioBuffer | null> {
  const bytes = await fetchTrack(i);
  if (!bytes) return null;
  try {
    // decodeAudioData détache le tampon : on lui en donne une copie pour pouvoir redécoder plus tard
    return await c.decodeAudioData(bytes.slice(0));
  } catch {
    return null;
  }
}

/** Morceau voulu maintenant : celui du combat s'il y a lieu, sinon le suivant de l'ordre de passage après `from`. */
function nextTrack(from: number): number {
  if (inCombat && combatTrack !== null) return combatTrack;
  // hors de l'ordre de passage (morceau de combat, race changée) : reprise après le dernier morceau calme joué
  let k = playlist.indexOf(from);
  if (k < 0) k = playlist.indexOf(lastCalm);
  return playlist[(k + 1) % playlist.length];
}

/** Lance la musique (sans effet si elle joue déjà ou si le volume est nul). */
export async function startMusic(): Promise<void> {
  if (playing || volume <= 0) return;
  const c = audioContext();
  if (!c) return;
  starting ??= (async () => {
    const first = inCombat && combatTrack !== null ? combatTrack : playlist[0];
    const buffer = await decode(c, first);
    if (!buffer || playing) return;
    playing = true;
    out = c.createGain();
    out.gain.value = volume;
    out.connect(c.destination);
    play(c, first, buffer, c.currentTime + 0.05, FADE_IN);
    // les autres morceaux se téléchargent une fois le premier lancé, pour ne pas le retarder
    prefetch();
  })().finally(() => {
    starting = null;
  });
  await starting;
}

/** Télécharge les morceaux de l'ordre de passage et celui du combat (une fois chacun). */
function prefetch(): void {
  for (const i of playlist) void fetchTrack(i);
  if (combatTrack !== null) void fetchTrack(combatTrack);
}

/** Programme un morceau à l'instant `at`, avec un fondu d'entrée, et le fondu de sortie à sa fin. */
function play(c: AudioContext, track: number, buffer: AudioBuffer, at: number, fadeIn: number): void {
  if (!out) return;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const gain = c.createGain();
  const end = at + buffer.duration;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(1, at + fadeIn);
  gain.gain.setValueAtTime(1, end - CROSSFADE);
  gain.gain.linearRampToValueAtTime(0.0001, end);
  src.connect(gain).connect(out);
  src.start(at);
  src.stop(end + 0.1);
  cur = { track, buffer, src, gain };
  if (!RACE_COMBAT.includes(track)) lastCalm = track;
  passes++;
  // le morceau suivant commence pendant le fondu de sortie de celui-ci ; il est préparé un peu avant
  const next = end - CROSSFADE;
  clearTimeout(timer);
  timer = window.setTimeout(() => void advance(c, next, CROSSFADE), Math.max(0, (next - c.currentTime - PREPARE) * 1000));
}

/** Décode le morceau qui suit le passage en cours et le programme à l'instant `at`, avec un fondu d'entrée `fade`. */
async function advance(c: AudioContext, at: number, fade: number): Promise<void> {
  const from = cur;
  if (!from) return;
  const track = pending ?? nextTrack(from.track);
  pending = null;
  const buffer = track === from.track ? from.buffer : await decode(c, track);
  if (cur !== from) return; // un autre enchaînement a eu lieu pendant le décodage
  const start = Math.max(at, c.currentTime + 0.05);
  // si le morceau suivant n'a pas pu être chargé, le même reprend
  if (buffer) play(c, track, buffer, start, fade);
  else play(c, from.track, from.buffer, start, fade);
}

/**
 * Race du joueur (indice de `races`, -1 : inconnue) : ses deux morceaux calmes s'intercalent avec les morceaux
 * communs, le premier en tête, et son morceau de combat devient celui des attaques. Si la musique joue déjà un autre
 * morceau, elle enchaîne tout de suite sur celui de la race, en fondu.
 */
export function setMusicRace(race: number): void {
  const calm = RACE_CALM[race];
  const next = calm ? [calm[0], COMMON[0], calm[1], COMMON[1]] : COMMON;
  combatTrack = RACE_COMBAT[race] ?? null;
  if (next[0] === playlist[0] && next.length === playlist.length) return;
  playlist = next;
  if (!calm) return;
  if (playing) prefetch();
  const t = nextTrack(-1) === combatTrack ? combatTrack : calm[0];
  if (cur && cur.track !== t) {
    // le passage en cours sort en fondu et laisse la place au morceau de la race
    pending = t;
    skipMusic();
  }
}

/**
 * Combat (true) ou retour au calme (false) : la musique enchaîne sur le morceau de combat de la race, qui tourne en
 * boucle, puis reprend l'ordre de passage après le dernier morceau calme joué. Sans effet tant que la race est inconnue.
 */
export function setMusicCombat(on: boolean): void {
  if (on === inCombat) return;
  inCombat = on;
  if (combatTrack === null || !cur) return;
  if (on && cur.track !== combatTrack) skipMusic(COMBAT_FADE);
  else if (!on && cur.track === combatTrack) skipMusic(CROSSFADE);
}

/**
 * Attaque subie par le joueur (événement ATTACKED de la simulation : un de ses bâtiments ou une de ses unités touché,
 * chez lui ou loin) : COMBAT_HITS attaques en COMBAT_WINDOW ms font entrer la musique de combat ; le calme revient
 * CALM_AFTER ms après la dernière. `now` : instant en ms (performance.now()).
 */
export function musicAttacked(now: number): void {
  hits = hits.filter((t) => now - t < COMBAT_WINDOW);
  hits.push(now);
  if (hits.length >= COMBAT_HITS) setMusicCombat(true);
  if (!inCombat) return;
  clearTimeout(calmTimer);
  // (setTimeout global, pas window.setTimeout : clientEvents.ts, qui l'appelle, tourne aussi dans les tests sous Node)
  calmTimer = setTimeout(() => {
    hits = [];
    setMusicCombat(false);
  }, CALM_AFTER);
}

/**
 * Passe tout de suite au morceau suivant (ou à celui que demande le combat), en fondu enchaîné de `fade` secondes
 * (tests automatisés, race connue, combat).
 */
export function skipMusic(fade = CROSSFADE): void {
  const c = out?.context as AudioContext | undefined;
  if (!cur || !c) return;
  const t = c.currentTime;
  const g = cur.gain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(0.0001, g.value), t);
  g.linearRampToValueAtTime(0.0001, t + fade);
  try {
    cur.src.stop(t + fade + 0.1);
  } catch {
    // déjà arrêté
  }
  clearTimeout(timer);
  void advance(c, t, fade);
}

/** Démarre la musique au premier clic ou à la première touche. */
export function initMusic(stored: number): void {
  volume = stored;
  const go = () => {
    void startMusic();
    removeEventListener("pointerdown", go);
    removeEventListener("keydown", go);
  };
  addEventListener("pointerdown", go);
  addEventListener("keydown", go);
}
