/**
 * Botones de cada vista (Etapa 16: sin la cajita de abajo a la izquierda; poco texto).
 *  - Mercado: botones grandes abajo al centro: abrir / cerrar la tienda (o empezar el día) y editar el letrero.
 *             Las cajas del proveedor se meten con clic en ellas (tienen una flecha encima).
 *  - Cajero:  frente a la compu, "Usar computadora".
 *  - Reponer: minimapa de la tienda (clic = ir a ese mueble), reponer este mueble y volver a la compu.
 *  - Manage:  barra lateral tipo herramienta de la compu: girar, acercar, reponer todo y volver.
 *
 * Los botones se construyen al cambiar de vista y luego solo se ACTUALIZAN
 * (no se recrean), para que un clic nunca se pierda por un re-render.
 */
import { ECONOMY_CONFIG } from '../data/gameConfig.js';
import { DOODLES } from './doodles.js';
import { StoreMap } from './StoreMap.js';

export class ViewActions {
  constructor(mount, game, rail) {
    this.mount = mount;
    this.rail = rail;
    this.game = game;
    this.viewId = null;
    this._refresh = null; // actualiza los botones de la vista actual
    for (const ev of ['market:status', 'customers:waiting', 'checkout:changed', 'supplier:changed', 'inventory:changed', 'trash:changed', 'computer:open', 'computer:close', 'cashier:look', 'day:start'])
      game.events.on(ev, () => this._refresh?.());
    // Después de que RestockMode cambie de parada (escucha el mismo evento).
    game.events.on('restock:stop', () => queueMicrotask(() => this._refresh?.()));
    this.restockMap = null;
    game.events.on('cinematic:change', (on) => this.mount.classList.toggle('is-cine', on)); // durante la cinemática no estorban
  }

  setView(viewId) {
    this.viewId = viewId;
    this.mount.innerHTML = '';
    this.rail.innerHTML = '';
    this.rail.hidden = viewId !== 'manage';
    this.mount.className = `hud-dock is-${viewId}`;
    this._refresh = null;
    if (viewId === 'market') this._buildMarket();
    if (viewId === 'cashier') this._buildCashier();
    if (viewId === 'restock') this._buildRestock();
    if (viewId === 'manage') this._buildManage();
    this._refresh?.();
  }

  _buildMarket() {
    const { dayCycle } = this.game;
    const day = this._button(() => (dayCycle.dayOver ? dayCycle.startNextDay() : dayCycle.toggle()));
    day.classList.add('is-big');
    const sign = this._button(() => this.game.hud.signEditor.open(), DOODLES.pencil, 'Letrero');
    sign.classList.add('is-big', 'is-soft');
    const enter = this._button(() => this.game.views.switchTo('cashier'), DOODLES.door, 'Entrar a la tienda');
    enter.classList.add('is-big', 'is-enter');
    this._refresh = () => {
      if (dayCycle.dayOver) this._label(day, DOODLES.sun, `Empezar día ${dayCycle.day + 1}`);
      else if (dayCycle.isOpen) this._label(day, DOODLES.stop, 'Cerrar tienda');
      else this._label(day, DOODLES.play, 'Abrir tienda');
      day.classList.toggle('is-primary', !dayCycle.isOpen);
      day.classList.toggle('is-closing', dayCycle.isOpen);
    };
  }

  _buildCashier() {
    const use = this._button(() => this.game.computer.open(), DOODLES.computer, 'Usar computadora');
    use.classList.add('is-big', 'is-primary', 'is-pc');
    this._refresh = () => {
      const view = this.game.views.current;
      use.hidden = view?.id !== 'cashier' || view.activeLook?.id !== 'computer' || this.game.computer.isOpen;
    };
  }

