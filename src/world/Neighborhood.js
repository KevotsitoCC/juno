import * as THREE from 'three';
import { box, freeze } from './meshUtils.js';
import { mat } from './materials.js';
import { surface, meterBox } from './surfaces.js';
import { CityKit } from './CityKit.js';

/**
 * Fondo de la colonia (Etapa 12): otras tiendas alrededor de JUNO.
 * Sigue el plan de progresión ("comprar otras tiendas en otras zonas"): la calle tiene
 * negocios vecinos de barrio y, al fondo, los edificios del centro. Uno de los locales
 * está "EN VENTA": es el primer guiño a las tiendas que se podrán comprar más adelante.
 *
 * Todo es procedural y barato: cajas con la textura de aplanado, letreros y toldos de canvas,
 * y ventanas con un material compartido que se ilumina de noche (setNight).
 */

/** Locales: x, z = centro · w, d, h = medidas · face: +1 mira a +Z, -1 a -Z · color de pared · toldo. */
const SHOPS = [
  // Enfrente, del otro lado de la calle (miran hacia JUNO).
  { x: -22, z: 24.2, w: 7, d: 6, h: 4.4, face: -1, wall: 0xe8c27a, trim: 0x8a5a3c, sign: 'PANADERÍA', sub: 'La Espiga', awning: ['#c0392b', '#f4efe4'] },
  { x: -14.2, z: 24.2, w: 7.4, d: 6, h: 3.8, face: -1, wall: 0x9fc9a8, trim: 0x2f6b4f, sign: 'FARMACIA', sub: 'del Barrio', awning: ['#2f6b4f', '#f4efe4'] },
  { x: -6.4, z: 24.2, w: 6.6, d: 6, h: 4.0, face: -1, wall: 0xf1e3c8, trim: 0x8a6d3b, sign: 'TORTILLERÍA', sub: 'Doña Lupe', awning: ['#e0a526', '#fff6dc'] },
  { x: 1, z: 24.2, w: 7, d: 6, h: 4.6, face: -1, wall: 0xc9d6e2, trim: 0x46607a, sign: 'EN VENTA', sub: 'Próximamente: otra tienda JUNO', forSale: true },
  { x: 8.6, z: 24.2, w: 7, d: 6, h: 3.9, face: -1, wall: 0xe7a98f, trim: 0x8c3b2a, sign: 'PAPELERÍA', sub: 'El Lápiz', awning: ['#2d6fb3', '#f4efe4'] },
  { x: 16.4, z: 24.2, w: 7.4, d: 6, h: 4.3, face: -1, wall: 0xd9d2c3, trim: 0x4a4f57, sign: 'FERRETERÍA', sub: 'El Tornillo', awning: ['#4a4f57', '#f6c344'] },
  { x: 24, z: 24.2, w: 6.4, d: 6, h: 3.7, face: -1, wall: 0xb7a6d6, trim: 0x5b4a86, sign: 'ESTÉTICA', sub: 'Bella', awning: ['#8e5bb5', '#f4efe4'] },
  // A los lados de JUNO (miran a la banqueta).
  { x: -19.5, z: -0.5, w: 6.4, d: 7, h: 4.6, face: 1, wall: 0xe9d8a6, trim: 0x7a5c2e, sign: 'FONDA', sub: 'Comida corrida', awning: ['#2e8b57', '#f4efe4'] },
  { x: 20, z: -0.5, w: 6.6, d: 7, h: 4.0, face: 1, wall: 0xa9c4d8, trim: 0x355a7a, sign: 'LAVANDERÍA', sub: 'Burbujas', awning: ['#3a86c8', '#ffffff'] },
];

/**
 * Edificios del fondo hechos en Blender (Etapa 14, tools/blender/city_kit.py): kit = nombre de la pieza.
 * Dejan un hueco alrededor de x = -11 para que se vea el Arco de Tijuana.
 */
