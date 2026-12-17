import { CATALOG, STARTER_KIT, MOUNT_LABEL } from '../../data/catalog.js';
import { PRODUCTS_BY_ID } from '../../data/products.js';
import { formatMoney } from '../../data/money.js';
import { SFX } from '../../audio/sfx.js';
import { osIcon, hasOsIcon, px } from './osIcons.js';
import { ProductViewer } from './ProductViewer.js';
import { ModelLibrary } from '../../world/models/ModelLibrary.js';

const TABS = [
  { id: 'furniture', label: 'Muebles' },
  { id: 'equipment', label: 'Aparatos' },
  { id: 'decor', label: 'Decoración' },
];

/**
 * App "MueblesYa" de la computadora (Etapa 20, progresión): catálogo de muebles, aparatos y decoración.
 * Etapa 21: los muebles llegan AL DÍA SIGUIENTE en una caja azul a la banqueta (el kit de arranque del día 1,
 * hoy mismo); al meter la caja pasan a la barra del Plano para colocarlos.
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
      <div class="shop-main"><ul class="shop-grid"></ul>
        <aside class="shop-side"><div class="oa-view shop-view"></div><b class="shop-vname"></b><small class="shop-vnote">Toca un artículo para verlo</small></aside></div>
      <footer class="shop-foot"><span class="shop-money"></span><span class="shop-msg" role="status"></span></footer>`;
    this.grid = this.el.querySelector('.shop-grid');
    // Etapa 22.3: el artículo elegido gira en 3D, igual que en el Mayorista (mismo visor, mismo modelo que en la tienda).
    this.viewer = new ProductViewer();
    this.el.querySelector('.shop-view').appendChild(this.viewer.el);
    this.picked = null;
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
      if (b) return this._buy(b.dataset.buy);
      const card = e.target.closest('[data-id]');
      if (card && card.dataset.id !== this.picked) {
        SFX.click();
        this._pick(card.dataset.id);
      }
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
    const items = CATALOG.filter((c) => c.kind === this.tab && c.seller !== 'chuy'); // lo de Don Chuy solo él lo vende
    this.grid.innerHTML = items
      .map((c) => {
        const owned = progress.owned(c);
        const have = c.kind === 'equipment' ? 0 : progress.count(c.type);
        const closedOnly = false; // Etapa 21: se puede comprar con la tienda abierta (llega en caja)
        const afford = wallet.canAfford(c.price);
        const label = owned ? (c.kind === 'equipment' ? '✓ Ya es tuyo' : 'Sin lugar') : afford ? 'Comprar' : 'No alcanza';
        const where = c.mount ? `<small class="shop-where">${MOUNT_LABEL[c.mount]}</small>` : '';
        const welcome = c.kind === 'furniture' && dayCycle.day === 1 && STARTER_KIT.includes(c.id) && !progress.welcomeUsed.has(c.id);
        const ship = c.kind !== 'equipment' ? `<small class="shop-ship${welcome ? ' is-today' : ''}">${welcome ? `${px('gift')} Llega HOY (envío de bienvenida)` : `${px('order')} Llega mañana`}</small>` : '';
        const unlocks = c.unlocks ? `<p class="shop-unlocks">Desbloquea: ${c.unlocks.map((id) => PRODUCTS_BY_ID[id]?.name).filter(Boolean).join(', ')}</p>` : '';
        return `<li class="shop-card${owned ? ' is-owned' : ''}" data-id="${c.id}">
          <i class="shop-icon" aria-hidden="true">${hasOsIcon(`shop_${c.id}`) ? osIcon(`shop_${c.id}`) : c.icon}</i>
          <b>${c.name}</b>${where}
          <p>${c.note}</p>${unlocks}
          ${have ? `<small class="shop-have">Tienes ${have}</small>` : ''}${ship}
          <div class="shop-buy"><span class="shop-price">$${formatMoney(c.price)}</span>
            <button type="button" class="os-btn${!owned && afford && !closedOnly ? ' is-primary' : ''}" data-buy="${c.id}" ${owned || !afford || closedOnly ? 'disabled' : ''}>${label}</button></div>
        </li>`;
      })
      .join('');
    if (!items.some((c) => c.id === this.picked)) this.picked = null;
    this._pick(this.picked ?? items[0]?.id);
  }

  /** Muestra el artículo en el visor 3D y marca su tarjeta. */
  _pick(id) {
    this.picked = id ?? null;
    this.grid.querySelectorAll('[data-id]').forEach((li) => li.classList.toggle('is-picked', li.dataset.id === this.picked));
    const c = CATALOG.find((x) => x.id === id);
    this.el.querySelector('.shop-vname').textContent = c?.name ?? '';
    if (!c) return;
    const icon = hasOsIcon(`shop_${c.id}`) ? osIcon(`shop_${c.id}`) : '';
    this.viewer.showModel(c.id, () => (c.type ? ModelLibrary.create(c.type) : null), icon);
  }

  _buy(id) {
    const r = this.game.progress.buy(id);
    if (!r.ok) {
      SFX.error?.();
      this.msg.textContent = r.reason;
      return;
    }
    SFX.sparkle();
    this.msg.textContent = r.arrives === 'today' ? '¡Va en camino! La caja llega afuera, a la banqueta.' : r.arrives === 'tomorrow' ? 'Llega mañana en una caja azul, afuera.' : '¡Listo!';
    this.refresh();
  }
}
