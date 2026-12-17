import * as THREE from 'three';
import { PALETTE, mat, glassMaterial } from '../materials.js';
import { box, cylinder, facetColors } from '../meshUtils.js';
import { fillRows } from './productFill.js';
import { Assets } from './Assets.js';
import { surfaceBox } from '../surfaces.js';

/** Caja de aparato con textura de plástico gastado (si cargó). */
const pbox = (o) => surfaceBox('plastic', o) ?? box(o);

/**
 * Si el kit de muebles (store_kit.glb) cargó, cada mueble usa su pieza con texturas
 * y aquí solo se agrega lo que el juego necesita (productos, vidrios).
 * Si no cargó, se construye el modelo provisional con cajas de color.
 */
/** Cuánto se recorre el escritorio a la izquierda dentro de su celda (m). */
const DESK_SHIFT = -0.22;
/** El carrito va pegado a la pared del fondo y hacia la compu: así el mueble de atrás no lo tapa desde la caja. */
const CART_SHIFT = { x: -0.24, z: -0.2 };

function kit(name) {
  return Assets.kitPiece(name);
}

/**
 * Modelos PROVISIONALES hechos con geometría simple.
 * Convención (la misma que deben seguir los GLB de Blender):
 *  - 1 unidad = 1 metro, base apoyada en y = 0.
 *  - Centrado en su huella (footprint) y con el FRENTE mirando a +Z.
 */

const PRODUCT_COLORS = [PALETTE.red, PALETTE.yellow, PALETTE.orange, PALETTE.blue, PALETTE.green, PALETTE.purple, PALETTE.cream];

