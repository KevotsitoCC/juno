import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { SPILL_KINDS } from './Trash.js';

/**
 * Tallar líquidos con el trapo (Etapa 17: "al darles clic se le haga zoom y el mouse se convierta en un trapo").
 *  1. En Manage, clic en un charco: la cámara baja y se acerca al charco.
 *  2. El cursor es un trapo grande. Con el botón presionado (o el dedo) se talla: el líquido se va borrando
 *     donde pasa el trapo, el trapo se mueve y se mancha del color del líquido.
 *  3. Al quedar casi limpio brilla, suena y la cámara regresa. Esc o "Listo" para salir antes.
 * Escucha en fase de captura, así que mientras talla no gira la cámara ni mueve muebles.
 */
const CLEAN_AT = 0.06; // con menos de 6 % de líquido cuenta como limpio
const RAG_SVG = (stain) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path d="M8 18c6-8 18-12 30-9 9 2 16 7 19 15 2 7-1 14 1 21 1 6-4 11-11 11-9 0-15-5-24-3-7 1-13-3-14-10-1-8 3-12 1-19-1-3-3-4-2-6z" fill="#f6c344" stroke="#8a6a12" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M14 24c10-4 22-2 32 4M12 36c10-3 22 0 34 6M18 48c8-2 16 0 22 3" fill="none" stroke="#d9a520" stroke-width="2" stroke-linecap="round"/>
  <path d="M38 40c5-2 11 0 13 4 1 4-3 7-8 7-6 0-9-3-9-6 0-2 2-4 4-5z" fill="${stain}" opacity=".75"/>
</svg>`;

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class SpillScrub {
  constructor(game, canvas, root) {
    this.game = game;
    this.canvas = canvas;
    this.active = null; // charco que se está tallando
    this._down = false;
    this._sound = 0;

    this.rag = document.createElement('div');
    this.rag.className = 'rag-cursor';
    this.rag.hidden = true;
    root.appendChild(this.rag);
    this.hud = document.createElement('div');
    this.hud.className = 'scrub-hud';
    this.hud.hidden = true;
    this.hud.innerHTML = `<b>¡Talla!</b><i><s></s></i><button type="button" class="hud-action is-soft">Listo</button>`;
    root.appendChild(this.hud);
    this.bar = this.hud.querySelector('s');
    this.hud.querySelector('button').addEventListener('click', () => this.stop());

    const opts = { capture: true };
    canvas.addEventListener('pointerdown', (e) => this._onDown(e), opts);
    canvas.addEventListener('pointermove', (e) => this._onMove(e), opts);
    window.addEventListener('pointerup', () => (this._down = false));
    canvas.addEventListener('click', (e) => (this.active || this._spillAt(e)) && e.stopImmediatePropagation(), opts);
    canvas.addEventListener('wheel', (e) => this.active && (e.preventDefault(), e.stopImmediatePropagation()), { capture: true, passive: false });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.active && this.stop());
    game.events.on('view:changed', () => this.stop(true));
  }

  get busy() {
    return !!this.active;
  }

  _setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
  }

  _spillAt(e) {
    const g = this.game;
    if (g.views.current?.id !== 'manage' || g.buildMode?.active || g.cameraRig.isMoving) return null;
    this._setRay(e);
    const meshes = g.trash.spills.map((s) => s.mesh);
    return _ray.intersectObjects(meshes, false)[0]?.object.userData.spill ?? null;
  }

  _onDown(e) {
    if (this.active) {
      e.stopImmediatePropagation();
      this._down = true;
      this._scrubAt(e);
      return;
    }
    const spill = this._spillAt(e);
    if (!spill) return;
    e.stopImmediatePropagation();
    this.start(spill);
  }

  _onMove(e) {
    if (!this.active) {
      if (this.game.views.current?.id === 'manage' && !this.game.buildMode?.active && this._spillAt(e)) this.canvas.style.cursor = 'pointer';
      return;
    }
    e.stopImmediatePropagation();
    this.rag.style.transform = `translate(${e.clientX}px, ${e.clientY}px) rotate(${this._wobble}deg)`;
    if (this._down || e.buttons & 1) this._scrubAt(e);
  }

  /** Zoom al charco y cambia el cursor por el trapo. */
  start(spill) {
    this.active = spill;
    const { x, y, z } = spill.mesh.position;
    this.game.cameraRig.setLookOffset(0, 0);
    this.game.cameraRig.goTo({ position: [x + 0.15, y + 1.55, z + 0.75], target: [x, y, z], fov: 42 }, { duration: 0.55 });
    this._wobble = 0;
    this.rag.innerHTML = RAG_SVG(SPILL_KINDS[spill.kind].edge);
    this.rag.hidden = false;
    this.canvas.classList.add('is-scrubbing');
    this.hud.hidden = false;
    this._progress();
    SFX.whoosh();
  }

  /** Sale del modo trapo (instant: al cambiar de vista, sin mover la cámara). */
  stop(instant = false) {
    if (!this.active) return;
    this.active = null;
    this._down = false;
    this.rag.hidden = true;
    this.hud.hidden = true;
    this.canvas.classList.remove('is-scrubbing');
    const view = this.game.views.current;
    if (!instant && view?.id === 'manage') this.game.cameraRig.goTo(view.getCameraPreset(), { duration: 0.6 });
  }

  _scrubAt(e) {
    const spill = this.active;
    this._setRay(e);
    const hit = _ray.intersectObject(spill.mesh, false)[0];
    this._wobble = Math.sin(performance.now() / 45) * 14; // el trapo se mueve de un lado a otro
    if (!hit?.uv) return;
    this.game.trash.scrub(spill, hit.uv.x, hit.uv.y);
    this._sound -= 1;
    if (this._sound <= 0) {
      this._sound = 5;
      SFX.scrub();
    }
    this._progress();
    if (this.game.trash.spillLeft(spill) <= CLEAN_AT) this._finish();
  }

  _progress() {
    const left = this.game.trash.spillLeft(this.active);
    this.bar.style.width = `${Math.round((1 - left) * 100)}%`;
  }

  _finish() {
    const spill = this.active;
    this.bar.style.width = '100%';
    this.game.trash.cleanSpill(spill);
    SFX.sparkle();
    this.hud.classList.add('is-done');
    setTimeout(() => this.hud.classList.remove('is-done'), 600);
    setTimeout(() => this.stop(), 350);
  }
}
