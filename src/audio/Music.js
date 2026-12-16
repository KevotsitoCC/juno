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
const COMPUTER_TRACK = 'music/computer_8bit_bossa.mp3';
const AMBIENCE = [
  { file: 'ambience/birds_wind.ogg', gain: 1 },
  { file: 'ambience/birds.ogg', gain: 0.7 },
];
// De noche (DayCycle.night) los pájaros se apagan y entran los grillos (loop en buffer: sin hueco al repetir).
const NIGHT_AMBIENCE = { file: 'ambience/crickets.mp3', gain: 0.8 };
const MASTER_VOLUME = 0.8; // Etapa 20: música y ambiente un poquito más bajos
const SAMPLES = { doorbell: 'sfx/doorbell.flac' };

/** Mezcla de cada lugar: volumen de cada capa y qué tan abierto está el filtro de la tienda (Hz). */
const MIXES = {
  outside: { store: 0.09, cutoff: 380, ambience: 0.42, computer: 0 }, // la tienda apenas se asoma
  inside: { store: 0.42, cutoff: 20000, ambience: 0.015, computer: 0 },
  computer: { store: 0, cutoff: 1400, ambience: 0.005, computer: 0.38 }, // la tienda se calla: solo la compu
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
    ctx.createMediaElementSource(this.storeEl).connect(this.filter).connect(this.storeGain).connect(this.master);

    // Capa calle: loops de día (pájaros) y de noche (grillos), mezclados según la hora.
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.connect(this.master);
    this.dayGain = ctx.createGain();
    this.nightGain = ctx.createGain();
    this.nightGain.gain.value = 0;
    this.dayGain.connect(this.ambienceGain);
    this.nightGain.connect(this.ambienceGain);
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
    ctx.createMediaElementSource(this.computerEl).connect(this.computerGain).connect(this.master);

    const mix = MIXES[this.place];
    this.storeGain.gain.value = mix.store;
    this.filter.frequency.value = mix.cutoff;
    this.ambienceGain.gain.value = mix.ambience;
    this.computerGain.gain.value = mix.computer;

    this._failures = 0;
    this._nextStoreTrack();
    this.ambienceEls.forEach((el) => this._playEl(el));
    this._applyVolume();
    Object.entries(SAMPLES).forEach(([name, file]) => this._loadSample(name, file));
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
    this._playEl(this.storeEl);
  }

  _setPlace(place) {
    this.place = place;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const mix = MIXES[place];
    this.storeGain.gain.setTargetAtTime(mix.store, t, FADE);
    this.filter.frequency.setTargetAtTime(mix.cutoff, t, FADE * 0.8);
    this.ambienceGain.gain.setTargetAtTime(mix.ambience, t, FADE);
    this.computerGain.gain.setTargetAtTime(mix.computer, t, FADE);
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
    this.dayGain.gain.setTargetAtTime(1 - night, t, 0.8);
    this.nightGain.gain.setTargetAtTime(night, t, 0.8);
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

  /** Efecto que viene de archivo (sale por el volumen de efectos). */
  play(name, { gain = 0.5 } = {}) {
    const out = sfxOutput();
    if (!out) return;
    const buf = this._samples[name];
    if (!buf) return this.ctx && FALLBACK[name]?.(this.ctx, out); // sin contexto de audio todavía: silencio
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.buffer = buf;
    src.connect(g).connect(out);
    src.start();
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
