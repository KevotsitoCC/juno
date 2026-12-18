import * as THREE from 'three';
import { SFX } from '../audio/sfx.js';
import { CURSORS } from '../ui/cursors.js';
import { breakDown, DENOMINATION_BY_VALUE } from '../data/money.js';
import { SPECIALS_CONFIG as CFG } from '../data/gameConfig.js';

/**
 * Etapa 24 (lista del equipo 2026-12-17): ratero, billetes falsos + detector, Don Beto (fiado) y clientes mañosos.
 *
 * RATERO (desde el día CFG.thief.fromDay, a veces): entra como cliente, se guarda lo que agarra y en vez de hacer
 *   fila se va directo a la puerta. Cuando se guarda algo le sale un "!" rojo y un aviso. Si lo TOCAS antes de que
 *   salga (en cualquier vista), lo cachas: suelta la mercancía (regresa a la bodega), sale corriendo y sube tu
 *   reputación. Si se escapa, perdiste esos productos. (El guardia de la Etapa 26 lo cacha solo.)
 *
 * BILLETES FALSOS (desde CFG.fake.fromDay): a veces un cliente paga con un billete falso de $100 o más. En la
 *   charola se ve un poco deslavado. Con el DETECTOR (aparato de MueblesYa, junto a la charola) se prende rojo,
 *   suena y el cliente lo cambia por uno bueno. Sin detector se cuela: al día siguiente el banco te lo rechaza
 *   y pierdes ese dinero.
 *
 * DON BETO (mini historia del fiado): un señor de sombrero llega y pide que le fíes. Si le fías, se lleva sus
 *   cosas sin pagar y al día siguiente regresa a pagarte con algo extra (cada vez un poco más). Si le dices que no,
 *   se va triste y no vuelve. Si tienes puesto el letrero "Hoy no fío", lo lee, paga y no pide. Tras 3 fiados
 *   cumplidos te recomienda con sus compadres (+reputación) y la historia termina.
 *
 * CLIENTES MAÑOSOS (desde CFG.tricky.fromDay): a veces un cliente normal hace trampa con palabras:
 *   - "¿No que estaba en oferta?" → si le das por su lado, le cobras menos.
 *   - "Le di un billete de $500" (pagó con menos) → si le crees, le das cambio de más.
 *   Se contesta como las preguntas de siempre (1 / 2). Lo correcto es revisar la charola.
 */
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class Specials {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.thieves = [];
    this.thiefAt = null; // hora del ratero de hoy (o null)
    this.pendingFake = 0; // billetes falsos que se colaron hoy (el banco los rechaza mañana)
    this.beto = { stage: 0, owes: 0, nextDay: CFG.beto.firstDay, gone: false, done: false, visitAt: null, mode: null };
    this._betoToday = null;
    this._detectorSeen = false;
    this._marker = makeMarkerTexture();

    const ev = game.events;
    ev.on('day:start', ({ day }) => this._newDay(day));
    ev.on('thief:stole', ({ customer }) => this._stole(customer));
    ev.on('checkout:begin', ({ customer, checkout }) => this._begin(customer, checkout));
    ev.on('checkout:pay', ({ customer, checkout }) => this._pay(customer, checkout));
    ev.on('checkout:sale', ({ fake }) => fake && (this.pendingFake += fake));
    ev.on('progress:changed', () => this._refreshDetector());

    canvas.addEventListener('pointerdown', (e) => this._onDown(e), { capture: true });
    canvas.addEventListener('pointermove', (e) => this._onMove(e), { capture: true });
    this._buildDetector();
  }

  get day() {
    return this.game.dayCycle.day;
  }

  // ------------------------------------------------------------------ Día

  _newDay(day) {
    // Billetes falsos de ayer: el banco los rechaza.
    if (this.pendingFake > 0) {
      const lost = this.pendingFake;
      this.pendingFake = 0;
      this.game.wallet.lose(lost);
      this.game.events.emit('fake:rejected', { amount: lost });
      setTimeout(() => this._toast(`El banco te rechazó un billete falso: perdiste $${lost}. Un detector de billetes (MueblesYa) lo evita.`), 3000);
    }
    // Ratero de hoy.
    this.thiefAt = day >= CFG.thief.fromDay && Math.random() < CFG.thief.chance ? rand(CFG.thief.hours[0], CFG.thief.hours[1]) : null;
    // Don Beto.
    const b = this.beto;
    b.visitAt = null;
    b.mode = null;
    if (!b.gone && !b.done) {
      if (b.owes > 0) {
        b.mode = 'pay';
        b.visitAt = rand(9, 12);
      } else if (day >= b.nextDay) {
        b.mode = 'ask';
        b.visitAt = rand(10, 17);
      }
    }
  }

  update(dt) {
    const g = this.game;
    const dc = g.dayCycle;
    if (dc.isOpen) {
      if (this.thiefAt != null && dc.hour >= this.thiefAt) {
        this.thiefAt = null;
        const c = g.customers.spawnSpecial({ typeId: 'ratero', items: 1, special: { thief: true } });
        if (c) this._dressThief(c);
      }
      const b = this.beto;
      if (b.visitAt != null && dc.hour >= b.visitAt) {
        b.visitAt = null;
        const c = g.customers.spawnSpecial({ typeId: 'beto', items: 0, special: { beto: b.mode } });
        if (c) this._dressBeto(c);
        else b.visitAt = dc.hour + 1; // no hay qué comprar: vuelve en una hora
      }
    }
    // Ratero: el "!" lo sigue; si salió con mercancía, se escapó.
    for (const c of this.thieves) {
      const m = c.special.marker;
      if (m) {
        m.visible = c.basket.length > 0 && !c.special.caught && c.state !== 'gone';
        m.position.y = 2.05 + Math.abs(Math.sin(performance.now() * 0.008)) * 0.08;
      }
      if (c.state === 'gone' && !c.special.done) {
        c.special.done = true;
        if (!c.special.caught && c.basket.length) {
          const names = c.basket.map((p) => p.name.toLowerCase()).join(', ');
          this._toast(`El ratero se escapó con: ${names}.`);
          g.events.emit('thief:escaped', { products: [...c.basket] });
        }
      }
    }
    this.thieves = this.thieves.filter((c) => c.state !== 'gone');
    if (this._ledT > 0) {
      this._ledT -= dt;
      if (this._ledT <= 0) this._setLed('idle');
    }
  }

  // ------------------------------------------------------------------ Ratero

  _dressThief(c) {
    this.thieves.push(c);
    // Zona de clic (el modelo animado es difícil de atinar).
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.8, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.9;
    hit.userData.thiefHit = true;
    c.model.add(hit);
    c.special.hit = hit;
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._marker, depthTest: false, transparent: true }));
    marker.scale.set(0.42, 0.42, 1);
    marker.renderOrder = 14;
    marker.visible = false;
    marker.raycast = () => {};
    c.model.add(marker);
    c.special.marker = marker;
    // Gorrita negra: se le nota algo "sospechoso".
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.9 }));
    cap.position.y = 1.58;
    c.model.add(cap);
  }

  _stole(c) {
    if (!c.special?.thief) return;
    SFX.error();
    this._toast('¡Un cliente se guardó algo y va a la puerta! Tócalo antes de que salga.');
    // Etapa 26: el guardia lo cacha solo.
    if (this.game.staff?.has?.('security')) setTimeout(() => this.catchThief(c, true), 1200);
  }

  /** Cachaste al ratero (o el guardia): suelta la mercancía y sale corriendo. */
  catchThief(c, byGuard = false) {
    if (!c?.special?.thief || c.special.caught || !c.basket.length || c.state === 'gone') return false;
    c.special.caught = true;
    for (const p of c.basket) this.game.inventory.addBackstock(p.id, 1);
    const n = c.basket.length;
    c.basket = [];
    c.wants = [];
    c._speedFactor = 1.9;
    c.say(byGuard ? '¡Suélteme! Ya, ya, aquí está…' : '¡Ay! Perdón, perdón… ya me iba.', 'sad');
    if (c.state !== 'leaving') c.leave('caught');
    SFX.sparkle();
    this.game.reputation?.add(CFG.thief.catchRep, 'thief_caught');
    this._toast(byGuard ? `Tu guardia cachó al ratero: ${n} producto(s) regresaron a la bodega.` : `¡Lo cachaste! ${n} producto(s) regresaron a la bodega.`);
    this.game.events.emit('thief:caught', { byGuard });
    return true;
  }

  _thiefAt(e) {
    const live = this.thieves.filter((c) => c.special.hit && c.basket.length && !c.special.caught && c.state !== 'gone');
    if (!live.length || this.game.cameraRig.isMoving || this.game.computer?.isOpen) return null;
    const r = this.canvas.getBoundingClientRect();
    _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.game.cameraRig.camera);
    const hit = _ray.intersectObjects(live.map((c) => c.special.hit), false)[0];
    return hit ? live.find((c) => c.special.hit === hit.object) : null;
  }

  _onDown(e) {
    if (e.button !== 0) return;
    const c = this._thiefAt(e);
    if (!c) return;
    e.stopImmediatePropagation();
    this.catchThief(c);
  }

  _onMove(e) {
    if (this._thiefAt(e)) this.canvas.style.cursor = CURSORS.point;
  }

  // ------------------------------------------------------------------ Caja: Don Beto y mañosos

  _begin(c, ck) {
    if (c.special?.beto) return this._betoBegin(c, ck);
    if (c.special || ck.question || this.day < CFG.tricky.fromDay) return;
    if (Math.random() >= CFG.tricky.chance) return;
    if (Math.random() < 0.5) this._trickDiscount(c, ck);
    else c.special = { trickPaid: true }; // la trampa del billete sale al pagar
  }

  _trickDiscount(c, ck) {
    const off = Math.max(5, Math.round((ck.total * 0.2) / 5) * 5);
    if (off >= ck.total) return;
    const q = {
      special: true,
      text: `Oiga, ¿no que esto estaba en oferta? Déjemelo en $${ck.total - off}, ¿no?`,
      answers: [
        { text: 'No hay oferta, ese es el precio.', good: true, reply: 'Ah… bueno, ya ni modo. Era broma.', mood: 'neutral' },
        { text: 'Ándele, pues.', good: false, reply: 'Jeje, gracias.', mood: 'happy' },
      ],
      onAnswer: (i) => {
        if (i === 1) {
          ck.total -= off;
          this._toast(`Le cobraste $${off} menos. No había oferta: ¡te ganó con palabras!`);
          this.game.events.emit('tricky:lost', { amount: off });
        } else this._toast('Bien: los precios no se cambian solo porque alguien lo pida.');
        ck._emit();
      },
    };
    ck.question = { q, answered: false };
    c.say(q.text, 'neutral');
  }

  _pay(c, ck) {
    if (!c) return;
    // Billete falso (no Don Beto ni el mañoso del billete: ya traen su propia historia).
    if (!c.special && this.day >= CFG.fake.fromDay && Math.random() < CFG.fake.chance) {
      const bills = breakDown(ck.paid).filter((v) => DENOMINATION_BY_VALUE[v]?.kind === 'bill' && v >= 100);
      if (bills.length) {
        ck.fakeBill = bills[0];
        if (this.hasDetector) setTimeout(() => this._detect(c, ck), 650);
      }
    }
    if (c.special?.trickPaid) setTimeout(() => this._trickPaid(c, ck), 900);
  }

  _detect(c, ck) {
    if (ck.customer !== c || !ck.fakeBill) return;
    this._setLed('bad');
    SFX.error();
    c.say('¡¿Falso?! Ay, no me di cuenta… tenga, este sí es bueno.', 'sad');
    if (!this._detectorSeen) this._toast('¡El detector encontró un billete falso! El cliente te lo cambió.');
    this._detectorSeen = true;
    setTimeout(() => {
      ck.swapFake();
      this._setLed('good');
    }, 900);
    this.game.events.emit('fake:detected', {});
  }

  _trickPaid(c, ck) {
    if (ck.customer !== c || ck.phase !== 'paying' || ck.question) return;
    const claim = [50, 100, 200, 500].find((v) => v > ck.paid) ?? null;
    if (!claim) return;
    const diff = claim - ck.paid;
    const q = {
      special: true,
      text: `Oiga, yo le di un billete de $${claim}, ¿eh? No se vaya a equivocar con el cambio.`,
      answers: [
        { text: `No, me dio $${ck.paid}. Mire la charola.`, good: true, reply: 'Ah… sí, sí, es cierto. Me confundí.', mood: 'neutral' },
        { text: 'Ah, perdón, ahorita le doy más cambio.', good: false, reply: 'Así me gusta.', mood: 'happy' },
      ],
      onAnswer: (i) => {
        if (i === 1) {
          ck.paid = claim; // le das cambio como si hubiera pagado eso
          this._toast(`Le creíste: le darás $${diff} de más. Revisa siempre la charola antes de dar cambio.`);
          this.game.events.emit('tricky:lost', { amount: diff });
        } else this._toast('¡Bien! Revisar la charola te salvó de dar cambio de más.');
        ck._emit();
      },
    };
    ck.question = { q, answered: false };
    c.say(q.text, 'neutral');
    ck._emit();
  }

  _dressBeto(c) {
    // Sombrero de palma.
    const straw = new THREE.MeshStandardMaterial({ color: 0xd9b56a, roughness: 0.95 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 14), straw);
    brim.position.y = 1.56;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.13, 12), straw);
    top.position.y = 1.63;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.03, 12), new THREE.MeshStandardMaterial({ color: 0x6b2c1c }));
    band.position.y = 1.585;
    c.model.add(brim, top, band);
  }

  _betoBegin(c, ck) {
    const b = this.beto;
    if (c.special.beto === 'pay') {
      const bonus = Math.round(b.owes * (CFG.beto.bonus[Math.min(b.stage, CFG.beto.bonus.length) - 1] ?? 0.3));
      const total = b.owes + bonus;
      this.game.wallet.receive(total);
      b.owes = 0;
      b.nextDay = this.day + CFG.beto.everyDays;
      this.game.reputation?.add(1, 'beto_paid');
      SFX.sparkle();
      if (b.stage >= CFG.beto.chapters) {
        b.done = true;
        this.game.reputation?.add(CFG.beto.finalRep, 'beto_paid');
        c.say(`Aquí está lo que le debo, $${total - bonus}, y $${bonus} de agradecimiento. Ya les dije a mis compadres que aquí sí lo tratan a uno bien.`, 'happy');
        this._toast(`Don Beto te pagó $${total} y te recomendó con sus compadres. ¡Confiar en él valió la pena!`);
      } else {
        const gift = ['unos tamales de mi señora', 'un pan dulce', 'unas naranjas de mi huerta'][b.stage - 1] ?? 'un detallito';
        c.say(`Como le prometí: aquí están sus $${total - bonus}, y $${bonus} más por la confianza. Le traje ${gift}.`, 'happy');
        this._toast(`Don Beto cumplió: te pagó $${total - bonus} + $${bonus} de agradecimiento.`);
      }
      this.game.events.emit('beto:paid', { amount: total, bonus });
      return;
    }
    // Pide fiado. Si está puesto el letrero "Hoy no fío", ni pregunta.
    const sign = [...this.game.furniture.items.values()].some((f) => f.type === 'deco_sign_fio');
    if (sign) {
      b.nextDay = this.day + CFG.beto.everyDays;
      c.say('Ah, ya vi su letrero: hoy no fía. Ni modo, aquí está, mijo.', 'neutral');
      return;
    }
    const q = {
      special: true,
      text: `Buenas, mijo. ¿Me lo fía? Ando corto. Mañana sin falta le pago, palabra de Beto.`,
      answers: [
        { text: 'Sí, Don Beto, se lo fío.', good: true, reply: '¡Dios se lo pague! Mañana vengo, ya verá.', mood: 'happy' },
        { text: 'No, aquí no se fía.', good: false, reply: 'Ah… está bien, mijo. Ya no lo molesto.', mood: 'sad' },
      ],
      onAnswer: (i) => {
        if (i === 0) {
          b.owes = ck.total;
          b.stage += 1;
          this._toast(`Le fiaste $${ck.total} a Don Beto. Dijo que mañana te paga.`);
          this.game.events.emit('beto:credit', { amount: ck.total });
          setTimeout(() => c.served(), 700);
        } else {
          b.gone = true;
          for (const it of ck.items) this.game.inventory.addBackstock(it.product.id, 1);
          this.game.events.emit('beto:refused', {});
          setTimeout(() => c.leave('refused'), 700);
        }
      },
    };
    ck.question = { q, answered: false };
    c.say(q.text, 'neutral');
  }

  // ------------------------------------------------------------------ Detector de billetes

  get hasDetector() {
    return !!this.game.progress?.has('detector');
  }

  /** Aparatito junto a la charola: base gris, lámpara morada y una lucecita (verde = bueno, rojo = falso). */
  _buildDetector() {
    // Mismo marco que la charola (raíz de las cosas de la caja); va donde antes estaba la libreta.
    const counter = this.game.checkout?.tray?.parent ?? this.game.furniture.items.get('counter')?.object;
    if (!counter) return;
    const g = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.6 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x9aa1ad, roughness: 0.5 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.14), grey);
    base.position.y = 0.02;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.03), dark);
    back.position.set(0, 0.08, -0.055);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.1), dark);
    hood.position.set(0, 0.14, -0.015);
    this._uv = new THREE.MeshStandardMaterial({ color: 0x7d4dff, emissive: 0x6a2cff, emissiveIntensity: 1.2 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.025), this._uv);
    lamp.position.set(0, 0.123, -0.01);
    this._led = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, emissive: 0x000000 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.01), this._led);
    led.position.set(0.075, 0.025, 0.072); // al frente, del lado del cajero
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.004), this._uv); // rayita morada al frente
    glow.position.set(-0.02, 0.025, 0.071);
    g.add(base, back, hood, lamp, led, glow);
    g.traverse((o) => o.isMesh && (o.castShadow = true));
    g.position.set(0.3, 1.01, -0.2);
    g.rotation.y = Math.PI + 0.35; // la ranura y la luz miran al cajero
    g.scale.setScalar(0.7);
    counter.add(g);
    this.detector = g;
    this._refreshDetector();
  }

  _refreshDetector() {
    if (this.detector) this.detector.visible = this.hasDetector;
  }

  _setLed(state) {
    if (!this._led) return;
    const c = state === 'bad' ? 0xff2a2a : state === 'good' ? 0x38e05a : 0x000000;
    this._led.color.setHex(state === 'idle' ? 0x2a2a2a : c);
    this._led.emissive.setHex(c);
    this._led.emissiveIntensity = state === 'idle' ? 0 : 1.6;
    this._ledT = state === 'idle' ? 0 : 1.6;
  }

  _toast(text) {
    this.game.hud?.notices?.toast(text);
  }

  // ------------------------------------------------------------------ Partida

  serialize() {
    const { stage, owes, nextDay, gone, done } = this.beto;
    return { beto: { stage, owes, nextDay, gone, done }, pendingFake: this.pendingFake, detectorSeen: this._detectorSeen };
  }

  load(data = {}) {
    Object.assign(this.beto, data.beto ?? {}, { visitAt: null, mode: null });
    this.pendingFake = data.pendingFake ?? 0;
    this._detectorSeen = !!data.detectorSeen;
    this._refreshDetector();
  }
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}

/** "!" rojo para el ratero (sprite pixel). */
function makeMarkerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#1d1f24';
  x.beginPath();
  x.arc(16, 16, 15, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#ff3b3b';
  x.beginPath();
  x.arc(16, 16, 12, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#fff';
  x.fillRect(14, 6, 5, 13);
  x.fillRect(14, 22, 5, 5);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
