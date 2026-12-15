import * as THREE from 'three';

/**
 * Paleta low poly de JUNO y caché de materiales.
 * Compartir materiales reduce cambios de estado en la GPU.
 */
export const PALETTE = {
  sky: 0xbfe3f2,
  grass: 0x8fcf6f,
  grassDark: 0x74b85a,
  sidewalk: 0xdcd6c8,
  curb: 0xb9b2a3,
  asphalt: 0x545a63,
  stripe: 0xf4f1e8,
  concrete: 0xc9c3b6,
  wallInner: 0xf7ecd8,
  wallTrim: 0x3fa7a0,
  facade: 0xf2a65a,
  facadeWall: 0xf4cf86,
  roof: 0xd6cfc0,
  ceiling: 0xf4f0e6,
  tileGreen: 0x4f9a86,
  coffee: 0x5a3a28,
  frame: 0x2f4858,
  wood: 0xc28e5c,
  woodDark: 0x8a5a33,
  metal: 0xc3cad0,
  shelf: 0xeae3d4,
  fridge: 0xf1f6f8,
  fridgeTrim: 0x2f6fb2,
  fridgeInner: 0xd8f0ff,
  counter: 0xe66f51,
  counterTop: 0xf6f0e4,
  register: 0x3a3f4a,
  screen: 0x7fe3c8,
  trunk: 0x8a5a3b,
  leaf: 0x5fb04f,
  leafAlt: 0x7cc45a,
  crate: 0xc89155,
  crateDark: 0x9c6a3a,
  glass: 0xbfe6ff,
  red: 0xe85d4a,
  yellow: 0xf6c344,
  orange: 0xf28b3c,
  blue: 0x4b8fd6,
  green: 0x5cb85c,
  purple: 0x8e6bbf,
  cream: 0xfff8e7,
};

const cache = new Map();

/** Material estándar con sombreado plano (estética low poly). */
export function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.85,
        metalness: 0,
        ...opts,
      }),
    );
  }
  return cache.get(key);
}

/** Vidrio compartido para ventanas, puertas y refrigeradores. */
export const glassMaterial = new THREE.MeshStandardMaterial({
  color: PALETTE.glass,
  transparent: true,
  opacity: 0.22,
  roughness: 0.1,
  metalness: 0.1,
  depthWrite: false,
});
