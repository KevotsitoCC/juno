import * as THREE from 'three';

/**
 * Fila de la caja. El lugar 0 es frente al mostrador; los demás forman la fila.
 * Cuando alguien sale, los de atrás avanzan (se les avisa con onQueueIndex).
 */
export class CheckoutQueue {
  /**
   * @param {import('./NavGrid.js').NavGrid} nav
   * @param {Array<[number, number]>} cells  celdas de la fila, empezando por la caja
   * @param {{x:number, z:number}} counterFace  punto al que mira quien está en la caja
   */
  constructor(nav, cells, counterFace, floorY) {
    this.slots = cells.map((cell, i) => {
      const c = nav.center(...cell);
      return { cell, position: new THREE.Vector3(c.x, floorY, c.z), face: null, index: i };
    });
    // Cada lugar mira al de adelante; el primero mira al cajero.
    this.slots.forEach((s, i) => {
      s.face = i === 0 ? new THREE.Vector3(counterFace.x, floorY, counterFace.z) : this.slots[i - 1].position.clone();
    });
    this.members = [];
  }

  get length() {
    return this.members.length;
  }

  /** Primer cliente de la fila (el que está o va hacia la caja). */
  get front() {
    return this.members[0] ?? null;
  }

  slot(index) {
    return this.slots[index];
  }

  /** @returns {number} lugar asignado, o -1 si la fila está llena */
  join(customer) {
    if (this.members.length >= this.slots.length) return -1;
    this.members.push(customer);
    return this.members.length - 1;
  }

  leave(customer) {
    const i = this.members.indexOf(customer);
    if (i === -1) return;
    this.members.splice(i, 1);
    for (let j = i; j < this.members.length; j++) this.members[j].onQueueIndex(j);
  }
}
