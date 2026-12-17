import * as THREE from 'three';
import { Assets } from './models/Assets.js';
import { CASHIER_SPOT } from '../camera/cameraPresets.js';

/**
 * El prota: el gatito azul del equipo (characters/prota.glb, ver tools/blender/prota.py).
 *
 * - Está donde se para el cajero (CASHIER_SPOT), detrás del mostrador, mirando hacia la tienda.
 * - Solo se ve en las vistas de tercera persona (Mercado y Manage). En Cajero y Reponer la cámara ES sus ojos,
 *   así que se esconde; también mientras la cámara pasa cerca de él (al entrar o salir de la caja).
 * - Animación: saltitos con squash & stretch hechos en código (el modelo no trae huesos):
 *     agacharse (se aplasta) → despegar (se estira) → arco en el aire → caer (se aplasta) → rebotar y descansar.
 *   La cabeza va en un resorte: se atrasa al despegar y se hunde un poco al caer. Cada 4.º salto da una vuelta.
 * - Feedback 2026-12-16 ("que haga cosas, no solo estar parado en la caja"): cuando limpias, va brincando
 *   hasta la basura (goTo), barre con su escoba (sweep) y regresa a la caja (goHome). Brinca en línea recta:
 *   si hay un mueble en medio, da un brincote por encima (es un gato).
 */
const THIRD_PERSON = new Set(['market', 'manage']);
const FACING = -Math.PI / 2; // el glTF mira a +Z; el mostrador queda hacia −X
const HIDE_NEAR = 1.6;
/** Alto en el juego (el GLB mide 1.45 m). A 1.65 m sus ojos quedan casi donde la cámara de Cajero, y la cabeza
 *  y los brazos asoman sobre el mostrador (con 1.45 solo se le veían las orejas detrás de la caja registradora). */
const HEIGHT = 1.65; // m: con la cámara más cerca que esto, no se dibuja (se metería en la cabeza)

const ANTICIPATE = 0.14;
const AIR = 0.46;
const LAND = 0.26;
const JUMP_H = 0.3;

const HOP = 1.3; // m que avanza en cada brinco cuando va a algún lado
const HOP_H = 0.42;
const HOP_OVER = 2.25; // brincote por encima de un mueble
const FAST = 1.8; // feedback 2026-12-17: a limpiar va rápido (el tiempo de su animación corre 1.8×)
const HOP_FAST = 1.9; // y da brincos más largos
const _box = new THREE.Box3();
const _ray = new THREE.Ray();
const _hit = new THREE.Vector3();

const easeOut = (t) => 1 - (1 - t) * (1 - t);

/** Escoba de madera y paja (low poly, colores planos como el resto). Mide ~1 m en el espacio del modelo. */
function makeBroom() {
  const g = new THREE.Group();
  g.name = 'broom';
  const wood = new THREE.MeshStandardMaterial({ color: 0x9b6b3d, roughness: 0.8, flatShading: true });
  const straw = new THREE.MeshStandardMaterial({ color: 0xe2b44a, roughness: 0.9, flatShading: true });
  const band = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6, flatShading: true });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 6), wood);
  stick.position.y = 0.62;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.15, 0.24, 6), straw);
  head.position.y = 0.1;
  head.scale.z = 0.45;
  const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 6), band);
  tie.position.y = 0.21;
  tie.scale.z = 0.5;
  g.add(stick, head, tie);
  g.traverse((o) => o.isMesh && (o.castShadow = true));
  return g;
}

export class Prota {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'prota';
    this.group.position.set(CASHIER_SPOT[0], CASHIER_SPOT[1], CASHIER_SPOT[2]);
    this.group.rotation.y = FACING;
    this.group.scale.setScalar(HEIGHT / 1.45);
    this.group.visible = false;

    this.squash = new THREE.Group(); // se escala desde los pies
    this.group.add(this.squash);
    this.body = Assets.createProta?.() ?? null;
    if (this.body) {
      this.squash.add(this.body);
      this.head = this.body.getObjectByName('head');
      this._neckY = this.head?.position.y ?? 0;
    }

    this.phase = 'rest';
    this.t = 0;
    this.restFor = 0.6;
    this.jumps = 0;
    this.spin = false;
    this.headY = 0; // resorte de la cabeza (desplazamiento y velocidad)
    this.headV = 0;
    this._prevY = 0;
    this._prevVel = 0;
    this._v = new THREE.Vector3();

