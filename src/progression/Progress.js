import { CATALOG_BY_ID, EXTERIOR_SLOTS, STARTER_KIT, STARTER_PACKS } from '../data/catalog.js';
import { CLOCK_BY_ID } from '../ui/clockStyles.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { ECONOMY_CONFIG, PROGRESS_CONFIG, TRASH_CONFIG } from '../data/gameConfig.js';
import { SUPPLIERS, supplierUnitCost } from '../data/suppliers.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';

/** ¿Se guarda en el inventario? (muebles y decoración) */
const STASHABLE = (id) => ['furniture', 'decor'].includes(CATALOG_BY_ID[id]?.kind);

/**
 * Progresión (Etapa 20): la tienda empieza vacía y crece con lo que compras.
 *
 *  - equipment: aparatos del mueble de atrás que ya compraste (microondas, garrafón, cafetera).
 *    Hasta comprarlos no se ven y nadie los pide.
 *  - decor: decoración PUESTA en la banqueta (cada una en un lugar de EXTERIOR_SLOTS).
 *  - Etapa 21.2: la decoración también va al inventario. La de MueblesYa llega mañana en caja azul; la de
 *    Don Chuy te la da en mano (giveDecor). La de piso y pared se coloca como mueble; la de banqueta, en un lugar libre.
 *  - Etapa 21: los muebles NO se ponen solos. Se compran, llegan AL DÍA SIGUIENTE en una caja azul de MueblesYa
 *    a la banqueta (incoming → caja), al meter la caja pasan al inventario (stash) y se colocan arrastrándolos
 *    desde la barra del Plano. Un mueble puesto se puede guardar otra vez (su mercancía regresa a la bodega).
 *    Excepción: el kit de arranque (STARTER_KIT) del día 1 llega el mismo día ("envío de bienvenida").
 *  - Los muebles puestos viven en FurnitureLayer como los demás (se guardan con su tipo).
 *  - Los primeros días llegan pocos clientes (PROGRESS_CONFIG.ramp).
 *
 * Eventos: 'progress:changed' { owned } · 'progress:bought' { item, arrives: 'today'|'tomorrow'|null }
 *          'stash:changed' { stash }
 */
