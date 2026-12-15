import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Lugares conocidos de fondo (Etapa 13). El juego está en Tijuana: el Arco de Tijuana
 * (modelo del equipo, optimizado con tools/blender/optimize_glb.py) se ve detrás del centro.
 * Se carga aparte, sin detener la pantalla de carga; si falla, el juego sigue igual.
 */
const URL = `${import.meta.env.BASE_URL}models/world/arco_tijuana.glb`;

/** Dónde va el arco: detrás de los edificios del centro, un poco a la izquierda. */
const ARCH = { x: -11, z: -44, height: 9.5, rotY: 0 };

export class Landmarks {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Landmarks';
    this.arch = null;
    this.ready = new GLTFLoader()
      .loadAsync(URL)
      .then((gltf) => this._placeArch(gltf.scene))
      .catch((err) => console.warn('[Landmarks] No cargó el Arco de Tijuana:', err));
  }

  _placeArch(model) {
    // Escala a la altura deseada y apoya la base en el piso.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const k = ARCH.height / (size.y || 1);
    model.scale.multiplyScalar(k);
    const fit = new THREE.Box3().setFromObject(model);
    const center = fit.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, fit.min.y, center.z));
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false; // está lejos: fuera del mapa de sombras
      o.receiveShadow = false;
    });
    const holder = new THREE.Group();
    holder.add(model);
    holder.position.set(ARCH.x, 0, ARCH.z);
    holder.rotation.y = ARCH.rotY;
    this.group.add(holder);
    this.arch = holder;
    holder.updateMatrixWorld(true);
    holder.traverse((o) => (o.matrixAutoUpdate = false));
  }
}
