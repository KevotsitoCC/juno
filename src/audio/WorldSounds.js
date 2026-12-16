import { audio, sfxOutput } from './sfx.js';

/**
 * Efectos del mundo (Etapa 19), todos sintetizados y muy sutiles. Este módulo no toca la lógica
 * de la caja ni de los aparatos: escucha eventos y lee su estado cada frame, así cada sistema
 * sigue igual y el sonido vive en un solo lugar.
 *
 *  - Girar la mirada en la caja:   "swosh" suave.
 *  - Cajón de la caja registradora: riel que corre + campanita al abrir; golpecito al cerrar.
 *  - Microondas:                   zumbido mientras calienta y "¡ding!" al terminar.
 *  - Agua del garrafón y café:     chorro mientras sale (el café, más grave y espeso).
 *  - Arrastrar cosas:              roce que sigue la velocidad del mouse (muebles, más grave).
 *  - Producto a la bolsa:          crujido de papel.
 *  - Burrocebra:                   cascos "clip-clop" según qué tan cerca pasa (y de qué lado).
 *
 * Todo sale por el volumen de efectos (Ajustes → Sonidos).
 */
const LEVEL = {
  swoosh: 0.022,
  drawer: 0.03,
  bell: 0.018,
  hum: 0.012,
  ding: 0.03,
  water: 0.03,
  coffee: 0.026,
  drag: 0.018,
  bag: 0.03,
  hoof: 0.045,
};

const HOOF_GAPS = [0.16, 0.36, 0.16, 0.37]; // s entre cascos al caminar: "clip-clop … clip-clop"
const HOOF_HEAR = 28; // m: más lejos ya no se oye

export class WorldSounds {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this._look = null;
    this._bagged = 0;
    this._mwPhase = null;
    this._speed = 0; // px/s del mouse, suavizado
    this._moved = 0;
    this._hoofT = 0;
    this._hoofStep = 0;
    this._drawer = false;

    window.addEventListener('pointermove', (e) => {
      this._moved += Math.hypot(e.movementX || 0, e.movementY || 0);
    });

