import * as THREE from 'three';
import { box } from '../world/meshUtils.js';
import { PALETTE } from '../world/materials.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { ECONOMY_CONFIG } from '../data/gameConfig.js';
import { SUPPLIERS_BY_ID, supplierUnitCost } from '../data/suppliers.js';
import { crisp } from '../core/crisp.js';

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
 * Eventos: 'supplier:delivered' { lines } · 'supplier:received' { productId, units } · 'supplier:changed'
 */

/** Dónde se apilan las cajas (banqueta, a la derecha de la tarima del proveedor). */
const DROP = { x: 6.75, z: 7.15, y: 0.12, colStep: 0.6, rowStep: 0.48 };
const CRATE = { w: 0.55, h: 0.4, d: 0.42 };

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
    events.on('day:start', () => {
      this.boughtToday = 0;
      this._deliverPending();
    });
  }

  /** Costo de un pedido. lines: [{ productId, packs }] */
  quote(lines, supplierId = 'rapido') {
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
  order(lines, supplierId = 'rapido') {
    const supplier = SUPPLIERS_BY_ID[supplierId];
    const valid = lines.filter((l) => l.packs > 0 && PRODUCTS_BY_ID[l.productId]);
    if (!valid.length || !supplier) return false;
    if (this.unitsOf(valid) > this.remainingToday) {
      this.events.emit('supplier:limit', { limit: this.dailyLimit, remaining: this.remainingToday });
      return false;
    }
    if (!this.wallet.spend(this.quote(valid, supplierId))) return false;
    this.boughtToday += this.unitsOf(valid);
    const units = valid.map((l) => ({ productId: l.productId, units: l.packs * ECONOMY_CONFIG.packSize }));
    if (supplier.delivery === 'next_day') {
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
    for (const l of lines) this._dropCrate(l.productId, l.units);
    this._layout();
    this.events.emit('supplier:delivered', { lines });
    this.events.emit('supplier:changed', { pending: this.crates.length });
  }

  /** Restaura cajas sin meter y pedidos por llegar (partida guardada). */
  load({ crates = [], pendingOrders = [] }) {
    for (const [productId, units] of crates) if (PRODUCTS_BY_ID[productId]) this._dropCrate(productId, units);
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
    this.inventory.addBackstock(crate.productId, crate.units);
    this.crates = this.crates.filter((c) => c !== crate);
    crate.object.removeFromParent();
    crate.object.userData.label?.dispose();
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

  /** Apila las cajas: 2 por fila, hasta 3 de alto, luego hacia la tienda. */
  _layout() {
    this.crates.forEach(({ object }, i) => {
      const col = i % 2;
      const level = Math.floor(i / 2) % 3;
      const row = Math.floor(i / 6);
      object.position.set(DROP.x + col * DROP.colStep, DROP.y + level * CRATE.h, DROP.z - row * DROP.rowStep);
      object.rotation.y = ((i * 37) % 7) * 0.01 - 0.03;
    });
  }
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
