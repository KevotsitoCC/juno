import { CATALOG } from '../../data/catalog.js';
import { PRODUCTS_BY_ID } from '../../data/products.js';
import { formatMoney } from '../../data/money.js';
import { SFX } from '../../audio/sfx.js';
import { osIcon, hasOsIcon } from './osIcons.js';

const TABS = [
  { id: 'furniture', label: 'Muebles' },
  { id: 'equipment', label: 'Aparatos' },
  { id: 'decor', label: 'Decoración' },
];

/**
 * App "MueblesYa" de la computadora (Etapa 20, progresión): catálogo de muebles, aparatos y decoración.
 * Los muebles llegan al momento a un lugar libre de la tienda; luego se acomodan en el Plano.
 * Los aparatos aparecen en el mueble de atrás y desde ese momento los clientes los piden.
 */
export class ShopApp {
  constructor(game, { onPlace } = {}) {
    this.game = game;
    this.onPlace = onPlace;
    this.tab = 'furniture';
    this.el = document.createElement('div');
    this.el.className = 'shop';
    this.el.innerHTML = `
      <nav class="shop-tabs" role="tablist">${TABS.map((t) => `<button type="button" data-tab="${t.id}">${t.label}</button>`).join('')}</nav>
      <ul class="shop-grid"></ul>
      <footer class="shop-foot"><span class="shop-money"></span><span class="shop-msg" role="status"></span></footer>`;
    this.grid = this.el.querySelector('.shop-grid');
    this.msg = this.el.querySelector('.shop-msg');
    this.el.querySelector('.shop-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      this.tab = b.dataset.tab;
      SFX.click();
      this.refresh();
    });
    this.grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-buy]');
      if (b) this._buy(b.dataset.buy);
    });
    for (const ev of ['wallet:changed', 'progress:changed', 'market:status', 'furniture:added']) game.events.on(ev, () => this.el.isConnected && this.refresh());
  }

  setTab(tab) {
    this.tab = tab;
    if (this.el.isConnected) this.refresh();
  }

  refresh() {
    const { progress, wallet, dayCycle } = this.game;
    this.el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === this.tab));
    this.el.querySelector('.shop-money').textContent = `En caja: $${formatMoney(wallet.money)}`;
    const items = CATALOG.filter((c) => c.kind === this.tab);
    this.grid.innerHTML = items
      .map((c) => {
        const owned = progress.owned(c);
        const have = c.kind === 'furniture' ? progress.count(c.type) : 0;
        const closedOnly = c.kind === 'furniture' && dayCycle.isOpen;
        const afford = wallet.canAfford(c.price);
        const label = owned ? (c.kind === 'equipment' ? '✓ Ya es tuyo' : 'Sin lugar') : closedOnly ? 'Cierra para recibir' : afford ? 'Comprar' : 'No alcanza';
        const unlocks = c.unlocks ? `<p class="shop-unlocks">Desbloquea: ${c.unlocks.map((id) => PRODUCTS_BY_ID[id]?.name).filter(Boolean).join(', ')}</p>` : '';
        return `<li class="shop-card${owned ? ' is-owned' : ''}">
          <i class="shop-icon" aria-hidden="true">${hasOsIcon(`shop_${c.id}`) ? osIcon(`shop_${c.id}`) : c.icon}</i>
          <b>${c.name}</b>
          <p>${c.note}</p>${unlocks}
          ${have ? `<small class="shop-have">Tienes ${have}</small>` : ''}
          <div class="shop-buy"><span class="shop-price">$${formatMoney(c.price)}</span>
            <button type="button" class="os-btn${!owned && afford && !closedOnly ? ' is-primary' : ''}" data-buy="${c.id}" ${owned || !afford || closedOnly ? 'disabled' : ''}>${label}</button></div>
        </li>`;
      })
      .join('');
  }

  _buy(id) {
    const r = this.game.progress.buy(id);
    if (!r.ok) {
      SFX.error?.();
      this.msg.textContent = r.reason;
      return;
    }
    SFX.sparkle();
    this.msg.textContent = r.furnitureId ? '¡Llegó! Acomódalo en el Plano.' : '¡Listo!';
    this.refresh();
    if (r.furnitureId) this.onPlace?.(r.furnitureId);
  }
}
