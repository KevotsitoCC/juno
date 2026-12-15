/**
 * Importa los modelos GLB del equipo a public/models (sin dependencias: solo Node).
 *
 *   node tools/import-models.mjs "<carpeta JUNO del equipo>"
 *
 * - Productos: "Productos y NPC glb/Productos_GLB/<Nombre>.glb" → public/models/products/<id>.glb
 *   Todos traen la misma textura embebida (~500 KB cada uno). Se extrae UNA vez a
 *   public/models/products/palette.png y cada GLB la referencia por URI: los archivos
 *   bajan de ~520 KB a unos pocos KB y el navegador descarga la textura una sola vez.
 * - Cliente: "Productos y NPC glb/NPC´S/Personaje.glb" → public/models/characters/customer.glb
 *
 * Los nombres de archivo se pasan a ids sin acentos ni espacios (ver PRODUCT_FILES).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PRODUCT_FILES = {
  Pollo: 'pollo', 'Jamón': 'jamon', Salchichas: 'salchichas', 'Salmón': 'salmon', Pescado: 'pescado',
  Leche: 'leche', Queso: 'queso', Crema: 'crema', Yogurt: 'yogurt',
  Manzana: 'manzana', Zanahoria: 'zanahoria', Tomate: 'tomate', Cebolla: 'cebolla', 'Limón': 'limon',
  'Plátano': 'platano', Cilantro: 'cilantro',
  'Jalapeños': 'jalapenos', 'Leche Condensada': 'leche_condensada', Salsas: 'salsas',
  'Granos de elote': 'elote', Frijoles: 'frijoles', 'Atún': 'atun',
  Paletas: 'paletas', Caramelo: 'caramelo', Chocolates: 'chocolates', Chicles: 'chicles',
  Takis: 'takis', Chetos: 'chetos', Chips: 'chips',
  'Refresco de cola': 'cola', 'Refresco de cola azul': 'cola_azul', Agua: 'agua',
  Pizza: 'pizza', Maruchan: 'maruchan', 'Hot Dog': 'hotdog', Canasta: 'canasta',
};

const src = process.argv[2];
if (!src) {
  console.error('Uso: node tools/import-models.mjs "<carpeta JUNO>"');
  process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const outProducts = path.join(root, 'public/models/products');
const outChars = path.join(root, 'public/models/characters');
fs.mkdirSync(outProducts, { recursive: true });
fs.mkdirSync(outChars, { recursive: true });

function readGLB(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${file} no es GLB`);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const bin = binStart < b.length ? b.subarray(binStart + 8, binStart + 8 + b.readUInt32LE(binStart)) : Buffer.alloc(0);
  return { json, bin };
}

function writeGLB(file, json, bin) {
  const pad = (buf, byte) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, byte)]);
  const jsonBuf = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binBuf = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + (binBuf.length ? 8 + binBuf.length : 0), 8);
  const chunk = (buf, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(buf.length, 0);
    h.write(type, 4, 'ascii');
    return Buffer.concat([h, buf]);
  };
  fs.writeFileSync(file, Buffer.concat([header, chunk(jsonBuf, 'JSON'), binBuf.length ? chunk(binBuf, 'BIN\0') : Buffer.alloc(0)]));
}

/** Saca las imágenes embebidas: las escribe aparte y reempaca el buffer sin ellas. */
function externalizeImages(json, bin, imageUri) {
  const imageViews = new Set((json.images || []).filter((i) => i.bufferView != null).map((i) => i.bufferView));
  const images = [];
  for (const img of json.images || []) {
    if (img.bufferView == null) continue;
    const bv = json.bufferViews[img.bufferView];
    images.push(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
    delete img.bufferView;
    delete img.mimeType;
    img.uri = imageUri;
  }
  // Reempacar los bufferViews restantes (alineados a 4 bytes) y renumerar referencias.
  const remap = new Map();
  const views = [];
  const parts = [];
  let offset = 0;
  json.bufferViews.forEach((bv, i) => {
    if (imageViews.has(i)) return;
    const data = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const padLen = (4 - (offset % 4)) % 4;
    if (padLen) parts.push(Buffer.alloc(padLen));
    offset += padLen;
    remap.set(i, views.length);
    views.push({ ...bv, byteOffset: offset });
    parts.push(data);
    offset += data.length;
  });
  json.bufferViews = views;
  for (const acc of json.accessors || []) {
    if (acc.bufferView != null) acc.bufferView = remap.get(acc.bufferView);
    if (acc.sparse) {
      acc.sparse.indices.bufferView = remap.get(acc.sparse.indices.bufferView);
      acc.sparse.values.bufferView = remap.get(acc.sparse.values.bufferView);
    }
  }
  const newBin = Buffer.concat(parts);
  json.buffers = [{ byteLength: newBin.length }];
  return { bin: newBin, images };
}

// --- Productos ---
const productDir = path.join(src, 'Productos y NPC glb', 'Productos_GLB');
let paletteHash = null;
let before = 0;
let after = 0;
for (const file of fs.readdirSync(productDir).filter((f) => f.toLowerCase().endsWith('.glb'))) {
  const name = path.basename(file, '.glb');
  const id = PRODUCT_FILES[name];
  if (!id) {
    console.warn(`  ! ${file}: sin id en PRODUCT_FILES, se omite`);
    continue;
  }
  const full = path.join(productDir, file);
  before += fs.statSync(full).size;
  const { json, bin } = readGLB(full);
  const { bin: newBin, images } = externalizeImages(json, bin, 'palette.png');
  for (const img of images) {
    const h = crypto.createHash('md5').update(img).digest('hex');
    if (!paletteHash) {
      paletteHash = h;
      fs.writeFileSync(path.join(outProducts, 'palette.png'), img);
      after += img.length;
    } else if (h !== paletteHash) {
      console.warn(`  ! ${file}: su textura es distinta a palette.png (se usará palette.png)`);
    }
  }
  const out = path.join(outProducts, `${id}.glb`);
  writeGLB(out, json, newBin);
  after += fs.statSync(out).size;
  console.log(`  ✓ ${file} → products/${id}.glb`);
}
console.log(`Productos: ${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(2)} MB`);

// --- Cliente ---
const customer = path.join(src, 'Productos y NPC glb', 'NPC´S', 'Personaje.glb');
if (fs.existsSync(customer)) {
  fs.copyFileSync(customer, path.join(outChars, 'customer.glb'));
  console.log('  ✓ Personaje.glb → characters/customer.glb');
}
