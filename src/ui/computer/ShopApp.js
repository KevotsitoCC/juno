import { CATALOG, STARTER_KIT, MOUNT_LABEL } from '../../data/catalog.js';
import { TRASH_CONFIG, PETS_CONFIG } from '../../data/gameConfig.js';
import { PRODUCTS_BY_ID } from '../../data/products.js';
import { formatMoney } from '../../data/money.js';
import { SFX } from '../../audio/sfx.js';
import { osIcon, hasOsIcon, px } from './osIcons.js';
import { ProductViewer } from './ProductViewer.js';
import { ModelLibrary } from '../../world/models/ModelLibrary.js';
import { CLOCK_STYLES } from '../clockStyles.js';
import { PETS } from '../../story/Pets.js';
import { WALL_FACE } from '../ClockWidget.js';

const TABS = [
  { id: 'furniture', label: 'Muebles' },
  { id: 'equipment', label: 'Aparatos' },
  { id: 'decor', label: 'Decoración' },
  ...(PETS_CONFIG.enabled ? [{ id: 'pets', label: 'Mascotas' }] : []), // feedback 2026-12-18 (escondidas por ahora)
  { id: 'clocks', label: 'Relojes' }, // feedback 2026-12-18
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
      if (e.target.closest('[data-upgrade-bin]')) return this.game.computer?.os?.openApp('upgrades'); // feedback 2026-12-18: ahora en Mejoras
      const pet = e.target.closest('[data-pet]');
      if (pet) return this._pet(pet.dataset.pet);
      const clock = e.target.closest('[data-clock]');
      if (clock) return this._clock(clock.dataset.clock);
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
    if (this.tab === 'clocks') return this._clocks();
    if (this.tab === 'pets') return this._pets();
    this.el.querySelector('.shop-main').classList.remove('is-clocks');
    const items = CATALOG.filter((c) => c.kind === this.tab && c.seller !== 'chuy'); // lo de Don Chuy solo él lo vende
    this.grid.innerHTML = items
      .map((c) => {
        if (c.id === 'trash_bin' && progress.owned(c)) return this._binCard(c);
        const owned = progress.owned(c);
        const have = c.kind === 'equipment' ? 0 : progress.count(c.type);
        const closedOnly = false; // Etapa 21: se puede comprar con la tienda abierta (llega en caja)
        const afford = wallet.canAfford(c.price);
        const locked = c.minRep && this.game.reputation.value < c.minRep;
        const label = owned ? (c.kind === 'equipment' || c.arcade ? '✓ Ya es tuyo' : 'Sin lugar') : locked ? `Rep ${c.minRep}` : afford ? 'Comprar' : 'No alcanza';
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
            <button type="button" class="os-btn${!owned && !locked && afford && !closedOnly ? ' is-primary' : ''}" data-buy="${c.id}" ${owned || locked || !afford || closedOnly ? 'disabled' : ''}>${label}</button></div>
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

  /** Pestaña Relojes: cambia el reloj de arriba a la derecha. Los gratis ya son tuyos. */
  _clocks() {
    const { progress, wallet } = this.game;
    this.el.querySelector('.shop-main').classList.add('is-clocks');
    this.grid.innerHTML = CLOCK_STYLES.map((st) => {
      const owned = progress.clocks.has(st.id);
      const on = progress.clock === st.id;
      const afford = wallet.canAfford(st.price);
      const face = st.kind === 'digital' ? `<div class="ck-digital ck-d-${st.id}"><span class="ck-dt">12:30</span></div>` : `<svg viewBox="0 0 64 64">${st.svg ?? WALL_FACE}</svg>`;
      const label = on ? '✓ Puesto' : owned ? 'Poner' : afford ? 'Comprar' : 'No alcanza';
      return `<li class="shop-card${on ? ' is-owned' : ''}" data-id="clock_${st.id}">
          <i class="shop-icon shop-clock" aria-hidden="true">${face}</i>
          <b>${st.name}</b><p>${st.note}</p>
          <div class="shop-buy"><span class="shop-price">${owned ? (st.price ? 'Tuyo' : 'Gratis') : '$' + formatMoney(st.price)}</span>
            <button type="button" class="os-btn${!on && (owned || afford) ? ' is-primary' : ''}" data-clock="${st.id}" ${on || (!owned && !afford) ? 'disabled' : ''}>${label}</button></div>
        </li>`;
    }).join('');
    this.picked = null;
    this.el.querySelector('.shop-vname').textContent = '';
  }

  /** Pestaña Mascotas (feedback 2026-12-18). */
  _pets() {
    const { pets, wallet } = this.game;
    this.el.querySelector('.shop-main').classList.add('is-clocks');
    this.grid.innerHTML = PETS.map((p) => {
      const owned = pets.has(p.id);
      const afford = wallet.canAfford(p.price);
      return `<li class="shop-card${owned ? ' is-owned' : ''}" data-id="pet_${p.id}">
          <i class="shop-icon" aria-hidden="true">${p.icon}</i>
          <b>${p.name}</b><p>${p.note} A tus clientes les cae bien: sube un poquito la reputación cada día.</p>
          <div class="shop-buy"><span class="shop-price">${owned ? 'Tuyo' : '$' + formatMoney(p.price)}</span>
            <button type="button" class="os-btn${!owned && afford ? ' is-primary' : ''}" data-pet="${p.id}" ${owned || !afford ? 'disabled' : ''}>${owned ? '✓ Ya vive aquí' : afford ? 'Adoptar' : 'No alcanza'}</button></div>
        </li>`;
    }).join('');
    this.picked = null;
    this.el.querySelector('.shop-vname').textContent = '';
  }

  _pet(id) {
    const r = this.game.pets.buy(id);
    if (!r.ok) {
      SFX.error?.();
      this.msg.textContent = r.reason;
      return;
    }
    SFX.sparkle();
    this.msg.textContent = '¡Bienvenido a la familia! Ya vive en tu tienda.';
    this.refresh();
  }

  _clock(id) {
    const r = this.game.progress.buyClock(id);
    if (!r.ok) {
      SFX.error?.();
      this.msg.textContent = r.reason;
      return;
    }
    SFX.sparkle();
    this.msg.textContent = '¡Listo! Mira tu reloj arriba a la derecha.';
    this.refresh();
  }

  /** El bote ya comprado: tarjeta para mejorarlo (feedback 2026-12-17). */
  _binCard(c) {
    const { progress, wallet } = this.game;
    const lv = progress.binLevel;
    const price = progress.binUpgradePrice();
    const pct = (l) => Math.round((TRASH_CONFIG.binCatch[l - 1] ?? 0) * 100);
    const afford = price != null && wallet.canAfford(price);
    const icon = hasOsIcon(`shop_${c.id}`) ? osIcon(`shop_${c.id}`) : c.icon;
    const note = price == null ? `Nivel ${lv} (máximo): ${pct(lv)} % de la basura va al bote.` : `Nivel ${lv}: ${pct(lv)} % de la basura va al bote. Mejóralo: ${pct(lv + 1)} %.`;
    return `<li class="shop-card" data-id="${c.id}">
          <i class="shop-icon" aria-hidden="true">${icon}</i>
          <b>${c.name} · Nivel ${lv}</b>
          <p>${note}</p>
          <div class="shop-buy"><span class="shop-price"></span>
            <button type="button" class="os-btn" data-upgrade-bin>${price == null ? '✓ Al máximo' : 'Mejorar en Mejoras ▸'}</button></div>
        </li>`;
  }

  _upgradeBin() {
    const r = this.game.progress.upgradeBin();
    if (!r.ok) {
      SFX.error?.();
      this.msg.textContent = r.reason;
      return;
    }
    SFX.sparkle();
    this.msg.textContent = `¡Bote mejorado a nivel ${this.game.progress.binLevel}! Ya tiran menos al piso.`;
    this.refresh();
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
