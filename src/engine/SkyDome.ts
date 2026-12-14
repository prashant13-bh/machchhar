import * as THREE from 'three';

export interface SkyDomeOptions {
  skyHex: number;
  fogHex: number;
  radius: number;
  moonHex?: number;
  moonSize?: number;
  /** Height of the moon above the horizon, 0..1. */
  moonHeight?: number;
}

/**
 * Gradient sky dome (zenith = sky colour, horizon = fog colour) with an optional moon and halo.
 * Keep the returned group centred on the camera every frame so the sky never gets closer.
 */
export function buildSkyDome(opts: SkyDomeOptions): THREE.Group {
  const r = opts.radius;
  const geo = new THREE.SphereGeometry(r, 24, 12);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(opts.skyHex);
  const horizon = new THREE.Color(opts.fogHex);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / r, 0, 1);
    c.copy(horizon).lerp(top, Math.pow(t, 0.55));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  sky.renderOrder = -10;
  const group = new THREE.Group();
  group.add(sky);

  if (opts.moonHex !== undefined) {
    const size = opts.moonSize ?? 6;
    const elev = (opts.moonHeight ?? 0.35) * (Math.PI / 2);
    const dist = r * 0.94;
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(size, 32),
      new THREE.MeshBasicMaterial({ color: opts.moonHex, fog: false, depthWrite: false })
    );
    moon.position.set(Math.cos(elev) * dist * 0.6, Math.sin(elev) * dist, -Math.cos(elev) * dist * 0.8);
    moon.lookAt(0, 0, 0);
    moon.renderOrder = -9;
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(size * 2.2, 32),
      new THREE.MeshBasicMaterial({ color: opts.moonHex, transparent: true, opacity: 0.12, fog: false, depthWrite: false })
    );
    halo.position.copy(moon.position).multiplyScalar(1.01);
    halo.lookAt(0, 0, 0);
    halo.renderOrder = -9;
    group.add(halo, moon);
  }
  return group;
}

/** Frees the dome's geometry and materials. */
export function disposeSkyDome(group: THREE.Object3D): void {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  });
}
