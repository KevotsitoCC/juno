import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { createCoffeeCup } from './cashierProps.js';
import { crisp } from '../core/crisp.js';

const DOOR_OPEN = -1.75; // rad: la puerta del microondas gira hacia afuera
const DOOR_TIME = 0.22;
const SLIDE_TIME = 0.3;
const STEAM_COUNT = 14;
const LIGHT_IDLE = 0xd23c2c;
const LIGHT_BUSY = 0xf6c344;
const LIGHT_READY = 0x5fd17a;

const _v = new THREE.Vector3();
const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * Animaciones del mueble de preparación (detrás del cajero). Solo es lo visual;
 * los tiempos y el estado de cada pedido los lleva Checkout.
 *
 *  - Microondas: se abre la puerta, entra el calentable, se cierra, el plato gira,
 *    el interior se ilumina y la pantalla cuenta los segundos. Al terminar: "¡Ding!" y "LISTO".
 *  - Cafetera y garrafón: aparece el vaso, cae el chorro, sale vapor y la luz parpadea.
 *  - Al quedar listo, el jugador hace clic otra vez para sacarlo (take): vuela al mostrador.
 *
 * Usa las piezas que deja createBackCounter() en userData.prep.
 */
export class PrepStation {
  constructor(backCounter) {
    this.root = backCounter;
    this.parts = backCounter.userData.prep;
    this.devices = {}; // device → { phase, t, total, item, ... }
    this._time = 0;
    this._drawDisplay('', false);

    // Vapor: nubecitas suaves reutilizadas (cada una con su material para desvanecerla).
    const puff = steamTexture();
    this.steam = Array.from({ length: STEAM_COUNT }, () => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      backCounter.add(m);
      return { mesh: m, life: 0, vx: 0, vz: 0 };
    });
    this._steamNext = 0;
    this.pops = [];
  }

  /** ¿Está ocupado el aparato (preparando o con algo listo dentro)? */
  busy(device) {
    return !!this.devices[device];
  }

  /** Empieza a preparar un calentable. */
  start(device, product, seconds, { shown = seconds, quality = null } = {}) {
    const item = createItem(product, device);
    const st = { phase: 'loading', t: 0, total: seconds, shown, quality, item };
    this._hoverOpen = false;
    this.devices[device] = st;
    if (device === 'microwave') {
      this.parts.microwave.plate.add(item);
      item.position.set(0, 0.01, 0.34); // empieza afuera, frente a la puerta
    } else {
      const p = this.parts[device];
      this.root.add(item);
      item.position.copy(p.slot);
      item.scale.setScalar(0.001);
    }
  }

  /** Etapa 18: la puerta del microondas se abre sola cuando le acercas algo (si está libre). */
  hoverDoor(open) {
    this._hoverOpen = open;
  }

  /** Lo que se teclea aparece en la pantallita del microondas. */
  showDisplay(text) {
    if (!this.devices.microwave) this._drawDisplay(text, true);
  }

  /** El tiempo terminó: queda listo para sacarlo. */
  ready(device) {
    const st = this.devices[device];
    if (!st) return;
    st.phase = 'ready';
    st.t = 0;
    if (device === 'microwave') {
      this.parts.microwave.inner.emissiveIntensity = 0;
      this._pop(st.quality === 'charred' || st.quality === 'burned' ? '¡Ding! (huele a quemado)' : '¡Ding!', this.parts.microwave.mouth);
    } else {
      this.parts[device].stream.visible = false;
      this._setLight(device, LIGHT_READY, 0.9);
    }
  }

  /**
   * Saca el calentable listo. Devuelve su posición en el mundo (de ahí vuela al mostrador)
   * o null si no había nada.
   */
  take(device) {
    const st = this.devices[device];
    if (!st || st.phase !== 'ready') return null;
    const from = st.item.getWorldPosition(new THREE.Vector3());
    st.item.removeFromParent();
    if (device === 'microwave') {
      // La puerta se abre un momento y se vuelve a cerrar.
      this.devices[device] = { phase: 'unloading', t: 0, item: null };
      this._drawDisplay('', false);
    } else {
      delete this.devices[device];
      this._setLight(device, LIGHT_IDLE, 0.15);
    }
    return from;
  }

  /**
   * Café: antes de sacarlo se le pone la tapa (cae con un rebote) y luego se llama done().
   * Devuelve false si no hay vaso listo.
   */
  cap(device, done) {
    const st = this.devices[device];
    const lid = st?.item?.userData.lid;
    if (!st || st.phase !== 'ready' || !lid) return false;
    st.phase = 'capping';
    st.t = 0;
    st.onCapped = done;
    lid.visible = true;
    lid.userData.y0 ??= lid.position.y;
    return true;
  }

  /** Cliente que se fue: todo vuelve a su lugar. */
  reset() {
    for (const [device, st] of Object.entries(this.devices)) {
      st.item?.removeFromParent();
      if (device !== 'microwave') {
        this.parts[device].stream.visible = false;
        this._setLight(device, LIGHT_IDLE, 0.15);
      }
    }
    this.devices = {};
    const mw = this.parts.microwave;
    mw.door.rotation.y = 0;
    mw.inner.emissiveIntensity = 0;
    mw.plate.rotation.y = 0;
    this._drawDisplay('', false);
  }

  update(dt) {
    this._time += dt;
    if (!this.devices.microwave) {
      const door = this.parts.microwave.door;
      const target = this._hoverOpen ? DOOR_OPEN * 0.8 : 0;
      door.rotation.y += (target - door.rotation.y) * Math.min(1, dt * 12);
    }
    for (const [device, st] of Object.entries(this.devices)) {
      st.t += dt;
      if (device === 'microwave') this._updateMicrowave(st, dt);
      else this._updatePour(device, st, dt);
    }
    this._updateSteam(dt);
    this._updatePops(dt);
  }

  // -------------------------------------------------------------- Microondas

  _updateMicrowave(st, dt) {
    const mw = this.parts.microwave;
    if (st.phase === 'loading') {
      // Abre (0..DOOR), mete el plato (DOOR..DOOR+SLIDE), cierra.
      const open = Math.min(1, st.t / DOOR_TIME);
      const slide = THREE.MathUtils.clamp((st.t - DOOR_TIME) / SLIDE_TIME, 0, 1);
      const close = THREE.MathUtils.clamp((st.t - DOOR_TIME - SLIDE_TIME) / DOOR_TIME, 0, 1);
      mw.door.rotation.y = DOOR_OPEN * easeOut(open) * (1 - easeOut(close));
      st.item.position.z = 0.34 * (1 - easeOut(slide));
      if (close >= 1) {
        st.phase = 'cooking';
        st.t = 0;
      }
      return;
    }
    if (st.phase === 'cooking') {
      mw.plate.rotation.y += dt * 1.6;
      mw.inner.emissiveIntensity = 0.55 + Math.sin(this._time * 18) * 0.05;
      // La pantalla cuenta lo que tecleó el jugador (más rápido que el tiempo real).
      const left = Math.max(0, Math.ceil(st.shown * (1 - st.t / st.total)));
      this._drawDisplay(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, true);
      if (st.quality === 'charred' && st.t > st.total * 0.6) this._emitSteam(this.parts.microwave.mouth, 1.2, dt); // humo
      return;
    }
    if (st.phase === 'ready') {
      // "LISTO" parpadea y sale un poco de vapor por la orilla de la puerta.
      const on = Math.floor(this._time * 3) % 2 === 0;
      this._drawDisplay(on ? 'LISTO' : '', true);
      this._emitSteam(mw.mouth, 0.6, dt);
      return;
    }
    if (st.phase === 'unloading') {
      const k = st.t / (DOOR_TIME * 2.2);
      mw.door.rotation.y = DOOR_OPEN * Math.sin(Math.min(1, k) * Math.PI);
      if (k >= 1) {
        mw.door.rotation.y = 0;
        delete this.devices.microwave;
      }
    }
  }

  _drawDisplay(text, on) {
    const { canvas, texture } = this.parts.microwave.display;
    if (this._lastDisplay === text + on) return;
    this._lastDisplay = text + on;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1b2228';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (text) {
      ctx.fillStyle = on ? '#7cf29a' : '#3c5a46';
      ctx.font = '800 26px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
    }
    texture.needsUpdate = true;
  }

  // -------------------------------------------------- Cafetera y garrafón

  _updatePour(device, st, dt) {
    const p = this.parts[device];
    if (st.phase === 'loading') {
      // El vaso aparece con un pequeño rebote.
      const k = Math.min(1, st.t / 0.18);
      st.item.scale.setScalar(Math.max(0.001, easeOut(k) * (1 + Math.sin(k * Math.PI) * 0.15)) * st.item.userData.baseScale);
      if (k >= 1) {
        st.phase = 'cooking';
        st.t = 0;
      }
      return;
    }
    if (st.phase === 'capping') {
      // La tapa baja desde arriba y rebota un poco al encajar.
      const lid = st.item.userData.lid;
      const k = Math.min(1, st.t / 0.32);
      lid.position.y = lid.userData.y0 + (1 - easeOut(k)) * 0.12 + Math.sin(k * Math.PI) * 0.006;
      if (k >= 1) {
        lid.position.y = lid.userData.y0;
        st.phase = 'ready';
        const done = st.onCapped;
        st.onCapped = null;
        done?.();
      }
      return;
    }
    if (st.phase === 'cooking') {
      // El vaso se llena poco a poco (café o agua): el disco sube de abajo hacia la boca.
      const liquid = st.item.userData.liquid;
      if (liquid) {
        const fill = Math.min(1, st.t / Math.max(0.5, st.total));
        liquid.position.y = 0.012 + fill * 0.09;
        const r = 0.8 + fill * 0.2; // el vaso es más ancho arriba
        liquid.scale.set(r, 1, r);
      }
      // El chorro baja de la boquilla al vaso y se queda cayendo.
      const len = p.stream.position.y - p.streamTo;
      p.stream.visible = true;
      p.stream.scale.y = len * Math.min(1, st.t / 0.15);
      p.stream.scale.x = p.stream.scale.z = 1 + Math.sin(this._time * 40) * 0.15;
      const blink = Math.floor(this._time * 4) % 2 === 0;
      this._setLight(device, LIGHT_BUSY, blink ? 1 : 0.2);
      this._emitSteam(_v.copy(p.slot).setY(p.streamTo), 0.9, dt);
      return;
    }
    if (st.phase === 'ready') this._emitSteam(_v.copy(p.slot).setY(p.streamTo), 0.35, dt);
  }

  _setLight(device, color, intensity) {
    const m = this.parts[device].light;
    m.color.setHex(color);
    m.emissive.setHex(color);
    m.emissiveIntensity = intensity;
  }

  // ------------------------------------------------------------------- Vapor

  /** rate: bocanadas por segundo ×10 (aprox.). */
  _emitSteam(at, rate, dt) {
    this._steamNext -= dt * rate * 10;
    while (this._steamNext <= 0) {
      this._steamNext += 1;
      const s = this.steam.find((p) => p.life <= 0);
      if (!s) return;
      s.life = 1;
      s.mesh.visible = true;
      s.mesh.position.set(at.x + (Math.random() - 0.5) * 0.06, at.y, at.z + (Math.random() - 0.5) * 0.04);
      s.vx = (Math.random() - 0.5) * 0.05;
      s.vz = (Math.random() - 0.5) * 0.05;
    }
  }

  _updateSteam(dt) {
    for (const s of this.steam) {
      if (s.life <= 0) continue;
      s.life -= dt / 1.3;
      const k = 1 - s.life;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.position.y += dt * 0.22;
      s.mesh.scale.setScalar(0.05 + k * 0.09);
      s.mesh.material.opacity = Math.max(0, Math.sin(k * Math.PI) * 0.5);
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  // -------------------------------------------------------------- "¡Ding!"

  _pop(text, at) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#2f3a45';
    ctx.strokeText(text, 96, 38);
    ctx.fillStyle = '#f6c344';
    ctx.fillText(text, 96, 38);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(crisp(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })));
    sprite.scale.set(0.32, 0.12, 1);
    sprite.position.copy(at).add(_v.set(0, 0.32, -0.1));
    sprite.renderOrder = 12;
    this.root.add(sprite);
    this.pops.push({ sprite, t: 0, y0: sprite.position.y });
  }

  _updatePops(dt) {
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt;
      const k = p.t / 1.1;
      p.sprite.position.y = p.y0 + easeOut(Math.min(1, k * 2)) * 0.1;
      p.sprite.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (k >= 1) {
        p.sprite.removeFromParent();
        p.sprite.material.map.dispose();
        p.sprite.material.dispose();
        this.pops.splice(i, 1);
      }
    }
  }
}

/** Textura de una nubecita (degradado radial), compartida por todo el vapor. */
function steamTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Modelo del calentable mientras se prepara (cabe dentro del aparato). */
function createItem(product, device) {
  const item = product.model ? Assets.createProduct(product.model) : createCoffeeCup({ lid: false });
  const size = new THREE.Box3().setFromObject(item).getSize(new THREE.Vector3());
  const limits = device === 'microwave' ? [0.28, 0.2, 0.28] : [0.12, 0.16, 0.12];
  const fit = Math.min(1.4, limits[0] / (size.x || 1), limits[1] / (size.y || 1), limits[2] / (size.z || 1));
  item.userData.baseScale = fit;
  item.scale.setScalar(fit);
  return item;
}
