import * as THREE from 'three';

/**
 * Pase de estilo final del mundo 3D (la interfaz es HTML encima: nunca se toca).
 *
 * Siempre (Etapa 14, dirección de arte inspirada en Lia's Rolling Club, pero de día):
 *  - Contorno lila oscuro en las siluetas (bordes de profundidad), como dibujo a mano.
 *    Se desvanece con la distancia para que el fondo no se vea sucio.
 *  - Sombras que tiran a lila/azul en lugar de gris, y un poco más de color: el juego no se ve "oscuro",
 *    pero tiene su propia paleta.
 *
 * Con el filtro pixel art (pedido del equipo):
 *  - El mundo se ve en bloques de 2–4 px, con paleta reducida y tramado (dither).
 *  - Los textos y números (materiales marcados con crisp(), ver core/crisp.js) NO se pixelean: el render
 *    se hace a resolución de pantalla (1 px CSS) y los bloques se arman aquí, leyendo el centro de cada bloque.
 *    Donde el alfa es 0 (material nítido) se usa el píxel completo. Así el letrero, los precios, los billetes
 *    y la pantalla de la caja se leen aunque el resto sea pixel art.
 *
 * Rendimiento: en pixel art la escena se dibuja a 1 px CSS sin MSAA (más barato que sin filtro).
 * Sin filtro se dibuja a resolución completa con MSAA ×4. El pase cuesta 5 lecturas de profundidad por píxel.
 */
/**
 * Tamaño del "pixel" del arte en píxeles CSS. Antes era fijo (4) y en pantallas grandes los textos y lo lejano
 * se perdían: ahora se busca ~TARGET_ROWS filas de arte en vertical (2 a 4 px CSS por pixel).
 */
const TARGET_ROWS = 380;
const pixelSize = (h) => Math.min(4, Math.max(2, Math.round(h / TARGET_ROWS))); // entero: pixeles parejos
const LEVELS = 36.0; // tonos por canal (solo pixel art)

