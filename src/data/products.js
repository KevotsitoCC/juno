/**
 * Catálogo de productos (documento de diseño de JUNO, versión 2).
 * Valores monetarios en PESOS (MXN).
 *
 * Campos:
 *  - id, name, category, unit (presentación)
 *  - marketPrice: precio del mercado (el del documento). Es el precio de venta inicial.
 *  - cost:        lo que cuesta al proveedor (provisional: ~70 % del precio del mercado,
 *                 se definirá con el inventario y los proveedores)
 *  - price:       precio de venta; el jugador lo cambia en la ficha del mueble (vista Manage)
 *  - prep:        solo calentables: { device, seconds } (microwave · water · coffee)
 *  - noStock:     no se pide al proveedor (el café sale de la cafetera)
 *  - storage:     dónde se acomoda (ver STORAGE_TYPES)
 *  - model:       id del modelo en public/models/products/<model>.glb
 * Beneficio = price - cost (ver getProfit).
 */

export const STORAGE_TYPES = {
  refrigerated: { label: 'Refrigerador', furniture: ['fridge'] },
  shelf: { label: 'Estante normal', furniture: ['shelf', 'wall_shelf'] },
  snack_rack: { label: 'Estante de papitas y dulces', furniture: ['snack_rack'] },
  produce: { label: 'Canastas de frutas y verduras', furniture: ['produce_stand'] },
  prep: { label: 'Se prepara en la caja', furniture: [] },
};

export const CATEGORIES = {
  meat: 'Carne',
  dairy: 'Lácteos',
  produce: 'Frutas y Verduras',
  canned: 'Latas',
  candy: 'Dulces',
  chips: 'Papitas',
  drinks: 'Refrescos',
  hot: 'Calentables',
};

export const COST_RATIO = 0.7;

const p = (id, name, category, unit, marketPrice, storage) => ({
  id,
  name,
  category,
  unit,
  marketPrice,
  cost: Math.round(marketPrice * COST_RATIO),
  price: marketPrice,
  storage,
  model: id,
});

// Etapa 17: las marcas son parodias inventadas (Tokis, Chesitos, Cola Loca…), no marcas reales.
// Los id (takis, chetos, maruchan…) no cambian para no romper partidas guardadas ni los modelos 3D.
export const PRODUCTS = [
  // Carne
  p('pollo', 'Pollo', 'meat', '1 kg', 85, 'refrigerated'),
  p('jamon', 'Jamón', 'meat', 'paquete 250 g', 55, 'refrigerated'),
  p('salchichas', 'Salchichas', 'meat', 'paquete 500 g', 45, 'refrigerated'),
  p('salmon', 'Salmón', 'meat', '500 g', 220, 'refrigerated'),
  p('pescado', 'Pescado', 'meat', '1 kg', 120, 'refrigerated'),
  // Lácteos
  p('leche', 'Leche', 'dairy', '1 L', 29, 'refrigerated'),
  p('queso', 'Queso', 'dairy', '400 g', 85, 'refrigerated'),
  p('crema', 'Crema', 'dairy', '250 ml', 35, 'refrigerated'),
  p('yogurt', 'Yogurt', 'dairy', '1 kg', 50, 'refrigerated'),
  // Frutas y Verduras
  p('manzana', 'Manzana', 'produce', '1 kg', 40, 'produce'),
  p('zanahoria', 'Zanahoria', 'produce', '1 kg', 18, 'produce'),
  p('tomate', 'Tomate', 'produce', '1 kg', 45, 'produce'),
  p('cebolla', 'Cebolla', 'produce', '1 kg', 35, 'produce'),
  p('limon', 'Limón', 'produce', '1 kg', 35, 'produce'),
  p('platano', 'Plátano', 'produce', '1 kg', 22, 'produce'),
  p('cilantro', 'Cilantro', 'produce', '1 manojo', 12, 'produce'),
  // Latas
  p('jalapenos', 'Jalapeños', 'canned', 'lata 220 g', 24, 'shelf'),
  p('leche_condensada', 'Leche Condensada', 'canned', 'lata 387 g', 32, 'shelf'),
  p('salsas', 'Salsa', 'canned', '250 g', 25, 'shelf'),
  p('elote', 'Granos de elote', 'canned', 'lata 220 g', 22, 'shelf'),
  p('frijoles', 'Frijoles', 'canned', 'lata 430 g', 25, 'shelf'),
  p('atun', 'Atún', 'canned', 'lata 140 g', 24, 'shelf'),
  // Dulces (en el estante de papitas)
  p('paletas', 'Paletas', 'candy', 'pieza', 5, 'snack_rack'),
  p('caramelo', 'Caramelo', 'candy', 'bolsa pequeña', 15, 'snack_rack'),
  p('chocolates', 'Chocolates', 'candy', 'pieza', 18, 'snack_rack'),
  p('chicles', 'Chicles', 'candy', 'paquete', 15, 'snack_rack'),
  // Papitas
  p('takis', 'Tokis Fuego', 'chips', 'bolsa mediana', 22, 'snack_rack'),
  p('chetos', 'Chesitos', 'chips', 'bolsa mediana', 20, 'snack_rack'),
  p('chips', 'Chipotas', 'chips', 'bolsa mediana', 22, 'snack_rack'),
  // Refrescos
  p('cola', 'Cola Loca', 'drinks', '600 ml', 20, 'refrigerated'),
  p('cola_azul', 'Cola Azulita', 'drinks', '600 ml', 20, 'refrigerated'),
  p('agua', 'Agua', 'drinks', 'botella 1 L', 15, 'refrigerated'),
  // Calentables: se piden en la caja y se preparan atrás (microondas, garrafón de agua caliente, cafetera).
  { ...p('pizza', 'Pizza', 'hot', 'individual', 45, 'prep'), prep: { device: 'microwave', seconds: 4, cook: 45 } }, // cook: segundos del empaque (Etapa 19)
  { ...p('maruchan', 'Sopa Marucha', 'hot', 'vaso', 22, 'prep'), prep: { device: 'water', seconds: 3 } },
  { ...p('hotdog', 'Hot Dog', 'hot', 'pieza', 25, 'prep'), prep: { device: 'microwave', seconds: 3, cook: 30 } },
  // Café (documento JUNO 2D): negro o con leche; se sirve a mano en la cafetera (cashier/CoffeeStation.js).
  { ...p('cafe', 'Café negro', 'hot', 'vaso', 18, 'prep'), cost: 5, model: null, noStock: true, coffee: 'negro', prep: { device: 'coffee', seconds: 3 } },
  { ...p('cafe_leche', 'Café con leche', 'hot', 'vaso', 22, 'prep'), cost: 7, model: null, noStock: true, coffee: 'leche', prep: { device: 'coffee', seconds: 3 } },
];

export const PRODUCTS_BY_ID = Object.fromEntries(PRODUCTS.map((pr) => [pr.id, pr]));

/** Precio de venta máximo que se puede poner (el doble del precio del mercado). */
export const maxPrice = (product) => product.marketPrice * 2;

export const getProfit = (product) => product.price - product.cost;
