/**
 * Cursores dibujados (SVG en línea, sin archivos): una manita estilo caricatura.
 *  - point:    dedo índice (algo que se puede presionar: dinero, charola, aparatos, letreros)
 *  - grab:     mano abierta (algo que se puede agarrar y arrastrar)
 *  - grabbing: puño cerrado (mientras arrastras)
 * Cada valor es un "cursor" de CSS listo para usar, con respaldo del sistema.
 */
const INK = '#2b2430';
const SKIN = '#ffe2c2';

const svg = (body) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><g fill='${SKIN}' stroke='${INK}' stroke-width='1.8' stroke-linejoin='round' stroke-linecap='round'>${body}</g></svg>`,
  )}")`;

const OPEN = svg(
  `<path d='M9 17 V8.5 a1.8 1.8 0 0 1 3.6 0 V15 M12.6 14 V6 a1.8 1.8 0 0 1 3.6 0 V14 M16.2 14 V7 a1.8 1.8 0 0 1 3.6 0 V15 M19.8 15 V9.5 a1.8 1.8 0 0 1 3.6 0 V19 c0 5 -3 9 -8 9 h-1 c-3 0 -5 -1.5 -6.5 -4 l-3.4 -5.6 a1.9 1.9 0 0 1 3.1 -2.2 L9 19'/>`,
);
const FIST = svg(
  `<path d='M8 14 c0 -2 3 -2 3 0 c0 -2.4 3.6 -2.4 3.6 0 c0 -2.4 3.6 -2.4 3.6 0 c0 -2.2 3.6 -2.2 3.6 0.2 V20 c0 5 -3 8 -7.5 8 h-1 c-3.5 0 -5.3 -2 -5.3 -5.5 Z'/><path d='M11 14 v3 M14.6 14 v3 M18.2 14 v3' fill='none'/>`,
);
const POINT = svg(
  `<path d='M11 16 V5 a1.9 1.9 0 0 1 3.8 0 V13 c0 -2 3.4 -2 3.4 0.3 c0 -2 3.4 -2 3.4 0.4 c0 -1.8 3.2 -1.8 3.2 0.4 V20 c0 5 -3 8 -8 8 h-1 c-3 0 -5 -1.5 -6.4 -4 l-3 -5.2 a1.9 1.9 0 0 1 3 -2.3 L11 19'/>`,
);

export const CURSORS = {
  point: `${POINT} 12 3, pointer`,
  grab: `${OPEN} 16 12, grab`,
  grabbing: `${FIST} 16 14, grabbing`,
};
