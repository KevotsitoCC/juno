/**
 * Proveedores (documento: "proveedores" para la mercancía).
 *  - costFactor: multiplica el costo base del producto.
 *  - delivery: 'now' llega al momento · 'next_day' llega al empezar el día siguiente.
 */
export const SUPPLIERS = [
  { id: 'rapido', name: 'Abarrotes El Rápido', costFactor: 1.1, delivery: 'now', note: 'Entrega al momento, un poco más caro.' },
  { id: 'mayorista', name: 'Mayorista del Centro', costFactor: 0.85, delivery: 'next_day', note: 'Más barato, llega al empezar el día siguiente.' },
];

export const SUPPLIERS_BY_ID = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s]));

/** Costo unitario de un producto con un proveedor. */
export const supplierUnitCost = (product, supplier) => Math.max(1, Math.round(product.cost * supplier.costFactor));
