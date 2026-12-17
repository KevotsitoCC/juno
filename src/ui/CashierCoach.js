/**
 * Entrenador de la caja (Etapa 20.2): en las primeras ventas sale un globito arriba que dice qué hacer
 * en ese momento (escanear, embolsar, contestar, calentar, cobrar, dar el cambio). Reemplaza las
 * instrucciones que antes estaban en la tarjeta de la venta, que ya no se muestra.
 *
 * - Se apaga solo después de COACH_SALES ventas completas (settings.coachSales).
 * - No sale mientras corre el tutorial ni fuera de la vista de cajero.
 * - Se revisa 4 veces por segundo (no en cada frame) para no gastar.
 */
import { formatMoney } from '../data/money.js';
import { osIcon } from './computer/osIcons.js';

export const COACH_SALES = 3;

export class CashierCoach {
  constructor(mount, game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'hud-coach';
    this.el.hidden = true;
    this.el.innerHTML = '<i class="cc-icon" aria-hidden="true"></i><p class="cc-text"></p><small class="cc-count"></small>';
    mount.appendChild(this.el);
    this.icon = this.el.querySelector('.cc-icon');
    this.text = this.el.querySelector('.cc-text');
    this.count = this.el.querySelector('.cc-count');
    this._t = 0;
    this._key = '';
    game.events.on('checkout:delivered', () => {
      const n = (game.settings.get('coachSales') ?? 0) + 1;
      game.settings.set('coachSales', n);
    });
  }

  get done() {
    return (this.game.settings.get('coachSales') ?? 0) >= COACH_SALES;
  }

  update(dt) {
    this._t -= dt;
    if (this._t > 0) return;
    this._t = 0.25;
    const tip = this._tip();
    this.el.hidden = !tip;
    if (!tip || tip.key === this._key) return;
    this._key = tip.key;
    this.icon.innerHTML = osIcon(tip.icon); // icono pixelado (antes emoji)
    this.text.innerHTML = tip.text;
    this.count.textContent = `Venta ${(this.game.settings.get('coachSales') ?? 0) + 1} de ${COACH_SALES} con ayuda`;
    this.el.classList.remove('is-pop');
    void this.el.offsetWidth;
    this.el.classList.add('is-pop');
  }

  /** Qué decir ahora (o null). */
  _tip() {
    const g = this.game;
    const view = g.views.current;
    if (this.done || view?.id !== 'cashier' || g.hud?.tutorial?.active || g.computer?.isOpen) return null;
    const c = g.checkout;
    if (c.phase === 'idle') return null;
    const s = c.snapshot();
    const tilted = !!view.tilted;
    if (s.question && !s.question.answered) return { key: 'q', icon: 'chat', text: 'El cliente te preguntó algo: <b>elige una respuesta</b> abajo (o teclas 1 / 2).' };
    if (s.phase === 'bagging') {
      const ready = s.orders.filter((o) => o.state === 'ready');
      const waiting = s.orders.filter((o) => o.state === 'waiting');
      if (ready.length) return { key: 'ready', icon: 'check', text: '¡Ya está! <b>Haz clic en el aparato</b> para sacarlo.' };
      if (s.coffeeHint) return { key: `cf${s.coffeeHint}`, icon: 'coffee', text: s.coffeeHint };
      if (waiting.length) return { key: 'wait', icon: 'fire', text: 'Pidió algo caliente: mira su <b>ticket</b> arriba. Voltea con <b>A / D</b> al mueble de atrás.' };
      if (s.orders.some((o) => o.state === 'cooking')) return { key: 'cook', icon: 'hourglass', text: 'Se está calentando… mientras, <b>embolsa</b> lo demás.' };
      if (s.scanned < s.items.length) return { key: 'scan', icon: 'cart', text: '<b>Arrastra</b> cada producto al <b>cuadro rojo</b> para escanearlo.' };
      return { key: 'bag', icon: 'bag', text: 'Ahora arrástralos a la <b>bolsa de papel</b>.' };
    }
    if (s.phase === 'paying') {
      const due = s.paid - s.total;
      if (due === 0) return { key: 'exact', icon: 'hand', text: 'Pagó exacto: <b>haz clic en la charola</b> para despedirlo.' };
      if (!tilted && !s.hand.length) return { key: 'look', icon: 'bill', text: `Te pagó <b>$${formatMoney(s.paid)}</b>. Mira la pantalla: el <b>cambio</b> es lo que le regresas. Mira abajo (<b>S</b>) para abrir la caja.` };
      if (tilted && s.handTotal < due) return { key: `take${s.handTotal}`, icon: 'coin', text: `Toca billetes y monedas hasta juntar el cambio${g.settings.get('showChange') ? ` (<b>$${formatMoney(due)}</b>)` : ''}. Llevas <b>$${formatMoney(s.handTotal)}</b>.` };
      return { key: 'give', icon: 'hand', text: 'Listo: presiona <b>Espacio</b> (o mira arriba y toca la charola) para darle su cambio.' };
    }
    if (s.phase === 'settling') return { key: 'settle', icon: 'receipt', text: 'El cliente cuenta su cambio…' };
    return null;
  }
}
