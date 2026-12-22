// Geräusche werden live synthetisiert; nur Laserschuss, Spielstart und Ergebnis-Musik sind Audiodateien (web/sounds).

import { bridge, callNative } from './native.js';

let ctx = null;
let master = null;
let noiseBuf = null;
let enabled = true;
let laserSound = 2; // 1: synthetisch (Original), 2: aufgenommen (web/sounds/laser.ogg)

export function setSoundEnabled(on) {
  enabled = on;
  if (on && ctx) preloadSamples();
  if (!on) stopMusic(0.2);
}

/** Lasersound wählen (Einstellungen): 1 = Original (synthetisch), 2 = aufgenommener Schuss. */
export function setLaserSound(n) {
  laserSound = n === 1 ? 1 : 2;
}

/** Gewählten Lasersound zum Anhören abspielen; wartet, falls die Datei noch lädt. */
export async function previewLaser() {
  if (!ac()) return;
  if (laserSound === 2) {
    preloadSamples();
    await samples.get('laser');
  }
  sfx.turbolaser();
}

// ---- Aufgenommene Sounds (Dateien in web/sounds) ------------------------------------------
const SAMPLE_URLS = {
  laser: 'sounds/laser.ogg', // Laserschuss (Quelle siehe web/sounds/CREDITS.txt)
  start: 'sounds/start.ogg', // Spielstart nach dem Countdown (Quelle siehe web/sounds/CREDITS.txt)
  result: 'sounds/result.ogg', // Musik zur Ergebnisanzeige, 30 s (Quelle siehe web/sounds/CREDITS.txt)
};
const samples = new Map(); // Name -> AudioBuffer (geladen) oder Promise (lädt noch)

function preloadSamples() {
  const c = ac();
  if (!c) return;
  for (const [name, url] of Object.entries(SAMPLE_URLS)) {
    if (samples.has(name)) continue;
    samples.set(
      name,
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((data) => c.decodeAudioData(data))
        .then((buffer) => {
          samples.set(name, buffer);
          return buffer;
        })
        .catch((err) => {
          console.warn(`Sound ${url} nicht geladen`, err);
          samples.delete(name);
          return null;
        }),
    );
  }
}

/** Spielt einen geladenen Sound (rate < 1: tiefer); false, wenn er (noch) nicht da ist. */
function playSample(name, vol = 0.85, rate = 1) {
  const c = ac();
  const buffer = samples.get(name);
  if (!c || !(buffer instanceof AudioBuffer)) return false;
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(g).connect(master);
  src.start();
  return true;
}

// ---- Musik (längere Stücke, die man wieder anhalten kann) -------------------------------------
let music = null; // { src, gain }

/** Spielt ein geladenes Stück; ein laufendes wird vorher ausgeblendet. false, wenn es (noch) nicht da ist. */
export function playMusic(name, vol = 0.8) {
  stopMusic(0.15);
  const c = ac();
  const buffer = samples.get(name);
  if (!c || !(buffer instanceof AudioBuffer)) return false;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const gain = c.createGain();
  gain.gain.value = vol;
  src.connect(gain).connect(master);
  const m = { src, gain };
  src.onended = () => {
    if (music === m) music = null;
  };
  music = m;
  src.start();
  return true;
}

/** Laufende Musik sanft ausblenden (fade in Sekunden). */
export function stopMusic(fade = 0.8) {
  if (!music || !ctx) return;
  const { src, gain } = music;
  music = null;
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0.0001, t + fade);
  try {
    src.stop(t + fade + 0.02);
  } catch {
    /* schon zu Ende */
  }
}

export const musicPlaying = () => !!music;

// App im Hintergrund: Musik nicht weiterlaufen lassen
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopMusic(0.2);
});

function ac() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Muss bei der ersten Berührung aufgerufen werden (Autoplay-Regeln). */
export function unlockAudio() {
  if (ac()) preloadSamples();
}

