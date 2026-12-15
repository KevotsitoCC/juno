import { MarketView } from './MarketView.js';
import { CashierView } from './CashierView.js';
import { RestockView } from './RestockView.js';
import { ManageView } from './ManageView.js';

/**
 * Qué vistas conectan entre sí. Cajero y Reponer están DENTRO de la tienda;
 * Manage (acomodar la tienda) solo se abre desde Mercado, afuera,
 * así nunca se brinca de la caja al plano de la tienda sin pasar por la calle.
 */
const LINKS = {
  market: ['cashier', 'restock', 'manage'],
  cashier: ['market', 'restock'],
  restock: ['market', 'cashier'],
  manage: ['market'],
};

/**
 * Administra la vista activa. Emite 'view:changed' en el EventBus.
 */
export class ViewManager {
  constructor(game) {
    this.game = game;
    this.views = new Map([new MarketView(game), new CashierView(game), new RestockView(game), new ManageView(game)].map((v) => [v.id, v]));
    this.current = null;
  }

  list() {
    return [...this.views.values()];
  }

  /** ¿Se puede ir directo de la vista actual a esta? */
  canSwitch(id) {
    if (!this.current) return true;
    return id === this.current.id || (LINKS[this.current.id] ?? []).includes(id);
  }

  switchTo(id, { instant = false } = {}) {
    const next = this.views.get(id);
    if (!next || next === this.current) return;
    if (!instant && !this.canSwitch(id)) {
      this.game.events.emit('view:blocked', { from: this.current, to: next });
      return;
    }
    if (this.game.screenTransition.active) return; // no interrumpir una transición con shader
    const prev = this.current;
    prev?.exit();
    this.current = next;
    next.enter({ instant, previous: prev });
    this.game.events.emit('view:changed', { view: next, previous: prev });
  }

  update(dt) {
    this.current?.update(dt);
  }
}
