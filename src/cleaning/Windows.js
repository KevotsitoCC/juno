import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { STORE } from '../building/storeConfig.js';
import { RAG_SVG } from './SpillScrub.js';

/**
 * Ventanas sucias (feedback 2026-12-17: "limpiar ventanas").
 *
 *  - Cada vidrio de las ventanas (no la puerta) tiene encima una capa de mugre: un canvas chiquito de pixeles
 *    (polvo, escurridos de lluvia, manitas) con filtro Nearest para que combine con el estilo pixel art.
 *  - Cada día amanecen un poco más sucias (una capa más). La mugre se ve desde afuera y desde adentro.
 *  - Muy sucias (promedio ≥ DIRTY_REP), al empezar el día baja la reputación y te avisa.
 *  - Para limpiar: toca el carrito de limpieza (cuando ya no hay basura) o toca una ventana sucia desde
 *    la vista de la calle. La cámara se acerca a la ventana, el cursor es el trapo y tallas: donde pasa,
 *    se borra la mugre. Limpia una, pasa sola a la siguiente; al final "¡Ventanas limpias!". Esc o "Listo" salen.
 *  - Se guarda el nivel de cada vidrio (0–1); al cargar se vuelven a pintar las capas.
 */
const PX_PER_M = 14; // resolución del canvas de mugre (pixeles por metro: se ve pixeleado a propósito)
const DIRTY_AT = 0.12; // arriba de esto el vidrio cuenta como sucio
const DIRTY_REP = 0.5; // promedio con el que baja la reputación al empezar el día
const CLEAN_AT = 0.06; // la ventana queda limpia con menos de esto
const BRUSH = 0.26; // m: radio del trapo
const GRIME = ['#7a6a4c', '#5f5a4a', '#8a7754', '#6d6352'];

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class Windows {
  constructor(game, canvas, root) {
    this.game = game;
    this.canvas = canvas;
    this.active = false;
    this.queue = []; // ventanas (x) por limpiar en esta sesión
    this.win = null; // ventana actual
    this._down = false;
    this._sound = 0;
    this._checkT = 0;

    this.panes = (game.store.windowPanes ?? []).map((p, i) => this._makePane(p, i));

    this.rag = document.createElement('div');
    this.rag.className = 'rag-cursor';
    this.rag.hidden = true;
    root.appendChild(this.rag);
    this.hud = document.createElement('div');
    this.hud.className = 'scrub-hud';
    this.hud.hidden = true;
    this.hud.innerHTML = '<b>¡Talla!</b><i><s></s></i><button type="button" class="hud-action is-soft">Listo</button>';
    root.appendChild(this.hud);
    this.bar = this.hud.querySelector('s');
    this.hud.querySelector('button').addEventListener('click', () => this.stop());

    const opts = { capture: true };
    canvas.addEventListener('pointerdown', (e) => this._onDown(e), opts);
    canvas.addEventListener('pointermove', (e) => this._onMove(e), opts);
    window.addEventListener('pointerup', () => (this._down = false));
    canvas.addEventListener('click', (e) => this.active && e.stopImmediatePropagation(), opts);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.active && this.stop());
    game.events.on('view:changed', ({ view }) => view?.id !== 'market' && this.stop(true));
    game.events.on('day:start', () => this._newDay());
  }

  // ------------------------------------------------------------------ Mugre

  _makePane({ mesh, win, w, h }, i) {
    const c = document.createElement('canvas');
    c.width = Math.max(8, Math.round(w * PX_PER_M));
    c.height = Math.max(8, Math.round(h * PX_PER_M));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    dirt.position.z = 0.012; // del lado de la calle, pegadita al vidrio
    dirt.renderOrder = 3;
    dirt.visible = false;
    dirt.userData.windowDirt = i;
    mesh.add(dirt);
    return { mesh, dirt, win, w, h, canvas: c, ctx: c.getContext('2d', { willReadFrequently: true }), tex, level: 0, seed: i * 97 + 13 };
  }

  /** Pinta una capa de mugre (un día) en un vidrio. */
  _layer(p) {
    const { ctx, canvas: c } = p;
    const W = c.width;
    const H = c.height;
    let s = (p.seed = (p.seed * 9301 + 49297) % 233280);
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    ctx.save();
    // Polvo parejo, más abajo que arriba.
    for (let y = 0; y < H; y++) {
      ctx.globalAlpha = 0.2 + 0.18 * (y / H);
      ctx.fillStyle = GRIME[y % GRIME.length];
      ctx.fillRect(0, y, W, 1);
    }
    // Manchones.
    for (let i = 0; i < (W * H) / 70; i++) {
      ctx.globalAlpha = 0.3 + rnd() * 0.3;
      ctx.fillStyle = GRIME[Math.floor(rnd() * GRIME.length)];
      const r = 1 + Math.floor(rnd() * 3);
      ctx.fillRect(Math.floor(rnd() * W), Math.floor(rnd() * H), r + 1, r);
    }
    // Escurridos (lluvia / polvo que bajó).
    for (let i = 0; i < W / 6; i++) {
      ctx.globalAlpha = 0.35 + rnd() * 0.25;
      ctx.fillStyle = GRIME[1];
      const x = Math.floor(rnd() * W);
      const y = Math.floor(rnd() * H * 0.4);
      ctx.fillRect(x, y, 1, Math.floor(H * (0.3 + rnd() * 0.5)));
    }
    // Manitas (a la altura de los niños).
    for (let i = 0; i < 2; i++) {
      if (rnd() < 0.4) continue;
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#5a4c38';
      const x = Math.floor(rnd() * (W - 5));
      const y = Math.floor(H * (0.55 + rnd() * 0.3));
      ctx.fillRect(x + 1, y + 2, 3, 3); // palma
      for (let f = 0; f < 4; f++) ctx.fillRect(x + f, y, 1, 2); // dedos
    }
    ctx.restore();
  }

  /** Promedio de mugre del vidrio (0–1), leyendo el alfa del canvas. */
  _measure(p) {
    const d = p.ctx.getImageData(0, 0, p.canvas.width, p.canvas.height).data;
    let a = 0;
    for (let i = 3; i < d.length; i += 4) a += d[i];
    p.level = Math.min(1, a / (d.length / 4) / 255 / 0.7); // ~0.7 de alfa = "muy sucio"
    p.dirt.visible = p.level > 0.005;
    return p.level;
  }

  _newDay() {
    if ((this.game.dayCycle?.day ?? 1) <= 1) return; // la tienda empieza con las ventanas limpias
    for (const p of this.panes) {
      this._layer(p);
      p.tex.needsUpdate = true;
      this._measure(p);
    }
    const avg = this.average;
    if (avg >= DIRTY_REP) {
      this.game.reputation?.add(-1, 'windows');
      setTimeout(() => this.game.hud?.notices?.toast('Las ventanas están sucias. Límpialas con el carrito de limpieza.'), 2500);
    }
  }

  get average() {
    if (!this.panes.length) return 0;
    return this.panes.reduce((s, p) => s + p.level, 0) / this.panes.length;
  }

  /** Ventanas (por su x) que tienen algún vidrio sucio. */
  get dirtyWindows() {
    const out = [];
    for (const p of this.panes) if (p.level > DIRTY_AT && !out.includes(p.win)) out.push(p.win);
    return out.sort((a, b) => a - b);
  }

  // ------------------------------------------------------------------ Limpiar

  /** Empieza a limpiar (todas las sucias, o empezando por la ventana `first`). */
  start(first = null) {
    const g = this.game;
    const dirty = this.dirtyWindows;
    if (!dirty.length) return g.hud?.notices?.toast('Las ventanas están limpias.');
    if (this.active) return;
    const queue = first != null && dirty.includes(first) ? [first, ...dirty.filter((x) => x !== first)] : dirty;
    if (g.views.current?.id !== 'market') g.views.switchTo('market');
    this.queue = queue;
    this.active = true;
    this._pendingGo = true; // la cámara va a la ventana cuando termine el cambio de vista (update)
    this.rag.innerHTML = RAG_SVG('#8b7d62');
    this.rag.hidden = false;
    this.canvas.classList.add('is-scrubbing');
    this.hud.hidden = false;
    document.getElementById('ui-root')?.classList.add('is-scrub');
  }

  update() {
    if (!this.active || !this._pendingGo) return;
    const g = this.game;
    if (g.views.current?.id !== 'market' || (g.screenTransition && g.screenTransition.phase !== 'idle') || g.cameraRig.isMoving) return;
    this._pendingGo = false;
    this._goTo(this.queue.shift());
  }

  _goTo(win) {
    this.win = win;
    const o = STORE.windows.find((w) => w.x === win) ?? STORE.windows[0];
    const cy = (o.y0 + o.y1) / 2;
    const cam = this.game.cameraRig;
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight) || 1.6;
    const fov = 50;
    const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect);
    const dist = Math.max(2.4, (o.w / 2 + 0.5) / Math.tan(halfH));
    cam.setLookOffset(0, 0);
    cam.goTo({ id: 'window', position: [o.x, cy + 0.25, STORE.depth / 2 + dist], target: [o.x, cy, STORE.depth / 2], fov }, { duration: 0.7 });
    this._progress();
    SFX.whoosh?.();
  }

  stop(instant = false) {
    if (!this.active) return;
    this.active = false;
    this._pendingGo = false;
    this.win = null;
    this.queue = [];
    this._down = false;
    this.rag.hidden = true;
    this.hud.hidden = true;
    this.canvas.classList.remove('is-scrubbing');
    document.getElementById('ui-root')?.classList.remove('is-scrub');
    const view = this.game.views.current;
    if (!instant && view?.id === 'market') this.game.cameraRig.goTo(view.getCameraPreset(), { duration: 0.7 });
  }

  _panesOf(win) {
    return this.panes.filter((p) => p.win === win);
  }

  _hitPane(e, onlyDirty = false) {
    const r = this.canvas.getBoundingClientRect();
    _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
    const list = this.panes.filter((p) => p.dirt.visible && (!onlyDirty || p.level > DIRTY_AT)).map((p) => p.dirt);
    const hit = _ray.intersectObjects(list, false)[0];
    if (!hit) return null;
    return { pane: this.panes[hit.object.userData.windowDirt], uv: hit.uv };
  }

  /** ¿Se puede tocar una ventana sucia desde la calle para empezar? */
  _canStartFromStreet() {
    const g = this.game;
    return g.views.current?.id === 'market' && !g.cameraRig.isMoving && !g.buildMode?.active && !g.cinematic && !g.computer?.isOpen;
  }

  _onDown(e) {
    if (!this.active) {
      if (e.button !== 0 || !this._canStartFromStreet()) return;
      const hit = this._hitPane(e, true);
      if (!hit) return;
      e.stopImmediatePropagation();
      SFX.click();
      this.start(hit.pane.win);
      return;
    }
    e.stopImmediatePropagation();
    if (e.button !== 0) return;
    this._down = true;
    this._scrub(e);
  }

  _onMove(e) {
    if (!this.active) {
      if (this._canStartFromStreet() && this._hitPane(e, true)) this.canvas.style.cursor = 'pointer';
      return;
    }
    e.stopImmediatePropagation();
    this.rag.style.transform = `translate(${e.clientX}px, ${e.clientY}px) rotate(${this._wobble ?? 0}deg)`;
    this._scrub(e); // feedback 2026-12-18: basta con pasar el trapo encima, sin dar clic
  }

  _scrub(e) {
    if (this.game.cameraRig.isMoving || this._pendingGo) return;
    const hit = this._hitPane(e);
    if (!hit || hit.pane.win !== this.win) return;
    const p = hit.pane;
    const x = hit.uv.x * p.canvas.width;
    const y = (1 - hit.uv.y) * p.canvas.height;
    const r = BRUSH * PX_PER_M;
    const ctx = p.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 0.55; // cada pasada quita una parte: hay que tallar
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    p.tex.needsUpdate = true;
    this._wobble = Math.sin(performance.now() * 0.03) * 14;
    const now = performance.now();
    if (now - this._sound > 160) {
      this._sound = now;
      SFX.scrub?.();
    }
    if (now - this._checkT > 120) {
      this._checkT = now;
      this._measure(p);
      this._progress();
    }
  }

  _progress() {
    const panes = this._panesOf(this.win);
    const dirt = panes.reduce((s, p) => s + p.level, 0) / Math.max(1, panes.length);
    if (!this._startDirt || this._startWin !== this.win) {
      this._startWin = this.win;
      this._startDirt = Math.max(dirt, 0.01);
    }
    const done = Math.max(0, Math.min(1, 1 - dirt / this._startDirt));
    this.bar.style.width = `${Math.round(done * 100)}%`;
    if (this.active && panes.length && panes.every((p) => p.level < CLEAN_AT)) this._windowDone(panes);
  }

  _windowDone(panes) {
    for (const p of panes) {
      p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
      p.tex.needsUpdate = true;
      this._measure(p);
    }
    SFX.sparkle();
    this.hud.classList.remove('is-done');
    void this.hud.offsetWidth;
    this.hud.classList.add('is-done');
    this._startDirt = 0;
    this.queue = this.queue.filter((x) => this.dirtyWindows.includes(x));
    if (this.queue.length) return this._goTo(this.queue.shift());
    this.game.hud?.notices?.toast('¡Ventanas limpias!');
    this.game.events.emit('windows:cleaned');
    setTimeout(() => this.stop(), 500);
  }

  // ------------------------------------------------------------------ Partida

  serialize() {
    return this.panes.map((p) => Math.round(p.level * 100) / 100);
  }

  load(levels = []) {
    this.panes.forEach((p, i) => {
      p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
      const target = levels[i] ?? 0;
      for (let k = 0; k < 6 && this._measure(p) < target - 0.02; k++) this._layer(p);
      p.tex.needsUpdate = true;
      this._measure(p);
    });
  }
}
