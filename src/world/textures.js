import * as THREE from 'three';

/**
 * Texturas procedurales (generadas en canvas, sin archivos externos).
 */
export function makeTileTexture({ a = '#f3ead8', b = '#e2d5bd', grout = '#cfc0a5', size = 128, repeat = [8, 6] } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, size, size);
  const g = 3;
  ctx.fillStyle = a;
  ctx.fillRect(g, g, half - g * 2, half - g * 2);
  ctx.fillRect(half + g, half + g, half - g * 2, half - g * 2);
  ctx.fillStyle = b;
  ctx.fillRect(half + g, g, half - g * 2, half - g * 2);
  ctx.fillRect(g, half + g, half - g * 2, half - g * 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(...repeat);
  tex.anisotropy = 4;
  return tex;
}
