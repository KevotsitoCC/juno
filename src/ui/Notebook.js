import { SFX } from '../audio/sfx.js';
import { px } from './computer/osIcons.js';
import { CONCEPTS } from '../edu/concepts.js';
import { formatMoney } from '../data/money.js';
import { version } from '../../package.json';

const TABS = ['goals', 'numbers', 'concepts'];
const SLIDE_MS = 320; // lo que tarda en bajar al cerrarse (styles.css: nb-slide-out)
/** Vistas donde se puede usar (Etapa 18: solo adentro, en la caja). */
const INSIDE = ['cashier'];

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
        <footer class="nb-foot"><button type="button" class="nb-tutorial">↺ ver el tutorial otra vez</button><span class="nb-version">JUNO v${version}</span></footer>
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
      if ((e.key === 'l' || e.key === 'L') && !e.repeat && this.usable) this.toggle();
      if (e.key === 'Escape' && !this.el.hidden) this.close();
    });
    game.events.on('view:changed', ({ view }) => !INSIDE.includes(view?.id) && this.close());
    for (const ev of ['checkout:stats', 'wallet:changed', 'edu:concept', 'inventory:missed', 'day:start']) game.events.on(ev, () => !this.el.hidden && this.render());
  }

  /** ¿Se puede abrir aquí? (adentro de la tienda y sin la compu encima) */
  get usable() {
    return INSIDE.includes(this.game.views.current?.id) && !this.game.computer?.isOpen;
  }

  get isOpen() {
    return !this.el.hidden && !this.el.classList.contains('is-closing');
  }

  /** Sube desde abajo (styles.css: nb-slide-in). */
  open(tab = this.tab) {
    clearTimeout(this._closeT);
    this.el.classList.remove('is-closing');
    this.el.hidden = false;
    this.tab = tab;
    this.show(tab, false);
    SFX.swish();
    this.game.events.emit('notebook:open', { tab });
  }

  /** Baja y se esconde. */
  close() {
    if (!this.isOpen) return;
    SFX.swish(0.022);
    this.el.classList.add('is-closing');
    clearTimeout(this._closeT);
    this._closeT = setTimeout(() => {
      this.el.hidden = true;
      this.el.classList.remove('is-closing');
    }, SLIDE_MS);
  }

  toggle() {
    this.isOpen ? this.close() : this.open();
  }

  /**
   * Cambia de separador. Hacia adelante, la hoja de arriba se va volando hacia arriba (como en una
   * libreta de espiral); hacia atrás, la hoja regresa bajando desde arriba.
   */
  show(tab, animate = true) {
    const dir = Math.sign(TABS.indexOf(tab) - TABS.indexOf(this.tab));
    if (animate && dir && this.isOpen) this._flip(dir);
    this.tab = tab;
    this.el.querySelectorAll('.nb-tabs button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    this.render();
  }

  _flip(dir) {
    this.game.music?.play(Math.random() < 0.5 ? 'page_a' : 'page_b', { gain: 0.4, rate: 0.95 + Math.random() * 0.1 }); // hoja de papel
    const page = this.el.querySelector('.nb-page');
    this.el.querySelectorAll('.nb-ghost').forEach((g) => g.remove());
    if (dir > 0) {
      // Copia de la hoja vieja encima; se va hacia arriba y deja ver la nueva.
      const ghost = page.cloneNode(true);
      ghost.classList.add('nb-ghost', 'is-up');
      Object.assign(ghost.style, { top: page.offsetTop + 'px', left: page.offsetLeft + 'px', width: page.offsetWidth + 'px', height: page.offsetHeight + 'px' });
      ghost.querySelector('.nb-body').scrollTop = this.body.scrollTop;
      page.after(ghost);
      ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
    } else {
      // La hoja nueva baja desde arriba y tapa a la vieja.
      page.classList.remove('is-down');
      void page.offsetWidth;
      page.classList.add('is-down');
    }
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
        ? `<article class="nb-card"><h4>${c.title}</h4><p>${c.text}</p><p class="nb-tip">${px('bulb')} ${c.tip}</p></article>`
        : `<article class="nb-card is-locked"><h4>???</h4><p>Sigue jugando para descubrir este concepto.</p></article>`,
    ).join('')}</div>`;
}
