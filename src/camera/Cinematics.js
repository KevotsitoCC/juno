import * as THREE from 'three';

const SUNRISE = 3.4; // s: de noche a mañana
const SIGN_HOLD = 1.5; // s mirando el letrero mientras se voltea

/**
 * Cinemáticas cortas en la vista Mercado (Etapa 16):
 *  - "Empezar día": la cámara mira al cielo y se ve cómo la noche se vuelve mañana (el sol sale por el este).
 *  - Abrir la tienda (la primera vez del día): acercamiento al letrerito de la puerta mientras pasa de CERRADO a ABIERTO.
 * Mientras corren, el reloj se detiene y la mirada libre del mouse se apaga (game.cinematic).
 */
export class Cinematics {
  constructor(game) {
    this.game = game;
    this.active = null; // { t, update(t), end() }
    this._openedDay = null;
    game.events.on('day:start', () => this._sunrise());
    game.events.on('market:status', ({ isOpen, day }) => {
      if (!isOpen || this._openedDay === day) return;
      this._openedDay = day;
      this._signZoom();
    });
  }

  get playing() {
    return !!this.active;
  }

  get _inMarket() {
    return this.game.views.current?.id === 'market' && !this.game.screenTransition.active;
  }

  _play(c) {
    this.active?.end?.();
    this.active = { t: 0, ...c };
    this.game.cinematic = true;
    this.game.dayCycle.pause('cinematic', true);
    this.game.events.emit('cinematic:change', true);
  }

  _stop() {
    const a = this.active;
    this.active = null;
    this.game.cinematic = false;
    this.game.dayCycle.pause('cinematic', false);
    this.game.events.emit('cinematic:change', false);
    a?.end?.();
  }

  _back(duration = 1) {
    if (this.game.views.current?.id === 'market') this.game.cameraRig.goTo(this.game.views.current.getCameraPreset(), { duration });
  }

  /** De noche a mañana mirando al cielo. */
  _sunrise() {
    const { dayCycle, cameraRig } = this.game;
    const market = this._inMarket;
    dayCycle.sunrise(0);
    if (market) {
      const from = this.game.views.current.getCameraPreset();
      cameraRig.setLookOffset(0, 0);
      cameraRig.goTo({ position: from.position, target: [13, 10.5, 2], fov: 52 }, { duration: 1.1 });
    }
    this._play({
      duration: SUNRISE + (market ? 0.9 : 0),
      update: (t) => dayCycle.sunrise(THREE.MathUtils.clamp((t - (market ? 0.7 : 0)) / SUNRISE, 0, 1)),
      end: () => {
        dayCycle.refresh(); // luz real de las 8:00
        if (market) this._back(1.2);
      },
    });
  }

  /** Acercamiento al letrero ABIERTO / CERRADO de la puerta. */
  _signZoom() {
    const sign = this.game.openSign?.group;
    if (!sign || !this._inMarket) return;
    const p = sign.getWorldPosition(new THREE.Vector3());
    p.y -= 0.12;
    this.game.cameraRig.setLookOffset(0, 0);
    this.game.cameraRig.goTo({ position: [p.x + 0.35, p.y + 0.15, p.z + 1.7], target: p.toArray(), fov: 34 }, { duration: 0.7 });
    this._play({ duration: 0.7 + SIGN_HOLD, update: () => {}, end: () => this._back(0.9) });
  }

  update(dt) {
    const a = this.active;
    if (!a) return;
    a.t += dt;
    a.update(a.t);
    if (a.t >= a.duration) this._stop();
  }
}
