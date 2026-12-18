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
  lastArrivalHour: 21.5, // después de las 9:30 pm ya no llegan clientes nuevos (cierre a las 10)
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
  start: 0, // feedback 2026-12-16: tienda nueva, nadie te conoce todavía (antes 50)
  gainFactor: 0.5, // lo que SUBE cuenta a la mitad: se gana poco a poco (lo que baja cuenta completo)
  spawnAt0: 1.5,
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
export const TRASH_CONFIG = {
  dropChance: 0.12,
  max: 30,
  dirtyAt: 4,
  spillShare: 0.3, // parte de lo que tiran que es líquido
  // Feedback 2026-12-17: el bote sí ayuda. Parte de la basura que va al bote, por nivel (1, 2, 3).
  binCatch: [0.45, 0.65, 0.8],
  binUpgrade: [0, 150, 320], // precio para subir al nivel 2 y al 3 (MueblesYa)
};

/** Mystery Shopper: probabilidad por cliente (máximo uno al día) y cuánto mueve la reputación. */
export const MYSTERY_CONFIG = { chance: 0.07, maxDelta: 10 };

/**
 * Progresión (Etapa 20). ramp: por día [multiplicador del tiempo entre clientes, máximo dentro de la tienda].
 * El día 1 llegan muy pocos (mientras aprendes); desde el día 6 ya es lo normal.
 */
export const PROGRESS_CONFIG = {
  ramp: [
    [3.2, 2],
    [2.3, 3],
    [1.7, 4],
    [1.35, 5],
    [1.15, 6],
    [1, 8],
  ],
  // Feedback 2026-12-17: "limitar la compra de los objetos decorativos, y que no suban mucho la reputación".
  decorMax: 5, // adornos en total (puestos, guardados, en caja o por llegar)
  decorFadeDays: 3, // días en que se le pasa la novedad a cada adorno
  decorKeep: 0.25, // parte de su reputación que se queda para siempre
};

/**
 * Vendedor ambulante (Etapa 20): llega el día firstDay y luego cada everyDays días; se va a leaveHour.
 * Trae units unidades de 2 productos con productDiscount de descuento (vs. El Rápido) y una decoración
 * con decorDiscount. position: en la banqueta, a la IZQUIERDA de la puerta, en el mismo lugar que el agente
 * (feedback 2026-12-16: a la derecha se encimaba con las cajas del mayorista). Nunca vienen el mismo día.
 */
export const VENDOR_CONFIG = {
  firstDay: 2,
  everyDays: 3,
  leaveHour: 15,
  arriveSound: 'chuy_bell', // campanita de carrito al llegar (Music.SAMPLES)
  units: 12,
  productDiscount: 0.4,
  decorDiscount: 0.35,
  position: [-5.6, 0.12, 7.6], // mismo lugar que REP_CONFIG (antes [6.4, 0.12, 7.5], donde caen las cajas)
};

/**
 * Agente de productos nuevos (Etapa 20.2, ProductRep): pasa los días 3, 6, 9… (Don Chuy va los 2, 5, 8…).
 * Trae `offers` productos que el Mayorista no maneja, en cajas de `units`, a precio de El Rápido × priceFactor.
 */
export const REP_CONFIG = {
  firstDay: 3,
  everyDays: 3,
  leaveHour: 17,
  offers: 3,
  units: 12,
  priceFactor: 1,
  position: [-5.6, 0.12, 7.6],
};

/** Calentables: probabilidad de que un cliente pida uno en la caja. */
export const PREP_CONFIG = { orderChance: 0.22 };

/** Café: probabilidad de que el cliente pida cada accesorio. */
export const COFFEE_CONFIG = { wants: { lid: 0.85, stirrer: 0.5, sleeve: 0.5 } };

export const ECONOMY_CONFIG = {
  // Etapa 20: la tienda empieza vacía. El dinero inicial es EXACTO para un estante, un refri y surtirlos
  // (Progress.starterBudget); este número solo se usa si no se puede calcular.
  startMoney: 1500,
  packSize: 6, // el proveedor vende por paquete de 6 unidades
  maxPacksPerLine: 10,
  // Crédito con el mayorista: unidades que te vende al día = base + reputación × perRep.
  // (Reputación 0 → 60 u · 56 → 194 u · 100 → 300 u.) Más confianza, más mercancía.
  dailyUnits: { base: 120, perRep: 1.4 }, // con reputación 0 ya alcanza para surtir (antes 60 + 2.4/punto)
  // "Reponer toda la tienda" de golpe cuesta tiempo: de min a max horas según cuánto acomodas.
  restockAllHours: { min: 2, max: 3, unitsForMax: 300 },
  // Recibo de luz (gasto fijo, Etapa 15): se cobra al cerrar CADA día, abras o no la tienda.
  // Los refris nunca se apagan; las lámparas y la caja, casi. Pesos por día.
  electricity: { base: 30, perFridge: 18, perCoffee: 8 },
};

