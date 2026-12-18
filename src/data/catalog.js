/**
 * Catálogo de la tienda de muebles "MueblesYa" (Etapa 20, progresión).
 * La partida empieza con la tienda vacía (caja, mueble de atrás y compu): todo lo demás se compra aquí.
 *
 *  - kind 'furniture': mueble con productos; se coloca en el Plano (Grid). products: listas de arranque
 *    (se van turnando para que dos estantes no salgan iguales; se cambian en la vista Reponer).
 *  - kind 'equipment': aparato del mueble de atrás; al comprarlo aparece y los clientes empiezan a pedirlo.
 *  - kind 'decor' (Etapa 21.2): se guarda en el inventario (barra del Plano) y se acomoda donde quieras.
 *      mount: 'floor' (piso, ocupa una celda) · 'wall' (se pega a la pared) · 'outside' (banqueta, EXTERIOR_SLOTS).
 *      seller: 'shop' (MueblesYa, llega mañana en caja azul) · 'chuy' (solo Don Chuy, te la da en mano).
 *      rep: reputación que sube al comprarla; la novedad se pasa en unos días (ver PROGRESS_CONFIG.decorKeep). Máximo 5 adornos.
 *      arcade (rep 25): maquinita de la banqueta. No cuenta como adorno, una de cada tipo, va en su lugar fijo
 *      (EXTERIOR_SLOTS con arcade) y los niños que juegan dejan monedas que se cobran al cierre (story/Arcades.js).
 *  minRep: reputación necesaria para comprarlo.
 *
 * Precios en pesos. Equilibrio: un día normal deja ~$300–600; el primer aparato se junta en 2–3 días.
 */
export const CATALOG = [
  // Muebles (Etapa 20.2: los productos de arranque son solo los de BASE_PRODUCTS; lo demás lo vende el agente)
  {
    id: 'wall_shelf', kind: 'furniture', type: 'wall_shelf', name: 'Repisa de pared', price: 180, icon: '📚',
    note: 'Chica y de un solo lado: va con la espalda contra la pared.',
    products: [['frijoles', 'atun', 'elote', 'salsas', 'frijoles', 'atun']],
  },
  {
    id: 'shelf', kind: 'furniture', type: 'shelf', name: 'Estante doble', price: 350, icon: '🗄️',
    note: 'Dos caras: abarrotes y latas. Va en medio de la tienda.',
    products: [
      ['atun', 'frijoles', 'elote', 'salsas'],
      ['elote', 'salsas', 'atun', 'frijoles'],
    ],
  },
  {
    id: 'fridge', kind: 'furniture', type: 'fridge', name: 'Refrigerador', price: 550, icon: '🧊',
    note: 'Refrescos y leche. Sube el recibo de luz.',
    products: [
      ['cola', 'agua', 'cola_azul', 'leche'],
      ['agua', 'leche', 'cola', 'cola_azul'],
    ],
  },
  {
    id: 'snack_rack', kind: 'furniture', type: 'snack_rack', name: 'Rack de botanas', price: 260, icon: '🍿',
    note: 'Papitas y dulces: se venden solitos.',
    products: [['takis', 'chetos', 'paletas', 'chicles', 'takis', 'chetos', 'paletas', 'chicles']],
  },
  {
    id: 'produce_stand', kind: 'furniture', type: 'produce_stand', name: 'Canasta de frutas', price: 200, icon: '🧺',
    note: 'Frutas y verduras frescas.',
    products: [
      ['platano', 'manzana', 'tomate', 'limon', 'platano', 'tomate'],
      ['manzana', 'tomate', 'limon', 'platano', 'manzana', 'limon'],
    ],
  },
  { id: 'trash_bin', kind: 'furniture', type: 'trash_bin', name: 'Bote de basura', price: 60, icon: '🗑️', note: 'Los clientes tiran menos al piso. Solo uno: después lo mejoras.' },

  // Aparatos (mueble de atrás)
  { id: 'microwave', kind: 'equipment', name: 'Microondas', price: 450, icon: '📟', note: 'Pizza y hot dogs: los clientes los piden en la caja.', unlocks: ['pizza', 'hotdog'] },
  { id: 'water', kind: 'equipment', name: 'Garrafón de agua caliente', price: 280, icon: '💧', note: 'Sopas instantáneas.', unlocks: ['maruchan'] },
  { id: 'detector', kind: 'equipment', name: 'Detector de billetes', price: 320, icon: '🔦', note: 'Luz morada junto a la charola: caza los billetes falsos.' }, // Etapa 24
  { id: 'coffee', kind: 'equipment', name: 'Cafetera', price: 600, icon: '☕', note: 'Café negro y con leche, con sus accesorios. Sube la luz.', unlocks: ['cafe', 'cafe_leche'] },

  // Decoración — MueblesYa
  { id: 'deco_monstera', kind: 'decor', type: 'deco_monstera', mount: 'floor', seller: 'shop', name: 'Planta grande', price: 160, icon: '🪴', note: 'Una esquina verde adentro de la tienda.', rep: 1 },
  { id: 'deco_frame_arch', kind: 'decor', type: 'deco_frame_arch', mount: 'wall', seller: 'shop', name: 'Cuadro del Arco', price: 140, icon: '🖼️', note: 'El Arco de Tijuana al atardecer. Para la pared.', rep: 1 },
  { id: 'deco_sign_fio', kind: 'decor', type: 'deco_sign_fio', mount: 'wall', seller: 'shop', name: 'Letrero "Hoy no fío"', price: 70, icon: '📜', note: 'El clásico de toda tiendita. Para la pared.', rep: 1 },
  { id: 'planter', kind: 'decor', type: 'planter', mount: 'outside', seller: 'shop', name: 'Maceta', price: 90, icon: '🪴', note: 'La banqueta se ve más bonita.', rep: 1 },
  { id: 'bench', kind: 'decor', type: 'bench', mount: 'outside', seller: 'shop', name: 'Banca', price: 180, icon: '🪑', note: 'Para que la gente se siente afuera.', rep: 2 },
  // Maquinitas (rep 25, modelos de tools/blender/arcade_kit.py)
  { id: 'arcade_lucha', kind: 'decor', type: 'arcade_lucha', mount: 'outside', arcade: true, minRep: 25, seller: 'shop', name: 'Maquinita LUCHA', price: 650, icon: '🕹️', note: 'Los niños vienen a jugar y dejan monedas. Lo que junte se cobra al cierre.' },
  { id: 'arcade_turbo', kind: 'decor', type: 'arcade_turbo', mount: 'outside', arcade: true, minRep: 25, seller: 'shop', name: 'Maquinita TURBO', price: 1000, icon: '🏎️', note: 'De carreras, con volante: atrae más niños que la de luchas. Se cobra al cierre.' },
  // Decoración — solo Don Chuy
  { id: 'deco_nopal', kind: 'decor', type: 'deco_nopal', mount: 'floor', seller: 'chuy', name: 'Nopal en maceta', price: 110, icon: '🌵', note: 'Con todo y tunas.', rep: 1 },
  { id: 'deco_catrina', kind: 'decor', type: 'deco_catrina', mount: 'floor', seller: 'chuy', name: 'Catrina de barro', price: 260, icon: '💀', note: 'Hecha a mano, con su sombrero de flores.', rep: 2 },
  { id: 'deco_papel_picado', kind: 'decor', type: 'deco_papel_picado', mount: 'wall', seller: 'chuy', name: 'Papel picado', price: 90, icon: '🎉', note: 'Banderitas de colores para la pared.', rep: 1 },
  { id: 'deco_talavera', kind: 'decor', type: 'deco_talavera', mount: 'outside', seller: 'chuy', name: 'Maceta de talavera', price: 150, icon: '🏺', note: 'Azul y blanco, con su agave. Para la banqueta.', rep: 2 },
];

