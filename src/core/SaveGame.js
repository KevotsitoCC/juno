import { DAY_CONFIG } from '../data/gameConfig.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { COST_RATIO } from '../data/products.js';

// Etapa 20 (progresión): partidas nuevas en otra llave; las de antes ya no se cargan (empiezan de cero).
const KEY = 'juno-save-v2';
const VERSION = 2;

/**
 * Partida guardada en el navegador (localStorage; no sale de la computadora).
 *
 * Se guarda sola al abrir o cerrar el mercado, al terminar y empezar el día, al pedir mercancía,
 * al mover muebles, al cambiar precios o el letrero, y al cerrar la pestaña.
 * Lo que se guarda: día y hora, dinero, reputación, precios, productos y existencias de cada sección,
 * bodega, cajas sin meter y pedidos por llegar, posición de los muebles, basura y letrero.
 * No se guardan los clientes: al cargar, el mercado está cerrado.
 */
export class SaveGame {
  constructor(game) {
    this.game = game;
    this.enabled = true;
    this._timer = null;
    const ev = game.events;
    for (const name of ['progress:bought', 'furniture:added', 'vendor:bought', 'market:status', 'day:start', 'day:skipped', 'supplier:changed', 'supplier:scheduled', 'build:moved', 'sign:changed', 'prices:changed', 'inventory:changed', 'trash:changed', 'stash:changed', 'furniture:received']) {
      ev.on(name, () => this.saveSoon());
    }
    window.addEventListener('beforeunload', () => this.save());
  }

  /**
   * Muebles de la partida guardada (para crearlos antes que todo lo demás): la base + lo comprado,
   * cada uno en su lugar. Sin partida: solo la base.
   */
  static layout(base) {
    let data = null;
    try {
      data = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      data = null;
    }
    if (!data || data.v !== VERSION) return base;
    const baseIds = new Set(base.interior.map((it) => it.id));
    const interior = base.interior.map((it) => {
      const s = data.furniture?.[it.id];
      return s ? { ...it, col: s[0], row: s[1], rot: s[2] } : it;
    });
    for (const [id, [col, row, rot, type, products]] of Object.entries(data.furniture ?? {})) {
      if (!baseIds.has(id) && type) interior.push({ id, type, col, row, rot, products: products ?? [] });
    }
    // Feedback 2026-12-17: en una partida vieja, si ya pusiste algo donde va el carrito de limpieza, el carrito
    // busca otra celda libre junto a la caja (y si no hay, se queda en la que encuentre libre más cerca).
    const cart = interior.find((it) => it.id === 'clean-cart');
    if (cart && !data.furniture?.['clean-cart']) {
      const taken = (c, r) =>
        interior.some((it) => {
          if (it === cart || ModelLibrary.isWall(it.type)) return false;
          const f = ModelLibrary.footprint(it.type);
          const [w, d] = it.rot % 2 ? [f.d, f.w] : [f.w, f.d];
          return c >= it.col && c < it.col + w && r >= it.row && r < it.row + d;
        });
      const spots = [[14, 4], [14, 3], [13, 3], [14, 8], [14, 9], [14, 2], [13, 2]];
      const spot = spots.find(([c, r]) => !taken(c, r));
      if (spot) [cart.col, cart.row] = spot;
      else interior.splice(interior.indexOf(cart), 1);
    }
    return { interior, exterior: base.exterior };
  }

  static exists() {
    try {
      return !!localStorage.getItem(KEY);
    } catch {
      return false;
    }
  }

