import * as THREE from 'three';
import { TRASH_CONFIG } from '../data/gameConfig.js';

/**
 * Basura en el piso de la tienda (documento: "Limpiar basura con el cursor").
 *  - Los clientes a veces tiran algo mientras compran (drop).
 *  - En la vista Manage se limpia pasando el cursor con el botón presionado, o con clic.
 *  - Mucha basura baja la reputación (Reputation.tick) y molesta a algunos clientes.
 *
 * Geometrías y materiales compartidos: cada pieza es una malla pequeña (hay pocas).
 * Eventos: 'trash:changed' { count }
 */
const KINDS = [
  { geo: new THREE.IcosahedronGeometry(0.06, 0), color: 0xf2efe6, y: 0.05 }, // papel hecho bola
  { geo: new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8), color: 0xc84b3c, y: 0.035, lying: true }, // lata
  { geo: new THREE.BoxGeometry(0.16, 0.012, 0.1), color: 0xf2b134, y: 0.008 }, // envoltura
  { geo: new THREE.BoxGeometry(0.1, 0.01, 0.1), color: 0x8fbf5a, y: 0.006 }, // cáscara
];
const MATERIALS = KINDS.map((k) => new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.8, flatShading: true }));

export class Trash {
  constructor({ events, floorY }) {
    this.events = events;
    this.floorY = floorY;
    this.group = new THREE.Group();
    this.group.name = 'Trash';
    this.pieces = [];
    this._shrinking = [];
  }

  get count() {
    return this.pieces.length;
  }

  get isDirty() {
    return this.pieces.length >= TRASH_CONFIG.dirtyAt;
  }

  /** Tira una basura cerca de un punto del piso. */
  drop(x, z) {
    if (this.pieces.length >= TRASH_CONFIG.max) return;
    const i = Math.floor(Math.random() * KINDS.length);
    const k = KINDS[i];
    const mesh = new THREE.Mesh(k.geo, MATERIALS[i]);
    mesh.position.set(x + (Math.random() - 0.5) * 0.5, this.floorY + k.y, z + (Math.random() - 0.5) * 0.5);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    if (k.lying) mesh.rotation.z = Math.PI / 2;
    mesh.castShadow = true;
    mesh.userData.isTrash = true;
    this.group.add(mesh);
    this.pieces.push(mesh);
    this._emit();
  }

  /** Limpia una pieza (con una pequeña animación). */
  clean(mesh) {
    const i = this.pieces.indexOf(mesh);
    if (i === -1) return false;
    this.pieces.splice(i, 1);
    mesh.userData.isTrash = false;
    this._shrinking.push({ mesh, t: 0 });
    this._emit();
    return true;
  }

  clear() {
    this.pieces.forEach((m) => m.removeFromParent());
    this.pieces = [];
    this._emit();
  }

  update(dt) {
    for (const s of this._shrinking) {
      s.t += dt / 0.2;
      s.mesh.scale.setScalar(Math.max(0.001, 1 - s.t));
      s.mesh.position.y += dt * 0.6;
      if (s.t >= 1) s.mesh.removeFromParent();
    }
    this._shrinking = this._shrinking.filter((s) => s.t < 1);
  }

  /** Posiciones para guardar la partida. */
  serialize() {
    return this.pieces.map((m) => [+m.position.x.toFixed(2), +m.position.z.toFixed(2)]);
  }

  _emit() {
    this.events.emit('trash:changed', { count: this.pieces.length });
  }
}