/** Productos de relleno en un solo InstancedMesh (1 draw call por mueble). */
function productInstances(slots, size, colors = PRODUCT_COLORS, seed = 1) {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const mesh = new THREE.InstancedMesh(geo, mat(0xffffff), slots.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  slots.forEach(([x, y, z], i) => {
    m.makeTranslation(x, y + size[1] / 2, z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setHex(colors[(i * 3 + Math.floor(i / 4) + seed) % colors.length]));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Mostrador del cajero con caja registradora. Frente (cliente) en +Z. */
export function createCounter() {
  const g = new THREE.Group();
  const piece = kit('counter');
  if (piece) return g.add(piece);
  g.add(box({ w: 2.9, h: 0.95, d: 0.8, color: PALETTE.counter }));
  g.add(box({ w: 2.9, h: 0.08, d: 0.05, color: PALETTE.cream, y: 0.55, z: 0.41, cast: false }));
  g.add(box({ w: 3.0, h: 0.06, d: 0.92, color: PALETTE.counterTop, y: 0.95 }));
  // Caja registradora
  const reg = new THREE.Group();
  reg.add(box({ w: 0.5, h: 0.14, d: 0.42, color: PALETTE.register }));
  reg.add(box({ w: 0.36, h: 0.06, d: 0.2, color: PALETTE.metal, y: 0.14, z: 0.05 }));
  const screen = box({ w: 0.36, h: 0.24, d: 0.04, color: PALETTE.screen, x: 0.16, y: 0.3, z: -0.12 });
  screen.rotation.set(-0.12, 0.25, 0, 'YXZ');
  reg.add(screen, box({ w: 0.035, h: 0.19, d: 0.035, color: PALETTE.register, x: 0.16, y: 0.16, z: -0.16 }));
  // Teclado y pantalla hacia el cajero (-Z); el cliente ve la parte de atrás.
  reg.rotation.y = Math.PI + 0.6; // girada hacia el cajero (se ve desde la vista del mostrador)
  // A la izquierda del cajero: deja libre el centro para cobrar (bolsa, charola, productos).
  reg.position.set(0.68, 1.01, -0.2);
  g.add(reg);
  // Bolsas de papel apiladas
  g.add(box({ w: 0.32, h: 0.06, d: 0.22, color: 0xd9b382, x: -1.18, y: 1.01, z: -0.2 }));
  return g;
}

/**
 * Mueble detrás del cajero (se ve al girar): microondas, cafetera y garrafón de agua caliente.
 * Frente en +Z (mirando al cajero).
 */
export function createBackCounter() {
  const g = new THREE.Group();
  const W = 2.9;
  const piece = kit('back_counter');
  if (piece) g.add(piece);
  else {
    // Gabinete con puertas
    g.add(box({ w: W, h: 0.9, d: 0.65, color: PALETTE.blue, z: -0.03 }));
    [-0.97, 0, 0.97].forEach((x) => {
      g.add(box({ w: 0.92, h: 0.75, d: 0.02, color: 0x3d78b8, x, y: 0.08, z: 0.305, cast: false }));
      g.add(box({ w: 0.2, h: 0.04, d: 0.04, color: PALETTE.metal, x, y: 0.72, z: 0.33 }));
    });
    g.add(box({ w: W + 0.05, h: 0.06, d: 0.75, color: PALETTE.counterTop, y: 0.9 }));
    // Azulejo de fondo
    g.add(box({ w: W, h: 0.8, d: 0.04, color: PALETTE.tileGreen, y: 0.96, z: -0.35 }));
  }
  const top = 0.96;
  // Etapa 19: cuerpos de los aparatos hechos en Blender (texturas, rejillas, cables). Si no hay kit, cajas simples.
  // Etapa 20: cada aparato va en su propio grupo para esconderlo hasta que lo compres (Progress).
  const device = (name) => {
    const d = new THREE.Group();
    d.name = `Device_${name}`;
    g.add(d);
    return d;
  };
  const groups = { microwave: device('microwave'), coffee: device('coffee'), water: device('water') };
  const body = (name, x, into) => {
    const m = kit(name);
    if (m) {
      m.position.set(x, top, 0);
      into.add(m);
    }
    return !!m;
  };
  g.userData.prep = {
    microwave: createMicrowave(groups.microwave, top, body('prep_microwave', -0.6, groups.microwave)),
    coffee: createCoffeeMaker(groups.coffee, top, body('prep_coffee', 0.55, groups.coffee)),
    water: createWaterDispenser(groups.water, top, body('prep_water', 1.18, groups.water)),
  };
  g.userData.prep.stand = body('prep_stand', 0.88, groups.coffee);
  g.userData.prep.groups = groups;
  return g;
}

/** Luz indicadora con material propio (se enciende y cambia de color al preparar). */
function indicator(color) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.15, flatShading: true });
}

/** Chorro (café o agua): cilindro de 1 m que cuelga hacia abajo; se escala en Y. */
function stream(color, opacity = 1) {
  const geo = new THREE.CylinderGeometry(0.007, 0.007, 1, 6).translate(0, -0.5, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity }));
  mesh.visible = false;
  return mesh;
}

/**
 * Microondas con hueco, puerta con bisagra (izquierda), plato giratorio y pantalla.
 * Las piezas animadas quedan en el objeto devuelto (las usa cashier/PrepStation.js).
 */
