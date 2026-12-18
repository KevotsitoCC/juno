import * as THREE from 'three';

/**
 * Iluminación: hemisférica (relleno cálido) + sol direccional con sombras.
 * La cámara de sombras se ajusta solo al área de la tienda para
 * aprovechar la resolución del shadow map.
 *
 * De noche se encienden las lámparas del techo de la tienda: 4 luces puntuales sin sombra
 * (siempre existen; de día valen 0 → no hay recompilación de shaders al encenderlas).
 */

/** Luces del techo (x, z), bajo las lámparas; la del mostrador queda cerca de la caja. */
const INTERIOR_LIGHTS = [[-4.5, -1], [0.2, -1], [4.8, -2.4], [4.8, 1.6]];
const INTERIOR_Y = 3.05;
const INTERIOR_INTENSITY = 7;
export class Lighting {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Lighting';

    this.hemi = new THREE.HemisphereLight(0xfff4e0, 0x7a9a6a, 1.6);
    this.group.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.position.set(10, 22, 14);
    this.sun.target.position.set(0, 0, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = this.sun.shadow.camera;
    s.left = -17;
    s.right = 17;
    s.top = 15;
    s.bottom = -15;
    s.near = 5;
    s.far = 60;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.group.add(this.sun, this.sun.target);

    this.interior = INTERIOR_LIGHTS.map(([x, z]) => {
      const l = new THREE.PointLight(0xfff0d0, 0, 11, 1.3);
      l.position.set(x, INTERIOR_Y, z);
      this.group.add(l);
      return l;
    });
    this.night = 0;
  }

  /** 0 = de día (lámparas apagadas) · 1 = de noche (lámparas a todo). */
  setNight(n) {
    this.night = n;
    for (const l of this.interior) l.intensity = this.powerOff ? 0 : n * INTERIOR_INTENSITY; // Etapa 25: apagón
  }
}