    // Viajes (limpiar).
    this.home = new THREE.Vector3(CASHIER_SPOT[0], CASHIER_SPOT[1], CASHIER_SPOT[2]);
    this.goal = null; // a dónde va brincando
    this.fast = false; // de prisa (a limpiar y de regreso)
    this.hidden = false; // escondido mientras el jugador hace el minijuego de limpiar
    this.onArrive = null;
    this.sweepTarget = null; // qué barre al llegar
    this.hop = null; // { from, to, h }
    this.broom = makeBroom();
    this.broom.position.set(0.22, 0, 0.32); // frente a él, en la mano derecha
    this.broom.visible = false;
    this.squash.add(this.broom);

    game.world.add(this.group);
  }

  /**
   * Va brincando hasta un punto del piso; al llegar barre `sweepAt` (si se da).
   * fast: brincos largos y rápidos. onArrive: se llama al llegar.
   */
  goTo(point, sweepAt = null, { fast = false, onArrive = null } = {}) {
    this.goal = new THREE.Vector3(point.x, this.home.y, point.z);
    this.sweepTarget = sweepAt ? sweepAt.clone() : null;
    this.fast = fast;
    this.onArrive = onArrive;
    if (this.phase === 'sweep') this._next('rest');
    this.restFor = Math.min(this.restFor, 0.1);
  }

  /** Regresa a la caja brincando. */
  goHome(opts) {
    this.goTo(this.home, null, opts);
  }

  /** De regreso a la caja al instante (al cambiar a primera persona: la cámara es sus ojos). */
  resetHome() {
    this.goal = null;
    this.fast = false;
    this.onArrive = null;
    this.hidden = false;
    this.sweepTarget = null;
    this.hop = null;
    this.group.position.copy(this.home);
    this.group.rotation.y = FACING;
    this.broom.visible = false;
    if (this.phase === 'sweep') this._next('rest');
  }

  get away() {
    return this.group.position.distanceTo(this.home) > 0.05 || !!this.goal;
  }

  update(dt) {
    if (!this.body) return;
    const view = this.game.views.current?.id;
    const cam = this.game.cameraRig.camera.position;
    const near = cam.distanceTo(this._v.set(this.group.position.x, 1.0, this.group.position.z)) < HIDE_NEAR;
    this.group.visible = THIRD_PERSON.has(view) && !near && !this.hidden;
    if (!this.group.visible && !(this.goal && THIRD_PERSON.has(view))) return; // de viaje sigue aunque no se vea
    this._animate(Math.min(dt, 0.05) * (this.fast && (this.goal || this.hop) ? FAST : 1));
  }

  _animate(dt) {
    this.t += dt;
    let y = 0;
    let sy = 1; // estirado (>1) o aplastado (<1); el ancho compensa para conservar el volumen
    let turn = 0;

    if (this.phase === 'sweep') {
      // Barre: se inclina un poco hacia la escoba, que va y viene; de vez en cuando un saltito de gusto.
      sy = 1 + Math.sin(this.t * 9) * 0.03;
      this.broom.rotation.z = Math.sin(this.t * 9) * 0.55;
      this.broom.rotation.x = 0.45;
    } else if (this.phase === 'rest') {
      sy = 1 + Math.sin(this.t * 5) * 0.015; // respira
      if (this.goal) this.restFor = Math.min(this.restFor, 0.08); // de viaje: brinco tras brinco
      if (this.t >= this.restFor) this._next('anticipate');
    } else if (this.phase === 'anticipate') {
      const p = this.t / ANTICIPATE;
      sy = 1 - 0.22 * easeOut(Math.min(1, p));
      if (p >= 1) this._next('air');
    } else if (this.phase === 'air') {
      const p = Math.min(1, this.t / (this.hop ? AIR * (this.hop.h > 1 ? 1.5 : 1.1) : AIR));
      y = (this.hop?.h ?? JUMP_H) * 4 * p * (1 - p);
      if (this.hop) {
        this.group.position.lerpVectors(this.hop.from, this.hop.to, easeOut(p) * 0.5 + p * 0.5);
      }
      // Despega estirado, en lo alto vuelve a su forma, cae un poquito estirado.
      sy = p < 0.5 ? 1.16 - 0.32 * p : 1 + 0.12 * (p - 0.5);
      if (this.spin) turn = easeOut(p) * Math.PI * 2;
      if (p >= 1) this._next('land');
    } else if (this.phase === 'land') {
      const p = Math.min(1, this.t / LAND);
      // Aplastado al tocar el piso y rebote amortiguado de regreso.
      sy = 1 - 0.24 * Math.exp(-p * 4) * Math.cos(p * Math.PI * 2.2);
      if (p >= 1) this._next('rest');
    }

    const sx = 1 / Math.sqrt(Math.max(0.5, sy));
    this.squash.scale.set(sx, sy, sx);
    this.squash.position.y = y;
    this.squash.rotation.y = turn;

    // Resorte de la cabeza: siente la aceleración vertical del cuerpo (se atrasa al subir, se hunde al caer).
    if (this.head) {
      const vel = (y - this._prevY) / Math.max(dt, 1e-4);
      const acc = (vel - this._prevVel) / Math.max(dt, 1e-4);
      this._prevY = y;
      this._prevVel = vel;
      const force = -260 * this.headY - 16 * this.headV - Math.max(-60, Math.min(60, acc)) * 0.9;
      this.headV += force * dt;
      this.headY += this.headV * dt;
      this.headY = Math.max(-0.06, Math.min(0.06, this.headY));
      this.head.position.y = this._neckY + this.headY / sy; // compensa el squash del cuerpo
      this.head.rotation.x = this.headY * 2.2; // cabecea un poquito
    }
  }

  _next(phase) {
    this.phase = phase;
    this.t = 0;
    if (phase === 'land' && this.hop) {
      this.group.position.copy(this.hop.to);
      this.hop = null;
    }
    if (phase === 'rest' && this.goal && this.group.position.distanceTo(this.goal) < 0.05) this._arrive();
    if (phase === 'air') this._planHop();
    if (phase === 'air') {
      // "Boing" muy bajito; se oye más entre más cerca está la cámara (en el Plano, apenas).
      const d = this.game.cameraRig.camera.position.distanceTo(this.group.position);
      const g = 0.12 * Math.max(0, 1 - d / 25) ** 2;
      if (g > 0.004) this.game.music?.play('prota_jump', { gain: g, rate: 0.9 + Math.random() * 0.25 });
      this.jumps++;
      this.spin = !this.hop && this.jumps % 4 === 0; // de viaje no da vueltas
    }
    if (phase === 'rest') this.restFor = 0.35 + Math.random() * 0.9;
  }

  /** Siguiente brinco hacia la meta (si hay un mueble en medio, brincote por encima). */
  _planHop() {
    if (!this.goal) return;
    const from = this.group.position.clone();
    const d = from.distanceTo(this.goal);
    if (d < 0.05) return;
    const hop = this.fast ? HOP_FAST : HOP;
    const to = d <= hop ? this.goal.clone() : from.clone().lerp(this.goal, hop / d);
    _ray.set(this._v.set(from.x, 0.6, from.z), to.clone().setY(0.6).sub(this._v).normalize());
    const len = from.distanceTo(to);
    let over = false;
    for (const it of this.game.furniture.items.values()) {
      if (it.exterior || !it.object.visible) continue;
      _box.setFromObject(it.object);
      if (_box.containsPoint(this._v) || (_ray.intersectBox(_box, _hit) && _hit.distanceTo(this._v) < len)) over = true;
      if (over) break;
    }
    this.hop = { from, to, h: over ? HOP_OVER : HOP_H };
    this.group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); // mira hacia donde brinca
    this.broom.visible = !!this.sweepTarget;
  }

  _arrive() {
    this.goal = null;
    this.fast = false;
    const cb = this.onArrive;
    this.onArrive = null;
    if (cb) queueMicrotask(cb);
    if (this.sweepTarget) {
      const t = this.sweepTarget;
      this.group.rotation.y = Math.atan2(t.x - this.group.position.x, t.z - this.group.position.z);
      this.broom.visible = true;
      this.phase = 'sweep';
      this.t = 0;
    } else {
      this.group.rotation.y = FACING;
      this.broom.visible = false;
    }
  }

  /** Terminó de barrer (la basura ya no está). */
  stopSweep() {
    this.sweepTarget = null;
    if (this.phase === 'sweep') this._next('rest');
    this.broom.rotation.set(0, 0, 0);
  }
}
