import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { BaseView } from './BaseView.js';
import { CAMERA_PRESETS } from '../camera/cameraPresets.js';
import { STORE } from '../building/storeConfig.js';

/**
 * Manage (Etapa 15): cámara que gira alrededor de la tienda y se acerca/aleja.
 *  - Mover: arrastrar con clic izquierdo en el piso (un dedo en celular).
 *  - Girar: clic derecho / rueda presionada y arrastrar, dos dedos, teclas Q / E, botones ⟲ ⟳.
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
// Etapa 17: de cerca la cámara baja un poco (se ven los muebles de frente) y de lejos se ve más desde arriba.
const PITCH_NEAR = 0.78;
const PITCH_FAR = PITCH + 0.1;
const BOUNDS = { x: [-6.5, 6.5], z: [-4.5, 5.5] }; // hasta dónde se mueve el centro de la vista (dentro de la tienda)
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
// Etapa 18: "enfoque" — todo lo de afuera de la tienda se oscurece. Esquinas de la caja de la tienda (un poco más grande).
const HX = STORE.width / 2 + 0.35;
const HZ = STORE.depth / 2 + 0.35;
const CORNERS = [];
for (const y of [0, STORE.wallHeight]) for (const x of [-HX, HX]) for (const z of [-HZ, HZ]) CORNERS.push(new THREE.Vector3(x, y, z));
const _p = new THREE.Vector3();

/** Envolvente convexa (cadena monótona) de puntos [x, y] en pantalla. */
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  const up = [];
  for (const p of pts) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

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
      description: 'Arrastra un mueble para moverlo; arrastra el piso para mover la vista, con clic derecho la giras y con la rueda te acercas. Clic en un mueble: sus productos y precios.',
      features: ['Comprar muebles nuevos'],
    });
    const yaw0 = Math.atan2(BASE.position[0] - T[0], BASE.position[2] - T[2]);
    this.orbit = { yaw: yaw0, toYaw: yaw0, dist: D0, toDist: D0, tx: T[0], tz: T[2], toTx: T[0], toTz: T[2] };
    this._drag = null; // { id, x, y, yaw } girando con el mouse/dedo
    this._pinch = new Map(); // pointerId → {x, y} (dos dedos = zoom)
    this._cutKey = 'back';
    this._bindInput(game.renderer.domElement);
    game.events.on('view:changed', ({ view }) => this._focusEl && (this._focusEl.style.display = view === this ? '' : 'none'));
  }

  /**
   * Capa oscura sobre todo lo que no es la tienda (SVG con un hueco del tamaño de la tienda en pantalla).
   * Barato: 8 puntos proyectados por frame y un path.
   */
  _updateFocus() {
    if (!this._focusEl) {
      const root = this.game.hud?.root;
      if (!root) return;
      this._focusEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this._focusEl.setAttribute('class', 'manage-focus');
      this._focusEl.innerHTML = '<path fill-rule="evenodd"/>';
      root.prepend(this._focusEl);
    }
    const w = this._focusEl.clientWidth || innerWidth;
    const h = this._focusEl.clientHeight || innerHeight;
    const cam = this.game.cameraRig.camera;
    const pts = CORNERS.map((c) => {
      _p.copy(c).project(cam);
      return [((_p.x + 1) / 2) * w, ((1 - _p.y) / 2) * h];
    });
    const hole = hull(pts).map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + 'Z';
    const d = `M-10 -10H${w + 10}V${h + 10}H-10Z${hole}`;
    if (d !== this._focusD) this._focusEl.firstChild.setAttribute('d', (this._focusD = d));
  }

  get active() {
    const g = this.game;
    return g.views.current === this && !g.screenTransition.active;
  }

  /** Encuadre actual según el giro y el zoom. */
  getCameraPreset() {
    const { yaw, dist, tx, tz } = this.orbit;
    const k = THREE.MathUtils.clamp((dist - ZOOM.min) / (ZOOM.max - ZOOM.min), 0, 1);
    const pitch = THREE.MathUtils.lerp(PITCH_NEAR, PITCH_FAR, k);
    const h = Math.cos(pitch) * dist;
    return {
      position: [tx + Math.sin(yaw) * h, T[1] + Math.sin(pitch) * dist, tz + Math.cos(yaw) * h],
      target: [tx, T[1], tz],
      fov: BASE.fov,
    };
  }

  rotate(dir) {
    this.orbit.toYaw += dir * STEP;
    SFX.swish();
  }

  /**
   * Zoom. Con el mouse (e) se acerca HACIA donde apunta, como en los mapas; al alejarse regresa poco a poco
   * al centro de la tienda. Sin punto (botones, teclas, pellizco) solo cambia la distancia.
   */
  zoom(factor, e = null) {
    const o = this.orbit;
    const before = o.toDist;
    o.toDist = Math.min(ZOOM.max, Math.max(ZOOM.min, o.toDist * factor));
    const step = 1 - o.toDist / before; // > 0 acercando, < 0 alejando
    if (!step) return;
    if (step > 0 && e) {
      const r = this.game.renderer.domElement.getBoundingClientRect();
      _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
      if (_ray.ray.intersectPlane(_floor, _hit)) {
        o.toTx += (_hit.x - o.toTx) * step;
        o.toTz += (_hit.z - o.toTz) * step;
      }
    } else if (step < 0) {
      const back = Math.min(1, -step * 2.2);
      o.toTx += (T[0] - o.toTx) * back;
      o.toTz += (T[2] - o.toTz) * back;
    }
    o.toTx = THREE.MathUtils.clamp(o.toTx, ...BOUNDS.x);
    o.toTz = THREE.MathUtils.clamp(o.toTz, ...BOUNDS.z);
  }

  /** Punto del piso bajo el mouse/dedo (o null). */
  _floorAt(e, out = _hit) {
    const r = this.game.renderer.domElement.getBoundingClientRect();
    _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
    return _ray.ray.intersectPlane(_floor, out);
  }

  /** Aplica ya el encuadre (para que el piso siga exactamente al mouse mientras arrastras). */
  _snap() {
    const o = this.orbit;
    o.toTx = THREE.MathUtils.clamp(o.toTx, ...BOUNDS.x);
    o.toTz = THREE.MathUtils.clamp(o.toTz, ...BOUNDS.z);
    o.tx = o.toTx;
    o.tz = o.toTz;
    o.yaw = o.toYaw;
    this.game.cameraRig.goTo(this.getCameraPreset(), { instant: true });
  }

  /**
   * Etapa 18 (pedido del equipo):
   *  - Clic izquierdo y arrastrar en el piso: MUEVE la vista (el piso se queda pegado al mouse, como un mapa).
   *  - Clic derecho (o rueda presionada) y arrastrar: GIRA alrededor de la tienda.
   *  - Celular: un dedo mueve, dos dedos acercan (pellizco) y giran.
   * Se captura el puntero: aunque el mouse salga del canvas o pase sobre un botón, el arrastre no se "pega"
   * (antes, soltar fuera de la ventana dejaba el giro activo y parecía que dejaba de funcionar).
   */
  _bindInput(canvas) {
    // ¿El arrastre empieza en el piso vacío? (no en un mueble que se pueda mover ni en basura)
    const emptyAt = (e) => {
      const si = this.game.stockInput;
      si._setPointer(e);
      return !si._trashAt() && !this.game.buildMode.movableAt();
    };
    const touches = this._pinch;
    const twoFinger = () => {
      const [p, q] = [...touches.values()];
      return { d: Math.hypot(p.x - q.x, p.y - q.y), a: Math.atan2(q.y - p.y, q.x - p.x) };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.game.buildMode.active || this.game.spillScrub?.active) return;
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          this._endDrag();
          this._two = twoFinger();
          return;
        }
      }
      if (this._drag) return;
      const mode = e.button === 2 || e.button === 1 ? 'orbit' : e.button === 0 && emptyAt(e) ? 'pan' : null;
      if (!mode) return;
      const grab = mode === 'pan' ? this._floorAt(e, new THREE.Vector3()) : null;
      if (mode === 'pan' && !grab) return;
      this._drag = { id: e.pointerId, mode, x: e.clientX, y: e.clientY, grab, moved: false };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* puntero ya liberado */
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2 && this._two) {
        const now = twoFinger();
        this.zoom(this._two.d / Math.max(now.d, 1));
        this.orbit.toYaw -= now.a - this._two.a;
        this.orbit.yaw = this.orbit.toYaw;
        this._two = now;
        return;
      }
      const dr = this._drag;
      if (!dr || dr.id !== e.pointerId) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) return this._endDrag(); // se soltó sin avisar
      if (!dr.moved && Math.hypot(e.clientX - dr.x, e.clientY - dr.y) < 4) return;
      dr.moved = true;
      canvas.style.cursor = 'grabbing';
      if (dr.mode === 'orbit') {
        this.orbit.toYaw -= (e.clientX - dr.x) * 0.008;
        dr.x = e.clientX;
        this._snap();
      } else {
        const at = this._floorAt(e);
        if (!at) return;
        this.orbit.toTx += dr.grab.x - at.x;
        this.orbit.toTz += dr.grab.z - at.z;
        this._snap();
      }
    });
    const end = (e) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) this._two = null;
      if (this._drag?.id === e.pointerId) this._endDrag();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', end);
    canvas.addEventListener('contextmenu', (e) => this.active && e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.zoom(Math.exp(e.deltaY * 0.0012), e);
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
    window.addEventListener('blur', () => this._endDrag());
  }

  _endDrag() {
    const dr = this._drag;
    if (!dr) return;
    this._drag = null;
    const canvas = this.game.renderer.domElement;
    try {
      if (canvas.hasPointerCapture(dr.id)) canvas.releasePointerCapture(dr.id);
    } catch {
      /* nada */
    }
    if (!dr.moved) return;
    canvas.style.cursor = '';
    // Evita que el clic al soltar seleccione algo (solo el clic de este arrastre).
    const swallow = (c) => c.stopImmediatePropagation();
    canvas.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => canvas.removeEventListener('click', swallow, { capture: true }), 0);
  }

  update(dt = 0.016) {
    super.update(dt);
    if (!this.active) return;
    const o = this.orbit;
    const k = Math.min(1, dt * 9);
    const moving = Math.abs(o.toYaw - o.yaw) > 1e-4 || Math.abs(o.toDist - o.dist) > 1e-3 || Math.abs(o.toTx - o.tx) + Math.abs(o.toTz - o.tz) > 1e-3;
    if (moving) {
      o.yaw += (o.toYaw - o.yaw) * k;
      o.dist += (o.toDist - o.dist) * k;
      o.tx += (o.toTx - o.tx) * k;
      o.tz += (o.toTz - o.tz) * k;
    }
    if (moving && !this.game.cameraRig.isMoving) this.game.cameraRig.goTo(this.getCameraPreset(), { instant: true });
    this._updateCutaway();
    this._updateFocus();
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
