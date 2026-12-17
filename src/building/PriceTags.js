import * as THREE from 'three';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { crisp } from '../core/crisp.js';

/**
 * Etiquetas de precio en el filo de cada sección (como en una tienda de verdad):
 * nombre corto y precio, en amarillo si está en oferta (debajo del precio de mercado).
 *
 * Rendimiento: un solo lienzo y un solo Mesh por mueble (todas sus etiquetas juntas),
 * así 15 muebles agregan 15 llamadas de dibujo, no cientos.
 * Se redibuja cuando cambia un precio, el producto de una sección o si la sección se vacía/llena.
 * Una sección vacía no lleva etiqueta (ahí todavía no se vende nada; el lienzo queda transparente).
 */
const TAG_W = 0.15;
const TAG_H = 0.05;
const PX_W = 192;
const PX_H = 64;
const COLS = 8; // etiquetas por renglón del lienzo

const tagKey = (s) => `${s.visual.productId}|${s.qty > 0}`;

export class PriceTags {
  constructor({ events, inventory, furniture }) {
    this.inventory = inventory;
    this.furniture = furniture;
    this.byFurniture = new Map(); // furnitureId → { mesh, canvas, texture, sections, drawn }
    for (const id of new Set([...inventory.sections.values()].map((s) => s.furnitureId))) this._build(id);
    events.on('prices:changed', () => this.byFurniture.forEach((t) => this._draw(t)));
    const check = (t) => t && t.sections.some((s, i) => tagKey(s) !== t.drawn[i]) && this._draw(t);
    events.on('inventory:changed', ({ furnitureId } = {}) => {
      if (furnitureId) check(this.byFurniture.get(furnitureId));
      else this.byFurniture.forEach(check); // cambios generales (cargar partida, bodega)
    });
    this.refreshAll = () => this.byFurniture.forEach(check);
  }

  _build(furnitureId) {
    const sections = this.inventory.sectionsOf(furnitureId);
    const fill = sections[0]?.visual.group.parent; // grupo 'ProductFill' dentro del mueble
    if (!fill) return;
    const n = sections.length;
    const across = Math.min(n, COLS);
    const rows = Math.ceil(n / COLS);
    const canvas = document.createElement('canvas');
    canvas.width = PX_W * across;
    canvas.height = PX_H * rows;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;

    const pos = [];
    const uv = [];
    const idx = [];
    sections.forEach((s, i) => {
      const d = s.visual.def;
      const front = d.flip ? -1 : 1;
      const cx = (d.x0 + d.x1) / 2;
      // d.tag: dónde va si el mueble no tiene filo de repisa (p. ej. al frente de la canasta).
      const z = d.tag?.z ?? d.z + front * (d.depth / 2 + 0.018);
      const y = d.tag?.y ?? d.y - 0.025; // sobre el filo de color de la repisa (d.y-0.052 .. d.y+0.003)
      const hw = (TAG_W / 2) * front; // al voltear, el orden de las esquinas también
      const base = pos.length / 3;
      pos.push(cx - hw, y - TAG_H / 2, z, cx + hw, y - TAG_H / 2, z, cx + hw, y + TAG_H / 2, z, cx - hw, y + TAG_H / 2, z);
      const u0 = (i % COLS) / across;
      const u1 = u0 + 1 / across;
      const v1 = 1 - Math.floor(i / COLS) / rows;
      const v0 = v1 - 1 / rows;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = crisp(new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, roughness: 0.6, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.25 }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'PriceTags';
    fill.add(mesh);
    const t = { mesh, canvas, texture, sections, drawn: [] };
    this.byFurniture.set(furnitureId, t);
    this._draw(t);
  }

  _draw(t) {
    const ctx = t.canvas.getContext('2d');
    ctx.clearRect(0, 0, t.canvas.width, t.canvas.height);
    t.sections.forEach((s, i) => {
      t.drawn[i] = tagKey(s);
      const p = s.qty > 0 ? PRODUCTS_BY_ID[s.visual.productId] : null;
      if (!p) return; // vacía: sin etiqueta
      const x = (i % COLS) * PX_W;
      const y = Math.floor(i / COLS) * PX_H;
      const sale = p && p.price < p.marketPrice;
      ctx.fillStyle = sale ? '#f6c344' : '#fbf8ef';
      ctx.fillRect(x + 2, y + 2, PX_W - 4, PX_H - 4);
      ctx.fillStyle = sale ? '#d2472f' : '#2f8f83';
      ctx.fillRect(x + 2, y + 2, 10, PX_H - 4);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillStyle = '#2f3a45';
      let name = p.name;
      while (ctx.measureText(name).width > 92 && name.length > 3) name = name.slice(0, -1);
      if (name !== p.name) name = name.trimEnd() + '.';
      ctx.fillText(name, x + 18, y + PX_H / 2 - 10);
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#6b7480';
      ctx.fillText(sale ? 'OFERTA' : p.unit, x + 18, y + PX_H / 2 + 14);
      ctx.font = '900 30px system-ui, sans-serif';
      ctx.fillStyle = sale ? '#c0392b' : '#2f3a45';
      ctx.textAlign = 'right';
      ctx.fillText(`$${p.price}`, x + PX_W - 10, y + PX_H / 2 + 1);
    });
    t.texture.needsUpdate = true;
  }
}
