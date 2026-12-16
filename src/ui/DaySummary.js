import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';

/** Etapa 18: el ticket ya viene escrito y sale en 3 jalones ("chu, chu, chu"), como una impresora de verdad. */
const STEPS = [0.66, 0.33, 0]; // cuánto del papel queda todavía adentro tras cada jalón
const STEP_MS = 430; // pausa entre jalones

/**
 * Cierre del día (capa educativa) como TICKET que sale de la impresora de la caja (Etapa 16).
 *  - El estado de resultados sencillo, las metas y UN consejo. Sale ya impreso, en 3 jalones con sonidito.
 *  - Clic en el ticket mientras imprime = sale todo de golpe.
 *  - Al terminar aparecen "Abrir libreta" y "Empezar día N".
 * Aparece una vez por día, cuando el reloj llega a la hora de cierre.
 */
export class DaySummary {
  constructor(root, game) {
    this.game = game;
    this._closedDay = null;
    this._timer = 0;
    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-summary tk';
    this.el.hidden = true;
    root.appendChild(this.el);

    game.events.on('market:status', ({ dayOver, day }) => {
      if (!dayOver || this._closedDay === day) return;
      this._closedDay = day;
      this.open(game.ledger.closeDay());
    });
    game.events.on('day:start', () => this.close());
    // Esc cierra el ticket: en la noche se puede acomodar la tienda y empezar el día con el botón de Mercado.
    window.addEventListener('keydown', (e) => e.key === 'Escape' && !this.el.hidden && this.close());
  }

  _lines(r, goals) {
    const m = (n) => `$${formatMoney(n)}`;
    const row = (a, b, cls = '') => `<p class="tk-row ${cls}"><span>${a}</span><b>${b}</b></p>`;
    const cut = '<p class="tk-cut" aria-hidden="true"></p>';
    const done = goals.filter((g) => g.done).length;
    return [
      '<p class="tk-logo">JUNO</p>',
      '<p class="tk-c">MINI SÚPER · TIJUANA, B.C.</p>',
      `<p class="tk-c">CIERRE DEL DÍA ${r.day}</p>`,
      cut,
      row('Ventas', m(r.sales)),
      row('− Costo de lo vendido', m(r.cost)),
      row('= Ganancia bruta', m(r.gross), 'is-sum'),
      r.overLoss ? row('− Cambio de más', m(r.overLoss), 'is-bad') : '',
      r.waste ? row('− Café tirado', m(r.waste), 'is-bad') : '',
      r.shortGain ? row('+ Cambio de menos', m(r.shortGain), 'is-bad') : '',
      r.bills ? row('− Luz (gasto fijo)', m(r.bills), 'is-bad') : '',
      cut,
      row(r.profit < 0 ? 'PÉRDIDA DEL DÍA' : 'GANANCIA DEL DÍA', `${r.profit < 0 ? '−' : ''}${m(Math.abs(r.profit))}`, `is-total${r.profit < 0 ? ' is-loss' : ''}`),
      row('Clientes atendidos', String(r.served)),
      row('Flujo de caja', `${r.cashFlow >= 0 ? '+' : '−'}${m(Math.abs(r.cashFlow))}`, r.cashFlow < 0 ? 'is-bad' : ''),
      cut,
      `<p class="tk-c">METAS ${'★'.repeat(done)}${'☆'.repeat(goals.length - done)}</p>`,
      ...goals.map((g) => `<p class="tk-goal${g.done ? ' is-done' : ''}"><i>${g.done ? '[x]' : '[ ]'}</i><span>${g.text}</span></p>`),
      cut,
      '<p class="tk-c">LO QUE APRENDISTE HOY</p>',
      `<p class="tk-lesson">${this.game.ledger.lesson(r)}</p>`,
      cut,
      '<p class="tk-c">¡GRACIAS POR SU PREFERENCIA!</p>',
      '<p class="tk-bars" aria-hidden="true"></p>',
    ].filter(Boolean);
  }

  open(r) {
    clearTimeout(this._timer);
    const goals = this.game.ledger.goalStatus(r);
    const lines = this._lines(r, goals);
    this.el.innerHTML = `
      <div class="tk-printer"><i aria-hidden="true"></i><button type="button" class="tk-x" aria-label="Cerrar el ticket" title="Cerrar (Esc). Puedes acomodar la tienda en la noche y empezar el día después.">×</button></div>
      <div class="tk-slot">
        <article class="tk-paper" aria-label="Ticket del cierre del día ${r.day}">${lines.join('')}<p class="tk-tear" aria-hidden="true"></p></article>
      </div>
      <footer class="tk-foot" hidden>
        <button type="button" class="hud-action sm-notebook">Abrir libreta</button>
        <button type="button" class="hud-action is-primary sm-next">Empezar día ${r.day + 1}</button>
      </footer>`;
    this.paper = this.el.querySelector('.tk-paper');
    this.foot = this.el.querySelector('.tk-foot');
    this.step = 0;
    this.paper.style.transform = 'translateY(-100%)';
    this.paper.addEventListener('click', () => this._finish());
    this.el.querySelector('.tk-x').addEventListener('click', () => this.close());
    this.el.querySelector('.sm-notebook').addEventListener('click', () => {
      this.close();
      this.game.hud.notebook.open('numbers');
    });
    this.el.querySelector('.sm-next').addEventListener('click', () => {
      this.close();
      if (this.game.dayCycle.dayOver) this.game.dayCycle.startNextDay();
    });
    this.el.hidden = false;
    this._timer = setTimeout(() => this._print(), 350);
  }

  /** Un jalón: el papel (ya escrito) sale otro pedazo de la impresora. */
  _print() {
    if (this.el.hidden) return;
    if (this.step >= STEPS.length) return this._done();
    this.paper.classList.add('is-feeding');
    this.paper.style.transform = `translateY(${-STEPS[this.step++] * 100}%)`;
    SFX.print();
    setTimeout(() => SFX.print(), 70);
    this._timer = setTimeout(() => this._print(), STEP_MS);
  }

  _finish() {
    if (this.step >= STEPS.length) return;
    clearTimeout(this._timer);
    this.step = STEPS.length;
    this.paper.style.transform = 'none';
    this._done();
  }

  _done() {
    if (!this.foot.hidden) return;
    SFX.tear();
    this.el.classList.add('is-torn');
    this.paper.scrollTop = 0;
    this.foot.hidden = false;
  }

  close() {
    clearTimeout(this._timer);
    const was = !this.el.hidden;
    this.el.hidden = true;
    if (was) this.game.events.emit('summary:closed', {}); // Etapa 20: la primera noche sale la explicación
    this.el.classList.remove('is-torn');
  }
}
