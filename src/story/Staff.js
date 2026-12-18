import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { Assets } from '../world/models/Assets.js';
import { animateBiped } from './critterAnim.js';

/** Feedback 2026-12-18: cada puesto es un animalito del kit (tools/blender/staff_kit.py). */
const KIT = { cleaning: 'raccoon', security: 'bulldog', delivery: 'axolotl', cashier: 'bunny' };
import { STAFF_CONFIG as CFG } from '../data/gameConfig.js';
import { PRODUCTS_BY_ID } from '../data/products.js';

/**
 * Etapa 26 (lista del equipo 2026-12-17): "contratar empleados: limpieza, seguridad, domicilio con moto y doble caja".
 * Se contratan en la app "Personal" de la compu (ui/computer/StaffApp.js) y cobran su sueldo cada mañana.
 *
 *  - Limpieza (cleaning): un muchacho con escoba que recoge la basura del piso él solo mientras la tienda está abierta.
 *  - Seguridad (security): un guardia en la puerta. Atrapa al ratero solo (story/Specials.js pregunta staff.has).
 *  - Domicilio (delivery): cada rato sale en moto con un pedido de la tienda (saca productos de los estantes)
 *    y regresa con el dinero. La moto se ve pasar por la calle.
 *  - Segunda caja (cashier): la tienda es chica, así que no hay otra caja: una ayudante se para junto a la registradora
 *    y, cuando la fila llega a CFG.cashier.queueAt, cobra ella sola al segundo de la fila (compras sin café ni sopas).
 *
 * Los empleados se hacen con el modelo provisional de cliente (ModelLibrary 'customer') con el color de su uniforme.
 */
export const STAFF_ROLES = [
  { id: 'cleaning', name: 'Limpieza', icon: '🧹', minRep: 10, shirt: 0x4aa3df, desc: 'Recoge la basura del piso mientras está abierta la tienda.' },
  { id: 'security', name: 'Seguridad', icon: '🛡️', minRep: 10, shirt: 0x2b3a55, desc: 'Cuida la puerta: si entra un ratero, lo atrapa solo.' },
  { id: 'delivery', name: 'Domicilio', icon: '🛵', minRep: 40, shirt: 0xe85d4a, desc: 'Lleva pedidos en moto. Vende productos de tus estantes.' },
  { id: 'cashier', name: 'Segunda caja', icon: '🧾', minRep: 60, needs: 'expansion', shirt: 0x5ccf86, desc: 'Cuando la fila crece, cobra ella sola al segundo de la fila.' },
];

const WALK = 1.6; // m/s
const MOTO_SPEED = 8; // m/s por la calle

export class Staff {
  constructor(game) {
    this.game = game;
    this.hired = new Set();
    this.npcs = new Map(); // id → { model, route, … }
    this.moto = null;
    this._deliveryT = CFG.delivery.every * 0.5;
    this._cashT = 0;
    this._cleanT = 0;
    game.events.on('day:start', ({ day }) => this._payday(day));
  }

  has(id) {
    return this.hired.has(id);
  }

  wage(id) {
    return CFG[id]?.wage ?? 0;
  }

  get dailyCost() {
    return [...this.hired].reduce((n, id) => n + this.wage(id), 0);
  }

  /**
   * Feedback 2026-12-18: los empleados son del late game. Se desbloquean con la reputación (0–100):
   * 10 limpieza y seguridad · 40 domicilio · 60 segunda caja (además necesita la tienda ampliada).
   * @returns {string|null} por qué todavía no se puede contratar (null = sí se puede)
   */
  lockReason(id) {
    const role = STAFF_ROLES.find((r) => r.id === id);
    if (!role) return 'No existe.';
    const rep = this.game.reputation?.value ?? 0;
    if (rep < role.minRep) return `Se desbloquea con reputación ${role.minRep} (llevas ${Math.floor(rep)}).`;
    if (role.needs === 'expansion' && !this.game.progress?.has?.('expansion')) return 'Llega cuando amplíes la tienda (próximamente).';
    return null;
  }

