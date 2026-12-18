import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { makeDog } from './Visitors.js';
import { Assets } from '../world/models/Assets.js';
import { animateDog, animateParrot } from './critterAnim.js';
import { PETS_CONFIG as CFG } from '../data/gameConfig.js';

/**
 * Feedback 2026-12-18: "el perrito… sería más como mascotas. Agregar mascotas al juego estaría bien."
 * Las mascotas se compran en MueblesYa → Mascotas y viven en la tienda. A la clientela le caen bien:
 * cada mañana suben un poquito la reputación (CFG.dailyRep cada una). No hay que darles clic.
 *
 *  - Perrito: se pasea por los pasillos, se sienta un rato y mueve la cola cuando pasa un cliente cerca.
 *  - Perico: en su percha afuera, junto a la puerta. Mueve la cabeza y de vez en cuando silba.
 *  - Gatito (feedback 2026-12-18, imagen guía): se pasea más despacio y se sienta seguido.
 *  - Pecera: en su banquito afuera, junto a la ventana; el pez dorado nada en círculos.
 */
export const PETS = [
  { id: 'perro', name: 'Perrito', icon: '🐕', price: 350, note: 'Se pasea por la tienda y saluda a los clientes moviendo la cola.' },
  { id: 'perico', name: 'Perico', icon: '🦜', price: 280, note: 'En su percha junto a la puerta: silba cuando llega gente.' },
  { id: 'gato', name: 'Gatito', icon: '🐈', price: 320, note: 'Se pasea por la tienda y se echa a descansar donde quiere.' },
  { id: 'pecera', name: 'Pecera', icon: '🐠', price: 220, note: 'Un pez dorado en su banquito junto a la ventana.' },
];

const DOG_SPEED = 1.3;
const CAT_SPEED = 1.0;

export class Pets {
  constructor(game) {
    this.game = game;
    this.owned = new Set();
    this.dog = null;
    this.parrot = null;
    this.cat = null;
    this.fishbowl = null;
    game.events.on('day:start', ({ day }) => {
      if (day > 1 && this.owned.size) game.reputation?.add(CFG.dailyRep * this.owned.size, 'pets');
    });
  }

  has(id) {
    return this.owned.has(id);
  }

  buy(id) {
    if (!CFG.enabled) return false;
    const pet = PETS.find((p) => p.id === id);
    if (!pet || this.owned.has(id)) return { ok: false, reason: 'Ya es tuyo.' };
    if (!this.game.wallet.canAfford(pet.price)) return { ok: false, reason: 'No te alcanza.' };
    this.game.wallet.spend(pet.price);
    this._add(id);
    this.game.events.emit('pets:changed', { id });
    return { ok: true };
  }

  _add(id) {
    this.owned.add(id);
    if (id === 'perro' && !this.dog) {
      const kit = Assets.staffModel('pet_dog'); // feedback 2026-12-18: el perrito hecho en Blender
      const model = kit ?? makeDog();
      const { x, z } = this.game.grid.cellToWorld(9, 9);
      model.position.set(x, this.game.customers.floorHeightAt(z), z);
      this.game.world.add(model);
      this.dog = { model, kit: !!kit, route: [], t: 2, phase: 0, sit: 0, happy: 0 };
    }
    if (id === 'perico' && !this.parrot) {
      const kit = Assets.staffModel('pet_parrot');
      const model = kit ?? makeParrot();
      const { x } = this.game.grid.cellToWorld(10, 10);
      model.position.set(x - 1.45, this.game.customers.floorHeightAt(7.1), 7.1);
      model.rotation.y = 0.3;
      if (!kit) model.scale.setScalar(1.3);
      this.game.world.add(model);
      this.parrot = { model, kit: !!kit, phase: 0, whistle: 6 };
    }
    if (id === 'gato' && !this.cat) {
      const model = Assets.staffModel('pet_cat');
      if (model) {
        const { x, z } = this.game.grid.cellToWorld(4, 6);
        model.position.set(x, this.game.customers.floorHeightAt(z), z);
        this.game.world.add(model);
        this.cat = { model, kit: true, route: [], t: 3, phase: 0, sit: 0, happy: 0, speed: CAT_SPEED, sitChance: 0.65 };
      }
    }
    if (id === 'pecera' && !this.fishbowl) {
      const model = Assets.staffModel('pet_fishbowl');
      if (model) {
        const { x } = this.game.grid.cellToWorld(10, 10);
        model.position.set(x - 2.45, this.game.customers.floorHeightAt(7.15), 7.15);
        model.rotation.y = 0.2;
        this.game.world.add(model);
        this.fishbowl = { model, t: 0 };
      }
    }
  }

  update(dt) {
    const gdt = dt * this.game.dayCycle.speed;
    if (this.dog) this._updateDog(this.dog, gdt);
    if (this.cat) this._updateDog(this.cat, gdt);
    if (this.parrot) this._updateParrot(dt);
    if (this.fishbowl) this._updateFish(dt);
  }

