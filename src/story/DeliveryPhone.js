import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { STAFF_CONFIG } from '../data/gameConfig.js';
import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';
import { CURSORS } from '../ui/cursors.js';
import { px } from '../ui/computer/osIcons.js';

const CFG = STAFF_CONFIG.delivery;
const CAT_ICON = { meat: 'cat_meat', dairy: 'cat_dairy', produce: 'cat_produce', canned: 'cat_canned', candy: 'cat_candy', chips: 'cat_chips', drinks: 'cat_drinks', hot: 'fire' };
const SPOT = { x: -0.37, y: 0.95, z: 0.17, ry: 0.35 }; // esquina izquierda del escritorio, frente al cajero
const CRADLE = { y: 0.098, z: -0.055 }; // donde descansa la bocina
const CALLERS = ['Doña Lupe', 'Don Toño', 'La señora Mari', 'El vecino Beto', 'Doña Chela', 'El profe Luis', 'Sra. Gaby'];

/**
 * Domicilio por teléfono (rep 40, roadmap 2026-12-18). Con el repartidor (Staff 'delivery') contratado:
 *
 *  1. Suena el teléfono del escritorio (cada STAFF_CONFIG.delivery.every): la bocina brinca, timbra y sale
 *     el botón "Contestar". Si nadie contesta en ringFor segundos, se pierde el pedido (−rep).
 *  2. Al contestar se abre la caja de cartón con la lista del pedido y tu mercancía de los estantes:
 *     tocas un producto para meterlo (sale del estante) y lo tocas en la caja para regresarlo.
 *  3. "Enviar": el ajolote sale en la moto (Staff._sendMoto) y al regresar paga lo que llevaba + envío.
 *     Si iba completo, deja propina. Si falta algo se puede mandar incompleto (sin propina).
 *     Si al cerrar el día no se mandó, se cancela (−rep) y lo empacado regresa al estante.
 *
 * El teléfono es una pieza del kit de las maquinitas (tools/blender/arcade_kit.py: desk_phone + bocina).
 */
export class DeliveryPhone {
  constructor(game, canvas, uiRoot) {
    this.game = game;
    this.canvas = canvas;
    this.state = 'idle'; // idle → ringing → order (empacando) → idle (cuando sale la moto)
    this.order = null; // { caller, lines: [{ id, qty }], packed: [{ id, key }] }
    this.ringT = 0;
    this.phase = 0;

    // 3D: base + bocina en el escritorio de la compu (se ve solo con el repartidor contratado).
    this.group = new THREE.Group();
    this.group.name = 'DeliveryPhone';
    const base = Assets.kitPiece('desk_phone');
    this.handset = Assets.kitPiece('desk_phone_handset') ?? new THREE.Group();
    if (base) this.group.add(base);
    this.handset.position.set(0, CRADLE.y, CRADLE.z);
    this.group.add(this.handset);
    this.group.position.set(SPOT.x, SPOT.y, SPOT.z);
    this.group.rotation.y = SPOT.ry;
    this.group.traverse((o) => o.isMesh && (o.castShadow = true));
    const desk = game.furniture.items.get('desk')?.object;
    (desk?.userData.body ?? desk)?.add(this.group);
    this.group.visible = false;

    // Botón del HUD mientras suena (y para volver a abrir un pedido pendiente).
    this.btn = document.createElement('button');
    this.btn.type = 'button';
    this.btn.className = 'hud-phone';
    this.btn.hidden = true;
    this.btn.addEventListener('click', () => this.answer());
    uiRoot.appendChild(this.btn);

    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-delivery';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => this._onClick(e));
    uiRoot.appendChild(this.el);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    canvas.addEventListener('pointermove', (e) => this._hit(e) && (canvas.style.cursor = CURSORS.point));
    canvas.addEventListener('click', (e) => this._hit(e) && this.answer());

    game.events.on('market:status', ({ dayOver }) => dayOver && this._cancel());
  }

  get busy() {
    return this.state !== 'idle';
  }

  // ------------------------------------------------------------------ Llamada

  /** Staff lo llama cuando toca un domicilio. Devuelve false si no hay nada que vender (no suena). */
  ring() {
    if (this.busy) return false;
    const lines = this._makeOrder();
    if (!lines.length) return false;
    this.order = { caller: CALLERS[Math.floor(Math.random() * CALLERS.length)], lines, packed: [] };
    this.state = 'ringing';
    this.ringT = CFG.ringFor;
    this._ringSound = 0;
    this._button();
    this.game.hud?.notices?.toast('📞 ¡Suena el teléfono! Es un pedido a domicilio.');
    return true;
  }

