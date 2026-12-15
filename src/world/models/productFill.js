import * as THREE from 'three';
import { Assets } from './Assets.js';

/**
 * Productos en las repisas de un mueble, divididos en SECCIONES.
 * Cada sección tiene un producto y lugares para cierto número de unidades (su capacidad);
 * cada unidad es un modelo. El inventario cambia cuántas se ven con setSectionQty().
 *
 * Cada sección usa un InstancedMesh por pieza del modelo: pocas llamadas de dibujo.
 * Las instancias están ordenadas del frente hacia atrás, así al vaciarse
 * desaparecen primero las del fondo y el estante se ve "acomodado".
 */

const IDENTITY = new THREE.Quaternion();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * Crea las secciones de un mueble.
 * @param {Array<{y:number,z:number,x0:number,x1:number,depth:number,height:number,flip?:boolean}>} rows
 *   repisas en coordenadas locales del mueble (y = superficie, z = centro, x0..x1 = ancho útil,
 *   depth/height = espacio disponible, flip = productos mirando a −Z)
 * @param {string[]} productIds  productos repartidos por sección, en orden (se repiten si faltan)
 * @param {number} segments  secciones por repisa
 * @returns {THREE.Group|null}  grupo 'ProductFill' con userData.sections, o null sin modelos cargados
 */
export function fillRows(rows, productIds, segments = 2) {
  const ids = productIds.filter((id) => Assets.hasProduct(id));
  if (!ids.length) return null;

  const group = new THREE.Group();
  group.name = 'ProductFill';
  const sections = [];
  rows.forEach((row) => {
    const segW = (row.x1 - row.x0) / segments;
    for (let k = 0; k < segments; k++) {
      const def = { ...row, x0: row.x0 + k * segW, x1: row.x0 + (k + 1) * segW };
      const section = { def, group: new THREE.Group(), productId: null, capacity: 0, meshes: [] };
      group.add(section.group);
      setSectionProduct(section, ids[sections.length % ids.length]);
      sections.push(section);
    }
  });
  group.userData.sections = sections;
  return group;
}

/** Cambia el producto de una sección (reconstruye sus instancias). Devuelve la nueva capacidad. */
export function setSectionProduct(section, productId) {
  section.group.clear();
  section.meshes.forEach((m) => m.dispose());
  section.meshes = [];
  section.productId = productId;
  section.capacity = 0;
  const t = productId && Assets.product(productId);
  if (!t) return 0;

  const matrices = layoutUnits(section.def, t);
  section.capacity = matrices.length;
  section.matrices = matrices; // para la animación de "pop" al reponer
  for (const { geometry, material } of t.parts) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m4, i) => mesh.setMatrixAt(i, m4));
    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.userData.productId = productId;
    section.group.add(mesh);
    section.meshes.push(mesh);
  }
  return section.capacity;
}

const _pm = new THREE.Matrix4();
const _pp = new THREE.Vector3();
const _pq = new THREE.Quaternion();
const _ps = new THREE.Vector3();

/**
 * Escala una unidad (k = 0..1.2) como si cayera en su lugar (Etapa 16: reponer estilo "pop").
 * k = 1 la deja exactamente como estaba.
 */
export function popUnit(section, index, k, lift = 0) {
  const base = section.matrices?.[index];
  if (!base) return;
  base.decompose(_pp, _pq, _ps);
  _pp.y += lift;
  _ps.multiplyScalar(Math.max(0.001, k));
  _pm.compose(_pp, _pq, _ps);
  for (const m of section.meshes) {
    m.setMatrixAt(index, _pm);
    m.instanceMatrix.needsUpdate = true;
  }
}

/** Cuántas unidades se ven en la sección (0..capacidad). */
export function setSectionQty(section, qty) {
  const n = THREE.MathUtils.clamp(Math.round(qty), 0, section.capacity);
  section.meshes.forEach((m) => (m.count = n));
  section.group.visible = n > 0;
}

/** Número pseudoaleatorio estable (mismo acomodo cada vez que se reconstruye). */
function hash(a, b, c) {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();

/**
 * Canasta (def.heap): fruta amontonada. Una cama de piezas y encima otra capa
 * desfasada media pieza; cada pieza girada a su manera.
 * Orden: primero la cama (de enfrente hacia atrás) y luego la capa de arriba,
 * así al venderse se va primero lo de arriba y el montón baja.
 */
function heapUnits(def, { size, min }) {
  const segW = def.x1 - def.x0;
  const w = size.x * 0.95;
  const d = size.z * 0.95;
  const cols = Math.max(1, Math.floor(segW / w));
  const deep = Math.max(1, Math.min(3, Math.floor(def.depth / d)));
  const startX = def.x0 + (segW - cols * w) / 2 + w / 2;
  const z0 = def.z + ((deep - 1) * d) / 2; // fila de enfrente
  const list = [];
  for (let layer = 0; layer < 2; layer++) {
    const lc = Math.max(1, cols - layer);
    const ld = Math.max(1, deep - layer);
    for (let f = 0; f < ld; f++) {
      for (let c = 0; c < lc; c++) {
        const x = startX + (c + layer * 0.5) * w + (hash(c, f, layer) - 0.5) * w * 0.2;
        const z = z0 - (f + layer * 0.5) * d + (hash(f, c, layer + 3) - 0.5) * d * 0.2;
        const y = def.y - min.y + layer * size.y * 0.7;
        _e.set((hash(c, f, 7) - 0.5) * 0.5, hash(c, f, layer + 9) * Math.PI * 2, (hash(f, c, 5) - 0.5) * 0.5);
        _q.setFromEuler(_e);
        list.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q, ONE));
      }
    }
  }
  return list;
}

/** Posiciones de cada unidad dentro de la sección, del frente hacia atrás. */
function layoutUnits(def, t) {
  if (def.heap) return heapUnits(def, t);
  const { size, min } = t;
  const segW = def.x1 - def.x0;
  const w = size.x + 0.015;
  const d = size.z + 0.012;
  const cols = Math.max(1, Math.floor(segW / w));
  const deep = THREE.MathUtils.clamp(Math.floor(def.depth / d), 1, 2);
  const stack = size.y < 0.12 ? THREE.MathUtils.clamp(Math.floor((def.height - 0.03) / size.y), 1, 2) : 1;
  const startX = def.x0 + (segW - cols * w) / 2 + w / 2;
  const q = def.flip ? FLIP : IDENTITY;
  const frontSign = def.flip ? -1 : 1; // el frente de la repisa (hacia el pasillo)
  const pos = new THREE.Vector3();
  const list = [];
  for (let f = 0; f < deep; f++) {
    // f = 0 es la fila de enfrente
    const dz = (deep - 1) / 2 - f;
    for (let h = 0; h < stack; h++) {
      for (let c = 0; c < cols; c++) {
        // Acomodo a mano: cada pieza un poquito girada y corrida (estable, no tiembla).
        const j = hash(c + def.x0 * 10, f, h);
        pos.set(startX + c * w + (j - 0.5) * 0.006, def.y - min.y + h * size.y, def.z + frontSign * dz * d + (hash(f, c, 2) - 0.5) * 0.006);
        _q.setFromAxisAngle(_p.set(0, 1, 0), (j - 0.5) * 0.12).multiply(q);
        list.push(new THREE.Matrix4().compose(pos, _q, ONE));
      }
    }
  }
  return list;
}
