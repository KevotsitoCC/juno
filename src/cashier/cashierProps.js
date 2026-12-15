import * as THREE from 'three';
import { box, cylinder } from '../world/meshUtils.js';
import { surfaceBox } from '../world/surfaces.js';
import { mat, PALETTE } from '../world/materials.js';
import { DENOMINATIONS, DENOMINATION_BY_VALUE } from '../data/money.js';
import { createDenominationLabel } from './counterProps.js';
import { crisp } from '../core/crisp.js';

/**
 * Objetos 3D de la caja: bolsa de papel abierta, charola del cambio,
 * billetes, monedas y el cajón del dinero. Todo procedural (sin archivos).
 * Coordenadas locales: +Z hacia el cliente, base en y = 0.
 */

const PAPER = 0xd9b382;
const PAPER_DARK = 0xb8925f;

/** Bolsa de papel abierta (vista desde arriba se ve el hueco). */
export function createPaperBag() {
  const g = new THREE.Group();
  const W = 0.3;
  const D = 0.18;
  const H = 0.32;
  const t = 0.008;
  // Papel kraft con arrugas (textura) o color liso si no cargó.
  const pb = (o, dark) => surfaceBox('paper', { ...o, color: dark ? 0xe2d2bb : 0xffffff }) ?? box({ ...o, material: mat(dark ? PAPER_DARK : PAPER) });
  g.add(pb({ w: W, h: t, d: D }));
  g.add(pb({ w: W, h: H, d: t, z: D / 2 }));
  g.add(pb({ w: W, h: H, d: t, z: -D / 2 }));
  g.add(pb({ w: t, h: H, d: D, x: W / 2 }, true));
  g.add(pb({ w: t, h: H, d: D, x: -W / 2 }, true));
  // Borde doblado
  g.add(pb({ w: W + 0.01, h: 0.025, d: t * 2, y: H - 0.025, z: D / 2 }, true));
  g.userData.size = { w: W, d: D, h: H };
  return g;
}

/** Charola (bandeja) del cambio, estilo japonés: poco profunda con borde. */
export function createTray() {
  const g = new THREE.Group();
  const W = 0.3;
  const D = 0.2;
  const tray = mat(0x2f3a45);
  g.add(box({ w: W, h: 0.012, d: D, material: tray }));
  g.add(box({ w: W - 0.03, h: 0.004, d: D - 0.03, material: mat(0x7c5a8a), y: 0.012, cast: false }));
  [[0, D / 2], [0, -D / 2]].forEach(([x, z]) => g.add(box({ w: W, h: 0.025, d: 0.012, material: tray, x, z })));
  [[W / 2, 0], [-W / 2, 0]].forEach(([x, z]) => g.add(box({ w: 0.012, h: 0.025, d: D, material: tray, x, z })));
  g.userData.size = { w: W, d: D };
  return g;
}

// ------------------------------------------------------------------- Dinero

const labelCache = new Map();

/** Textura con el valor impreso (una por denominación, compartida). */
function labelMaterial(value) {
  if (labelCache.has(value)) return labelCache.get(value);
  const d = DENOMINATION_BY_VALUE[value];
  const coin = d.kind === 'coin';
  const canvas = document.createElement('canvas');
  canvas.width = coin ? 64 : 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const color = `#${d.color.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (coin) {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(32, 32, 27, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, 118, 54);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(30, 32, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = coin ? '#2f3a45' : '#ffffff';
  ctx.font = `900 ${coin ? (value >= 10 ? 26 : 30) : 30}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(value), coin ? 32 : 82, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const material = crisp(new THREE.MeshStandardMaterial({ map: tex, roughness: coin ? 0.45 : 0.85, metalness: coin ? 0.35 : 0 }));
  labelCache.set(value, material);
  return material;
}

const BILL = { w: 0.155, d: 0.068, h: 0.003 };
const COIN = { r: 0.017, h: 0.005 }; // algo más grandes que las reales: se leen mejor con el filtro pixel art
const billGeo = new THREE.BoxGeometry(BILL.w, BILL.h, BILL.d);
const coinGeo = new THREE.CylinderGeometry(COIN.r, COIN.r, COIN.h, 14);

