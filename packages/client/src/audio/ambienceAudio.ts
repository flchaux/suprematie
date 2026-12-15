// Ambiance sonore, synthèse WebAudio : une boucle par moyen de déplacement (moteurs), le bourdonnement de la base, la
// respiration de la Souche, et ses succions (sons brefs). Les niveaux et paramètres viennent d'un relevé
// (audio/ambience.ts) fait quelques fois par seconde ; ici, on ne fait que suivre ces cibles en douceur.
//
// Synthèse légère : quelques oscillateurs, du bruit en boucle et des filtres par boucle. Le graphe d'une boucle n'existe
// que tant qu'elle s'entend : il est créé quand elle devient audible, arrêté et débranché après quelques secondes de
// silence. Chaque mise à jour programme aussi l'extinction de la boucle un peu plus tard : si les mises à jour cessent
// (sortie de la partie, onglet caché), tout se tait de lui-même.
import { audioContext, sfxOut } from "./sound.ts";
import { LOCO, LOOP_BASE, LOOP_BREATH, LOOP_LAVA, N_LOOPS, type AmbienceState } from "./ambience.ts";

/** Temps de réponse des paramètres (s) : un changement de niveau ou de vitesse se fond en une demi-seconde environ. */
const GLIDE = 0.18;
/** Sans mise à jour pendant ce temps (s), une boucle s'éteint. */
const DEADMAN = 0.9;
/** Boucle muette depuis ce temps (s) : son graphe est arrêté et débranché. */
const IDLE_STOP = 3;

/** Paramètres d'une boucle à un relevé (objet réutilisé). */
interface Params {
  /** vitesse moyenne (0 à 1) */
  speed: number;
  /** approche vers le point regardé (-1 à 1) : effet Doppler */
  approach: number;
  /** présence des détails (0 de loin à 1 de près) */
  detail: number;
}

interface Voice {
  /** niveau de la boucle */
  out: GainNode;
  pan: StereoPannerNode;
  srcs: AudioScheduledSourceNode[];
  update: (p: Params, t: number) => void;
}

let amb: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let trackClicks: AudioBuffer | null = null;
let chitinClicks: AudioBuffer | null = null;
let lavaClicks: AudioBuffer | null = null;
const voices: (Voice | null)[] = new Array<Voice | null>(N_LOOPS).fill(null);
/** depuis quand (temps audio) chaque boucle est muette ; -1 : elle s'entend */
const quietSince = new Float64Array(N_LOOPS).fill(-1);
const P: Params = { speed: 0, approach: 0, detail: 1 };

function to(p: AudioParam, v: number, t: number, tc = GLIDE): void {
  p.cancelScheduledValues(t);
  p.setTargetAtTime(v, t, tc);
}

