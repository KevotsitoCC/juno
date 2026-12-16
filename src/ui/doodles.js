/**
 * Íconos "dibujados a mano" (Etapa 18, a pedido del equipo): el mismo estilo que el botón de la libreta —
 * contorno grueso de tinta, colores planos y trazos un poquito chuecos, para que se vean chistositos y no perfectos.
 * Todos son SVG en línea (sin archivos extra) de 48×48.
 */
const INK = '#2f3a45';
const svg = (body, tilt = 0) =>
  `<svg class="doodle" viewBox="0 0 48 48" aria-hidden="true" style="--tilt:${tilt}deg" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const DOODLES = {
  door: svg(`<path d="M12 43V7.5q0-2 2.2-2.1L33 5q2.3 0 2.4 2.3L36 43" fill="#c98a4b"/><path d="M17 11.5l13.6-.4.3 11.2-13.7.3z" fill="#f3c98f"/><circle cx="30" cy="27.5" r="2.2" fill="#ffd24a"/><path d="M6 43.5h36"/>`, -3),
  sun: svg(`<circle cx="24" cy="24.5" r="8.5" fill="#ffd24a"/><path d="M24 6.5v5M24 37.5v5M6 24.5h5M37.5 24h5M11.5 11.5l3.4 3.6M33.3 33.6l3.3 3.2M11.6 37.2l3.4-3.3M33.2 15l3.3-3.4"/><path d="M20.5 25.5q3.5 3 7 0" stroke-width="2.4"/>`, 4),
  play: svg(`<path d="M15 9.5q-.6 14.7.4 29.6L37.5 24.6z" fill="#7fe0a8"/>`, -2),
  stop: svg(`<path d="M11 12.5q13-1.6 25.6-.4.9 12.3-.2 24.5-12.8 1-25.2-.2-1-12 -.2-23.9z" fill="#e85d4a"/>`, 3),
  pencil: svg(`<path d="M9.5 38.5l3-9.5 21-21.5 6.6 6.5-21 21.6z" fill="#ffd24a"/><path d="M12.4 29.2l6.4 6.2" /><path d="M29 12l6.5 6.4"/><path d="M9.5 38.5l3.2-1" stroke-width="4"/>`, -4),
  computer: svg(`<path d="M8 10.5q16-1.2 32 .3l-.6 20.6q-15.6.8-31 0z" fill="#5fb3a8"/><path d="M12.5 15h7.5M12.5 20.5h12" stroke="#f7fbf5" stroke-width="2.6"/><path d="M19 32l-2.5 7.5h15L29 31.6"/><path d="M13 40h22"/>`, 2),
  box: svg(`<path d="M7.5 16.5 24 9.5l16.6 7-.3 19.8L24 43 7.7 36z" fill="#d9a066"/><path d="M7.5 16.5 24 23.6l16.6-7M24 23.6V43"/><path d="M15.4 13.1l16.4 7.3" stroke-width="2.4"/>`, -3),
};
