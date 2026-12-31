import * as THREE from 'three';

/**
 * Deterministic jagged biscuit fracture curve u = seamU(t) along the center waist.
 * Matches scripts/build_and_bake.py so fracture crumbs & stress crack align with the GLB seam.
 */
export function seamU(t) {
  const envelope = Math.pow(Math.max(0, 1 - t * t), 0.35);
  const jag =
    Math.sin(t * 19.7 + 0.5) * 0.021 +
    Math.sin(t * 43.3 - 1.2) * 0.011 +
    Math.cos(t * 81.1 + 2.1) * 0.0055 +
    Math.sin(t * 127.0 + 0.9) * 0.0025;
  return jag * envelope;
}

/**
 * Generates irregular, crisp jagged 3D wafer crumb shard geometry for fracture bursts.
 */
export function buildCrumbGeometry(seed = 1) {
  const geom = new THREE.IcosahedronGeometry(1, 1);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      0.65 +
      0.32 * Math.sin(x * 7.3 + seed * 1.9) * Math.cos(y * 6.1 - seed) +
      0.22 * Math.sin(z * 9.7 + seed * 3.1);
    pos.setXYZ(i, x * n * 1.22, y * n * 0.42, z * n * 0.96);
  }
  geom.computeVertexNormals();
  return geom;
}

