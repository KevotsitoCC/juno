/**
 * Interfaz básica: navegación entre vistas (botones + teclas 1·2·3·4; Manage solo desde Mercado),
 * panel con la descripción de la vista activa y, en la vista de cajero,
 * zonas en los bordes: basta con pasar el mouse para voltear (o clic / tacto,
 * o teclas ← → / A D) y, abajo/arriba, para mirar al cajón del dinero (↓ ↑ / S W).
 * Es HTML/CSS sobre el canvas para que sea ligero y fácil de estilizar.
 */
import { ClockWidget } from './ClockWidget.js';
import { ViewActions } from './ViewActions.js';
import { Notices } from './Notices.js';
import { CheckoutPanel } from './CheckoutPanel.js';
import { SpeechBubbles } from './SpeechBubbles.js';
import { DialogBox } from './DialogBox.js';
import { OrderPanel } from './OrderPanel.js';
import { ShelfPanel } from './ShelfPanel.js';
import { SignEditor } from './SignEditor.js';
import { formatMoney } from '../data/money.js';
import { ICONS, SCENES } from './illustrations.js';
import { Notebook } from './Notebook.js';
import { DaySummary } from './DaySummary.js';
import { Tutorial } from './Tutorial.js';

const TURN_LEFT_KEYS = ['ArrowLeft', 'a', 'A'];
const TURN_RIGHT_KEYS = ['ArrowRight', 'd', 'D'];
const TILT_DOWN_KEYS = ['ArrowDown', 's', 'S'];
const TILT_UP_KEYS = ['ArrowUp', 'w', 'W'];

/** Tiempo con el mouse en el borde antes de voltear (ms). */
const TURN_DWELL_MS = 280;

export class HUD {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.buttons = new Map();

    root.innerHTML = `
      <header class="hud-top">
        <div class="hud-brand"><span class="hud-logo">JUNO</span><span class="hud-sub">Mini Súper</span></div>
        <nav class="hud-nav" aria-label="Vistas"></nav>
        <div class="hud-money" title="Tu dinero. Entre paréntesis, lo que entró hoy por ventas."><i class="hud-ico">${ICONS.money}</i><span>Dinero</span><strong>$0</strong><em></em></div>
        <div class="hud-rep" title="Reputación de la tienda (0 a 100). Con más reputación llegan más clientes y el mayorista te fía más."><i class="hud-ico">${ICONS.star}</i><span>Reputación</span><b class="hud-stars" aria-hidden="true"></b><strong>50</strong><em></em></div>
        <div class="hud-clock-slot"></div>
      </header>
      <div class="hud-bubbles" aria-live="polite"></div>
      <div class="hud-notices" aria-live="polite"></div>
      <div class="hud-turn" hidden>
        <button type="button" class="hud-turn-zone is-left" aria-label="Voltear a la izquierda"><span>‹</span></button>
        <div class="hud-look" aria-live="polite"></div>
        <button type="button" class="hud-turn-zone is-right" aria-label="Voltear a la derecha"><span>›</span></button>
        <button type="button" class="hud-tilt-zone is-down" aria-label="Mirar abajo: caja del cambio" hidden><span>⌄ Caja del cambio</span></button>
        <button type="button" class="hud-tilt-zone is-up" aria-label="Mirar arriba: mostrador" hidden><span>⌃ Mostrador</span></button>
      </div>
      <aside class="hud-panel" aria-live="polite">
        <div class="hud-art"></div>
        <h2 class="hud-title"></h2>
        <p class="hud-desc"></p>
        <div class="hud-actions"></div>
        <p class="hud-soon-label">Próximamente en esta vista</p>
        <ul class="hud-features"></ul>
      </aside>
      <button type="button" class="hud-notebook-btn" title="Libreta del emprendedor (tecla L)"><i class="hud-ico">${ICONS.notebook}</i>Libreta<span class="hud-badge" hidden></span></button>
      <footer class="hud-hint"></footer>
    `;

    const nav = root.querySelector('.hud-nav');
    for (const view of game.views.list()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn';
      btn.innerHTML = `<span class="hud-key">${view.key}</span><i class="hud-ico">${ICONS[view.id] ?? ''}</i>${view.label}`;
      btn.addEventListener('click', () => game.views.switchTo(view.id));
      nav.appendChild(btn);
      this.buttons.set(view.id, btn);
    }

