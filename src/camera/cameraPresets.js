/**
 * Encuadres de cámara. Ajustar aquí para afinar cada vista.
 * position / target en metros; fov vertical de referencia para 16:9.
 */

/**
 * Lugar donde se para el cajero (a nivel del piso). Ahí está el prota (world/Prota.js),
 * visible solo en las vistas de tercera persona.
 */
export const CASHIER_SPOT = [5.9, 0.15, 1.0];

/** Ojos del cajero. */
const CASHIER_EYE = [CASHIER_SPOT[0], 1.78, CASHIER_SPOT[2]];

export const CAMERA_PRESETS = {
  // Desde la banqueta de enfrente, un poco elevada: fachada, letrero y calle.
  // Etapa 14: mira un poco más arriba para que se vean el cielo, las nubes y las gaviotas bajo la barra de arriba.
  market: { position: [0.5, 5.6, 22], target: [0.5, 3.6, 4.5], fov: 44 },
  // Panorámica alta para administrar (grid, estantes, basura).
  manage: { position: [0, 18.5, -12.5], target: [0, 0, 0.6], fov: 44 },
};

/**
 * Vista de cajero en primera persona: el cajero no camina, solo voltea
 * entre el mostrador y el mueble de atrás (cafetera y microondas).
 */
export const CASHIER_LOOKS = [
  { id: 'counter', label: 'Mostrador', position: CASHIER_EYE, target: [3.0, 0.85, 1.0], fov: 62 },
  // Etapa 16: a la derecha del cajero (−Z), el escritorio con la computadora.
  { id: 'computer', label: 'Computadora', position: [5.9, 1.72, 0.55], target: [6.25, 1.0, -1.0], fov: 58 }, // feedback 2026-12-17: un poco a la derecha, para ver también el carrito de limpieza
  // Al voltear, el cajero da medio paso hacia el mostrador para ver mejor el mueble.
  { id: 'prep', label: 'Microondas, cafetera y garrafón', position: [5.45, 1.8, 1.0], target: [9.0, 0.9, 1.0], fov: 60 },
];

/**
 * Mirar hacia abajo desde el mostrador: el cajón del dinero (vista "Cambio").
 * No entra en el giro izquierda/derecha; se llega desde el mostrador.
 */
export const CASHIER_DRAWER_LOOK = { id: 'drawer', label: 'Caja del cambio', position: [6.0, 1.72, 1.0], target: [5.45, 0.7, 1.0], fov: 60 };
