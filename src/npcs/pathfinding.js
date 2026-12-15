/**
 * Búsqueda de rutas A* sobre NavGrid (8 direcciones, sin cortar esquinas)
 * y suavizado por línea de visión para evitar el zigzag de celda en celda.
 */
const SQRT2 = Math.SQRT2;
const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

function heuristic(c, r, gc, gr) {
  const dx = Math.abs(c - gc);
  const dy = Math.abs(r - gr);
  return dx + dy + (SQRT2 - 2) * Math.min(dx, dy); // distancia octil
}

/**
 * @returns {Array<[number, number]>|null}  celdas desde start hasta goal (incluidas)
 */
export function findPath(nav, [sc, sr], [gc, gr]) {
  if (!nav.isWalkable(gc, gr)) return null;
  const cols = nav.cols;
  const size = cols * nav.rows;
  const g = new Float32Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const start = sr * cols + sc;
  const goal = gr * cols + gc;
  g[start] = 0;
  // Lista abierta simple: el grid es pequeño (~165 celdas), no hace falta un heap.
  const open = [start];
  const f = new Float32Array(size).fill(Infinity);
  f[start] = heuristic(sc, sr, gc, gr);

  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[best]]) best = i;
    const current = open.splice(best, 1)[0];
    if (current === goal) break;
    closed[current] = 1;
    const cc = current % cols;
    const cr = (current - cc) / cols;
    for (const [dc, dr, cost] of DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (!nav.isWalkable(nc, nr)) continue;
      // Sin cortar esquinas en diagonal.
      if (dc && dr && (!nav.isWalkable(cc + dc, cr) || !nav.isWalkable(cc, cr + dr))) continue;
      const n = nr * cols + nc;
      if (closed[n]) continue;
      const ng = g[current] + cost;
      if (ng < g[n]) {
        g[n] = ng;
        parent[n] = current;
        f[n] = ng + heuristic(nc, nr, gc, gr);
        if (!open.includes(n)) open.push(n);
      }
    }
  }
  if (start !== goal && parent[goal] === -1) return null;
  const path = [];
  for (let n = goal; n !== -1; n = parent[n]) {
    path.push([n % cols, Math.floor(n / cols)]);
    if (n === start) break;
  }
  return path.reverse();
}

/** ¿Hay línea recta caminable entre dos celdas? (recorrido con margen) */
function lineOfSight(nav, [c0, r0], [c1, r1]) {
  const steps = Math.ceil(Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = c0 + (c1 - c0) * t + 0.5;
    const y = r0 + (r1 - r0) * t + 0.5;
    // Comprueba un pequeño margen alrededor del punto para no rozar muebles.
    for (const [ox, oy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      if (!nav.isWalkable(Math.floor(x + ox), Math.floor(y + oy))) return false;
    }
  }
  return true;
}

/** Quita puntos intermedios cuando hay línea de visión directa. */
export function smoothPath(nav, cells) {
  if (!cells || cells.length < 3) return cells;
  const out = [cells[0]];
  let anchor = 0;
  for (let i = 2; i < cells.length; i++) {
    if (!lineOfSight(nav, cells[anchor], cells[i])) {
      out.push(cells[i - 1]);
      anchor = i - 1;
    }
  }
  out.push(cells[cells.length - 1]);
  return out;
}
