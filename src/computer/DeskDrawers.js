import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { crisp } from '../core/crisp.js';
import { SFX } from '../audio/sfx.js';

/**
 * Cajones del escritorio de la compu (Etapa 17: "esos cajones están volando… que se puedan abrir y haya cosas").
 *  - Dos cajones de verdad (pieza 'desk_drawer' del kit) que se abren y cierran con clic, con un resorte.
 *  - Adentro hay "easter eggs": objetos viejos de la tienda. Clic en uno = una notita escrita a mano.
 *  - Lo que ya encontraste se guarda en los ajustes (cuenta "Secretos 3/6").
 * Solo se usan desde la vista Cajero mirando la compu.
 */
const OPEN = 0.4; // m que sale el cajón (lo suficiente para ver lo de adentro desde la silla)
const SLOTS = [
  { y: 0.64, eggs: ['photo', 'lottery', 'keychain'] },
  { y: 0.36, eggs: ['tape', 'receipt', 'candy'] },
];

export const EGGS = {
  photo: { title: 'Foto vieja', text: 'La tienda el día que abrió, en 1998: un refri, tres estantes y la abuela en la puerta. Atrás dice: "Que nunca falte el cambio".' },
  lottery: { title: 'Cachito de lotería', text: 'Sorteo del 12 de diciembre de 2003, número 0664. Nadie sabe si salió premiado. Nadie se atreve a revisarlo.' },
  keychain: { title: 'Llavero del Arco', text: 'Recuerdo de Tijuana. Ya no abre nada, pero el abuelo decía que da suerte en la caja.' },
  tape: { title: 'Casete', text: '"Cumbias para trapear, Vol. 2". En la otra cara alguien grabó encima un partido de los Xolos.' },
  receipt: { title: 'Recibo de 1999', text: 'Refresco: $3.50. Hoy cuesta mucho más. Eso es la inflación: con el mismo dinero alcanza para menos cosas.' },
  candy: { title: 'Dulce de tamarindo', text: 'Caducó en 2009. Huele a tamarindo… y a valentía. Mejor no.' },
};

export class DeskDrawers {
  constructor(game, desk, root) {
    this.game = game;
    this.drawers = SLOTS.map((slot, i) => this._makeDrawer(slot, i));
    for (const d of this.drawers) (desk.userData.body ?? desk).add(d.group); // dentro del cuerpo (recorrido a la izquierda)
    this.hitMeshes = [];
    for (const d of this.drawers) d.group.traverse((o) => o.isMesh && this.hitMeshes.push(o));

    this.note = document.createElement('aside');
    this.note.className = 'egg-note';
    this.note.hidden = true;
    root.appendChild(this.note);
    this.note.addEventListener('click', () => this.hideNote());
    game.events.on('view:changed', () => this.closeAll());
  }

  _makeDrawer(slot, i) {
    const group = new THREE.Group();
    group.position.set(0.235, slot.y, 0.04);
    const body = Assets.kitPiece('desk_drawer');
    if (body) group.add(body);
    else {
      const m = new THREE.MeshStandardMaterial({ color: 0x3f6fa8, roughness: 0.8 });
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.02), m);
      front.position.set(0, 0.1, 0.25);
      group.add(front);
    }
    group.traverse((o) => o.isMesh && (o.userData.drawer = i));
    // Los objetos van sobre el fondo del cajón (y ≈ 0.015), repartidos de izquierda a derecha.
    slot.eggs.forEach((id, k) => {
      const egg = makeEgg(id);
      egg.position.set(-0.11 + k * 0.11, 0.016, -0.08 + (k % 2) * 0.1);
      egg.rotation.y = (k - 1) * 0.35;
      egg.scale.setScalar(1.45); // que se vean desde la silla
      egg.traverse((o) => o.isMesh && (o.userData.egg = id));
      group.add(egg);
    });
    return { group, open: 0, vel: 0, target: 0 };
  }

  /** ¿Qué hay bajo el rayo? { egg } (solo con el cajón abierto) o { drawer }. */
  pick(raycaster) {
    const hit = raycaster.intersectObjects(this.hitMeshes, false)[0];
    if (!hit) return null;
    const { egg, drawer } = hit.object.userData;
    if (egg && this.drawers.some((d) => d.target > 0 && d.group.getObjectById(hit.object.id))) return { egg };
    return drawer !== undefined ? { drawer } : null;
  }

  toggle(i) {
    const d = this.drawers[i];
    d.target = d.target ? 0 : 1;
    if (!d.target) this.hideNote(); // Etapa 18: al cerrar el cajón se va la notita
    // Cajón de madera que corre al abrir y "toc" al cerrar (antes: el "fup" del refri).
    if (!this.game.music?.play(d.target ? 'drawer_open' : 'drawer_close', { gain: 0.42, rate: 0.95 + Math.random() * 0.1 })) SFX.fridgeOpen();
  }

  closeAll() {
    for (const d of this.drawers) d.target = 0;
    this.hideNote();
  }

  /** La notita se va sola (Etapa 18: no debe quedarse estorbando). */
  hideNote() {
    clearTimeout(this._noteT);
    if (this.note.hidden) return;
    this.note.classList.add('is-out');
    this._noteT = setTimeout(() => {
      this.note.hidden = true;
      this.note.classList.remove('is-out');
    }, 250);
  }

  /** Notita escrita a mano con el secreto (y cuántos llevas). */
  reveal(id) {
    const egg = EGGS[id];
    if (!egg) return;
    const found = new Set(this.game.settings.get('eggs') ?? []);
    const isNew = !found.has(id);
    found.add(id);
    this.game.settings.set('eggs', [...found]);
    SFX.pop(isNew ? 4 : 1);
    this.note.innerHTML = `<b>${egg.title}</b><p>${egg.text}</p><small>${isNew ? '¡Nuevo! · ' : ''}Secretos ${found.size}/${Object.keys(EGGS).length}</small>`;
    clearTimeout(this._noteT);
    this.note.hidden = false;
    this.note.classList.remove('is-in', 'is-out');
    this._noteT = setTimeout(() => this.hideNote(), 5000 + egg.text.length * 25);
    void this.note.offsetWidth;
    this.note.classList.add('is-in');
  }

  get anyOpen() {
    return this.drawers.some((d) => d.target > 0);
  }

  update(dt) {
    for (const d of this.drawers) {
      // Resorte con poquito rebote (se siente como cajón de madera que topa).
      const force = (d.target - d.open) * 140 - d.vel * 16;
      d.vel += force * dt;
      d.open += d.vel * dt;
      d.open = Math.max(-0.02, Math.min(1.08, d.open));
      d.group.position.z = 0.04 + d.open * OPEN;
    }
  }
}

