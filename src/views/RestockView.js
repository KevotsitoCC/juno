import * as THREE from 'three';
import { BaseView } from './BaseView.js';
import { CASHIER_SPOT } from '../camera/cameraPresets.js';
import { computeRestockStops, nearestStop, arcPath } from '../restock/restockStops.js';

const STEP_DURATION = 0.9;
const FROM_CASHIER_DURATION = 1.4;

/**
 * Vista Reponer: el jugador recorre la tienda por dentro, parado frente a cada mueble.
 * Ve qué tiene cada sección y, donde falta producto, aparece una caja flotando:
 * con un clic se acomoda lo que haya en la bodega (ver restock/RestockMode.js).
 *
 * ‹ › (bordes de la pantalla, A D o flechas) pasan al mueble anterior o siguiente.
 * Emite 'restock:stop' con la parada actual.
 */
export class RestockView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'restock',
      label: 'Reponer',
      key: '3',
      cutaway: [],
      roof: true,
      showGrid: false,
      description: 'Recorre los estantes. Donde falta producto aparece una caja: haz clic en ella (o en la repisa) para acomodar lo que tengas en la bodega.',
      features: [],
    });
    this.stops = [];
    this.index = 0;
    this.startAt = null; // mueble con el que empezar (desde la compu)
    this._hidden = []; // muebles que tapaban la vista (Etapa 16)
  }

  get stop() {
    return this.stops[this.index] ?? null;
  }

  getCameraPreset() {
    return this.stop ?? { position: [0, 2.2, 3], target: [0, 1, -2], fov: 60 };
  }

  refreshStops() {
    const prev = this.stop?.id;
    this.stops = computeRestockStops(this.game);
    const keep = this.stops.findIndex((s) => s.id === prev);
    this.index = keep >= 0 ? keep : Math.min(this.index, Math.max(0, this.stops.length - 1));
  }

  enter(opts = {}) {
    this.refreshStops();
    if (opts.previous?.id === 'cashier') this.index = nearestStop(this.stops, CASHIER_SPOT[0], CASHIER_SPOT[2]);
    if (this.startAt) {
      const i = this.stops.findIndex((s) => s.furnitureId === this.startAt);
      if (i >= 0) this.index = i;
      this.startAt = null;
    }
    super.enter(opts);
    this._emit();
  }

  exit(opts) {
    this._occlude(null);
    super.exit?.(opts);
  }

  /**
   * Esconde los muebles que quedan entre la cámara y el mueble que se repone
   * (p. ej. un refri tapado por unas canastas). Se vuelven a ver al cambiar de mueble o salir.
   */
  _occlude(stop) {
    for (const o of this._hidden) o.visible = true;
    this._hidden = [];
    if (!stop) return;
    const { furniture } = this.game;
    const target = furniture.items.get(stop.furnitureId)?.object;
    if (!target) return;
    const eye = new THREE.Vector3(...stop.position);
    const tBox = new THREE.Box3().setFromObject(target);
    const c = tBox.getCenter(new THREE.Vector3());
    // Puntos del frente del mueble: centro y orillas, abajo y arriba.
    const pts = [];
    for (const fx of [0.08, 0.5, 0.92]) for (const fy of [0.2, 0.75]) pts.push(new THREE.Vector3(
      THREE.MathUtils.lerp(tBox.min.x, tBox.max.x, fx), THREE.MathUtils.lerp(tBox.min.y, tBox.max.y, fy), THREE.MathUtils.lerp(tBox.min.z, tBox.max.z, fx)));
    pts.push(c);
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    const box = new THREE.Box3();
    for (const it of furniture.items.values()) {
      if (it.exterior || it.id === stop.furnitureId) continue;
      box.setFromObject(it.object).expandByScalar(-0.03);
      const blocks = box.containsPoint(eye) || pts.some((p) => {
        ray.origin.copy(eye);
        ray.direction.subVectors(p, eye);
        const len = ray.direction.length();
        ray.direction.normalize();
        return ray.intersectBox(box, hit) && hit.distanceTo(eye) < len - 0.25;
      });
      if (blocks) {
        it.object.visible = false;
        this._hidden.push(it.object);
      }
    }
  }

  /** Del mostrador a los estantes: la cámara pasa por encima de los muebles. */
  customTransition(previous) {
    if (previous.id !== 'cashier' || !this.stop) return null;
    const eye = this.game.cameraRig.camera.position.toArray();
    return { duration: FROM_CASHIER_DURATION, path: arcPath(eye, this.stop.position) };
  }

  /** Mueble anterior (-1) o siguiente (+1). */
  turn(dir) {
    if (this._busy || this.stops.length < 2) return;
    const from = this.stop;
    this.index = (this.index + dir + this.stops.length) % this.stops.length;
    this.game.cameraRig.goTo(this.stop, { duration: STEP_DURATION, path: arcPath(from.position, this.stop.position) });
    this._emit();
  }

  /** Ir directo a la parada de un mueble (p. ej. desde la lista). */
  goToFurniture(furnitureId, face = null) {
    let i = this.stops.findIndex((s) => s.furnitureId === furnitureId && (!face || s.flip === (face === 'b')));
    if (i < 0) i = this.stops.findIndex((s) => s.furnitureId === furnitureId);
    if (i < 0 || i === this.index || this._busy) return;
    const from = this.stop;
    this.index = i;
    this.game.cameraRig.goTo(this.stop, { duration: STEP_DURATION, path: arcPath(from.position, this.stop.position) });
    this._emit();
  }

  get _busy() {
    return this.game.cameraRig.isMoving || this.game.screenTransition.active;
  }

  _emit() {
    this._occlude(this.stop);
    this.game.events.emit('restock:stop', { stop: this.stop, index: this.index, total: this.stops.length });
  }
}
