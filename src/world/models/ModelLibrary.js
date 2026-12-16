import * as P from './placeholders.js';

/**
 * Registro central de modelos 3D.
 * Hoy devuelve modelos provisionales; cuando existan GLB de Blender,
 * basta con llamar a ModelLibrary.loadGLB('fridge', 'models/fridge.glb')
 * y todos los create('fridge') posteriores usarán el modelo real.
 *
 * footprint = tamaño en celdas del Grid en su orientación original (frente a +Z).
 */
const DEFINITIONS = {
  counter: { footprint: { w: 3, d: 1 }, create: P.createCounter },
  back_counter: { footprint: { w: 3, d: 1 }, create: P.createBackCounter },
  shelf: { footprint: { w: 4, d: 1 }, create: P.createShelf },
  wall_shelf: { footprint: { w: 2, d: 1 }, create: P.createWallShelf }, // Etapa 20.2: un solo lado, contra la pared
  fridge: { footprint: { w: 2, d: 1 }, create: P.createFridge },
  snack_rack: { footprint: { w: 2, d: 1 }, create: P.createSnackRack },
  produce_stand: { footprint: { w: 2, d: 1 }, create: P.createProduceStand },
  trash_bin: { footprint: { w: 1, d: 1 }, create: P.createTrashBin },
  computer_desk: { footprint: { w: 1, d: 1 }, create: P.createComputerDesk },
  // Exterior (posición libre, sin grid)
  supplier_crates: { footprint: { w: 1, d: 1 }, create: P.createSupplierCrates },
  bench: { footprint: { w: 2, d: 1 }, create: P.createBench },
  planter: { footprint: { w: 1, d: 1 }, create: P.createPlanter },
  // Personajes
  customer: { footprint: { w: 1, d: 1 }, create: P.createCustomer },
};

const overrides = new Map(); // type → escena GLB cargada

export const ModelLibrary = {
  types: () => Object.keys(DEFINITIONS),

  footprint(type) {
    const def = DEFINITIONS[type];
    if (!def) throw new Error(`[ModelLibrary] Tipo desconocido: ${type}`);
    return def.footprint;
  },

  /** @param {object} [options]  opciones del modelo provisional (p. ej. colores) */
  create(type, options) {
    if (overrides.has(type)) return overrides.get(type).clone(true);
    const def = DEFINITIONS[type];
    if (!def) throw new Error(`[ModelLibrary] Tipo desconocido: ${type}`);
    const obj = def.create(options);
    obj.name = type;
    return obj;
  },

  /**
   * Sustituye un modelo provisional por un GLB (exportado desde Blender).
   * El loader se importa bajo demanda para no inflar el bundle inicial.
   * Nota: los objetos ya colocados no cambian; se aplica a los nuevos create().
   */
  async loadGLB(type, url) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url);
    gltf.scene.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    overrides.set(type, gltf.scene);
    return gltf.scene;
  },
};