function createMicrowave(g, top, hasBody = false) {
  const x = -0.6;
  const cream = PALETTE.cream;
  // Interior con material propio: brilla cuando está encendido.
  const inner = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, emissive: 0xffe2a0, emissiveIntensity: 0, flatShading: true });
  if (!hasBody) {
    g.add(pbox({ w: 0.66, h: 0.03, d: 0.44, color: cream, x, y: top, z: -0.05 }));
    g.add(pbox({ w: 0.66, h: 0.05, d: 0.44, color: cream, x, y: top + 0.35, z: -0.05 }));
    g.add(pbox({ w: 0.03, h: 0.32, d: 0.44, color: cream, x: x - 0.315, y: top + 0.03, z: -0.05 }));
  }
  g.add(pbox({ w: 0.46, h: 0.32, d: 0.03, material: inner, x: x - 0.07, y: top + 0.03, z: -0.255 }));
  g.add(pbox({ w: 0.46, h: 0.005, d: 0.4, material: inner, x: x - 0.07, y: top + 0.03, z: -0.04, cast: false }));
  // Bloque de controles (derecha)
  if (!hasBody) {
    g.add(pbox({ w: 0.17, h: 0.32, d: 0.44, color: cream, x: x + 0.245, y: top + 0.03, z: -0.05 }));
    g.add(pbox({ w: 0.15, h: 0.3, d: 0.01, color: PALETTE.metal, x: x + 0.245, y: top + 0.04, z: 0.172, cast: false }));
  }
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      g.add(pbox({ w: 0.03, h: 0.02, d: 0.01, color: 0x6b7480, x: x + 0.205 + c * 0.04, y: top + 0.07 + r * 0.04, z: 0.18, cast: false }));
    }
  }
  // Pantalla (canvas): cuenta regresiva y "LISTO".
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 40;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), new THREE.MeshBasicMaterial({ map: texture }));
  display.position.set(x + 0.245, top + 0.28, 0.179);
  g.add(display);
  // Plato giratorio (el calentable va encima)
  const plate = new THREE.Group();
  plate.position.set(x - 0.07, top + 0.035, -0.04);
  plate.add(cylinder({ rTop: 0.15, h: 0.01, seg: 14, color: 0xf4f2ec, cast: false }));
  g.add(plate);
  // Puerta: bisagra en el borde izquierdo
  const door = new THREE.Group();
  door.position.set(x - 0.33, top, 0.172);
  door.add(pbox({ w: 0.49, h: 0.4, d: 0.025, color: cream, x: 0.245 }));
  door.add(pbox({ w: 0.36, h: 0.25, d: 0.01, material: glassDark, x: 0.23, y: 0.075, z: 0.014, cast: false }));
  door.add(pbox({ w: 0.03, h: 0.26, d: 0.03, color: PALETTE.metal, x: 0.45, y: 0.07, z: 0.025 }));
  g.add(door);
  return { door, plate, inner, display: { canvas, texture }, mouth: new THREE.Vector3(x - 0.07, top + 0.12, 0.3) };
}

const glassDark = new THREE.MeshStandardMaterial({ color: 0x24303a, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.45, depthWrite: false });

/** Cafetera: columna, cabezal con boquilla, rejilla y luz. */
function createCoffeeMaker(g, top, hasBody = false) {
  const x = 0.55;
  const dark = PALETTE.register;
  if (!hasBody) {
    g.add(pbox({ w: 0.36, h: 0.04, d: 0.34, color: dark, x, y: top, z: -0.05 }));
    g.add(pbox({ w: 0.36, h: 0.5, d: 0.16, color: dark, x, y: top, z: -0.14 }));
    g.add(pbox({ w: 0.36, h: 0.12, d: 0.34, color: dark, x, y: top + 0.38, z: -0.05 }));
    g.add(pbox({ w: 0.22, h: 0.01, d: 0.14, color: PALETTE.metal, x, y: top + 0.04, z: 0.04, cast: false }));
    g.add(cylinder({ rTop: 0.02, rBottom: 0.014, h: 0.035, seg: 8, color: PALETTE.metal, x, y: top + 0.345, z: 0.05 }));
  }
  const light = indicator(PALETTE.red);
  g.add(pbox({ w: 0.05, h: 0.03, d: 0.01, material: light, x: x + 0.11, y: top + 0.43, z: 0.125, cast: false }));
  const s = stream(0x5a3520);
  s.position.set(x, top + 0.345, 0.05);
  g.add(s);
  return { light, stream: s, slot: new THREE.Vector3(x, top + 0.05, 0.05), streamTo: top + 0.16 };
}

