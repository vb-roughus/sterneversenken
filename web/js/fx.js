// Effekte: Laser, Explosionen, Kettenexplosionen, Feuerwerk, Erschütterung.
//
// Partikel werden auf einer eigenen Leinwand über der Seite gezeichnet. Die Leinwand arbeitet nur,
// solange Effekte laufen, und steht danach komplett still – so kostet das Spektakel keinen Akku,
// wenn gerade nichts explodiert.

const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const easeOut = (t) => 1 - (1 - t) ** 3;
/** Weniger Partikel bei „Bewegung reduzieren“. */
const count = (n) => (reduced ? Math.ceil(n / 4) : n);

// ---- Farben ------------------------------------------------------------------------------------
const rgbCache = new Map();
function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    rgbCache.set(hex, c);
  }
  return c;
}
const rgba = (hex, a) => `rgba(${rgb(hex)},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

const FIRE = ['#fff3c4', '#ffd27a', '#ffb347', '#ff8a1f', '#ff5a1f'];
const PLASMA = ['#e6f6ff', '#9fd8ff', '#57c7ff'];
const METAL = ['#8794a8', '#5d6a7e', '#c6d0de', '#3a4250'];

// ---- Leinwand und Partikel-Schleife -----------------------------------------------------------------
class FxCanvas {
  constructor() {
    this.parts = [];
    this.canvas = null;
    this.running = false;
    this.frame = this.frame.bind(this);
  }

  ensure() {
    if (this.canvas) return;
    const c = document.createElement('canvas');
    c.className = 'fx-canvas';
    document.body.appendChild(c);
    this.canvas = c;
    this.g = c.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  add(p) {
    this.ensure();
    p.age = -(p.delay || 0);
    this.parts.push(p);
    if (!this.running) {
      this.running = true;
      this.canvas.hidden = false;
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    }
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { g } = this;
    g.clearRect(0, 0, this.w, this.h);
    const alive = [];
    for (const p of this.parts) {
      p.age += dt;
      if (p.age >= p.life) p.done?.();
      else alive.push(p);
    }
    // Rauch zuunterst, damit Feuer und Funken darüber leuchten
    for (const p of alive) if (p.age >= 0 && p.type === 'smoke') DRAW.smoke(g, p, p.age / p.life, dt);
    for (const p of alive) if (p.age >= 0 && p.type !== 'smoke') DRAW[p.type](g, p, p.age / p.life, dt);
    g.globalCompositeOperation = 'source-over';
    this.parts = alive;
    if (alive.length) requestAnimationFrame(this.frame);
    else {
      // Leerlauf: Leinwand ganz ausblenden, damit sie beim Zeichnen der Seite nichts kostet
      this.running = false;
      g.clearRect(0, 0, this.w, this.h);
      this.canvas.hidden = true;
    }
  }

  get active() {
    return this.parts.length;
  }
}

const fx = new FxCanvas();
// Für Tests: Anzahl laufender Partikel / ob die Leinwand gerade arbeitet
window.__fx = { get active() { return fx.active; }, get running() { return fx.running; } };

function physics(p, dt) {
  const drag = 1 - (p.drag || 0) * dt;
  p.vx *= drag;
  p.vy = p.vy * drag + (p.grav || 0) * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

function radial(g, x, y, r, stops, mode) {
  if (r <= 0.5) return;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) grad.addColorStop(o, c);
  g.globalCompositeOperation = mode;
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

const DRAW = {
  flash(g, p, t) {
    const r = p.r * (0.35 + 0.65 * easeOut(t));
    const a = (1 - t) ** 2;
    radial(g, p.x, p.y, r, [
      [0, `rgba(255,255,255,${a})`],
      [0.3, rgba(p.color, a * 0.9)],
      [1, rgba(p.color, 0)],
    ], 'lighter');
  },
  fireball(g, p, t) {
    const r = p.r * (0.25 + 0.75 * easeOut(t));
    const a = t < 0.45 ? 1 : (1 - t) / 0.55;
    radial(g, p.x, p.y, r, [
      [0, `rgba(255,250,225,${a})`],
      [0.22, `rgba(255,205,110,${a})`],
      [0.55, `rgba(255,110,30,${a * 0.85})`],
      [1, 'rgba(120,20,0,0)'],
    ], 'lighter');
  },
  smoke(g, p, t, dt) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const r = p.r * (0.45 + 0.9 * t);
    const a = 0.42 * (1 - t) * Math.min(1, t * 5);
    radial(g, p.x, p.y, r, [
      [0, `rgba(48,44,52,${a})`],
      [0.6, `rgba(30,28,36,${a * 0.6})`],
      [1, 'rgba(20,20,28,0)'],
    ], 'source-over');
  },
  spark(g, p, t, dt) {
    physics(p, dt);
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgba(p.color, 1 - t);
    g.lineWidth = p.wid * (1 - t * 0.6);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
    g.stroke();
  },
  ember(g, p, t, dt) {
    physics(p, dt);
    const a = (1 - t) * (0.7 + 0.3 * Math.sin(p.age * 30 + p.seed));
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = rgba(p.color, a * 0.3);
    g.beginPath();
    g.arc(p.x, p.y, p.r * 2.6, 0, TAU);
    g.fill();
    g.fillStyle = `rgba(255,245,215,${a})`;
    g.beginPath();
    g.arc(p.x, p.y, p.r * 0.8, 0, TAU);
    g.fill();
  },
  debris(g, p, t, dt) {
    physics(p, dt);
    p.rot += p.spin * dt;
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.fillStyle = rgba(p.color, 1 - t * t);
    g.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
    g.restore();
    // glühende Kante
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(255,150,60,${0.5 * (1 - t)})`;
    g.fillRect(p.x - 1, p.y - 1, 2, 2);
  },
  ring(g, p, t) {
    const r = p.r0 + (p.r1 - p.r0) * easeOut(t);
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgba(p.color, (1 - t) * (p.alpha ?? 1));
    g.lineWidth = p.wid * (1 - t) + 0.5;
    g.beginPath();
    g.arc(p.x, p.y, r, 0, TAU);
    g.stroke();
  },
  bolt(g, p, t) {
    // Kopf fliegt von A nach B, dahinter eine Leuchtspur
    const head = t;
    const tail = Math.max(0, t - p.tail);
    const hx = p.x0 + (p.x1 - p.x0) * head;
    const hy = p.y0 + (p.y1 - p.y0) * head;
    const tx = p.x0 + (p.x1 - p.x0) * tail;
    const ty = p.y0 + (p.y1 - p.y0) * tail;
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const grad = g.createLinearGradient(tx, ty, hx, hy);
    grad.addColorStop(0, rgba(p.color, 0));
    grad.addColorStop(1, rgba(p.color, 0.55));
    g.strokeStyle = grad;
    g.lineWidth = p.wid * 3.2; // äusseres Glühen
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();
    const core = g.createLinearGradient(tx, ty, hx, hy);
    core.addColorStop(0, rgba(p.color, 0));
    core.addColorStop(0.6, rgba(p.color, 1));
    core.addColorStop(1, 'rgba(255,255,255,1)');
    g.strokeStyle = core;
    g.lineWidth = p.wid;
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();
    radial(g, hx, hy, p.wid * 3.5, [[0, 'rgba(255,255,255,0.9)'], [1, rgba(p.color, 0)]], 'lighter');
  },
};