/** Un billete o una moneda suelta (acostada, cara hacia arriba). */
export function createMoneyPiece(value) {
  const d = DENOMINATION_BY_VALUE[value];
  const side = mat(d.color);
  const face = labelMaterial(value);
  let mesh;
  if (d.kind === 'coin') {
    mesh = new THREE.Mesh(coinGeo, [side, face, face]);
    mesh.scale.setScalar(value === 10 ? 1.2 : value === 5 ? 1.1 : 1);
    mesh.position.y = COIN.h / 2;
    mesh.rotation.y = Math.PI / 2; // la tapa del cilindro trae el UV girado 90°: así queda igual que los billetes
  } else {
    // Caras: +x, -x, +y, -y, +z, -z
    mesh = new THREE.Mesh(billGeo, [side, side, face, side, side, side]);
    mesh.position.y = BILL.h / 2;
  }
  mesh.castShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  g.userData.value = value;
  return g;
}

/**
 * Acomoda piezas de dinero sobre una superficie (charola) sin que se encimen del todo.
 * @param {THREE.Group} group  contenedor; se vacía y se rellena
 */
export function layoutMoney(group, values, { w = 0.26, d = 0.16 } = {}) {
  group.clear();
  const bills = values.filter((v) => DENOMINATION_BY_VALUE[v].kind === 'bill');
  const coins = values.filter((v) => DENOMINATION_BY_VALUE[v].kind === 'coin');
  bills.forEach((v, i) => {
    const p = createMoneyPiece(v);
    p.position.set(-w / 2 + BILL.w / 2 + 0.005 + (i % 3) * 0.012, i * 0.0032, -d / 2 + BILL.d / 2 + 0.005 + (i % 3) * 0.01);
    p.rotation.y = (i % 2 ? 1 : -1) * 0.06 * (i % 3);
    group.add(p);
  });
  coins.forEach((v, i) => {
    const p = createMoneyPiece(v);
    const col = i % 4;
    const row = Math.floor(i / 4);
    p.position.set(w / 2 - 0.022 - col * 0.04, Math.floor(i / 12) * 0.006, d / 2 - 0.024 - (row % 3) * 0.04);
    group.add(p);
  });
}

// ------------------------------------------------------------------- Cajón

/**
 * Cajón del dinero que sale de debajo del mostrador hacia el cajero.
 * Frente del cajón en +Z (hacia el cajero). Cada compartimento tiene una malla
 * "hit" con userData.denomination para detectar el clic.
 * @returns {THREE.Group} con userData.tray (parte que se desliza) y userData.hits
 */