export class Progress {
  constructor(game) {
    this.game = game;
    this.equipment = new Set();
    this.decor = []; // [{ id, type, slot }]
    this.nextId = 1;
    this.stash = []; // Etapa 21: ids del catálogo de muebles guardados (barra del Plano)
    this.incoming = []; // Etapa 21: muebles comprados que llegan mañana
    this.welcomeUsed = new Set(); // kit de arranque ya enviado el mismo día
    this.binLevel = 1; // nivel del bote de basura (feedback 2026-12-17)
    // Feedback 2026-12-18: relojes del HUD (ui/clockStyles.js). Los dos primeros son gratis.
    this.clocks = new Set(['pared', 'digital']);
    this.clock = 'pared';
    this.osOwned = new Set(); // feedback 2026-12-18: fondos y juegos comprados en la AppTienda
    this.wallpaper = 'clasico';
    this.decorGlow = []; // [{ rep, days }] novedad de cada adorno que se va pasando (feedback 2026-12-17)
    game.events.on('day:start', () => {
      this._fadeDecor();
      const ids = this.incoming;
      this.incoming = [];
      for (const id of ids) game.supplier.deliverFurniture(id);
    });
    game.events.on('furniture:received', ({ itemId }) => {
      this.stash.push(itemId);
      this._stashChanged();
    });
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

  /** Cuántos muebles de un tipo tienes (puestos, guardados, en caja o por llegar). */
  count(type) {
    const placed = [...this.game.furniture.items.values()].filter((f) => f.type === type).length;
    const boxes = this.game.supplier?.crates.filter((c) => c.itemId === type).length ?? 0;
    return placed + boxes + this.stash.filter((id) => id === type).length + this.incoming.filter((id) => id === type).length;
  }

  /** Precio para subir el bote al siguiente nivel (null si ya está al máximo). */
  binUpgradePrice() {
    const p = TRASH_CONFIG.binUpgrade[this.binLevel];
    return p == null ? null : p;
  }

  /** Mejora el bote de basura (MueblesYa). */
  upgradeBin() {
    const price = this.binUpgradePrice();
    if (price == null) return { ok: false, reason: 'Ya está al máximo.' };
    if (!this.game.wallet.canAfford(price)) return { ok: false, reason: 'No te alcanza.' };
    this.game.wallet.spend(price);
    this.binLevel += 1;
    this._changed();
    return { ok: true };
  }

  /** Cuántos adornos tienes en total: puestos (adentro o en la banqueta), guardados, en caja o por llegar. */
  decorCount() {
    const isDecor = (id) => CATALOG_BY_ID[id]?.kind === 'decor' && !CATALOG_BY_ID[id].arcade; // las maquinitas no cuentan
    const placed = [...this.game.furniture.items.values()].filter((f) => isDecor(f.type) && !this.decor.some((d) => d.id === f.id)).length;
    const boxes = this.game.supplier?.crates.filter((c) => isDecor(c.itemId)).length ?? 0;
    return placed + this.decor.filter((d) => isDecor(d.type)).length + boxes + this.stash.filter(isDecor).length + this.incoming.filter(isDecor).length;
  }

  /** ¿Cabe otro adorno? (máximo PROGRESS_CONFIG.decorMax) */
  canAddDecor() {
    return this.decorCount() < (PROGRESS_CONFIG.decorMax ?? 5);
  }

  /**
   * Reputación de un adorno nuevo: sube al comprarlo, pero la novedad se pasa en decorFadeDays días y
   * solo se queda decorKeep (feedback 2026-12-17: los adornos "rompen el juego").
   */
  _decorRep(rep) {
    if (!rep) return;
    this.game.reputation.add?.(rep, 'decor');
    this.decorGlow.push({ rep, days: PROGRESS_CONFIG.decorFadeDays ?? 3 });
  }

  _fadeDecor() {
    const days = PROGRESS_CONFIG.decorFadeDays ?? 3;
    const keep = PROGRESS_CONFIG.decorKeep ?? 0.25;
    let total = 0;
    for (const g of this.decorGlow) {
      total += (g.rep * (1 - keep)) / days;
      g.days -= 1;
    }
    this.decorGlow = this.decorGlow.filter((g) => g.days > 0);
    if (total > 0) this.game.reputation.add?.(-Math.round(total * 100) / 100, 'decor_fade');
  }

  /** Cuántos de un tipo hay en la barra del Plano. */
  inStash(itemId) {
    return this.stash.filter((id) => id === itemId).length;
  }

  /** ¿Ya lo compraste? (aparatos y decoración agotan su lugar; los muebles se pueden repetir). */
  owned(item) {
    if (item.kind === 'equipment') return this.has(item.id);
    if (item.id === 'trash_bin') return this.count('trash_bin') > 0; // solo uno: luego se mejora
    if (item.arcade) return this.count(item.type) > 0; // una maquinita de cada una
    return false; // Etapa 21.2: la decoración va al inventario (sin límite)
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
   * Compra algo del catálogo. Devuelve { ok, reason?, arrives? }.
   * Etapa 21: los muebles llegan mañana en caja (el kit de arranque del día 1, hoy mismo).
   */
  buy(itemId) {
    const item = CATALOG_BY_ID[itemId];
    const { wallet } = this.game;
    if (!item) return { ok: false, reason: 'No existe.' };
    if (this.owned(item)) return { ok: false, reason: item.kind === 'equipment' || item.arcade ? 'Ya lo tienes.' : 'Ya no hay lugar en la banqueta.' };
    if (item.minRep && this.game.reputation.value < item.minRep) return { ok: false, reason: `Se desbloquea con reputación ${item.minRep}.` };
    if (item.kind === 'decor' && !this.canAddDecor()) return { ok: false, reason: `Ya tienes ${PROGRESS_CONFIG.decorMax ?? 5} adornos, es el máximo.` };
    if (!wallet.canAfford(item.price)) return { ok: false, reason: 'No te alcanza.' };
    wallet.spend(item.price);
    let arrives = null;
    if (item.kind === 'furniture') {
      const welcome = this.game.dayCycle.day === 1 && STARTER_KIT.includes(item.id) && !this.welcomeUsed.has(item.id);
      if (welcome) {
        this.welcomeUsed.add(item.id);
        this.game.supplier.deliverFurniture(item.id);
        arrives = 'today';
      } else {
        this.incoming.push(item.id);
        arrives = 'tomorrow';
      }
    }
    if (item.kind === 'equipment') this.equipment.add(item.id);
    if (item.kind === 'decor') {
      this._decorRep(item.rep);
      this.incoming.push(item.id); // llega mañana en caja azul, como los muebles
      arrives = 'tomorrow';
    }
    this.game.events.emit('progress:bought', { item, arrives });
    this._changed();
    return { ok: true, arrives };
  }

  // ------------------------------------------------------------------ Inventario de muebles (Etapa 21)

  /**
   * Saca un mueble de la barra y lo pone en la tienda en (col, row, rot) o, si no se da, en el primer lugar válido.
   * Devuelve el id del mueble puesto, o null si no se pudo (el mueble se queda en la barra).
   */
  placeFromStash(itemId, at = null) {
    const i = this.stash.indexOf(itemId);
    const item = CATALOG_BY_ID[itemId];
    if (i < 0 || !item) return null;
    const id = item.mount === 'outside' ? this.placeDecor(item) : this._placeFurniture(item, at);
    if (!id) return null;
    this.stash.splice(i, 1);
    this._stashChanged();
    return id;
  }

  /** Etapa 21.2: Don Chuy te da la decoración en mano: va directo al inventario. */
  giveDecor(itemId) {
    const item = CATALOG_BY_ID[itemId];
    if (!item) return;
    this._decorRep(item.rep);
    this.stash.push(itemId);
    this._stashChanged();
  }

  /** Etapa 21.2: quita una decoración de la banqueta y la regresa al inventario. */
  storeOutside(decoId) {
    const d = this.decor.find((x) => x.id === decoId);
    const item = d && CATALOG_BY_ID[d.type];
    if (!item) return false;
    this.decor = this.decor.filter((x) => x !== d);
    this.game.furniture.remove(d.id);
    this.stash.push(item.id);
    this._stashChanged();
    this._changed();
    return true;
  }

  /** Quita un mueble de la tienda y lo regresa a la barra. Su mercancía regresa a la bodega. */
  storeFurniture(furnitureId) {
    const f = this.game.furniture.items.get(furnitureId);
    const item = f && CATALOG_BY_ID[f.type];
    if (!item || !STASHABLE(item.id) || f.exterior) return false;
    this.game.stockInput?.select(null);
    this.game.removeFurniture(furnitureId);
    this.stash.push(item.id);
    this._stashChanged();
    return true;
  }

  _stashChanged() {
    this.game.events.emit('stash:changed', { stash: [...this.stash] });
  }

  _placeFurniture(item, at = null) {
    const { furniture, grid, buildMode } = this.game;
    const n = [...furniture.items.values()].filter((f) => f.type === item.type).length;
    const products = item.products ? item.products[n % item.products.length] : [];
    let id = `${item.type}-${this.nextId}`;
    while (furniture.items.has(id)) id = `${item.type}-${++this.nextId}`;
    this.nextId++;
    // Etapa 21.2: la decoración de pared va al primer lugar libre de la pared.
    if (ModelLibrary.isWall(item.type)) {
      const spot = (at && buildMode?.validateWall(at.col, at.row, at.rot)?.valid ? at : null) ?? buildMode?.wallSpots().find((s) => buildMode.validateWall(s.col, s.row, s.rot).valid);
      if (!spot || !this.game.addFurniture({ id, type: item.type, col: spot.col, row: spot.row, rot: spot.rot, products: [] })) return null;
      this.game.events.emit('build:moved', { id });
      return id;
    }
    // Primero en cualquier celda libre; luego se busca un lugar que cumpla las reglas del Plano.
    const free = this._firstFree(item.type);
    if (!free) return null;
    if (!this.game.addFurniture({ id, type: item.type, col: free.col, row: free.row, rot: free.rot, products })) return null;
    const spot = buildMode?.findValidSpot(id);
    if (!spot) {
      this.game.removeFurniture(id);
      return null;
    }
    const want = at && buildMode?.validate(id, at.col, at.row, at.rot ?? 0).valid ? at : spot;
    furniture.move(id, want.col, want.row, want.rot ?? 0);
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

  /** Pone una decoración en el siguiente lugar libre de la banqueta. Devuelve su id, o null si ya no hay lugar. */
  placeDecor(item) {
    const used = new Set(this.decor.map((d) => d.slot));
    const slot = EXTERIOR_SLOTS.findIndex((s, i) => !used.has(i) && !!s.arcade === !!item.arcade && (item.type === 'bench' ? s.wide : !s.wide));
    const at = slot >= 0 || item.arcade ? slot : EXTERIOR_SLOTS.findIndex((s, i) => !used.has(i) && !s.arcade);
    if (at < 0) return null;
    const d = { id: `deco-${at}`, type: item.type, slot: at };
    this.decor.push(d);
    this._spawnDecor(d);
    this._changed();
    return d.id;
  }

  _spawnDecor(d) {
    const s = EXTERIOR_SLOTS[d.slot];
    if (!s) return;
    this.game.furniture.placeExterior({ id: d.id, type: d.type, x: s.x, z: s.z, rotY: s.rotY });
  }

  /** Fondo de pantalla de la computadora (AppTienda). */
  setWallpaper(id) {
    this.wallpaper = id;
    this.game.events.emit('wallpaper:changed', { id });
    this._changed();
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

  /** Compra un reloj (si hace falta) y lo pone. */
  buyClock(id) {
    const st = CLOCK_BY_ID[id];
    if (!st) return { ok: false, reason: 'Ese reloj no existe.' };
    if (!this.clocks.has(id)) {
      if (!this.game.wallet.canAfford(st.price)) return { ok: false, reason: 'No te alcanza.' };
      this.game.wallet.spend(st.price);
      this.clocks.add(id);
    }
    this.setClock(id);
    return { ok: true };
  }

  setClock(id) {
    if (!this.clocks.has(id) || !CLOCK_BY_ID[id]) id = 'pared';
    this.clock = id;
    this.game.events.emit('clock:changed', { id });
    this._changed();
  }

  serialize() {
    return {
      equipment: [...this.equipment],
      decor: this.decor.map((d) => [d.type, d.slot]),
      nextId: this.nextId,
      stash: [...this.stash],
      incoming: [...this.incoming],
      welcome: [...this.welcomeUsed],
      decorGlow: this.decorGlow.map((g) => [g.rep, g.days]),
      binLevel: this.binLevel,
      clocks: [...this.clocks],
      clock: this.clock,
      osOwned: [...this.osOwned],
      wallpaper: this.wallpaper,
    };
  }

  load(data = {}) {
    this.equipment = new Set(data.equipment ?? []);
    this.nextId = data.nextId ?? 1;
    this.stash = (data.stash ?? []).filter(STASHABLE);
    this.incoming = (data.incoming ?? []).filter(STASHABLE);
    // Partidas viejas (antes de la Etapa 21): si ya tenían muebles, el envío de bienvenida ya se usó.
    this.welcomeUsed = new Set(data.welcome ?? (this.game.furniture.items.size ? STARTER_KIT : []));
    this.binLevel = data.binLevel ?? 1;
    this.clocks = new Set(['pared', 'digital', ...(data.clocks ?? [])]);
    this.setClock(data.clock ?? 'pared');
    this.osOwned = new Set(data.osOwned ?? []);
    this.wallpaper = data.wallpaper ?? 'clasico';
    this.decorGlow = (data.decorGlow ?? []).map(([rep, days]) => ({ rep, days }));
    this._stashChanged();
    this.decor = [];
    for (const [type, slot] of data.decor ?? []) {
      const d = { id: `deco-${slot}`, type, slot };
      this.decor.push(d);
      this._spawnDecor(d);
    }
    this._changed();
  }
}
