import { audio, sfxOutput } from './sfx.js';

/**
 * Música y ambiente (Etapa 19). Tres capas que se mezclan según dónde está el jugador:
 *
 *  - Tienda:  lista de pistas cozy que se turnan (no se repite la misma dos veces seguidas).
 *  - Calle:   pájaros y viento en loop.
 *  - Compu:   pista retro que entra al abrir JUNO OS.
 *
 *  Afuera (vista Mercado) la música de la tienda sigue sonando, pero bajita y con un filtro
 *  de graves: se oye "a través de la pared", como desde la banqueta. Al entrar, el filtro
 *  se abre y el ambiente baja. En la computadora la tienda queda de fondo y entra la retro.
 *
 *  Los archivos están en public/audio/ (créditos y licencias en CREDITS.md).
 *  Si falta un archivo, esa capa se queda en silencio y el juego sigue igual.
 */
const BASE = `${import.meta.env.BASE_URL}audio/`;

const STORE_TRACKS = ['music/apple_cider.ogg', 'music/urban_shop.ogg', 'music/chill_lofi.mp3', 'music/hot_springs_town.ogg'];
// Nombres que muestra la radio (feedback 2026-12-17).
const TRACK_TITLES = ['Sidra de manzana', 'Tiendita urbana', 'Lofi tranquilo', 'Pueblo de aguas termales'];
const COMPUTER_TRACK = 'music/computer_8bit_bossa.mp3';
const AMBIENCE = [
  { file: 'ambience/birds_wind.ogg', gain: 1 },
  { file: 'ambience/birds.ogg', gain: 0.7 },
];
// De noche (DayCycle.night) los pájaros se apagan y entran los grillos (loop en buffer: sin hueco al repetir).
const NIGHT_AMBIENCE = { file: 'ambience/crickets.mp3', gain: 0.8 };
// Lluvia (feedback 2026-12-18): volumen general y cuánto se oye en cada lugar.
const RAIN_VOLUME = 0.9;
const RAIN_MIX = { outside: 1, inside: 0.55, computer: 0.25 };
const MASTER_VOLUME = 0.8; // Etapa 20: música y ambiente un poquito más bajos
const SAMPLES = {
  doorbell: 'sfx/doorbell.flac',
  // Sonidos de Pixabay, recortados con tools/blender/sfx_prep.py (créditos en CREDITS.md). Los usan EventSounds.js
  // y world/DeliveryTruck.js.
  sale_kaching: 'sfx/sale_kaching.ogg',
  sale_purchase: 'sfx/sale_purchase.ogg',
  door_bell: 'sfx/door_bell.ogg',
  box_drop: 'sfx/box_drop.ogg',
  splash: 'sfx/splash.ogg',
  flies_loop: 'sfx/flies_loop.ogg',
  clock_chime: 'sfx/clock_chime.ogg',
  truck_rev: 'sfx/truck_rev.ogg',
  truck_idle_loop: 'sfx/truck_idle_loop.ogg',
  truck_brake: 'sfx/truck_brake.ogg',
  page_a: 'sfx/page_a.ogg',
  page_b: 'sfx/page_b.ogg',
  drawer_open: 'sfx/drawer_open.ogg',
  drawer_close: 'sfx/drawer_close.ogg',
  rooster: 'sfx/rooster.ogg',
  chuy_bell: 'sfx/chuy_bell.ogg',
  pc_startup: 'sfx/pc_startup.ogg',
  notice: 'sfx/notice.ogg',
  prota_jump: 'sfx/prota_jump.ogg',
};

/** Mezcla de cada lugar: volumen de cada capa y qué tan abierto está el filtro de la tienda (Hz). */
const MIXES = {
// crickets: los grillos van aparte; de noche se oyen adentro "a través del vidrio" (con 0.015 no se oían).
  outside: { store: 0.09, cutoff: 380, ambience: 0.42, crickets: 0.42, computer: 0 }, // la tienda apenas se asoma
  inside: { store: 0.42, cutoff: 20000, ambience: 0.015, crickets: 0.09, computer: 0 },
  computer: { store: 0, cutoff: 1400, ambience: 0.005, crickets: 0.02, computer: 0.38 }, // la tienda se calla: solo la compu
};
const FADE = 0.45; // constante de tiempo de los fundidos (s): ~1.5 s para llegar

