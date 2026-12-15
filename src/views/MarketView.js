import { BaseView } from './BaseView.js';
import { CAMERA_PRESETS } from '../camera/cameraPresets.js';

export class MarketView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'market',
      label: 'Mercado',
      key: '1',
      preset: CAMERA_PRESETS.market,
      cutaway: [],
      roof: true,
      showGrid: false,
      description: 'Tu tienda vista desde la calle. Abre el mercado, pide mercancía, mete las cajas que lleguen y edita el letrero.',
      features: ['Mover las decoraciones de afuera'],
    });
  }
}
