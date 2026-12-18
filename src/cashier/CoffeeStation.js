import * as THREE from 'three';
import { box, cylinder } from '../world/meshUtils.js';
import { mat } from '../world/materials.js';
import { createCoffeeCup } from './cashierProps.js';
import { SFX } from '../audio/sfx.js';
import { crisp } from '../core/crisp.js';

/**
 * Cafetera de la caja (documento "JUNO 2D", apartado 2. Café).
 *
 * Pasos que hace el jugador en la vista de la cafetera (clic en la cafetera desde el mueble de atrás):
 *  1. Toma un vaso de la pila de arriba de la cafetera y lo arrastra a la rejilla: encaja solo.
 *  2. Mantiene presionado el botón NEGRO o LECHE. Mientras lo tiene, sale café; al soltarlo
 *     sigue saliendo ~1.3 s cada vez más lento, como una cafetera real. Hay que soltar antes de tiempo.
 *  3. Arrastra al vaso los accesorios que pidió el cliente (a la derecha de la cafetera):
 *     tapa, palito y protector de mano.
 *  4. Arrastra el vaso al borde de la pantalla: el cajero voltea al mostrador con el vaso en la mano
 *     y lo suelta en el mostrador. El cliente revisa su café (Checkout.serveCoffee).
 *
 * Lo visual vive en el mueble de atrás (coordenadas locales de ese mueble, +Z hacia el cajero).
 * La calificación del café y lo que paga el cliente los decide Checkout.
 */

const TOP = 0.96; // cubierta del mueble de atrás
const MX = 0.55; // centro de la cafetera
const SLOT = new THREE.Vector3(MX, TOP + 0.05, 0.05); // rejilla donde va el vaso
const NOZZLE_Y = TOP + 0.345;
// Etapa 19: vasos y accesorios en el porta-objetos del café (pieza prep_stand, centro en x = 0.88).
const STACK = new THREE.Vector3(0.88, TOP + 0.3, -0.02); // tubo de vasos
const EXTRAS = { lid: [0.79, 0.08], stirrer: [0.88, 0.08], sleeve: [0.97, 0.08] }; // charolitas de la base
const EXTRA_LABELS = { lid: 'TAPA', stirrer: 'PALITO', sleeve: 'PROTECTOR' };
const AREA = { x0: -1.4, x1: 1.38, z0: -0.2, z1: 0.32 }; // donde se puede mover algo arrastrado
const NOZZLE_X = { negro: -0.022, leche: 0.022 }; // dos boquillas (prep_coffee)
const SNAP = 0.09; // distancia para que el vaso encaje en la rejilla
const EXTRA_SNAP = 0.085; // distancia para que un accesorio caiga en el vaso
const EDGE = 0.06; // fracción de pantalla en los bordes que lleva el vaso al mostrador

/** Llenado: segundos de chorro completo para llegar al borde; tras soltar, sigue 1.3 s frenando. */
export const COFFEE_POUR = { fullSeconds: 2.6, runOn: 1.3, rampUp: 0.12 };
const COLORS = { negro: new THREE.Color(0x3b2112), leche: new THREE.Color(0xa0714c) };
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _plane = new THREE.Plane();

export class CoffeeStation {
  constructor({ game, checkout }) {
    this.game = game;
    this.checkout = checkout;
    this.root = checkout.backCounter;
    this.parts = this.root?.userData.prep?.coffee;
    this.cup = null; // { group, fill, negro, leche, lid, stirrer, sleeve, spilled }
    this.pour = { type: null, holding: false, flow: 0, f0: 0, t: 0 };
    this.drag = null; // { kind: 'cup'|'lid'|'stirrer'|'sleeve', mesh }
    this.carry = null; // { arrived, dropPending }
    this.hits = [];
    if (this.root && this.parts) this._build();
  }

  // ------------------------------------------------------------------ Piezas

