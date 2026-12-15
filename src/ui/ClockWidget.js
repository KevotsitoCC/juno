/**
 * Reloj del día (arriba a la derecha): día, hora, estado del mercado y velocidad.
 */
export class ClockWidget {
  constructor(mount, game) {
    const { dayCycle, events } = game;
    this.el = document.createElement('div');
    this.el.className = 'hud-clock';
    this.el.innerHTML = `
      <span class="hud-clock-day"></span>
      <span class="hud-clock-time"></span>
      <span class="hud-clock-status"></span>
      <button type="button" class="hud-clock-speed" title="Velocidad del tiempo"></button>
    `;
    mount.appendChild(this.el);

    this.dayEl = this.el.querySelector('.hud-clock-day');
    this.timeEl = this.el.querySelector('.hud-clock-time');
    this.statusEl = this.el.querySelector('.hud-clock-status');
    this.speedEl = this.el.querySelector('.hud-clock-speed');
    this.speedEl.addEventListener('click', () => dayCycle.cycleSpeed());

    events.on('day:time', ({ day, label }) => this._time(day, label));
    events.on('market:status', (s) => this._status(s));
    events.on('day:speed', (speed) => this._speed(speed));

    this._time(dayCycle.day, dayCycle.label);
    this._status(dayCycle);
    this._speed(dayCycle.speed);
  }

  _time(day, label) {
    this.dayEl.textContent = `Día ${day}`;
    this.timeEl.textContent = label;
  }

  _status({ isOpen, dayOver }) {
    this.statusEl.textContent = dayOver ? 'Día terminado' : isOpen ? 'Abierto' : 'Cerrado';
    this.statusEl.dataset.state = dayOver ? 'over' : isOpen ? 'open' : 'closed';
  }

  _speed(speed) {
    this.speedEl.textContent = `x${speed}`;
  }
}
