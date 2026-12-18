import * as THREE from 'three';
import { osIcon } from './computer/osIcons.js';
import { ICONS } from './illustrations.js';
import { SFX } from '../audio/sfx.js';

/**
 * Tutorial guiado de la primera partida (Etapa 20, rehecho a petición del equipo).
 *
 *  - Pasos cortos: un título grande, una frase y una cosa que hacer.
 *  - Lo que hay que tocar se RESALTA: el resto de la pantalla se oscurece, un aro late encima
 *    y una manita lo señala. El objetivo puede ser un botón (selector CSS) o algo del mundo 3D
 *    (se proyecta a la pantalla cada frame). La tarjeta se pone del lado contrario para no taparlo.
 *  - El reloj se detiene durante TODO el tutorial y se esconde.
 *  - Al terminar sale en grande "Día 1" con el botón para abrir la tienda.
 *  - La primera noche (al cerrar el ticket del día 1) sale una tarjeta de qué hacer antes del día 2.
 *
 * Pasos: { title, text, art?, away?(game) (esconde la tarjeta), target?(game) → Element | THREE.Vector3 | null, wait?, when?(payload, game),
 *          skip?(game) (ya está hecho: se salta), enter?(game), next? (botón en vez de esperar),
 *          free? (se puede tocar todo), allow?: [selectores CSS que también se pueden tocar] }
 * Feedback 2026-12-18: durante el tutorial SOLO se puede tocar lo que señala (más la tarjeta y "Saltar tutorial").
 * Lo demás no responde y el aro da un brinquito. Al acomodar muebles (Plano) se mueve libre hasta tocar Volver.
 * Se guarda en Settings: tutorialDone = TUTORIAL_VERSION, nightTipDone = true.
 */
const TUTORIAL_VERSION = 5; // 5: solo se toca lo que señala; Mayorista para mañana // 4: arreglado el salto del Mayorista y más explicaciones (feedback 2026-12-18)

const $ = (sel) => document.querySelector(sel);
const view = (g) => g.views.current?.id;
const look = (g) => g.views.current?.activeLook?.id;
const osOpen = (g, id) => !!g.computer?.os?.windows?.has(id);
/** Cajas de MERCANCÍA afuera (las azules de muebles no cuentan). */
const productCrates = (g) => g.supplier.crates.filter((c) => !c.itemId).length;
/**
 * Ya tiene mercancía (en cajas afuera, en la bodega o en los muebles).
 * Feedback 2026-12-18: antes contaba también las cajas AZULES de muebles, y al comprar la repisa se saltaba
 * todo el Mayorista: luego te mandaba a llenar estantes sin nada que poner.
 */
const hasStock = (g) => productCrates(g) > 0 || [...g.inventory.backstock.values()].some((n) => n > 0) || [...g.inventory.sections.values()].some((s) => s.qty > 0);

/** Un lugar libre de la parada de Reponer (su letrero), para señalarlo en 3D. */
const freeSpot = (g) => {
  for (const m of g.restockMode?.markers?.values() ?? []) if (m.section.free && m.label.visible) return m.label.position.clone();
  return null;
};
/** La etiqueta de precio de un lugar con producto en la parada actual. */
const priceSpot = (g) => {
  for (const m of g.restockMode?.markers?.values() ?? []) if (!m.section.free && m.section.qty > 0) return m.center.clone().add(new THREE.Vector3(0, -0.12, 0)).lerp(m.anchor, 0.35);
  return null;
};

