import { STAFF_ROLES } from '../../story/Staff.js';

/**
 * Etapa 26: apps de JunoOS para el equipo y la plática.
 *  - StaffApp ("Personal"): contratar / despedir empleados (story/Staff.js). El sueldo se cobra cada mañana.
 */
export class StaffApp {
  constructor(game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'sf';
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hire],[data-fire]');
      if (!b) return;
      const staff = this.game.staff;
      if (b.dataset.hire) staff.hire(b.dataset.hire);
      else staff.fire(b.dataset.fire);
      this.refresh();
    });
    game.events.on('staff:changed', () => this.el.isConnected && this.refresh());
  }

  refresh() {
    const staff = this.game.staff;
    const cards = STAFF_ROLES.map((r) => {
      const on = staff.has(r.id);
      const lock = on ? null : staff.lockReason(r.id);
      return `<article class="sf-card ${on ? 'is-on' : ''}${lock ? ' is-locked' : ''}">
        <i class="sf-ico">${r.icon}</i>
        <div class="sf-text"><b>${r.name}</b><span>${r.desc}</span>${lock ? `<em class="sf-lock">${lock}</em>` : ''}</div>
        <div class="sf-side"><small>$${staff.wage(r.id)}/día</small>
          ${on ? `<button type="button" class="sf-btn is-fire" data-fire="${r.id}">Despedir</button>` : lock ? `<button type="button" class="sf-btn" disabled>🔒 Bloqueado</button>` : `<button type="button" class="sf-btn" data-hire="${r.id}">Contratar</button>`}
        </div>
      </article>`;
    }).join('');
    this.el.innerHTML = `${cards}<p class="sf-note">Sueldos de mañana: <b>$${staff.dailyCost}</b>. Se pagan solos al empezar el día.</p>`;
  }
}
