import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { WEATHER_CONFIG as CFG } from '../data/gameConfig.js';

/**
 * Etapa 25 (lista del equipo 2026-12-17): clima y apagones.
 *
 * CLIMA (se elige al empezar cada día; el día 1 siempre es soleado):
 *  - Soleado: llegan un poco más de clientes.
 *  - Nublado: luz más gris; todo normal.
 *  - Lluvia: gotas (una sola malla de líneas que sigue a la cámara, barata), luz más oscura y cielo gris.
 *    Llegan menos clientes pero piden más café y sopas; entra lodo (más basura) y las ventanas se ensucian más.
 *  Por la mañana un aviso dice cómo viene el día y qué cambia (lección: la demanda cambia con el clima).
 *  En el reloj sale el iconito del clima.
 *
 * APAGÓN (desde CFG.outage.fromDay, a veces, por la tarde): se va la luz un rato.
 *  - Lámparas de la tienda apagadas; no prenden la compu, el microondas ni la cafetera. Se cobra igual (efectivo).
 *  - Con la PLANTA DE LUZ (aparato de MueblesYa) arranca sola y no pasa nada.
 *
 * Gancho: DayCycle._applyLighting llama a weather.apply() al final para oscurecer la luz según el clima.
 */
const KINDS = {
  soleado: { icon: '☀️', label: 'Soleado', sun: 1, hemi: 1, sky: 0, spawn: 0.9, prep: 1, mud: 1, tip: 'Día soleado: llegan más clientes.' },
  nublado: { icon: '☁️', label: 'Nublado', sun: 0.65, hemi: 0.85, sky: 0.35, spawn: 1, prep: 1.2, mud: 1, tip: 'Día nublado: todo normal, un poco más de café.' },
  lluvia: { icon: '🌧️', label: 'Lluvia', sun: 0.35, hemi: 0.7, sky: 0.6, spawn: 1.35, prep: 1.9, mud: 1.5, tip: 'Hoy llueve: llegan menos clientes, pero piden más café y sopas. Entra lodo: más basura.' },
};
const GREY = new THREE.Color(0x7d8794);
const DROPS = 1800;
const BOX = { w: 26, h: 14, d: 22 };
const _fwd = new THREE.Vector3();

export class Weather {
  constructor(game) {
    this.game = game;
    this.kind = 'soleado';
    this.power = true; // false = apagón
    this.outageAt = null;
    this.outageLeft = 0;
    this._t = 0;

    this._buildRain();
    this.chip = document.createElement('span');
    this.chip.className = 'hud-weather';
    const day = document.querySelector('.hud-clock-day');
    day?.parentElement?.insertBefore(this.chip, day.nextSibling);
    this._renderChip();

    game.dayCycle.weather = this;
    game.events.on('day:start', ({ day }) => this._newDay(day));
  }

  get cfg() {
    return KINDS[this.kind] ?? KINDS.soleado;
  }

  get spawnFactor() {
    return this.cfg.spawn;
  }

  get prepFactor() {
    return this.cfg.prep;
  }

  get mudFactor() {
    return this.cfg.mud;
  }

  _newDay(day) {
    this._endOutage(true);
    if (day <= 1) this.kind = 'soleado';
    else {
      const r = Math.random();
      this.kind = r < CFG.rain ? 'lluvia' : r < CFG.rain + CFG.cloudy ? 'nublado' : 'soleado';
    }
    this.outageAt = day >= CFG.outage.fromDay && Math.random() < CFG.outage.chance ? rand(...CFG.outage.hours) : null;
    this._dirtied = false;
    this._sync();
    setTimeout(() => this.game.hud?.notices?.toast(`${this.cfg.icon} ${this.cfg.tip}`), 1800);
    this.game.events.emit('weather:changed', { kind: this.kind });
  }