// ---- Bausteine ------------------------------------------------------------------------------------

function sparks(x, y, n, { speed = [160, 460], colors = FIRE, wid = [1.5, 3], grav = 260, drag = 2.2, life = [0.35, 0.9], delay = 0 } = {}) {
  for (let i = 0; i < count(n); i++) {
    const a = rand(0, TAU);
    const v = rand(speed[0], speed[1]);
    fx.add({ type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, grav, drag, wid: rand(wid[0], wid[1]), color: pick(colors), life: rand(life[0], life[1]), delay });
  }
}

function embers(x, y, n, { speed = [40, 180], colors = FIRE, grav = 120, life = [0.6, 1.4], r = [1.4, 2.6], delay = 0 } = {}) {
  for (let i = 0; i < count(n); i++) {
    const a = rand(0, TAU);
    const v = rand(speed[0], speed[1]);
    fx.add({ type: 'ember', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, grav, drag: 1.2, r: rand(r[0], r[1]), color: pick(colors), life: rand(life[0], life[1]), seed: rand(0, 10), delay });
  }
}

function debris(x, y, n, { speed = [120, 380], size = [2, 5], delay = 0 } = {}) {
  for (let i = 0; i < count(n); i++) {
    const a = rand(0, TAU);
    const v = rand(speed[0], speed[1]);
    fx.add({ type: 'debris', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, grav: 420, drag: 0.8, r: rand(size[0], size[1]), rot: rand(0, TAU), spin: rand(-14, 14), color: pick(METAL), life: rand(0.7, 1.3), delay });
  }
}

