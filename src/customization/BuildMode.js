import * as THREE from 'three';
import { FurnitureLayer } from '../building/FurnitureLayer.js';
import { computeAccessPoints, DOUBLE_SIDED } from '../npcs/shoppingTargets.js';

/** Celdas que deben quedar conectadas con la puerta (fila de la caja). Ver CustomerManager.LAYOUT. */
const DOOR_CELL = [10, 10];
const MUST_REACH = [[11, 6], [11, 7], [11, 8], [11, 9], [10, 9]];
/** Etapa 18: celdas de la entrada (la puerta y el paso de enfrente). Ahí no se pone NADA. */
const DOOR_ZONE = [[9, 10], [10, 10], [11, 10], [9, 9], [10, 9], [11, 9]];
/** Hacia dónde mira cada cara según el giro (igual que restock/restockStops.js). */
const NORMALS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Etapa 21.2: muebles altos que no dejan colgar nada en la pared de arriba. */
const TALL = new Set(['fridge', 'shelf', 'wall_shelf', 'snack_rack', 'back_counter', 'computer_desk', 'produce_stand']);
const ARROW_OK = 0x5fe08a;
const ARROW_BAD = 0xff5a4a;

/** Flecha plana en el piso (apunta hacia +Z local). */
function makeArrow() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.09, -0.22);
  shape.lineTo(0.09, -0.22);
  shape.lineTo(0.09, 0.02);
  shape.lineTo(0.22, 0.02);
  shape.lineTo(0, 0.26);
  shape.lineTo(-0.22, 0.02);
  shape.lineTo(-0.09, 0.02);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2); // acostada en el piso, punta hacia +Z
  geo.scale(1.8, 1, 1.8); // grande: se ve desde la cámara del plano
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ARROW_OK, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
  m.renderOrder = 20;
  m.raycast = () => {};
  return m;
}

/** Celdas pegadas a un lado del rectángulo (rot: 0 = +Z · 1 = +X · 2 = -Z · 3 = -X). */
function backCells(col, row, w, d, side) {
  const cells = [];
  if (side === 0) for (let c = col; c < col + w; c++) cells.push([c, row + d]);
  if (side === 1) for (let r = row; r < row + d; r++) cells.push([col + w, r]);
  if (side === 2) for (let c = col; c < col + w; c++) cells.push([c, row - 1]);
  if (side === 3) for (let r = row; r < row + d; r++) cells.push([col - 1, r]);
  return cells;
}

/** Caras desde donde se toman productos: las góndolas dobles tienen dos. */
const sidesOf = (f) => (DOUBLE_SIDED.has(f.type) ? [f.rot, (f.rot + 2) % 4] : [f.rot]);

/**
 * Modo construcción (vista Manage): mover y girar muebles sobre el Grid.
 *  - Solo con el mercado cerrado y sin clientes adentro.
 *  - "Mover": el mueble sigue al cursor por celdas; clic para dejarlo, Esc o clic derecho para cancelar, R para girar.
 *  - Etapa 15: también se puede ARRASTRAR el mueble directo (presionar, mover y soltar). Si se suelta en un lugar
 *    que no vale, regresa a donde estaba y se dice por qué.
 *  - Un lugar es válido si cabe y no bloquea el paso: desde la puerta se debe llegar a la fila
 *    de la caja y a todos los muebles con productos.
 *
 *  - Etapa 21.2: la decoración de PARED no ocupa piso: al arrastrarla se pega sola a la pared más cercana
 *    (fondo, izquierda o derecha; la de enfrente es de vidrio) y mira hacia adentro.
 *  - Etapa 21: también se ARRASTRA un mueble desde la barra del Plano (Progress.stash) a la tienda
 *    (startFromStash). Si se suelta en un lugar que no vale o sobre la barra, regresa a la barra.
 *
 * Eventos: 'build:changed' { active, valid, id } · 'build:moved' { id }
 */
