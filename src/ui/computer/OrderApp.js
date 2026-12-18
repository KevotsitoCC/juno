import { osIcon, px } from './osIcons.js';
import { PRODUCTS, CATEGORIES, STORAGE_TYPES } from '../../data/products.js';
import { ECONOMY_CONFIG } from '../../data/gameConfig.js';
import { ORDER_SUPPLIERS, SUPPLIERS_BY_ID, supplierUnitCost } from '../../data/suppliers.js';
import { formatMoney } from '../../data/money.js';
import { ProductViewer } from './ProductViewer.js';
import { inSupplierCatalog, CATALOG } from '../../data/catalog.js';

const CAT_ICON = { meat: 'cat_meat', dairy: 'cat_dairy', produce: 'cat_produce', canned: 'cat_canned', candy: 'cat_candy', chips: 'cat_chips', drinks: 'cat_drinks', hot: 'fire' }; // iconos pixelados (antes emojis)

/**
 * App "Mayorista" de la computadora (Etapa 16; antes era el panel "Pedir mercancía" de Mercado).
 *  - Izquierda: lista de productos (nombre, cuánto ganas y cuántos te quedan). Clic = verlo.
 *  - Derecha: el producto girando en 3D, cuánto cuesta, en cuánto lo vendes, cuántos tienes y + / −.
 *  - Abajo: proveedor, límite del día, total y comprar. El pedido llega en cajas afuera de la tienda.
 */
