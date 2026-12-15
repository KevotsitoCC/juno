/**
 * Ilustraciones de la interfaz: dibujos SVG hechos a mano, en línea (sin archivos ni recursos externos).
 * Mismo estilo que el juego: trazo grueso color tinta, colores planos de la paleta y una sombrita.
 *
 * ICONS: dibujos chicos (botones, fichas, encabezados de ventanas).
 * SCENES: viñetas anchas para el panel de cada vista.
 */
const INK = '#2f3a45';
const S = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

const icon = (body) => `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  market: icon(`
    <rect x="8" y="26" width="48" height="30" rx="3" fill="#f3c98b" ${S}/>
    <path d="M6 26 L12 12 H52 L58 26 Z" fill="#e85d4a" ${S}/>
    <path d="M18 12 L16 26 M30 12 L30 26 M42 12 L44 26" ${S} fill="none"/>
    <rect x="16" y="34" width="14" height="22" rx="2" fill="#7cc7e8" ${S}/>
    <rect x="36" y="34" width="14" height="12" rx="2" fill="#7cc7e8" ${S}/>`),
  cashier: icon(`
    <rect x="8" y="34" width="48" height="22" rx="4" fill="#3fa7a0" ${S}/>
    <rect x="14" y="14" width="30" height="20" rx="3" fill="#fffaf0" ${S}/>
    <rect x="18" y="18" width="22" height="9" rx="2" fill="#7cf29a" ${S}/>
    <rect x="46" y="22" width="8" height="12" rx="2" fill="#f6c344" ${S}/>
    <path d="M16 44 H24 M30 44 H36 M42 44 H48" ${S}/>`),
  restock: icon(`
    <path d="M8 24 L32 14 L56 24 L56 50 L32 58 L8 50 Z" fill="#d9a066" ${S}/>
    <path d="M8 24 L32 34 L56 24 M32 34 V58" ${S} fill="none"/>
    <path d="M20 19 L44 29 V38" ${S} fill="none" stroke="#fffaf0"/>`),
  manage: icon(`
    <rect x="12" y="10" width="40" height="48" rx="4" fill="#fffaf0" ${S}/>
    <rect x="22" y="6" width="20" height="9" rx="3" fill="#e85d4a" ${S}/>
    <path d="M20 26 L24 30 L30 22 M20 40 L24 44 L30 36" ${S} fill="none" stroke="#3fa7a0"/>
    <path d="M34 27 H44 M34 41 H44" ${S}/>`),
  money: icon(`
    <path d="M18 22 C10 30 8 52 32 56 C56 52 54 30 46 22 Z" fill="#f6c344" ${S}/>
    <path d="M22 22 L18 12 H46 L42 22 Z" fill="#e8a93c" ${S}/>
    <path d="M32 30 V48 M37 33 C34 30 26 31 27 36 C28 40 37 38 37 43 C37 47 29 48 26 45" ${S} fill="none"/>`),
  star: icon(`
    <path d="M32 6 L39.5 23 L58 24.5 L44 37 L48.5 55 L32 45.5 L15.5 55 L20 37 L6 24.5 L24.5 23 Z" fill="#f6c344" ${S}/>
    <path d="M24 26 L28 25" ${S} stroke="#fffaf0"/>`),
  truck: icon(`
    <rect x="4" y="18" width="34" height="26" rx="3" fill="#e85d4a" ${S}/>
    <path d="M38 26 H50 L58 36 V44 H38 Z" fill="#3fa7a0" ${S}/>
    <rect x="42" y="29" width="8" height="7" rx="1" fill="#7cc7e8" ${S}/>
    <circle cx="16" cy="48" r="6" fill="#fffaf0" ${S}/>
    <circle cx="48" cy="48" r="6" fill="#fffaf0" ${S}/>
    <path d="M10 26 H30" ${S} stroke="#fffaf0"/>`),
  brush: icon(`
    <path d="M40 8 L56 24 L32 40 L24 32 Z" fill="#3fa7a0" ${S}/>
    <path d="M24 32 L32 40 C30 48 22 56 8 56 C10 46 14 34 24 32 Z" fill="#e85d4a" ${S}/>
    <path d="M44 14 L50 20" ${S} stroke="#fffaf0"/>`),
  shelf: icon(`
    <rect x="8" y="8" width="48" height="50" rx="3" fill="#3fa7a0" ${S}/>
    <path d="M8 24 H56 M8 41 H56" ${S}/>
    <rect x="13" y="13" width="8" height="11" rx="2" fill="#e85d4a" ${S}/>
    <rect x="24" y="13" width="8" height="11" rx="2" fill="#f6c344" ${S}/>
    <rect x="13" y="30" width="9" height="11" rx="2" fill="#fffaf0" ${S}/>
    <circle cx="34" cy="36" r="5" fill="#7cf29a" ${S}/>
    <circle cx="45" cy="36" r="5" fill="#e85d4a" ${S}/>`),
  notebook: icon(`
    <rect x="12" y="6" width="40" height="52" rx="4" fill="#f6c344" ${S}/>
    <rect x="18" y="12" width="28" height="40" rx="2" fill="#fffaf0" ${S}/>
    <path d="M23 22 H41 M23 30 H41 M23 38 H34" ${S}/>
    <path d="M12 16 H8 M12 28 H8 M12 40 H8" ${S}/>`),
  coffee: icon(`
    <path d="M16 20 H44 L40 56 H20 Z" fill="#fffaf0" ${S}/>
    <rect x="18" y="32" width="24" height="12" fill="#8a5a3c" ${S}/>
    <rect x="13" y="14" width="34" height="7" rx="2" fill="#fffaf0" ${S}/>
    <path d="M26 10 C24 6 28 5 26 1 M34 10 C32 6 36 5 34 1" ${S} fill="none" stroke="#9aa6b0"/>`),
};

const scene = (body) => `<svg viewBox="0 0 260 74" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${body}</svg>`;
const ground = (c) => `<rect x="0" y="58" width="260" height="16" fill="${c}"/>`;

export const SCENES = {
  market: scene(`
    <rect width="260" height="74" fill="#cdeaf5"/>
    <circle cx="226" cy="18" r="10" fill="#f6c344"/>
    <path d="M18 22 Q26 14 36 20 Q44 16 50 22 Z" fill="#fffaf0"/>
    ${ground('#b9b2a4')}
    <rect x="70" y="26" width="120" height="34" fill="#f3c98b" ${S}/>
    <rect x="84" y="14" width="92" height="14" rx="2" fill="#fffaf0" ${S}/>
    <text x="130" y="25" text-anchor="middle" font-size="11" font-weight="900" fill="${INK}" font-family="Trebuchet MS, sans-serif">JUNO</text>
    <path d="M118 30 H150 L146 37 H122 Z" fill="#e85d4a" ${S}/>
    <rect x="122" y="38" width="24" height="22" fill="#7cc7e8" ${S}/>
    <rect x="80" y="36" width="32" height="16" fill="#7cc7e8" ${S}/>
    <rect x="154" y="36" width="28" height="16" fill="#7cc7e8" ${S}/>
    <circle cx="40" cy="44" r="12" fill="#6fb75a" ${S}/><path d="M40 56 V62" ${S}/>
    <circle cx="214" cy="46" r="10" fill="#6fb75a" ${S}/><path d="M214 56 V62" ${S}/>`),
  cashier: scene(`
    <rect width="260" height="74" fill="#f2ead9"/>
    <rect x="0" y="0" width="260" height="20" fill="#d8ecd9"/>
    <path d="M0 20 H260" stroke="#3fa7a0" stroke-width="4"/>
    <rect x="16" y="44" width="228" height="30" fill="#e7dcc8" ${S}/>
    <rect x="150" y="24" width="56" height="22" rx="3" fill="#3fa7a0" ${S}/>
    <rect x="156" y="28" width="30" height="10" rx="2" fill="#7cf29a" ${S}/>
    <text x="171" y="36" text-anchor="middle" font-size="8" font-weight="900" fill="${INK}" font-family="monospace">$25</text>
    <rect x="40" y="26" width="26" height="18" fill="#d9a066" ${S}/>
    <path d="M86 44 H108 L104 24 H90 Z" fill="#fffaf0" ${S}/>
    <rect x="89" y="32" width="16" height="6" fill="#8a5a3c"/>
    <circle cx="226" cy="36" r="7" fill="#f6c344" ${S}/>`),
  restock: scene(`
    <rect width="260" height="74" fill="#f2ead9"/>
    ${ground('#e3d7bf')}
    <rect x="14" y="8" width="120" height="52" fill="#3fa7a0" ${S}/>
    <path d="M14 26 H134 M14 43 H134" ${S}/>
    ${[22, 36, 50, 64, 78].map((x, i) => `<rect x="${x}" y="13" width="10" height="13" rx="2" fill="${['#e85d4a', '#f6c344', '#fffaf0', '#e85d4a', '#7cf29a'][i]}" ${S}/>`).join('')}
    ${[22, 36, 50].map((x) => `<rect x="${x}" y="30" width="10" height="13" rx="2" fill="#f6c344" ${S}/>`).join('')}
    <path d="M160 36 L190 26 L220 36 L220 62 L190 70 L160 62 Z" fill="#d9a066" ${S}/>
    <path d="M160 36 L190 46 L220 36 M190 46 V70" ${S} fill="none"/>
    <path d="M150 22 C140 18 136 24 140 30" ${S} fill="none" stroke="#e85d4a"/>
    <path d="M136 28 L140 31 L143 26" ${S} fill="none" stroke="#e85d4a"/>`),
  manage: scene(`
    <rect width="260" height="74" fill="#d8ecd9"/>
    <path d="M0 8 H260 M0 24 H260 M0 40 H260 M0 56 H260 M20 0 V74 M60 0 V74 M100 0 V74 M140 0 V74 M180 0 V74 M220 0 V74" stroke="#bcd9c0" stroke-width="2"/>
    <rect x="30" y="18" width="60" height="22" rx="2" fill="#3fa7a0" ${S}/>
    <rect x="110" y="18" width="60" height="22" rx="2" fill="#3fa7a0" ${S}/>
    <rect x="30" y="48" width="30" height="16" rx="2" fill="#e85d4a" ${S}/>
    <rect x="190" y="12" width="40" height="52" rx="3" fill="#fffaf0" ${S}/>
    <rect x="200" y="8" width="20" height="8" rx="2" fill="#e85d4a" ${S}/>
    <path d="M198 30 L202 34 L208 26 M198 46 L202 50 L208 42" ${S} fill="none" stroke="#3fa7a0"/>
    <path d="M212 31 H224 M212 47 H224" ${S}/>`),
};
