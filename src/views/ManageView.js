import { BaseView } from './BaseView.js';
import { CAMERA_PRESETS } from '../camera/cameraPresets.js';

export class ManageView extends BaseView {
  constructor(game) {
    super(game, {
      id: 'manage',
      label: 'Manage',
      key: '4',
      preset: CAMERA_PRESETS.manage,
      cutaway: ['back'],
      roof: false,
      showGrid: true,
      description: 'Haz clic en un mueble para ver sus productos, reponer, cambiar precios o moverlo. Limpia la basura con el cursor.',
      features: ['Comprar muebles nuevos'],
    });
  }
}
