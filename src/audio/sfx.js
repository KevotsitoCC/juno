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

/** Ruido blanco (para el papel de los billetes), un solo buffer compartido. */
let noiseBuf = null;
function noise(duration, { gain = 0.05, delay = 0, from = 1800, to = 4200, q = 1.2 } = {}) {
  const a = audio();
  if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = a.currentTime + delay;
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t0);
  bp.frequency.exponentialRampToValueAtTime(to, t0 + duration);
  const g = a.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + duration * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t0, Math.random() * 0.3);
  src.stop(t0 + duration + 0.02);
}

/** Tintineo metálico: dos parciales inarmónicos que se apagan rápido (como moneda contra moneda). */
function clink(base, gain, delay = 0) {
  tone(base, 0.16, { type: 'sine', gain, delay });
  tone(base * 1.48, 0.11, { type: 'sine', gain: gain * 0.6, delay });
  tone(base * 2.76, 0.06, { type: 'sine', gain: gain * 0.35, delay });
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
  /** Pasar el mouse sobre las monedas: un tintineo chiquito (agudo para las chicas, grave para la de 10). */
  coinHover: (value = 1) => clink(3200 - Math.min(value, 10) * 70, 0.018),
  /** Tomar una moneda: dos monedas que chocan. */
  coinTake: (value = 1) => {
    const b = 2600 - Math.min(value, 10) * 60;
    clink(b, 0.05);
    clink(b * 1.07, 0.035, 0.06);
  },
  /** Pasar el mouse sobre los billetes: roce de papel corto. */
  billHover: () => noise(0.07, { gain: 0.03, from: 2500, to: 3800, q: 0.9 }),
  /** Tomar un billete: "fsht" de papel que se jala (sube de tono). */
  billTake: () => {
    noise(0.05, { gain: 0.05, from: 1500, to: 2200 });
    noise(0.13, { gain: 0.07, from: 1800, to: 5200, delay: 0.04, q: 0.8 });
  },
};
