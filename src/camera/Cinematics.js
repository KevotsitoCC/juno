import * as THREE from 'three';

const SUNRISE = 3.4; // s: de noche a mañana
// Letrero (Etapa 20): se acerca viendo "CERRADO", se voltea a "ABIERTO", lo deja ver y se aleja.
const SIGN_IN = 0.9; // s de acercamiento
const SIGN_SHOW = 0.45; // s viendo el lado de antes
const SIGN_AFTER = 1.7; // s viendo el lado nuevo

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
    this.game.openSign.hold = SIGN_IN + SIGN_SHOW; // no se voltea hasta que la cámara llegue
    this.game.store.holdDoorClosed = true; // el letrero cuelga de la puerta: que no se abra mientras lo vemos
    this.game.store.setDoorOpen(false);
    this.game.cameraRig.goTo({ position: [p.x + 0.2, p.y + 0.08, p.z + 1.15], target: p.toArray(), fov: 30 }, { duration: SIGN_IN });
    this._play({
      duration: SIGN_IN + SIGN_SHOW + SIGN_AFTER,
      update: () => {},
      end: () => {
        this.game.store.holdDoorClosed = false;
        this._back(1.3);
      },
    });
  }

  /**
   * Etapa 20.2: acercamiento (zoom de teleobjetivo) a algo que se mueve, p. ej. el primer cliente.
   * La cámara no cambia de lugar: solo voltea y cierra el lente, y lo sigue mientras dura.
   * @returns {boolean} false si no estás en el Mercado (no hay nada que enseñar).
   */
  focusOn(obj, hold = 2.2) {
    if (!this._inMarket || this.active) return false;
    const rig = this.game.cameraRig;
    const from = this.game.views.current.getCameraPreset();
    const at = () => {
      const p = obj.getWorldPosition(new THREE.Vector3());
      p.y += 0.85;
      return { position: from.position, target: p.toArray(), fov: 15 };
    };
    rig.setLookOffset(0, 0);
    rig.goTo(at(), { duration: 0.9 });
    this._play({
      duration: 0.9 + hold,
      update: (t) => t > 0.95 && rig.goTo(at(), { instant: true }),
      end: () => this._back(1.1),
    });
    return true;
  }

  update(dt) {
    const a = this.active;
    if (!a) return;
    a.t += dt;
    a.update(a.t);
    if (a.t >= a.duration) this._stop();
  }
}