  hire(id, { fromSave = false } = {}) {
    if (this.hired.has(id) || !STAFF_ROLES.some((r) => r.id === id)) return false;
    if (!fromSave && this.lockReason(id)) return false;
    this.hired.add(id);
    this._spawn(id);
    SFX.coinTake?.(5);
    this.game.events.emit('staff:changed', { id, hired: true });
    return true;
  }

  fire(id) {
    if (!this.hired.delete(id)) return false;
    const n = this.npcs.get(id);
    n?.model.removeFromParent();
    this.npcs.delete(id);
    this.game.events.emit('staff:changed', { id, hired: false });
    return true;
  }

  _payday(day) {
    if (day <= 1 || !this.hired.size) return;
    const cost = this.dailyCost;
    this.game.wallet.payBill(cost);
    this.game.hud?.notices?.toast(`Pagaste $${cost} de sueldos a tu equipo.`);
  }

  // ------------------------------------------------------------------ Personajes

  _cell(col, row) {
    const { x, z } = this.game.grid.cellToWorld(col, row);
    return new THREE.Vector3(x, this.game.customers.floorHeightAt(z), z);
  }

  _spawn(id) {
    if (this.npcs.has(id) || id === 'delivery') return; // el de domicilio solo se ve en la moto
    const role = STAFF_ROLES.find((r) => r.id === id);
    const critter = Assets.staffModel(KIT[id]); // si el kit no cargó, el provisional de siempre
    const model = critter ?? ModelLibrary.create('customer', { shirt: role.shirt });
    const n = { id, model, kit: !!critter, parts: model.userData.parts, route: [], phase: Math.random() * 6, busy: null };
    if (id === 'cleaning') {
      if (!critter) model.add(makeBroom()); // el mapache ya trae su escoba
      model.position.copy(this._cell(9, 9));
    } else if (id === 'security') {
      if (!critter) model.add(makeCap()); // el bulldog ya trae su gorra
      // Afuera, a un lado de la puerta, mirando a la calle.
      const door = this._cell(10, 10);
      model.position.set(door.x + 1.3, this.game.customers.floorHeightAt(7.2), 7.2);
    } else if (id === 'cashier') {
      model.position.copy(this._cell(13, 8));
      model.rotation.y = -Math.PI / 2; // mira hacia la fila
    }
    this.game.world.add(model);
    this.npcs.set(id, n);
  }

  update(dt) {
    const dc = this.game.dayCycle;
    const gdt = dt * dc.speed;
    for (const n of this.npcs.values()) this._animate(n, gdt);
    if (this.moto) this._updateMoto(dt);
    if (!dc.isOpen) return;
    if (this.has('cleaning')) this._updateCleaner(gdt);
    if (this.has('delivery')) {
      this._deliveryT -= gdt;
      if (this._deliveryT <= 0 && !this.moto) {
        this._deliveryT = CFG.delivery.every;
        // Rep 40 (2026-12-18): el pedido llega por teléfono y tú armas la caja (story/DeliveryPhone.js).
        if (!this.game.deliveryPhone?.busy) this.game.deliveryPhone ? this.game.deliveryPhone.ring() : this._delivery();
      }
    }
    if (this.has('cashier')) {
      this._cashT -= gdt;
      if (this._cashT <= 0) {
        this._cashT = CFG.cashier.every;
        this._helpCashier();
      }
    }
  }

