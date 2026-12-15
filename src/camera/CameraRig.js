import * as THREE from 'three';

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const REFERENCE_ASPECT = 16 / 9;
const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _focus = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _offset = new THREE.Quaternion();

/** Orientación (cuaternión) de una cámara en `eye` mirando a `target`. */
function lookQuaternion(eye, target, out = new THREE.Quaternion()) {
  _m.lookAt(eye, target, UP);
  return out.setFromRotationMatrix(_m);
}

/**
 * Cámara fija con perspectiva. No es libre: va de un encuadre (preset)
 * a otro con una transición suave.
 *  - La posición se interpola en línea recta o siguiendo una ruta (waypoints)
 *    para no atravesar paredes.
 *  - La orientación se interpola con slerp, así los giros de la vista de
 *    cajero (estilo FNAF) rotan de forma natural.
 * En pantallas más angostas que 16:9 amplía el FOV para no recortar la escena.
 */
export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 150); // near 0.1: el doble de precisión de profundidad de lejos (menos z-fighting)
    this.aspect = aspect;
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._fov = 45;
    this._from = null;
    this._to = null;
    this._curve = null;
    this._t = 1;
    this._duration = 1;
    this._onComplete = null;
    // Mirada libre: pequeño giro extra (radianes) sobre el encuadre, que sigue al mouse.
    this._look = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0 };
  }

  /** Mirada libre alrededor del encuadre actual (yaw + = izquierda, pitch + = arriba). */
  setLookOffset(yaw, pitch) {
    this._look.toYaw = yaw;
    this._look.toPitch = pitch;
  }

  /**
   * Va a un preset { position, target, fov }.
   * @param {object} o  instant, duration (s), path (waypoints [[x,y,z],...]),
   *   via (punto [x,y,z] a mirar a mitad del giro: fija el sentido de giros de 180°),
   *   lookPath (puntos a los que mira la cámara en cada waypoint; misma cantidad que path),
   *   onComplete
   */
  goTo(preset, { instant = false, duration = 1.1, path = null, via = null, lookPath = null, onComplete = null } = {}) {
    const pos = new THREE.Vector3(...preset.position);
    const to = {
      pos,
      quat: lookQuaternion(pos, new THREE.Vector3(...preset.target)),
      fov: preset.fov,
    };
    this._onComplete = onComplete;
    this._viaQuat = null;
    this._focusCurve = null;

    if (instant) {
      this._pos.copy(to.pos);
      this._quat.copy(to.quat);
      this._fov = to.fov;
      this._t = 1;
      this._curve = null;
      this._apply();
      this._finish();
      return;
    }
    this._from = { pos: this._pos.clone(), quat: this._quat.clone(), fov: this._fov };
    this._to = to;
    this._curve = path?.length
      ? new THREE.CatmullRomCurve3([this._pos.clone(), ...path.map((p) => new THREE.Vector3(...p)), pos], false, 'centripetal')
      : null;
    // Enfoque: la cámara mira a un punto que también recorre una curva
    // (permite alejarse sin perder de vista algo, p. ej. el cajero).
    if (this._curve && lookPath?.length === path.length) {
      const startFocus = new THREE.Vector3(0, 0, -3).applyQuaternion(this._quat).add(this._pos);
      this._focusCurve = new THREE.CatmullRomCurve3(
        [startFocus, ...lookPath.map((p) => new THREE.Vector3(...p)), new THREE.Vector3(...preset.target)],
        false,
        'centripetal',
      );
    }
    // La orientación intermedia se calcula desde la posición final (giros en el lugar).
    if (via) this._viaQuat = lookQuaternion(pos, new THREE.Vector3(...via));
    this._t = 0;
    this._duration = duration;
  }

  get isMoving() {
    return this._t < 1;
  }

  /** Pequeño temblor de cámara (p. ej. el "¡Ding!" del microondas). */
  shake(strength = 0.01, duration = 0.3) {
    this._shake = { strength, duration, t: 0 };
  }

  update(dt) {
    this._updateMove(dt);
    const L = this._look;
    const k = Math.min(1, dt * 7);
    if (Math.abs(L.toYaw - L.yaw) + Math.abs(L.toPitch - L.pitch) > 1e-4) {
      L.yaw += (L.toYaw - L.yaw) * k;
      L.pitch += (L.toPitch - L.pitch) * k;
      if (this._t >= 1) this._apply();
    }
    if (this._shake) {
      const s = this._shake;
      s.t += dt;
      const k = 1 - s.t / s.duration;
      if (k <= 0) {
        this._shake = null;
        this.camera.position.copy(this._pos);
      } else {
        const a = s.strength * k * k;
        this.camera.position.set(this._pos.x + (Math.random() - 0.5) * a, this._pos.y + (Math.random() - 0.5) * a, this._pos.z + (Math.random() - 0.5) * a);
      }
    }
  }

  _updateMove(dt) {
    if (this._t >= 1) return;
    this._t = Math.min(1, this._t + dt / this._duration);
    const e = easeInOutCubic(this._t);
    if (this._curve) this._curve.getPoint(e, this._pos);
    else this._pos.lerpVectors(this._from.pos, this._to.pos, e);
    if (this._focusCurve) {
      lookQuaternion(this._pos, this._focusCurve.getPoint(e, _focus), this._quat);
    } else if (this._viaQuat) {
      // Giro en dos mitades: inicio → intermedio → final.
      if (e < 0.5) this._quat.slerpQuaternions(this._from.quat, this._viaQuat, e * 2);
      else this._quat.slerpQuaternions(this._viaQuat, this._to.quat, (e - 0.5) * 2);
    } else {
      this._quat.slerpQuaternions(this._from.quat, this._to.quat, e);
    }
    this._fov = THREE.MathUtils.lerp(this._from.fov, this._to.fov, e);
    this._apply();
    if (this._t >= 1) this._finish();
  }

  resize(aspect) {
    this.aspect = aspect;
    this._apply();
  }

  _finish() {
    const cb = this._onComplete;
    this._onComplete = null;
    cb?.();
  }

  _apply() {
    const cam = this.camera;
    cam.position.copy(this._pos);
    cam.quaternion.copy(this._quat);
    if (this._look.yaw || this._look.pitch) {
      _euler.set(this._look.pitch, this._look.yaw, 0);
      cam.quaternion.multiply(_offset.setFromEuler(_euler));
    }
    let fov = this._fov;
    if (this.aspect < REFERENCE_ASPECT) {
      // Mantener el campo horizontal de referencia en pantallas angostas.
      const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * REFERENCE_ASPECT);
      fov = Math.min(85, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / this.aspect)));
    }
    cam.fov = fov;
    cam.aspect = this.aspect;
    cam.updateProjectionMatrix();
  }
}