/** Dónde va cada decoración (Etapa 21.2). */
export const MOUNT_LABEL = { floor: 'Para el piso', wall: 'Para la pared', outside: 'Para la banqueta' };

export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((c) => [c.id, c]));

/** Lugares de la banqueta para la decoración (en orden). */
export const EXTERIOR_SLOTS = [
  { x: 1.2, z: 6.6, rotY: 0 },
  { x: -7.2, z: 6.6, rotY: 0 },
  { x: -4, z: 6.75, rotY: 0, wide: true },
  { x: 3.2, z: 6.6, rotY: 0 },
  { x: -9.2, z: 6.6, rotY: 0 },
  { x: -1.4, z: 6.75, rotY: 0, wide: true },
  { x: 8.5, z: 6.55, rotY: 0, arcade: true }, // maquinitas: en la esquina derecha, lejos de las cajas del mayorista
  { x: 9.4, z: 6.55, rotY: 0, arcade: true },
];

/** Aparato que prepara cada calentable (id del producto → id del aparato en el catálogo). */
export const DEVICE_EQUIPMENT = { microwave: 'microwave', water: 'water', coffee: 'coffee' };

/**
 * Lo que necesitas para abrir el día 1: un estante, un refri y STARTER_PACKS paquetes de cada producto
 * que traen, comprados con El Rápido (llega al momento). El dinero inicial alcanza EXACTO para eso
 * (Progress.starterBudget): si compras otra cosa, ya no te alcanza todo.
 */
export const STARTER_KIT = ['wall_shelf', 'fridge'];

/**
 * Etapa 20.2 — productos limitados: el Mayorista y El Rápido solo venden estos.
 * Todos los demás (jalapeños, queso, pollo, chocolates…) solo los vende el agente de productos
 * (ProductRep), cuando pasa por la tienda.
 */
export const BASE_PRODUCTS = new Set([
  'frijoles', 'atun', 'elote', 'salsas', // latas
  'agua', 'cola', 'cola_azul', 'leche', // refri
  'takis', 'chetos', 'paletas', 'chicles', // botanas
  'platano', 'manzana', 'tomate', 'limon', // frutas y verduras
  'maruchan', 'pizza', 'hotdog', 'cafe', 'cafe_leche', // calentables (con su aparato)
]);
/** ¿Se puede pedir al Mayorista / El Rápido? */
export const inSupplierCatalog = (id) => BASE_PRODUCTS.has(id);
export const STARTER_PACKS = 2;
