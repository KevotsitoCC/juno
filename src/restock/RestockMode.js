import * as THREE from 'three';
import { CURSORS } from '../ui/cursors.js';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { setSectionQty, popUnit } from '../world/models/productFill.js';
import { SFX } from '../audio/sfx.js';
import { Assets } from '../world/models/Assets.js';
import { crisp } from '../core/crisp.js';
import { ShelfPopup } from './ShelfPopup.js';

const CARDBOARD = 0xc89b62;
const TAPE = 0xe9d9b4;
const FLY_TIME = 0.3; // s: la caja vuela a la repisa
const UNIT_TIME = 0.055; // s entre una unidad y la siguiente (Etapa 16: rápido, una por una)
const MAX_FILL = 1.4; // s: tope para secciones grandes
const UNIT_POP = 0.22; // s: cada unidad cae, se pasa de tamaño y se acomoda
const DOOR_OPEN = 1.85; // rad (~105°)
const DOOR_SPEED = 7;
const POP_TIME = 0.9; // s: el "+N" sube y se desvanece
const STAGGER = 0.12; // s entre secciones al reponer todo un lado

const _v = new THREE.Vector3();
const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * Reabastecer en la vista Reponer.
 *
 * Frente a cada sección que tiene huecos aparece una caja de cartón flotando
 * con una etiqueta (producto, cuántas hay y cuántas hay en la bodega).
 * Clic en la caja o en la repisa → la caja vuela a la repisa y las unidades
 * aparecen una por una. Si no hay en la bodega, la etiqueta lo dice en rojo y no hay caja.
 *
 * Todo es barato: geometrías y materiales compartidos, una etiqueta (canvas) por sección
 * visible y colisiones con cajas simples (Box3), no con la geometría.
 */
export class RestockMode {
  constructor({ canvas, game }) {
    this.canvas = canvas;
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'RestockMarkers';
    this.group.visible = false;
    game.world.add(this.group);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.stop = null;
    this.markers = new Map(); // sectionKey → marker
    this.anims = [];
    this.pops = [];
    this.unitPops = []; // { s, index, t }
    this.doors = new Map(); // furnitureId → { pivots, open, target, vel, hold }
    this._time = 0;

    this.boxGeo = new THREE.BoxGeometry(0.2, 0.15, 0.18);
    this.tapeGeo = new THREE.BoxGeometry(0.205, 0.012, 0.05);
    this.boxMat = new THREE.MeshStandardMaterial({ color: CARDBOARD, roughness: 0.9 });
    this.tapeMat = new THREE.MeshStandardMaterial({ color: TAPE, roughness: 0.6 });
    this.cartonPiece = Assets.kitPiece('carton'); // caja con textura del kit (si cargó)
    this.hitGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.popup = new ShelfPopup(game); // Etapa 20.2: elegir producto de la repisa y precio desde la etiqueta

    game.events.on('restock:stop', ({ stop }) => this.setStop(stop));
    game.events.on('view:changed', ({ view }) => {
      this.group.visible = view.id === 'restock';
      if (view.id !== 'restock') this.setStop(null);
    });
    game.events.on('inventory:changed', () => this._refresh());
    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('click', (e) => this._click(e));
  }

  get active() {
    return this.game.views.current?.id === 'restock' && !this.game.cameraRig.isMoving && !this.game.screenTransition.active;
  }

  /** Secciones de la parada actual que tienen huecos. */
  get pending() {
    return (this.stop?.sections ?? []).filter((s) => !s.free && s.qty < s.visual.capacity);
  }

  setStop(stop) {
    this.stop = stop;
    for (const m of this.markers.values()) this._disposeMarker(m);
    this.markers.clear();
    if (!stop) return;
    const object = this.game.furniture.items.get(stop.furnitureId)?.object;
    if (!object) return;
    object.updateMatrixWorld(true);
    for (const s of stop.sections) this.markers.set(s.key, this._createMarker(s, object));
    this._openDoors(stop.furnitureId); // Etapa 20.2: el refri se queda abierto mientras estás frente a él (se ven los precios)
    this._refresh();
  }

