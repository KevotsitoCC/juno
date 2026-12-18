import * as THREE from 'three';
import { box } from '../world/meshUtils.js';
import { PALETTE } from '../world/materials.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { ECONOMY_CONFIG } from '../data/gameConfig.js';
import { SUPPLIERS_BY_ID, supplierUnitCost } from '../data/suppliers.js';
import { crisp } from '../core/crisp.js';
import { CATALOG_BY_ID } from '../data/catalog.js';

/**
 * Proveedor (documento: "Clic en las cajas del proveedor para meter mercancía").
 *
 * 1. El jugador hace un pedido (vista Mercado → "Pedir mercancía") y lo paga al costo.
 * 2. Llega en cajas que se dejan en la banqueta, junto a la tarima del proveedor.
 * 3. Con clic en cada caja, su mercancía entra a la bodega.
 * 4. En Manage se acomoda en los muebles (Inventory.restock).
 *
 * Cada proveedor tiene su precio y tiempo de entrega (data/suppliers.js): al momento o al día siguiente.
 * Límite diario (crédito con el mayorista): ECONOMY_CONFIG.dailyUnits según la reputación.
 * Etapa 21: también trae las CAJAS AZULES de MueblesYa (un mueble cada una, más grandes). Al meterlas, el mueble
 * pasa a la barra del Plano (Progress.stash).
 * Eventos: 'supplier:delivered' { lines } · 'supplier:received' { productId, units } · 'supplier:changed'
 *          'furniture:received' { itemId }
 */

/** Dónde se apilan las cajas (banqueta, a la derecha de la tarima del proveedor). */
const DROP = { x: 6.75, z: 7.15, y: 0.12, colStep: 0.6, rowStep: 0.48 };
const CRATE = { w: 0.55, h: 0.4, d: 0.42 };
/** Etapa 21: caja de mueble (MueblesYa): más grande y azul, en su propia fila a la izquierda de las de productos. */
const FBOX = { w: 0.9, h: 0.72, d: 0.7, x: 5.55, z: 7.1, step: 1.0 };
/** Hacia dónde "entra" una caja al meterla (la puerta de la tienda). */
const INTO_STORE = new THREE.Vector3(3, 1.0, 5.2);
const SQUASH = 0.09; // s: se aplasta antes de brincar (anticipación)
const HOP = 0.42; // s: brinca hacia la puerta encogiéndose
const easeOut = (t) => 1 - (1 - t) ** 3;
const ARROW_SIZE = 2.4;

export class Supplier {
  constructor({ events, wallet, inventory, reputation }) {
    this.events = events;
    this.reputation = reputation;
    this.boughtToday = 0; // unidades compradas hoy (cuentan contra el límite)
    this.wallet = wallet;
    this.inventory = inventory;
    this.crates = []; // { object, productId, units }
    this.group = new THREE.Group();
    this.group.name = 'Deliveries';
    this.pendingOrders = []; // pedidos que llegan al empezar el día siguiente: [{ productId, units }]
    // Feedback 2026-12-18: todo se pide para mañana, menos lo del DÍA 1 (bienvenida: llega hoy, si no, el día 1
    // no tendrías qué vender). Game conecta dayOf.
    this.dayOf = () => 2;
    this.orderedToday = new Map(); // productId → paquetes pedidos hoy
    this.lastOrder = []; // [{ productId, packs }] lo que pediste el último día que pediste ("Repetir pedido")
    this.leaving = []; // cajas que van brincando a la tienda (animación)
    this._time = 0;
    this.truck = null; // world/DeliveryTruck.js: si está, las cajas nuevas llegan en el camión (Game lo conecta)
    this.arrow = makeArrow(); // Etapa 16: flecha que señala las cajas por meter
    this.arrow.visible = false;
    this.group.add(this.arrow);
    events.on('day:start', () => {
      this.boughtToday = 0;
      if (this.orderedToday.size) this.lastOrder = [...this.orderedToday].map(([productId, packs]) => ({ productId, packs }));
      this.orderedToday.clear();
      this._deliverPending();
    });
  }

  /** ¿Lo que pidas hoy llega hoy? (solo el día 1, envío de bienvenida) */
  get welcomeOrder() {
    return this.dayOf() === 1;
  }

  /** Costo de un pedido. lines: [{ productId, packs }] */
  quote(lines, supplierId = 'mayorista') {
    const supplier = SUPPLIERS_BY_ID[supplierId];
    return lines.reduce((s, l) => s + supplierUnitCost(PRODUCTS_BY_ID[l.productId], supplier) * ECONOMY_CONFIG.packSize * l.packs, 0);
  }

