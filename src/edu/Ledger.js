import { CONCEPTS_BY_ID } from './concepts.js';
import { ECONOMY_CONFIG } from '../data/gameConfig.js';

/**
 * Capa educativa (convocatoria LUDOUTT): libro de cuentas del jugador.
 *  - Historial de días: ventas, costo de lo vendido, ganancia, pedidos y flujo de caja (se guarda con la partida).
 *  - Metas del día: 3 metas que salen del número de día (siempre las mismas para ese día),
 *    medidas con las estadísticas que ya lleva el juego.
 *  - Conceptos de la Libreta: se desbloquean con lo que pasa en el juego (se guardan en Settings,
 *    porque son del jugador aunque empiece otra partida).
 *
 * Eventos: 'edu:concept' { concept } · 'edu:dayClosed' { report }
 */
const CONCEPT_TRIGGERS = {
  'checkout:sale': ['ingreso', 'costo', 'ganancia', 'cambio'],
  'supplier:scheduled': ['inventario'],
  'supplier:delivered': ['inventario'],
  'prices:changed': ['margen', 'oferta_demanda'],
  'customer:tooExpensive': ['oferta_demanda'],
  'inventory:missed': ['venta_perdida'],
  'supplier:limit': ['credito'],
  'day:skipped': ['tiempo'],
};

/** Metas posibles. value(r) da el avance; goal(day) la meta; ok(r, goal) si se cumplió. */
const GOAL_TYPES = [
  {
    id: 'serve',
    text: (n) => `Atiende a ${n} clientes`,
    goal: (day) => Math.min(14, 4 + day),
    value: (r) => r.served,
    ok: (r, n) => r.served >= n,
  },
  {
    id: 'profit',
    text: (n) => `Gana $${n} de ganancia (ventas − costo)`,
    goal: (day) => Math.min(600, 60 + day * 40),
    value: (r) => r.gross,
    ok: (r, n) => r.gross >= n,
  },
  {
    id: 'exact',
    // Etapa 20.2 (queja del equipo): antes pedía CERO errores en todo el día y un solo error la tiraba aunque
    // después le dieras bien a muchos. Ahora cuenta a cuántos les diste el cambio exacto (o pagaron exacto).
    text: (n) => `Da el cambio exacto a ${n} clientes`,
    goal: (day) => Math.min(10, 2 + day),
    value: (r) => r.exact ?? 0,
    ok: (r, n) => (r.exact ?? 0) >= n,
  },
  {
    id: 'stock',
    text: () => 'Que nadie se quede sin encontrar un producto (máximo 1)',
    goal: () => 1,
    value: (r) => r.missed,
    ok: (r) => r.served >= 2 && r.missed <= 1,
    lowerIsBetter: true,
  },
  {
    id: 'margin',
    text: (n) => `Termina el día con margen de ${n} % o más`,
    goal: () => 25,
    value: (r) => r.margin,
    ok: (r, n) => r.sales > 0 && r.margin >= n,
  },
  {
    id: 'cash',
    text: () => 'Que entre más dinero del que gastas en pedidos',
    goal: () => 0,
    value: (r) => r.cashFlow,
    ok: (r) => r.income > 0 && r.cashFlow > 0,
  },
];

export class Ledger {
  constructor({ events, settings }) {
    this.events = events;
    this.settings = settings;
    this.history = []; // { day, sales, cost, gross, overLoss, shortGain, profit, income, spent, cashFlow, served, missed, goals }
    this.game = null; // se conecta en attach() (el resto de sistemas se crean después)

    for (const [name, ids] of Object.entries(CONCEPT_TRIGGERS)) {
      events.on(name, () => ids.forEach((id) => this.unlock(id)));
    }
    events.on('reputation:changed', ({ reason, delta }) => reason !== 'load' && delta && this.unlock('reputacion'));
  }

  attach(game) {
    this.game = game;
  }

  // ------------------------------------------------------------- Conceptos

  get unlocked() {
    return this.settings.get('concepts') ?? [];
  }

  unlock(id) {
    const list = this.unlocked;
    if (list.includes(id) || !CONCEPTS_BY_ID[id]) return;
    this.settings.set('concepts', [...list, id]);
    this.events.emit('edu:concept', { concept: CONCEPTS_BY_ID[id] });
  }

  // ------------------------------------------------------------ Números del día

