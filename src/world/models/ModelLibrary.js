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
  cleaning_cart: { footprint: { w: 1, d: 1 }, create: P.createCleaningCart }, // feedback 2026-12-17
  // Decoración (Etapa 21.2). wall: se pega a la pared (no ocupa piso); outside: va en la banqueta.
  deco_monstera: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('deco_monstera', 0x3f8f3a) },
  deco_nopal: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('deco_nopal', 0x5a9a3a) },
  deco_catrina: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('deco_catrina', 0xc8261e) },
  deco_frame_arch: { footprint: { w: 1, d: 1 }, wall: true, create: () => P.createKitDecor('deco_frame_arch', 0xe8a04a, true) },
  deco_sign_fio: { footprint: { w: 1, d: 1 }, wall: true, create: () => P.createKitDecor('deco_sign_fio', 0xf2cf4a, true) },
  deco_papel_picado: { footprint: { w: 1, d: 1 }, wall: true, create: () => P.createKitDecor('deco_papel_picado', 0xe85d4a, true) },
  deco_talavera: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('deco_talavera', 0x2f5fc0) },
  // Maquinitas de la banqueta (rep 25): piezas de public/models/world/arcade_kit.glb, cargadas en el mismo kit.
  arcade_lucha: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('arcade_lucha', 0xd8402e) },
  arcade_turbo: { footprint: { w: 1, d: 1 }, create: () => P.createKitDecor('arcade_turbo', 0x2f63c8) },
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

  /** Etapa 21.2: ¿se cuelga en la pared (no ocupa piso)? */
  isWall(type) {
    return !!DEFINITIONS[type]?.wall;
  },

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