  _build() {
    const g = new THREE.Group();
    g.name = 'CoffeeStation';
    this.root.add(g);
    this.group = g;
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hit = (kind, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
      m.position.set(x, y, z);
      m.userData.coffee = kind;
      g.add(m);
      this.hits.push(m);
      return m;
    };

    // Pila de vasos (boca abajo, encimados) sobre la cafetera.
    const cream = mat(0xf3ede0);
    for (let i = 0; i < 6; i++) {
      const c = cylinder({ rTop: 0.032, rBottom: 0.042, h: 0.11, seg: 10, material: cream, x: STACK.x, y: STACK.y - 0.07 + i * 0.022, z: STACK.z });
      g.add(c);
    }
    hit('cups', 0.13, 0.3, 0.13, STACK.x, STACK.y + 0.05, STACK.z);

    // Panel de botones al frente del cabezal: NEGRO (botón oscuro) y LECHE (botón crema).
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), crisp(new THREE.MeshBasicMaterial({ map: panelTexture(), toneMapped: false })));
    panel.position.set(MX - 0.02, TOP + 0.44, 0.1215);
    g.add(panel);
    this.buttons = {};
    [['negro', MX - 0.1, 0x2a1a10], ['leche', MX + 0.02, 0xe8d8bd]].forEach(([type, x, color]) => {
      const b = cylinder({ rTop: 0.02, h: 0.014, seg: 12, material: mat(color) });
      b.geometry.rotateX(Math.PI / 2);
      b.position.set(x, TOP + 0.455, 0.124);
      g.add(b);
      this.buttons[type] = b;
      hit(`btn-${type}`, 0.07, 0.07, 0.04, x, TOP + 0.44, 0.13);
    });

    // Accesorios a la derecha de la cafetera, bien acomodados, con su letrero.
    const lidMat = mat(0xfaf7f0);
    const sleeveMat = mat(0x8a5a3c);
    const [lx, lz] = EXTRAS.lid;
    for (let i = 0; i < 6; i++) g.add(cylinder({ rTop: 0.046, h: 0.008, seg: 10, material: lidMat, x: lx, y: TOP + i * 0.009, z: lz }));
    hit('lid', 0.1, 0.09, 0.1, lx, TOP + 0.04, lz);
    const [sx, sz] = EXTRAS.stirrer;
    g.add(cylinder({ rTop: 0.026, h: 0.08, seg: 10, material: mat(0x6b7480), x: sx, y: TOP, z: sz }));
    const stickMat = mat(0xd9b382);
    for (let i = 0; i < 7; i++) {
      const st = box({ w: 0.006, h: 0.14, d: 0.006, material: stickMat, x: sx + Math.cos(i * 2.1) * 0.012, y: TOP + 0.02, z: sz + Math.sin(i * 2.1) * 0.012, cast: false });
      st.rotation.set(Math.sin(i * 1.7) * 0.15, 0, Math.cos(i * 1.3) * 0.15);
      g.add(st);
    }
    hit('stirrer', 0.08, 0.18, 0.08, sx, TOP + 0.08, sz);
    const [vx, vz] = EXTRAS.sleeve;
    for (let i = 0; i < 4; i++) {
      const s = cylinder({ rTop: 0.043, rBottom: 0.04, h: 0.035, seg: 10, material: sleeveMat, x: vx, y: TOP + i * 0.012, z: vz });
      s.scale.y = 0.35;
      g.add(s);
    }
    hit('sleeve', 0.1, 0.07, 0.1, vx, TOP + 0.03, vz);
    for (const [kind, [x, z]] of Object.entries(EXTRAS)) {
      const label = labelPlane(EXTRA_LABELS[kind]);
      label.position.set(x, TOP + 0.012, z + 0.085);
      label.rotation.x = -Math.PI / 2 + 0.5;
      g.add(label);
    }

    // Charquito de café (si se derrama).
    this.puddle = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), new THREE.MeshStandardMaterial({ color: 0x3b2112, roughness: 0.15, transparent: true, opacity: 0.85 }));
    this.puddle.rotation.x = -Math.PI / 2;
    this.puddle.position.set(SLOT.x, SLOT.y - 0.005, SLOT.z);
    this.puddle.visible = false;
    g.add(this.puddle);
  }

  // ------------------------------------------------------------------ Estado

  /** Pedido de café que falta preparar (o null). */
  get order() {
    const c = this.checkout;
    if (c.phase !== 'bagging') return null;
    return c.orders.find((o) => o.state === 'waiting' && o.product.prep?.device === 'coffee') ?? null;
  }

  get active() {
    return !!this.order || !!this.carry;
  }

  /** Indicación para la interfaz según el paso en el que va. */
  hint(look) {
    const o = this.order;
    if (!o && !this.carry) return null;
    if (this.carry) return this.carry.arrived ? 'Suelta el café en el mostrador, del lado del cliente.' : 'Llevando el café al mostrador…';
    if (look !== 'coffee') return 'Voltea (A / D) al mueble de atrás y haz clic en la cafetera para acercarte.';
    if (!this.cup) return 'Arrastra un vaso de la pila (arriba de la cafetera) a la rejilla.';
    if (this.cup.fill < 0.05) return `Mantén presionado ${o.product.coffee === 'leche' ? 'LECHE (botón crema)' : 'NEGRO (botón oscuro)'}. Al soltar sigue saliendo un poco: suelta antes del borde.`;
    const missing = Object.entries(o.wants ?? {}).filter(([k, v]) => v && !this.cup[k]).map(([k]) => EXTRA_LABELS[k].toLowerCase());
    if (missing.length) return `Arrastra al vaso: ${missing.join(', ')}. Después lleva el vaso al borde de la pantalla.`;
    return 'Arrastra el vaso al borde izquierdo o derecho de la pantalla para llevarlo al mostrador.';
  }

  /** El cliente se fue o empieza otra venta: todo vuelve a su lugar. */
  reset() {
    this.game.views?.current?.focusStation?.(null);
    this.cup?.group.removeFromParent();
    this.drag?.mesh.removeFromParent();
    this.cup = null;
    this.drag = null;
    this.carry = null;
    this.pour = { type: null, holding: false, flow: 0, f0: 0, t: 0 };
    if (this.parts) this.parts.stream.visible = false;
    if (this.puddle) {
      this.puddle.visible = false;
      this.puddle.scale.setScalar(1);
    }
    for (const b of Object.values(this.buttons ?? {})) b.position.z = 0.124;
  }

  // ------------------------------------------------------------------ Mouse

  _pick(raycaster) {
    const list = this.cup && !this.carry ? [...this.hits, this.cup.group] : this.hits;
    let obj = raycaster.intersectObjects(list, true)[0]?.object ?? null;
    while (obj && !obj.userData.coffee && obj !== this.cup?.group) obj = obj.parent;
    if (!obj) return null;
    return obj === this.cup?.group ? 'cup' : obj.userData.coffee;
  }

  /** Cursor sobre la cafetera. */
  cursor(raycaster) {
    if (!this.order) return null;
    const kind = this._pick(raycaster);
    if (!kind) return null;
    return kind.startsWith('btn-') ? 'point' : 'grab';
  }

  /** Clic en la vista de la cafetera. Devuelve true si lo usó (empieza un arrastre o un botón). */
  down(raycaster) {
    if (!this.order) return false;
    const kind = this._pick(raycaster);
    if (!kind) return false;
    if (kind.startsWith('btn-')) return this._press(kind.slice(4));
    if (kind === 'cups') {
      if (this.cup) return this._toast('Ya hay un vaso en la cafetera.'), false;
      const group = createCoffeeCup({ lid: false, sleeve: false });
      group.userData.liquid.visible = false;
      this.group.add(group);
      this.cup = { group, fill: 0, negro: 0, leche: 0, lid: false, stirrer: false, sleeve: false, spilled: false, inSlot: false };
      group.position.copy(STACK);
      this.drag = { kind: 'cup', mesh: group };
      return true;
    }
    if (kind === 'cup') {
      if (this.pour.flow > 0.02) return this._toast('Espera a que deje de salir café.'), false;
      this.cup.inSlot = false;
      this.drag = { kind: 'cup', mesh: this.cup.group };
      return true;
    }
    // Accesorio: sale una copia que sigue al mouse.
    if (!this.cup?.inSlot) return this._toast('Primero pon un vaso en la cafetera.'), false;
    if (this.cup[kind]) return this._toast(`El vaso ya tiene ${EXTRA_LABELS[kind].toLowerCase()}.`), false;
    if (kind === 'lid' && this.cup.fill < 0.05) return this._toast('Primero sirve el café; la tapa va al final.'), false;
    const mesh = accessoryMesh(kind);
    mesh.position.set(EXTRAS[kind][0], TOP + 0.1, EXTRAS[kind][1]);
    this.group.add(mesh);
    this.drag = { kind, mesh };
    return true;
  }

  move(raycaster, e) {
    if (this.carry) return this._moveCarry(raycaster);
    if (!this.drag) return;
    // Arrastrar en un plano horizontal un poco arriba de la cubierta.
    const lift = this.drag.kind === 'cup' ? 0.06 : 0.17;
    const world = this.root.localToWorld(_v.set(0, TOP + lift, 0));
    _plane.set(new THREE.Vector3(0, 1, 0), -world.y);
    if (!raycaster.ray.intersectPlane(_plane, _v)) return;
    const local = this.root.worldToLocal(_v);
    const x = THREE.MathUtils.clamp(local.x, AREA.x0, AREA.x1);
    const z = THREE.MathUtils.clamp(local.z, AREA.z0, AREA.z1);
    this.drag.mesh.position.set(x, TOP + lift, z);
    // Vaso servido llevado al borde de la pantalla: voltea al mostrador.
    if (this.drag.kind === 'cup' && this.cup.fill > 0.02) {
      const r = this.game.renderer?.domElement?.getBoundingClientRect?.() ?? { left: 0, width: window.innerWidth };
      const fx = (e.clientX - r.left) / r.width;
      if (fx < EDGE || fx > 1 - EDGE) this._startCarry(fx < 0.5 ? -1 : 1);
    }
  }

  up(raycaster) {
    if (this.pour.holding) this._release();
    if (this.carry) {
      if (this.carry.arrived) this._serve(raycaster);
      else this.carry.dropPending = true;
      return;
    }
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const p = d.mesh.position;
    const near = Math.hypot(p.x - SLOT.x, p.z - SLOT.z);
    if (d.kind === 'cup') {
      if (near < SNAP || this.cup.fill > 0.02) {
        // Encaja en la rejilla (un vaso servido siempre regresa a la rejilla).
        p.copy(SLOT);
        this.cup.inSlot = true;
        SFX.click();
        this.game.views.current?.focusStation?.('coffee'); // feedback 2026-12-17: zoom mientras lo preparas
      } else {
        // Un vaso vacío soltado lejos regresa a la pila.
        d.mesh.removeFromParent();
        this.cup = null;
        this.game.views.current?.focusStation?.(null);
      }
      this.checkout._emit();
      return;
    }
    // Accesorio: cae en el vaso si quedó encima; si no, regresa a su lugar.
    d.mesh.removeFromParent();
    if (this.cup?.inSlot && near < EXTRA_SNAP) {
      this._apply(d.kind);
      SFX.click();
    }
    this.checkout._emit();
  }

  _toast(text) {
    this.game.hud?.notices?.toast(text);
  }

  // ------------------------------------------------------------------ Botón

  _press(type) {
    if (this.game.weather && !this.game.weather.requirePower('La cafetera')) return false; // Etapa 25: apagón
    if (this.cup?.lid) return this._toast('El vaso ya tiene tapa.'), false;
    if (this.pour.flow > 0.02 && this.pour.type !== type) return false; // espera a que termine el otro
    this.pour.type = type;
    this.pour.holding = true;
    this.buttons[type].position.z = 0.117; // se hunde
    this.game.events.emit('coffee:pour', { type });
    return true;
  }

  _release() {
    this.pour.holding = false;
    this.pour.f0 = this.pour.flow;
    this.pour.t = 0;
    for (const b of Object.values(this.buttons)) b.position.z = 0.124;
  }

  _apply(kind) {
    const cup = this.cup;
    cup[kind] = true;
    const g = cup.group;
    if (kind === 'lid') {
      g.userData.lid.visible = true;
      g.userData.liquid.visible = false;
    } else if (kind === 'sleeve') g.userData.sleeve.visible = true;
    else if (kind === 'stirrer') {
      const st = accessoryMesh('stirrer');
      st.position.set(0.018, 0.09, 0);
      st.rotation.z = -0.25;
      g.add(st);
    }
  }

  // ------------------------------------------------------------------ Llevar al mostrador

  _startCarry(dir) {
    if (this.carry) return;
    this.carry = { arrived: false, dropPending: false };
    this.drag = null;
    this.cup.inSlot = false;
    // El vaso pasa al mundo: lo lleva "en la mano" frente a la cámara mientras voltea.
    this.game.world.scene.attach(this.cup.group);
    this.cup.group.quaternion.identity();
    this.game.views.current?.carryToCounter?.(dir);
    this.checkout._emit();
  }

  _moveCarry(raycaster) {
    if (!this.carry.arrived) return;
    if (raycaster.ray.intersectPlane(this.checkout.dragPlane(), _v)) {
      const local = this.checkout.counterPoint(_v);
      this.cup.group.position.copy(this.checkout.counter.localToWorld(local));
    }
  }

  _serve(raycaster) {
    let local = null;
    if (raycaster && raycaster.ray.intersectPlane(this.checkout.dragPlane(), _v)) local = this.checkout.counterPoint(_v);
    const cup = this.cup;
    this.cup = null;
    this.carry = null;
    this.checkout.serveCoffee(cup, local);
  }

  // ------------------------------------------------------------------ Bucle

  update(dt) {
    if (!this.parts) return;
    this._updatePour(dt);
    if (this.carry && this.cup) {
      const view = this.game.views.current;
      const rig = this.game.cameraRig;
      if (!this.carry.arrived) {
        // En la mano, abajo a la derecha de la vista.
        const cam = rig.camera;
        this.cup.group.position.copy(cam.localToWorld(_v.set(0.16, -0.2, -0.55)));
        if (view?.id === 'cashier' && view.activeLook.id === 'counter' && !rig.isMoving) {
          this.carry.arrived = true;
          this.cup.group.position.copy(this.checkout.counter.localToWorld(this.checkout.counterPoint(null)));
          this.checkout._emit();
          if (this.carry.dropPending) this._serve(null);
        }
      }
      if (view?.id !== 'cashier' && this.carry) this.reset(); // salió de la caja con el vaso
    }
  }

  _updatePour(dt) {
    const p = this.pour;
    const P = COFFEE_POUR;
    if (p.holding) p.flow = Math.min(1, p.flow + dt / P.rampUp);
    else if (p.flow > 0) {
      // Sigue saliendo ~1.3 s, cada vez más lento.
      p.t += dt;
      p.flow = p.f0 * Math.max(0, 1 - p.t / P.runOn) ** 1.5;
      if (p.flow < 0.01) p.flow = 0;
    }
    const s = this.parts.stream;
    const cup = this.cup;
    if (p.flow <= 0) {
      s.visible = false;
      return;
    }
    const catching = cup?.inSlot && !cup.lid;
    if (catching) {
      const add = (p.flow * dt) / P.fullSeconds;
      cup.fill += add;
      cup[p.type] += add;
      if (cup.fill > 1) {
        // Etapa 19: se ve cómo se derrama: escurre por el vaso y el charco crece.
        cup.spilled = true;
        cup.fill = Math.min(cup.fill, 1.04);
        this.puddle.visible = true;
        this.puddle.scale.setScalar(Math.min(2.6, this.puddle.scale.x + dt * 1.1));
        if (!cup.drip) {
          cup.drip = box({ w: 0.014, h: 0.1, d: 0.006, material: new THREE.MeshStandardMaterial({ color: COLORS[p.type], roughness: 0.1 }), x: 0.04, y: 0.005, cast: false });
          cup.drip.rotation.z = 0.15;
          cup.group.add(cup.drip);
        }
      }
      this._drawLiquid();
    }
    // Chorro: de la boquilla a la superficie del café (o a la rejilla si no hay vaso).
    const surface = catching ? SLOT.y + 0.012 + Math.min(1, cup.fill) * 0.094 : SLOT.y;
    s.visible = true;
    s.position.x = MX + NOZZLE_X[p.type];
    s.scale.y = NOZZLE_Y - surface;
    s.scale.x = s.scale.z = 0.4 + p.flow * 0.8;
    s.material.color.copy(COLORS[p.type]);
    this.checkout.prep?._emitSteam(_v.copy(SLOT).setY(surface), 0.8 * p.flow, dt);
    this._emitT = (this._emitT ?? 0) + dt;
    if (this._emitT > 0.2) {
      this._emitT = 0;
      this.checkout._emit();
    }
  }

  _drawLiquid() {
    const cup = this.cup;
    const liquid = cup.group.userData.liquid;
    const f = Math.min(1, cup.fill);
    liquid.visible = f > 0.01 && !cup.lid;
    liquid.position.y = 0.012 + f * 0.094;
    const r = 0.8 + f * 0.2;
    liquid.scale.set(r, 1, r);
    const milk = cup.leche / Math.max(1e-6, cup.negro + cup.leche);
    liquid.material.color.copy(_c.copy(COLORS.negro).lerp(COLORS.leche, milk));
  }
}