  /** 2 a 3 productos de los estantes (1 o 2 de cada uno). A veces piden algo que no tienes. */
  _makeOrder() {
    const inv = this.game.inventory;
    const have = inv.carriedProducts().filter((id) => inv.onShelves(id) > 0 && PRODUCTS_BY_ID[id] && !PRODUCTS_BY_ID[id].prep);
    if (!have.length) return [];
    const pool = [...have].sort(() => Math.random() - 0.5);
    const n = Math.min(pool.length, 2 + Math.floor(Math.random() * 2));
    const lines = pool.slice(0, n).map((id) => ({ id, qty: 1 + (Math.random() < 0.4 ? 1 : 0) }));
    const missing = inv.carriedProducts().filter((id) => inv.onShelves(id) === 0 && !lines.some((l) => l.id === id) && !PRODUCTS_BY_ID[id]?.prep);
    if (missing.length && Math.random() < 0.3) lines.push({ id: missing[Math.floor(Math.random() * missing.length)], qty: 1 });
    return lines;
  }

  answer() {
    if (this.state === 'ringing') {
      this.state = 'order';
      SFX.click();
      this._button();
    }
    if (this.state === 'order') this.open();
  }

  _miss() {
    this.state = 'idle';
    this.order = null;
    this._button();
    this.game.reputation?.add?.(-1, 'delivery_missed');
    this.game.hud?.notices?.toast('📵 Nadie contestó: se perdió el pedido a domicilio.');
  }

  /** Al cerrar el día: el pedido sin mandar se cancela y lo empacado regresa a su estante. */
  _cancel() {
    if (this.state === 'ringing') return this._miss();
    if (this.state !== 'order') return;
    for (const p of this.order.packed) this._untake(p.key);
    this.close();
    this.state = 'idle';
    this.order = null;
    this._button();
    this.game.reputation?.add?.(-1, 'delivery_missed');
    this.game.hud?.notices?.toast('📦 Se canceló el domicilio que no mandaste.');
  }

  // ------------------------------------------------------------------ Caja

  open() {
    this.el.hidden = false;
    this._render();
    this._button();
  }

  close() {
    this.el.hidden = true;
    this._button();
  }

  _packedOf(id) {
    return this.order.packed.filter((p) => p.id === id).length;
  }

  get complete() {
    return this.order.lines.every((l) => this._packedOf(l.id) >= l.qty);
  }

  _total() {
    return this.order.packed.reduce((n, p) => n + (PRODUCTS_BY_ID[p.id]?.price ?? 0), 0);
  }

  _pack(id) {
    const line = this.order.lines.find((l) => l.id === id);
    if (!line || this._packedOf(id) >= line.qty) {
      SFX.error?.();
      this._say(line ? 'Ya va completo.' : 'Eso no lo pidió.');
      return;
    }
    const inv = this.game.inventory;
    const s = inv.sectionsFor(id).find((x) => x.qty > 0);
    if (!s || !inv.take(s.key)) {
      SFX.error?.();
      this._say('Ya no queda en el estante.');
      return;
    }
    this.order.packed.push({ id, key: s.key });
    SFX.pop?.(this.order.packed.length);
    this._render();
  }

  _unpack(i) {
    const [p] = this.order.packed.splice(i, 1);
    if (p) this._untake(p.key);
    SFX.softPop?.(false);
    this._render();
  }

  /** Regresa una unidad a la sección de donde salió. */
  _untake(key) {
    const inv = this.game.inventory;
    const s = inv.sections.get(key);
    if (!s) return;
    inv.loadSection(key, inv.productOf(s), s.qty + 1, false);
    inv._changed(s.furnitureId);
  }

  _send() {
    if (!this.order.packed.length) return;
    const complete = this.complete;
    const tip = complete ? CFG.tip : 0;
    const total = this._total() + CFG.fee + tip;
    const count = this.order.packed.length;
    if (complete) this.game.reputation?.add?.(CFG.rep, 'delivery');
    this.game.staff._sendMoto(total, count, complete ? `🛵 Salió el pedido completo de ${this.order.caller}.` : `🛵 Salió el pedido de ${this.order.caller}, pero incompleto: no habrá propina.`);
    this.close();
    this.state = 'idle';
    this.order = null;
    this._button();
  }

  _say(text) {
    const m = this.el.querySelector('.dl-msg');
    if (!m) return;
    m.textContent = text;
    m.classList.remove('is-shake');
    void m.offsetWidth;
    m.classList.add('is-shake');
  }

  _onClick(e) {
    const t = e.target.closest('[data-pack],[data-unpack],[data-send],[data-close]');
    if (!t) return;
    if (t.dataset.pack) this._pack(t.dataset.pack);
    else if (t.dataset.unpack != null) this._unpack(Number(t.dataset.unpack));
    else if (t.dataset.send != null) this._send();
    else if (t.dataset.close != null) {
      SFX.click();
      this.close();
    }
  }

