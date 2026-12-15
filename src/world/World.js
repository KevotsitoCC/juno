import * as THREE from 'three';
import './CurvedWorld.js'; // antes de compilar cualquier material: dobla el horizonte
import { PALETTE } from './materials.js';
import { Lighting } from './Lighting.js';
import { Environment } from './Environment.js';
import { Neighborhood } from './Neighborhood.js';

/**
 * Contenedor de la escena 3D. Las tres vistas comparten este mismo mundo.
 */
export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.sky);
    this.scene.fog = new THREE.Fog(PALETTE.sky, 70, 175); // menos niebla: la curvatura ya esconde lo lejano

    this.lighting = new Lighting();
    this.environment = new Environment();
    this.add(this.lighting.group);
    this.add(this.environment.group);
    this.neighborhood = new Neighborhood(); // otras tiendas de la colonia y el centro al fondo
    this.add(this.neighborhood.group);

    this._updatables = [];
  }

  add(object) {
    this.scene.add(object);
  }

  /** Registra un sistema con update(dt) para que corra en el bucle. */
  addUpdatable(system) {
    this._updatables.push(system);
  }

  update(dt) {
    for (const s of this._updatables) s.update(dt);
  }
}