  /** Números del día en curso (en vivo). */
  report() {
    const g = this.game;
    const s = g.checkout.stats;
    const sales = s.sales;
    const cost = s.cost ?? 0;
    const gross = sales - cost;
    const { income, spent, bills = 0 } = g.wallet.today;
    return {
      day: g.dayCycle.day,
      sales,
      cost,
      gross,
      overLoss: s.overLoss,
      shortGain: s.shortGain,
      exact: s.exact ?? 0,
      waste: s.waste ?? 0,
      bills,
      arcade: g.wallet.today.arcade ?? 0,
      profit: gross - s.overLoss + s.shortGain - (s.waste ?? 0) - bills + (g.wallet.today.arcade ?? 0),
      margin: sales ? Math.round((gross / sales) * 100) : 0,
      income,
      spent,
      cashFlow: income - spent - bills,
      served: s.served,
      missed: g.inventory.stats.missed,
      reputation: Math.round(g.reputation.value),
      repToday: Math.round(g.reputation.today),
    };
  }

  /** Las 3 metas del día (fijas para cada número de día). */
  goals(day = this.game.dayCycle.day) {
    // Revoltura estable: cada día ordena las metas con su propio "número de la suerte".
    const rank = (i) => {
      const x = Math.sin(day * 12.9898 + i * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    // El primer día, las metas básicas: atender, ganar y contar bien el cambio.
    const picks = day <= 1 ? GOAL_TYPES.slice(0, 3) : GOAL_TYPES.map((t, i) => [rank(i), t]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, t]) => t);
    return picks.map((t) => ({ id: t.id, goal: t.goal(day), text: t.text(t.goal(day)), type: t }));
  }

  /** Metas con su avance según el reporte. */
  goalStatus(r = this.report()) {
    return this.goals(r.day).map((g) => ({ id: g.id, text: g.text, goal: g.goal, value: g.type.value(r), done: g.type.ok(r, g.goal), lowerIsBetter: !!g.type.lowerIsBetter }));
  }

  /** Recibo de luz del día según los aparatos de la tienda (refris y cafetera). */
  electricityBill() {
    const E = ECONOMY_CONFIG.electricity;
    const items = [...this.game.furniture.items.values()];
    const fridges = items.filter((f) => f.type === 'fridge').length;
    const coffee = this.game.progress?.has('coffee') ?? items.some((f) => f.type === 'back_counter') ? 1 : 0; // Etapa 20: solo si ya compraste la cafetera
    return { total: E.base + fridges * E.perFridge + coffee * E.perCoffee, fridges };
  }

  /** Cierre del día: cobra la luz (una vez por día) y guarda el renglón en el historial. */
  closeDay() {
    const g = this.game;
    // Una vez por día: lo cobrado se guarda en wallet.today.bills (se guarda con la partida; al recargar no se cobra doble).
    if (!g.wallet.today.bills) {
      const bill = this.electricityBill();
      g.wallet.payBill(bill.total);
      this.unlock('gasto_fijo');
      this.events.emit('bill:paid', { amount: bill.total, fridges: bill.fridges });
    }
    g.arcades?.payout(); // maquinitas: lo que juntaron hoy entra a la caja al cierre
    const r = this.report();
    r.goals = this.goalStatus(r).map(({ id, text, done }) => ({ id, text, done }));
    this.history = this.history.filter((h) => h.day !== r.day);
    this.history.push(r);
    if (this.history.length > 60) this.history.shift();
    this.unlock('flujo');
    this.events.emit('edu:dayClosed', { report: r });
    return r;
  }

  /** Consejo según cómo le fue (una sola idea, la más importante). */
  lesson(r) {
    if (!r.served) return `Hoy no vendiste nada, pero la luz se paga igual: perdiste ${money(r.bills)}. Los refris no se apagan aunque cierres; abre temprano para cubrir ese gasto.`;
    if (r.profit < 0 && r.bills) return `Vendiste, pero no alcanzó para la luz (${money(r.bills)}): terminaste en ${money(r.profit)}. Atiende a más clientes o cuida tu margen.`;
    if (r.overLoss > 0) return `Perdiste ${money(r.overLoss)} por dar cambio de más. Antes de entregar, resta: pago − total.`;
    if (r.missed > 2) return `${r.missed} veces alguien buscó algo y no lo encontró. Esas son ventas perdidas: repón lo que se acaba primero.`;
    if (r.sales && r.margin < 18) return `Tu margen fue de ${r.margin} %: cada $100 que vendiste solo te dejaron $${r.margin}. Revisa tus precios o busca un proveedor más barato.`;
    if (r.cashFlow < 0) return 'Gastaste más en pedidos de lo que entró. No es malo si es mercancía que vas a vender: es una inversión, pero cuida tu efectivo.';
    if (r.shortGain > 0) return 'Diste cambio de menos. Aunque "ganes" unos pesos, el cliente se enoja y baja tu reputación.';
    return `¡Buen día! De cada $100 que vendiste te quedaron $${r.margin} de ganancia. Intenta mantener ese margen atendiendo a más clientes.`;
  }

  serialize() {
    return this.history;
  }

  load(history) {
    if (Array.isArray(history)) this.history = history.slice(-60);
  }
}

const money = (n) => `$${Math.round(n)}`;
