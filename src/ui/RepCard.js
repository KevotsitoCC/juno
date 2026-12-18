import { px } from './computer/osIcons.js';
/**
 * Reputación explicada (Etapa 15: "nunca se explica lo de la reputación").
 *  - Tocar la reputación en la barra de arriba abre una tarjeta corta: qué la sube, qué la baja,
 *    para qué sirve y los últimos cambios de hoy con su motivo.
 *  - Cada cambio sale flotando junto a la estrella ("+1 Cambio exacto"), para ver la causa en el momento.
 *  - La primera vez que cambia en la partida, un aviso dice que se puede tocar para ver por qué.
 * Poco texto, a propósito: íconos y frases cortas.
 */
export const REP_REASONS = {
  ok: 'Cambio exacto',
  overReturn: 'Te regresó lo de más',
  shortSmall: 'Cambio de menos',
  shortBig: 'Cambio muy incompleto',
  impatient: 'Se cansó de esperar',
  no_stock: 'No encontró producto',
  queue_full: 'Fila llena',
  dirty: 'Tienda sucia',
  crowded: 'Mucha gente',
  too_expensive: 'Precios caros',
  dislike: 'Algo no le gustó',
  good_answer: 'Buena respuesta',
  bad_answer: 'Mala respuesta',
  prep_missing: 'No había su calentable',
  coffee: 'Café',
  mystery: 'Mystery Shopper',
  trash: 'Basura en el piso',
  closing: 'Clientes sin atender al cierre',
  decor: 'Adorno nuevo',
  decor_fade: 'Ya no es novedad (adorno)',
  windows: 'Ventanas sucias',
  thief_caught: 'Cachaste al ratero',
  beto_paid: 'Don Beto cumplió',
  pets: 'Tus mascotas',
  overcharge: 'Cobraste de más (apagón)',
  alien: 'Cliente de otro planeta',
};

const UP = [
  ['coin', 'Cambio exacto'],
  ['chat', 'Responder bien'],
  ['coffee', 'Café bien hecho'],
  ['magnifier', 'Mystery Shopper feliz'],
];
const DOWN = [
  ['hourglass', 'Hacer esperar'],
  ['box', 'Que falte producto'],
  ['bill', 'Precios caros'],
  ['trash', 'Basura en el piso'],
  ['coin', 'Cambio de menos'],
];

export class RepCard {
  constructor(root, game) {
    this.game = game;
    this.log = []; // cambios de hoy { delta, label }
    this.chip = root.querySelector('.hud-rep');
    this.floatAt = root.querySelector('.hud-clock') ?? this.chip; // Etapa 16: la estrella ya no está arriba; los cambios salen bajo el reloj
    this.chip.setAttribute('role', 'button');
    this.chip.tabIndex = 0;
    this.chip.title = 'Toca para ver cómo funciona la reputación';

    this.el = document.createElement('section');
    this.el.className = 'hud-repcard';
    this.el.hidden = true;
    root.appendChild(this.el);

    this.chip.addEventListener('click', () => this.toggle());
    this.chip.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && this.toggle());
    window.addEventListener('pointerdown', (e) => {
      if (!this.el.hidden && !this.el.contains(e.target) && !this.chip.contains(e.target)) this.close();
    });

    game.events.on('reputation:changed', ({ delta, reason }) => {
      if (reason === 'day') this.log = [];
      if (!delta || reason === 'load' || reason === 'day') return;
      const label = REP_REASONS[reason] ?? 'Reputación';
      this.log.unshift({ delta, label });
      this.log.length = Math.min(this.log.length, 6);
      this._float(delta, label);
      if (!game.settings.get('repExplained')) {
        game.settings.set('repExplained', true);
        game.hud.notices.toast('Tu reputación cambió. En la compu, app Banco, ves por qué y para qué sirve.');
      }
      if (!this.el.hidden) this._render();
    });
  }

  toggle() {
    if (this.el.hidden) this.open();
    else this.close();
  }

  open() {
    this._render();
    this.el.hidden = false;
  }

  close() {
    this.el.hidden = true;
  }

  _render() {
    const rep = this.game.reputation;
    const v = Math.round(rep.value);
    const chips = (list, cls) => list.map(([i, t]) => `<li class="${cls}">${px(i)}${t}</li>`).join('');
    const fmt = (d) => `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 10) / 10)}`;
    const today = this.log.length
      ? this.log.map((l) => `<li class="${l.delta > 0 ? 'is-up' : 'is-down'}"><b>${fmt(l.delta)}</b>${l.label}</li>`).join('')
      : '<li class="is-empty">Todavía nada hoy.</li>';
    this.el.innerHTML = `
      <header><b>Reputación ${v}</b><span>de 100</span><button type="button" aria-label="Cerrar">✕</button></header>
      <p class="rc-what">Es lo que la colonia piensa de tu tienda.</p>
      <div class="rc-bar"><i style="width:${v}%"></i></div>
      <div class="rc-cols">
        <div><h4>▲ Sube con</h4><ul>${chips(UP, 'is-up')}</ul></div>
        <div><h4>▼ Baja con</h4><ul>${chips(DOWN, 'is-down')}</ul></div>
      </div>
      <p class="rc-why">Más reputación = <b>más clientes</b> y el mayorista te <b>fía más mercancía</b>.</p>
      <h4 class="rc-h">Hoy</h4>
      <ul class="rc-log">${today}</ul>`;
    this.el.querySelector('header button').addEventListener('click', () => this.close());
  }

  /** "+1 Cambio exacto" que sube y se desvanece junto a la estrella. */
  _float(delta, label) {
    const f = document.createElement('span');
    f.className = `hud-repfloat ${delta > 0 ? 'is-up' : 'is-down'}`;
    f.textContent = `${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta * 10) / 10)} ${label}`;
    // Feedback 2026-12-16: varios cambios seguidos se encimaban. Cada uno toma el primer renglón libre
    // debajo del reloj (uno abajo del otro) y lo suelta al desaparecer.
    this._rows ??= [];
    let row = this._rows.indexOf(undefined);
    if (row < 0) row = this._rows.length;
    this._rows[row] = f;
    if (row) f.style.bottom = `${-26 - row * 26}px`;
    this.floatAt.appendChild(f);
    f.addEventListener('animationend', () => {
      f.remove();
      this._rows[row] = undefined;
      while (this._rows.length && this._rows[this._rows.length - 1] === undefined) this._rows.pop();
    });
  }
}