    this.clock = new ClockWidget(root.querySelector('.hud-clock-slot'), game);
    this.actions = new ViewActions(root.querySelector('.hud-actions'), game);
    this.notices = new Notices(root.querySelector('.hud-notices'), game);
    this.checkoutPanel = new CheckoutPanel(root, game);
    this.dialog = new DialogBox(root, game);
    this.bubbles = new SpeechBubbles(root.querySelector('.hud-bubbles'), game, this.dialog);
    this.orderPanel = new OrderPanel(root, game);
    this.shelfPanel = new ShelfPanel(root, game);
    this.signEditor = new SignEditor(root, game);
    this.notebook = new Notebook(root, game);
    this.daySummary = new DaySummary(root, game);
    this.tutorial = new Tutorial(root, game);
    const nbBtn = root.querySelector('.hud-notebook-btn');
    const badge = nbBtn.querySelector('.hud-badge');
    let fresh = 0;
    nbBtn.addEventListener('click', () => this.notebook.toggle());
    game.events.on('notebook:open', () => {
      fresh = 0;
      badge.hidden = true;
    });
    // Concepto nuevo: aviso corto y un globito en el botón de la libreta.
    game.events.on('edu:concept', ({ concept }) => {
      this.notices.toast(`📓 Concepto nuevo en tu libreta: ${concept.title}`);
      badge.textContent = String(++fresh);
      badge.hidden = false;
      nbBtn.classList.remove('is-bump');
      void nbBtn.offsetWidth;
      nbBtn.classList.add('is-bump');
    });
    // Dibujito en el encabezado de cada ventana.
    for (const [sel, art] of [['.hud-order', ICONS.truck], ['.hud-sign', ICONS.brush], ['.hud-shelf', ICONS.shelf]]) {
      const head = root.querySelector(`${sel} .md-head`);
      if (head) head.insertAdjacentHTML('afterbegin', `<i class="md-art">${art}</i>`);
    }
    const rep = root.querySelector('.hud-rep');
    const renderRep = ({ value, today }) => {
      const stars = Math.round(value / 10) / 2;
      rep.querySelector('.hud-stars').textContent = '★'.repeat(Math.floor(stars)) + (stars % 1 ? '½' : '') + '☆'.repeat(5 - Math.ceil(stars));
      rep.querySelector('strong').textContent = String(Math.round(value));
      const t = Math.round(today);
      const em = rep.querySelector('em');
      em.textContent = t ? `hoy ${t > 0 ? '+' : ''}${t}` : '';
      em.classList.toggle('is-down', t < 0);
    };
    game.events.on('reputation:changed', renderRep);
    renderRep({ value: game.reputation.value, today: 0 });
    this.money = root.querySelector('.hud-money strong');
    this.moneyToday = root.querySelector('.hud-money em');
    const renderMoney = ({ money, today }) => {
      this.money.textContent = formatMoney(money);
      this.moneyToday.textContent = today.income ? `hoy +${formatMoney(today.income)}` : '';
    };
    game.events.on('wallet:changed', renderMoney);
    renderMoney({ money: game.wallet.money, today: game.wallet.today });

