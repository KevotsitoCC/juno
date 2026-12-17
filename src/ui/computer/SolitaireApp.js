import { SFX } from '../../audio/sfx.js';

/**
 * Solitario (Klondike, de a una carta) de la computadora (Etapa 22.4).
 *  - Se juega tocando: toca una carta (o un montoncito) y luego toca a dónde va. Sirve igual con mouse y en celular.
 *  - Tocar de nuevo la carta elegida (doble clic) la manda sola a las bases de arriba si se puede.
 *  - El mazo da vueltas sin límite. "Deshacer" regresa la última jugada.
 *  - Guarda cuántas veces has ganado en los ajustes ("solitaireWins").
 * Nota: como el Buscaminas, el reloj del juego sigue corriendo mientras juegas.
 */
const SUITS = ['♠', '♥', '♦', '♣'];
const RED = new Set([1, 2]);
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const red = (c) => RED.has(c.s);

export class SolitaireApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'so';
    this.el.innerHTML = `
      <header class="so-head">
        <button type="button" class="os-btn so-new">Juego nuevo</button>
        <button type="button" class="os-btn so-undo">Deshacer</button>
        <span class="so-info"></span>
      </header>
      <div class="so-table"></div>`;
    this.table = this.el.querySelector('.so-table');
    this.info = this.el.querySelector('.so-info');
    this.el.querySelector('.so-new').addEventListener('click', () => {
      SFX.click();
      this.deal();
    });
    this.el.querySelector('.so-undo').addEventListener('click', () => this.undo());
    this.table.addEventListener('click', (e) => this._click(e));
    this.deal();
  }

  refresh() {
    this._render();
  }

  deal() {
    const deck = [];
    for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ s, r, up: false });
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    this.cols = Array.from({ length: 7 }, (_, i) => {
      const col = deck.splice(0, i + 1);
      col[col.length - 1].up = true;
      return col;
    });
    this.stock = deck; // boca abajo
    this.waste = [];
    this.found = [[], [], [], []];
    this.sel = null; // { pile, index }
    this.history = [];
    this.moves = 0;
    this.won = false;
    this._render();
  }

  // ---------- Reglas ----------

  _pile(id) {
    if (id === 'waste') return this.waste;
    if (id === 'stock') return this.stock;
    const [k, n] = id.split('-');
    return k === 'f' ? this.found[+n] : this.cols[+n];
  }

  _canFound(card, fi) {
    const f = this.found[fi];
    const top = f[f.length - 1];
    return top ? top.s === card.s && card.r === top.r + 1 : card.r === 1;
  }

  _canCol(card, ci) {
    const c = this.cols[ci];
    const top = c[c.length - 1];
    return top ? top.up && red(top) !== red(card) && card.r === top.r - 1 : card.r === 13;
  }

  _snapshot() {
    const copy = (a) => a.map((c) => ({ ...c }));
    this.history.push({ cols: this.cols.map(copy), stock: copy(this.stock), waste: copy(this.waste), found: this.found.map(copy), moves: this.moves });
    if (this.history.length > 60) this.history.shift();
  }

  undo() {
    const h = this.history.pop();
    if (!h || this.won) return;
    Object.assign(this, h);
    this.sel = null;
    SFX.click();
    this._render();
  }

  /** Mueve las cartas de `from` (desde `index`) a `to`, si se puede. */
  _move(from, index, to) {
    const src = this._pile(from);
    const cards = src.slice(index);
    if (!cards.length || from === to) return false;
    const [k, n] = to.split('-');
    const ok = k === 'f' ? cards.length === 1 && this._canFound(cards[0], +n) : k === 'c' && this._canCol(cards[0], +n);
    if (!ok) return false;
    this._snapshot();
    src.splice(index);
    this._pile(to).push(...cards);
    const last = src[src.length - 1];
    if (last && !last.up && from.startsWith('c')) last.up = true; // voltea la de abajo
    this.moves++;
    SFX.softPop();
    this._checkWin();
    return true;
  }

  /** Manda la carta de hasta arriba de esa pila a una base, si cabe. */
  _auto(pile) {
    if (pile === 'stock' || pile.startsWith('f')) return false;
    const src = this._pile(pile);
    const card = src[src.length - 1];
    if (!card?.up) return false;
    for (let f = 0; f < 4; f++) if (this._canFound(card, f)) {
      this.sel = null;
      this._move(pile, src.length - 1, `f-${f}`);
      this._render();
      return true;
    }
    return false;
  }

  _draw() {
    this._snapshot();
    if (this.stock.length) {
      const c = this.stock.pop();
      c.up = true;
      this.waste.push(c);
    } else {
      if (!this.waste.length) return this.history.pop();
      this.stock = this.waste.reverse().map((c) => ({ ...c, up: false }));
      this.waste = [];
    }
    SFX.swish?.(0.02);
  }

  _checkWin() {
    if (this.found.every((f) => f.length === 13)) {
      this.won = true;
      this.game.settings.set('solitaireWins', (this.game.settings.get('solitaireWins') ?? 0) + 1);
      SFX.sparkle();
    }
  }

  // ---------- Toques ----------

  _click(e) {
    if (this.won) return;
    const t = e.target.closest('[data-pile]');
    if (!t) {
      this.sel = null;
      return this._render();
    }
    const pile = t.dataset.pile;
    const index = t.dataset.i !== undefined ? +t.dataset.i : null;
    if (pile === 'stock') {
      this.sel = null;
      this._draw();
      return this._render();
    }
    if (this.sel) {
      const { pile: from, index: fi } = this.sel;
      // Tocar otra vez la misma carta = mandarla a las bases.
      if (from === pile && (index === fi || index === null)) {
        this.sel = null;
        if (!this._auto(pile)) this._render();
        return;
      }
      this.sel = null;
      if (this._move(from, fi, pile)) return this._render();
    }
    // Elegir: una carta boca arriba de una columna (y las de encima), o la de hasta arriba del descarte/base.
    const src = this._pile(pile);
    if (pile.startsWith('c') && index !== null && src[index]?.up) this.sel = { pile, index };
    else if ((pile === 'waste' || pile.startsWith('f')) && src.length) this.sel = { pile, index: src.length - 1 };
    if (this.sel) SFX.click();
    this._render();
  }

  // ---------- Dibujo ----------

  _card(c, pile, i, extra = '') {
    if (!c.up) return `<i class="so-card is-back" data-pile="${pile}" data-i="${i}"${extra}></i>`;
    const picked = this.sel && this.sel.pile === pile && i >= this.sel.index;
    return `<i class="so-card${red(c) ? ' is-red' : ''}${picked ? ' is-sel' : ''}" data-pile="${pile}" data-i="${i}"${extra}><b>${RANKS[c.r]}</b><em>${SUITS[c.s]}</em><span>${SUITS[c.s]}</span></i>`;
  }

  _slot(pile, label = '') {
    return `<i class="so-slot" data-pile="${pile}">${label}</i>`;
  }

  _render() {
    if (!this.el.isConnected && this._rendered) return;
    this._rendered = true;
    const top = (a, pile) => (a.length ? this._card(a[a.length - 1], pile, a.length - 1) : this._slot(pile));
    const stock = this.stock.length ? `<i class="so-card is-back" data-pile="stock"><small>${this.stock.length}</small></i>` : this._slot('stock', '↻');
    const found = this.found.map((f, k) => (f.length ? top(f, `f-${k}`) : this._slot(`f-${k}`, 'A'))).join('');
    const cols = this.cols
      .map((col, k) => {
        const pile = `c-${k}`;
        const cards = col.map((c, i) => this._card(c, pile, i, ` style="top:${col.slice(0, i).reduce((y, p) => y + (p.up ? 22 : 9), 0)}px"`)).join('');
        return `<div class="so-col" data-pile="${pile}">${cards || this._slot(pile)}</div>`;
      })
      .join('');
    this.table.innerHTML = `
      <div class="so-row"><div class="so-pair">${stock}${top(this.waste, 'waste')}</div><div class="so-found">${found}</div></div>
      <div class="so-cols">${cols}</div>
      ${this.won ? '<p class="so-win">¡Ganaste! Toca "Juego nuevo" para otra.</p>' : ''}`;
    const wins = this.game.settings.get('solitaireWins') ?? 0;
    this.info.textContent = `Jugadas: ${this.moves}${wins ? ` · Ganadas: ${wins}` : ''}`;
  }
}