const STEPS = [
  { art: 'market', title: '¡Bienvenido a JUNO!', text: 'Tu tiendita está <b>vacía</b>. Te guío paso a paso para abrir tu primer día.', next: '¡Vamos!' },
  {
    art: 'market',
    title: 'Así funciona tu tiendita',
    text: '<b>1.</b> Compras <b>muebles</b> (MueblesYa). <b>2.</b> Compras <b>mercancía</b> para venderla (Mayorista). <b>3.</b> La acomodas en los muebles y le pones <b>precio</b>. <b>4.</b> Abres y <b>cobras</b>. Lo que ganas es lo que vendes menos lo que te costó.',
    next: 'Entendido',
  },

  // 0. Tu tienda (Etapa 20.2: lo primero es hacerla tuya)
  {
    title: 'Ponle nombre a tu tienda',
    text: 'Toca <b>Letrero</b>: escribe el nombre, elige colores y dibuja. Luego <b>Aplicar al letrero</b>.',
    target: (g) => (g.hud.signEditor.el.hidden ? $('.hud-dock.is-market .is-soft') : null),
    away: (g) => !g.hud.signEditor.el.hidden, // con el taller abierto, la tarjeta se quita del camino
    wait: 'sign:changed',
  },

  // 1. Muebles
  { title: 'Entra a la tienda', text: 'Toca <b>Entrar a la tienda</b>.', target: () => $('.hud-dock.is-market .is-enter'), wait: 'view:changed', when: (_, g) => view(g) === 'cashier', skip: (g) => view(g) === 'cashier' },
  { title: 'Voltea a la derecha', text: 'Ahí está la <b>computadora</b> de la tienda.', target: () => $('.hud-turn-zone.is-right'), wait: 'cashier:look', when: (_, g) => look(g) === 'computer', skip: (g) => look(g) === 'computer' || g.computer.isOpen },
  { title: 'Usa la computadora', text: 'Toca <b>Usar computadora</b>.', target: () => $('.hud-action.is-pc'), wait: 'computer:open', skip: (g) => g.computer.isOpen },
  { title: 'Abre MueblesYa', text: 'Es la tienda de muebles: sin muebles no tienes dónde poner lo que vendes.', target: () => $('.os-icon[data-app="shop"]'), wait: 'os:app', when: ({ id }) => id === 'shop', skip: (g) => osOpen(g, 'shop') },
  {
    title: 'Compra una Repisa de pared',
    text: 'Es chica y de un lado: ahí van las latas. Tu primer pedido llega <b>hoy</b> (envío de bienvenida); después, los muebles llegan <b>al día siguiente</b>.',
    enter: (g) => g.computer.os.apps.shop.setTab('furniture'),
    target: () => $('.shop [data-buy="wall_shelf"]'),
    wait: 'progress:bought',
    when: (_, g) => g.progress.count('wall_shelf') + g.progress.count('shelf') > 0,
    skip: (g) => g.progress.count('wall_shelf') + g.progress.count('shelf') > 0,
  },
  {
    title: 'Ahora un Refrigerador',
    text: 'Para los refrescos y el agua.',
    enter: (g) => g.computer.os.apps.shop.setTab('furniture'),
    target: () => $('.shop [data-buy="fridge"]'),
    wait: 'progress:bought',
    when: (_, g) => g.progress.count('fridge') > 0,
    skip: (g) => g.progress.count('fridge') > 0,
  },

  // 2. Mercancía
  {
    title: 'Los muebles vienen vacíos',
    text: 'Ya tienes dónde poner las cosas, pero <b>no tienes qué vender</b>. Ahora compras tu <b>mercancía</b> en el Mayorista.',
    next: 'Sigue',
    skip: hasStock,
  },
  { title: 'Abre el Mayorista', text: 'Ahí compras lo que vas a vender, por paquete y a precio de mayoreo.', target: () => $('.os-icon[data-app="order"]'), wait: 'os:app', when: ({ id }) => id === 'order', skip: (g) => osOpen(g, 'order') || hasStock(g) },
  // Feedback 2026-12-16: antes el pedido salía lleno y nunca aprendías a pedir. Primero lo haces tú.
  {
    title: 'Así se pide',
    text: 'Toca un producto de la lista y súbele con <b>+</b>. Cada <b>+</b> es un paquete de 12.',
    target: () => $('.oa-detail [data-step="1"]'),
    allow: ['.oa-list', '.oa-cats', '.oa-detail'],
    wait: 'order:changed',
    when: ({ lines }) => lines.length > 0,
    skip: hasStock,
  },
  {
    title: 'Compra tu mercancía',
    text: 'Te completé el resto: <b>2 paquetes</b> de lo que va en tus muebles. Mira el <b>total</b>: eso sale de tu dinero. Lo que pidas llega <b>mañana</b>, pero el día 1 llega <b>hoy</b> (bienvenida). Toca <b>Comprar</b>.',
    enter: (g) => g.computer.os.apps.order.prefill(2),
    target: () => $('.oa-buy'),
    allow: ['.oa-list', '.oa-cats', '.oa-detail'],
    wait: 'supplier:changed',
    when: (_, g) => productCrates(g) > 0 || g.supplier.scheduledUnits > 0, // después del día 1 llega mañana
    skip: hasStock,
  },
  { title: 'Sal de la computadora', text: 'Toca <b>Salir</b>.', target: () => $('.os-power'), wait: 'computer:close', skip: (g) => !g.computer.isOpen },
  { title: 'Sal a la calle', text: 'Las cajas llegaron <b>afuera</b>.', target: () => $('.hud-exit'), wait: 'view:changed', when: (_, g) => view(g) === 'market', skip: (g) => view(g) === 'market' },
  {
    title: 'Mete las cajas',
    text: 'Toca <b>cada caja</b> para meterla. Las de <b>cartón</b> son tu mercancía: van a la <b>bodega</b>. Las <b>azules</b> son tus muebles: van a tu inventario.',
    target: (g) => g.supplier.crates[0]?.object.getWorldPosition(new THREE.Vector3()).setY(0.5) ?? null,
    allow: ['canvas'], // hay varias cajas: se puede tocar cualquiera
    wait: 'supplier:changed',
    when: (_, g) => g.supplier.crates.length === 0,
    skip: (g) => g.supplier.crates.length === 0,
  },

  // 3. Surtir
  { title: 'Entra otra vez', text: 'Primero pones tus muebles y luego los llenas con lo de la bodega.', target: () => $('.hud-dock.is-market .is-enter'), wait: 'view:changed', when: (_, g) => view(g) === 'cashier', skip: (g) => view(g) === 'cashier' },
  { title: 'Voltea a la computadora', text: 'A la derecha.', target: () => $('.hud-turn-zone.is-right'), wait: 'cashier:look', when: (_, g) => look(g) === 'computer', skip: (g) => look(g) === 'computer' || g.computer.isOpen },
  { title: 'Usa la computadora', text: 'Toca <b>Usar computadora</b>.', target: () => $('.hud-action.is-pc'), wait: 'computer:open', skip: (g) => g.computer.isOpen },
  // 3b. Colocar los muebles (Etapa 21: llegan al inventario, no se ponen solos)
  { title: 'Abre el Plano', text: 'Ahí colocas tus muebles.', target: () => $('.os-icon[data-app="plan"]'), wait: 'view:changed', when: (_, g) => view(g) === 'manage', skip: (g) => view(g) === 'manage' || !g.progress.stash.length },
  {
    title: 'Coloca tus muebles',
    text: 'Abajo está tu <b>inventario</b>. <b>Arrastra</b> cada mueble a la tienda (o tócalo y se pone solo).',
    target: () => $('.pl-items'),
    free: true, // feedback 2026-12-18: en el Plano se mueve libre hasta tocar Volver
    wait: 'stash:changed',
    when: (_, g) => !g.progress.stash.length,
    skip: (g) => !g.progress.stash.length,
  },
  {
    title: 'Acomódalos a tu gusto',
    text: 'Toca un mueble para <b>moverlo</b>, <b>girarlo</b> o <b>guardarlo</b>. Con la rueda del mouse (o dos dedos) acercas y giras la vista.',
    next: 'Entendido',
    free: true,
  },
  { title: 'Vuelve a la compu', text: 'Cuando tus muebles queden a tu gusto, toca <b>Volver</b>.', free: true, target: () => $('.pl-back'), wait: 'view:changed', when: (_, g) => view(g) !== 'manage', skip: (g) => view(g) !== 'manage' },
  { title: 'Abre Estantes', text: 'Tu mercancía está en la <b>bodega</b>. Aquí ves tus muebles y vas a llenarlos.', target: () => $('.os-icon[data-app="shelves"]'), wait: 'os:app', when: ({ id }) => id === 'shelves', skip: (g) => osOpen(g, 'shelves') },
  {
    title: 'Elige un mueble',
    text: 'Tócalo en el mapa y luego <b>Reponer aquí</b>.',
    target: () => $('.os-win-shelves .sh-go') ?? $('.os-win-shelves .smap'),
    allow: ['.os-win-shelves'],
    wait: 'view:changed',
    when: (_, g) => view(g) === 'restock',
    skip: (g) => view(g) === 'restock',
  },
  // Feedback 2026-12-16: los muebles llegan vacíos y TÚ decides qué va en cada lugar.
  {
    title: 'Tú decides qué va',
    text: 'Los lugares están <b>libres</b>. Toca uno y elige qué producto pones ahí: se llena con lo de la bodega.',
    target: (g) => freeSpot(g),
    allow: ['canvas', '.shelf-pop', '.hud-shelf'],
    wait: 'inventory:changed',
    when: (_, g) => [...g.inventory.sections.values()].some((s) => !s.free && s.qty > 0),
    // sin nada en la bodega (repetir el tutorial después del día 1: el pedido llega mañana) no hay qué poner
    skip: (g) => [...g.inventory.sections.values()].some((s) => !s.free && s.qty > 0) || ![...g.inventory.backstock.values()].some((n) => n > 0),
  },
  {
    title: 'Cambia un precio',
    text: 'Toca la <b>etiqueta</b> del producto. Con <b>+</b> y <b>−</b> lo subes o bajas: más caro ganas más, pero si te pasas, no te compran.',
    target: (g) => priceSpot(g),
    skip: (g) => !priceSpot(g) && ![...g.inventory.sections.values()].some((s) => !s.free && s.qty > 0),
    allow: ['canvas', '.shelf-pop', '.hud-shelf'],
    wait: 'prices:changed',
  },
  {
    title: 'Llena los demás',
    text: 'Toca cada lugar libre y elige. Usa el <b>mapa</b> para ir a otro mueble; <b>Reponer este mueble</b> rellena lo que ya tiene producto.',
    target: () => $('.hud-dock.is-restock .smap'),
    next: 'Sigue',
    free: true,
  },
  {
    title: 'Cuando algo se acabe',
    text: 'Lo que vendes sale del mueble. Si se vacía, <b>repón</b> con lo de la bodega; si la bodega se acaba, <b>pide más</b> al Mayorista. En la compu, <b>Banco</b> te dice cuánto vas ganando.',
    next: 'Sigue',
  },
  {
    title: 'Si cae basura',
    text: 'Los clientes a veces tiran cosas. Junto a la compu está el <b>carrito de limpieza</b>: tócalo, elige una basura y tu gatito va corriendo. Al llegar, tú la recoges.',
    next: '¡Listo!',
  },
];

