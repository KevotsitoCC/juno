/**
 * Botones de acción de cada vista (dentro del panel inferior izquierdo).
 *  - Mercado: abrir / cerrar el mercado, o empezar el día siguiente.
 *  - Mercado: también pedir mercancía al proveedor, meter las cajas que llegaron, editar el letrero
 *             y empezar una partida nueva (la partida se guarda sola).
 *  - Cajero:  quién está en la caja (la venta se maneja en CheckoutPanel).
 *  - Manage:  reponer toda la tienda desde la bodega; aviso de basura por limpiar.
 *
 * Los botones se construyen al cambiar de vista y luego solo se ACTUALIZAN
 * (no se recrean), para que un clic nunca se pierda por un re-render.
 */
import { formatMoney } from '../data/money.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { ECONOMY_CONFIG } from '../data/gameConfig.js';

export class ViewActions {
  constructor(mount, game) {
    this.mount = mount;
    this.game = game;
    this.viewId = null;
    this._refresh = null; // actualiza los botones de la vista actual
    game.events.on('market:status', () => this._refresh?.());
    game.events.on('customers:waiting', () => this._refresh?.());
    game.events.on('checkout:changed', () => this._refresh?.());
    game.events.on('checkout:stats', () => this._refresh?.());
    game.events.on('supplier:changed', () => this._refresh?.());
    game.events.on('inventory:changed', () => this._refresh?.());
    game.events.on('trash:changed', () => this._refresh?.());
    game.events.on('reputation:changed', () => this._refresh?.());
    // Después de que RestockMode cambie de parada (escucha el mismo evento).
    game.events.on('restock:stop', () => queueMicrotask(() => this._refresh?.()));
  }

  setView(viewId) {
    this.viewId = viewId;
    this.mount.innerHTML = '';
    this._refresh = null;
    if (viewId === 'market') this._buildMarket();
    if (viewId === 'cashier') this._buildCashier();
    if (viewId === 'restock') this._buildRestock();
    if (viewId === 'manage') this._buildManage();
    this._refresh?.();
  }

  _buildMarket() {
    const { dayCycle } = this.game;
    const btn = this._button(() => (dayCycle.dayOver ? dayCycle.startNextDay() : dayCycle.toggle()));
    const note = this._note();
    const order = this._button(() => this.game.hud.orderPanel.toggle());
    order.textContent = 'Pedir mercancía';
    const receive = this._button(() => this.game.supplier.receiveAll());
    const sign = this._button(() => this.game.hud.signEditor.open());
    sign.textContent = 'Editar letrero';
    const reset = this._button(() => {
      if (confirm('¿Empezar una partida nueva? Se borra la partida guardada (dinero, inventario, muebles y letrero).')) this.game.save.reset();
    });
    reset.textContent = 'Nueva partida';
    reset.classList.add('is-subtle');
    const { settings } = this.game;
    const pixel = this._button(() => settings.set('pixelArt', !settings.get('pixelArt')));
    pixel.classList.add('is-subtle');
    const paintPixel = () => (pixel.textContent = `Filtro pixel art: ${settings.get('pixelArt') ? 'sí' : 'no'}`);
    paintPixel();
    pixel.addEventListener('click', paintPixel);
    this._refresh = () => {
      const pending = this.game.supplier.pendingCrates;
      receive.hidden = !pending;
      receive.textContent = `Meter las ${pending} caja(s) a la bodega`;
      reset.hidden = dayCycle.isOpen;
      const tomorrow = this.game.supplier.scheduledUnits;
      const scheduled = tomorrow ? ` Mañana llegan ${tomorrow} unidad(es) del mayorista.` : '';
      if (dayCycle.dayOver) {
        btn.textContent = `Empezar día ${dayCycle.day + 1}`;
        btn.classList.add('is-primary');
        const s = this.game.checkout.stats;
        note.textContent = `El día terminó. Clientes atendidos: ${s.served} · Ventas ${formatMoney(s.sales)} · En caja ${formatMoney(s.cash)}` +
          (s.overLoss ? ` · Perdiste ${formatMoney(s.overLoss)} por cambio de más` : '') +
          (s.shortGain ? ` · Diste ${formatMoney(s.shortGain)} de menos` : '') +
          (this.game.wallet.today.spent ? ` · Pedidos ${formatMoney(this.game.wallet.today.spent)}` : '') +
          (this.game.inventory.stats.missed ? ` · ${this.game.inventory.stats.missed} producto(s) no encontrados` : '') +
          ` · Reputación ${Math.round(this.game.reputation.value)} (${this.game.reputation.today >= 0 ? '+' : ''}${Math.round(this.game.reputation.today)} hoy).` + scheduled;
      } else {
        btn.textContent = dayCycle.isOpen ? 'Cerrar mercado' : 'Abrir mercado';
        btn.classList.toggle('is-primary', !dayCycle.isOpen);
        note.textContent = dayCycle.isOpen
          ? 'El tiempo corre mientras está abierto.'
          : 'Cerrado: no entran clientes, pero el reloj sigue corriendo. La partida se guarda sola.';
        note.textContent += scheduled;
      }
    };
  }

