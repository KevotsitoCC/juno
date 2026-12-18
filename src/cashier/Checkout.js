import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { createPaperBag, createTray, createCashDrawer, layoutMoney, createCoffeeCup, createMoneyPiece } from './cashierProps.js';
import { paymentFor, breakDown, CHANGE_RULES, DENOMINATION_BY_VALUE } from '../data/money.js';
import { QUESTIONS, QUESTION_CHANCE } from '../data/questions.js';
import { gradeSoup, gradeCooked } from './ServiceStation.js';
import { MYSTERY_CONFIG, COFFEE_CONFIG } from '../data/gameConfig.js';
import { gradeCoffee, describeCoffee } from './CoffeeStation.js';
import { PrepStation } from './PrepStation.js';
import { createScanner } from './counterProps.js';
import { SFX } from '../audio/sfx.js';

/**
 * Cobro en la caja (documento: vistas "Atender" y "Cambio").
 *
 * Fases de una venta:
 *   idle     → nadie en la caja
 *   bagging  → el cliente dejó sus productos; el jugador los arrastra a la bolsa
 *   paying   → el cliente pagó con un billete "redondo" (queda en la charola);
 *              el jugador abre el cajón (mirar abajo), arma el cambio y lo deja en la charola
 *   settling → el cliente toma el cambio y reacciona
 *
 * La caja del cambio nunca se acaba y no cuenta al final del día.
 * Lo que sí cuenta: lo cobrado menos el cambio entregado (stats.cash).
 *
 * Calentables (Etapa 5): si el cliente pide pizza, hot dog, maruchan o café, el cajero voltea
 * al mueble de atrás y hace clic en el aparato (microondas, garrafón, cafetera). Se ve la preparación
 * (PrepStation.js); al estar listo, otro clic lo saca y vuela al mostrador, donde se embolsa como lo demás. No se cobra hasta que todo esté en la bolsa.
 *
 * Café (Etapa 12, documento JUNO 2D): no se prepara con un clic. Se sirve a mano en la cafetera
 * (CoffeeStation.js) y se lleva al mostrador; serveCoffee() revisa el llenado, el tipo y los accesorios.
 * Si casi no tiene café, el cliente no lo paga y se tira: su costo va a "café tirado" (stats.waste).
 *
 * Preguntas: algunos clientes preguntan algo al llegar; la respuesta sube o baja la reputación.
 * Mystery Shopper: al pagar califica la tienda (limpieza, surtido, cambio, espera).
 *
 * Eventos: 'checkout:changed' (estado para la interfaz) · 'checkout:stats' (resumen del día)
 *          'checkout:drawer' { open } · 'checkout:answer' { good } · 'mystery:report' { score, notes, delta }
 */

/** Aparatos del mueble de atrás, en coordenadas LOCALES de ese mueble: [x, y, z, ancho, alto, fondo]. */
const PREP_DEVICES = {
  microwave: { label: 'Microondas', box: [-0.6, 1.16, -0.05, 0.7, 0.45, 0.5] },
  coffee: { label: 'Cafetera', box: [0.55, 1.21, -0.05, 0.4, 0.55, 0.4] },
  water: { label: 'Garrafón', box: [1.18, 1.39, -0.02, 0.36, 0.9, 0.4] },
};

/** Distribución sobre el mostrador, en coordenadas LOCALES del mostrador (+Z = cliente). */
const COUNTER = {
  top: 1.01,
  bag: [-0.55, -0.12], // a la derecha del cajero
  scanner: [-0.12, -0.1], // entre los productos y la bolsa: cada producto se pasa por aquí antes de embolsarlo
  tray: [0.5, 0.25], // charola del lado del cliente
  itemsFrom: [-0.2, 0.26], // donde el cliente deja sus cosas
  itemsStep: 0.17,
  area: { x0: -1.3, x1: 0.85, z0: -0.38, z1: 0.42 }, // límites para soltar productos
  drawer: [0, 0.8, -0.18], // bajo la cubierta, del lado del cajero
  drawerTravel: 0.38,
};

const BAG_HIT = { w: 0.2, d: 0.15 };
const SCAN_HIT = { w: 0.15, d: 0.12 };
/** Los productos en el mostrador se muestran algo más grandes para que se lean bien. */
const COUNTER_ITEM_SCALE = 1.5;
const SETTLE_SECONDS = 0.6; // lo que tarda en contar su cambio (feedback 2026-12-17: "se la piensan"; antes 1.4)

/** Accesorios que pide un cliente para su café (la tapa casi siempre). */
function coffeeWants() {
  const w = COFFEE_CONFIG.wants;
  return { lid: Math.random() < w.lid, stirrer: Math.random() < w.stirrer, sleeve: Math.random() < w.sleeve };
}

export class Checkout {
  constructor({ events, furniture, customers, inventory, trash }) {
    this.events = events;
    this.customers = customers;
    this.inventory = inventory;
    this.trash = trash;
    this.counter = furniture.items.get('counter')?.object ?? null;
    this.backCounter = furniture.items.get('back-counter')?.object ?? null;
    this.orders = []; // calentables: { product, state: 'waiting'|'cooking'|'ready'|'done', t }
    this.prep = this.backCounter ? new PrepStation(this.backCounter) : null;
    this.question = null; // { q, answered }
    this.coffee = null; // CoffeeStation (la asigna Game)
    this.service = null; // ServiceStation: sopas y microondas a mano (la asigna Game, Etapa 19)
    this._look = 'counter';

    this.phase = 'idle';
    this.customer = null;
    this.items = []; // { object, product, bagged }
    this.total = 0;
    this.paid = 0;
    this.hand = []; // valores tomados del cajón
    this.paymentOnTray = false;
    this.drawerOpen = false;
    this._drawerT = 0;
    this._timer = 0;
    this._tweens = [];

    this.stats = this._emptyStats();
    this._buildProps();

    events.on('customers:waiting', ({ customer }) => customer && this._begin(customer));
    events.on('customers:left', ({ customer }) => customer === this.customer && this.phase !== 'settling' && this._abort());
    events.on('day:start', () => {
      this._abort();
      this.stats = this._emptyStats();
      this._emitStats();
    });
    events.on('cashier:look', (look) => {
      this._look = look.id;
      this.setDrawerOpen(look.id === 'drawer');
    });
    events.on('view:changed', ({ view }) => view.id !== 'cashier' && this.setDrawerOpen(false));
  }

