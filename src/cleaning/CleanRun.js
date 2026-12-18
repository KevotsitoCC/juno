import * as THREE from 'three';
import { drawOsIcon } from '../ui/computer/osIcons.js';
import { SFX } from '../audio/sfx.js';

/**
 * Limpiar con el gatito (feedback 2026-12-17, reemplaza al botón de escoba de la Etapa 22.2).
 *
 *  - A la derecha de la compu hay un CARRITO DE LIMPIEZA. Encima flota un globito con cuántas basuras hay.
 *    Clic en el carrito (o en el botón "Limpiar" frente a la compu) = vista de arriba (el Plano, sin su barra).
 *  - Arriba la basura se queda en el piso. Tocas una y el gatito sale RÁPIDO brincando hacia ella.
 *  - Al llegar, la cámara se acerca, el gatito se esconde y juegas: basura = tocar las piezas (TrashPick),
 *    charco = tallar con el trapo (SpillScrub).
 *  - Al terminar, la cámara sube y el gatito regresa a su lugar (detrás del mostrador). Puedes tocar la
 *    siguiente aunque él vaya de regreso. Cuando ya no hay, "¡Quedó limpio!" y regresas a la caja.
 *    "Listo" (arriba a la izquierda) sale antes.
 *  - En el Plano normal (desde la compu) también funciona: tocar una basura manda al gatito.
 */
const STAND = 0.62; // m: el gatito se para junto a la basura, del lado contrario a la cámara
const BUBBLE_Y = 1.42; // m: altura del globito sobre el carrito

