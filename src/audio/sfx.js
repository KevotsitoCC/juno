/**
 * Efectos de sonido sintetizados con Web Audio (sin archivos ni recursos externos).
 * El AudioContext se crea con el primer sonido: los navegadores solo lo permiten
 * después de un clic del jugador, y todos los sonidos salen de un clic o arrastre.
 */
let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Tono corto con envolvente (frecuencia en Hz, duración en s). */
function tone(freq, duration, { type = 'square', gain = 0.06, delay = 0 } = {}) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const SFX = {
  /** "Bip" del escáner de la caja. */
  scan: () => tone(1760, 0.09, { type: 'square', gain: 0.05 }),
  /** Error: producto sin escanear. */
  error: () => {
    tone(220, 0.14, { type: 'sawtooth', gain: 0.04 });
    tone(180, 0.16, { type: 'sawtooth', gain: 0.04, delay: 0.12 });
  },
  /** Algo encaja (tapa, palito, protector, vaso en la cafetera). */
  click: () => tone(900, 0.05, { type: 'triangle', gain: 0.07 }),
  /** Voz retro de los diálogos: un bip cortito por letra (freq = tono del cliente). */
  blip: (freq) => tone(freq, 0.045, { type: 'square', gain: 0.022 }),
};