export class Music {
  constructor({ events, settings, views, dayCycle }) {
    this.dayCycle = dayCycle;
    this._night = -1;
    this.views = views;
    this.events = events;
    this.settings = settings;
    this.place = 'outside';
    this.ready = false;
    this._samples = {};
    this._last = -1;

    // Los navegadores no dejan sonar nada antes de un gesto del jugador: arrancamos con el primero.
    const unlock = () => {
      this._start();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true); // captura: antes de que un panel detenga el clic
    window.addEventListener('keydown', unlock, true);

    events.on('view:changed', ({ view, previous }) => {
      const wasOutside = !previous || previous.id === 'market';
      if (wasOutside && view.id !== 'market' && previous) this.play('doorbell');
      if (!this._computerOpen) this._setPlace(view.id === 'market' ? 'outside' : 'inside');
    });
    events.on('computer:open', () => {
      this._computerOpen = true;
      this._setPlace('computer');
    });
    events.on('computer:close', () => {
      this._computerOpen = false;
      this._setPlace(this.views?.current?.id === 'market' ? 'outside' : 'inside');
    });
    events.on('settings:changed', ({ key }) => key === 'music' && this._applyVolume());
    // Radio (feedback 2026-12-17): apagada o con YouTube, la música del juego (tienda y compu) se calla.
    events.on('settings:changed', ({ key }) => ['radio', 'radioVolume', 'radioLink'].includes(key) && this._applyRadio());

    // Pestaña oculta: todo en pausa (también los efectos).
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else this.ctx.resume();
    });
  }

  _start() {
    if (this.ready) return;
    const ctx = audio();
    if (!ctx) return;
    this.ctx = ctx;
    this.ready = true;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // Capa tienda: <audio> → filtro de graves → volumen.
    this.storeEl = this._element(null, false);
    this.storeEl.addEventListener('ended', () => this._nextStoreTrack());
    this.storeEl.addEventListener('error', () => this._nextStoreTrack(true));
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 0.7;
    this.storeGain = ctx.createGain();
    // Bus de la música (tienda + compu): lo maneja la radio. El ambiente (pájaros, grillos) va aparte.
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    ctx.createMediaElementSource(this.storeEl).connect(this.filter).connect(this.storeGain).connect(this.musicBus);

    // Capa calle: loops de día (pájaros) y de noche (grillos), mezclados según la hora.
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.connect(this.master);
    this.dayGain = ctx.createGain();
    this.nightGain = ctx.createGain();
    this.nightGain.gain.value = 0;
    this.dayGain.connect(this.ambienceGain);
    this.cricketsGain = ctx.createGain(); // volumen de los grillos según el lugar (MIXES.crickets)
    this.cricketsGain.connect(this.master);
    this.nightGain.connect(this.cricketsGain);
    this._loadLoop(NIGHT_AMBIENCE.file, NIGHT_AMBIENCE.gain, this.nightGain);
    this.ambienceEls = AMBIENCE.map(({ file, gain }) => {
      const el = this._element(file, true);
      const g = ctx.createGain();
      g.gain.value = gain;
      ctx.createMediaElementSource(el).connect(g).connect(this.dayGain);
      return el;
    });

    // Capa computadora.
    this.computerEl = this._element(COMPUTER_TRACK, true);
    this.computerGain = ctx.createGain();
    ctx.createMediaElementSource(this.computerEl).connect(this.computerGain).connect(this.musicBus);

    const mix = MIXES[this.place];
    this.storeGain.gain.value = mix.store;
    this.filter.frequency.value = mix.cutoff;
    this.ambienceGain.gain.value = mix.ambience;
    this.cricketsGain.gain.value = mix.crickets;
    this.computerGain.gain.value = mix.computer;

    this._buildRain();

    this._failures = 0;
    this._nextStoreTrack();
    this.ambienceEls.forEach((el) => this._playEl(el));
    this._applyVolume();
    this._applyRadio(true);
    Object.entries(SAMPLES).forEach(([name, file]) => this._loadSample(name, file));
  }

  /**
   * Feedback 2026-12-18: sonido de lluvia intenso, hecho con ruido filtrado (sin archivos externos).
   * Dos capas: el "cuerpo" grave del aguacero y el siseo agudo de las gotas. Afuera fuerte; adentro, apagado.
   */
  _buildRain() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04; // ruido café (grave)
      d[i] = w * 0.55 + last * 3.2;
    }
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainGain.connect(this.master);
    this.rainPlace = ctx.createGain();
    this.rainPlace.gain.value = RAIN_MIX[this.place] ?? 1;
    this.rainPlace.connect(this.rainGain);
    this.rainLow = ctx.createBiquadFilter(); // adentro se oye amortiguada
    this.rainLow.type = 'lowpass';
    this.rainLow.frequency.value = this.place === 'outside' ? 12000 : 1200;
    this.rainLow.connect(this.rainPlace);
    const layer = (type, freq, q, gain, rate) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f).connect(g).connect(this.rainLow);
      src.start(0, Math.random() * 2);
    };
    layer('lowpass', 900, 0.5, 0.55, 1); // cuerpo del aguacero
    layer('bandpass', 2600, 0.6, 0.5, 1.13); // golpeteo
    layer('highpass', 6000, 0.3, 0.22, 0.91); // siseo
    this.setRain(this._rain ?? 0);
  }

  /** 0 = sin lluvia · 1 = aguacero. Con lluvia los pájaros se callan. */
  setRain(level) {
    this._rain = level;
    if (!this.ready || !this.rainGain) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(level * RAIN_VOLUME, t, 1.2);
    this._night = null; // update() recalcula los pájaros con la lluvia
  }

  _element(file, loop) {
    const el = new Audio();
    el.loop = loop;
    el.preload = 'auto';
    if (file) el.src = BASE + file;
    return el;
  }

  _playEl(el) {
    el.play().catch(() => {}); // archivo faltante o bloqueado: esa capa queda en silencio
  }

  /** Siguiente pista de la tienda, al azar pero sin repetir la que acaba de sonar. */
  _nextStoreTrack(failed = false) {
    if (failed && ++this._failures >= STORE_TRACKS.length) return; // no hay ninguna: silencio
    if (!failed) this._failures = 0;
    let i = Math.floor(Math.random() * STORE_TRACKS.length);
    if (STORE_TRACKS.length > 1 && i === this._last) i = (i + 1) % STORE_TRACKS.length;
    this._last = i;
    this.storeEl.src = BASE + STORE_TRACKS[i];
    if (this.radioPlaying) this._playEl(this.storeEl);
    this.events.emit('radio:track', { title: this.trackTitle });
  }

  /** ¿Suena la música del juego? (radio prendida y sin link de YouTube). */
  get radioPlaying() {
    return this.settings.get('radio') !== false && !this.settings.get('radioLink');
  }

  /** Nombre de la canción que suena en la radio. */
  get trackTitle() {
    return TRACK_TITLES[this._last] ?? '';
  }

  /** Radio: siguiente (+1) o anterior (-1) canción del juego. */
  radioStep(dir) {
    if (!this.ready) return;
    this._last = (Math.max(0, this._last) + dir + STORE_TRACKS.length) % STORE_TRACKS.length;
    this.storeEl.src = BASE + STORE_TRACKS[this._last];
    this._playEl(this.storeEl);
    this.events.emit('radio:track', { title: this.trackTitle });
  }

  _applyRadio(instant = false) {
    if (!this.ready) return;
    const vol = Math.max(0, Math.min(1, Number(this.settings.get('radioVolume') ?? 0.8)));
    const target = this.radioPlaying ? vol * 1.25 : 0; // 0.8 por defecto ≈ el volumen de antes
    if (instant) this.musicBus.gain.value = target;
    else this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
    // Apagada: la pista se pausa (no gasta) y al prender sigue donde iba.
    if (this.radioPlaying) {
      if (this.storeEl.paused && this.storeEl.src) this._playEl(this.storeEl);
    } else {
      clearTimeout(this._radioPause);
      this._radioPause = setTimeout(() => !this.radioPlaying && this.storeEl.pause(), 900);
    }
  }

  _setPlace(place) {
    this.place = place;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const mix = MIXES[place];
    this.storeGain.gain.setTargetAtTime(mix.store, t, FADE);
    this.filter.frequency.setTargetAtTime(mix.cutoff, t, FADE * 0.8);
    this.ambienceGain.gain.setTargetAtTime(mix.ambience, t, FADE);
    this.cricketsGain.gain.setTargetAtTime(mix.crickets, t, FADE);
    this.computerGain.gain.setTargetAtTime(mix.computer, t, FADE);
    if (this.rainPlace) {
      this.rainPlace.gain.setTargetAtTime(RAIN_MIX[place] ?? 1, t, FADE);
      this.rainLow.frequency.setTargetAtTime(place === 'outside' ? 12000 : 1200, t, FADE);
    }
    // La pista retro empieza desde el inicio cada vez que se prende la compu.
    if (place === 'computer') {
      this.computerEl.currentTime = 0;
      this._playEl(this.computerEl);
    } else {
      setTimeout(() => this.place !== 'computer' && this.computerEl.pause(), 2500);
    }
  }

  _applyVolume() {
    if (!this.ready) return;
    const on = this.settings.get('music') !== false;
    this.master.gain.setTargetAtTime(on ? MASTER_VOLUME : 0, this.ctx.currentTime, 0.3);
  }

  /** Loop sin hueco (AudioBuffer): para ambientes cortos que se repiten mucho. */
  async _loadLoop(file, gain, out) {
    try {
      const res = await fetch(BASE + file);
      if (!res.ok) return;
      const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      g.gain.value = gain;
      src.buffer = buf;
      src.loop = true;
      src.connect(g).connect(out);
      src.start();
    } catch {
      /* sin archivo: esa capa queda en silencio */
    }
  }

  /** Cada frame: pájaros de día, grillos de noche (sigue el anochecer de DayCycle). */
  update() {
    if (!this.ready || !this.dayCycle) return;
    const night = Math.round((this.dayCycle.night ?? 0) * 50) / 50; // solo reacciona a cambios visibles
    if (night === this._night) return;
    this._night = night;
    const t = this.ctx.currentTime;
    // Los pájaros se callan en cuanto oscurece (antes seguían al 40 % a las 8 pm) y los grillos entran antes.
    const s = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    this.dayGain.gain.setTargetAtTime((1 - s(0, 0.45, night)) * (1 - (this._rain ?? 0)), t, 0.8); // con lluvia, sin pájaros
    this.nightGain.gain.setTargetAtTime(s(0.1, 0.6, night) * (1 - (this._rain ?? 0) * 0.85), t, 0.8);
  }

  async _loadSample(name, file) {
    try {
      const res = await fetch(BASE + file);
      if (!res.ok) return;
      this._samples[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      /* sin archivo: se usa el sonido sintetizado de respaldo */
    }
  }

  /** Audio ya decodificado de un efecto (o null si no está). */
  buffer(name) {
    return this._samples?.[name] ?? null;
  }

  /**
   * Efecto que viene de archivo (sale por el volumen de efectos).
   * pan: −1 izquierda … 1 derecha · rate: velocidad/tono · muffle: "a través de la pared" (filtro de graves).
   */
  play(name, { gain = 0.5, pan = 0, rate = 1, muffle = false, delay = 0 } = {}) {
    const out = sfxOutput();
    if (!out) return null;
    const buf = this._samples[name];
    if (!buf) return this.ctx && FALLBACK[name]?.(this.ctx, out); // sin contexto de audio todavía: silencio
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = gain;
    src.buffer = buf;
    src.playbackRate.value = rate;
    let node = src.connect(g);
    if (muffle) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 700;
      node = node.connect(f);
    }
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node = node.connect(p);
    }
    node.connect(out);
    src.start(ctx.currentTime + delay);
    return src;
  }
}

/** Respaldo sintetizado si no está el archivo: "din-don" de campanita. */
const FALLBACK = {
  doorbell(ctx, out) {
    [
      [1318.5, 0],
      [1046.5, 0.22],
    ].forEach(([f, d]) => {
      const t0 = ctx.currentTime + d;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.07, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + 1);
    });
  },
};
