/**
 * Reloj del día (arriba a la derecha). Etapa 16: es un reloj de pared dibujado (manecillas),
 * con "Día N" abajo y un solecito o una luna según la hora. A un lado, el estado de la tienda y la velocidad.
 * La hora exacta sale al pasar el mouse (title) para quien la quiera.
 */
const SUN = `<svg viewBox="0 0 20 20" aria-hidden="true"><g stroke="#e8a317" stroke-width="2" stroke-linecap="round"><path d="M10 1.5v2.4M10 16.1v2.4M1.5 10h2.4M16.1 10h2.4M4 4l1.7 1.7M14.3 14.3 16 16M4 16l1.7-1.7M14.3 5.7 16 4"/></g><circle cx="10" cy="10" r="4.2" fill="#ffcf3a" stroke="#e8a317" stroke-width="1.4"/></svg>`;
const MOON = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13.6 2.6a7.6 7.6 0 1 0 3.8 12.3A6.2 6.2 0 0 1 13.6 2.6Z" fill="#f4edc9" stroke="#8b87c9" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="9" r="1" fill="#cfc6a0"/><circle cx="10.5" cy="13.5" r="0.8" fill="#cfc6a0"/></svg>`;

const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  const big = i % 3 === 0;
  const r1 = big ? 22.5 : 24.5;
  const p = (r) => `${(32 + Math.sin(a) * r).toFixed(1)} ${(32 - Math.cos(a) * r).toFixed(1)}`;
  return `<path d="M${p(r1)}L${p(27)}" stroke-width="${big ? 3 : 1.6}"/>`;
}).join('');

export class ClockWidget {
  constructor(mount, game) {
    const { dayCycle, events } = game;
    this.dayCycle = dayCycle;
    this.el = document.createElement('div');
    this.el.className = 'hud-clock';
    this.el.innerHTML = `
      <div class="ck-face-wrap">
        <svg class="ck-face" viewBox="0 0 64 64" role="img" aria-label="Reloj">
          <circle cx="32" cy="32" r="30.5" class="ck-rim"/>
          <circle cx="32" cy="32" r="27.5" class="ck-dial"/>
          <g class="ck-ticks">${TICKS}</g>
          <line x1="32" y1="35" x2="32" y2="17" class="ck-h"/>
          <line x1="32" y1="37" x2="32" y2="9" class="ck-m"/>
          <circle cx="32" cy="32" r="3" class="ck-pin"/>
        </svg>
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
    this.hHand.setAttribute('transform', `rotate(${(h * 30).toFixed(1)} 32 32)`);
    this.mHand.setAttribute('transform', `rotate(${(m * 6).toFixed(1)} 32 32)`);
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
