import * as THREE from 'three';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { Assets } from '../world/models/Assets.js';
import { CUSTOMER_CONFIG, TRASH_CONFIG } from '../data/gameConfig.js';
import { CUSTOMER_TYPES } from '../data/customerTypes.js';

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Altura del modelo GLB del cliente en el juego (m). */
export const GLB_HEIGHT = 1.5;
/**
 * El GLB del equipo camina hacia su +X (medido con la animación Walk: el pie apoyado se queda atrás).
 * Este giro lo deja mirando a +Z, la convención del juego. Antes era +π/2 y caminaban de espaldas.
 */
export const GLB_FACING = -Math.PI / 2;
/** Mientras el cajero lo atiende, la paciencia baja a este ritmo. */
const SERVED_PATIENCE_RATE = 0.25;
/** Velocidad de la animación de caminar respecto a su duración original. */
const WALK_ANIM_SPEED = 1.8;

/**
 * Cliente autónomo. Recorrido de una visita:
 *   arriving → shopping → toQueue → queued → atCounter → leaving → gone
 *
 * En la caja (atCounter) lo atiende el sistema de cobro (src/cashier/Checkout.js).
 * El cliente decide QUÉ hacer; el CustomerManager le da los servicios
 * (rutas, fila, puntos de la puerta) para no acoplarlo al resto del juego.
 */
export class Customer {
  /**
   * @param {object} o
   * @param {string} o.id
   * @param {import('./CustomerManager.js').CustomerManager} o.manager
   * @param {Array<{product: object, target: object}>} o.wants  productos a buscar y dónde
   * @param {THREE.Vector3} o.spawn  punto de aparición en la banqueta
   * @param {string} o.typeId  tipo de cliente (ver data/customerTypes.js)
   * @param {object[]} [o.orders]  calentables que pedirá en la caja (pizza, café…)
   * @param {boolean} [o.mystery]  Mystery Shopper: califica la tienda al pagar
   */
  constructor({ id, manager, wants, spawn, typeId, orders = [], mystery = false }) {
    this.id = id;
    this.manager = manager;
    this.wants = wants;
    this.basket = [];
    this.missing = []; // productos que buscó y no encontró
    this.tooExpensive = []; // productos que dejó por caros
    this.orders = orders;
    this.mystery = mystery;
    this.disliked = null; // molestia que notó al entrar
    this.spawn = spawn.clone();
    this.typeId = typeId;
    this.type = CUSTOMER_TYPES[typeId];

    this._buildModel();
    this.model.position.copy(spawn);
    this.model.userData.customerId = id;

    this.state = 'arriving';
    this.route = [];
    this._onArrive = null;
    this._lookTarget = null;
    this._waitTimer = 0;
    this._onWaitDone = null;
    this._walkPhase = 0;
    this._speedFactor = 1;
    this.patience = CUSTOMER_CONFIG.patienceMinutes * this.type.patience;
    this.queueIndex = -1;
    this.beingServed = false; // lo marca el sistema de cobro

    this._enterStore();
  }

  get position() {
    return this.model.position;
  }

  _buildModel() {
    if (Assets.hasCustomer()) {
      const { root, animations, height } = Assets.createCustomer(this.type.color);
      const s = GLB_HEIGHT / height;
      root.scale.setScalar(s);
      root.rotation.y = GLB_FACING;
      root.position.y = 0.16 * s; // la malla baja un poco del origen del modelo
      this.model = new THREE.Group();
      this.model.add(root);
      this.mixer = new THREE.AnimationMixer(root);
      const clip = (name) => animations.find((a) => a.name === name) ?? animations[0];
      this.actions = { idle: this.mixer.clipAction(clip('Idle')), walk: this.mixer.clipAction(clip('Walk')) };
      this.actions.idle.play();
      this.actions.walk.play().setEffectiveWeight(0);
      this.actions.walk.timeScale = WALK_ANIM_SPEED;
      this.mixer.setTime(Math.random() * 2); // que no se muevan todos al mismo ritmo
      this._walkWeight = 0;
    } else {
      this.model = ModelLibrary.create('customer', { shirt: this.type.color });
      this.parts = this.model.userData.parts;
    }
  }

  // ---------------------------------------------------------------- Visita

  _enterStore() {
    this.walk(this.manager.entryRoute(this.position), () => {
      const leaveReason = this.manager.checkDislikes(this);
      if (leaveReason) return this.leave(leaveReason);
      this._nextWant();
    });
  }

