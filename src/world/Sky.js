import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Cielo con vida (Etapa 13): degradado, sol, luna, estrellas, nubes que avanzan y parvadas de pájaros
 * que cruzan de vez en cuando. Todo procedural y barato:
 *  - el domo es una esfera con un shader de 2 colores (horizonte = color del cielo de DayCycle);
 *  - las nubes son 10 mallas (cada una con sus bolitas fusionadas en una sola geometría);
 *  - los pájaros se reutilizan (máximo una parvada a la vez).
 */

const DOME_RADIUS = 130;
const CLOUDS = 10;
const CLOUD_SPEED = 0.7; // m/s
const CLOUD_SPAN = 110; // las nubes dan la vuelta al pasar de ±SPAN en X
const BIRD_GAP = [14, 40]; // segundos entre parvadas (al azar)
const BIRD_SPEED = 7.5;

const ZENITH_DAY = new THREE.Color(0x4f8fd9);
const ZENITH_NIGHT = new THREE.Color(0x070b1f);
const CLOUD_NIGHT = new THREE.Color(0x3a4258);
const _v = new THREE.Vector3();
const _c = new THREE.Color();

export class Sky {
  constructor({ scene, lighting, camera }) {
    this.scene = scene;
    this.lighting = lighting;
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.name = 'Sky';
    this._time = 0;

    this._dome();
    this._sunAndMoon();
    this._stars();
    this._clouds();
    this._birds();
  }

  // ------------------------------------------------------------------ Piezas