  /** Unidades que el mayorista te vende hoy en total (sube con la reputación). */
  get dailyLimit() {
    const { base, perRep } = ECONOMY_CONFIG.dailyUnits;
    return Math.round(base + (this.reputation?.value ?? 50) * perRep);
  }

  /** Unidades que todavía puedes pedir hoy. */
  get remainingToday() {
    return Math.max(0, this.dailyLimit - this.boughtToday);
  }

  /** Unidades de un pedido. lines: [{ productId, packs }] */
  unitsOf(lines) {
    return lines.reduce((s, l) => s + Math.max(0, l.packs) * ECONOMY_CONFIG.packSize, 0);
  }

  /** Paga el pedido. Llega en cajas al momento o al día siguiente según el proveedor. Devuelve false si no alcanza. */
  order(lines, supplierId = 'mayorista') {
    const supplier = SUPPLIERS_BY_ID[supplierId];
    const valid = lines.filter((l) => l.packs > 0 && PRODUCTS_BY_ID[l.productId]);
    if (!valid.length || !supplier) return false;
    if (this.unitsOf(valid) > this.remainingToday) {
      this.events.emit('supplier:limit', { limit: this.dailyLimit, remaining: this.remainingToday });
      return false;
    }
    if (!this.wallet.spend(this.quote(valid, supplierId))) return false;
    this.boughtToday += this.unitsOf(valid);
    for (const l of valid) this.orderedToday.set(l.productId, (this.orderedToday.get(l.productId) ?? 0) + l.packs);
    const units = valid.map((l) => ({ productId: l.productId, units: l.packs * ECONOMY_CONFIG.packSize }));
    const welcome = this.welcomeOrder;
    if (supplier.delivery === 'next_day' && !welcome) {
      this.pendingOrders.push(...units);
      this.events.emit('supplier:scheduled', { lines: valid, supplier });
      this.events.emit('supplier:changed', { pending: this.crates.length });
      return true;
    }
    this.deliver(units);
    return true;
  }

  /** Deja cajas en la banqueta. lines: [{ productId, units }] */
  deliver(lines) {
    if (!lines.length) return;
    const before = this.crates.length;
    for (const l of lines) this._dropCrate(l.productId, l.units);
    this._layout();
    this._byTruck(this.crates.slice(before));
    this.events.emit('supplier:delivered', { lines });
    this.events.emit('supplier:changed', { pending: this.crates.length });
  }

  /** Etapa 21: deja en la banqueta la caja azul de un mueble de MueblesYa. */
  deliverFurniture(itemId) {
    const item = CATALOG_BY_ID[itemId];
    if (!item) return;
    const before = this.crates.length;
    this._dropFurnitureBox(item);
    this._layout();
    this._byTruck(this.crates.slice(before));
    this.events.emit('supplier:furniture', { itemId });
    this.events.emit('supplier:changed', { pending: this.crates.length });
  }

  /**
   * Cajas que acaban de llegar: se quedan "en el camión" (escondidas) hasta que se estaciona y las baja
   * (unload). Ya cuentan como tuyas desde ahora (se guardan y el tutorial las ve); solo no se pueden tocar.
   */
  _byTruck(list) {
    if (!list.length || !this.truck?.request()) return;
    for (const { object } of list) {
      object.visible = false;
      object.userData.onTruck = true;
    }
  }

  /** El camión ya se estacionó: bajan sus cajas una por una con un brinquito desde la caja de carga. */
  unload(from) {
    const list = this.crates.filter((c) => c.object.userData.onTruck);
    list.forEach(({ object }, i) => {
      object.userData.onTruck = false;
      object.userData.arc = { from: from.clone(), t: -i * 0.32, dur: 0.75 };
    });
    return list.length;
  }

  /** Restaura cajas sin meter y pedidos por llegar (partida guardada). */
  load({ crates = [], pendingOrders = [], furnitureBoxes = [] }) {
    for (const [productId, units] of crates) if (PRODUCTS_BY_ID[productId]) this._dropCrate(productId, units);
    for (const id of furnitureBoxes) if (CATALOG_BY_ID[id]) this._dropFurnitureBox(CATALOG_BY_ID[id]);
    this._layout();
    this.pendingOrders = pendingOrders.filter(([id]) => PRODUCTS_BY_ID[id]).map(([productId, units]) => ({ productId, units }));
    this.events.emit('supplier:changed', { pending: this.crates.length });
  }

  _deliverPending() {
    const lines = this.pendingOrders;
    this.pendingOrders = [];
    this.deliver(lines);
  }

  /** Unidades por llegar mañana. */
  get scheduledUnits() {
    return this.pendingOrders.reduce((n, l) => n + l.units, 0);
  }

  get pendingCrates() {
    return this.crates.length;
  }

