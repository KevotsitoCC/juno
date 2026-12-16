import { PRODUCTS_BY_ID, maxPrice } from '../data/products.js';
import { formatMoney } from '../data/money.js';
import { furnitureName } from '../data/furnitureLabels.js';

/**
 * Ficha de un mueble en la vista Manage (clic en el mueble):
 * cada sección con su producto, existencias, costo, precio y ganancia,
 * botones para reponer desde la bodega, cambiar el producto o su precio de venta,
 * y mover o girar el mueble (modo construcción, con el mercado cerrado).
 * Solo se ofrecen productos que van en ese mueble (la leche, en refrigerador).
 */
export class ShelfPanel {
  constructor(mount, game) {
    this.game = game;
    this.furnitureId = null;
    this.el = document.createElement('section');
    this.el.className = 'hud-shelf';
    this.el.hidden = true;
    this.el.innerHTML = `
      <header class="md-head"><h2 class="sp-title"></h2><button type="button" class="md-close" aria-label="Cerrar">×</button></header>
      <div class="sp-build">
        <button type="button" class="hud-action sp-move">Mover</button>
        <button type="button" class="hud-action sp-rotate">Girar 90°</button>
        <button type="button" class="hud-action sp-store" title="Lo quita de la tienda y lo regresa a tu inventario (la mercancía vuelve a la bodega).">Guardar</button>
        <p class="sp-build-note"></p>
      </div>
      <div class="sp-list"></div>
      <footer class="sp-foot"><button type="button" class="hud-action is-primary sp-all">Reponer todo el mueble</button></footer>
    `;
    mount.appendChild(this.el);
    this.list = this.el.querySelector('.sp-list');

    this.el.querySelector('.md-close').addEventListener('click', () => game.stockInput.select(null));
    this.el.querySelector('.sp-all').addEventListener('click', () => this._restockAll());
    this.el.querySelector('.sp-move').addEventListener('click', () =>
      game.buildMode.active?.id === this.furnitureId ? game.buildMode.cancel() : game.buildMode.start(this.furnitureId),
    );
    this.el.querySelector('.sp-rotate').addEventListener('click', () => game.buildMode.rotate(this.furnitureId));
    // Etapa 21: regresar el mueble a la barra del Plano.
    this.el.querySelector('.sp-store').addEventListener('click', () => {
      const reason = game.buildMode.blockedReason();
      if (reason) return game.hud.notices.toast(reason);
      if (game.buildMode.active) game.buildMode.cancel();
      game.progress.storeFurniture(this.furnitureId);
    });
    game.events.on('build:changed', () => this._renderBuild());
    game.events.on('market:status', () => this._renderBuild());
    game.events.on('customers:count', () => this._renderBuild());
    game.events.on('prices:changed', () => this.furnitureId && this._render());
    this.list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-restock]');
      if (btn) return this._report(game.inventory.restock(btn.dataset.restock));
      const price = e.target.closest('[data-price-step]');
      if (price) game.pricing.step(price.dataset.product, Number(price.dataset.priceStep));
      const reset = e.target.closest('[data-price-reset]');
      if (reset) game.pricing.reset(reset.dataset.priceReset);
    });
    this.list.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-section]');
      if (!sel) return;
      game.inventory.setProduct(sel.dataset.section, sel.value);
      sel.blur();
      this._render();
    });

    game.events.on('manage:select', ({ furnitureId }) => {
      this.furnitureId = furnitureId;
      this._render();
    });
    game.events.on('inventory:changed', () => this.furnitureId && this._render());
  }

  _renderBuild() {
    const { buildMode } = this.game;
    const id = this.furnitureId;
    const box = this.el.querySelector('.sp-build');
    if (!buildMode || !id) return;
    const movable = buildMode.isMovable(id);
    box.hidden = !movable;
    if (!movable) return;
    const active = buildMode.active?.id === id;
    const blocked = buildMode.blockedReason();
    const move = this.el.querySelector('.sp-move');
    move.textContent = active ? 'Cancelar' : 'Mover';
    move.disabled = !active && !!blocked;
    this.el.querySelector('.sp-rotate').disabled = !!blocked;
    this.el.querySelector('.sp-store').disabled = !!blocked || active;
    this.el.querySelector('.sp-build-note').textContent = active
      ? (buildMode.active.valid ? 'Mueve el cursor por la tienda y haz clic para dejarlo. R gira · Esc cancela.' : buildMode.active.reason)
      : blocked ?? '';
    this.el.querySelector('.sp-build-note').classList.toggle('is-bad', active && !buildMode.active.valid);
  }

  _restockAll() {
    this._report(this.game.inventory.restockFurniture(this.furnitureId));
  }

  _report(moved) {
    if (!moved) this.game.hud.notices.toast('No hay de ese producto en la bodega. Pídelo al proveedor en la vista Mercado.');
  }

  _render() {
    const { inventory, furniture } = this.game;
    const item = furniture.items.get(this.furnitureId);
    this.el.hidden = !item;
    if (!item) return;
    this.el.querySelector('.sp-title').textContent = furnitureName(furniture, item.id);
    this._renderBuild();
    const hasSections = inventory.sectionsOf(item.id).length > 0;
    this.el.querySelector('.sp-foot').hidden = !hasSections;

    const options = inventory.productsFor(item.type);
    // Si el usuario está eligiendo en un <select>, no se reconstruye (evita cerrarle la lista).
    if (this.el.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    this.list.innerHTML = inventory
      .sectionsOf(item.id)
      .map((s, i) => {
        const p = PRODUCTS_BY_ID[s.visual.productId];
        const cap = s.visual.capacity;
        const pct = cap ? Math.round((s.qty / cap) * 100) : 0;
        const back = inventory.inBackstock(p.id);
        const opts = options.map((o) => `<option value="${o.id}"${o.id === p.id ? ' selected' : ''}>${o.name}</option>`).join('');
        return `<div class="sp-row${s.qty === 0 ? ' is-empty' : ''}">
          <div class="sp-top"><span class="sp-n">${i + 1}</span><select data-section="${s.key}" aria-label="Producto de la sección ${i + 1}">${opts}</select></div>
          <div class="sp-bar" title="${s.qty} de ${cap}"><i style="width:${pct}%"></i><span>${s.qty}/${cap}</span></div>
          <div class="sp-price"><span>Precio</span>
            <button type="button" data-price-step="-1" data-product="${p.id}" aria-label="Bajar precio" ${p.price <= 1 ? 'disabled' : ''}>−</button>
            <strong class="${p.price > p.marketPrice ? 'is-high' : p.price < p.marketPrice ? 'is-low' : ''}">${formatMoney(p.price)}</strong>
            <button type="button" data-price-step="1" data-product="${p.id}" aria-label="Subir precio" ${p.price >= maxPrice(p) ? 'disabled' : ''}>+</button>
            <em>mercado ${formatMoney(p.marketPrice)}${p.price !== p.marketPrice ? ` · <button type="button" class="sp-link" data-price-reset="${p.id}">igualar</button>` : ''}</em>
          </div>
          <div class="sp-money">Costo ${formatMoney(p.cost)} · <b class="${p.price - p.cost < 0 ? 'is-loss' : ''}">Ganancia ${p.price - p.cost >= 0 ? '+' : '−'}${formatMoney(Math.abs(p.price - p.cost))}</b></div>
          <div class="sp-actions"><span>Bodega: ${back}</span><button type="button" class="hud-action" data-restock="${s.key}" ${s.qty >= cap || !back ? 'disabled' : ''}>Reponer</button></div>
        </div>`;
      })
      .join('');
  }
}
