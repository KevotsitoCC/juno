import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * La burrocebra de Tijuana (modelo animado del equipo): muy de vez en cuando pasa
 * por la calle (pegada a la orilla, como las carretas), de un lado al otro, y se va. Es un detalle de ambiente.
 * Antes iba por la banqueta y atravesaba el poste de luz.
 *
 *  - Probabilidad: BURRO.chancePerMinute por minuto de juego, solo de día (≈ una vez cada 2 días).
 *  - El modelo se descarga la primera vez que va a pasar (no pesa en la carga inicial).
 *  - Para probar: window.__JUNO__.burrocebra.spawn()
 *
 * Eventos: 'burrocebra:passing'
 */
const URL = `${import.meta.env.BASE_URL}models/world/burrocebra.glb`;

export const BURRO = {
  chancePerMinute: 1 / 1500,
  hours: [9, 19], // solo de día
  height: 2.1, // m (con carreta y sombrero)
  // Calle (z 10.25…17.75, superficie y = 0.07). Se circula por la derecha: hacia +X va por el carril de allá.
  // Los dos sentidos por el carril de la tienda (pedido del equipo): en la calle, no en la banqueta.
  lanes: { [1]: 12.0, [-1]: 12.0 },
  roadY: 0.07,
  fromX: 32, // aparece y desaparece fuera de cuadro
  speed: 1.15, // m/s
  facing: Math.PI, // giro para que el modelo mire hacia +X (ajustado a ojo con el GLB del equipo)
};

export class Burrocebra {
  constructor({ events, world, dayCycle }) {
    this.events = events;
    this.world = world;
    this.dayCycle = dayCycle;
    this.group = new THREE.Group();
    this.group.name = 'Burrocebra';
    this.group.visible = false;
    world.add(this.group);
    this.active = null; // { dir }
    this.model = null;
    this.mixer = null;
    this._loading = null;

    events.on('day:time', ({ minutes }) => {
      const h = minutes / 60;
      if (this.active || h < BURRO.hours[0] || h > BURRO.hours[1]) return;
      if (Math.random() < BURRO.chancePerMinute) this.spawn();
    });
    events.on('day:start', () => this._hide());
  }

  _load() {
    this._loading ??= new GLTFLoader().loadAsync(URL).then((gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.multiplyScalar(BURRO.height / (size.y || 1));
      const fit = new THREE.Box3().setFromObject(model);
      const c = fit.getCenter(new THREE.Vector3());
      model.position.sub(new THREE.Vector3(c.x, fit.min.y, c.z)); // centrado y con las patas en el piso
      model.rotation.y = BURRO.facing;
      model.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.frustumCulled = false; // malla con huesos: la caja original no sigue la animación
        }
      });
      const pivot = new THREE.Group();
      pivot.add(model);
      this.group.add(pivot);
      this.pivot = pivot;
      this.model = model;
      this.mixer = new THREE.AnimationMixer(model);
      const clip = gltf.animations.find((a) => /camin/i.test(a.name)) ?? gltf.animations[0];
      if (clip) this.mixer.clipAction(clip).play();
      return model;
    });
    return this._loading;
  }

  /** Que pase ahora (dir: 1 = de izquierda a derecha, -1 al revés; al azar si no se da). */
  async spawn(dir = Math.random() < 0.5 ? 1 : -1) {
    if (this.active) return;
    this.active = { dir, waiting: true };
    try {
      await this._load();
    } catch (err) {
      console.warn('[Burrocebra] No cargó el modelo:', err);
      this.active = null;
      return;
    }
    this.active.waiting = false;
    this.group.position.set(-dir * BURRO.fromX, BURRO.roadY, BURRO.lanes[dir]);
    this.pivot.rotation.y = dir > 0 ? 0 : Math.PI;
    this.group.visible = true;
    this.events.emit('burrocebra:passing', { dir });
  }

  _hide() {
    this.active = null;
    this.group.visible = false;
  }

  update(dt) {
    if (!this.active || this.active.waiting) return;
    const speed = this.dayCycle.speed ?? 1;
    this.mixer?.update(dt * speed);
    this.group.position.x += this.active.dir * BURRO.speed * dt * speed;
    if (Math.abs(this.group.position.x) > BURRO.fromX) this._hide();
  }
}
