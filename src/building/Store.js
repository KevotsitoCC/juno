import * as THREE from 'three';
import { STORE } from './storeConfig.js';
import { StoreSign } from './StoreSign.js';
import { PALETTE, mat, glassMaterial } from '../world/materials.js';
import { box } from '../world/meshUtils.js';
import { makeTileTexture } from '../world/textures.js';
import { surface, hasSurface, meterBox } from '../world/surfaces.js';
import { CityKit } from '../world/CityKit.js';

// Superficies con textura (si no cargaron, surface() regresa el color liso de antes).
const S = {
  wall: () => surface('plaster', PALETTE.wallInner),
  facadeWall: () => surface('plaster', PALETTE.facadeWall),
  trim: () => surface('paint', PALETTE.wallTrim),
  facade: () => surface('paint', PALETTE.facade),
  frame: () => surface('paint', PALETTE.frame),
};

/**
 * Estructura FIJA del establecimiento: piso, paredes, puerta, ventanas,
 * techo y letrero.
 *  - "Cutaway": bajar una pared para ver el interior (vista Manage).
 *  - El techo se oculta en la vista Manage y se muestra en Mercado/Cajero.
 */
export class Store {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Store';
    this.walls = {}; // back | left | right | front  → THREE.Group
    this._cutTarget = { back: 1, left: 1, right: 1, front: 1 };
    this.windowPanes = []; // vidrios de las ventanas (no la puerta): { mesh, win, w, h } — se ensucian (cleaning/Windows.js)

