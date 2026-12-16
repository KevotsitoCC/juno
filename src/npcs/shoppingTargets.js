import * as THREE from 'three';
import { STORAGE_TYPES } from '../data/products.js';

/** Tipos de mueble que tienen dos frentes (góndolas dobles). */
export const DOUBLE_SIDED = new Set(['shelf']);

/** Celdas del lado indicado de un rectángulo (w×d en celdas) según la rotación. */
function sideCells(col, row, w, d, rot) {
  const cells = [];
  if (rot === 0) for (let c = col; c < col + w; c++) cells.push([c, row + d]);
  if (rot === 1) for (let r = row; r < row + d; r++) cells.push([col + w, r]);
  if (rot === 2) for (let c = col; c < col + w; c++) cells.push([c, row - 1]);
  if (rot === 3) for (let r = row; r < row + d; r++) cells.push([col - 1, r]);
  return cells;
}

/**
 * Puntos desde donde un cliente puede tomar productos de cada mueble:
 * celdas caminables frente al mueble (y detrás, si es de doble frente).
 * @returns {Map<string, Array<{cell:[number,number], face:THREE.Vector3}>>}
 */
export function computeAccessPoints(furniture, grid, nav) {
  const result = new Map();
  for (const item of furniture.items.values()) {
    if (item.exterior || item.wall) continue; // Etapa 21.2: la decoración de pared no se visita
    const fp = grid.footprint(item.footprint, item.rot);
    const sides = [item.rot];
    if (DOUBLE_SIDED.has(item.type)) sides.push((item.rot + 2) % 4);
    const points = [];
    for (const rot of sides) {
      for (const [c, r] of sideCells(item.col, item.row, fp.w, fp.d, rot)) {
        if (!nav.isWalkable(c, r)) continue;
        // Mira hacia el punto del mueble más cercano a la celda.
        const center = nav.center(c, r);
        const back = { 0: [0, -1], 1: [-1, 0], 2: [0, 1], 3: [1, 0] }[rot];
        points.push({ cell: [c, r], side: rot, face: new THREE.Vector3(center.x + back[0], 0, center.z + back[1]) });
      }
    }
    if (points.length) result.set(item.id, points);
  }
  return result;
}

/** Tipos de mueble donde se guarda cada tipo de almacenamiento. */
export function furnitureTypesFor(storage) {
  return STORAGE_TYPES[storage]?.furniture ?? [];
}
