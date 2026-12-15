import { PRODUCTS, PRODUCTS_BY_ID, maxPrice } from '../data/products.js';

/**
 * Precios de venta (documento: "Cambiar precios" en la ficha del mueble).
 * El precio es por producto (igual en todos los muebles). Va de $1 al doble del precio del mercado.
 * Arriba del mercado, algunos clientes lo dejan por caro (CustomerManager.takeProduct);
 * abajo del mercado cuenta como oferta (al cliente impulsivo le molesta que no haya ofertas).
 *
 * Eventos: 'prices:changed' { productId, price }
 */
export class Pricing {
  constructor({ events }) {
    this.events = events;
  }

  set(productId, price) {
    const p = PRODUCTS_BY_ID[productId];
    if (!p) return false;
    const v = Math.max(1, Math.min(maxPrice(p), Math.round(price)));
    if (v === p.price) return false;
    p.price = v;
    this.events.emit('prices:changed', { productId, price: v });
    return true;
  }

  step(productId, delta) {
    return this.set(productId, PRODUCTS_BY_ID[productId].price + delta);
  }

  reset(productId) {
    return this.set(productId, PRODUCTS_BY_ID[productId].marketPrice);
  }

  /** Solo los precios cambiados (para guardar). */
  serialize() {
    return Object.fromEntries(PRODUCTS.filter((p) => p.price !== p.marketPrice).map((p) => [p.id, p.price]));
  }

  load(prices = {}) {
    for (const [id, price] of Object.entries(prices)) if (PRODUCTS_BY_ID[id]) PRODUCTS_BY_ID[id].price = price;
  }
}