/** Despachador de agua caliente con garrafón arriba y llave al frente. */
function createWaterDispenser(g, top, hasBody = false) {
  const x = 1.18;
  if (!hasBody) {
    g.add(pbox({ w: 0.3, h: 0.46, d: 0.3, color: PALETTE.cream, x, y: top, z: -0.08 }));
    g.add(pbox({ w: 0.2, h: 0.02, d: 0.1, color: PALETTE.metal, x, y: top, z: 0.12, cast: false }));
    g.add(pbox({ w: 0.04, h: 0.05, d: 0.07, color: PALETTE.red, x, y: top + 0.28, z: 0.1 }));
  }
  // Etapa 19: switch rojo (se prende = sale agua; clic otra vez = se corta). Lo mueve ServiceStation.
  const switchMat = indicator(0xd23c2c);
  const sw = new THREE.Group();
  sw.position.set(x + 0.1, top + 0.3, 0.075);
  sw.add(pbox({ w: 0.05, h: 0.06, d: 0.012, color: 0x2f3a45, cast: false }));
  const rocker = pbox({ w: 0.036, h: 0.044, d: 0.02, material: switchMat, y: 0.008, z: 0.012, cast: false });
  sw.add(rocker);
  g.add(sw);
  g.add(cylinder({ rTop: 0.12, rBottom: 0.14, h: 0.34, seg: 10, material: new THREE.MeshStandardMaterial({ color: 0x6fb6e8, transparent: true, opacity: 0.75, roughness: 0.2 }), x, y: top + 0.46, z: -0.08 }));
  g.add(cylinder({ rTop: 0.04, rBottom: 0.06, h: 0.06, seg: 8, color: 0x4a8fc4, x, y: top + 0.8, z: -0.08 }));
  const light = indicator(PALETTE.red);
  g.add(pbox({ w: 0.04, h: 0.025, d: 0.01, material: light, x: x - 0.09, y: top + 0.38, z: 0.075, cast: false }));
  const s = stream(0xbfe6ff, 0.75);
  s.position.set(x, top + 0.255, 0.12);
  g.add(s);
  return { light, stream: s, slot: new THREE.Vector3(x, top + 0.02, 0.13), streamTo: top + 0.12, switch: { group: sw, rocker, material: switchMat } };
}

/** Góndola doble de productos normales (4×1 celdas). */
export function createShelf({ products = [] } = {}) {
  const g = new THREE.Group();
  const W = 3.7;
  const piece = kit('shelf');
  if (piece) g.add(piece);
  else {
    g.add(box({ w: W, h: 0.15, d: 0.8, color: PALETTE.woodDark }));
    g.add(box({ w: W, h: 1.55, d: 0.05, color: PALETTE.shelf, y: 0.15 }));
    [-W / 2, W / 2].forEach((x) => g.add(box({ w: 0.06, h: 1.7, d: 0.82, color: PALETTE.wallTrim, x })));
  }
  const slots = [];
  const rows = [];
  [0.15, 0.6, 1.05].forEach((y) => {
    [-0.22, 0.22].forEach((z) => {
      if (!piece) g.add(box({ w: W - 0.08, h: 0.04, d: 0.36, color: PALETTE.shelf, y, z: z * 1.2 }));
      for (let x = -1.65; x <= 1.66; x += 0.3) slots.push([x, y + 0.04, z * 1.2]);
      rows.push({ y: y + 0.04, z: z * 1.2 + (z > 0 ? 0.02 : -0.02), x0: -1.78, x1: 1.78, depth: 0.32, height: 0.4, flip: z < 0 });
    });
  });
  g.add(fillRows(rows, products, 2) ?? productInstances(slots, [0.2, 0.26, 0.22], undefined, 2));
  return g;
}

/**
 * Repisa de pared (2×1 celdas, Etapa 20.2): el mueble chico de arranque, de un solo lado.
 * 3 repisas × 2 secciones = 6 secciones, todas de frente (sin flip).
 */
