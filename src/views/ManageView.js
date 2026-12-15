import { BaseView } from './BaseView.js';
import { CAMERA_PRESETS } from '../camera/cameraPresets.js';

/**
 * Manage (Etapa 15): cámara que gira alrededor de la tienda y se acerca/aleja.
 *  - Girar: arrastrar en un espacio vacío (o clic derecho / rueda presionada), teclas Q / E, botones ⟲ ⟳.
 *  - Zoom: rueda del mouse, pellizco con dos dedos, teclas + / −, botones.
 *  - Arrastrar un mueble lo mueve directo (ver BuildMode); arrastrar sobre la basura la barre.
 * La pared que queda entre la cámara y la tienda se baja sola según hacia dónde mires.
 */
const T = [0, 0, 0.6]; // centro de la tienda (a donde mira)
const BASE = CAMERA_PRESETS.manage;
const D0 = Math.hypot(BASE.position[0] - T[0], BASE.position[1] - T[1], BASE.position[2] - T[2]);
const PITCH = Math.asin((BASE.position[1] - T[1]) / D0); // inclinación del encuadre original (~55°)
const ZOOM = { min: 11, max: 30 };
const STEP = Math.PI / 4; // Q / E y botones: 45°

export class ManageView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'manage',
      label: 'Manage',
      key: '4',
      preset: BASE,
      cutaway: ['back'],
      roof: false,
      showGrid: true,
      description: 'Arrastra un mueble para moverlo; arrastra en el piso para girar la vista y usa la rueda para acercarte. Clic en un mueble: sus productos y precios.',
      features: ['Comprar muebles nuevos'],
    });
    const yaw0 = Math.atan2(BASE.position[0] - T[0], BASE.position[2] - T[2]);
    this.orbit = { yaw: yaw0, toYaw: yaw0, dist: D0, toDist: D0 };
    this._drag = null; // { id, x, y, yaw } girando con el mouse/dedo
    this._pinch = new Map(); // pointerId → {x, y} (dos dedos = zoom)
    this._cutKey = 'back';
    this._bindInput(game.renderer.domElement);
  }

  get active() {
    const g = this.game;
    return g.views.current === this && !g.screenTransition.active;
  }

  /** Encuadre actual según el giro y el zoom. */
  getCameraPreset() {
    const { yaw, dist } = this.orbit;
    const h = Math.cos(PITCH) * dist;
    return {
      position: [T[0] + Math.sin(yaw) * h, T[1] + Math.sin(PITCH) * dist, T[2] + Math.cos(yaw) * h],
      target: T,
      fov: BASE.fov,
    };
  }

  rotate(dir) {
    this.orbit.toYaw += dir * STEP;
  }

  zoom(factor) {
    this.orbit.toDist = Math.min(ZOOM.max, Math.max(ZOOM.min, this.orbit.toDist * factor));
  }

  _bindInput(canvas) {
    // ¿El arrastre empieza en el piso vacío? (no en un mueble que se pueda mover ni en basura)
    const emptyAt = (e) => {
      const si = this.game.stockInput;
      si._setPointer(e);
      return !si._trashAt() && !this.game.buildMode.movableAt();
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.game.buildMode.active) return;
      this._pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._pinch.size === 2) {
        this._drag = null; // dos dedos: zoom
        const [a, b] = [...this._pinch.values()];
        this._pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        return;
      }
      const orbitButton = e.button === 2 || e.button === 1;
      if (orbitButton || (e.button === 0 && emptyAt(e))) {
        this._drag = { id: e.pointerId, x: e.clientX, moved: false };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      if (this._pinch.has(e.pointerId)) this._pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._pinch.size === 2 && this._pinchDist) {
        const [a, b] = [...this._pinch.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoom(this._pinchDist / Math.max(d, 1));
        this._pinchDist = d;
        return;
      }
      const dr = this._drag;
      if (!dr || dr.id !== e.pointerId) return;
      const dx = e.clientX - dr.x;
      if (!dr.moved && Math.abs(dx) < 4) return;
      dr.moved = true;
      dr.x = e.clientX;
      this.orbit.toYaw -= dx * 0.008;
      this.orbit.yaw = this.orbit.toYaw; // sigue al dedo sin retraso
      canvas.style.cursor = 'grabbing';
    });
    const end = (e) => {
      this._pinch.delete(e.pointerId);
      if (this._pinch.size < 2) this._pinchDist = 0;
      if (this._drag?.id !== e.pointerId) return;
      if (this._drag.moved) {
        canvas.style.cursor = '';
        // Evita que el clic al soltar seleccione algo (solo el clic de este arrastre).
        const swallow = (c) => c.stopImmediatePropagation();
        canvas.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => canvas.removeEventListener('click', swallow, { capture: true }), 0);
      }
      this._drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => this.active && e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.zoom(Math.exp(e.deltaY * 0.0012));
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (!this.active || e.target.closest?.('input, textarea')) return;
      if (e.key === 'q' || e.key === 'Q') this.rotate(-1);
      if (e.key === 'e' || e.key === 'E') this.rotate(1);
      if (e.key === '+' || e.key === '=') this.zoom(0.85);
      if (e.key === '-' || e.key === '_') this.zoom(1 / 0.85);
    });
  }

  update(dt = 0.016) {
    super.update(dt);
    if (!this.active) return;
    const o = this.orbit;
    const k = Math.min(1, dt * 9);
    const moving = Math.abs(o.toYaw - o.yaw) > 1e-4 || Math.abs(o.toDist - o.dist) > 1e-3;
    if (moving) {
      o.yaw += (o.toYaw - o.yaw) * k;
      o.dist += (o.toDist - o.dist) * k;
    }
    if (moving && !this.game.cameraRig.isMoving) this.game.cameraRig.goTo(this.getCameraPreset(), { instant: true });
    this._updateCutaway();
  }

  /** Baja la(s) pared(es) del lado de la cámara. */
  _updateCutaway() {
    const sx = Math.sin(this.orbit.yaw);
    const sz = Math.cos(this.orbit.yaw);
    const cut = [];
    if (sz < -0.38) cut.push('back');
    if (sz > 0.38) cut.push('front');
    if (sx < -0.38) cut.push('left');
    if (sx > 0.38) cut.push('right');
    const key = cut.join(',');
    if (key === this._cutKey) return;
    this._cutKey = key;
    this.cutaway = cut;
    this.game.store.setCutaway(cut);
  }
}
