import { TRASH_CONFIG } from '../data/gameConfig.js';

/**
 * Bote de basura que sí sirve (feedback 2026-12-17: "que los botes de basura si t ayuden a disminuir la basura
 * que tiran los clientes, tal vez solo comprar uno y que se mejore").
 *
 *  - Solo hay UN bote. Ya comprado, en MueblesYa sale "Mejorar" (nivel 2 y 3) en vez de comprar otro.
 *  - Con el bote puesto en la tienda, parte de la basura que iba a caer al piso va al bote (TRASH_CONFIG.binCatch
 *    según el nivel); con los líquidos ayuda la mitad (son accidentes, no basura que avientan).
 *  - Cuando un cliente atina, el bote da un brinquito con su tapa. Cada nivel el bote se ve un poco más grande.
 *
 * El nivel se guarda en Progress (binLevel).
 */
const POP_TIME = 0.35;

export class TrashBins {
  constructor(game) {
    this.game = game;
    this._pops = new Map(); // object3D → t
    game.events.on('furniture:added', () => this._applyLevel());
    game.events.on('progress:changed', () => this._applyLevel());
  }

  get level() {
    return this.game.progress?.binLevel ?? 1;
  }

  /** Botes puestos en la tienda (normalmente uno). */
  get bins() {
    return [...this.game.furniture.items.values()].filter((f) => f.type === 'trash_bin' && f.object);
  }

  /** Probabilidad de que una basura termine en el bote. 0 si no hay bote puesto. */
  catchChance(liquid = false) {
    if (!this.bins.length) return 0;
    const c = TRASH_CONFIG.binCatch[Math.min(this.level, TRASH_CONFIG.binCatch.length) - 1] ?? 0;
    return liquid ? c * 0.5 : c;
  }

  /** ¿Esta basura se fue al bote? Si sí, el bote más cercano brinca. */
  tryCatch(position, liquid = false) {
    if (Math.random() >= this.catchChance(liquid)) return false;
    let best = null;
    let bestD = Infinity;
    for (const b of this.bins) {
      const d = b.object.position.distanceToSquared(position);
      if (d < bestD) (bestD = d), (best = b);
    }
    if (best) this._pops.set(best.object, 0);
    this.game.events.emit('trash:binned', { level: this.level });
    return true;
  }

  _scale() {
    return 1 + (this.level - 1) * 0.14;
  }

  _applyLevel() {
    const s = this._scale();
    for (const b of this.bins) if (!this._pops.has(b.object)) b.object.scale.setScalar(s);
  }

  update(dt) {
    if (!this._pops.size) return;
    const s = this._scale();
    for (const [obj, t0] of this._pops) {
      const t = t0 + dt;
      const k = Math.min(1, t / POP_TIME);
      const bump = Math.sin(k * Math.PI) * (1 - k * 0.4);
      obj.scale.set(s * (1 + bump * 0.08), s * (1 - bump * 0.1 + bump * 0.18 * (k < 0.5 ? 1 : 0)), s * (1 + bump * 0.08));
      if (k >= 1) {
        obj.scale.setScalar(s);
        this._pops.delete(obj);
      } else this._pops.set(obj, t);
    }
  }
}
