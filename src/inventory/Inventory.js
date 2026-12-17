import { PRODUCTS_BY_ID, STORAGE_TYPES } from '../data/products.js';
import { setSectionProduct, setSectionQty } from '../world/models/productFill.js';

/**
 * Existencias de la tienda.
 *
 *  - Secciones: cada repisa de un mueble se divide en secciones con UN producto.
 *    La capacidad es cuántas unidades caben a la vista (cada unidad es un modelo).
 *    Los clientes toman de aquí.
 *  - Bodega: lo que llegó del proveedor y todavía no se acomoda (productId → unidades).
 *  - Sección LIBRE (free, feedback 2026-12-16): un mueble nuevo llega con todas sus secciones libres, sin
 *    producto apartado; el jugador elige qué va en cada una (vista Reponer → tocar la repisa). Una sección
 *    libre no cuenta para los clientes ni para "reponer todo". El modelo guarda un producto por dentro
 *    (visual.productId), pero mientras esté libre no significa nada: usa productOf(s).
 *
 * Eventos: 'inventory:changed' { furnitureId? } · 'inventory:missed' { product }
 */
export class Inventory {
  constructor({ events, furniture }) {
    this.events = events;
    this.furniture = furniture;
    this.sections = new Map(); // key → { key, furnitureId, index, visual, qty }
    this.backstock = new Map(); // productId → unidades
    this.stats = this._emptyStats();

    // El día 1 empieza con los muebles llenos (en la progresión, la tienda empieza sin muebles de venta).
    for (const item of furniture.items.values()) this.addFurniture(item.id, { full: true });
    events.on('day:start', () => {
      this.stats = this._emptyStats();
    });
  }

  /**
   * Registra las secciones de un mueble (al cargar o al comprarlo en MueblesYa, Etapa 20).
   * full: llega lleno (arranque clásico) · si no, vacío y hay que surtirlo.
   */
  addFurniture(furnitureId, { full = false } = {}) {
    const item = this.furniture.items.get(furnitureId);
    const fill = item?.object.getObjectByName('ProductFill');
    (fill?.userData.sections ?? []).forEach((visual, index) => {
      const key = `${furnitureId}:${index}`;
      const qty = full ? visual.capacity : 0;
      if (!full) setSectionQty(visual, 0);
      this.sections.set(key, { key, furnitureId, index, visual, qty, free: !full });
    });
    if (!full) this._changed(furnitureId);
  }

  /** Quita las secciones de un mueble; lo que tenía regresa a la bodega. */
  removeFurniture(furnitureId) {
    for (const s of this.sectionsOf(furnitureId)) {
      if (s.qty > 0) this.addBackstock(s.visual.productId, s.qty);
      this.sections.delete(s.key);
    }
    this._changed(furnitureId);
  }

  // --------------------------------------------------------------- Consultas

  sectionsOf(furnitureId) {
    return [...this.sections.values()].filter((s) => s.furnitureId === furnitureId);
  }

  /** Producto apartado en la sección (null si está libre). */
  productOf(s) {
    return s && !s.free ? s.visual.productId : null;
  }

  sectionsFor(productId) {
    return [...this.sections.values()].filter((s) => !s.free && s.visual.productId === productId);
  }

  /** Productos que la tienda tiene asignados en algún mueble (aunque estén agotados). */
  carriedProducts() {
    return [...new Set([...this.sections.values()].map((s) => this.productOf(s)).filter(Boolean))];
  }

  /** ¿Hay en la bodega algo que quepa en este mueble? (para avisar en las secciones libres) */
  hasBackstockFor(furnitureType) {
    return this.productsFor(furnitureType).some((p) => this.inBackstock(p.id) > 0);
  }

  onShelves(productId) {
    return this.sectionsFor(productId).reduce((n, s) => n + s.qty, 0);
  }

  inBackstock(productId) {
    return this.backstock.get(productId) ?? 0;
  }

  /** ¿Se puede acomodar este producto en este tipo de mueble? (la leche solo en refrigerador) */
  canPlace(productId, furnitureType) {
    const product = PRODUCTS_BY_ID[productId];
    return !!product && (STORAGE_TYPES[product.storage]?.furniture ?? []).includes(furnitureType);
  }

