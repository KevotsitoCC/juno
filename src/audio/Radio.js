import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { crisp } from '../core/crisp.js';
import { RadioPanel } from '../ui/RadioPanel.js';

/**
 * Radio de la compu (feedback 2026-12-17): "una radio al lado de la compu y que de ahí puedan apagarlo".
 *
 * - Va sobre el escritorio, a la derecha del monitor (pieza `desk_radio` del kit; vaso de lápices a la izquierda).
 * - Clic → RadioPanel: prender/apagar, cambiar de canción, volumen y "Tu música" (YouTube o Spotify).
 * - Prendida, la radio rebota un poquito al ritmo, se le prende la lucecita y le salen notitas.
 *
 * El estado vive en Settings (radio, radioVolume, radioLink) y Music.js lo obedece (bus de la música).
 *
 * Tu música (recursos externos aprobados por el equipo): solo si pegas un link se carga la API de
 * YouTube (www.youtube.com/iframe_api) o la de Spotify (open.spotify.com/embed/iframe-api/v1).
 * Las reglas de los dos piden que el reproductor se vea, así que no se esconde: va en una ventanita abajo a la
 * izquierda que se PLIEGA sola a una pestañita (♪) cuando empieza a sonar; un clic la despliega.
 * Spotify: sin sesión iniciada en ese navegador solo suenan 30 s por canción, y su volumen no se controla
 * desde la radio (solo play / pausa / siguiente).
 */
const SPOT = { x: 0.3, y: 0.95, z: -0.1, rotY: -0.15 }; // en el cuerpo del escritorio (sobre la cubierta)
const BEAT = 1.7; // rebotes por segundo
const YT_API = 'https://www.youtube.com/iframe_api';
const SPOTIFY_API = 'https://open.spotify.com/embed/iframe-api/v1';
const FOLD_AFTER = 3; // s sonando antes de plegarse solo

export class Radio {
  constructor(game, root) {
    this.game = game;
    this.settings = game.settings;
    this.group = null;
    this._t = 0;
    this._noteT = 0;
    this.notes = [];
    this.player = null; // YT.Player
    this.spotify = null; // controlador del embed de Spotify
    this._spotifyPaused = true;
    this._spotifyStarted = false;
    this._for = ''; // link con el que se armó el reproductor
    this._foldT = 0;
    this._autoFolded = false;
    this.dock = document.createElement('div');
    this.dock.className = 'radio-yt';
    this.dock.hidden = true;
    this.dock.innerHTML = `
      <div class="radio-yt-bar">
        <button type="button" class="radio-yt-fold" data-fold title="Plegar / desplegar">♪ <span data-src>Tu música</span> <i>▾</i></button>
        <button type="button" data-yt-off title="Volver a la música del juego">✕</button>
      </div>
      <div class="radio-yt-frame"></div>`;
    root.appendChild(this.dock);
    this.dock.querySelector('[data-yt-off]').addEventListener('click', () => this.setLink(''));
    this.dock.querySelector('[data-fold]').addEventListener('click', () => this.fold(!this.dock.classList.contains('is-folded')));
    this.panel = new RadioPanel(game, this, root);

    game.events.on('settings:changed', ({ key }) => {
      if (key === 'radio' || key === 'radioVolume') this._sync();
    });
    // Si ya había un link guardado, el reproductor se arma con el primer clic (el navegador no deja sonar antes).
    const first = () => {
      window.removeEventListener('pointerdown', first, true);
      if (this.link && this.on) this._start();
    };
    window.addEventListener('pointerdown', first, true);
  }

  get on() {
    return this.settings.get('radio') !== false;
  }

  get link() {
    return this.settings.get('radioLink') || '';
  }

  /** 'youtube' | 'spotify' | '' (música del juego). */
  get source() {
    return parseMusicLink(this.link)?.kind ?? '';
  }

  get volume() {
    return Math.max(0, Math.min(1, Number(this.settings.get('radioVolume') ?? 0.8)));
  }

