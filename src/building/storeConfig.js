/**
 * Medidas de la estructura fija de la tienda (en metros, 1 unidad = 1 m).
 * El origen (0,0,0) es el centro del piso; +Z apunta hacia la calle.
 */
export const STORE = {
  width: 16, // eje X, exterior
  depth: 12, // eje Z, exterior
  wallHeight: 3.2,
  wallThickness: 0.25,
  floorHeight: 0.15,
  // Huecos en la pared frontal (x = centro, w = ancho, y0/y1 = alto).
  door: { x: 3, w: 2.4, y0: 0, y1: 2.5 },
  windows: [
    { x: -3.6, w: 6.0, y0: 0.35, y1: 2.6 },
    { x: 6.1, w: 2.6, y0: 0.35, y1: 2.6 },
  ],
};

/** Grid interior para colocar muebles (celdas de 1 m). */
export const STORE_GRID = {
  cols: 15,
  rows: 11,
  cellSize: 1,
  origin: { x: -7.5, z: -5.5 }, // esquina (col 0, row 0)
  y: STORE.floorHeight,
};