export function createWallShelf({ products = [] } = {}) {
  const g = new THREE.Group();
  const piece = kit('wall_shelf');
  if (piece) g.add(piece);
  else {
    g.add(box({ w: 1.9, h: 0.15, d: 0.46, color: PALETTE.woodDark }));
    g.add(box({ w: 1.84, h: 1.55, d: 0.04, color: PALETTE.shelf, y: 0.15, z: -0.2 }));
    [-0.93, 0.93].forEach((x) => g.add(box({ w: 0.05, h: 1.62, d: 0.46, color: PALETTE.wallTrim, x })));
  }
  const slots = [];
  const rows = [];
  [0.15, 0.6, 1.05].forEach((y) => {
    if (!piece) g.add(box({ w: 1.8, h: 0.04, d: 0.36, color: PALETTE.shelf, y, z: 0.04 }));
    for (let x = -0.8; x <= 0.81; x += 0.3) slots.push([x, y + 0.04, 0.04]);
    rows.push({ y: y + 0.04, z: 0.06, x0: -0.88, x1: 0.88, depth: 0.32, height: 0.4 });
  });
  g.add(fillRows(rows, products, 2) ?? productInstances(slots, [0.2, 0.26, 0.22], undefined, 2));
  return g;
}

/** Refrigerador vertical con puertas de vidrio (2×1 celdas). */
export function createFridge({ products = [] } = {}) {
  const g = new THREE.Group();
  const piece = kit('fridge');
  if (piece) g.add(piece);
  else {
    g.add(box({ w: 1.9, h: 2.1, d: 0.85, color: PALETTE.fridge }));
    g.add(box({ w: 1.92, h: 0.22, d: 0.87, color: PALETTE.fridgeTrim, y: 1.9 }));
    g.add(box({ w: 1.7, h: 1.6, d: 0.05, material: mat(PALETTE.fridgeInner, { emissive: PALETTE.fridgeInner, emissiveIntensity: 0.35 }), y: 0.2, z: 0.4, cast: false }));
  }
  const slots = [];
  const rows = [];
  [0.25, 0.65, 1.05, 1.45].forEach((y) => {
    if (!piece) g.add(box({ w: 1.7, h: 0.03, d: 0.3, color: PALETTE.metal, y, z: 0.33, cast: false }));
    for (let x = -0.72; x <= 0.73; x += 0.16) slots.push([x, y + 0.03, 0.47]);
    // tag: la etiqueta va AL FRENTE del filo de la repisa (antes quedaba enterrada en ella y no se veía).
    rows.push({ y: y + 0.03, z: 0.36, x0: -0.82, x1: 0.82, depth: 0.3, height: 0.37, tag: { y: y + 0.012, z: 0.562 } });
  });
  g.add(fillRows(rows, products, 2) ?? productInstances(slots, [0.1, 0.26, 0.1], [PALETTE.blue, PALETTE.cream, PALETTE.red, PALETTE.green, PALETTE.yellow], 1));
  // Etapa 16: puertas con bisagra (se abren al reponer; ver RestockMode). Bisagras en las orillas de afuera.
  const doors = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.89, 0, 0.6);
    pivot.userData.fridgeDoor = side; // -1 izquierda, +1 derecha
    const frame = kit(side < 0 ? 'fridge_door_l' : 'fridge_door_r');
    if (frame) pivot.add(frame);
    else pivot.add(box({ w: 0.04, h: 0.4, d: 0.05, color: PALETTE.metal, x: -side * 0.8, y: 0.8, z: 0.03 }));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.62), glassMaterial);
    glass.position.set(-side * 0.445, 1.0, 0);
    glass.renderOrder = 2;
    pivot.add(glass);
    g.add(pivot);
    return pivot;
  });
  g.userData.doors = doors;
  if (!piece) {
    g.add(box({ w: 1.9, h: 0.06, d: 0.1, color: PALETTE.fridge, y: 0.16, z: 0.58 }));
    g.add(box({ w: 1.9, h: 0.06, d: 0.1, color: PALETTE.fridge, y: 1.8, z: 0.58 }));
  }
  return g;
}

