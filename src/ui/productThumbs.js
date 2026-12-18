import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';

/**
 * Fotitos de los productos (domicilio, rep 40): cada producto 3D (las MISMAS piezas de los estantes) se dibuja
 * una sola vez en un canvas chico, de 3/4 y sin fondo, y se guarda como imagen (data URL) para la interfaz.
 *
 * Para no gastar otro contexto WebGL todo el tiempo, el renderer se crea solo para dibujar lo que falta y se
 * suelta al terminar (forceContextLoss). Lo dibujado se queda en caché toda la partida.
 */
const RES = 128;
const cache = new Map(); // productId → data URL ('' si no hay modelo)

export function productThumb(id) {
  return cache.get(id) ?? '';
}

/** Dibuja las fotitos que falten. Devuelve cuántas dibujó. */
export function makeProductThumbs(ids) {
  const todo = [...new Set(ids)].filter((id) => !cache.has(id));
  if (!todo.length) return 0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RES;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    for (const id of todo) cache.set(id, '');
    return 0;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.3));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  key.position.set(1.5, 2.5, 2.2);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 50);
  const holder = new THREE.Group();
  scene.add(holder);
  for (const id of todo) {
    const t = Assets.product(id);
    if (!t) {
      cache.set(id, '');
      continue;
    }
    holder.clear();
    const unit = new THREE.Group();
    for (const { geometry, material } of t.parts) unit.add(new THREE.Mesh(geometry, material));
    const size = t.size;
    const min = t.min ?? new THREE.Vector3(-size.x / 2, 0, -size.z / 2);
    unit.position.set(-(min.x + size.x / 2), -(min.y + size.y / 2), -(min.z + size.z / 2));
    holder.add(unit);
    holder.rotation.set(0.12, -0.55, 0);
    const r = size.length() / 2;
    const dist = (r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.98;
    camera.position.set(0, r * 0.35, dist);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    cache.set(id, canvas.toDataURL('image/png'));
  }
  holder.clear(); // las geometrías y materiales son de los estantes: no se desechan
  renderer.dispose();
  renderer.forceContextLoss();
  return todo.length;
}
