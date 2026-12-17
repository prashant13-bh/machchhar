import * as THREE from 'three';

/**
 * The "Zapper Rifle": a detailed first-person rifle for camera mode, built from bevelled extruded
 * profiles so it reads as machined metal and moulded polymer:
 * upper receiver (charging handle, ejection port, screws), lower receiver and curved magazine,
 * eight-sided handguard with glowing energy slots, full-length top rail, barrel and muzzle device,
 * trigger and guard, pistol grip with a gloved hand, and a holographic sight with a thin frame,
 * tinted glass and a crisp red ring-and-dot reticle.
 *
 * Model space: the barrel points along -Z, up is +Y. Every geometry and material is listed in
 * `parts` so the owner can dispose of them.
 */
export interface ZapperRifle {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Group;
  /** Centre of the reticle (model space): aiming puts this on the screen centre. */
  sightDot: THREE.Vector3;
  /** The red ring-and-dot. It draws on top of everything, so show it only while aiming through the sight. */
  reticle: THREE.Object3D;
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>;
}

/** Side profile (u = towards the muzzle, v = up) extruded sideways with rounded edges, centred on X. */
function extrudeProfile(points: Array<[number, number]>, width: number, bevel: number, holes: Array<Array<[number, number]>> = []): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  geo.rotateY(Math.PI / 2); // u -> -Z, extrusion -> +X
  geo.translate(-width / 2, 0, 0);
  return geo;
}

