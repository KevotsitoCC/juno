import { formatMoney } from '../../data/money.js';
import { TRASH_CONFIG } from '../../data/gameConfig.js';
import { SFX } from '../../audio/sfx.js';
import { osIcon, px } from './osIcons.js';

/**
 * Feedback 2026-12-18: apps nuevas de la computadora.
 *  - "AppTienda": fondos de pantalla y juegos nuevos que se compran con el dinero de la tienda.
 *    Buscaminas, Snake y Solitario siguen gratis. Lo comprado se guarda en Progress (osOwned, wallpaper).
 *  - "Mejoras": mejoras de la tienda. Por ahora el bote de basura (antes estaba en MueblesYa).
 *  - "Memorama": juego nuevo (se compra en la AppTienda).
 * Los fondos son degradados y patrones de CSS/SVG hechos aquí mismo: no se carga ningún archivo.
 */

const svg = (body, w = 40, h = 40) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' shape-rendering='crispEdges'>${body}</svg>`)}")`;

export const WALLPAPERS = [
  {
    id: 'clasico',
    name: 'Clásico',
    price: 0,
    css: 'radial-gradient(rgba(255,255,255,.09) 1.2px, transparent 1.6px) 0 0 / 14px 14px, linear-gradient(180deg, #23909a, #17636b)',
  },
  { id: 'atardecer', name: 'Atardecer en Tijuana', price: 0, css: 'linear-gradient(180deg, #2b2d6e 0%, #7b3f8f 38%, #e8795a 70%, #f6c344 100%)' },
  {
    id: 'cuadritos',
    name: 'Cuadritos',
    price: 0,
    css: `${svg("<rect width='20' height='20' fill='#3c5a8a'/><rect x='20' y='20' width='20' height='20' fill='#3c5a8a'/>")} 0 0 / 40px 40px, #2f4a75`,
  },
  {
    id: 'papel',
    name: 'Papel picado',
    price: 80,
    css: `${svg("<path d='M0 0h40v14l-5 6-5-6-5 6-5-6-5 6-5-6-5 6-5-6z' fill='#e85d4a'/><rect x='17' y='4' width='6' height='6' fill='#fff3' />", 40, 40)} 0 0 / 40px 40px, ${svg("<path d='M0 0h40v14l-5 6-5-6-5 6-5-6-5 6-5-6-5 6-5-6z' fill='#5ccf86'/>", 40, 40)} 20px 46px / 40px 92px, linear-gradient(#ffe7b0, #f3b562)`,
  },
  {
    id: 'nopales',
    name: 'Nopales',
    price: 100,
    css: `${svg("<ellipse cx='20' cy='26' rx='9' ry='12' fill='#3fae6a'/><ellipse cx='12' cy='12' rx='6' ry='8' fill='#5ccf86'/><ellipse cx='29' cy='11' rx='5' ry='7' fill='#5ccf86'/><rect x='18' y='20' width='2' height='2' fill='#fdf6dc'/><rect x='22' y='29' width='2' height='2' fill='#fdf6dc'/><rect x='11' y='10' width='2' height='2' fill='#fdf6dc'/>", 48, 48)} 0 0 / 48px 48px, linear-gradient(#f6e2b3, #e7c486)`,
  },
  {
    id: 'noche',
    name: 'Noche estrellada',
    price: 120,
    css: `${svg("<rect x='5' y='7' width='2' height='2' fill='#fff'/><rect x='30' y='18' width='2' height='2' fill='#fff8'/><rect x='17' y='33' width='2' height='2' fill='#fff'/><rect x='40' y='40' width='2' height='2' fill='#f6c344'/>", 50, 50)} 0 0 / 50px 50px, radial-gradient(circle at 80% 18%, #f6f1d0 0 34px, transparent 35px), linear-gradient(#0d1636, #26306b)`,
  },
  {
    id: 'lucha',
    name: 'Lucha libre',
    price: 150,
    css: `${svg("<path d='M20 4c9 0 14 7 14 15s-6 17-14 17S6 27 6 19 11 4 20 4z' fill='#e85d4a'/><path d='M11 17h7v5h-7zM22 17h7v5h-7z' fill='#fff'/><path d='M13 18h3v3h-3zM24 18h3v3h-3z' fill='#1d2b36'/><path d='M16 27h8v3h-8z' fill='#fff'/><path d='M20 4v10' stroke='#f6c344' stroke-width='3'/>", 60, 60)} 0 0 / 60px 60px, linear-gradient(135deg, #1f5f99, #4aa3df)`,
  },
  {
    id: 'arco',
    name: 'El Arco',
    price: 200,
    css: `${svg("<rect y='150' width='300' height='50' fill='#2b2d4e'/><rect x='20' y='120' width='26' height='30' fill='#3a3d66'/><rect x='60' y='105' width='20' height='45' fill='#3a3d66'/><rect x='220' y='110' width='30' height='40' fill='#3a3d66'/><path d='M95 150 C 100 40, 200 40, 205 150 L 195 150 C 190 58, 110 58, 105 150 Z' fill='#f6c344'/>", 300, 200)} center bottom / 300px 200px no-repeat, linear-gradient(#f39a6b, #b64e7e 60%, #3a2d5c)`,
  },
];
export const WALLPAPER_BY_ID = Object.fromEntries(WALLPAPERS.map((w) => [w.id, w]));

