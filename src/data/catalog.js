/**
 * Catálogo de la tienda de muebles "MueblesYa" (Etapa 20, progresión).
 * La partida empieza con la tienda vacía (caja, mueble de atrás y compu): todo lo demás se compra aquí.
 *
 *  - kind 'furniture': mueble con productos; se coloca en el Plano (Grid). products: listas de arranque
 *    (se van turnando para que dos estantes no salgan iguales; se cambian en la vista Reponer).
 *  - kind 'equipment': aparato del mueble de atrás; al comprarlo aparece y los clientes empiezan a pedirlo.
 *  - kind 'decor': decoración de la banqueta; va en el siguiente lugar libre de EXTERIOR_SLOTS.
 *
 * Precios en pesos. Equilibrio: un día normal deja ~$300–600; el primer aparato se junta en 2–3 días.
 */
export const CATALOG = [
  // Muebles
  {
    id: 'shelf', kind: 'furniture', type: 'shelf', name: 'Estante doble', price: 350, icon: '🗄️',
    note: 'Dos caras: abarrotes y latas. No va pegado a la pared.',
    products: [
      ['atun', 'frijoles', 'elote', 'salsas'],
      ['jalapenos', 'leche_condensada', 'atun', 'frijoles'],
      ['elote', 'salsas', 'jalapenos', 'atun'],
    ],
  },
  {
    id: 'fridge', kind: 'furniture', type: 'fridge', name: 'Refrigerador', price: 550, icon: '🧊',
    note: 'Refrescos, lácteos y carnes. Sube el recibo de luz.',
    products: [
      ['cola', 'cola_azul', 'agua', 'cola'],
      ['leche', 'yogurt', 'queso', 'crema'],
      ['jamon', 'salchichas', 'pollo', 'agua'],
    ],
  },
  {
    id: 'snack_rack', kind: 'furniture', type: 'snack_rack', name: 'Rack de botanas', price: 260, icon: '🍿',
    note: 'Papitas y dulces: se venden solitos.',
    products: [['takis', 'chetos', 'chips', 'chocolates', 'paletas', 'caramelo', 'chicles', 'takis']],
  },
  {
    id: 'produce_stand', kind: 'furniture', type: 'produce_stand', name: 'Canasta de frutas', price: 200, icon: '🧺',
    note: 'Frutas y verduras frescas.',
    products: [
      ['manzana', 'platano', 'tomate', 'cebolla', 'limon', 'zanahoria'],
      ['cilantro', 'tomate', 'platano', 'manzana', 'cebolla', 'limon'],
    ],
  },
  { id: 'trash_bin', kind: 'furniture', type: 'trash_bin', name: 'Bote de basura', price: 60, icon: '🗑️', note: 'Los clientes tiran menos al piso.' },

  // Aparatos (mueble de atrás)
  { id: 'microwave', kind: 'equipment', name: 'Microondas', price: 450, icon: '📟', note: 'Pizza y hot dogs: los clientes los piden en la caja.', unlocks: ['pizza', 'hotdog'] },
  { id: 'water', kind: 'equipment', name: 'Garrafón de agua caliente', price: 280, icon: '💧', note: 'Sopas instantáneas.', unlocks: ['maruchan'] },
  { id: 'coffee', kind: 'equipment', name: 'Cafetera', price: 600, icon: '☕', note: 'Café negro y con leche, con sus accesorios. Sube la luz.', unlocks: ['cafe', 'cafe_leche'] },

  // Decoración (banqueta)
  { id: 'planter', kind: 'decor', type: 'planter', name: 'Maceta', price: 90, icon: '🪴', note: 'La banqueta se ve más bonita.', rep: 1 },
  { id: 'bench', kind: 'decor', type: 'bench', name: 'Banca', price: 180, icon: '🪑', note: 'Para que la gente se siente afuera.', rep: 2 },
];

export const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((c) => [c.id, c]));

/** Lugares de la banqueta para la decoración (en orden). */
export const EXTERIOR_SLOTS = [
  { x: 1.2, z: 6.6, rotY: 0 },
  { x: -7.2, z: 6.6, rotY: 0 },
  { x: -4, z: 6.75, rotY: 0, wide: true },
  { x: 3.2, z: 6.6, rotY: 0 },
  { x: -9.2, z: 6.6, rotY: 0 },
  { x: -1.4, z: 6.75, rotY: 0, wide: true },
];

/** Aparato que prepara cada calentable (id del producto → id del aparato en el catálogo). */
export const DEVICE_EQUIPMENT = { microwave: 'microwave', water: 'water', coffee: 'coffee' };

/**
 * Lo que necesitas para abrir el día 1: un estante, un refri y STARTER_PACKS paquetes de cada producto
 * que traen, comprados con El Rápido (llega al momento). El dinero inicial alcanza EXACTO para eso
 * (Progress.starterBudget): si compras otra cosa, ya no te alcanza todo.
 */
export const STARTER_KIT = ['shelf', 'fridge'];
export const STARTER_PACKS = 2;