export class OrderApp {
  constructor(game) {
    this.game = game;
    this.packs = new Map(); // productId → paquetes
    this.supplierId = ORDER_SUPPLIERS[0].id;
    this.category = 'all';
    const list = PRODUCTS.filter((p) => !p.noStock);
    this.selected = list[0]?.id;
    this.viewer = new ProductViewer();

    this.el = document.createElement('div');
    this.el.className = 'oa';
    this.el.innerHTML = `
      <div class="oa-cats" role="tablist">
        <button type="button" data-cat="all">Todo</button>
        ${Object.entries(CATEGORIES).filter(([c]) => list.some((p) => p.category === c)).map(([c, label]) => `<button type="button" data-cat="${c}">${label}</button>`).join('')}
      </div>
      <div class="oa-main">
        <ul class="oa-list" role="listbox"></ul>
        <aside class="oa-detail">
          <div class="oa-view"></div>
          <h3 class="oa-name"></h3>
          <p class="oa-unit"></p>
          <dl class="oa-nums">
            <div><dt>Te cuesta</dt><dd class="oa-cost"></dd></div>
            <div><dt>Lo vendes</dt><dd class="oa-price"></dd></div>
            <div class="is-win"><dt>Ganas</dt><dd class="oa-profit"></dd></div>
          </dl>
          <p class="oa-have"><span class="oa-shelf" title="En estantes"></span><span class="oa-back" title="En bodega"></span><span class="oa-where"></span></p>
          <div class="oa-step"><button type="button" data-step="-1" aria-label="Menos">−</button><span class="oa-n">0</span><button type="button" data-step="1" aria-label="Más">+</button></div>
        </aside>
      </div>
      <footer class="oa-foot">
        <div class="oa-sup" role="radiogroup" aria-label="Proveedor">
          ${ORDER_SUPPLIERS.map((s) => `<button type="button" data-sup="${s.id}" title="${s.note}"><b>${s.name}</b><small class="oa-when"></small></button>`).join('')}
          <button type="button" class="oa-repeat" title="Pone en tu pedido lo mismo que pediste el último día"><b>${px('receipt')} Repetir pedido de ayer</b><small></small></button>
        </div>
        <div class="oa-limit" title="El mayorista te fía más unidades cuando tu tienda tiene mejor reputación."><i><s></s></i><span></span></div>
        <div class="oa-buyrow"><span class="oa-total">$0</span><button type="button" class="os-btn is-primary oa-buy">Comprar</button></div>
      </footer>`;
    this.listEl = this.el.querySelector('.oa-list');
    this.detail = this.el.querySelector('.oa-detail');
    this.el.querySelector('.oa-view').appendChild(this.viewer.el);
    this.listEl.innerHTML = list
      .map(
        (p) => `<li class="oa-row" role="option" data-id="${p.id}" data-cat="${p.category}" tabindex="0">
          <i>${px(CAT_ICON[p.category] ?? 'box')}</i><b>${p.name}</b><em class="oa-rprofit"></em><span class="oa-rstock"></span><span class="oa-rn"></span>
        </li>`,
      )
      .join('');

    this.el.querySelector('.oa-cats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      this.category = b.dataset.cat;
      const first = [...this.listEl.children].find((r) => this.category === 'all' || r.dataset.cat === this.category);
      if (first && !this._visible(this.selected)) this.selected = first.dataset.id;
      this.refresh();
    });
    const pick = (e) => {
      const row = e.target.closest('[data-id]');
      if (!row) return;
      this.selected = row.dataset.id;
      this.refresh();
      game.events.emit('order:changed', { lines: this._lines() });
    };
    this.listEl.addEventListener('click', pick);
    this.listEl.addEventListener('keydown', (e) => e.key === 'Enter' && pick(e));
    this.el.querySelector('.oa-sup').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sup]');
      if (!b) return;
      this.supplierId = b.dataset.sup;
      this.refresh();
    });
    this.detail.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-step]');
      if (!btn || !this.selected) return;
      const id = this.selected;
      const n = Math.max(0, Math.min(ECONOMY_CONFIG.maxPacksPerLine, (this.packs.get(id) ?? 0) + Number(btn.dataset.step)));
      this.packs.set(id, n);
      this.refresh();
      game.events.emit('order:changed', { lines: this._lines() });
    });
    this.el.querySelector('.oa-buy').addEventListener('click', () => this._buy());
    this.el.querySelector('.oa-repeat').addEventListener('click', () => this.repeatLast());
    for (const ev of ['wallet:changed', 'inventory:changed', 'prices:changed', 'supplier:changed', 'progress:changed']) game.events.on(ev, () => this.el.isConnected && this.refresh());
  }

  _visible(id) {
    const p = PRODUCTS.find((x) => x.id === id);
    return !!p && this._unlocked(p) && (this.category === 'all' || p.category === this.category);
  }

  /**
   * Etapa 20: sopas, pizza y hot dog salen hasta que compras su aparato.
   * Etapa 20.2: el Mayorista solo vende los productos base; los demás los trae el agente de productos.
   */
  _unlocked(p) {
    return inSupplierCatalog(p.id) && (this.game.progress?.canPrepare(p) ?? true);
  }

  _lines() {
    return [...this.packs].filter(([, n]) => n > 0).map(([productId, packs]) => ({ productId, packs }));
  }

  /** Lo que hay en estantes (null si no se acomoda en ningún mueble que tengas). */
  _onShelf(id, carried) {
    const p = PRODUCTS.find((x) => x.id === id);
    if (p.storage === 'prep') return null;
    return carried.has(id) ? this.game.inventory.onShelves(id) : null;
  }

  refresh() {
    const { inventory, wallet, supplier } = this.game;
    const sup = SUPPLIERS_BY_ID[this.supplierId];
    this.el.querySelectorAll('[data-cat]').forEach((b) => b.tagName === 'BUTTON' && b.classList.toggle('is-on', b.dataset.cat === this.category));
    this.el.querySelectorAll('[data-sup]').forEach((b) => b.classList.toggle('is-on', b.dataset.sup === this.supplierId));
    const carried = new Set(inventory.carriedProducts());

    for (const row of this.listEl.children) {
      const id = row.dataset.id;
      const p = PRODUCTS.find((x) => x.id === id);
      row.hidden = !this._unlocked(p) || (this.category !== 'all' && row.dataset.cat !== this.category);
      const profit = p.price - supplierUnitCost(p, sup);
      const pr = row.querySelector('.oa-rprofit');
      pr.textContent = `${profit >= 0 ? '+' : '−'}$${formatMoney(Math.abs(profit))}`;
      pr.classList.toggle('is-loss', profit < 0);
      const shelf = this._onShelf(id, carried);
      row.querySelector('.oa-rstock').textContent = `${(shelf ?? 0) + inventory.inBackstock(id)}`;
      const n = this.packs.get(id) ?? 0;
      row.querySelector('.oa-rn').textContent = n ? `×${n * ECONOMY_CONFIG.packSize}` : '';
      row.classList.toggle('is-picked', n > 0);
      row.classList.toggle('is-out', shelf === 0);
      row.classList.toggle('is-sel', id === this.selected);
      row.setAttribute('aria-selected', String(id === this.selected));
    }

    // Ficha del producto elegido (si quedó escondido, el primero que se ve).
    if (!this._visible(this.selected)) this.selected = [...this.listEl.children].find((r) => !r.hidden)?.dataset.id;
    const p = PRODUCTS.find((x) => x.id === this.selected);
    this.detail.hidden = !p;
    if (p) {
      const cost = supplierUnitCost(p, sup);
      const profit = p.price - cost;
      this.detail.querySelector('.oa-name').textContent = p.name;
      this.detail.querySelector('.oa-unit').textContent = p.unit ?? '';
      this.detail.querySelector('.oa-cost').textContent = `$${formatMoney(cost)}`;
      this.detail.querySelector('.oa-price').textContent = `$${formatMoney(p.price)}`;
      const pr = this.detail.querySelector('.oa-profit');
      pr.textContent = `${profit >= 0 ? '+' : '−'}$${formatMoney(Math.abs(profit))}`;
      pr.parentElement.classList.toggle('is-loss', profit < 0);
      const shelf = this._onShelf(p.id, carried);
      const shelfEl = this.detail.querySelector('.oa-shelf');
      shelfEl.textContent = shelf === null ? '' : `${shelf}`;
      shelfEl.classList.toggle('is-out', shelf === 0);
      this.detail.querySelector('.oa-back').textContent = `${inventory.inBackstock(p.id)}`;
      this.detail.querySelector('.oa-where').textContent = STORAGE_TYPES[p.storage]?.label ?? '';
      const n = this.packs.get(p.id) ?? 0;
      this.detail.querySelector('.oa-n').textContent = n ? `${n} × ${ECONOMY_CONFIG.packSize}` : '0';
      this.detail.classList.toggle('is-picked', n > 0);
      this.viewer.show(p.id, osIcon(CAT_ICON[p.category] ?? 'box'));
    }

    const total = supplier.quote(this._lines(), this.supplierId);
    const units = supplier.unitsOf(this._lines());
    const left = supplier.remainingToday;
    const over = units > left;
    const limit = this.el.querySelector('.oa-limit');
    limit.querySelector('s').style.width = `${Math.min(100, (units / Math.max(1, left)) * 100)}%`;
    limit.querySelector('span').textContent = `${units} / ${left} unidades hoy`;
    limit.classList.toggle('is-over', over);
    this.el.querySelector('.oa-total').textContent = `$${formatMoney(total)}`;
    const buy = this.el.querySelector('.oa-buy');
    buy.disabled = !total || !wallet.canAfford(total) || over;
    const today = supplier.welcomeOrder || sup.delivery === 'now';
    buy.textContent = over ? 'Pasa tu límite' : total && !wallet.canAfford(total) ? 'No alcanza' : today ? 'Comprar (llega hoy)' : 'Comprar (llega mañana)';
    this.el.querySelectorAll('.oa-when').forEach((s) => (s.innerHTML = supplier.welcomeOrder ? `${px('gift')} hoy llega al momento (bienvenida del día 1)` : `${px('moon')} llega mañana al empezar el día`));
    const rep = this.el.querySelector('.oa-repeat');
    const last = this._repeatable();
    rep.disabled = !last.length;
    rep.querySelector('small').textContent = last.length ? `${last.reduce((n, l) => n + l.packs, 0)} paquetes · $${formatMoney(supplier.quote(last, this.supplierId))}` : 'Aún no has pedido nada';
  }

  /**
   * Tutorial (Etapa 20): completa el pedido con N paquetes de cada producto que va en los muebles que ya
   * tienes (colocados, en cajas o en el inventario). Lo que el jugador ya puso no se toca.
   * Feedback 2026-12-16: los muebles llegan con sus lugares libres, así que se usan los productos de cada
   * mueble del catálogo (los mismos con los que se calcula el dinero inicial).
   */
  prefill(packs, supplierId) {
    const ids = new Set();
    for (const item of CATALOG) if (item.products && this.game.progress?.count(item.id) > 0) for (const pid of item.products[0] ?? []) ids.add(pid);
    for (const id of ids) if (inSupplierCatalog(id) && !this.packs.get(id)) this.packs.set(id, packs);
    if (supplierId) this.supplierId = supplierId;
    if (this.el.isConnected) this.refresh();
  }

  /** Lo de tu último pedido que todavía puedes pedir aquí. */
  _repeatable() {
    return this.game.supplier.lastOrder.filter((l) => {
      const p = PRODUCTS.find((x) => x.id === l.productId);
      return p && this._unlocked(p);
    });
  }

  /** Feedback 2026-12-18: "Repetir pedido de ayer" pone en el pedido lo mismo que pediste el último día. */
  repeatLast() {
    const last = this._repeatable();
    if (!last.length) return;
    this.packs.clear();
    for (const l of last) this.packs.set(l.productId, Math.min(ECONOMY_CONFIG.maxPacksPerLine, l.packs));
    this.category = 'all';
    this.selected = last[0].productId;
    this.refresh();
    this.game.events.emit('order:changed', { lines: this._lines() });
  }

  _buy() {
    if (!this.game.supplier.order(this._lines(), this.supplierId)) return;
    this.packs.clear();
    this.refresh();
    this.onBought?.();
  }
}
