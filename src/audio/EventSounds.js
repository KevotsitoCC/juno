import { SFX, audio, sfxOutput } from './sfx.js';
import { STORE } from '../building/storeConfig.js';

/**
 * Sonidos que responden a lo que pasa en el juego (pedido del equipo, 2026-12-16). Como WorldSounds, no toca la
 * lógica de nadie: escucha eventos y mira el estado cada frame. Los archivos los carga Music (SAMPLES).
 *
 *  - Venta cobrada:              "¡ka-ching!" de caja registradora (dos versiones, al azar).
 *  - Cliente cruza la puerta:    campanita de tienda (al entrar y al salir). La de cuando entras TÚ sigue igual.
 *  - Colocar / guardar mueble:   "pop" suave (sintetizado), solo en el Plano.
 *  - Aparece un charco:          "splash"; y mientras haya basura, zumbido de moscas cerca de ella.
 *  - Se acaba el día (cierre):   campanada de reloj, "ya es la hora".
 *  - Caja que cae del camión:    golpe de caja de cartón (evento supplier:landed).
 * El motor, los frenos y el arranque del camión están en world/DeliveryTruck.js.
 *
 * Volumen según dónde estás: lo de afuera se oye apagado adentro y al revés (muffle).
 */
const LEVEL = {
  sale: 0.32,
  door: 0.3,
  splash: 0.32,
  flies: 0.05, // máximo, con la cámara encima de la basura
  chime: 0.5,
  box: 0.42,
  rooster: 0.26,
  pc: 0.22,
};
const DOOR_Z = STORE.depth / 2; // línea de la puerta (frente de la tienda)
const FLIES_HEAR = 7; // m: más lejos ya no se oyen las moscas
const BOX_HEAR = 30;

export class EventSounds {
  constructor(game) {
    this.game = game;
    this._side = new Map(); // cliente → ¿estaba afuera?
    this._trash = { pieces: 0, spills: 0 };
    this._flies = null; // { src, gain }
    this._popT = 0;
    const ev = game.events;
    const music = () => game.music;

    ev.on('checkout:sale', () => {
      music()?.play(Math.random() < 0.5 ? 'sale_kaching' : 'sale_purchase', { gain: LEVEL.sale * this._indoors(1, 0.25) });
    });

    // Muebles: solo cuando el jugador acomoda en el Plano (al cargar la partida también se agregan muebles).
    const pop = (up) => {
      if (game.views?.current?.id !== 'manage' || this._popT > 0) return;
      this._popT = 0.08;
      SFX.softPop(up);
    };
    ev.on('furniture:added', () => pop(true));
    ev.on('build:moved', () => pop(true));
    ev.on('furniture:removed', () => pop(false));

    // Charcos nuevos: "splash" (la basura seca no salpica).
    ev.on('trash:changed', () => {
      const t = game.trash;
      const spills = t.spills.length;
      if (spills > this._trash.spills && !this._loading) {
        const s = t.spills[t.spills.length - 1];
        const { gain, pan, muffle } = this._at(s.mesh.position, 14);
        if (gain > 0) music()?.play('splash', { gain: LEVEL.splash * gain, pan, muffle, rate: 0.9 + Math.random() * 0.2 });
      }
      this._trash = { pieces: t.pieces.length, spills };
    });

    // Cierre: la campanada del reloj cuando se acaba el día.
    this._dayOver = false;
    ev.on('market:status', ({ dayOver }) => {
      if (dayOver && !this._dayOver) music()?.play('clock_chime', { gain: LEVEL.chime });
      this._dayOver = !!dayOver;
    });
    ev.on('day:start', () => {
      this._dayOver = false;
      // Amanece: canta el gallo del barrio (lejos; adentro se oye apagado). No al cargar la partida.
      if (this._loading > 0) return;
      const inside = this.game.views?.current?.id !== 'market';
      music()?.play('rooster', { gain: inside ? 0.12 : LEVEL.rooster, pan: -0.35, muffle: inside, delay: 0.6 });
    });

    // Cliente molesto (no le gustó algo o está muy caro): "mm-mm" grave, máximo uno cada 1.2 s.
    this._grumbleAt = 0;
    const grumble = () => {
      const now = performance.now();
      if (now - this._grumbleAt < 1200 || this.game.views?.current?.id === 'market') return;
      this._grumbleAt = now;
      SFX.grumble();
    };
    ev.on('customer:dislike', grumble);
    ev.on('customer:tooExpensive', grumble);

    // La computadora prende con su melodía de arranque.
    ev.on('computer:open', () => music()?.play('pc_startup', { gain: LEVEL.pc, delay: 0.15 }));

    // Cajas que caen del camión a la banqueta.
    ev.on('supplier:landed', ({ position }) => {
      const { gain, pan, muffle } = this._at(position, BOX_HEAR);
      if (gain > 0) music()?.play('box_drop', { gain: LEVEL.box * gain, pan, muffle, rate: 0.92 + Math.random() * 0.16 });
    });

    // Al cargar una partida no suena nada de lo que "aparece".
    this._loading = true;
    setTimeout(() => {
      this._loading = false;
      this._dayOver = !!game.dayCycle?.dayOver;
      this._trash = { pieces: game.trash?.pieces.length ?? 0, spills: game.trash?.spills.length ?? 0 };
    }, 1500);
  }