function env(gain, t, attack, peak, decay) {
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone({ type = 'sine', from, to, dur, vol = 0.3, delay = 0 }) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, 0.005, vol, dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise({ dur, vol = 0.4, filter = 'lowpass', from = 2000, to = 100, q = 0.7, delay = 0 }) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  const g = c.createGain();
  env(g, t, 0.01, vol, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
}

export const sfx = {
  click() {
    tone({ type: 'sine', from: 1400, to: 900, dur: 0.05, vol: 0.12 });
  },
  select() {
    tone({ type: 'triangle', from: 600, to: 1200, dur: 0.07, vol: 0.15 });
  },
  /** Laserschuss; der Gegner feuert etwas tiefer. Sound 2 synthetisch nur, solange die Datei noch lädt. */
  laser(enemy = false) {
    if (laserSound === 2 && playSample('laser', enemy ? 0.5 : 0.6, enemy ? 0.82 : 1)) return;
    const base = enemy ? 900 : 1500;
    tone({ type: 'sawtooth', from: base, to: base / 9, dur: 0.22, vol: 0.18 });
    tone({ type: 'square', from: base * 1.5, to: base / 6, dur: 0.16, vol: 0.08, delay: 0.02 });
  },
  /** Schuss aus dem Geschützturm (Sound 1: Doppelschuss mit dumpfem Rückstoss). */
  turbolaser() {
    if (laserSound === 2 && playSample('laser', 0.6)) return;
    for (const d of [0, 0.04]) {
      tone({ type: 'sawtooth', from: 1150, to: 120, dur: 0.24, vol: 0.15, delay: d });
      tone({ type: 'square', from: 1700, to: 190, dur: 0.15, vol: 0.06, delay: d + 0.015 });
    }
    tone({ type: 'sine', from: 150, to: 45, dur: 0.2, vol: 0.28 });
  },
  /** Kurzes Servo-Surren, wenn der Geschützturm schwenkt (lauter bei grösserem Winkel). */
  servo(deg = 30) {
    const k = Math.min(1, deg / 90);
    tone({ type: 'sawtooth', from: 160, to: 240 + 120 * k, dur: 0.1, vol: 0.03 + 0.04 * k });
    noise({ dur: 0.09, vol: 0.03 + 0.03 * k, filter: 'bandpass', from: 900, to: 1800, q: 4 });
  },
  miss() {
    noise({ dur: 0.45, vol: 0.18, filter: 'bandpass', from: 2500, to: 400, q: 1.2 });
  },
  hit() {
    noise({ dur: 0.7, vol: 0.55, from: 3000, to: 80 });
    tone({ type: 'sine', from: 140, to: 40, dur: 0.5, vol: 0.5 });
  },
  sunk() {
    noise({ dur: 1.6, vol: 0.7, from: 2500, to: 40 });
    tone({ type: 'sine', from: 110, to: 28, dur: 1.4, vol: 0.6 });
    noise({ dur: 0.9, vol: 0.4, from: 1800, to: 60, delay: 0.35 });
  },
  turn() {
    tone({ type: 'sine', from: 660, dur: 0.09, vol: 0.18 });
    tone({ type: 'sine', from: 990, dur: 0.12, vol: 0.18, delay: 0.1 });
  },
  /** Bereit: kurzes Einrasten und ein aufsteigendes Zwei-Ton-Signal. */
  ready() {
    noise({ dur: 0.05, vol: 0.35, filter: 'highpass', from: 3200, to: 2400, q: 0.8 });
    tone({ type: 'square', from: 523, dur: 0.09, vol: 0.12, delay: 0.03 });
    tone({ type: 'square', from: 784, dur: 0.16, vol: 0.12, delay: 0.12 });
    tone({ type: 'triangle', from: 1568, dur: 0.24, vol: 0.08, delay: 0.12 });
  },
  /** Bereit zurückgenommen: absteigend, leiser. */
  unready() {
    tone({ type: 'triangle', from: 784, to: 392, dur: 0.2, vol: 0.14 });
    noise({ dur: 0.06, vol: 0.18, filter: 'highpass', from: 2600, to: 2000, delay: 0.02 });
  },
  /** Beide bereit: wuchtiger Bass-Schlag mit Akkord. */
  bothReady() {
    tone({ type: 'sine', from: 95, to: 36, dur: 1.1, vol: 0.75 });
    noise({ dur: 0.9, vol: 0.42, from: 2000, to: 110 });
    [196, 247, 294, 392].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 1.0, vol: 0.11, delay: 0.015 * i }));
    tone({ type: 'sawtooth', from: 98, dur: 0.8, vol: 0.07 });
    tone({ type: 'square', from: 784, to: 1568, dur: 0.3, vol: 0.07, delay: 0.06 });
  },
  /** Countdown: kurzer Piep für 3, 2, 1 – höher und mit Bass bei 0. */
  count(n) {
    if (n > 0) {
      tone({ type: 'square', from: 880, dur: 0.09, vol: 0.12 });
    } else {
      tone({ type: 'square', from: 1320, dur: 0.32, vol: 0.14 });
      tone({ type: 'sine', from: 120, to: 55, dur: 0.45, vol: 0.45 });
    }
  },
  error() {
    tone({ type: 'square', from: 180, to: 140, dur: 0.18, vol: 0.12 });
  },
  /** Spielstart nach dem Countdown: aufgenommener Sound, sonst der synthetische Sprung. */
  battleStart() {
    if (!playSample('start')) sfx.hyperspace();
  },
  hyperspace() {
    noise({ dur: 1.4, vol: 0.35, filter: 'bandpass', from: 200, to: 4000, q: 0.9 });
    tone({ type: 'sawtooth', from: 60, to: 600, dur: 1.2, vol: 0.12 });
  },
  victory() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', from: f, dur: 0.28, vol: 0.12, delay: i * 0.16 }));
    tone({ type: 'triangle', from: 1047, dur: 0.9, vol: 0.18, delay: 0.64 });
  },
  defeat() {
    [392, 349, 311, 262].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.4, vol: 0.18, delay: i * 0.28 }));
  },
};

let vibrateEnabled = true;
export function setVibrateEnabled(on) {
  vibrateEnabled = on;
}

/** ms: Dauer oder Muster [an, aus, an, ...] */
export function vibrate(ms) {
  if (!vibrateEnabled) return;
  try {
    if (bridge) {
      const pattern = Array.isArray(ms) ? ms : [ms];
      callNative('vibrate', [JSON.stringify(pattern)]);
    } else navigator.vibrate?.(ms);
  } catch {
    /* egal */
  }
}
