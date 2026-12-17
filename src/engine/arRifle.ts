import * as THREE from 'three';

/**
 * The "Zapper Rifle": a detailed first-person rifle for camera mode, built from bevelled extruded
 * profiles so it reads as real machined metal: receiver and shroud, holographic red-dot sight,
 * top rail, glowing energy cell behind side vents, magazine, grip and a gloved hand.
 *
 * Model space: the barrel points along -Z, up is +Y. All geometry and materials are listed in
 * `parts` so the owner can dispose of them.
 */
export interface ZapperRifle {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Group;
  /** Centre of the sight's red dot (model space): aiming puts this on the screen centre. */
  sightDot: THREE.Vector3;
  parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>;
}

/** Side profile (u along the gun towards the muzzle, v up) extruded sideways with rounded edges. */
function extrudeProfile(points: Array<[number, number]>, width: number, bevel: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  // Shape u -> model -Z (forward), v -> +Y, extrusion -> X; centred on X.
  geo.rotateY(Math.PI / 2);
  geo.translate(-width / 2, 0, 0);
  return geo;
}

export function buildZapperRifle(): ZapperRifle {
  const parts: ZapperRifle['parts'] = [];
  const group = new THREE.Group();
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    parts.push({ geometry, material });
    const m = new THREE.Mesh(geometry, material);
    group.add(m);
    return m;
  };

  const gunmetal = new THREE.MeshPhysicalMaterial({ color: 0x262b33, metalness: 0.8, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x14171c, metalness: 0.65, roughness: 0.48 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x23272f, roughness: 0.82, metalness: 0.05 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff8a65, roughness: 0.45, metalness: 0.2 });
  const energy = new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x2dd4bf, emissiveIntensity: 1.6, roughness: 0.3 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.92 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0, depthWrite: false });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff2d55 });

  // Receiver: rear stock stub, flat top, trigger well, front taper (u: rear 0 -> front 0.42).
  const receiver = mesh(
    extrudeProfile(
      [
        [0, 0.012], [0.05, 0.03], [0.3, 0.03], [0.33, 0.018], [0.42, 0.018], [0.42, -0.024],
        [0.29, -0.03], [0.21, -0.03], [0.19, -0.046], [0.11, -0.046], [0.095, -0.03], [0, -0.026],
      ],
      0.044,
      0.006
    ),
    gunmetal
  );
  receiver.position.z = 0.16; // rear end sits near the camera

  // Shroud with side vents over a glowing energy cell (front half).
  const cell = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 16), energy);
  cell.rotation.x = Math.PI / 2;
  cell.position.set(0, -0.003, -0.16);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const vent = mesh(new THREE.BoxGeometry(0.006, 0.012, 0.018), darkMetal);
      vent.position.set(side * 0.026, -0.003, -0.11 - i * 0.03);
    }
  }
  const stripe = mesh(new THREE.BoxGeometry(0.0465, 0.006, 0.16), accent);
  stripe.position.set(0, 0.022, -0.02);

  // Barrel and muzzle brake.
  const barrel = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.11, 16), darkMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.31);
  const brake = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.034, 8), darkMetal);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0, -0.375);

  // Top rail with ridges.
  const rail = mesh(new THREE.BoxGeometry(0.022, 0.006, 0.22), darkMetal);
  rail.position.set(0, 0.04, -0.02);
  for (let i = 0; i < 10; i++) {
    const ridge = mesh(new THREE.BoxGeometry(0.024, 0.004, 0.008), darkMetal);
    ridge.position.set(0, 0.045, 0.08 - i * 0.022);
  }

  // Holographic sight: base, hooded frame, tinted glass and the red dot.
  const base = mesh(new THREE.BoxGeometry(0.03, 0.012, 0.05), darkMetal);
  base.position.set(0, 0.05, 0.03);
  const frameShape = new THREE.Shape([new THREE.Vector2(-0.024, 0), new THREE.Vector2(0.024, 0), new THREE.Vector2(0.024, 0.036), new THREE.Vector2(-0.024, 0.036)]);
  frameShape.holes.push(new THREE.Path([new THREE.Vector2(-0.019, 0.004), new THREE.Vector2(-0.019, 0.031), new THREE.Vector2(0.019, 0.031), new THREE.Vector2(0.019, 0.004)]));
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
  const frame = mesh(frameGeo, gunmetal);
  frame.position.set(0, 0.056, 0.012);
  const lens = mesh(new THREE.PlaneGeometry(0.038, 0.027), glass);
  lens.position.set(0, 0.0735, 0.03);
  const dot = mesh(new THREE.CircleGeometry(0.0016, 12), dotMat);
  dot.position.set(0, 0.0735, 0.0298);
  const knob = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 12), darkMetal);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0.027, 0.062, 0.03);

  // Magazine and pistol grip.
  const mag = mesh(extrudeProfile([[0, 0], [0.04, 0], [0.05, -0.085], [0.012, -0.085]], 0.03, 0.003), polymer);
  mag.position.set(0, -0.03, -0.04);
  const grip = mesh(extrudeProfile([[0, 0], [0.034, 0], [0.018, -0.075], [-0.014, -0.075]], 0.032, 0.004), polymer);
  grip.position.set(0, -0.03, 0.095);
  const guard = mesh(new THREE.TorusGeometry(0.018, 0.003, 6, 16, Math.PI), darkMetal);
  guard.rotation.set(0, Math.PI / 2, Math.PI);
  guard.position.set(0, -0.032, 0.05);

  // Gloved hand wrapped round the grip: palm plus four fingers and a thumb.
  const palm = mesh(new THREE.CapsuleGeometry(0.019, 0.03, 4, 10), glove);
  palm.rotation.x = 0.35;
  palm.position.set(0.024, -0.07, 0.1);
  for (let i = 0; i < 4; i++) {
    const finger = mesh(new THREE.CapsuleGeometry(0.0075, 0.022, 4, 8), glove);
    finger.rotation.z = Math.PI / 2;
    finger.position.set(0.004, -0.05 - i * 0.015, 0.073 - i * 0.003);
  }
  const thumb = mesh(new THREE.CapsuleGeometry(0.008, 0.03, 4, 8), glove);
  thumb.rotation.set(0.9, 0, 0.2);
  thumb.position.set(-0.024, -0.03, 0.085);
  const sleeve = mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.12, 14), glove);
  sleeve.rotation.x = 1.1;
  sleeve.position.set(0.03, -0.13, 0.17);

  // Muzzle point and flash.
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.395);
  group.add(muzzle);
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xbff7ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flash = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 8, 1, true), flashMat);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.07;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), flashMat);
  parts.push({ geometry: cone.geometry, material: flashMat }, { geometry: core.geometry, material: flashMat });
  flash.add(cone, core);
  flash.position.copy(muzzle.position);
  flash.visible = false;
  group.add(flash);

  return { group, muzzle, flash, sightDot: dot.position.clone(), parts };
}
