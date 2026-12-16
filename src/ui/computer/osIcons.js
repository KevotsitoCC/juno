/**
 * Iconos pixelados de la computadora (16×16). Cada letra es un color de PAL; '.' = transparente.
 * Se dibujan como SVG con shape-rendering="crispEdges": nítidos a cualquier tamaño y sin archivos.
 */
const PAL = {
  O: '#1d2b36', // contorno
  W: '#ffffff',
  w: '#cfd8dc',
  g: '#8a9aa6',
  K: '#2b2b2b',
  Y: '#f6c344',
  y: '#d99a1e',
  R: '#e85d4a',
  r: '#b8402f',
  G: '#5ccf86',
  D: '#2e8f5a',
  B: '#4aa3df',
  b: '#1f5f99',
  P: '#f7b9c8',
  T: '#3fa7a0',
  C: '#fdf6dc',
  L: '#a9c6e8',
};

const MAPS = {
  // Mina del buscaminas (Etapa 17)
  mines: `
................
.......OO.......
.......OO.......
..O..OOOOOO..O..
...OOKKKKKKOO...
...OKWWKKKKKO...
..OKKWWKKKKKKO..
OOOKKKKKKKKKKOOO
OOOKKKKKKKKKKOOO
..OKKKKKKKKKKO..
...OKKKKKKKKO...
...OOKKKKKKOO...
..O..OOOOOO..O..
.......OO.......
.......OO.......
................`,
  // Camión del mayorista
  order: `
................
................
.OOOOOOOOO......
.OYYYYYYYO......
.OYyYYYyYOOOOO..
.OYYYYYYYOBBBOO.
.OYYYYYYYOBWBBO.
.OYYYYYYYOOOOOO.
.OOOOOOOOOOOOOO.
.ORRRRRRRRRRRRO.
.OrrOOrrrrrOOrO.
...OKKO...OKKO..
...KwwK...KwwK..
...OKKO...OKKO..
................
................`,
  // Banco: moneda y billetes
  bank: `
................
......OOOO......
.....OYYYYO.....
....OYYOOYYO....
....OYOYYYYO....
....OYYOOYYO....
....OYYYYOYO....
....OYYOOYYO....
.....OYYYYO.....
.OOOOOOOOOOOOOO.
.OGGGGGGGGGGGGO.
.OGDGGGOOGGGDGO.
.OGGGGOGGOGGGGO.
.OGDGGGOOGGGDGO.
.OGGGGGGGGGGGGO.
.OOOOOOOOOOOOOO.`,
  // Estantes con productos (uno vacío)
  shelves: `
................
.OOOOOOOOOOOOOO.
.OwwwwwwwwwwwwO.
.ORRGGBBYYRRGGO.
.ORRGGBBYYRRGGO.
.OggggggggggggO.
.OwwwwwwwwwwwwO.
.OYYBB....BBYYO.
.OYYBB....BBYYO.
.OggggggggggggO.
.OwwwwwwwwwwwwO.
.OGGRRYYGGRRBBO.
.OGGRRYYGGRRBBO.
.OggggggggggggO.
.OO..........OO.
................`,
  // Plano de la tienda (Manage)
  plan: `
................
.OOOOOOOOOOOOOO.
.ObbbbbbbbbbbbO.
.ObLbbLbbbLbbbO.
.ObWWWWbbWWWWbO.
.ObbbbbbbbbbbbO.
.ObWbbbbbbbbbbO.
.ObWbbWWWWWWbbO.
.ObWbbbbbbbbbbO.
.ObWbbWWWWWWbbO.
.ObbbbbbbbbbYbO.
.ObLbbbbbbbbYbO.
.ObbbbbbbbbbbbO.
.OOOOOWWWWOOOOO.
................
................`,
  // Sillón: tienda de muebles MueblesYa (Etapa 20)
  shop: `
................
................
...OOOOOOOOOO...
..ORRRRRRRRRRO..
..ORrrrrrrrrRO..
..ORrrrrrrrrRO..
.OOORRRRRRRROOO.
.ORRORRRRRRORRO.
.ORROrrrrrrORRO.
.ORROOOOOOOORRO.
.ORRRRRRRRRRRRO.
.OOOOOOOOOOOOOO.
..Oy........yO..
..OO........OO..
................
................`,
  // Libreta con espiral
  notebook: `
................
...O.O.O.O.O....
..OKOKOKOKOKO...
..OCCCCCCCCCCO..
..OCCCCCCCCCCO..
..ORCLLLLLLLCO..
..ORCCCCCCCCCO..
..ORCLLLLLLCCO..
..ORCCCCCCCCCO..
..ORCLLLLLLLCO..
..ORCCCCCCCCCO..
..ORCLLLLCCCCO..
..ORCCCCCCCCCO..
..OOOOOOOOOOOO..
................
................`,
  // Engrane (ajustes)
  settings: `
................
.......OO.......
....OO.OO.OO....
...OggOggOggO...
....OggggggO....
..OOggOOOOggOO..
..OgggO..OgggO..
...ggO....Ogg...
...ggO....Ogg...
..OgggO..OgggO..
..OOggOOOOggOO..
....OggggggO....
...OggOggOggO...
....OO.OO.OO....
.......OO.......
................`,
  // Logo JUNO para el botón de inicio
  logo: `
................
................
...RRRRRRRRRR...
..RRRRRRRRRRRR..
..RRWWWRRRRRRR..
..RRRRWRRRRRRR..
..RRRRWRRRRRRR..
..RRWRWRRRRRRR..
..RRWWWRRRRRRR..
..RRRRRRRYYRRR..
..RRRRRRRYYRRR..
..RRRRRRRRRRRR..
...RRRRRRRRRR...
................
................
................`,
};

const cache = new Map();

/** SVG de un icono (string). */
export function osIcon(name) {
  if (cache.has(name)) return cache.get(name);
  const rows = MAPS[name].trim().split('\n');
  let rects = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = PAL[row[x]];
      if (c) rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${c}"/>`;
    }
  });
  const svg = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  cache.set(name, svg);
  return svg;
}

/** Para dibujar los iconos en el canvas de la pantalla 3D. */
export function drawOsIcon(ctx, name, x, y, px) {
  const rows = MAPS[name].trim().split('\n');
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const c = PAL[row[rx]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x + rx * px, y + ry * px, px, px);
    }
  });
}
