import * as THREE from 'three';
import { DAY_CONFIG } from '../data/gameConfig.js';

/**
 * Transcurso del día y estado del mercado (abierto/cerrado).
 *  - El reloj corre siempre, también con el mercado cerrado (pedido del equipo):
 *    cerrar sirve para que no entren clientes, pero el día sigue avanzando.
 *    Solo se detiene con pause() (tutorial) o al terminar el día.
 *  - A la hora de cierre el mercado se cierra solo y el día termina.
 *  - Ajusta sol, cielo y niebla según la hora.
 *
 * Eventos: 'day:time' { day, minutes, label } (cada minuto de juego)
 *          'day:start' { day } (al empezar un día nuevo)
 *          'market:status' { isOpen, dayOver, day }
 */

// Iluminación por hora: [hora, color sol, intensidad sol, intensidad hemisférica, cielo]
const LIGHT_KEYS = [
  [8, 0xffe0b5, 2.0, 1.35, 0xcfe7ee],
  [12, 0xfff1d6, 2.6, 1.6, 0xbfe3f2],
  [17, 0xffdcaa, 2.3, 1.45, 0xc6dceb],
  [19.5, 0xff9c66, 1.5, 1.1, 0xf0b38c],
  [21, 0x8e96ff, 0.55, 0.65, 0x4d5c8f],
  [22, 0x7480d0, 0.35, 0.5, 0x2c3556],
];

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

export class DayCycle {
  constructor({ events, lighting, scene }) {
    this.events = events;
    this.lighting = lighting;
    this.scene = scene;
    this.day = 1;
    this.minutes = DAY_CONFIG.openHour * 60;
    this.isOpen = false;
    this.dayOver = false;
    this.speedIndex = 0;
    this._pauses = new Set(); // motivos de pausa activos (p. ej. 'tutorial')
    this._lastMinute = -1;
    this.night = -1;
    this._applyLighting();
  }

  get speed() {
    return DAY_CONFIG.speeds[this.speedIndex];
  }

  get hour() {
    return this.minutes / 60;
  }