  /** ¿Está sonando algo (juego, YouTube o Spotify)? Para la lucecita, el rebote y plegar la ventanita. */
  get playing() {
    if (!this.on) return false;
    if (!this.link) return true;
    if (this.player) return this.player.getPlayerState?.() === 1;
    if (this.spotify) return !this._spotifyPaused;
    return false;
  }

  toggle() {
    this.settings.set('radio', !this.on);
  }

  setVolume(v) {
    this.settings.set('radioVolume', Math.round(v * 100) / 100);
  }

  /** Pone un link de YouTube o Spotify (o '' para volver a la música del juego). false si el link no sirve. */
  setLink(text) {
    const clean = (text || '').trim();
    if (clean && !parseMusicLink(clean)) return false;
    this.settings.set('radioLink', clean);
    if (!clean) this._stop();
    else {
      if (!this.on) this.settings.set('radio', true);
      this._start();
    }
    return true;
  }

  /** Pliega (true) o despliega (false) la ventanita. Plegada sigue sonando. */
  fold(on) {
    this.dock.classList.toggle('is-folded', on);
    this.dock.querySelector('.radio-yt-fold i').textContent = on ? '▸' : '▾';
  }

  // ---------------------------------------------------------------- YouTube / Spotify

  async _start() {
    const id = parseMusicLink(this.link);
    if (!id) return;
    this.dock.hidden = false;
    this.dock.querySelector('[data-src]').textContent = id.kind === 'spotify' ? 'Spotify' : 'YouTube';
    if ((this.player || this.spotify) && this._for === this.link) return this._sync();
    this._stop(true);
    this._for = this.link;
    this._foldT = 0;
    this._autoFolded = false;
    this.fold(false); // al empezar se ve (Spotify a veces pide darle play), luego se pliega solo
    const host = document.createElement('div');
    this.dock.querySelector('.radio-yt-frame').replaceChildren(host);
    try {
      if (id.kind === 'youtube') await this._startYouTube(host, id);
      else await this._startSpotify(host, id);
    } catch {
      this.game.hud?.notices?.toast(`No se pudo cargar ${id.kind === 'spotify' ? 'Spotify' : 'YouTube'} (¿hay internet?).`);
      this._stop();
    }
  }

  async _startYouTube(host, id) {
    const YT = await loadScriptApi('YT', YT_API, 'onYouTubeIframeAPIReady', () => window.YT?.Player && window.YT);
    if (this._for !== this.link) return; // cambiaron el link mientras cargaba
    // Playlists (feedback 2026-12-17: "no funcionan playlist de youtube"): con un link de solo playlist se le
    // pasaba videoId vacío y YouTube lo rechaza ("Invalid video id"). Ahora videoId solo va si hay video, y la
    // lista va en playerVars (listType + list + index). Las "Mix" (list=RD…) no se pueden incrustar.
    const mix = id.list?.startsWith('RD');
    if (mix && !id.video) {
      this.game.hud?.notices?.toast('Las "Mix" de YouTube no se pueden poner aquí. Usa una playlist normal o un video.');
      return this._stop();
    }
    const playerVars = { autoplay: 1, playsinline: 1, rel: 0 };
    if (id.list && !mix) Object.assign(playerVars, { listType: 'playlist', list: id.list, index: id.index ?? 0 });
    const opts = {
      width: 240,
      height: 200,
      playerVars,
      events: {
        onReady: () => this._sync(),
        onError: () => this.game.hud?.notices?.toast('YouTube no dejó reproducir ese link. Prueba con otro video o playlist.'),
      },
    };
    if (id.video) opts.videoId = id.video;
    this.player = new YT.Player(host, opts);
  }

