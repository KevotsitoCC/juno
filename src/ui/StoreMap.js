import { furnitureName } from '../data/furnitureLabels.js';
import { STORE } from '../building/storeConfig.js';

const SVG = 'http://www.w3.org/2000/svg';
/** Hacia dónde mira el frente de un mueble según su giro (igual que restock/restockStops.js). */
const NORMALS = [[0, 1], [1, 0], [0, -1], [-1, 0]];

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
      const g = e.target.closest('[data-id]');
      if (g && this.onPick) this.onPick(g.dataset.id, g.dataset.face);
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
    for (const ev of ['inventory:changed', 'furniture:added', 'furniture:removed', 'build:moved', 'supplier:received', 'day:start']) game.events.on(ev, mark);
  }

  /** Resalta un mueble (y, si se da, solo una de sus caras: 'a' o 'b'). */
  setCurrent(furnitureId, face = null) {
    if (this.current === furnitureId && this.currentFace === face) return;
    this.current = furnitureId;
    this.currentFace = face;
    this.svg.querySelectorAll('[data-id]').forEach((g) =>
      g.classList.toggle('is-current', g.dataset.id === furnitureId && (!face || g.dataset.face === face)),
    );
  }

  /** Una cara (o el mueble entero) pintada según qué tan llena está. */
  _face(id, face, sections, name, x, y, W, H, split) {
    const { inventory } = this.game;
    let qty = 0;
    let cap = 0;
    let canFill = false;
    for (const s of sections) {
      qty += s.qty;
      cap += s.visual.capacity;
      if (!s.free && s.qty < s.visual.capacity && inventory.inBackstock(s.visual.productId) > 0) canFill = true;
    }
    const ratio = cap ? qty / cap : 0;
    const pct = Math.round(ratio * 100);
    const horizontal = W >= H;
    const bar = horizontal
      ? `<rect class="smap-bar" x="${x + 0.12}" y="${y + H - 0.22}" width="${Math.max(0.05, (W - 0.24) * ratio)}" height="0.12" rx="0.06"/>`
      : `<rect class="smap-bar" x="${x + W - 0.22}" y="${y + 0.12 + (H - 0.24) * (1 - ratio)}" width="0.12" height="${Math.max(0.05, (H - 0.24) * ratio)}" rx="0.06"/>`;
    const tip = `${name}: ${pct} %${canFill ? ' · hay en bodega' : ratio < 1 ? ' · pide más' : ''}`;
    const cur = id === this.current && (!this.currentFace || this.currentFace === face);
    const label = split ? `<text class="smap-face" x="${x + W / 2}" y="${y + H / 2 + 0.17}">${face.toUpperCase()}</text>` : '';
    return `<g class="smap-item${cur ? ' is-current' : ''}${canFill ? ' can-fill' : ''}" data-id="${id}" data-face="${face}" data-tip="${tip}">
        <rect x="${x}" y="${y}" width="${W}" height="${H}" rx="0.14" fill="${fillColor(ratio, canFill)}"/>${bar}${label}
        ${canFill ? `<circle class="smap-dot" cx="${x + 0.28}" cy="${y + 0.28}" r="0.15"/>` : ''}
      </g>`;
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
      if (it.exterior || it.wall) continue; // Etapa 21.2: lo colgado en la pared no ocupa piso
      const { w, d } = grid.footprint(it.footprint, it.rot);
      const sections = inventory.sectionsOf(it.id);
      const name = furnitureName(furniture, it.id);
      const x = it.col + 0.08;
      const y = it.row + 0.08;
      const W = w - 0.16;
      const H = d - 0.16;
      if (!sections.length) {
        const icon = it.type === 'computer_desk' ? 'PC' : it.type === 'counter' ? '$' : it.type === 'trash_bin' ? '⌂' : it.type === 'cleaning_cart' ? '✦' : it.type.startsWith('deco_') ? '✿' : '';
        parts.push(`<g class="smap-fixed"><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="0.15"/>${icon ? `<text x="${x + W / 2}" y="${y + H / 2 + 0.3}">${icon}</text>` : ''}</g>`);
        continue;
      }
      // Etapa 18: un mueble de dos caras se dibuja partido a la mitad (lado A / lado B), cada mitad
      // con su propio color. La mitad A queda del lado hacia donde mira el frente del mueble.
      const faces = ['a', 'b']
        .map((f) => ({ f, secs: sections.filter((sec) => !!sec.visual.def.flip === (f === 'b')) }))
        .filter((x) => x.secs.length);
      const [nx, nz] = NORMALS[it.rot % 4];
      const alongZ = nz !== 0; // el frente mira hacia arriba/abajo del mapa → se parte en franjas horizontales
      faces.forEach(({ f, secs }, i) => {
        let rx = x, ry = y, rw = W, rh = H;
        if (faces.length === 2) {
          const sign = f === 'a' ? (alongZ ? nz : nx) : -(alongZ ? nz : nx); // + = abajo / derecha
          if (alongZ) { rh = H / 2 - 0.03; ry = sign > 0 ? y + H / 2 + 0.03 : y; }
          else { rw = W / 2 - 0.03; rx = sign > 0 ? x + W / 2 + 0.03 : x; }
        }
        parts.push(this._face(it.id, f, secs, name + (faces.length === 2 ? ` · lado ${f.toUpperCase()}` : ''), rx, ry, rw, rh, faces.length === 2));
      });
    }
    this.svg.innerHTML = parts.join('');
  }
}
