import * as THREE from 'three';
import { BaseView } from './BaseView.js';
import { CASHIER_SPOT } from '../camera/cameraPresets.js';
import { computeRestockStops, nearestStop, arcPath, fitStop } from '../restock/restockStops.js';
import { hudZoom } from '../ui/hudScale.js';

const STEP_DURATION = 0.9;

/**
 * Feedback 2026-12-18: en pantalla angosta (celular vertical) un estante largo salía chiquito. Si un mueble es
 * mucho más ancho que alto para la pantalla, su cara se parte en 2 o 3 paradas (izquierda, centro, derecha) y
 * se recorren con ‹ ›. Cada parte encuadra su pedazo (fitStop) con todo lo alto del mueble.
 */
function splitWide(stops, aspect, band = hudBand()) {
  const out = [];
  for (const s of splitTall(stops, band)) {
    const f = s.fit;
    const needW = f ? f.width / Math.max(0.3, aspect) : 0;
    const needH = f ? (f.maxY - f.minY) / 0.7 : 1;
    // Además, en pantallas chicas (celular acostado) cada etiqueta (20 cm) debe medir al menos ~36 px.
    const byPx = f ? Math.ceil(((f.width + 0.24) * (36 / 0.2)) / window.innerWidth) : 1;
    const rowPart = /:(hi|md|lo)$/.test(s.id); // ya partido a lo alto: solo se parte a lo ancho si hace falta
    const parts = f ? Math.min(rowPart ? 2 : 3, rowPart ? byPx : Math.max(byPx, Math.ceil(needW / (needH * 1.15)))) : 1;
    if (parts < 2) {
      out.push(s);
      continue;
    }
    const [nx, nz] = f.normal;
    const [rx, rz] = [nz, -nx]; // derecha de la cámara mirando al mueble
    for (let i = 0; i < parts; i++) {
      const k = ((i + 0.5) / parts - 0.5) * f.width;
      out.push({
        ...s,
        id: `${s.id}:${i}`,
        label: parts === 1 ? s.label : `${s.label} (${i + 1}/${parts})`,
        fit: { ...f, width: f.width / parts + 0.15, center: [f.center[0] + rx * k, f.center[1] + rz * k] },
      });
    }
  }
  return out;
}

/**
 * Mueble alto con poco espacio enfrente (p. ej. un refri viendo a una pared): ni con el ángulo máximo cabe de
 * arriba a abajo, así que se parte en "arriba" y "abajo" (con un poco de traslape).
 */
function splitTall(stops, band) {
  const out = [];
  const maxTan = Math.tan(THREE.MathUtils.degToRad(80 / 2));
  const usable = Math.max(0.4, 1 - band.top - band.bottom);
  for (const s of stops) {
    const f = s.fit;
    const front = f ? f.front + Math.max(0, (f.room ?? f.dist) - f.dist) : 0;
    const halfH = f ? (f.maxY - f.minY) / 2 + 0.12 : 0;
    // Pantalla bajita (celular acostado): que cada etiqueta (20 cm) mida al menos ~36 px también a lo alto.
    const fitsPx = (0.2 * window.innerHeight * usable) / 36 - 0.24; // alto de mueble que cabe con etiquetas legibles
    const byPx = f ? Math.ceil((f.maxY - f.minY) / Math.max(0.3, fitsPx)) : 1;
    if (!f || (halfH / (front * usable) <= maxTan * 1.05 && byPx < 2)) {
      out.push(s);
      continue;
    }
    // 2 o 3 renglones (arriba / en medio / abajo), con 12 cm de traslape para que ninguna etiqueta quede partida.
    const cap = front * usable * maxTan; // media altura que cabe en un renglón
    const cramped = cap <= 0.3 ? 3 : Math.ceil((f.maxY - f.minY) / (2 * (cap - 0.24)));
    const rows = Math.min(3, Math.max(2, cramped, byPx));
    const names = rows === 2 ? ['arriba', 'abajo'] : ['arriba', 'en medio', 'abajo'];
    const step = (f.maxY - f.minY) / rows;
    for (let r = 0; r < rows; r++) {
      const top = f.maxY - step * r;
      out.push({
        ...s,
        id: `${s.id}:${['hi', 'md', 'lo'][rows === 2 && r === 1 ? 2 : r]}`,
        label: `${s.label} · ${names[r]}`,
        fit: { ...f, maxY: Math.min(f.maxY, top + 0.12), minY: Math.max(f.minY, top - step - 0.12) },
      });
    }
  }
  return out;
}