  async _startSpotify(host, id) {
    const api = await loadScriptApi('SpotifyIframeApi', SPOTIFY_API, 'onSpotifyIframeApiReady', () => window.__spotifyIframeApi, true);
    if (this._for !== this.link) return;
    await new Promise((resolve) => {
      api.createController(host, { uri: id.uri, width: 240, height: 200 }, (ctrl) => {
        this.spotify = ctrl;
        ctrl.addListener('playback_update', (e) => {
          this._spotifyPaused = !!e.data?.isPaused;
          if (!this._spotifyPaused) this._spotifyStarted = true;
        });
        ctrl.addListener('ready', () => this._sync());
        resolve();
      });
    });
  }

  _stop(keepDock = false) {
    try {
      this.player?.destroy?.();
      this.spotify?.destroy?.();
    } catch {
      /* ya no estaba */
    }
    this.player = null;
    this.spotify = null;
    this._spotifyPaused = true;
    this._for = '';
    this.dock.querySelector('.radio-yt-frame').replaceChildren();
    if (!keepDock) this.dock.hidden = true;
  }

  _sync() {
    const p = this.player;
    if (p?.setVolume) {
      p.setVolume(Math.round(this.volume * 100));
      if (this.on) p.playVideo?.();
      else p.pauseVideo?.();
    }
    const s = this.spotify;
    if (s) {
      if (!this.on) s.pause?.();
      else if (this._spotifyStarted) s.resume?.();
      else s.play?.(); // la primera vez (después ya es reanudar donde iba)
    }
  }

  step(dir) {
    if (this.player) {
      if (dir > 0) this.player.nextVideo?.();
      else this.player.previousVideo?.();
    } else if (this.spotify) {
      // El embed de Spotify no tiene "siguiente": adelanta/regresa la canción.
      this.spotify.seek?.(dir > 0 ? 9999 : 0);
    }
  }

  /** Se pliega sola tras unos segundos sonando (una vez por link; si la despliegas, ya no se pliega sola). */
  _updateFold(dt) {
    if (this.dock.hidden || this._autoFolded) return;
    this._foldT = this.playing ? this._foldT + dt : 0;
    if (this._foldT > FOLD_AFTER) {
      this._autoFolded = true;
      this.fold(true);
    }
  }

  // ---------------------------------------------------------------- 3D

  /** Arma la radio sobre el escritorio (cuando ya existe). */
  _attach() {
    const desk = this.game.furniture.items.get('desk')?.object;
    if (!desk) return;
    const body = desk.userData.body ?? desk;
    const g = new THREE.Group();
    const piece = Assets.kitPiece('desk_radio');
    if (piece) g.add(piece);
    else {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.15, 0.11), new THREE.MeshStandardMaterial({ color: 0xb98a55 }));
      m.position.y = 0.087;
      g.add(m);
    }
    g.position.set(SPOT.x, SPOT.y, SPOT.z);
    g.rotation.y = SPOT.rotY;
    // Lucecita de encendido (arriba a la derecha del frente)
    this.led = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.004), new THREE.MeshBasicMaterial({ color: 0x5fe08a, toneMapped: false }));
    this.led.position.set(0.112, 0.14, 0.059);
    g.add(this.led);
    g.userData.radio = true;
    body.add(g);
    this.group = g;
    this.noteTex = noteTexture();
  }

  hits(raycaster) {
    return !!this.group && raycaster.intersectObject(this.group, true).length > 0;
  }

  update(dt) {
    this._updateFold(dt);
    if (!this.group) {
      this._attach();
      if (!this.group) return;
    }
    const playing = this.playing;
    this.led.material.color.setHex(playing ? 0x5fe08a : 0x3a2a2a);
    // Rebote al ritmo: se aplasta tantito y se mece (squash & stretch suave).
    this._t += dt;
    const k = playing ? Math.abs(Math.sin(this._t * Math.PI * BEAT)) : 0;
    const s = this.group.scale;
    s.y += (1 - 0.045 * k - s.y) * Math.min(1, dt * 18);
    s.x = s.z = 1 + (1 - s.y) * 0.5;
    this.group.rotation.z = playing ? Math.sin(this._t * Math.PI * BEAT * 0.5) * 0.025 : this.group.rotation.z * 0.9;
    // Notitas que suben y se desvanecen
    if (playing) {
      this._noteT -= dt;
      if (this._noteT <= 0 && this.notes.length < 3) {
        this._noteT = 0.9 + Math.random() * 0.5;
        this._spawnNote();
      }
    }
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.t += dt;
      n.sprite.position.y = 0.2 + n.t * 0.12;
      n.sprite.position.x = n.x + Math.sin(n.t * 4) * 0.02;
      n.sprite.material.opacity = Math.max(0, 1 - n.t / 1.6);
      if (n.t > 1.6) {
        this.group.remove(n.sprite);
        n.sprite.material.dispose();
        this.notes.splice(i, 1);
      }
    }
  }

  _spawnNote() {
    const sprite = new THREE.Sprite(crisp(new THREE.SpriteMaterial({ map: this.noteTex, transparent: true, depthWrite: false })));
    sprite.scale.set(0.05, 0.05, 1);
    const x = -0.06 + Math.random() * 0.08;
    sprite.position.set(x, 0.2, 0.03);
    this.group.add(sprite);
    this.notes.push({ sprite, x, t: 0 });
  }
}

