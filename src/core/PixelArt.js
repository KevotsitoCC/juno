import * as THREE from 'three';

/**
 * Filtro pixel art (pedido del equipo): el mundo 3D se dibuja a baja resolución
 * y se amplía sin suavizar, con una paleta un poco reducida y un tramado (dither) leve.
 * La interfaz es HTML encima del canvas, así que NO se pixela.
 *
 * Rendimiento: dibujar la escena a ~1/3 de resolución es MÁS barato que a resolución completa;
 * el costo extra es un solo quad a pantalla completa.
 *
 * El render target guarda color lineal sin tone mapping (así lo deja Three.js);
 * el quad final aplica tone mapping y sRGB (como el OutputPass de Three) y luego posteriza.
 */
const PIXEL_SIZE = 4; // píxeles CSS por "pixel" del arte
const LEVELS = 28.0; // tonos por canal

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uSize;     // tamaño del render target en píxeles
  uniform float uLevels;
  varying vec2 vUv;

  // Matriz de Bayer 4×4 para el tramado.
  float bayer(vec2 p) {
    vec2 q = mod(p, 4.0);
    int i = int(q.x) + int(q.y) * 4;
    float m[16];
    m[0]=0.0; m[1]=8.0; m[2]=2.0; m[3]=10.0;
    m[4]=12.0; m[5]=4.0; m[6]=14.0; m[7]=6.0;
    m[8]=3.0; m[9]=11.0; m[10]=1.0; m[11]=9.0;
    m[12]=15.0; m[13]=7.0; m[14]=13.0; m[15]=5.0;
    for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0 - 0.5;
    return 0.0;
  }

  void main() {
    gl_FragColor = texture2D(tDiffuse, vUv);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec2 px = floor(vUv * uSize);
    vec3 c = gl_FragColor.rgb + bayer(px) / uLevels;
    gl_FragColor.rgb = floor(c * uLevels + 0.5) / uLevels;
  }
`;

export class PixelArt {
  constructor(renderer, { enabled = true } = {}) {
    this.renderer = renderer;
    this.enabled = enabled;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uSize: { value: new THREE.Vector2(1, 1) },
        uLevels: { value: LEVELS },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w, h) {
    const tw = Math.max(1, Math.round(w / PIXEL_SIZE));
    const th = Math.max(1, Math.round(h / PIXEL_SIZE));
    this.target.setSize(tw, th);
    this.material.uniforms.uSize.value.set(tw, th);
  }

  /** Dibuja la escena (con filtro si está activo). */
  render(scene, camera) {
    const r = this.renderer;
    if (!this.enabled) {
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
  }
}
