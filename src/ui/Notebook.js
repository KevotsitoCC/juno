import { CONCEPTS } from '../edu/concepts.js';
import { formatMoney } from '../data/money.js';

/**
 * "Libreta del emprendedor": la parte educativa a la vista del jugador.
 *  - Metas de hoy (con su avance en vivo).
 *  - Tus números: el día de hoy y los días pasados (ventas, costo, ganancia, flujo de caja).
 *  - Conceptos: los que ya descubriste jugando (los demás aparecen bloqueados con una pista).
 * Se abre con el botón "Libreta" (o la tecla L).
 */
export class Notebook {
  constructor(root, game) {
    this.game = game;
    this.tab = 'goals';
    this.el = document.createElement('section');
    this.el.className = 'hud-modal hud-notebook';
    this.el.hidden = true;
    // Etapa 16: una libreta de verdad (espiral, hojas rayadas, separadores y letra de lápiz).
    this.el.innerHTML = `
      <nav class="nb-tabs" role="tablist">
        <button type="button" data-tab="goals" role="tab">Metas</button>
        <button type="button" data-tab="numbers" role="tab">Números</button>
        <button type="button" data-tab="concepts" role="tab">Conceptos</button>
      </nav>
      <div class="nb-spiral" aria-hidden="true"></div>
      <div class="nb-page">
        <header class="nb-title"><h2>Libreta del emprendedor</h2><button type="button" class="md-close" aria-label="Cerrar">×</button></header>
        <div class="md-scroll nb-body"></div>
        <footer class="nb-foot"><button type="button" class="nb-tutorial">↺ ver el tutorial otra vez</button></footer>
      </div>
    `;
    root.appendChild(this.el);
    this.body = this.el.querySelector('.nb-body');
    this.el.querySelector('.md-close').addEventListener('click', () => this.close());
    this.el.querySelectorAll('.nb-tabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.tab)));
    this.el.querySelector('.nb-tutorial').addEventListener('click', () => {
      this.close();
      game.hud.tutorial.start();
    });
    window.addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea')) return;
      if (e.key === 'l' || e.key === 'L') this.toggle();
      if (e.key === 'Escape' && !this.el.hidden) this.close();
    });
    for (const ev of ['checkout:stats', 'wallet:changed', 'edu:concept', 'inventory:missed', 'day:start']) game.events.on(ev, () => !this.el.hidden && this.render());
  }

  open(tab = this.tab) {
    this.el.hidden = false;
    this.show(tab);
    this.game.events.emit('notebook:open', { tab });
  }

  close() {
    this.el.hidden = true;
  }

  toggle() {
    this.el.hidden ? this.open() : this.close();
  }

  show(tab) {
    this.tab = tab;
    this.el.querySelectorAll('.nb-tabs button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    this.render();
  }

  render() {
    const { ledger } = this.game;
    if (this.tab === 'goals') this.body.innerHTML = goalsHTML(ledger.goalStatus()) + `<p class="nb-note">Las metas cambian cada día. Al cerrar la tienda verás cuáles cumpliste.</p>`;
    else if (this.tab === 'numbers') this.body.innerHTML = numbersHTML(ledger.report(), ledger.history);
    else this.body.innerHTML = conceptsHTML(ledger.unlocked);
  }
}

/** Lista de metas con su barra de avance (también la usa el resumen del día). */
export function goalsHTML(goals) {
  return `<ul class="nb-goals">${goals
    .map((g) => {
      const pct = g.done ? 100 : g.lowerIsBetter ? 0 : Math.max(0, Math.min(100, Math.round((g.value / Math.max(1, g.goal)) * 100)));
      return `<li class="${g.done ? 'is-done' : ''}"><span class="nb-check">${g.done ? '✔' : ''}</span><div><b>${g.text}</b><i class="nb-bar"><s style="width:${pct}%"></s></i></div></li>`;
    })
    .join('')}</ul>`;
}

/** Estado de resultados sencillo del día (también lo usa el resumen del día). */
export function statementHTML(r) {
  const row = (label, value, hint, cls = '') => `<tr class="${cls}"><th>${label}<small>${hint}</small></th><td>${value}</td></tr>`;
  return `<table class="nb-statement">
    ${row('Ventas', formatMoney(r.sales), 'lo que cobraste por los productos')}
    ${row('− Costo de lo vendido', formatMoney(r.cost), 'lo que te costaron esos productos')}
    ${row('= Ganancia bruta', formatMoney(r.gross), `margen ${r.margin} %`, 'is-sum')}
    ${r.overLoss ? row('− Cambio de más', formatMoney(r.overLoss), 'dinero que se te fue', 'is-bad') : ''}
    ${r.waste ? row('− Café tirado', formatMoney(r.waste), 'casi vacío: el cliente no lo pagó', 'is-bad') : ''}
    ${r.shortGain ? row('+ Cambio de menos', formatMoney(r.shortGain), 'el cliente se enojó', 'is-bad') : ''}
    ${r.bills ? row('− Luz (gasto fijo)', formatMoney(r.bills), 'refris y lámparas: se paga aunque no abras', 'is-bad') : ''}
    ${row(r.profit < 0 ? '= Pérdida del día' : '= Ganancia del día', formatMoney(r.profit), `${r.served} cliente(s) atendido(s)`, r.profit < 0 ? 'is-total is-loss' : 'is-total')}
    ${row('Flujo de caja', `${r.cashFlow >= 0 ? '+' : '−'}${formatMoney(Math.abs(r.cashFlow))}`, `entró ${formatMoney(r.income)} · pedidos ${formatMoney(r.spent)}${r.bills ? ` · luz ${formatMoney(r.bills)}` : ''}`, r.cashFlow < 0 ? 'is-warn' : '')}
  </table>`;
}

function numbersHTML(r, history) {
  const past = history.filter((h) => h.day !== r.day).slice(-7);
  const max = Math.max(1, ...past.map((h) => Math.max(h.sales, Math.abs(h.profit))), r.sales);
  const bars = [...past, { ...r, live: true }]
    .map(
      (h) => `<div class="nb-col${h.live ? ' is-live' : ''}" title="Día ${h.day}: ventas ${formatMoney(h.sales)}, ganancia ${formatMoney(h.profit)}">
        <i style="height:${Math.round((h.sales / max) * 100)}%"></i><b style="height:${Math.round((Math.max(0, h.profit) / max) * 100)}%"></b><span>${h.live ? 'Hoy' : `D${h.day}`}</span></div>`,
    )
    .join('');
  return `<h3 class="nb-h">Hoy (día ${r.day}, en vivo)</h3>${statementHTML(r)}
    <h3 class="nb-h">Días anteriores</h3>
    <div class="nb-chart">${bars}</div>
    <p class="nb-legend"><i></i> Ventas <b></b> Ganancia</p>
    <p class="nb-note">La ganancia es lo que de verdad te queda. Si las ventas suben pero la ganancia no, revisa precios y costos.</p>`;
}

function conceptsHTML(unlocked) {
  const n = unlocked.length;
  return `<p class="nb-note">Descubriste ${n} de ${CONCEPTS.length} conceptos. Se desbloquean jugando.</p>
    <div class="nb-concepts">${CONCEPTS.map((c) =>
      unlocked.includes(c.id)
        ? `<article class="nb-card"><h4>${c.title}</h4><p>${c.text}</p><p class="nb-tip">💡 ${c.tip}</p></article>`
        : `<article class="nb-card is-locked"><h4>???</h4><p>Sigue jugando para descubrir este concepto.</p></article>`,
    ).join('')}</div>`;
}