/**
 * Puesto de frutas y verduras (2×1 celdas): dos escalones con 3 canastas cada uno.
 * Cada canasta es una sección (se repone a mano en la vista Reponer).
 */
export function createProduceStand({ products = [] } = {}) {
  const g = new THREE.Group();
  const piece = kit('produce_stand');
  if (piece) g.add(piece);
  else {
    g.add(box({ w: 1.9, h: 0.55, d: 0.46, color: PALETTE.wood, z: 0.2 }));
    g.add(box({ w: 1.9, h: 0.95, d: 0.44, color: PALETTE.woodDark, z: -0.22 }));
    for (const [y, z] of [[0.55, 0.2], [0.95, -0.22]]) {
      for (const x of [-0.6, 0, 0.6]) g.add(box({ w: 0.56, h: 0.13, d: 0.38, color: PALETTE.crate, x, y, z }));
    }
  }
  // Una fila por escalón, 3 secciones (una por canasta).
  const rows = [
    { y: 0.6, z: 0.2, x0: -0.88, x1: 0.88, depth: 0.32, height: 0.22, heap: true, tag: { y: 0.625, z: 0.395 } },
    { y: 1.0, z: -0.22, x0: -0.88, x1: 0.88, depth: 0.32, height: 0.22, heap: true, tag: { y: 1.025, z: -0.025 } },
  ];
  const slots = [];
  for (const r of rows) for (let x = -0.78; x <= 0.79; x += 0.13) slots.push([x, r.y, r.z]);
  g.add(fillRows(rows, products, 3) ?? productInstances(slots, [0.1, 0.1, 0.1], [PALETTE.red, PALETTE.yellow, PALETTE.green, PALETTE.orange], 2));
  return g;
}

/** Estante de papitas inclinado (2×1 celdas). */
export function createSnackRack({ products = [] } = {}) {
  const g = new THREE.Group();
  const piece = kit('snack_rack');
  if (piece) g.add(piece);
  else {
    [-0.85, 0.85].forEach((x) => g.add(box({ w: 0.06, h: 1.6, d: 0.6, color: PALETTE.red, x })));
    g.add(box({ w: 1.76, h: 0.35, d: 0.04, color: PALETTE.yellow, y: 1.55, z: -0.28 }));
  }
  const slots = [];
  const rows = [];
  [0.2, 0.55, 0.9, 1.25].forEach((y, i) => {
    if (!piece) {
      const shelf = box({ w: 1.7, h: 0.03, d: 0.5, color: PALETTE.metal, y, z: 0.02 });
      if (!products.length) shelf.rotation.x = 0.25; // con modelos reales la repisa va plana
      g.add(shelf);
    }
    for (let x = -0.68; x <= 0.69; x += 0.27) slots.push([x, y + 0.02, 0.02 + (i % 2) * 0.02]);
    rows.push({ y: y + 0.03, z: 0.02, x0: -0.8, x1: 0.8, depth: 0.42, height: 0.32 });
  });
  g.add(fillRows(rows, products, 2) ?? productInstances(slots, [0.22, 0.3, 0.07], [PALETTE.orange, PALETTE.purple, PALETTE.yellow, PALETTE.red], 3));
  return g;
}

/**
 * Carrito de limpieza (feedback 2026-12-17), a la derecha de la compu. Clic = entrar a limpiar (CleanRun).
 * Modelo: pieza "cleaning_cart" del kit (tools/blender/store_kit.py).
 */
export function createCleaningCart() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.set(CART_SHIFT.x, 0, CART_SHIFT.z);
  g.add(body);
  const piece = kit('cleaning_cart');
  if (piece) body.add(piece);
  else {
    body.add(box({ w: 0.72, h: 0.04, d: 0.46, color: PALETTE.frame, y: 0.08 }));
    body.add(box({ w: 0.38, h: 0.76, d: 0.42, color: 0x3f78b5, x: 0.17, y: 0.11 }));
    body.add(cylinder({ rTop: 0.16, rBottom: 0.135, h: 0.3, seg: 10, color: 0xe85d4a, x: -0.19, y: 0.11 }));
  }
  return g;
}