function smoke(x, y, n, { r = 30, delay = 0.12, life = [1.1, 1.8] } = {}) {
  if (reduced) return;
  for (let i = 0; i < n; i++) {
    fx.add({ type: 'smoke', x: x + rand(-r / 3, r / 3), y: y + rand(-r / 3, r / 3), vx: rand(-14, 14), vy: rand(-26, -8), r: r * rand(0.8, 1.3), life: rand(life[0], life[1]), delay: delay + i * 0.05 });
  }
}

/** Kleine Detonation einer Zelle (Treffer bzw. Glied einer Kettenexplosion). */
function detonate(x, y, cell, delay = 0, power = 1) {
  fx.add({ type: 'flash', x, y, r: cell * 2.2 * power, color: '#ffb347', life: 0.35, delay });
  fx.add({ type: 'fireball', x, y, r: cell * 1.25 * power, life: 0.7, delay });
  fx.add({ type: 'ring', x, y, r0: cell * 0.3, r1: cell * 2.6 * power, wid: 3, color: '#ffd27a', life: 0.5, delay });
  sparks(x, y, Math.round(26 * power), { speed: [140 * power, 420 * power], delay });
  embers(x, y, Math.round(10 * power), { delay });
  debris(x, y, Math.round(7 * power), { delay });
  smoke(x, y, 2, { r: cell * 0.9 * power, delay: delay + 0.15 });
}

// ---- Öffentliche Effekte ------------------------------------------------------------------------------

/**
 * Doppelter Laserschuss von `from` nach `to` (Bildschirmkoordinaten). Löst auf, wenn er einschlägt.
 * spread: halber Abstand der beiden Bolzen am Ursprung (z. B. Abstand der Geschützrohre);
 * am Ziel laufen sie zusammen.
 */
export function laser(from, to, color, { spread = 6 } = {}) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const duration = reduced ? 0.1 : Math.max(0.15, Math.min(0.26, (dist * 0.45) / 1000));
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const visible = from.y >= 0 && from.y <= window.innerHeight;
  const one = (sign, delay) =>
    new Promise((resolve) => {
      const x0 = from.x + nx * spread * sign;
      const y0 = from.y + ny * spread * sign;
      // Mündungsblitz am jeweiligen Rohr, wenn der Ursprung zu sehen ist
      if (visible) {
        fx.add({ type: 'flash', x: x0, y: y0, r: 26, color, life: 0.2, delay });
        sparks(x0, y0, 4, { colors: [color, '#ffffff'], speed: [80, 200], life: [0.15, 0.3], grav: 0, delay });
      }
      fx.add({ type: 'bolt', x0, y0, x1: to.x + nx * 1.5 * sign, y1: to.y + ny * 1.5 * sign, wid: 3.4, tail: 0.38, color, life: duration, delay, done: resolve });
    });
  return Promise.all([one(-1, 0), one(1, 0.04)]);
}

