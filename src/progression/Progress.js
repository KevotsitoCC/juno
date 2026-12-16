import { CATALOG_BY_ID, EXTERIOR_SLOTS, STARTER_KIT, STARTER_PACKS } from '../data/catalog.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { ECONOMY_CONFIG, PROGRESS_CONFIG } from '../data/gameConfig.js';
import { SUPPLIERS, supplierUnitCost } from '../data/suppliers.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';

/**
 * Progresión (Etapa 20): la tienda empieza vacía y crece con lo que compras.
 *
 *  - equipment: aparatos del mueble de atrás que ya compraste (microondas, garrafón, cafetera).
 *    Hasta comprarlos no se ven y nadie los pide.
 *  - decor: decoración de la banqueta (cada una en un lugar de EXTERIOR_SLOTS).
 *  - Los muebles comprados viven en FurnitureLayer como los demás (se guardan con su tipo).
 *  - Los primeros días llegan pocos clientes (PROGRESS_CONFIG.ramp).
 *
 * Eventos: 'progress:changed' { owned } · 'progress:bought' { item, furnitureId? }
 */
export class Progress {
  constructor(game) {
    this.game = game;
    this.equipment = new Set();
    this.decor = []; // [{ id, type, slot }]
    this.nextId = 1;
  }

  // ------------------------------------------------------------------ Consultas

  has(equipmentId) {
    return this.equipment.has(equipmentId);
  }

  /** ¿Se puede preparar este producto (su aparato ya está comprado)? */
  canPrepare(product) {
    const device = product?.prep?.device;
    return !device || this.has(device);
  }

  /** Cuántos muebles de un tipo tienes. */
  count(type) {
    return [...this.game.furniture.items.values()].filter((f) => f.type === type).length;
  }

  /** ¿Ya lo compraste? (aparatos y decoración agotan su lugar; los muebles se pueden repetir). */
  owned(item) {
    if (item.kind === 'equipment') return this.has(item.id);
    if (item.kind === 'decor') return this.decor.length >= EXTERIOR_SLOTS.length;
    return false;
  }

  /** Multiplicador de tiempo entre clientes y máximo dentro, según el día. */
  get rampIndex() {
    return Math.max(0, Math.min(PROGRESS_CONFIG.ramp.length - 1, this.game.dayCycle.day - 1));
  }

  get spawnFactor() {
    return PROGRESS_CONFIG.ramp[this.rampIndex][0];
  }

  get maxInStore() {
    return PROGRESS_CONFIG.ramp[this.rampIndex][1];
  }

  /**
   * Lo que cuesta EXACTO el kit de arranque: un estante, un refri y STARTER_PACKS paquetes de cada
   * producto que traen, con El Rápido. Así el dinero inicial alcanza justo para abrir el día 1.
   */
  static starterBudget() {
    const rapido = SUPPLIERS.find((s) => s.delivery === 'now') ?? SUPPLIERS[0];
    const pack = ECONOMY_CONFIG.packSize;
    let total = 0;
    for (const id of STARTER_KIT) {
      const item = CATALOG_BY_ID[id];
      total += item.price;
      for (const pid of new Set(item.products[0])) total += STARTER_PACKS * pack * supplierUnitCost(PRODUCTS_BY_ID[pid], rapido);
    }
    return total;
  }

  // ------------------------------------------------------------------ Comprar

  /**
   * Compra algo del catálogo. Devuelve { ok, reason?, furnitureId? }.
   * Los muebles se colocan en un lugar libre y válido (luego el jugador los acomoda en el Plano).
   */
  buy(itemId) {
    const item = CATALOG_BY_ID[itemId];
    const { wallet } = this.game;
    if (!item) return { ok: false, reason: 'No existe.' };
    if (this.owned(item)) return { ok: false, reason: item.kind === 'equipment' ? 'Ya lo tienes.' : 'Ya no hay lugar en la banqueta.' };
    if (!wallet.canAfford(item.price)) return { ok: false, reason: 'No te alcanza.' };
    if (item.kind === 'furniture') {
      const blocked = this.game.buildMode?.blockedReason();
      if (blocked) return { ok: false, reason: blocked.replace('mover muebles', 'recibir muebles') };
    }
    let furnitureId = null;
    if (item.kind === 'furniture') {
      furnitureId = this._placeFurniture(item);
      if (!furnitureId) return { ok: false, reason: 'Ya no cabe en la tienda: acomoda o quita algo.' };
    }
    wallet.spend(item.price);
    if (item.kind === 'equipment') this.equipment.add(item.id);
    if (item.kind === 'decor') this.placeDecor(item);
    this.game.events.emit('progress:bought', { item, furnitureId });
    this._changed();
    return { ok: true, furnitureId };
  }

