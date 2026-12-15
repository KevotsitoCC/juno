import { getTransition } from '../camera/cameraTransitions.js';
import { STORE } from '../building/storeConfig.js';

/** Altura del techo; la cámara debe estar por debajo para mostrarlo sin taparla. */
const ROOF_Y = STORE.floorHeight + STORE.wallHeight;

/**
 * Vista base. Una vista NO crea su propio mundo: solo decide
 * el encuadre de cámara, qué paredes se bajan, si se ve el techo,
 * qué ayudas se muestran y (en etapas futuras) qué interacciones están activas.
 */
export class BaseView {
  /**
   * @param {import('../core/Game.js').Game} game
   * @param {object} config  id, label, key, preset, cutaway[], roof, showGrid, description, features[]
   */
  constructor(game, config) {
    this.game = game;
    this.roof = true;
    this._roofPending = false;
    Object.assign(this, config);
  }

  /** Encuadre al entrar a la vista (las subclases pueden cambiarlo). */
  getCameraPreset() {
    return this.preset;
  }

  /**
   * Transición propia según la vista anterior (opcional en subclases):
   * devuelve { duration, path, lookPath } o null para usar cameraTransitions.js.
   */
  customTransition() {
    return null;
  }

  enter({ instant = false, previous = null } = {}) {
    const custom = !instant && previous ? this.customTransition(previous) : null;
    if (custom) return this._applyScene(custom);
    const transition = getTransition(previous?.id, this.id);

    if (!instant && transition.type === 'shader') {
      // Todo el cambio ocurre con la pantalla cubierta.
      this.game.screenTransition.play({ ...transition.timing, onCovered: () => this._applyScene({ instant: true }) });
      return;
    }
    this._applyScene({ instant, duration: transition.duration, path: transition.path, lookPath: transition.lookPath });
  }

  /** Aplica cámara, techo, paredes y grid de esta vista. */
  _applyScene(cameraOptions) {
    const { cameraRig, store, grid } = this.game;
    // Techo: se desvanece de inmediato al ocultarlo. Al mostrarlo se espera a que
    // la cámara baje de su altura o termine de moverse (ver update), para no taparla.
    this._roofPending = false;
    if (!this.roof) store.setRoofVisible(false);
    else if (cameraOptions.instant) store.setRoofVisible(true, { instant: true });
    else this._roofPending = true;
    cameraRig.goTo(this.getCameraPreset(), cameraOptions);
    store.setCutaway(this.cutaway ?? []);
    if (grid.helper) grid.helper.visible = !!this.showGrid;
  }

  exit() {
    this._roofPending = false;
  }

  update() {
    if (!this._roofPending) return;
    const { cameraRig, store } = this.game;
    if (!cameraRig.isMoving || cameraRig.camera.position.y < ROOF_Y - 0.3) {
      store.setRoofVisible(true);
      this._roofPending = false;
    }
  }
}
