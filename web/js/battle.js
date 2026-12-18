// Gefechtsansicht für einen Spieler: gegnerisches Feld (Ziel), eigenes Feld, Status, Feuerknopf.

import { FLEET, cellsOf, coordLabel, shipDef } from './engine.js';
import { BoardView, fleetIcons } from './boardview.js';
import { laser, explode, sinkShip, fireworks, wreckage, slam, flashScreen, shakeOffset, wait } from './fx.js';
import { sfx, vibrate, playMusic, stopMusic } from './audio.js';
import { Turret } from './turret.js';

const MY_LASER = '#5dff9a';
const ENEMY_LASER = '#ff4d5a';

export class BattleUI {
  constructor(root) {
    this.root = root;
    this.enemyView = new BoardView(root.querySelector('.enemy-host'), { label: '⌖' });
    this.ownView = new BoardView(root.querySelector('.own-host'), { label: '◎', compact: true });
    this.enemyView.setInteractive(true);
    this.statusEl = root.querySelector('.bt-status');
    this.subEl = root.querySelector('.bt-sub');
    this.fireBtn = root.querySelector('.fire-btn');
    this.enemyFleetEl = root.querySelector('.enemy-fleet');
    this.ownFleetEl = root.querySelector('.own-fleet');
    this.enemyNameEl = root.querySelector('.enemy-name');
    this.enemyTagEl = root.querySelector('.enemy-tag');
    this.ownNameEl = root.querySelector('.own-name');
    this.scoreEl = root.querySelector('.score');
    this.ownWrap = root.querySelector('.own-wrap');
    this.resultEl = root.querySelector('.result');
    this.turret = new Turret(root.querySelector('.turret'));
    // Höhe der Ergebnisleiste merken, damit das Brett darüber Platz findet (siehe CSS --result-h)
    const card = this.resultEl.querySelector('.result-card');
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => root.style.setProperty('--result-h', `${card.offsetHeight}px`)).observe(card);
    }
    this.target = null;
    this.aiming = null; // gerade beschossenes Feld (Fadenkreuz, bis das Ergebnis da ist)
    this.oneTap = false;
    this.ctx = null;
    this.lastOwn = null;
    this.lastEnemy = null;
    this.reveal = null;

    // Am ganzen Ziel-Container lauschen: wackelt das Bild gerade, wird gegen die Ruhelage des
    // Bretts ausgewertet – auch ein Tipp knapp neben dem verschobenen Brett zählt dann.
    this.enemyView.root.addEventListener('click', (e) => {
      const o = shakeOffset();
      const cell = this.enemyView.cellFromPoint(e.clientX + o.x, e.clientY + o.y);
      if (cell) this.pick(cell);
    });
    this.fireBtn.addEventListener('click', () => {
      if (this.target) this.fire(this.target);
    });
  }

  /**
   * ctx: { me, opp, rules, own: () => Board, enemy: () => Board, canFire: () => bool,
   *        onFire: (x, y) => void, score?: [a, b] }
   */
  bind(ctx) {
    this.ctx = ctx;
    this.target = null;
    this.reveal = null;
    this.lastOwn = ctx.lastOwn || null;
    this.lastEnemy = null;
    this.hideResult();
    this.aiming = null;
    this.ownWrap.classList.remove('focus');
    this.enemyTagEl.textContent = 'Ziel';
    this.root.classList.remove('revealed');
    this.enemyNameEl.textContent = ctx.opp;
    this.ownNameEl.textContent = ctx.me;
    this.render();
    // Geschützturm in Grundstellung: aufs gegnerische Brett gerichtet
    requestAnimationFrame(() => {
      const r = this.enemyView.field.getBoundingClientRect();
      if (r.width) this.turret.aim({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    });
  }

  pick(cell) {
    const { ctx } = this;
    if (!ctx || !ctx.canFire()) {
      sfx.error();
      return;
    }
    if (ctx.enemy().shotAt(cell.x, cell.y)) {
      sfx.error();
      vibrate(30);
      this.enemyView.pulseCells([cell], 'deny');
      return;
    }
    if (this.oneTap || (this.target && this.target.x === cell.x && this.target.y === cell.y)) {
      this.fire(cell);
      return;
    }
    this.target = cell;
    sfx.select();
    this.render();
    // Geschützturm schwenkt schon beim Anvisieren mit
    const r = this.enemyView.cellRect(cell.x, cell.y);
    const turned = this.turret.aim({ x: r.cx, y: r.cy });
    if (turned > 4) sfx.servo(turned);
  }

  fire(cell) {
    if (!this.ctx.canFire()) return;
    this.target = null;
    this.aiming = cell;
    this.enemyView.setCursor(cell);
    this.ctx.onFire(cell.x, cell.y);
  }

  /** Feuern mit einem Tipp (ohne Anvisieren); blendet den Feuerknopf aus. */
  setOneTap(on) {
    this.oneTap = on;
    this.target = null;
    this.root.classList.toggle('one-tap', on);
    this.render();
  }

  setStatus(main, sub = '', tone = '') {
    this.statusEl.textContent = main;
    this.subEl.textContent = sub;
    this.statusEl.dataset.tone = tone;
  }

  render() {
    const { ctx } = this;
    if (!ctx) return;
    const own = ctx.own();
    const enemy = ctx.enemy();
    const sunkEnemy = enemy.sunkShips();
    const sunkIds = new Set(sunkEnemy.map((s) => s.id));
    const ships = sunkEnemy.map((s) => ({ ...s, cls: 'wreck' }));
    if (this.reveal) {
      for (const s of this.reveal) if (!sunkIds.has(s.id)) ships.push({ ...s, cls: 'revealed' });
    }
    this.enemyView.render({
      ships,
      shots: enemy.shots,
      hint: ctx.rules.allowTouch ? null : enemy.blockedAround(ctx.rules),
      last: this.lastEnemy,
    });
    const ownSunk = new Set(own.sunkShips().map((s) => s.id));
    this.ownView.render({
      ships: (own.fleet || []).map((s) => ({ ...s, cls: ownSunk.has(s.id) ? 'wreck' : '' })),
      shots: own.shots,
      last: this.lastOwn,
    });
    this.enemyFleetEl.innerHTML = fleetIcons(FLEET, sunkIds);
    this.ownFleetEl.innerHTML = fleetIcons(FLEET, ownSunk);
    const can = ctx.canFire();
    this.root.classList.toggle('my-turn', can);
    this.enemyView.setInteractive(can);
    if (!can) this.target = null;
    this.enemyView.setCursor(this.target || this.aiming);
    this.fireBtn.disabled = !can || !this.target;
    this.fireBtn.textContent = this.target ? `Feuer auf ${coordLabel(this.target.x, this.target.y)}` : 'Ziel wählen';
    if (ctx.score) {
      this.scoreEl.hidden = false;
      this.scoreEl.textContent = `${ctx.score[0]} : ${ctx.score[1]}`;
    } else {
      this.scoreEl.hidden = true;
    }
  }

  fireOrigin() {
    const r = this.fireBtn.getBoundingClientRect();
    if (!r.width) return { x: window.innerWidth / 2, y: window.innerHeight + 20 }; // Knopf ausgeblendet
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Laser zum Ziel – aus dem Geschützturm, sofern er zu sehen ist; das Ergebnis kommt evtl. später (Netzwerk). */
  async shootLaser(x, y) {
    const cell = this.enemyView.cellRect(x, y);
    const to = { x: cell.cx, y: cell.cy };
    vibrate(15);
    const shot = await this.turret.fire(to, (deg) => sfx.servo(deg));
    if (shot) {
      sfx.turbolaser();
      return laser(shot.from, to, MY_LASER, { spread: shot.spread });
    }
    sfx.laser(false);
    return laser(this.fireOrigin(), to, MY_LASER);
  }

  /**
   * Ergebnis des eigenen Schusses zeigen.
   * again: Treffer mit Bonusschuss – nicht auf die Explosion warten, sofort weiterschiessen.
   */
  async showOutcome(shot, { again = false } = {}) {
    const cell = this.enemyView.cellRect(shot.x, shot.y);
    this.lastEnemy = { x: shot.x, y: shot.y };
    if (this.aiming && this.aiming.x === shot.x && this.aiming.y === shot.y) this.aiming = null;
    this.render();
    this.playImpact(shot, cell);
    const blast = this.blast(this.enemyView, shot, cell);
    this.announce(shot, false, again);
    if (shot.result === 'sunk') slam(`${shipDef(shot.ship.id).name} versenkt!`, 'good');
    if (!again) await blast;
  }

  /** Explosion am Ziel; ein versenktes Schiff fliegt Zelle für Zelle in die Luft. */
  blast(view, shot, cell) {
    if (shot.result !== 'sunk' || !shot.ship) return explode({ x: cell.cx, y: cell.cy }, shot.result, cell.width);
    const points = cellsOf(shot.ship).map((c) => {
      const r = view.cellRect(c.x, c.y);
      return { x: r.cx, y: r.cy };
    });
    // vom Einschlag aus nach aussen
    points.sort((a, b) => Math.hypot(a.x - cell.cx, a.y - cell.cy) - Math.hypot(b.x - cell.cx, b.y - cell.cy));
    return sinkShip(points, cell.width);
  }

  /** Feuerwerk über dem gegnerischen Brett (Sieg) bzw. brennende Trümmer auf dem eigenen (Niederlage). */
  celebrate(won) {
    const rect = (won ? this.enemyView : this.ownView).field.getBoundingClientRect();
    return won ? fireworks(rect) : wreckage(rect);
  }

  /**
   * Schuss des Gegners aufs eigene Brett zeigen (Brett wird dafür vergrössert).
   * release: danach wieder verkleinern; false, wenn der Gegner gleich nochmals schiesst.
   */
  async showIncoming(shot, { release = true } = {}) {
    const zoomed = this.ownWrap.classList.contains('focus');
    this.ownWrap.classList.add('focus');
    if (!zoomed) await wait(220);
    const cell = this.ownView.cellRect(shot.x, shot.y);
    sfx.laser(true);
    await laser({ x: window.innerWidth / 2, y: -20 }, { x: cell.cx, y: cell.cy }, ENEMY_LASER);
    this.lastOwn = { x: shot.x, y: shot.y };
    this.render();
    this.playImpact(shot, cell);
    if (shot.result !== 'miss') flashScreen(shot.result === 'sunk' ? 'rgba(255,40,40,.5)' : undefined);
    const blast = this.blast(this.ownView, shot, cell);
    this.announce(shot, true);
    if (shot.result === 'sunk') slam(`${shipDef(shot.ship.id).name} verloren!`, 'bad');
    await wait(shot.result === 'miss' ? 350 : 500);
    if (!release) return;
    await blast;
    this.ownWrap.classList.remove('focus');
    await wait(200);
  }

  playImpact(shot) {
    if (shot.result === 'miss') sfx.miss();
    else if (shot.result === 'hit') {
      sfx.hit();
      vibrate(60);
    } else {
      sfx.sunk();
      vibrate([80, 60, 160]);
    }
  }

  announce(shot, incoming, again = false) {
    const where = coordLabel(shot.x, shot.y);
    const more = again ? ' – nochmals feuern!' : '';
    if (shot.result === 'miss') this.setStatus('Daneben', `${where} – nur leerer Raum`, 'muted');
    else if (shot.result === 'hit') this.setStatus('Treffer!', incoming ? `Schaden bei ${where}` : `${where}${more || ' – weiter so'}`, incoming ? 'bad' : 'good');
    else {
      const name = shipDef(shot.ship.id).name;
      this.setStatus(incoming ? `${name} verloren` : `${name} versenkt!`, `${where}${more}`, incoming ? 'bad' : 'good');
    }
  }

  /** Nach Spielende alle gegnerischen Schiffe zeigen. */
  revealFleet(fleet) {
    this.reveal = fleet;
    this.enemyTagEl.textContent = 'Aufgedeckt';
    this.root.classList.add('revealed');
    this.render();
  }

  /**
   * Ergebnis unten als Leiste anzeigen; das aufgedeckte gegnerische Brett bleibt sichtbar.
   * names: [links, rechts], rows: [[Bezeichnung, links, rechts], ...]
   */
  showResult({ title, tone, names = ['', ''], rows = [], note = '', buttons = [] }) {
    const r = this.resultEl;
    r.dataset.tone = tone;
    r.querySelector('.result-title').textContent = title;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    r.querySelector('.result-table').innerHTML =
      `<thead><tr><th></th><th>${esc(names[0])}</th><th>${esc(names[1])}</th></tr></thead><tbody>` +
      rows.map((row) => `<tr><th>${esc(row[0])}</th><td>${esc(row[1])}</td><td>${esc(row[2])}</td></tr>`).join('') +
      '</tbody>';
    const noteEl = r.querySelector('.result-note');
    noteEl.textContent = note;
    noteEl.hidden = !note;
    noteEl.classList.remove('alert');
    const btns = r.querySelector('.result-buttons');
    btns.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `btn${b.primary ? ' primary' : ''}`;
      el.textContent = b.label;
      if (b.id) el.dataset.id = b.id;
      el.addEventListener('click', () => {
        sfx.click();
        b.action(el);
      });
      btns.appendChild(el);
    }
    r.hidden = false;
    r.classList.remove('peek');
    this.ownWrap.classList.remove('focus');
    // Siegermusik – nur für den Sieger (läuft bis zum Ende oder bis zur nächsten Runde).
    if (tone === 'win') playMusic('result');
  }

  setResultNote(text, alert = false) {
    const noteEl = this.resultEl.querySelector('.result-note');
    noteEl.textContent = text;
    noteEl.hidden = !text;
    noteEl.classList.toggle('alert', alert);
  }

  /** Ergebnis schliessen (neue Runde oder zurück ins Menü); die Musik blendet aus. */
  hideResult() {
    if (!this.resultEl.hidden) stopMusic();
    this.resultEl.hidden = true;
  }
}