  _animate(n, dt) {
    const m = n.model;
    let moving = false;
    if (n.route.length) {
      const target = n.route[0];
      const to = new THREE.Vector3(target.x - m.position.x, 0, target.z - m.position.z);
      const dist = to.length();
      const step = WALK * dt;
      if (dist <= step) {
        m.position.x = target.x;
        m.position.z = target.z;
        n.route.shift();
        if (!n.route.length) n.onArrive?.();
      } else {
        m.position.addScaledVector(to.normalize(), step);
        const want = Math.atan2(to.x, to.z);
        m.rotation.y += Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)) * Math.min(1, dt * 8);
      }
      m.position.y = this.game.customers.floorHeightAt(m.position.z);
      moving = true;
    }
    if (n.kit) return animateBiped(m, dt, { moving, sweeping: n.sweeping });
    n.phase += dt * (moving ? 9 : 2);
    const p = n.parts;
    if (!p) return;
    const s = moving ? Math.sin(n.phase) * 0.5 : 0;
    if (p.legL) p.legL.rotation.x = s;
    if (p.legR) p.legR.rotation.x = -s;
    if (p.armL) p.armL.rotation.x = -s * 0.8;
    if (p.armR) p.armR.rotation.x = n.sweeping ? Math.sin(n.phase * 3) * 0.6 : s * 0.8;
  }

  // ------------------------------------------------------------------ Limpieza

  _updateCleaner(dt) {
    const n = this.npcs.get('cleaning');
    if (!n || n.route.length) return;
    if (n.busy) {
      n.busy.t -= dt;
      n.sweeping = true;
      if (n.busy.t <= 0) {
        this.game.trash.clean(n.busy.piece);
        n.busy = null;
        n.sweeping = false;
      }
      return;
    }
    this._cleanT -= dt;
    if (this._cleanT > 0) return;
    this._cleanT = CFG.cleaning.every;
    const pieces = this.game.trash.pieces;
    if (!pieces.length) return;
    const pos = n.model.position;
    const piece = pieces.reduce((a, b) => (a.position.distanceToSquared(pos) <= b.position.distanceToSquared(pos) ? a : b));
    const cm = this.game.customers;
    const goal = cm._nearestWalkable(this.game.grid.worldToCell(piece.position.x, piece.position.z)); // la celda libre más cerca de la basura
    const route = goal && cm.routeToCell(pos, goal);
    if (!route) return;
    n.route = route;
    n.onArrive = () => {
      if (this.game.trash.pieces.includes(piece)) n.busy = { piece, t: CFG.cleaning.sweep };
    };
  }

  // ------------------------------------------------------------------ Domicilio

  _delivery() {
    const inv = this.game.inventory;
    const keys = [...inv.sections.keys()].filter((k) => inv.sections.get(k).qty > 0 && !inv.sections.get(k).free);
    if (!keys.length) return;
    let total = 0;
    let count = 0;
    const want = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < want && keys.length; i++) {
      const k = keys[Math.floor(Math.random() * keys.length)];
      const product = PRODUCTS_BY_ID[inv.productOf(inv.sections.get(k))];
      if (!product || !inv.take(k)) continue;
      total += product.price;
      count++;
      if (inv.sections.get(k).qty <= 0) keys.splice(keys.indexOf(k), 1);
    }
    if (!count) return;
    total += CFG.delivery.fee;
    this._sendMoto(total, count, `🛵 Salió un domicilio: ${count} productos.`);
  }

  /** Sale la moto con el pedido; al regresar paga total (DeliveryPhone la usa al mandar la caja). */
  _sendMoto(total, count, message) {
    this.moto = { model: makeMoto(), t: 0, total, count, back: false };
    this.moto.model.position.set(1, 0.12, 10.6);
    this.moto.model.rotation.y = Math.PI / 2;
    this.game.world.add(this.moto.model);
    SFX.whoosh?.();
    if (message) this.game.hud?.notices?.toast(message);
  }

  _updateMoto(dt) {
    const m = this.moto;
    m.t += dt;
    const x = m.back ? 30 - (m.t - CFG.delivery.trip) * MOTO_SPEED : 1 + m.t * MOTO_SPEED;
    m.model.position.x = x;
    m.model.rotation.y = m.back ? -Math.PI / 2 : Math.PI / 2;
    m.model.userData.wheels.forEach((w) => (w.rotation.x += dt * 20));
    if (!m.back && x > 30) {
      m.model.visible = false;
      if (m.t > CFG.delivery.trip) {
        m.back = true;
        m.model.visible = true;
      }
    } else if (m.back && x <= 1) {
      m.model.removeFromParent();
      this.game.wallet.receive(m.total);
      const s = this.game.checkout.stats;
      s.sales += m.total;
      s.cash += m.total;
      this.game.checkout._emitStats();
      SFX.coinTake?.(5);
      this.game.hud?.notices?.toast(`🛵 Regresó el domicilio: +$${m.total} (incluye $${CFG.delivery.fee} de envío).`);
      this.moto = null;
    }
  }

  // ------------------------------------------------------------------ Segunda caja

  _helpCashier() {
    const cm = this.game.customers;
    const q = cm.queue;
    if (q.length < CFG.cashier.queueAt) return;
    // El primero es del jugador; ella atiende al siguiente que solo trae cosas de los estantes.
    const c = q.members.slice(1).find((m) => m.state === 'queued' && m.basket?.length && !m.orders?.length && !m.special);
    if (!c) return;
    const total = c.basket.reduce((n, p) => n + p.price, 0);
    this.game.wallet.receive(total);
    const s = this.game.checkout.stats;
    s.served += 1;
    s.sales += total;
    s.cash += total;
    s.cost = (s.cost ?? 0) + c.basket.reduce((n, p) => n + p.cost, 0);
    this.game.checkout._emitStats();
    c.state = 'atCounter';
    c.served();
    SFX.coinTake?.(5);
    this.game.events.emit('staff:sale', { customer: c, total });
  }

  serialize() {
    return { hired: [...this.hired] };
  }

  load(data = {}) {
    for (const id of [...this.hired]) this.fire(id);
    for (const id of data.hired ?? []) this.hire(id, { fromSave: true }); // los que ya tenías se quedan
  }
}

