import * as THREE from 'three';
import { Customer } from './Customer.js';
import { NavGrid } from './NavGrid.js';
import { CheckoutQueue } from './CheckoutQueue.js';
import { findPath, smoothPath } from './pathfinding.js';
import { computeAccessPoints } from './shoppingTargets.js';
import { PRODUCTS, PRODUCTS_BY_ID } from '../data/products.js';
import { CUSTOMER_CONFIG, DAY_CONFIG, MYSTERY_CONFIG, PREP_CONFIG, REPUTATION_CONFIG, TRASH_CONFIG } from '../data/gameConfig.js';
import { CUSTOMER_TYPES, DISLIKE_CONFIG, pickCustomerType } from '../data/customerTypes.js';
import { STORE } from '../building/storeConfig.js';

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Celdas de la tienda que usan los clientes (ver Grid en storeConfig).
 * Ajustar aquí si cambia la distribución de la caja o la puerta.
 */
const LAYOUT = {
  doorCell: [10, 10], // celda interior frente a la puerta
  // Detrás del mostrador: solo personal.
  staffCells: [[13, 4], [13, 5], [13, 6], [13, 7], [13, 8], [14, 4], [14, 8]],
  // Fila: el primero frente a la caja registradora, luego hacia la puerta.
  queueCells: [[11, 6], [11, 7], [11, 8], [11, 9], [10, 9]],
  counterFace: { x: 6, z: 1 }, // hacia donde mira quien paga (el cajero)
};

/** Puntos exteriores (banqueta). */
const OUTSIDE = {
  laneZ: 8.6, // carril de la banqueta por donde caminan
  doorZ: 6.7, // frente a la puerta, por fuera
  spawnX: 19, // aparecen y desaparecen a los lados
};

/**
 * Administra a los clientes: llegadas según la hora, rutas, fila de la caja,
 * puerta automática y salida. Solo contiene lógica de NPCs: el cobro vive en src/cashier.
 *
 * Eventos: 'customers:waiting' { customer|null } · 'customers:left' { customer, reason }
 *          'customers:count' { inStore, queue } · 'customer:say' { customer, text, mood }
 */
export class CustomerManager {
  constructor({ events, store, grid, furniture, dayCycle, inventory, trash, reputation }) {
    this.inventory = inventory;
    this.trash = trash;
    this.reputation = reputation; // se asigna después de crear (ver Game)
    this.mysteryToday = false;
    this.events = events;
    this.store = store;
    this.grid = grid;
    this.furniture = furniture;
    this.dayCycle = dayCycle;
    this.group = new THREE.Group();
    this.group.name = 'Customers';

    this.customers = [];
    this._nextId = 1;
    this._spawnTimer = 1; // el primero llega casi al abrir
    this._floorY = STORE.floorHeight;

    this.nav = new NavGrid(grid, LAYOUT.staffCells);
    this.queue = new CheckoutQueue(this.nav, LAYOUT.queueCells, LAYOUT.counterFace, this._floorY);
    this.accessPoints = computeAccessPoints(furniture, grid, this.nav);

    const door = this.nav.center(...LAYOUT.doorCell);
    this._doorInside = new THREE.Vector3(door.x, this._floorY, door.z);
    this._doorOutside = new THREE.Vector3(STORE.door.x, 0.12, OUTSIDE.doorZ);
    this._doorPoint = new THREE.Vector3(STORE.door.x, 0, STORE.depth / 2);

    // Un día nuevo empieza con la tienda vacía (la noche ya pasó).
    events.on('day:start', () => {
      this.clear();
      this.mysteryToday = false;
    });
    // Hora de cierre: todos salen. Los que estaban DENTRO bajan la reputación (se quedaron sin comprar).
    events.on('market:status', ({ dayOver }) => dayOver && this._closeTime());
  }

  /** Al terminar el día, los clientes salen a la calle; cada uno que estaba adentro resta reputación. */
  _closeTime() {
    const halfW = STORE.width / 2;
    const halfD = STORE.depth / 2;
    let inside = 0;
    for (const c of this.customers) {
      if (c.state === 'leaving' || c.state === 'gone') continue;
      const p = c.position;
      if (Math.abs(p.x) < halfW && Math.abs(p.z) < halfD) inside += 1;
      c.leave('closing');
    }
    if (inside) {
      const delta = REPUTATION_CONFIG.deltas.closingPerCustomer * inside;
      this.reputation?.add(delta, 'closing');
      this.events.emit('customers:closing', { inside, delta });
    }
  }

