import * as THREE from 'three';
import { drawOsIcon } from '../ui/computer/osIcons.js';
import { TRASH_CONFIG } from '../data/gameConfig.js';

/**
 * Basura en el piso de la tienda (documento: "Limpiar basura con el cursor").
 *  - Los clientes a veces tiran algo mientras compran (drop) o derraman un líquido (spill).
 *  - En la vista Manage se limpia pasando el cursor con el botón presionado, o con clic.
 *    Los líquidos se tallan con el trapo (ver SpillScrub.js).
 *  - Mucha basura baja la reputación (Reputation.tick) y molesta a algunos clientes.
 * Etapa 17: piezas más grandes, con una sombrita oscura abajo para que se noten sobre el piso.
 *
 * Geometrías y materiales compartidos: cada pieza es una malla pequeña (hay pocas).
 * Eventos: 'trash:changed' { count }
 */
// Feedback 2026-12-17: "la basura hay que hacerla más grande": todo mide 1.6× y el clic tiene un área aún mayor.
const KINDS = [
  { geo: new THREE.IcosahedronGeometry(0.16, 0), color: 0xf2efe6, y: 0.135 }, // papel hecho bola
  { geo: new THREE.CylinderGeometry(0.088, 0.088, 0.3, 8), color: 0xd8432f, y: 0.088, lying: true }, // lata
  { geo: new THREE.BoxGeometry(0.42, 0.03, 0.26), color: 0xffb21c, y: 0.018 }, // envoltura
  { geo: new THREE.BoxGeometry(0.27, 0.024, 0.27), color: 0x9bd35a, y: 0.014 }, // cáscara
];
/** Área de clic de cada basura (invisible, más grande que la pieza): así se le atina fácil. */
const HIT_GEO = new THREE.SphereGeometry(0.42, 8, 6);
const HIT_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const MATERIALS = KINDS.map((k) => new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.7, flatShading: true, emissive: k.color, emissiveIntensity: 0.12 }));
const SMUDGE_GEO = new THREE.CircleGeometry(0.32, 12).rotateX(-Math.PI / 2);
const SMUDGE_MAT = new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.32, depthWrite: false });

/** Líquidos: color, brillo y cuánto se tarda en tallar (más espeso = más pasadas). */
export const SPILL_KINDS = {
  soda: { label: 'refresco', color: '#5a2e1a', edge: '#3a1c10' },
  milk: { label: 'leche', color: '#f8f6ef', edge: '#b9ae94' },
  juice: { label: 'jugo', color: '#f0901e', edge: '#c96d0c' },
};
const SPILL_SIZE = 0.9; // m
const SPILL_RES = 96; // px de la textura (también la "mugre" que se borra)
export const SPILL_GRID = 12; // celdas por lado para medir cuánto falta

/**
 * Marcadores flotantes (Etapa 17: "la basura se debe notar más"): un globito que rebota encima de cada
 * basura (escoba) y de cada charco (gota). Solo se ven en Manage, donde se limpia.
 */
function markerMaterial(icon, bg) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.strokeStyle = '#1d2b36';
  x.lineWidth = 5;
  x.beginPath();
  x.arc(32, 28, 22, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  x.beginPath(); // piquito hacia abajo
  x.moveTo(24, 46); x.lineTo(32, 60); x.lineTo(40, 46);
  x.fill();
  x.stroke();
  x.fillStyle = bg;
  x.fillRect(25, 40, 14, 8);
  drawOsIcon(x, icon, 32 - 14, 29 - 14, 1.75); // icono pixelado (antes emoji)
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
}
let MARKERS = null;
const markers = () => (MARKERS ??= { trash: markerMaterial('broom', '#ffd24a'), spill: markerMaterial('drop', '#8fd8ff') });

export class Trash {
  constructor({ events, floorY }) {
    this.events = events;
    this.floorY = floorY;
    this.group = new THREE.Group();
    this.group.name = 'Trash';
    this.pieces = [];
    this.spills = [];
    this._shrinking = [];
    this.markers = new THREE.Group(); // globitos que rebotan (ver markers)
    this.markers.visible = false;
    this.group.add(this.markers);
    events.on('view:changed', ({ view }) => this.showMarkers(view?.id === 'manage'));
    this._t = 0;
  }

  /** Muestra u oculta los globitos (Manage los prende). */
  showMarkers(on) {
    this.markers.visible = on;
  }

  _marker(kind, x, z, owner) {
    const m = new THREE.Sprite(markers()[kind]);
    m.scale.setScalar(1.15);
    m.position.set(x, this.floorY + 0.95, z);
    m.renderOrder = 10;
    m.raycast = () => {}; // solo se ve: los clics van a la basura de abajo
    m.userData.phase = Math.random() * 6;
    owner.userData.marker = m;
    this.markers.add(m);
  }

