/**
 * Feedback 2026-12-18: relojes para personalizar el HUD. Se compran en MueblesYa (pestaña "Relojes") y se cambian
 * desde ahí mismo. Dos son gratis: el de pared (el de siempre, de manecillas) y el digital.
 *
 * Cada estilo es analógico (SVG 64×64 con manecillas .ck-h / .ck-m que giran alrededor de 32,34) o digital
 * (texto HH:MM). Todos dibujados en código: sin imágenes externas.
 */
const INK = '#2f3a45';
const pt = (a, r, cx = 32, cy = 34) => [(cx + Math.sin(a) * r).toFixed(2), (cy - Math.cos(a) * r).toFixed(2)];

const ticks = (r1, r2, color, every = 1) =>
  Array.from({ length: 12 }, (_, i) => {
    if (i % every) return '';
    const a = (i / 12) * Math.PI * 2;
    const [x1, y1] = pt(a, r1);
    const [x2, y2] = pt(a, i % 3 === 0 ? r2 - 1.5 : r2);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${i % 3 === 0 ? 2.2 : 1.4}" stroke-linecap="round"/>`;
  }).join('');

const hands = (color = INK, pin = '#ffd24a') => `
  <line x1="32" y1="34" x2="32" y2="24.5" class="ck-h" style="stroke:${color}"/>
  <line x1="32" y1="34" x2="32" y2="18" class="ck-m" style="stroke:${color}"/>
  <circle cx="32" cy="34" r="2.4" fill="${pin}" stroke="${color}" stroke-width="1.6"/>`;

/** Despertador rojo con campanitas y patitas. */
const ALARM = `
  <g stroke="${INK}" stroke-width="2" stroke-linejoin="round">
    <path d="M12 14a8 8 0 0 1 12-6z" fill="#f6c344"/><path d="M52 14a8 8 0 0 0-12-6z" fill="#f6c344"/>
    <path d="M18 56l-4 5M46 56l4 5" stroke-linecap="round"/>
    <circle cx="32" cy="34" r="25" fill="#e85d4a"/>
    <circle cx="32" cy="34" r="19.5" fill="#fffaf0"/>
  </g>
  <rect x="29" y="4.5" width="6" height="4" rx="1.5" fill="#8a9aa6" stroke="${INK}" stroke-width="1.4"/>
  ${ticks(18, 15.6, INK, 1)}
  ${hands(INK, '#e85d4a')}
  <path d="M17 26q2.5-6 8-8" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".8"/>`;

/** Gato de pared: orejitas, cara negra, ojos que se mueven con los minutos (ver ClockWidget). */
const CAT = `
  <g stroke="${INK}" stroke-width="2" stroke-linejoin="round">
    <path d="M9 22L13 3l12 11zM55 22L51 3 39 14z" fill="#2b2b2b"/>
    <circle cx="32" cy="34" r="26" fill="#2b2b2b"/>
    <circle cx="32" cy="40" r="15.5" fill="#fffaf0"/>
  </g>
  <path d="M12 7l4 8M52 7l-4 8" stroke="#f7b9c8" stroke-width="2.4" stroke-linecap="round"/>
  <g class="ck-eyes">
    <ellipse cx="23" cy="20" rx="5.2" ry="5.6" fill="#fff"/><ellipse cx="41" cy="20" rx="5.2" ry="5.6" fill="#fff"/>
    <circle class="ck-pupil" cx="23" cy="20" r="2.6" fill="#2b2b2b"/><circle class="ck-pupil" cx="41" cy="20" r="2.6" fill="#2b2b2b"/>
  </g>
  <path d="M30 27.5h4l-2 2.2z" fill="#f7b9c8"/>
  <path d="M14 27l-7-1M14 30l-7 2M50 27l7-1M50 30l7 2" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>
  ${ticks(14.6, 12.6, INK, 3).replaceAll('cy="34"', 'cy="40"')}
  <g transform="translate(0 6)">${hands(INK, '#f6c344')}</g>`;

/** Reloj de madera tallada con números romanos (de abuelita). */
const ROMAN = (() => {
  const nums = ['XII', 'III', 'VI', 'IX']
    .map((n, i) => {
      const [x, y] = pt((i / 4) * Math.PI * 2, 15);
      return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="6.2" font-family="Georgia, serif" font-weight="700" fill="${INK}">${n}</text>`;
    })
    .join('');
  return `
  <g stroke="${INK}" stroke-width="2">
    <path d="M32 4l6 4h-12z" fill="#7a4a28"/>
    <circle cx="32" cy="34" r="27" fill="#7a4a28"/>
    <circle cx="32" cy="34" r="23" fill="#b97a45"/>
    <circle cx="32" cy="34" r="20.5" fill="#f3e2bf"/>
  </g>
  ${ticks(20, 18.4, '#7a4a28', 1)}${nums}
  ${hands('#3a2414', '#f6c344')}`;
})();

/** Estilos: free = ya lo tienes. Los de paga se compran en MueblesYa → Relojes. */
export const CLOCK_STYLES = [
  { id: 'pared', name: 'De pared', kind: 'analog', price: 0, note: 'El de siempre: madera y manecillas.' },
  { id: 'digital', name: 'Digital', kind: 'digital', price: 0, note: 'Números grandes, como de microondas.' },
  { id: 'despertador', name: 'Despertador', kind: 'analog', price: 180, svg: ALARM, note: 'Rojo, con campanitas.' },
  { id: 'neon', name: 'Neón', kind: 'digital', price: 260, note: 'Digital que brilla rosa de noche.' },
  { id: 'abuelita', name: 'De la abuelita', kind: 'analog', price: 320, svg: ROMAN, note: 'Madera tallada y números romanos.' },
  { id: 'gato', name: 'Gato', kind: 'analog', price: 420, svg: CAT, note: 'Sus ojos se mueven con los minutos.' },
];

export const CLOCK_BY_ID = Object.fromEntries(CLOCK_STYLES.map((c) => [c.id, c]));
