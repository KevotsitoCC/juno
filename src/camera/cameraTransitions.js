/**
 * Transiciones entre vistas. Definir solo en un sentido:
 * el sentido contrario usa la misma transición (las rutas se invierten).
 *
 * Tipos:
 *  - 'shader': cubre la pantalla con ScreenTransition y cambia la cámara al quedar cubierta.
 *  - 'move':   la cámara viaja. path = waypoints; lookPath = punto al que mira
 *              en cada waypoint (misma cantidad), para no perder de vista algo.
 */
const ROUTES = {
  // timing en segundos: cubrir, pantalla cubierta, descubrir (~2.3 s en total).
  'market>cashier': { type: 'shader', timing: { cover: 0.9, hold: 0.45, reveal: 0.95 } },
  // Entrar a la tienda directo a los estantes: la misma transición que al cajero.
  'market>restock': { type: 'shader', timing: { cover: 0.9, hold: 0.45, reveal: 0.95 } },
  // De la calle al plano de la tienda: la cámara sube por encima del techo.
  'market>manage': { type: 'move', duration: 1.6, path: [[0.5, 14, 14]], lookPath: [[0.3, 0.5, 2]] },
  // Cajero ↔ Reponer: ruta en arco calculada en CashierView / RestockView (customTransition).
  // Etapa 16: Manage se abre desde la computadora (en la caja): la cámara sube por el techo.
  'cashier>manage': { type: 'move', duration: 1.5, path: [[5.4, 7.5, 0.2]], lookPath: [[3, 0, 0.5]] },
};

const DEFAULT = { type: 'move', duration: 1.2, path: null, lookPath: null };

export function getTransition(fromId, toId) {
  if (!fromId) return DEFAULT;
  const direct = ROUTES[`${fromId}>${toId}`];
  if (direct) return { ...DEFAULT, ...direct };
  const reverse = ROUTES[`${toId}>${fromId}`];
  if (reverse) {
    return {
      ...DEFAULT,
      ...reverse,
      path: reverse.path ? [...reverse.path].reverse() : null,
      lookPath: reverse.lookPath ? [...reverse.lookPath].reverse() : null,
    };
  }
  return DEFAULT;
}