    this._floor();
    this._walls();
    this._frontOpenings();
    this._sign();
    this._roof();
    CityKit.ready.then((ok) => ok && this._dress());
  }

  /**
   * Detalles que le dan personalidad a la tienda (Etapa 14, piezas de tools/blender/city_kit.py):
   * frontón escalonado detrás del letrero, barda pintada ABARROTES en el costado, minisplit, medidor de luz,
   * cilindro de gas, y en la azotea tinaco, castillos con varilla y antena.
   * Cada pieza va en el grupo de su pared o del techo, así baja con el corte (Manage) o se desvanece con el techo.
   */
  _dress() {
    const { width: W, depth: D, wallHeight: H, wallThickness: t } = STORE;
    const put = (name, parent, x, y, z, ry = 0) => {
      const o = CityKit.clone(name);
      if (!o) return null;
      o.position.set(x, y, z);
      o.rotation.y = ry;
      parent.add(o);
      return o;
    };
    const front = this.walls.front;
    // (El frontón escalonado se quitó: asomaba por encima del techo como si estuviera metido en la azotea.)
    put('store_meter', front, -7.4, 0.9, D / 2 + 0.06);
    const face = D / 2 + 0.06; // frente del recubrimiento de la fachada
    for (const x of [-7.95, 0.2, 7.95]) put('store_pilaster', front, x, 0, face); // (no donde corren las hojas de la puerta)
    put('store_zoclo', front, 0, 0, face);
    const win = STORE.windows[0];
    put('store_awning', front, win.x, win.y1 + 0.45, face);
    // El toldo de rayas reemplaza a la placa roja lisa de la puerta (la placa queda de respaldo si el kit no carga).
    if (put('store_awning_door', front, STORE.door.x, STORE.door.y1 + 0.45, face) && this._doorAwning) this._doorAwning.visible = false;
    // Carteles pegados por dentro del vidrio
    put('poster_hielo', front, win.x - 2.2, 1.25, D / 2 - t / 2 + 0.02, 0.04);
    put('poster_recargas', front, STORE.windows[1].x + 0.4, 1.35, D / 2 - t / 2 + 0.02, -0.05);
    put('store_mural', this.walls.left, -W / 2 - 0.07, 1.0, 0.2, -Math.PI / 2);
    put('gas_tank', this.walls.left, -W / 2 - 0.45, 0.08 - STORE.floorHeight, -4.2); // sobre la banqueta (0.08), no metido en ella
    put('wall_ac', this.walls.right, W / 2 + 0.06, 2.35, -1.5, Math.PI / 2);
    // Azotea: sus materiales se clonan para el fundido del techo (como el resto del techo).
    const roofY = 0.22;
    const added = [
      put('roof_tinaco', this.roof, -5.2, roofY, -3.4, 0.3),
      put('roof_rebar', this.roof, -W / 2 + 0.35, roofY, -D / 2 + 0.35),
      put('roof_rebar', this.roof, W / 2 - 0.35, roofY, -D / 2 + 0.35, 1.2),
      put('roof_dish', this.roof, 6.2, roofY, 2.4, -0.5),
    ];
    for (const o of added) {
      o?.traverse((m) => {
        if (!m.isMesh) return;
        m.material = m.material.clone();
        this._roofMaterials.push(m.material);
      });
    }
    this._setRoofOpacity(this._roofOpacity);
  }

  _floor() {
    const { width, depth, floorHeight } = STORE;
    this.group.add(meterBox({ w: width + 0.4, h: floorHeight, d: depth + 0.4, material: surface('concrete', PALETTE.concrete), cast: false }));
    if (hasSurface('floor')) {
      // Azulejo gastado de 1 m: coincide con la cuadrícula del modo construcción.
      this.group.add(meterBox({ w: width - 0.5, h: 0.004, d: depth - 0.5, material: surface('floor', 0xffffff, { roughness: 0.65 }), y: floorHeight, cast: false }));
      return;
    }
    const tiles = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.5, depth - 0.5),
      new THREE.MeshStandardMaterial({ map: makeTileTexture({ repeat: [7.75, 5.75] }), roughness: 0.6 }),
    );
    tiles.rotation.x = -Math.PI / 2;
    tiles.position.y = floorHeight + 0.002;
    tiles.receiveShadow = true;
    this.group.add(tiles);
  }

  _wallGroup(name) {
    const g = new THREE.Group();
    g.name = `Wall_${name}`;
    g.position.y = STORE.floorHeight;
    this.walls[name] = g;
    this.group.add(g);
    return g;
  }

  /**
   * Muro sólido con zoclo interior. Base en y=0 del grupo.
   * clad: 'front' | 'left' | 'right' añade el recubrimiento de fachada exterior.
   */
  _wallSegment(group, { w, d, h = STORE.wallHeight, x = 0, z = 0, y = 0, trim = true, clad = null }) {
    group.add(meterBox({ w, h, d, material: S.wall(), x, y, z }));
    if (trim && y === 0) {
      const alongX = w > d;
      group.add(meterBox({ w: alongX ? w : w + 0.04, h: 0.25, d: alongX ? d + 0.04 : d, material: S.trim(), x, z, cast: false }));
    }
    if (clad) {
      const c = 0.04;
      const material = S.facadeWall();
      if (clad === 'front') group.add(meterBox({ w, h, d: c, material, x, y, z: z + d / 2 + c / 2 + 0.02 }));
      if (clad === 'left') group.add(meterBox({ w: c, h, d, material, x: x - w / 2 - c / 2 - 0.02, y, z }));
      if (clad === 'right') group.add(meterBox({ w: c, h, d, material, x: x + w / 2 + c / 2 + 0.02, y, z }));
    }
  }

  _walls() {
    const { width, depth, wallThickness: t } = STORE;
    const back = this._wallGroup('back');
    this._wallSegment(back, { w: width, d: t, z: -depth / 2 + t / 2 });

    const left = this._wallGroup('left');
    this._wallSegment(left, { w: t, d: depth - 2 * t, x: -width / 2 + t / 2, clad: 'left' });

    const right = this._wallGroup('right');
    this._wallSegment(right, { w: t, d: depth - 2 * t, x: width / 2 - t / 2, clad: 'right' });
  }

  /** Pared frontal construida alrededor de los huecos de puerta y ventanas. */
  _frontOpenings() {
    const { width, depth, wallThickness: t, wallHeight: H, door, windows } = STORE;
    const front = this._wallGroup('front');
    const z = depth / 2 - t / 2;
    const openings = [door, ...windows]
      .map((o) => ({ ...o, x0: o.x - o.w / 2, x1: o.x + o.w / 2 }))
      .sort((a, b) => a.x0 - b.x0);

    let cursor = -width / 2;
    for (const o of openings) {
      if (o.x0 > cursor) {
        const w = o.x0 - cursor;
        this._wallSegment(front, { w, d: t, x: cursor + w / 2, z, clad: 'front' });
      }
      if (o.y0 > 0) this._wallSegment(front, { w: o.w, d: t, h: o.y0, x: o.x, z, clad: 'front' });
      front.add(meterBox({ w: o.w, h: H - o.y1, d: t, material: S.facade(), x: o.x, y: o.y1, z }));
      this._frame(front, o, z);
      cursor = o.x1;
    }
    if (cursor < width / 2) {
      const w = width / 2 - cursor;
      this._wallSegment(front, { w, d: t, x: cursor + w / 2, z, clad: 'front' });
    }
    // Cornisa de color sobre la fachada.
    front.add(meterBox({ w: width + 0.2, h: 0.3, d: t + 0.2, material: S.facade(), y: H - 0.3, z }));
    // Toldo sobre la puerta.
    this._doorAwning = meterBox({ w: door.w + 0.8, h: 0.08, d: 0.9, material: surface('paint', PALETTE.red), x: door.x, y: door.y1 + 0.25, z: depth / 2 + 0.45 });
    front.add(this._doorAwning);
  }

  /** Marco + vidrio de un hueco. La puerta lleva dos hojas de vidrio. */
  _frame(group, o, z) {
    const f = 0.08;
    const h = o.y1 - o.y0;
    const frameMat = S.frame();
    group.add(box({ w: o.w, h: f, d: 0.3, material: frameMat, x: o.x, y: o.y1 - f, z }));
    if (o.y0 > 0) group.add(box({ w: o.w, h: f, d: 0.3, material: frameMat, x: o.x, y: o.y0, z }));
    group.add(box({ w: f, h, d: 0.3, material: frameMat, x: o.x0 + f / 2, y: o.y0, z }));
    group.add(box({ w: f, h, d: 0.3, material: frameMat, x: o.x1 - f / 2, y: o.y0, z }));

    const isDoor = o.y0 === 0; // solo la puerta llega al piso
    if (isDoor) return this._slidingDoor(group, o, z, frameMat);

    const panes = Math.max(1, Math.round(o.w / 2));
    const pw = o.w / panes;
    for (let i = 0; i < panes; i++) {
      const cx = o.x0 + pw * (i + 0.5);
      if (i > 0) group.add(box({ w: f * 0.7, h, d: 0.2, material: frameMat, x: o.x0 + pw * i, y: o.y0, z }));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(pw - f, h - f), glassMaterial);
      glass.position.set(cx, o.y0 + h / 2, z);
      glass.renderOrder = 2;
      group.add(glass);
      this.windowPanes.push({ mesh: glass, win: o.x, w: pw - f, h: h - f });
    }
  }

  /**
   * Puerta corrediza automática de dos hojas, montada por fuera de la fachada.
   * Las hojas se abren con setDoorOpen(true) (lo controlan los clientes).
   */
  _slidingDoor(group, o, z, frameMat) {
    const h = o.y1 - o.y0 - 0.08;
    const pw = o.w / 2;
    const leafZ = z + 0.2;
    this._doorLeaves = [];
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const leaf = new THREE.Group();
      leaf.add(box({ w: pw, h: 0.06, d: 0.06, material: frameMat, y: h - 0.06 }));
      leaf.add(box({ w: pw, h: 0.06, d: 0.06, material: frameMat }));
      leaf.add(box({ w: 0.06, h, d: 0.06, material: frameMat, x: side * -(pw / 2 - 0.03) }));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.06, h - 0.1), glassMaterial);
      glass.position.y = h / 2;
      glass.renderOrder = 2;
      leaf.add(glass);
      // Jaladera junto al centro
      leaf.add(box({ w: 0.05, h: 0.5, d: 0.08, material: frameMat, x: side * -(pw / 2 - 0.2), y: 0.75, z: 0.06 }));
      const closedX = o.x + side * (pw / 2);
      leaf.position.set(closedX, o.y0, leafZ);
      leaf.userData = { closedX, openX: closedX + side * (pw - 0.15) };
      group.add(leaf);
      this._doorLeaves.push(leaf);
    }
    this._doorOpen = 0; // 0 = cerrada, 1 = abierta
    this._doorTarget = 0;
  }

  /** Abre o cierra la puerta automática (animado en update). */
  setDoorOpen(open) {
    if (this.holdDoorClosed) open = false; // Etapa 20: la cinemática del letrero (cuelga de la hoja) la quiere quieta
    this._doorTarget = open ? 1 : 0;
  }

  _sign() {
    const { depth, wallHeight, door } = STORE;
    this.sign = new StoreSign({ width: 9, height: 1.1 });
    // Sobre la pared frontal (coordenadas relativas al grupo de la pared).
    // z: la cara del letrero queda 5 cm delante del borde del techo (antes estaba en el mismo plano y parpadeaba abajo).
    this.sign.mesh.position.set(door.x - 2.6, wallHeight + 0.55, depth / 2 + 0.1);
    this.walls.front.add(this.sign.mesh);
  }

  /** De noche las lámparas del techo brillan más y el plafón se ve iluminado. */
  setNight(n) {
    const on = this.powerOff ? 0 : 1; // Etapa 25: en el apagón las lámparas se apagan
    for (const m of this._lampMaterials ?? []) m.emissiveIntensity = on * (1.2 + n * 1.8);
    if (this._ceilingMaterial) this._ceilingMaterial.emissiveIntensity = on * (0.45 + n * 0.35);
  }

  /**
   * Techo plano con plafón y lámparas. No proyecta sombra (truco barato
   * para que el interior siga iluminado por el sol sin luces extra).
   */
  _roof() {
    const { width, depth, wallHeight, floorHeight } = STORE;
    const roof = new THREE.Group();
    roof.name = 'Roof';
    roof.position.y = floorHeight + wallHeight;

    const slab = meterBox({ w: width + 0.3, h: 0.22, d: depth + 0.3, material: surface('concrete', PALETTE.roof), cast: false });
    roof.add(slab);
    // Plafón interior
    // Emisivo suave: la luz hemisférica teñiría de verde una superficie que mira hacia abajo.
    const ceilingMat = surface('plaster', PALETTE.ceiling, { emissive: PALETTE.ceiling, emissiveIntensity: 0.45 });
    roof.add(meterBox({ w: width - 0.5, h: 0.02, d: depth - 0.5, material: ceilingMat, y: -0.02, cast: false }));
    // Lámparas de techo (emisivas, sin luz real → sin costo de render)
    const lampMat = mat(0xfffbe8, { emissive: 0xfff3c4, emissiveIntensity: 1.2 });
    for (const x of [-4.5, 0, 4.5]) {
      for (const z of [-3, 1.5]) {
        roof.add(box({ w: 1.6, h: 0.07, d: 0.3, color: PALETTE.frame, x, y: -0.09, z, cast: false }));
        const tube = box({ w: 1.5, h: 0.02, d: 0.22, material: lampMat, x, y: -0.1, z, cast: false });
        tube.userData.lamp = true;
        roof.add(tube);
      }
    }
    // Pretil y equipo de aire acondicionado en la azotea
    roof.add(meterBox({ w: width + 0.3, h: 0.35, d: 0.15, material: S.facade(), y: 0.22, z: -depth / 2 - 0.07, cast: false }));
    roof.add(meterBox({ w: 1.4, h: 0.8, d: 1.0, material: surface('paint', PALETTE.metal), x: 4, y: 0.22, z: -2.5 }));
    roof.add(box({ w: 1.0, h: 0.06, d: 0.7, color: PALETTE.frame, x: 4, y: 1.02, z: -2.5, cast: false }));

    // Materiales propios del techo (no compartidos con las paredes) para poder
    // hacer fundidos de opacidad sin afectar al resto de la tienda.
    this._roofMaterials = [];
    roof.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      this._roofMaterials.push(o.material);
      if (o.userData.lamp) (this._lampMaterials ??= []).push(o.material);
      else if (o.material.emissiveIntensity === 0.45) this._ceilingMaterial = o.material;
    });
    this._roofOpacity = 1;
    this._roofTarget = 1;

    this.roof = roof;
    this.group.add(roof);
  }

  /**
   * Muestra u oculta el techo con un fundido.
   * @param {boolean} visible
   * @param {object} o  instant: sin fundido (p. ej. con la pantalla cubierta)
   */
  setRoofVisible(visible, { instant = false } = {}) {
    this._roofTarget = visible ? 1 : 0;
    if (instant) this._setRoofOpacity(this._roofTarget);
  }

  _setRoofOpacity(value) {
    this._roofOpacity = value;
    this.roof.visible = value > 0.001;
    const transparent = value < 0.999; // opaco al terminar: evita problemas de orden de dibujo
    for (const m of this._roofMaterials) {
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.opacity = value;
    }
  }

  /**
   * Define qué paredes se "bajan" para ver el interior.
   * @param {string[]} sides  p. ej. ['back']
   */
  setCutaway(sides = []) {
    for (const k of Object.keys(this._cutTarget)) this._cutTarget[k] = sides.includes(k) ? 0.1 : 1;
  }

  update(dt) {
    if (this._doorOpen !== this._doorTarget) {
      // Abre en ~0.4 s, cierra en ~0.6 s.
      const speed = this._doorTarget > this._doorOpen ? 2.5 : 1.7;
      const step = speed * dt * Math.sign(this._doorTarget - this._doorOpen);
      this._doorOpen = THREE.MathUtils.clamp(this._doorOpen + step, Math.min(this._doorOpen, this._doorTarget), Math.max(this._doorOpen, this._doorTarget));
      const e = this._doorOpen * this._doorOpen * (3 - 2 * this._doorOpen); // suavizado
      for (const leaf of this._doorLeaves) leaf.position.x = THREE.MathUtils.lerp(leaf.userData.closedX, leaf.userData.openX, e);
    }
    if (this._roofOpacity !== this._roofTarget) {
      // Aparece en 0.5 s y desaparece en 0.3 s.
      const speed = this._roofTarget > this._roofOpacity ? 2 : 3.3;
      const step = speed * dt * Math.sign(this._roofTarget - this._roofOpacity);
      const next = this._roofOpacity + step;
      this._setRoofOpacity(step > 0 ? Math.min(next, this._roofTarget) : Math.max(next, this._roofTarget));
    }
    const k = 1 - Math.exp(-dt * 8);
    for (const [name, g] of Object.entries(this.walls)) {
      const target = this._cutTarget[name];
      if (Math.abs(g.scale.y - target) > 0.001) g.scale.y += (target - g.scale.y) * k;
    }
  }
}
