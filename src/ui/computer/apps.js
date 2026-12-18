import { formatMoney } from '../../data/money.js';
import { hudScaleLabel, nextHudScale } from '../hudScale.js';
import { PRODUCTS_BY_ID } from '../../data/products.js';
import { furnitureName } from '../../data/furnitureLabels.js';
import { StoreMap } from '../StoreMap.js';
import { px } from './osIcons.js';

/**
 * Apps chicas de la computadora (Etapa 16): Banco, Estantes y Ajustes.
 * Cada una expone { el, refresh() }. Poco texto: números grandes e iconos.
 */

const stars = (v) => {
  const n = Math.round(v / 20);
  return '★'.repeat(n) + '☆'.repeat(5 - n);
};

/** Banco: dinero, lo de hoy, últimos días y reputación. */
export class BankApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'bk';
    for (const ev of ['wallet:changed', 'reputation:changed', 'checkout:stats', 'day:start']) game.events.on(ev, () => this.el.isConnected && this.refresh());
  }

  refresh() {
    const { wallet, ledger, reputation, supplier } = this.game;
    const r = ledger.report();
    const past = ledger.history.filter((h) => h.day !== r.day).slice(-6);
    const days = [...past, { ...r, live: true }];
    const max = Math.max(1, ...days.map((d) => Math.abs(d.profit)));
    const bars = days
      .map((d) => {
        const h = Math.round((Math.abs(d.profit) / max) * 100);
        return `<div class="bk-col${d.live ? ' is-live' : ''}" title="Día ${d.day}: ${d.profit < 0 ? 'pérdida' : 'ganancia'} ${formatMoney(d.profit)}">
          <i class="${d.profit < 0 ? 'is-neg' : ''}" style="height:${Math.max(3, h)}%"></i><span>${d.live ? 'hoy' : `D${d.day}`}</span></div>`;
      })
      .join('');
    const rep = Math.round(reputation.value);
    const today = Math.round(reputation.today);
    this.el.innerHTML = `
      <section class="bk-hero ${wallet.money < 0 ? 'is-debt' : ''}"><small>En caja</small><strong>$${formatMoney(wallet.money)}</strong></section>
      <section class="bk-today">
        <div><small>Ventas hoy</small><b class="is-in">+${formatMoney(r.income ?? r.sales)}</b></div>
        <div><small>Pedidos</small><b class="is-out">−${formatMoney(r.spent ?? 0)}</b></div>
        <div><small>${r.bills ? 'Luz' : 'Ganancia'}</small><b class="${r.bills ? 'is-out' : r.profit < 0 ? 'is-out' : 'is-in'}">${r.bills ? `−${formatMoney(r.bills)}` : formatMoney(r.profit)}</b></div>
      </section>
      <section class="bk-chart" aria-label="Ganancia de los últimos días">${bars}</section>
      <section class="bk-rep">
        <div class="bk-stars" title="Reputación">${stars(rep)}</div>
        <div class="bk-repbar"><s style="width:${rep}%"></s></div>
        <p><b>${rep}</b>/100 <em class="${today < 0 ? 'is-out' : 'is-in'}">${today >= 0 ? '+' : ''}${today} hoy</em> · te fían ${supplier.dailyLimit} u/día</p>
        <button type="button" class="os-btn bk-why">¿Qué la sube o la baja?</button>
      </section>`;
    this.el.querySelector('.bk-why').addEventListener('click', () => this.game.hud.repCard.toggle());
  }
}

/** Estantes: el mapa de la tienda; clic en un mueble → ficha corta → "Reponer aquí". */
export class ShelvesApp {
  constructor(game, { onRestock }) {
    this.game = game;
    this.picked = null;
    this.el = document.createElement('div');
    this.el.className = 'sh';
    this.map = new StoreMap(game, { onPick: (id) => this.pick(id) });
    this.card = document.createElement('aside');
    this.card.className = 'sh-card';
    this.el.innerHTML = `<p class="sh-legend"><i style="--c:#5ccf86"></i>lleno <i style="--c:#f2c94c"></i>a medias <i style="--c:#e0503c"></i>vacío <i class="is-dot"></i>hay en bodega</p>`;
    this.el.prepend(this.map.el);
    this.el.appendChild(this.card);
    this.card.addEventListener('click', (e) => {
      if (e.target.closest('.sh-go') && this.picked) onRestock(this.picked);
    });
    game.events.on('inventory:changed', () => this.el.isConnected && this._renderCard());
  }

