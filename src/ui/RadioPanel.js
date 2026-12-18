import { px } from './computer/osIcons.js';

/**
 * Ventanita de la radio (feedback 2026-12-17). Se abre al darle clic a la radio del escritorio.
 *
 *  [ Prendida / Apagada ]           ← un botón grande
 *  ◀  Lofi tranquilo  ▶             ← canción del juego (o de tu playlist de YouTube)
 *  Volumen ──────●──
 *  Tu música de YouTube: [ link ] [Poner]   /   "Suena tu link" [Quitar]
 */
export class RadioPanel {
  constructor(game, radio, root) {
    this.game = game;
    this.radio = radio;
    this.el = document.createElement('div');
    this.el.className = 'radio-panel';
    this.el.hidden = true;
    this.el.innerHTML = `
      <header><span>${px('music')} Radio</span><button type="button" class="rp-x" data-close aria-label="Cerrar">✕</button></header>
      <button type="button" class="rp-power" data-power></button>
      <div class="rp-track">
        <button type="button" class="rp-step" data-step="-1" aria-label="Canción anterior">◀</button>
        <b class="rp-title"></b>
        <button type="button" class="rp-step" data-step="1" aria-label="Siguiente canción">▶</button>
      </div>
      <label class="rp-vol"><span>Volumen</span><input type="range" min="0" max="100" step="5" data-vol></label>
      <div class="rp-yt">
        <h4>Tu música (YouTube o Spotify)</h4>
        <form class="rp-yt-form" data-form>
          <input type="text" inputmode="url" placeholder="Pega un link de YouTube o Spotify" data-link>
          <button type="submit" class="pc-btn is-primary">Poner</button>
        </form>
        <div class="rp-yt-on" data-on>
          <span data-on-text></span>
          <button type="button" class="pc-btn" data-clear>Volver a la del juego</button>
        </div>
        <p class="rp-note">Se carga de youtube.com o spotify.com solo cuando pegas un link. Spotify: con tu sesión abierta en este navegador suenan completas; sin sesión, 30 s por canción.</p>
      </div>`;
    root.appendChild(this.el);
    const $ = (s) => this.el.querySelector(s);
    this.$ = { power: $('[data-power]'), title: $('.rp-title'), vol: $('[data-vol]'), form: $('[data-form]'), link: $('[data-link]'), on: $('[data-on]') };

    this.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return this.close();
      if (e.target.closest('[data-power]')) return this.radio.toggle();
      if (e.target.closest('[data-clear]')) return this.radio.setLink('');
      const step = e.target.closest('[data-step]');
      if (step) {
        const dir = Number(step.dataset.step);
        if (this.radio.link) this.radio.step(dir);
        else game.music?.radioStep(dir);
      }
    });
    this.$.vol.addEventListener('input', () => this.radio.setVolume(Number(this.$.vol.value) / 100));
    this.$.form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.radio.setLink(this.$.link.value)) game.hud?.notices?.toast('Ese link no es de YouTube ni de Spotify. Copia el de una canción, video o playlist.');
      else this.$.link.value = '';
    });
    // Que las teclas del juego (1-4, flechas, espacio) no se activen mientras escribes el link.
    this.$.link.addEventListener('keydown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => e.key === 'Escape' && !this.el.hidden && this.close());
    game.events.on('settings:changed', ({ key }) => key.startsWith('radio') && this._render());
    game.events.on('radio:track', () => this._render());
    game.events.on('view:changed', () => this.close());
    // Feedback 2026-12-18: si entras a la compu o miras a otro lado (la caja, el café…), el panel de la radio se quita.
    game.events.on('computer:open', () => this.close());
    game.events.on('cashier:look', (look) => look?.id !== 'computer' && this.close());
  }

  get isOpen() {
    return !this.el.hidden;
  }

  open() {
    this.el.hidden = false;
    this._render();
  }

  close() {
    this.el.hidden = true;
  }

  _render() {
    if (this.el.hidden) return;
    const r = this.radio;
    const yt = !!r.link;
    this.$.power.classList.toggle('is-on', r.on);
    this.$.power.innerHTML = r.on ? '⏻ Prendida <small>toca para apagar</small>' : '⏻ Apagada <small>toca para prender</small>';
    const src = r.source === 'spotify' ? 'Spotify' : 'YouTube';
    this.$.title.textContent = !r.on ? 'Sin música' : yt ? `Tu ${src}` : this.game.music?.trackTitle || 'Música del juego';
    this.el.querySelector('[data-on-text]').textContent = `Suena tu ${src} (pestañita ♪ abajo a la izquierda).`;
    // Spotify no deja que la radio le cambie el volumen (se cambia en su reproductor).
    this.$.vol.disabled = r.source === 'spotify';
    this.$.vol.value = String(Math.round(r.volume * 100));
    this.$.form.hidden = yt;
    this.$.on.hidden = !yt;
  }
}
