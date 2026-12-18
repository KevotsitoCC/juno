/**
 * Feedback 2026-12-18: animación de los animalitos del kit (tools/blender/staff_kit.py), hecha en código como la del
 * prota: sin esqueleto, cada pieza gira desde su articulación.
 *
 * Reglas de arte (no lineal, no simétrico):
 *  - Al caminar, las piernas van con easing (seno "apretado"), los brazos un poquito atrasados (follow-through)
 *    y el cuerpo rebota con squash & stretch.
 *  - La cabeza sigue al cuerpo con un resorte (se pasa tantito y regresa: overshoot).
 *  - La cola se mueve con retraso y a otro ritmo; si está contento, más rápido y más amplio.
 *  - Parado: respira y de vez en cuando voltea a ver a otro lado (con resorte).
 */

/** Seno con easing: se queda más tiempo en los extremos (paso con peso). */
const easeSin = (x) => {
  const s = Math.sin(x);
  return Math.sign(s) * Math.pow(Math.abs(s), 0.7);
};

/** Resorte amortiguado (overshoot natural). st = { v, x }. */
function spring(st, target, dt, k = 60, damp = 9) {
  const a = (target - st.x) * k - st.v * damp;
  st.v += a * dt;
  st.x += st.v * dt;
  return st.x;
}

function state(model) {
  return (model.userData.anim ??= { phase: Math.random() * 6, t: Math.random() * 10, look: { x: 0, v: 0 }, lookTarget: 0, nextLook: 2, tilt: { x: 0, v: 0 } });
}

/**
 * Bípedo (raccoon, bulldog, axolotl, bunny).
 * @param {{moving?:boolean, sweeping?:boolean, happy?:boolean, sitting?:boolean}} o
 */
export function animateBiped(model, dt, o = {}) {
  const p = model.userData.parts;
  if (!p) return;
  const s = state(model);
  dt = Math.min(dt, 0.1);
  s.t += dt;
  s.phase += dt * (o.moving ? 9 : 0);
  const w = o.moving ? 1 : 0;
  const step = easeSin(s.phase);
  const rest = (part) => part.userData.rest;
  if (p.legL) p.legL.rotation.x = rest(p.legL).rot.x + step * 0.55 * w;
  if (p.legR) p.legR.rotation.x = rest(p.legR).rot.x - step * 0.55 * w;
  const arm = easeSin(s.phase - 0.35); // brazos atrasaditos
  if (p.armL) p.armL.rotation.x = rest(p.armL).rot.x - arm * 0.5 * w;
  if (p.armR) {
    p.armR.rotation.x = o.sweeping ? rest(p.armR).rot.x + Math.sin(s.t * 9) * 0.45 - 0.2 : rest(p.armR).rot.x + arm * 0.5 * w;
    p.armR.rotation.z = o.sweeping ? Math.sin(s.t * 4.5) * 0.25 : 0;
  }
  if (p.body) {
    const bounce = Math.abs(Math.sin(s.phase)) * w;
    const breath = Math.sin(s.t * 2.1) * 0.018 * (1 - w);
    p.body.position.y = rest(p.body).pos.y + bounce * 0.035;
    p.body.scale.set(1 + bounce * 0.025 - breath * 0.5, 1 - bounce * 0.04 + breath, 1);
  }
  // Cabeza: rebota con el paso (un poco tarde) y voltea con resorte.
  s.nextLook -= dt;
  if (s.nextLook <= 0) {
    s.nextLook = 1.6 + Math.random() * 3.5;
    s.lookTarget = o.moving ? 0 : (Math.random() - 0.5) * 1.1;
  }
  if (p.head) {
    const r = rest(p.head);
    p.head.rotation.y = r.rot.y + spring(s.look, s.lookTarget, dt);
    p.head.rotation.z = r.rot.z + spring(s.tilt, Math.sin(s.phase - 0.6) * 0.08 * w + (o.happy ? Math.sin(s.t * 6) * 0.12 : 0), dt, 40, 7);
    p.head.position.y = r.pos.y + Math.abs(Math.sin(s.phase - 0.5)) * 0.025 * w;
  }
  if (p.tail) {
    const fast = o.happy ? 3 : o.moving ? 1.6 : 1;
    p.tail.rotation.z = rest(p.tail).rot.z + Math.sin(s.t * 3.2 * fast - 0.8) * (o.happy ? 0.5 : 0.25);
    p.tail.rotation.x = rest(p.tail).rot.x + Math.sin(s.t * 1.7) * 0.08;
  }
}

/** Cuadrúpedo (pet_dog). */
export function animateDog(model, dt, o = {}) {
  const p = model.userData.parts;
  if (!p) return;
  const s = state(model);
  dt = Math.min(dt, 0.1);
  s.t += dt;
  s.phase += dt * (o.moving ? 11 : 0);
  const w = o.moving ? 1 : 0;
  const a = easeSin(s.phase) * 0.6 * w;
  const r = (k) => p[k]?.userData.rest.rot.x ?? 0;
  if (p.legFL) p.legFL.rotation.x = r('legFL') + a;
  if (p.legBR) p.legBR.rotation.x = r('legBR') + a;
  if (p.legFR) p.legFR.rotation.x = r('legFR') - a;
  if (p.legBL) p.legBL.rotation.x = r('legBL') - a;
  if (o.sitting && !o.moving) {
    // Sentado: patas de atrás dobladas y el cuerpo inclinado hacia atrás.
    if (p.legBL) p.legBL.rotation.x = r('legBL') - 1.1;
    if (p.legBR) p.legBR.rotation.x = r('legBR') - 1.1;
  }
  if (p.body) {
    p.body.rotation.x = o.sitting && !o.moving ? -0.32 : 0;
    p.body.position.y = p.body.userData.rest.pos.y + Math.abs(Math.sin(s.phase)) * 0.02 * w - (o.sitting && !o.moving ? 0.05 : 0);
  }
  s.nextLook -= dt;
  if (s.nextLook <= 0) {
    s.nextLook = 1.2 + Math.random() * 3;
    s.lookTarget = o.moving ? 0 : (Math.random() - 0.5) * 1.2;
  }
  if (p.head) {
    p.head.rotation.y = spring(s.look, s.lookTarget, dt);
    p.head.rotation.z = spring(s.tilt, o.happy ? Math.sin(s.t * 5) * 0.2 : 0, dt, 40, 7);
  }
  if (p.tail) p.tail.rotation.z = Math.sin(s.t * (o.happy ? 16 : 5)) * (o.happy ? 0.6 : 0.3);
}

/** Perico en su percha: cabeza curiosa, cuerpo que se balancea y cola que sigue tarde. */
export function animateParrot(model, dt, o = {}) {
  const p = model.userData.parts;
  if (!p) return;
  const s = state(model);
  s.t += Math.min(dt, 0.1);
  s.nextLook -= dt;
  if (s.nextLook <= 0) {
    s.nextLook = 0.5 + Math.random() * 1.8; // los pericos voltean a cada rato y de golpe
    s.lookTarget = (Math.random() - 0.5) * 1.6;
  }
  if (p.head) {
    p.head.rotation.y = spring(s.look, s.lookTarget, dt, 120, 11);
    p.head.rotation.z = Math.sin(s.t * 1.3) * 0.12;
  }
  if (p.body) p.body.rotation.z = (o.whistle ? Math.sin(s.t * 30) * 0.08 : 0) + Math.sin(s.t * 0.9) * 0.04;
  if (p.tail) p.tail.rotation.x = Math.sin(s.t * 0.9 - 0.7) * 0.12;
}
