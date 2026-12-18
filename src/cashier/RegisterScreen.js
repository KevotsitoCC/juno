import * as THREE from 'three';
import { formatMoney } from '../data/money.js';
import { crisp } from '../core/crisp.js';

/**
 * Pantalla de la caja registradora (la que ve el cajero).
 * Muestra el total de la venta, con cuánto pagó el cliente y el cambio.
 * Con el "modo reto" (Settings.showChange = false) el cambio sale como "¿?": lo calculas tú.
 *
 * Se monta sobre la pantalla del modelo del mostrador (misma posición que en store_kit.py:
 * caja en (0.68, 1.01, -0.2) girada 180° + 0.6 rad hacia el cajero; pantalla en un brazo elevado,
 * centro en (0.16, 0.42, -0.12) local, girada (-0.12, 0.25) en orden YXZ (como rot_matrix de Blender).
 */
export class RegisterScreen {
  constructor({ counter, events, settings }) {
    this.settings = settings;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 160;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    const reg = new THREE.Group();
    reg.position.set(0.68, 1.01, -0.2);
    reg.rotation.y = Math.PI + 0.6;
    const pivot = new THREE.Group();
    pivot.position.set(0.16, 0.42, -0.12);
    pivot.rotation.set(-0.12, 0.25, 0, 'YXZ');
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.21), crisp(new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false })));
    screen.position.z = 0.0215;
    this.mesh = screen;
    pivot.add(screen);
    reg.add(pivot);
    counter?.add(reg);

    this.state = { phase: 'idle', total: 0, paid: 0 };
    events.on('checkout:changed', (s) => {
      this.state = s;
      this.draw();
    });
    events.on('settings:changed', ({ key }) => key === 'showChange' && this.draw());
    this.draw();
  }

  draw() {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const s = this.state;
    ctx.fillStyle = '#20382b';
    ctx.fillRect(0, 0, w, h);
    // Líneas de barrido (se ve como pantalla LCD vieja)
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = '#a8f0b8';
    ctx.textBaseline = 'middle';
    const row = (label, value, y, big = false) => {
      ctx.font = `700 ${big ? 26 : 20}px "Courier New", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(label, 14, y);
      ctx.textAlign = 'right';
      ctx.fillText(value, w - 14, y);
    };
    if (s?.powerOff) {
      // Apagón (feedback 2026-12-18): la pantalla de la caja se apaga; se cobra con la calculadora (ui/ManualPrice.js).
      ctx.fillStyle = '#05070a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.font = '700 16px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SIN LUZ', w / 2, h / 2 + 6);
    } else if (!s || s.phase === 'idle') {
      ctx.font = '700 26px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('JUNO', w / 2, h / 2 - 16);
      ctx.font = '700 16px "Courier New", monospace';
      ctx.fillText('CAJA LISTA', w / 2, h / 2 + 18);
    } else {
      // Mientras se escanea, la caja va sumando; al pagar muestra el total.
      row(s.phase === 'bagging' ? 'SUBTOTAL' : 'TOTAL', formatMoney(s.phase === 'bagging' ? s.scannedTotal ?? s.total : s.total), 30, true);
      const paying = s.phase === 'paying' || s.phase === 'settling';
      row('PAGÓ', paying ? formatMoney(s.paid) : '--', 74);
      const change = s.paid - s.total;
      const show = this.settings.get('showChange');
      row('CAMBIO', !paying ? '--' : show ? formatMoney(Math.max(0, change)) : '¿?', 118, true);
    }
    this.texture.needsUpdate = true;
  }
}