  /** Aplica el clima actual a todo lo que depende de él: reloj, cielo, nubes, sonido y charcos. */
  _sync() {
    const rain = this.kind === 'lluvia';
    this._renderChip();
    const sky = this.game.sky;
    if (sky) {
      sky.weatherGrey = this.cfg.sky;
      sky.setStorm?.(rain || this.kind === 'nublado');
    }
    this.game.music?.setRain?.(rain ? 1 : 0);
    this._wantPuddles = rain; // se crean en update(): al cargar la partida el mundo aún no termina de armarse
    if (this.puddles) {
      this.puddles.visible = rain;
      this._wet = 0;
    }
    this.game.dayCycle._applyLighting?.();
  }

  /**
   * Feedback 2026-12-18: charcos en la banqueta y en la calle cuando llueve. Se crean una vez (discos aplanados con
   * un material oscuro y brillante que refleja el cielo) y van apareciendo poco a poco mientras sigue lloviendo.
   */
  _makePuddles() {
    if (this.puddles) return;
    const group = new THREE.Group();
    group.name = 'puddles';
    this.puddleMat = new THREE.MeshStandardMaterial({ color: 0x5d6f82, metalness: 0.7, roughness: 0.08, transparent: true, opacity: 0, depthWrite: false });
    const ray = new THREE.Raycaster();
    ray.camera = this.game.cameraRig.camera; // los sprites (letreros, marcas) lo necesitan
    const down = new THREE.Vector3(0, -1, 0);
    const world = this.game.world.scene ?? this.game.world;
    const spots = [];
    for (let i = 0; i < 26; i++) {
      const street = i % 2 === 0;
      spots.push([-18 + Math.random() * 36, street ? 10.2 + Math.random() * 4.5 : 7.4 + Math.random() * 1.8]);
    }
    for (const [x, z] of spots) {
      ray.set(new THREE.Vector3(x, 6, z), down);
      const hit = ray.intersectObject(world, true).find((h) => h.face && Math.abs(h.face.normal.y) > 0.9 && h.object.visible && !h.object.material?.transparent);
      if (!hit || hit.point.y > 0.6) continue;
      const geo = new THREE.CircleGeometry(1, 14);
      geo.rotateX(-Math.PI / 2);
      const p = new THREE.Mesh(geo, this.puddleMat);
      p.scale.set(0.5 + Math.random() * 0.9, 1, 0.3 + Math.random() * 0.5);
      p.rotation.y = Math.random() * Math.PI;
      p.position.set(x, hit.point.y + 0.012, z);
      p.renderOrder = 2;
      p.raycast = () => {};
      group.add(p);
    }
    this.game.world.add(group);
    this.puddles = group;
    this._wet = 0;
  }

  /** Lo llama DayCycle al final de _applyLighting / sunrise: el clima oscurece el día. */
  apply(dc) {
    const c = this.cfg;
    const { sun, hemi } = dc.lighting;
    sun.intensity *= c.sun;
    hemi.intensity *= c.hemi;
    if (c.sky) {
      dc.scene.background.lerp(GREY, c.sky * (1 - Math.min(1, dc.night ?? 0) * 0.6));
      dc.scene.fog.color.copy(dc.scene.background);
    }
  }

  // ------------------------------------------------------------------ Lluvia

