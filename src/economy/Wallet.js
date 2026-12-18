import { ECONOMY_CONFIG } from '../data/gameConfig.js';

/**
 * Dinero del jugador (pesos). Se queda de un día a otro.
 *  - Entra: lo cobrado en la caja menos el cambio entregado ('checkout:sale').
 *  - Sale: pedidos al proveedor (spend) y gastos fijos como la luz (payBill: se paga aunque no alcance → saldo negativo).
 * La caja del cambio no cuenta (es infinita).
 *
 * Eventos: 'wallet:changed' { money, today: { income, spent } }
 */
export class Wallet {
  constructor({ events }) {
    this.events = events;
    this.money = ECONOMY_CONFIG.startMoney;
    this.today = { income: 0, spent: 0, bills: 0 };

    events.on('checkout:sale', ({ paid, given, total, result }) => {
      // Si el cliente devolvió lo de más, en caja quedó exactamente el total.
      this._add(result === 'overReturn' ? total : paid - given);
    });
    events.on('day:start', () => {
      this.today = { income: 0, spent: 0, bills: 0 };
      this._emit();
    });
  }

  canAfford(amount) {
    return amount <= this.money;
  }

  /** Paga algo. Devuelve false si no alcanza. */
  spend(amount) {
    if (!this.canAfford(amount)) return false;
    this.money -= amount;
    this.today.spent += amount;
    this._emit();
    return true;
  }

  /** Gasto fijo (recibo de luz): siempre se paga, aunque quede en negativo. */
  payBill(amount) {
    this.money -= amount;
    this.today.bills = (this.today.bills || 0) + amount; // partidas viejas no traen bills
    this._emit();
  }

  /** Etapa 24: dinero que se pierde (billete falso, robo…). Siempre se descuenta. */
  lose(amount) {
    this.money -= amount;
    this.today.spent += amount;
    this._emit();
  }

  /** Etapa 24: dinero que entra fuera de la caja (Don Beto paga lo fiado). */
  receive(amount) {
    this._add(amount);
  }

  _add(amount) {
    this.money += amount;
    this.today.income += amount;
    this._emit();
  }

  _emit() {
    this.events.emit('wallet:changed', { money: this.money, today: { ...this.today } });
  }
}
