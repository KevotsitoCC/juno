import * as THREE from 'three';

const HEAD_HEIGHT = 1.85; // m sobre los pies del cliente
const MAX_TEXT = 4; // globitos de texto a la vez (los más viejos se van)

/**
 * Globos sobre la cabeza de los clientes.
 *
 * - Etapa 14: un globito "…" marca QUIÉN habla en la caja de diálogo de abajo (DialogBox).
 * - Etapa 18 (pedido del equipo): solo el cliente que está EN LA CAJA usa la caja de abajo.
 *   Los demás (los que llegan, compran o se van) hablan en un globo de texto sobre su cabeza,
 *   para no confundir quién dijo qué. Ver DialogBox.say → this.say.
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
    /** @type {Map<object, {el: HTMLElement, life: number}>} */
    this.texts = new Map();
    game.events.on('day:start', () => this.texts.forEach((_, c) => this._drop(c)));
  }

  /** Globo de texto sobre un cliente que no está en la caja. */
  say(customer, text, mood = 'neutral') {
    let b = this.texts.get(customer);
    if (!b) {
      if (this.texts.size >= MAX_TEXT) this._drop(this.texts.keys().next().value);
      const el = document.createElement('div');
      this.mount.appendChild(el);
      b = { el, life: 0 };
      this.texts.set(customer, b);
    }
    b.el.className = `hud-bubble is-text is-${mood}`;
    b.el.textContent = text;
    b.el.style.animation = 'none';
    void b.el.offsetWidth; // reinicia el "pop"
    b.el.style.animation = '';
    b.life = 2.4 + text.length * 0.05;
  }

  _drop(customer) {
    this.texts.get(customer)?.el.remove();
    this.texts.delete(customer);
  }

  /** Posición en pantalla de la cabeza del cliente, o null si no se ve. */
  _screen(c) {
    this._v.copy(c.position);
    this._v.y += HEAD_HEIGHT;
    this._v.project(this.game.cameraRig.camera);
    if (!(this._v.z < 1 && Math.abs(this._v.x) < 1.1 && Math.abs(this._v.y) < 1.1)) return null;
    return [((this._v.x + 1) / 2) * this.mount.clientWidth, ((1 - this._v.y) / 2) * this.mount.clientHeight];
  }

  update(dt) {
    for (const [c, b] of this.texts) {
      b.life -= dt;
      if (b.life <= 0 || c.state === 'gone') {
        this._drop(c);
        continue;
      }
      const p = this._screen(c);
      b.el.style.display = p ? '' : 'none';
      if (p) b.el.style.transform = `translate(${p[0]}px, ${p[1]}px) translate(-50%, -100%)`;
      b.el.classList.toggle('is-fading', b.life < 0.35);
    }
    const c = this.dialog.speaker;
    const p = c && c.state !== 'gone' ? this._screen(c) : null;
    this.el.style.display = p ? '' : 'none';
    if (!p) return;
    this.el.className = `hud-bubble is-marker is-${this.dialog.current.mood}`;
    this.el.style.transform = `translate(${p[0]}px, ${p[1]}px) translate(-50%, -100%)`;
  }
}
