import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * Utilidades para construir geometría provisional rápidamente.
 * Las geometrías se cachean por dimensiones para ahorrar memoria.
 */
const boxCache = new Map();

function boxGeometry(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxCache.get(key);
}

/**
 * Crea una caja con la base apoyada en `y` (no centrada).
 * @param {object} o  w,h,d, color|material, x,y,z, cast, receive
 */
export function box({ w, h, d, color, material, x = 0, y = 0, z = 0, cast = true, receive = true }) {
  const mesh = new THREE.Mesh(boxGeometry(w, h, d), material ?? mat(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/** Cilindro low poly (pocos segmentos) con la base en `y`. */
export function cylinder({ rTop, rBottom = rTop, h, seg = 8, color, material, x = 0, y = 0, z = 0, cast = true }) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, h, seg),
    material ?? mat(color),
  );
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Low poly "hecho a mano": cada cara recibe un tono un poco distinto del color base
 * (colores por vértice). Devuelve un material que usa esos colores.
 * Determinista: el mismo seed da los mismos tonos.
 */
export function facetColors(geometry, color, { variance = 0.12, seed = 1 } = {}) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const base = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const colors = new Float32Array(n * 3);
  let s = seed * 9301 + 49297;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    const f = 1 + (rand() - 0.5) * 2 * variance;
    const h = (rand() - 0.5) * 0.02; // leve cambio de tono
    c.copy(base).offsetHSL(h, 0, 0).multiplyScalar(f);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Desactiva la actualización automática de matrices en objetos estáticos. */
export function freeze(object) {
  object.updateMatrixWorld(true);
  object.traverse((o) => {
    o.matrixAutoUpdate = false;
  });
}