  /** ¿Estás adentro? (en Mercado estás en la banqueta de enfrente). */
  _inside() {
    return this.game.views?.current?.id !== 'market';
  }

  _indoors(inside, outside) {
    return this._inside() ? inside : outside;
  }

  /** Volumen (0…1), lado y filtro para un sonido en un punto del mundo. */
  _at(pos, hear) {
    const cam = this.game.cameraRig?.camera;
    if (!cam) return { gain: 1, pan: 0, muffle: false };
    const dist = cam.position.distanceTo(pos);
    const gain = Math.max(0, 1 - dist / hear) ** 1.2;
    const local = cam.worldToLocal(pos.clone());
    const pan = Math.max(-0.8, Math.min(0.8, local.x / 8));
    const outdoors = pos.z > DOOR_Z + 0.2;
    return { gain, pan, muffle: outdoors === this._inside() };
  }

  update(dt) {
    this._popT = Math.max(0, this._popT - dt);
    this._doorBell();
    this._fliesUpdate(dt);
    this._steps();
  }

  /**
   * Pasos de los clientes adentro de la tienda: un golpecito suave cada ~0.55 m que caminan, más fuerte
   * entre más cerca de la cámara. Desde la calle (vista del mercado) no se oyen.
   */
  _steps() {
    const list = this.game.customers?.customers ?? [];
    if (!this._stepPos) this._stepPos = new WeakMap();
    const quiet = this.game.views?.current?.id === 'market';
    const cam = this.game.cameraRig.camera.position;
    let played = 0;
    for (const c of list) {
      const p = c.position;
      if (!p) continue;
      const st = this._stepPos.get(c);
      if (!st) { this._stepPos.set(c, { x: p.x, z: p.z, acc: 0 }); continue; }
      st.acc += Math.hypot(p.x - st.x, p.z - st.z);
      st.x = p.x; st.z = p.z;
      if (st.acc < 0.55) continue;
      st.acc = 0;
      const inside = Math.abs(p.x) < STORE.width / 2 && Math.abs(p.z) < STORE.depth / 2;
      if (quiet || !inside || played) continue;
      const g = Math.max(0, 1 - cam.distanceTo(p) / 9) ** 1.5;
      if (g > 0.05) { SFX.step(0.03 * g * (0.85 + Math.random() * 0.3)); played++; }
    }
  }

  /** Campanita cuando un cliente cruza la puerta (entra o sale). */
  _doorBell() {
    const list = this.game.customers?.customers ?? [];
    const seen = new Set();
    for (const c of list) {
      const p = c.position;
      if (!p) continue;
      seen.add(c);
      const outside = p.z > DOOR_Z;
      const was = this._side.get(c);
      this._side.set(c, outside);
      if (was === undefined || was === outside || Math.abs(p.x - STORE.door.x) > STORE.door.w) continue;
      const { pan } = this._at(p, 30);
      this.game.music?.play('door_bell', { gain: LEVEL.door * this._indoors(1, 0.35), pan, muffle: !this._inside() });
    }
    for (const c of this._side.keys()) if (!seen.has(c)) this._side.delete(c);
  }

  /** Zumbido de moscas: suena mientras haya basura, más fuerte entre más cerca estés de ella. */
  _fliesUpdate(dt) {
    const t = this.game.trash;
    const cam = this.game.cameraRig?.camera;
    const items = t ? [...t.pieces, ...t.spills.map((s) => s.mesh)] : [];
    let target = 0;
    let pan = 0;
    if (cam && items.length && this.game.views?.current?.id !== 'market') {
      let best = Infinity;
      let near = null;
      for (const o of items) {
        const d = cam.position.distanceTo(o.position);
        if (d < best) {
          best = d;
          near = o;
        }
      }
      const many = Math.min(1, 0.5 + items.length * 0.15);
      target = LEVEL.flies * many * Math.max(0, 1 - best / FLIES_HEAR) ** 1.5;
      pan = Math.max(-0.7, Math.min(0.7, cam.worldToLocal(near.position.clone()).x / 4));
    }
    if (!target && !this._flies) return;
    if (!this._flies && !this._startFlies()) return;
    const ctx = this._flies.ctx;
    this._flies.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.6); // entra despacio, después del splash
    this._flies.pan?.pan.setTargetAtTime(pan, ctx.currentTime, 0.3);
  }

  _startFlies() {
    const buf = this.game.music?.buffer('flies_loop');
    const ctx = audio();
    const out = sfxOutput();
    if (!buf || !ctx || !out) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner?.() ?? null;
    let node = src.connect(gain);
    if (pan) node = node.connect(pan);
    node.connect(out);
    src.start(0, Math.random() * buf.duration);
    this._flies = { src, gain, pan, ctx };
    return true;
  }
}
