import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { audio, sfxOutput } from '../audio/sfx.js';

/**
 * Camión de reparto del proveedor (pedido del equipo, 2026-12-16): "que se note que llega un camión y se vaya".
 *
 * Cada vez que llegan cajas (pedido al momento, pedido del día anterior o muebles de MueblesYa), el Supplier lo
 * llama (request). El camión entra por la derecha (vista desde la calle), frena frente a la tienda, baja las cajas a
 * la banqueta una por una (Supplier.unload) y se va por la izquierda. Si llegan más cajas mientras se va, regresa.
 *
 * Modelo: public/models/world/delivery_truck.glb (tools/blender/delivery_truck.py): truck_body + truck_wheel.
 * Sonido (archivos de Pixabay recortados con tools/blender/sfx_prep.py, cargados por Music):
 *   - Motor: loop en ralentí cuyo tono sube con la velocidad. Volumen por distancia; de qué lado según la cámara;
 *     apagado ("tras la pared") si estás adentro.
 *   - Frenos de aire al detenerse y arrancón al irse.
 * Se mueve con el tiempo real (no con la velocidad del reloj del juego), para que siempre se vea natural.
 */
const URL = `${import.meta.env.BASE_URL}models/world/delivery_truck.glb`;

const LANE_Z = 11.3; // carril del lado de la tienda (calle z 10.25…17.75)
const ROAD_Y = 0.07;
const FROM_X = 40; // entra por aquí (derecha vista desde la calle)…
const STOP_X = -1.0; // …se estaciona antes de las cajas (si se para enfrente, desde la calle las tapa)…
const TO_X = -40; // …y se va por aquí
const ARRIVE = 6.0; // s para llegar (frena al final)
const LEAVE = 5.5; // s para irse (acelera al principio)
const WHEELS = [
  [0.86, 1.55],
  [-0.86, 1.55],
  [0.86, -1.45],
  [-0.86, -1.45],
]; // (x, z) en el modelo, igual que en delivery_truck.py
const R_WHEEL = 0.42;
const HEAR = 45; // m: más lejos ya no se oye
const LEVEL = { engine: 0.32, brake: 0.3, rev: 0.4 };

const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInQuad = (t) => t * t;