// ------------------------------------------------------------------ Calificación

/**
 * Revisa el café contra lo que pidió el cliente.
 * @returns {{ issues: string[], refused: boolean, text: string, mood: string }}
 */
export function gradeCoffee(cup, order) {
  const issues = [];
  const lines = [];
  const fill = cup.fill;
  if (fill < 0.3) {
    return { issues: ['tooLittle'], refused: true, mood: 'angry', text: '¿¡Esto es un café!? Casi no tiene nada. Así no te lo pago.' };
  }
  if (fill < 0.65) { issues.push('little'); lines.push('Le falta café al vaso…'); }
  else if (cup.spilled || fill > 0.93) { issues.push('tooFull'); lines.push(cup.spilled ? '¡Se derramó, está todo pegajoso!' : 'Está hasta el borde, me voy a quemar.'); }
  const want = order.product.coffee ?? 'negro';
  const total = cup.negro + cup.leche;
  const got = cup.leche > cup.negro ? 'leche' : 'negro';
  if (got !== want) { issues.push('wrongType'); lines.push(want === 'leche' ? 'Yo pedí café con leche, no negro.' : 'Lo pedí negro, sin leche.'); }
  else if (Math.min(cup.negro, cup.leche) / total > 0.2) { issues.push('mixed'); lines.push('Sabe raro… ¿le mezclaste?'); }
  const wants = order.wants ?? {};
  if (wants.lid && !cup.lid) { issues.push('noLid'); lines.push('¿Y la tapa? Se me va a tirar.'); }
  if (wants.stirrer && !cup.stirrer) { issues.push('noStirrer'); lines.push('Te faltó el palito.'); }
  if (wants.sleeve && !cup.sleeve) { issues.push('noSleeve'); lines.push('Sin protector me quemo la mano.'); }
  if (!issues.length) return { issues, refused: false, mood: 'happy', text: '¡Qué buen café, justo como lo pedí!' };
  const mood = issues.includes('noLid') || issues.length >= 3 ? 'angry' : 'sad';
  return { issues, refused: false, mood, text: lines.slice(0, 2).join(' ') };
}