  /** Productos que se pueden acomodar en un tipo de mueble. */
  productsFor(furnitureType) {
    return Object.values(PRODUCTS_BY_ID).filter((p) => this.canPlace(p.id, furnitureType));
  }

  // ---------------------------------------------------------------- Cambios

  /** Un cliente toma una unidad. Devuelve false si la sección está vacía. */
  take(key) {
    const s = this.sections.get(key);
    if (!s || s.qty <= 0) return false;
    s.qty -= 1;
    setSectionQty(s.visual, s.qty);
    this._changed(s.furnitureId);
    return true;
  }

  /** Un cliente no encontró el producto. */
  missed(product) {
    this.stats.missed += 1;
    this.events.emit('inventory:missed', { product });
  }

  /** Saca una unidad de la bodega (calentables). Devuelve false si no hay. */
  takeBackstock(productId) {
    if (this.inBackstock(productId) <= 0) return false;
    this.backstock.set(productId, this.inBackstock(productId) - 1);
    this._changed();
    return true;
  }

  addBackstock(productId, units) {
    this.backstock.set(productId, this.inBackstock(productId) + units);
    this._changed();
  }

  /** Pasa unidades de la bodega a la sección hasta llenarla. Devuelve cuántas se acomodaron. */
  restock(key) {
    const s = this.sections.get(key);
    if (!s || s.free) return 0;
    const pid = s.visual.productId;
    const moved = Math.min(s.visual.capacity - s.qty, this.inBackstock(pid));
    if (moved <= 0) return 0;
    this.backstock.set(pid, this.inBackstock(pid) - moved);
    s.qty += moved;
    setSectionQty(s.visual, s.qty);
    this._changed(s.furnitureId);
    return moved;
  }

  restockFurniture(furnitureId) {
    return this.sectionsOf(furnitureId).reduce((n, s) => n + this.restock(s.key), 0);
  }

  /**
   * Cambia el producto de una sección. Lo que había regresa a la bodega.
   * @returns {boolean} false si el producto no va en ese mueble
   */
  setProduct(key, productId) {
    const s = this.sections.get(key);
    if (!s || (!s.free && s.visual.productId === productId)) return false;
    const type = this.furniture.items.get(s.furnitureId)?.type;
    if (!this.canPlace(productId, type)) return false;
    if (s.qty > 0) this.addBackstock(s.visual.productId, s.qty);
    s.qty = 0;
    s.free = false;
    if (s.visual.productId !== productId) setSectionProduct(s.visual, productId);
    setSectionQty(s.visual, 0);
    this.restock(key); // si hay en bodega, se acomoda de una vez
    this._changed(s.furnitureId);
    return true;
  }

  /** Deja la sección libre otra vez (lo que tenía regresa a la bodega). */
  clearProduct(key) {
    const s = this.sections.get(key);
    if (!s || s.free) return false;
    if (s.qty > 0) this.addBackstock(s.visual.productId, s.qty);
    s.qty = 0;
    s.free = true;
    setSectionQty(s.visual, 0);
    this._changed(s.furnitureId);
    return true;
  }

  /**
   * Restaura una sección guardada (producto, existencias y si está libre).
   * Partidas de antes de las secciones libres: las que estaban vacías quedan libres.
   */
  loadSection(key, productId, qty, free = qty <= 0) {
    const s = this.sections.get(key);
    if (!PRODUCTS_BY_ID[productId]) return;
    if (!s) {
      // El mueble ya no existe (p. ej. los estantes de fruta de partidas viejas): sus unidades van a la bodega.
      if (qty > 0) this.addBackstock(productId, qty);
      return;
    }
    // Partidas viejas: si el producto ya no va en ese mueble (p. ej. frutas que ahora van en canastas),
    // sus unidades regresan a la bodega y la sección se queda como está.
    if (!this.canPlace(productId, this.furniture.items.get(s.furnitureId)?.type)) {
      if (qty > 0) this.addBackstock(productId, qty);
      return;
    }
    if (s.visual.productId !== productId) setSectionProduct(s.visual, productId);
    s.qty = Math.max(0, Math.min(s.visual.capacity, qty));
    s.free = !!free && s.qty === 0;
    setSectionQty(s.visual, s.qty);
  }

  _changed(furnitureId) {
    this.events.emit('inventory:changed', { furnitureId });
  }

  _emptyStats() {
    return { missed: 0 };
  }
}