export function createTrashBin() {
  const g = new THREE.Group();
  const piece = kit('trash_bin');
  if (piece) return g.add(piece);
  g.add(cylinder({ rTop: 0.24, rBottom: 0.2, h: 0.6, seg: 8, color: PALETTE.green }));
  g.add(cylinder({ rTop: 0.26, h: 0.05, seg: 8, color: PALETTE.frame, y: 0.6 }));
  return g;
}

/**
 * Escritorio de la computadora (1×1) junto a la caja. La pantalla es un plano aparte
 * (userData.screen) que dibuja Computer.js; la lucecita de encendido parpadea en código.
 */
export function createComputerDesk() {
  const g = new THREE.Group();
  // Feedback 2026-12-17: el escritorio se recorre un poco a la izquierda (visto desde la caja) para que
  // quepa el carrito de limpieza a su derecha. Todo va dentro de "body" (los cajones también, ver DeskDrawers).
  const body = new THREE.Group();
  body.position.x = DESK_SHIFT;
  g.add(body);
  g.userData.body = body;
  const piece = kit('computer_desk');
  if (piece) body.add(piece);
  else {
    body.add(box({ w: 0.98, h: 0.95, d: 0.64, color: PALETTE.wood }));
    body.add(box({ w: 0.44, h: 0.36, d: 0.36, color: PALETTE.cream, x: -0.08, y: 1.01, z: -0.1 }));
    body.add(box({ w: 0.4, h: 0.025, d: 0.14, color: PALETTE.cream, x: -0.08, y: 0.95, z: 0.2 }));
  }
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.245), new THREE.MeshBasicMaterial({ color: 0x0b1f2a, toneMapped: false }));
  screen.position.set(-0.08, 1.185, 0.0835);
  screen.userData.computerScreen = true;
  body.add(screen);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.01, 0.004), new THREE.MeshBasicMaterial({ color: 0x5fe08a, toneMapped: false }));
  led.position.set(0.1, 1.022, 0.083);
  body.add(led);
  g.userData.screen = screen;
  g.userData.led = led;
  return g;
}

/** Cajas de proveedores (exterior). Serán clicables en la vista Mercado. */
export function createSupplierCrates() {
  const g = new THREE.Group();
  const piece = kit('supplier_crates');
  if (piece) return g.add(piece);
  g.add(box({ w: 1.2, h: 0.12, d: 1.0, color: PALETTE.woodDark }));
  const crates = [[-0.3, 0.12, -0.2], [0.3, 0.12, -0.2], [-0.3, 0.12, 0.25], [0.3, 0.12, 0.25], [0, 0.55, 0]];
  crates.forEach(([x, y, z], i) => {
    g.add(box({ w: 0.55, h: 0.43, d: 0.42, color: i % 2 ? PALETTE.crate : PALETTE.crateDark, x, y, z }));
    g.add(box({ w: 0.57, h: 0.05, d: 0.44, color: PALETTE.cream, x, y: y + 0.19, z, cast: false }));
  });
  return g;
}

export function createBench() {
  const g = new THREE.Group();
  const piece = kit('bench');
  if (piece) return g.add(piece);
  g.add(box({ w: 1.6, h: 0.08, d: 0.45, color: PALETTE.wood, y: 0.42 }));
  g.add(box({ w: 1.6, h: 0.35, d: 0.06, color: PALETTE.wood, y: 0.55, z: -0.2 }));
  [-0.7, 0.7].forEach((x) => g.add(box({ w: 0.08, h: 0.42, d: 0.4, color: PALETTE.frame, x })));
  return g;
}

