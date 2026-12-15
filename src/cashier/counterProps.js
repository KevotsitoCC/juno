import * as THREE from 'three';
import { box } from '../world/meshUtils.js';
import { mat } from '../world/materials.js';
import { DENOMINATION_BY_VALUE } from '../data/money.js';
import { crisp } from '../core/crisp.js';

/**
 * Piezas nuevas del mostrador (Etapa 12): escáner de código de barras y letreros
 * grandes del cajón. Todo procedural (sin archivos).
 */

/**
 * Escáner empotrado en el mostrador (estilo supermercado):
 * marco oscuro, vidrio con líneas láser rojas y una lucecita que se pone verde al leer.
 * @returns {THREE.Group} userData.flash() · userData.update(dt) · userData.size {w, d}
 */
export function createScanner() {
  const g = new THREE.Group();
  const W = 0.26;
  const D = 0.2;
  g.add(box({ w: W, h: 0.012, d: D, material: mat(0x2a2f36), cast: false }));
  // Vidrio con láser (textura de canvas)
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1a1f24';
  ctx.fillRect(0, 0, 128, 96);
  ctx.strokeStyle = '#ff3b30';
  ctx.lineWidth = 3;
  for (const [x0, y0, x1, y1] of [[10, 48, 118, 48], [20, 10, 108, 86], [20, 86, 108, 10], [64, 6, 64, 90]]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const glass = crisp(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.15 }));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.04, D - 0.04), glass);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = 0.0125;
  g.add(plate);
  // Lucecita de estado (lado del cajero)
  const led = new THREE.MeshStandardMaterial({ color: 0x3b1a1a, emissive: 0xff3b30, emissiveIntensity: 0.4 });
  g.add(box({ w: 0.03, h: 0.012, d: 0.015, material: led, x: W / 2 - 0.03, y: 0.012, z: -D / 2 + 0.012, cast: false }));
  let t = 0;
  g.userData.size = { w: W, d: D };
  g.userData.flash = () => {
    t = 0.25;
    led.emissive.setHex(0x34c759);
    led.emissiveIntensity = 1.6;
    glass.emissiveIntensity = 1.4;
  };
  g.userData.update = (dt) => {
    if (t <= 0) return;
    t -= dt;
    if (t <= 0) {
      led.emissive.setHex(0xff3b30);
      led.emissiveIntensity = 0.4;
      glass.emissiveIntensity = 0.6;
    }
  };
  return g;
}

/**
 * Letrero grande con el valor de un compartimento del cajón ("$5"), para que se lea
 * aunque esté activo el filtro pixel art. Va parado en el borde del compartimento.
 */
export function createDenominationLabel(value, w = 0.12) {
  const d = DENOMINATION_BY_VALUE[value];
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = `#${d.color.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, 128, 10);
  ctx.fillRect(0, 54, 128, 10);
  ctx.fillStyle = '#1d242b';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`$${value}`, 64, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), crisp(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
}