  _render() {
    const o = this.order;
    if (!o) return;
    const inv = this.game.inventory;
    const icon = (id) => px(CAT_ICON[PRODUCTS_BY_ID[id]?.category] ?? 'box');
    const list = o.lines
      .map((l) => {
        const n = this._packedOf(l.id);
        const done = n >= l.qty;
        return `<li class="${done ? 'is-done' : ''}">${icon(l.id)}<b>${PRODUCTS_BY_ID[l.id].name}</b><span>${n}/${l.qty}</span>${done ? '<em>✓</em>' : ''}</li>`;
      })
      .join('');
    const box = o.packed.length
      ? o.packed.map((p, i) => `<button type="button" class="dl-item" data-unpack="${i}" title="Regresar al estante">${icon(p.id)}</button>`).join('')
      : '<p class="dl-empty">Toca tu mercancía para meterla</p>';
    const stock = inv
      .carriedProducts()
      .filter((id) => PRODUCTS_BY_ID[id] && !PRODUCTS_BY_ID[id].prep)
      .map((id) => {
        const q = inv.onShelves(id);
        const want = o.lines.some((l) => l.id === id);
        return `<button type="button" class="dl-prod${want ? ' is-want' : ''}" data-pack="${id}" ${q ? '' : 'disabled'}>${icon(id)}<b>${PRODUCTS_BY_ID[id].name}</b><small>${q}</small></button>`;
      })
      .join('');
    const complete = this.complete;
    const total = this._total() + CFG.fee + (complete ? CFG.tip : 0);
    this.el.innerHTML = `
      <div class="md-head"><h2>${px('phone')} Pedido de ${o.caller}</h2><button type="button" class="md-close" data-close aria-label="Cerrar">×</button></div>
      <div class="dl-body">
        <div class="dl-left">
          <ul class="dl-list">${list}</ul>
          <div class="dl-box" aria-label="Caja del pedido"><div class="dl-flaps" aria-hidden="true"></div><div class="dl-in">${box}</div></div>
        </div>
        <div class="dl-stock">${stock}</div>
      </div>
      <p class="dl-msg" aria-live="polite"></p>
      <div class="dl-foot">
        <span>Cobras <b>$${formatMoney(total)}</b> <small>(envío $${CFG.fee}${complete ? ` + propina $${CFG.tip}` : ''})</small></span>
        <button type="button" class="os-btn is-primary" data-send ${o.packed.length ? '' : 'disabled'}>${complete ? 'Enviar' : 'Enviar incompleto'}</button>
      </div>`;
  }

  _button() {
    this.btn.hidden = this.state === 'idle' || !this.el.hidden; // con la caja abierta no estorba
    this.btn.classList.toggle('is-ringing', this.state === 'ringing');
    this.btn.innerHTML = `${px('phone')}<span>${this.state === 'ringing' ? 'Contestar' : 'Pedido'}</span>`;
  }

  // ------------------------------------------------------------------ 3D

  hits(e) {
    return this._hit(e);
  }

  _hit(e) {
    const g = this.game;
    if (!this.group.visible || !this.busy) return false;
    if (g.views.current?.id !== 'cashier' || g.computer?.isOpen || g.cameraRig.isMoving) return false;
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, g.cameraRig.camera);
    return this.raycaster.intersectObject(this.group, true).length > 0;
  }

  update(dt) {
    this.group.visible = !!this.game.staff?.has('delivery');
    const h = this.handset;
    if (this.state === 'ringing') {
      this.ringT -= dt;
      this.phase += dt;
      // Timbre de los de antes: 1 s sonando, 2 s callado. La bocina brinca mientras suena.
      const on = this.phase % 3 < 1;
      h.position.y = CRADLE.y + (on ? Math.abs(Math.sin(this.phase * 40)) * 0.012 : 0);
      h.rotation.z = on ? Math.sin(this.phase * 40) * 0.08 : 0;
      if (on && Math.floor(this.phase / 3) !== this._ringSound) {
        this._ringSound = Math.floor(this.phase / 3);
        SFX.phoneRing?.();
      }
      if (this.ringT <= 0) this._miss();
    } else if (this.state === 'order') {
      h.position.set(0.12, CRADLE.y + 0.03, CRADLE.z + 0.06); // descolgada a un lado
      h.rotation.set(0, 0.5, 0.2);
    } else {
      h.position.set(0, CRADLE.y, CRADLE.z);
      h.rotation.set(0, 0, 0);
    }
  }
}
