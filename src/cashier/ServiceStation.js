import * as THREE from 'three';
import { cylinder } from '../world/meshUtils.js';
import { mat } from '../world/materials.js';
import { Assets } from '../world/models/Assets.js';
import { SFX } from '../audio/sfx.js';

/**
 * Vista de servicio (Etapa 19, documento "JUNO 2D · Vista de servicio").
 * El mueble de atrás tiene, de izquierda a derecha: repisa de sopas (arriba), microondas, cafetera,
 * objetos para el café y dispensador de agua. La cafetera la sigue manejando CoffeeStation;
 * aquí viven las SOPAS y el MICROONDAS, y esta clase reparte el mouse entre las tres.
 *
 * Sopa instantánea (cuando el cliente la pide):
 *  1. Arrastra una sopa de la repisa a la charola del dispensador: encaja y se le levanta la tapa.
 *  2. Clic en el SWITCH ROJO: sale agua caliente (se ve el chorro y cómo sube el agua).
 *     Clic otra vez: se corta al instante. Poca agua = dura; de más = se derrama.
 *  3. Clic en la sopa: se tapa. Luego arrástrala al borde de la pantalla para llevarla al mostrador.
 *
 * Microondas (pizza, hot dog):
 *  1. El pedido aparece en el platito junto al microondas. Arrástralo: al pasar encima, la puerta se abre.
 *  2. Suéltalo adentro: la cámara se acerca y sale el teclado. El empaque dice cuánto tiempo.
 *  3. Teclea los números (o con el teclado de la compu) e INICIAR. Muy poco = crudo; mucho = quemado.
 *  4. "¡Ding!": clic en el microondas para sacarlo; vuela al mostrador.
 *
 * Coordenadas: locales del mueble de atrás (+Z hacia el cajero, cubierta en y = 0.96).
 */
const TOP = 0.96;
const SHELF = { y: TOP + 0.69, z: -0.2, x0: -1.32, step: 0.168, n: 8 };
const SLOT = new THREE.Vector3(1.18, TOP + 0.022, 0.12); // charola del dispensador
const TAP_Y = TOP + 0.255;
const SNAP = 0.1;
const MW = { x0: -0.95, x1: -0.25, z0: -0.3, z1: 0.42 }; // encima del microondas = soltar adentro
const TRAY = new THREE.Vector3(-1.22, TOP, 0.13); // platito de pedidos del microondas
const AREA = { x0: -1.4, x1: 1.38, z0: -0.25, z1: 0.32 };
const EDGE = 0.06; // fracción de pantalla en los bordes que lleva la sopa al mostrador
export const SOUP_FILL_SECONDS = 2.4; // de vacía a llena con el agua abierta
export const MW_SPEED = 10; // segundos del microondas por cada segundo real (el tiempo corre rápido)
const CUP_H = 0.09;

const _v = new THREE.Vector3();
const _plane = new THREE.Plane();

export class ServiceStation {
  constructor({ game, checkout, coffee }) {
    this.game = game;
    this.checkout = checkout;
    this.coffee = coffee;
    this.root = checkout.backCounter;
    this.parts = this.root?.userData.prep;
    this.soup = null; // { group, fill, lidOpen, inSlot, spilled, order }
    this.waterOn = false;
    this.drag = null; // { kind: 'soup'|'food', mesh, moved, x, y }
    this.carry = null; // sopa en la mano rumbo al mostrador
    this.food = null; // { mesh, order } pedido del microondas en el platito
    this.keypad = null; // { order, digits } teclado abierto
    this.hits = [];
    if (this.root && this.parts) this._build();
  }

  // ------------------------------------------------------------------ Piezas

