import * as THREE from 'three';

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Transición de pantalla con shader: puntos (halftone) que crecen en diagonal
 * hasta cubrir la pantalla y después se encogen siguiendo la misma dirección.
 * El cambio de cámara se hace en el momento en que la pantalla está cubierta.
 *
 * Costo: un solo quad a pantalla completa, y solo se dibuja mientras está activa.
 */
const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uProgress;   // 0 = libre, 1 = pantalla cubierta
  uniform float uReveal;     // 0 = fase de cubrir, 1 = fase de descubrir
  uniform float uCells;      // filas de puntos
  uniform vec2 uResolution;
  uniform vec3 uColor;
  uniform vec3 uColorAlt;
  varying vec2 vUv;

  void main() {
    float aspect = uResolution.x / uResolution.y;
    vec2 p = vec2(vUv.x * aspect, 1.0 - vUv.y) * uCells;   // origen arriba-izquierda
    vec2 cell = floor(p);
    vec2 f = fract(p) - 0.5;

    // Orden diagonal de cada celda (0 = esquina superior izquierda).
    float order = (cell.x + cell.y) / (aspect * uCells + uCells);
    // Al descubrir, invertimos el orden para que el barrido continúe.
    order = mix(order, 1.0 - order, uReveal);

    float local = clamp(uProgress * 1.6 - order * 0.6, 0.0, 1.0);
    float r = local * 0.75;               // > 0.707 cubre la celda completa
    float d = length(f);
    float alpha = 1.0 - smoothstep(r - 0.03, r, d);

    // Patrón suave de dos tonos en tablero.
    float checker = mod(cell.x + cell.y, 2.0);
    gl_FragColor = vec4(mix(uColor, uColorAlt, checker * 0.35), alpha);
  }
`;

export class ScreenTransition {
  /**
   * @param {object} o  color / colorAlt (hex sRGB), cells (filas de puntos)
   */
  constructor({ color = 0xe85d4a, colorAlt = 0xf28b3c, cells = 14 } = {}) {
    // ShaderMaterial no aplica conversión de color: los colores van tal cual (sRGB).
    const toVec3 = (hex) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uProgress: { value: 0 },
        uReveal: { value: 0 },
        uCells: { value: cells },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        uColor: { value: toVec3(color) },
        uColorAlt: { value: toVec3(colorAlt) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.phase = 'idle'; // idle | cover | hold | reveal
    this._t = 0;
    this._onCovered = null;
    this._onDone = null;
    this.coverTime = 0.55;
    this.holdTime = 0.12;
    this.revealTime = 0.6;
  }

  get active() {
    return this.phase !== 'idle';
  }

  /**
   * Inicia la transición.
   * @param {object} o  onCovered (pantalla cubierta: cambiar cámara aquí), onDone,
   *   cover / hold / reveal (segundos de cada fase; opcionales)
   */
  play({ onCovered = null, onDone = null, cover = 0.55, hold = 0.12, reveal = 0.6 } = {}) {
    if (this.active) return false;
    this.coverTime = cover;
    this.holdTime = hold;
    this.revealTime = reveal;
    this._onCovered = onCovered;
    this._onDone = onDone;
    this.phase = 'cover';
    this._t = 0;
    this.material.uniforms.uReveal.value = 0;
    return true;
  }

  update(dt) {
    if (!this.active) return;
    this._t += dt;
    const u = this.material.uniforms;
    if (this.phase === 'cover') {
      u.uProgress.value = easeInOutCubic(Math.min(1, this._t / this.coverTime));
      if (this._t >= this.coverTime) {
        this.phase = 'hold';
        this._t = 0;
        this._onCovered?.();
      }
    } else if (this.phase === 'hold') {
      if (this._t >= this.holdTime) {
        this.phase = 'reveal';
        this._t = 0;
        u.uReveal.value = 1;
      }
    } else if (this.phase === 'reveal') {
      u.uProgress.value = 1 - easeInOutCubic(Math.min(1, this._t / this.revealTime));
      if (this._t >= this.revealTime) {
        this.phase = 'idle';
        u.uProgress.value = 0;
        this._onDone?.();
      }
    }
  }

  /** Dibuja el overlay encima de la escena ya renderizada. */
  render(renderer) {
    if (!this.active) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  resize(width, height) {
    this.material.uniforms.uResolution.value.set(width, height);
  }
}