export class DeliveryTruck {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'DeliveryTruck';
    this.group.visible = false;
    this.group.rotation.y = -Math.PI / 2; // el modelo mira a +Z; avanza hacia −X
    this.body = new THREE.Group(); // se inclina al frenar y arrancar
    this.group.add(this.body);
    this.wheels = [];
    this.state = 'idle'; // idle → arriving → parked → leaving
    this.t = 0;
    this.again = false;
    this.speed = 0;
    this._x = FROM_X;
    this._ready = null;
    this._engine = null;
    this.lights = [];
    game.world.add(this.group);
  }

  _load() {
    this._ready ??= new GLTFLoader()
      .loadAsync(URL)
      .then((gltf) => {
        const body = gltf.scene.getObjectByName('truck_body');
        const wheel = gltf.scene.getObjectByName('truck_wheel');
        body.position.set(0, 0, 0);
        this.body.add(body);
        for (const [x, z] of WHEELS) {
          const spin = new THREE.Group(); // gira sobre el eje (X del modelo)
          spin.position.set(x, R_WHEEL, z);
          const w = wheel.clone();
          w.position.set(0, 0, 0);
          w.rotation.set(0, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2); // el rin hacia afuera
          spin.add(w);
          this.group.add(spin);
          this.wheels.push(spin);
        }
        this.group.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (/light/i.test(m.name)) this.lights.push(m); // faros y calaveras
        });
        return true;
      })
      .catch((err) => {
        console.warn('[DeliveryTruck] No cargó el modelo; las cajas llegan sin camión.', err);
        return false;
      });
    return this._ready;
  }

  /** Hay cajas por entregar. Devuelve true si el camión las trae (si no, el Supplier las deja como antes). */
  request() {
    if (this._failed) return false;
    if (this.state === 'idle') this._start();
    else if (this.state === 'leaving') this.again = true; // ya se iba: da otra vuelta
    // arriving/parked: se suben a este mismo viaje
    return true;
  }

  async _start() {
    this.state = 'loading';
    if (!(await this._load())) {
      this._failed = true;
      this.state = 'idle';
      this.game.supplier.unload(new THREE.Vector3(STOP_X, 2, LANE_Z)); // que no se queden escondidas
      return;
    }
    this.state = 'arriving';
    this.t = 0;
    this._x = FROM_X;
    this.group.visible = true;
    this._engineOn();
  }

  update(dt) {
    if (this.state === 'idle' || this.state === 'loading') return;
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const prevX = this._x;
    let pitch = 0;

    if (this.state === 'arriving') {
      const k = Math.min(1, this.t / ARRIVE);
      this._x = FROM_X + (STOP_X - FROM_X) * easeOutCubic(k);
      pitch = k > 0.6 ? -0.025 * Math.sin(((k - 0.6) / 0.4) * Math.PI) : 0; // se va de nariz al frenar
      if (!this._braked && k > 0.82) {
        this._braked = true;
        this._oneShot('truck_brake', LEVEL.brake);
      }
      if (k >= 1) {
        this.state = 'parked';
        this.t = 0;
        this._braked = false;
        const bed = new THREE.Vector3(STOP_X + 2.7, 1.4, LANE_Z - 0.4); // puertas de atrás (el camión va hacia −X)
        this._unloadFor = 0.9 + this.game.supplier.unload(bed) * 0.32 + 0.6;
      }
    } else if (this.state === 'parked') {
      pitch = Math.sin(this.t * 30) * 0.002; // tiembla en ralentí
      if (this.t >= this._unloadFor) {
        this.state = 'leaving';
        this.t = 0;
        this._oneShot('truck_rev', LEVEL.rev);
      }
    } else if (this.state === 'leaving') {
      const k = Math.min(1, this.t / LEAVE);
      this._x = STOP_X + (TO_X - STOP_X) * easeInQuad(k);
      pitch = k < 0.35 ? 0.02 * Math.sin((k / 0.35) * Math.PI) : 0; // se levanta de nariz al arrancar
      if (k >= 1) return this._finish();
    }

    this.speed = Math.abs(this._x - prevX) / Math.max(dt, 1e-4);
    this.group.position.set(this._x, ROAD_Y, LANE_Z);
    this.body.rotation.x = pitch;
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / R_WHEEL;
    const night = this.game.dayCycle?.night ?? 0;
    for (const m of this.lights) m.emissiveIntensity = 0.35 + night * 2.2; // faros prendidos de noche
    this._engineUpdate();
  }

  _finish() {
    this.group.visible = false;
    this.state = 'idle';
    this.speed = 0;
    this._engineOff();
    if (this.again || this.game.supplier.crates.some((c) => c.object.userData.onTruck)) {
      this.again = false;
      this._start();
    }
  }

  // ------------------------------------------------------------------ Sonido

  /** Volumen (0…1), lado y si suena "tras la pared" según dónde está la cámara. */
  _mix() {
    const cam = this.game.cameraRig?.camera;
    if (!cam) return { gain: 0, pan: 0, muffle: false };
    const pos = this.group.position;
    const dist = cam.position.distanceTo(pos);
    const gain = Math.max(0, 1 - dist / HEAR) ** 1.3;
    const pan = Math.max(-0.85, Math.min(0.85, cam.worldToLocal(pos.clone()).x / 12));
    const inside = this.game.views?.current?.id !== 'market';
    return { gain: gain * (inside ? 0.4 : 1), pan, muffle: inside };
  }

  _oneShot(name, level) {
    const { gain, pan, muffle } = this._mix();
    if (gain > 0.01) this.game.music?.play(name, { gain: level * gain, pan, muffle });
  }

  _engineOn() {
    const buf = this.game.music?.buffer('truck_idle_loop');
    const ctx = audio();
    const out = sfxOutput();
    if (!buf || !ctx || !out || this._engine) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 20000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner?.() ?? null;
    let node = src.connect(filter).connect(gain);
    if (pan) node = node.connect(pan);
    node.connect(out);
    src.start(0, Math.random() * buf.duration);
    this._engine = { ctx, src, filter, gain, pan };
  }

  _engineUpdate() {
    const e = this._engine;
    if (!e) return this._engineOn();
    const { gain, pan, muffle } = this._mix();
    const t = e.ctx.currentTime;
    const rev = Math.min(1, this.speed / 9); // 0 en ralentí … 1 a toda velocidad
    e.src.playbackRate.setTargetAtTime(0.8 + rev * 0.55, t, 0.15);
    e.gain.gain.setTargetAtTime(LEVEL.engine * gain * (0.75 + rev * 0.35), t, 0.12);
    e.filter.frequency.setTargetAtTime(muffle ? 650 : 20000, t, 0.2);
    e.pan?.pan.setTargetAtTime(pan, t, 0.1);
  }

  _engineOff() {
    const e = this._engine;
    if (!e) return;
    this._engine = null;
    e.gain.gain.setTargetAtTime(0, e.ctx.currentTime, 0.2);
    setTimeout(() => e.src.stop(), 1200);
  }
}
