import * as THREE from 'three';
import { Assets } from '../../world/models/Assets.js';

const RES = 150; // px internos: se dibuja chiquito y se agranda con "pixelated" (mismo look pixel art del juego)
const SPIN = 0.9; // rad/s

/**
 * Visor 3D del Mayorista (Etapa 16): el producto elegido gira sobre una base, como en una tienda de juego.
 *  - Usa las MISMAS piezas (geometría y material) que los estantes (Assets.product), no carga nada nuevo.
 *  - Su propio renderer pequeño, que solo dibuja mientras el visor está en pantalla (se detiene solo).
 *  - Arrastrar con el dedo o el mouse lo gira a mano.
 */
export class ProductViewer {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'pv';
    this.canvas = document.createElement('canvas');
    this.canvas.width = RES;
    this.canvas.height = RES;
    this.el.appendChild(this.canvas);
    this.empty = document.createElement('span');
    this.empty.className = 'pv-empty';
    this.el.appendChild(this.empty);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.1));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(1.5, 2.5, 2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fd8ff, 1.1);
    rim.position.set(-2, 1, -1.5);
    this.scene.add(rim);

    // Base giratoria (plato de exhibición).
    this.stage = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0x3fa7a0, roughness: 0.6 }));
    base.position.y = -0.04;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.01, 28), new THREE.MeshStandardMaterial({ color: 0xe9f4f2, roughness: 0.8 }));
    top.position.y = 0.005;
    this.base = new THREE.Group();
    this.base.add(base, top);
    this.stage.add(this.base);
    this.item = new THREE.Group();
    this.stage.add(this.item);
    this.scene.add(this.stage);

    this.angle = 0.6;
    this.drag = null;
    this.productId = null;
    this._raf = 0;
    this._last = 0;
    this._loop = (t) => this._frame(t);

    this.canvas.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, a: this.angle };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag) this.angle = this.drag.a + (e.clientX - this.drag.x) * 0.02;
    });
    const end = () => (this.drag = null);
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  /**
   * Etapa 22.3 (MueblesYa): pone un modelo cualquiera en la base (un mueble o decoración).
   * `make()` crea el objeto la primera vez; se guarda por clave para no volver a crearlo al regresar.
   */
  showModel(key, make, fallback = '') {
    if (key === this.productId) return this._start();
    this.productId = key;
    this.item.clear();
    this._models ??= new Map();
    let obj = this._models.get(key);
    if (obj === undefined) {
      try {
        obj = make() ?? null;
      } catch {
        obj = null; // sin modelo (p. ej. aparatos): se ve su ícono
      }
      this._models.set(key, obj);
    }
    this.empty.innerHTML = obj ? '' : fallback;
    this.base.visible = !!obj;
    if (obj) {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      obj.position.set(0, 0, 0);
      const box0 = new THREE.Box3().setFromObject(obj);
      obj.position.set(-(box0.min.x + size.x / 2), -box0.min.y, -(box0.min.z + size.z / 2));
      const s = 1.5 / Math.max(size.x, size.y, size.z, 0.01);
      this.item.scale.setScalar(s);
      this.item.add(obj);
      const h = size.y * s;
      this.base.scale.setScalar(Math.max(0.6, Math.max(size.x, size.z) * s * 0.7));
      // La cámara se aleja lo justo para que quepa entero al girar (esfera que lo envuelve), un poco desde arriba.
      const r = (size.length() / 2) * s;
      const dist = (r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.08;
      const tilt = 0.32; // rad
      this.camera.position.set(0, h / 2 + Math.sin(tilt) * dist, Math.cos(tilt) * dist);
      this.camera.lookAt(0, h / 2, 0);
      this.angle = 0.6;
    }
    this._start();
  }

  /** Pone un producto en la base. Sin modelo (p. ej. calentables), muestra su ícono. */
  show(productId, fallback = '') {
    if (productId === this.productId) return this._start();
    this.productId = productId;
    this.item.clear();
    const t = productId && Assets.product(productId);
    this.empty.innerHTML = t ? '' : fallback; // icono pixelado (SVG)
    this.base.visible = !!t;
    if (t) {
      const unit = new THREE.Group();
      // Las piezas comparten geometría y material con los estantes: no se desechan aquí.
      for (const { geometry, material } of t.parts) unit.add(new THREE.Mesh(geometry, material));
      const size = t.size;
      const min = t.min ?? new THREE.Vector3(-size.x / 2, 0, -size.z / 2);
      unit.position.set(-(min.x + size.x / 2), -min.y, -(min.z + size.z / 2)); // centrado y apoyado en la base
      const s = 1.4 / Math.max(size.x, size.y, size.z);
      this.item.scale.setScalar(s);
      this.item.add(unit);
      const h = size.y * s;
      this.base.scale.setScalar(Math.max(0.5, Math.max(size.x, size.z) * s * 0.75));
      const dist = 3.6;
      this.camera.position.set(0, h * 0.5 + 0.8, dist);
      this.camera.lookAt(0, h * 0.42, 0);
      this.angle = 0.6;
    }
    this._start();
  }

  _start() {
    if (this._raf || !this.renderer && !this._ensure()) return;
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  _ensure() {
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(RES, RES, false);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      return true;
    } catch {
      return false; // sin WebGL extra: la lista sigue funcionando sin visor
    }
  }

  _frame(t) {
    this._raf = 0;
    if (!this.canvas.isConnected || !this.canvas.offsetParent) return; // ventana cerrada o compu apagada: se detiene
    const dt = Math.min(0.1, (t - this._last) / 1000);
    this._last = t;
    if (!this.drag) this.angle += dt * SPIN;
    this.stage.rotation.y = this.angle;
    this.item.position.y = Math.sin(t / 600) * 0.03 + 0.03; // flota un poquito
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(this._loop);
  }
}