    const ev = game.events;
    ev.on('cashier:look', (look) => {
      const id = look?.id ?? look;
      if (this._look !== null && id !== this._look) this.swoosh();
      this._look = id;
    });
    ev.on('view:changed', () => (this._look = null));
    ev.on('checkout:drawer', ({ open }) => {
      if (!!open === this._drawer) return;
      this._drawer = !!open;
      this.drawer(open);
    });
  }

  /** Crea los loops continuos la primera vez que ya hay audio (después del primer clic). */
  _init() {
    if (this.ctx) return true;
    if (!this.game.music?.ready) return false;
    const ctx = audio();
    const out = sfxOutput();
    if (!ctx || !out) return false;
    this.ctx = ctx;
    this.out = out;

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // Chorros de agua: ruido por un pasa-banda que se mueve (el "gorgoteo").
    this.water = this._noiseLoop('bandpass', 1400, 0.9);
    this.coffeeLoop = this._noiseLoop('bandpass', 700, 0.8);
    // Arrastre: ruido grave.
    this.dragLoop = this._noiseLoop('lowpass', 900, 0.5);

    // Microondas: zumbido de 120 Hz + ventilador.
    const hum = ctx.createGain();
    hum.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 120;
    osc.connect(lp).connect(hum).connect(out);
    osc.start();
    const fan = this._noiseLoop('lowpass', 450, 0.7);
    this.hum = { gain: hum, fan };
    return true;
  }

  _noiseLoop(type, freq, q) {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.out);
    src.start(0, Math.random() * 1.5);
    return { filter: f, gain: g, base: freq };
  }

  _to(param, value, tc = 0.06) {
    param.setTargetAtTime(value, this.ctx.currentTime, tc);
  }

  /** Ruido corto filtrado (golpes, roces). */
  _burst(dur, { from, to = from, q = 1, gain, delay = 0, type = 'bandpass', pan = 0 }) {
    const { ctx } = this;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t0);
    f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.01, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = src.connect(f).connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(this.out);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  /** Tono con caída larga (campanitas). */
  _bell(freq, { gain, delay = 0, decay = 1 }) {
    const { ctx } = this;
    const t0 = ctx.currentTime + delay;
    [
      [1, 1],
      [2.76, 0.35],
      [5.4, 0.12],
    ].forEach(([k, a]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq * k;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain * a, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay / k ** 0.5);
      o.connect(g).connect(this.out);
      o.start(t0);
      o.stop(t0 + decay + 0.05);
    });
  }

  _thump(freq, gain, delay = 0) {
    const { ctx } = this;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, t0 + 0.12);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    o.connect(g).connect(this.out);
    o.start(t0);
    o.stop(t0 + 0.16);
  }

  // ------------------------------------------------------------------ Efectos sueltos

  swoosh() {
    if (!this._init()) return;
    this._burst(0.32, { from: 350, to: 1500, q: 0.8, gain: LEVEL.swoosh });
  }

  drawer(open) {
    if (!this._init()) return;
    // Riel: ruido con muchos golpecitos (balines) que se acaba en un tope.
    for (let i = 0; i < 7; i++) this._burst(0.035, { from: 1800 + Math.random() * 600, q: 2.5, gain: LEVEL.drawer * 0.5, delay: i * 0.028 });
    this._burst(0.22, { from: 900, to: open ? 1500 : 700, q: 0.7, gain: LEVEL.drawer * 0.6 });
    this._thump(open ? 150 : 110, LEVEL.drawer * 1.4, 0.2);
    if (open) this._bell(2350, { gain: LEVEL.bell, delay: 0.05, decay: 1.1 }); // "ching" de caja registradora
  }

  ding() {
    if (!this._init()) return;
    this._bell(1975, { gain: LEVEL.ding, decay: 1.6 });
  }

  bag() {
    if (!this._init()) return;
    // Papel: varios crujidos cortos y agudos al azar.
    const n = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      this._burst(0.03 + Math.random() * 0.05, {
        from: 2200 + Math.random() * 2600,
        q: 1.4,
        gain: LEVEL.bag * (0.5 + Math.random() * 0.5),
        delay: Math.random() * 0.22,
      });
    }
    this._thump(180, LEVEL.bag * 0.6, 0.02);
  }

  // ------------------------------------------------------------------ Por frame

  update(dt) {
    if (!this._init() || dt <= 0) return;
    const g = this.game;
    const t = this.ctx.currentTime;

    // Microondas: zumbido mientras calienta, "ding" al pasar a listo.
    const mw = g.checkout?.prep?.devices?.microwave;
    const phase = mw?.phase ?? null;
    if (phase !== this._mwPhase) {
      if (phase === 'ready' && this._mwPhase === 'cooking') this.ding();
      this._mwPhase = phase;
      const on = phase === 'cooking';
      this._to(this.hum.gain.gain, on ? LEVEL.hum : 0, 0.08);
      this._to(this.hum.fan.gain.gain, on ? LEVEL.hum * 0.8 : 0, 0.08);
    }

    // Agua del garrafón y café: chorro con gorgoteo.
    const wobble = (base, k) => base * (1 + 0.12 * Math.sin(t * 9.3 * k) + 0.08 * Math.sin(t * 23.7 * k) + (Math.random() - 0.5) * 0.1);
    const waterOn = !!g.service?.waterOn;
    this._to(this.water.gain.gain, waterOn ? LEVEL.water * (0.85 + Math.random() * 0.3) : 0, waterOn ? 0.03 : 0.05);
    if (waterOn) this.water.filter.frequency.setTargetAtTime(wobble(this.water.base, 1), t, 0.02);
    const pour = g.coffee?.pour;
    const flow = pour ? (pour.holding ? Math.max(0.4, pour.flow ?? 1) : pour.flow ?? 0) : 0;
    this._to(this.coffeeLoop.gain.gain, flow > 0.02 ? LEVEL.coffee * flow * (0.85 + Math.random() * 0.3) : 0, 0.04);
    if (flow > 0.02) this.coffeeLoop.filter.frequency.setTargetAtTime(wobble(this.coffeeLoop.base, 0.7), t, 0.02);

    // Arrastre: algo agarrado + mouse en movimiento.
    this._speed += (this._moved / dt - this._speed) * Math.min(1, dt * 12);
    this._moved = 0;
    const furniture = !!g.buildMode?.active;
    const dragging = furniture || !!(g.cashierInput?.drag || g.service?.drag || g.coffee?.drag);
    const amount = dragging ? Math.min(1, this._speed / 900) : 0;
    this._to(this.dragLoop.gain.gain, LEVEL.drag * amount * (furniture ? 1.3 : 1), 0.05);
    this.dragLoop.filter.frequency.setTargetAtTime((furniture ? 420 : 900) * (0.8 + amount * 0.6), t, 0.05);

    // Producto a la bolsa.
    const bagged = g.checkout?.items?.filter?.((it) => it.bagged).length ?? 0;
    if (bagged > this._bagged) this.bag();
    this._bagged = bagged;

    this._hooves(dt);
  }

  /** Cascos de la burrocebra: volumen por distancia a la cámara, de qué lado por la posición. */
  _hooves(dt) {
    const b = this.game.burrocebra;
    if (!b?.active || b.active.waiting || !b.group.visible) {
      this._hoofT = 0;
      this._hoofStep = 0;
      return;
    }
    const cam = this.game.cameraRig?.camera;
    if (!cam) return;
    const pos = b.group.position;
    const dist = cam.position.distanceTo(pos);
    if (dist > HOOF_HEAR) return;
    this._hoofT -= dt * (this.game.dayCycle?.speed ?? 1);
    if (this._hoofT > 0) return;
    const inside = this.game.views?.current?.id !== 'market';
    const near = (1 - dist / HOOF_HEAR) ** 1.5;
    const gain = LEVEL.hoof * near * (inside ? 0.25 : 1) * (0.8 + Math.random() * 0.4);
    // De qué lado: posición relativa a la cámara en su eje X.
    const local = cam.worldToLocal(pos.clone());
    const pan = Math.max(-0.8, Math.min(0.8, local.x / 10));
    const hi = this._hoofStep % 2 === 0;
    this._burst(0.045, { from: hi ? 1500 : 1150, q: 3, gain, pan }); // "clip"
    this._burst(0.07, { from: 260, type: 'lowpass', q: 0.7, gain: gain * 0.9, pan }); // golpe en el pavimento
    this._hoofT = HOOF_GAPS[this._hoofStep] * (0.92 + Math.random() * 0.16);
    this._hoofStep = (this._hoofStep + 1) % HOOF_GAPS.length;
  }
}
