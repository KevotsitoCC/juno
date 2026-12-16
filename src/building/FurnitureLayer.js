import * as THREE from 'three';
import { ModelLibrary } from '../world/models/ModelLibrary.js';

/**
 * Capa de elementos PERSONALIZABLES: muebles interiores (sobre el Grid)
 * y decoraciones exteriores (posición libre).
 * El modo construcción (customization/BuildMode.js) mueve y gira muebles con move().
 */
export class FurnitureLayer {
  constructor(grid) {
    this.grid = grid;
    this.group = new THREE.Group();
    this.group.name = 'Furniture';
    this.items = new Map(); // id → { id, type, col, row, rot, object }
  }

  /** products: ids de los productos acomodados en el mueble (lo que los clientes buscan ahí). */
  load({ interior = [], exterior = [] }) {
    interior.forEach((item) => this.place(item));
    exterior.forEach((item) => this.placeExterior(item));
  }

  /** Coloca un mueble en el grid. Devuelve false si no cabe. */
  place({ id, type, col, row, rot = 0, products = [] }) {
    const { w, d } = this.grid.footprint(ModelLibrary.footprint(type), rot);
    if (!this.grid.isFree(col, row, w, d, id)) {
      console.warn(`[FurnitureLayer] "${id}" no cabe en (${col},${row})`);
      return false;
    }
    const object = ModelLibrary.create(type, { products });
    const { x, z } = this.grid.cellToWorld(col, row, w, d);
    object.position.set(x, this.grid.y, z);
    object.rotation.y = (rot * Math.PI) / 2;
    object.userData.furnitureId = id;
    this.group.add(object);
    this.grid.occupy(id, col, row, w, d);
    this.items.set(id, { id, type, col, row, rot, object, products, footprint: ModelLibrary.footprint(type) });
    return true;
  }

  /** Tipos de mueble que el jugador puede mover y girar. */
  static MOVABLE = new Set(['fridge', 'shelf', 'wall_shelf', 'snack_rack', 'produce_stand', 'trash_bin']);

  /**
   * Mueve o gira un mueble interior (sin reconstruirlo: conserva sus productos).
   * Devuelve false si no cabe.
   */
  move(id, col, row, rot) {
    const it = this.items.get(id);
    if (!it || it.exterior) return false;
    const { w, d } = this.grid.footprint(it.footprint, rot);
    if (!this.grid.isFree(col, row, w, d, id)) return false;
    this.grid.release(id);
    this.grid.occupy(id, col, row, w, d);
    Object.assign(it, { col, row, rot });
    this.syncObject(it);
    return true;
  }

  /** Pone el objeto 3D donde dicen col/row/rot (también sirve para la vista previa). */
  syncObject(it, col = it.col, row = it.row, rot = it.rot) {
    const { w, d } = this.grid.footprint(it.footprint, rot);
    const { x, z } = this.grid.cellToWorld(col, row, w, d);
    it.object.position.set(x, this.grid.y, z);
    it.object.rotation.y = (rot * Math.PI) / 2;
  }

  /** Quita un mueble (o decoración) del mundo y del Grid. */
  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    it.object.removeFromParent();
    if (!it.exterior) this.grid.release(id);
    this.items.delete(id);
  }

  placeExterior({ id, type, x, z, rotY = 0 }) {
    const object = ModelLibrary.create(type);
    object.position.set(x, 0.12, z);
    object.rotation.y = rotY;
    object.userData.furnitureId = id;
    this.group.add(object);
    this.items.set(id, { id, type, x, z, rotY, object, exterior: true });
  }
}