/** Juegos de la AppTienda. free: ya vienen instalados. */
export const STORE_GAMES = [
  { id: 'mines', name: 'Buscaminas', icon: 'mines', price: 0, free: true, note: 'Encuentra las minas sin pisarlas.' },
  { id: 'snake', name: 'Snake', icon: 'snake', price: 0, free: true, note: 'Come y crece sin chocar.' },
  { id: 'solitaire', name: 'Solitario', icon: 'cards', price: 0, free: true, note: 'El de siempre.' },
  { id: 'memo', name: 'Memorama', icon: 'memo', price: 120, note: 'Voltea las tarjetas y encuentra los pares de productos.' },
];

/** ¿Se ve en el escritorio? (los juegos de paga, solo comprados) */
export const osAppOwned = (game, id) => {
  const g = STORE_GAMES.find((x) => x.id === id);
  return !g || g.free || !!game.progress?.osOwned?.has(id);
};

// ------------------------------------------------------------------ AppTienda

export class AppStoreApp {
  constructor(game, { onInstall } = {}) {
    this.game = game;
    this.tab = 'walls';
    this.onInstall = onInstall;
    this.el = document.createElement('div');
    this.el.className = 'ast';
    this.el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab],[data-buy],[data-use]');
      if (!t) return;
      if (t.dataset.tab) this.tab = t.dataset.tab;
      if (t.dataset.buy) this._buy(t.dataset.buy);
      if (t.dataset.use) this._use(t.dataset.use);
      this.refresh();
    });
    game.events.on('wallet:changed', () => this.el.isConnected && this.refresh());
  }

  _buy(id) {
    const { progress, wallet } = this.game;
    const item = WALLPAPER_BY_ID[id] ?? STORE_GAMES.find((g) => g.id === id);
    if (!item || progress.osOwned.has(id)) return;
    if (!wallet.spend(item.price)) {
      SFX.error?.();
      this.msg = 'No te alcanza.';
      return;
    }
    progress.osOwned.add(id);
    progress._changed();
    SFX.sparkle();
    if (WALLPAPER_BY_ID[id]) {
      this._use(id);
      this.msg = `¡Listo! Tu fondo ahora es "${item.name}".`;
    } else {
      this.onInstall?.(id);
      this.msg = `¡${item.name} instalado! Ya está en tu escritorio.`;
    }
  }

  _use(id) {
    if (!WALLPAPER_BY_ID[id]) return;
    this.game.progress.setWallpaper(id);
    SFX.click();
  }

  refresh() {
    const { progress, wallet } = this.game;
    const owned = (x) => x.price === 0 || x.free || progress.osOwned.has(x.id);
    const btn = (x, inUse) => {
      if (inUse) return '<b class="ast-tag">✓ En uso</b>';
      if (owned(x)) return WALLPAPER_BY_ID[x.id] ? `<button type="button" class="os-btn" data-use="${x.id}">Usar</button>` : '<b class="ast-tag">✓ Instalado</b>';
      const can = wallet.canAfford(x.price);
      return `<button type="button" class="os-btn${can ? ' is-primary' : ''}" data-buy="${x.id}" ${can ? '' : 'disabled'}>${can ? `Comprar $${formatMoney(x.price)}` : 'No alcanza'}</button>`;
    };
    const walls = WALLPAPERS.map(
      (w) => `<li class="ast-card"><span class="ast-wall" style="background:${w.css.replace(/"/g, '&quot;')}"></span>
        <b>${w.name}</b><small>${w.price ? `$${formatMoney(w.price)}` : 'Gratis'}</small>${btn(w, progress.wallpaper === w.id)}</li>`,
    ).join('');
    const games = STORE_GAMES.map(
      (g) => `<li class="ast-card is-game"><i class="ast-icon">${osIcon(g.icon)}</i>
        <b>${g.name}</b><small>${g.note}</small>${btn(g, false)}</li>`,
    ).join('');
    this.el.innerHTML = `
      <nav class="ast-tabs"><button type="button" data-tab="walls" class="${this.tab === 'walls' ? 'is-on' : ''}">Fondos</button><button type="button" data-tab="games" class="${this.tab === 'games' ? 'is-on' : ''}">Juegos</button></nav>
      <ul class="ast-grid">${this.tab === 'walls' ? walls : games}</ul>
      <p class="ast-msg">${this.msg ?? (this.tab === 'walls' ? 'Cambia el fondo de tu computadora.' : 'Juegos para cuando no hay clientes.')}</p>`;
    this.msg = null;
  }
}