  /** Perrito y gatito: se pasean, se sientan y se alegran cuando pasa un cliente. */
  _updateDog(d, dt) {
    const m = d.model;
    const cm = this.game.customers;
    let moving = false;
    if (d.happy > 0) d.happy -= dt;
    if (d.route.length) {
      const target = d.route[0];
      const to = new THREE.Vector3(target.x - m.position.x, 0, target.z - m.position.z);
      const dist = to.length();
      const step = (d.speed ?? DOG_SPEED) * dt;
      if (dist <= step) {
        m.position.x = target.x;
        m.position.z = target.z;
        d.route.shift();
      } else {
        m.position.addScaledVector(to.normalize(), step);
        const want = Math.atan2(to.x, to.z);
        m.rotation.y += Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)) * Math.min(1, dt * 8);
      }
      m.position.y = cm.floorHeightAt(m.position.z);
      moving = true;
    } else {
      d.t -= dt;
      if (d.t <= 0) {
        d.t = 4 + Math.random() * 8;
        d.sit = Math.random() < (d.sitChance ?? 0.4) ? d.t : 0; // a veces se sienta en vez de caminar
        if (!d.sit) {
          const cell = this._randomCell();
          const route = cell && cm.routeToCell(m.position, cell);
          if (route) d.route = route;
        }
      }
    }
    // Mueve la cola si un cliente pasa cerca.
    if (!d.happy && cm.customers?.some?.((c) => c.state !== 'gone' && c.position?.distanceToSquared(m.position) < 1.6)) d.happy = 2;
    if (d.kit) return animateDog(m, dt, { moving, happy: d.happy > 0, sitting: d.sit > 0 });
    const p = m.userData.parts;
    d.phase += dt * (moving ? 12 : 3);
    const swing = moving ? Math.sin(d.phase) * 0.6 : 0;
    p.legs.forEach((l, i) => (l.rotation.x = (i % 2 ? swing : -swing) * (i < 2 ? 1 : -1)));
    const sitting = !moving && d.sit > 0;
    p.legs[2].rotation.x = p.legs[3].rotation.x = sitting ? -1.2 : p.legs[2].rotation.x;
    p.tail.rotation.y = Math.sin(d.phase * (d.happy > 0 ? 4 : 1)) * (d.happy > 0 ? 0.9 : 0.3);
    p.head.rotation.z = d.happy > 0 ? Math.sin(d.phase * 2) * 0.15 : 0;
  }

  /** El pez dorado nada en círculos, con vueltas lentas y un meneíto de cola. */
  _updateFish(dt) {
    const f = this.fishbowl;
    const fish = f.model.userData.parts?.fish;
    if (!fish) return;
    f.t += dt;
    const a = f.t * 0.9 + Math.sin(f.t * 0.37) * 0.6;
    const r = fish.userData.rest.pos;
    fish.position.set(r.x + Math.cos(a) * 0.085, r.y + Math.sin(f.t * 1.3) * 0.02 - 0.03, r.z + Math.sin(a) * 0.085); // pecera más grande (kit v7)
    fish.rotation.y = -a + Math.sin(f.t * 9) * 0.15;
  }

  _randomCell() {
    const nav = this.game.customers?.nav;
    for (let i = 0; i < 20; i++) {
      const cell = [Math.floor(Math.random() * 12), Math.floor(Math.random() * 11)];
      if (!nav || nav.isWalkable(cell[0], cell[1])) return cell;
    }
    return null;
  }

  _updateParrot(dt) {
    const p = this.parrot;
    p.phase += dt;
    p.whistle -= p.model.userData.parts ? dt : 0;
    if (p.model.userData.parts) {
      animateParrot(p.model, dt, { whistle: p.whistle < 0.6 && p.whistle > 0 });
      if (p.whistle <= 0) {
        p.whistle = 10 + Math.random() * 14;
        if (this.game.views.current?.id === 'market' && this.game.dayCycle.isOpen) SFX.sparkle?.();
      }
      return;
    }
    const { head, body } = p.model.userData;
    head.rotation.y = Math.sin(p.phase * 0.9) * 0.6;
    head.position.y = 0.2 + Math.max(0, Math.sin(p.phase * 5)) * 0.015;
    p.whistle -= dt;
    body.rotation.z = p.whistle < 0.6 && p.whistle > 0 ? Math.sin(p.phase * 30) * 0.08 : 0;
    if (p.whistle <= 0) {
      p.whistle = 10 + Math.random() * 14;
      if (this.game.views.current?.id === 'market' && this.game.dayCycle.isOpen) SFX.sparkle?.();
    }
  }

  serialize() {
    return { owned: [...new Set([...this.owned, ...(this._kept ?? [])])] };
  }

  load(data = {}) {
    if (!CFG.enabled) return void (this._kept = data.owned ?? []); // escondidas: se guardan, no salen
    for (const id of data.owned ?? []) this._add(id);
  }
}

/** Perico verde en su percha (palo con base). Mira hacia +Z. */
function makeParrot() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, roughness: 0.8 });
  const green = new THREE.MeshStandardMaterial({ color: 0x3fbf5a, roughness: 0.7 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf6c344, roughness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: 0xe85d4a, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 });
  const mesh = (geo, mat, x, y, z, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.05, 10), wood, 0, 0.025, 0);
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), wood, 0, 0.67, 0);
  const bar = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), wood, 0, 1.32, 0);
  bar.rotation.z = Math.PI / 2;
  const body = new THREE.Group();
  body.position.set(0, 1.34, 0);
  g.add(body);
  mesh(new THREE.BoxGeometry(0.13, 0.2, 0.12), green, 0, 0.1, 0, body);
  mesh(new THREE.BoxGeometry(0.11, 0.1, 0.02), yellow, 0, 0.08, 0.06, body); // pechito
  const tail = mesh(new THREE.BoxGeometry(0.06, 0.2, 0.03), red, 0, -0.02, -0.07, body);
  tail.rotation.x = -0.5;
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.02, 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x2b8f44 }), s * 0.075, 0.1, -0.01, body);
  const head = new THREE.Group();
  head.position.set(0, 0.2, 0.01);
  body.add(head);
  mesh(new THREE.BoxGeometry(0.11, 0.1, 0.1), green, 0, 0.03, 0, head);
  mesh(new THREE.BoxGeometry(0.04, 0.05, 0.05), yellow, 0, 0.01, 0.07, head); // pico
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.02, 0.02, 0.01), dark, s * 0.056, 0.045, 0.02, head);
  g.userData = { head, body };
  return g;
}
