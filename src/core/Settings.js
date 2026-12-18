/**
 * Preferencias del jugador (no son parte de la partida): se guardan aparte en localStorage.
 *  - showChange: la pantalla de la caja dice cuánto cambio dar. Apagado = "modo reto" (lo calculas tú).
 *  - hudScale: tamaño de la interfaz ('auto' o 0.8 … 1.75), ver ui/hudScale.js.
 *  - pixelArt: filtro de píxeles para el mundo 3D (las interfaces no se pixelan).
 *  - music / sfx: música y ambiente / efectos de sonido (Etapa 19).
 * Eventos: 'settings:changed' { key, value }
 */
const KEY = 'juno-settings-v1';
// radio / radioVolume / radioLink (feedback 2026-12-17): la radio de la compu prende/apaga la música del juego,
// su volumen (0..1) y el link de YouTube que pegaste (vacío = música del juego).
const DEFAULTS = { showChange: true, pixelArt: true, tutorialDone: false, music: true, sfx: true, radio: true, radioVolume: 0.8, radioLink: '', hudScale: 'auto' };

export class Settings {
  constructor(events) {
    this.events = events;
    this.values = { ...DEFAULTS };
    try {
      Object.assign(this.values, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
    } catch {
      /* preferencias dañadas: se usan las de fábrica */
    }
  }

  get(key) {
    return this.values[key];
  }

  set(key, value) {
    if (this.values[key] === value) return;
    this.values[key] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.values));
    } catch {
      /* sin almacenamiento (modo privado): se queda en memoria */
    }
    this.events.emit('settings:changed', { key, value });
  }
}
