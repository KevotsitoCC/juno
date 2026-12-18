import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { PRODUCTS, PRODUCTS_BY_ID } from '../data/products.js';
import { CATALOG, CATALOG_BY_ID, MOUNT_LABEL } from '../data/catalog.js';
import { SUPPLIERS, supplierUnitCost } from '../data/suppliers.js';
import { VENDOR_CONFIG } from '../data/gameConfig.js';
import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';
import { crisp } from '../core/crisp.js';
import { createVendorModel } from './vendorModel.js';

/**
 * Vendedor ambulante (Etapa 20): algunos días Don Chuy se para con su carrito en la banqueta
 * y te ofrece cosas baratas SOLO ese día (mercancía que va directo a tu bodega o una decoración).
 * Clic en el carrito (vista Mercado) → tarjeta con sus 3 ofertas. Se va a las VENDOR_CONFIG.leaveHour.
 *
 * Las ofertas salen de una semilla del día: si recargas la página son las mismas.
 * Lo que ya le compraste ese día se guarda en la partida (serialize / load).
 */
/** Textos de Don Chuy (ProductRep usa los suyos). */
const DON_CHUY = {
  name: 'Don Chuy',
  sign: ['¡OFERTAS!', 'Don Chuy · solo hoy'],
  say: '“¡Pásele, pásele! Hoy se lo dejo baratito.”',
  arrive: 'Llegó Don Chuy con su carrito: tiene ofertas hasta las 3 pm. Haz clic en él.',
  leave: 'Don Chuy ya se fue. Vuelve en unos días.',
  productWhere: 'Va directo a tu bodega',
  thanks: '“¡Ahí se lo dejo en su bodega!”',
};

export class StreetVendor {
  /**
   * @param {object} cfg    firstDay, everyDays, leaveHour, position… (VENDOR_CONFIG por defecto)
   * @param {object} texts  nombre y frases (Etapa 20.2: el agente de productos reutiliza esta clase)
   */
  constructor(game, canvas, cfg = VENDOR_CONFIG, texts = DON_CHUY) {
    this.game = game;
    this.canvas = canvas;
    this.cfg = cfg;
    this.texts = texts;
    this.offers = [];
    this.bought = new Set(); // índices comprados hoy
    this.boughtDay = 0;
    this.here = false;
    this.group = new THREE.Group();
    this.group.name = this.constructor.name;
    this.group.position.set(...cfg.position);
    this.group.visible = false;
    game.world.add(this.group);
    this._buildModel();
    this._buildPanel();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    const ev = game.events;
    ev.on('day:start', () => this._newDay());
    ev.on('view:changed', () => this.close());
    canvas.addEventListener('pointermove', (e) => this._hover(e));
    canvas.addEventListener('click', (e) => this._click(e));
  }

  /** ¿Viene hoy? A partir del día 2, cada VENDOR_CONFIG.everyDays días. */
  visitsOn(day) {
    return day >= this.cfg.firstDay && (day - this.cfg.firstDay) % this.cfg.everyDays === 0;
  }

  // ------------------------------------------------------------------ Modelo

