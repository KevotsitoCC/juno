import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * Superficies con textura que se repite por metro (piso, paredes, techo, calle).
 *
 * Las texturas salen de tools/blender/store_kit.py → public/textures/*.jpg.
 * Las "neutras" (plaster, paint, concrete) son casi blancas y se tiñen con un color
 * de PALETTE, así una sola imagen sirve para varias piezas.
 *
 * Se cargan una vez en Assets.load(). Si alguna no carga, surface() regresa el
 * material liso de siempre (mat(color)) y el juego se ve como antes.
 */

const BASE = import.meta.env.BASE_URL + 'textures/';

/** Nombre → metros que cubre una repetición (igual que en store_kit.py). */
export const SURFACE_SIZE = {
  floor: 2,
  plaster: 2,
  paint: 1,
  concrete: 2,
  asphalt: 4,
  grass: 4,
  plastic: 0.5,
  paper: 0.5,
};

const textures = new Map();
const materials = new Map();

export async function loadSurfaces(maxAnisotropy = 4) {
  const loader = new THREE.TextureLoader();
  await Promise.all(
    Object.keys(SURFACE_SIZE).map(async (name) => {
      try {
        const tex = await loader.loadAsync(`${BASE}${name}.jpg`);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = maxAnisotropy;
        textures.set(name, tex);
      } catch (err) {
        console.warn(`[surfaces] No cargó ${name}.jpg; se usa color liso.`, err);
      }
    }),
  );
}

/**
 * Material con textura repetida. Las UV deben ir en metros (ver meterBox / meterUV).
 * @param {string} name   floor | plaster | paint | concrete | asphalt | grass
 * @param {number} color  tinte (blanco = color original de la textura)
 * @param {object} opts   opciones extra de MeshStandardMaterial
 */
export function surface(name, color = 0xffffff, opts = {}) {
  const tex = textures.get(name);
  if (!tex) return mat(color, opts);
  const key = `${name}|${color}|${JSON.stringify(opts)}`;
  if (!materials.has(key)) {
    const map = tex.clone(); // comparte la imagen; solo cambia la escala
    const s = 1 / SURFACE_SIZE[name];
    map.repeat.set(s, s);
    materials.set(key, new THREE.MeshStandardMaterial({ color, map, roughness: 0.9, metalness: 0, ...opts }));
  }
  return materials.get(key);
}

export const hasSurface = (name) => textures.has(name);

/**
 * Como meshUtils.box, pero si se pasa color usa la superficie `name` teñida con él
 * (UV en metros). Con material propio, o si la textura no cargó, es una caja normal.
 */
export function surfaceBox(name, o) {
  if (o.material || !textures.has(name)) return null;
  return meterBox({ ...o, material: surface(name, o.color) });
}

/**
 * Pone UV en metros a una geometría (proyección por caras): el piso usa (x, z),
 * las paredes (x, y) o (z, y). offset = posición de la pieza, para que la textura
 * siga continua entre piezas vecinas.
 */
export function meterUV(geometry, offset = new THREE.Vector3()) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + offset.x;
    const y = pos.getY(i) + offset.y;
    const z = pos.getZ(i) + offset.z;
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, x, -z);
    else if (nx >= nz) uv.setXY(i, -z * Math.sign(nrm.getX(i)), y);
    else uv.setXY(i, x * Math.sign(nrm.getZ(i)), y);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Caja con la base en y (como meshUtils.box) y UV en metros.
 * Cada caja tiene su geometría (no se comparte) porque sus UV dependen de su posición.
 * `origin` suma la posición del grupo padre para alinear texturas entre grupos.
 */
export function meterBox({ w, h, d, material, x = 0, y = 0, z = 0, cast = true, receive = true, origin = null, segW = 1 }) {
  // segW: cortes a lo largo de X (las piezas largas los necesitan para doblarse con el mundo curvo).
  const geo = new THREE.BoxGeometry(w, h, d, segW);
  const off = new THREE.Vector3(x, y + h / 2, z);
  if (origin) off.add(origin);
  meterUV(geo, off);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}