function makeBroom() {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 5), new THREE.MeshStandardMaterial({ color: 0x9a6a3a }));
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.06), new THREE.MeshStandardMaterial({ color: 0xd9a85e }));
  head.position.y = -0.55;
  stick.add(head);
  stick.position.set(0.28, 0.6, 0.22);
  stick.rotation.x = 0.35;
  g.add(stick);
  return g;
}

function makeCap() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.8 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.08, 10), mat);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.12), mat);
  visor.position.set(0, -0.03, 0.15);
  cap.add(visor);
  cap.position.y = 1.78;
  return cap;
}

/** Motoneta de reparto: cuerpo, asiento, caja de pedidos y dos llantas. Mira hacia +Z. */
function makeMoto() {
  // Feedback 2026-12-18: la moto del kit con el ajolote repartidor montado.
  const moto = Assets.staffModel('moto');
  if (moto) {
    const rider = Assets.staffModel('axolotl');
    if (rider) {
      rider.position.set(0, 0.32, 0.02); // = RIDE_AT3 de tools/blender/staff_kit.py
      const p = rider.userData.parts;
      p.legL.rotation.x = p.legR.rotation.x = -1.2; // sentado
      p.armL.rotation.set(-1.76, 0.04, -0.1); // manos en los puños del manubrio (= RIDE_POSE del kit)
      p.armR.rotation.set(-1.76, -0.04, 0.1);
      moto.add(rider);
    }
    moto.userData.wheels = [moto.userData.parts.wheelF, moto.userData.parts.wheelB].filter(Boolean);
    return moto;
  }
  return makeMotoBoxes();
}

function makeMotoBoxes() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xe85d4a, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  box(0.3, 0.25, 1.0, red, 0, 0.45, 0);
  box(0.26, 0.08, 0.4, dark, 0, 0.62, -0.15);
  box(0.42, 0.36, 0.36, new THREE.MeshStandardMaterial({ color: 0xf6c344 }), 0, 0.85, -0.42); // caja de pedidos
  box(0.5, 0.04, 0.04, dark, 0, 0.95, 0.42); // manubrio
  box(0.05, 0.4, 0.05, dark, 0, 0.75, 0.42);
  // Repartidor
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe85d4a });
  box(0.3, 0.4, 0.22, shirt, 0, 0.88, -0.05);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.3 })); // casco
  head.position.set(0, 1.22, 0);
  g.add(head);
  const wheels = [];
  for (const z of [0.45, -0.45]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12), dark);
    w.rotation.z = Math.PI / 2;
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.2, z);
    pivot.add(w);
    g.add(pivot);
    wheels.push(pivot);
  }
  g.userData.wheels = wheels;
  return g;
}