/** Fracción de la pantalla que tapa la interfaz arriba (nombre, reloj) y abajo (botones). */
function hudBand() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const z = hudZoom();
  return { top: Math.min(0.2, (64 * z) / h), bottom: Math.min(0.34, ((w < 760 ? 210 : 200) * z) / h) };
}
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
    this._hiddenPeople = new Set(); // clientes que se paran entre la cámara y el mueble (feedback 2026-12-18)
    // Si cambia el tamaño de la ventana (o se gira el celular), se vuelve a encuadrar.
    window.addEventListener('resize', () => {
      if (this.game.views.current !== this || !this.stop || this._busy) return;
      const n = this.stops.length;
      this.refreshStops();
      if (this.stops.length !== n) this._emit();
      this.game.cameraRig.goTo(this.getCameraPreset(), { instant: true });
    });
  }

  /** Feedback 2026-12-18: la parada encuadrada para la pantalla actual (y lo que tapa la interfaz). */
  _framed(stop) {
    if (!stop) return stop;
    const aspect = window.innerWidth / window.innerHeight;
    const fit = fitStop(stop, aspect, hudBand());
    // fitStop da el ángulo REAL; CameraRig lo vuelve a abrir en pantallas más angostas que 16:9, así que se le
    // pasa el ángulo que, ya abierto, da justo el que queremos.
    if (!stop.fit || aspect >= 16 / 9) return fit;
    const t = Math.tan(THREE.MathUtils.degToRad(fit.fov) / 2) * (aspect / (16 / 9));
    return { ...fit, fov: THREE.MathUtils.radToDeg(2 * Math.atan(t)) };
  }

  get stop() {
    return this.stops[this.index] ?? null;
  }

  getCameraPreset() {
    return this._framed(this.stop) ?? { position: [0, 2.2, 3], target: [0, 1, -2], fov: 60 };
  }

  refreshStops() {
    const prev = this.stop?.id;
    this.stops = splitWide(computeRestockStops(this.game), window.innerWidth / window.innerHeight);
    // Misma parada; si se partió o se juntó (cambió la pantalla), la misma cara del mismo mueble.
    const base = (id) => id?.split(':').slice(0, 2).join(':');
    let keep = this.stops.findIndex((s) => s.id === prev);
    if (keep < 0 && prev) keep = this.stops.findIndex((s) => base(s.id) === base(prev));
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
    this._showPeople();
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
    return { duration: FROM_CASHIER_DURATION, path: arcPath(eye, this._framed(this.stop).position) };
  }

  /** Mueble anterior (-1) o siguiente (+1). */
  turn(dir) {
    if (this._busy || this.stops.length < 2) return;
    const from = this.stop;
    this.index = (this.index + dir + this.stops.length) % this.stops.length;
    const to = this._framed(this.stop);
    this.game.cameraRig.goTo(to, { duration: STEP_DURATION, path: arcPath(this.game.cameraRig.camera.position.toArray(), to.position) });
    this._emit();
  }

  /** Ir directo a la parada de un mueble (p. ej. desde la lista). */
  goToFurniture(furnitureId, face = null) {
    let i = this.stops.findIndex((s) => s.furnitureId === furnitureId && (!face || s.flip === (face === 'b')));
    if (i < 0) i = this.stops.findIndex((s) => s.furnitureId === furnitureId);
    if (i < 0 || i === this.index || this._busy) return;
    const from = this.stop;
    this.index = i;
    const to = this._framed(this.stop);
    this.game.cameraRig.goTo(to, { duration: STEP_DURATION, path: arcPath(this.game.cameraRig.camera.position.toArray(), to.position) });
    this._emit();
  }

  /**
   * Cada frame: los clientes que se paran entre la cámara y el mueble se esconden (siguen comprando, solo no
   * tapan); al moverse de ahí vuelven a verse.
   */
  update(dt) {
    super.update?.(dt);
    const stop = this.game.views.current === this ? this._framed(this.stop) : null;
    const group = this.game.customers?.group;
    if (!stop || !group) return this._showPeople();
    const [ex, , ez] = stop.position;
    const [tx, , tz] = stop.target;
    const dx = tx - ex;
    const dz = tz - ez;
    const len2 = dx * dx + dz * dz || 1;
    for (const m of group.children) {
      const p = m.position;
      const t = ((p.x - ex) * dx + (p.z - ez) * dz) / len2; // 0 = cámara, 1 = mueble
      const qx = ex + dx * t - p.x;
      const qz = ez + dz * t - p.z;
      const blocks = t > -0.15 && t < 0.92 && qx * qx + qz * qz < 0.55 * 0.55;
      if (blocks && m.visible) {
        m.visible = false;
        this._hiddenPeople.add(m);
      } else if (!blocks && this._hiddenPeople.has(m)) {
        m.visible = true;
        this._hiddenPeople.delete(m);
      }
    }
  }

  _showPeople() {
    for (const m of this._hiddenPeople) m.visible = true;
    this._hiddenPeople.clear();
  }

  get _busy() {
    return this.game.cameraRig.isMoving || this.game.screenTransition.active;
  }

  _emit() {
    this._occlude(this.stop);
    this.game.events.emit('restock:stop', { stop: this.stop, index: this.index, total: this.stops.length });
  }
}