export class CleanRun {
  constructor(game, root) {
    this.game = game;
    this.active = false; // entraste desde el carrito (al terminar regresas a la caja)
    this.target = null; // basura o charco al que va / donde está el gatito
    this.busy = false; // el gatito va en camino o estás en el minijuego
    this.root = root;

    // Globito sobre el carrito: escoba + número de basuras (se dibuja en un canvas chiquito).
    this.bubbleCanvas = document.createElement('canvas');
    this.bubbleCanvas.width = 96;
    this.bubbleCanvas.height = 64;
    this.bubbleTex = new THREE.CanvasTexture(this.bubbleCanvas);
    this.bubbleTex.colorSpace = THREE.SRGBColorSpace;
    this.bubbleTex.magFilter = THREE.NearestFilter;
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubbleTex, depthTest: false, transparent: true }));
    this.bubble.scale.set(0.42, 0.28, 1);
    this.bubble.renderOrder = 12;
    this.bubble.visible = false;
    this.bubble.raycast = () => {};
    game.world.add(this.bubble);
    this._t = 0;

    const refresh = () => this._refreshBubble();
    for (const ev of ['trash:changed', 'view:changed', 'computer:open', 'computer:close', 'day:start', 'windows:cleaned']) game.events.on(ev, refresh);
    game.events.on('clean:minigameEnd', () => this._afterMinigame());
    game.events.on('view:changed', ({ view }) => {
      if (view?.id !== 'manage') this._end();
    });
    refresh();
  }

  /** El carrito de limpieza (mueble fijo junto a la compu). */
  get cart() {
    return this.game.furniture.items.get('clean-cart')?.object ?? null;
  }

  get count() {
    return this.game.trash.count;
  }

  _refreshBubble() {
    const n = this.count + (this.game.windows?.dirtyWindows.length ?? 0); // basura + ventanas sucias
    const cart = this.cart;
    this.bubble.visible = !!cart && n > 0 && this.game.views.current?.id === 'cashier' && !this.game.computer?.isOpen;
    if (!this.bubble.visible) return;
    const c = new THREE.Box3().setFromObject(cart).getCenter(new THREE.Vector3());
    this.bubble.position.set(c.x, BUBBLE_Y, c.z);
    const x = this.bubbleCanvas.getContext('2d');
    x.clearRect(0, 0, 96, 64);
    x.fillStyle = '#ffd24a';
    x.strokeStyle = '#1d2b36';
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(4, 4, 88, 44, 12);
    x.fill();
    x.stroke();
    x.beginPath(); // piquito hacia el carrito
    x.moveTo(40, 48); x.lineTo(48, 60); x.lineTo(56, 48);
    x.fill();
    x.stroke();
    x.fillRect(41, 44, 14, 6);
    drawOsIcon(x, 'broom', 10, 10, 2);
    x.fillStyle = '#1d2b36';
    x.font = '900 28px system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(String(n), 66, 27);
    this.bubbleTex.needsUpdate = true;
  }

  /** ¿El puntero está sobre el carrito? (Computer lo usa en la vista de la compu). */
  hitsCart(raycaster) {
    const cart = this.cart;
    return !!cart && raycaster.intersectObject(cart, true).length > 0;
  }

  /** Entra a limpiar desde el carrito: vista de arriba. */
  start() {
    const g = this.game;
    if (this.active) return;
    if (!this.count) {
      // Feedback 2026-12-17: sin basura, el carrito sirve para limpiar las ventanas.
      if (g.windows?.dirtyWindows.length) return SFX.click(), g.windows.start();
      g.hud.notices.toast('Todo está limpio. Cuando caiga basura, ven al carrito.');
      return;
    }
    SFX.click();
    this.active = true;
    document.getElementById('ui-root')?.classList.add('is-cleaning');
    g.views.switchTo('manage');
    setTimeout(() => this.active && g.hud.notices.toast('Toca una basura: tu gatito va a limpiarla.'), 450);
  }

  /** Tocaste una basura (o un charco): el gatito va rápido hacia ella. */
  request(mesh) {
    const g = this.game;
    if (this.busy || g.spillScrub.active || g.trashPick.active || g.views.current?.id !== 'manage') return;
    this.target = mesh;
    this.busy = true;
    SFX.click();
    const cam = g.cameraRig.camera.position;
    const dir = new THREE.Vector3(mesh.position.x - cam.x, 0, mesh.position.z - cam.z).normalize();
    g.prota.goTo(this._standPoint(mesh.position, dir), mesh.position, { fast: true, onArrive: () => this._arrived() });
  }

  /** Llegó: se esconde y empieza el minijuego. */
  _arrived() {
    const g = this.game;
    const mesh = this.target;
    if (g.views.current?.id !== 'manage' || !mesh) return this._release();
    const spill = g.trash.spills.find((s) => s.mesh === mesh);
    const piece = g.trash.pieces.includes(mesh);
    if (!spill && !piece) return this._release(true); // ya no está (la limpió otra cosa)
    g.prota.stopSweep();
    g.prota.hidden = true;
    g.prota.group.visible = false; // ya, para que la cámara no lo cuente como estorbo
    if (spill) g.spillScrub.start(spill);
    else g.trashPick.start(mesh);
  }

  /** Terminó (o dejó) el minijuego: el gatito reaparece y regresa a su lugar. */
  _afterMinigame() {
    if (!this.busy) return;
    this._release(true);
    if (this.active && !this.count) {
      this.game.hud.notices.toast(this.game.windows?.dirtyWindows.length ? '¡Quedó limpio! Las ventanas también están sucias: toca el carrito otra vez.' : '¡Quedó limpio!');
      SFX.sparkle();
      clearTimeout(this._doneTimer);
      this._doneTimer = setTimeout(() => this.active && !this.count && this.finish(), 1400);
    }
  }

  _release(goHome = false) {
    const p = this.game.prota;
    this.busy = false;
    this.target = null;
    p.hidden = false;
    p.stopSweep();
    if (goHome) p.goHome({ fast: true });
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

  /** "Listo": regresas a la caja (el gatito ya está en su lugar: la cámara es sus ojos). */
  finish() {
    if (!this.active) return;
    this._end();
    this.game.views.switchTo('cashier');
  }

  _end() {
    clearTimeout(this._doneTimer);
    const wasActive = this.active;
    this.active = false;
    if (this.busy) {
      this.game.spillScrub.stop(true);
      this.game.trashPick.stop(true);
      this._release();
    }
    if (wasActive || this.game.prota.away) this.game.prota.resetHome();
    document.getElementById('ui-root')?.classList.remove('is-cleaning');
    this._refreshBubble();
  }

  update(dt = 0) {
    if (!this.bubble.visible) return;
    this._t += dt;
    this.bubble.position.y = BUBBLE_Y + Math.abs(Math.sin(this._t * 3)) * 0.06;
  }
}