const KIT_SKYLINE = [
  { kit: 'bldg_0', x: -33, z: -37, s: 0.85, ry: 0.18 },
  { kit: 'bldg_3', x: -23, z: -43, s: 0.8, ry: 0.06 },
  { kit: 'bldg_2', x: -1.5, z: -35, s: 0.85, ry: -0.05 },
  { kit: 'bldg_1', x: 8.5, z: -41, s: 0.8, ry: 0 },
  { kit: 'bldg_5', x: 18.5, z: -35.5, s: 0.85, ry: -0.08 },
  { kit: 'bldg_4', x: 29, z: -41, s: 0.8, ry: -0.2 },
  { kit: 'bldg_3', x: 41, z: -36, s: 0.75, ry: -0.35 },
];

/**
 * Más ciudad alrededor (Etapa 14, segunda vuelta): anillo de edificios más lejos, todos mirando hacia la tienda
 * (los del kit no tienen cara trasera). Con el mundo curvo se van hundiendo en el horizonte.
 * [x, z, escala]; el modelo se escoge en orden.
 */
const KIT_RING = [
  // atrás, segunda fila
  [-52, -62, 1], [-38, -68, 0.95], [-25, -60, 1.05], [-2, -66, 1], [12, -60, 0.95], [27, -66, 1.05], [43, -60, 1],
  // costados
  [-50, -30, 0.95], [-56, -10, 1], [-48, 12, 0.9], [52, -28, 1], [57, -6, 0.95], [49, 14, 0.9],
  // detrás de los locales de enfrente (se ven por las ventanas desde la caja)
  [-34, 40, 0.9], [-19, 44, 1], [-5, 39, 0.85], [9, 45, 1], [23, 40, 0.9], [37, 45, 0.95],
];
const KIT_NAMES = ['bldg_1', 'bldg_4', 'bldg_0', 'bldg_5', 'bldg_3', 'bldg_2'];

/** Piezas en las azoteas de los locales vecinos: [pieza, x relativo (0-1 del ancho), z relativo]. */
const ROOF_DRESSING = [
  [['roof_tinaco', 0.25, -0.2], ['roof_rebar', 0.85, 0.3]],
  [['roof_dish', 0.7, 0.1]],
  [['roof_tinaco', 0.7, -0.1], ['roof_rebar', 0.1, 0.35], ['roof_rebar', 0.9, 0.35]],
  [['roof_rebar', 0.15, 0.3], ['roof_rebar', 0.85, 0.3]],
  [['roof_tinaco', 0.3, 0], ['roof_dish', 0.8, 0.25]],
  [['roof_tinaco', 0.75, -0.15]],
  [['roof_dish', 0.3, 0.2], ['roof_rebar', 0.9, 0.3]],
  [['roof_tinaco', 0.5, -0.2]],
  [['roof_tinaco', 0.35, -0.1], ['roof_dish', 0.8, 0.2]],
];

/** Edificios procedurales del centro (respaldo si el kit no carga). */
const SKYLINE = [
  { x: -30, z: -36, w: 9, d: 7, h: 6, wall: 0xb8b2a6 },
  { x: -17, z: -40, w: 8, d: 7, h: 8, wall: 0x9aa7b4 },
  { x: -5, z: -34, w: 7, d: 6, h: 5, wall: 0xcdb79a },
  { x: 8, z: -42, w: 10, d: 8, h: 9, wall: 0x8f9cab },
  { x: 21, z: -36, w: 8, d: 7, h: 6.5, wall: 0xc2b6a3 },
  { x: 33, z: -40, w: 8, d: 7, h: 5.5, wall: 0xa7a19a },
];

