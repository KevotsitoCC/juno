/**
 * Distribución inicial de los elementos personalizables.
 * interior: posiciones en el Grid (col, row) y rotación en pasos de 90°.
 *   rot 0 = frente a +Z (calle) · 1 = +X · 2 = -Z · 3 = -X
 *   products: qué productos están acomodados en el mueble (se reparten por secciones).
 * exterior: posición libre en metros.
 *
 * Nota: la pared trasera se "baja" en las vistas Mercado y Manage,
 * por eso ahí solo van góndolas dobles (se ven bien por ambos lados).
 */
/**
 * Etapa 20 (progresión): una partida nueva empieza solo con la caja, el mueble de atrás y la compu.
 * Lo demás se compra en la app "MueblesYa" (data/catalog.js). INITIAL_LAYOUT se queda como referencia
 * de una tienda completa (y para pruebas).
 */
export const BASE_IDS = ['counter', 'back-counter', 'desk', 'clean-cart'];

export const INITIAL_LAYOUT = {
  interior: [
    // Refrigeradores contra la pared izquierda, mirando al interior
    { id: 'fridge-1', type: 'fridge', col: 0, row: 1, rot: 1, products: ['cola', 'cola_azul', 'agua', 'cola'] },
    { id: 'fridge-2', type: 'fridge', col: 0, row: 3, rot: 1, products: ['leche', 'yogurt', 'queso', 'crema'] },
    { id: 'fridge-3', type: 'fridge', col: 0, row: 5, rot: 1, products: ['jamon', 'salchichas', 'pollo', 'agua'] },
    { id: 'fridge-4', type: 'fridge', col: 0, row: 7, rot: 1, products: ['salmon', 'pescado', 'leche', 'yogurt'] },
    // Frutas y verduras en canastas (contra la pared del fondo)
    { id: 'produce-1', type: 'produce_stand', col: 2, row: 0, rot: 0, products: ['manzana', 'platano', 'tomate', 'cebolla', 'limon', 'zanahoria'] },
    { id: 'produce-2', type: 'produce_stand', col: 4, row: 0, rot: 0, products: ['cilantro', 'tomate', 'platano', 'manzana', 'cebolla', 'limon'] },
    { id: 'produce-3', type: 'produce_stand', col: 7, row: 0, rot: 0, products: ['zanahoria', 'limon', 'manzana', 'tomate', 'platano', 'cilantro'] },
    { id: 'produce-4', type: 'produce_stand', col: 9, row: 0, rot: 0, products: ['cebolla', 'manzana', 'limon', 'platano', 'tomate', 'zanahoria'] },
    // Góndolas de productos normales
    { id: 'shelf-3', type: 'shelf', col: 2, row: 3, rot: 0, products: ['atun', 'frijoles', 'elote', 'jalapenos'] },
    { id: 'shelf-4', type: 'shelf', col: 7, row: 3, rot: 0, products: ['salsas', 'leche_condensada', 'atun', 'frijoles'] },
    { id: 'shelf-5', type: 'shelf', col: 2, row: 6, rot: 0, products: ['elote', 'jalapenos', 'salsas', 'atun'] },
    { id: 'shelf-6', type: 'shelf', col: 7, row: 6, rot: 0, products: ['frijoles', 'elote', 'salsas', 'leche_condensada'] },
    // Estante de papitas junto a la ventana, mirando al interior
    { id: 'snacks-1', type: 'snack_rack', col: 2, row: 9, rot: 2, products: ['takis', 'chetos', 'chips', 'chocolates', 'paletas', 'caramelo', 'chicles', 'takis'] },
    // Zona de caja: mostrador mirando a la tienda y mueble trasero
    { id: 'counter', type: 'counter', col: 12, row: 5, rot: 3 },
    { id: 'back-counter', type: 'back_counter', col: 14, row: 5, rot: 3 },
    // Etapa 16: computadora a la derecha del cajero (pedidos, banco, estantes, plano). Mira al cajero (+Z).
    { id: 'desk', type: 'computer_desk', col: 13, row: 4, rot: 0 },
    // Feedback 2026-12-17: carrito de limpieza a la derecha de la compu (clic = limpiar).
    { id: 'clean-cart', type: 'cleaning_cart', col: 14, row: 4, rot: 0 },
    { id: 'trash-1', type: 'trash_bin', col: 12, row: 10, rot: 0 },
  ],
  exterior: [
    { id: 'bench-1', type: 'bench', x: -4, z: 6.75, rotY: 0 }, // respaldo hacia la tienda, mira a la calle
    { id: 'planter-1', type: 'planter', x: 1.2, z: 6.6 },
    { id: 'planter-2', type: 'planter', x: -7.2, z: 6.6 },
  ],
};

/** Lo que trae una partida nueva (sin muebles de venta ni decoración). */
export const BASE_LAYOUT = {
  interior: INITIAL_LAYOUT.interior.filter((it) => BASE_IDS.includes(it.id)),
  exterior: [],
};
