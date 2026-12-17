import { SFX } from '../../audio/sfx.js';

/**
 * Snake de la computadora (Etapa 22.4), para los ratos sin clientes.
 *  - Tablero de 15 × 15 en un canvas chiquito que se agranda "pixelado" (mismo look del juego).
 *  - Flechas o WASD (solo cuando la ventana del Snake está al frente), botones en pantalla o deslizar el dedo.
 *  - Cada fruta suma 1 y acelera un poquito. Guarda tu récord en los ajustes ("snakeBest").
 *  - Solo dibuja mientras la ventana está abierta y la partida corre: no gasta nada en segundo plano.
 * Nota: como el Buscaminas, el reloj del juego sigue corriendo mientras juegas.
 */
const N = 15; // celdas por lado
const CELL = 8; // px internos por celda
const START_STEP = 0.16; // s por paso al empezar
const MIN_STEP = 0.075;
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };

export class SnakeApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'sn';
    this.el.innerHTML = `
      <header class="sn-head"><span class="ms-led sn-score">000</span><b class="sn-msg">Toca ▶ para jugar</b><span class="ms-led sn-best">000</span></header>
      <div class="sn-board"><canvas width="${N * CELL}" height="${N * CELL}"></canvas><button type="button" class="os-btn is-primary sn-play">▶ Jugar</button></div>
      <div class="sn-pad">
        <button type="button" data-d="up" aria-label="Arriba">▲</button>
        <button type="button" data-d="left" aria-label="Izquierda">◀</button>
        <button type="button" data-d="down" aria-label="Abajo">▼</button>
        <button type="button" data-d="right" aria-label="Derecha">▶</button>
      </div>`;
    this.canvas = this.el.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.scoreEl = this.el.querySelector('.sn-score');
    this.bestEl = this.el.querySelector('.sn-best');
    this.msgEl = this.el.querySelector('.sn-msg');
    this.playBtn = this.el.querySelector('.sn-play');
    this.state = 'ready';
    this._raf = 0;
    this._loop = (t) => this._frame(t);

    this.playBtn.addEventListener('click', () => this.start());
    this.el.querySelector('.sn-pad').addEventListener('pointerdown', (e) => {
      const d = e.target.closest('[data-d]')?.dataset.d;
      if (d) {
        e.preventDefault();
        this.turn(d);
      }
    });
    // Deslizar el dedo sobre el tablero.
    let touch = null;
    this.canvas.addEventListener('pointerdown', (e) => (touch = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointerup', (e) => {
      if (!touch) return;
      const dx = e.clientX - touch.x;
      const dy = e.clientY - touch.y;
      touch = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      this.turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    });
    // Teclado: solo si esta ventana está al frente (las demás apps y el juego no reciben las flechas).
    window.addEventListener(
      'keydown',
      (e) => {
        const d = KEYS[e.code];
        if (!d && e.code !== 'Space') return;
        if (!this.el.isConnected || !this.el.closest('.os-win.is-front')) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Space') return this.state !== 'play' && this.start();
        if (this.state !== 'play') this.start();
        this.turn(d);
      },
      true,
    );
    this.reset();
  }

  refresh() {
    this.bestEl.textContent = String(this.game.settings.get('snakeBest') ?? 0).padStart(3, '0');
    this._draw();
  }

  reset() {
    const m = Math.floor(N / 2);
    this.snake = [
      [m - 1, m],
      [m - 2, m],
      [m - 3, m],
    ];
    this.dir = 'right';
    this.queue = [];
    this.score = 0;
    this.step = START_STEP;
    this.acc = 0;
    this._food();
    this.scoreEl.textContent = '000';
  }

  start() {
    if (this.state === 'play') return;
    this.reset();
    this.state = 'play';
    this.playBtn.hidden = true;
    this.msgEl.textContent = '¡Come las frutas!';
    SFX.click();
    this._last = performance.now();
    if (!this._raf) this._raf = requestAnimationFrame(this._loop);
  }

  /** Cambia de dirección (no se puede dar media vuelta). Guarda hasta 2 giros para teclazos rápidos. */
  turn(d) {
    const last = this.queue[this.queue.length - 1] ?? this.dir;
    const [ax, ay] = DIRS[last];
    const [bx, by] = DIRS[d];
    if (ax + bx === 0 && ay + by === 0) return;
    if (d !== last && this.queue.length < 2) this.queue.push(d);
  }

  _food() {
    const busy = new Set(this.snake.map(([x, y]) => y * N + x));
    const free = [];
    for (let i = 0; i < N * N; i++) if (!busy.has(i)) free.push(i);
    const i = free[Math.floor(Math.random() * free.length)];
    this.food = [i % N, Math.floor(i / N)];
  }

  _frame(t) {
    this._raf = 0;
    if (this.state !== 'play') return;
    if (!this.canvas.isConnected || !this.canvas.offsetParent) {
      this._pause();
      return;
    }
    const dt = Math.min(0.1, (t - this._last) / 1000);
    this._last = t;
    this.acc += dt;
    while (this.acc >= this.step && this.state === 'play') {
      this.acc -= this.step;
      this._tick();
    }
    this._draw();
    if (this.state === 'play') this._raf = requestAnimationFrame(this._loop);
  }

  /** Ventana cerrada o compu apagada: se pausa (al volver, ▶ empieza otra). */
  _pause() {
    this.state = 'ready';
    this.playBtn.hidden = false;
    this.msgEl.textContent = 'Toca ▶ para jugar';
  }

  _tick() {
    if (this.queue.length) this.dir = this.queue.shift();
    const [dx, dy] = DIRS[this.dir];
    const [hx, hy] = this.snake[0];
    const nx = hx + dx;
    const ny = hy + dy;
    const eats = nx === this.food[0] && ny === this.food[1];
    const body = eats ? this.snake : this.snake.slice(0, -1); // la cola se mueve si no come
    if (nx < 0 || ny < 0 || nx >= N || ny >= N || body.some(([x, y]) => x === nx && y === ny)) return this._lose();
    this.snake.unshift([nx, ny]);
    if (eats) {
      this.score++;
      this.scoreEl.textContent = String(this.score).padStart(3, '0');
      this.step = Math.max(MIN_STEP, this.step * 0.97);
      SFX.softPop();
      if (this.snake.length >= N * N) return this._lose(true);
      this._food();
    } else {
      this.snake.pop();
    }
  }

  _lose(won = false) {
    this.state = 'over';
    SFX.error();
    const best = this.game.settings.get('snakeBest') ?? 0;
    const record = this.score > best;
    if (record) this.game.settings.set('snakeBest', this.score);
    this.msgEl.textContent = won ? '¡Llenaste el tablero!' : record ? `¡Récord nuevo: ${this.score}!` : `Chocaste · ${this.score}`;
    this.playBtn.textContent = '▶ Otra vez';
    this.playBtn.hidden = false;
    this.refresh();
  }

  _draw() {
    const x = this.ctx;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        x.fillStyle = (i + j) % 2 ? '#a9d18e' : '#b7da9c';
        x.fillRect(i * CELL, j * CELL, CELL, CELL);
      }
    // Fruta (tunita roja con hojita).
    const [fx, fy] = this.food;
    x.fillStyle = '#e85d4a';
    x.fillRect(fx * CELL + 1, fy * CELL + 2, CELL - 2, CELL - 3);
    x.fillStyle = '#2e8f5a';
    x.fillRect(fx * CELL + 3, fy * CELL, 2, 2);
    // Víbora: cuerpo verde con contorno; la cabeza lleva ojitos hacia donde va.
    this.snake.forEach(([sx, sy], k) => {
      x.fillStyle = '#1d2b36';
      x.fillRect(sx * CELL, sy * CELL, CELL, CELL);
      x.fillStyle = k === 0 ? '#3fa7a0' : k % 2 ? '#5ccf86' : '#4fbf78';
      x.fillRect(sx * CELL + 1, sy * CELL + 1, CELL - 2, CELL - 2);
    });
    const [hx, hy] = this.snake[0];
    const [dx, dy] = DIRS[this.dir];
    x.fillStyle = '#fff';
    const ex = hx * CELL + 3 + dx * 2;
    const ey = hy * CELL + 3 + dy * 2;
    if (dx) {
      x.fillRect(ex, ey - 2, 2, 2);
      x.fillRect(ex, ey + 2, 2, 2);
    } else {
      x.fillRect(ex - 2, ey, 2, 2);
      x.fillRect(ex + 2, ey, 2, 2);
    }
  }
}
