import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { STAFF_CONFIG } from '../data/gameConfig.js';
import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';
import { CURSORS } from '../ui/cursors.js';
import { px } from '../ui/computer/osIcons.js';
import { makeProductThumbs, productThumb } from '../ui/productThumbs.js';
import { hudZoom } from '../ui/hudScale.js';

const CFG = STAFF_CONFIG.delivery;
const CAT_ICON = { meat: 'cat_meat', dairy: 'cat_dairy', produce: 'cat_produce', canned: 'cat_canned', candy: 'cat_candy', chips: 'cat_chips', drinks: 'cat_drinks', hot: 'fire' };
const SPOT = { x: -0.37, y: 0.95, z: 0.17, ry: 0.35 }; // esquina izquierda del escritorio, frente al cajero
const CRADLE = { y: 0.128, z: -0.035 }; // donde descansa la bocina (sobre los cuernos de la horquilla)
// Lugares de la mesa (en %, a la izquierda de la caja y abajo); a cada pieza le toca uno, revuelto.
const SPOTS = [
  [3, 6], [17, 4], [31, 7], [45, 4], [59, 6], [4, 32], [18, 35], [32, 31], [46, 34], [3, 60], [17, 63], [31, 59], [45, 62],
];
const CALLERS = ['Doña Lupe', 'Don Toño', 'La señora Mari', 'El vecino Beto', 'Doña Chela', 'El profe Luis', 'Sra. Gaby'];

