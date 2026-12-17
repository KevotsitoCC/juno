import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { makeTrashPiece } from './Trash.js';

/**
 * Minijuego de recoger basura (feedback 2026-12-17: "tocar las piezas").
 *  1. El gatito llega a la basura (CleanRun), la cámara se acerca y él se esconde.
 *  2. La basura se ve regada: 3 a 5 piezas alrededor. Tocas cada una y salta a la bolsa (sube y se encoge).
 *  3. Al recoger todas, la basura se limpia de verdad (Trash.clean), suena y la cámara regresa arriba.
 *  "Listo" o Esc lo dejan para después (la basura se queda).
 * Escucha en fase de captura, como el trapo (SpillScrub): mientras juegas no gira la cámara ni mueve muebles.
 * Las piezas comparten geometría y material con la basura; al terminar solo se quitan de la escena.
 */
const SCATTER = 0.6; // m alrededor de la basura
const HIT_R = 0.2; // radio del área de toque de cada pieza (invisible)
const HIT_GEO = new THREE.SphereGeometry(HIT_R, 8, 6);
const HIT_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class TrashPick {
  constructor(game, canvas, root) {
    this.game = game;
    this.canvas = canvas;
    this.active = null; // basura (mesh) que se está recogiendo
    this.group = new THREE.Group();
    this.group.name = 'TrashPick';
    game.world.add(this.group);
    this.pieces = []; // { mesh, hit, t (animación de salida) }

    this.hud = document.createElement('div');
    this.hud.className = 'scrub-hud';
    this.hud.hidden = true;
    this.hud.innerHTML = `<b>¡Recoge!</b><i><s></s></i><button type="button" class="hud-action is-soft">Listo</button>`;
    root.appendChild(this.hud);
    this.bar = this.hud.querySelector('s');
    this.hud.querySelector('button').addEventListener('click', () => this.stop());

    const opts = { capture: true };
    canvas.addEventListener('pointerdown', (e) => this._onDown(e), opts);
    canvas.addEventListener('pointermove', (e) => this.active && (e.stopImmediatePropagation(), (this.canvas.style.cursor = this._pieceAt(e) ? 'pointer' : '')), opts);
    canvas.addEventListener('click', (e) => this.active && e.stopImmediatePropagation(), opts);
    canvas.addEventListener('wheel', (e) => this.active && (e.preventDefault(), e.stopImmediatePropagation()), { capture: true, passive: false });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.active && this.stop());
    game.events.on('view:changed', () => this.stop(true));
  }

  /** Riega la basura en piezas y acerca la cámara. */
  start(trashMesh) {
    const g = this.game;
    this.active = trashMesh;
    const at = trashMesh.position;
    trashMesh.visible = false;
    if (trashMesh.userData.smudge) trashMesh.userData.smudge.visible = false;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.8;
      const r = i === 0 ? 0 : SCATTER * (0.55 + Math.random() * 0.45);
      const mesh = makeTrashPiece();
      mesh.position.set(at.x + Math.cos(a) * r, g.trash.floorY + mesh.userData.restY, at.z + Math.sin(a) * r);
      const hit = new THREE.Mesh(HIT_GEO, HIT_MAT);
      hit.position.copy(mesh.position);
      hit.userData.piece = mesh;
      this.group.add(mesh, hit);
      this.pieces.push({ mesh, hit, t: -1 });
    }
    this.total = n;
    g.cameraRig.setLookOffset(0, 0);
    g.cameraRig.goTo(g.spillScrub.closeUpPose(at), { duration: 0.55 });
    g.clearView?.watch(at);
    g.trash.showMarkers(false);
    document.getElementById('ui-root')?.classList.add('is-scrub');
    this.hud.hidden = false;
    this._progress();
    SFX.whoosh();
  }

  _setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
  }

  _pieceAt(e) {
    this._setRay(e);
    const hits = this.pieces.filter((p) => p.t < 0).map((p) => p.hit);
    return _ray.intersectObjects(hits, false)[0]?.object.userData.piece ?? null;
  }

  _onDown(e) {
    if (!this.active) return;
    e.stopImmediatePropagation();
    if (this.game.cameraRig.isMoving) return;
    const mesh = this._pieceAt(e);
    const p = mesh && this.pieces.find((q) => q.mesh === mesh);
    if (!p) return;
    p.t = 0; // sale volando hacia la bolsa
    p.hit.removeFromParent();
    SFX.softPop();
    this._progress();
    if (this.pieces.every((q) => q.t >= 0)) this._finish();
  }

  _progress() {
    const done = this.pieces.filter((p) => p.t >= 0).length;
    this.bar.style.width = `${Math.round((done / Math.max(1, this.total)) * 100)}%`;
  }

  _finish() {
    const mesh = this.active;
    this.game.trash.clean(mesh);
    SFX.sparkle();
    this.hud.classList.add('is-done');
    setTimeout(() => this.hud.classList.remove('is-done'), 600);
    setTimeout(() => this.stop(), 450);
  }

  /** Sale del minijuego (instant: al cambiar de vista, sin mover la cámara). */
  stop(instant = false) {
    const mesh = this.active;
    if (!mesh) return;
    this.active = null;
    const cleaned = !this.game.trash.pieces.includes(mesh);
    if (!cleaned) {
      mesh.visible = true; // se dejó para después: la basura vuelve a verse igual
      if (mesh.userData.smudge) mesh.userData.smudge.visible = true;
    }
    for (const p of this.pieces) {
      p.mesh.removeFromParent();
      p.hit.removeFromParent();
    }
    this.pieces = [];
    this.game.clearView?.watch(null);
    this.hud.hidden = true;
    this.canvas.style.cursor = '';
    document.getElementById('ui-root')?.classList.remove('is-scrub');
    const view = this.game.views.current;
    this.game.trash.showMarkers(view?.id === 'manage');
    if (!instant && view?.id === 'manage') this.game.cameraRig.goTo(view.getCameraPreset(), { duration: 0.6 });
    this.game.events.emit('clean:minigameEnd', { cleaned });
  }

  /** Piezas recogidas: saltan hacia arriba girando y se encogen. */
  update(dt) {
    for (const p of this.pieces) {
      if (p.t < 0 || p.t >= 1) continue;
      p.t = Math.min(1, p.t + dt / 0.35);
      p.mesh.position.y += dt * 2.4;
      p.mesh.rotation.y += dt * 12;
      p.mesh.scale.setScalar(Math.max(0.001, 1 - p.t));
    }
  }
}