  _buildRestock() {
    const { restockMode, inventory } = this.game;
    const view = this.game.views.views.get('restock');
    this.restockMap ??= new StoreMap(this.game, { compact: true, onPick: (id, face) => view.goToFurniture(id, face) });
    this.mount.appendChild(this.restockMap.el);
    this.restockMap._dirty = true;
    this.restockMap.render();
    const col = document.createElement('div');
    col.className = 'hud-dock-col';
    this.mount.appendChild(col);
    const fill = this._button(() => restockMode.restockStop(), DOODLES.box, 'Reponer este mueble', col);
    fill.classList.add('is-big', 'is-primary');
    const back = this._button(() => this.game.computer.resume(), DOODLES.computer, 'Volver a la compu', col);
    back.classList.add('is-soft');
    this._refresh = () => {
      const pending = restockMode.pending;
      fill.disabled = !pending.some((s) => inventory.inBackstock(s.visual.productId));
      this.restockMap.render();
      this.restockMap.setCurrent(restockMode.stop?.furnitureId ?? null, restockMode.stop ? (restockMode.stop.flip ? 'b' : 'a') : null);
    };
  }

  _buildManage() {
    const { inventory } = this.game;
    const view = this.game.views.views.get('manage');
    const r = this.rail;
    r.innerHTML = `
      <p class="rail-title">PLANO</p>
      <button type="button" data-a="l" title="Girar a la izquierda (Q)">⟲</button>
      <button type="button" data-a="r" title="Girar a la derecha (E)">⟳</button>
      <button type="button" data-a="in" title="Acercar (+ o rueda)">＋</button>
      <button type="button" data-a="out" title="Alejar (− o rueda)">－</button>
      <hr>
      <button type="button" data-a="fill" class="is-wide" title="Acomoda todo lo de la bodega de una vez, pero el reloj avanza de 2 a 3 horas sin ventas.">📦<small>Reponer todo</small></button>
      <hr>
      <div class="rail-stats"></div>
      <button type="button" data-a="back" class="is-wide is-back" title="Volver a la computadora">🖥<small>Volver</small></button>
      <p class="rail-help">Arrastra un mueble para moverlo · arrastra el piso para mover la vista · clic derecho para girar</p>`;
    r.onclick = (e) => {
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'l') view.rotate(-1);
      if (act === 'r') view.rotate(1);
      if (act === 'in') view.zoom(0.8);
      if (act === 'out') view.zoom(1.25);
      if (act === 'back') this.game.computer.resume();
      if (act === 'fill') this._restockAll();
    };
    this._refresh = () => {
      const back = [...inventory.backstock.values()].reduce((a, b) => a + b, 0);
      const empty = [...inventory.sections.values()].filter((s) => s.qty === 0).length;
      const trash = this.game.trash.count;
      r.querySelector('.rail-stats').innerHTML =
        `<span title="Unidades en la bodega">📦 ${back}</span><span title="Secciones vacías" class="${empty ? 'is-warn' : ''}">▢ ${empty}</span>` +
        `<span title="Basura en el piso: clic o pasa el cursor encima" class="${trash ? 'is-warn' : ''}">🗑 ${trash}</span>`;
    };
  }

  /** Acomodar todo de golpe: castigo de 2 a 3 horas sin ventas. */
  _restockAll() {
    const { inventory, furniture, dayCycle: dc } = this.game;
    if (dc.dayOver) return this.game.hud.notices.toast('El día ya terminó. Empieza el siguiente para reponer.');
    let moved = 0;
    for (const id of furniture.items.keys()) moved += inventory.restockFurniture(id);
    if (!moved) return this.game.hud.notices.toast('No hay nada que acomodar: la bodega está vacía o los muebles están llenos.');
    const { min, max, unitsForMax } = ECONOMY_CONFIG.restockAllHours;
    const hours = min + (max - min) * Math.min(1, moved / unitsForMax);
    const minutes = Math.round((hours * 60) / 15) * 15;
    const done = dc.skip(minutes);
    const h = Math.floor(done / 60);
    const m = Math.round(done % 60);
    this.game.hud.notices.toast(`Acomodaste ${moved} unidades de golpe: te tomó ${h} h${m ? ` ${m} min` : ''} sin ventas. Reponer mueble por mueble es más rápido.`);
  }

  _label(btn, icon, text) {
    const html = `<i>${icon}</i><span>${text}</span>`;
    if (btn.innerHTML !== html) btn.innerHTML = html;
  }

  _button(onClick, icon = '', text = '', parent = this.mount) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-action';
    btn.addEventListener('click', onClick);
    if (text) this._label(btn, icon, text);
    parent.appendChild(btn);
    return btn;
  }
}
