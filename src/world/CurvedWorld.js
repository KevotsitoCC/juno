import * as THREE from 'three';

/**
 * Mundo curvo (Etapa 14, pedido del equipo): el suelo "se cae" hacia el horizonte como si todo
 * fuera una esfera pequeña. Da sensación de horizonte sin tener que dibujar kilómetros de ciudad.
 *
 * Cómo: se cambia el pedazo de shader `project_vertex` que usan TODOS los materiales de Three.js.
 * A cada vértice se le baja la altura según su distancia (en el piso) al centro de la tienda:
 *   baja = CURVE.k · max(0, distancia − CURVE.flat)²
 * Dentro de CURVE.flat metros no cambia nada: la tienda, la calle y los clics siguen exactos.
 * El centro es fijo (no la cámara) para que las sombras coincidan con lo que se ve.
 *
 * Un material puede quedar plano con `material.defines = { JU_FLAT: '' }` (estrellas, nubes).
 * Las geometrías largas deben tener vértices intermedios para poder doblarse (piso y calle ya los tienen).
 *
 * Costo: unas cuantas operaciones por vértice; nada por píxel.
 */
export const CURVE = { cx: 0, cz: 4, flat: 18, k: 0.0016 };

const f = (n) => n.toFixed(5);
const original = THREE.ShaderChunk.project_vertex;
if (!original.includes('JU_CURVE')) {
  THREE.ShaderChunk.project_vertex = original.replace(
    'mvPosition = modelViewMatrix * mvPosition;',
    `#ifndef JU_FLAT
	// JU_CURVE: mundo curvo (world/CurvedWorld.js)
	vec4 juWorld = modelMatrix * mvPosition;
	float juR = max( length( juWorld.xz - vec2( ${f(CURVE.cx)}, ${f(CURVE.cz)} ) ) - ${f(CURVE.flat)}, 0.0 );
	juWorld.y -= ${f(CURVE.k)} * juR * juR;
	mvPosition = viewMatrix * juWorld;
#else
	mvPosition = modelViewMatrix * mvPosition;
#endif`,
  );
  if (THREE.ShaderChunk.project_vertex === original) console.warn('[CurvedWorld] No se pudo aplicar la curvatura (cambió el shader de Three).');
}

/** Cuánto baja un punto del mundo (para colocar cosas a mano, p. ej. sprites). */
export function curveDrop(x, z) {
  const r = Math.max(0, Math.hypot(x - CURVE.cx, z - CURVE.cz) - CURVE.flat);
  return CURVE.k * r * r;
}
