/**
 * Revisión de textos empalmados (feedback 2026-12-17: "verifica bien si no se empalman textos").
 * Herramienta de desarrollo: pegar en la consola del navegador con el juego abierto (o importarla desde el
 * panel de pruebas). Busca elementos con texto visibles dentro de #ui-root cuyas cajas se enciman sin que uno
 * esté dentro del otro. Devuelve la lista de pares [a, b, área encimada].
 */
export function findOverlaps(root = document.getElementById('ui-root') ?? document.body, minArea = 24) {
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  // Elementos que tienen texto propio (no solo heredado de hijos).
  const texts = [...root.querySelectorAll('*')].filter((el) => {
    if (!visible(el) || el.closest('[hidden]')) return false;
    return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  });
  // Caja visible: recortada por los contenedores con scroll u overflow (lo que queda fuera no se ve).
  const clipRect = (el) => {
    const r = el.getBoundingClientRect();
    let box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY)) {
        const q = p.getBoundingClientRect();
        box = { left: Math.max(box.left, q.left), top: Math.max(box.top, q.top), right: Math.min(box.right, q.right), bottom: Math.min(box.bottom, q.bottom) };
      }
    }
    return box;
  };
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/).join('.')} "${el.textContent.trim().slice(0, 24)}"`;
  const out = [];
  for (let i = 0; i < texts.length; i++) {
    const a = texts[i];
    const ra = clipRect(a);
    for (let j = i + 1; j < texts.length; j++) {
      const b = texts[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = clipRect(b);
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 0 && h > 0 && w * h >= minArea) out.push([name(a), name(b), Math.round(w * h)]);
    }
  }
  return out;
}
