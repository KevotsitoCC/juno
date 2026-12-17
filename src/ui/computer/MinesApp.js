import { osIcon, px } from './osIcons.js';
import { SFX } from '../../audio/sfx.js';

/**
 * Buscaminas de la computadora (Etapa 17), para los ratos sin clientes.
 *  - 9 × 9 con 10 minas. El primer clic nunca es mina.
 *  - Clic = destapar; clic derecho (o modo 🚩 en celular, o dejar presionado) = banderita.
 *  - Clic en un número con sus banderas completas = destapa los vecinos (como el clásico).
 *  - La carita reinicia. Guarda tu mejor tiempo en los ajustes.
 * Nota: el reloj del juego sigue corriendo mientras juegas (decisión de la Etapa 16).
 */
const W = 9;
const H = 9;
const MINES = 10;
const NUM_COLORS = ['', '#1f5fd1', '#2e8f3a', '#d1321f', '#1b2a8a', '#8a1f1f', '#1f8a8a', '#2b2b2b', '#777'];

export class MinesApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'ms';
    this.el.innerHTML = `
      <header class="ms-head">
        <span class="ms-led ms-left">010</span>
        <button type="button" class="ms-face" aria-label="Juego nuevo">${osIcon('face_smile')}</button>
        <span class="ms-led ms-time">000</span>
      </header>
      <div class="ms-grid" role="grid" style="--w:${W}"></div>
      <footer class="ms-foot">
        <button type="button" class="os-btn ms-flag" aria-pressed="false">${px('flag')} Banderita</button>
        <span class="ms-best"></span>
      </footer>`;
    this.gridEl = this.el.querySelector('.ms-grid');
    this.face = this.el.querySelector('.ms-face');
    this.leftEl = this.el.querySelector('.ms-left');
    this.timeEl = this.el.querySelector('.ms-time');
    this.flagBtn = this.el.querySelector('.ms-flag');
    this.flagMode = false;
    this.face.addEventListener('click', () => this.reset());
    this.flagBtn.addEventListener('click', () => {
      this.flagMode = !this.flagMode;
      this.flagBtn.setAttribute('aria-pressed', String(this.flagMode));
      this.flagBtn.classList.toggle('is-on', this.flagMode);
    });
    this.gridEl.addEventListener('contextmenu', (e) => e.preventDefault());
    this.gridEl.addEventListener('pointerdown', (e) => {
      const i = this._index(e);
      if (i < 0) return;
      if (e.button === 2) return this._flag(i);
      if (this.state === 'play' || this.state === 'ready') this.face.innerHTML = osIcon('face_wow');
      clearTimeout(this._hold);
      this._held = false;
      this._hold = setTimeout(() => {
        this._held = true; // dejar presionado = banderita (celular)
        this._flag(i);
      }, 420);
    });
    this.gridEl.addEventListener('pointerup', (e) => {
      clearTimeout(this._hold);
      if (this.state === 'play' || this.state === 'ready') this.face.innerHTML = osIcon('face_smile');
      const i = this._index(e);
      if (i < 0 || e.button === 2 || this._held) return;
      if (this.flagMode) this._flag(i);
      else this._open(i);
    });
    this.gridEl.addEventListener('pointerleave', () => clearTimeout(this._hold));
    this.reset();
  }

  _index(e) {
    const c = e.target.closest('[data-i]');
    return c ? Number(c.dataset.i) : -1;
  }

  reset() {
    clearInterval(this._timer);
    this.state = 'ready'; // ready → play → won | lost
    this.mines = new Uint8Array(W * H);
    this.open = new Uint8Array(W * H);
    this.flags = new Uint8Array(W * H);
    this.time = 0;
    this.face.innerHTML = osIcon('face_smile');
    this.gridEl.innerHTML = Array.from({ length: W * H }, (_, i) => `<button type="button" class="ms-cell" data-i="${i}" aria-label="Casilla"></button>`).join('');
    this.cells = [...this.gridEl.children];
    this._hud();
  }

  refresh() {
    const best = this.game.settings.get('minesBest');
    this.el.querySelector('.ms-best').textContent = best ? `Récord: ${best} s` : '';
  }

  _neighbors(i) {
    const x = i % W;
    const y = Math.floor(i / W);
    const out = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H) out.push(ny * W + nx);
      }
    return out;
  }

  _count(i) {
    return this._neighbors(i).reduce((n, j) => n + this.mines[j], 0);
  }

  /** Pone las minas después del primer clic (lejos de esa casilla). */
  _plant(safe) {
    const banned = new Set([safe, ...this._neighbors(safe)]);
    let n = 0;
    while (n < MINES) {
      const i = Math.floor(Math.random() * W * H);
      if (this.mines[i] || banned.has(i)) continue;
      this.mines[i] = 1;
      n++;
    }
    this.state = 'play';
    this._timer = setInterval(() => {
      this.time = Math.min(999, this.time + 1);
      this._hud();
    }, 1000);
  }

  _flag(i) {
    if (this.open[i] || this.state === 'won' || this.state === 'lost') return;
    this.flags[i] ^= 1;
    this.cells[i].innerHTML = this.flags[i] ? osIcon('flag') : '';
    this.cells[i].classList.toggle('is-flag', !!this.flags[i]);
    SFX.blip(this.flags[i] ? 880 : 660);
    this._hud();
  }

  _open(i) {
    if (this.state === 'won' || this.state === 'lost' || this.flags[i]) return;
    if (this.state === 'ready') this._plant(i);
    if (this.open[i]) return this._chord(i);
    if (this.mines[i]) return this._lose(i);
    // Destapa en cascada las casillas sin minas alrededor.
    const stack = [i];
    let opened = 0;
    while (stack.length) {
      const j = stack.pop();
      if (this.open[j] || this.flags[j]) continue;
      this.open[j] = 1;
      opened++;
      const n = this._count(j);
      const c = this.cells[j];
      c.classList.add('is-open');
      c.textContent = n || '';
      c.style.color = NUM_COLORS[n];
      if (!n) stack.push(...this._neighbors(j));
    }
    if (opened) SFX.blip(opened > 1 ? 1320 : 1040);
    this._check();
  }

  /** Clic en un número con sus banderas completas: destapa lo demás alrededor. */
  _chord(i) {
    const around = this._neighbors(i);
    if (around.reduce((n, j) => n + this.flags[j], 0) !== this._count(i)) return;
    for (const j of around) if (!this.open[j] && !this.flags[j]) this._open(j);
  }

  _lose(i) {
    this.state = 'lost';
    clearInterval(this._timer);
    this.face.innerHTML = osIcon('face_dead');
    this.mines.forEach((m, j) => {
      if (m && !this.flags[j]) this.cells[j].innerHTML = osIcon('mine');
      if (!m && this.flags[j]) this.cells[j].classList.add('is-wrong');
    });
    this.cells[i].classList.add('is-boom');
    SFX.error();
  }

  _check() {
    const safe = W * H - MINES;
    if (this.open.reduce((a, b) => a + b, 0) < safe) return;
    this.state = 'won';
    clearInterval(this._timer);
    this.face.innerHTML = osIcon('face_cool');
    this.mines.forEach((m, j) => m && (this.cells[j].innerHTML = osIcon('flag')));
    const best = this.game.settings.get('minesBest');
    if (!best || this.time < best) this.game.settings.set('minesBest', this.time);
    this.refresh();
    SFX.sparkle?.();
  }

  _hud() {
    const left = MINES - this.flags.reduce((a, b) => a + b, 0);
    this.leftEl.textContent = String(Math.max(-99, left)).padStart(3, '0');
    this.timeEl.textContent = String(this.time).padStart(3, '0');
  }
}
