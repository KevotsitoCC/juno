import * as THREE from 'three';
import { ARCADE_CONFIG as CFG, DAY_CONFIG } from '../data/gameConfig.js';
import { createVendorModel } from '../progression/vendorModel.js';

/**
 * Maquinitas de la banqueta (rep 25, roadmap 2026-12-18).
 *
 * Se compran en MueblesYa (catalog.js: arcade_lucha, arcade_turbo; una de cada una) y se ponen solas en su
 * lugar de la banqueta (EXTERIOR_SLOTS con arcade). Mientras la tienda está abierta, a cada maquinita libre
 * llega de vez en cuando un niño: camina por la banqueta, se para enfrente, juega (echa de 1 a 3 fichas) y se
 * va. Las fichas se juntan en wallet.today.arcade y se cobran al cierre (Ledger.closeDay → ticket).
 *
 * El niño es el MISMO frijolito de los clientes (characters/customer.glb), más chico, siempre igual (un solo
 * color) y con la gorra roja de tools/blender/arcade_kit.py (kid_cap, pegada al hueso de la cabeza).
 */
const KID_COLOR = 0x7fc8ff;
const KID_SCALE = 0.68;
const WALK = 1.3; // m/s (tiempo real, para que se vea natural)
const LANE_Z = 8.7; // por donde caminan en la banqueta
const FROM_X = 13; // llegan por la derecha y se van por ahí mismo (después de la esquina no se ven)
const STAND = 0.62; // qué tan enfrente de la maquinita se para

export class Arcades {
  constructor(game) {
    this.game = game;
    this.kids = new Map(); // decoId → niño { model, mixer, actions, route, state, t, coins }
    this.timers = new Map(); // decoId → minutos de juego para el siguiente niño
    game.events.on('day:start', () => this.clear());
  }

  /** Maquinitas puestas en la banqueta: [{ id, type, x, z }] */
  machines() {
    const out = [];
    for (const d of this.game.progress?.decor ?? []) {
      if (!CFG.machines[d.type]) continue;
      const f = this.game.furniture.items.get(d.id);
      if (f) out.push({ id: d.id, type: d.type, x: f.x, z: f.z });
    }
    return out;
  }

  /** Lo que llevan juntado hoy (se cobra al cierre). */
  get today() {
    return this.game.wallet.today.arcade ?? 0;
  }

  update(dt) {
    const dc = this.game.dayCycle;
    const minutes = dt * DAY_CONFIG.gameMinutesPerSecond * dc.speed;
    for (const k of this.kids.values()) this._animate(k, dt, minutes);
    if (!dc.isOpen || dc.paused) return;
    for (const m of this.machines()) {
      if (this.kids.has(m.id)) continue;
      const left = (this.timers.get(m.id) ?? CFG.machines[m.type].every * Math.random()) - minutes;
      if (left > 0) {
        this.timers.set(m.id, left);
        continue;
      }
      this.timers.set(m.id, CFG.machines[m.type].every * (0.7 + Math.random() * 0.6));
      this._spawn(m);
    }
  }

  _spawn(m) {
    const { group, mixer, actions } = createVendorModel({ color: KID_COLOR, wear: [['kid_cap', 'Head']] });
    group.scale.setScalar(KID_SCALE);
    group.position.set(FROM_X + Math.random(), 0.12, LANE_Z);
    group.name = 'ArcadeKid';
    this.game.world.add(group);
    const spot = new THREE.Vector3(m.x, 0.12, m.z + STAND);
    const kid = {
      machine: m.id,
      model: group,
      mixer,
      actions,
      route: [new THREE.Vector3(m.x + 0.4, 0.12, LANE_Z), spot],
      state: 'coming',
      t: 0,
      coins: 1 + Math.floor(Math.random() * CFG.maxCoins),
      phase: Math.random() * 6,
    };
    this._walk(kid, true);
    this.kids.set(m.id, kid);
  }

  _walk(kid, on) {
    const { idle, walk } = kid.actions ?? {};
    if (!walk || !idle) return;
    (on ? walk : idle).reset().fadeIn(0.2).play();
    (on ? idle : walk).fadeOut(0.2);
  }

  _animate(kid, dt, minutes) {
    kid.mixer?.update(dt);
    const g = kid.model;
    if (kid.route.length) {
      const target = kid.route[0];
      const to = new THREE.Vector3(target.x - g.position.x, 0, target.z - g.position.z);
      const dist = to.length();
      if (dist <= WALK * dt) {
        g.position.x = target.x;
        g.position.z = target.z;
        kid.route.shift();
        if (!kid.route.length) this._arrive(kid);
      } else {
        g.position.addScaledVector(to.normalize(), WALK * dt);
        const want = Math.atan2(to.x, to.z);
        g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 10);
      }
      return;
    }
    if (kid.state !== 'playing') return;
    // Jugando: mira la pantalla, da saltitos de emoción y se mueve con la palanca.
    kid.t -= minutes;
    kid.phase += dt * 9;
    g.rotation.y += (Math.PI - g.rotation.y) * Math.min(1, dt * 8);
    g.position.y = 0.12 + Math.max(0, Math.sin(kid.phase)) * 0.035;
    g.rotation.z = Math.sin(kid.phase * 0.5) * 0.06;
    if (kid.t <= 0 || !this.game.dayCycle.isOpen) this._leave(kid);
  }

  _arrive(kid) {
    if (kid.state === 'leaving') {
      kid.model.removeFromParent();
      this.kids.delete(kid.machine);
      return;
    }
    kid.state = 'playing';
    const [a, b] = CFG.play;
    kid.t = a + Math.random() * (b - a);
    this._walk(kid, false);
    // Echa sus fichas al empezar: se cobran al cierre.
    const w = this.game.wallet;
    w.today.arcade = (w.today.arcade ?? 0) + kid.coins * CFG.coin;
  }

  _leave(kid) {
    kid.state = 'leaving';
    kid.model.position.y = 0.12;
    kid.model.rotation.z = 0;
    kid.route = [new THREE.Vector3(kid.model.position.x + 0.4, 0.12, LANE_Z), new THREE.Vector3(FROM_X + 1, 0.12, LANE_Z)];
    this._walk(kid, true);
  }

  /** Quita a los niños (día nuevo). */
  clear() {
    for (const k of this.kids.values()) k.model.removeFromParent();
    this.kids.clear();
    this.timers.clear();
  }

  /**
   * Al cierre (Ledger.closeDay): mete a la caja lo que las maquinitas juntaron hoy y todavía no se cobraba
   * (arcadePaid = cuánto ya se cobró; se guarda con la partida, así al recargar no se cobra doble).
   */
  payout() {
    const w = this.game.wallet;
    const amount = w.today.arcade ?? 0;
    const due = amount - (w.today.arcadePaid ?? 0);
    w.today.arcadePaid = amount;
    if (due > 0) w.receive(due);
    return amount;
  }
}
