import * as THREE from 'three';
import { furnitureName } from '../data/furnitureLabels.js';

/** Dirección (en el mundo) hacia donde mira cada rotación: 0 = +Z, 1 = +X, 2 = −Z, 3 = −X. */
const NORMALS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Distancias de la cámara al centro del mueble, de la preferida a la mínima. */
const DISTANCES = [2.1, 1.9, 1.7, 1.5, 1.3];
const EYE_Y = 1.55;
/** Ancho de cada mueble (en metros) para encuadrarlo completo. */
const WIDTHS = { shelf: 3.7, wall_shelf: 2.7, fridge: 1.9, snack_rack: 1.76, produce_stand: 1.9 };
const TARGET_Y = { fridge: 1.0 };

/**
 * Paradas de la vista Reponer: un punto de vista frente a cada cara de mueble que tenga productos
 * (las góndolas dobles tienen dos caras). Solo se incluye una cara si hay piso libre frente a ella.
 * Se ordenan en círculo por la tienda para que ‹ › recorra los pasillos en orden.
 *
 * @returns {Array<{id:string, furnitureId:string, flip:boolean, label:string, sections:object[],
 *   position:number[], target:number[], fov:number}>}
 */
export function computeRestockStops({ furniture, inventory, grid }) {
  const stops = [];
  for (const item of furniture.items.values()) {
    if (item.exterior) continue;
    const sections = inventory.sectionsOf(item.id);
    if (!sections.length) continue;
    const faces = [false, true].filter((flip) => sections.some((s) => !!s.visual.def.flip === flip));
    for (const flip of faces) {
      const rot = flip ? (item.rot + 2) % 4 : item.rot;
      const [nx, nz] = NORMALS[rot];
      const { x: cx, z: cz } = item.object.position;
      // Etapa 16: la vista Reponer esconde los muebles que tapan, así que se prefiere la distancia cómoda
      // aunque haya otro mueble enfrente; solo se acerca si la cámara quedaría fuera de la tienda.
      const free = DISTANCES.find((d) => isFloor(grid, cx + nx * d, cz + nz * d, item.id));
      const inside = DISTANCES.find((d) => isInside(grid, cx + nx * d, cz + nz * d));
      const dist = free === DISTANCES[0] || inside === undefined ? free : inside;
      if (dist === undefined) continue; // la cara da contra una pared
      const width = WIDTHS[item.type] ?? 2;
      const hfov = 2 * Math.atan((width / 2 + 0.35) / dist);
      const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / (16 / 9))), 40, 68);
      const ty = TARGET_Y[item.type] ?? 0.82;
      stops.push({
        id: `${item.id}:${flip ? 'b' : 'a'}`,
        furnitureId: item.id,
        flip,
        label: furnitureName(furniture, item.id) + (faces.length > 1 ? ` · lado ${flip ? 'B' : 'A'}` : ''),
        sections: sections.filter((s) => !!s.visual.def.flip === flip),
        position: [cx + nx * dist, EYE_Y, cz + nz * dist],
        target: [cx, ty, cz],
        fov,
      });
    }
  }
  // Orden en círculo alrededor del centro de la tienda.
  stops.sort((a, b) => Math.atan2(a.position[2], a.position[0]) - Math.atan2(b.position[2], b.position[0]));
  return stops;
}

/** ¿Hay piso libre (dentro de la tienda, sin muebles) en ese punto? */
function isFloor(grid, x, z, ignoreId) {
  const { col, row } = grid.worldToCell(x, z);
  return grid.inBounds(col, row) && grid.isFree(col, row, 1, 1, ignoreId);
}

/** ¿Ese punto está dentro de la tienda (aunque haya un mueble)? */
function isInside(grid, x, z) {
  const { col, row } = grid.worldToCell(x, z);
  return grid.inBounds(col, row);
}

/** Índice de la parada más cercana a un punto (x, z). */
export function nearestStop(stops, x, z) {
  let best = 0;
  let bestD = Infinity;
  stops.forEach((s, i) => {
    const d = (s.position[0] - x) ** 2 + (s.position[2] - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * Ruta en arco entre dos puntos de vista: la cámara sube por encima de los muebles
 * (sin tocar el techo) para no atravesarlos.
 */
export function arcPath(from, to, height = 2.55) {
  return [[(from[0] + to[0]) / 2, height, (from[2] + to[2]) / 2]];
}
