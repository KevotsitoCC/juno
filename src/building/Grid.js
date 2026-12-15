import * as THREE from 'three';

/**
 * Grid lógico del interior. Base del futuro sistema de mover/rotar/colocar
 * muebles: convierte celdas ↔ coordenadas y controla qué celdas están ocupadas.
 * La rotación se expresa en pasos de 90° (0..3).
 */
export class Grid {
  constructor({ cols, rows, cellSize = 1, origin = { x: 0, z: 0 }, y = 0 }) {
    Object.assign(this, { cols, rows, cellSize, origin, y });
    this.cells = new Array(cols * rows).fill(null);
    this.helper = null;
  }

  /** Huella (en celdas) de un objeto tras rotarlo. */
  footprint({ w, d }, rot = 0) {
    return rot % 2 === 0 ? { w, d } : { w: d, d: w };
  }

  /** Centro en el mundo de un área w×d que empieza en (col,row). */
  cellToWorld(col, row, w = 1, d = 1) {
    return {
      x: this.origin.x + (col + w / 2) * this.cellSize,
      z: this.origin.z + (row + d / 2) * this.cellSize,
    };
  }

  worldToCell(x, z) {
    return {
      col: Math.floor((x - this.origin.x) / this.cellSize),
      row: Math.floor((z - this.origin.z) / this.cellSize),
    };
  }

  inBounds(col, row, w = 1, d = 1) {
    return col >= 0 && row >= 0 && col + w <= this.cols && row + d <= this.rows;
  }

  isFree(col, row, w, d, ignoreId = null) {
    if (!this.inBounds(col, row, w, d)) return false;
    for (let r = row; r < row + d; r++) {
      for (let c = col; c < col + w; c++) {
        const v = this.cells[r * this.cols + c];
        if (v !== null && v !== ignoreId) return false;
      }
    }
    return true;
  }

  occupy(id, col, row, w, d) {
    for (let r = row; r < row + d; r++) for (let c = col; c < col + w; c++) this.cells[r * this.cols + c] = id;
  }

  release(id) {
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === id) this.cells[i] = null;
  }

  /** Líneas del grid (visibles solo en la vista Manage). */
  createHelper() {
    const pts = [];
    const { cols, rows, cellSize: s, origin: o } = this;
    for (let c = 0; c <= cols; c++) pts.push(o.x + c * s, 0, o.z, o.x + c * s, 0, o.z + rows * s);
    for (let r = 0; r <= rows; r++) pts.push(o.x, 0, o.z + r * s, o.x + cols * s, 0, o.z + r * s);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.helper = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x3fa7a0, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.helper.position.y = this.y + 0.01;
    this.helper.visible = false;
    this.helper.name = 'GridHelper';
    return this.helper;
  }
}
