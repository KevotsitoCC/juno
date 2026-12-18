import { osIcon, px } from './osIcons.js';
import { OrderApp } from './OrderApp.js';
import { BankApp, ShelvesApp, SettingsApp } from './apps.js';
import { MinesApp } from './MinesApp.js';
import { SnakeApp } from './SnakeApp.js';
import { SolitaireApp } from './SolitaireApp.js';
import { ShopApp } from './ShopApp.js';
import { formatMoney } from '../../data/money.js';
import { StaffApp } from './StaffApps.js';
import { AppStoreApp, UpgradesApp, MemoApp, WALLPAPER_BY_ID, osAppOwned } from './StoreApps.js';
import { SFX } from '../../audio/sfx.js';

/**
 * "JUNO OS": la pantalla de la computadora de la tienda (Etapa 16), al estilo de los juegos
 * donde estás frente a una compu vieja: monitor de bulbo con líneas, escritorio con iconos,
 * ventanas que se arrastran y barra de tareas con dinero, reputación y hora.
 *
 * Apps: Mayorista (pedir), Banco, Estantes (mapa → Reponer), Plano (→ Manage), Libreta y Ajustes.
 * El reloj del juego sigue corriendo: si llega un cliente a la caja salta un aviso.
 */
const APPS = [
  { id: 'order', icon: 'order', label: 'Mayorista', w: 980, h: 640 },
  { id: 'shop', icon: 'shop', label: 'MueblesYa', w: 760, h: 560 }, // Etapa 20: muebles, aparatos y decoración
  { id: 'bank', icon: 'bank', label: 'Banco', w: 460, h: 500 },
  { id: 'shelves', icon: 'shelves', label: 'Estantes', w: 860, h: 560 },
  { id: 'plan', icon: 'plan', label: 'Plano', launch: true },
  { id: 'staff', icon: 'staff', label: 'Personal', w: 560, h: 470 }, // Etapa 26: empleados
  { id: 'upgrades', icon: 'upgrade', label: 'Mejoras', w: 540, h: 280 }, // feedback 2026-12-18: el bote (y luego más)
  { id: 'appstore', icon: 'appstore', label: 'AppTienda', w: 720, h: 520 }, // feedback 2026-12-18: fondos y juegos
  { id: 'mines', icon: 'mines', label: 'Buscaminas', w: 320, h: 450 },
  { id: 'snake', icon: 'snake', label: 'Snake', w: 330, h: 520 }, // Etapa 22.4: minijuegos
  { id: 'solitaire', icon: 'cards', label: 'Solitario', w: 600, h: 560 },
  { id: 'memo', icon: 'memo', label: 'Memorama', w: 470, h: 540 }, // se compra en la AppTienda
  { id: 'settings', icon: 'settings', label: 'Ajustes', w: 320, h: 250 },
];