/**
 * Domicilio por teléfono (rep 40, roadmap 2026-12-18). Con el repartidor (Staff 'delivery') contratado:
 *
 *  1. Suena el teléfono del escritorio (cada STAFF_CONFIG.delivery.every): la bocina brinca, timbra y sale
 *     el botón "Contestar". Si nadie contesta en ringFor segundos, se pierde el pedido (−rep).
 *  2. Al contestar se abre la mesa de empaque: la nota del pedido, la caja de cartón abierta y muchos productos
 *     revueltos (lo que pidió y cosas que no). Se ARRASTRAN a la caja solo los que pidió (salen del estante);
 *     lo demás rebota. Sacar algo de la caja lo regresa a la mesa y al estante. Un toque también mete o saca.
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
    this.el.addEventListener('pointerdown', (e) => this._onDown(e));
    this.el.addEventListener('pointermove', (e) => this._onMove(e));
    this.el.addEventListener('pointerup', (e) => this._onUp(e));
    this.el.addEventListener('pointercancel', (e) => this._onUp(e));
    this.drag = null;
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
    this.order = { caller: CALLERS[Math.floor(Math.random() * CALLERS.length)], lines, items: null };
    this.state = 'ringing';
    this.ringT = CFG.ringFor;
    this.phase = 0;
    this._ringSound = -1;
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

  /**
   * La mesa de empaque: lo pedido (lo que hay en los estantes) revuelto con otras cosas que no pidieron.
   * Cada cosa es UNA pieza con su lugar en la mesa (x, y en %, y un girito). Sale del estante al meterla a la caja.
   */
  _layTable() {
    const o = this.order;
    const inv = this.game.inventory;
    const items = [];
    for (const l of o.lines) {
      const n = Math.min(l.qty, inv.onShelves(l.id));
      for (let k = 0; k < n; k++) items.push({ id: l.id, wanted: true });
    }
    const asked = new Set(o.lines.map((l) => l.id));
    const others = Object.values(PRODUCTS_BY_ID)
      .filter((p) => !asked.has(p.id) && !p.prep && !p.noStock && Assets.hasProduct(p.model ?? p.id))
      .sort(() => Math.random() - 0.5);
    const extra = Math.max(6, SPOTS.length - items.length - 1);
    for (const p of others.slice(0, extra)) items.push({ id: p.id, wanted: false });
    const spots = [...SPOTS].sort(() => Math.random() - 0.5);
    o.items = items.map((it, i) => {
      const s = spots[i % spots.length];
      return { ...it, uid: i, packed: false, key: null, x: s[0] + (Math.random() - 0.5) * 4, y: s[1] + (Math.random() - 0.5) * 5, rot: (Math.random() - 0.5) * 24 };
    });
    makeProductThumbs(o.items.map((it) => it.id));
  }

  answer() {
    if (this.state === 'ringing') {
      this.state = 'order';
      SFX.click();
      this._layTable();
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
    for (const it of this.order.items ?? []) if (it.packed) this._untake(it.key);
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

  get packed() {
    return (this.order?.items ?? []).filter((it) => it.packed);
  }

  _packedOf(id) {
    return this.packed.filter((it) => it.id === id).length;
  }

  get complete() {
    return this.order.lines.every((l) => this._packedOf(l.id) >= l.qty);
  }

  _total() {
    return this.packed.reduce((n, it) => n + (PRODUCTS_BY_ID[it.id]?.price ?? 0), 0);
  }

  /** Mete una pieza a la caja. Devuelve false (y avisa) si no va. */
  _pack(it) {
    const line = this.order.lines.find((l) => l.id === it.id);
    if (!line) {
      SFX.error?.();
      this._say(`${PRODUCTS_BY_ID[it.id].name}: eso no lo pidió.`);
      return false;
    }
    if (this._packedOf(it.id) >= line.qty) {
      SFX.error?.();
      this._say('De eso ya va completo.');
      return false;
    }
    const inv = this.game.inventory;
    const s = inv.sectionsFor(it.id).find((x) => x.qty > 0);
    if (!s || !inv.take(s.key)) {
      SFX.error?.();
      this._say('Ya no queda en el estante.');
      return false;
    }
    it.packed = true;
    it.key = s.key;
    it.boxRot = (Math.random() - 0.5) * 16;
    SFX.pop?.(this.packed.length + 2);
    return true;
  }

  _unpack(it) {
    if (!it.packed) return;
    this._untake(it.key);
    it.packed = false;
    it.key = null;
    SFX.softPop?.(false);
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
    if (!this.packed.length) return;
    const complete = this.complete;
    const tip = complete ? CFG.tip : 0;
    const total = this._total() + CFG.fee + tip;
    const count = this.packed.length;
    if (complete) this.game.reputation?.add?.(CFG.rep, 'delivery');
    SFX.whoosh?.();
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
    const t = e.target.closest('[data-send],[data-close]');
    if (!t) return;
    if (t.dataset.send != null) this._send();
    else {
      SFX.click();
      this.close();
    }
  }

  // ------------------------------------------------------------------ Arrastrar a la caja

  /**
   * Arrastrar con el dedo o el mouse: lo que sueltas sobre la caja se mete (si lo pidieron); lo que sacas
   * de la caja regresa a la mesa (y al estante). Un toque sin arrastrar hace lo mismo (mete o saca).
   */
  _onDown(e) {
    const el = e.target.closest('.dl-it');
    if (!el || this.drag) return;
    e.preventDefault();
    const it = this.order.items[Number(el.dataset.uid)];
    const r = el.getBoundingClientRect();
    this.drag = { it, el, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, id: e.pointerId };
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('is-held');
  }

  _onMove(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const mx = e.clientX - d.x0;
    const my = e.clientY - d.y0;
    if (!d.moved && Math.hypot(mx, my) < 6) return;
    if (!d.moved) SFX.swish?.(0.015);
    d.moved = true;
    d.el.style.translate = `${mx / hudZoom()}px ${my / hudZoom()}px`;
    this.el.querySelector('.dl-box')?.classList.toggle('is-over', this._overBox(e));
  }

  _onUp(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    const over = d.moved ? this._overBox(e) : !d.it.packed; // un toque: mete lo de la mesa, saca lo de la caja
    let bounce = false;
    if (over && !d.it.packed) bounce = !this._pack(d.it);
    else if (!over && d.it.packed) this._unpack(d.it);
    if (bounce) {
      // Rebota a su lugar en la mesa, para que se note que no va.
      d.el.classList.remove('is-held');
      d.el.classList.add('is-no');
      d.el.style.translate = '';
      setTimeout(() => this._render(), 380);
      return;
    }
    this._render();
  }

  _overBox(e) {
    const b = this.el.querySelector('.dl-box')?.getBoundingClientRect();
    return !!b && e.clientX > b.left - 10 && e.clientX < b.right + 10 && e.clientY > b.top - 30 && e.clientY < b.bottom + 10;
  }

  _render() {
    const o = this.order;
    if (!o?.items) return;
    const name = (id) => PRODUCTS_BY_ID[id]?.name ?? id;
    const pic = (id) => {
      const src = productThumb(id);
      return src ? `<img src="${src}" alt="" draggable="false">` : `<i>${px(CAT_ICON[PRODUCTS_BY_ID[id]?.category] ?? 'box')}</i>`;
    };
    const inv = this.game.inventory;
    const note = o.lines
      .map((l) => {
        const n = this._packedOf(l.id);
        const out = inv.onShelves(l.id) + n < l.qty; // no alcanza lo del estante
        const done = n >= l.qty;
        return `<li class="${done ? 'is-done' : ''}${out && !done ? ' is-out' : ''}"><span class="dl-chk">${done ? '✓' : ''}</span><b>${l.qty} ${name(l.id)}</b>${out && !done ? '<small>agotado</small>' : `<small>${n}/${l.qty}</small>`}</li>`;
      })
      .join('');
    const table = o.items
      .filter((it) => !it.packed)
      .map((it) => `<button type="button" class="dl-it" data-uid="${it.uid}" style="left:${it.x}%;top:${it.y}%;--r:${it.rot}deg" aria-label="${name(it.id)}">${pic(it.id)}<span>${name(it.id)}</span></button>`)
      .join('');
    const inBox = this.packed
      .map((it) => `<button type="button" class="dl-it is-in" data-uid="${it.uid}" style="--r:${it.boxRot}deg" aria-label="Sacar ${name(it.id)}">${pic(it.id)}</button>`)
      .join('');
    const complete = this.complete;
    const total = this._total() + CFG.fee + (complete ? CFG.tip : 0);
    const n = this.packed.length;
    this.el.innerHTML = `
      <header class="dl-head">
        <span class="dl-tel">${px('phone')}</span>
        <div><h2>Pedido a domicilio</h2><p>Arrastra a la caja solo lo que pidió ${o.caller}.</p></div>
        <button type="button" class="md-close" data-close aria-label="Cerrar">×</button>
      </header>
      <div class="dl-main">
        <aside class="dl-note"><i class="dl-tape" aria-hidden="true"></i>
          <p class="dl-who">${o.caller}</p>
          <ul>${note}</ul>
          <p class="dl-sum">Productos <b>$${formatMoney(this._total())}</b><br>Envío <b>$${CFG.fee}</b>${complete ? `<br>Propina <b>$${CFG.tip}</b>` : ''}</p>
        </aside>
        <div class="dl-table">
          ${table}
          <div class="dl-box${complete ? ' is-full' : ''}" aria-label="Caja del pedido">
            <div class="dl-box-back"></div>
            <div class="dl-box-in">${inBox}</div>
            <div class="dl-box-front"><span>JUNO</span><small>${n ? `${n} en la caja` : 'Suéltalo aquí'}</small></div>
            <i class="dl-flap is-l"></i><i class="dl-flap is-r"></i>
          </div>
        </div>
      </div>
      <footer class="dl-foot">
        <p class="dl-msg" aria-live="polite"></p>
        <button type="button" class="dl-send${complete ? ' is-ok' : ''}" data-send ${n ? '' : 'disabled'}>${px('order')}<span>${complete ? 'Enviar' : 'Enviar incompleto'}</span><b>$${formatMoney(total)}</b></button>
      </footer>`;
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
      // Timbre de los de antes: 1.6 s sonando, 2.4 s callado. La bocina brinca mientras suena.
      const on = this.phase % 4 < 1.6;
      h.position.y = CRADLE.y + (on ? Math.abs(Math.sin(this.phase * 40)) * 0.012 : 0);
      h.rotation.z = on ? Math.sin(this.phase * 40) * 0.08 : 0;
      if (on && Math.floor(this.phase / 4) !== this._ringSound) {
        this._ringSound = Math.floor(this.phase / 4);
        SFX.phoneRing?.(1.6);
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
