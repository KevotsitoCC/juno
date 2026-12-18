import { SFX } from '../audio/sfx.js';
import { formatMoney } from '../data/money.js';

/**
 * Feedback 2026-12-18: "el apagón sí se va a hacer, pero con el cobro a mano".
 * Cuando se va la luz, el escáner no prende: al pasar un producto sale esta calculadora de pilas con la ETIQUETA del
 * producto (su precio) y tú tecleas el precio. La calculadora va sumando lo que metiste ("Llevas").
 *  - Teclas: los números del teclado, Retroceso y Enter. También se puede con el mouse.
 *  - "Igual que el anterior": si es el mismo producto que el último, pone el mismo precio.
 * Si tecleas de menos pierdes la diferencia; de más, el cliente reclama y baja la reputación (Checkout.typePrice).
 */
export class ManualPrice {
  constructor(root, game) {
    this.game = game;
    this.value = '';
    this.last = null; // { id, value }
    this.el = document.createElement('section');
    this.el.className = 'mp';
    this.el.hidden = true;
    this.el.innerHTML = `
      <header class="mp-head"><b>Sin luz: cobra a mano</b><small>Teclea el precio de la etiqueta</small></header>
      <div class="mp-tag"><span class="mp-name"></span><b class="mp-price"></b></div>
      <div class="mp-screen"><small>Llevas $<span class="mp-sum">0</span></small><b class="mp-val">0</b></div>
      <div class="mp-keys">${[7, 8, 9, 4, 5, 6, 1, 2, 3].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}
        <button type="button" data-k="back" aria-label="Borrar">←</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="is-ok">OK</button></div>
      <button type="button" class="mp-same" data-k="same" hidden>Igual que el anterior</button>`;
    root.appendChild(this.el);
    this.$ = (s) => this.el.querySelector(s);
    this.el.addEventListener('click', (e) => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (k) this._key(k);
    });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden || e.target.closest?.('input, textarea')) return;
      const q = this.game.checkout.question;
      if (q && !q.answered) return; // primero contesta la pregunta del cliente (teclas 1 / 2)
      if (/^[0-9]$/.test(e.key)) this._key(e.key);
      else if (e.key === 'Backspace') this._key('back');
      else if (e.key === 'Enter') this._key('ok');
      else return;
      e.preventDefault();
      e.stopImmediatePropagation(); // que los números no contesten preguntas ni cambien de vista
    }, { capture: true });
    const ev = game.events;
    ev.on('checkout:manualPrice', () => this._open());
    ev.on('checkout:typed', () => this._open());
    ev.on('checkout:sale', () => this._close());
    ev.on('customers:left', () => !game.checkout.manualItem && this._close());
    ev.on('view:changed', () => this._open());
  }

  _open() {
    const ck = this.game.checkout;
    const it = ck.manualItem;
    if (!it || this.game.views.current?.id !== 'cashier') return this._close();
    const fresh = this.el.hidden || this._item !== it;
    this._item = it;
    if (fresh) this.value = '';
    this.el.hidden = false;
    this.$('.mp-name').textContent = it.product.name;
    this.$('.mp-price').textContent = `$${formatMoney(it.product.price)}`;
    this.$('.mp-sum').textContent = formatMoney(ck.scannedTotal);
    this.$('.mp-same').hidden = !(this.last && this.last.id === it.product.id);
    this._render();
  }

  _close() {
    this.el.hidden = true;
    this._item = null;
  }

  _render() {
    this.$('.mp-val').textContent = this.value || '0';
  }

  _key(k) {
    const ck = this.game.checkout;
    if (!ck.manualItem) return this._close();
    SFX.click?.();
    if (k === 'back') this.value = this.value.slice(0, -1);
    else if (k === 'same') this.value = String(this.last.value);
    else if (k === 'ok') {
      if (!this.value) return SFX.error?.();
      const value = Number(this.value);
      const id = ck.manualItem.product.id;
      const result = ck.typePrice(value);
      this.last = { id, value };
      if (result === 'high') this.game.reputation?.add(-1, 'overcharge');
      if (result === 'low') this.game.hud?.notices?.toast('Cobraste de menos: esa diferencia la pierdes.');
      this.value = '';
      return this._open();
    } else if (this.value.length < 5) this.value = (this.value + k).replace(/^0+(?=\d)/, '');
    this._render();
  }
}
