import * as THREE from 'three';

/**
 * Gaviotas (Etapa 14). Tijuana está junto al mar: en lugar de pájaros genéricos, cruzan gaviotas.
 * Modelo: tools/blender/city_kit.py → "gull" con alas en dos tramos (hombro y codo).
 *
 * Animación procedural, sin clips (barata y nunca igual):
 *  - Aleteo asimétrico: la bajada es rápida y se pasa un poco (overshoot); la subida es lenta y suave.
 *  - Las puntas van con retraso (follow-through) y se doblan al subir el ala, como un ala de verdad.
 *  - El cuerpo sube cuando el ala baja y cabecea un poco.
 *  - Planeo: tras 3–6 aletazos planea 1–2.5 s. Antes de planear da un aletazo más fuerte (anticipación);
 *    al volver a aletear empieza con el ala arriba.
 *  - Cada gaviota tiene su ritmo, se mece de lado (y se inclina en la curva) y la formación "respira".
 */

const TOP = 0.75; // ángulo del hombro arriba (rad)
const BOTTOM = -0.5; // abajo
const DOWN = 0.42; // fracción del ciclo que dura la bajada

const easeOutBack = (t) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Ángulo del hombro para una fase del aleteo (0-1). amp agranda el aletazo. */
function shoulder(p, amp = 1) {
  p = ((p % 1) + 1) % 1;
  const top = TOP * amp;
  const bottom = BOTTOM * amp;
  if (p < DOWN) return top + (bottom - top) * easeOutBack(p / DOWN);
  return bottom + (top - bottom) * easeInOutSine((p - DOWN) / (1 - DOWN));
}

export class Gull {
  /** @param {THREE.Object3D} model  copia de la pieza "gull" del kit */
  constructor(model) {
    this.root = new THREE.Group();
    this.body = model;
    this.root.add(model);
    const find = (n) => model.getObjectByName(n);
    this.wl = find('gull_wing_L');
    this.wr = find('gull_wing_R');
    this.tl = find('gull_tip_L');
    this.tr = find('gull_tip_R');
    this.root.visible = false;
    this.reset();
  }

  reset() {
    this.rate = 2.4 + Math.random() * 0.9; // aletazos por segundo
    this.phase = Math.random();
    this.mode = 'flap';
    this.flaps = 3 + Math.floor(Math.random() * 4);
    this.glide = 0; // 0 = aleteando · 1 = planeando (mezcla suave)
    this.glideLeft = 0;
    this.sway = Math.random() * 10;
    this.swayRate = 0.5 + Math.random() * 0.4;
    this.amp = 1;
    this._prevSway = 0;
  }

  update(dt, t) {
    // --- Máquina de estados: aletear ↔ planear
    if (this.mode === 'flap') {
      const before = this.phase;
      this.phase += this.rate * dt;
      if (Math.floor(this.phase) > Math.floor(before)) {
        this.flaps--;
        this.amp = this.flaps === 1 ? 1.25 : 1; // el último aletazo es más fuerte (anticipación del planeo)
        if (this.flaps <= 0) {
          this.mode = 'glide';
          this.glideLeft = 1 + Math.random() * 1.5;
        }
      }
    } else {
      this.glideLeft -= dt;
      if (this.glideLeft <= 0) {
        this.mode = 'flap';
        this.flaps = 3 + Math.floor(Math.random() * 4);
        this.phase = Math.floor(this.phase) + 0.62; // retoma con el ala subiendo
        this.amp = 1;
      }
    }
    const target = this.mode === 'glide' ? 1 : 0;
    this.glide += (target - this.glide) * (1 - Math.exp(-dt * 5));

    // --- Alas
    const p = this.phase;
    const flapS = shoulder(p, this.amp);
    const lagged = shoulder(p - 0.1, this.amp);
    const up = ((p % 1) + 1) % 1 >= DOWN ? Math.sin((Math.PI * (((p % 1) + 1) % 1 - DOWN)) / (1 - DOWN)) : 0;
    const flapTip = (lagged - flapS) * 0.9 - up * 0.55; // retraso + se dobla al subir
    const glideS = 0.1 + Math.sin(t * 2.1 + this.sway) * 0.05;
    const glideTip = -0.1 + Math.sin(t * 3.3 + this.sway) * 0.04;
    const s = THREE.MathUtils.lerp(flapS, glideS, this.glide);
    const k = THREE.MathUtils.lerp(flapTip, glideTip, this.glide);
    this.wl.rotation.z = s;
    this.wr.rotation.z = -s;
    this.tl.rotation.z = k;
    this.tr.rotation.z = -k;

    // --- Cuerpo: sube cuando el ala baja, cabecea y se inclina al mecerse
    const bob = -lagged * 0.07 * (1 - this.glide);
    this.sway += dt * this.swayRate;
    const side = Math.sin(this.sway) * 0.5;
    const vel = (side - this._prevSway) / Math.max(dt, 1e-3);
    this._prevSway = side;
    this.body.position.set(side, bob + Math.sin(this.sway * 0.7) * 0.25, 0);
    this.body.rotation.x = -lagged * 0.08 * (1 - this.glide) - 0.04 * this.glide;
    this.body.rotation.z = THREE.MathUtils.clamp(-vel * 0.35, -0.35, 0.35);
  }
}
