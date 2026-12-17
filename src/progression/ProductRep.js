import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { PRODUCTS } from '../data/products.js';
import { STORAGE_TYPES } from '../data/products.js';
import { inSupplierCatalog } from '../data/catalog.js';
import { SUPPLIERS, supplierUnitCost } from '../data/suppliers.js';
import { REP_CONFIG } from '../data/gameConfig.js';
import { crisp } from '../core/crisp.js';
import { StreetVendor, seeded } from './StreetVendor.js';
import { createVendorModel } from './vendorModel.js';

const TEXTS = {
  name: 'Lic. Ramírez',
  sign: ['¡NUEVOS!', 'Distribuidora La Estrella'],
  say: '“Buenas, vengo de la Distribuidora La Estrella. Le traigo productos que el Mayorista no maneja; si le gustan, se los dejo hoy.”',
  arrive: 'Llegó el agente de la Distribuidora La Estrella con productos nuevos. Haz clic en él (se va a las 5 pm).',
  leave: 'El agente de productos ya se fue. Regresa en unos días con más cosas.',
  productWhere: 'Nuevo · solo él lo vende',
  thanks: '“Ahí se lo dejo en su bodega. Acomódelo en una repisa: tóquela en Reponer y elija el producto.”',
};

/**
 * Agente de productos nuevos (Etapa 20.2). Como en la vida real: el Mayorista solo maneja lo básico
 * (BASE_PRODUCTS) y los demás productos te los ofrece un agente de distribuidora que pasa cada
 * REP_CONFIG.everyDays días. SOLO él los vende: si quieres tener jalapeños o queso, se los compras
 * a él cuando viene (va directo a tu bodega) y luego los acomodas eligiendo la repisa en Reponer.
 *
 * Reutiliza StreetVendor (visitas, tarjeta, compra, guardado); cambia el modelo y las ofertas:
 * 3 productos que no son base, primero los que caben en los muebles que ya tienes.
 */
export class ProductRep extends StreetVendor {
  /** Comparte lugar con Don Chuy: si él viene ese día, el agente no (nunca los dos juntos). */
  visitsOn(day) {
    return super.visitsOn(day) && !this.game.vendor?.visitsOn(day);
  }

  constructor(game, canvas) {
    super(game, canvas, REP_CONFIG, TEXTS);
  }

  _buildModel() {
    const dolly = Assets.kitPiece?.('rep_dolly') ?? fallbackDolly();
    dolly.position.set(0.45, 0, 0.1);
    this.group.add(dolly);
    // Letrero de cartón recargado en las cajas.
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1f3d6b';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#f6c344';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = '#f6c344';
    ctx.font = '900 40px "Gochi Hand", cursive';
    ctx.textAlign = 'center';
    ctx.fillText(this.texts.sign[0], 128, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px "Gochi Hand", cursive';
    ctx.fillText(`★ ${this.texts.sign[1]}`, 128, 80);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    // Caballete de banqueta junto al diablito: tabla oscura con el letrero, un poco inclinada.
    const easel = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.04), wood);
    board.position.y = 0.95;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.35), crisp(new THREE.MeshBasicMaterial({ map: tex })));
    sign.position.set(0, 0.95, 0.022);
    for (const x of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.05), wood);
      leg.position.set(x, 0.6, -0.04);
      easel.add(leg);
    }
    easel.add(board, sign);
    easel.rotation.x = -0.1;
    easel.position.set(1.35, 0, 0.15);
    this.group.add(easel);
    // El agente: el frijolito de los clientes, gris azulado, con copete, lentes, saco de raya de gis,
    // corbata y gafete; su portafolio parado a un lado (Etapa 20.2).
    const { group: man, mixer } = createVendorModel({ color: 0x7d8fb3, wear: [['rep_head', 'Head'], ['rep_body', 'Espalda']] });
    man.position.set(-0.35, 0, 0);
    this.group.add(man);
    this.man = man;
    this.mixer = mixer;
    const brief = Assets.kitPiece?.('rep_briefcase');
    if (brief) {
      brief.position.set(-0.72, 0, 0.12);
      brief.rotation.y = 0.5;
      this.group.add(brief);
    }
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 1.2), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.position.set(0.5, 1.1, 0);
    this.group.add(this.hit);
  }

  /** 3 productos que no maneja el Mayorista; primero los que caben en tus muebles. */
  _makeOffers(day) {
    const rand = seeded(day * 7919 + 104729);
    const owned = new Set([...this.game.furniture.items.values()].map((f) => f.type));
    const fits = (p) => (STORAGE_TYPES[p.storage]?.furniture ?? []).some((t) => owned.has(t));
    const all = PRODUCTS.filter((p) => !inSupplierCatalog(p.id) && !p.noStock && p.storage !== 'prep');
    const pool = all.filter(fits).length >= 3 ? all.filter(fits) : all;
    const rapido = SUPPLIERS.find((s) => s.delivery === 'now') ?? SUPPLIERS[0];
    const picks = [...pool].sort(() => rand() - 0.5).slice(0, this.cfg.offers);
    return picks.map((p) => {
      const units = p.marketPrice >= 60 ? this.cfg.units / 2 : this.cfg.units; // lo caro (pescado, salmón) en cajas de 6
      const price = Math.round(units * supplierUnitCost(p, rapido) * this.cfg.priceFactor);
      return { kind: 'product', productId: p.id, units, normal: price, price };
    });
  }
}

function fallbackDolly() {
  const g = new THREE.Group();
  const m = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true });
  for (const [y, s] of [[0.2, 0.42], [0.5, 0.36], [0.74, 0.28]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(s, 0.28, 0.3), m(0xc89b62));
    b.position.y = y;
    g.add(b);
  }
  return g;
}
