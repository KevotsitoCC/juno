import * as THREE from 'three';

const HEAD_HEIGHT = 1.85; // m sobre los pies del cliente

/**
 * Globito "…" sobre la cabeza del cliente que está hablando (Etapa 14).
 * El texto ya no va aquí: sale abajo en la caja de diálogo retro (DialogBox).
 * Este marcador solo dice QUIÉN habla. Rebota un poquito mientras el texto se escribe.
 */
export class SpeechBubbles {
  constructor(mount, game, dialog) {
    this.mount = mount;
    this.game = game;
    this.dialog = dialog;
    this._v = new THREE.Vector3();
    this.el = document.createElement('div');
    this.el.className = 'hud-bubble is-marker';
    this.el.innerHTML = '<i></i><i></i><i></i>';
    this.el.style.display = 'none';
    mount.appendChild(this.el);
  }

  update() {
    const c = this.dialog.speaker;
    if (!c || c.state === 'gone') {
      this.el.style.display = 'none';
      return;
    }
    const camera = this.game.cameraRig.camera;
    this._v.copy(c.position);
    this._v.y += HEAD_HEIGHT;
    this._v.project(camera);
    const visible = this._v.z < 1 && Math.abs(this._v.x) < 1.1 && Math.abs(this._v.y) < 1.1;
    this.el.style.display = visible ? '' : 'none';
    if (!visible) return;
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    this.el.className = `hud-bubble is-marker is-${this.dialog.current.mood}`;
    this.el.style.transform = `translate(${((this._v.x + 1) / 2) * w}px, ${((1 - this._v.y) / 2) * h}px) translate(-50%, -100%)`;
  }
}
