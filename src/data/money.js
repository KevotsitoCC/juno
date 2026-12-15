/**
 * Dinero (pesos MXN) para la caja.
 * Denominaciones del documento: monedas de 1, 2, 5, 10 y billetes de 20, 50, 100, 200, 500.
 * La caja del cambio nunca se acaba y NO cuenta en las ganancias del día.
 */
export const DENOMINATIONS = [
  { value: 1, kind: 'coin', color: 0xb8bcc2, label: '$1' },
  { value: 2, kind: 'coin', color: 0xb8bcc2, label: '$2' },
  { value: 5, kind: 'coin', color: 0xc9ccd1, label: '$5' },
  { value: 10, kind: 'coin', color: 0xd8b35a, label: '$10' },
  { value: 20, kind: 'bill', color: 0x5f8fd6, label: '$20' },
  { value: 50, kind: 'bill', color: 0xd06b9a, label: '$50' },
  { value: 100, kind: 'bill', color: 0xd9564a, label: '$100' },
  { value: 200, kind: 'bill', color: 0x5fae6a, label: '$200' },
  { value: 500, kind: 'bill', color: 0x9a7a5a, label: '$500' },
];

export const DENOMINATION_BY_VALUE = Object.fromEntries(DENOMINATIONS.map((d) => [d.value, d]));

/** Reglas de la reacción al recibir el cambio. */
export const CHANGE_RULES = {
  // Si falta poco (hasta esto o el 10 % del cambio) dice "Pensé que era más" y se va tranquilo.
  smallShortMax: 5,
  smallShortRatio: 0.1,
};

/**
 * Con cuánto paga un cliente: redondea hacia arriba a un billete "cómodo".
 * Ej. 43 → 50 (lo más común), 100 o 200.
 */
export function paymentFor(total) {
  if (Math.random() < 0.08 && total % 1 === 0) return total; // a veces paga exacto
  const options = [...new Set([10, 50, 100, 200, 500].map((s) => Math.ceil(total / s) * s))]
    .filter((v) => v >= total)
    .sort((a, b) => a - b);
  const r = Math.random();
  if (r < 0.55 || options.length < 2) return options[0];
  if (r < 0.85 || options.length < 3) return options[1];
  return options[2];
}

/** Descompone una cantidad en billetes y monedas (de mayor a menor). */
export function breakDown(amount) {
  const pieces = [];
  let rest = amount;
  for (const d of [...DENOMINATIONS].reverse()) {
    while (rest >= d.value) {
      pieces.push(d.value);
      rest -= d.value;
    }
  }
  return pieces;
}

export const formatMoney = (n) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-MX')}`;
