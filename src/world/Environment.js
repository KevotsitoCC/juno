import * as THREE from 'three';
import { PALETTE, mat } from './materials.js';
import { box, cylinder, freeze, facetColors } from './meshUtils.js';
import { STORE } from '../building/storeConfig.js';
import { surface, meterBox, meterUV } from './surfaces.js';

/**
 * Entorno exterior fijo: pasto, banqueta, calle, árboles y postes.
 * De noche los postes alumbran (setNight): foco encendido, cono de luz y un charco de luz en la banqueta.
 * Son mallas aditivas, no luces reales (no cuestan sombras ni cálculos de luz).
 * (Las decoraciones personalizables viven en FurnitureLayer.)
 */
export class Environment {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Environment';

    this._ground();
    this._street();
    this._trees();
    this._lampPosts();
    freeze(this.group);
  }

  _ground() {
    // Pasto con textura (UV en metros); si no cargó, color liso. Grande y con muchos vértices: se dobla con el mundo curvo.
    const ground = new THREE.Mesh(meterUV(new THREE.PlaneGeometry(320, 320, 64, 64)), surface('grass'));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  _street() {
    const front = STORE.depth / 2;
    // Banqueta frente a la tienda.
    const sidewalk = surface('concrete', PALETTE.sidewalk);
    this.group.add(meterBox({ w: 40, h: 0.12, d: 4, material: sidewalk, z: front + 2, cast: false }));
    // Banqueta perimetral (laterales y trasera), más angosta.
    this.group.add(meterBox({ w: STORE.width + 3, h: 0.08, d: STORE.depth + 3, material: sidewalk, z: 0, cast: false }));
    // Guarnición.
    this.group.add(meterBox({ w: 40, h: 0.16, d: 0.25, material: surface('concrete', PALETTE.curb), z: front + 4.1, cast: false }));
    // Calle.
    const roadZ = front + 8;
    this.group.add(meterBox({ w: 240, h: 0.07, d: 7.5, material: surface('asphalt'), z: roadZ, cast: false, segW: 48 }));
    const stripe = surface('paint', PALETTE.stripe);
    for (let x = -60; x <= 60; x += 4) {
      this.group.add(meterBox({ w: 2, h: 0.085, d: 0.18, material: stripe, x, z: roadZ, cast: false }));
    }
    // Banqueta del otro lado de la calle.
    this.group.add(meterBox({ w: 240, h: 0.12, d: 3, material: sidewalk, z: roadZ + 5.25, cast: false, segW: 48 }));
  }

  _tree(x, z, scale = 1, alt = false) {
    const t = new THREE.Group();
    const seed = Math.abs(Math.round(x * 31 + z * 17));
    // Tronco con tonos por cara y dos ramas cortas.
    const trunk = new THREE.Mesh(facetColors(new THREE.CylinderGeometry(0.13, 0.2, 1.3, 6).translate(0, 0.65, 0), PALETTE.trunk, { seed, variance: 0.15 }), this._vc);
    trunk.castShadow = true;
    t.add(trunk);
    for (const [ry, h] of [[0.6, 0.95], [2.8, 1.1]]) {
      const b = new THREE.Mesh(facetColors(new THREE.CylinderGeometry(0.04, 0.07, 0.6, 5).translate(0, 0.3, 0), PALETTE.trunk, { seed: seed + h * 10 }), this._vc);
      b.position.y = h;
      b.rotation.set(0, ry, 0.75);
      t.add(b);
    }
    // Copa: tres masas de hojas, cada cara con su propio tono (low poly hecho a mano).
    const leaf = alt ? PALETTE.leafAlt : PALETTE.leaf;
    const other = alt ? PALETTE.leaf : PALETTE.leafAlt;
    const blobs = [
      [1, 0, 1.95, 0, [1.15, 1.05, 1.1], leaf],
      [0.7, 0.55, 2.55, -0.15, [1, 0.95, 1], other],
      [0.6, -0.55, 2.3, 0.3, [1, 0.9, 1], leaf],
    ];
    blobs.forEach(([r, bx, by, bz, sc, col], i) => {
      const geo = facetColors(new THREE.IcosahedronGeometry(r, 0), col, { seed: seed + i * 13, variance: 0.16 });
      const m = new THREE.Mesh(geo, this._vc);
      m.position.set(bx, by, bz);
      m.scale.set(...sc);
      m.castShadow = true;
      t.add(m);
    });
    t.position.set(x, 0, z);
    t.scale.setScalar(scale);
    t.rotation.y = (x * 13 + z * 7) % Math.PI;
    this.group.add(t);
  }

  _trees() {
    this._vc = mat(0xffffff, { vertexColors: true });
    const spots = [
      [-12, -4, 1.1], [-13, 2, 0.9, true], [-11.5, -9, 1.3, true], [-4, -10.5, 1.0],
      [3, -11, 1.2, true], [10, -9.5, 1.0], [12.5, -3, 1.2, true], [13, 3.5, 0.95],
      [-18, 6, 1.1], [17, 6.5, 1.0, true], // Del otro lado de la calle, en la banqueta (entre los locales de Neighborhood.js).
      [-10.3, 19.9, 0.75], [-2.6, 19.9, 0.7, true], [12.5, 19.9, 0.75],
    ];
    spots.forEach(([x, z, s, alt]) => this._tree(x, z, s, alt));
  }

  _lampPosts() {
    const z = STORE.depth / 2 + 3.6;
    this._bulbs = [];
    const glow = (inner, outer) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, inner);
      grd.addColorStop(1, outer);
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false };
    // Cono: más fuerte arriba (v = 1) y se apaga hacia el piso.
    const beam = document.createElement('canvas');
    beam.width = 4;
    beam.height = 64;
    const bg = beam.getContext('2d');
    const lin = bg.createLinearGradient(0, 0, 0, 64);
    lin.addColorStop(0, 'rgba(255,226,150,1)');
    lin.addColorStop(1, 'rgba(255,226,150,0)');
    bg.fillStyle = lin;
    bg.fillRect(0, 0, 4, 64);
    const beamTex = new THREE.CanvasTexture(beam);
    this._beamMat = new THREE.MeshBasicMaterial({ ...additive, map: beamTex, side: THREE.DoubleSide });
    this._poolMat = new THREE.MeshBasicMaterial({ ...additive, map: glow('rgba(255,214,140,1)', 'rgba(255,214,140,0)') });
    [-9, 10].forEach((x) => {
      const p = new THREE.Group();
      const paint = surface('paint', PALETTE.frame);
      p.add(cylinder({ rTop: 0.18, rBottom: 0.2, h: 0.35, seg: 6, material: surface('concrete', PALETTE.curb) })); // base
      p.add(cylinder({ rTop: 0.06, rBottom: 0.08, h: 3.6, seg: 6, material: paint }));
      p.add(meterBox({ w: 0.7, h: 0.08, d: 0.12, material: paint, x: 0.3, y: 3.55 }));
      p.add(meterBox({ w: 0.4, h: 0.12, d: 0.32, material: paint, x: 0.62, y: 3.42 }));
      const bulb = mat(0xfff6d8, { emissive: 0xffe7a8, emissiveIntensity: 0.6 });
      p.add(box({ w: 0.32, h: 0.03, d: 0.24, material: bulb, x: 0.62, y: 3.39, cast: false }));
      // Cono de luz que baja del foco y charco de luz en el piso (se ven de noche).
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 1.7, 3.3, 16, 1, true).translate(0, -1.65, 0), this._beamMat);
      cone.position.set(0.62, 3.39, 0);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(2.1, 24).rotateX(-Math.PI / 2), this._poolMat);
      pool.position.set(0.62, 0.135, 0);
      cone.renderOrder = pool.renderOrder = 2;
      p.add(cone, pool);
      this._bulbs.push(bulb);
      p.position.set(x, 0, z);
      p.rotation.y = -Math.PI / 2; // el brazo (+X local) apunta hacia la calle (+Z)
      this.group.add(p);
    });
  }

  /** n: 0 de día … 1 de noche. Los focos se prenden al atardecer. */
  setNight(n) {
    const on = THREE.MathUtils.smoothstep(n, 0.25, 0.7);
    for (const b of this._bulbs) b.emissiveIntensity = 0.6 + on * 3.4;
    this._beamMat.opacity = on * 0.16;
    this._poolMat.opacity = on * 0.55;
    this._beamMat.visible = this._poolMat.visible = on > 0.01;
  }
}
