import { StoreSign, DEFAULT_SIGN } from '../building/StoreSign.js';

const BRUSH_SIZES = [6, 14, 28];
const SWATCHES = ['#fff8e7', '#1f2a36', '#e85d4a', '#f6c344', '#3fa7a0', '#4b55d9', '#5fd17a', '#c04fd9', '#ff7eb6', '#f28b3c'];
/** Sellos: se estampan con un clic, del color del pincel. */
const STAMPS = ['★', '♥', '✦', '●', '☀', '➜'];
/** Estilos rápidos: solo cambian colores (el texto se queda). */
const PRESETS = [
  { name: 'Clásico', bg: '#e85d4a', fg: '#fff8e7', accent: '#f6c344' },
  { name: 'Neón', bg: '#2a1d45', fg: '#ff7eb6', accent: '#7fe3ff' },
  { name: 'Tradicional', bg: '#f6c344', fg: '#c0392b', accent: '#2e8b57' },
  { name: 'Pastel', bg: '#bfe9dc', fg: '#3a4a8a', accent: '#ff9ec4' },
  { name: 'Fonda', bg: '#2e8b57', fg: '#fff4e0', accent: '#e85d4a' },
  { name: 'Nocturno', bg: '#1f2a36', fg: '#f6c344', accent: '#e85d4a' },
];

/**
 * Editor tipo Paint del letrero (vista Mercado → "Editar letrero").
 *  - Textos y colores del diseño base.
 *  - Pincel con colores y tres tamaños, borrador y "Borrar dibujo".
 *  - "Aplicar" pinta el letrero 3D; nada cambia hasta aplicar.
 * Se trabaja a la resolución real del letrero (1024 px de ancho) y se muestra escalado.
 */
