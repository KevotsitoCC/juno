import { SFX } from '../audio/sfx.js';

/**
 * Caja de diálogo estilo retro (Etapa 14, idea del equipo): lo que dicen los clientes sale ABAJO,
 * letra por letra, con un "bip" por cada par de letras. Cada tipo de cliente tiene su tono de voz.
 *
 * - Una sola línea a la vez; si llegan varias, se forman (máximo QUEUE) y la más vieja se descarta.
 * - Si el mismo cliente dice algo nuevo, reemplaza lo que tenía formado.
 * - Sobre la cabeza del cliente que habla aparece un globito "…" (SpeechBubbles en modo marcador)
 *   para saber quién es.
 * - Etapa 20.2: si el cliente de la caja hizo una pregunta, su línea se queda en la caja y las respuestas
 *   salen como botones DENTRO de la caja, debajo de la pregunta (.hud-answers), en vez de en la tarjeta de la venta.
 *   Con respuestas la caja baja un poco para no tapar el escáner.
 */
const CPS = 75; // letras por segundo (feedback 2026-12-17: "que hablen un poquito más rápido"; antes 42)
const HOLD = 1.0; // s que se queda el texto completo (+ un poco por letra)
const QUEUE = 2;

/** Tono base de voz por tipo de cliente (Hz). */
const VOICE = { agresivo: 170, desconfiado: 260, fiel: 330, impulsivo: 440, indeciso: 300, silencioso: 220 };

