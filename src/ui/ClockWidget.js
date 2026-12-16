/**
 * Reloj del día (arriba a la derecha). Etapa 18: despertador dibujado a mano en SVG (manecillas),
 * con "Día N" abajo y un solecito o una luna según la hora. A un lado, el estado de la tienda y la velocidad.
 * La hora exacta sale al pasar el mouse (title) para quien la quiera.
 */
const SUN = `<svg viewBox="0 0 20 20" aria-hidden="true"><g stroke="#e8a317" stroke-width="2" stroke-linecap="round"><path d="M10 1.5v2.4M10 16.1v2.4M1.5 10h2.4M16.1 10h2.4M4 4l1.7 1.7M14.3 14.3 16 16M4 16l1.7-1.7M14.3 5.7 16 4"/></g><circle cx="10" cy="10" r="4.2" fill="#ffcf3a" stroke="#e8a317" stroke-width="1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13.6 2.6a7.6 7.6 0 1 0 3.8 12.3A6.2 6.2 0 0 1 13.6 2.6Z" fill="#f4edc9" stroke="#8b87c9" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="9" r="1" fill="#cfc6a0"/><circle cx="10.5" cy="13.5" r="0.8" fill="#cfc6a0"/></svg>`;

// Etapa 18: reloj "dibujado a mano", mismo estilo que el botón de la libreta (tinta gruesa, colores planos,
// círculos un poquito chuecos). Es un despertador con campanitas y patitas: se ve chistosito, no perfecto.
const INK = '#2f3a45';
const pt = (a, r) => [(32 + Math.sin(a) * r).toFixed(2), (34 - Math.cos(a) * r).toFixed(2)];
/** Círculo chueco: el radio varía un poquito (fijo, no cambia cada vez). */
function wobble(r, amp, phase) {
  const n = 14;
  const p = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return pt(a, r + Math.sin(a * 3 + phase) * amp + Math.cos(a * 5 + phase * 2) * amp * 0.5).map(Number);
  });
  const mid = (i) => [(p[i][0] + p[(i + 1) % n][0]) / 2, (p[i][1] + p[(i + 1) % n][1]) / 2];
  let d = `M${mid(n - 1)[0].toFixed(2)} ${mid(n - 1)[1].toFixed(2)}`;
  for (let i = 0; i < n; i++) d += `Q${p[i][0].toFixed(2)} ${p[i][1].toFixed(2)} ${mid(i)[0].toFixed(2)} ${mid(i)[1].toFixed(2)}`;
  return d + 'Z';
}
const DOTS = Array.from({ length: 12 }, (_, i) => {
  if (i % 3 === 0) return '';
  const [x, y] = pt((i / 12) * Math.PI * 2, 18.6);
  return `<circle cx="${x}" cy="${y}" r="1.25" fill="${INK}"/>`;
}).join('');
const NUMBERS = [12, 3, 6, 9]
  .map((n, i) => {
    const [x, y] = pt((i / 4) * Math.PI * 2, 16.2);
    return `<text x="${x}" y="${y}" transform="rotate(${[-6, 4, -3, 5][i]} ${x} ${y})">${n}</text>`;
  })
  .join('');
const FACE = `
  <g stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M14 55l-4 6M50 55l4 6" fill="none"/>
    <path d="M7.5 15.5a9.5 9.5 0 0 1 13-8.6z" fill="#ffd24a"/>
    <path d="M56.5 15.5a9.5 9.5 0 0 0-13-8.6z" fill="#ffd24a"/>
    <path d="M27.5 5.5h9" fill="none"/>
    <path d="${wobble(27.5, 0.9, 1.3)}" fill="#e85d4a"/>
    <path d="${wobble(22.3, 0.7, 2.1)}" class="ck-dial" fill="#fdfaf0"/>
  </g>
  ${DOTS}
  <g class="ck-nums">${NUMBERS}</g>
  <line x1="32" y1="34" x2="32" y2="23.5" class="ck-h"/>
  <line x1="32" y1="34" x2="32" y2="17" class="ck-m"/>
  <circle cx="32" cy="34" r="2.6" fill="#ffd24a" stroke="${INK}" stroke-width="1.8"/>
  <path d="M16.5 27q2.5-7 9-9.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".8"/>`;

export class ClockWidget {
  constructor(mount, game) {
    const { dayCycle, events } = game;
    this.dayCycle = dayCycle;
    this.el = document.createElement('div');
    this.el.className = 'hud-clock';
    this.el.innerHTML = `
      <div class="ck-face-wrap">
        <svg class="ck-face" viewBox="0 0 64 64" role="img" aria-label="Reloj">${FACE}</svg>
        <div class="ck-day"><i class="ck-sky"></i><b class="hud-clock-day"></b></div>
      </div>
      <div class="ck-side">
        <span class="hud-clock-status"></span>
        <button type="button" class="hud-clock-speed" title="Velocidad del tiempo"></button>
      </div>
    `;
    mount.appendChild(this.el);

    this.dayEl = this.el.querySelector('.hud-clock-day');
    this.skyEl = this.el.querySelector('.ck-sky');
    this.hHand = this.el.querySelector('.ck-h');
    this.mHand = this.el.querySelector('.ck-m');
    this.statusEl = this.el.querySelector('.hud-clock-status');
    this.speedEl = this.el.querySelector('.hud-clock-speed');
    this.speedEl.addEventListener('click', () => dayCycle.cycleSpeed());
    this._night = null;

    events.on('day:time', ({ day, minutes, label }) => this._time(day, minutes, label));
    events.on('day:light', ({ night }) => this._sky(night > 0.5));
    events.on('market:status', (s) => this._status(s));
    events.on('day:speed', (speed) => this._speed(speed));

    this._time(dayCycle.day, dayCycle.minutes, dayCycle.label);
    this._sky(dayCycle.night > 0.5);
    this._status(dayCycle);
    this._speed(dayCycle.speed);
  }

  _time(day, minutes, label) {
    this.dayEl.textContent = `Día ${day}`;
    const h = (minutes / 60) % 12;
    const m = minutes % 60;
    this.hHand.setAttribute('transform', `rotate(${(h * 30).toFixed(1)} 32 34)`);
    this.mHand.setAttribute('transform', `rotate(${(m * 6).toFixed(1)} 32 34)`);
    this.el.title = `Día ${day} · ${label}`;
  }

  /** Solecito de día, luna de noche (sigue a la luz real, también en la cinemática del amanecer). */
  _sky(night) {
    if (night === this._night) return;
    this._night = night;
    this.skyEl.innerHTML = night ? MOON : SUN;
    this.el.classList.toggle('is-night', night);
  }

  _status({ isOpen, dayOver }) {
    this.statusEl.textContent = dayOver ? 'Terminó' : isOpen ? 'Abierto' : 'Cerrado';
    this.statusEl.dataset.state = dayOver ? 'over' : isOpen ? 'open' : 'closed';
  }

  _speed(speed) {
    this.speedEl.textContent = `x${speed}`;
  }
}