  get label() {
    const h = Math.floor(this.minutes / 60);
    const m = Math.floor(this.minutes % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  open() {
    if (this.isOpen || this.dayOver) return;
    this.isOpen = true;
    this._emitStatus();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this._emitStatus();
  }

  toggle() {
    this.isOpen ? this.close() : this.open();
  }

  /** Empieza el día siguiente (solo cuando el actual terminó). */
  startNextDay() {
    if (!this.dayOver) return;
    this.day += 1;
    this.minutes = DAY_CONFIG.openHour * 60;
    this.dayOver = false;
    this._applyLighting();
    this.events.emit('day:start', { day: this.day });
    this._emitTime();
    this._emitStatus();
  }

  /** Vuelve a aplicar luz y avisa a la interfaz (tras cargar una partida). */
  refresh() {
    this._lastMinute = Math.floor(this.minutes);
    this._applyLighting();
    this._emitTime();
    this._emitStatus();
  }

  /** Detiene el reloj mientras haya algún motivo activo (tutorial, ventanas que lo pidan). */
  pause(reason, on = true) {
    if (on) this._pauses.add(reason);
    else this._pauses.delete(reason);
  }

  get paused() {
    return this._pauses.size > 0;
  }

  /**
   * Adelanta el reloj de golpe (castigo de "Reponer toda la tienda"). En ese rato no entra nadie.
   * Si pasa de la hora de cierre, el día termina. Devuelve los minutos que de verdad avanzó.
   */
  skip(minutes) {
    if (this.dayOver) return 0;
    const close = DAY_CONFIG.closeHour * 60;
    const before = this.minutes;
    this.minutes = Math.min(close, this.minutes + minutes);
    if (this.minutes >= close) {
      this.isOpen = false;
      this.dayOver = true;
    }
    this._lastMinute = Math.floor(this.minutes);
    this._applyLighting();
    this._emitTime();
    this._emitStatus();
    this.events.emit('day:skipped', { minutes: this.minutes - before });
    return this.minutes - before;
  }

  cycleSpeed() {
    this.speedIndex = (this.speedIndex + 1) % DAY_CONFIG.speeds.length;
    this.events.emit('day:speed', this.speed);
  }

  update(dt) {
    if (this.dayOver || this.paused) return;
    this.minutes += dt * DAY_CONFIG.gameMinutesPerSecond * this.speed;
    const close = DAY_CONFIG.closeHour * 60;
    if (this.minutes >= close) {
      this.minutes = close;
      this.isOpen = false;
      this.dayOver = true;
      this._emitStatus();
    }
    if (Math.floor(this.minutes) !== this._lastMinute) {
      this._lastMinute = Math.floor(this.minutes);
      this._applyLighting();
      this._emitTime();
    }
  }

  _emitTime() {
    this.events.emit('day:time', { day: this.day, minutes: this.minutes, label: this.label });
  }

  _emitStatus() {
    this.events.emit('market:status', { isOpen: this.isOpen, dayOver: this.dayOver, day: this.day });
  }

  /** Interpola la iluminación entre las claves de LIGHT_KEYS. */
  _applyLighting() {
    const h = this.hour;
    let i = LIGHT_KEYS.findIndex((k) => k[0] > h);
    if (i === -1) i = LIGHT_KEYS.length - 1;
    const a = LIGHT_KEYS[Math.max(0, i - 1)];
    const b = LIGHT_KEYS[i];
    const t = a === b ? 0 : THREE.MathUtils.clamp((h - a[0]) / (b[0] - a[0]), 0, 1);

    const { sun, hemi } = this.lighting;
    sun.color.copy(_c1.setHex(a[1]).lerp(_c2.setHex(b[1]), t));
    sun.intensity = THREE.MathUtils.lerp(a[2], b[2], t);
    hemi.intensity = THREE.MathUtils.lerp(a[3], b[3], t);
    const sky = _c1.setHex(a[4]).lerp(_c2.setHex(b[4]), t);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);

    // Las lámparas de la tienda se encienden al atardecer (18:30 → 21:00 a todo).
    const night = THREE.MathUtils.clamp((h - 18.5) / 2.5, 0, 1);
    if (night !== this.night) {
      this.night = night;
      this.lighting.setNight?.(night);
      this.events.emit('day:light', { night });
    }

    // El sol recorre el cielo de este (x+) a oeste (x−) a lo largo del día.
    const p = THREE.MathUtils.clamp((h - 6) / 15, 0, 1); // 6:00 → 21:00
    const angle = p * Math.PI;
    sun.position.set(Math.cos(angle) * 18, 8 + Math.sin(angle) * 16, 14);
    this.weather?.apply(this); // Etapa 25: el clima oscurece el día (world/Weather.js)
  }

  /**
   * Amanecer para la cinemática de "Empezar día" (Etapa 16): k = 0 es la noche del cierre (22:00)
   * y k = 1 la mañana de apertura. El sol sale por el este y la luna y las estrellas se apagan.
   */
  sunrise(k) {
    const a = LIGHT_KEYS[LIGHT_KEYS.length - 1];
    const b = LIGHT_KEYS[0];
    const t = THREE.MathUtils.smoothstep(k, 0.15, 1);
    const { sun, hemi } = this.lighting;
    sun.color.copy(_c1.setHex(a[1]).lerp(_c2.setHex(b[1]), t));
    sun.intensity = THREE.MathUtils.lerp(a[2], b[2], t);
    hemi.intensity = THREE.MathUtils.lerp(a[3], b[3], t);
    const sky = _c1.setHex(a[4]).lerp(_c2.setHex(b[4]), t);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    const night = 1 - THREE.MathUtils.smoothstep(k, 0.05, 0.75);
    this.night = night;
    this.lighting.setNight?.(night);
    this.events.emit('day:light', { night });
    const angle = THREE.MathUtils.lerp(-0.35, 0.42, k); // de bajo el horizonte a las 8:00
    sun.position.set(Math.cos(angle) * 18, 8 + Math.sin(angle) * 16, 14);
    this.weather?.apply(this); // Etapa 25: el clima oscurece el día (world/Weather.js)
  }
}
