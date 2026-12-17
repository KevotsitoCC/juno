/**
 * Avisos breves bajo la barra superior:
 *  - Cliente esperando en la caja (con acceso directo a la vista Cajero).
 *  - Clientes que se van sin comprar (por esperar mucho, fila llena o falta de producto).
 *  - Mercancía del proveedor esperando afuera.
 */
import { PRODUCTS_BY_ID } from '../data/products.js';
import { formatMoney } from '../data/money.js';
import { CATALOG_BY_ID } from '../data/catalog.js';

const LEAVE_MESSAGES = {
  impatient: 'Un cliente se cansó de esperar y se fue.',
  queue_full: 'La fila está llena: un cliente se fue.',
  no_stock: 'Un cliente se fue sin comprar: no encontró lo que buscaba.',
  too_expensive: 'Un cliente se fue sin comprar: todo le pareció caro.',
  dirty: 'Un cliente se dio la vuelta: la tienda está sucia.',
  crowded: 'Un cliente se dio la vuelta: había demasiada gente.',
};

export class Notices {
  constructor(mount, game) {
    this.mount = mount;
    this.game = game;
    this.waitingEl = document.createElement('div');
    this.waitingEl.className = 'hud-notice is-waiting';
    this.waitingEl.hidden = true;
    this.waitingEl.innerHTML = 'Cliente esperando en la caja <button type="button">Ir a la caja</button>';
    this.waitingEl.querySelector('button').addEventListener('click', () => game.views.switchTo('cashier'));
    mount.appendChild(this.waitingEl);

    game.events.on('customers:waiting', () => this._renderWaiting());
    game.events.on('view:changed', () => this._renderWaiting());
    game.events.on('customers:left', ({ reason }) => LEAVE_MESSAGES[reason] && this.toast(LEAVE_MESSAGES[reason]));
    game.events.on('checkout:prepMissing', ({ product }) =>
      this.toast(`Un cliente quería ${product.name.toLowerCase()} y no había en la bodega. Pídelo en Mercado → Pedir mercancía.`),
    );
    game.events.on('bill:paid', ({ amount }) => this.toast(`Recibo de luz del día: −${formatMoney(amount)}. Los refris siguen prendidos aunque cierres.`));
    game.events.on('burrocebra:passing', () => this.toast('¡Mira la calle! Va pasando la burrocebra.'));
    game.events.on('checkout:notScanned', ({ product }) => this.toast(`Primero pasa ${product.name.toLowerCase()} por el escáner.`));
    game.events.on('customers:closing', ({ inside, delta }) =>
      this.toast(`Hora de cierre: ${inside} cliente(s) seguían adentro y se fueron sin comprar. Reputación ${delta.toFixed(1)}.`),
    );
    game.events.on('supplier:delivered', ({ lines }) =>
      this.toast(`Llegaron ${lines.length} caja(s) del proveedor. Haz clic en ellas, afuera de la tienda.`),
    );
    game.events.on('supplier:scheduled', ({ supplier }) => this.toast(`Pedido hecho con ${supplier.name}: llega al empezar el día siguiente.`));
    game.events.on('mystery:report', ({ score, notes, delta }) =>
      this.toast(`Era un Mystery Shopper: calificó la tienda con ${score} de 5` + (notes.length ? ` (${notes.join(', ')})` : ' (¡todo bien!)') + `. Reputación ${delta >= 0 ? '+' : ''}${delta}.`, 7000),
    );
    let wasDirty = false;
    game.events.on('trash:changed', () => {
      const dirty = game.trash.isDirty;
      if (dirty && !wasDirty) this.toast('La tienda se está ensuciando: limpia la basura en la vista Manage.');
      wasDirty = dirty;
    });
    // Etapa 21: muebles de MueblesYa
    game.events.on('supplier:furniture', ({ itemId }) => this.toast(`Llegó una caja de MueblesYa: ${CATALOG_BY_ID[itemId]?.name ?? 'un mueble'}. Está afuera, en la banqueta.`));
    game.events.on('furniture:received', ({ itemId }) => this.toast(`${CATALOG_BY_ID[itemId]?.name ?? 'El mueble'} está en tu inventario: colócalo desde el Plano.`));
    game.events.on('supplier:received', ({ productId, units }) => this.toast(`+${units} ${PRODUCTS_BY_ID[productId].name} a la bodega.`));
  }

  _renderWaiting() {
    const { customers, views } = this.game;
    const waiting = !!customers?.waitingCustomer;
    const inCashier = views.current?.id === 'cashier';
    this.waitingEl.hidden = !waiting || inCashier;
  }

  toast(text, ms = 3200) {
    // No repetir el mismo aviso que sigue en pantalla, y máximo 3 a la vez (se va el más viejo).
    const live = [...this.mount.querySelectorAll('.hud-notice.is-toast:not(.is-out)')];
    if (live.some((t) => t.textContent === text)) return;
    if (live.length >= 3) live[0].remove();
    const now = performance.now();
    if (now - (this._dingAt ?? 0) > 1500) {
      this._dingAt = now;
      this.game?.music?.play('notice', { gain: 0.22 });
    }
    const el = document.createElement('div');
    el.className = 'hud-notice is-toast';
    el.textContent = text;
    this.mount.appendChild(el);
    setTimeout(() => el.classList.add('is-out'), ms);
    setTimeout(() => el.remove(), ms + 500);
  }
}
