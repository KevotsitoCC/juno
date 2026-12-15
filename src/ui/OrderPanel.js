import { PRODUCTS, CATEGORIES } from '../data/products.js';
import { ECONOMY_CONFIG } from '../data/gameConfig.js';
import { SUPPLIERS, SUPPLIERS_BY_ID, supplierUnitCost } from '../data/suppliers.js';
import { formatMoney } from '../data/money.js';

/**
 * Pedido al proveedor (vista Mercado → "Pedir mercancía").
 * Se elige proveedor (precio y tiempo de entrega) y se pide por paquete.
 * Cada fila muestra costo con ese proveedor, precio de venta, ganancia por unidad
 * y cuánto hay en estantes y en bodega para decidir qué falta.
 */
export class OrderPanel {
  constructor(mount, game) {
    this.game = game;
    this.packs = new Map(); // productId → paquetes
    this.supplierId = SUPPLIERS[0].id;
    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-order';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Pedido al proveedor');
    this.el.innerHTML = `
      <header class="md-head">
        <h2>Pedido al proveedor</h2>
        <button type="button" class="md-close" aria-label="Cerrar">×</button>
      </header>
      <div class="od-suppliers" role="tablist">
        ${SUPPLIERS.map((s) => `<button type="button" role="tab" data-supplier="${s.id}"><b>${s.name}</b><span>${s.note}</span></button>`).join('')}
      </div>
      <p class="md-sub">Paquetes de ${ECONOMY_CONFIG.packSize} unidades. Llegan en cajas afuera de la tienda: haz clic en ellas para meterlas a la bodega.</p>
      <div class="md-scroll"><table class="od-table">
        <thead><tr><th>Producto</th><th>Costo</th><th>Precio</th><th>Ganancia</th><th>Estantes</th><th>Bodega</th><th>Paquetes</th></tr></thead>
        <tbody></tbody>
      </table></div>
      <footer class="md-foot">
        <div class="od-sum"><span>Total</span><strong class="od-total">$0</strong><span class="od-money"></span></div>
        <div class="od-limit" title="El mayorista te vende más cuando tu tienda tiene mejor reputación."></div>
        <button type="button" class="hud-action od-clear">Limpiar</button>
        <button type="button" class="hud-action is-primary od-buy">Comprar</button>
      </footer>
    `;
    mount.appendChild(this.el);
    this.tbody = this.el.querySelector('tbody');
    this._build();

    this.el.querySelector('.md-close').addEventListener('click', () => this.close());
    this.el.querySelector('.od-suppliers').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-supplier]');
      if (!btn) return;
      this.supplierId = btn.dataset.supplier;
      this._refresh();
    });
    this.el.querySelector('.od-clear').addEventListener('click', () => {
      this.packs.clear();
      this._refresh();
    });
    this.el.querySelector('.od-buy').addEventListener('click', () => this._buy());
    this.tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-step]');
      if (!btn) return;
      const id = btn.closest('tr').dataset.id;
      const n = Math.max(0, Math.min(ECONOMY_CONFIG.maxPacksPerLine, (this.packs.get(id) ?? 0) + Number(btn.dataset.step)));
      this.packs.set(id, n);
      this._refresh();
    });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && !this.el.hidden && this.close());
    for (const ev of ['wallet:changed', 'inventory:changed', 'prices:changed']) game.events.on(ev, () => !this.el.hidden && this._refresh());
    game.events.on('view:changed', () => this.close());
  }

  open() {
    this.el.hidden = false;
    this._refresh();
  }

  close() {
    this.el.hidden = true;
  }

  toggle() {
    if (this.el.hidden) this.open();
    else this.close();
  }

  /** Filas por categoría. El café no se pide: sale de la cafetera. */
  _build() {
    const rows = [];
    for (const [cat, label] of Object.entries(CATEGORIES)) {
      const products = PRODUCTS.filter((p) => p.category === cat && !p.noStock);
      if (!products.length) continue;
      rows.push(`<tr class="od-cat"><th colspan="7">${label}</th></tr>`);
      for (const p of products) {
        rows.push(`<tr data-id="${p.id}">
          <td>${p.name}</td><td class="od-cost"></td><td class="od-price"></td><td class="od-profit"></td>
          <td class="od-shelf"></td><td class="od-back"></td>
          <td class="od-qty"><button type="button" data-step="-1" aria-label="Menos">−</button><span>0</span><button type="button" data-step="1" aria-label="Más">+</button></td>
        </tr>`);
      }
    }
    this.tbody.innerHTML = rows.join('');
  }

  _lines() {
    return [...this.packs].filter(([, n]) => n > 0).map(([productId, packs]) => ({ productId, packs }));
  }

  _refresh() {
    const { inventory, wallet, supplier } = this.game;
    const sup = SUPPLIERS_BY_ID[this.supplierId];
    this.el.querySelectorAll('[data-supplier]').forEach((b) => {
      const on = b.dataset.supplier === this.supplierId;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const carried = new Set(inventory.carriedProducts());
    for (const tr of this.tbody.querySelectorAll('tr[data-id]')) {
      const id = tr.dataset.id;
      const p = PRODUCTS.find((x) => x.id === id);
      const cost = supplierUnitCost(p, sup);
      tr.querySelector('.od-cost').textContent = formatMoney(cost);
      tr.querySelector('.od-price').textContent = formatMoney(p.price);
      const profit = p.price - cost;
      tr.querySelector('.od-profit').textContent = `${profit >= 0 ? '+' : '−'}${formatMoney(Math.abs(profit))}`;
      tr.querySelector('.od-profit').classList.toggle('is-loss', profit < 0);
      const shelfEl = tr.querySelector('.od-shelf');
      const isPrep = p.storage === 'prep';
      const shelf = isPrep ? inventory.inBackstock(id) : inventory.onShelves(id);
      shelfEl.textContent = isPrep ? '—' : carried.has(id) ? String(shelf) : '—';
      shelfEl.classList.toggle('is-out', !isPrep && carried.has(id) && shelf === 0);
      tr.querySelector('.od-back').textContent = String(inventory.inBackstock(id));
      tr.querySelector('.od-qty span').textContent = String(this.packs.get(id) ?? 0);
      tr.classList.toggle('is-picked', (this.packs.get(id) ?? 0) > 0);
    }
    const total = supplier.quote(this._lines(), this.supplierId);
    this.el.querySelector('.od-total').textContent = formatMoney(total);
    this.el.querySelector('.od-money').textContent = `Tienes ${formatMoney(wallet.money)}`;
    const buy = this.el.querySelector('.od-buy');
    const units = supplier.unitsOf(this._lines());
    const left = supplier.remainingToday;
    const over = units > left;
    const limitEl = this.el.querySelector('.od-limit');
    limitEl.textContent = units ? `Llevas ${units} de ${left} unidades que el mayorista te fía hoy (límite ${supplier.dailyLimit}, sube con tu reputación)` : `El mayorista te fía hasta ${left} unidades más hoy (límite ${supplier.dailyLimit}, sube con tu reputación)`;
    limitEl.classList.toggle('is-over', over);
    buy.disabled = !total || !wallet.canAfford(total) || over;
    buy.textContent = over ? 'Pasa tu límite de hoy' : total && !wallet.canAfford(total) ? 'No alcanza' : sup.delivery === 'now' ? 'Comprar' : 'Comprar (llega mañana)';
  }

  _buy() {
    if (!this.game.supplier.order(this._lines(), this.supplierId)) return;
    this.packs.clear();
    this.close();
  }
}