  // ------------------------------------------------------------------ Reponer

  /** Repone una sección con animación. Devuelve cuántas unidades se acomodaron. */
  restock(key, delay = 0) {
    const { inventory } = this.game;
    const s = inventory.sections.get(key);
    if (!s || this.anims.some((a) => a.key === key)) return 0;
    const before = s.qty;
    const moved = inventory.restock(key);
    if (!moved) {
      if (s.qty < s.visual.capacity && delay === 0) {
        const name = PRODUCTS_BY_ID[s.visual.productId]?.name ?? 'ese producto';
        this.game.hud.notices.toast(`No hay ${name} en la bodega. Pídelo al proveedor.`);
      }
      return 0;
    }
    setSectionQty(s.visual, before); // las unidades aparecen con la animación
    const m = this.markers.get(key);
    const fly = this._carton();
    if (m) fly.position.copy(m.box.position); // el grupo de marcadores está en el origen del mundo
    fly.visible = delay === 0;
    this.group.add(fly);
    this.anims.push({ key, s, fly, from: fly.position.clone(), to: m?.center.clone() ?? fly.position.clone(), before, moved, shown: before, t: -delay });
    this._openDoors(s.furnitureId);
    return moved;
  }

  /** Repone todo lo que se pueda de la parada actual (una sección tras otra). */
  restockStop() {
    let total = 0;
    let k = 0;
    for (const s of this.pending) {
      const moved = this.restock(s.key, k * STAGGER);
      if (moved) k += 1;
      total += moved;
    }
    if (!total) {
      const free = (this.stop?.sections ?? []).some((sec) => sec.free);
      this.game.hud.notices.toast(free ? 'Toca un lugar libre y elige qué producto va ahí.' : 'No hay nada que acomodar aquí: la bodega no tiene estos productos o ya está lleno.');
    }
    return total;
  }

