import { furnitureName } from '../data/furnitureLabels.js';

/**
 * Herramientas de un mueble en el Plano (clic en el mueble): Mover, Girar 90° y Guardar.
 *
 * Feedback 2026-12-16: antes también listaba cada sección con producto, precio y "Reponer"; eso ya se hace
 * en la vista Reponer (tocar la repisa para elegir qué va, tocar la etiqueta para el precio), así que aquí
 * quedan solo los tres botones, en una barrita compacta arriba (también sirven en teléfono, sin teclado).
 */
export class ShelfPanel {
  constructor(mount, game) {
    this.game = game;
    this.furnitureId = null;
    this.el = document.createElement('section');
    this.el.className = 'hud-shelf is-compact';
    this.el.hidden = true;
    this.el.innerHTML = `
      <header class="md-head"><h2 class="sp-title"></h2><button type="button" class="md-close" aria-label="Cerrar">×</button></header>
      <div class="sp-build">
        <button type="button" class="hud-action sp-move">Mover</button>
        <button type="button" class="hud-action sp-rotate">Girar 90°</button>
        <button type="button" class="hud-action sp-store" title="Lo quita de la tienda y lo regresa a tu inventario (la mercancía vuelve a la bodega).">Guardar</button>
        <p class="sp-build-note"></p>
      </div>
    `;
    mount.appendChild(this.el);

    this.el.querySelector('.md-close').addEventListener('click', () => game.stockInput.select(null));
    this.el.querySelector('.sp-move').addEventListener('click', () =>
      game.buildMode.active?.id === this.furnitureId ? game.buildMode.cancel() : game.buildMode.start(this.furnitureId),
    );
    this.el.querySelector('.sp-rotate').addEventListener('click', () => game.buildMode.rotate(this.furnitureId));
    // Etapa 21: regresar el mueble a la barra del Plano.
    this.el.querySelector('.sp-store').addEventListener('click', () => {
      const reason = game.buildMode.blockedReason();
      if (reason) return game.hud.notices.toast(reason);
      if (game.buildMode.active) game.buildMode.cancel();
      game.progress.storeFurniture(this.furnitureId);
    });
    game.events.on('build:changed', () => this._renderBuild());
    game.events.on('market:status', () => this._renderBuild());
    game.events.on('customers:count', () => this._renderBuild());
    game.events.on('manage:select', ({ furnitureId }) => {
      this.furnitureId = furnitureId;
      this._render();
    });
  }
  _renderBuild() {
    const { buildMode } = this.game;
    const id = this.furnitureId;
    const box = this.el.querySelector('.sp-build');
    if (!buildMode || !id) return;
    const movable = buildMode.isMovable(id);
    box.hidden = !movable;
    if (!movable) return;
    const active = buildMode.active?.id === id;
    const blocked = buildMode.blockedReason();
    const move = this.el.querySelector('.sp-move');
    move.textContent = active ? 'Cancelar' : 'Mover';
    move.disabled = !active && !!blocked;
    this.el.querySelector('.sp-rotate').disabled = !!blocked;
    this.el.querySelector('.sp-store').disabled = !!blocked || active;
    this.el.querySelector('.sp-build-note').textContent = active
      ? (buildMode.active.valid ? 'Mueve el cursor por la tienda y haz clic para dejarlo. R gira · Esc cancela.' : buildMode.active.reason)
      : blocked ?? '';
    this.el.querySelector('.sp-build-note').classList.toggle('is-bad', active && !buildMode.active.valid);
  }

  _render() {
    const { furniture } = this.game;
    const item = furniture.items.get(this.furnitureId);
    this.el.hidden = !item;
    if (!item) return;
    this.el.querySelector('.sp-title').textContent = furnitureName(furniture, item.id);
    this._renderBuild();
  }
}