export class BuildMode {
  constructor({ canvas, game }) {
    this.canvas = canvas;
    this.game = game;
    this.active = null; // { id, orig: {col,row,rot}, col, row, rot, valid, reason }
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -game.grid.y);
    this._hit = new THREE.Vector3();

    this._press = null; // { id, x, y, pointerId } mueble presionado (todavía no se arrastra)
    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => {
      const p = this._press;
      if (p && p.pointerId === e.pointerId && !this.active && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) {
        this._press = null;
        if (this.start(p.id)) {
          this.active.dragging = e.pointerId;
          try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
        }
      }
      if (this.active) this._move(e);
    });
    canvas.addEventListener('pointerup', (e) => this._up(e));
    canvas.addEventListener('pointercancel', (e) => this._up(e, true));
    canvas.addEventListener('click', (e) => this.active && this.confirm());
    canvas.addEventListener('contextmenu', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.cancel();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') this.cancel();
      if (e.key === 'r' || e.key === 'R') this._rotatePreview();
      if (e.key === 'Control' && !e.repeat) this._rotatePreview(); // Etapa 17: Ctrl gira mientras lo arrastras
    });
    // Rueda mientras lo arrastras: gira hacia donde mueves la rueda (y no hace zoom).
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const now = performance.now();
        if (now - (this._wheelAt ?? 0) < 160) return; // un giro por "clic" de rueda (los touchpads mandan muchos)
        this._wheelAt = now;
        this._rotatePreview(e.deltaY > 0 ? 1 : -1);
      },
      { passive: false, capture: true },
    );
    game.events.on('view:changed', () => this.cancel());
    game.events.on('market:status', ({ isOpen }) => isOpen && this.cancel());
  }

  /** Mueble movible bajo el puntero (usa el rayo que ya preparó StockInput._setPointer). */
  movableAt() {
    const id = this.game.stockInput._furnitureAt();
    return id && this.isMovable(id) ? id : null;
  }

  _down(e) {
    const { views, stockInput, cameraRig } = this.game;
    if (e.button !== 0 || this.active || views.current?.id !== 'manage' || cameraRig.isMoving) return;
    stockInput._setPointer(e);
    if (stockInput._trashAt()) return;
    const id = this.movableAt();
    if (id) this._press = { id, x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  }

  _up(e, cancelled = false) {
    this._press = null;
    const a = this.active;
    if (!a || a.dragging !== e.pointerId) return;
    if (this.canvas.hasPointerCapture?.(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (!cancelled && a.valid) this.confirm();
    else {
      if (!cancelled) this.game.hud.notices.toast(a.reason ?? 'Ahí no se puede.');
      this.cancel();
    }
    // El clic que sigue al soltar no debe volver a confirmar ni deseleccionar.
    const swallow = (c) => c.stopImmediatePropagation();
    this.canvas.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => this.canvas.removeEventListener('click', swallow, { capture: true }), 0);
  }

  isMovable(id) {
    const it = this.game.furniture.items.get(id);
    return !!it && !it.exterior && FurnitureLayer.MOVABLE.has(it.type);
  }

  /** ¿Se puede editar ahora? Devuelve el motivo si no. */
  blockedReason() {
    const { dayCycle, customers } = this.game;
    if (dayCycle.isOpen) return 'Cierra el mercado para mover muebles.';
    if (customers.customers.length) return 'Espera a que salgan los clientes para mover muebles.';
    return null;
  }

  start(id) {
    if (!this.isMovable(id)) return false;
    const reason = this.blockedReason();
    if (reason) return this.game.hud.notices.toast(reason), false;
    const it = this.game.furniture.items.get(id);
    this.active = { id, orig: { col: it.col, row: it.row, rot: it.rot }, col: it.col, row: it.row, rot: it.rot, valid: true, reason: null };
    this.canvas.style.cursor = 'move';
    this._emit();
    return true;
  }

  /** Gira 90° en su lugar (sin entrar al modo mover). */
  rotate(id) {
    if (this.active) return this._rotatePreview();
    if (!this.isMovable(id)) return false;
    if (this.game.furniture.items.get(id)?.wall) return this.game.hud.notices.toast('Lo de pared siempre mira hacia adentro: arrástralo a otra pared.'), false;
    const reason = this.blockedReason();
    if (reason) return this.game.hud.notices.toast(reason), false;
    const it = this.game.furniture.items.get(id);
    const rot = (it.rot + 1) % 4;
    // Si al girar ya no cabe en la misma esquina, prueba a acomodarlo alrededor.
    for (const [dc, dr] of [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [-2, 0], [0, -2], [-1, 1], [1, -1]]) {
      const check = this.validate(id, it.col + dc, it.row + dr, rot);
      if (check.valid) return this._apply(id, it.col + dc, it.row + dr, rot);
    }
    this.game.hud.notices.toast('No hay espacio para girarlo aquí.');
    return false;
  }

  // ------------------------------------------------------------------ Pared (Etapa 21.2)

  /** Lugares de pared: celda pegada al muro y su giro (0 = fondo, 1 = izquierda, 3 = derecha). */
  wallSpots() {
    const { cols, rows } = this.game.grid;
    const out = [];
    for (let c = 0; c < cols; c++) out.push({ col: c, row: 0, rot: 0 });
    for (let r = 1; r < rows - 1; r++) out.push({ col: 0, row: r, rot: 1 }, { col: cols - 1, row: r, rot: 3 });
    return out;
  }

  /** ¿Se puede colgar ahí? (es pared, no hay otra cosa colgada y abajo no hay un mueble alto) */
  validateWall(col, row, rot, id = null) {
    const { grid, furniture } = this.game;
    const onWall = (rot === 0 && row === 0) || (rot === 1 && col === 0) || (rot === 3 && col === grid.cols - 1);
    if (!grid.inBounds(col, row, 1, 1) || !onWall || row === grid.rows - 1) return { valid: false, reason: 'Va colgado en una pared.', faces: [] };
    if (!furniture.wallFree(col, row, rot, id)) return { valid: false, reason: 'Ahí ya hay algo colgado.', faces: [] };
    const below = grid.cells[row * grid.cols + col];
    if (below && TALL.has(furniture.items.get(below)?.type)) return { valid: false, reason: 'Un mueble alto lo tapa.', faces: [] };
    return { valid: true, reason: null, faces: [] };
  }

  /** La pared más cercana al punto (x, z) del piso: celda pegada a ella y su giro. */
  _nearestWall(x, z) {
    const { grid } = this.game;
    const s = grid.cellSize;
    const x0 = grid.origin.x;
    const z0 = grid.origin.z;
    const x1 = x0 + grid.cols * s;
    const clampC = (v) => Math.max(0, Math.min(grid.cols - 1, Math.floor((v - x0) / s)));
    const clampR = (v) => Math.max(1, Math.min(grid.rows - 2, Math.floor((v - z0) / s)));
    const d = [
      [z - z0, { col: clampC(x), row: 0, rot: 0 }],
      [x - x0, { col: 0, row: clampR(z), rot: 1 }],
      [x1 - x, { col: grid.cols - 1, row: clampR(z), rot: 3 }],
    ].sort((a, b) => a[0] - b[0]);
    return d[0][1];
  }

  _rotatePreview(dir = 1) {
    const a = this.active;
    if (!a || this.game.furniture.items.get(a.id)?.wall) return; // lo de pared mira hacia adentro solo
    a.rot = (a.rot + dir + 4) % 4;
    this._preview();
  }

  _move(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
    if (!this.raycaster.ray.intersectPlane(this._plane, this._hit)) return;
    const { grid, furniture } = this.game;
    const it = furniture.items.get(this.active.id);
    if (it.wall) {
      const s = this._nearestWall(this._hit.x, this._hit.z);
      if (s.col === this.active.col && s.row === this.active.row && s.rot === this.active.rot) return;
      Object.assign(this.active, s);
      return this._preview();
    }
    const { w, d } = grid.footprint(it.footprint, this.active.rot);
    const cell = grid.worldToCell(this._hit.x - ((w - 1) * grid.cellSize) / 2, this._hit.z - ((d - 1) * grid.cellSize) / 2);
    if (cell.col === this.active.col && cell.row === this.active.row) return;
    this.active.col = cell.col;
    this.active.row = cell.row;
    this._preview();
  }

  /** Mueve el objeto a la posición de prueba y revisa si es válida. */
  _preview() {
    const a = this.active;
    const { furniture } = this.game;
    const it = furniture.items.get(a.id);
    const check = this.validate(a.id, a.col, a.row, a.rot);
    a.valid = check.valid;
    a.reason = check.reason;
    a.faces = check.faces;
    if (this.game.grid.inBounds(a.col, a.row, ...Object.values(this.game.grid.footprint(it.footprint, a.rot)))) {
      furniture.syncObject(it, a.col, a.row, a.rot);
    }
    this._emit();
    this._arrows(a.faces);
  }

  /**
   * ¿Cabe el mueble ahí sin bloquear el paso? Prueba el cambio en el Grid y lo regresa.
   * @returns {{ valid: boolean, reason: string|null }}
   */
  validate(id, col, row, rot) {
    const { grid, furniture, customers, inventory } = this.game;
    const it = furniture.items.get(id);
    if (it?.wall) return this.validateWall(col, row, rot, id);
    const { w, d } = grid.footprint(it.footprint, rot);
    if (!grid.inBounds(col, row, w, d)) return { valid: false, reason: 'Fuera de la tienda.' };
    if (!grid.isFree(col, row, w, d, id)) return { valid: false, reason: 'Choca con otro mueble.' };
    if (DOOR_ZONE.some(([c, r]) => c >= col && c < col + w && r >= row && r < row + d)) return { valid: false, reason: 'No tapes la entrada.', faces: [] };

    const before = { col: it.col, row: it.row, rot: it.rot };
    const fb = grid.footprint(it.footprint, before.rot);
    // Caras que YA estaban tapadas antes de mover (p. ej. una partida vieja): no se le echan la culpa a este mueble.
    const blockedBefore = this._blockedSides(customers.nav);
    grid.release(id);
    grid.occupy(id, col, row, w, d);
    Object.assign(it, { col, row, rot });
    customers.nav.rebuild();
    let reason = null;
    const reach = this._reachable(customers.nav);
    if (MUST_REACH.some(([c, r]) => !reach.has(c * 1000 + r))) reason = 'Bloquea el camino a la caja.';
    // Etapa 19: un mueble de dos caras necesita las DOS libres (no va pegado a la pared ni a otro mueble).
    const { sideOk } = this._sides(customers.nav, reach);
    const faces = sidesOf(it).map((side) => ({ side, ok: sideOk(it, side) }));
    if (!reason) {
      for (const f of furniture.items.values()) {
        if (!inventory.sectionsOf(f.id).length) continue;
        const bad = sidesOf(f).find((side) => !sideOk(f, side) && (f.id === id || !blockedBefore.has(`${f.id}:${side}`)));
        if (bad === undefined) continue;
        if (f.id !== id) reason = 'Tapa el frente de otro mueble.';
        else if (DOUBLE_SIDED.has(f.type)) reason = 'Este mueble tiene dos caras: deja libre el frente y la parte de atrás.';
        else reason = 'Los clientes no podrían tomar productos de este mueble.';
        break;
      }
    }
    // Regresa el Grid como estaba.
    grid.release(id);
    grid.occupy(id, before.col, before.row, fb.w, fb.d);
    Object.assign(it, before);
    customers.nav.rebuild();
    return { valid: !reason, reason, faces };
  }

  /**
   * Etapa 20: primer lugar (y giro) donde un mueble recién comprado cumple todas las reglas.
   * Busca cerca del centro de la tienda primero. Devuelve { col, row, rot } o null si no cabe en ningún lado.
   */
  findValidSpot(id) {
    const { grid, furniture, customers } = this.game;
    const it = furniture.items.get(id);
    if (!it) return null;
    const double = DOUBLE_SIDED.has(it.type);
    // Celdas donde los clientes se paran a tomar productos de otros muebles: mejor no taparlas.
    const front = new Set([...(customers.accessPoints?.entries() ?? [])].filter(([fid]) => fid !== id).flatMap(([, pts]) => pts.map((p) => p.cell[0] * 1000 + p.cell[1])));
    const cc = grid.cols / 2;
    const cr = grid.rows / 2;
    const candidates = [];
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        for (const rot of double ? [0, 1] : [0, 1, 2, 3]) {
          const { w, d } = grid.footprint(it.footprint, rot);
          if (!grid.inBounds(col, row, w, d) || !grid.isFree(col, row, w, d, id)) continue;
          // De una cara: con la espalda contra la pared. Doble: lejos de las paredes (cerca del centro).
          const back = backCells(col, row, w, d, (rot + 2) % 4);
          const againstWall = back.every(([c, r]) => !grid.inBounds(c, r, 1, 1));
          let score = Math.hypot(col + w / 2 - cc, row + d / 2 - cr);
          if (!double && !againstWall) score += 20;
          for (let c = col; c < col + w; c++) for (let r = row; r < row + d; r++) if (front.has(c * 1000 + r)) score += 30;
          candidates.push({ col, row, rot, score });
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const c of candidates) if (this.validate(id, c.col, c.row, c.rot).valid) return c;
    return null;
  }

  /** Para cada mueble, ¿desde qué caras lo alcanzan los clientes? */
  _sides(nav, reach) {
    const points = computeAccessPoints(this.game.furniture, this.game.grid, nav);
    const sideOk = (f, side) => (points.get(f.id) ?? []).some((p) => p.side === side && reach.has(p.cell[0] * 1000 + p.cell[1]));
    return { sideOk };
  }

  /** Caras tapadas en el acomodo actual ("id:lado"). */
  _blockedSides(nav) {
    const { sideOk } = this._sides(nav, this._reachable(nav));
    const out = new Set();
    for (const f of this.game.furniture.items.values()) {
      if (!f.footprint || !this.game.inventory.sectionsOf(f.id).length) continue;
      for (const side of sidesOf(f)) if (!sideOk(f, side)) out.add(`${f.id}:${side}`);
    }
    return out;
  }

  /** Flechas en el piso: una por cada cara del mueble que mueves (verde = libre, roja = tapada). */
  _arrows(faces) {
    const a = this.active;
    if (a && this.game.furniture.items.get(a.id)?.wall) {
      if (this._arrowGroup) this._arrowGroup.visible = false; // lo de pared no tiene "frente" que tapar
      return;
    }
    const root = this.game.trash?.group?.parent;
    if (!root) return;
    this._arrowGroup ??= new THREE.Group();
    if (!this._arrowGroup.parent) root.add(this._arrowGroup);
    const g = this._arrowGroup;
    g.visible = !!a;
    if (!a) return;
    const { grid, furniture } = this.game;
    const it = furniture.items.get(a.id);
    const { w, d } = grid.footprint(it.footprint, a.rot);
    const list = faces?.length ? faces : [{ side: a.rot, ok: false }];
    while (g.children.length < list.length) g.add(makeArrow());
    g.children.forEach((m, i) => {
      const f = list[i];
      m.visible = !!f;
      if (!f) return;
      const [nx, nz] = NORMALS[f.side];
      const half = (nz ? d : w) * grid.cellSize * 0.5;
      m.position.set(it.object.position.x + nx * (half + 0.62), grid.y + 0.04, it.object.position.z + nz * (half + 0.62));
      m.rotation.set(0, Math.atan2(nx, nz), 0);
      m.material.color.setHex(f.ok ? ARROW_OK : ARROW_BAD);
    });
  }

  /** Celdas caminables conectadas con la puerta (búsqueda en anchura). */
  _reachable(nav) {
    const seen = new Set([DOOR_CELL[0] * 1000 + DOOR_CELL[1]]);
    const queue = [DOOR_CELL];
    while (queue.length) {
      const [c, r] = queue.shift();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc;
        const nr = r + dr;
        const k = nc * 1000 + nr;
        if (seen.has(k) || !nav.isWalkable(nc, nr)) continue;
        seen.add(k);
        queue.push([nc, nr]);
      }
    }
    return seen;
  }

  confirm() {
    const a = this.active;
    if (!a) return;
    if (!a.valid) return this.game.hud.notices.toast(a.reason ?? 'Ahí no se puede.');
    this.active = null;
    this.canvas.style.cursor = '';
    this._apply(a.id, a.col, a.row, a.rot);
  }

  /**
   * Etapa 21: empieza a arrastrar un mueble de la barra. Se pone de inmediato en un lugar válido (para que exista)
   * y sigue al puntero; los eventos se escuchan en window porque el dedo/mouse empezó sobre la barra (HTML).
   * @param {(x: number, y: number) => boolean} [overBar] si al soltar está sobre la barra, se guarda otra vez.
   */
  startFromStash(itemId, e, overBar = null) {
    const reason = this.blockedReason();
    if (reason) return this.game.hud.notices.toast(reason), false;
    const id = this.game.progress.placeFromStash(itemId);
    if (!id) return this.game.hud.notices.toast('Ya no cabe en la tienda: guarda o acomoda algo.'), false;
    if (!this.start(id)) return false;
    const pid = e.pointerId;
    this.active.fromStash = itemId;
    this.active.dragging = pid;
    this.active.valid = false; // hasta que el puntero entre a la tienda
    this.active.reason = 'Suéltalo dentro de la tienda.';
    this.active.col = this.active.row = -999; // el primer movimiento siempre revisa el lugar
    const move = (ev) => ev.pointerId === pid && this.active?.id === id && this._move(ev);
    const up = (ev) => {
      if (ev.pointerId !== pid) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (this.active?.id !== id) return;
      if (overBar?.(ev.clientX, ev.clientY)) return this.cancel(); // de regreso a la barra, sin regaño
      this._up(ev, ev.type === 'pointercancel');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this._move(e);
    return true;
  }

  cancel() {
    const a = this.active;
    if (!a) return;
    this.active = null;
    this.canvas.style.cursor = '';
    if (a.fromStash) {
      // Venía de la barra: regresa a la barra.
      if (this._arrowGroup) this._arrowGroup.visible = false;
      this.game.progress.storeFurniture(a.id);
      this._emit(null);
      return;
    }
    this.game.furniture.syncObject(this.game.furniture.items.get(a.id));
    this._emit(a.id);
  }

  _apply(id, col, row, rot) {
    const { furniture, customers, stockInput } = this.game;
    if (!furniture.move(id, col, row, rot)) return false;
    customers.refreshLayout();
    stockInput.invalidate();
    stockInput.select(id);
    this.game.events.emit('build:moved', { id });
    this._emit(id);
    return true;
  }

  _emit(id = this.active?.id) {
    if (!this.active && this._arrowGroup) this._arrowGroup.visible = false;
    this.game.events.emit('build:changed', { active: !!this.active, valid: this.active?.valid ?? true, reason: this.active?.reason ?? null, id });
    if (this.active) this.game.stockInput.updateHighlight(this.active.id, this.active.valid);
  }
}