  /** Mete a la bodega la caja a la que pertenece una malla. */
  receiveFromObject(obj) {
    while (obj && !obj.userData.crate) obj = obj.parent;
    const crate = this.crates.find((c) => c.object === obj);
    if (!crate) return false;
    if (crate.itemId) {
      this.crates = this.crates.filter((c) => c !== crate);
      crate.object.userData.crate = false;
      this.leaving.push({ object: crate.object, t: 0, from: crate.object.position.clone() });
      this._layout();
      this.events.emit('furniture:received', { itemId: crate.itemId });
      this.events.emit('supplier:changed', { pending: this.crates.length });
      return true;
    }
    this.inventory.addBackstock(crate.productId, crate.units);
    this.crates = this.crates.filter((c) => c !== crate);
    // Se aplasta, brinca hacia la puerta y se encoge (las de arriba bajan a su lugar).
    crate.object.userData.crate = false;
    this.leaving.push({ object: crate.object, t: 0, from: crate.object.position.clone() });
    this._layout();
    this.events.emit('supplier:received', { productId: crate.productId, units: crate.units });
    this.events.emit('supplier:changed', { pending: this.crates.length });
    return true;
  }

  /** Mete todas las cajas de una vez. */
  receiveAll() {
    while (this.crates.length) this.receiveFromObject(this.crates[0].object);
  }

  _dropCrate(productId, units) {
    const g = new THREE.Group();
    g.userData.crate = true;
    g.add(box({ w: CRATE.w, h: CRATE.h, d: CRATE.d, color: this.crates.length % 2 ? PALETTE.crate : PALETTE.crateDark }));
    g.add(box({ w: CRATE.w + 0.02, h: 0.05, d: CRATE.d + 0.02, color: PALETTE.cream, y: CRATE.h - 0.07, cast: false }));
    // Etiqueta con el producto, del lado de la calle.
    const label = makeLabel(PRODUCTS_BY_ID[productId].name, units);
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), crisp(new THREE.MeshStandardMaterial({ map: label, roughness: 0.9 })));
    sticker.position.set(0, CRATE.h * 0.45, CRATE.d / 2 + 0.003);
    g.add(sticker);
    g.userData.label = label;
    this.group.add(g);
    this.crates.push({ object: g, productId, units });
  }

  /** Caja azul de MueblesYa: cartón azul, cinta amarilla y etiqueta con el mueble. */
  _dropFurnitureBox(item) {
    const g = new THREE.Group();
    g.userData.crate = true;
    g.add(box({ w: FBOX.w, h: FBOX.h, d: FBOX.d, color: 0x3b6fd1 }));
    g.add(box({ w: FBOX.w + 0.02, h: 0.06, d: FBOX.d + 0.02, color: 0x2a55a8, y: FBOX.h - 0.06, cast: false })); // tapa
    g.add(box({ w: 0.16, h: FBOX.h + 0.01, d: FBOX.d + 0.025, color: 0xffc93c, cast: false })); // cinta
    const label = makeFurnitureLabel(item.name);
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.36), crisp(new THREE.MeshStandardMaterial({ map: label, roughness: 0.9 })));
    sticker.position.set(0.0, FBOX.h * 0.46, FBOX.d / 2 + 0.016);
    g.add(sticker);
    g.userData.label = label;
    this.group.add(g);
    this.crates.push({ object: g, itemId: item.id });
  }

  /** Apila las cajas: 2 por fila, hasta 3 de alto, luego hacia la tienda. Al quitar una, las demás caen a su lugar. */
  _layout() {
    this.crates.filter((c) => c.itemId).forEach(({ object }, i) => {
      const target = new THREE.Vector3(FBOX.x - (i % 3) * FBOX.step, DROP.y + Math.floor(i / 3) * FBOX.h, FBOX.z);
      if (!object.userData.target) object.position.copy(target).setY(target.y + 2.5); // cae del cielo (la deja el camión)
      object.userData.target = target;
      object.rotation.y = ((i * 53) % 5) * 0.02 - 0.04;
    });
    this.crates.filter((c) => !c.itemId).forEach(({ object }, i) => {
      const col = i % 2;
      const level = Math.floor(i / 2) % 3;
      const row = Math.floor(i / 6);
      const target = new THREE.Vector3(DROP.x + col * DROP.colStep, DROP.y + level * CRATE.h, DROP.z - row * DROP.rowStep);
      if (!object.userData.target) object.position.copy(target); // recién llegada: directo
      object.userData.target = target;
      object.rotation.y = ((i * 37) % 7) * 0.01 - 0.03;
    });
  }

  /** Flecha que rebota sobre las cajas, cajas cayendo a su lugar y cajas entrando a la tienda. */
  update(dt) {
    this._time += dt;
    let top = null;
    for (const { object } of this.crates) {
      const t = object.userData.target;
      if (object.userData.onTruck) continue;
      const arc = object.userData.arc;
      if (arc && t) {
        // Del camión a la banqueta: arco con giro, y "¡pum!" al caer.
        arc.t += dt;
        if (arc.t < 0) continue;
        object.visible = true;
        const k = Math.min(1, arc.t / arc.dur);
        object.position.lerpVectors(arc.from, t, k);
        object.position.y += Math.sin(k * Math.PI) * 1.1;
        object.rotation.x = (1 - k) * 0.6;
        if (k >= 1) {
          object.position.copy(t);
          object.rotation.x = 0;
          delete object.userData.arc;
          this.events.emit('supplier:landed', { position: t.clone() });
        }
        continue;
      }
      if (t && object.position.distanceToSquared(t) > 1e-6) {
        object.position.x = t.x;
        object.position.z = t.z;
        object.position.y = Math.max(t.y, object.position.y - dt * 3.2); // cae
      }
      if (!top || object.position.y > top.position.y) top = object;
    }
    this.arrow.visible = !!top;
    if (top) {
      const lift = top.userData.crate && this.crates.find((c) => c.object === top)?.itemId ? FBOX.h : CRATE.h;
      const bob = Math.abs(Math.sin(this._time * 3.4));
      this.arrow.position.set(top.position.x, top.position.y + lift + 0.45 + bob * 0.4, top.position.z);
      this.arrow.rotation.y += dt * 1.6;
      const s = 1 + (1 - bob) * 0.12; // se aplasta un poquito al "tocar" abajo
      this.arrow.scale.set(s * ARROW_SIZE, (2 - s) * ARROW_SIZE, s * ARROW_SIZE); // grande: se ve desde la banqueta de enfrente
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const a = this.leaving[i];
      a.t += dt;
      const o = a.object;
      if (a.t < SQUASH) {
        const k = a.t / SQUASH;
        o.scale.set(1 + k * 0.18, 1 - k * 0.28, 1 + k * 0.18);
        continue;
      }
      const k = Math.min(1, (a.t - SQUASH) / HOP);
      const e = easeOut(k);
      o.position.lerpVectors(a.from, INTO_STORE, e);
      o.position.y += Math.sin(k * Math.PI) * 0.9;
      const s = Math.max(0.001, (1 - k) * (1 + Math.sin(k * Math.PI) * 0.25));
      o.scale.set(s, s * (k < 0.25 ? 1.2 : 1), s);
      o.rotation.y += dt * 9;
      if (k >= 1) {
        o.removeFromParent();
        o.userData.label?.dispose();
        this.leaving.splice(i, 1);
      }
    }
  }
}

