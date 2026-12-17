import * as THREE from 'three';
import { CURSORS } from '../ui/cursors.js';
import { SFX } from '../audio/sfx.js';
import { FurnitureLayer } from '../building/FurnitureLayer.js';

const COLOR_SELECT = 0xf6c344;
const COLOR_OK = 0x5fd17a;
const COLOR_BAD = 0xe0503c;

/**
 * Clics en el mundo para el inventario:
 *  - Vista Mercado: clic en una caja del proveedor → su mercancía entra a la bodega.
 *  - Vista Manage: clic en un mueble con productos (o que se pueda mover) → se selecciona (abre su ficha).
 *  - Vista Manage: basura en el piso → se limpia con clic o pasando el cursor con el botón presionado.
 * El paso del mouse usa cajas de colisión simples (Box3), no la geometría: es barato.
 */
export class StockInput {
  constructor({ canvas, game }) {
    this.canvas = canvas;
    this.game = game;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.selected = null; // furnitureId
    this._boxes = null;
    this._hit = new THREE.Vector3();

    // Marco de selección en Manage.
    this.highlight = new THREE.Box3Helper(new THREE.Box3(), COLOR_SELECT);
    this.highlight.visible = false;
    this.highlight.material.depthTest = false;
    this.highlight.renderOrder = 10;
    game.world.add(this.highlight);

    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('click', (e) => this._click(e));
    game.events.on('view:changed', ({ view }) => view.id !== 'manage' && this.select(null));
  }

  get viewId() {
    const { views, cameraRig, screenTransition } = this.game;
    if (cameraRig.isMoving || screenTransition.active) return null;
    return views.current?.id ?? null;
  }

  /** Cajas de colisión de los muebles seleccionables (se recalculan al mover muebles). */
  get furnitureBoxes() {
    if (!this._boxes) {
      const { furniture, inventory } = this.game;
      this._boxes = [...furniture.items.values()]
        .filter((it) => !it.exterior && (inventory.sectionsOf(it.id).length || FurnitureLayer.MOVABLE.has(it.type)))
        .map((it) => ({ id: it.id, box: new THREE.Box3().setFromObject(it.object) }));
    }
    return this._boxes;
  }

  invalidate() {
    this._boxes = null;
  }

  /** Marco del mueble (dorado al seleccionar; verde/rojo al moverlo). */
  updateHighlight(id, valid = null) {
    const it = this.game.furniture.items.get(id);
    this.highlight.visible = !!it;
    if (!it) return;
    this.highlight.box.setFromObject(it.object).expandByScalar(0.04);
    this.highlight.material.color.setHex(valid === null ? COLOR_SELECT : valid ? COLOR_OK : COLOR_BAD);
  }

  _trashAt() {
    const o = this.raycaster.intersectObjects(this.game.trash.group.children, false).find((h) => h.object.userData.isTrash)?.object;
    return o ? (o.userData.trash ?? o) : null; // el área de clic apunta a su basura
  }

  _setPointer(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
  }

  _crateAt() {
    const crates = this.game.supplier.crates.map((c) => c.object).filter((o) => o.visible); // las del camión todavía no
    return this.raycaster.intersectObjects(crates, true)[0]?.object ?? null;
  }

  _furnitureAt() {
    let best = null;
    let bestD = Infinity;
    for (const { id, box } of this.furnitureBoxes) {
      if (this.raycaster.ray.intersectBox(box, this._hit)) {
        const d = this._hit.distanceToSquared(this.raycaster.ray.origin);
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
    }
    return best;
  }

  _move(e) {
    const view = this.viewId;
    if (view !== 'market' && view !== 'manage') return;
    if (this.game.buildMode?.active) return;
    this._setPointer(e);
    if (view === 'manage') {
      // Feedback 2026-12-17: ya no se barre con el cursor; un clic manda al gatito (CleanRun.request).
      if (this._trashAt()) return void (this.canvas.style.cursor = CURSORS.point);
    }
    const over = view === 'market' ? this._crateAt() : this._furnitureAt();
    this.canvas.style.cursor = over ? CURSORS.point : '';
  }

  _click(e) {
    const view = this.viewId;
    if (this.game.buildMode?.active) return;
    if (view === 'market') {
      this._setPointer(e);
      const crate = this._crateAt();
      if (crate && this.game.supplier.receiveFromObject(crate)) SFX.whoosh();
    } else if (view === 'manage') {
      this._setPointer(e);
      const trash = this._trashAt();
      if (trash) return void this.game.cleanRun.request(trash);
      this.select(this._furnitureAt());
    }
  }

  /** Selecciona un mueble (o null) y avisa a la interfaz. */
  select(furnitureId) {
    this.selected = furnitureId;
    this.updateHighlight(this.furnitureBoxes.some((b) => b.id === furnitureId) ? furnitureId : null);
    this.game.events.emit('manage:select', { furnitureId });
  }
}
