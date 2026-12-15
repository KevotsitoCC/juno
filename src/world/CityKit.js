import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Kit de la ciudad (Etapa 14): public/models/world/city_kit.glb, lo genera tools/blender/city_kit.py.
 * Edificios de Tijuana, nubes, gaviota y piezas para vestir la tienda (tinaco, varillas, minisplit…).
 *
 * Se carga UNA vez y aparte de la pantalla de carga: quien lo use espera `CityKit.ready`
 * y mientras tanto (o si falla) se queda con lo procedural de antes.
 *
 * Materiales:
 *  - city_kit: atlas pixel art (filtro "nearest" para que se vea marcado).
 *  - city_glass: vidrio de las ventanas; `CityKit.setNight(n)` lo enciende de noche.
 *  - city_flat: color por cara (nubes y gaviotas), sin luz: el sombreado ya viene pintado.
 */
const URL = `${import.meta.env.BASE_URL}models/world/city_kit.glb`;

const pieces = new Map();
const materials = {};

export const CityKit = {
  pieces,
  materials,
  ready: new GLTFLoader()
    .loadAsync(URL)
    .then((gltf) => {
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const name = o.material.name;
        if (!materials[name]) materials[name] = prepare(o.material);
        o.material = materials[name];
        o.castShadow = false;
        o.receiveShadow = name === 'city_kit';
      });
      for (const child of [...gltf.scene.children]) pieces.set(child.name, child);
      return true;
    })
    .catch((err) => {
      console.warn('[CityKit] No cargó el kit de la ciudad; se queda lo procedural.', err);
      return false;
    }),

  has(name) {
    return pieces.has(name);
  },

  /** Copia de una pieza (comparte geometría y materiales). */
  clone(name) {
    const src = pieces.get(name);
    return src ? src.clone(true) : null;
  },

  setNight(n) {
    const g = materials.city_glass;
    if (g) g.emissiveIntensity = 0.12 + n * 0.95;
  },
};

function prepare(m) {
  if (m.name === 'city_flat') {
    // Las nubes y gaviotas traen su sombreado pintado por cara: material sin luz.
    const flat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, name: 'city_flat' });
    return flat;
  }
  if (m.map) {
    m.map.magFilter = THREE.NearestFilter;
    m.map.minFilter = THREE.NearestMipmapLinearFilter;
    m.map.anisotropy = 4;
  }
  if (m.name === 'city_glass') {
    m.emissive = new THREE.Color(0xffd896);
    m.emissiveIntensity = 0.12;
    m.roughness = 0.25;
    m.metalness = 0.1;
  }
  m.roughness = Math.max(m.roughness, 0.25);
  return m;
}
