/**
 * Tickets de pedido (Etapa 20.2, idea del equipo): como en las cocinas de los restaurantes, cada calentable
 * (pizza, hot dog, sopa, café) sale en un papelito colgado de un riel, con DIBUJITOS en vez de texto:
 *   - el platillo grande,
 *   - el aparato donde se prepara (microondas con sus segundos, garrafón, cafetera),
 *   - en el café, los extras que pidió (tapa, palito, protector) con ✓ o tachados,
 *   - el estado: por preparar / calentándose (barrita) / ¡LISTO! (sello) / entregado (se va).
 * Todo es SVG en línea: nítido a cualquier tamaño, sin archivos ni dependencias.
 */

const INK = '#2a1d45';
const S = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;

/** Dibujos de platillos (viewBox 0 0 64 64). */
const FOOD = {
  pizza: `
    <path d="M10 14 Q32 4 54 14 L32 58 Z" fill="#f6c344" ${S}/>
    <path d="M10 14 Q32 4 54 14 L51 20 Q32 11 13 20 Z" fill="#d9883a" ${S}/>
    <circle cx="27" cy="27" r="4.5" fill="#e85d4a" ${S}/><circle cx="38" cy="29" r="4" fill="#e85d4a" ${S}/>
    <circle cx="32" cy="41" r="3.6" fill="#e85d4a" ${S}/><path d="M22 22 l2 1 M42 22 l-2 2" ${S}/>`,
  hotdog: `
    <path d="M8 34 Q32 50 56 34 L54 42 Q32 58 10 42 Z" fill="#e0a35a" ${S}/>
    <rect x="7" y="25" width="50" height="11" rx="5.5" fill="#c8513a" ${S}/>
    <path d="M14 29 l5 4 5 -4 5 4 5 -4 5 4 5 -4 5 4" fill="none" stroke="#f6c344" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M8 30 Q32 44 56 30 L56 34 Q32 48 8 34 Z" fill="#f0bf74" ${S}/>`,
  maruchan: `
    <path d="M14 22 L50 22 L45 58 L19 58 Z" fill="#fdf6dc" ${S}/>
    <path d="M15.5 32 L48.5 32 L47 42 L17 42 Z" fill="#e85d4a" ${S}/>
    <ellipse cx="32" cy="22" rx="18" ry="5" fill="#f6c344" ${S}/>
    <path d="M20 21 q3 -3 6 0 t6 0 t6 0 t6 0" fill="none" stroke="#d99a1e" stroke-width="2"/>
    <path d="M24 13 q-3 -4 0 -8 M32 13 q-3 -4 0 -8 M40 13 q-3 -4 0 -8" fill="none" stroke="#9aa7b4" stroke-width="2.2" stroke-linecap="round"/>`,
  cafe: `
    <path d="M17 18 L47 18 L43 58 L21 58 Z" fill="#fdf6dc" ${S}/>
    <ellipse cx="32" cy="18" rx="15" ry="4" fill="#5a3522" ${S}/>
    <path d="M26 11 q-3 -3 0 -7 M34 11 q-3 -3 0 -7" fill="none" stroke="#9aa7b4" stroke-width="2.2" stroke-linecap="round"/>`,
  cafe_leche: `
    <path d="M17 18 L47 18 L43 58 L21 58 Z" fill="#fdf6dc" ${S}/>
    <ellipse cx="32" cy="18" rx="15" ry="4" fill="#b98258" ${S}/>
    <path d="M26 18 q6 -3 12 0" fill="none" stroke="#fff4e0" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M26 11 q-3 -3 0 -7 M34 11 q-3 -3 0 -7" fill="none" stroke="#9aa7b4" stroke-width="2.2" stroke-linecap="round"/>`,
};

