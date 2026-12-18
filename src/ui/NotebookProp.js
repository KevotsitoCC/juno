import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { CURSORS } from './cursors.js';
import { SFX } from '../audio/sfx.js';

/**
 * Libreta 3D (Etapa 17: "la libreta debería ser una libreta real y estar fuera de la PC").
 *  - Pieza 'notebook_prop' del kit de Blender. Feedback 2026-12-17: ya no va en el mostrador (estorbaba al cobrar):
 *    está en la repisa izquierda bajo la cubierta del escritorio de la compu, como guardada.
 *  - Clic en ella (vista Cajero) = se abre la libreta de papel. El botón "Libreta" y la tecla L siguen funcionando.
 *    Va antes que el escritorio: tocarla no prende la compu (Computer._click pregunta hits()).
 *  - Al pasar el mouse se levanta un poquito para que se note que se puede tocar.
 */
const SPOT = { x: -0.22, y: 0.48, z: 0.08, ry: -0.18 }; // en el cuerpo del escritorio: repisa izquierda (y = 0.48), al frente

export class NotebookProp {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.group = new THREE.Group();
    const piece = Assets.kitPiece('notebook_prop');
    if (piece) this.group.add(piece);
    else {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.026, 0.28), new THREE.MeshStandardMaterial({ color: 0xc8432f, roughness: 0.8 }));
      m.position.y = 0.013;
      this.group.add(m);
    }
    this.group.position.set(SPOT.x, SPOT.y, SPOT.z);
    this.group.rotation.y = SPOT.ry;
    this.group.traverse((o) => o.isMesh && (o.castShadow = true));
    const desk = this.game.furniture.items.get('desk')?.object;
    (desk?.userData.body ?? desk ?? this.game.furniture.items.get('counter')?.object)?.add(this.group);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.lift = 0;
    this.hover = false;
    canvas.addEventListener('pointermove', (e) => (this.hover = this._hit(e)) && (canvas.style.cursor = CURSORS.point));
    canvas.addEventListener('click', (e) => {
      if (!this._hit(e)) return;
      SFX.click();
      game.hud.notebook.open();
    });
  }

  /** ¿El puntero está sobre la libreta? (la compu lo pregunta antes de prenderse) */
  hits(e) {
    return this._hit(e);
  }

  _hit(e) {
    const g = this.game;
    if (g.views.current?.id !== 'cashier' || g.computer?.isOpen || g.cameraRig.isMoving || g.checkout?.dragging) return false;
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, g.cameraRig.camera);
    return this.raycaster.intersectObject(this.group, true).length > 0;
  }

  update(dt) {
    this.lift += ((this.hover ? 1 : 0) - this.lift) * Math.min(1, dt * 12);
    this.group.position.y = SPOT.y + this.lift * 0.02;
    this.group.rotation.z = this.lift * 0.05;
  }
}