export class Neighborhood {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Neighborhood';
    // Ventanas: un solo material para todas; de noche brillan.
    this.windowMat = new THREE.MeshStandardMaterial({ color: 0x5c7486, roughness: 0.25, metalness: 0.1, emissive: 0xffd896, emissiveIntensity: 0 });
    this.towerMat = new THREE.MeshStandardMaterial({ map: towerTexture(), emissive: 0xffffff, emissiveMap: towerTexture(true), emissiveIntensity: 0, roughness: 0.8 });
    this.signs = [];
    this._shopGroups = [];
    this.towers = new THREE.Group();
    this.group.add(this.towers);
    SHOPS.forEach((s) => this._shop(s));
    SKYLINE.forEach((s) => this._tower(s));
    freeze(this.group);
    CityKit.ready.then((ok) => ok && this._useKit());
  }

  /** Cambia los edificios del centro por los del kit y viste las azoteas de los locales. */
  _useKit() {
    this.group.remove(this.towers);
    for (const b of KIT_SKYLINE) {
      const m = CityKit.clone(b.kit);
      if (!m) continue;
      m.position.set(b.x, 0, b.z);
      m.rotation.y = b.ry;
      m.scale.setScalar(b.s);
      this.group.add(m);
      m.updateMatrixWorld(true);
      m.traverse((o) => (o.matrixAutoUpdate = false));
    }
    KIT_RING.forEach(([x, z, sc], i) => {
      const m = CityKit.clone(KIT_NAMES[i % KIT_NAMES.length]);
      if (!m) return;
      m.position.set(x, 0, z);
      m.rotation.y = Math.atan2(-x, 4 - z) + ((i * 0.37) % 0.3) - 0.15; // mira a la tienda, un poco chueco
      m.scale.setScalar(sc);
      this.group.add(m);
      m.updateMatrixWorld(true);
      m.traverse((o) => (o.matrixAutoUpdate = false));
    });
    this._shopGroups.forEach(({ g, s }, i) => {
      for (const [name, u, v] of ROOF_DRESSING[i % ROOF_DRESSING.length]) {
        const piece = CityKit.clone(name);
        if (!piece) continue;
        piece.position.set((u - 0.5) * (s.w - 0.6), s.h + 0.25, v * s.d);
        piece.rotation.y = (i * 1.7 + u * 3) % 0.6 - 0.3;
        g.add(piece);
        piece.updateMatrixWorld(true);
        piece.traverse((o) => (o.matrixAutoUpdate = false));
      }
    });
  }

  /** 0 = día · 1 = noche: se encienden ventanas y letreros de los vecinos. */
  setNight(n) {
    this.windowMat.emissiveIntensity = n * 0.9;
    for (const m of this._towers ?? []) m.emissiveIntensity = n * 0.55; // cada torre tiene su tono
    for (const m of this.signs) m.emissiveIntensity = 0.1 + n * 0.6;
    CityKit.setNight(n);
  }

  _shop(s) {
    const g = new THREE.Group();
    const { w, d, h } = s;
    const wall = surface('plaster', s.wall);
    const trim = mat(s.trim);
    g.add(meterBox({ w, h, d, material: wall }));
    // Pretil y cornisa
    g.add(meterBox({ w: w + 0.2, h: 0.25, d: d + 0.2, material: surface('concrete', 0xd8d3c8), y: h, cast: false }));
    g.add(box({ w: w + 0.06, h: 0.3, d: 0.08, material: trim, y: 0, z: d / 2 + 0.03, cast: false })); // zoclo
    // Cortina metálica o puerta y vitrina
    const front = d / 2 + 0.02;
    if (s.forSale) {
      const shutter = mat(0x9ea6ae);
      g.add(box({ w: w - 1.2, h: 2.6, d: 0.06, material: shutter, y: 0.3, z: front, cast: false }));
      for (let y = 0.5; y < 2.9; y += 0.22) g.add(box({ w: w - 1.2, h: 0.02, d: 0.07, material: mat(0x7d858c), y, z: front + 0.005, cast: false }));
    } else {
      g.add(box({ w: 1.3, h: 2.3, d: 0.06, material: mat(0x3a3f45), x: -w / 2 + 1.3, y: 0.3, z: front, cast: false })); // puerta
      g.add(box({ w: w - 3.2, h: 1.6, d: 0.06, material: this.windowMat, x: 0.8, y: 0.9, z: front, cast: false })); // vitrina
      g.add(box({ w: w - 3.0, h: 0.08, d: 0.1, material: trim, x: 0.8, y: 2.5, z: front, cast: false }));
    }
    // Ventanas del piso de arriba (si es alto)
    if (h > 4.2) {
      for (const x of [-w / 4, w / 4]) g.add(box({ w: 1.1, h: 0.7, d: 0.05, material: this.windowMat, x, y: h - 1.15, z: front, cast: false }));
    }
    // Toldo de rayas inclinado
    if (s.awning) {
      const aw = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.04, 1.1), new THREE.MeshStandardMaterial({ map: stripeTexture(s.awning), roughness: 0.9 }));
      aw.position.set(0, 2.85, front + 0.5);
      aw.rotation.x = 0.38;
      aw.castShadow = true;
      g.add(aw);
    }
    // Letrero
    const signMat = new THREE.MeshStandardMaterial({ map: signTexture(s), emissive: 0xffffff, roughness: 0.7, emissiveIntensity: 0.1 });
    signMat.emissiveMap = signMat.map;
    this.signs.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 0.8, 5.2), 0.9), signMat);
    sign.position.set(0, s.forSale ? 3.4 : 3.45, front + 0.03);
    g.add(sign);

    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.face > 0 ? 0 : Math.PI;
    g.traverse((o) => o.isMesh && (o.receiveShadow = true));
    this.group.add(g);
    this._shopGroups.push({ g, s });
  }

  _tower(s) {
    const geo = new THREE.BoxGeometry(s.w, s.h, s.d).translate(0, s.h / 2, 0);
    // UV en metros para que las ventanas tengan el mismo tamaño en todos los edificios.
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(nrm.getX(i));
      const ny = Math.abs(nrm.getY(i));
      const u = nx > 0.5 ? pos.getZ(i) : pos.getX(i);
      uv.setXY(i, ny > 0.5 ? 0 : u / 4, ny > 0.5 ? 0 : pos.getY(i) / 4);
    }
    const tint = this.towerMat.clone();
    tint.color.setHex(s.wall);
    this._towers ??= [];
    this._towers.push(tint);
    const m = new THREE.Mesh(geo, tint);
    m.position.set(s.x, 0, s.z);
    m.castShadow = false;
    this.towers.add(m);
    this.towers.add(meterBox({ w: s.w + 0.2, h: 0.3, d: s.d + 0.2, material: surface('concrete', 0xc9c4ba), x: s.x, y: s.h, z: s.z, cast: false }));
    // Tinaco en la azotea
    this.towers.add(box({ w: 1.0, h: 1.1, d: 1.0, color: 0x2f3a45, x: s.x + s.w / 4, y: s.h + 0.3, z: s.z, cast: false }));
  }
}

