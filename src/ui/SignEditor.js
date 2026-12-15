import { StoreSign, DEFAULT_SIGN } from '../building/StoreSign.js';

const BRUSH_SIZES = [6, 14, 28];
const SWATCHES = ['#fff8e7', '#1f2a36', '#e85d4a', '#f6c344', '#3fa7a0', '#4b55d9', '#5fd17a', '#c04fd9'];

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
    this.el.innerHTML = `
      <header class="md-head"><h2>Editar letrero</h2><button type="button" class="md-close" aria-label="Cerrar">×</button></header>
      <p class="md-sub">Cambia el texto y los colores, o dibuja encima con el pincel. Se ve en la tienda al aplicar.</p>
      <div class="se-stage"><canvas class="se-canvas" width="${width}" height="${height}"></canvas></div>
      <div class="se-tools">
        <label>Nombre <input type="text" class="se-title" maxlength="14"></label>
        <label>Subtítulo <input type="text" class="se-subtitle" maxlength="16"></label>
        <label>Fondo <input type="color" class="se-bg"></label>
        <label>Letras <input type="color" class="se-fg"></label>
        <label>Detalles <input type="color" class="se-accent"></label>
      </div>
      <div class="se-tools se-brush">
        <span>Pincel</span>
        <div class="se-swatches">${SWATCHES.map((c) => `<button type="button" data-color="${c}" style="--sw:${c}" aria-label="Color ${c}"></button>`).join('')}<input type="color" class="se-color" value="#1f2a36" aria-label="Otro color"></div>
        <div class="se-sizes">${BRUSH_SIZES.map((s, i) => `<button type="button" data-size="${s}" aria-label="Tamaño ${i + 1}"><i style="--s:${4 + i * 5}px"></i></button>`).join('')}</div>
        <button type="button" class="hud-action se-eraser">Borrador</button>
        <button type="button" class="hud-action se-wipe">Borrar dibujo</button>
      </div>
      <footer class="md-foot">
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
    this.brush = { color: '#1f2a36', size: BRUSH_SIZES[1], erase: false };

    $('.md-close').addEventListener('click', () => this.close());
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
    $('.se-eraser').addEventListener('click', () => {
      this.brush.erase = !this.brush.erase;
      this._renderTools();
    });
    $('.se-wipe').addEventListener('click', () => {
      this.paintCtx.clearRect(0, 0, width, height);
      this._redraw();
    });
    $('.se-reset').addEventListener('click', () => {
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
    this.el.hidden = false;
    this._renderTools();
    this._redraw();
  }

  close() {
    this.el.hidden = true;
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
    this._renderTools();
  }

  _renderTools() {
    this.el.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('is-active', !this.brush.erase && b.dataset.color === this.brush.color));
    this.el.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.size) === this.brush.size));
    this.el.querySelector('.se-eraser').classList.toggle('is-primary', this.brush.erase);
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