  _build() {
    const g = new THREE.Group();
    g.name = 'ServiceStation';
    this.root.add(g);
    this.group = g;
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hit = (kind, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
      m.position.set(x, y, z);
      m.userData.service = kind;
      g.add(m);
      this.hits.push(m);
      return m;
    };
    // Sopas en la repisa (se ven tantas como haya en la bodega, máximo 8).
    this.shelfCups = Array.from({ length: SHELF.n }, (_, i) => {
      const c = createSoupCup();
      c.position.set(SHELF.x0 + i * SHELF.step, SHELF.y, SHELF.z + (i % 2) * 0.02);
      c.rotation.y = (i % 3) * 0.4 - 0.4;
      g.add(c);
      return c;
    });
    hit('shelf', 1.45, 0.14, 0.2, SHELF.x0 + ((SHELF.n - 1) * SHELF.step) / 2, SHELF.y + 0.06, SHELF.z);
    // Switch rojo del dispensador
    const sw = this.parts.water.switch;
    if (sw) hit('switch', 0.08, 0.09, 0.06, sw.group.position.x, sw.group.position.y + 0.02, sw.group.position.z + 0.02);
    // Microondas (para sacar lo que esté listo)
    hit('microwave', 0.7, 0.42, 0.5, -0.6, TOP + 0.2, -0.03);
    // Platito de pedidos
    this.tray = cylinder({ rTop: 0.12, rBottom: 0.1, h: 0.014, seg: 14, material: mat(0xf4f2ec), x: TRAY.x, y: TRAY.y, z: TRAY.z });
    g.add(this.tray);
    // Charquito de agua si se derrama
    this.puddle = new THREE.Mesh(new THREE.CircleGeometry(0.08, 14), new THREE.MeshStandardMaterial({ color: 0xbfe0f0, roughness: 0.05, transparent: true, opacity: 0.7 }));
    this.puddle.rotation.x = -Math.PI / 2;
    this.puddle.position.set(SLOT.x, TOP + 0.024, SLOT.z + 0.02);
    this.puddle.visible = false;
    g.add(this.puddle);
    this._refreshShelf();
    this.game.events.on('inventory:changed', () => this._refreshShelf());
    this._buildKeypad();
  }

  /** Etapa 20: lo de cada aparato solo se ve (y se puede tocar) si ya lo compraste. */
  _owns(kind) {
    const progress = this.game.progress;
    if (!progress) return true;
    if (kind === 'shelf' || kind === 'switch' || kind === 'soup') return progress.has('water');
    if (kind === 'microwave' || kind === 'food') return progress.has('microwave');
    return true;
  }

  _refreshShelf() {
    if (this.tray) this.tray.visible = this._owns('microwave');
    const n = this._owns('shelf') ? Math.min(SHELF.n, this.game.inventory?.inBackstock('maruchan') ?? 0) : 0;
    this.shelfCups?.forEach((c, i) => (c.visible = i < n));
  }

  // ------------------------------------------------------------------ Estado

  _waiting(device) {
    const c = this.checkout;
    if (c.phase !== 'bagging') return null;
    return c.orders.find((o) => o.state === 'waiting' && o.product.prep?.device === device) ?? null;
  }

  get soupOrder() {
    return this.soup?.order ?? this._waiting('water');
  }

  get foodOrder() {
    return this._waiting('microwave');
  }

  get active() {
    return !!(this.soupOrder || this.foodOrder || this.carry || this.coffee?.active || this._readyFood());
  }

  _readyFood() {
    return this.checkout.orders.find((o) => o.state === 'ready' && o.product.prep?.device === 'microwave') ?? null;
  }

