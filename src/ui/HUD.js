/**
 * Interfaz básica: navegación entre vistas (Mercado y Cajero; Reponer y Manage se abren desde la computadora),
 * botones grandes abajo al centro (ViewActions) y, en la vista de cajero,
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
import { CashierCoach } from './CashierCoach.js';
import { OrderTickets } from './OrderTickets.js';
import { FirstTips } from './FirstTips.js';
import { ShelfPanel } from './ShelfPanel.js';
import { SignEditor } from './SignEditor.js';
import { formatMoney } from '../data/money.js';
import { ICONS } from './illustrations.js';
import { Notebook } from './Notebook.js';
import { DaySummary } from './DaySummary.js';
import { Tutorial } from './Tutorial.js';
import { RepCard } from './RepCard.js';

const TURN_LEFT_KEYS = ['ArrowLeft', 'a', 'A'];
const TURN_RIGHT_KEYS = ['ArrowRight', 'd', 'D'];
const TILT_DOWN_KEYS = ['ArrowDown', 's', 'S'];
const TILT_UP_KEYS = ['ArrowUp', 'w', 'W'];

/** Tiempo con el mouse en el borde antes de voltear (ms). */
const TURN_DWELL_MS = 280;

/** Ícono de pantalla completa (cuatro esquinas). */
const FULL_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';