  /** Quita a todos los clientes al instante. */
  clear() {
    for (const c of this.customers) c.dispose();
    this.customers = [];
    this.queue.members.length = 0;
    this._spawnTimer = 1;
    this.store.setDoorOpen(false);
    this.events.emit('customers:waiting', { customer: null });
    this._emitCount();
  }

  /** Cliente que está en la caja esperando ser atendido (o null). */
  get waitingCustomer() {
    const front = this.queue.front;
    return front?.state === 'atCounter' ? front : null;
  }

  // ------------------------------------------------- Servicios para Customer

  floorHeightAt(z) {
    return z < STORE.depth / 2 - 0.1 ? this._floorY : 0.12;
  }

  /** Banqueta → puerta → interior. */
  entryRoute(from) {
    return [
      new THREE.Vector3(from.x, 0.12, OUTSIDE.laneZ),
      new THREE.Vector3(this._doorOutside.x, 0.12, OUTSIDE.laneZ),
      this._doorOutside.clone(),
      this._doorInside.clone(),
    ];
  }

  /** Interior → puerta → banqueta → punto de salida. */
  exitRoute(from, spawn) {
    const inside = this.routeToCell(from, LAYOUT.doorCell) ?? [];
    return [
      ...inside,
      this._doorOutside.clone(),
      new THREE.Vector3(this._doorOutside.x, 0.12, OUTSIDE.laneZ),
      new THREE.Vector3(spawn.x, 0.12, OUTSIDE.laneZ),
    ];
  }

  /** Ruta suavizada dentro de la tienda hasta el centro de una celda. */
  routeToCell(from, goal) {
    const start = this._nearestWalkable(this.grid.worldToCell(from.x, from.z));
    if (!start) return null;
    const cells = smoothPath(this.nav, findPath(this.nav, start, goal));
    if (!cells) return null;
    return cells.slice(1).map(([c, r]) => {
      const p = this.nav.center(c, r);
      return new THREE.Vector3(p.x, this._floorY, p.z);
    });
  }

  /**
   * El cliente toma el producto del estante. Si su sección se vació mientras caminaba,
   * prueba otra sección del mismo mueble. Si el precio está muy arriba del mercado, puede dejarlo.
   * @returns {'ok'|'missing'|'expensive'}
   */
  takeProduct(want) {
    const furnitureId = want.sectionKey.split(':')[0];
    const section = [this.inventory.sections.get(want.sectionKey), ...this.inventory.sectionsFor(want.product.id).filter((s) => s.furnitureId === furnitureId)]
      .find((s) => s && s.qty > 0 && s.visual.productId === want.product.id);
    if (!section) {
      this.inventory.missed(want.product);
      return 'missing';
    }
    const factor = want.product.price / want.product.marketPrice;
    if (factor > 1.05 && Math.random() < Math.min(0.9, (factor - 1) * 1.6)) {
      this.events.emit('customer:tooExpensive', { product: want.product });
      return 'expensive';
    }
    this.inventory.take(section.key);
    return 'ok';
  }

  dropTrash(position) {
    if (position.z >= STORE.depth / 2 - 0.3) return;
    const liquid = Math.random() < TRASH_CONFIG.spillShare;
    if (this.bins?.tryCatch(position, liquid)) return; // feedback 2026-12-17: el bote sí ayuda
    // Etapa 17: a veces es un líquido (refresco, leche o jugo) que hay que tallar con el trapo.
    if (liquid) this.trash?.spill(position.x + (Math.random() - 0.5) * 0.4, position.z + (Math.random() - 0.5) * 0.4);
    else this.trash?.drop(position.x, position.z);
  }

