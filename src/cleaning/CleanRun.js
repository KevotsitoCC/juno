import * as THREE from 'three';
import { osIcon } from '../ui/computer/osIcons.js';
import { SFX } from '../audio/sfx.js';

/**
 * Limpiar sin entrar a la compu (feedback 2026-12-16).
 *
 *  - Cuando hay basura, aparece un botón de ESCOBA a un lado de la pantalla (en la caja, en Reponer y en la calle).
 *  - Al tocarlo, la cámara sale a la vista de arriba (el Plano, sin su barra) y va a la basura más cercana.
 *    Tu gatito brinca desde la caja hasta ahí y barre mientras tú la limpias (arrastrar / tallar, como siempre).
 *  - Al limpiar una, la cámara va a la siguiente y el gatito la sigue. Cuando ya no hay, el gatito regresa
 *    a la caja y tú regresas a donde estabas. "Listo" (arriba a la izquierda) termina antes.
 */
const VIEWS_WITH_BUTTON = new Set(['cashier', 'restock', 'market']);
const STAND = 0.62; // m: el gatito se para detrás de la basura (visto desde la cámara)

export class CleanRun {
  constructor(game, root) {
    this.game = game;
    this.active = false;
    this.returnTo = null;
    this.current = null; // mesh de la basura o charco que se está limpiando

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'hud-broom';
    this.button.hidden = true;
    this.button.title = 'Limpiar la basura';
    this.button.innerHTML = `${osIcon('broom')}<b></b>`;
    this.button.addEventListener('click', () => this.start());
    root.appendChild(this.button);

    const refresh = () => this._refreshButton();
    for (const ev of ['trash:changed', 'view:changed', 'computer:open', 'computer:close', 'tutorial:changed']) game.events.on(ev, refresh);
    game.events.on('trash:changed', () => this.active && this._next());
    game.events.on('view:changed', ({ view }) => {
      if (this.active && view?.id !== 'manage') this._end(false);
    });
  }

  _refreshButton() {
    const g = this.game;
    const n = g.trash.count;
    const show = n > 0 && !this.active && VIEWS_WITH_BUTTON.has(g.views.current?.id) && !g.computer?.isOpen && !g.hud?.tutorial?.active && !g.spillScrub?.active;
    this.button.hidden = !show;
    this.button.querySelector('b').textContent = n;
  }

  /** Si terminó de tallar un charco (o lo dejó), sigue con la siguiente basura. */
  update() {
    if (!this.active || this.game.spillScrub.active || this.game.cameraRig.isMoving) return;
    const all = [...this.game.trash.pieces, ...this.game.trash.spills.map((s) => s.mesh)];
    if (!all.includes(this.current) || !all.length) {
      this.current = null;
      this._next();
    }
  }

  start() {
    const g = this.game;
    if (this.active || !g.trash.count) return;
    SFX.click();
    this.active = true;
    this.returnTo = g.views.current?.id === 'market' ? 'market' : 'cashier';
    document.getElementById('ui-root')?.classList.add('is-cleaning');
    this._refreshButton();
    g.views.switchTo('manage');
    setTimeout(() => this.active && this._next(), 350);
  }

  /** Lleva la cámara y al gatito a la basura más cercana a donde está la cámara. */
  _next() {
    const g = this.game;
    if (g.spillScrub.active) return; // termina de tallar primero (al soltar el trapo se vuelve a llamar)
    const items = [...g.trash.pieces, ...g.trash.spills.map((s) => s.mesh)];
    if (!items.length) {
      if (!this._finishing) this._done();
      return;
    }
    const view = g.views.current;
    if (view?.id !== 'manage') return;
    const o = view.orbit;
    const from = new THREE.Vector3(o.toTx, 0, o.toTz);
    items.sort((a, b) => a.position.distanceToSquared(from) - b.position.distanceToSquared(from));
    const target = items[0];
    if (target === this.current) return;
    this.current = target;
    const spill = g.trash.spills.find((s) => s.mesh === target);
    // La cámara se centra en la basura y se acerca un poco.
    o.toTx = target.position.x;
    o.toTz = target.position.z;
    o.toDist = Math.min(o.toDist, 9);
    // El gatito se para detrás de la basura, del lado contrario a la cámara (así no la tapa).
    const cam = g.cameraRig.camera.position;
    const dir = new THREE.Vector3(target.position.x - cam.x, 0, target.position.z - cam.z).normalize();
    g.prota.goTo(this._standPoint(target.position, dir), target.position);
    if (spill) setTimeout(() => this.active && this.current === target && !g.spillScrub.active && g.spillScrub.start(spill), 700);
  }

  /** Lugar libre para pararse junto a la basura: detrás (visto desde la cámara) o a los lados. */
  _standPoint(at, dir) {
    const { grid } = this.game;
    const nav = this.game.customers?.nav;
    for (const a of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
      const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      const p = at.clone().addScaledVector(d, STAND);
      const { col, row } = grid.worldToCell(p.x, p.z);
      if (!nav || nav.isWalkable(col, row)) return p;
    }
    return at.clone().addScaledVector(dir, STAND);
  }

  _done() {
    this._finishing = true;
    this.game.hud.notices.toast('¡Quedó limpio!');
    SFX.sparkle?.();
    this.game.prota.stopSweep();
    setTimeout(() => this.active && this.finish(), 900);
  }

  /** "Listo": el gatito regresa a la caja y tú a donde estabas. */
  finish() {
    if (!this.active) return;
    const back = this.returnTo;
    this._end(true);
    this.game.views.switchTo(back);
  }

  _end() {
    this.active = false;
    this._finishing = false;
    this.current = null;
    this.game.spillScrub.stop(true);
    this.game.prota.stopSweep();
    // En primera persona la cámara es sus ojos: regresa a la caja de una vez; en la calle se ve llegar brincando.
    this.game.prota.goHome();
    if (this.returnTo !== 'market') this.game.prota.resetHome();
    document.getElementById('ui-root')?.classList.remove('is-cleaning');
    this._refreshButton();
  }
}