  /** Va al siguiente producto de la lista, o a la fila si ya terminó. */
  _nextWant() {
    const want = this.wants.shift();
    this.manager.releaseSpot(this);
    if (!want) return this._goToQueue();
    this.state = 'shopping';
    want.target = this.manager.claimSpot(want, this); // un lugar libre frente al mueble (no encimarse)
    const route = this.manager.routeToCell(this.position, want.target.cell);
    if (!route) return this._nextWant(); // inalcanzable: lo salta
    this.walk(route, () => {
      this.lookAt(want.target.face);
      this.wait(rand(...CUSTOMER_CONFIG.browseSeconds) * this.type.browse, () => {
        const result = this.manager.takeProduct(want);
        if (result === 'ok') {
          this.basket.push(want.product);
        } else if (result === 'expensive') {
          this.tooExpensive.push(want.product);
          this.say(`Muy caro ${want.product.name.toLowerCase()}…`, 'sad');
        } else {
          this.missing.push(want.product);
          this.say(`No hay ${want.product.name.toLowerCase()}…`, 'sad');
        }
        if (Math.random() < TRASH_CONFIG.dropChance * (this.type.messy ?? 1) * (this.manager.weather?.mudFactor ?? 1)) this.manager.dropTrash(this.position);
        this._nextWant();
      });
    });
  }

  _goToQueue() {
    // Etapa 24: el ratero no hace fila: se va directo con lo que se guardó (story/Specials.js).
    if (this.special?.thief && this.basket.length) {
      this._speedFactor = 1.35;
      this.manager.events.emit('thief:stole', { customer: this });
      return this.leave('stole');
    }
    if (!this.basket.length && !this.orders.length) {
      return this.leave(this.missing.length ? 'no_stock' : this.tooExpensive.length ? 'too_expensive' : 'nothing');
    }
    const index = this.manager.queue.join(this);
    if (index === -1) return this.leave('queue_full');
    this.state = 'toQueue';
    this._walkToQueueSlot(index);
  }

  /** La fila avisa cuando cambia el lugar del cliente. */
  onQueueIndex(index) {
    this.queueIndex = index;
    if (this.state === 'toQueue' || this.state === 'queued') this._walkToQueueSlot(index);
  }

  _walkToQueueSlot(index) {
    this.queueIndex = index;
    const slot = this.manager.queue.slot(index);
    const route = this.manager.routeToCell(this.position, slot.cell) ?? [];
    this.walk(route, () => {
      this.lookAt(slot.face);
      if (index === 0) {
        this.state = 'atCounter';
        this.manager.onCustomerAtCounter(this);
      } else {
        this.state = 'queued';
      }
    });
  }

  /**
   * Cobro terminado.
   * @param {{ hurry?: boolean }} [o]  hurry: se va más rápido (p. ej. le diste cambio de más)
   */
  served({ hurry = false } = {}) {
    if (this.state !== 'atCounter') return false;
    this._speedFactor = hurry ? 1.5 : 1;
    this.leave('served');
    return true;
  }

  /**
   * Lleva un objeto en la mano derecha (p. ej. el café) hasta que sale de la tienda.
   * En el modelo del equipo va en el hueso HandR; en el provisional, al final del brazo.
   */
  holdItem(object) {
    let hand = null;
    this.model.traverse((o) => {
      if (!hand && /^HandR/i.test(o.name)) hand = o;
    });
    const parent = hand ?? this.parts?.armR ?? this.model;
    this.model.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    parent.getWorldScale(ws);
    object.scale.multiplyScalar(1 / ws.x); // tamaño real, sin importar la escala del modelo
    if (hand) object.position.set(0, -0.04 / ws.y, 0.06 / ws.z);
    else object.position.set(0, -0.62, 0.08);
    object.traverse((o) => (o.castShadow = true));
    parent.add(object);
    this.heldItem = object;
  }

  /**
   * Sale de la tienda.
   * @param {'served'|'impatient'|'queue_full'|'nothing'|'no_stock'|'too_expensive'|'dirty'|'crowded'|'closing'} reason
   */
  leave(reason) {
    this.manager.releaseSpot(this);
    if (this.state === 'leaving' || this.state === 'gone') return;
    this.manager.queue.leave(this);
    this.state = 'leaving';
    this.leaveReason = reason;
    this._waitTimer = 0;
    this._onWaitDone = null;
    this._lookTarget = null;
    if (reason === 'impatient') this.say('impatient', 'angry');
    this.walk(this.manager.exitRoute(this.position, this.spawn), () => {
      this.state = 'gone';
    });
    this.manager.onCustomerLeaving(this, reason);
  }

