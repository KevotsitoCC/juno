import * as THREE from 'three';
import { osIcon } from './computer/osIcons.js';
import { SFX } from '../audio/sfx.js';

/**
 * Consejos de "la primera vez" (Etapa 20.2, pedido del equipo). Cada uno sale UNA sola vez por partida
 * (settings.tipFirstCustomer / settings.tipTrash; "Partida nueva" los reinicia):
 *
 *  - Primer cliente: si estás afuera, la cámara hace zoom al cliente y te dice que entres a atenderlo.
 *    Si estás en Reponer, Manage o la compu, te dice que vayas a la caja. Si ya estás en la caja, nada.
 *  - Primera basura: desde la caja, la cámara se acerca a la basura y explica que se limpia en Manage.
 *
 * Mientras el consejo está en pantalla, el reloj se detiene.
 */
export class FirstTips {
  constructor(root, game) {
    this.game = game;
    this._born = performance.now();
    this._trash = 0;
    this._restore = null;
    this.el = document.createElement('aside');
    this.el.className = 'hud-tip';
    this.el.hidden = true;
    root.appendChild(this.el);
    game.events.on('customer:arrived', ({ customer }) => this._firstCustomer(customer));
    game.events.on('trash:changed', ({ count }) => {
      const grew = count > this._trash;
      this._trash = count;
      if (grew) this._firstTrash();
    });
  }

  /** ¿Se puede enseñar algo ahora? (no durante el tutorial ni recién cargada la partida) */
  get _ready() {
    return performance.now() - this._born > 3000 && !this.game.hud?.tutorial?.active && this.el.hidden;
  }

  // ------------------------------------------------------------------ Primer cliente

  _firstCustomer(customer) {
    const g = this.game;
    if (g.settings.get('tipFirstCustomer') || g.hud?.tutorial?.active || performance.now() - this._born < 3000) return;
    // Si hay otra cinemática (el letrero al abrir) o ya hay un consejo en pantalla, espera tantito.
    if (g.cinematic || g.screenTransition.active || !this.el.hidden) return void setTimeout(() => this._firstCustomer(customer), 300);
    if (customer.state === 'gone') return;
    g.settings.set('tipFirstCustomer', true);
    const view = g.views.current?.id;
    if (view === 'market') {
      const hold = 2.2;
      if (!g.cinematics?.focusOn(customer.model, hold)) return;
      setTimeout(
        () =>
          this._show({
            icon: osIcon('bell'),
            title: '¡Tu primer cliente!',
            text: 'Ya viene a comprar. <b>Entra a la tienda</b> y espéralo en la caja.',
            ok: 'Entrar a la tienda',
            onOk: () => document.querySelector('.hud-dock.is-market .is-enter')?.click(),
          }),
        (0.9 + hold) * 1000,
      );
    } else if (view !== 'cashier' || g.computer?.isOpen) {
      this._show({
        icon: osIcon('bell'),
        title: '¡Llegó tu primer cliente!',
        text: 'Ve a la <b>caja</b> para atenderlo cuando termine de escoger.',
        ok: 'Ir a la caja',
        onOk: () => {
          if (g.computer?.isOpen) g.computer.close();
          if (g.views.current?.id !== 'cashier') g.views.switchTo('cashier');
        },
      });
    }
  }

  // ------------------------------------------------------------------ Primera basura

  _firstTrash() {
    const g = this.game;
    if (g.settings.get('tipTrash') || !this._ready || !g.dayCycle.isOpen) return;
    if (g.cinematic || g.screenTransition.active) return void setTimeout(() => this._firstTrash(), 300);
    g.settings.set('tipTrash', true);
    const t = g.trash;
    const mesh = t.pieces.at(-1) ?? t.spills.at(-1)?.mesh;
    const view = g.views.current;
    // Desde la caja: la cámara se queda en su lugar y voltea/acerca a la basura.
    if (mesh && view?.id === 'cashier' && !g.computer?.isOpen && !view.tilted) {
      const rig = g.cameraRig;
      const p = mesh.getWorldPosition(new THREE.Vector3());
      rig.setLookOffset(0, 0);
      g.cinematic = true; // apaga la mirada libre del mouse mientras tanto
      rig.goTo({ position: rig.camera.position.toArray(), target: p.toArray(), fov: 24 }, { duration: 0.8 });
      g.clearView?.watch(p); // si un cliente se atraviesa, se esconde mientras ves la basura
      this._restore = () => {
        g.clearView?.watch(null);
        g.cinematic = false;
        if (g.views.current === view) rig.goTo(view.activeLook ?? view.currentLook, { duration: 0.6 });
      };
    }
    this._show({
      icon: osIcon('broom'),
      title: '¡Cayó basura!',
      text: 'Los clientes tiran cosas y una tienda sucia <b>baja tu reputación</b>. Ve al <b>carrito de limpieza</b> (junto a la compu) y toca una basura: tu gatito va corriendo y tú la recoges.',
      ok: 'Limpiar ahora',
      onOk: () => g.cleanRun?.start(),
      later: 'Luego',
    });
  }

  // ------------------------------------------------------------------ Tarjeta

  _show({ icon, title, text, ok, onOk, later }) {
    const g = this.game;
    SFX.sparkle?.();
    g.dayCycle.pause('tip', true);
    this.el.innerHTML = `
      <i class="tp-icon" aria-hidden="true">${icon}</i>
      <h3>${title}</h3>
      <p>${text}</p>
      <div class="tp-actions">
        ${later ? `<button type="button" class="hud-action tp-later">${later}</button>` : ''}
        <button type="button" class="hud-action is-primary tp-ok">${ok}</button>
      </div>`;
    this.el.hidden = false;
    const close = () => {
      this.el.hidden = true;
      g.dayCycle.pause('tip', false);
      this._restore?.();
      this._restore = null;
    };
    this.el.querySelector('.tp-ok').addEventListener('click', () => {
      close();
      onOk?.();
    });
    this.el.querySelector('.tp-later')?.addEventListener('click', close);
  }
}
