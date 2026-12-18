import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { SPILL_KINDS } from './Trash.js';

/**
 * Tallar líquidos con el trapo (Etapa 17: "al darles clic se le haga zoom y el mouse se convierta en un trapo").
 *  1. En Manage, clic en un charco: la cámara baja y se acerca al charco.
 *  2. El cursor es un trapo grande. Con el botón presionado (o el dedo) se talla: el líquido se va borrando
 *     donde pasa el trapo, el trapo se mueve y se mancha del color del líquido.
 *  3. Al quedar casi limpio brilla, suena y la cámara regresa. Esc o "Listo" para salir antes.
 *  Etapa 21.2: la cámara busca un lugar LIBRE para ver el charco (closeUpPose): prueba varias direcciones
 *  alrededor, empezando por la de la vista actual, y descarta las que quedan dentro de un mueble, fuera de la
 *  tienda o con algo tapando la vista. Si no hay ninguna, lo ve desde arriba.
 * Escucha en fase de captura, así que mientras talla no gira la cámara ni mueve muebles.
 */
const CLEAN_AT = 0.06; // con menos de 6 % de líquido cuenta como limpio
export const RAG_SVG = (stain) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path d="M8 18c6-8 18-12 30-9 9 2 16 7 19 15 2 7-1 14 1 21 1 6-4 11-11 11-9 0-15-5-24-3-7 1-13-3-14-10-1-8 3-12 1-19-1-3-3-4-2-6z" fill="#f6c344" stroke="#8a6a12" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M14 24c10-4 22-2 32 4M12 36c10-3 22 0 34 6M18 48c8-2 16 0 22 3" fill="none" stroke="#d9a520" stroke-width="2" stroke-linecap="round"/>
  <path d="M38 40c5-2 11 0 13 4 1 4-3 7-8 7-6 0-9-3-9-6 0-2 2-4 4-5z" fill="${stain}" opacity=".75"/>
</svg>`;

const _ray = new THREE.Raycaster();
/** Posiciones de cámara que se prueban: [distancia horizontal, altura] (de cerca a más desde arriba). */
const CLOSE_UPS = [[0.77, 1.55], [0.6, 1.85], [0.4, 2.1]];
/** Orden de giros a probar alrededor del charco (en octavos de vuelta), empezando de frente. */
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4];
const MARGIN = 0.25; // la cámara no se pega a las paredes
const _seg = new THREE.Ray();
const _hitP = new THREE.Vector3();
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
    this.game.cleanRun.request(spill.mesh); // feedback 2026-12-17: primero va el gatito; al llegar empieza a tallar
  }

  _onMove(e) {
    if (!this.active) {
      if (this.game.views.current?.id === 'manage' && !this.game.buildMode?.active && this._spillAt(e)) this.canvas.style.cursor = 'pointer';
      return;
    }
    e.stopImmediatePropagation();
    this.rag.style.transform = `translate(${e.clientX}px, ${e.clientY}px) rotate(${this._wobble}deg)`;
    this._scrubAt(e); // feedback 2026-12-18: basta con pasar el trapo (el mouse) encima, sin dar clic
  }

  /** Zoom al charco y cambia el cursor por el trapo. */
  start(spill) {
    this.active = spill;
    this.game.cameraRig.setLookOffset(0, 0);
    this.game.cameraRig.goTo(this.closeUpPose(spill.mesh.position), { duration: 0.55 });
    this.game.clearView?.watch(spill.mesh.position); // y si alguien camina enfrente, se esconde
    this.game.trash.showMarkers(false); // las flechitas flotan justo entre la cámara y el charco
    document.getElementById('ui-root')?.classList.add('is-scrub'); // la barra del Plano no estorba al trapo
    this._wobble = 0;
    this.rag.innerHTML = RAG_SVG(SPILL_KINDS[spill.kind].edge);
    this.rag.hidden = false;
    this.canvas.classList.add('is-scrubbing');
    this.hud.hidden = false;
    this._progress();
    SFX.whoosh();
  }

  /**
   * Dónde poner la cámara para ver el charco sin que nada lo tape.
   * @param {THREE.Vector3} at  centro del charco
   */
  closeUpPose(at) {
    const { furniture, grid, cameraRig } = this.game;
    const target = new THREE.Vector3(at.x, at.y + 0.02, at.z);
    // Cajas de los muebles de adentro (un poquito más grandes, para no rozarlos).
    const boxes = [];
    for (const it of furniture.items.values()) {
      if (it.exterior || !it.object.visible) continue;
      boxes.push(new THREE.Box3().setFromObject(it.object).expandByScalar(0.06));
    }
    const prota = this.game.prota?.group;
    if (prota?.visible) boxes.push(new THREE.Box3().setFromObject(prota).expandByScalar(0.06)); // el gatito tampoco tapa
    const x0 = grid.origin.x + MARGIN;
    const x1 = grid.origin.x + grid.cols * grid.cellSize - MARGIN;
    const z0 = grid.origin.z + MARGIN;
    const z1 = grid.origin.z + grid.rows * grid.cellSize - MARGIN;
    const cam = cameraRig.camera.position;
    const yaw0 = Math.atan2(cam.x - target.x, cam.z - target.z); // de donde ya estás viendo
    const free = (pos) => {
      if (pos.x < x0 || pos.x > x1 || pos.z < z0 || pos.z > z1) return false;
      const dir = pos.clone().sub(target);
      const len = dir.length();
      _seg.set(target, dir.normalize());
      for (const b of boxes) {
        if (b.containsPoint(pos)) return false;
        if (b.containsPoint(target)) continue; // el charco quedó debajo de algo bajito: no cuenta
        if (_seg.intersectBox(b, _hitP) && _hitP.distanceTo(target) < len) return false;
      }
      return true;
    };
    for (const [dist, h] of CLOSE_UPS) {
      for (const t of TURNS) {
        const a = yaw0 + (t * Math.PI) / 4;
        const pos = new THREE.Vector3(target.x + Math.sin(a) * dist, target.y + h, target.z + Math.cos(a) * dist);
        if (free(pos)) return { position: pos.toArray(), target: target.toArray(), fov: 42 };
      }
    }
    // Todo tapado: desde arriba, casi vertical.
    return { position: [target.x + 0.02, target.y + 2.4, target.z + 0.06], target: target.toArray(), fov: 46 };
  }

  /** Sale del modo trapo (instant: al cambiar de vista, sin mover la cámara). */
  stop(instant = false) {
    const spill = this.active;
    if (!spill) return;
    this.active = null;
    queueMicrotask(() => this.game.events.emit('clean:minigameEnd', { cleaned: !this.game.trash.spills.includes(spill) }));
    this.game.clearView?.watch(null);
    this._down = false;
    this.rag.hidden = true;
    this.hud.hidden = true;
    this.canvas.classList.remove('is-scrubbing');
    document.getElementById('ui-root')?.classList.remove('is-scrub');
    const view = this.game.views.current;
    this.game.trash.showMarkers(view?.id === 'manage');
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
