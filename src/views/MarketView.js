import { BaseView } from './BaseView.js';
import { CAMERA_PRESETS } from '../camera/cameraPresets.js';

/**
 * Mirada libre afuera de la tienda (Etapa 14, igual que en la caja pero más suave):
 * la cámara sigue un poco al mouse. Hacia arriba gira más que hacia abajo, para poder
 * asomarse al cielo (nubes, gaviotas) que tapa la barra de arriba.
 */
const FREE_LOOK = { yaw: 0.16, up: 0.24, down: 0.05 };

export class MarketView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'market',
      label: 'Mercado',
      key: '1',
      inNav: true,
      preset: CAMERA_PRESETS.market,
      cutaway: [],
      roof: true,
      showGrid: false,
      description: 'Tu tienda vista desde la calle. Abre el mercado, pide mercancía, mete las cajas que lleguen y edita el letrero.',
      features: ['Mover las decoraciones de afuera'],
    });
    this._mouse = { x: 0, y: 0, held: false };
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this._mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this._mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
      this._mouse.held = e.buttons !== 0; // arrastrando algo: no mover la cámara
    });
  }

  update(dt) {
    super.update?.(dt);
    if (this.game.views.current !== this || this._mouse.held || this.game.cinematic || this.game.windows?.active) return; // limpiando ventanas: la cámara quieta
    const ease = (v) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.6; // suave al centro
    const y = ease(this._mouse.y);
    const pitch = y < 0 ? -y * FREE_LOOK.up : -y * FREE_LOOK.down;
    this.game.cameraRig.setLookOffset(-ease(this._mouse.x) * FREE_LOOK.yaw, pitch);
  }

  exit(opts) {
    this.game.cameraRig.setLookOffset(0, 0);
    super.exit?.(opts);
  }
}