/** Botón de la libreta (Etapa 18): una libreta de espiral dibujada, no un botón con texto. */
const NOTEBOOK_ART = `<svg class="nb-art" viewBox="0 0 96 112" aria-hidden="true">
  <rect x="14" y="14" width="74" height="92" rx="6" fill="#d9cfb6" stroke="#2f3a45" stroke-width="4"/>
  <rect x="12" y="10" width="74" height="92" rx="6" fill="#fdfaf0" stroke="#2f3a45" stroke-width="4"/>
  <g class="nb-art-cover">
    <rect x="8" y="8" width="76" height="94" rx="7" fill="#e85d4a" stroke="#2f3a45" stroke-width="4"/>
    <path d="M14 96h64" stroke="#b8402f" stroke-width="4" stroke-linecap="round"/>
    <rect x="22" y="34" width="54" height="34" rx="4" fill="#fdfaf0" stroke="#2f3a45" stroke-width="3"/>
    <text x="49" y="49" text-anchor="middle" font-family="Gochi Hand, Comic Sans MS, cursive" font-size="15" fill="#2f3a45">Libreta</text>
    <path d="M28 58h42" stroke="#a9c6e8" stroke-width="2.5"/>
    <path d="M70 6l8 0 0 30-4-4-4 4z" fill="#ffd24a" stroke="#2f3a45" stroke-width="3" stroke-linejoin="round"/>
  </g>
  <g fill="none" stroke="#2f3a45" stroke-width="4" stroke-linecap="round">
    ${[22, 34, 46, 58, 70].map((x) => `<path d="M${x} 16v-9a4 4 0 0 1 8 0v4"/>`).join('')}
  </g>
  <g class="nb-art-pencil"><path d="M84 40l8 4-22 52-6 4-1-7z" fill="#7fc97a" stroke="#2f3a45" stroke-width="3" stroke-linejoin="round"/></g>
</svg>`;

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
        <div class="hud-rep" title="Reputación de la tienda (0 a 100). Con más reputación llegan más clientes y el mayorista te fía más."><i class="hud-ico">${ICONS.star}</i><span>Reputación</span><b class="hud-stars" aria-hidden="true"></b><strong>0</strong><em></em></div>
        <button type="button" class="hud-full" aria-label="Pantalla completa" title="Pantalla completa" hidden>${FULL_ICON}</button>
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
      <div class="hud-dock"></div>
      <nav class="hud-rail" aria-label="Herramientas del plano" hidden></nav>
      <button type="button" class="hud-exit" hidden><span aria-hidden="true">⟵</span> Salir</button>
      <button type="button" class="hud-notebook-btn" title="Libreta del emprendedor (tecla L)" aria-label="Libreta">${NOTEBOOK_ART}<span class="hud-badge" hidden></span></button>
      <footer class="hud-hint"></footer>
    `;

    const nav = root.querySelector('.hud-nav');
    for (const view of game.views.list()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn';
      btn.innerHTML = `<span class="hud-key">${view.key}</span><i class="hud-ico">${ICONS[view.id] ?? ''}</i>${view.label}`;
      btn.addEventListener('click', () => game.views.switchTo(view.id));
      btn.hidden = !view.inNav; // Etapa 16: Reponer y Manage solo se ven mientras estás en ellas
      nav.appendChild(btn);
      this.buttons.set(view.id, btn);
    }

    this.clock = new ClockWidget(root.querySelector('.hud-clock-slot'), game);
    this.actions = new ViewActions(root.querySelector('.hud-dock'), game, root.querySelector('.hud-rail'));
    this.notices = new Notices(root.querySelector('.hud-notices'), game);
    this.checkoutPanel = new CheckoutPanel(root, game);
    this.dialog = new DialogBox(root, game);
    this.coach = new CashierCoach(root, game); // Etapa 20.2: instrucciones de la caja en las primeras ventas
    this.tickets = new OrderTickets(root, game); // Etapa 20.2: tickets con dibujitos de los calentables
    this.tips = new FirstTips(root, game); // Etapa 20.2: avisos del primer cliente y de la primera basura
    this.bubbles = new SpeechBubbles(root.querySelector('.hud-bubbles'), game, this.dialog);
    this.dialog.onAway = (c, text, mood) => this.bubbles.say(c, text, mood);
    this.shelfPanel = new ShelfPanel(root, game);
    this.signEditor = new SignEditor(root, game);
    this.notebook = new Notebook(root, game);
    this.daySummary = new DaySummary(root, game);
    this.tutorial = new Tutorial(root, game);
    const nbBtn = root.querySelector('.hud-notebook-btn');
    this.nbBtn = nbBtn;
    // Etapa 18: "Salir" (de la caja a la calle) arriba a la izquierda, en lugar de las pestañas de vistas.
    this.exitBtn = root.querySelector('.hud-exit');
    this.exitBtn.addEventListener('click', () => game.views.switchTo('market'));
    // Pantalla completa (sobre todo para celular). iPhone no la deja usar fuera de videos: ahí no sale.
    const full = root.querySelector('.hud-full');
    full.hidden = !document.fullscreenEnabled;
    full.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else {
          await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
          await screen.orientation?.lock?.('landscape').catch(() => {});
        }
      } catch {
        /* el navegador no quiso: no pasa nada */
      }
    });
    document.addEventListener('fullscreenchange', () => full.classList.toggle('is-on', !!document.fullscreenElement));
    const badge = nbBtn.querySelector('.hud-badge');
    let fresh = 0;
    nbBtn.addEventListener('click', () => this.notebook.toggle());
    game.events.on('notebook:open', () => {
      fresh = 0;
      badge.hidden = true;
    });
    // Concepto nuevo: aviso corto y un globito en el botón de la libreta.
    game.events.on('edu:concept', ({ concept }) => {
      this.notices.toast(`Concepto nuevo en tu libreta: ${concept.title}`);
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
    this.repCard = new RepCard(root, game); // tocar la reputación la explica (Etapa 15)
    this.money = root.querySelector('.hud-money strong');
    this.moneyToday = root.querySelector('.hud-money em');
    const renderMoney = ({ money, today }) => {
      this.money.textContent = formatMoney(money);
      this.money.classList.toggle('is-debt', money < 0);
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
      if (game.computer?.isOpen) return; // en la compu, las teclas son de la compu
      // Feedback 2026-12-17: si un cliente te pregunta algo, 1/2/3 son la respuesta (DialogBox), no cambian de vista.
      if (this.dialog?._question && /^[1-9]$/.test(e.key)) return;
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
      this.notices.toast(to.id === 'manage' || to.id === 'restock' ? `${to.label} se abre desde la computadora, junto a la caja.` : `${to.label} está dentro de la tienda: entra desde Mercado (tecla 1).`),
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
      this.tiltDown.hidden = look.id !== 'counter'; // frente a la compu, el botón grande de abajo la abre
      this.tiltUp.hidden = look.id !== 'drawer'; // en la cafetera no: la pila de vasos queda arriba (salir con W o los bordes)
      this.lookLabel.classList.toggle('is-low', look.id === 'drawer'); // no encimar con '⌃ Mostrador'
      this.root.querySelectorAll('.hud-turn-zone').forEach((z) => (z.hidden = look.id === 'drawer'));
    });
  }

  /** Por frame: globos de diálogo. */
  update(dt) {
    // Etapa 18: durante las transiciones y cinemáticas se esconde toda la interfaz.
    const hide = this.game.screenTransition.active || !!this.game.cinematic;
    if (hide !== this._hidden) this.root.classList.toggle('is-transit', (this._hidden = hide));
    const pc = !!this.game.computer?.isOpen; // con la compu abierta no se ven "Salir" ni la libreta
    if (pc !== this._pc) this.root.classList.toggle('is-pc', (this._pc = pc));
    this.dialog.update(dt);
    this.coach.update(dt);
    this.bubbles.update(dt);
    this.tutorial.update(); // el aro del tutorial sigue a su objetivo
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
      btn.hidden = !views.views.get(id).inNav && id !== view.id;
      btn.classList.toggle('is-active', id === view.id);
      btn.setAttribute('aria-pressed', String(id === view.id));
      // Solo se puede ir a las vistas conectadas (Manage, desde Mercado).
      const reachable = views.canSwitch(id);
      btn.classList.toggle('is-locked', !reachable);
      btn.title = reachable ? '' : 'Entra desde Mercado';
    });
    const keys = views.list().filter((v) => v.id === view.id || (v.inNav && views.canSwitch(v.id))).map((v) => `<kbd>${v.key}</kbd>`).join(' ');
    this.root.dataset.view = view.id;
    this.exitBtn.hidden = view.id !== 'cashier';
    this.nbBtn.hidden = view.id !== 'cashier'; // la libreta solo se usa adentro
    const canTurn = typeof view.turn === 'function';
    this.turnBox.hidden = !canTurn;
    this.root.querySelector('.hud-hint').innerHTML =
      view.id === 'cashier'
        ? `Vistas ${keys} · Voltea con los bordes o <kbd>A</kbd> <kbd>D</kbd> · Caja <kbd>S</kbd> / <kbd>W</kbd>`
        : view.id === 'restock'
          ? `Vistas ${keys} · Otro mueble con los bordes o <kbd>A</kbd> <kbd>D</kbd>`
          : `Cambia de vista con ${keys}`;

    this.actions.setView(view.id);
  }
}