/** Explosion an Bildschirmposition `at`. kind: 'miss' | 'hit' | 'sunk'. Löst auf, wenn das Wichtigste vorbei ist. */
export function explode(at, kind, cell = 30) {
  const { x, y } = at;
  if (kind === 'miss') {
    // Plasma verpufft im leeren Raum
    fx.add({ type: 'flash', x, y, r: cell * 1.4, color: '#57c7ff', life: 0.3 });
    fx.add({ type: 'ring', x, y, r0: cell * 0.2, r1: cell * 1.6, wid: 2.5, color: '#9fd8ff', life: 0.45 });
    fx.add({ type: 'ring', x, y, r0: cell * 0.1, r1: cell * 1.0, wid: 1.5, color: '#e6f6ff', life: 0.35, delay: 0.08 });
    sparks(x, y, 14, { colors: PLASMA, speed: [60, 200], grav: 0, drag: 3, life: [0.25, 0.55], wid: [1, 2] });
    return wait(350);
  }
  detonate(x, y, cell, 0, kind === 'sunk' ? 1.6 : 1);
  shake(kind === 'sunk' ? 16 : 9, kind === 'sunk' ? 520 : 300);
  return wait(kind === 'sunk' ? 900 : 550);
}

/**
 * Ein Schiff geht unter: Kettenexplosion über alle Zellen, dann eine Riesendetonation.
 * points: Mittelpunkte der Schiffszellen (Bildschirmkoordinaten).
 */
export async function sinkShip(points, cell = 30) {
  const step = reduced ? 0.05 : 0.11;
  points.forEach((p, i) => detonate(p.x, p.y, cell * 0.8, i * step, 0.8));
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  const t0 = points.length * step;
  fx.add({ type: 'flash', x: cx, y: cy, r: cell * 5, color: '#ffd27a', life: 0.55, delay: t0 });
  fx.add({ type: 'fireball', x: cx, y: cy, r: cell * 2.8, life: 1.0, delay: t0 });
  fx.add({ type: 'ring', x: cx, y: cy, r0: cell * 0.5, r1: cell * 9, wid: 5, color: '#ffe9a8', life: 0.8, delay: t0 });
  fx.add({ type: 'ring', x: cx, y: cy, r0: cell * 0.3, r1: cell * 6, wid: 3, color: '#ff8a1f', life: 0.7, delay: t0 + 0.08 });
  sparks(cx, cy, 70, { speed: [220, 700], wid: [1.5, 3.5], life: [0.5, 1.2], delay: t0 });
  embers(cx, cy, 30, { speed: [60, 300], life: [0.9, 1.8], delay: t0 });
  debris(cx, cy, 26, { speed: [180, 520], size: [2.5, 6], delay: t0 });
  smoke(cx, cy, 6, { r: cell * 1.6, delay: t0 + 0.2, life: [1.4, 2.2] });
  await wait(t0 * 1000);
  shake(20, 700);
  flashScreen('rgba(255,210,120,.45)');
  await wait(900);
}

/** Feuerwerk über einem Bereich (Sieg). */
export function fireworks(rect, bursts = 9) {
  const colors = [['#ffd54a', '#fff3c4'], ['#5dff9a', '#e6fff0'], ['#57c7ff', '#e6f6ff'], ['#ff7ad9', '#ffe6f6'], ['#ff8a1f', '#fff3c4']];
  for (let i = 0; i < (reduced ? 3 : bursts); i++) {
    const x = rect.left + rect.width * rand(0.15, 0.85);
    const y = rect.top + rect.height * rand(0.1, 0.6);
    const delay = i * 0.22 + rand(0, 0.1);
    const c = pick(colors);
    fx.add({ type: 'flash', x, y, r: 70, color: c[0], life: 0.4, delay });
    fx.add({ type: 'ring', x, y, r0: 4, r1: 90, wid: 2, color: c[0], life: 0.6, delay });
    sparks(x, y, 48, { colors: c, speed: [120, 340], grav: 160, drag: 1.4, life: [0.8, 1.5], wid: [1.5, 2.5], delay });
    embers(x, y, 10, { colors: c, speed: [30, 120], grav: 60, life: [1.0, 1.8], delay });
  }
  return wait(2400);
}

