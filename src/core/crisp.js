import * as THREE from 'three';

/**
 * Materiales "nítidos": textos y números (letrero, precios, pantalla de la caja, billetes, monedas, etiquetas).
 *
 * Con el filtro pixel art, lo demás del mundo se ve en bloques, pero estos se dibujan a resolución completa
 * para que se puedan leer. Cómo: el material escribe alfa = 0 en el render target (el color se dibuja normal);
 * el pase de estilo (PixelArt.js) usa ese alfa como máscara y en esos píxeles no hace bloques ni tramado.
 * No cuesta nada extra: es solo el modo de mezcla del material.
 */
export function crisp(material) {
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendEquationAlpha = THREE.AddEquation;
  if (material.transparent) {
    material.blendSrc = THREE.SrcAlphaFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
  } else {
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.ZeroFactor;
  }
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.ZeroFactor;
  return material;
}