  // ------------------------------------------------------------------ Props

  _buildProps() {
    if (!this.counter) return;
    const root = new THREE.Group();
    root.name = 'Checkout';
    this.counter.add(root);
    this.root = root;

    this.bag = createPaperBag();
    this.bag.position.set(COUNTER.bag[0], COUNTER.top, COUNTER.bag[1]);
    root.add(this.bag);
    this.bagContents = new THREE.Group();
    this.bag.add(this.bagContents);

    this.scanner = createScanner();
    this.scanner.position.set(COUNTER.scanner[0], COUNTER.top, COUNTER.scanner[1]);
    root.add(this.scanner);

    this.tray = createTray();
    this.tray.position.set(COUNTER.tray[0], COUNTER.top, COUNTER.tray[1]);
    this.tray.userData.isTray = true;
    root.add(this.tray);
    this.trayMoney = new THREE.Group();
    this.trayMoney.position.y = 0.016;
    this.trayMoney.rotation.y = Math.PI; // el dinero se lee desde el lado del cajero
    this.tray.add(this.trayMoney);
    // Zona de clic algo más grande que la charola.
    this.trayHit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.24), new THREE.MeshBasicMaterial({ visible: false }));
    this.trayHit.position.y = 0.03;
    this.trayHit.userData.isTray = true;
    this.tray.add(this.trayHit);

    this.itemsGroup = new THREE.Group();
    root.add(this.itemsGroup);

    this.drawer = createCashDrawer();
    this.drawer.position.set(...COUNTER.drawer);
    this.drawer.rotation.y = Math.PI; // el frente del cajón mira al cajero
    root.add(this.drawer);
    this.drawerTray = this.drawer.userData.tray;
    this.drawerHits = this.drawer.userData.hits;
    this.drawerFront = this.drawer.userData.front;
    this.drawerPieces = this.drawer.userData.pieces;
    this._money = { hover: null, state: {}, flyers: [], lastSound: 0, time: 0 };

    // Zonas de clic de los aparatos del mueble de atrás.
    this.prepHits = [];
    if (this.backCounter) {
      for (const [device, { box }] of Object.entries(PREP_DEVICES)) {
        const hit = new THREE.Mesh(new THREE.BoxGeometry(box[3], box[4], box[5]), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.set(box[0], box[1], box[2]);
        hit.userData.prepDevice = device;
        this.backCounter.add(hit);
        this.prepHits.push(hit);
      }
    }
  }

  /** Plano de arrastre (altura de la cubierta, en mundo). */
  dragPlane() {
    const p = this.counter.localToWorld(new THREE.Vector3(0, COUNTER.top + 0.04, 0));
    return new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.y);
  }

  // ------------------------------------------------------------------ Venta

  _begin(customer) {
    if (!this.counter || this.phase !== 'idle' || customer.state !== 'atCounter') return;
    this.customer = customer;
    customer.beingServed = true;
    // Calentables que no hay en la bodega: el cliente se queda sin él (venta perdida).
    const missing = customer.orders.filter((p) => !p.noStock && this.inventory.inBackstock(p.id) <= 0);
    const orders = customer.orders.filter((p) => !missing.includes(p));
    for (const p of missing) {
      this.inventory.missed(p);
      this.events.emit('checkout:prepMissing', { product: p });
    }
    this.orders = orders.map((product) => ({ product, state: 'waiting', t: 0, wants: product.prep?.device === 'coffee' ? coffeeWants() : null }));
    this.total = customer.basket.reduce((s, p) => s + p.price, 0) + orders.reduce((s, p) => s + p.price, 0);
    this._startedAt = customer.patience;
    this.paid = 0;
    this.hand = [];
    this.phase = 'bagging';
    this.items = customer.basket.map((product, i) => {
      const object = Assets.createProduct(product.model);
      const n = customer.basket.length;
      const x = COUNTER.itemsFrom[0] + (i - (n - 1) / 2) * COUNTER.itemsStep + 0.05;
      object.position.set(x, COUNTER.top, COUNTER.itemsFrom[1] - (i % 2) * 0.06);
      object.rotation.y = Math.PI + (Math.random() - 0.5) * 0.5; // etiqueta hacia el cajero
      object.scale.setScalar(COUNTER_ITEM_SCALE);
      object.userData.checkoutItem = true;
      this.itemsGroup.add(object);
      return { object, product, bagged: false, scanned: false };
    });
    this.question = null;
    const chance = QUESTION_CHANCE[customer.typeId] ?? QUESTION_CHANCE.default;
    if (Math.random() < chance) {
      const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
      this.question = { q, answered: false };
      customer.say(q.text, 'neutral');
    } else if (missing.length) {
      const name = missing[0].name.toLowerCase();
      customer.say(`¿No tienes ${name}? Venía por eso… Bueno, nada más esto.`, 'sad');
    } else if (this.orders.length) {
      customer.say(`Y también ${this.orders.map((o) => (o.wants ? describeCoffee(o) : o.product.name.toLowerCase())).join(' y ')}, por favor.`, 'neutral');
    }
    // Solo venía por el calentable que no hay: se va sin comprar.
    if (!this.items.length && !this.orders.length) {
      customer.say(`¿No tienes ${missing[0].name.toLowerCase()}? Entonces nada, gracias.`, 'sad');
      customer.leave('nothing');
      return;
    }
    // Etapa 24: los clientes especiales (Don Beto, mañosos) cambian la pregunta aquí (story/Specials.js).
    this.events.emit('checkout:begin', { customer, checkout: this });
    this._emit();
  }

  /** ¿El cliente hizo una pregunta que todavía no contestas? (Etapa 18: primero se contesta, luego se cobra) */
  get awaitingAnswer() {
    return !!(this.customer && this.question && !this.question.answered);
  }

  /**
   * Si falta contestar, avisa (sonido + el panel tiembla) y regresa true para que la acción no se haga.
   * Se usa antes de tomar dinero del cajón y entregar el cambio (Etapa 20.2: escanear y preparar ya no se bloquean).
   */
  needsAnswer() {
    if (!this.awaitingAnswer) return false;
    const now = performance.now();
    if (now - (this._nudgeAt ?? 0) > 700) {
      this._nudgeAt = now;
      SFX.error();
      this.events.emit('checkout:needAnswer', {});
    }
    return true;
  }

  /** Respuesta del cajero a la pregunta del cliente. */
  answer(index) {
    const qs = this.question;
    if (!qs || qs.answered || !this.customer) return;
    const a = qs.q.answers[index];
    if (!a) return;
    qs.answered = true;
    qs.good = a.good;
    const reply = a.reply ?? qs.q.reply?.[a.good ? 0 : 1];
    if (reply) this.customer.say(reply, a.mood ?? (a.good ? 'happy' : 'angry'));
    if (typeof a.good === 'boolean' && !qs.q.special) this.events.emit('checkout:answer', { good: a.good });
    this._emit();
    qs.q.onAnswer?.(index, a, this); // Etapa 24: preguntas especiales (fiado, mañosos)
  }

  /** Clic en un aparato: prepara el siguiente calentable que le toca. */
  prepare(device) {
    if (this.phase !== 'bagging') return false;
    if (device === 'coffee' && this.coffee) return false; // el café se sirve a mano (CoffeeStation)
    // Si ya está listo, el clic lo saca del aparato.
    const ready = this.orders.find((o) => o.state === 'ready' && o.product.prep.device === device);
    if (ready) return this._takeOrder(ready);
    if (this.service) return false; // Etapa 19: sopas y microondas se preparan a mano (ServiceStation)
    if (this.orders.some((o) => o.state === 'cooking' && o.product.prep.device === device)) return false; // ocupado
    if (this.prep?.busy(device)) return false; // la puerta todavía se está cerrando
    const order = this.orders.find((o) => o.state === 'waiting' && o.product.prep.device === device);
    if (!order) return false;
    const { product } = order;
    if (!product.noStock && !this.inventory.takeBackstock(product.id)) {
      // Se acabó en la bodega mientras esperaba.
      this.orders.splice(this.orders.indexOf(order), 1);
      this.total -= product.price;
      this.customer?.say(`¿Ya no hay ${product.name.toLowerCase()}? Bueno…`, 'sad');
      this._emit();
      this._checkReady();
      return false;
    }
    order.state = 'cooking';
    order.t = product.prep.seconds;
    this.prep?.start(device, product, product.prep.seconds);
    this.events.emit('prep:started', { device, seconds: product.prep.seconds });
    this._emit();
    return true;
  }

  /** Saca de la bodega lo que se va a preparar. Si ya no hay, el cliente se queda sin él. */
  takePrepStock(order) {
    const { product } = order;
    if (product.noStock || this.inventory.takeBackstock(product.id)) return true;
    this.orders.splice(this.orders.indexOf(order), 1);
    this.total -= product.price;
    this.customer?.say(`¿Ya no hay ${product.name.toLowerCase()}? Bueno…`, 'sad');
    this._emit();
    this._checkReady();
    return false;
  }

  /** Lo que se sacó y no se usó regresa a la bodega. */
  returnPrepStock(order) {
    if (!order.product.noStock) this.inventory.addBackstock?.(order.product.id, 1);
  }

  /**
   * Microondas a mano (Etapa 19): empieza a calentar con el tiempo que tecleó el jugador.
   * @param {number} realSeconds  lo que tarda de verdad · @param {number} shown  lo que dice la pantalla
   * @param {'raw'|'good'|'burned'|'charred'} quality
   */
  startCooking(order, realSeconds, shown, quality) {
    order.state = 'cooking';
    order.t = realSeconds;
    order.quality = quality;
    this.prep?.start('microwave', order.product, realSeconds, { shown, quality });
    this.events.emit('prep:started', { device: 'microwave', seconds: realSeconds });
    this._emit();
  }

  /** El cajero deja la sopa en el mostrador: el cliente la revisa (como el café). */
  serveSoup(soup, local) {
    const order = soup?.order;
    if (!order || !this.orders.includes(order)) {
      soup?.group.removeFromParent();
      return false;
    }
    order.state = 'done';
    const result = gradeSoup(soup);
    const object = soup.group;
    this.itemsGroup.attach(object);
    object.position.copy(local ?? this.counterPoint(null));
    object.quaternion.identity();
    object.scale.setScalar(COUNTER_ITEM_SCALE);
    this.customer?.say(result.text, result.mood);
    this._prepResult(order, result, object);
    if (!result.refused) this.items.push({ object, product: order.product, bagged: true, inHand: true, scanned: true });
    this._emit();
    this._checkReady();
    return true;
  }

  /** Lo que pasa con el dinero y la reputación según cómo quedó lo preparado. */
  _prepResult(order, result, object) {
    if (result.refused) {
      this.total -= order.product.price;
      this.stats.waste = (this.stats.waste ?? 0) + order.product.cost;
      this._tween(object, object.position.clone().add(new THREE.Vector3(0, -0.4, -0.5)), 0.6, 0.15);
      setTimeout(() => object.removeFromParent(), 650);
      this._emitStats();
    }
    this.events.emit('prep:served', { issues: result.issues, refused: result.refused, product: order.product });
  }

  /** Saca del aparato un calentable listo: vuela al mostrador. */
  _takeOrder(order) {
    const device = order.product.prep.device;
    if (order.capping) return false;
    // El café primero lleva tapa (animación corta) y luego sale al mostrador.
    if (this.prep && device === 'coffee') {
      order.capping = true;
      const ok = this.prep.cap(device, () => {
        order.capping = false;
        if (!this.orders.includes(order)) return; // el cliente se fue mientras
        this._serveOrder(order, this.prep.take(device));
        this._checkReady();
      });
      if (ok) {
        this.events.emit('prep:capping', { device });
        return true;
      }
      order.capping = false;
    }
    const from = this.prep?.take(device) ?? null;
    this._serveOrder(order, from);
    this._checkReady();
    return true;
  }

  /**
   * Calentable listo: aparece en el mostrador para embolsarlo.
   * El café no va en la bolsa: se queda del lado del cliente y se lo lleva en la mano.
   */
  _serveOrder(order, fromWorld = null) {
    order.state = 'done';
    const object = order.product.model ? Assets.createProduct(order.product.model) : createCoffeeCup();
    const inHand = order.product.prep?.device === 'coffee';
    const k = this.items.length;
    if (inHand) object.position.set(0.3 - this.items.filter((it) => it.inHand).length * 0.12, COUNTER.top, 0.3);
    else object.position.set(0.55 - (k % 3) * 0.16, COUNTER.top, -0.05 + Math.floor(k / 3) * 0.1);
    object.rotation.y = Math.PI;
    object.scale.setScalar(order.product.model ? 0.8 : COUNTER_ITEM_SCALE); // la pizza del equipo es grande
    object.userData.checkoutItem = !inHand; // el café no se arrastra a la bolsa
    this.itemsGroup.add(object);
    if (fromWorld) {
      // Sale del aparato y cae en el mostrador con un pequeño arco.
      const to = object.position.clone();
      object.position.copy(this.itemsGroup.worldToLocal(fromWorld.clone()));
      this._tween(object, to, 0.5, 0.35);
    }
    this.items.push({ object, product: order.product, bagged: inHand, inHand, scanned: true });
    // Etapa 19: lo del microondas se revisa según el tiempo que le pusiste.
    if (order.quality) {
      const result = gradeCooked(order.quality, order.product);
      this.customer?.say(result.text, result.mood);
      if (order.quality === 'burned' || order.quality === 'charred') tintBurned(object);
      if (result.refused) this.items.pop();
      this._prepResult(order, result, object);
    }
    this._emit();
  }

  /** Punto del mostrador (local) del lado del cliente donde se deja el café. world = null: lugar por omisión. */
  counterPoint(world) {
    const p = world ? this.counter.worldToLocal(world.clone()) : new THREE.Vector3(0.3, 0, 0.3);
    p.x = THREE.MathUtils.clamp(p.x, -0.3, 0.8);
    p.z = THREE.MathUtils.clamp(p.z, 0.1, COUNTER.area.z1);
    p.y = COUNTER.top;
    return p;
  }

  /**
   * El cajero deja el café en el mostrador: el cliente lo revisa y reacciona.
   * @param {object} cup    estado del vaso (CoffeeStation): fill, negro, leche, lid, stirrer, sleeve, spilled, group
   * @param {THREE.Vector3|null} local  punto del mostrador (coordenadas locales)
   */
  serveCoffee(cup, local) {
    const order = this.orders.find((o) => o.state === 'waiting' && o.product.prep?.device === 'coffee');
    if (!order || !cup) {
      cup?.group.removeFromParent();
      return false;
    }
    order.state = 'done';
    const result = gradeCoffee(cup, order);
    order.coffee = result;
    const object = cup.group;
    this.itemsGroup.attach(object);
    object.position.copy(local ?? this.counterPoint(null));
    object.quaternion.identity();
    object.rotation.y = Math.PI;
    object.scale.setScalar(COUNTER_ITEM_SCALE);
    this.customer?.say(result.text, result.mood);
    if (result.refused) {
      // Casi vacío: no lo paga y se tira. Se pierde lo que costó prepararlo.
      this.total -= order.product.price;
      this.stats.waste = (this.stats.waste ?? 0) + order.product.cost;
      this._tween(object, object.position.clone().add(new THREE.Vector3(0, -0.4, -0.5)), 0.6, 0.15);
      setTimeout(() => object.removeFromParent(), 650);
      this._emitStats();
    } else {
      this.items.push({ object, product: order.product, bagged: true, inHand: true, scanned: true, cup: { lid: cup.lid, sleeve: cup.sleeve } });
    }
    this.events.emit('coffee:served', { issues: result.issues, refused: result.refused, product: order.product });
    this._emit();
    this._checkReady();
    return true;
  }

  /** Todo embolsado y nada por preparar: el cliente paga. */
  _checkReady() {
    if (this.phase === 'bagging' && !this.manualItem && this.items.every((it) => it.bagged) && this.orders.every((o) => o.state === 'done')) this._timer = 0.2; // saca su dinero casi luego (antes 0.45)
  }

  /** El producto (objeto 3D) de la venta al que pertenece una malla, si se puede arrastrar. */
  itemFromObject(obj) {
    if (this.phase !== 'bagging') return null;
    while (obj && !obj.userData.checkoutItem) obj = obj.parent;
    return this.items.find((it) => it.object === obj && !it.bagged) ?? null;
  }

  /** Mueve un producto arrastrado a un punto del mundo (sobre el plano de arrastre). */
  moveItem(item, worldPoint) {
    const local = this.counter.worldToLocal(worldPoint.clone());
    const { x0, x1, z0, z1 } = COUNTER.area;
    item.object.position.set(THREE.MathUtils.clamp(local.x, x0, x1), COUNTER.top + 0.06, THREE.MathUtils.clamp(local.z, z0, z1));
    if (!item.scanned && this.isOverScanner(item)) this._scan(item);
  }

  isOverScanner(item) {
    const p = item.object.position;
    return Math.abs(p.x - COUNTER.scanner[0]) < SCAN_HIT.w && Math.abs(p.z - COUNTER.scanner[1]) < SCAN_HIT.d;
  }

  /** "¡Bip!": el producto pasó por el escáner y se suma a la cuenta. */
  _scan(item) {
    item.scanned = true;
    if (this.powerOff) {
      // Feedback 2026-12-18: en el apagón el escáner no prende. Tecleas el precio en la calculadora (ui/ManualPrice.js).
      item.typed = null;
      this.manualItem = item;
      SFX.click?.();
      this.events.emit('checkout:manualPrice', { item, product: item.product });
      this._emit();
      return;
    }
    this.scanner.userData.flash();
    SFX.scan();
    this.events.emit('checkout:scanned', { product: item.product });
    this._emit();
  }

  /** Lo escaneado hasta ahora (lo que marca la caja mientras se embolsa). En el apagón, lo que tú tecleaste. */
  get scannedTotal() {
    return this.items.reduce((s, it) => s + (it.scanned ? this.chargeOf(it) : 0), 0);
  }

  /** Lo que se le cobra por un producto: su precio, o lo que tecleaste en el apagón. */
  chargeOf(it) {
    return it.typed ?? it.product.price;
  }

  /**
   * Apagón: el precio que tecleaste para el producto pendiente.
   *  - Correcto: se cobra igual.
   *  - De menos: se cobra lo que pusiste (pierdes la diferencia).
   *  - De más: el cliente reclama, baja la reputación y se cobra el precio real.
   * @returns {'ok'|'low'|'high'}
   */
  typePrice(value) {
    const it = this.manualItem;
    if (!it) return null;
    const real = it.product.price;
    let result = 'ok';
    if (value < real) {
      result = 'low';
      this.stats.manualLoss = (this.stats.manualLoss ?? 0) + (real - value);
      it.typed = value;
    } else if (value > real) {
      result = 'high';
      it.typed = real;
      this.customer?.say(`¡Oiga! Eso cuesta $${real}, no $${value}.`, 'angry');
    } else it.typed = real;
    this.manualItem = this.items.find((x) => x.scanned && x.typed === null) ?? null;
    this.events.emit('checkout:typed', { item: it, value, result });
    this._emit();
    this._checkReady();
    return result;
  }

  /** Coloca el producto arrastrado justo encima de la bolsa. */
  hoverItemOverBag(item) {
    item.object.position.set(COUNTER.bag[0], COUNTER.top + this.bag.userData.size.h + 0.02, COUNTER.bag[1]);
  }

  isOverBag(item) {
    const p = item.object.position;
    return Math.abs(p.x - COUNTER.bag[0]) < BAG_HIT.w && Math.abs(p.z - COUNTER.bag[1]) < BAG_HIT.d;
  }

  /** Suelta el producto: a la bolsa si está encima, si no queda en el mostrador. */
  dropItem(item) {
    if (this.isOverBag(item) && item.scanned && item.typed === null) {
      // Apagón: primero teclea su precio.
      SFX.error();
      item.object.position.y = COUNTER.top;
      this.events.emit('checkout:manualPrice', { item, product: item.product });
      return;
    }
    if (this.isOverBag(item) && !item.scanned) {
      // Sin escanear no se embolsa: regresa al mostrador junto al escáner.
      SFX.error();
      item.object.position.set(COUNTER.scanner[0] + 0.2, COUNTER.top, COUNTER.scanner[1] + 0.22);
      this.events.emit('checkout:notScanned', { product: item.product });
      return;
    }
    if (this.isOverBag(item)) {
      item.bagged = true;
      const k = this.items.filter((it) => it.bagged).length - 1;
      this.bagContents.attach(item.object);
      const target = this._fitInBag(item.object, k);
      this._tween(item.object, target, 0.18);
      this._emit();
      this._checkReady(); // pequeña pausa antes de pagar
    } else {
      item.object.position.y = COUNTER.top;
    }
  }

  /**
   * Acomoda un producto DENTRO de la bolsa: lo gira para que el lado largo vaya a lo ancho y, si es muy grande
   * (garrafón, paquete de refrescos), lo encoge lo necesario para que no atraviese el papel.
   * Puede asomarse un poco por arriba, como en la vida real. Regresa la posición final (local de la bolsa).
   */
  _fitInBag(obj, k) {
    const { w, d, h } = this.bag.userData.size;
    const parent = obj.parent;
    parent.remove(obj);
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1);
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    let sx = size.x;
    let sz = size.z;
    const turn = sz > sx; // el lado largo a lo ancho de la bolsa
    if (turn) [sx, sz] = [sz, sx];
    const room = { w: w - 0.04, d: d - 0.04, h: h * 1.15 };
    const f = Math.min(1, room.w / Math.max(sx, 1e-3), room.d / Math.max(sz, 1e-3), room.h / Math.max(size.y, 1e-3));
    obj.scale.setScalar(f);
    obj.rotation.y = turn ? Math.PI / 2 : 0;
    parent.add(obj);
    // Lo que ya hay adentro levanta un poco al siguiente (sin pasar de media bolsa).
    this._bagFill = k === 0 ? 0 : this._bagFill ?? 0;
    const y = 0.01 + Math.min(this._bagFill, h * 0.5) - box.min.y * f;
    this._bagFill += size.y * f * 0.45;
    // Centro del producto dentro de la bolsa, con un poco de juego a los lados que le quede.
    const cx = turn ? center.z : center.x;
    const cz = turn ? -center.x : center.z;
    const spareX = Math.max(0, (room.w - sx * f) / 2);
    const spareZ = Math.max(0, (room.d - sz * f) / 2);
    return new THREE.Vector3((k % 2 ? 1 : -1) * spareX * 0.6 - cx * f, y, ((k % 3) - 1) * spareZ * 0.6 - cz * f);
  }

  _pay() {
    // Apagón: la cuenta es lo que tecleaste (más los calentables, que no se teclean).
    if (this.items.some((it) => it.typed != null)) this.total = this.items.reduce((s, it) => s + this.chargeOf(it), 0) + this.orders.reduce((s, o) => s + o.product.price, 0);
    this.paid = paymentFor(this.total);
    this.phase = 'paying';
    this.paymentOnTray = true;
    this.fakeBill = null; // Etapa 24: billete falso (lo decide story/Specials.js en 'checkout:pay')
    this.events.emit('checkout:pay', { customer: this.customer, checkout: this });
    layoutMoney(this.trayMoney, breakDown(this.paid));
    if (this.fakeBill) this._markFake(this.fakeBill);
    this.customer?.say(`Aquí tienes, $${this.paid}.`, 'neutral');
    this._emit();
    if (this.drawerOpen) this._collectPayment();
  }

  /** Etapa 24: el billete falso se ve un poquito más deslavado (sin detector, hay que tener buen ojo). */
  _markFake(value) {
    const piece = this.trayMoney.children.find((p) => p.userData.value === value || p.userData.denomination === value) ?? this.trayMoney.children[0];
    piece?.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const fade = (m) => {
        const c = m.clone();
        c.color?.offsetHSL(0.04, -0.35, 0.08);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(fade) : fade(o.material);
    });
  }

  /** Etapa 24: cambia el billete falso por uno bueno (el detector lo cachó). */
  swapFake() {
    if (!this.fakeBill) return;
    this.fakeBill = null;
    if (this.paymentOnTray) layoutMoney(this.trayMoney, breakDown(this.paid));
    this._emit();
  }

  /** Al abrir el cajón, el pago del cliente pasa de la charola a la caja. */
  _collectPayment() {
    if (!this.paymentOnTray) return;
    this.paymentOnTray = false;
    this.trayMoney.clear();
    this._emit();
  }

  get changeDue() {
    return this.paid - this.total;
  }

  get handTotal() {
    return this.hand.reduce((s, v) => s + v, 0);
  }

  takeFromDrawer(value) {
    if (this.phase !== 'paying' || !this.drawerOpen || this.needsAnswer()) return;
    this.hand.push(value);
    this._flyMoney(value);
    this._emit();
  }

  // ------------------------------------------------- Dinero con vida (hover, sonido y vuelo a la mano)

  _isCoin(value) {
    return DENOMINATION_BY_VALUE[value]?.kind === 'coin';
  }

  /** El mouse está sobre un compartimento del cajón (o null): las piezas se levantan apenas y suenan. */
  hoverDrawer(value) {
    const m = this._money;
    if (!m) return;
    if (!this.drawerOpen || this.phase !== 'paying') value = null;
    if (value === m.hover) return;
    m.hover = value;
    if (value == null) return;
    this._excite(value, 1);
    if (m.time - m.lastSound > 0.08) {
      m.lastSound = m.time;
      if (this._isCoin(value)) SFX.coinHover(value);
      else SFX.billHover();
    }
  }

  /** Sacude las piezas de un compartimento (amp 1 = hover, 2 = al tomar una). */
  _excite(value, amp) {
    const st = (this._money.state[value] ??= { lift: 0, t: 9, amp: 1 });
    st.t = 0;
    st.amp = amp;
  }

  /** Una pieza sale del compartimento hacia el cajero: anticipación, sube con rebote, gira y se encoge (ya está en tu mano). */
  _flyMoney(value) {
    const list = this.drawerPieces?.[value];
    if (!list?.length) return;
    const coin = this._isCoin(value);
    const top = list[list.length - 1];
    const obj = createMoneyPiece(value);
    obj.position.copy(top.userData.base);
    obj.position.y += 0.006;
    this.drawerTray.add(obj);
    this._money.flyers.push({ obj, from: obj.position.clone(), t: 0, coin, spin: Math.random() < 0.5 ? 1 : -1 });
    this._excite(value, 2);
    if (coin) SFX.coinTake(value);
    else SFX.billTake();
  }

  _updateMoney(dt) {
    const m = this._money;
    if (!m) return;
    m.time += dt;
    for (const [v, list] of Object.entries(this.drawerPieces ?? {})) {
      const st = m.state[v];
      if (!st) continue;
      const hovered = m.hover != null && String(m.hover) === v;
      st.lift += ((hovered ? 1 : 0) - st.lift) * Math.min(1, dt * 12);
      st.t += dt;
      if (st.lift < 0.001 && st.t > 1.2) continue;
      const coin = this._isCoin(Number(v));
      for (const p of list) {
        const { base, k } = p.userData;
        // Rebote amortiguado (cada pieza un poco desfasada: no se mueven como un bloque).
        const wob = Math.exp(-st.t * 7) * Math.sin(st.t * 24 - k * 0.8) * st.amp;
        const breathe = st.lift * Math.sin(m.time * 5 + k) * 0.5;
        p.position.y = base.y + st.lift * (0.003 + k * 0.0006) + wob * 0.003;
        if (coin) {
          p.rotation.z = wob * 0.1 + breathe * 0.06;
          p.rotation.x = wob * 0.06;
        } else {
          p.rotation.x = wob * 0.07 + breathe * 0.05; // el papel ondea
          p.rotation.z = wob * 0.03;
        }
      }
    }
    // Piezas que vuelan a la mano del cajero.
    for (const f of m.flyers) {
      f.t = Math.min(1, f.t + dt / 0.5);
      const t = f.t;
      const o = f.obj;
      if (t < 0.14) {
        // Anticipación: se hunde un poquito antes de salir.
        const a = t / 0.14;
        o.position.copy(f.from);
        o.position.y -= Math.sin(a * Math.PI) * 0.004;
        o.scale.setScalar(1 + Math.sin(a * Math.PI) * 0.08);
      } else {
        const a = (t - 0.14) / 0.86;
        const c1 = 1.7;
        const back = 1 + (c1 + 1) * Math.pow(a - 1, 3) + c1 * Math.pow(a - 1, 2); // easeOutBack: se pasa y regresa
        o.position.set(f.from.x, f.from.y + back * 0.17, f.from.z + back * 0.15);
        o.scale.setScalar(a < 0.6 ? 1 + a * 0.4 : 1.24 * (1 - (a - 0.6) / 0.4));
        if (f.coin) o.rotation.x = f.spin * a * Math.PI * 2; // la moneda da una vuelta en el aire
        else {
          o.rotation.x = -back * 0.9; // el billete se levanta hacia el cajero
          o.rotation.z = Math.sin(a * Math.PI * 3) * 0.08 * (1 - a);
        }
      }
    }
    m.flyers = m.flyers.filter((f) => {
      if (f.t < 1) return true;
      f.obj.removeFromParent();
      return false;
    });
  }

  removeFromHand(index) {
    if (this.phase !== 'paying') return;
    this.hand.splice(index, 1);
    this._emit();
  }

  /** Feedback 2026-12-17: regresa al cajón solo la última moneda o billete que agarraste. */
  undoHand() {
    if (this.phase !== 'paying' || !this.hand.length) return;
    this.hand.pop();
    this._emit();
  }

  clearHand() {
    this.hand = [];
    this._emit();
  }

  /** Deja el cambio en la charola. Si no hay cambio que dar, solo despide al cliente. */
  deliver() {
    if (this.phase !== 'paying' || this.needsAnswer()) return false;
    if (this.paymentOnTray && this.changeDue > 0) return false; // primero toma el pago (abre el cajón)
    this._collectPayment();
    this.phase = 'settling';
    this.given = this.handTotal;
    layoutMoney(this.trayMoney, [...this.hand].sort((a, b) => b - a));
    this.hand = [];
    this._timer = SETTLE_SECONDS;
    this._emit();
    this.events.emit('checkout:delivered', { given: this.given });
    return true;
  }

  /** Reacción del cliente al contar su cambio. */
  _settle() {
    const c = this.customer;
    const due = this.changeDue;
    const diff = this.given - due;
    const s = this.stats;
    let result = 'ok';
    let hurry = false;
    let cash = this.paid - this.given;

    if (diff < 0) {
      const missing = -diff;
      const small = missing <= Math.max(CHANGE_RULES.smallShortMax, Math.round(due * CHANGE_RULES.smallShortRatio));
      result = small ? 'shortSmall' : 'shortBig';
      c?.say(result, small ? 'sad' : 'angry');
      s.shortGain += missing;
      if (!small) s.angry += 1;
    } else if (diff > 0) {
      if (Math.random() < (c?.type.honesty ?? 0.5)) {
        result = 'overReturn';
        cash = this.total; // te regresa lo de más
        c?.say('overReturn', 'neutral');
      } else {
        result = 'overKept';
        hurry = true; // no dice nada y se va más rápido
        s.overLoss += diff;
      }
    } else {
      c?.say('ok', 'happy');
      s.exact = (s.exact ?? 0) + 1; // Etapa 20.2: cuenta para la meta "cambio exacto a N clientes"
    }

    if (c?.mystery) this._mysteryReport(c, result);
    s.served += 1;
    s.sales += this.total;
    s.cash += cash;
    s.items += this.items.length;
    s.cost = (s.cost ?? 0) + this.items.reduce((n, it) => n + it.product.cost, 0); // costo de lo vendido (capa educativa)
    this.events.emit('checkout:sale', { customer: c, total: this.total, paid: this.paid, given: this.given, result, fake: this.fakeBill });
    this.fakeBill = null;
    this._emitStats();

    if (c) {
      c.beingServed = false;
      // Lo que no va en la bolsa (el café) se lo lleva en la mano.
      const cup = this.items.find((it) => it.inHand);
      if (cup) c.holdItem(createCoffeeCup({ lid: cup.cup?.lid ?? true, sleeve: cup.cup?.sleeve ?? true }));
      c.served({ hurry });
    }
    // El cliente se lleva la bolsa y el cambio.
    this._clearCounter();
    this.customer = null;
    this.phase = 'idle';
    this._emit();
    // Si ya hay alguien esperando, empieza su venta.
    const next = this.customers.waitingCustomer;
    if (next) this._begin(next);
  }

  /** El Mystery Shopper califica la tienda (1–5) y se revela al irse. */
  _mysteryReport(c, result) {
    let score = 5;
    const notes = [];
    if (this.trash?.isDirty) { score -= 1; notes.push('la tienda estaba sucia'); }
    if (c.missing.length) { score -= 1; notes.push('faltaban productos'); }
    if (c.tooExpensive.length) { score -= 0.5; notes.push('precios altos'); }
    if (result === 'shortBig' || result === 'shortSmall') { score -= 1.5; notes.push('el cambio estaba mal'); }
    if (this._startedAt && c.patience < this._startedAt * 0.5) { score -= 1; notes.push('tardaron en atender'); }
    if (this.question && (!this.question.answered || !this.question.good)) { score -= 0.5; notes.push('no respondieron bien'); }
    score = Math.max(1, Math.round(score * 2) / 2);
    const delta = Math.round(((score - 3) / 2) * MYSTERY_CONFIG.maxDelta * 10) / 10;
    this.events.emit('mystery:report', { score, notes, delta });
  }

  /** El cliente se fue sin terminar (p. ej. se le acabó la paciencia). */
  _abort() {
    if (this.customer) this.customer.beingServed = false;
    this._clearCounter();
    this.customer = null;
    this.phase = 'idle';
    this.hand = [];
    this._emit();
    const next = this.customers.waitingCustomer;
    if (next) this._begin(next);
  }

  _clearCounter() {
    this.itemsGroup?.clear();
    this.bagContents?.clear();
    this.trayMoney?.clear();
    this.items = [];
    this.orders = [];
    this.prep?.reset();
    this.coffee?.reset();
    this.service?.reset();
    this.question = null;
    this.paymentOnTray = false;
    this._tweens = [];
  }

  // ------------------------------------------------------------------ Cajón

  setDrawerOpen(open) {
    this.drawerOpen = open;
    if (!open && this._money) this._money.hover = null;
    if (open && this.phase === 'paying') this._collectPayment();
    this.events.emit('checkout:drawer', { open });
    this._emit();
  }

  // ------------------------------------------------------------------ Bucle

  update(dt) {
    this.prep?.update(dt);
    this.scanner?.userData.update(dt);
    this.coffee?.update(dt);
    this.service?.update(dt);
    this._updateMoney(dt);
    // Cajón: se desliza hacia el cajero.
    if (this.drawerTray) {
      const target = this.drawerOpen ? 1 : 0;
      this._drawerT += (target - this._drawerT) * Math.min(1, dt * 10);
      this.drawerTray.position.z = this._drawerT * COUNTER.drawerTravel;
      this.drawerTray.visible = this._drawerT > 0.02;
      this.drawerFront.visible = !this.drawerTray.visible;
    }

    // Calentables en preparación.
    for (const o of this.orders) {
      if (o.state !== 'cooking') continue;
      o.t -= dt;
      if (o.t <= 0) {
        if (this.prep) {
          o.state = 'ready'; // espera el clic del cajero
          this.prep.ready(o.product.prep.device);
          this.events.emit('prep:ready', { device: o.product.prep.device });
          this._emit();
        } else this._serveOrder(o);
      }
      else this._prepEmitT = (this._prepEmitT ?? 0) + dt;
    }
    if (this._prepEmitT > 0.25) {
      this._prepEmitT = 0;
      this._emit();
    }

    for (const t of this._tweens) {
      t.t = Math.min(1, t.t + dt / t.duration);
      t.object.position.lerpVectors(t.from, t.to, t.t * (2 - t.t));
      if (t.arc) t.object.position.y += Math.sin(t.t * Math.PI) * t.arc;
    }
    this._tweens = this._tweens.filter((t) => t.t < 1);

    if (this._timer > 0) {
      this._timer -= dt;
      if (this._timer <= 0) {
        if (this.phase === 'bagging') this._pay();
        else if (this.phase === 'settling') this._settle();
      }
    }
  }

  _tween(object, to, duration, arc = 0) {
    this._tweens.push({ object, from: object.position.clone(), to, t: 0, duration, arc });
  }

  // --------------------------------------------------------------- Interfaz

  /** Estado resumido para la interfaz. */
  snapshot() {
    return {
      phase: this.phase,
      customer: this.customer,
      items: this.items.map((it) => ({ name: it.product.name, price: it.product.price, bagged: it.bagged, scanned: it.scanned })),
      scanned: this.items.filter((it) => it.scanned).length,
      scannedTotal: this.scannedTotal,
      powerOff: !!this.powerOff,
      bagged: this.items.filter((it) => it.bagged).length,
      orders: this.orders.map((o) => ({ id: o.product.id, wants: o.wants ? { ...o.wants } : null, cook: o.product.prep.cook ?? 0, dur: o.product.prep.seconds ?? 3, deviceId: o.product.prep.device, name: o.wants ? describeCoffee(o).replace(/^un /, '') : o.product.name, price: o.product.price, state: o.state, t: Math.max(0, o.t), device: PREP_DEVICES[o.product.prep.device].label, coffee: !!o.wants })),
      coffeeHint: (this.service ?? this.coffee)?.hint(this._look) ?? null,
      question: this.question && { text: this.question.q.text, answers: this.question.q.answers.map((a) => a.text), answered: this.question.answered },
      total: this.total,
      paid: this.paid,
      paymentOnTray: this.paymentOnTray,
      hand: [...this.hand],
      handTotal: this.handTotal,
      drawerOpen: this.drawerOpen,
    };
  }

  _emit() {
    this.events.emit('checkout:changed', this.snapshot());
  }

  _emptyStats() {
    return { served: 0, items: 0, sales: 0, cost: 0, cash: 0, overLoss: 0, shortGain: 0, angry: 0, waste: 0, exact: 0 };
  }

  _emitStats() {
    this.events.emit('checkout:stats', { ...this.stats });
  }
}

/** Lo quemado se ve oscuro (copia los materiales para no pintar los demás productos). */
function tintBurned(object) {
  object.traverse((m) => {
    if (!m.isMesh) return;
    m.material = m.material.clone();
    m.material.color?.multiplyScalar(0.35);
  });
}