/** "café con leche con tapa y palito" */
export function describeCoffee(order) {
  const extras = Object.entries(order.wants ?? {}).filter(([, v]) => v).map(([k]) => ({ lid: 'tapa', stirrer: 'palito', sleeve: 'protector' })[k]);
  const name = order.product.name.toLowerCase();
  if (!extras.length) return `un ${name} sin nada`;
  const list = extras.length > 1 ? `${extras.slice(0, -1).join(', ')} y ${extras.at(-1)}` : extras[0];
  return `un ${name} con ${list}`;
}

// ------------------------------------------------------------------ Mallas

function accessoryMesh(kind) {
  if (kind === 'lid') return cylinder({ rTop: 0.046, h: 0.012, seg: 10, color: 0xfaf7f0 });
  if (kind === 'sleeve') {
    const s = cylinder({ rTop: 0.043, rBottom: 0.04, h: 0.035, seg: 10, color: 0x8a5a3c });
    return s;
  }
  const stick = box({ w: 0.006, h: 0.14, d: 0.006, color: 0xd9b382, cast: false });
  return stick;
}

function panelTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 84;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b3037';
  ctx.fillRect(0, 0, 256, 84);
  ctx.fillStyle = '#f4efe4';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Centros de los botones: x = (bx - (MX - 0.02 - 0.15)) / 0.3 * 256
  const px = (bx) => ((bx - (MX - 0.17)) / 0.3) * 256;
  ctx.fillText('NEGRO', px(MX - 0.1), 70);
  ctx.fillText('LECHE', px(MX + 0.02), 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function labelPlane(text) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 40;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 128, 40);
  ctx.fillStyle = '#2f3a45';
  ctx.font = `900 ${text.length > 6 ? 19 : 24}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 21);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.028), crisp(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
}
