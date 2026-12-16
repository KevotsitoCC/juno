import * as THREE from 'three';
import { CURSORS } from '../ui/cursors.js';
import { mat } from '../world/materials.js';
import { crisp } from '../core/crisp.js';

/**
 * Letrero colgante de la puerta: "ABIERTO" de un lado y "CERRADO" del otro.
 *  - Cuelga de una ventosa en la hoja izquierda de la puerta (se mueve con ella).
 *  - Se voltea solo cuando cambia el estado del mercado ('market:status').
 *  - En la vista Mercado se le puede dar clic para abrir o cerrar (o empezar el día siguiente).
 */
export class OpenSign {
  constructor({ store, canvas, game }) {
    this.game = game;
    this.canvas = canvas;
    this.group = new THREE.Group();
    this.group.name = 'OpenSign';

    const leaf = store._doorLeaves?.[0];
    if (!leaf) return;
    // Ventosa y dos hilos.
    const hookMat = mat(0xd8d2c4);
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 10), hookMat);
    hook.rotation.x = Math.PI / 2;
    hook.position.set(0, 0.14, 0);
    const stringMat = new THREE.LineBasicMaterial({ color: 0x3a3a3a });
    const strings = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(-0.15, 0.06, 0),
        new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(0.15, 0.06, 0),
      ]),
      stringMat,
    );

    // Placa: dos caras (frente = afuera +Z).
    this.plate = new THREE.Group();
    this.plate.position.y = 0.06;
    const geo = new THREE.PlaneGeometry(0.42, 0.2).translate(0, -0.1, 0);
    const front = new THREE.Mesh(geo, crisp(new THREE.MeshStandardMaterial({ map: plateTexture('ABIERTO', '#2f9a5a', 'Pase usted'), roughness: 0.7 })));
    const back = new THREE.Mesh(geo, crisp(new THREE.MeshStandardMaterial({ map: plateTexture('CERRADO', '#c8432f', 'Vuelva pronto'), roughness: 0.7 })));
    back.rotation.y = Math.PI;
    front.position.z = 0.003;
    back.position.z = -0.003;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.205, 0.004).translate(0, -0.1, 0), mat(0x2b2f36));
    this.plate.add(edge, front, back);
    this.hitMeshes = [front, back, edge];

    this.group.add(hook, strings, this.plate);
    // Centro de la hoja, a la altura de los ojos, por fuera del vidrio.
    this.group.position.set(0, 1.5, 0.05);
    this.group.scale.setScalar(1.35); // se lee desde la calle
    leaf.add(this.group);

    // Estado y animación del volteo.
    this.isOpen = false;
    this.angle = Math.PI; // π = se ve "CERRADO" desde afuera
    this.target = Math.PI;
    this.swing = 0;
    this.hold = 0; // s que espera antes de voltearse (la cinemática primero se acerca)
    this.plate.rotation.y = this.angle;

    game.events.on('market:status', ({ isOpen }) => this.set(isOpen));

    // Clic en la vista Mercado.
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._hover = false;
    canvas.addEventListener('pointermove', (e) => this._onMove(e));
    canvas.addEventListener('click', (e) => this._onClick(e));
  }

  set(isOpen) {
    if (isOpen === this.isOpen) return;
    this.isOpen = isOpen;
    // Siempre gira hacia adelante (como cuando lo volteas con la mano) y se balancea al final.
    this.target += Math.PI;
    this.swing = 1;
  }

  _hit(e) {
    if (this.game.views.current?.id !== 'market' || !this.hitMeshes) return false;
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.game.cameraRig.camera);
    return this.raycaster.intersectObjects(this.hitMeshes, false).length > 0;
  }

  _onMove(e) {
    const hit = this._hit(e);
    if (hit !== this._hover) {
      this._hover = hit;
      this.canvas.style.cursor = hit ? CURSORS.point : '';
    }
  }

  _onClick(e) {
    if (!this._hit(e)) return;
    const dc = this.game.dayCycle;
    if (dc.dayOver) dc.startNextDay();
    else dc.toggle();
  }

  update(dt) {
    if (!this.plate) return;
    if (this.hold > 0) {
      this.hold -= dt;
      if (this.hold <= 0) this.swing = 1;
      return;
    }
    const diff = this.target - this.angle;
    if (Math.abs(diff) > 0.001) this.angle += diff * Math.min(1, dt * 7);
    else this.angle = this.target;
    this.swing = Math.max(0, this.swing - dt * 0.8);
    const wobble = Math.sin(performance.now() / 120) * 0.18 * this.swing * this.swing;
    this.plate.rotation.y = this.angle + wobble;
  }
}

/** Placa pintada a mano: letras grandes, borde y una línea pequeña abajo. */
function plateTexture(text, color, small) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 122;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fbf6ea';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 50px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillText(text, c.width / 2, 54, c.width - 40);
  ctx.font = 'italic 700 18px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#5a5248';
  ctx.fillText(small, c.width / 2, 94);
  // Un poco de uso
  ctx.fillStyle = 'rgba(120,100,80,0.12)';
  for (let i = 0; i < 30; i++) ctx.fillRect((i * 97) % 256, (i * 53) % 122, 3, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