// ------------------------------------------------------------------ Mejoras

export class UpgradesApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'upg';
    this.el.addEventListener('click', (e) => {
      if (!e.target.closest('[data-up="bin"]')) return;
      const r = game.progress.upgradeBin();
      if (!r.ok) {
        SFX.error?.();
        this.msg = r.reason;
      } else {
        SFX.sparkle();
        this.msg = `¡Bote mejorado a nivel ${game.progress.binLevel}! Ya tiran menos al piso.`;
      }
      this.refresh();
    });
    game.events.on('wallet:changed', () => this.el.isConnected && this.refresh());
  }

  refresh() {
    const { progress, wallet } = this.game;
    const hasBin = progress.count('trash_bin') > 0;
    const lv = progress.binLevel;
    const max = TRASH_CONFIG.binCatch.length;
    const price = progress.binUpgradePrice();
    const pct = (l) => Math.round((TRASH_CONFIG.binCatch[l - 1] ?? 0) * 100);
    const can = hasBin && price != null && wallet.canAfford(price);
    const pips = Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'is-on' : ''}"></i>`).join('');
    const action = !hasBin
      ? '<p class="upg-lock">Primero compra el bote en <b>MueblesYa</b>.</p>'
      : price == null
        ? '<b class="ast-tag">✓ Al máximo</b>'
        : `<button type="button" class="os-btn${can ? ' is-primary' : ''}" data-up="bin" ${can ? '' : 'disabled'}>${can ? `Mejorar $${formatMoney(price)}` : `No alcanza ($${formatMoney(price)})`}</button>`;
    this.el.innerHTML = `
      <ul class="upg-list">
        <li class="upg-card">
          <i class="ast-icon">${osIcon('shop_trash_bin')}</i>
          <div><b>Bote de basura</b><span class="upg-pips" aria-label="Nivel ${lv} de ${max}">${pips}</span>
            <small>${hasBin ? `Nivel ${lv}: ${pct(lv)} % de la basura cae al bote${price != null ? ` · nivel ${lv + 1}: ${pct(lv + 1)} %` : ''}.` : 'Con un bote, los clientes tiran menos basura al piso.'}</small></div>
          ${action}
        </li>
      </ul>
      <p class="ast-msg">${this.msg ?? 'Aquí irán más mejoras para tu tienda.'}</p>`;
    this.msg = null;
  }
}

// ------------------------------------------------------------------ Memorama

const MEMO_ICONS = ['cat_meat', 'cat_dairy', 'cat_produce', 'cat_canned', 'cat_candy', 'cat_chips', 'cat_drinks', 'coffee'];

export class MemoApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'memo';
    this.best = null;
    this.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-new]')) return this._new();
      const c = e.target.closest('[data-i]');
      if (c) this._flip(Number(c.dataset.i));
    });
    this._new();
  }

  _new() {
    const icons = [...MEMO_ICONS, ...MEMO_ICONS].sort(() => Math.random() - 0.5);
    this.cards = icons.map((icon) => ({ icon, up: false, done: false }));
    this.open = [];
    this.moves = 0;
    this.lock = false;
    this.refresh();
  }

  _flip(i) {
    const c = this.cards[i];
    if (this.lock || c.up || c.done) return;
    c.up = true;
    this.open.push(i);
    SFX.click();
    if (this.open.length === 2) {
      this.moves++;
      const [a, b] = this.open.map((k) => this.cards[k]);
      if (a.icon === b.icon) {
        a.done = b.done = true;
        this.open = [];
        SFX.pop?.(2);
        if (this.cards.every((x) => x.done)) {
          SFX.sparkle();
          this.best = this.best == null ? this.moves : Math.min(this.best, this.moves);
        }
      } else {
        this.lock = true;
        setTimeout(() => {
          a.up = b.up = false;
          this.open = [];
          this.lock = false;
          this.refresh();
        }, 750);
      }
    }
    this.refresh();
  }

  refresh() {
    const won = this.cards.every((x) => x.done);
    this.el.innerHTML = `
      <div class="memo-grid">${this.cards.map((c, i) => `<button type="button" class="memo-card${c.up || c.done ? ' is-up' : ''}${c.done ? ' is-done' : ''}" data-i="${i}" aria-label="Tarjeta ${i + 1}">${c.up || c.done ? px(c.icon) : ''}</button>`).join('')}</div>
      <footer class="memo-foot"><span>${won ? `¡Ganaste en ${this.moves} intentos!` : `Intentos: ${this.moves}`}${this.best != null ? ` · Mejor: ${this.best}` : ''}</span><button type="button" class="os-btn" data-new>Nuevo juego</button></footer>`;
  }
}
