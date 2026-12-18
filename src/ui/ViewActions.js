/**
 * Botones de cada vista (Etapa 16: sin la cajita de abajo a la izquierda; poco texto).
 *  - Mercado: botones grandes abajo al centro: abrir / cerrar la tienda (o empezar el día) y editar el letrero.
 *             Las cajas del proveedor se meten con clic en ellas (tienen una flecha encima).
 *  - Cajero:  frente a la compu, "Usar computadora".
 *  - Reponer: minimapa de la tienda (clic = ir a ese mueble), reponer este mueble y volver a la compu.
 *  - Manage:  Etapa 21: barra de inventario abajo (estilo editor), herramientas a la izquierda, bodega a la derecha.
 *
 * Los botones se construyen al cambiar de vista y luego solo se ACTUALIZAN
 * (no se recrean), para que un clic nunca se pierda por un re-render.
 */
import { ECONOMY_CONFIG } from '../data/gameConfig.js';
import { DOODLES } from './doodles.js';
import { StoreMap } from './StoreMap.js';
import { CATALOG_BY_ID } from '../data/catalog.js';

/** Etiqueta chiquita en cada carta de decoración (Etapa 21.2). */
const MOUNT_TAG = { floor: 'piso', wall: 'pared', outside: 'banqueta' };
import { osIcon, hasOsIcon, px } from './computer/osIcons.js';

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
    game.events.on('stash:changed', () => this._renderPlanoItems?.());
    game.events.on('restock:stop', () => queueMicrotask(() => this._refresh?.()));
    this.restockMap = null;
    game.events.on('cinematic:change', (on) => this.mount.classList.toggle('is-cine', on)); // durante la cinemática no estorban
  }

  setView(viewId) {
    this.viewId = viewId;
    this.mount.innerHTML = '';
    this.rail.innerHTML = '';
    this.rail.hidden = viewId !== 'manage';
    this.rail.classList.remove('is-plano');
    this._renderPlanoItems = null;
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
    day.classList.add('is-big', 'is-day'); // en el tutorial se esconde: la tienda se abre al final ("Día 1")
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
    // Feedback 2026-12-17: junto a la compu está el carrito de limpieza (también se le puede dar clic al carrito).
    const clean = this._button(() => this.game.cleanRun.start(), px('broom'), 'Limpiar');
    clean.classList.add('is-big', 'is-clean');
    this._refresh = () => {
      const view = this.game.views.current;
      use.hidden = view?.id !== 'cashier' || view.activeLook?.id !== 'computer' || this.game.computer.isOpen;
      const n = this.game.trash.count;
      clean.hidden = use.hidden || !n;
      this._label(clean, px('broom'), `Limpiar · ${n}`);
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
    // Feedback 2026-12-17: cambiar precios más claro (las etiquetas llevan un lápiz en esta vista).
    const tip = document.createElement('p');
    tip.className = 'rs-price-tip';
    tip.innerHTML = `${px('pencil')} Toca una etiqueta de precio para cambiarlo`;
    col.appendChild(tip);
    this._refresh = () => {
      const pending = restockMode.pending;
      // Con lugares libres el botón sigue activo: al tocarlo te dice que elijas qué va.
      fill.disabled = !pending.some((s) => inventory.inBackstock(s.visual.productId)) && !(restockMode.stop?.sections ?? []).some((s) => s.free);
      this.restockMap.render();
      this.restockMap.setCurrent(restockMode.stop?.furnitureId ?? null, restockMode.stop ? (restockMode.stop.flip ? 'b' : 'a') : null);
    };
  }

  /**
   * Etapa 21: el Plano como editor (estilo Geometry Dash, pedido del equipo):
   *  - Abajo, la barra de INVENTARIO con pestañas (Muebles · Decoración): arrastra un mueble a la tienda,
   *    o tócalo para ponerlo solo en un lugar libre.
   *  - A la izquierda, las herramientas (girar y zoom) con "Volver" arribita.
   *  - A la derecha, lo de la bodega (reponer todo y conteos).
   */
  _buildManage() {
    const { inventory, progress } = this.game;
    const view = this.game.views.views.get('manage');
    const r = this.rail;
    r.classList.add('is-plano');
    this._planoTab ??= 'furniture';
    r.innerHTML = `
      <div class="pl-tools">
        <button type="button" data-a="back" class="pl-back" title="Volver a la computadora">${px('monitor')}<small>Volver</small></button>
        <div class="pl-grid">
          <button type="button" data-a="l" title="Girar a la izquierda (Q)">⟲</button>
          <button type="button" data-a="r" title="Girar a la derecha (E)">⟳</button>
          <button type="button" data-a="in" title="Acercar (+ o rueda)">＋</button>
          <button type="button" data-a="out" title="Alejar (− o rueda)">－</button>
        </div>
      </div>
      <div class="pl-bar">
        <nav class="pl-tabs" role="tablist">
          <button type="button" data-tab="furniture">Muebles</button>
          <button type="button" data-tab="decor">Decoración</button>
        </nav>
        <ul class="pl-items"></ul>
      </div>
      <div class="pl-side">
        <button type="button" data-a="fill" class="pl-fill" title="Acomoda todo lo de la bodega de una vez, pero el reloj avanza de 2 a 3 horas sin ventas.">${px('box')}<small>Reponer todo</small></button>
        <div class="rail-stats"></div>
      </div>`;
    const list = r.querySelector('.pl-items');
    const bar = r.querySelector('.pl-bar');
    r.onclick = (e) => {
      const tab = e.target.closest('[data-tab]')?.dataset.tab;
      if (tab) {
        this._planoTab = tab;
        return renderItems();
      }
      const act = e.target.closest('[data-a]')?.dataset.a;
      if (act === 'l') view.rotate(-1);
      if (act === 'r') view.rotate(1);
      if (act === 'in') view.zoom(0.8);
      if (act === 'out') view.zoom(1.25);
      if (act === 'back') return this.game.cleanRun?.active ? this.game.cleanRun.finish() : this.game.computer.resume();
      if (act === 'fill') this._restockAll();
    };

    const renderItems = () => {
      r.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === this._planoTab));
      const decor = this._planoTab === 'decor';
      const kind = decor ? 'decor' : 'furniture';
      const icon = (item) => (hasOsIcon(`shop_${item.id}`) ? osIcon(`shop_${item.id}`) : item.icon);
      const ids = [...new Set(progress.stash)].filter((id) => CATALOG_BY_ID[id].kind === kind);
      const cards = ids.map((id) => {
        const item = CATALOG_BY_ID[id];
        const out = item.mount === 'outside';
        const tip = out ? 'Tócalo: se pone en un lugar libre de la banqueta' : item.mount === 'wall' ? 'Arrástralo a una pared (se pega solo)' : 'Arrástralo a la tienda (o tócalo para ponerlo en un lugar libre)';
        return `<li><button type="button" class="pl-item${out ? ' is-out' : ''}" data-item="${id}" title="${tip}">
          <i aria-hidden="true">${icon(item)}</i><span>${item.name}</span><b>×${progress.inStash(id)}</b>${item.mount ? `<em>${MOUNT_TAG[item.mount]}</em>` : ''}</button></li>`;
      });
      // Etapa 21.2: lo que ya está en la banqueta se puede regresar al inventario desde aquí.
      if (decor && progress.decor.length) {
        cards.push('<li class="pl-sep" aria-hidden="true"></li>');
        for (const d of progress.decor) {
          const item = CATALOG_BY_ID[d.type];
          if (!item) continue;
          cards.push(`<li><button type="button" class="pl-item is-placed" data-store-out="${d.id}" title="Está en la banqueta. Tócalo para guardarlo en tu inventario.">
            <i aria-hidden="true">${icon(item)}</i><span>${item.name}</span><em>↩ guardar</em></button></li>`);
        }
      }
      list.innerHTML = cards.length
        ? cards.join('')
        : decor
          ? `<li class="pl-empty">Sin decoración. Cómprala en <b>MueblesYa</b> (pestaña Decoración) o con <b>Don Chuy</b>, que trae piezas únicas.</li>`
          : `<li class="pl-empty">Sin muebles guardados. Cómpralos en <b>MueblesYa</b>: llegan en una <b>caja azul</b> afuera.</li>`;
    };

    // Arrastrar desde la barra: empieza cuando el puntero se mueve un poquito; un toque lo pone solo.
    const overBar = (x, y) => {
      const b = bar.getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    };
    list.onclick = (e) => {
      const out = e.target.closest('[data-store-out]');
      if (out) progress.storeOutside(out.dataset.storeOut);
    };
    list.onpointerdown = (e) => {
      const btn = e.target.closest('[data-item]');
      if (!btn || e.button > 0) return;
      e.preventDefault();
      const itemId = btn.dataset.item;
      if (CATALOG_BY_ID[itemId].mount === 'outside') {
        // La banqueta tiene lugares fijos: con un toque se pone en el siguiente libre.
        const once = (ev) => {
          if (ev.pointerId !== e.pointerId) return;
          window.removeEventListener('pointerup', once);
          if (!progress.placeFromStash(itemId)) this.game.hud.notices.toast('Ya no hay lugar en la banqueta: guarda algo primero.');
          else this.game.hud.notices.toast('¡Listo! Ya está afuera, en la banqueta.');
        };
        window.addEventListener('pointerup', once);
        return;
      }
      const x0 = e.clientX;
      const y0 = e.clientY;
      let dragging = false;
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId || dragging || Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
        dragging = true;
        cleanup();
        this.game.buildMode.startFromStash(itemId, ev, overBar);
      };
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        cleanup();
        if (dragging) return;
        const reason = this.game.buildMode.blockedReason();
        if (reason) return this.game.hud.notices.toast(reason);
        const id = progress.placeFromStash(itemId);
        if (!id) return this.game.hud.notices.toast('Ya no cabe en la tienda: guarda o acomoda algo.');
        this.game.stockInput.select(id);
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    this._renderPlanoItems = renderItems;
    renderItems();

    this._refresh = () => {
      const back = [...inventory.backstock.values()].reduce((a, b) => a + b, 0);
      const empty = [...inventory.sections.values()].filter((s) => s.qty === 0).length;
      const trash = this.game.trash.count;
      r.querySelector('.rail-stats').innerHTML =
        `<span title="Unidades en la bodega">${px('box')} ${back}</span><span title="Secciones vacías" class="${empty ? 'is-warn' : ''}">▢ ${empty}</span>` +
        `<span title="Basura en el piso: clic o pasa el cursor encima" class="${trash ? 'is-warn' : ''}">${px('trash')} ${trash}</span>`;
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