/** Flecha amarilla con contorno oscuro (apunta hacia abajo). */
function makeArrow() {
  const g = new THREE.Group();
  const yellow = new THREE.MeshBasicMaterial({ color: 0xffc93c, toneMapped: false });
  const ink = new THREE.MeshBasicMaterial({ color: 0x1d2b36, side: THREE.BackSide });
  const head = new THREE.ConeGeometry(0.17, 0.24, 4).rotateX(Math.PI).translate(0, 0.12, 0);
  const shaft = new THREE.BoxGeometry(0.09, 0.2, 0.09).translate(0, 0.33, 0);
  for (const geo of [head, shaft]) {
    g.add(new THREE.Mesh(geo, yellow));
    const outline = new THREE.Mesh(geo, ink);
    outline.scale.setScalar(1.16);
    g.add(outline);
  }
  g.traverse((o) => (o.renderOrder = 3));
  return g;
}

/** Etiqueta de la caja de MueblesYa: logo arriba y el nombre del mueble. */
function makeFurnitureLabel(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 256, 148);
  ctx.fillStyle = '#2a55a8';
  ctx.fillRect(0, 0, 256, 48);
  ctx.strokeStyle = '#1d2b36';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 142);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc93c';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('MueblesYa', 128, 26);
  ctx.fillStyle = '#1d2b36';
  let size = 34;
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  while (ctx.measureText(name).width > 232 && size > 16) ctx.font = `900 ${--size}px system-ui, sans-serif`;
  ctx.fillText(name, 128, 96);
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#e85d4a';
  ctx.fillText('▲ ESTE LADO ARRIBA ▲', 128, 130);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabel(name, units) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#2f3a45';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);
  ctx.fillStyle = '#2f3a45';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 40;
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  while (ctx.measureText(name).width > 230 && size > 18) ctx.font = `900 ${--size}px system-ui, sans-serif`;
  ctx.fillText(name, 128, 50);
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillStyle = '#e85d4a';
  ctx.fillText(`× ${units}`, 128, 96);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