  refresh() {
    this.map._dirty = true;
    this.map.render();
    this._renderCard();
  }

  pick(id) {
    this.picked = id;
    this.map.setCurrent(id);
    this._renderCard();
  }

  _renderCard() {
    const { inventory, furniture } = this.game;
    if (!this.picked || !furniture.items.has(this.picked)) {
      this.card.innerHTML = `<p class="sh-hint">${px('point')} Toca un mueble</p>`;
      return;
    }
    const rows = inventory
      .sectionsOf(this.picked)
      .map((s) => {
        const name = s.free ? 'Libre' : PRODUCTS_BY_ID[s.visual.productId]?.name ?? '—';
        const back = s.free ? 0 : inventory.inBackstock(s.visual.productId);
        const pct = Math.round((s.qty / Math.max(1, s.visual.capacity)) * 100);
        return `<li><span>${name}</span><i><s style="width:${pct}%"></s></i><small>${back ? `${px('box')}${back}` : ''}</small></li>`;
      })
      .join('');
    this.card.innerHTML = `<h4>${furnitureName(furniture, this.picked)}</h4><ul>${rows}</ul><button type="button" class="os-btn is-primary sh-go">Reponer aquí ▸</button>`;
  }
}

/** Ajustes: filtro pixel art, música, sonidos, tutorial y partida nueva. */
export class SettingsApp {
  constructor(game, { onTutorial }) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'st';
    this.el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      const { settings } = this.game;
      if (a === 'pixel') settings.set('pixelArt', !settings.get('pixelArt'));
      if (a === 'scale') settings.set('hudScale', nextHudScale(settings.get('hudScale')));
      if (a === 'music') settings.set('music', settings.get('music') === false);
      if (a === 'sfx') settings.set('sfx', settings.get('sfx') === false);
      if (a === 'reto') settings.set('showChange', !settings.get('showChange'));
      if (a === 'tutorial') onTutorial();
      if (a === 'reset' && confirm('¿Empezar una partida nueva? Se borra la partida guardada (dinero, inventario, muebles y letrero).')) this.game.save.reset();
      this.refresh();
    });
  }

  refresh() {
    const on = this.game.settings.get('pixelArt');
    const music = this.game.settings.get('music') !== false;
    const sfx = this.game.settings.get('sfx') !== false;
    const reto = this.game.settings.get('showChange') === false;
    this.el.innerHTML = `
      <button type="button" class="st-row" data-a="scale"><span>${px('magnifier')} Tamaño de la interfaz</span><b class="st-toggle is-on">${hudScaleLabel(this.game.settings.get('hudScale'))}</b></button>
      <button type="button" class="st-row" data-a="pixel"><span>${px('palette')} Filtro pixel art</span><b class="st-toggle ${on ? 'is-on' : ''}">${on ? 'SÍ' : 'NO'}</b></button>
      <button type="button" class="st-row" data-a="music"><span>${px('music')} Música</span><b class="st-toggle ${music ? 'is-on' : ''}">${music ? 'SÍ' : 'NO'}</b></button>
      <button type="button" class="st-row" data-a="sfx"><span>${px('bell')} Sonidos</span><b class="st-toggle ${sfx ? 'is-on' : ''}">${sfx ? 'SÍ' : 'NO'}</b></button>
      <button type="button" class="st-row" data-a="reto"><span>${px('calc')} Modo reto: calcula tú el cambio</span><b class="st-toggle ${reto ? 'is-on' : ''}">${reto ? 'SÍ' : 'NO'}</b></button>
      <button type="button" class="st-row" data-a="tutorial"><span>${px('question')} Ver el tutorial</span><b>▸</b></button>
      <button type="button" class="st-row is-danger" data-a="reset"><span>${px('trash')} Partida nueva</span><b>▸</b></button>
      <p class="st-note">La partida se guarda sola.</p>`;
  }
}