/** A small grainy texture so metal and polymer catch light unevenly (skipped where there is no DOM). */
function grainTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 150 + Math.random() * 80;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function buildZapperRifle(): ZapperRifle {
  const parts: ZapperRifle['parts'] = [];
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = group): THREE.Mesh => {
    parts.push({ geometry, material });
    const m = new THREE.Mesh(geometry, material);
    parent.add(m);
    return m;
  };

  const grain = grainTexture();
  const gunmetal = new THREE.MeshPhysicalMaterial({ color: 0x2a2f37, metalness: 0.82, roughness: 0.36, roughnessMap: grain, clearcoat: 0.45, clearcoatRoughness: 0.32 });
  const anodized = new THREE.MeshPhysicalMaterial({ color: 0x1a1e24, metalness: 0.72, roughness: 0.44, roughnessMap: grain, clearcoat: 0.25 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.82, metalness: 0.04, roughnessMap: grain });
  const recess = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.7, metalness: 0.3 });
  const steel = new THREE.MeshPhysicalMaterial({ color: 0x8b95a5, metalness: 0.95, roughness: 0.22 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff7a50, roughness: 0.5, metalness: 0.15 });
  const energy = new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x2dd4bf, emissiveIntensity: 1.8, roughness: 0.3 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.95 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.1, depthWrite: false });
  const reticleMat = new THREE.MeshBasicMaterial({ color: 0xff2d55, depthTest: false, transparent: true });

  // ---- Upper receiver (rear z = 0.17 .. front z = -0.13), chamfered top rear.
  const upper = add(
    extrudeProfile([[0, 0.006], [0.025, 0.026], [0.3, 0.026], [0.3, -0.018], [0, -0.018]], 0.038, 0.004),
    gunmetal
  );
  upper.position.z = 0.17;
  // Ejection port (right side), forward assist bump, screws, charging handle.
  const port = add(new THREE.BoxGeometry(0.003, 0.016, 0.05), recess);
  port.position.set(0.0235, 0.006, 0.04);
  const portCover = add(new THREE.BoxGeometry(0.002, 0.004, 0.054), steel);
  portCover.position.set(0.0245, 0.016, 0.04);
  for (const [z, y] of [[0.13, -0.008], [0.13, 0.016], [-0.08, -0.008], [-0.08, 0.016]]) {
    for (const side of [-1, 1]) {
      const screw = add(new THREE.CylinderGeometry(0.0028, 0.0028, 0.003, 10), steel);
      screw.rotation.z = Math.PI / 2;
      screw.position.set(side * 0.0235, y, z);
    }
  }
  const handle = add(new THREE.BoxGeometry(0.03, 0.006, 0.012), anodized);
  handle.position.set(0, 0.022, 0.17);
  const sideStripe = add(new THREE.BoxGeometry(0.0395, 0.004, 0.2), accent);
  sideStripe.position.set(0, -0.012, 0.02);

  // ---- Lower receiver with mag well, trigger guard and trigger.
  const lower = add(
    extrudeProfile([[0.02, -0.018], [0.25, -0.018], [0.25, -0.03], [0.17, -0.034], [0.15, -0.046], [0.09, -0.046], [0.06, -0.032], [0.02, -0.03]], 0.034, 0.003),
    polymer
  );
  lower.position.z = 0.17;
  const guard = add(new THREE.TorusGeometry(0.02, 0.0028, 8, 20, Math.PI), anodized);
  guard.rotation.set(0, Math.PI / 2, Math.PI);
  guard.position.set(0, -0.032, 0.06);
  const trigger = add(new THREE.BoxGeometry(0.005, 0.016, 0.006), steel);
  trigger.rotation.x = 0.35;
  trigger.position.set(0, -0.038, 0.062);

  // ---- Curved magazine with a coral base plate.
  const mag = add(
    extrudeProfile([[0, 0], [0.044, 0], [0.058, -0.05], [0.07, -0.098], [0.03, -0.102], [0.016, -0.052]], 0.028, 0.003),
    polymer
  );
  mag.position.set(0, -0.04, 0.03);
  const magBase = add(new THREE.BoxGeometry(0.034, 0.008, 0.046), accent);
  magBase.rotation.x = -0.25;
  magBase.position.set(0, -0.142, -0.05);

  // ---- Pistol grip.
  const grip = add(extrudeProfile([[0, 0], [0.036, 0], [0.02, -0.08], [-0.016, -0.08]], 0.03, 0.005), polymer);
  grip.position.set(0, -0.032, 0.118);

  // ---- Eight-sided handguard (z -0.13 .. -0.33) with glowing energy slots, and the energy cell inside.
  const handguard = add(new THREE.CylinderGeometry(0.0235, 0.0235, 0.2, 8, 1), anodized);
  handguard.rotation.set(Math.PI / 2, 0, Math.PI / 8);
  handguard.position.set(0, 0.004, -0.23);
  const cell = add(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 14), energy);
  cell.rotation.x = Math.PI / 2;
  cell.position.set(0, 0.004, -0.23);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const slot = add(new THREE.BoxGeometry(0.003, 0.009, 0.026), energy);
      slot.position.set(side * 0.0222, 0.004, -0.165 - i * 0.042);
    }
    const under = add(new THREE.BoxGeometry(0.01, 0.003, 0.026), recess);
    under.position.set(0, -0.0195, -0.165 - i * 0.042);
  }

  // ---- Barrel and muzzle device with ring grooves.
  const barrel = add(new THREE.CylinderGeometry(0.0078, 0.0078, 0.08, 16), steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.004, -0.36);
  const muzzleDevice = add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.04, 16), anodized);
  muzzleDevice.rotation.x = Math.PI / 2;
  muzzleDevice.position.set(0, 0.004, -0.415);
  for (let i = 0; i < 3; i++) {
    const groove = add(new THREE.TorusGeometry(0.0127, 0.0012, 6, 18), recess);
    groove.position.set(0, 0.004, -0.402 - i * 0.012);
  }

  // ---- Full-length top rail with ridges (receiver + handguard).
  const railTop = 0.03;
  const rail = add(new THREE.BoxGeometry(0.02, 0.006, 0.46), anodized);
  rail.position.set(0, railTop, -0.06);
  for (let i = 0; i < 34; i++) {
    const ridge = add(new THREE.BoxGeometry(0.022, 0.004, 0.006), anodized);
    ridge.position.set(0, railTop + 0.004, 0.16 - i * 0.0132);
  }

  // ---- Holographic sight: slim mount, hooded frame with a large window, tinted glass, reticle.
  const sightZ = 0.035; // sight centre along the gun
  const mount = add(new THREE.BoxGeometry(0.026, 0.007, 0.046), anodized);
  mount.position.set(0, railTop + 0.009, sightZ);
  const lever = add(new THREE.BoxGeometry(0.004, 0.005, 0.022), steel);
  lever.position.set(0.015, railTop + 0.009, sightZ);
  const outer: Array<[number, number]> = [[-0.024, 0], [0.024, 0], [0.024, 0.03], [0.018, 0.036], [-0.018, 0.036], [-0.024, 0.03]];
  const inner: Array<[number, number]> = [[-0.0205, 0.004], [-0.0205, 0.028], [-0.0155, 0.032], [0.0155, 0.032], [0.0205, 0.028], [0.0205, 0.004]];
  const frameShape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
  frameShape.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x, y))));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.034, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 4 });
  frameGeo.translate(0, 0, -0.017);
  const frame = add(frameGeo, gunmetal);
  const frameBase = railTop + 0.0125;
  frame.position.set(0, frameBase, sightZ);
  const buttons = add(new THREE.BoxGeometry(0.004, 0.006, 0.014), recess);
  buttons.position.set(0.0255, frameBase + 0.012, sightZ);
  const windowY = frameBase + 0.018;
  for (const z of [sightZ - 0.014, sightZ + 0.014]) {
    const pane = add(new THREE.PlaneGeometry(0.04, 0.028), glass);
    pane.position.set(0, windowY, z);
  }
  // Reticle: ring and centre dot, always drawn on top so the glass never hides it.
  const reticle = new THREE.Group();
  const ring = add(new THREE.RingGeometry(0.0046, 0.0054, 32), reticleMat, reticle);
  const dot = add(new THREE.CircleGeometry(0.0008, 12), reticleMat, reticle);
  ring.renderOrder = 10;
  dot.renderOrder = 10;
  reticle.position.set(0, windowY, sightZ - 0.012);
  group.add(reticle);

  // ---- Gloved hand wrapped round the grip.
  const palm = add(new THREE.CapsuleGeometry(0.02, 0.03, 4, 12), glove);
  palm.rotation.set(0.35, 0, 0.12);
  palm.position.set(0.022, -0.072, 0.122);
  for (let i = 0; i < 4; i++) {
    const finger = add(new THREE.CapsuleGeometry(0.0078, 0.024, 4, 10), glove);
    finger.rotation.set(0, 0.25, Math.PI / 2);
    finger.position.set(0.002, -0.05 - i * 0.0155, 0.097 - i * 0.004);
  }
  const knuckles = add(new THREE.CapsuleGeometry(0.008, 0.05, 4, 10), glove);
  knuckles.rotation.set(0.3, 0, 0);
  knuckles.position.set(-0.014, -0.073, 0.097);
  const thumb = add(new THREE.CapsuleGeometry(0.0085, 0.032, 4, 10), glove);
  thumb.rotation.set(0.95, 0, 0.25);
  thumb.position.set(-0.024, -0.03, 0.11);
  const cuff = add(new THREE.CylinderGeometry(0.031, 0.037, 0.13, 16), glove);
  cuff.rotation.x = 1.12;
  cuff.position.set(0.03, -0.135, 0.19);

  // ---- Muzzle point and flash.
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.004, -0.44);
  group.add(muzzle);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xbff7ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flash = new THREE.Group();
  const cone = add(new THREE.ConeGeometry(0.03, 0.14, 8, 1, true), flashMat, flash);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.07;
  add(new THREE.SphereGeometry(0.022, 10, 8), flashMat, flash);
  flash.position.copy(muzzle.position);
  flash.visible = false;
  group.add(flash);

  if (grain) parts.push({ geometry: new THREE.BufferGeometry(), material: new THREE.MeshBasicMaterial({ map: grain }) });
  reticle.visible = false;
  return { group, muzzle, flash, sightDot: reticle.position.clone(), reticle, parts };
}