/** Bruit blanc de 2 s, joué en boucle par les souffles. */
function noise(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/**
 * Une seconde de clics (joués en boucle ; la vitesse de lecture règle leur cadence) : `n` clics de `len` s, réguliers
 * à un peu près (`jitter`) ; `tone` > 0 ajoute une résonance métallique (patins de chenille), sinon clic sec (chitine).
 */
function clicks(c: BaseAudioContext, n: number, len: number, jitter: number, tone: number): AudioBuffer {
  const sr = c.sampleRate;
  const b = c.createBuffer(1, sr, sr);
  const d = b.getChannelData(0);
  for (let k = 0; k < n; k++) {
    const start = Math.floor(((k + 0.5 + (Math.random() - 0.5) * jitter) / n) * sr);
    const amp = 0.6 + 0.4 * Math.random();
    const m = Math.floor(len * sr);
    for (let i = 0; i < m && start + i < sr; i++) {
      const env = Math.exp((-i / m) * 6);
      const ring = tone > 0 ? Math.sin((2 * Math.PI * tone * i) / sr) * 0.6 : 0;
      d[start + i] += amp * env * ((Math.random() * 2 - 1) * (tone > 0 ? 0.6 : 1) + ring);
    }
  }
  return b;
}

/** Bruit en boucle (départ au hasard dans le tampon, pour que deux souffles ne soient pas en phase). */
function noiseSrc(c: AudioContext, v: Voice): AudioBufferSourceNode {
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  v.srcs.push(s);
  return s;
}

function osc(c: AudioContext, v: Voice, type: OscillatorType, f: number): OscillatorNode {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = f;
  v.srcs.push(o);
  return o;
}

function filt(c: AudioContext, type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
  const b = c.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

function gain(c: AudioContext, g: number): GainNode {
  const n = c.createGain();
  n.gain.value = g;
  return n;
}

/** Modulation d'amplitude : un gain de base `base`, que l'oscillateur basse fréquence fait varier de ± `depth`. */
function am(c: AudioContext, v: Voice, base: number, depth: number, f: number, type: OscillatorType = "sine"): { g: GainNode; lfo: OscillatorNode } {
  const g = gain(c, base);
  const lfo = osc(c, v, type, f);
  lfo.connect(gain(c, depth)).connect(g.gain);
  return { g, lfo };
}

/** Graphe de la boucle `l` (branché sur `v.out`), et sa fonction de mise à jour. */
function build(c: AudioContext, l: number, v: Voice): void {
  const out = v.out;
  switch (l) {
    case LOCO.TRACKS: {
      // grondement grave (moteur et masse), cliquetis des patins dont la cadence suit la vitesse
      const saw = osc(c, v, "sawtooth", 40);
      const lp = filt(c, "lowpass", 200, 1);
      saw.connect(lp).connect(gain(c, 0.55)).connect(out);
      noiseSrc(c, v).connect(filt(c, "lowpass", 140)).connect(gain(c, 0.9)).connect(out);
      const cl = c.createBufferSource();
      cl.buffer = trackClicks;
      cl.loop = true;
      v.srcs.push(cl);
      const cg = gain(c, 0.4);
      cl.connect(filt(c, "bandpass", 1600, 0.8)).connect(cg).connect(out);
      v.update = (p, t) => {
        to(saw.frequency, 36 + 24 * p.speed, t);
        to(lp.frequency, 160 + 160 * p.speed, t);
        to(cl.playbackRate, 0.55 + 1.1 * p.speed, t);
        to(cg.gain, 0.5 * p.detail, t);
      };
      break;
    }
    case LOCO.WHEELS: {
      // ronflement : deux dents de scie à la quinte, filtrées ; roulement sourd
      const a = osc(c, v, "sawtooth", 60);
      const b = osc(c, v, "sawtooth", 90);
      const lp = filt(c, "lowpass", 400, 1.6);
      a.connect(lp);
      b.connect(gain(c, 0.5)).connect(lp);
      lp.connect(gain(c, 0.45)).connect(out);
      noiseSrc(c, v).connect(filt(c, "bandpass", 220, 0.8)).connect(gain(c, 0.7)).connect(out);
      v.update = (p, t) => {
        const f = 50 + 70 * p.speed;
        to(a.frequency, f, t);
        to(b.frequency, f * 1.5, t);
        to(lp.frequency, 250 + (300 + 500 * p.speed) * (0.4 + 0.6 * p.detail), t);
      };
      break;
    }
    case LOCO.HOVER: {
      // souffle des ventilateurs, chuintement d'air (détail), bourdonnement de la jupe
      const bp = filt(c, "bandpass", 800, 0.6);
      noiseSrc(c, v).connect(bp).connect(gain(c, 1.1)).connect(out);
      const hiss = gain(c, 0.2);
      noiseSrc(c, v).connect(filt(c, "highpass", 3200)).connect(hiss).connect(out);
      const hum = osc(c, v, "sine", 95);
      hum.connect(gain(c, 0.25)).connect(out);
      v.update = (p, t) => {
        to(bp.frequency, 600 + 600 * p.speed, t);
        to(hiss.gain, 0.25 * p.detail, t);
        to(hum.frequency, 85 + 40 * p.speed, t);
      };
      break;
    }
    case LOCO.ROTOR: {
      // battement des pales : souffle grave et coup sourd modulés au rythme du rotor
      const m = am(c, v, 0.5, 0.5, 12, "sine");
      noiseSrc(c, v).connect(filt(c, "lowpass", 420, 1)).connect(m.g);
      osc(c, v, "sine", 55).connect(gain(c, 0.35)).connect(m.g);
      m.g.connect(out);
      const turb = gain(c, 0.12);
      noiseSrc(c, v).connect(filt(c, "bandpass", 2200, 1.5)).connect(turb).connect(out);
      v.update = (p, t) => {
        to(m.lfo.frequency, 10 + 7 * p.speed, t);
        to(turb.gain, 0.15 * p.detail, t);
      };
      break;
    }
    case LOCO.JET: {
      // sifflement des réacteurs (souffle aigu et note de turbine), léger Doppler : plus aigu quand ils approchent
      const bp = filt(c, "bandpass", 2600, 2);
      const air = gain(c, 0.7);
      noiseSrc(c, v).connect(bp).connect(air).connect(out);
      noiseSrc(c, v).connect(filt(c, "lowpass", 260)).connect(gain(c, 0.45)).connect(out);
      const whine = osc(c, v, "sine", 2400);
      const wg = gain(c, 0.05);
      whine.connect(wg).connect(out);
      v.update = (p, t) => {
        const dop = Math.pow(2, (p.approach * 1.6) / 12);
        to(bp.frequency, (1900 + 1400 * p.speed) * dop, t);
        to(whine.frequency, (2100 + 900 * p.speed) * dop, t);
        to(air.gain, 0.4 + 0.5 * p.detail, t);
        to(wg.gain, 0.06 * p.detail, t);
      };
      break;
    }
    case LOCO.SHIP: {
      // diesel sourd (battement des cylindres) et clapot de l'eau contre la coque, qui va et vient
      const m = am(c, v, 0.55, 0.45, 6, "square");
      const sq = osc(c, v, "square", 34);
      sq.connect(filt(c, "lowpass", 140, 1.2)).connect(m.g).connect(gain(c, 0.6)).connect(out);
      const w = am(c, v, 0.45, 0.3, 0.37);
      const w2 = osc(c, v, "sine", 0.61);
      w2.connect(gain(c, 0.2)).connect(w.g.gain);
      const splash = gain(c, 0.5);
      noiseSrc(c, v).connect(filt(c, "bandpass", 520, 1.1)).connect(w.g).connect(splash).connect(out);
      v.update = (p, t) => {
        to(sq.frequency, 30 + 12 * p.speed, t);
        to(m.lfo.frequency, 5 + 4 * p.speed, t);
        to(splash.gain, (0.3 + 0.5 * p.speed) * (0.3 + 0.7 * p.detail), t);
      };
      break;
    }
    case LOCO.WALKER: {
      // vérins des marcheurs : sifflement de servomoteur qui suit le pas, et poids sourd (les pas eux-mêmes sont à part)
      const m = am(c, v, 0.4, 0.4, 2, "triangle");
      const s = osc(c, v, "sawtooth", 220);
      s.connect(filt(c, "bandpass", 900, 4)).connect(m.g);
      const sg = gain(c, 0.35);
      m.g.connect(sg).connect(out);
      noiseSrc(c, v).connect(filt(c, "lowpass", 120)).connect(gain(c, 0.6)).connect(out);
      v.update = (p, t) => {
        to(s.frequency, 170 + 130 * p.speed, t);
        to(m.lfo.frequency, 1.3 + 1.8 * p.speed, t);
        to(sg.gain, 0.4 * p.detail, t);
      };
      break;
    }
    case LOCO.CHITIN: {
      // claquements de chitine des créatures de la Souche, frôlement de leurs corps
      const cl = c.createBufferSource();
      cl.buffer = chitinClicks;
      cl.loop = true;
      v.srcs.push(cl);
      const cg = gain(c, 0.8);
      cl.connect(filt(c, "highpass", 1400, 0.9)).connect(cg).connect(out);
      noiseSrc(c, v).connect(filt(c, "bandpass", 320, 0.7)).connect(gain(c, 0.35)).connect(out);
      v.update = (p, t) => {
        to(cl.playbackRate, 0.7 + 0.9 * p.speed, t);
        to(cg.gain, 0.9 * (0.3 + 0.7 * p.detail), t);
      };
      break;
    }
    case LOOP_BASE: {
      // bourdonnement des machines : secteur, harmonique, ronronnement grave des fours et des tapis
      osc(c, v, "sine", 50).connect(gain(c, 0.5)).connect(out);
      osc(c, v, "sine", 100).connect(gain(c, 0.25)).connect(out);
      osc(c, v, "sawtooth", 150).connect(filt(c, "lowpass", 220)).connect(gain(c, 0.12)).connect(out);
      noiseSrc(c, v).connect(filt(c, "lowpass", 160)).connect(gain(c, 0.5)).connect(out);
      v.update = () => {};
      break;
    }
    case LOOP_BREATH: {
      // respiration lente de la Souche : souffle grave qui enfle et retombe en cinq secondes
      const m = am(c, v, 0.5, 0.5, 0.19);
      noiseSrc(c, v).connect(filt(c, "lowpass", 380, 0.5)).connect(m.g);
      osc(c, v, "sine", 68).connect(gain(c, 0.3)).connect(m.g);
      m.g.connect(out);
      v.update = () => {};
      break;
    }
    case LOOP_LAVA: {
      // lac de lave : grondement sourd qui enfle lentement, crépitement léger de la croûte qui se fend
      const m = am(c, v, 0.7, 0.3, 0.13);
      noiseSrc(c, v).connect(filt(c, "lowpass", 110, 0.6)).connect(gain(c, 0.9)).connect(m.g);
      osc(c, v, "sine", 36).connect(gain(c, 0.35)).connect(m.g);
      m.g.connect(out);
      const cr = c.createBufferSource();
      cr.buffer = lavaClicks;
      cr.loop = true;
      v.srcs.push(cr);
      const cg = gain(c, 0.35);
      cr.connect(filt(c, "bandpass", 1400, 0.8)).connect(cg).connect(out);
      v.update = (p, t) => to(cg.gain, 0.35 * p.detail, t);
      break;
    }
  }
}

function start(c: AudioContext, l: number, dest: AudioNode): Voice {
  const v: Voice = { out: gain(c, 0), pan: c.createStereoPanner(), srcs: [], update: () => {} };
  v.out.connect(v.pan).connect(dest);
  build(c, l, v);
  const t = c.currentTime;
  for (const s of v.srcs) s.start(t);
  return v;
}

function stop(v: Voice): void {
  for (const s of v.srcs) {
    try {
      s.stop();
    } catch {
      // déjà arrêtée
    }
  }
  v.pan.disconnect();
}

/**
 * Suit un relevé mélangé (`s.level`, `s.active`) : `detail` vient de `zoomMix`, `suck` du nombre de succions par
 * seconde (`suctionRate`), `dt` du temps depuis la mise à jour précédente (s). `on` faux (pause, son coupé) : tout se tait.
 */
export function playAmbience(s: AmbienceState, detail: number, suck: number, dt: number, on: boolean): void {
  const c = audioContext();
  const dest = sfxOut();
  if (!c || !dest || c.state !== "running") return;
  if (!amb) {
    amb = gain(c, 1);
    amb.connect(dest);
    noiseBuf = noise(c);
    trackClicks = clicks(c, 8, 0.03, 0.25, 900);
    chitinClicks = clicks(c, 11, 0.008, 0.9, 0);
    lavaClicks = clicks(c, 4, 0.006, 1.6, 0);
  }
  const t = c.currentTime;
  for (let l = 1; l < N_LOOPS; l++) {
    const lvl = on ? s.level[l] : 0;
    let v = voices[l];
    if (lvl > 0) {
      quietSince[l] = -1;
      if (!v) v = voices[l] = start(c, l, amb);
    } else if (v) {
      if (quietSince[l] < 0) quietSince[l] = t;
      else if (t - quietSince[l] > IDLE_STOP) {
        stop(v);
        voices[l] = null;
        continue;
      }
    }
    if (!v) continue;
    P.detail = detail;
    if (l < LOOP_BASE) {
      P.speed = s.speed[l];
      P.approach = s.approach[l];
      // réacteurs : placés un peu plus franchement (ils traversent l'écran)
      to(v.pan.pan, Math.max(-0.8, Math.min(0.8, s.pan[l] * (l === LOCO.JET ? 0.9 : 0.6))), t, 0.3);
    }
    v.update(P, t);
    // niveau visé, puis extinction programmée si aucune mise à jour ne suit
    to(v.out.gain, lvl, t, lvl > 0 ? 0.35 : 0.25);
    v.out.gain.setTargetAtTime(0, t + DEADMAN, 0.3);
  }
  if (on && suck > 0 && Math.random() < suck * dt) suction(c, amb, t + Math.random() * dt);
}

/** Succion discrète d'un organe de la Souche : bruit mouillé dont la résonance descend, et petit claquement grave. */
function suction(c: AudioContext, dest: AudioNode, t: number): void {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = filt(c, "bandpass", 900, 5);
  bp.frequency.setValueAtTime(900 + 300 * Math.random(), t);
  bp.frequency.exponentialRampToValueAtTime(220, t + 0.28);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  const p = c.createStereoPanner();
  p.pan.value = (Math.random() - 0.5) * 0.8;
  src.connect(bp).connect(g).connect(p).connect(dest);
  src.start(t, Math.random() * 1.5, 0.36);
  const o = c.createOscillator();
  o.frequency.setValueAtTime(170, t + 0.2);
  o.frequency.exponentialRampToValueAtTime(80, t + 0.3);
  const og = c.createGain();
  og.gain.setValueAtTime(0.0001, t + 0.2);
  og.gain.exponentialRampToValueAtTime(0.025, t + 0.21);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  o.connect(og).connect(p);
  o.start(t + 0.2);
  o.stop(t + 0.35);
  src.onended = () => p.disconnect();
}
