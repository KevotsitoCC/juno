import * as THREE from 'three';
import { Assets } from '../world/models/Assets.js';
import { ModelLibrary } from '../world/models/ModelLibrary.js';
import { GLB_HEIGHT, GLB_FACING } from '../npcs/Customer.js';

/**
 * Vendedores (Don Chuy, el agente) con el MISMO frijolito animado que los clientes (characters/customer.glb),
 * de su propio color y con ropa encima (Etapa 20.2, pedido del equipo).
 *
 * La ropa son piezas del kit de Blender (tools/blender/store_kit.py: chuy_head, chuy_body, rep_head, rep_body),
 * modeladas en metros con el personaje parado en el origen mirando a +Z. Aquí cada pieza se pega a un hueso
 * (Head o Espalda) en la pose de reposo: así se mueve con la animación de "Idle" sin deformarse.
 *
 * @param {{ color: number, wear: Array<[string, 'Head'|'Espalda']> }} opts
 * @returns {{ group: THREE.Group, mixer: THREE.AnimationMixer|null, actions?: {idle, walk} }}  actions: para quien camina (niños)
 */
export function createVendorModel({ color, wear }) {
  const group = new THREE.Group();
  if (!Assets.hasCustomer()) {
    // Sin el modelo del equipo: el muñeco provisional, con la ropa puesta encima sin huesos.
    group.add(ModelLibrary.create('customer', { shirt: color }));
    for (const [name] of wear) {
      const piece = Assets.kitPiece?.(name);
      if (piece) group.add(piece);
    }
    return { group, mixer: null };
  }
  const { root, animations, height } = Assets.createCustomer(color);
  const s = GLB_HEIGHT / height;
  root.scale.setScalar(s);
  root.rotation.y = GLB_FACING;
  root.position.y = 0.16 * s; // igual que los clientes
  group.add(root);

  // Huesos del esqueleto que usa la malla (el archivo trae otros esqueletos sueltos con los mismos nombres).
  let skeleton = null;
  root.traverse((o) => {
    if (!skeleton && o.isSkinnedMesh) skeleton = o.skeleton;
  });
  // Three renombra los huesos repetidos del archivo ("Head_2", "Espalda_2"): se busca por el principio del nombre.
  const bone = (name) => skeleton?.bones.find((b) => b.name === name || b.name.replace(/_\d+$/, '') === name) ?? null;
  group.updateMatrixWorld(true);
  for (const [name, boneName] of wear) {
    const piece = Assets.kitPiece?.(name);
    if (!piece) continue;
    piece.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    group.add(piece);
    piece.updateMatrixWorld(true);
    (bone(boneName) ?? group).attach(piece); // conserva dónde quedó, ahora como hijo del hueso
  }

  const mixer = new THREE.AnimationMixer(root);
  const idle = animations.find((a) => a.name === 'Idle') ?? animations[0];
  const walk = animations.find((a) => a.name === 'Walk');
  if (idle) mixer.clipAction(idle).play();
  mixer.setTime(Math.random() * 2);
  return { group, mixer, actions: { idle: idle && mixer.clipAction(idle), walk: walk && mixer.clipAction(walk) } };
}