export function createPlanter() {
  const g = new THREE.Group();
  const piece = kit('planter');
  g.add(piece ?? box({ w: 0.6, h: 0.45, d: 0.6, color: PALETTE.wallTrim }));
  const bush = new THREE.Mesh(facetColors(new THREE.IcosahedronGeometry(0.38, 1), PALETTE.leafAlt, { seed: 7 }), mat(0xffffff, { vertexColors: true }));
  bush.position.y = piece ? 0.72 : 0.7;
  bush.castShadow = true;
  g.add(bush);
  return g;
}

const SKIN_TONES = [0xf5d0b0, 0xe8b48c, 0xc68a5e, 0x9c6644, 0x6e4630];
const HAIR_COLORS = [0x2b1d14, 0x5a3a22, 0xc9a050, 0x1d1d24, 0x8a3b2a, 0xd8d0c0];
const SHIRT_COLORS = [PALETTE.red, PALETTE.blue, PALETTE.green, PALETTE.yellow, PALETTE.purple, PALETTE.orange, PALETTE.wallTrim, 0xf28fb0];
const PANTS_COLORS = [0x3b4a6b, 0x4a4a52, 0x6b5a45, 0x2f3a45, 0x7a8a9a];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Cliente provisional (≈1.6 m). Las partes que se animan al caminar quedan en
 * userData.parts: legL, legR, armL, armR, body (pivotes en cadera y hombros).
 * El frente mira a +Z, como el resto de los modelos.
 */
export function createCustomer({ skin = pick(SKIN_TONES), hair = pick(HAIR_COLORS), shirt = pick(SHIRT_COLORS), pants = pick(PANTS_COLORS) } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.72;
  g.add(body);

  // Piernas (pivote en la cadera)
  const legs = [-0.1, 0.1].map((x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.72, 0);
    leg.add(box({ w: 0.15, h: 0.62, d: 0.17, color: pants, y: -0.66 }));
    leg.add(box({ w: 0.16, h: 0.1, d: 0.24, color: 0x2b2b30, y: -0.72, z: 0.03 }));
    g.add(leg);
    return leg;
  });

  // Torso y cabeza
  body.add(box({ w: 0.42, h: 0.55, d: 0.26, color: shirt }));
  const head = new THREE.Group();
  head.position.y = 0.6;
  head.add(box({ w: 0.3, h: 0.3, d: 0.28, color: skin, y: 0 }));
  head.add(box({ w: 0.32, h: 0.1, d: 0.3, color: hair, y: 0.26 }));
  head.add(box({ w: 0.32, h: 0.16, d: 0.06, color: hair, y: 0.12, z: -0.13 }));
  // Ojos
  [-0.07, 0.07].forEach((x) => head.add(box({ w: 0.04, h: 0.05, d: 0.02, color: 0x22252b, x, y: 0.15, z: 0.14, cast: false })));
  body.add(head);

  // Brazos (pivote en el hombro)
  const arms = [-0.27, 0.27].map((x) => {
    const arm = new THREE.Group();
    arm.position.set(x, 0.5, 0);
    arm.add(box({ w: 0.11, h: 0.45, d: 0.13, color: shirt, y: -0.45 }));
    arm.add(box({ w: 0.1, h: 0.1, d: 0.11, color: skin, y: -0.55 }));
    body.add(arm);
    return arm;
  });

  g.userData.parts = { legL: legs[0], legR: legs[1], armL: arms[0], armR: arms[1], body, head };
  return g;
}

/**
 * Decoración (Etapa 21.2): pieza del kit de Blender con el mismo nombre. Si el kit no cargó, una cajita del color
 * de la pieza (en el piso o, si es de pared, colgada a la altura de los ojos).
 */
export function createKitDecor(name, color, wall = false) {
  const g = new THREE.Group();
  const piece = kit(name);
  if (piece) return g.add(piece);
  g.add(wall ? box({ w: 0.8, h: 0.55, d: 0.04, color, y: 1.45, z: -0.72 }) : box({ w: 0.5, h: 0.9, d: 0.5, color }));
  return g;
}
