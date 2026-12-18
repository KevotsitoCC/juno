/**
 * Escala del HUD (feedback 2026-12-18: en un monitor de 27" los textos se veían chiquitos).
 *
 * Toda la interfaz vive en #ui-root; se agranda con CSS `zoom` (el mundo 3D no cambia).
 *  - Setting `hudScale`: 'auto' (por defecto) o un número (0.8 … 1.75).
 *  - 'auto' crece con la pantalla: 1 hasta ~1700×950 y llega a 1.5 en pantallas 2560×1440.
 *  - En celular acostado (pantalla baja, ≤ 500 px) la interfaz se encoge a 0.62 como antes, multiplicado por la escala.
 *  - Las medidas en vw/vh de styles.css se dividen entre --hz, para que los paneles no se salgan de la pantalla al agrandar.
 */
export const HUD_SCALES = ['auto', 0.8, 1, 1.25, 1.5, 1.75];

let current = 1;

/** La escala que se está usando (para convertir movimientos del mouse a px de la interfaz). */
export function hudZoom() {
  return current;
}

export function autoScale() {
  const s = Math.min(window.innerWidth / 1700, window.innerHeight / 950);
  return Math.round(Math.min(1.5, Math.max(1, s)) * 20) / 20;
}

export function applyHudScale(root, setting) {
  const user = setting === 'auto' || setting == null ? autoScale() : Number(setting) || 1;
  const phone = window.innerHeight <= 500 ? 0.62 : 1;
  current = user * phone;
  root.style.setProperty('--hz', String(current));
  return current;
}

/** Texto para el botón de ajustes. */
export function hudScaleLabel(setting) {
  return setting === 'auto' || setting == null ? `Auto (${Math.round(autoScale() * 100)} %)` : `${Math.round(Number(setting) * 100)} %`;
}

/** El siguiente valor de la lista (el botón va dando vueltas). */
export function nextHudScale(setting) {
  const i = HUD_SCALES.indexOf(setting ?? 'auto');
  return HUD_SCALES[(i + 1) % HUD_SCALES.length];
}