  _buildModel() {
    const cart = Assets.kitPiece?.('vendor_cart') ?? fallbackCart();
    this.group.add(cart);
    this.cart = cart;
    // Letrero de ofertas (canvas) al frente de la hielera.
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff7e2';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 90);
    ctx.fillStyle = '#c0392b';
    ctx.font = '900 40px "Gochi Hand", cursive';
    ctx.textAlign = 'center';
    ctx.fillText(this.texts.sign[0], 128, 46);
    ctx.fillStyle = '#3a2a1a';
    ctx.font = '700 24px "Gochi Hand", cursive';
    ctx.fillText(this.texts.sign[1], 128, 80);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.29), crisp(new THREE.MeshBasicMaterial({ map: tex })));
    sign.position.set(-0.1, 0.62, 0.32);
    this.group.add(sign);
    // El vendedor, atrás del carrito, mirando a la calle: el frijolito de los clientes, color canela,
    // con sombrero de palma, bigote, mandil de cuadritos y paliacate (Etapa 20.2).
    const { group: man, mixer } = createVendorModel({ color: 0xc98a52, wear: [['chuy_head', 'Head'], ['chuy_body', 'Espalda']] });
    man.position.set(-0.25, 0, -0.95);
    this.group.add(man);
    this.man = man;
    this.mixer = mixer;
    // Zona de clic (invisible) un poco más grande que el carrito.
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.3, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.position.set(0, 1.1, -0.3);
    this.group.add(this.hit);
  }

  // ------------------------------------------------------------------ Día

  _newDay() {
    const day = this.game.dayCycle.day;
    if (this.boughtDay !== day) {
      this.bought = new Set();
      this.boughtDay = day;
    }
    this.offers = this.visitsOn(day) ? this._makeOffers(day) : [];
    this._setHere(this.offers.length > 0 && this.game.dayCycle.hour < this.cfg.leaveHour);
    if (this.here) this.game.hud?.notices?.toast(this.texts.arrive);
    if (this.here && this.cfg.arriveSound) setTimeout(() => this.game.music?.play(this.cfg.arriveSound, { gain: this.game.views?.current?.id === 'market' ? 0.4 : 0.16, muffle: this.game.views?.current?.id !== 'market' }), 2500);
  }

  _setHere(here) {
    this.here = here;
    this.group.visible = here;
    if (!here) this.close();
  }

  /** 2 de mercancía (de lo que vendes, si ya vendes algo) + 1 de decoración si hay lugar. */
  _makeOffers(day) {
    const rand = seeded(day * 9301 + 49297);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const carried = this.game.inventory.carriedProducts();
    const pool = (carried.length ? carried.map((id) => PRODUCTS_BY_ID[id]) : PRODUCTS).filter((p) => !p.noStock && p.storage !== 'prep');
    const rapido = SUPPLIERS.find((s) => s.delivery === 'now') ?? SUPPLIERS[0];
    const offers = [];
    const used = new Set();
    for (let i = 0; i < 2 && pool.length; i++) {
      let p = pick(pool);
      for (let k = 0; k < 6 && used.has(p.id); k++) p = pick(pool);
      used.add(p.id);
      const units = VENDOR_CONFIG.units;
      const normal = units * supplierUnitCost(p, rapido);
      offers.push({ kind: 'product', productId: p.id, units, normal, price: Math.round(normal * (1 - VENDOR_CONFIG.productDiscount)) });
    }
    // Etapa 21.2: decoración que SOLO vende Don Chuy (precio normal: no la hay en otro lado).
    const decor = CATALOG.filter((c) => c.kind === 'decor' && c.seller === 'chuy');
    if (decor.length) {
      const d = pick(decor);
      offers.push({ kind: 'decor', itemId: d.id, normal: d.price, price: d.price });
    }
    return offers;
  }

  update(dt = 0) {
    if (this.here) this.mixer?.update(dt);
    if (this.here && this.game.dayCycle.hour >= this.cfg.leaveHour) {
      this._setHere(false);
      this.game.hud?.notices?.toast(this.texts.leave);
    }
    if (this.here && this.man) this.man.rotation.y = Math.sin(performance.now() * 0.0012) * 0.25; // voltea a ver a la gente
  }

  // ------------------------------------------------------------------ Mouse

  _ray(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
    return this.raycaster.intersectObject(this.hit, false).length > 0;
  }

  _usable() {
    const g = this.game;
    return this.here && g.views.current?.id === 'market' && !g.cameraRig.isMoving && !g.screenTransition.active;
  }

  _hover(e) {
    if (!this._usable()) return;
    const over = this._ray(e);
    if (over !== this._over) {
      this._over = over;
      this.canvas.style.cursor = over ? 'pointer' : '';
    }
  }

  _click(e) {
    if (!this._usable() || !this._ray(e)) return;
    this.open();
  }

  // ------------------------------------------------------------------ Tarjeta

  _buildPanel() {
    const el = document.createElement('section');
    el.className = 'vendor';
    el.hidden = true;
    el.innerHTML = `
      <div class="vendor-card">
        <button type="button" class="vendor-x" aria-label="Cerrar">×</button>
        <h3>${this.texts.name}</h3>
        <p class="vendor-say">${this.texts.say}</p>
        <ul class="vendor-list"></ul>
        <p class="vendor-msg" role="status"></p>
      </div>`;
    (this.game.hud?.root ?? document.body).appendChild(el);
    this.panel = el;
    el.querySelector('.vendor-x').addEventListener('click', () => this.close());
    el.querySelector('.vendor-list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-offer]');
      if (b) this._buy(Number(b.dataset.offer));
    });
    this.game.events.on('wallet:changed', () => !el.hidden && this._render());
  }

  open() {
    SFX.click();
    this.panel.hidden = false;
    this.panel.querySelector('.vendor-msg').textContent = '';
    this._render();
  }

  close() {
    if (this.panel) this.panel.hidden = true;
  }

  _render() {
    const { wallet } = this.game;
    this.panel.querySelector('.vendor-list').innerHTML = this.offers
      .map((o, i) => {
        const done = this.bought.has(i);
        const name = o.kind === 'product' ? `${o.units} × ${PRODUCTS_BY_ID[o.productId].name}` : CATALOG_BY_ID[o.itemId].name;
        const where = o.kind === 'product' ? this.texts.productWhere : `Solo con Don Chuy · ${MOUNT_LABEL[CATALOG_BY_ID[o.itemId].mount] ?? 'Decoración'}`;
        const afford = wallet.canAfford(o.price);
        return `<li class="${done ? 'is-done' : ''}">
          <div><b>${name}</b><small>${where}</small></div>
          <div class="vendor-price">${o.normal > o.price ? `<s>$${formatMoney(o.normal)}</s>` : ''}<strong>$${formatMoney(o.price)}</strong></div>
          <button type="button" data-offer="${i}" ${done || !afford ? 'disabled' : ''}>${done ? 'Comprado' : afford ? 'Lo quiero' : 'No alcanza'}</button>
        </li>`;
      })
      .join('');
  }

  _buy(i) {
    const o = this.offers[i];
    const { wallet, inventory, progress } = this.game;
    if (!o || this.bought.has(i) || !wallet.canAfford(o.price)) return;
    if (o.kind === 'decor' && !progress.canAddDecor()) {
      this.panel.querySelector('.vendor-msg').textContent = '“Uy, ya tiene muchos adornos (5 es el máximo). Otro día, marchante.”';
      return;
    }
    wallet.spend(o.price);
    if (o.kind === 'product') inventory.addBackstock(o.productId, o.units);
    else progress.giveDecor(o.itemId); // Etapa 21.2: te la da en mano → inventario (barra del Plano)
    this.bought.add(i);
    SFX.sparkle();
    this.panel.querySelector('.vendor-msg').textContent = o.kind === 'product' ? this.texts.thanks : '“¡Se le va a ver bien bonito! Ya está en su inventario, acomódela en el Plano.”';
    this.game.events.emit('vendor:bought', { offer: o, who: this.texts.name });
    this._render();
  }

  // ------------------------------------------------------------------ Partida

  serialize() {
    return { day: this.boughtDay, bought: [...this.bought] };
  }

  /** Al cargar: mismas ofertas del día (semilla) y lo que ya compraste. */
  load(data) {
    const day = this.game.dayCycle.day;
    this.boughtDay = day;
    this.bought = new Set(data?.day === day ? data.bought : []);
    const dc = this.game.dayCycle;
    this.offers = this.visitsOn(day) ? this._makeOffers(day) : [];
    this._setHere(this.offers.length > 0 && !dc.dayOver && dc.hour < this.cfg.leaveHour);
  }
}

/** Número al azar con semilla (mulberry32): mismas ofertas el mismo día. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Carrito de cajas simples si no cargó el kit de Blender. */
export function fallbackCart() {
  const g = new THREE.Group();
  const m = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.62, 0.62), m(0xf4f2ec));
  body.position.y = 0.67;
  g.add(body);
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.32, 8), m(0xd8432f));
  top.position.set(0.48, 2.26, -0.22);
  g.add(top);
  return g;
}