  _buildCashier() {
    const { checkout } = this.game;
    const note = this._note();
    this._refresh = () => {
      const c = checkout.customer;
      note.textContent = c ? `Atiendes a un cliente ${c.type.label.toLowerCase()} con ${c.basket.length} producto(s).` : 'Nadie en la caja.';
    };
  }

  _buildRestock() {
    const { inventory, restockMode } = this.game;
    const btn = this._button(() => restockMode.restockStop());
    btn.textContent = 'Reponer todo este mueble';
    btn.classList.add('is-primary');
    const note = this._note();
    this._refresh = () => {
      const stop = restockMode.stop;
      const pending = restockMode.pending;
      const noStock = [...new Set(pending.filter((s) => !inventory.inBackstock(s.visual.productId)).map((s) => PRODUCTS_BY_ID[s.visual.productId]?.name))];
      const back = [...inventory.backstock.values()].reduce((a, b) => a + b, 0);
      btn.disabled = !pending.some((s) => inventory.inBackstock(s.visual.productId));
      note.textContent = !stop
        ? 'No hay muebles con productos.'
        : (pending.length ? `${pending.length} sección(es) con huecos aquí.` : 'Este mueble está lleno.') +
          ` Bodega: ${back} unidad(es).` +
          (noStock.length ? ` Sin bodega: ${noStock.join(', ')}.` : '');
    };
  }

  _buildManage() {
    const { inventory, furniture } = this.game;
    const btn = this._button(() => {
      const dc = this.game.dayCycle;
      if (dc.dayOver) return this.game.hud.notices.toast('El día ya terminó. Empieza el siguiente para reponer.');
      let moved = 0;
      for (const id of furniture.items.keys()) moved += inventory.restockFurniture(id);
      if (!moved) return this.game.hud.notices.toast('No hay nada que acomodar: la bodega está vacía o los muebles están llenos.');
      // Castigo: acomodar todo de golpe toma de 2 a 3 horas y en ese rato no se vende nada.
      const { min, max, unitsForMax } = ECONOMY_CONFIG.restockAllHours;
      const hours = min + (max - min) * Math.min(1, moved / unitsForMax);
      const minutes = Math.round((hours * 60) / 15) * 15;
      const done = dc.skip(minutes);
      const h = Math.floor(done / 60);
      const m = Math.round(done % 60);
      this.game.hud.notices.toast(`Acomodaste ${moved} unidades de golpe: te tomó ${h} h${m ? ` ${m} min` : ''} y en ese rato no hubo ventas. Reponer por mueble (vista Reponer) es más rápido.`);
    });
    btn.textContent = 'Reponer toda la tienda (2–3 h)';
    btn.title = 'Acomoda todo de una vez, pero el reloj avanza de 2 a 3 horas sin ventas.';
    const note = this._note();
    this._refresh = () => {
      const back = [...inventory.backstock.values()].reduce((a, b) => a + b, 0);
      const empty = [...inventory.sections.values()].filter((s) => s.qty === 0).length;
      const trash = this.game.trash.count;
      note.textContent = `Bodega: ${back} unidad(es) · Secciones vacías: ${empty}. Haz clic en un mueble para ver su ficha.` +
        (trash ? ` Basura en el piso: ${trash} (haz clic en ella o arrastra el cursor encima).` : '');
    };
  }

  _button(onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-action';
    btn.addEventListener('click', onClick);
    this.mount.appendChild(btn);
    return btn;
  }

  _note() {
    const p = document.createElement('p');
    p.className = 'hud-action-note';
    this.mount.appendChild(p);
    return p;
  }
}
