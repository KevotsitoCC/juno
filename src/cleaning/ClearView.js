import * as THREE from 'three';

/**
 * Despeja la vista hacia la basura (feedback 2026-12-16: "el cliente me tapó toda la basura").
 *
 * Mientras está activo, cada cuadro revisa la línea de la cámara al punto que se quiere ver y esconde a los
 * clientes (y al prota) que se atraviesen; al terminar los vuelve a mostrar. Los clientes se mueven, por eso
 * se revisa en cada cuadro y no una sola vez. Solo esconde el modelo: el cliente sigue caminando y comprando.
 */
const _box = new THREE.Box3();
const _ray = new THREE.Ray();
const _dir = new THREE.Vector3();
const _hit = new THREE.Vector3();

export class ClearView {
  constructor(game) {
    this.game = game;
    this.target = null; // THREE.Vector3 que no se debe tapar
    this.hidden = new Set(); // objetos que escondimos nosotros
  }

  /** Empieza a despejar la vista hacia `target` (null para terminar). */
  watch(target) {
    this.target = target ? target.clone() : null;
    if (!target) this._restoreAll();
  }

  /** Personas que pueden tapar la vista: clientes y el gatito. */
  _blockers() {
    const list = (this.game.customers?.customers ?? []).map((c) => c.model).filter(Boolean);
    if (this.game.prota?.group) list.push(this.game.prota.group);
    return list;
  }

  update() {
    if (!this.target) return;
    const cam = this.game.cameraRig.camera.position;
    _dir.subVectors(this.target, cam);
    const len = _dir.length();
    _ray.set(cam, _dir.normalize());
    const now = new Set();
    for (const obj of this._blockers()) {
      if (!obj.parent) continue;
      const was = this.hidden.has(obj);
      if (was) obj.visible = true; // medir con el modelo "puesto"
      _box.setFromObject(obj).expandByScalar(0.08);
      const blocks = !_box.containsPoint(this.target) && (_box.containsPoint(cam) || (_ray.intersectBox(_box, _hit) && _hit.distanceTo(cam) < len));
      if (blocks && (was || obj.visible)) {
        obj.visible = false;
        now.add(obj);
      }
    }
    for (const obj of this.hidden) if (!now.has(obj)) obj.visible = true;
    this.hidden = now;
  }

  _restoreAll() {
    for (const obj of this.hidden) obj.visible = true;
    this.hidden.clear();
  }
}
