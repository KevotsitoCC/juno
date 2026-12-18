/**
 * Proveedores (documento: "proveedores" para la mercancía).
 *  - costFactor: multiplica el costo base del producto.
 *  - delivery: 'now' llega al momento · 'next_day' llega al empezar el día siguiente.
 *  - hidden: ya no se le puede pedir (feedback 2026-12-18: todo se pide para el día siguiente). El Rápido se queda
 *    solo como PRECIO DE REFERENCIA (dinero inicial, agente de productos, vendedor ambulante).
 *  Excepción: el primer pedido de la partida llega al momento (envío de bienvenida, ver Supplier.welcomeOrder).
 */
export const SUPPLIERS = [
  { id: 'rapido', name: 'Abarrotes El Rápido', costFactor: 1.1, delivery: 'now', hidden: true, note: 'Entrega al momento, un poco más caro.' },
  { id: 'mayorista', name: 'Mayorista del Centro', costFactor: 0.85, delivery: 'next_day', note: 'Más barato, llega al empezar el día siguiente.' },
];

/** Proveedores a los que se les puede pedir en el Mayorista. */
export const ORDER_SUPPLIERS = SUPPLIERS.filter((s) => !s.hidden);

export const SUPPLIERS_BY_ID = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s]));

/** Costo unitario de un producto con un proveedor. */
export const supplierUnitCost = (product, supplier) => Math.max(1, Math.round(product.cost * supplier.costFactor));