/** Brennendes Wrack (Niederlage): dumpfe Explosionen, Rauch und Glut. */
export function wreckage(rect) {
  for (let i = 0; i < (reduced ? 2 : 6); i++) {
    const x = rect.left + rect.width * rand(0.15, 0.85);
    const y = rect.top + rect.height * rand(0.2, 0.8);
    const delay = i * 0.25;
    fx.add({ type: 'fireball', x, y, r: 46, life: 0.9, delay });
    embers(x, y, 14, { colors: ['#ff5a1f', '#ff8a1f', '#ff4d5a'], grav: -40, speed: [20, 90], life: [1.2, 2.2], delay });
    smoke(x, y, 3, { r: 40, delay: delay + 0.1, life: [1.6, 2.4] });
  }
  setTimeout(() => shake(10, 500), 200);
  return wait(2000);
}

/**
 * Countdown-Puls: Druckwelle und Funken, wenn die Ziffer aufschlägt; bei 0 ein greller Blitz.
 * delay in Sekunden (Zeitpunkt des Aufpralls der Ziffer).
 */
export function pulse(at, final = false, delay = 0) {
  const { x, y } = at;
  fx.add({ type: 'ring', x, y, r0: 40, r1: final ? 360 : 200, wid: final ? 7 : 4, color: final ? '#ffffff' : '#ffd54a', life: final ? 0.65 : 0.5, delay });
  if (final) fx.add({ type: 'ring', x, y, r0: 20, r1: 240, wid: 4, color: '#ffd54a', life: 0.55, delay: delay + 0.08 });
  sparks(x, y, final ? 60 : 22, { colors: final ? ['#ffffff', '#fff3c4', '#ffd54a'] : ['#ffd54a', '#fff3c4'], speed: final ? [280, 720] : [140, 360], grav: 0, drag: 2.5, life: [0.3, 0.75], delay });
  fx.add({ type: 'flash', x, y, r: final ? 300 : 140, color: '#ffd54a', life: final ? 0.5 : 0.3, delay });
  setTimeout(() => {
    shake(final ? 12 : 4, final ? 420 : 180, final);
    if (final) flashScreen('rgba(255,255,255,.4)');
  }, delay * 1000);
}

/** Grosser Schriftzug in Bildschirmmitte. tone: '' (gold) | 'good' | 'bad' */
export function slam(text, tone = '') {
  const el = document.getElementById('banner');
  if (!el) return;
  el.textContent = text;
  el.dataset.tone = tone;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

/**
 * Versatz, um den das Bild gerade wackelt. Tipps aufs Brett werden damit gegen die Ruhelage
 * ausgewertet, damit man auch während einer Erschütterung das gemeinte Feld trifft.
 */
export function shakeOffset() {
  const app = document.getElementById('app');
  const t = app && app.getAnimations().length ? getComputedStyle(app).transform : 'none';
  if (!t || t === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.e, y: m.f };
}

/** Erschütterung. rotate nur, wenn gerade niemand zielt (sonst nur verschieben, siehe shakeOffset). */
export function shake(px = 6, duration = 300, rotate = false) {
  if (reduced) return;
  const app = document.getElementById('app');
  const frames = [];
  for (let i = 0; i < 8; i++) {
    const f = px * (1 - i / 8);
    const r = rotate ? `rotate(${((Math.random() * 2 - 1) * f) / 12}deg)` : '';
    frames.push({ transform: `translate(${(Math.random() * 2 - 1) * f}px, ${(Math.random() * 2 - 1) * f}px) ${r}` });
  }
  frames.push({ transform: 'none' });
  app.animate(frames, { duration, easing: 'ease-out' });
}

let flashLayer;
export function flashScreen(color = 'rgba(255,60,60,.35)') {
  if (!flashLayer) {
    flashLayer = document.createElement('div');
    flashLayer.className = 'fx-layer';
    document.body.appendChild(flashLayer);
  }
  const el = document.createElement('div');
  el.className = 'screen-flash';
  el.style.setProperty('--flash', color);
  flashLayer.appendChild(el);
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease-out' }).finished.then(() => el.remove());
}
