import * as THREE from 'three';

const LIFETIME = 3.2; // segundos en pantalla
const HEAD_HEIGHT = 1.75; // m sobre los pies del cliente

/**
 * Globos de diálogo sobre la cabeza de los clientes ('customer:say').
 * Son elementos HTML que siguen al cliente proyectando su posición a la pantalla.
 */
export class SpeechBubbles {
  constructor(mount, game) {
    this.mount = mount;
    this.game = game;
    this.bubbles = [];
    this._v = new THREE.Vector3();
    game.events.on('customer:say', ({ customer, text, mood }) => this.show(customer, text, mood));
    game.events.on('day:start', () => this.clear());
  }

  show(customer, text, mood = 'neutral') {
    // Un globo por cliente: el nuevo reemplaza al anterior.
    this.bubbles.filter((b) => b.customer === customer).forEach((b) => (b.age = LIFETIME));
    const el = document.createElement('div');
    el.className = `hud-bubble is-${mood}`;
    el.textContent = text;
    this.mount.appendChild(el);
    this.bubbles.push({ customer, el, age: 0 });
  }

  clear() {
    this.bubbles.forEach((b) => b.el.remove());
    this.bubbles = [];
  }

  update(dt) {
    const camera = this.game.cameraRig.camera;
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    for (const b of this.bubbles) {
      b.age += dt;
      const gone = b.customer.state === 'gone';
      this._v.copy(b.customer.position);
      this._v.y += HEAD_HEIGHT;
      this._v.project(camera);
      const visible = !gone && this._v.z < 1 && Math.abs(this._v.x) < 1.1 && Math.abs(this._v.y) < 1.1;
      b.el.style.display = visible ? '' : 'none';
      if (visible) {
        b.el.style.transform = `translate(${((this._v.x + 1) / 2) * w}px, ${((1 - this._v.y) / 2) * h}px) translate(-50%, -100%)`;
      }
      b.el.style.opacity = String(Math.min(1, (LIFETIME - b.age) * 3));
      if (b.age >= LIFETIME || gone) b.el.remove();
    }
    this.bubbles = this.bubbles.filter((b) => b.age < LIFETIME && b.customer.state !== 'gone');
  }
}
