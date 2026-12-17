import { PRODUCTS_BY_ID, maxPrice } from '../data/products.js';
import { inSupplierCatalog } from '../data/catalog.js';
import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';
import { px } from '../ui/computer/osIcons.js';

/**
 * Globito de la vista Reponer (Etapa 20.2), junto al dedo o al cursor:
 *  - picker(key):  "¿Qué va aquí?" — eliges qué producto va en esa repisa (los base y los que tengas
 *                  en la bodega, p. ej. lo que te vendió el agente). Lo que había regresa a la bodega.
 *  - price(id):    tocas la etiqueta de precio (tiene un lápiz en Reponer) y sale una TARJETA grande al centro
 *                  (feedback 2026-12-17: "que cambiar el precio sea más claro"): precio, − / +, cuánto te cuesta,
 *                  cuánto ganas por cada uno y un medidor de oferta / justo / caro con lo que harán los clientes.
 * Vive en document.body (no en #ui-root) para que el zoom de la interfaz en celular no lo descuadre.
 */
export class ShelfPopup {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'shelf-pop';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    this.mode = null;
    this.el.addEventListener('click', (e) => this._onClick(e));
    // Se cierra al tocar fuera, al cambiar de vista o con Esc.
    window.addEventListener('pointerdown', (e) => !this.el.hidden && !this.el.contains(e.target) && this.close(), true);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    game.events.on('view:changed', () => this.close());
    game.events.on('prices:changed', () => this.mode === 'price' && this._render());
    game.events.on('inventory:changed', () => this.mode === 'picker' && this._render());
  }

  /** Abierto, o recién cerrado con un toque afuera (ese toque no debe abrir otro). */
  get open() {
    return !this.el.hidden || performance.now() - (this.closedAt ?? 0) < 350;
  }

  picker(key, x, y) {
    this.mode = 'picker';
    this.key = key;
    this._show(x, y);
  }

  price(productId, x, y) {
    this.mode = 'price';
    this.productId = productId;
    this._show(x, y);
  }

  close() {
    if (!this.el.hidden) this.closedAt = performance.now();
    this.el.hidden = true;
    this.el.classList.remove('is-card');
    this.mode = null;
  }

  _show(x, y) {
    SFX.click();
    this.el.hidden = false;
    this.el.classList.toggle('is-card', this.mode === 'price');
    this._render();
    if (this.mode === 'price') return void Object.assign(this.el.style, { left: '', top: '' }); // al centro (CSS)
    // Junto al punto tocado, sin salirse de la pantalla.
    const r = this.el.getBoundingClientRect();
    const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
    const top = y - r.height - 18 > 8 ? y - r.height - 18 : Math.min(window.innerHeight - r.height - 8, y + 18);
    Object.assign(this.el.style, { left: `${left}px`, top: `${top}px` });
  }

  _render() {
    if (this.mode === 'picker') this._renderPicker();
    if (this.mode === 'price') this._renderPrice();
  }

  _renderPicker() {
    const { inventory, furniture } = this.game;
    const s = inventory.sections.get(this.key);
    if (!s) return this.close();
    const type = furniture.items.get(s.furnitureId)?.type;
    const current = inventory.productOf(s);
    // Feedback 2026-12-16: solo lo que tienes en la bodega (y lo que ya está aquí). Para tener más, se pide
    // al Mayorista; si no hay nada, el globito lo dice.
    const options = inventory
      .productsFor(type)
      .filter((p) => p.id === current || inventory.inBackstock(p.id) > 0)
      .sort((a, b) => inventory.inBackstock(b.id) - inventory.inBackstock(a.id));
    if (!options.length) {
      this.el.innerHTML = `<p class="sp-pop-title">Lugar libre</p>
        <p class="sp-pop-hint">No tienes en la bodega nada que vaya aquí. Pídelo en la compu → Mayorista; llega en cajas afuera de la tienda.</p>`;
      return;
    }
    this.el.innerHTML = `
      <p class="sp-pop-title">${current ? '¿Qué va en esta repisa?' : 'Lugar libre: ¿qué pones aquí?'}</p>
      <ul class="sp-pop-list">${options
        .map((p) => {
          const back = inventory.inBackstock(p.id);
          const rep = !inSupplierCatalog(p.id);
          return `<li><button type="button" data-pick="${p.id}" class="${p.id === current ? 'is-on' : ''}">
            <b>${p.name}${rep ? ' <i title="Del agente de productos">★</i>' : ''}</b>
            <small class="${back ? '' : 'is-none'}">${back ? `${px('box')} ${back}` : 'sin bodega'}</small></button></li>`;
        })
        .join('')}</ul>
      ${current ? `<p class="sp-pop-hint">Lo que había regresa a la bodega. <button type="button" class="sp-pop-link" data-clear>Dejar libre</button></p>` : ''}`;
  }

  _renderPrice() {
    const p = PRODUCTS_BY_ID[this.productId];
    if (!p) return this.close();
    const cost = p.cost;
    const profit = p.price - cost;
    const max = maxPrice(p);
    const at = (v) => `${Math.round(((v - 1) / Math.max(1, max - 1)) * 100)}%`;
    const mood = p.price > p.marketPrice ? 'high' : p.price < p.marketPrice ? 'low' : 'fair';
    const say = {
      high: 'Está <b>caro</b>: ganas más por cada uno, pero algunos clientes lo van a dejar.',
      low: 'Está en <b>oferta</b>: se vende mejor, pero ganas menos por cada uno.',
      fair: 'Es el <b>precio del mercado</b>: lo normal en la colonia.',
    }[mood];
    const dis = (d) => (p.price + d < 1 || p.price + d > max ? 'disabled' : '');
    this.el.innerHTML = `
      <header class="pc-head"><b>${p.name}</b><small>${p.unit}</small><button type="button" class="pc-x" data-close aria-label="Cerrar">✕</button></header>
      <div class="pc-price">
        <button type="button" data-step="-5" class="pc-small" ${dis(-5)}>−5</button>
        <button type="button" data-step="-1" aria-label="Bajar precio" ${dis(-1)}>−</button>
        <strong class="is-${mood}">$${formatMoney(p.price)}</strong>
        <button type="button" data-step="1" aria-label="Subir precio" ${dis(1)}>+</button>
        <button type="button" data-step="5" class="pc-small" ${dis(5)}>+5</button>
      </div>
      <div class="pc-gauge" aria-hidden="true">
        <i class="pc-zone is-low" style="width:${at(p.marketPrice)}"></i><i class="pc-zone is-high" style="left:${at(p.marketPrice)}"></i>
        <s class="pc-mark" style="left:${at(p.marketPrice)}"></s><b class="pc-pin" style="left:${at(p.price)}"></b>
      </div>
      <div class="pc-scale"><span>Oferta</span><span>Mercado $${formatMoney(p.marketPrice)}</span><span>Caro</span></div>
      <p class="pc-say is-${mood}">${say}</p>
      <dl class="pc-math">
        <div><dt>Te cuesta</dt><dd>$${formatMoney(cost)}</dd></div>
        <div><dt>Lo vendes en</dt><dd>$${formatMoney(p.price)}</dd></div>
        <div class="${profit < 0 ? 'is-loss' : 'is-gain'}"><dt>Ganas por cada uno</dt><dd>${profit >= 0 ? '+' : '−'}$${formatMoney(Math.abs(profit))}</dd></div>
      </dl>
      <footer class="pc-foot">${p.price !== p.marketPrice ? '<button type="button" class="pc-btn" data-reset>Precio del mercado</button>' : ''}<button type="button" class="pc-btn is-primary" data-close>Listo</button></footer>`;
  }

  _onClick(e) {
    const { inventory, pricing } = this.game;
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      inventory.setProduct(this.key, pick.dataset.pick);
      SFX.sparkle();
      return this.close();
    }
    if (e.target.closest('[data-clear]')) {
      inventory.clearProduct(this.key);
      SFX.click();
      return this.close();
    }
    const step = e.target.closest('[data-step]');
    if (step) {
      pricing.step(this.productId, Number(step.dataset.step));
      SFX.click();
    }
    if (e.target.closest('[data-reset]')) pricing.reset(this.productId);
    if (e.target.closest('[data-close]')) this.close();
  }
}
