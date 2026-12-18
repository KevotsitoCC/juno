import * as THREE from 'three';
import { DeskDrawers } from './DeskDrawers.js';
import { JunoOS } from '../ui/computer/JunoOS.js';
import { drawOsIcon } from '../ui/computer/osIcons.js';
import { formatMoney } from '../data/money.js';
import { CURSORS } from '../ui/cursors.js';
import { crisp } from '../core/crisp.js';

const ZOOM_TIME = 0.55; // s: la cámara se acerca a la pantalla antes de prenderla
const SCREEN_W = 0.33;
const SCREEN_H = 0.245;

/**
 * La computadora de la tienda (Etapa 16), en el escritorio a la derecha del cajero.
 *  - En la vista Cajero se voltea hacia ella (un giro más); clic en el monitor o en "Usar computadora".
 *  - La cámara se acerca a la pantalla y se prende "JUNO OS" (ui/computer/JunoOS.js).
 *  - Desde ahí se abren Reponer y Manage; al regresar ("Volver a la compu") se vuelve a la pantalla.
 *  - La pantalla 3D muestra un mini escritorio con el dinero (canvas chico, se redibuja poco).
 * Eventos: 'computer:open' · 'computer:close'
 */
export class Computer {
  constructor({ game, canvas, root }) {
    this.game = game;
    this.canvas = canvas;
    this.root = root;
    this.os = new JunoOS(root, game, this);
    this._resume = false; // volver a abrir la pantalla al llegar a la compu
    this._opening = 0;
    this._time = 0;
    this._clockTimer = 0;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // Mini escritorio en la pantalla del monitor
    this.texCanvas = document.createElement('canvas');
    this.texCanvas.width = 264;
    this.texCanvas.height = 196;
    this.texture = new THREE.CanvasTexture(this.texCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    this._bindDesk();

    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('click', (e) => this._click(e));
    for (const ev of ['wallet:changed', 'reputation:changed', 'customers:waiting', 'day:start', 'market:status', 'power:changed', 'sign:changed']) game.events.on(ev, () => this._drawScreen());
    game.events.on('view:changed', ({ view }) => {
      if (view.id !== 'cashier') this.os.hide({ instant: true });
    });
  }

  get desk() {
    return this.game.furniture.items.get('desk')?.object ?? null;
  }

  get isOpen() {
    return this.os.isOpen || this._opening > 0;
  }

  _bindDesk() {
    const desk = this.desk;
    if (!desk) return;
    this.screen = desk.userData.screen;
    this.led = desk.userData.led;
    this.drawers = new DeskDrawers(this.game, desk, this.root); // Etapa 17: cajones con secretos
    this.screen.material = crisp(new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }));
    this._drawScreen();
  }

  /** Pose de cámara frente a la pantalla (llena casi toda la vista). */
  screenPose() {
    const s = this.screen;
    s.updateWorldMatrix(true, false);
    const center = s.getWorldPosition(new THREE.Vector3());
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(s.getWorldQuaternion(new THREE.Quaternion()));
    const dist = 0.36;
    const eye = center.clone().addScaledVector(normal, dist);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan((SCREEN_H * 0.62) / dist));
    return { position: eye.toArray(), target: center.toArray(), fov };
  }

  /** ¿El cajero está mirando la compu (sin moverse)? */
  get _atDesk() {
    const v = this.game.views.current;
    return v?.id === 'cashier' && v.activeLook?.id === 'computer' && !this.game.cameraRig.isMoving && !this.game.screenTransition.active;
  }

  open() {
    if (this.isOpen || !this.screen) return;
    if (this.game.weather && !this.game.weather.requirePower('La compu')) return; // Etapa 25: apagón
    const view = this.game.views.current;
    if (view?.id !== 'cashier') return;
    if (view.activeLook?.id !== 'computer') view.lookAt?.('computer');
    this.drawers?.closeAll();
    this.game.cameraRig.setLookOffset(0, 0);
    this.game.cameraRig.goTo(this.screenPose(), { duration: ZOOM_TIME });
    this._opening = ZOOM_TIME * 0.85;
    this.game.events.emit('computer:open', {});
  }

  /** Apaga la pantalla y la cámara regresa (toCounter: voltea al mostrador para atender). */
  close({ toCounter = false } = {}) {
    if (!this.isOpen) return;
    this._opening = 0;
    this.os.hide();
    const view = this.game.views.current;
    if (view?.id === 'cashier') {
      if (toCounter) view.lookAt('counter');
      else this.game.cameraRig.goTo(view.activeLook, { duration: 0.45 });
    }
    this.game.events.emit('computer:close', {});
  }

  /** Abre otra vista desde la compu (Reponer o Manage). Al volver se regresa a la pantalla. */
  launch(viewId, { furnitureId = null } = {}) {
    this.os.hide({ instant: true });
    this._opening = 0;
    this.game.events.emit('computer:close', {});
    const views = this.game.views;
    if (viewId === 'restock' && furnitureId) views.views.get('restock').startAt = furnitureId;
    views.switchTo(viewId);
  }

  /** "Volver a la compu" desde Reponer o Manage. */
  resume() {
    const views = this.game.views;
    views.views.get('cashier').nextLook = 'computer';
    this._resume = true;
    views.switchTo('cashier');
  }

  update(dt) {
    this._time += dt;
    this.drawers?.update(dt);
    if (this.led) this.led.visible = this.os.isOpen || Math.sin(this._time * 3) > -0.6;
    if (this._opening > 0) {
      this._opening -= dt;
      if (this._opening <= 0) this.os.show();
    }
    if (this._resume && this._atDesk) {
      this._resume = false;
      this.open();
    }
    if (this.os.isOpen) {
      this._clockTimer -= dt;
      if (this._clockTimer <= 0) {
        this._clockTimer = 0.5;
        this.os.renderClock();
      }
    }
  }

  // ------------------------------------------------------------ Monitor 3D

  _setPointer(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
  }

  _overDesk(e) {
    if (!this._atDesk || this.isOpen || !this.desk) return false;
    this._setPointer(e);
    return this.raycaster.intersectObject(this.desk, true).length > 0;
  }

  /** Cajón u objeto de un cajón bajo el puntero (tienen prioridad sobre prender la compu). */
  _drawerAt(e) {
    if (!this._atDesk || this.isOpen || !this.drawers) return null;
    this._setPointer(e);
    return this.drawers.pick(this.raycaster);
  }

  /** Feedback 2026-12-17: el carrito de limpieza, a la derecha de la compu. */
  _overCart(e) {
    if (!this._atDesk || this.isOpen) return false;
    this._setPointer(e);
    return !!this.game.cleanRun?.hitsCart(this.raycaster);
  }

  /** La radio (va sobre el escritorio: se revisa antes que el escritorio, que prende la compu). */
  _overRadio(e) {
    if (!this._atDesk || this.isOpen) return false;
    this._setPointer(e);
    return !!this.game.radio?.hits(this.raycaster);
  }

  _move(e) {
    if (!this._atDesk || this.isOpen) return;
    if (this._drawerAt(e) || this._overRadio(e) || this._overDesk(e) || this._overCart(e)) this.canvas.style.cursor = CURSORS.point;
  }

  _click(e) {
    if (this.game.deliveryPhone?.hits(e)) return; // el teléfono del domicilio también está en el escritorio
    if (this.game.notebookProp?.hits(e)) return; // la libreta está en la repisa del escritorio: abre la libreta, no la compu
    const d = this._drawerAt(e);
    if (d?.egg) return this.drawers.reveal(d.egg);
    if (d) return this.drawers.toggle(d.drawer);
    if (this._overRadio(e)) return this.game.radio.panel.open();
    if (this._overDesk(e)) return this.open();
    if (this._overCart(e)) this.game.cleanRun.start();
  }

  /** Mini escritorio: fondo, iconos, aviso de cliente y dinero en la barra. */
  _drawScreen() {
    if (!this.screen) return;
    const ctx = this.texCanvas.getContext('2d');
    const W = this.texCanvas.width;
    const H = this.texCanvas.height;
    if (this.game.weather && !this.game.weather.power) {
      // Etapa 25: apagón → pantalla negra.
      ctx.fillStyle = '#0b0d10';
      ctx.fillRect(0, 0, W, H);
      if (this.texture) this.texture.needsUpdate = true;
      return;
    }
    ctx.fillStyle = '#1f7f86';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 0; y < H; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < W; x += 8) ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const title = this.game.store?.sign?.options?.title || 'Mi tienda'; // el nombre del letrero (feedback 2026-12-18)
    ctx.font = `900 ${title.length > 8 ? Math.max(18, Math.floor(320 / title.length)) : 40}px system-ui, sans-serif`;
    ctx.fillText(title, W / 2 + 34, H / 2 + 6);
    ['order', 'bank', 'shelves', 'plan'].forEach((icon, i) => drawOsIcon(ctx, icon, 10, 8 + i * 40, 2));
    // Barra de tareas
    ctx.fillStyle = '#c9ccd3';
    ctx.fillRect(0, H - 24, W, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, H - 24, W, 2);
    ctx.fillStyle = '#1d2b36';
    ctx.font = '700 15px Consolas, monospace';
    ctx.textAlign = 'left';
    // Reputación (estrella) a la izquierda y dinero con su $ a la derecha: se leen de lejos sin abrir la compu.
    ctx.fillStyle = '#a86b00';
    ctx.fillText(`★ ${Math.round(this.game.reputation.value)}`, 8, H - 7);
    ctx.textAlign = 'right';
    ctx.fillStyle = this.game.wallet.money < 0 ? '#b2281b' : '#1f6b3a';
    ctx.fillText(`$${formatMoney(this.game.wallet.money)}`, W - 8, H - 7);
    if (this.game.customers?.waitingCustomer) {
      ctx.fillStyle = '#f6c344';
      ctx.fillRect(W - 128, H - 64, 120, 32);
      ctx.fillStyle = '#1d2b36';
      ctx.textAlign = 'center';
      ctx.fillText('¡Cliente!', W - 68, H - 43);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1); // líneas de tubo
    this.texture.needsUpdate = true;
  }
}
