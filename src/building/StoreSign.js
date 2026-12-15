import * as THREE from 'three';
import { mat, PALETTE } from '../world/materials.js';
import { surface, meterBox } from '../world/surfaces.js';
import { crisp } from '../core/crisp.js';

/** Diseño inicial del letrero. */
export const DEFAULT_SIGN = { title: 'JUNO', subtitle: 'MINI SÚPER', bg: '#e85d4a', fg: '#fff8e7', accent: '#f6c344' };

/**
 * Letrero principal. Se dibuja en un <canvas>:
 *  1. Fondo, franjas y textos según `options` (editables).
 *  2. Encima, la capa de dibujo libre (`paint`) que pinta el jugador en el editor tipo Paint.
 */
export class StoreSign {
  constructor({ width = 9, height = 1.1, depth = 0.2 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = Math.round(1024 * (height / width));
    this.ctx = this.canvas.getContext('2d');
    this.options = { ...DEFAULT_SIGN };
    this.paint = document.createElement('canvas');
    this.paint.width = this.canvas.width;
    this.paint.height = this.canvas.height;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    const face = crisp(new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.7, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: 0.12 }));
    const side = surface('paint', PALETTE.frame);
    // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z (frente), -z
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [side, side, side, side, face, side]);
    this.mesh.castShadow = true;
    this.mesh.name = 'StoreSign';
    this._buildCabinet(width, height, depth);

    // Desgaste fijo (polvo, orillas oscuras, rayones). Solo se aplica al letrero 3D:
    // en el editor el diseño se ve limpio.
    this.wear = StoreSign.makeWear(this.canvas.width, this.canvas.height);

    this.draw();
  }

  /**
   * Caja de luz: marco de lámina pintada alrededor de la cara y tres lámparas de cuello
   * de ganso arriba que la iluminan (emisivas, sin luces reales).
   */
  _buildCabinet(width, height, depth) {
    const frame = surface('paint', PALETTE.frame);
    const b = 0.07;
    const d = depth + 0.06;
    const z = 0.03;
    const y0 = -height / 2 - b;
    this.mesh.add(
      meterBox({ w: width + b * 2, h: b, d, material: frame, y: height / 2, z }),
      meterBox({ w: width + b * 2, h: b, d, material: frame, y: y0, z }),
      meterBox({ w: b, h: height, d, material: frame, x: -width / 2 - b / 2, y: -height / 2, z }),
      meterBox({ w: b, h: height, d, material: frame, x: width / 2 + b / 2, y: -height / 2, z }),
    );
    const glow = mat(0xfff6d8, { emissive: 0xffe9b0, emissiveIntensity: 0.9 });
    for (const x of [-width / 3, 0, width / 3]) {
      const lamp = new THREE.Group();
      lamp.position.set(x, height / 2 + b, -0.02);
      lamp.add(meterBox({ w: 0.04, h: 0.2, d: 0.04, material: frame }));
      lamp.add(meterBox({ w: 0.04, h: 0.04, d: 0.42, material: frame, y: 0.18, z: 0.2 }));
      lamp.add(meterBox({ w: 0.2, h: 0.08, d: 0.14, material: frame, y: 0.13, z: 0.44 }));
      const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.11), glow);
      bulb.rotation.x = Math.PI / 2 + 0.5; // mira hacia abajo, a la cara del letrero
      bulb.position.set(0, 0.125, 0.44);
      lamp.add(bulb);
      this.mesh.add(lamp);
    }
  }

  /** Capa de desgaste (se multiplica sobre el letrero). Determinista: siempre igual. */
  static makeWear(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // Orillas oscuras
    const edge = ctx.createLinearGradient(0, 0, 0, h);
    edge.addColorStop(0, 'rgba(70,60,50,0.28)');
    edge.addColorStop(0.18, 'rgba(255,255,255,0)');
    edge.addColorStop(0.75, 'rgba(255,255,255,0)');
    edge.addColorStop(1, 'rgba(90,75,60,0.35)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(70,60,50,0.25)');
    side.addColorStop(0.06, 'rgba(255,255,255,0)');
    side.addColorStop(0.94, 'rgba(255,255,255,0)');
    side.addColorStop(1, 'rgba(70,60,50,0.25)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, w, h);
    // Escurrimientos de lluvia desde arriba
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const len = h * (0.15 + rnd() * 0.5);
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(95,80,65,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 2 + rnd() * 5, len);
    }
    // Manchas y rayones
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(110,95,80,${0.05 + rnd() * 0.12})`;
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 2 + rnd() * 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120,110,100,0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const a = rnd() * Math.PI;
      const l = 8 + rnd() * 40;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    return c;
  }

  /**
   * Dibuja el diseño base en cualquier canvas del mismo tamaño (también lo usa el editor).
   * Nombre y subtítulo van juntos y centrados en el letrero (se achican si no caben).
   */
  static drawBase(ctx, w, h, { title, subtitle, bg, fg, accent }) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillRect(0, 0, w, 10);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const family = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    let big = Math.round(h * 0.62);
    let small = Math.round(h * 0.2);
    const measure = () => {
      ctx.font = `900 ${big}px ${family}`;
      const a = title ? ctx.measureText(title).width : 0;
      ctx.font = `700 ${small}px ${family}`;
      const b = subtitle ? ctx.measureText(subtitle).width : 0;
      const gap = title && subtitle ? big * 0.35 : 0;
      return { a, b, gap, total: a + gap + b };
    };
    let m = measure();
    const maxW = w * 0.9;
    if (m.total > maxW) {
      const k = maxW / m.total;
      big = Math.floor(big * k);
      small = Math.floor(small * k);
      m = measure();
    }
    let x = (w - m.total) / 2;
    ctx.fillStyle = fg;
    ctx.font = `900 ${big}px ${family}`;
    if (title) ctx.fillText(title, x, h * 0.53);
    x += m.a + m.gap;
    ctx.font = `700 ${small}px ${family}`;
    ctx.fillStyle = accent;
    if (subtitle) ctx.fillText(subtitle, x, h * 0.56);
  }

  /** Redibuja el letrero. `options` cambia el diseño base (se combina con el actual). */
  draw(options) {
    if (options) this.options = { ...this.options, ...options };
    const { ctx, canvas } = this;
    StoreSign.drawBase(ctx, canvas.width, canvas.height, this.options);
    ctx.drawImage(this.paint, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.wear, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.texture.needsUpdate = true;
  }

  /** Reemplaza la capa de dibujo con el contenido de otro canvas. */
  setPaint(source) {
    const p = this.paint.getContext('2d');
    p.clearRect(0, 0, this.paint.width, this.paint.height);
    if (source) p.drawImage(source, 0, 0, this.paint.width, this.paint.height);
    this.draw();
  }

  serialize() {
    return { options: { ...this.options }, paint: this.paint.toDataURL('image/png') };
  }

  /** Carga un diseño guardado (la imagen de la capa de dibujo carga de forma asíncrona). */
  load({ options, paint } = {}) {
    if (options) this.options = { ...DEFAULT_SIGN, ...options };
    this.draw();
    if (!paint) return;
    const img = new Image();
    img.onload = () => this.setPaint(img);
    img.src = paint;
  }
}