export class DialogBox {
  constructor(mount, game) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'hud-dialog';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="dlg-name"></div><p class="dlg-text"><span class="dlg-shown"></span><span class="dlg-rest"></span></p><i class="dlg-next">▼</i>';
    mount.appendChild(this.el);
    this.nameEl = this.el.querySelector('.dlg-name');
    this.shownEl = this.el.querySelector('.dlg-shown');
    this.restEl = this.el.querySelector('.dlg-rest');
    this.queue = [];
    this.current = null;
    // Respuestas a la pregunta del cliente (botones arriba de la caja de diálogo).
    this.answersEl = document.createElement('div');
    this.answersEl.className = 'hud-answers';
    this.answersEl.hidden = true;
    this.el.appendChild(this.answersEl);
    this.answersEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-answer]');
      if (b) game.checkout.answer(Number(b.dataset.answer));
    });
    game.events.on('checkout:changed', () => this._renderAnswers());
    // Teclas 1, 2, 3 = respuesta (solo con una pregunta en pantalla).
    window.addEventListener('keydown', (e) => {
      const n = Number(e.key);
      if (!this._question || !(n >= 1 && n <= this._question.answers.length) || game.computer?.isOpen) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      game.checkout.answer(n - 1);
    });
    game.events.on('view:changed', () => this._renderAnswers());
    game.events.on('checkout:needAnswer', () => {
      const el = this.answersEl;
      el.classList.remove('is-nudge');
      void el.offsetWidth;
      el.classList.add('is-nudge');
    });
    game.events.on('customer:say', ({ customer, text, mood }) => this.say(customer, text, mood));
    game.events.on('day:start', () => this.clear());
  }

  say(customer, text, mood = 'neutral') {
    if (!text) return;
    // Etapa 18: la caja de abajo es solo para quien está en la caja; los demás hablan en un globo encima.
    if (customer && customer.state !== 'atCounter' && this.onAway) return this.onAway(customer, String(text), mood);
    this.queue = this.queue.filter((l) => l.customer !== customer);
    const line = { customer, text: String(text), mood, typed: 0, hold: 0 };
    if (this.current?.customer === customer) {
      this._start(line); // el mismo cliente cambia de idea: se reemplaza ya
      return;
    }
    this.queue.push(line);
    if (this.queue.length > QUEUE) this.queue.shift();
    if (!this.current) this._start(this.queue.shift());
  }

  /** Etapa 26: una línea del cajero (tú). Va en la misma caja, con tu nombre. */
  sayMine(text) {
    if (!text || this.game.views.current?.id !== 'cashier') return;
    this.queue.push({ customer: null, me: true, text: String(text), mood: 'happy', typed: 0, hold: 0 });
    if (this.queue.length > QUEUE) this.queue.shift();
    if (!this.current) this._start(this.queue.shift());
  }

  clear() {
    this.queue = [];
    this.current = null;
    this.el.hidden = true;
  }

  /** Pregunta sin contestar del cliente que está en la caja (o null). */
  get _question() {
    const c = this.game.checkout;
    if (!c?.question || c.question.answered || this.game.views.current?.id !== 'cashier') return null;
    return c.snapshot().question; // { text, answers: [texto…] }
  }

  _renderAnswers() {
    const q = this._question;
    this.answersEl.hidden = !q;
    this.el.classList.toggle('has-answers', !!q);
    // Las respuestas quedan sobre la zona de "mirar abajo": mientras preguntan, esa zona se quita (aún no se cobra).
    // Al contestar, regresa hasta que el mouse sube (si no, se voltearía sola al cajón bajo el cursor).
    const root = this.el.parentElement;
    if (q) root?.classList.add('is-asking');
    else if (root?.classList.contains('is-asking') && !this._release) {
      this._release = (e) => {
        if (e.clientY > window.innerHeight - 120 || this._question) return;
        root.classList.remove('is-asking');
        window.removeEventListener('pointermove', this._release);
        this._release = null;
      };
      window.addEventListener('pointermove', this._release);
    }
    if (!q) return;
    const html = q.answers.map((a, i) => `<button type="button" data-answer="${i}"><b>${i + 1}</b>${a}</button>`).join('');
    if (this.answersEl.innerHTML !== html) this.answersEl.innerHTML = html;
    // Si la línea de la pregunta ya se fue (o la tapó otra), se vuelve a mostrar para leerla mientras eliges.
    if (this.current?.text !== q.text) {
      const customer = this.game.checkout.customer;
      this._start({ customer, text: q.text, mood: 'neutral', typed: q.text.length, hold: 0 });
    }
  }

  /** Quién está hablando ahora (para el globito sobre su cabeza). */
  get speaker() {
    return this.current?.customer ?? null;
  }

  _start(line) {
    this.current = line;
    const type = line.customer?.type;
    this.nameEl.textContent = line.me ? 'Tú' : type?.label ? `Cliente ${type.label.toLowerCase()}` : 'Cliente';
    this.el.className = `hud-dialog is-${line.mood}${line.me ? ' is-me' : ''}`;
    this.el.classList.toggle('has-answers', !!this._question);
    this.el.hidden = false;
    this._render();
  }

  _render() {
    const l = this.current;
    const n = Math.floor(l.typed);
    // El resto va invisible: la caja no cambia de tamaño mientras se escribe.
    this.shownEl.textContent = l.text.slice(0, n);
    this.restEl.textContent = l.text.slice(n);
    this.el.classList.toggle('is-done', n >= l.text.length);
  }

  update(dt) {
    const l = this.current;
    if (!l) return;
    if (l.customer?.state === 'gone' && l.typed >= l.text.length) l.hold = 99;
    const before = Math.floor(l.typed);
    if (before < l.text.length) {
      l.typed = Math.min(l.text.length, l.typed + CPS * this._speed * dt);
      const now = Math.floor(l.typed);
      for (let i = before; i < now; i++) {
        const ch = l.text[i];
        if (i % 2 === 0 && /[\p{L}\p{N}]/u.test(ch)) this._blip(l);
      }
      this._render();
      return;
    }
    const cq = this.game.checkout?.question;
    if (cq && !cq.answered && cq.q.text === l.text) return; // la pregunta se queda hasta que la contestes
    l.hold += dt * this._speed;
    if (l.hold >= HOLD + l.text.length * 0.025 || (this.queue.length && l.hold > 0.6)) {
      const next = this.queue.shift();
      if (next) this._start(next);
      else this.clear();
    }
  }

  /** Etapa 26: velocidad elegida en la app "Charla" (0.7 lenta · 1 normal · 1.5 rápida). */
  get _speed() {
    return this.game.settings.get('talkSpeed') || 1;
  }

  _blip(line) {
    // Solo después de que el jugador interactuó (si no, el navegador bloquea el audio y avisa en consola).
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const base = VOICE[line.customer?.typeId] ?? 300;
    const moodShift = line.mood === 'angry' ? 0.85 : line.mood === 'happy' ? 1.12 : 1;
    SFX.blip(base * moodShift * (0.92 + Math.random() * 0.16));
  }
}
