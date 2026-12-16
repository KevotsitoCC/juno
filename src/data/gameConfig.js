/**
 * Valores de balance del juego (ajustables sin tocar la lógica).
 */
export const DAY_CONFIG = {
  openHour: 8, // el día empieza a las 8:00
  closeHour: 22, // a las 22:00 el mercado cierra solo
  gameMinutesPerSecond: 2, // a velocidad x1: un día de 14 h dura 7 min reales
  speeds: [1, 2, 3], // velocidades que el jugador puede elegir
};

export const CUSTOMER_CONFIG = {
  maxInStore: 8, // clientes dentro al mismo tiempo
  // Minutos de juego entre llegadas, según la hora (se interpola entre puntos).
  spawnIntervalByHour: [
    [8, 14],
    [10, 10],
    [13, 6], // hora de la comida
    [16, 10],
    [19, 6], // salida del trabajo
    [21, 12],
    [22, 16],
  ],
  walkSpeed: 1.4, // m/s
  itemsPerVisit: [1, 3], // mínimo y máximo de productos que buscan
  browseSeconds: [1.5, 3.5], // tiempo frente a un estante
  patienceMinutes: 40, // minutos de juego que esperan en la caja antes de irse
  queueSize: 5, // lugares en la fila (incluye al que está en la caja)
};


/** Dinero y proveedor (Etapa 4). */
/**
 * Reputación (0–100). Sube y baja con lo que pasa en la tienda; cambia cuántos clientes llegan.
 *  - spawnAt0 / spawnAt100: multiplicador del tiempo entre llegadas con reputación 0 y 100.
 *  - deltas: cuánto suma o resta cada evento.
 */
export const REPUTATION_CONFIG = {
  start: 50,
  spawnAt0: 1.8,
  spawnAt100: 0.6,
  deltas: {
    ok: 1, shortSmall: -1, shortBig: -4, overReturn: 0.5, overKept: 0,
    impatient: -3, no_stock: -2, queue_full: -1, dirty: -1, crowded: -0.5, too_expensive: -0.5, dislike: -1,
    good_answer: 0.5, bad_answer: -1.5,
    prep_missing: -0.5, // pidió un calentable que no había en la bodega
    closingPerCustomer: -1.5, // por cada cliente que seguía adentro a la hora de cierre
    coffee_good: 0.5, coffee_issue: -0.75, coffee_refused: -3, // café: perfecto · por cada detalle · casi vacío (no lo paga)
  },
  trashPerHour: -0.25, // por cada basura en el piso, cada hora de juego
};

/** Basura: probabilidad de que un cliente tire algo y cuántas caben como máximo. */
export const TRASH_CONFIG = { dropChance: 0.12, max: 30, dirtyAt: 4, spillShare: 0.3 }; // spillShare: parte de lo que tiran que es líquido

/** Mystery Shopper: probabilidad por cliente (máximo uno al día) y cuánto mueve la reputación. */
export const MYSTERY_CONFIG = { chance: 0.07, maxDelta: 10 };

/** Calentables: probabilidad de que un cliente pida uno en la caja. */
export const PREP_CONFIG = { orderChance: 0.22 };

/** Café: probabilidad de que el cliente pida cada accesorio. */
export const COFFEE_CONFIG = { wants: { lid: 0.85, stirrer: 0.5, sleeve: 0.5 } };

export const ECONOMY_CONFIG = {
  startMoney: 1500, // dinero con el que empieza el jugador (los muebles empiezan llenos)
  packSize: 6, // el proveedor vende por paquete de 6 unidades
  maxPacksPerLine: 10,
  // Crédito con el mayorista: unidades que te vende al día = base + reputación × perRep.
  // (Reputación 0 → 60 u · 56 → 194 u · 100 → 300 u.) Más confianza, más mercancía.
  dailyUnits: { base: 60, perRep: 2.4 },
  // "Reponer toda la tienda" de golpe cuesta tiempo: de min a max horas según cuánto acomodas.
  restockAllHours: { min: 2, max: 3, unitsForMax: 300 },
  // Recibo de luz (gasto fijo, Etapa 15): se cobra al cerrar CADA día, abras o no la tienda.
  // Los refris nunca se apagan; las lámparas y la caja, casi. Pesos por día.
  electricity: { base: 30, perFridge: 18, perCoffee: 8 },
};