export class Tutorial {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.index = -1;
    this._off = null;
    this.el = document.createElement('aside');
    this.el.className = 'hud-tutorial';
    this.el.hidden = true;
    this.spot = document.createElement('div');
    this.spot.className = 'tu-spot';
    this.spot.hidden = true;
    this.spot.innerHTML = `<span class="tu-hand" aria-hidden="true">${osIcon('point')}</span>`;
    // El aro va fuera de #ui-root: en celular la interfaz tiene zoom 0.62 y el aro se encogía y caía fuera de lugar.
    document.body.appendChild(this.spot);
    root.appendChild(this.el);
    this._v = new THREE.Vector3();
    this._rect = null; // dónde está el objetivo en la pantalla (lo pone update)
    this._okDown = new Set(); // pointerId que empezaron en un lugar permitido
    const guard = (e) => this._guard(e);
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'contextmenu', 'wheel']) {
      window.addEventListener(type, guard, { capture: true, passive: false });
    }
    // Primera noche: al cerrar el ticket del día 1, qué hacer antes de mañana.
    game.events.on('summary:closed', () => {
      if (game.dayCycle.day === 1 && game.dayCycle.dayOver && !game.settings.get('nightTipDone')) this.showNight();
    });
  }

  /** ¿Este toque va a algo que el paso deja tocar? */
  _allowed(e) {
    const step = STEPS[this.index];
    const el = e.target instanceof Element ? e.target : null;
    if (!step || !el) return true;
    if (el.closest('.hud-tutorial, .tu-big')) return true; // la tarjeta (y "Saltar tutorial")
    if (step.free || step.away?.(this.game)) return true;
    if (this.game.screenTransition.active || this.game.cinematic) return false;
    const t = step.target?.(this.game);
    if (t instanceof Element && t.contains(el)) return true;
    if (step.allow?.some((sel) => el.closest(sel))) return true;
    const r = this._rect;
    const x = e.clientX ?? e.touches?.[0]?.clientX;
    const y = e.clientY ?? e.touches?.[0]?.clientY;
    if (r && x != null && x >= r.x - 8 && x <= r.x + r.w + 8 && y >= r.y - 8 && y <= r.y + r.h + 8) return true;
    return false;
  }

  _guard(e) {
    if (this.index < 0) return;
    const id = e.pointerId;
    let ok;
    if (e.type === 'pointerdown') {
      ok = this._allowed(e);
      if (ok) this._okDown.add(id);
      else this._okDown.delete(id);
    } else if (e.type === 'pointerup') {
      ok = this._okDown.has(id) || this._allowed(e);
      this._okDown.delete(id);
    } else ok = this._allowed(e);
    if (ok) return;
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (e.type === 'pointerdown') this._nudge();
  }

  /** El aro da un brinquito para decir "aquí". */
  _nudge() {
    for (const el of [this.spot, this.el]) {
      el.classList.remove('is-nudge');
      void el.offsetWidth;
      el.classList.add('is-nudge');
    }
  }

  get active() {
    return this.index >= 0;
  }

  /** Empieza solo si el jugador no lo ha terminado (o cambió de versión). */
  maybeStart() {
    if (this.game.settings.get('tutorialDone') !== TUTORIAL_VERSION) this.start();
  }

  start() {
    this.root.classList.add('is-tutorial');
    this._go(0);
  }

  finish({ skipped = false } = {}) {
    this._off?.();
    this._off = null;
    this.index = -1;
    this.el.hidden = true;
    this.spot.hidden = true;
    this.root.classList.remove('is-tutorial');
    this.game.dayCycle.pause('tutorial', false);
    this.game.settings.set('tutorialDone', TUTORIAL_VERSION);
    const dc = this.game.dayCycle;
    if (!skipped && dc.day === 1 && !dc.isOpen && !dc.dayOver) this.showDay();
  }

  _go(i) {
    this._off?.();
    this._off = null;
    if (i >= STEPS.length) return this.finish();
    this._rect = null;
    const step = STEPS[i];
    if (step.skip?.(this.game)) return this._go(i + 1);
    this.index = i;
    step.enter?.(this.game);
    this.game.dayCycle.pause('tutorial', true); // el reloj no corre en todo el tutorial
    this.el.innerHTML = `
      ${step.art ? `<div class="tu-art">${ICONS[step.art] ?? ''}</div>` : ''}
      <div class="tu-body">
        <p class="tu-dots" aria-label="Paso ${i + 1} de ${STEPS.length}">${STEPS.map((_, k) => `<i class="${k < i ? 'is-done' : k === i ? 'is-now' : ''}"></i>`).join('')}</p>
        <h3>${step.title}</h3>
        <p class="tu-text">${step.text}</p>
        <div class="tu-actions">
          <button type="button" class="tu-skip">Saltar tutorial</button>
          ${step.next ? `<button type="button" class="hud-action is-primary tu-next">${step.next}</button>` : ''}
        </div>
      </div>`;
    this.el.hidden = false;
    this.el.classList.toggle('is-center', !step.target);
    this.el.classList.remove('is-entering');
    void this.el.offsetWidth;
    this.el.classList.add('is-entering');
    this.el.querySelector('.tu-skip').addEventListener('click', () => this.finish({ skipped: true }));
    this.el.querySelector('.tu-next')?.addEventListener('click', () => {
      SFX.click();
      this._go(i + 1);
    });
    if (step.wait) {
      this._off = this.game.events.on(step.wait, (payload) => {
        if (!step.when || step.when(payload ?? {}, this.game)) queueMicrotask(() => this.index === i && (SFX.sparkle(), this._go(i + 1)));
      });
    }
    this.update();
  }

  /** Cada frame: mueve el aro al objetivo (los botones cambian, las ventanas se arrastran, la cámara se mueve). */
  update() {
    if (this.index < 0) return;
    const step = STEPS[this.index];
    let rect = null;
    this.el.classList.toggle('is-away', !!step.away?.(this.game));
    if (this.game.screenTransition.active || this.game.cinematic) return void ((this.spot.hidden = true), (this._rect = null));
    const t = step.target?.(this.game);
    if (t instanceof Element && t.getClientRects().length && !t.closest('[hidden]')) {
      const r = t.getBoundingClientRect();
      rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    } else if (t?.isVector3) {
      const p = this._v.copy(t).project(this.game.cameraRig.camera);
      if (p.z < 1) {
        const x = (p.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-p.y * 0.5 + 0.5) * window.innerHeight;
        rect = { x: x - 45, y: y - 45, w: 90, h: 90 };
      }
    }
    this._rect = rect;
    this.spot.hidden = !rect;
    if (rect) {
      const pad = 8;
      Object.assign(this.spot.style, { left: `${rect.x - pad}px`, top: `${rect.y - pad}px`, width: `${rect.w + pad * 2}px`, height: `${rect.h + pad * 2}px` });
      this.spot.classList.toggle('is-low', rect.y < 90); // la manita va abajo si el objetivo está hasta arriba
    }
    // La tarjeta va del lado contrario al objetivo.
    const low = rect && rect.y + rect.h / 2 > window.innerHeight * 0.5;
    this.el.classList.toggle('is-top', !!low);
  }

  // ------------------------------------------------------------------ Pantallas grandes

  _big(html, cls = '') {
    const el = document.createElement('section');
    el.className = `tu-big ${cls}`;
    el.innerHTML = `<div class="tu-big-card">${html}</div>`;
    this.root.appendChild(el);
    return el;
  }

  /** "DÍA 1" en grande al terminar el tutorial, con el botón para abrir la tienda. */
  showDay() {
    const g = this.game;
    g.dayCycle.pause('tutorial', true);
    SFX.sparkle();
    const el = this._big(
      `<small>Tu tienda está lista</small>
       <h2>Día ${g.dayCycle.day}</h2>
       <p>Abre la tienda y atiende a tus primeros clientes. Hoy vendrán poquitos.</p>
       <p>En la caja te voy diciendo qué hacer, arriba, en tus primeras ventas.</p>
       <button type="button" class="hud-action is-primary is-big tu-open">Abrir tienda</button>`,
      'is-day',
    );
    el.querySelector('.tu-open').addEventListener('click', () => {
      el.remove();
      g.dayCycle.pause('tutorial', false);
      const open = () => {
        if (g.screenTransition.active) return requestAnimationFrame(open);
        if (!g.dayCycle.isOpen) g.dayCycle.open(); // con el acercamiento al letrero (Cinematics)
      };
      if (g.computer.isOpen) g.computer.close();
      if (view(g) !== 'market') g.views.switchTo('market');
      requestAnimationFrame(open);
    });
  }

  /** La primera noche: qué hacer para prepararse para el día siguiente. */
  showNight() {
    const g = this.game;
    g.settings.set('nightTipDone', true);
    const el = this._big(
      `<small>Terminó tu primer día</small>
       <h2>La noche</h2>
       <p>De noche no llegan clientes: es para <b>prepararte</b> para mañana.</p>
       <ol class="tu-night">
         <li><b>Banco:</b> mira cuánto ganaste hoy.</li>
         <li><b>Mayorista:</b> pide lo que se acabó: llega mañana al abrir. Con <b>Repetir pedido de ayer</b> pides lo mismo en un toque.</li>
         <li><b>Estantes:</b> llena lo que quedó vacío.</li>
         <li><b>Manage:</b> barre la basura que dejaron los clientes.</li>
         <li><b>MueblesYa:</b> si te alcanza, compra otro mueble o un aparato.</li>
         <li><b>El agente de productos</b> pasa cada 3 días: solo él vende lo que el Mayorista no tiene.</li>
       </ol>
       <p>Cuando estés listo, toca <b>Empezar día ${g.dayCycle.day + 1}</b>.</p>
       <button type="button" class="hud-action is-primary is-big tu-ok">¡Entendido!</button>`,
      'is-night',
    );
    el.querySelector('.tu-ok').addEventListener('click', () => el.remove());
  }
}
