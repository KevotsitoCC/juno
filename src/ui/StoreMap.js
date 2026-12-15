import { furnitureName } from '../data/furnitureLabels.js';
import { STORE } from '../building/storeConfig.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Color de un mueble según qué tan lleno está (y si hay con qué llenarlo). */
function fillColor(ratio, canFill) {
  if (ratio >= 0.75) return '#5ccf86';
  if (ratio >= 0.35) return '#f2c94c';
  if (ratio > 0) return canFill ? '#f2994a' : '#e07a5f';
  return '#e0503c';
}

/**
 * Minimapa de la tienda visto desde arriba (Etapa 16): cada mueble con productos
 * pintado según qué tan lleno está. Clic en uno → onPick(furnitureId).
 * Se redibuja solo cuando cambia el inventario o se mueve un mueble.
 * La calle queda abajo (como en la vista Mercado) y la caja a la derecha.
 *
 * Lo usan la app "Estantes" de la computadora y la vista Reponer (versión chica).
 */
export class StoreMap {
  /** @param {{ onPick?: (id: string) => void, compact?: boolean }} opts */
  constructor(game, { onPick = null, compact = false } = {}) {
    this.game = game;
    this.onPick = onPick;
    this.current = null; // mueble resaltado (la parada actual de Reponer)
    this.el = document.createElement('div');
    this.el.className = `smap${compact ? ' is-compact' : ''}`;
    const { cols, rows } = game.grid;
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('viewBox', `-0.4 -0.4 ${cols + 0.8} ${rows + 1.3}`);
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'Mapa de la tienda');
    this.el.appendChild(this.svg);
    this.tip = document.createElement('p');
    this.tip.className = 'smap-tip';
    this.el.appendChild(this.tip);

    this.svg.addEventListener('click', (e) => {
      const id = e.target.closest('[data-id]')?.dataset.id;
      if (id && this.onPick) this.onPick(id);
    });
    this.svg.addEventListener('pointerover', (e) => {
      const g = e.target.closest('[data-id]');
      this.tip.textContent = g ? g.dataset.tip : '';
    });
    this.svg.addEventListener('pointerleave', () => (this.tip.textContent = ''));

    this._dirty = true;
    const mark = () => {
      this._dirty = true;
      if (this.el.isConnected) this.render();
    };
    for (const ev of ['inventory:changed', 'build:moved', 'supplier:received', 'day:start']) game.events.on(ev, mark);
  }

  setCurrent(furnitureId) {
    if (this.current === furnitureId) return;
    this.current = furnitureId;
    this.svg.querySelectorAll('[data-id]').forEach((g) => g.classList.toggle('is-current', g.dataset.id === furnitureId));
  }

  render() {
    if (!this._dirty) return;
    this._dirty = false;
    const { grid, furniture, inventory } = this.game;
    const { cols, rows } = grid;
    const parts = [];
    // Piso con cuadrícula, paredes y puerta (abajo, hacia la calle)
    parts.push(`<rect class="smap-floor" x="0" y="0" width="${cols}" height="${rows}" rx="0.25"/>`);
    let lines = '';
    for (let c = 1; c < cols; c++) lines += `M${c} 0V${rows}`;
    for (let r = 1; r < rows; r++) lines += `M0 ${r}H${cols}`;
    parts.push(`<path class="smap-grid" d="${lines}"/>`);
    const door = (STORE.door.x - grid.origin.x) / grid.cellSize - STORE.door.w / grid.cellSize / 2;
    parts.push(`<rect class="smap-door" x="${door}" y="${rows - 0.12}" width="${STORE.door.w / grid.cellSize}" height="0.5" rx="0.1"/>`);
    parts.push(`<text class="smap-street" x="${cols / 2}" y="${rows + 0.85}">calle</text>`);

    for (const it of furniture.items.values()) {
      if (it.exterior) continue;
      const { w, d } = grid.footprint(it.footprint, it.rot);
      const sections = inventory.sectionsOf(it.id);
      const name = furnitureName(furniture, it.id);
      const x = it.col + 0.08;
      const y = it.row + 0.08;
      const W = w - 0.16;
      const H = d - 0.16;
      if (!sections.length) {
        const icon = it.type === 'computer_desk' ? '🖥' : it.type === 'counter' ? '$' : it.type === 'trash_bin' ? '🗑' : '';
        parts.push(`<g class="smap-fixed"><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="0.15"/>${icon ? `<text x="${x + W / 2}" y="${y + H / 2 + 0.3}">${icon}</text>` : ''}</g>`);
        continue;
      }
      let qty = 0;
      let cap = 0;
      let canFill = false;
      for (const s of sections) {
        qty += s.qty;
        cap += s.visual.capacity;
        if (s.qty < s.visual.capacity && inventory.inBackstock(s.visual.productId) > 0) canFill = true;
      }
      const ratio = cap ? qty / cap : 0;
      const pct = Math.round(ratio * 100);
      // Barra de llenado a lo largo del mueble
      const horizontal = W >= H;
      const bar = horizontal
        ? `<rect class="smap-bar" x="${x + 0.12}" y="${y + H - 0.26}" width="${Math.max(0.05, (W - 0.24) * ratio)}" height="0.14" rx="0.07"/>`
        : `<rect class="smap-bar" x="${x + W - 0.26}" y="${y + 0.12 + (H - 0.24) * (1 - ratio)}" width="0.14" height="${Math.max(0.05, (H - 0.24) * ratio)}" rx="0.07"/>`;
      const tip = `${name}: ${pct} %${canFill ? ' · hay en bodega' : ratio < 1 ? ' · pide más' : ''}`;
      parts.push(`<g class="smap-item${it.id === this.current ? ' is-current' : ''}${canFill ? ' can-fill' : ''}" data-id="${it.id}" data-tip="${tip}">
        <rect x="${x}" y="${y}" width="${W}" height="${H}" rx="0.18" fill="${fillColor(ratio, canFill)}"/>${bar}
        ${canFill ? `<circle class="smap-dot" cx="${x + 0.32}" cy="${y + 0.32}" r="0.17"/>` : ''}
      </g>`);
    }
    this.svg.innerHTML = parts.join('');
  }
}
