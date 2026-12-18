/**
 * Efectos de sonido sintetizados con Web Audio (sin archivos ni recursos externos).
 * Etapa 19: la música y el ambiente viven en Music.js y comparten este AudioContext.
 * El AudioContext se crea con el primer sonido: los navegadores solo lo permiten
 * después de un clic del jugador, y todos los sonidos salen de un clic o arrastre.
 */
let ctx = null;
let sfxOut = null; // volumen general de los efectos (se apaga desde Ajustes)
let sfxOn = true;
const SFX_VOLUME = 0.8; // Etapa 20: todo un poquito más bajo

/** AudioContext compartido (también lo usa la música). */
export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    sfxOut = ctx.createGain();
    sfxOut.gain.value = sfxOn ? SFX_VOLUME : 0;
    sfxOut.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Salida de los efectos (Music.js la usa para los efectos que vienen de archivo). */
export function sfxOutput() {
  return audio() ? sfxOut : null;
}

export function setSfxEnabled(on) {
  sfxOn = !!on;
  if (sfxOut) sfxOut.gain.setTargetAtTime(sfxOn ? SFX_VOLUME : 0, ctx.currentTime, 0.05);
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
  osc.connect(g).connect(sfxOut);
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
  src.connect(bp).connect(g).connect(sfxOut);
  src.start(t0, Math.random() * 0.3);
  src.stop(t0 + duration + 0.02);
}

/** Tintineo metálico: dos parciales inarmónicos que se apagan rápido (como moneda contra moneda). */
function clink(base, gain, delay = 0) {
  tone(base, 0.16, { type: 'sine', gain, delay });
  tone(base * 1.48, 0.11, { type: 'sine', gain: gain * 0.6, delay });
  tone(base * 2.76, 0.06, { type: 'sine', gain: gain * 0.35, delay });
}

/**
 * "Pop" suave de burbuja: un seno que cae de tono muy rápido (pedido del equipo para colocar muebles:
 * "algo suave, no tan fuerte"). up = true sube un poquito (colocar), false baja (guardar).
 */
function bubble(up = true, gain = 0.05) {
  const ctx = audio();
  const out = sfxOutput();
  if (!ctx || !out) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  const [f0, f1] = up ? [340, 720] : [620, 260];
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(f1, t0 + 0.06);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + 0.15);
}

export const SFX = {
  /**
   * Timbre de teléfono de disco (domicilio, rep 40): el martillito pega ~20 veces por segundo entre DOS
   * campanas de metal (cada golpe = tono base + parciales inarmónicos que se apagan rápido), así suena el
   * "rrrriiiing" de los de antes. Al final queda la campana zumbando un poquito.
   */
  phoneRing: (seconds = 1.6) => {
    const strikes = Math.round(seconds / 0.048);
    for (let i = 0; i < strikes; i++) {
      const f = i % 2 ? 1046 : 1244; // dos campanas
      const d = i * 0.048;
      const swell = Math.min(1, (i + 2) / 5) * (i > strikes - 4 ? 0.7 : 1); // entra y sale suave
      tone(f, 0.18, { type: 'sine', gain: 0.022 * swell, delay: d });
      tone(f * 2.76, 0.09, { type: 'sine', gain: 0.012 * swell, delay: d });
      tone(f * 5.4, 0.04, { type: 'sine', gain: 0.006 * swell, delay: d });
      tone(f * 0.5, 0.03, { type: 'triangle', gain: 0.008 * swell, delay: d }); // el "clac" del martillo
    }
    tone(1046, 0.6, { type: 'sine', gain: 0.012, delay: strikes * 0.048 });
    tone(1244, 0.5, { type: 'sine', gain: 0.009, delay: strikes * 0.048 });
  },
  /** Paso suave sobre el piso de la tienda (golpecito grave de ruido). */
  step: (gain = 0.03) => noise(0.05, { gain, from: 180, to: 650, q: 0.8 }),
  /** "Swoosh" ligero de aire (girar la vista del Plano, abrir/cerrar la libreta). */
  swish: (gain = 0.03) => noise(0.2, { gain, from: 500, to: 1800, q: 0.6 }),
  /**
   * Cliente molesto: "mm-mm" grave que baja (con el mismo estilo de "voz de blips" de los diálogos,
   * para que combine con cómo hablan los clientes).
   */
  grumble: () => {
    tone(210, 0.1, { type: 'triangle', gain: 0.05 });
    tone(150, 0.16, { type: 'triangle', gain: 0.05, delay: 0.12 });
  },
  /** Mueble colocado (up) o guardado en la barra (down): "pop" suave. */
  softPop: (up = true) => bubble(up),
  /** Algo aparece de golpe (unidad que cae en la repisa, caja que entra). step sube el tono. */
  pop: (step = 0) => {
    const f = 520 * 2 ** (Math.min(step, 14) / 12);
    tone(f, 0.05, { type: 'triangle', gain: 0.045 });
    tone(f * 1.5, 0.05, { type: 'sine', gain: 0.03, delay: 0.03 });
  },
  /** Caja que se mete a la bodega: "fup" de cartón. */
  whoosh: () => noise(0.22, { gain: 0.06, from: 600, to: 2400, q: 0.7 }),
  /** Puerta de refri que se abre (succión del empaque). */
  fridgeOpen: () => noise(0.18, { gain: 0.05, from: 300, to: 900, q: 1.2 }),
  /** "Bip" del escáner de la caja. */
  scan: () => tone(1760, 0.09, { type: 'square', gain: 0.05 }),
  // Impresora de tickets: un "chu" corto por renglón (Etapa 16: cierre del día).
  print: () => {
    noise(0.05, { gain: 0.035, from: 1400, to: 2600, q: 2 });
    tone(190, 0.04, { type: 'square', gain: 0.018 });
  },
  // Trapo tallando (Etapa 17) y brillito de "¡limpio!".
  scrub: () => noise(0.09, { gain: 0.04, from: 900 + Math.random() * 500, to: 1800, q: 1.5 }),
  sparkle: () => {
    tone(1568, 0.08, { type: 'triangle', gain: 0.05 });
    tone(2093, 0.1, { type: 'triangle', gain: 0.045, delay: 0.07 });
    tone(2637, 0.14, { type: 'triangle', gain: 0.04, delay: 0.14 });
  },
  tear: () => noise(0.16, { gain: 0.05, from: 2600, to: 900, q: 0.8 }),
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
