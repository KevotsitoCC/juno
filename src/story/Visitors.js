import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { VISITORS_CONFIG as CFG } from '../data/gameConfig.js';

/**
 * Etapa 25 (lista del equipo 2026-12-17): "eventos aleatorios, llegan animales" y "un alien que pase encima y
 * que tiempo después te pase a comprar".
 *
 * (El perrito callejero se quitó el 2026-12-18: ahora hay mascotas que compras, ver story/Pets.js.)
 *
 * OVNI Y ALIEN: una noche (desde CFG.alien.ufoDay) un platillo pasa volando sobre la calle con su rayo de luz.
 *   CFG.alien.visitAfter días después llega un cliente verde de antenitas: compra normal, habla raro y deja
 *   propina y reputación ("cinco estrellas, volveré").
 */
const UFO_Y = 8.2; // altura del ovni: que se vea en la vista de la calle

export class Visitors {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.ufo = null;
    this.ufoAt = null;
    this.alien = { seenUfo: false, visitDay: null, visited: false, at: null };
    game.events.on('day:start', ({ day }) => this._newDay(day));
    game.events.on('checkout:begin', ({ customer }) => customer.special?.alien && this._alienAtCounter(customer));
    game.events.on('checkout:sale', ({ customer }) => customer?.special?.alien && this._alienPaid(customer));
  }

  _newDay(day) {
    const a = this.alien;
    this.ufoAt = !a.seenUfo && day >= CFG.alien.ufoDay && Math.random() < CFG.alien.ufoChance ? rand(20, 21.6) : null;
    a.at = !a.visited && a.visitDay != null && day >= a.visitDay ? rand(11, 18) : null;
  }

  update(dt) {
    const dc = this.game.dayCycle;
    if (dc.isOpen) {
      if (this.ufoAt != null && dc.hour >= this.ufoAt && !this.ufo) {
        this.ufoAt = null;
        this._flyUfo();
      }
      if (this.alien.at != null && dc.hour >= this.alien.at) {
        this.alien.at = null;
        const c = this.game.customers.spawnSpecial({ typeId: 'alien', items: 1, special: { alien: true } });
        if (c) this._dressAlien(c);
        else this.alien.at = dc.hour + 1;
      }
    }
    if (this.ufo) this._updateUfo(dt);
  }

  // ------------------------------------------------------------------ OVNI

  _flyUfo() {
    const ufo = makeUfo();
    const dir = Math.random() < 0.5 ? 1 : -1;
    ufo.position.set(-dir * 45, UFO_Y, 11);
    this.game.world.add(ufo);
    this.ufo = { model: ufo, dir, t: 0 };
    this.alien.seenUfo = true;
    this.alien.visitDay = this.game.dayCycle.day + CFG.alien.visitAfter;
    SFX.whoosh();
    setTimeout(() => SFX.sparkle(), 600);
    this.game.hud?.notices?.toast('👽 ¿Viste eso? Algo pasó volando sobre la tienda… Mira el cielo.');
    this.game.events.emit('ufo:seen', {});
  }

  _updateUfo(dt) {
    const u = this.ufo;
    u.t += dt;
    const m = u.model;
    m.position.x += u.dir * 9 * dt;
    m.position.y = UFO_Y + Math.sin(u.t * 2.2) * 0.5;
    m.rotation.y += dt * 2.5;
    m.rotation.z = Math.sin(u.t * 1.7) * 0.12;
    const beam = m.userData.beam;
    beam.material.opacity = 0.18 + Math.max(0, Math.sin(u.t * 5)) * 0.2;
    // Las lucecitas parpadean en orden.
    m.userData.lights.forEach((l, i) => (l.material.emissiveIntensity = (Math.floor(u.t * 8) + i) % 3 === 0 ? 2.2 : 0.3));
    if (Math.abs(m.position.x) > 50) {
      m.removeFromParent();
      this.ufo = null;
    }
  }

  // ------------------------------------------------------------------ Alien

  _dressAlien(c) {
    const green = new THREE.MeshStandardMaterial({ color: 0x7be06a, roughness: 0.6 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), green);
    head.scale.set(1, 1.15, 1);
    head.position.y = 1.62;
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), eyeMat);
      eye.scale.set(1, 1.4, 0.6);
      eye.position.set(s * 0.08, 1.64, 0.16);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5), green);
      ant.position.set(s * 0.08, 1.88, 0);
      ant.rotation.z = -s * 0.3;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0xfff27a, emissiveIntensity: 1.5 }));
      ball.position.set(s * 0.115, 1.98, 0);
      c.model.add(eye, ant, ball);
    }
    c.model.add(head);
  }

  _alienAtCounter(c) {
    c.say('Bip… bup… Saludos, terrícola. Vi su tienda desde el cielo. ¿Aceptan pesos?', 'happy');
  }

  _alienPaid(c) {
    const a = this.alien;
    if (a.visited) return;
    a.visited = true;
    this.game.wallet.receive(CFG.alien.tip);
    this.game.reputation?.add(CFG.alien.rep, 'alien');
    SFX.sparkle();
    setTimeout(() => c.say('Cinco estrellas, terrícola. Volveré… bip.', 'happy'), 900);
    this.game.hud?.notices?.toast(`👽 El cliente de otro planeta te dejó $${CFG.alien.tip} de propina y le contará a su galaxia.`);
    this.game.events.emit('alien:visited', {});
  }

  serialize() {
    const { seenUfo, visitDay, visited } = this.alien;
    return { alien: { seenUfo, visitDay, visited } };
  }

  load(data = {}) {
    Object.assign(this.alien, data.alien ?? {}, { at: null });
  }
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Perrito low poly (cajas). Mira hacia +Z. */
export function makeDog() {
  const fur = new THREE.MeshStandardMaterial({ color: 0xc48a4a, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
  const nose = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 });
  const g = new THREE.Group();
  const box = (w, h, d, mat, x, y, z, parent = g) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  box(0.24, 0.2, 0.5, fur, 0, 0.36, 0);
  box(0.25, 0.08, 0.2, dark, 0, 0.47, -0.05); // mancha del lomo
  const head = new THREE.Group();
  head.position.set(0, 0.5, 0.28);
  g.add(head);
  box(0.2, 0.18, 0.18, fur, 0, 0, 0, head);
  box(0.11, 0.09, 0.12, fur, 0, -0.03, 0.13, head); // hocico
  box(0.05, 0.04, 0.03, nose, 0, -0.005, 0.2, head);
  for (const s of [-1, 1]) {
    box(0.05, 0.1, 0.04, dark, s * 0.08, 0.1, -0.03, head); // orejas
    box(0.025, 0.025, 0.01, nose, s * 0.05, 0.03, 0.09, head); // ojos
  }
  const legs = [];
  for (const [x, z] of [[-0.08, 0.17], [0.08, 0.17], [-0.08, -0.17], [0.08, -0.17]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.3, z);
    g.add(pivot);
    box(0.07, 0.3, 0.07, fur, 0, -0.15, 0, pivot);
    legs.push(pivot);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.25);
  g.add(tail);
  const t = box(0.04, 0.04, 0.2, fur, 0, 0.05, -0.08, tail);
  t.rotation.x = 0.7;
  g.userData.parts = { legs, tail, head };
  return g;
}

/** Platillo volador: disco metálico, cúpula de vidrio, lucecitas y un rayo de luz. */
function makeUfo() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.6, roughness: 0.3 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 0.35, 16), metal);
  const under = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.2, 0.3, 16), metal);
  under.position.y = -0.32;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0.7, emissive: 0x3fb8d8, emissiveIntensity: 0.6 }));
  dome.position.y = 0.17;
  g.add(disc, under, dome);
  const lights = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), new THREE.MeshStandardMaterial({ color: 0xfff07a, emissive: 0xfff07a, emissiveIntensity: 1 }));
    l.position.set(Math.cos(a) * 1.95, -0.1, Math.sin(a) * 1.95);
    g.add(l);
    lights.push(l);
  }
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 8, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xb8ffb0, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = -4.3;
  beam.raycast = () => {};
  g.add(beam);
  g.userData = { beam, lights };
  return g;
}
