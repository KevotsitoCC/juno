import { formatMoney, DENOMINATION_BY_VALUE } from '../data/money.js';
import { px } from './computer/osIcons.js';

/**
 * Panel de la venta en curso (solo en la vista de cajero):
 * pregunta del cliente (con respuestas), calentables por preparar, ticket con los productos, total, con cuánto pagó, el cambio que llevas en la mano
 * y los botones de apoyo (abrir/cerrar caja, borrar, entregar).
 * El cambio se muestra (aquí y en la pantalla de la caja) salvo en "modo reto", donde el jugador lo calcula.
 */
/** Luminancia aproximada (0–1) de un color 0xRRGGBB, para elegir texto claro u oscuro. */
const luminance = (c) => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;

export class CheckoutPanel {
  constructor(mount, game) {
    this.game = game;
    this.el = document.createElement('section');
    this.el.className = 'hud-checkout';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'polite');
    this.el.innerHTML = `
      <header class="co-head"><span class="co-type"></span><span class="co-title">Venta</span></header>
      <div class="co-question" hidden><p></p><div class="co-answers"></div></div>
      <ul class="co-orders"></ul>
      <ul class="co-items"></ul>
      <div class="co-row co-total"><span>Total</span><strong></strong></div>
      <div class="co-row co-paid"><span>Pagó con</span><strong></strong></div>
      <div class="co-row co-change"><span>Cambio</span><strong></strong></div>
      <label class="co-mode"><input type="checkbox" class="co-mode-input"> Modo reto: calcula tú el cambio</label>
      <p class="co-hint"></p>
      <div class="co-hand">
        <div class="co-row"><span>En tu mano</span><strong class="co-hand-total"></strong></div>
        <div class="co-chips"></div>
      </div>
      <div class="co-buttons">
        <button type="button" class="hud-action co-drawer"></button>
        <button type="button" class="hud-action co-clear">Borrar</button>
        <button type="button" class="hud-action is-primary co-deliver"></button>
      </div>
    `;
    mount.appendChild(this.el);
    // Etapa 20.2 (pedido del equipo): la tarjeta ya NO se muestra (lo de la venta sale en la pantalla de la caja,
    // la pregunta en el diálogo, los calentables en sus tickets y las instrucciones en CashierCoach).
    // Se queda oculta porque sus botones calculan el estado de "entregar" (Espacio). Solo queda esta pastilla
    // con el dinero que llevas en la mano (en el cajón no se ve la pantalla de la caja).
    // Feedback 2026-12-17: tres botones separados (antes "Espacio" y "borrar todo" iban juntos en la pastilla):
    // Regresar la última moneda/billete · Borrar todo · Entregar (Espacio).
    this.handPill = document.createElement('div');
    this.handPill.className = 'hud-hand';
    this.handPill.hidden = true;
    this.handPill.innerHTML = `<span class="hh-total">${px('hand')} En tu mano <b>$0</b></span>
      <div class="hh-btns">
        <button type="button" class="hh-btn is-undo" data-hand="undo" title="Regresar al cajón lo último que agarraste">↶ Regresar una</button>
        <button type="button" class="hh-btn is-clear" data-hand="clear" title="Regresar todo al cajón">✕ Borrar todo</button>
        <button type="button" class="hh-btn is-give" data-hand="give">Entregar <kbd>Espacio</kbd></button>
      </div>`;
    mount.appendChild(this.handPill);
    this.handPill.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hand]');
      if (!b) return;
      if (b.dataset.hand === 'undo') game.checkout.undoHand();
      else if (b.dataset.hand === 'clear') game.checkout.clearHand();
      else if (!this.$.deliver.hidden && !this.$.deliver.disabled) this.$.deliver.click();
    });
    const $ = (s) => this.el.querySelector(s);
    // Etapa 18: si intentas cobrar sin contestar, la pregunta tiembla y te lo recuerda.
    game.events.on('checkout:needAnswer', () => {
      const q = this.$.question;
      q.classList.remove('is-nudge');
      void q.offsetWidth;
      q.classList.add('is-nudge');
      game.hud?.notices?.toast('Primero contesta lo que te preguntó el cliente.');
    });
    this.$ = { question: $('.co-question'), questionText: $('.co-question p'), answers: $('.co-answers'), orders: $('.co-orders'), type: $('.co-type'), items: $('.co-items'), total: $('.co-total strong'), paid: $('.co-paid'), paidValue: $('.co-paid strong'), hint: $('.co-hint'), hand: $('.co-hand'), handTotal: $('.co-hand-total'), chips: $('.co-chips'), drawer: $('.co-drawer'), clear: $('.co-clear'), deliver: $('.co-deliver'), change: $('.co-change'), changeValue: $('.co-change strong'), mode: $('.co-mode-input') };
    this.$.mode.checked = !game.settings.get('showChange');
    this.$.mode.addEventListener('change', () => {
      game.settings.set('showChange', !this.$.mode.checked);
      this._render(game.checkout.snapshot());
    });
    // Si el modo cambia desde otro lado, la casilla y la cuenta se actualizan.
    game.events.on('settings:changed', ({ key, value }) => {
      if (key !== 'showChange') return;
      this.$.mode.checked = !value;
      this._render(game.checkout.snapshot());
    });

    const view = () => game.views.current;
    this.$.drawer.addEventListener('click', () => view()?.tilt?.(game.checkout.drawerOpen ? -1 : 1));
    this.$.clear.addEventListener('click', () => game.checkout.clearHand());
    this.$.deliver.addEventListener('click', () => game.checkout.deliver());
    // Espacio = entregar / cobrar (Etapa 17: no hay que atinarle al botón).
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat || game.views.current?.id !== 'cashier' || game.computer?.isOpen) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const b = this.$.deliver;
      e.preventDefault();
      if (!b.hidden && !b.disabled) b.click();
    });
    this.$.answers.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-answer]');
      if (btn) game.checkout.answer(Number(btn.dataset.answer));
    });
    this.$.chips.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-index]');
      if (chip) game.checkout.removeFromHand(Number(chip.dataset.index));
    });

    game.events.on('checkout:changed', (s) => this._render(s));
    game.events.on('view:changed', () => this._render(game.checkout.snapshot()));
  }

  _render(s) {
    const inCashier = this.game.views.current?.id === 'cashier';
    // Etapa 20.2 (pedido del equipo): mientras atiendes no hay tarjeta; la pregunta sale junto al diálogo
    // del cliente (DialogBox) y el ticket se ve en la pantalla de la caja. La tarjeta solo aparece
    // si hay calentables por preparar o al cobrar (el dinero que llevas en la mano y "Entregar").
    const pendingOrders = s.orders.some((o) => o.state !== 'done');
    const paying = s.phase === 'paying' || s.phase === 'settling';
    const shown = inCashier && (paying || (s.phase === 'bagging' && pendingOrders));
    this.el.hidden = true;
    this.handPill.hidden = !(inCashier && s.phase === 'paying' && s.hand.length);
    if (!this.handPill.hidden) this.handPill.querySelector('.hh-total b').textContent = `$${formatMoney(s.handTotal)}`;
    if (!shown) return;
    const $ = this.$;
    const type = s.customer?.type;
    $.type.textContent = type?.label ?? '';
    $.type.style.setProperty('--type-color', type ? `#${type.color.toString(16).padStart(6, '0')}` : 'transparent');
    $.type.classList.toggle('is-light', !!type && luminance(type.color) > 0.6);

    $.items.innerHTML = s.items
      .map((it) => `<li class="${it.bagged ? 'is-bagged' : it.scanned ? 'is-scanned' : 'is-pending'}"><span>${it.bagged ? '✓ ' : ''}${it.name}</span><span>${it.scanned ? formatMoney(it.price) : 'sin escanear'}</span></li>`)
      .join('');
    $.orders.innerHTML = s.orders
      .filter((o) => o.state !== 'done')
      .map((o) => `<li class="is-${o.state}"><span>${o.name}${o.coffee ? '' : ` · ${o.device}`}</span><span>${o.state === 'cooking' ? `${Math.ceil(o.t)} s…` : o.state === 'ready' ? '¡listo! sácalo' : o.coffee ? 'sírvelo' : 'por preparar'}</span></li>`)
      .join('');
    const q = null; // las preguntas ya no van aquí (DialogBox)
    $.question.hidden = true;
    $.items.hidden = true;
    $.mode.closest('.co-mode').hidden = true; // "Modo reto" se cambia en Ajustes
    if (q) {
      $.questionText.textContent = `«${q.text}»`;
      const html = q.answers.map((a, i) => `<button type="button" class="hud-action" data-answer="${i}">${a}</button>`).join('');
      if ($.answers.innerHTML !== html) $.answers.innerHTML = html;
    }
    $.total.textContent = formatMoney(s.phase === 'bagging' ? s.scannedTotal : s.total);
    $.total.parentElement.hidden = !paying;
    $.paid.hidden = !paying;
    $.paidValue.textContent = formatMoney(s.paid);

    const due = s.paid - s.total;
    const showChange = this.game.settings.get('showChange');
    $.change.hidden = !paying;
    $.changeValue.textContent = showChange ? formatMoney(Math.max(0, due)) : '¿?';
    let hint = '';
    const waiting = s.orders.filter((o) => o.state === 'waiting');
    const ready = s.orders.filter((o) => o.state === 'ready');
    if (s.phase === 'bagging' && s.coffeeHint && !ready.length) hint = s.coffeeHint;
    else if (s.phase === 'bagging' && ready.length) hint = `¡Listo! Haz clic en ${[...new Set(ready.map((o) => o.device.toLowerCase()))].join(', ')} para sacarlo.`;
    else if (s.phase === 'bagging' && waiting.length) hint = `Voltea (A / D) al mueble de atrás y haz clic en: ${[...new Set(waiting.map((o) => o.device.toLowerCase()))].join(', ')}.`;
    else if (s.phase === 'bagging' && s.orders.some((o) => o.state === 'cooking')) hint = 'Preparando… mientras, embolsa lo demás.';
    else if (s.phase === 'bagging' && s.scanned < s.items.length) hint = `Pasa cada producto por el escáner (cuadro rojo) y luego a la bolsa (${s.scanned}/${s.items.length} escaneados).`;
    else if (s.phase === 'bagging') hint = `Arrastra cada producto a la bolsa de papel (${s.bagged}/${s.items.length}).`;
    else if (s.phase === 'paying' && due === 0) hint = 'Pagó exacto. Haz clic en la charola para despedirlo.';
    else if (s.phase === 'paying' && s.paymentOnTray) hint = 'Mira abajo (borde inferior o S) para abrir la caja.';
    else if (s.phase === 'paying' && s.drawerOpen) hint = 'Haz clic en el dinero para tomar el cambio. Luego mira arriba.';
    else if (s.phase === 'paying') hint = 'Haz clic en la charola para dejar el cambio.';
    else if (s.phase === 'settling') hint = 'El cliente cuenta su cambio…';
    $.hint.textContent = hint;

    $.hand.hidden = !(s.phase === 'paying' && due > 0);
    $.handTotal.textContent = formatMoney(s.handTotal);
    $.chips.innerHTML = s.hand
      .map((v, i) => {
        const d = DENOMINATION_BY_VALUE[v];
        return `<button type="button" class="co-chip is-${d.kind}" data-index="${i}" style="--chip:#${d.color.toString(16).padStart(6, '0')}" title="Quitar">${v}</button>`;
      })
      .join('');

    $.drawer.hidden = !(s.phase === 'paying' && due > 0);
    $.drawer.textContent = s.drawerOpen ? 'Cerrar caja ↑' : 'Abrir caja ↓';
    $.clear.hidden = $.hand.hidden || !s.hand.length;
    $.deliver.hidden = s.phase !== 'paying';
    $.deliver.disabled = s.paymentOnTray && due > 0;
    $.deliver.innerHTML = `${due === 0 ? 'Despedir' : `Entregar ${formatMoney(s.handTotal)}`} <kbd class="co-key">Espacio</kbd>`;
  }
}