  /**
   * Al entrar, el cliente revisa lo que le molesta según su tipo (documento: molestias).
   * Si algo le molesta, lo dice, baja la reputación y aguanta menos en la caja.
   * Con la tienda sucia o llena, a veces se da la vuelta y se va (devuelve el motivo).
   * @returns {null|'dirty'|'crowded'}
   */
  checkDislikes(customer) {
    const inside = this.customers.filter((c) => c.state !== 'leaving' && c.state !== 'gone' && c.state !== 'arriving').length;
    const checks = {
      sucio: () => this.trash?.isDirty && 'Qué sucio está aquí…',
      desorden: () => this.trash?.isDirty && 'Esto es un desorden.',
      'mucha gente': () => inside >= DISLIKE_CONFIG.crowd && 'Hay demasiada gente…',
      'mucha variedad': () => this.inventory.carriedProducts().length > DISLIKE_CONFIG.variety && 'Hay demasiado de dónde escoger…',
      'sin ofertas': () => !this.inventory.carriedProducts().some((id) => PRODUCTS_BY_ID[id].price < PRODUCTS_BY_ID[id].marketPrice) && 'No hay ninguna oferta…',
    };
    for (const d of customer.type.dislikes) {
      const line = checks[d]?.();
      if (!line) continue;
      customer.disliked = d;
      customer.patience *= 0.75;
      if (Math.random() < DISLIKE_CONFIG.voiceChance) customer.say(line, 'sad');
      this.events.emit('customer:dislike', { customer, dislike: d });
      if (Math.random() < (DISLIKE_CONFIG.leaveChance[d] ?? 0)) return d === 'mucha gente' ? 'crowded' : 'dirty';
      return null;
    }
    return null;
  }

  /** Tras mover muebles: recalcula por dónde se camina y desde dónde se toma cada mueble. */
  refreshLayout() {
    this.nav.rebuild();
    this.accessPoints = computeAccessPoints(this.furniture, this.grid, this.nav);
  }

  onCustomerAtCounter(customer) {
    this.events.emit('customers:waiting', { customer });
  }

  onCustomerLeaving(customer, reason) {
    this.events.emit('customers:left', { customer, reason });
    if (!this.waitingCustomer) this.events.emit('customers:waiting', { customer: null });
  }

  // ---------------------------------------------------------------- Bucle

  update(dt) {
    const speed = this.dayCycle.speed;
    const simDt = dt * speed;
    const gameMinutes = simDt * DAY_CONFIG.gameMinutesPerSecond;

    if (this.dayCycle.isOpen) this._updateSpawning(gameMinutes);

    for (const c of this.customers) c.update(simDt, gameMinutes);
    this._separate(simDt);
    this._removeGone();
    this._updateDoor();
  }

