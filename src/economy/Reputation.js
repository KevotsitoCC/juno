import { REPUTATION_CONFIG } from '../data/gameConfig.js';

/**
 * Reputación de la tienda (0–100). Se queda de un día a otro.
 *  - Sube: cobrar bien, responder bien a las preguntas, buena nota del Mystery Shopper.
 *  - Baja: cambio de menos, clientes que se van (por esperar, por falta de producto),
 *          precios caros, basura en el piso, molestias de cada tipo de cliente.
 *  - Efecto: con más reputación llegan clientes más seguido (spawnFactor).
 *
 * Eventos: 'reputation:changed' { value, delta, reason, today }
 */
export class Reputation {
  constructor({ events, trash }) {
    this.events = events;
    this.trash = trash;
    this.value = REPUTATION_CONFIG.start;
    this.today = 0; // cambio acumulado del día
    this._hourAcc = 0;

    const D = REPUTATION_CONFIG.deltas;
    events.on('checkout:sale', ({ result }) => this.add(D[result] ?? 0, result));
    events.on('customers:left', ({ reason }) => D[reason] && this.add(D[reason], reason));
    events.on('customer:dislike', () => this.add(D.dislike, 'dislike'));
    events.on('customer:tooExpensive', () => this.add(D.too_expensive, 'too_expensive'));
    events.on('checkout:answer', ({ good }) => this.add(good ? D.good_answer : D.bad_answer, good ? 'good_answer' : 'bad_answer'));
    events.on('mystery:report', ({ delta }) => this.add(delta, 'mystery'));
    events.on('checkout:prepMissing', () => this.add(D.prep_missing, 'prep_missing'));
    events.on('coffee:served', ({ issues, refused }) =>
      this.add(refused ? D.coffee_refused : issues.length ? D.coffee_issue * issues.length : D.coffee_good, 'coffee'),
    );
    // Etapa 19: sopas y microondas a mano cuentan igual que el café.
    events.on('prep:served', ({ issues, refused }) =>
      this.add(refused ? D.coffee_refused : issues.length ? D.coffee_issue * issues.length : D.coffee_good, 'prep'),
    );
    events.on('day:start', () => {
      this.today = 0;
      this._emit(0, 'day');
    });
  }

  /** Multiplicador del tiempo entre llegadas de clientes (menos = llegan más seguido). */
  get spawnFactor() {
    const { spawnAt0, spawnAt100 } = REPUTATION_CONFIG;
    return spawnAt0 + (spawnAt100 - spawnAt0) * (this.value / 100);
  }

  /** Estrellas (0–5) para mostrar. */
  get stars() {
    return Math.round(this.value / 10) / 2;
  }

  add(delta, reason) {
    if (!delta) return;
    if (delta > 0 && reason !== 'mystery' && reason !== 'decor') delta *= REPUTATION_CONFIG.gainFactor ?? 1; // la decoración se quita igual que se pone
    const before = this.value;
    this.value = Math.max(0, Math.min(100, this.value + delta));
    const real = this.value - before;
    this.today += real;
    this._emit(real, reason);
  }

  /** Por minutos de juego con el mercado abierto: la basura en el piso baja la reputación. */
  tick(gameMinutes) {
    this._hourAcc += gameMinutes;
    if (this._hourAcc < 60) return;
    this._hourAcc -= 60;
    const n = this.trash.count;
    if (n) this.add(REPUTATION_CONFIG.trashPerHour * n, 'trash');
  }

  _emit(delta, reason) {
    this.events.emit('reputation:changed', { value: this.value, delta, reason, today: this.today });
  }
}