  /** Indicación para la interfaz según el paso en el que va. */
  hint(look) {
    if (this.coffee?.order || this.coffee?.carry) return this.coffee.hint(look);
    if (this.carry) return this.carry.arrived ? 'Suelta la sopa en el mostrador, del lado del cliente.' : 'Llevando la sopa al mostrador…';
    const ready = this._readyFood();
    const food = this.foodOrder;
    const soup = this.soupOrder;
    const cooking = this.checkout.orders.some((o) => o.state === 'cooking');
    if (!soup && !food && !ready && !cooking) return null;
    if (look !== 'coffee' && look !== 'microwave') return 'Voltea (A / D) al mueble de atrás y haz clic en un aparato para acercarte.';
    if (this.keypad) return `Teclea el tiempo del empaque y presiona INICIAR.`;
    if (ready) return 'Clic en el microondas para sacar el pedido.';
    if (food && !this.soup) return `Arrastra ${food.product.name.toLowerCase()} del platito al microondas.`;
    if (soup) {
      const s = this.soup;
      if (!s) return 'Arrastra una sopa de la repisa a la charola del dispensador de agua.';
      if (!s.inSlot) return 'Ponla en la charola del dispensador.';
      if (this.waterOn) return 'Clic otra vez en el switch rojo para cortar el agua (antes del borde).';
      if (s.fill < 0.05) return 'Clic en el switch rojo para que salga agua caliente.';
      if (s.lidOpen) return 'Clic en la sopa para taparla.';
      return 'Arrastra la sopa al borde de la pantalla para llevarla al mostrador.';
    }
    return 'El microondas está calentando…';
  }

  /** El cliente se fue o empieza otra venta: todo vuelve a su lugar. */
  reset() {
    this.soup?.group.removeFromParent();
    this.food?.mesh.removeFromParent();
    this.drag = null;
    this.soup = null;
    this.food = null;
    this.carry = null;
    this._closeKeypad();
    this._setWater(false);
    if (this.puddle) {
      this.puddle.visible = false;
      this.puddle.scale.setScalar(1);
    }
    this.checkout.prep?.hoverDoor(false);
  }

  // ------------------------------------------------------------------ Mouse (reparte con la cafetera)

  _pick(raycaster) {
    const list = [...this.hits];
    if (this.soup && !this.carry) list.push(this.soup.group);
    if (this.food) list.push(this.food.mesh);
    let obj = raycaster.intersectObjects(list, true)[0]?.object ?? null;
    while (obj && !obj.userData.service && obj !== this.soup?.group && obj !== this.food?.mesh) obj = obj.parent;
    if (!obj) return null;
    if (obj === this.soup?.group) return 'soup';
    if (obj === this.food?.mesh) return 'food';
    return this._owns(obj.userData.service) ? obj.userData.service : null;
  }

  cursor(raycaster) {
    const c = this.coffee?.cursor(raycaster);
    if (c) return c;
    if (this.keypad) return null;
    const kind = this._pick(raycaster);
    if (!kind) return null;
    if (kind === 'switch' || kind === 'microwave') return 'point';
    if (kind === 'shelf' && !this.soupOrder) return null;
    return 'grab';
  }

  down(raycaster, e) {
    if (this.coffee?.down(raycaster, e)) {
      this._coffeeDrag = true;
      return true;
    }
    if (this.keypad || this.carry) return false;
    const kind = this._pick(raycaster);
    if (!kind) return false;
    if (kind === 'switch') return this._toggleWater();
    if (kind === 'microwave') {
      if (this._readyFood()) this.checkout.prepare('microwave');
      return false;
    }
    if (kind === 'shelf') {
      const order = this._waiting('water');
      if (!order) return this._toast('Nadie pidió sopa.'), false;
      if (this.soup) return this._toast('Ya tienes una sopa servida.'), false;
      if (!this.checkout.takePrepStock(order)) return false;
      const group = createSoupCup();
      this.group.add(group);
      this.root.worldToLocal(group.position.copy(this._shelfPoint(raycaster)));
      this.soup = { group, fill: 0, lidOpen: false, inSlot: false, spilled: false, order };
      order.state = 'serving';
      this.drag = { kind: 'soup', mesh: group, moved: true };
      SFX.click();
      return true;
    }
    if (kind === 'soup') {
      if (this.waterOn) return this._toast('Primero corta el agua (switch rojo).'), false;
      this.drag = { kind: 'soup', mesh: this.soup.group, moved: false, x: e.clientX, y: e.clientY };
      return true;
    }
    if (kind === 'food') {
      const order = this.food.order;
      if (!order.stockTaken && !this.checkout.takePrepStock(order)) {
        this.food.mesh.removeFromParent();
        this.food = null;
        return false;
      }
      order.stockTaken = true;
      this.drag = { kind: 'food', mesh: this.food.mesh, moved: true };
      return true;
    }
    return false;
  }