  /**
   * Feedback 2026-12-16: dos clientes llegaban a quedar uno encima del otro (al cruzarse en un pasillo o
   * al pararse en celdas vecinas). Si dos están más cerca que PERSONAL_SPACE, se empujan suavemente,
   * sin meterse en una celda con mueble. Los de la fila de la caja ya tienen su lugar fijo.
   *
   * Feedback 2026-12-17 ("se bugean por la colisión"): de frente en un paso angosto (la puerta, un pasillo)
   * cada uno empujaba al otro hacia atrás y ninguno avanzaba: se quedaban temblando. Ahora:
   *  - el empujón es sobre todo DE LADO (cada quien se hace a su derecha, como al cruzarse en la banqueta);
   *  - quien lleva más de STUCK_TIME casi sin avanzar mientras camina se vuelve "fantasma" un momento
   *    (GHOST_TIME): no empuja ni lo empujan, y pasa.
   */
  _separate(dt) {
    const MIN = 0.55;
    const STUCK_TIME = 0.8;
    const GHOST_TIME = 1.2;
    const push = Math.min(1, dt * 6);
    const list = [];
    for (const c of this.customers) {
      if (c.state === 'gone' || c.state === 'queued' || c.state === 'atCounter') continue;
      // ¿Atorado? Camina (tiene ruta) pero casi no se movió desde el cuadro anterior.
      const p = c.position;
      const prev = (c._sepPrev ??= { x: p.x, z: p.z });
      const moved = Math.hypot(p.x - prev.x, p.z - prev.z);
      const walking = c.route?.length > 0;
      c._stuck = walking && moved < CUSTOMER_CONFIG.walkSpeed * dt * 0.3 ? (c._stuck ?? 0) + dt : 0;
      if (c._stuck > STUCK_TIME) {
        c._ghost = GHOST_TIME;
        c._stuck = 0;
      }
      if (c._ghost > 0) c._ghost -= dt;
      else list.push(c);
    }
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].position;
        const b = list[j].position;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        if (d >= MIN) continue;
        if (d < 1e-3) {
          // Exactamente en el mismo punto: se separan de lado.
          dx = Math.cos(i + j);
          dz = Math.sin(i + j);
          d = 1;
        }
        const ux = dx / d;
        const uz = dz / d;
        const k = ((MIN - (d < 1 ? d : 0)) / 2) * push;
        // 30 % separándose, 70 % de lado (perpendicular): A a un lado y B al otro, así se rodean.
        const sx = -uz;
        const sz = ux;
        this._nudge(list[i], (-ux * 0.3 + sx * 0.7) * k, (-uz * 0.3 + sz * 0.7) * k);
        this._nudge(list[j], (ux * 0.3 - sx * 0.7) * k, (uz * 0.3 - sz * 0.7) * k);
      }
    }
    for (const c of this.customers) {
      if (!c._sepPrev) continue;
      c._sepPrev.x = c.position.x;
      c._sepPrev.z = c.position.z;
    }
  }

  _nudge(c, dx, dz) {
    const p = c.position;
    const { col, row } = this.grid.worldToCell(p.x + dx, p.z + dz);
    const inside = this.grid.inBounds(col, row);
    if (inside && !this.nav.isWalkable(col, row)) return; // no lo mete en un mueble
    p.x += dx;
    p.z += dz;
  }

  _updateSpawning(gameMinutes) {
    // Feedback 2026-12-16: a partir de las 9:30 ya no entran clientes nuevos (no da tiempo de atenderlos
    // antes del cierre y se perdía reputación sin culpa del jugador). Los que ya están adentro sí cuentan.
    if (this.dayCycle.hour >= CUSTOMER_CONFIG.lastArrivalHour) return;
    this._spawnTimer -= gameMinutes;
    if (this._spawnTimer > 0) return;
    // Etapa 20: los primeros días llegan menos clientes y caben menos a la vez (Progress.ramp).
    const progress = this.progress;
    this._spawnTimer = this._spawnInterval() * rand(0.6, 1.4) * (this.reputation?.spawnFactor ?? 1) * (progress?.spawnFactor ?? 1) * (this.weather?.spawnFactor ?? 1); // Etapa 25: el clima
    if (this.customers.length < Math.min(CUSTOMER_CONFIG.maxInStore, progress?.maxInStore ?? Infinity)) this._spawn();
  }

  /** Minutos entre llegadas según la hora (interpolado). */
  _spawnInterval() {
    const h = this.dayCycle.hour;
    const keys = CUSTOMER_CONFIG.spawnIntervalByHour;
    let i = keys.findIndex((k) => k[0] > h);
    if (i <= 0) return keys[i === 0 ? 0 : keys.length - 1][1];
    const [h0, v0] = keys[i - 1];
    const [h1, v1] = keys[i];
    return v0 + (v1 - v0) * ((h - h0) / (h1 - h0));
  }

  /**
   * Etapa 24: manda a un cliente especial (ratero, Don Beto). Devuelve el cliente o null si no hay qué comprar.
   * @param {{ typeId: string, items?: number, special?: object }} o
   */
  spawnSpecial({ typeId, items = 0, special = {} }) {
    const wants = this._pickWants(items);
    if (!wants.length) return null;
    const side = Math.random() < 0.5 ? -1 : 1;
    const spawn = new THREE.Vector3(side * OUTSIDE.spawnX, 0.12, OUTSIDE.laneZ + rand(-0.4, 0.4));
    const customer = new Customer({ id: `c${this._nextId++}`, manager: this, wants, spawn, typeId, orders: [] });
    customer.special = special;
    this.customers.push(customer);
    this.group.add(customer.model);
    this._emitCount();
    this.events.emit('customer:arrived', { customer });
    return customer;
  }

  _spawn() {
    const typeId = pickCustomerType();
    const wants = this._pickWants(CUSTOMER_TYPES[typeId].extraItems);
    const orders = this._pickOrders();
    if (!wants.length && !orders.length) return;
    const mystery = !this.mysteryToday && Math.random() < MYSTERY_CONFIG.chance;
    if (mystery) this.mysteryToday = true;
    const side = Math.random() < 0.5 ? -1 : 1;
    const spawn = new THREE.Vector3(side * OUTSIDE.spawnX, 0.12, OUTSIDE.laneZ + rand(-0.4, 0.4));
    const customer = new Customer({ id: `c${this._nextId++}`, manager: this, wants, spawn, typeId, orders, mystery });
    this.customers.push(customer);
    this.group.add(customer.model);
    this._emitCount();
    this.events.emit('customer:arrived', { customer }); // Etapa 20.2: aviso del primer cliente (FirstTips)
  }

  /**
   * Feedback 2026-12-16: dos clientes se paraban en el mismo lugar frente a una repisa (uno encima del otro).
   * Cada cliente aparta el lugar donde se va a parar; si el que le tocaba ya está apartado, toma el libre más
   * cercano del mismo mueble. Si todos están ocupados, se queda con el suyo (raro: muebles chicos y mucha gente).
   */
  claimSpot(want, customer) {
    this._spots ??= new Map(); // "col,row" → cliente
    const points = this.accessPoints.get(this.inventory.sections.get(want.sectionKey)?.furnitureId) ?? [];
    const key = (p) => p.cell.join(',');
    const free = (p) => !this._spots.has(key(p)) || this._spots.get(key(p)) === customer;
    let spot = want.target;
    if (!free(spot)) {
      const [c0, r0] = spot.cell;
      const options = points.filter(free).sort((a, b) => Math.hypot(a.cell[0] - c0, a.cell[1] - r0) - Math.hypot(b.cell[0] - c0, b.cell[1] - r0));
      if (options.length) spot = options[0];
    }
    this._spots.set(key(spot), customer);
    customer._spot = key(spot);
    return spot;
  }

  releaseSpot(customer) {
    if (customer._spot && this._spots?.get(customer._spot) === customer) this._spots.delete(customer._spot);
    customer._spot = null;
  }

  /** Lista de compras: productos al azar y el lugar donde buscarlos. */
  _pickWants(extra = 0) {
    const wants = [];
    const n = randInt(...CUSTOMER_CONFIG.itemsPerVisit) + extra;
    // El cliente quiere productos que la tienda maneja (aunque se hayan agotado).
    const reachable = (s) => this.accessPoints.has(s.furnitureId);
    const carried = this.inventory.carriedProducts().filter((pid) => this.inventory.sectionsFor(pid).some(reachable));
    if (!carried.length) return wants;
    for (let i = 0; i < n; i++) {
      const product = PRODUCTS_BY_ID[pick(carried)];
      const sections = this.inventory.sectionsFor(product.id).filter(reachable);
      const stocked = sections.filter((s) => s.qty > 0);
      // Va a donde hay; si está agotado en toda la tienda, va a su lugar y no lo encuentra.
      const section = pick(stocked.length ? stocked : sections);
      wants.push({ product, sectionKey: section.key, target: pick(this.accessPoints.get(section.furnitureId)) });
    }
    return wants;
  }

  /**
   * Calentable que pedirá en la caja. Lo pide aunque no haya en la bodega (pedido del equipo):
   * si falta, se pierde esa venta y cuenta como producto que faltó (Checkout._begin).
   */
  _pickOrders() {
    if (Math.random() >= Math.min(0.9, PREP_CONFIG.orderChance * (this.weather?.prepFactor ?? 1))) return []; // con lluvia piden más café y sopas
    // Etapa 20: solo piden lo que se puede preparar con los aparatos que ya compraste.
    const options = PRODUCTS.filter((p) => p.prep && (this.progress?.canPrepare(p) ?? true));
    return options.length ? [pick(options)] : [];
  }

  _removeGone() {
    const before = this.customers.length;
    this.customers = this.customers.filter((c) => {
      if (c.state !== 'gone') return true;
      c.dispose();
      return false;
    });
    if (this.customers.length !== before) this._emitCount();
  }

  /** La puerta se abre si algún cliente está cerca. */
  _updateDoor() {
    let near = false;
    for (const c of this.customers) {
      const dx = c.position.x - this._doorPoint.x;
      const dz = c.position.z - this._doorPoint.z;
      if (dx * dx + dz * dz < 2.2 * 2.2) {
        near = true;
        break;
      }
    }
    this.store.setDoorOpen(near);
  }

  _nearestWalkable({ col, row }) {
    if (this.nav.isWalkable(col, row)) return [col, row];
    for (let r = 1; r <= 3; r++) {
      for (let dc = -r; dc <= r; dc++) {
        for (let dr = -r; dr <= r; dr++) {
          if (this.nav.isWalkable(col + dc, row + dr)) return [col + dc, row + dr];
        }
      }
    }
    return null;
  }

  _emitCount() {
    this.events.emit('customers:count', { inStore: this.customers.length, queue: this.queue.length });
  }
}
