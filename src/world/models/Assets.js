import { loadSurfaces } from '../surfaces.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { PRODUCTS } from '../../data/products.js';

/**
 * Modelos GLB del equipo (public/models). Se cargan UNA vez al iniciar.
 * - Muebles: public/models/furniture/store_kit.glb (lo genera tools/blender/store_kit.py).
 *
 * - Productos: cada modelo se guarda como "plantilla" (geometrías con su transformación
 *   ya aplicada + materiales compartidos) para dibujar muchos con InstancedMesh.
 * - Cliente: escena con esqueleto + animaciones (Idle, Walk); cada cliente es un clon.
 * - Prota: public/models/characters/prota.glb (tools/blender/prota.py), piezas "body" y "head".
 *
 * Si algo no carga, el juego sigue con los modelos provisionales.
 * Para actualizar los modelos: node tools/import-models.mjs "<carpeta JUNO>".
 */
const BASE = `${import.meta.env.BASE_URL}models/`;
const EXTRA_PRODUCT_MODELS = ['canasta'];

const products = new Map(); // id → { parts: [{ geometry, material }], size: Vector3 }
let customer = null; // { scene, animations, height }
let prota = null; // escena del prota (sin esqueleto)
const kit = new Map(); // nombre → pieza del kit de muebles (store_kit.glb)
const staffKit = new Map(); // nombre → personaje del kit de empleados y mascotas (staff_kit.glb, tools/blender/staff_kit.py)