  /** Cada líquido cuenta como suciedad igual que una basura. */
  get count() {
    return this.pieces.length + this.spills.length;
  }

  get isDirty() {
    return this.count >= TRASH_CONFIG.dirtyAt;
  }

  /** Tira una basura cerca de un punto del piso. */
  drop(x, z) {
    if (this.count >= TRASH_CONFIG.max) return;
    const i = Math.floor(Math.random() * KINDS.length);
    const k = KINDS[i];
    const mesh = new THREE.Mesh(k.geo, MATERIALS[i]);
    mesh.position.set(x + (Math.random() - 0.5) * 0.5, this.floorY + k.y, z + (Math.random() - 0.5) * 0.5);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    if (k.lying) mesh.rotation.z = Math.PI / 2;
    mesh.castShadow = true;
    mesh.userData.isTrash = true;
    const hit = new THREE.Mesh(HIT_GEO, HIT_MAT);
    hit.userData.isTrash = true;
    hit.userData.trash = mesh; // el clic en el área cuenta como clic en la basura
    hit.position.set(mesh.position.x, this.floorY + 0.15, mesh.position.z);
    mesh.userData.hit = hit;
    this.group.add(hit);
    const smudge = new THREE.Mesh(SMUDGE_GEO, SMUDGE_MAT);
    smudge.position.set(mesh.position.x, this.floorY + 0.004, mesh.position.z);
    smudge.renderOrder = 1;
    mesh.userData.smudge = smudge;
    this.group.add(smudge, mesh);
    this._marker('trash', mesh.position.x, mesh.position.z, mesh);
    this.pieces.push(mesh);
    this._emit();
  }

