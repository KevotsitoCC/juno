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

const easeOut = (t) => 1 - (1 - t) * (1 - t);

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

    game.world.add(this.group);
  }

  update(dt) {
    if (!this.body) return;
    const view = this.game.views.current?.id;
    const cam = this.game.cameraRig.camera.position;
    const near = cam.distanceTo(this._v.set(this.group.position.x, 1.0, this.group.position.z)) < HIDE_NEAR;
    this.group.visible = THIRD_PERSON.has(view) && !near;
    if (!this.group.visible) return;
    this._animate(Math.min(dt, 0.05));
  }

  _animate(dt) {
    this.t += dt;
    let y = 0;
    let sy = 1; // estirado (>1) o aplastado (<1); el ancho compensa para conservar el volumen
    let turn = 0;

    if (this.phase === 'rest') {
      sy = 1 + Math.sin(this.t * 5) * 0.015; // respira
      if (this.t >= this.restFor) this._next('anticipate');
    } else if (this.phase === 'anticipate') {
      const p = this.t / ANTICIPATE;
      sy = 1 - 0.22 * easeOut(Math.min(1, p));
      if (p >= 1) this._next('air');
    } else if (this.phase === 'air') {
      const p = Math.min(1, this.t / AIR);
      y = JUMP_H * 4 * p * (1 - p);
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
    if (phase === 'air') {
      // "Boing" muy bajito; se oye más entre más cerca está la cámara (en el Plano, apenas).
      const d = this.game.cameraRig.camera.position.distanceTo(this.group.position);
      const g = 0.12 * Math.max(0, 1 - d / 25) ** 2;
      if (g > 0.004) this.game.music?.play('prota_jump', { gain: g, rate: 0.9 + Math.random() * 0.25 });
      this.jumps++;
      this.spin = this.jumps % 4 === 0;
    }
    if (phase === 'rest') this.restFor = 0.35 + Math.random() * 0.9;
  }
}
