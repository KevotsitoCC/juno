/**
 * Mapa de navegación de los clientes, construido a partir del Grid de muebles.
 * Una celda es caminable si no la ocupa un mueble ni es zona de personal
 * (el lugar del cajero). Se reconstruye con rebuild() cuando cambien los muebles.
 */
export class NavGrid {
  /**
   * @param {import('../building/Grid.js').Grid} grid
   * @param {Array<[number, number]>} staffCells  celdas prohibidas para clientes
   */
  constructor(grid, staffCells = []) {
    this.grid = grid;
    this.cols = grid.cols;
    this.rows = grid.rows;
    this.staffCells = staffCells;
    this.walkable = new Uint8Array(this.cols * this.rows);
    this.rebuild();
  }

  rebuild() {
    for (let i = 0; i < this.walkable.length; i++) this.walkable[i] = this.grid.cells[i] === null ? 1 : 0;
    for (const [c, r] of this.staffCells) this.walkable[r * this.cols + c] = 0;
  }

  isWalkable(col, row) {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows && this.walkable[row * this.cols + col] === 1;
  }

  /** Centro de una celda en coordenadas del mundo ({x, z}). */
  center(col, row) {
    return this.grid.cellToWorld(col, row);
  }
}