/**
 * Etapa 24: personajes especiales (story/Specials.js).
 *  thief:  ratero desde fromDay; chance por día; llega entre hours; catchRep al cacharlo.
 *  fake:   billetes falsos de $100+ desde fromDay; chance por pago (con detector se cachan solos).
 *  beto:   Don Beto (fiado): primer día, cada cuántos días vuelve a pedir, bonus por capítulo (parte de lo fiado
 *          que te regala al pagar), capítulos de la historia y reputación final.
 *  tricky: clientes mañosos desde fromDay; chance por venta.
 */
export const SPECIALS_CONFIG = {
  thief: { fromDay: 3, chance: 0.35, hours: [10, 19], catchRep: 1.5 },
  fake: { fromDay: 4, chance: 0.1 },
  beto: { firstDay: 2, everyDays: 3, bonus: [0.3, 0.5, 0.8], chapters: 3, finalRep: 3 },
  tricky: { fromDay: 3, chance: 0.12 },
};

/**
 * Etapa 25: clima y apagones (world/Weather.js) y visitantes (story/Visitors.js).
 *  rain / cloudy: probabilidad de lluvia y de nublado cada día (el resto, soleado).
 *  outage: apagón desde fromDay, chance por día, entre hours, dura minutes (de juego).
 *  dog: perrito callejero (chance por día; con lluvia, rainChance). alien: ovni de noche desde ufoDay;
 *  el alien viene a comprar visitAfter días después.
 */
export const WEATHER_CONFIG = {
  rain: 0.22,
  cloudy: 0.25,
  outage: { fromDay: 4, chance: 0.15, hours: [16.5, 20.5], minutes: [5, 6] }, // feedback 2026-12-18: apagón cortito (~5 min del reloj), sin planta de luz
};
/** Feedback 2026-12-18: mascotas (story/Pets.js). dailyRep = reputación que suma cada mascota cada mañana. */
// enabled: false = escondidas por ahora (feedback 2026-12-18, "comprarlas no sé qué tan buena idea sea"). El código y los
// modelos se quedan; las que ya tenías se guardan en la partida y regresan si se vuelve a prender.
export const PETS_CONFIG = { enabled: false, dailyRep: 0.3 };

export const VISITORS_CONFIG = {
  alien: { ufoDay: 5, ufoChance: 0.5, visitAfter: 2, tip: 80, rep: 2 },
};

/**
 * Etapa 26: empleados (story/Staff.js). wage = sueldo por día (se cobra cada mañana).
 *  cleaning.every: cada cuántos minutos de juego busca basura; sweep: minutos barriendo.
 *  delivery.every: minutos entre domicilios; trip: segundos reales fuera; fee: costo de envío que se cobra.
 *    ringFor: segundos reales que suena el teléfono antes de perderse el pedido; tip: propina si va completo;
 *    rep: reputación por un pedido completo (story/DeliveryPhone.js).
 *  cashier.queueAt: con cuántos en la fila empieza a cobrar; every: minutos de juego por cliente.
 */
/**
 * Maquinitas de la banqueta (rep 25, story/Arcades.js). Un niño por maquinita: llega, juega y se va.
 *  every: minutos de juego entre niños (cuando la maquinita está libre) · play: minutos jugando
 *  coin: lo que cuesta una ficha; cada niño echa de 1 a maxCoins. Lo que junten se cobra al cierre (ticket).
 */
export const ARCADE_CONFIG = {
  coin: 5,
  maxCoins: 3,
  play: [14, 26],
  machines: { arcade_lucha: { every: 34 }, arcade_turbo: { every: 22 } },
};

export const STAFF_CONFIG = {
  cleaning: { wage: 60, every: 6, sweep: 4 },
  security: { wage: 80 },
  delivery: { wage: 90, every: 90, trip: 12, fee: 25, ringFor: 25, tip: 10, rep: 0.5 },
  cashier: { wage: 120, queueAt: 3, every: 12 },
};
