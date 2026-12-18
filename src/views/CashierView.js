import * as THREE from 'three';
import { BaseView } from './BaseView.js';
import { CASHIER_LOOKS, CASHIER_DRAWER_LOOK } from '../camera/cameraPresets.js';
import { arcPath } from '../restock/restockStops.js';

const TURN_DURATION = 0.55;
const TILT_DURATION = 0.35;
/** Mirada libre con el mouse antes de voltear del todo (radianes): ±24° a los lados, ±9° arriba/abajo. */
const FREE_LOOK = { yaw: 0.42, pitch: 0.16 };

/**
 * Vista de cajero en primera persona. El jugador no camina:
 * voltea entre puntos de vista fijos (mostrador ↔ cafetera y microondas)
 * y, desde el mostrador, mira hacia abajo al cajón del dinero.
 * Emite 'cashier:look' cuando cambia el punto de vista.
 */
export class CashierView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'cashier',
      label: 'Cajero',
      key: '2',
      inNav: true,
      looks: CASHIER_LOOKS,
      cutaway: [],
      roof: true,
      showGrid: false,
      description: 'Responde al cliente, prepara sus calentables atrás, embolsa todo, abre la caja abajo y deja el cambio en la charola.',
      features: ['Clientes que intentan robar'],
    });
    this.lookIndex = 0;
    this.tilted = false; // mirando al cajón
    this.coffeeMode = false;
    this.microMode = false; // acercado a la cafetera (servir café a mano)
    this.stationFocus = null; // feedback 2026-12-17: 'coffee' | 'dispenser' mientras preparas (zoom)
    this.nextLook = null; // al entrar, mirar aquí (p. ej. 'computer' al volver de Reponer o Manage)
    this._focusTimer = 0;
    this._mouse = { x: 0, y: 0 };

    // Etapa 18: al entregar el cambio (Espacio o la charola), la cámara sube sola del cajón al mostrador.
    game.events.on('checkout:delivered', () => {
      setTimeout(() => {
        if (game.views.current === this && this.tilted && !this.coffeeMode) this.tilt(-1);
      }, 220);
    });

    // La cámara sigue un poco al mouse (mirada libre); en los bordes, voltea del todo.
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this._mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this._mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    });

    // Al calentar: la cámara se acerca al aparato, se queda mirando y regresa.
    const ev = game.events;
    ev.on('prep:started', ({ device, seconds }) => this._focusDevice(device, Math.min(2.2, 0.6 + seconds * 0.35)));
    ev.on('prep:capping', ({ device }) => this._focusDevice(device, 0.7, 0.55));
    ev.on('prep:ready', ({ device }) => {
      if (!this._watching()) return;
      this.game.cameraRig.shake(device === 'microwave' ? 0.018 : 0.008, 0.35);
    });
  }

  /** ¿El jugador está viendo el mueble de preparación en esta vista? */
  _watching() {
    return this.game.views.current === this && !this.tilted && !this.coffeeMode && this.currentLook.id === 'prep';
  }

  /** Acerca la cámara al aparato (pos = qué tan cerca, 0..1) durante hold segundos. */
  _focusDevice(device, hold, pos = 0.45) {
    if (!this._watching()) return;
    const back = this.game.checkout.backCounter;
    const parts = back?.userData.prep?.[device];
    if (!parts) return;
    const local = (parts.mouth ?? parts.slot).clone();
    local.y += device === 'microwave' ? 0.02 : 0.08;
    const point = back.localToWorld(local);
    const look = this.currentLook;
    const eye = look.position.map((v, i) => v + (point.toArray()[i] - v) * pos);
    eye[1] = Math.max(eye[1], point.y + 0.25); // mira un poco desde arriba
    this.game.cameraRig.goTo({ position: eye, target: point.toArray(), fov: look.fov - 12 }, { duration: 0.45 });
    this._focusTimer = hold + 0.45;
  }

  update(dt) {
    super.update?.(dt);
    this._updateFreeLook();
    if (this._focusTimer <= 0) return;
    this._focusTimer -= dt;
    if (this._focusTimer <= 0 && this._watching()) this.game.cameraRig.goTo(this.currentLook, { duration: 0.55 });
  }

  /**
   * Mirada libre: se apaga en el cajón, al acercarse a un aparato y mientras arrastras algo
   * (para que el producto no se "mueva" debajo del puntero).
   */
  _updateFreeLook() {
    const rig = this.game.cameraRig;
    if (this.game.views.current !== this) return;
    if (this.tilted || this._focusTimer > 0 || this.game.computer?.isOpen) return rig.setLookOffset(0, 0);
    if (this.game.cashierInput?.drag || this.game.cashierInput?.coffeeDrag != null) return;
    const k = this.coffeeMode ? 0.45 : 1; // de cerca, la cafetera se mueve menos
    const ease = (v) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.4; // suave al centro
    rig.setLookOffset(-ease(this._mouse.x) * FREE_LOOK.yaw * k, -ease(this._mouse.y) * FREE_LOOK.pitch * k);
  }

  exit(opts) {
    this.game.cameraRig.setLookOffset(0, 0);
    super.exit?.(opts);
  }

  get currentLook() {
    return this.looks[this.lookIndex];
  }

  /** Punto de vista activo, incluido el cajón. */
  get activeLook() {
    if (this.tilted) return CASHIER_DRAWER_LOOK;
    if (this.microMode) return this._microLook();
    if (this.coffeeMode) return this.stationFocus ? this._stationLook(this.stationFocus) : this._coffeeLook();
    return this.currentLook;
  }

  /** Teclado del microondas (Etapa 19): cámara de frente al microondas. */
  _microLook() {
    const back = this.game.checkout.backCounter;
    const eye = back.localToWorld(new THREE.Vector3(-0.42, 1.42, 0.95)).toArray();
    const target = back.localToWorld(new THREE.Vector3(-0.58, 1.13, 0.0)).toArray();
    return { id: 'microwave', label: 'Microondas', position: eye, target, fov: 46 };
  }

  focusMicrowave() {
    if (!this.coffeeMode) return;
    this.microMode = true;
    this.game.cameraRig.goTo(this.activeLook, { duration: 0.45 });
    this.game.events.emit('cashier:look', this.activeLook);
  }

  unfocusMicrowave() {
    if (!this.microMode) return;
    this.microMode = false;
    if (this.game.views.current !== this) return;
    this.game.cameraRig.goTo(this.activeLook, { duration: 0.45 });
    this.game.events.emit('cashier:look', this.activeLook);
  }

  /**
   * Vista de servicio (Etapa 19): todo el mueble de atrás de cerca — sopas, microondas, cafetera,
   * objetos del café y dispensador. (El id sigue siendo 'coffee' porque así lo conoce la cafetera.)
   */
  _coffeeLook() {
    if (this._coffeeLookCache) return this._coffeeLookCache;
    const back = this.game.checkout.backCounter;
    const wide = !!this.game.service;
    const eye = back.localToWorld(wide ? new THREE.Vector3(0.0, 2.1, 1.62) : new THREE.Vector3(0.7, 1.9, 0.92)).toArray();
    const target = back.localToWorld(wide ? new THREE.Vector3(0.0, 1.28, -0.12) : new THREE.Vector3(0.7, 1.2, -0.06)).toArray();
    this._coffeeLookCache = { id: 'coffee', label: wide ? 'Servicio' : 'Cafetera', position: eye, target, fov: wide ? 56 : 50 };
    return this._coffeeLookCache;
  }

  /**
   * Feedback 2026-12-17: "que haya zoom cuando se hacen las actividades". Con el vaso en la cafetera o la sopa
   * en el dispensador, la cámara se acerca a ese aparato (con sus botones, tapas y accesorios a la vista);
   * al quitarlo, llevarlo al mostrador o terminar, regresa a la vista de servicio. El microondas ya tenía su
   * acercamiento (teclado).
   */
  _stationLook(id) {
    const back = this.game.checkout.backCounter;
    const x = id === 'coffee' ? 0.7 : 1.08;
    const eye = back.localToWorld(new THREE.Vector3(x, 1.88, 0.92)).toArray();
    const target = back.localToWorld(new THREE.Vector3(x, 1.18, -0.06)).toArray();
    return { id: 'coffee', label: id === 'coffee' ? 'Cafetera' : 'Sopas y agua caliente', position: eye, target, fov: 50 };
  }

  /** Acerca (id) o aleja (null) la cámara del aparato con el que estás preparando. */
  focusStation(id) {
    if (!this.coffeeMode || this.microMode || this.tilted) id = null;
    if (this.stationFocus === id) return;
    this.stationFocus = id;
    if (this.game.views.current !== this || !this.coffeeMode) return;
    this.game.cameraRig.goTo(this.activeLook, { duration: 0.5 });
    this.game.events.emit('cashier:look', this.activeLook);
  }

  /** Clic en la cafetera desde el mueble de atrás: se acerca para servir el café. */
  focusCoffee() {
    if (this._busy || this.tilted || this.coffeeMode || this.currentLook.id !== 'prep' || !this.game.checkout.backCounter) return;
    if (this.game.weather && !this.game.weather.requirePower('La cafetera y el microondas')) return; // Etapa 25: apagón
    this._coffeeLookCache = null; // el mueble pudo moverse en modo construcción
    this.coffeeMode = true;
    this._focusTimer = 0;
    this.game.cameraRig.goTo(this.activeLook, { duration: 0.45 });
    this.game.events.emit('cashier:look', this.activeLook);
  }

  /** Con el café en la mano: voltea al mostrador por el lado del borde que tocó el mouse. */
  carryToCounter(dir) {
    const from = this.currentLook;
    this.coffeeMode = false;
    this.microMode = false;
    this.stationFocus = null;
    this.tilted = false;
    this.lookIndex = 0;
    const to = this.currentLook;
    this.game.cameraRig.goTo(to, { duration: TURN_DURATION + 0.1, via: this._sidePoint(from, to, dir) });
    this.game.events.emit('cashier:look', to);
  }

  getCameraPreset() {
    return this.activeLook;
  }

  /** De los estantes (vista Reponer) de regreso al mostrador, por encima de los muebles. */
  customTransition(previous) {
    if (previous.id !== 'restock') return null;
    const eye = this.game.cameraRig.camera.position.toArray();
    return { duration: 1.4, path: arcPath(eye, this.currentLook.position) };
  }

  enter(opts) {
    // Se entra mirando al mostrador (o a la compu, si se viene de ella).
    this.lookIndex = Math.max(0, this.looks.findIndex((l) => l.id === this.nextLook));
    this.nextLook = null;
    this.tilted = false;
    this.coffeeMode = false;
    this.microMode = false;
    this.stationFocus = null;
    super.enter(opts);
    this.game.events.emit('cashier:look', this.currentLook);
  }

  /**
   * Voltea hacia la derecha (+1) o la izquierda (-1).
   * Se ignora mientras la cámara todavía se mueve (evita giros repetidos por hover).
   */
  turn(dir) {
    if (this.tilted || this._busy || this.game.computer?.isOpen) return;
    if (this.game.coffee?.carry) return; // con el café en la mano, voltea solo
    this.coffeeMode = false;
    this.microMode = false;
    this.stationFocus = null;
    const from = this.currentLook;
    const n = this.looks.length;
    this.lookIndex = (this.lookIndex + dir + n) % n;
    const to = this.currentLook;
    this.game.cameraRig.goTo(to, { duration: TURN_DURATION, via: this._sidePoint(from, to, dir) });
    this.game.events.emit('cashier:look', to);
  }

  /** Voltea directo a un punto de vista por id ('counter', 'computer', 'prep'). */
  lookAt(id) {
    const i = this.looks.findIndex((l) => l.id === id);
    if (i < 0) return;
    const from = this.activeLook;
    this.lookIndex = i;
    this.tilted = false;
    this.coffeeMode = false;
    this.microMode = false;
    this.stationFocus = null;
    this.game.cameraRig.goTo(this.currentLook, { duration: TURN_DURATION, via: this._sidePoint(from, this.currentLook, 1) });
    this.game.events.emit('cashier:look', this.currentLook);
  }

  /** Mirar abajo (cajón) o arriba (mostrador). dir: 1 = abajo, -1 = arriba. */
  tilt(dir) {
    if (this._busy) return;
    const down = dir > 0;
    // Frente a la compu: abajo = usarla; arriba = salir de ella.
    if (this.currentLook.id === 'computer') {
      if (down) this.game.computer?.open();
      else this.game.computer?.close();
      return;
    }
    // Desde el mueble de atrás: abajo = acercarse a la cafetera; arriba = alejarse.
    if (this.currentLook.id === 'prep' && !this.tilted) {
      if (down) return this.focusCoffee();
      if (!this.coffeeMode) return;
      this.coffeeMode = false;
    this.microMode = false;
    this.stationFocus = null;
      this.game.cameraRig.goTo(this.currentLook, { duration: TILT_DURATION });
      this.game.events.emit('cashier:look', this.currentLook);
      return;
    }
    if (down === this.tilted || (down && this.currentLook.id !== 'counter')) return;
    this.tilted = down;
    this.game.cameraRig.goTo(this.activeLook, { duration: TILT_DURATION });
    this.game.events.emit('cashier:look', this.activeLook);
  }

  get _busy() {
    return this.game.cameraRig.isMoving || this.game.screenTransition.active;
  }

  /**
   * Para giros grandes (~180°) devuelve un punto hacia el lado elegido,
   * así la cámara voltea por la derecha o la izquierda según el borde usado.
   */
  _sidePoint(from, to, dir) {
    const [px, py, pz] = from.position;
    const fx = from.target[0] - px;
    const fz = from.target[2] - pz;
    const tx = to.target[0] - to.position[0];
    const tz = to.target[2] - to.position[2];
    const dot = (fx * tx + fz * tz) / (Math.hypot(fx, fz) * Math.hypot(tx, tz));
    if (dot > -0.5) return null; // giro pequeño: slerp directo
    const len = Math.hypot(fx, fz);
    // Vector "derecha" de la dirección actual (y arriba): (-fz, fx)
    const rx = (-fz / len) * dir;
    const rz = (fx / len) * dir;
    const y = (from.target[1] + to.target[1]) / 2;
    return [px + rx * 3, y, pz + rz * 3];
  }
}