    this.turnBox = root.querySelector('.hud-turn');
    this.lookLabel = root.querySelector('.hud-look');
    // Hover: voltear tras dejar el mouse un instante en el borde (antes, la cámara solo
    // sigue al mouse: mirada libre). El clic queda para pantallas táctiles.
    [['.hud-turn-zone.is-left', -1], ['.hud-turn-zone.is-right', 1]].forEach(([sel, dir]) => {
      const zone = root.querySelector(sel);
      let timer = 0;
      zone.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer);
        timer = setTimeout(() => this._turn(dir), TURN_DWELL_MS);
      });
      zone.addEventListener('pointerleave', () => clearTimeout(timer));
      zone.addEventListener('click', () => {
        clearTimeout(timer);
        this._turn(dir);
      });
    });
    this.tiltDown = root.querySelector('.hud-tilt-zone.is-down');
    this.tiltUp = root.querySelector('.hud-tilt-zone.is-up');
    [[this.tiltDown, 1], [this.tiltUp, -1]].forEach(([zone, dir]) => {
      let timer = 0;
      zone.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(timer);
        timer = setTimeout(() => this._tilt(dir), TURN_DWELL_MS);
      });
      zone.addEventListener('pointerleave', () => clearTimeout(timer));
      zone.addEventListener('click', () => {
        clearTimeout(timer);
        this._tilt(dir);
      });
    });

    this._onKey = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.repeat) return;
      if (game.buildMode?.active) return; // R y Esc los usa el modo construcción
      const view = game.views.list().find((v) => v.key === e.key);
      if (view) return game.views.switchTo(view.id);
      if (TURN_LEFT_KEYS.includes(e.key)) this._turn(-1);
      if (TURN_RIGHT_KEYS.includes(e.key)) this._turn(1);
      if (TILT_DOWN_KEYS.includes(e.key)) this._tilt(1);
      if (TILT_UP_KEYS.includes(e.key)) this._tilt(-1);
    };
    window.addEventListener('keydown', this._onKey);
    game.events.on('view:changed', ({ view }) => this._render(view));
    game.events.on('view:blocked', ({ to }) =>
      this.notices.toast(to.id === 'manage' ? 'Manage se abre desde Mercado: sal a la calle primero (tecla 1).' : `${to.label} está dentro de la tienda: entra desde Mercado (tecla 1).`),
    );
    game.events.on('restock:stop', ({ stop, index, total }) => {
      this.lookLabel.textContent = stop ? `${stop.label} · ${index + 1}/${total}` : 'No hay muebles con productos';
      this.tiltDown.hidden = true;
      this.tiltUp.hidden = true;
      this.lookLabel.classList.remove('is-low');
      this.root.querySelectorAll('.hud-turn-zone').forEach((z) => (z.hidden = total < 2));
    });
    game.events.on('cashier:look', (look) => {
      this.lookLabel.textContent = look.label;
      // Desde el mostrador se mira abajo; desde el cajón, arriba. Al cajón no se voltea a los lados.
      this.tiltDown.hidden = look.id !== 'counter';
      this.tiltUp.hidden = look.id !== 'drawer'; // en la cafetera no: la pila de vasos queda arriba (salir con W o los bordes)
      this.lookLabel.classList.toggle('is-low', look.id === 'drawer'); // no encimar con '⌃ Mostrador'
      this.root.querySelectorAll('.hud-turn-zone').forEach((z) => (z.hidden = look.id === 'drawer'));
    });
  }

  /** Por frame: globos de diálogo. */
  update(dt) {
    this.dialog.update(dt);
    this.bubbles.update(dt);
  }

  _tilt(dir) {
    this.game.views.current?.tilt?.(dir);
  }

  /** Gira solo si la vista actual lo permite (vista de cajero). */
  _turn(dir) {
    this.game.views.current?.turn?.(dir);
  }

  _render(view) {
    const { views } = this.game;
    this.buttons.forEach((btn, id) => {
      btn.classList.toggle('is-active', id === view.id);
      btn.setAttribute('aria-pressed', String(id === view.id));
      // Solo se puede ir a las vistas conectadas (Manage, desde Mercado).
      const reachable = views.canSwitch(id);
      btn.classList.toggle('is-locked', !reachable);
      btn.title = reachable ? '' : id === 'manage' ? 'Se abre desde Mercado' : 'Entra desde Mercado';
    });
    const keys = views.list().filter((v) => v.id === view.id || views.canSwitch(v.id)).map((v) => `<kbd>${v.key}</kbd>`).join(' ');
    const canTurn = typeof view.turn === 'function';
    this.turnBox.hidden = !canTurn;
    this.root.querySelector('.hud-hint').innerHTML =
      view.id === 'cashier'
        ? `Vistas ${keys} · Voltea con los bordes o <kbd>A</kbd> <kbd>D</kbd> · Caja <kbd>S</kbd> / <kbd>W</kbd>`
        : view.id === 'restock'
          ? `Vistas ${keys} · Otro mueble con los bordes o <kbd>A</kbd> <kbd>D</kbd>`
          : `Cambia de vista con ${keys}`;

    this.actions.setView(view.id);
    const panel = this.root.querySelector('.hud-panel');
    panel.querySelector('.hud-art').innerHTML = SCENES[view.id] ?? '';
    panel.querySelector('.hud-title').textContent = `Vista ${view.label}`;
    panel.querySelector('.hud-desc').textContent = view.description;
    panel.querySelector('.hud-soon-label').hidden = !view.features.length;
    panel.querySelector('.hud-features').innerHTML = view.features.map((f) => `<li>${f}</li>`).join('');
    panel.classList.remove('is-entering');
    void panel.offsetWidth; // reinicia la animación
    panel.classList.add('is-entering');
  }
}