  update(dt) {
    this._time += dt;
    // Cajas flotando
    for (const m of this.markers.values()) {
      if (!m.box.visible) continue;
      m.box.position.y = m.baseY + Math.sin(this._time * 2.4 + m.phase) * 0.03;
      m.box.rotation.y = Math.sin(this._time * 1.3 + m.phase) * 0.35;
    }
    // Cajas volando a la repisa y unidades apareciendo
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      if (a.t < 0) continue;
      a.fly.visible = a.t < FLY_TIME;
      if (a.t < FLY_TIME) {
        const e = easeOut(a.t / FLY_TIME);
        a.fly.position.lerpVectors(a.from, a.to, e);
        a.fly.position.y += Math.sin(e * Math.PI) * 0.12;
        a.fly.scale.setScalar(1 - e * 0.5);
        continue;
      }
      // Unidades una por una, cada una con su "pop" y su sonidito (tono que sube).
      const fillTime = Math.min(MAX_FILL, a.moved * UNIT_TIME);
      const f = Math.min(1, (a.t - FLY_TIME) / Math.max(0.01, fillTime));
      if (!a.popped) {
        a.popped = true;
        this._pop(`+${a.moved}`, a.to);
      }
      const show = Math.min(a.s.qty, a.before + Math.ceil(a.moved * f));
      for (let u = a.shown; u < show; u++) {
        popUnit(a.s.visual, u, 0);
        this.unitPops.push({ s: a.s.visual, index: u, t: 0 });
        if ((u - a.before) % 2 === 0) SFX.pop((u - a.before) / 2);
      }
      a.shown = Math.max(a.shown, show);
      setSectionQty(a.s.visual, show);
      this._holdDoors(a.s.furnitureId);
      if (f >= 1) {
        setSectionQty(a.s.visual, a.s.qty);
        this.group.remove(a.fly);
        this.anims.splice(i, 1);
        this._refresh();
      }
    }
    // Cada unidad: cae desde arriba, se pasa de tamaño y se acomoda (estilo juego de reponer).
    for (let i = this.unitPops.length - 1; i >= 0; i--) {
      const p = this.unitPops[i];
      p.t += dt;
      const k = Math.min(1, p.t / UNIT_POP);
      const back = 1.70158 * 1.6;
      const s = 1 + (back + 1) * (k - 1) ** 3 + back * (k - 1) ** 2; // easeOutBack
      popUnit(p.s, p.index, s, (1 - k) * 0.12);
      if (k >= 1) {
        popUnit(p.s, p.index, 1);
        this.unitPops.splice(i, 1);
      }
    }
    this._updateDoors(dt);
    // "+N" que sube
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      const k = p.t / POP_TIME;
      p.sprite.position.y = p.y0 + k * 0.35;
      p.sprite.material.opacity = 1 - k * k;
      if (k >= 1) {
        this.group.remove(p.sprite);
        p.sprite.material.map.dispose();
        p.sprite.material.dispose();
        this.pops.splice(i, 1);
      }
    }
  }

  // --------------------------------------------------- Puertas del refri

  /** Abre las puertas del refri (si el mueble tiene) mientras se repone. */
  _openDoors(furnitureId) {
    const obj = this.game.furniture.items.get(furnitureId)?.object;
    const pivots = [];
    obj?.traverse((o) => o.userData.fridgeDoor && pivots.push(o));
    if (!pivots.length) return;
    let d = this.doors.get(furnitureId);
    if (!d) {
      d = { pivots, open: 0, vel: 0, target: 0, hold: 0 };
      this.doors.set(furnitureId, d);
    }
    if (d.target < 1) SFX.fridgeOpen();
    d.target = 1;
    d.hold = 0.6;
  }

  _holdDoors(furnitureId) {
    const d = this.doors.get(furnitureId);
    if (d) d.hold = 0.6;
  }

  /** Resorte: abren con un rebotecito y cierran solas un rato después de reponer. */
  _updateDoors(dt) {
    for (const [id, d] of this.doors) {
      if (this.stop?.furnitureId === id) d.hold = 0.6; // sigue abierto hasta que te vas a otro mueble
      if (d.hold > 0) d.hold -= dt;
      else d.target = 0;
      const k = DOOR_SPEED * DOOR_SPEED;
      d.vel += ((d.target - d.open) * k - d.vel * 2 * DOOR_SPEED * 0.55) * dt;
      d.open += d.vel * dt;
      for (const p of d.pivots) p.rotation.y = p.userData.fridgeDoor * Math.max(-0.05, d.open) * DOOR_OPEN;
      if (d.target === 0 && Math.abs(d.open) < 0.002 && Math.abs(d.vel) < 0.01) {
        for (const p of d.pivots) p.rotation.y = 0;
        this.doors.delete(id);
      }
    }
  }

  // ------------------------------------------------------------- Marcadores

  _createMarker(section, object) {
    const def = section.visual.def;
    const front = def.flip ? -1 : 1;
    const cx = (def.x0 + def.x1) / 2;
    // Feedback 2026-12-18: la caja tapaba la etiqueta de precio (abajo, en la orilla de la repisa). Ahora la caja y
    // su letrero van JUNTOS a media altura de la sección, casi pegados a los productos: la caja a la izquierda
    // y el letrero a la derecha. En secciones angostas la caja se hace más chica.
    const w = Math.abs(def.x1 - def.x0);
    // Siempre por encima de la etiqueta de precio (PriceTags: centrada, en el filo o al frente de la canasta).
    const tagY = def.tag?.y ?? def.y - 0.025;
    const midY = Math.max(def.y + THREE.MathUtils.clamp(def.height * 0.5, 0.09, 0.2), tagY + 0.2);
    const out = def.tag?.z != null ? def.tag.z + front * 0.01 : def.z + front * (def.depth / 2 + 0.02); // al ras de la etiqueta: viéndola desde arriba no la tapa
    const boxX = cx - front * Math.min(0.17, w * 0.3);
    const labX = cx + front * Math.min(0.07, w * 0.12);
    const anchor = object.localToWorld(new THREE.Vector3(boxX, midY, out));
    const labelAt = object.localToWorld(new THREE.Vector3(labX, midY + 0.01, out + front * 0.02));
    const center = object.localToWorld(new THREE.Vector3(cx, def.y + 0.1, def.z));
    const hitBox = new THREE.Box3(
      new THREE.Vector3(def.x0, def.y, def.z - def.depth / 2),
      new THREE.Vector3(def.x1, def.y + def.height, def.z + def.depth / 2),
    ).applyMatrix4(object.matrixWorld);

    const box = this._carton();
    box.scale.setScalar(THREE.MathUtils.clamp(w / 0.55, 0.55, 0.8));
    const hit = new THREE.Mesh(this.hitGeo, this.hitMat);
    hit.userData.sectionKey = section.key;
    box.add(hit);
    box.position.copy(anchor);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 88;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    // Encima de los productos (depthFunc Always: si se apaga depthTest, WebGL tampoco escribe profundidad). Escribe profundidad (y descarta las esquinas transparentes) para que el contorno
    // del filtro pixel art (PixelArt, por saltos de profundidad) no pinte las orillas de los productos sobre el letrero.
    const label = new THREE.Sprite(crisp(new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.5, depthWrite: true, depthTest: true, depthFunc: THREE.AlwaysDepth })));
    // Feedback 2026-12-17: más chico y más abajo (antes tapaba la etiqueta de precio de la repisa de arriba).
    label.scale.set(0.3, 0.103, 1);
    label.position.copy(labelAt);
    label.renderOrder = 5;

    this.group.add(box, label);
    return { key: section.key, section, box, hit, label, canvas, texture, anchor, center, hitBox, baseY: anchor.y, phase: Math.random() * 6, state: '' };
  }

  /** Caja de cartón (del kit con textura, o la provisional de dos piezas). */
  _carton() {
    if (this.cartonPiece) {
      const c = this.cartonPiece.clone(true);
      c.traverse((o) => (o.castShadow = false));
      return c;
    }
    const g = new THREE.Group();
    const tape = new THREE.Mesh(this.tapeGeo, this.tapeMat);
    tape.position.y = 0.076;
    g.add(new THREE.Mesh(this.boxGeo, this.boxMat), tape);
    return g;
  }

  _disposeMarker(m) {
    this.group.remove(m.box, m.label);
    m.texture.dispose();
    m.label.material.dispose();
  }

  /** Muestra u oculta cajas y redibuja etiquetas según existencias y bodega. */
  _refresh() {
    const { inventory } = this.game;
    // Recuerda qué producto tuvo cada sección (para avisar en rojo cuando se agota).
    for (const sec of inventory.sections.values()) if (sec.qty > 0) sec.stockedId = sec.visual.productId;
    for (const m of this.markers.values()) {
      const s = m.section;
      const cap = s.visual.capacity;
      if (s.free) {
        // Sección libre: solo se anuncia si en la bodega hay algo que quepa aquí ("Libre · elige qué va").
        const type = this.game.furniture.items.get(s.furnitureId)?.type;
        m.box.visible = false;
        m.label.visible = inventory.hasBackstockFor(type) && !this.anims.some((a) => a.key === m.key);
        if (m.label.visible && m.state !== 'free') {
          m.state = 'free';
          this._drawFree(m);
        }
        continue;
      }
      const back = inventory.inBackstock(s.visual.productId);
      const animating = this.anims.some((a) => a.key === m.key);
      const full = s.qty >= cap;
      m.box.visible = !full && back > 0 && !animating;
      // Sección vacía y sin bodega: no se anuncia (no está "apartada" para nada todavía). Si ya tuvo ese
      // producto en esta sesión y se acabó, sí sigue en rojo: es un aviso de que se agotó.
      const used = s.stockedId === s.visual.productId;
      m.label.visible = !full && !animating && (s.qty > 0 || back > 0 || used);
      const state = `${s.visual.productId}|${s.qty}|${cap}|${back}`;
      if (m.label.visible && state !== m.state) {
        m.state = state;
        this._drawLabel(m, PRODUCTS_BY_ID[s.visual.productId]?.name ?? '', s.qty, cap, back);
      }
    }
  }

  /** Letrero de una sección libre: invita a elegir qué producto va ahí. */
  _drawFree(m) {
    const ctx = m.canvas.getContext('2d');
    const { width: W, height: H } = m.canvas;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#2f8f83';
    roundRect(ctx, 2, 2, W - 4, H - 4, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText('+ Lugar libre', 16, 30);
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillStyle = '#d9f3ee';
    ctx.fillText('Tócalo y elige qué va', 16, 64);
    m.texture.needsUpdate = true;
  }

  _drawLabel(m, name, qty, cap, back) {
    const ctx = m.canvas.getContext('2d');
    const { width: W, height: H } = m.canvas;
    ctx.clearRect(0, 0, W, H);
    const missing = back <= 0;
    ctx.fillStyle = missing ? '#a02c22' : '#212930';
    roundRect(ctx, 2, 2, W - 4, H - 4, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(fit(ctx, name, W - 104), 16, 30);
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${qty}/${cap}`, W - 14, 30);
    ctx.textAlign = 'left';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillStyle = missing ? '#ffd9d2' : '#f6c344';
    ctx.fillText(missing ? 'Sin bodega · tócalo' : `En bodega: ${back}`, 16, 64);
    m.texture.needsUpdate = true;
  }

  _pop(text, at) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1f3a2c';
    ctx.strokeText(text, 64, 34);
    ctx.fillStyle = '#7be08f';
    ctx.fillText(text, 64, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(crisp(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })));
    sprite.scale.set(0.3, 0.15, 1);
    sprite.position.copy(at).add(_v.set(0, 0.25, 0));
    sprite.renderOrder = 11;
    this.group.add(sprite);
    this.pops.push({ sprite, t: 0, y0: sprite.position.y });
  }

  // ------------------------------------------------------------------ Entrada

  _setPointer(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
  }

  /** Sección bajo el cursor: primero las cajas flotantes, luego las repisas. */
  _sectionAt() {
    const hits = [...this.markers.values()].filter((m) => m.box.visible).map((m) => m.hit);
    const boxHit = this.raycaster.intersectObjects(hits, false)[0];
    if (boxHit) return boxHit.object.userData.sectionKey;
    let best = null;
    let bestD = Infinity;
    for (const m of this.markers.values()) {
      if (!this.raycaster.ray.intersectBox(m.hitBox, _v)) continue;
      const d = _v.distanceToSquared(this.raycaster.ray.origin);
      if (d < bestD) {
        bestD = d;
        best = m.key;
      }
    }
    return best;
  }

  /** Etiqueta de precio bajo el cursor (las de la cara de atrás no cuentan: son de un solo lado). */
  _tagAt() {
    const t = this.stop && this.game.priceTags.byFurniture.get(this.stop.furnitureId);
    const hit = t && this.raycaster.intersectObject(t.hit, false)[0]; // zona de toque más grande que la etiqueta
    return hit ? t.sections[Math.floor(hit.faceIndex / 2)] ?? null : null;
  }

  /** ¿Se puede reponer ya? (hay huecos y hay de ese producto en la bodega) */
  _canFill(key) {
    const s = this.game.inventory.sections.get(key);
    return !!s && !s.free && s.qty < s.visual.capacity && this.game.inventory.inBackstock(s.visual.productId) > 0;
  }

  _move(e) {
    if (!this.active) return;
    this._setPointer(e);
    if (this._tagAt()) return void (this.canvas.style.cursor = CURSORS.point);
    const key = this._sectionAt();
    this.canvas.style.cursor = key ? (this._canFill(key) ? CURSORS.grab : CURSORS.point) : '';
  }

  /**
   * Etapa 20.2: clic en la etiqueta → precio; clic en una repisa → se repone si hay en la bodega,
   * y si no (o ya está llena) eliges qué producto va ahí.
   */
  _click(e) {
    if (!this.active || this.popup.open) return;
    this._setPointer(e);
    const tag = this._tagAt();
    if (tag && !tag.free && tag.qty > 0) return this.popup.price(tag.visual.productId, e.clientX, e.clientY);
    const key = this._sectionAt();
    if (!key) return;
    if (this._canFill(key)) this.restock(key);
    else this.popup.picker(key, e.clientX, e.clientY);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Recorta el texto con "…" si no cabe. */
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
