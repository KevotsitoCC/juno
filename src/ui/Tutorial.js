import { ICONS } from './illustrations.js';

/**
 * Tutorial guiado de la primera partida (capa educativa).
 * Cada paso es una tarjeta: los de lectura esperan "Siguiente" (con el reloj en pausa),
 * los de acción esperan a que el jugador haga la cosa (abrir, cobrar, pedir…).
 * Se puede saltar; al terminarlo se guarda en Settings (tutorialDone) y no vuelve a salir.
 */
const STEPS = [
  {
    art: 'market',
    title: '¡Bienvenido a JUNO!',
    text: 'Eres dueño de una tiendita de barrio. Tu meta: que gane dinero. Cada producto tiene un <b>costo</b> (lo que pagas al proveedor) y un <b>precio</b> (lo que cobras). La diferencia es tu <b>ganancia</b>.',
    next: 'Siguiente',
  },
  {
    art: 'market',
    title: 'Abre la tienda',
    text: 'Haz clic en el letrerito <b>ABIERTO / CERRADO</b> que cuelga en la puerta (o en el botón <b>Abrir tienda</b> de abajo). Ojo: el reloj corre aunque esté cerrada.',
    wait: 'market:status',
    when: ({ isOpen }) => isOpen,
  },
  {
    art: 'cashier',
    title: 'Ve a la caja',
    text: 'Cuando un cliente llegue al mostrador te avisaremos. Entra a la vista <b>Cajero</b> (tecla <kbd>2</kbd>).',
    wait: 'view:changed',
    when: ({ view }) => view.id === 'cashier',
  },
  {
    art: 'cashier',
    title: 'Cobra y da el cambio',
    text: 'Arrastra cada producto a la bolsa. Luego mira abajo (<kbd>S</kbd>) para abrir la caja y da el cambio: <b>pago − total</b>. Si das de más, pierdes dinero.',
    wait: 'checkout:sale',
  },
  {
    art: 'manage',
    title: '¡Primera venta!',
    text: 'Abre tu <b>Libreta</b> (botón abajo a la derecha o tecla <kbd>L</kbd>): ahí están tus metas del día, tus números y los conceptos que vas descubriendo.',
    wait: 'notebook:open',
    next: 'Después',
  },
  {
    art: 'restock',
    title: 'Mantén la tienda surtida',
    text: 'En la caja, voltea a la derecha: ahí está la <b>computadora</b>. Con ella pides mercancía, ves tu dinero, revisas los estantes y acomodas la tienda. Las cajas del pedido llegan afuera: haz clic en ellas. Si tu <b>reputación</b> sube, el mayorista te fía más.',
    next: '¡A vender!',
  },
];

export class Tutorial {
  constructor(root, game) {
    this.game = game;
    this.index = -1;
    this._off = null;
    this.el = document.createElement('aside');
    this.el.className = 'hud-tutorial';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  get active() {
    return this.index >= 0;
  }

  /** Empieza solo si el jugador no lo ha terminado antes. */
  maybeStart() {
    if (!this.game.settings.get('tutorialDone')) this.start();
  }

  start() {
    this._go(0);
  }

  finish() {
    this._off?.();
    this._off = null;
    this.index = -1;
    this.el.hidden = true;
    this.game.dayCycle.pause('tutorial', false);
    this.game.settings.set('tutorialDone', true);
  }

  _go(i) {
    this._off?.();
    this._off = null;
    if (i >= STEPS.length) return this.finish();
    this.index = i;
    const step = STEPS[i];
    // Los pasos de solo lectura detienen el reloj para leer con calma.
    this.game.dayCycle.pause('tutorial', !step.wait);
    this.el.innerHTML = `
      <div class="tu-art">${ICONS[step.art] ?? ''}</div>
      <div class="tu-body">
        <p class="tu-step">Paso ${i + 1} de ${STEPS.length}</p>
        <h3>${step.title}</h3>
        <p>${step.text}</p>
        <div class="tu-actions">
          <button type="button" class="hud-action is-subtle tu-skip">Saltar tutorial</button>
          ${step.next ? `<button type="button" class="hud-action is-primary tu-next">${step.next}</button>` : '<span class="tu-wait">Esperando a que lo hagas…</span>'}
        </div>
      </div>`;
    this.el.hidden = false;
    this.el.classList.remove('is-entering');
    void this.el.offsetWidth;
    this.el.classList.add('is-entering');
    this.el.querySelector('.tu-skip').addEventListener('click', () => this.finish());
    this.el.querySelector('.tu-next')?.addEventListener('click', () => this._go(i + 1));
    if (step.wait) {
      this._off = this.game.events.on(step.wait, (payload) => {
        if (!step.when || step.when(payload ?? {})) queueMicrotask(() => this.index === i && this._go(i + 1));
      });
    }
  }
}