  /**
   * Dice una frase de su tipo (si tiene) o un texto directo.
   * @param {string} key  clave en type.lines, o texto si no existe la clave
   * @param {'happy'|'neutral'|'angry'|'sad'} mood
   */
  say(key, mood = 'neutral') {
    const lines = this.type.lines[key];
    const text = lines === undefined ? key : lines && pick(lines);
    if (!text) return;
    this.manager.events.emit('customer:say', { customer: this, text, mood });
  }

  // -------------------------------------------------------------- Acciones

  walk(points, onArrive) {
    this.route = points.map((p) => p.clone());
    this._onArrive = onArrive;
    this._lookTarget = null;
  }

  wait(seconds, onDone) {
    this._waitTimer = seconds;
    this._onWaitDone = onDone;
  }

  lookAt(point) {
    this._lookTarget = point.clone();
  }

  // ---------------------------------------------------------------- Bucle

  /**
   * @param {number} dt  segundos (ya multiplicados por la velocidad del juego)
   * @param {number} gameMinutes  minutos de juego transcurridos en este frame
   */
  update(dt, gameMinutes) {
    let moving = false;

    if (this.route.length) {
      moving = this._move(dt);
    } else if (this._onArrive) {
      // Ruta vacía: ya estaba en su destino (p. ej. dos productos del mismo mueble).
      const cb = this._onArrive;
      this._onArrive = null;
      cb();
    } else if (this._waitTimer > 0) {
      this._waitTimer -= dt;
      if (this._waitTimer <= 0) {
        const cb = this._onWaitDone;
        this._onWaitDone = null;
        cb?.();
      }
    }

    if (this.state === 'atCounter') {
      this.patience -= gameMinutes * (this.beingServed ? SERVED_PATIENCE_RATE : 1);
      if (this.patience <= 0) this.leave('impatient');
    }

    if (!moving && this._lookTarget) this._faceTowards(this._lookTarget, dt);
    this._animate(dt, moving);
  }

  _move(dt) {
    const pos = this.position;
    const target = this.route[0];
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = CUSTOMER_CONFIG.walkSpeed * this._speedFactor * dt;
    if (dist <= step) {
      pos.x = target.x;
      pos.z = target.z;
      this.route.shift();
      if (!this.route.length) {
        const cb = this._onArrive;
        this._onArrive = null;
        cb?.();
      }
    } else {
      pos.x += (dx / dist) * step;
      pos.z += (dz / dist) * step;
      this._faceTowards(target, dt);
    }
    pos.y = this.manager.floorHeightAt(pos.z);
    this._walkPhase += step * 5.5;
    return true;
  }

  _faceTowards(point, dt) {
    const dx = point.x - this.position.x;
    const dz = point.z - this.position.z;
    if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
    const desired = Math.atan2(dx, dz); // el modelo mira a +Z
    let diff = desired - this.model.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.model.rotation.y += diff * Math.min(1, dt * 10);
  }

  _animate(dt, moving) {
    const k = Math.min(1, dt * 8);
    if (this.mixer) {
      // Mezcla suave entre quieto y caminar.
      this._walkWeight += ((moving ? 1 : 0) - this._walkWeight) * k;
      this.actions.walk.setEffectiveWeight(this._walkWeight);
      this.actions.idle.setEffectiveWeight(1 - this._walkWeight);
      this.actions.walk.timeScale = WALK_ANIM_SPEED * this._speedFactor;
      this.mixer.update(dt);
      return;
    }
    // Modelo provisional: balanceo procedural de piernas y brazos.
    const p = this.parts;
    const swing = moving ? Math.sin(this._walkPhase) * 0.6 : 0;
    p.legL.rotation.x += (swing - p.legL.rotation.x) * k;
    p.legR.rotation.x += (-swing - p.legR.rotation.x) * k;
    p.armL.rotation.x += (-swing * 0.8 - p.armL.rotation.x) * k;
    p.armR.rotation.x += (swing * 0.8 - p.armR.rotation.x) * k;
    const bob = moving ? Math.abs(Math.cos(this._walkPhase)) * 0.04 : 0;
    p.body.position.y += (0.72 + bob - p.body.position.y) * k;
  }

  dispose() {
    this.mixer?.stopAllAction();
    this.model.traverse((o) => {
      if (o.isMesh && o.material?.dispose && this.mixer) o.material.dispose(); // material propio (teñido)
    });
    this.model.removeFromParent();
  }
}