  _buildRain() {
    const pos = new Float32Array(DROPS * 6);
    for (let i = 0; i < DROPS; i++) {
      const x = (Math.random() - 0.5) * BOX.w;
      const y = Math.random() * BOX.h;
      const z = (Math.random() - 0.5) * BOX.d;
      pos.set([x, y, z, x + 0.04, y - 0.6, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xd8e6f5, transparent: true, opacity: 0.75, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 4;
    this.rain.raycast = () => {};
    this.game.world.add(this.rain);
  }

  _updateRain(dt) {
    const on = this.kind === 'lluvia' && !this.game.computer?.isOpen;
    this.rain.visible = on;
    if (!on) return;
    // Cae en un bloque que sigue a la cámara (no se mueven los vértices: se mueve la malla y se repite).
    // El bloque va un poco adelante de la cámara (lo de atrás no se ve).
    const camera = this.game.cameraRig.camera;
    camera.getWorldDirection(_fwd).setY(0).normalize();
    const cx = camera.position.x + _fwd.x * BOX.d * 0.45;
    const cz = camera.position.z + _fwd.z * BOX.d * 0.45;
    this._fall = ((this._fall ?? 0) + dt * 16) % 4;
    this.rain.position.set(Math.round(cx / 4) * 4, camera.position.y - BOX.h / 2 - this._fall + 4, Math.round(cz / 4) * 4);
    // Adentro de la tienda (vista de cajero) no llueve: solo afuera, por la ventana.
    const view = this.game.views.current?.id;
    this.rain.visible = view === 'market' || view === 'manage';
  }

  // ------------------------------------------------------------------ Apagón

  _startOutage() {
    const g = this.game;
    this.power = false;
    this.outageLeft = rand(...CFG.outage.minutes);
    this._applyPower();
    SFX.error();
    if (g.computer?.isOpen) g.computer.close?.();
    g.hud?.notices?.toast('¡Se fue la luz! No prenden la compu, el microondas ni la cafetera. Cobra en efectivo mientras regresa.');
    g.events.emit('power:changed', { on: false });
  }

  _endOutage(silent = false) {
    this.outageLeft = 0;
    if (this.power) return;
    this.power = true;
    this._applyPower();
    if (!silent) {
      SFX.sparkle();
      this.game.hud?.notices?.toast('¡Regresó la luz!');
    }
    this.game.events.emit('power:changed', { on: true });
  }

  _applyPower() {
    const g = this.game;
    const l = g.world.lighting;
    l.powerOff = !this.power;
    l.setNight(l.night);
    g.store.powerOff = !this.power;
    g.store.setNight(Math.max(0, g.dayCycle.night));
    g.checkout.powerOff = !this.power; // la caja no escanea: se cobra a mano (ui/ManualPrice.js)
  }

  /** ¿Hay luz? Si no, avisa (para la compu, el microondas y la cafetera). */
  requirePower(what = 'Eso') {
    if (this.power) return true;
    SFX.error();
    this.game.hud?.notices?.toast(`${what} no funciona sin luz. Espera a que regrese.`);
    return false;
  }

  // ------------------------------------------------------------------ Bucle

  update(dt) {
    this._updateRain(dt);
    if (this._wantPuddles && !this.puddles) {
      try {
        this._makePuddles();
      } catch (err) {
        console.warn('Charcos:', err);
        this._wantPuddles = false;
      }
    }
    if (this.puddles?.visible && this._wet < 1) {
      this._wet = Math.min(1, this._wet + dt * 0.03); // los charcos se forman poco a poco (~30 s)
      this.puddleMat.opacity = 0.75 * this._wet;
    }
    const dc = this.game.dayCycle;
    if (dc.isOpen && this.outageAt != null && dc.hour >= this.outageAt) {
      this.outageAt = null;
      this._startOutage();
    }
    if (!this.power) {
      this.outageLeft -= dt * dc.speed * 2; // minutos de juego (2 por segundo a x1)
      if (this.outageLeft <= 0 || !dc.isOpen) this._endOutage();
    }
    // La lluvia ensucia más las ventanas (una vez a mediodía).
    if (this.kind === 'lluvia' && !this._dirtied && dc.hour >= 14 && this.game.windows) {
      this._dirtied = true;
      for (const p of this.game.windows.panes) {
        this.game.windows._layer(p);
        p.tex.needsUpdate = true;
        this.game.windows._measure(p);
      }
    }
  }

  _renderChip() {
    this.chip.textContent = this.cfg.icon;
    this.chip.title = this.cfg.label;
  }

  serialize() {
    return { kind: this.kind };
  }

  load(data = {}) {
    if (KINDS[data.kind]) this.kind = data.kind;
    this._sync();
  }
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}