export class JunoOS {
  /** @param {import('../../computer/Computer.js').Computer} computer */
  constructor(root, game, computer) {
    this.game = game;
    this.computer = computer;
    this.windows = new Map(); // appId → { el, app }
    this._z = 10;
    this.el = document.createElement('div');
    this.el.className = 'os';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Computadora de la tienda');
    this.el.innerHTML = `
      <div class="os-screen">
        <div class="os-desktop">
          <div class="os-wallpaper" aria-hidden="true"><span></span><small></small></div>
          <ul class="os-icons">${APPS.map((a) => `<li><button type="button" class="os-icon" data-app="${a.id}"><i>${osIcon(a.icon)}</i><span>${a.label}</span></button></li>`).join('')}</ul>
          <div class="os-wins"></div>
          <div class="os-alert" hidden>
            <b>${px('bell')} Cliente en la caja</b>
            <button type="button" class="os-btn is-primary os-attend">Atender</button>
          </div>
        </div>
        <footer class="os-bar">
          <span class="os-start"><i>${osIcon('logo')}</i>JUNO OS</span>
          <nav class="os-tasks"></nav>
          <span class="os-stat os-money" title="Dinero"></span>
          <span class="os-stat os-rep" title="Reputación"></span>
          <span class="os-stat os-clock" title="Hora del juego (sigue corriendo)"></span>
          <button type="button" class="os-power" title="Salir de la computadora (Esc)">⏻ Salir</button>
        </footer>
        <div class="os-crt" aria-hidden="true"></div>
      </div>`;
    root.appendChild(this.el);
    this.screen = this.el.querySelector('.os-screen');
    this.winLayer = this.el.querySelector('.os-wins');
    this.tasks = this.el.querySelector('.os-tasks');
    this.alertEl = this.el.querySelector('.os-alert');

    this.apps = {
      order: new OrderApp(game),
      bank: new BankApp(game),
      shelves: new ShelvesApp(game, { onRestock: (id) => computer.launch('restock', { furnitureId: id }) }),
      mines: new MinesApp(game),
      snake: new SnakeApp(game),
      solitaire: new SolitaireApp(game),
      shop: new ShopApp(game, { onPlace: () => this.toast('¡Llegó! Ábrelo en el Plano para acomodarlo donde quieras.') }),
      staff: new StaffApp(game),
      upgrades: new UpgradesApp(game),
      appstore: new AppStoreApp(game, { onInstall: () => this._icons() }),
      memo: new MemoApp(game),
      settings: new SettingsApp(game, { onTutorial: () => { computer.close(); game.hud.tutorial.start(); } }),
    };
    this.apps.order.onBought = () => {
      SFX.click();
      this.toast(this.game.supplier.pendingCrates ? '¡Pedido listo! Las cajas están afuera de la tienda.' : 'Pedido hecho: llega mañana.');
    };

    this.el.querySelector('.os-icons').addEventListener('click', (e) => {
      const id = e.target.closest('[data-app]')?.dataset.app;
      if (id) this.openApp(id);
    });
    this.el.querySelector('.os-power').addEventListener('click', () => computer.close());
    this.el.querySelector('.os-attend').addEventListener('click', () => computer.close({ toCounter: true }));
    this.tasks.addEventListener('click', (e) => {
      const id = e.target.closest('[data-app]')?.dataset.app;
      if (id) this._focus(id);
    });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden || e.key !== 'Escape') return;
      if (!this.game.hud.notebook.el.hidden) return; // Esc cierra primero la libreta
      e.stopPropagation();
      const top = [...this.windows.keys()].sort((a, b) => this.windows.get(b).el.style.zIndex - this.windows.get(a).el.style.zIndex)[0];
      if (top) this.closeApp(top);
      else computer.close();
    });
    game.events.on('customers:waiting', ({ customer }) => this.setAlert(!!customer));
    game.events.on('wallpaper:changed', () => !this.el.hidden && this._wallpaper());
    for (const ev of ['wallet:changed', 'reputation:changed']) game.events.on(ev, () => !this.el.hidden && this.renderBar());
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** Prende la pantalla (animación de tubo que se enciende). */
  show() {
    this.el.hidden = false;
    this._wallpaper();
    this._icons();
    this.el.classList.remove('is-off');
    this.screen.classList.remove('is-booting');
    void this.screen.offsetWidth;
    this.screen.classList.add('is-booting');
    SFX.click();
    this.renderBar();
    this.setAlert(!!this.game.customers.waitingCustomer);
    for (const { app } of this.windows.values()) app.refresh?.();
  }

  /** Apaga (la imagen se encoge a una línea). instant: sin animación (al cambiar de vista). */
  hide({ instant = false } = {}) {
    if (this.el.hidden) return;
    if (instant) {
      this.el.hidden = true;
      return;
    }
    this.el.classList.add('is-off');
    setTimeout(() => {
      this.el.hidden = true;
      this.el.classList.remove('is-off');
    }, 260);
  }

  /** Feedback 2026-12-18: el fondo dice el nombre de TU tienda (el del letrero), no "JUNO mini súper". JUNO es el sistema. */
  _wallpaper() {
    const o = this.game.store?.sign?.options ?? {};
    const wall = this.el.querySelector('.os-wallpaper');
    if (!wall) return;
    wall.querySelector('span').textContent = o.title || 'Mi tienda';
    wall.querySelector('small').textContent = o.subtitle || '';
    // Feedback 2026-12-18: fondo elegido en la AppTienda.
    const w = WALLPAPER_BY_ID[this.game.progress?.wallpaper] ?? WALLPAPER_BY_ID.clasico;
    this.el.querySelector('.os-desktop').style.background = w.css;
  }

  /** Los juegos de paga solo salen en el escritorio cuando ya los compraste. */
  _icons() {
    this.el.querySelectorAll('.os-icons [data-app]').forEach((b) => (b.parentElement.hidden = !osAppOwned(this.game, b.dataset.app)));
  }

  openApp(id) {
    const def = APPS.find((a) => a.id === id);
    if (!def) return;
    SFX.click();
    if (id === 'plan') return this.computer.launch('manage');
    if (id === 'notebook') return this.game.hud.notebook.open();
    if (this.windows.has(id)) {
      this._focus(id);
      this.game.events.emit('os:app', { id });
      return;
    }
    const app = this.apps[id];
    const el = document.createElement('section');
    el.className = `os-win os-win-${id}`;
    el.dataset.app = id;
    const n = this.windows.size;
    el.style.width = `min(${def.w}px, calc(100% - 24px))`;
    el.style.height = `min(${def.h}px, calc(100% - 64px))`;
    el.style.left = `calc(50% - min(${def.w / 2}px, 50% - 12px) + ${n * 22}px)`;
    el.style.top = `calc(46% - min(${def.h / 2}px, 46% - 12px) + ${n * 18}px)`;
    el.innerHTML = `<header class="os-title"><i>${osIcon(def.icon)}</i><span>${def.label}</span><button type="button" class="os-x" aria-label="Cerrar">×</button></header><div class="os-body"></div>`;
    el.querySelector('.os-body').appendChild(app.el);
    el.querySelector('.os-x').addEventListener('click', () => this.closeApp(id));
    el.addEventListener('pointerdown', () => this._focus(id));
    this._draggable(el, el.querySelector('.os-title'));
    this.winLayer.appendChild(el);
    this.windows.set(id, { el, app });
    app.refresh();
    this._focus(id);
    this._renderTasks();
    this.game.events.emit('os:app', { id }); // Etapa 20: el tutorial sabe qué app abriste
  }

  closeApp(id) {
    const w = this.windows.get(id);
    if (!w) return;
    w.app.el.remove();
    w.el.remove();
    this.windows.delete(id);
    this._renderTasks();
  }

  _focus(id) {
    const w = this.windows.get(id);
    if (!w) return;
    w.el.style.zIndex = String(++this._z);
    this.windows.forEach((o, k) => o.el.classList.toggle('is-front', k === id));
    this.tasks.querySelectorAll('[data-app]').forEach((b) => b.classList.toggle('is-on', b.dataset.app === id));
  }

  _renderTasks() {
    this.tasks.innerHTML = [...this.windows.keys()]
      .map((id) => {
        const def = APPS.find((a) => a.id === id);
        return `<button type="button" data-app="${id}"><i>${osIcon(def.icon)}</i>${def.label}</button>`;
      })
      .join('');
  }

  /** Ventanas que se arrastran por la barra de título (dentro de la pantalla). */
  _draggable(win, handle) {
    let start = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = win.getBoundingClientRect();
      const p = this.winLayer.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, left: r.left - p.left, top: r.top - p.top, p, w: r.width };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!start) return;
      const left = Math.min(start.p.width - 60, Math.max(60 - start.w, start.left + e.clientX - start.x));
      const top = Math.min(start.p.height - 30, Math.max(0, start.top + e.clientY - start.y));
      win.style.left = `${left}px`;
      win.style.top = `${top}px`;
    });
    const end = () => (start = null);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  setAlert(on) {
    const was = !this.alertEl.hidden;
    this.alertEl.hidden = !on;
    if (on && !was && !this.el.hidden) SFX.scan();
  }

  /** Aviso cortito dentro de la pantalla. */
  toast(text) {
    const t = document.createElement('p');
    t.className = 'os-toast';
    t.textContent = text;
    this.screen.querySelector('.os-desktop').appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  /** Barra de tareas: dinero, reputación y la hora del juego. */
  renderBar() {
    const { wallet, reputation, dayCycle } = this.game;
    const money = this.el.querySelector('.os-money');
    money.textContent = `$${formatMoney(wallet.money)}`;
    money.classList.toggle('is-debt', wallet.money < 0);
    const rep = Math.round(reputation.value);
    this.el.querySelector('.os-rep').textContent = `${'★'.repeat(Math.round(rep / 20))}${'☆'.repeat(5 - Math.round(rep / 20))} ${rep}`;
    this.renderClock();
  }

  renderClock() {
    const { dayCycle } = this.game;
    const m = Math.floor(dayCycle.minutes);
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    this.el.querySelector('.os-clock').textContent = `Día ${dayCycle.day} · ${hh}:${mm}${dayCycle.dayOver ? ' · cerrado' : dayCycle.isOpen ? '' : ' · cerrado'}`;
  }
}
