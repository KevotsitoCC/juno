import * as THREE from 'three';
import { PRODUCTS_BY_ID } from '../data/products.js';
import { crisp } from '../core/crisp.js';
import { drawOsIcon } from '../ui/computer/osIcons.js';

/**
 * Etiquetas de precio en el filo de cada sección (como en una tienda de verdad):
 * nombre corto y precio, en amarillo si está en oferta (debajo del precio de mercado).
 *
 * Rendimiento: un solo lienzo y un solo Mesh por mueble (todas sus etiquetas juntas),
 * así 15 muebles agregan 15 llamadas de dibujo, no cientos.
 * Se redibuja cuando cambia un precio, el producto de una sección o si la sección se vacía/llena.
 * Una sección vacía no lleva etiqueta (ahí todavía no se vende nada; el lienzo queda transparente).
 * Feedback 2026-12-17: en Reponer cada etiqueta lleva un LÁPIZ (se le puede cambiar el precio tocándola).
 */
const TAG_W = 0.2; // feedback 2026-12-17: más grandes (se leen y se tocan mejor)
const TAG_H = 0.067;
const PX_W = 192;
const PX_H = 64;
const COLS = 8; // etiquetas por renglón del lienzo
const HIT_W = 0.3; // zona de toque (invisible) más grande que la etiqueta: se le atina fácil
const HIT_H = 0.12;
const HIT_MAT = new THREE.MeshBasicMaterial({ visible: false });

const tagKey = (s) => `${s.visual.productId}|${s.qty > 0}`;

// Feedback 2026-12-17 ("no salen las etiquetas"): en algunos modelos del kit el filo de la repisa sale más
// que d.depth/2 y la etiqueta quedaba ENTERRADA. Al crearla se mide el filo real con un rayo y se pone delante.
const _ray = new THREE.Raycaster();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _hit = new THREE.Vector3();
function frontOf(furnitureObj, fill, x, y, zGuess, front) {
  _o.set(x, y, zGuess + front * 0.6);
  _d.set(x, y, zGuess - front * 0.3);
  fill.localToWorld(_o);
  fill.localToWorld(_d);
  _ray.set(_o, _d.sub(_o).normalize());
  _ray.far = 0.9;
  const hit = _ray.intersectObject(furnitureObj, true).find((h) => {
    for (let p = h.object; p; p = p.parent) if (p === fill) return false; // productos y etiquetas no cuentan
    return true;
  });
  if (!hit) return zGuess;
  const z = fill.worldToLocal(_hit.copy(hit.point)).z;
  return front > 0 ? Math.max(zGuess, z + 0.006) : Math.min(zGuess, z - 0.006);
}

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
    this.editable = false;
    events.on('view:changed', ({ view }) => {
      const on = view?.id === 'restock';
      if (on === this.editable) return;
      this.editable = on;
      this.byFurniture.forEach((t) => this._draw(t));
    });
  }

  _build(furnitureId) {
    const sections = this.inventory.sectionsOf(furnitureId);
    const fill = sections[0]?.visual.group.parent; // grupo 'ProductFill' dentro del mueble
    if (!fill) return;
    const n = sections.length;
    const furnitureObj = this.furniture.items?.get(furnitureId)?.object;
    furnitureObj?.updateWorldMatrix(true, true);
    const across = Math.min(n, COLS);
    const rows = Math.ceil(n / COLS);
    const canvas = document.createElement('canvas');
    canvas.width = PX_W * across;
    canvas.height = PX_H * rows;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;

    const pos = [];
    const hitPos = [];
    const uv = [];
    const idx = [];
    sections.forEach((s, i) => {
      const d = s.visual.def;
      const front = d.flip ? -1 : 1;
      const cx = (d.x0 + d.x1) / 2;
      // d.tag: dónde va si el mueble no tiene filo de repisa (p. ej. al frente de la canasta).
      const y = d.tag?.y ?? d.y - 0.025; // sobre el filo de color de la repisa (d.y-0.052 .. d.y+0.003)
      let z = d.tag?.z ?? d.z + front * (d.depth / 2 + 0.018);
      if (furnitureObj && !d.tag) z = frontOf(furnitureObj, fill, cx, y, z, front);
      const hw = (TAG_W / 2) * front; // al voltear, el orden de las esquinas también
      const base = pos.length / 3;
      pos.push(cx - hw, y - TAG_H / 2, z, cx + hw, y - TAG_H / 2, z, cx + hw, y + TAG_H / 2, z, cx - hw, y + TAG_H / 2, z);
      const hx = (HIT_W / 2) * front;
      const hz = z + front * 0.004;
      hitPos.push(cx - hx, y - HIT_H / 2, hz, cx + hx, y - HIT_H / 2, hz, cx + hx, y + HIT_H / 2, hz, cx - hx, y + HIT_H / 2, hz);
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
    const hitGeo = new THREE.BufferGeometry();
    hitGeo.setAttribute('position', new THREE.Float32BufferAttribute(hitPos, 3));
    hitGeo.setIndex(idx); // mismo orden de caras: cara/2 = sección
    const hit = new THREE.Mesh(hitGeo, HIT_MAT);
    hit.name = 'PriceTagsHit';
    fill.add(mesh, hit);
    const t = { mesh, hit, canvas, texture, sections, drawn: [] };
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
      const edge = this.editable ? 40 : 10; // en Reponer: franja ancha con el lápiz
      ctx.fillStyle = sale ? '#d2472f' : '#2f8f83';
      ctx.fillRect(x + 2, y + 2, edge, PX_H - 4);
      if (this.editable) drawOsIcon(ctx, 'pencil', x + 6, y + PX_H / 2 - 16, 2);
      const nx = x + edge + 8;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillStyle = '#2f3a45';
      let name = p.name;
      while (ctx.measureText(name).width > 92 - (edge - 10) && name.length > 3) name = name.slice(0, -1);
      if (name !== p.name) name = name.trimEnd() + '.';
      ctx.fillText(name, nx, y + PX_H / 2 - 10);
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#6b7480';
      ctx.fillText(sale ? 'OFERTA' : this.editable ? 'cambiar' : p.unit, nx, y + PX_H / 2 + 14);
      ctx.font = '900 30px system-ui, sans-serif';
      ctx.fillStyle = sale ? '#c0392b' : '#2f3a45';
      ctx.textAlign = 'right';
      ctx.fillText(`$${p.price}`, x + PX_W - 10, y + PX_H / 2 + 1);
    });
    t.texture.needsUpdate = true;
  }
}
