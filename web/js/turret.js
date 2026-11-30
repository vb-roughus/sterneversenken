// Turbolaser-Geschützturm neben der eigenen Flotte: dreht sich zum Ziel und feuert aus zwei Rohren.
//
// Gezeichnet als SVG (viewBox 100×100, Drehpunkt in der Mitte, Rohre zeigen bei 0° nach oben).
// Keine Endlos-Animationen: Der Turm bewegt sich nur, wenn gezielt oder gefeuert wird.

import { wait } from './fx.js';

const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MUZZLE = 46; // Abstand Drehpunkt → Rohrmündung (viewBox-Einheiten)
const BARREL = 7; // halber Abstand der beiden Rohre
const TURN_MS = 110; // passt zur CSS-Transition von .tr-head

const SVG = `
<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="tr-dome" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#eef3fa"/><stop offset=".55" stop-color="#b9c4d4"/><stop offset="1" stop-color="#6d7a8e"/>
    </linearGradient>
    <linearGradient id="tr-tube" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#7d899c"/><stop offset=".45" stop-color="#e3e9f2"/><stop offset="1" stop-color="#6d7a8e"/>
    </linearGradient>
  </defs>
  <g class="tr-base">
    <circle cx="50" cy="50" r="36" class="tr-holo"/>
    <path d="M39 20 L61 20 L80 39 L80 61 L61 80 L39 80 L20 61 L20 39 Z" class="tr-plate"/>
    <circle cx="50" cy="50" r="25" class="tr-ring"/>
    <g class="tr-bolts">
      <circle cx="50" cy="23.5" r="1.4"/><circle cx="50" cy="76.5" r="1.4"/><circle cx="23.5" cy="50" r="1.4"/><circle cx="76.5" cy="50" r="1.4"/>
      <circle cx="31" cy="31" r="1.2"/><circle cx="69" cy="31" r="1.2"/><circle cx="31" cy="69" r="1.2"/><circle cx="69" cy="69" r="1.2"/>
    </g>
  </g>
  <g class="tr-head">
    <g class="tr-barrel">
      <rect x="41.4" y="5" width="3.2" height="34" fill="url(#tr-tube)"/>
      <rect x="40.4" y="26" width="5.2" height="9" rx="1" class="tr-sleeve"/>
      <rect x="40.6" y="12" width="4.8" height="3" class="tr-sleeve"/>
      <rect x="40.9" y="2.5" width="4.2" height="4" rx=".8" class="tr-tip"/>
    </g>
    <g class="tr-barrel">
      <rect x="55.4" y="5" width="3.2" height="34" fill="url(#tr-tube)"/>
      <rect x="54.4" y="26" width="5.2" height="9" rx="1" class="tr-sleeve"/>
      <rect x="54.6" y="12" width="4.8" height="3" class="tr-sleeve"/>
      <rect x="54.9" y="2.5" width="4.2" height="4" rx=".8" class="tr-tip"/>
    </g>
    <path d="M36 37 L64 37 L66 44 L34 44 Z" class="tr-mantlet"/>
    <circle cx="50" cy="54" r="17.5" fill="url(#tr-dome)" class="tr-dome"/>
    <path d="M34.5 47 A17.5 17.5 0 0 1 65.5 47" class="tr-line"/>
    <path d="M38 62 L62 62 M50 36.5 L50 44" class="tr-line"/>
    <rect x="43" y="49" width="14" height="4" rx="1" class="tr-slit"/>
    <circle cx="50" cy="66.5" r="1.8" class="tr-light"/>
  </g>
</svg>`;

export class Turret {
  constructor(host) {
    host.innerHTML = SVG;
    this.svg = host.querySelector('svg');
    this.head = this.svg.querySelector('.tr-head');
    this.barrels = [...this.svg.querySelectorAll('.tr-barrel')];
    this.angle = 180; // CSS-Drehung in Grad; 180° = Rohre nach unten
    this.head.style.transform = `rotate(${this.angle}deg)`;
  }

  /** Drehpunkt und Massstab auf dem Bildschirm, oder null, wenn der Turm nicht zu sehen ist. */
  geometry() {
    const r = this.svg.getBoundingClientRect();
    const size = Math.min(r.width, r.height);
    if (size < 40) return null;
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, s: size / 100 };
  }

  get visible() {
    return !!this.geometry();
  }

  /** Zum Bildschirmpunkt drehen; liefert, um wie viele Grad gedreht wurde. */
  aim(to, g = this.geometry()) {
    if (!g) return 0;
    const target = (Math.atan2(to.y - g.cy, to.x - g.cx) * 180) / Math.PI + 90;
    // kürzester Weg, damit sich der Turm nie einmal ganz herumdreht
    const delta = ((((target - this.angle) % 360) + 540) % 360) - 180;
    if (Math.abs(delta) < 0.5) return 0;
    this.angle += delta;
    this.head.style.transform = `rotate(${this.angle}deg)`;
    return Math.abs(delta);
  }

  /** Mitte zwischen den beiden Mündungen und deren halber Abstand (Bildschirm-Pixel). */
  muzzle(g = this.geometry(), angle = this.angle) {
    if (!g) return null;
    const a = ((angle - 90) * Math.PI) / 180;
    return { from: { x: g.cx + Math.cos(a) * MUZZLE * g.s, y: g.cy + Math.sin(a) * MUZZLE * g.s }, spread: BARREL * g.s };
  }

  /**
   * Zielen und feuern: dreht sich zum Ziel, wartet die Drehung ab und stösst die Rohre zurück.
   * Liefert die Mündung für den Laser, oder null, wenn der Turm nicht zu sehen ist.
   */
  async fire(to, onTurn) {
    const g = this.geometry();
    if (!g) return null;
    const turned = this.aim(to, g);
    const angle = this.angle; // eigener Winkel, falls schon der nächste Schuss zielt
    if (turned > 4) {
      onTurn?.(turned);
      if (!reduced) await wait(TURN_MS);
    }
    const shot = this.muzzle(this.geometry() || g, angle);
    this.recoil();
    return shot;
  }

  recoil() {
    if (reduced) return;
    this.barrels.forEach((b, i) =>
      b.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(7px)', offset: 0.18 }, { transform: 'translateY(0)' }], {
        duration: 260,
        delay: i * 40, // passt zum zweiten Laserbolzen
        easing: 'ease-out',
      }),
    );
  }
}
