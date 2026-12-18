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
      // Feedback 2026-12-18: cuánto cabe la cámara antes de la pared (con 30 cm de margen). Antes, con el mueble
      // viendo a una pared cerca, la cámara se salía de la tienda y solo se veía la pared por fuera.
      let room = 0;
      for (let d = 0.6; d <= 3.6; d += 0.05) {
        if (!isInside(grid, cx + nx * (d + 0.3), cz + nz * (d + 0.3))) break;
        room = d;
      }
      let dist = free === DISTANCES[0] || inside === undefined ? free : inside;
      if (dist !== undefined) dist = Math.min(dist, room);
      else if (room >= 0.7) dist = room; // poco espacio, pero se puede reponer
      if (dist === undefined || dist < 0.7) continue; // la cara da contra una pared
      const width = WIDTHS[item.type] ?? 2;
      const hfov = 2 * Math.atan((width / 2 + 0.35) / dist);
      const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / (16 / 9))), 40, 68);
      const ty = TARGET_Y[item.type] ?? 0.82;
      // Feedback 2026-12-18: tamaño real del mueble (para encuadrarlo completo con la pantalla que tengas, ver fitStop).
      const bb = new THREE.Box3().setFromObject(item.object);
      const along = nx !== 0 ? bb.max.z - bb.min.z : bb.max.x - bb.min.x; // ancho de la cara
      const deep = nx !== 0 ? bb.max.x - bb.min.x : bb.max.z - bb.min.z;
      stops.push({
        id: `${item.id}:${flip ? 'b' : 'a'}`,
        furnitureId: item.id,
        flip,
        label: furnitureName(furniture, item.id) + (faces.length > 1 ? ` · lado ${flip ? 'B' : 'A'}` : ''),
        sections: sections.filter((s) => !!s.visual.def.flip === flip),
        position: [cx + nx * dist, EYE_Y, cz + nz * dist],
        target: [cx, ty, cz],
        fov,
        fit: fitBox(sections.filter((x) => !!x.visual.def.flip === flip), item, bb, along, dist - deep / 2, [nx, nz], [cx, cz], dist, room),
      });
    }
  }
  // Orden en círculo alrededor del centro de la tienda.
  stops.sort((a, b) => Math.atan2(a.position[2], a.position[0]) - Math.atan2(b.position[2], b.position[0]));
  return stops;
}

/**
 * Feedback 2026-12-18 ("el refri tiene mucho zoom y la parte de abajo no se nota"): encuadre de una parada según
 * la pantalla real (vertical u horizontal) y el espacio que tapa la interfaz (arriba el nombre, abajo los botones).
 * El mueble completo, de la base al copete y de orilla a orilla, cabe en la franja libre.
 *  - aspect: ancho/alto de la pantalla.  - band: { top, bottom } fracción de la pantalla tapada arriba y abajo.
 * Si el mueble no cabe ni con el ángulo máximo, la cámara se aleja un poco (aunque quede detrás de otro mueble:
 * los que tapan se esconden).
 */
export function fitStop(stop, aspect, band = { top: 0.1, bottom: 0.2 }) {
  const f = stop.fit;
  if (!f) return stop;
  const MAX_FOV = 74;
  const margin = 0.12;
  const usable = Math.max(0.4, 1 - band.top - band.bottom);
  const halfH = (f.maxY - f.minY) / 2 + margin;
  const halfW = f.width / 2 + margin;
  const maxTan = Math.tan(THREE.MathUtils.degToRad(MAX_FOV / 2));
  // Distancia a la cara de enfrente: si con el ángulo máximo no cabe, se aleja.
  const need = Math.max(halfH / (maxTan * usable), halfW / (maxTan * aspect));
  const front = Math.max(f.front, Math.min(need, f.front + Math.max(0, (f.room ?? f.dist + 1.6) - f.dist)));
  const extra = front - f.front;
  const dist = f.dist + extra;
  // Con poco espacio (mueble viendo a una pared) no se abre más de 80°: deforma feo; mejor que se corte la orilla.
  const tan = Math.min(Math.tan(THREE.MathUtils.degToRad(80 / 2)), Math.max(halfH / (front * usable), halfW / (front * aspect), Math.tan(THREE.MathUtils.degToRad(34 / 2))));
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan));
  // Centro del mueble en la franja libre: se mira un poco más abajo (o arriba) del centro.
  const cy = (f.minY + f.maxY) / 2;
  const shift = ((band.bottom - band.top) / 2) * 2 * tan * front;
  const eyeY = Math.max(EYE_Y, Math.min(f.maxY + 0.25, 1.9));
  const [nx, nz] = f.normal;
  const [cx, cz] = f.center;
  return { ...stop, position: [cx + nx * dist, eyeY, cz + nz * dist], target: [cx, cy - shift, cz], fov };
}

/**
 * Lo que hay que ver de una cara: las secciones (de la etiqueta de precio de abajo al tope de arriba, de orilla a
 * orilla), no las puertas abiertas ni el letrero de arriba del mueble (si no, en pantalla vertical todo sale chiquito).
 */
function fitBox(sections, item, bb, along, front, normal, center, dist, room = dist) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of sections) {
    const d = s.visual.def;
    x0 = Math.min(x0, d.x0, d.x1);
    x1 = Math.max(x1, d.x0, d.x1);
    y0 = Math.min(y0, d.y);
    y1 = Math.max(y1, d.y + d.height);
  }
  if (!Number.isFinite(x0)) return { width: along, minY: Math.max(0, bb.min.y), maxY: bb.max.y, front, normal, center, dist, room };
  // Las secciones están en coordenadas del mueble; el centro horizontal casi siempre es el del mueble.
  return { width: Math.min(along, x1 - x0 + 0.1), minY: Math.max(0, y0 - 0.1), maxY: Math.min(bb.max.y, y1 + 0.05), front, normal, center, dist, room };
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