export function createCashDrawer() {
  const g = new THREE.Group();
  const W = 0.86;
  const D = 0.46;
  // Hueco fijo bajo el mostrador
  g.add(box({ w: W + 0.06, h: 0.02, d: D, material: mat(0x24282e), y: -0.02, cast: false }));

  const tray = new THREE.Group();
  tray.name = 'DrawerTray';
  g.add(tray);
  const dark = mat(0x2a2f36);
  tray.add(box({ w: W, h: 0.012, d: D, material: dark }));
  tray.add(box({ w: W, h: 0.09, d: 0.02, material: mat(PALETTE.register), z: D / 2 })); // frente
  tray.add(box({ w: 0.2, h: 0.02, d: 0.02, material: mat(PALETTE.metal), y: 0.04, z: D / 2 + 0.02 })); // jaladera
  tray.add(box({ w: W, h: 0.06, d: 0.012, material: dark, z: -D / 2 }));
  [W / 2, -W / 2].forEach((x) => tray.add(box({ w: 0.012, h: 0.06, d: D, material: dark, x })));

  const hits = [];
  const pieces = {}; // valor → piezas del compartimento (se animan con el hover)
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const bills = DENOMINATIONS.filter((d) => d.kind === 'bill');
  const coins = DENOMINATIONS.filter((d) => d.kind === 'coin');

  // Fila de atrás: billetes (5 compartimentos)
  const billW = W / bills.length;
  bills.forEach((d, i) => {
    const x = -W / 2 + billW * (i + 0.5);
    const z = -D / 2 + 0.13;
    if (i > 0) tray.add(box({ w: 0.008, h: 0.05, d: 0.24, material: dark, x: x - billW / 2, z }));
    pieces[d.value] = [];
    for (let k = 0; k < 4; k++) {
      const p = createMoneyPiece(d.value);
      p.position.set(x + (k - 1.5) * 0.003, 0.012 + k * 0.004, z + (k - 1.5) * 0.012);
      p.userData.base = p.position.clone();
      p.userData.k = k;
      tray.add(p);
      pieces[d.value].push(p);
    }
    hits.push(addHit(tray, hitMaterial, d.value, x, z, billW - 0.01, 0.24));
    // Letrero del valor en la pared que separa billetes y monedas (se lee desde arriba).
    const label = createDenominationLabel(d.value, Math.min(0.13, billW - 0.03));
    label.position.set(x, 0.055, -D / 2 + 0.262);
    label.rotation.x = -0.75;
    tray.add(label);
  });
  tray.add(box({ w: W, h: 0.05, d: 0.008, material: dark, z: -D / 2 + 0.25 }));

  // Fila de enfrente: monedas (4 compartimentos)
  const coinW = W / coins.length;
  coins.forEach((d, i) => {
    const x = -W / 2 + coinW * (i + 0.5);
    const z = D / 2 - 0.1;
    if (i > 0) tray.add(box({ w: 0.008, h: 0.04, d: 0.18, material: dark, x: x - coinW / 2, z }));
    pieces[d.value] = [];
    for (let k = 0; k < 7; k++) {
      const p = createMoneyPiece(d.value);
      p.position.set(x + Math.cos(k * 2.4) * 0.05 * (k / 7), 0.012 + (k % 3) * 0.004, z - 0.02 + Math.sin(k * 2.4) * 0.04 * (k / 7));
      p.userData.base = p.position.clone();
      p.userData.k = k;
      tray.add(p);
      pieces[d.value].push(p);
    }
    hits.push(addHit(tray, hitMaterial, d.value, x, z, coinW - 0.01, 0.18));
    // Letrero del valor sobre el borde del frente del cajón.
    const label = createDenominationLabel(d.value, 0.12);
    label.position.set(x, 0.097, D / 2 - 0.004); // sobre el borde del frente: no lo tapa nada
    label.rotation.x = -1.15;
    tray.add(label);
  });

  // Frente fijo que se ve con el cajón cerrado (el de la bandeja se oculta).
  const front = box({ w: W, h: 0.09, d: 0.02, material: mat(PALETTE.register), z: D / 2 });
  front.add(box({ w: 0.2, h: 0.02, d: 0.02, material: mat(PALETTE.metal), y: 0.04 - 0.045, z: 0.02 }));
  g.add(front);
  g.userData.front = front;
  g.userData.tray = tray;
  g.userData.hits = hits;
  g.userData.pieces = pieces;
  g.userData.depth = D;
  return g;
}

function addHit(parent, material, value, x, z, w, d) {
  const hit = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), material);
  hit.position.set(x, 0.04, z);
  hit.userData.denomination = value;
  parent.add(hit);
  return hit;
}

/**
 * Vaso de café para llevar (el café no tiene modelo del equipo).
 * lid: false = vaso abierto (en la cafetera): se ve el café subiendo (userData.liquid)
 * y la tapa (userData.lid) se pone al final.
 */
const cupMaterial = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.8, flatShading: true, side: THREE.DoubleSide });

export function createCoffeeCup({ lid = true, sleeve: sleeveOn = true } = {}) {
  const g = new THREE.Group();
  // Vaso abierto por arriba (se ve el café adentro); el fondo es un disco aparte.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.11, 10, 1, true).translate(0, 0.055, 0), cupMaterial);
  body.castShadow = true;
  g.add(body);
  g.add(cylinder({ rTop: 0.032, h: 0.004, seg: 10, material: cupMaterial, cast: false }));
  const sleeve = cylinder({ rTop: 0.043, rBottom: 0.04, h: 0.035, seg: 10, color: 0x8a5a3c, y: 0.035 }); // protector de cartón
  sleeve.visible = sleeveOn;
  g.add(sleeve);
  // Café adentro: un disco que sube con el llenado (cubre la boca del vaso desde arriba).
  const liquid = cylinder({ rTop: 0.04, rBottom: 0.04, h: 0.004, seg: 10, color: 0x4a2a17, y: 0.1, cast: false });
  liquid.material = new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.25, flatShading: true });
  liquid.visible = !lid;
  g.add(liquid);
  const top = cylinder({ rTop: 0.046, rBottom: 0.046, h: 0.012, seg: 10, color: 0xfaf7f0, y: 0.11 }); // tapa
  top.visible = lid;
  g.add(top);
  g.userData.liquid = liquid;
  g.userData.lid = top;
  g.userData.sleeve = sleeve;
  return g;
}