  move(raycaster, e) {
    if (this._coffeeDrag || this.coffee?.carry) return this.coffee.move(raycaster, e);
    if (this.carry) return this._moveCarry(raycaster);
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.moved = true;
      if (this.soup) this.soup.inSlot = false;
    }
    const lift = 0.07;
    const world = this.root.localToWorld(_v.set(0, TOP + lift, 0));
    _plane.set(new THREE.Vector3(0, 1, 0), -world.y);
    if (!raycaster.ray.intersectPlane(_plane, _v)) return;
    const local = this.root.worldToLocal(_v);
    const x = THREE.MathUtils.clamp(local.x, AREA.x0, AREA.x1);
    const z = THREE.MathUtils.clamp(local.z, AREA.z0, AREA.z1);
    d.mesh.position.set(x, TOP + lift, z);
    if (d.kind === 'food') this.checkout.prep?.hoverDoor(this._overMicrowave(d.mesh.position)); // la puerta se abre al pasar
    if (d.kind === 'soup' && this.soup.fill > 0.05 && !this.soup.lidOpen) {
      const r = this.game.renderer?.domElement?.getBoundingClientRect?.() ?? { left: 0, width: window.innerWidth };
      const fx = (e.clientX - r.left) / r.width;
      if (fx < EDGE || fx > 1 - EDGE) this._startCarry(fx < 0.5 ? -1 : 1);
    }
  }

  up(raycaster) {
    if (this._coffeeDrag || this.coffee?.carry) {
      this._coffeeDrag = false;
      return this.coffee.up(raycaster);
    }
    if (this.carry) {
      if (this.carry.arrived) this._serve(raycaster);
      else this.carry.dropPending = true;
      return;
    }
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const p = d.mesh.position;
    if (d.kind === 'soup') {
      const s = this.soup;
      if (!d.moved) {
        // Clic sin arrastrar: tapar / destapar.
        if (s.fill > 0.05 && s.lidOpen) {
          s.lidOpen = false;
          SFX.click();
        } else if (s.fill <= 0.05) this._toast('Primero ponle agua.');
        this.checkout._emit();
        return;
      }
      if (Math.hypot(p.x - SLOT.x, p.z - SLOT.z) < SNAP || s.fill > 0.05) {
        p.copy(SLOT);
        s.inSlot = true;
        if (s.fill <= 0.05) s.lidOpen = true; // se levanta la tapa para el agua
        SFX.click();
        this.game.views.current?.focusStation?.('dispenser'); // feedback 2026-12-17: zoom mientras le pones agua
      } else {
        // Una sopa sin agua soltada lejos regresa a la repisa (y a la bodega).
        this.checkout.returnPrepStock(s.order);
        s.order.state = 'waiting';
        s.group.removeFromParent();
        this.soup = null;
        this.game.views.current?.focusStation?.(null);
      }
      this.checkout._emit();
      return;
    }
    if (d.kind === 'food') {
      this.checkout.prep?.hoverDoor(false);
      const power = !this._overMicrowave(p) || !this.game.weather || this.game.weather.requirePower('El microondas'); // Etapa 25: apagón
      if (power && this._overMicrowave(p) && !this.checkout.prep?.busy('microwave')) {
        d.mesh.visible = false;
        this._openKeypad(this.food.order);
      } else {
        p.set(TRAY.x, TRAY.y + 0.015, TRAY.z); // regresa al platito
      }
    }
  }

  _overMicrowave(p) {
    return p.x > MW.x0 && p.x < MW.x1 && p.z > MW.z0 && p.z < MW.z1;
  }

  _shelfPoint(raycaster) {
    const world = this.root.localToWorld(_v.set(0, SHELF.y, 0));
    _plane.set(new THREE.Vector3(0, 1, 0), -world.y);
    const out = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(_plane, out)) out.copy(this.root.localToWorld(_v.set(SHELF.x0, SHELF.y, SHELF.z)));
    return out;
  }

  _toast(text) {
    this.game.hud?.notices?.toast(text);
  }

  // ------------------------------------------------------------------ Agua

  _toggleWater() {
    if (this.waterOn) return this._setWater(false), SFX.click(), true;
    const s = this.soup;
    if (!s?.inSlot) return this._toast('Primero pon una sopa en la charola del dispensador.'), false;
    if (!s.lidOpen) return this._toast('La sopa ya está tapada.'), false;
    this._setWater(true);
    SFX.click();
    return true;
  }

  _setWater(on) {
    this.waterOn = on;
    const sw = this.parts?.water.switch;
    if (sw) {
      sw.rocker.rotation.x = on ? -0.35 : 0.2;
      sw.material.emissiveIntensity = on ? 1.1 : 0.15;
    }
    if (!on && this.parts) this.parts.water.stream.visible = false;
    this.checkout._emit();
  }

  // ------------------------------------------------------------------ Microondas: teclado

  _buildKeypad() {
    const root = this.game.hud?.root ?? document.body;
    const el = document.createElement('section');
    el.className = 'mw-pad';
    el.hidden = true;
    el.innerHTML = `
      <div class="mw-box">
        <div class="mw-tag"><small>Instrucciones del empaque</small><b class="mw-name"></b><span class="mw-time"></span></div>
        <div class="mw-screen">0:00</div>
        <div class="mw-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}
          <button type="button" data-k="clear" class="is-soft">Borrar</button><button type="button" data-k="0">0</button>
          <button type="button" data-k="start" class="is-go">Iniciar</button></div>
      </div>`;
    root.appendChild(el);
    this.pad = el;
    el.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (k) this._key(k);
    });
    window.addEventListener('keydown', (e) => {
      if (!this.keypad) return;
      if (/^[0-9]$/.test(e.key)) this._key(e.key);
      else if (e.key === 'Backspace') this._key('clear');
      else if (e.key === 'Enter') this._key('start');
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  _openKeypad(order) {
    this.keypad = { order, digits: '' };
    const cook = order.product.prep.cook ?? 30;
    this.pad.querySelector('.mw-name').textContent = order.product.name;
    this.pad.querySelector('.mw-time').textContent = `Calentar ${fmt(cook)} en potencia alta`;
    this._drawPad();
    this.pad.hidden = false;
    this.game.views.current?.focusMicrowave?.();
    this.checkout._emit();
  }

  _closeKeypad() {
    if (!this.keypad) return;
    this.keypad = null;
    this.pad.hidden = true;
    this.game.views.current?.unfocusMicrowave?.();
  }

  _key(k) {
    const kp = this.keypad;
    if (!kp) return;
    if (k === 'clear') kp.digits = '';
    else if (k === 'start') return this._start();
    else if (kp.digits.length < 4) kp.digits = (kp.digits + k).replace(/^0+/, '');
    SFX.blip?.(880);
    this._drawPad();
  }

  /** Segundos de lo tecleado, como un microondas de verdad: "130" = 1:30. */
  _seconds(digits) {
    const n = digits.padStart(4, '0');
    return Number(n.slice(0, 2)) * 60 + Number(n.slice(2));
  }

  _drawPad() {
    const d = (this.keypad?.digits ?? '').padStart(3, '0');
    const text = `${Number(d.slice(0, -2))}:${d.slice(-2)}`;
    this.pad.querySelector('.mw-screen').textContent = text;
    this.checkout.prep?.showDisplay(text);
  }

  _start() {
    const kp = this.keypad;
    const secs = this._seconds(kp.digits);
    if (secs < 1) return this._toast('Teclea el tiempo primero.');
    const cook = kp.order.product.prep.cook ?? 30;
    const r = secs / cook;
    const quality = r < 0.7 ? 'raw' : r > 2 ? 'charred' : r > 1.35 ? 'burned' : 'good';
    this.food?.mesh.removeFromParent();
    this.food = null;
    this._closeKeypad();
    this.checkout.startCooking(kp.order, Math.min(9, Math.max(1, secs / MW_SPEED)), secs, quality);
  }

  // ------------------------------------------------------------------ Llevar la sopa al mostrador

  _startCarry(dir) {
    if (this.carry) return;
    this.carry = { arrived: false, dropPending: false };
    this.drag = null;
    this.soup.inSlot = false;
    this.game.world.scene.attach(this.soup.group);
    this.soup.group.quaternion.identity();
    this.game.views.current?.carryToCounter?.(dir);
    this.checkout._emit();
  }

  _moveCarry(raycaster) {
    if (!this.carry.arrived) return;
    if (raycaster.ray.intersectPlane(this.checkout.dragPlane(), _v)) {
      const local = this.checkout.counterPoint(_v);
      this.soup.group.position.copy(this.checkout.counter.localToWorld(local));
    }
  }

  _serve(raycaster) {
    let local = null;
    if (raycaster && raycaster.ray.intersectPlane(this.checkout.dragPlane(), _v)) local = this.checkout.counterPoint(_v);
    const soup = this.soup;
    this.soup = null;
    this.carry = null;
    this.checkout.serveSoup(soup, local);
  }

  // ------------------------------------------------------------------ Bucle

  update(dt) {
    if (!this.parts) return;
    // Pedido del microondas: aparece en el platito.
    const food = this.foodOrder;
    if (food && !this.food && !this.keypad) {
      const mesh = food.product.model ? Assets.createProduct(food.product.model) : createSoupCup();
      mesh.scale.multiplyScalar(0.42); // pedido chiquito en el platito
      mesh.position.set(TRAY.x, TRAY.y + 0.015, TRAY.z);
      this.group.add(mesh);
      this.food = { mesh, order: food };
    } else if (!food && this.food && !this.keypad) {
      this.food.mesh.removeFromParent();
      this.food = null;
    }
    this._refreshShelf(); // barato: 8 visibles según la bodega
    this._updateWater(dt);
    this._animateLid(dt);
    if (this.carry && this.soup) {
      const view = this.game.views.current;
      const rig = this.game.cameraRig;
      if (!this.carry.arrived) {
        this.soup.group.position.copy(rig.camera.localToWorld(_v.set(0.16, -0.2, -0.55)));
        if (view?.id === 'cashier' && view.activeLook.id === 'counter' && !rig.isMoving) {
          this.carry.arrived = true;
          this.soup.group.position.copy(this.checkout.counter.localToWorld(this.checkout.counterPoint(null)));
          this.checkout._emit();
          if (this.carry.dropPending) this._serve(null);
        }
      }
      if (view?.id !== 'cashier' && this.carry) this.reset();
    }
    if (this.keypad && this.game.views.current?.id !== 'cashier') this._closeKeypad();
  }

  _updateWater(dt) {
    const stream = this.parts.water.stream;
    const s = this.soup;
    if (!this.waterOn) return;
    const catching = s?.inSlot && s.lidOpen;
    let surface = SLOT.y;
    if (catching) {
      s.fill += dt / SOUP_FILL_SECONDS;
      if (s.fill > 1) {
        s.spilled = true;
        s.fill = Math.min(s.fill, 1.05);
        this.puddle.visible = true;
        this.puddle.scale.setScalar(Math.min(2.4, this.puddle.scale.x + dt * 0.8));
      }
      const w = s.group.userData.water;
      w.visible = true;
      w.position.y = 0.012 + Math.min(1, s.fill) * (CUP_H - 0.016);
      surface = SLOT.y + 0.012 + Math.min(1, s.fill) * (CUP_H - 0.016);
      this._emitT = (this._emitT ?? 0) + dt;
      if (this._emitT > 0.2) {
        this._emitT = 0;
        this.checkout._emit();
      }
    }
    stream.visible = true;
    stream.scale.y = Math.max(0.01, TAP_Y - surface);
    stream.scale.x = stream.scale.z = 1.1 + Math.sin(performance.now() * 0.04) * 0.15;
    this.checkout.prep?._emitSteam(_v.copy(SLOT).setY(surface), 0.7, dt);
  }

  _animateLid(dt) {
    const s = this.soup;
    if (!s) return;
    const hinge = s.group.userData.hinge;
    const target = s.lidOpen ? -2.1 : 0;
    hinge.rotation.x += (target - hinge.rotation.x) * Math.min(1, dt * 12);
  }
}

// ------------------------------------------------------------------ Calificación

/** Revisa la sopa: agua, derrame y tapa. */
export function gradeSoup(s) {
  if (s.fill < 0.3) return { issues: ['tooLittle'], refused: true, mood: 'angry', text: '¿Y el agua? Así no me la como, no te la pago.' };
  const issues = [];
  const lines = [];
  if (s.fill < 0.65) { issues.push('little'); lines.push('Le faltó agua, va a quedar dura.'); }
  else if (s.spilled) { issues.push('spilled'); lines.push('¡Se tiró el agua caliente, está todo mojado!'); }
  if (s.lidOpen) { issues.push('noLid'); lines.push('¿Y la tapa? Así no se cuece.'); }
  if (!issues.length) return { issues, refused: false, mood: 'happy', text: '¡Justo como me gusta, gracias!' };
  return { issues, refused: false, mood: issues.length > 1 ? 'angry' : 'sad', text: lines.join(' ') };
}

/** Reacción del cliente a lo del microondas según el tiempo que le pusiste. */
export function gradeCooked(quality, product) {
  const name = product.name.toLowerCase();
  if (quality === 'raw') return { issues: ['raw'], refused: false, mood: 'sad', text: `La ${name} está fría por dentro…` };
  if (quality === 'burned') return { issues: ['burned'], refused: false, mood: 'sad', text: 'Huele a quemado… bueno, me la llevo.' };
  if (quality === 'charred') return { issues: ['charred'], refused: true, mood: 'angry', text: '¡Está carbonizado! Eso no te lo pago.' };
  return { issues: [], refused: false, mood: 'happy', text: '¡Calientito, como debe ser!' };
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ------------------------------------------------------------------ Malla de la sopa

/** Vaso de sopa instantánea: tapa de papel con bisagra atrás, fideos y agua que sube. */
export function createSoupCup() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, CUP_H, 14, 1, true).translate(0, CUP_H / 2, 0), mat(0xf6f1e4));
  body.material.side = THREE.DoubleSide;
  body.castShadow = true;
  g.add(body);
  g.add(cylinder({ rTop: 0.0505, rBottom: 0.0445, h: 0.036, seg: 14, color: 0xd8432f, y: 0.034, cast: false })); // banda roja
  g.add(cylinder({ rTop: 0.038, h: 0.004, seg: 14, color: 0xf6f1e4, cast: false })); // fondo
  g.add(cylinder({ rTop: 0.042, h: 0.022, seg: 12, color: 0xe8c66a, y: 0.004, cast: false })); // fideos
  const water = cylinder({ rTop: 0.046, h: 0.004, seg: 14, cast: false, material: new THREE.MeshStandardMaterial({ color: 0xd9b77a, roughness: 0.08, transparent: true, opacity: 0.8 }) });
  water.visible = false;
  g.add(water);
  const hinge = new THREE.Group();
  hinge.position.set(0, CUP_H, -0.05);
  hinge.add(cylinder({ rTop: 0.053, h: 0.004, seg: 14, color: 0xc9ced6, z: 0.05, cast: false })); // tapa de aluminio
  hinge.add(cylinder({ rTop: 0.032, h: 0.002, seg: 12, color: 0xd8432f, y: 0.004, z: 0.05, cast: false }));
  g.add(hinge);
  g.userData.water = water;
  g.userData.hinge = hinge;
  return g;
}
