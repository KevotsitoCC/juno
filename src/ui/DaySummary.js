import { formatMoney } from '../data/money.js';
import { SFX } from '../audio/sfx.js';

const LINE_MS = 85; // ms por renglón: "chu, chu, chu"

/**
 * Cierre del día (capa educativa) como TICKET que sale de la impresora de la caja (Etapa 16).
 *  - El estado de resultados sencillo, las metas y UN consejo, renglón por renglón con sonidito.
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
      <div class="tk-printer" aria-hidden="true"><i></i></div>
      <div class="tk-slot">
        <article class="tk-paper" aria-label="Ticket del cierre del día ${r.day}">${lines.join('')}<p class="tk-tear" aria-hidden="true"></p></article>
      </div>
      <footer class="tk-foot" hidden>
        <button type="button" class="hud-action sm-notebook">Abrir libreta</button>
        <button type="button" class="hud-action is-primary sm-next">Empezar día ${r.day + 1}</button>
      </footer>`;
    this.paper = this.el.querySelector('.tk-paper');
    this.foot = this.el.querySelector('.tk-foot');
    this.rows = [...this.paper.children];
    this.rows.forEach((el) => (el.hidden = true));
    this.shown = 0;
    this.paper.addEventListener('click', () => this._finish());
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

  /** Saca un renglón; el papel baja como si lo empujara la impresora. */
  _print() {
    if (this.el.hidden || this.shown >= this.rows.length) return this._done();
    const el = this.rows[this.shown++];
    el.hidden = false;
    el.classList.add('is-new');
    if (!el.classList.contains('tk-tear')) SFX.print();
    this.paper.scrollTop = this.paper.scrollHeight;
    this._timer = setTimeout(() => this._print(), el.classList.contains('tk-cut') ? LINE_MS * 0.6 : LINE_MS);
  }

  _finish() {
    if (this.shown >= this.rows.length) return;
    clearTimeout(this._timer);
    this.rows.forEach((el) => (el.hidden = false));
    this.shown = this.rows.length;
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
    this.el.hidden = true;
    this.el.classList.remove('is-torn');
  }
}