/** Notita musical pixelada (lienzo de 16 × 16). */
function noteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2a1d45';
  ctx.fillRect(9, 2, 2, 10);
  ctx.fillRect(11, 2, 3, 2);
  ctx.fillRect(13, 4, 2, 2);
  ctx.fillRect(5, 10, 5, 4);
  ctx.fillStyle = '#ffd24a';
  ctx.fillRect(6, 11, 3, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Reconoce un link de música:
 *  - YouTube: youtube.com/watch?v=…(&list=…), youtu.be/…, /shorts/…, playlist?list=…, music.youtube.com
 *    → { kind: 'youtube', video, list, index }
 *  - Spotify: open.spotify.com/(intl-xx/)track|album|playlist|episode|show|artist/ID o spotify:tipo:ID
 *    → { kind: 'spotify', uri }
 * null si no es ninguno.
 */
export function parseMusicLink(text) {
  const sp = text.match(/^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{10,})$/);
  if (sp) return { kind: 'spotify', uri: `spotify:${sp[1]}:${sp[2]}` };
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'open.spotify.com') {
    const m = url.pathname.match(/^\/(?:intl-[\w-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,})/);
    return m ? { kind: 'spotify', uri: `spotify:${m[1]}:${m[2]}` } : null;
  }
  const ok = /^[\w-]{6,}$/;
  let video = null;
  if (host === 'youtu.be') video = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') {
    video = url.searchParams.get('v');
    const m = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/);
    if (m) video = m[1];
  } else return null;
  const list = url.searchParams.get('list');
  const index = Math.max(0, Number(url.searchParams.get('index') || 1) - 1);
  const res = { kind: 'youtube', video: video && ok.test(video) ? video : null, list: list && ok.test(list) ? list : null, index };
  return res.video || res.list ? res : null;
}

const apis = {};
/**
 * Carga la API de YouTube o Spotify una sola vez (solo cuando alguien pega un link).
 * @param {string} key      nombre para recordar la promesa
 * @param {string} src      URL del script
 * @param {string} readyFn  función global que el script llama al estar listo
 * @param {Function} have   devuelve la API si ya está cargada
 * @param {boolean} arg     el callback recibe la API como argumento (Spotify) en vez de dejarla global (YouTube)
 */
function loadScriptApi(key, src, readyFn, have, arg = false) {
  const ready = have();
  if (ready) return Promise.resolve(ready);
  apis[key] ??= new Promise((resolve, reject) => {
    const prev = window[readyFn];
    window[readyFn] = (api) => {
      prev?.(api);
      if (arg) window.__spotifyIframeApi = api;
      resolve(arg ? api : have());
    };
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onerror = () => {
      delete apis[key];
      reject(new Error(key));
    };
    document.head.appendChild(s);
  });
  return apis[key];
}