  /** Guarda en un momento (agrupa muchos cambios seguidos en una sola escritura). */
  saveSoon() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), 800);
  }

  save() {
    if (!this.enabled) return;
    const g = this.game;
    const data = {
      v: VERSION,
      savedAt: new Date().toISOString(),
      day: g.dayCycle.day,
      minutes: Math.floor(g.dayCycle.minutes),
      dayOver: g.dayCycle.dayOver,
      money: g.wallet.money,
      reputation: Math.round(g.reputation.value * 10) / 10,
      prices: g.pricing.serialize(),
      sections: Object.fromEntries([...g.inventory.sections.values()].map((s) => [s.key, [s.visual.productId, s.qty, s.free ? 1 : 0]])),
      backstock: Object.fromEntries([...g.inventory.backstock].filter(([, n]) => n > 0)),
      crates: g.supplier.crates.filter((c) => !c.itemId).map((c) => [c.productId, c.units]),
      furnitureBoxes: g.supplier.crates.filter((c) => c.itemId).map((c) => c.itemId), // Etapa 21: cajas azules sin meter
      pendingOrders: g.supplier.pendingOrders.map((l) => [l.productId, l.units]),
      boughtToday: g.supplier.boughtToday,
      orderedToday: [...g.supplier.orderedToday],
      lastOrder: g.supplier.lastOrder.map((l) => [l.productId, l.packs]),
      furniture: Object.fromEntries([...g.furniture.items.values()].filter((it) => !it.exterior).map((it) => [it.id, [it.col, it.row, it.rot, it.type, it.products ?? []]])),
      progress: g.progress.serialize(),
      vendor: g.vendor?.serialize(),
      rep: g.rep?.serialize(),
      windows: g.windows?.serialize(),
      specials: g.specials?.serialize(),
      weather: g.weather?.serialize(),
      visitors: g.visitors?.serialize(),
      staff: g.staff?.serialize(),
      pets: g.pets?.serialize(),
      trash: g.trash.serialize(),
      spills: g.trash.serializeSpills(),
      sign: g.store.sign.serialize(),
      // Resumen del día en curso (para que el resumen del cierre no se pierda al recargar).
      stats: { ...g.checkout.stats },
      today: { ...g.wallet.today },
      repToday: g.reputation.today,
      missed: g.inventory.stats.missed,
      history: g.ledger.serialize(), // días cerrados (Libreta → Tus números)
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (err) {
      console.warn('[SaveGame] No se pudo guardar', err);
    }
  }

  /** Carga la partida guardada (si hay). Devuelve true si cargó. */
  load() {
    let data;
    try {
      data = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      data = null;
    }
    if (!data || data.v !== VERSION) return false;
    const g = this.game;

    // Muebles: primero se liberan todos y luego se colocan (así se pueden intercambiar lugares).
    const { grid, furniture } = g;
    const moves = Object.entries(data.furniture ?? {}).filter(([id]) => furniture.items.has(id));
    moves.forEach(([id]) => grid.release(id));
    for (const [id, [col, row, rot]] of moves) {
      const it = furniture.items.get(id);
      let fp = grid.footprint(it.footprint, rot);
      if (!grid.isFree(col, row, fp.w, fp.d, id)) {
        fp = grid.footprint(it.footprint, it.rot); // no cabe: se queda donde estaba
        grid.occupy(id, it.col, it.row, fp.w, fp.d);
        continue;
      }
      grid.occupy(id, col, row, fp.w, fp.d);
      Object.assign(it, { col, row, rot });
      furniture.syncObject(it);
    }
    g.customers.refreshLayout();
    g.stockInput.invalidate();

    g.progress.load(data.progress);
    g.pricing.load(data.prices);
    g.ledger.load(data.history);
    for (const [key, [productId, qty, free]] of Object.entries(data.sections ?? {})) g.inventory.loadSection(key, productId, qty, free === undefined ? undefined : !!free);
    g.inventory.backstock = new Map(Object.entries(data.backstock ?? {}));
    g.supplier.load({ crates: data.crates ?? [], pendingOrders: data.pendingOrders ?? [], furnitureBoxes: data.furnitureBoxes ?? [] });
    g.supplier.boughtToday = data.boughtToday ?? 0;
    g.supplier.orderedToday = new Map(data.orderedToday ?? []);
    g.supplier.lastOrder = (data.lastOrder ?? []).map(([productId, packs]) => ({ productId, packs }));
    (data.trash ?? []).forEach(([x, z]) => g.trash.drop(x, z));
    (data.spills ?? []).forEach(([x, z, kind, seed]) => g.trash.spill(x, z, kind, seed));
    if (data.sign) g.store.sign.load(data.sign);

    if (data.stats) g.checkout.stats = { ...g.checkout.stats, ...data.stats };
    // Partidas de antes de la capa educativa no guardaban el costo de lo vendido: se estima.
    if (data.stats && !data.stats.cost && data.stats.sales) g.checkout.stats.cost = Math.round((data.stats.sales ?? 0) * COST_RATIO);
    if (data.today) g.wallet.today = { ...data.today };
    g.reputation.today = data.repToday ?? 0;
    g.inventory.stats.missed = data.missed ?? 0;
    g.wallet.money = data.money;
    g.reputation.value = data.reputation;
    const dc = g.dayCycle;
    dc.day = data.day;
    dc.dayOver = !!data.dayOver;
    dc.minutes = data.dayOver ? DAY_CONFIG.closeHour * 60 : Math.max(DAY_CONFIG.openHour * 60, data.minutes ?? 0);
    dc.isOpen = false;
    dc.refresh();
    g.vendor?.load(data.vendor); // después del día: las ofertas dependen de qué día es
    g.rep?.load(data.rep);
    g.windows?.load(data.windows);
    g.specials?.load(data.specials);
    g.weather?.load(data.weather);
    g.visitors?.load(data.visitors);
    g.staff?.load(data.staff);
    g.pets?.load(data.pets);
    g.events.emit('wallet:changed', { money: g.wallet.money, today: { ...g.wallet.today } });
    g.events.emit('reputation:changed', { value: g.reputation.value, delta: 0, reason: 'load', today: g.reputation.today });
    g.events.emit('checkout:stats', { ...g.checkout.stats });
    g.events.emit('inventory:changed', {});
    return true;
  }

  /** Borra la partida y empieza de nuevo. */
  reset() {
    this.enabled = false;
    // Etapa 20.2: la partida nueva vuelve a empezar con el tutorial y la explicación de la primera noche.
    this.game.settings?.set('tutorialDone', 0);
    this.game.settings?.set('nightTipDone', false); this.game.settings?.set('coachSales', 0); this.game.settings?.set('tipFirstCustomer', false); this.game.settings?.set('tipTrash', false);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* sin acceso a localStorage */
    }
    location.reload();
  }
}