// ------------------------------------------------------------------ Texturas

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function signTexture(s) {
  return canvasTexture(512, 96, (ctx, w, h) => {
    ctx.fillStyle = s.forSale ? '#fffaf0' : `#${s.trim.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = s.forSale ? '#c0392b' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = s.forSale ? '#c0392b' : '#fffaf0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText(s.sign, w / 2, 38);
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillStyle = s.forSale ? '#2f3a45' : 'rgba(255,250,240,0.85)';
    ctx.fillText(s.sub, w / 2, 74);
  });
}

function stripeTexture([a, b]) {
  return canvasTexture(128, 16, (ctx, w, h) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? b : a;
      ctx.fillRect(i * 16, 0, 16, h);
    }
  });
}

/** Fachada de edificio: ventanas en cuadrícula (4 m por repetición). emissive = solo ventanas, algunas apagadas. */
function towerTexture(emissive = false) {
  const tex = canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = emissive ? '#000000' : '#ffffff';
    ctx.fillRect(0, 0, 64, 64);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const lit = r === 0 && c === 1; // pocas ventanas encendidas de noche
        ctx.fillStyle = emissive ? (lit ? '#ffd896' : '#000000') : '#5c7486';
        ctx.fillRect(6 + c * 32, 8 + r * 32, 20, 16);
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