  _dome() {
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: { horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
        varying float vH;
        void main() {
          vH = normalize(position).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 horizon;
        uniform vec3 zenith;
        varying float vH;
        void main() {
          float t = smoothstep(0.0, 0.55, max(vH, 0.0));
          gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 24, 12), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
  }

  _sunAndMoon() {
    const disc = (inner, outer) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, inner);
      g.addColorStop(0.32, inner);
      g.addColorStop(0.42, outer);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false });
    };
    this.sun = new THREE.Sprite(disc('#fff6d6', 'rgba(255,214,120,0.45)'));
    this.sun.scale.setScalar(22);
    this.moon = new THREE.Sprite(disc('#eef2ff', 'rgba(190,205,255,0.25)'));
    this.moon.scale.setScalar(11);
    this.sun.renderOrder = this.moon.renderOrder = -9;
    this.group.add(this.sun, this.moon);
  }

  _stars() {
    const n = 220;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // Solo la mitad de arriba del cielo.
      const a = Math.random() * Math.PI * 2;
      const y = 0.15 + Math.random() * 0.85;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 120, y * 120, Math.sin(a) * r * 120], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
  }

  _clouds() {
    this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.25, fog: false });
    this.clouds = [];
    for (let i = 0; i < CLOUDS; i++) {
      const parts = [];
      const puffs = 3 + (i % 3);
      for (let k = 0; k < puffs; k++) {
        const r = 2.2 + Math.random() * 1.8;
        const g = new THREE.IcosahedronGeometry(r, 0);
        g.scale(1.3, 0.75, 1);
        g.translate((k - puffs / 2) * 2.8 + Math.random(), Math.random() * 1.2, (Math.random() - 0.5) * 2.5);
        parts.push(g);
      }
      const mesh = new THREE.Mesh(mergeGeometries(parts), this.cloudMat);
      // Casi todas al fondo (se ven desde Mercado, arriba del centro); unas sobre la calle (se ven desde la caja).
      const back = i % 4 !== 3;
      mesh.position.set(-CLOUD_SPAN + (i / CLOUDS) * CLOUD_SPAN * 2 + Math.random() * 10, back ? 13 + Math.random() * 6 : 16 + Math.random() * 6, back ? -58 - Math.random() * 30 : 35 + Math.random() * 25);
      mesh.scale.setScalar(0.8 + Math.random() * 0.7);
      this.group.add(mesh);
      this.clouds.push(mesh);
    }
  }

  _birds() {
    const mat = new THREE.MeshBasicMaterial({ color: 0x2f3a45, side: THREE.DoubleSide });
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.12, 0, 0, 0.12, 0.55, 0, 0.02], 3));
    const bodyGeo = new THREE.BoxGeometry(0.42, 0.08, 0.1);
    this.birds = Array.from({ length: 7 }, () => {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(bodyGeo, mat));
      const l = new THREE.Mesh(wingGeo, mat);
      const r = new THREE.Mesh(wingGeo, mat);
      l.rotation.y = Math.PI / 2;
      r.rotation.y = -Math.PI / 2;
      const wl = new THREE.Group();
      const wr = new THREE.Group();
      wl.add(l);
      wr.add(r);
      b.add(wl, wr);
      b.visible = false;
      b.userData = { wl, wr, phase: Math.random() * 6 };
      this.group.add(b);
      return b;
    });
    this.flock = null;
    this._nextFlock = 6 + Math.random() * 10;
  }

  /** Parvada nueva: cruza el cielo de lado a lado (detrás de la tienda o sobre la calle). */
  spawnFlock() {
    const n = 3 + Math.floor(Math.random() * 5);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const street = Math.random() < 0.4; // sobre la calle: se ve desde la caja por las ventanas
    const y = street ? 5.5 + Math.random() * 2.5 : 6.5 + Math.random() * 3;
    const z = street ? 15 + Math.random() * 10 : -9 + Math.random() * 10;
    this.flock = { dir, birds: this.birds.slice(0, n), x: -dir * 75 };
    this.flock.birds.forEach((b, i) => {
      // Formación en V
      const row = Math.ceil(i / 2);
      const side = i % 2 ? 1 : -1;
      b.userData.off = new THREE.Vector3(-dir * row * 1.1, Math.random() * 0.4, side * row * 0.9);
      b.position.set(this.flock.x, y, z).add(b.userData.off);
      b.rotation.y = dir > 0 ? 0 : Math.PI;
      b.scale.setScalar(1.2 + Math.random() * 0.4);
      b.visible = true;
    });
    this.flock.y = y;
    this.flock.z = z;
  }

  // ------------------------------------------------------------------ Bucle

  update(dt) {
    this._time += dt;
    const night = Math.max(0, this.lighting.night ?? 0);
    const cam = this.camera.position;

    // Domo y astros siguen a la cámara (siempre "en el infinito").
    this.dome.position.copy(cam);
    this.stars.position.copy(cam);
    const horizon = this.scene.background;
    this.domeMat.uniforms.horizon.value.copy(horizon);
    this.domeMat.uniforms.zenith.value.copy(_c.copy(ZENITH_DAY).lerp(ZENITH_NIGHT, night)).lerp(horizon, 0.25 * (1 - night));

    const sunDir = _v.copy(this.lighting.sun.position).normalize();
    this.sun.position.copy(cam).addScaledVector(sunDir, 110);
    this.sun.material.opacity = 1 - night;
    this.sun.visible = night < 0.98;
    this.moon.position.copy(cam).add(_v.set(-sunDir.x, Math.max(0.35, sunDir.y), -0.6).normalize().multiplyScalar(110));
    this.moon.material.opacity = night;
    this.moon.visible = night > 0.02;
    this.starMat.opacity = night * 0.9;
    this.stars.visible = night > 0.02;
    this.cloudMat.emissiveIntensity = 0.25 * (1 - night) + 0.04;
    this.cloudMat.color.copy(_c.set(0xffffff).lerp(CLOUD_NIGHT, night)); // de noche, nubes gris azulado

    for (const c of this.clouds) {
      c.position.x += CLOUD_SPEED * dt;
      if (c.position.x > CLOUD_SPAN) c.position.x -= CLOUD_SPAN * 2;
    }

    // Pájaros: de día, de vez en cuando.
    if (!this.flock) {
      this._nextFlock -= dt;
      if (this._nextFlock <= 0 && night < 0.5) this.spawnFlock();
      if (this._nextFlock <= 0) this._nextFlock = BIRD_GAP[0] + Math.random() * (BIRD_GAP[1] - BIRD_GAP[0]);
      return;
    }
    const f = this.flock;
    f.x += f.dir * BIRD_SPEED * dt;
    for (const b of f.birds) {
      const u = b.userData;
      const flap = Math.sin(this._time * 11 + u.phase) * 0.7;
      u.wl.rotation.x = flap;
      u.wr.rotation.x = -flap;
      b.position.set(f.x, f.y + Math.sin(this._time * 1.3 + u.phase) * 0.3, f.z).add(u.off);
    }
    if (Math.abs(f.x) > 80) {
      f.birds.forEach((b) => (b.visible = false));
      this.flock = null;
    }
  }
}