  _placeFurniture(item) {
    const { furniture, grid, buildMode } = this.game;
    const n = this.count(item.type);
    const products = item.products ? item.products[n % item.products.length] : [];
    let id = `${item.type}-${this.nextId}`;
    while (furniture.items.has(id)) id = `${item.type}-${++this.nextId}`;
    this.nextId++;
    // Primero en cualquier celda libre; luego se busca un lugar que cumpla las reglas del Plano.
    const free = this._firstFree(item.type);
    if (!free) return null;
    if (!this.game.addFurniture({ id, type: item.type, col: free.col, row: free.row, rot: free.rot, products })) return null;
    const spot = buildMode?.findValidSpot(id);
    if (!spot) {
      this.game.removeFurniture(id);
      return null;
    }
    furniture.move(id, spot.col, spot.row, spot.rot);
    this.game.customers.refreshLayout();
    this.game.stockInput?.invalidate();
    this.game.events.emit('build:moved', { id });
    return id;
  }

  _firstFree(type) {
    const { grid } = this.game;
    const base = ModelLibrary.footprint(type);
    for (let rot = 0; rot < 4; rot++) {
      const { w, d } = grid.footprint(base, rot);
      for (let row = 0; row < grid.rows; row++)
        for (let col = 0; col < grid.cols; col++) if (grid.inBounds(col, row, w, d) && grid.isFree(col, row, w, d)) return { col, row, rot };
    }
    return null;
  }

  /** Pone una decoración en el siguiente lugar libre de la banqueta (también la usa el vendedor). */
  placeDecor(item) {
    const used = new Set(this.decor.map((d) => d.slot));
    const slot = EXTERIOR_SLOTS.findIndex((s, i) => !used.has(i) && (item.type === 'bench' ? s.wide : !s.wide));
    const at = slot >= 0 ? slot : EXTERIOR_SLOTS.findIndex((_, i) => !used.has(i));
    const d = { id: `deco-${at}`, type: item.type, slot: at };
    this.decor.push(d);
    this._spawnDecor(d);
    if (item.rep) this.game.reputation.add?.(item.rep, 'decor');
    this._changed();
  }

  _spawnDecor(d) {
    const s = EXTERIOR_SLOTS[d.slot];
    if (!s) return;
    this.game.furniture.placeExterior({ id: d.id, type: d.type, x: s.x, z: s.z, rotY: s.rotY });
  }

  _changed() {
    this.applyEquipment();
    this.game.events.emit('progress:changed', { equipment: [...this.equipment] });
  }

  /** Muestra en el mueble de atrás solo los aparatos que ya compraste. */
  applyEquipment() {
    const groups = this.game.checkout?.backCounter?.userData.prep?.groups;
    if (groups) for (const [id, g] of Object.entries(groups)) g.visible = this.has(id);
    if (this.game.coffee?.group) this.game.coffee.group.visible = this.has('coffee');
  }

  // ------------------------------------------------------------------ Partida

  serialize() {
    return { equipment: [...this.equipment], decor: this.decor.map((d) => [d.type, d.slot]), nextId: this.nextId };
  }

  load(data = {}) {
    this.equipment = new Set(data.equipment ?? []);
    this.nextId = data.nextId ?? 1;
    this.decor = [];
    for (const [type, slot] of data.decor ?? []) {
      const d = { id: `deco-${slot}`, type, slot };
      this.decor.push(d);
      this._spawnDecor(d);
    }
    this._changed();
  }
}