export const Assets = {
  /** @param {(loaded:number,total:number)=>void} [onProgress] */
  async load(onProgress) {
    const loader = new GLTFLoader();
    const ids = [...new Set([...PRODUCTS.map((p) => p.model).filter(Boolean), ...EXTRA_PRODUCT_MODELS])]; // el café no tiene modelo
    const total = ids.length + 6;
    let loaded = 0;
    const tick = () => onProgress?.(++loaded, total);

    await Promise.all([
      ...ids.map(async (id) => {
        try {
          const gltf = await loader.loadAsync(`${BASE}products/${id}.glb`);
          products.set(id, toTemplate(gltf.scene));
        } catch (err) {
          console.warn(`[Assets] Producto "${id}" no cargó; se usa el provisional.`, err);
        }
        tick();
      }),
      (async () => {
        // Texturas del local y la calle (public/textures, ver world/surfaces.js).
        await loadSurfaces();
        tick();
      })(),
      (async () => {
        // Kit de muebles (tools/blender/store_kit.py): una sola textura para todos.
        try {
          const gltf = await loader.loadAsync(`${BASE}furniture/store_kit.glb`);
          for (const child of gltf.scene.children) {
            child.traverse((o) => {
              if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
              }
            });
            kit.set(child.name, child);
          }
        } catch (err) {
          console.warn('[Assets] El kit de muebles no cargó; se usan los provisionales.', err);
        }
        tick();
      })(),
      (async () => {
        try {
          const gltf = await loader.loadAsync(`${BASE}characters/customer.glb`);
          gltf.scene.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.frustumCulled = false; // los huesos mueven la malla fuera de su caja original
            }
          });
          const box = new THREE.Box3().setFromObject(gltf.scene);
          customer = { scene: gltf.scene, animations: gltf.animations, height: box.max.y - box.min.y };
        } catch (err) {
          console.warn('[Assets] El modelo de cliente no cargó; se usa el provisional.', err);
        }
        tick();
      })(),
      (async () => {
        // Feedback 2026-12-18: empleados animalitos, mascotas y la moto (tools/blender/staff_kit.py).
        try {
          const gltf = await loader.loadAsync(`${BASE}characters/staff_kit.glb`);
          for (const child of gltf.scene.children) {
            child.traverse((o) => {
              if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                if (o.material?.map) o.material.map.magFilter = THREE.NearestFilter;
                if (o.material?.transparent) {
                  // Vidrio y agua de la pecera: sin sombra y sin tapar lo que hay detrás.
                  o.material.depthWrite = false;
                  o.castShadow = false;
                  o.renderOrder = 2;
                }
              }
            });
            staffKit.set(child.name, child);
          }
        } catch (err) {
          console.warn('[Assets] El kit de empleados no cargó; se usan los provisionales.', err);
        }
        tick();
      })(),
      (async () => {
        // Maquinitas y gorra del niño (tools/blender/arcade_kit.py): van al mismo mapa que el kit de muebles.
        try {
          const gltf = await loader.loadAsync(`${BASE}world/arcade_kit.glb`);
          for (const child of [...gltf.scene.children]) {
            child.traverse((o) => {
              if (o.isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
                if (o.material?.map) o.material.map.magFilter = THREE.NearestFilter;
              }
            });
            kit.set(child.name, child);
          }
        } catch (err) {
          console.warn('[Assets] Las maquinitas no cargaron; se usan las provisionales.', err);
        }
        tick();
      })(),
      (async () => {
        try {
          const gltf = await loader.loadAsync(`${BASE}characters/prota.glb`);
          gltf.scene.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
            }
          });
          prota = gltf.scene;
        } catch (err) {
          console.warn('[Assets] El prota no cargó; no se muestra.', err);
        }
        tick();
      })(),
    ]);
  },

  hasProduct: (id) => products.has(id),
  /** @returns {{parts:{geometry:THREE.BufferGeometry,material:THREE.Material}[], size:THREE.Vector3}|undefined} */
  product: (id) => products.get(id),

  /** Un producto suelto (p. ej. en el mostrador). Comparte geometría y materiales. */
  createProduct(id) {
    const t = products.get(id);
    const g = new THREE.Group();
    if (!t) {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.1), new THREE.MeshStandardMaterial({ color: 0xc9b48a })));
      g.children[0].position.y = 0.09;
      return g;
    }
    for (const { geometry, material } of t.parts) {
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = true;
      g.add(m);
    }
    return g;
  },

  hasCustomer: () => !!customer,

  /** El prota (hay uno solo: se entrega la escena cargada, no un clon). */
  createProta: () => prota,

  /**
   * Personaje del kit de empleados/mascotas (raccoon, bulldog, axolotl, bunny, pet_dog, pet_parrot, moto).
   * Devuelve un clon con sus piezas en userData.parts: { head, body, armL, … } (sin el prefijo del nombre).
   */
  staffModel(name) {
    const src = staffKit.get(name);
    if (!src) return null;
    const root = src.clone(true);
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    const parts = {};
    for (const c of root.children) {
      const key = c.name.startsWith(name + '_') ? c.name.slice(name.length + 1) : c.name;
      parts[key] = c;
      c.userData.rest = { pos: c.position.clone(), rot: c.rotation.clone() };
    }
    root.userData.parts = parts;
    return root;
  },

  /** ¿Existe esta pieza en el kit de muebles? (shelf, fridge, counter, back_counter, snack_rack, produce_stand, trash_bin, bench, planter, supplier_crates, carton) */
  hasKit: (name) => kit.has(name),

  /** Copia de una pieza del kit (comparte geometría y textura: barato). */
  kitPiece(name) {
    const src = kit.get(name);
    if (!src) return null;
    const obj = src.clone(true);
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    return obj;
  },

  /**
   * Clon independiente del cliente (esqueleto propio y material propio para teñirlo).
   * @returns {{ root: THREE.Object3D, animations: THREE.AnimationClip[], height: number }}
   */
  createCustomer(color) {
    const root = cloneSkinned(customer.scene);
    const materials = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const src = o.material;
      if (!materials.has(src)) {
        const m = src.clone();
        if (color != null) m.color.setHex(color);
        materials.set(src, m);
      }
      o.material = materials.get(src);
    });
    return { root, animations: customer.animations, height: customer.height };
  },
};

/** Junta las mallas de la escena en piezas con la transformación aplicada. */
function toTemplate(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
      parts.push({ geometry, material });
    }
  });
  const box = new THREE.Box3();
  parts.forEach(({ geometry }) => {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  });
  return { parts, size: box.getSize(new THREE.Vector3()), min: box.min.clone() };
}