export class SignEditor {
  constructor(mount, game) {
    this.game = game;
    this.sign = game.store.sign;
    const { width, height } = this.sign.canvas;
    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-sign';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Editar letrero');
    this.el.className = 'hud-sign sg-studio';
    this.el.innerHTML = `
      <div class="sg-top">
        <span class="sg-tag">Taller de rótulos</span>
        <h2>Pinta el letrero de tu tienda</h2>
        <button type="button" class="sg-close md-close" aria-label="Cerrar">✕</button>
      </div>
      <div class="sg-body">
        <aside class="sg-tools" aria-label="Herramientas">
          <button type="button" class="sg-tool" data-mode="brush" title="Pincel"><b>✎</b>Pincel</button>
          <button type="button" class="sg-tool se-eraser" data-mode="erase" title="Borrador"><b>◧</b>Borrador</button>
          <button type="button" class="sg-tool" data-mode="stamp" title="Sellos"><b>★</b>Sellos</button>
          <div class="sg-group"><span>Tamaño</span><div class="se-sizes">${BRUSH_SIZES.map((sz, i) => `<button type="button" data-size="${sz}" aria-label="Tamaño ${i + 1}"><i style="--s:${5 + i * 6}px"></i></button>`).join('')}</div></div>
          <div class="sg-group sg-stamps"><span>Sello</span><div>${STAMPS.map((st) => `<button type="button" data-stamp="${st}">${st}</button>`).join('')}</div></div>
          <button type="button" class="sg-tool sg-small se-undo" title="Deshacer (Ctrl+Z)" disabled><b>↶</b>Deshacer</button>
          <button type="button" class="sg-tool sg-small se-wipe"><b>⌫</b>Borrar dibujo</button>
        </aside>
        <main class="sg-stage">
          <div class="sg-facade">
            <div class="sg-sign"><canvas class="se-canvas" width="${width}" height="${height}"></canvas></div>
            <div class="sg-awning"></div>
            <div class="sg-front"><i></i><i class="is-door"></i><i></i></div>
          </div>
          <p class="sg-hint">Dibuja directo sobre el letrero. Así se verá en la calle cuando le des <b>Aplicar</b>.</p>
          <div class="se-swatches sg-palette" aria-label="Colores del pincel">${SWATCHES.map((c) => `<button type="button" data-color="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('')}<label class="sg-more" title="Otro color"><input type="color" class="se-color" value="#1f2a36" aria-label="Otro color">+</label></div>
        </main>
        <aside class="sg-side">
          <h3>Texto</h3>
          <label class="sg-field">Nombre <input type="text" class="se-title" maxlength="14"></label>
          <label class="sg-field">Subtítulo <input type="text" class="se-subtitle" maxlength="16"></label>
          <h3>Pintura</h3>
          <div class="sg-pots">
            <label class="sg-pot"><input type="color" class="se-bg"><span>Fondo</span></label>
            <label class="sg-pot"><input type="color" class="se-fg"><span>Letras</span></label>
            <label class="sg-pot"><input type="color" class="se-accent"><span>Detalles</span></label>
          </div>
          <h3>Estilos rápidos</h3>
          <div class="sg-presets">${PRESETS.map((pr, i) => `<button type="button" data-preset="${i}" style="--a:${pr.bg};--b:${pr.fg};--c:${pr.accent}"><i></i>${pr.name}</button>`).join('')}</div>
        </aside>
      </div>
      <footer class="sg-foot">
        <button type="button" class="hud-action se-reset">Diseño original</button>
        <button type="button" class="hud-action is-primary se-apply">Aplicar al letrero</button>
      </footer>
    `;
    mount.appendChild(this.el);
    const $ = (s) => this.el.querySelector(s);
    this.view = $('.se-canvas');
    this.viewCtx = this.view.getContext('2d');
    this.paint = document.createElement('canvas');
    this.paint.width = width;
    this.paint.height = height;
    this.paintCtx = this.paint.getContext('2d');
    this.inputs = { title: $('.se-title'), subtitle: $('.se-subtitle'), bg: $('.se-bg'), fg: $('.se-fg'), accent: $('.se-accent') };
    this.brush = { color: '#1f2a36', size: BRUSH_SIZES[1], erase: false, mode: 'brush', stamp: STAMPS[0] };

    $('.md-close').addEventListener('click', () => this.close());
    $('.sg-tools').addEventListener('click', (e) => {
      const t = e.target.closest('[data-mode]');
      if (t) {
        this.brush.mode = t.dataset.mode;
        this.brush.erase = t.dataset.mode === 'erase';
        this._renderTools();
      }
      const st = e.target.closest('[data-stamp]');
      if (st) {
        this.brush.stamp = st.dataset.stamp;
        this.brush.mode = 'stamp';
        this.brush.erase = false;
        this._renderTools();
      }
    });
    $('.sg-presets').addEventListener('click', (e) => {
      const b = e.target.closest('[data-preset]');
      if (!b) return;
      const pr = PRESETS[Number(b.dataset.preset)];
      for (const k of ['bg', 'fg', 'accent']) this.inputs[k].value = pr[k];
      this._redraw();
    });
    Object.values(this.inputs).forEach((input) => input.addEventListener('input', () => this._redraw()));
    $('.se-swatches').addEventListener('click', (e) => {
      const b = e.target.closest('[data-color]');
      if (b) this._setColor(b.dataset.color);
    });
    $('.se-color').addEventListener('input', (e) => this._setColor(e.target.value));
    $('.se-sizes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-size]');
      if (!b) return;
      this.brush.size = Number(b.dataset.size);
      this._renderTools();
    });
    // Feedback 2026-12-17: "ponerle un control Z". Antes de cada trazo, sello o borrado se guarda cómo estaba.
    this.history = [];
    this.undoBtn = $('.se-undo');
    this.undoBtn.addEventListener('click', () => this.undo());
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.closest?.('input, textarea')) return;
      e.preventDefault();
      this.undo();
    });
    $('.se-wipe').addEventListener('click', () => {
      this._snapshot();
      this.paintCtx.clearRect(0, 0, width, height);
      this._redraw();
    });
    $('.se-reset').addEventListener('click', () => {
      this._snapshot();
      this._fillInputs(DEFAULT_SIGN);
      this.paintCtx.clearRect(0, 0, width, height);
      this._redraw();
    });
    $('.se-apply').addEventListener('click', () => this._apply());

    // Pintar con el mouse o el dedo.
    let last = null;
    const pos = (e) => {
      const r = this.view.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
    };
    this.view.addEventListener('pointerdown', (e) => {
      this.view.setPointerCapture(e.pointerId);
      last = pos(e);
      this._snapshot(); // un trazo completo (hasta soltar) se deshace de un jalón
      if (this.brush.mode === 'stamp') {
        this._stamp(last);
        last = null; // un sello por clic
        return;
      }
      this._stroke(last, last);
    });
    this.view.addEventListener('pointermove', (e) => {
      if (!last) return;
      const p = pos(e);
      this._stroke(last, p);
      last = p;
    });
    const end = () => (last = null);
    this.view.addEventListener('pointerup', end);
    this.view.addEventListener('pointercancel', end);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && !this.el.hidden && this.close());
    game.events.on('view:changed', () => this.close());
  }

  open() {
    // Empieza desde lo que tiene el letrero ahora.
    this._fillInputs(this.sign.options);
    this.paintCtx.clearRect(0, 0, this.paint.width, this.paint.height);
    this.paintCtx.drawImage(this.sign.paint, 0, 0);
    this.history = [];
    this._renderUndo();
    this.el.hidden = false;
    this._renderTools();
    this._redraw();
  }

  close() {
    this.el.hidden = true;
  }

  /** Guarda el dibujo como está (máx. 20 pasos atrás). */
  _snapshot() {
    const { width, height } = this.paint;
    this.history.push(this.paintCtx.getImageData(0, 0, width, height));
    if (this.history.length > 20) this.history.shift();
    this._renderUndo();
  }

  /** Regresa el dibujo al paso anterior. */
  undo() {
    const img = this.history.pop();
    if (!img) return;
    this.paintCtx.putImageData(img, 0, 0);
    this._renderUndo();
    this._redraw();
  }

  _renderUndo() {
    if (this.undoBtn) this.undoBtn.disabled = !this.history.length;
  }

  _fillInputs(o) {
    for (const [k, input] of Object.entries(this.inputs)) input.value = o[k];
  }

  _options() {
    return Object.fromEntries(Object.entries(this.inputs).map(([k, input]) => [k, input.value]));
  }

  _setColor(c) {
    this.brush.color = c;
    this.brush.erase = false;
    if (this.brush.mode === 'erase') this.brush.mode = 'brush';
    this._renderTools();
  }

  _renderTools() {
    this.el.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('is-active', !this.brush.erase && b.dataset.color === this.brush.color));
    this.el.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.size) === this.brush.size));
    this.el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === this.brush.mode));
    this.el.querySelectorAll('[data-stamp]').forEach((b) => b.classList.toggle('is-active', this.brush.mode === 'stamp' && b.dataset.stamp === this.brush.stamp));
    this.view.dataset.mode = this.brush.mode;
  }

  _stroke(a, b) {
    const ctx = this.paintCtx;
    ctx.save();
    ctx.globalCompositeOperation = this.brush.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = this.brush.color;
    ctx.lineWidth = this.brush.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + 0.01, b.y);
    ctx.stroke();
    ctx.restore();
    this._redraw();
  }

  /** Sello: el símbolo elegido, del color del pincel, del tamaño del pincel (×4), un poco girado. */
  _stamp(p) {
    const ctx = this.paintCtx;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((Math.random() - 0.5) * 0.4);
    ctx.fillStyle = this.brush.color;
    ctx.font = `900 ${this.brush.size * 4}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.brush.stamp, 0, 0);
    ctx.restore();
    this._redraw();
  }

  _redraw() {
    const { width, height } = this.view;
    StoreSign.drawBase(this.viewCtx, width, height, this._options());
    this.viewCtx.drawImage(this.paint, 0, 0);
  }

  _apply() {
    this.sign.options = { ...this.sign.options, ...this._options() };
    this.sign.setPaint(this.paint);
    this.game.events.emit('sign:changed');
    this.game.hud.notices.toast('Letrero actualizado.');
    this.close();
  }
}
