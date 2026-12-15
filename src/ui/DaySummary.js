import { goalsHTML, statementHTML } from './Notebook.js';
import { ICONS } from './illustrations.js';

/**
 * Resumen al terminar el día (capa educativa): estado de resultados sencillo,
 * metas cumplidas y UN consejo según cómo le fue al jugador.
 * Aparece una vez por día, cuando el reloj llega a la hora de cierre.
 */
export class DaySummary {
  constructor(root, game) {
    this.game = game;
    this._closedDay = null;
    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-summary';
    this.el.hidden = true;
    root.appendChild(this.el);

    game.events.on('market:status', ({ dayOver, day }) => {
      if (!dayOver || this._closedDay === day) return;
      this._closedDay = day;
      this.open(game.ledger.closeDay());
    });
    game.events.on('day:start', () => this.close());
  }

  open(r) {
    const goals = this.game.ledger.goalStatus(r);
    const done = goals.filter((g) => g.done).length;
    const stars = goals.map((g) => `<b class="${g.done ? 'is-on' : ''}">★</b>`).join('');
    this.el.innerHTML = `
      <header class="md-head"><i class="md-art">${ICONS.notebook}</i><h2>Cierre del día ${r.day}</h2><button type="button" class="md-close" aria-label="Cerrar">×</button></header>
      <div class="sm-grid">
        <div>${statementHTML(r)}</div>
        <div>
          <h3 class="nb-h">Metas <span class="sm-stars" aria-label="${done} de ${goals.length}">${stars}</span></h3>
          ${goalsHTML(goals)}
          <div class="sm-lesson"><b>Lo que aprendiste hoy</b><p>${this.game.ledger.lesson(r)}</p></div>
        </div>
      </div>
      <footer class="md-foot">
        <button type="button" class="hud-action sm-notebook">Abrir libreta</button>
        <button type="button" class="hud-action is-primary sm-next">Empezar día ${r.day + 1}</button>
      </footer>`;
    this.el.querySelector('.md-close').addEventListener('click', () => this.close());
    this.el.querySelector('.sm-notebook').addEventListener('click', () => {
      this.close();
      this.game.hud.notebook.open('numbers');
    });
    this.el.querySelector('.sm-next').addEventListener('click', () => {
      this.close();
      if (this.game.dayCycle.dayOver) this.game.dayCycle.startNextDay();
    });
    this.el.hidden = false;
  }

  close() {
    this.el.hidden = true;
  }
}