/** Aparatos (viewBox 0 0 32 32). */
const DEVICE = {
  microwave: `
    <rect x="2" y="7" width="28" height="19" rx="2" fill="#fdf6dc" ${S}/>
    <rect x="5" y="10" width="15" height="13" rx="1" fill="#4aa3df" ${S}/>
    <circle cx="25" cy="13" r="2" fill="${INK}"/><rect x="23" y="18" width="4" height="4" fill="#e85d4a"/>`,
  water: `
    <rect x="9" y="3" width="14" height="13" rx="4" fill="#a9d6f5" ${S}/>
    <rect x="6" y="15" width="20" height="14" rx="2" fill="#fdf6dc" ${S}/>
    <rect x="11" y="20" width="4" height="4" fill="#e85d4a"/><rect x="17" y="20" width="4" height="4" fill="#4aa3df"/>`,
  coffee: `
    <rect x="5" y="3" width="22" height="7" rx="2" fill="#3b3b44" ${S}/>
    <rect x="7" y="10" width="18" height="19" rx="1" fill="#e85d4a" ${S}/>
    <path d="M12 18 h8 l-1 8 h-6 Z" fill="#fdf6dc" ${S}/><circle cx="22" cy="6.5" r="1.4" fill="#5ccf86"/>`,
};

/** Extras del café (viewBox 0 0 24 24). */
const EXTRA = {
  lid: `<path d="M3 14 h18 l-2 -5 h-14 Z" fill="#fdf6dc" ${S}/><rect x="9" y="6" width="6" height="3" rx="1" fill="#fdf6dc" ${S}/>`,
  stirrer: `<path d="M7 21 L17 3" stroke="#d9b382" stroke-width="4" stroke-linecap="round"/><path d="M7 21 L17 3" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" opacity=".5"/>`,
  sleeve: `<path d="M5 7 h14 l-1.5 11 h-11 Z" fill="#8a5a3c" ${S}/><path d="M8 11 h8" stroke="#d9b382" stroke-width="2"/>`,
};
const EXTRA_NAMES = { lid: 'tapa', stirrer: 'palito', sleeve: 'protector' };

const svg = (vb, body, cls = '') => `<svg class="${cls}" viewBox="0 0 ${vb} ${vb}" aria-hidden="true">${body}</svg>`;

export class OrderTickets {
  constructor(mount, game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'hud-tickets';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="tk-rail"></div><ol class="tk-list"></ol>';
    mount.appendChild(this.el);
    this.list = this.el.querySelector('.tk-list');
    this._sig = '';
    game.events.on('checkout:changed', (s) => this._render(s));
    game.events.on('view:changed', () => this._render(game.checkout.snapshot()));
  }

  _render(s) {
    const orders = s.orders ?? [];
    const show = this.game.views.current?.id === 'cashier' && s.phase !== 'idle' && orders.length > 0;
    this.el.hidden = !show;
    if (!show) {
      this._sig = '';
      return;
    }
    // Estructura nueva solo si cambian los pedidos o su estado; la barrita se actualiza sola abajo.
    const sig = orders.map((o) => `${o.id}:${o.state}`).join('|');
    if (sig !== this._sig) {
      this._sig = sig;
      this.list.innerHTML = orders.map((o, i) => this._ticket(o, i)).join('');
    }
    orders.forEach((o, i) => {
      const bar = this.list.children[i]?.querySelector('.tk-bar i');
      if (bar && o.state === 'cooking') {
        bar.style.width = `${Math.round(100 * (1 - Math.min(1, o.t / Math.max(0.1, o.dur))))}%`;
      }
    });
  }

  _ticket(o, i) {
    const food = FOOD[o.id] ?? FOOD.pizza;
    const device = DEVICE[o.deviceId] ?? '';
    const secs = o.deviceId === 'microwave' && o.cook ? `<b class="tk-secs">${o.cook}s</b>` : '';
    const extras = o.wants
      ? `<ul class="tk-extras">${Object.keys(EXTRA_NAMES)
          .map((k) => `<li class="${o.wants[k] ? 'is-yes' : 'is-no'}" title="${o.wants[k] ? 'con' : 'sin'} ${EXTRA_NAMES[k]}">${svg(24, EXTRA[k])}</li>`)
          .join('')}</ul>`
      : '';
    const state =
      o.state === 'ready' ? '<span class="tk-stamp">¡LISTO!</span>'
      : o.state === 'cooking' ? '<span class="tk-bar"><i></i></span>'
      : o.state === 'done' ? '<span class="tk-stamp is-done">✓</span>'
      : '';
    return `<li class="tk is-${o.state}" style="--i:${i}" title="${o.name}">
      <span class="tk-pin"></span>
      <span class="tk-num">#${i + 1}</span>
      ${svg(64, food, 'tk-food')}
      <span class="tk-device">${svg(32, device)}${secs}</span>
      ${extras}
      ${state}
    </li>`;
  }
}