  /** Charco de un líquido. Su textura es un canvas: el trapo la va borrando. */
  spill(x, z, kind = pick(Object.keys(SPILL_KINDS)), seed = Math.random()) {
    if (this.count >= TRASH_CONFIG.max || !SPILL_KINDS[kind]) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SPILL_RES;
    const ctx = canvas.getContext('2d');
    drawPuddle(ctx, SPILL_KINDS[kind], seed);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.12, metalness: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPILL_SIZE, SPILL_SIZE).rotateX(-Math.PI / 2), mat);
    mesh.position.set(x, this.floorY + 0.006, z);
    mesh.rotation.y = seed * Math.PI * 2;
    mesh.renderOrder = 2;
    mesh.receiveShadow = true;
    // Qué celdas todavía tienen líquido (se marcan al tallar).
    const dirty = new Uint8Array(SPILL_GRID * SPILL_GRID);
    const img = ctx.getImageData(0, 0, SPILL_RES, SPILL_RES).data;
    const cell = SPILL_RES / SPILL_GRID;
    for (let gy = 0; gy < SPILL_GRID; gy++)
      for (let gx = 0; gx < SPILL_GRID; gx++) {
        const px = Math.floor((gx + 0.5) * cell);
        const py = Math.floor((gy + 0.5) * cell);
        dirty[gy * SPILL_GRID + gx] = img[(py * SPILL_RES + px) * 4 + 3] > 60 ? 1 : 0;
      }
    const spill = { mesh, kind, seed, canvas, ctx, tex, dirty, total: dirty.reduce((a, b) => a + b, 0) || 1 };
    mesh.userData.spill = spill;
    this.group.add(mesh);
    this._marker('spill', x, z, mesh);
    this.spills.push(spill);
    this._emit();
    return spill;
  }

  /** Cuánto falta por limpiar de un charco (0..1). */
  spillLeft(spill) {
    return spill.dirty.reduce((a, b) => a + b, 0) / spill.total;
  }

  /** Borra un círculo del charco en (u, v) de su textura. Devuelve true si limpió algo nuevo. */
  scrub(spill, u, v, radius = 0.16) {
    const { ctx, tex, dirty } = spill;
    const R = SPILL_RES;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createRadialGradient(u * R, (1 - v) * R, 0, u * R, (1 - v) * R, radius * R);
    g.addColorStop(0, 'rgba(0,0,0,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(u * R, (1 - v) * R, radius * R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    tex.needsUpdate = true;
    // Marca limpias las celdas que ya casi no tienen líquido.
    let changed = false;
    const cx = u * SPILL_GRID;
    const cy = (1 - v) * SPILL_GRID;
    const r = radius * SPILL_GRID;
    const img = ctx.getImageData(0, 0, R, R).data;
    const cell = R / SPILL_GRID;
    for (let gy = Math.max(0, Math.floor(cy - r)); gy < Math.min(SPILL_GRID, Math.ceil(cy + r)); gy++)
      for (let gx = Math.max(0, Math.floor(cx - r)); gx < Math.min(SPILL_GRID, Math.ceil(cx + r)); gx++) {
        const i = gy * SPILL_GRID + gx;
        if (!dirty[i]) continue;
        const a = img[(Math.floor((gy + 0.5) * cell) * R + Math.floor((gx + 0.5) * cell)) * 4 + 3];
        if (a < 40) {
          dirty[i] = 0;
          changed = true;
        }
      }
    return changed;
  }

  /** Quita el charco (ya limpio) con un desvanecido. */
  cleanSpill(spill) {
    const i = this.spills.indexOf(spill);
    if (i === -1) return false;
    this.spills.splice(i, 1);
    spill.mesh.userData.marker?.removeFromParent();
    this._shrinking.push({ mesh: spill.mesh, t: 0, fade: true });
    this._emit();
    return true;
  }

  /** Limpia una pieza (con una pequeña animación). */
  clean(mesh) {
    const i = this.pieces.indexOf(mesh);
    if (i === -1) return false;
    this.pieces.splice(i, 1);
    mesh.userData.isTrash = false;
    mesh.userData.hit?.removeFromParent();
    mesh.userData.smudge?.removeFromParent();
    mesh.userData.marker?.removeFromParent();
    this._shrinking.push({ mesh, t: 0 });
    this._emit();
    return true;
  }

  clear() {
    this.pieces.forEach((m) => {
      m.removeFromParent();
      m.userData.hit?.removeFromParent();
      m.userData.smudge?.removeFromParent();
    });
    this.markers.clear();
    this.spills.forEach((s) => this._dispose(s.mesh));
    this.pieces = [];
    this.spills = [];
    this._emit();
  }

  _dispose(mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.map?.dispose();
    mesh.material.dispose();
  }

  update(dt) {
    if (this.markers.visible) {
      this._t += dt;
      for (const m of this.markers.children) m.position.y = this.floorY + 0.95 + Math.abs(Math.sin(this._t * 3 + m.userData.phase)) * 0.22;
    }
    for (const s of this._shrinking) {
      if (s.fade) {
        s.t += dt / 0.4;
        s.mesh.material.opacity = Math.max(0, 1 - s.t);
        if (s.t >= 1) this._dispose(s.mesh);
        continue;
      }
      s.t += dt / 0.2;
      s.mesh.scale.setScalar(Math.max(0.001, 1 - s.t));
      s.mesh.position.y += dt * 0.6;
      if (s.t >= 1) s.mesh.removeFromParent();
    }
    this._shrinking = this._shrinking.filter((s) => s.t < 1);
  }

  /** Posiciones para guardar la partida. */
  serialize() {
    return this.pieces.map((m) => [+m.position.x.toFixed(2), +m.position.z.toFixed(2)]);
  }

  /** Charcos para guardar la partida (vuelven completos al cargar). */
  serializeSpills() {
    return this.spills.map((s) => [+s.mesh.position.x.toFixed(2), +s.mesh.position.z.toFixed(2), s.kind, +s.seed.toFixed(3)]);
  }

  _emit() {
    this.events.emit('trash:changed', { count: this.count });
  }
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Charco irregular: un blob principal, gotitas alrededor y un brillo. */
function drawPuddle(ctx, kind, seed) {
  const R = SPILL_RES;
  let s = Math.floor(seed * 1e6) || 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.clearRect(0, 0, R, R);
  const blob = (cx, cy, r, n = 9) => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (0.7 + rnd() * 0.45);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.quadraticCurveTo(cx + Math.cos(a - 0.3) * rr * 1.15, cy + Math.sin(a - 0.3) * rr * 1.15, x, y);
    }
    ctx.closePath();
    ctx.fill();
  };
  ctx.fillStyle = kind.edge;
  blob(R / 2, R / 2, R * 0.3, 10);
  ctx.fillStyle = kind.color;
  blob(R / 2, R / 2, R * 0.26, 10);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2;
    const d = R * (0.3 + rnd() * 0.12);
    blob(R / 2 + Math.cos(a) * d, R / 2 + Math.sin(a) * d, R * (0.03 + rnd() * 0.04), 6);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(R * 0.42, R * 0.4, R * 0.08, R * 0.035, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Una pieza de basura suelta (para el minijuego de recoger, TrashPick.js). Comparte geometría y material.
 * @param {number} [i] tipo (0 papel, 1 lata, 2 envoltura, 3 cáscara); al azar si no se da
 */
export function makeTrashPiece(i = Math.floor(Math.random() * KINDS.length)) {
  const k = KINDS[i];
  const mesh = new THREE.Mesh(k.geo, MATERIALS[i]);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  if (k.lying) mesh.rotation.z = Math.PI / 2;
  mesh.castShadow = true;
  mesh.userData.restY = k.y;
  return mesh;
}
