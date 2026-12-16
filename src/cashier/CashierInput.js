import * as THREE from 'three';
import { CURSORS } from '../ui/cursors.js';

/**
 * Interacción con el mouse/tacto en la vista de cajero:
 *  - Mostrador: arrastrar productos a la bolsa · clic en la charola para entregar el cambio.
 *  - Cajón (mirar abajo): clic en un compartimento para tomar ese billete o moneda.
 *  - Mueble de atrás: clic en el microondas, la cafetera o el garrafón para preparar un calentable.
 * Usa raycast solo contra los pocos objetos interactivos (barato).
 */
export class CashierInput {
  constructor({ canvas, game, checkout }) {
    this.canvas = canvas;
    this.game = game;
    this.checkout = checkout;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.drag = null; // { item, pointerId }
    this.coffeeDrag = null; // pointerId mientras se arrastra algo en la cafetera o se lleva el café
    this._hit = new THREE.Vector3();

    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('pointerup', (e) => this._up(e));
    canvas.addEventListener('pointercancel', (e) => this._up(e));
  }

  /** Punto de vista actual de la vista de cajero (o null si no estamos en ella). */
  get look() {
    const view = this.game.views.current;
    if (view?.id !== 'cashier' || this.game.cameraRig.isMoving || this.game.screenTransition.active) return null;
    return view.activeLook?.id ?? null;
  }

  _setPointer(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
  }

  _pick(objects) {
    return this.raycaster.intersectObjects(objects, true)[0]?.object ?? null;
  }

  _targets(look) {
    const c = this.checkout;
    if (look === 'counter') {
      const list = [];
      if (c.phase === 'bagging') list.push(...c.items.filter((it) => !it.bagged).map((it) => it.object));
      if (c.phase === 'paying') list.push(c.trayHit);
      return list;
    }
    if (look === 'drawer' && c.phase === 'paying') return c.drawerHits;
    if (look === 'prep' && c.phase === 'bagging') return c.prepHits;
    return [];
  }

  _down(e) {
    if (e.button !== 0) return;
    const look = this.look;
    if (!look) return;
    this._setPointer(e);
    // Etapa 19: la vista de servicio ('coffee') reparte el mouse entre cafetera, sopas y microondas.
    const coffee = this.game.service ?? this.game.coffee;
    if (look === 'microwave') return; // con el teclado del microondas abierto, solo cuenta el teclado
    if (look === 'coffee' && coffee?.down(this.raycaster, e)) {
      this.coffeeDrag = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.style.cursor = CURSORS.grabbing;
      return;
    }
    const obj = this._pick(this._targets(look));
    if (!obj) return;
    const c = this.checkout;
    if (obj.userData.denomination) return c.takeFromDrawer(obj.userData.denomination);
    if (obj.userData.isTray) return c.deliver();
    // Un aparato del mueble de atrás → vista de servicio. (Antes la condición era "coffee || game.service" y,
    // como game.service siempre existe, CUALQUIER clic —también en los productos— se iba aquí y no se podía arrastrar.)
    const device = obj.userData.prepDevice;
    if (device && (device === 'coffee' || this.game.service) && coffee) return this.game.views.current.focusCoffee?.();
    if (obj.userData.prepDevice) return c.prepare(obj.userData.prepDevice);
    const item = c.itemFromObject(obj);
    if (item) {
      this.drag = { item, pointerId: e.pointerId };
      this.canvas.setPointerCapture(e.pointerId); // evita que las zonas de giro reaccionen mientras arrastras
      this.canvas.style.cursor = CURSORS.grabbing;
      this._dragTo(e);
    }
  }

  _move(e) {
    if (this.drag) return this._dragTo(e);
    if (this.coffeeDrag !== null) {
      this._setPointer(e);
      return (this.game.service ?? this.game.coffee).move(this.raycaster, e);
    }
    const look = this.look;
    if (!look) return;
    this._setPointer(e);
    if (look === 'coffee') {
      const k = (this.game.service ?? this.game.coffee)?.cursor(this.raycaster);
      this.canvas.style.cursor = k ? CURSORS[k] : '';
      return;
    }
    const over = this._pick(this._targets(look));
    this.checkout.hoverDrawer(look === 'drawer' ? over?.userData.denomination ?? null : null);
    this.canvas.style.cursor = over ? (over.userData.denomination || over.userData.isTray || over.userData.prepDevice ? CURSORS.point : CURSORS.grab) : '';
  }

  _dragTo(e) {
    this._setPointer(e);
    // Si el puntero está sobre la bolsa, el producto se coloca encima de ella.
    if (this.raycaster.intersectObject(this.checkout.bag, true).length) {
      this.checkout.hoverItemOverBag(this.drag.item);
    } else if (this.raycaster.ray.intersectPlane(this.checkout.dragPlane(), this._hit)) {
      this.checkout.moveItem(this.drag.item, this._hit);
    }
  }

  _up(e) {
    if (this.coffeeDrag !== null && e.pointerId === this.coffeeDrag) {
      this._setPointer(e);
      (this.game.service ?? this.game.coffee).up(this.raycaster, e);
      if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
      this.coffeeDrag = null;
      this.canvas.style.cursor = '';
      return;
    }
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    this.checkout.dropItem(this.drag.item);
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    this.drag = null;
    this.canvas.style.cursor = '';
  }
}