export const STYLE = {
  outline: 0x2b1b42, // lila muy oscuro
  outlineFar: [45, 120], // m: el contorno se desvanece entre estas distancias
  edge: 0.06, // salto relativo de profundidad que cuenta como borde
  shadowTint: [0.86, 0.8, 1.12], // multiplicador de las zonas oscuras (tira a lila)
  saturation: 1.12,
};

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #include <packing>
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform vec2 uSize;       // tamaño del render target en píxeles
  uniform float uLevels;
  uniform float uPixel;     // 1 = pixel art
  uniform float uBlock;     // tamaño del bloque de pixel art, en texeles
  uniform float uNear;
  uniform float uFar;
  uniform float uThick;     // grosor del contorno en texeles
  uniform float uEdge;
  uniform vec2 uFade;
  uniform vec3 uOutline;
  uniform vec3 uShadowTint;
  uniform float uSat;
  varying vec2 vUv;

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

  float viewZ(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    if (d >= 0.99999) return 1e5; // cielo (no escribe profundidad)
    return -perspectiveDepthToViewZ(d, uNear, uFar);
  }

  void main() {
    // Pixel art: cada bloque toma el color del centro del bloque, salvo los textos (alfa 0 = nítido).
    vec2 uv = vUv;
    float crispPx = 0.0;
    vec2 t = uThick / uSize;
    if (uPixel > 0.5) {
      vec2 blk = uBlock / uSize;
      vec2 center = (floor(vUv / blk) + 0.5) * blk;
      crispPx = step(texture2D(tDiffuse, vUv).a, 0.5);
      uv = mix(center, vUv, crispPx);
      t = mix(blk, vec2(1.5) / uSize, crispPx);
    }
    gl_FragColor = texture2D(tDiffuse, uv);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 c = gl_FragColor.rgb;

    // Paleta propia: sombras lilas y un poco más de color.
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, uSat);
    float shadow = 1.0 - smoothstep(0.12, 0.55, l);
    c = mix(c, c * uShadowTint, shadow * 0.65);

    // Contorno: el píxel está en el borde si sus vecinos están, en promedio, bastante más lejos que él.
    float z = viewZ(uv);
    if (z < 1e4) {
      float zl = viewZ(uv - vec2(t.x, 0.0));
      float zr = viewZ(uv + vec2(t.x, 0.0));
      float zu = viewZ(uv + vec2(0.0, t.y));
      float zd = viewZ(uv - vec2(0.0, t.y));
      // Segunda diferencia: en un plano (piso visto de lado) casi no cambia, en una silueta salta.
      // Así el piso inclinado no se llena de rayas falsas.
      float jump = max(min(zl, 1e3) + min(zr, 1e3) - 2.0 * z, min(zu, 1e3) + min(zd, 1e3) - 2.0 * z);
      float edge = step(uEdge * z + 0.06, jump);
      float fade = 1.0 - smoothstep(uFade.x, uFade.y, z);
      c = mix(c, mix(c * 0.35, uOutline, 0.7), edge * fade * 0.9);
    }

    if (uPixel > 0.5 && crispPx < 0.5) {
      vec2 px = floor(vUv * uSize / uBlock);
      c += bayer(px) / uLevels;
      c = floor(c * uLevels + 0.5) / uLevels;
    }
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`;

export class PixelArt {
  constructor(renderer, { enabled = true } = {}) {
    this.renderer = renderer;
    this._enabled = enabled;
    this._w = window.innerWidth;
    this._h = window.innerHeight;
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uSize: { value: new THREE.Vector2(1, 1) },
        uLevels: { value: LEVELS },
        uPixel: { value: 1 },
        uBlock: { value: 2 },
        uNear: { value: 0.1 },
        uFar: { value: 500 },
        uThick: { value: 1 },
        uEdge: { value: STYLE.edge },
        uFade: { value: new THREE.Vector2(...STYLE.outlineFar) },
        uOutline: { value: new THREE.Color(STYLE.outline) },
        uShadowTint: { value: new THREE.Vector3(...STYLE.shadowTint) },
        uSat: { value: STYLE.saturation },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._makeTarget();
  }

  get enabled() {
    return this._enabled;
  }

  set enabled(v) {
    if (this._enabled === !!v) return;
    this._enabled = !!v;
    this._makeTarget();
  }

  _makeTarget() {
    this.target?.dispose();
    const pixel = this._enabled;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: pixel ? THREE.NearestFilter : THREE.LinearFilter,
      depthBuffer: true,
      samples: pixel ? 0 : 4, // sin filtro: bordes suaves
    });
    this.target.depthTexture = new THREE.DepthTexture(1, 1);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    const u = this.material.uniforms;
    u.tDiffuse.value = this.target.texture;
    u.tDepth.value = this.target.depthTexture;
    u.uPixel.value = pixel ? 1 : 0;
    this.resize(this._w, this._h);
  }

  resize(w, h) {
    this._w = w;
    this._h = h;
    const pr = this.renderer.getPixelRatio();
    const px = pixelSize(h);
    // Pixel art: 1 px CSS (los bloques se arman en el shader); sin filtro: resolución completa.
    const tw = Math.max(1, Math.round(this._enabled ? w : w * pr));
    const th = Math.max(1, Math.round(this._enabled ? h : h * pr));
    this.target.setSize(tw, th);
    this.material.uniforms.uSize.value.set(tw, th);
    // Contorno: 1 "pixel de arte" en pixel art; ~1.5 px CSS sin filtro.
    this.material.uniforms.uThick.value = this._enabled ? 1 : Math.max(1, 1.5 * pr);
    this.material.uniforms.uBlock.value = px;
  }

  /** Dibuja la escena con el pase de estilo. */
  render(scene, camera) {
    const r = this.renderer;
    const u = this.material.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    r.setRenderTarget(this.target);
    const alpha = r.getClearAlpha();
    r.setClearAlpha(1); // el alfa del render target es la máscara de textos: el fondo no es texto
    r.render(scene, camera);
    r.setClearAlpha(alpha);
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
  }
}