// ------------------------------------------------------------------ Objetos

function canvasMat(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return crisp(new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
}

const flat = (w, d, material, y = 0.002) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), [null, null, material, null, null, null].map((x) => x ?? new THREE.MeshStandardMaterial({ color: 0xf2ecdc })));
  m.position.y = y;
  return m;
};

function makeEgg(id) {
  const g = new THREE.Group();
  if (id === 'photo') {
    g.add(flat(0.09, 0.105, canvasMat(64, 76, (x, w, h) => {
      x.fillStyle = '#f4f0e6'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#8fb8c9'; x.fillRect(5, 5, w - 10, 44); // cielo
      x.fillStyle = '#c9a36b'; x.fillRect(5, 40, w - 10, 9); // banqueta
      x.fillStyle = '#e8dcc0'; x.fillRect(12, 22, 40, 20); // tienda
      x.fillStyle = '#2f9a5a'; x.fillRect(12, 18, 40, 6); // letrero
      x.fillStyle = '#5a3a22'; x.fillRect(28, 30, 8, 12); // puerta
      x.fillStyle = '#3a3a3a'; x.fillRect(40, 32, 3, 10); // abuela
      x.fillStyle = 'rgba(160,110,40,.22)'; x.fillRect(5, 5, w - 10, 44); // sepia
      x.fillStyle = '#5a4a3a'; x.font = '9px monospace'; x.fillText('1998', 20, 64);
    })));
  } else if (id === 'lottery') {
    g.add(flat(0.11, 0.05, canvasMat(88, 40, (x, w, h) => {
      x.fillStyle = '#f7d9e3'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#a3345b'; x.strokeRect(2, 2, w - 4, h - 4);
      x.fillStyle = '#a3345b'; x.font = 'bold 9px monospace'; x.fillText('LOTERÍA', 8, 14);
      x.font = 'bold 14px monospace'; x.fillText('0664', 30, 32);
    })));
  } else if (id === 'keychain') {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc9a94a, metalness: 0.6, roughness: 0.35 });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12, Math.PI), metal);
    arch.rotation.x = -Math.PI / 2;
    arch.position.y = 0.005;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 5, 10), metal);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.003, 0.03);
    g.add(arch, ring);
  } else if (id === 'tape') {
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.064), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? canvasMat(80, 52, (x, w, h) => {
      x.fillStyle = '#2b2b2f'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#f2d36b'; x.fillRect(6, 6, w - 12, 18);
      x.fillStyle = '#2b2b2f'; x.font = 'bold 8px monospace'; x.fillText('CUMBIAS v2', 10, 18);
      x.fillStyle = '#ddd'; x.beginPath(); x.arc(24, 36, 6, 0, 7); x.arc(56, 36, 6, 0, 7); x.fill();
    }) : new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.5 }))));
    tape.position.y = 0.006;
    g.add(tape);
  } else if (id === 'receipt') {
    g.add(flat(0.05, 0.11, canvasMat(40, 88, (x, w, h) => {
      x.fillStyle = '#fffdf2'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#5a5a5a'; x.font = '7px monospace';
      ['JUNO 1999', '--------', 'REFRESCO', '   $3.50', 'PAN', '   $1.20', '--------', 'TOT $4.70'].forEach((l, i) => x.fillText(l, 3, 10 + i * 10));
    })));
  } else if (id === 'candy') {
    const candy = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 3, 8), new THREE.MeshStandardMaterial({ color: 0x8a4a22, roughness: 0.6 }));
    candy.rotation.z = Math.PI / 2;
    candy.position.y = 0.012;
    const wrap = new THREE.MeshStandardMaterial({ color: 0xe0503c, roughness: 0.7 });
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.02, 6), wrap);
      end.rotation.z = (s * Math.PI) / 2;
      end.position.set(s * 0.034, 0.012, 0);
      g.add(end);
    }
    g.add(candy);
  }
  g.traverse((o) => o.isMesh && (o.castShadow = false));
  return g;
}
