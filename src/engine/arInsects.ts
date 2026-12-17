import * as THREE from 'three';

/**
 * Detailed insects for camera mode (the mosquitoes use the Blender kit model):
 * - housefly: striped bristly thorax, metallic green abdomen, faceted red compound eyes, veined wings
 * - moth: fuzzy segmented body, patterned fore- and hindwings with eyespots, feathery antennae
 * - flying cockroach: glossy shield with a pale rim, segmented body, amber veined wing covers,
 *   long curved antennae, spiny legs and tail spikes
 *
 * Head points along +Z. Wings hang from hinges (`wingL` / `wingR`): rotating a hinge about Z beats
 * the wing up and down. Geometry, materials and wing textures are cached and shared by every insect
 * of a kind (userData.arShared), so spawning one costs almost nothing.
 */
export type InsectModel = { root: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D };
export type DetailedInsectKind = 'fly' | 'moth' | 'cockroach';

const mats = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material): THREE.Material {
  let m = mats.get(key);
  if (!m) {
    m = make();
    mats.set(key, m);
  }
  return m;
}

const GEO = {
  sphere: new THREE.SphereGeometry(0.5, 18, 14),
  facets: new THREE.IcosahedronGeometry(0.5, 2),
  stick: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 6),
  ring: new THREE.TorusGeometry(0.5, 0.06, 6, 20),
};
const wingGeos = new Map<string, THREE.ShapeGeometry>();

/** A wing outline (x = out from the hinge, y = back along the body) with 0..1 UVs for its texture. */
function wingGeometry(key: string, outline: Array<[number, number]>): THREE.ShapeGeometry {
  let g = wingGeos.get(key);
  if (g) return g;
  // Smooth curve through the outline points (real wings have no straight edges).
  const pts = outline.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  shape.splineThru([...pts.slice(1), pts[0]]);
  g = new THREE.ShapeGeometry(shape, 24);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
  }
  uv.needsUpdate = true;
  wingGeos.set(key, g);
  return g;
}

/** Draws a wing texture once (veins, tint, pattern); null where there is no DOM (tests). */
function wingTexture(kind: DetailedInsectKind, part: 'fore' | 'hind' = 'fore'): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const vein = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 10, x1, y1);
    g.stroke();
  };
  if (kind === 'fly') {
    g.fillStyle = 'rgba(210, 225, 240, 0.32)';
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 6; i++) vein(0, 64, 256, 14 + i * 22, 2.2, 'rgba(40, 45, 55, 0.75)');
    vein(60, 20, 90, 110, 1.6, 'rgba(40, 45, 55, 0.6)');
    vein(150, 15, 170, 115, 1.6, 'rgba(40, 45, 55, 0.6)');
  } else if (kind === 'moth') {
    const grad = g.createLinearGradient(0, 0, 256, 128);
    grad.addColorStop(0, part === 'fore' ? '#8a7356' : '#a08668');
    grad.addColorStop(1, part === 'fore' ? '#c9b08c' : '#d8c3a5');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(60, 45, 30, ${Math.random() * 0.18})`;
      g.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
    }
    g.strokeStyle = 'rgba(70, 52, 34, 0.55)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(40, 0);
    g.bezierCurveTo(90, 40, 120, 80, 150, 128);
    g.moveTo(140, 0);
    g.bezierCurveTo(170, 40, 190, 70, 220, 128);
    g.stroke();
    if (part === 'fore') {
      const eye = (x: number, y: number, r: number) => {
        g.fillStyle = '#3b2a1c';
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e8d9b8';
        g.beginPath();
        g.arc(x, y, r * 0.55, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1c140d';
        g.beginPath();
        g.arc(x, y, r * 0.3, 0, Math.PI * 2);
        g.fill();
      };
      eye(170, 64, 18);
    }
    for (let i = 0; i < 5; i++) vein(0, 64, 256, 10 + i * 27, 1.4, 'rgba(60, 44, 28, 0.5)');
  } else {
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(120, 58, 20, 0.95)');
    grad.addColorStop(1, 'rgba(176, 102, 44, 0.8)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 7; i++) vein(0, 20 + i * 15, 256, 10 + i * 18, 1.6, 'rgba(60, 26, 8, 0.7)');
    for (let x = 30; x < 256; x += 34) vein(x, 0, x + 12, 128, 1, 'rgba(60, 26, 8, 0.45)');
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wingMaterial(kind: DetailedInsectKind, part: 'fore' | 'hind' = 'fore'): THREE.Material {
  return mat(`wing-${kind}-${part}`, () => {
    const map = wingTexture(kind, part);
    const base = { side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.35 } as const;
    if (kind === 'fly') return new THREE.MeshPhysicalMaterial({ ...base, map, color: 0xffffff, opacity: map ? 1 : 0.4, iridescence: 0.6, iridescenceIOR: 1.3 });
    if (kind === 'moth') return new THREE.MeshStandardMaterial({ ...base, map, color: map ? 0xffffff : 0xc9b08c, opacity: 0.97, roughness: 0.95 });
    return new THREE.MeshStandardMaterial({ ...base, map, color: map ? 0xffffff : 0x8a4518, opacity: map ? 1 : 0.85, roughness: 0.45 });
  });
}

/** Small builder that places shared meshes on an insect. */
function builder(root: THREE.Object3D) {
  return (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, s: [number, number, number], p: [number, number, number], r: [number, number, number] = [0, 0, 0]): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.scale.set(...s);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    (parent ?? root).add(mesh);
    return mesh;
  };
}

/** A jointed leg on one side: thigh out and down, shin down to the ground, optional spines. */
function addLeg(root: THREE.Object3D, m: THREE.Material, side: number, z: number, y: number, len: number, thick: number, spineMat?: THREE.Material): void {
  const hip = new THREE.Group();
  hip.position.set(side * 0.2, y, z);
  hip.rotation.set(0, side * (z > 0 ? -0.5 : z < -0.2 ? 0.5 : 0), side * 1.05);
  root.add(hip);
  const thigh = new THREE.Mesh(GEO.stick, m);
  thigh.scale.set(thick, len * 0.5, thick);
  thigh.position.y = -len * 0.25;
  hip.add(thigh);
  const knee = new THREE.Group();
  knee.position.y = -len * 0.5;
  knee.rotation.z = side * -1.6;
  hip.add(knee);
  const shin = new THREE.Mesh(GEO.stick, m);
  shin.scale.set(thick * 0.75, len * 0.6, thick * 0.75);
  shin.position.y = -len * 0.3;
  knee.add(shin);
  if (spineMat) {
    for (let i = 1; i <= 3; i++) {
      const spine = new THREE.Mesh(GEO.cone, spineMat);
      spine.scale.set(thick * 0.6, thick * 3, thick * 0.6);
      spine.position.set(0, -len * 0.18 * i, 0);
      spine.rotation.z = side * 1.2;
      knee.add(spine);
    }
  }
}

/** Wing on a hinge at (x, y, z): the hinge's rotation.z beats it; `sweep` angles it back along the body. */
function addWing(root: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, side: number, at: [number, number, number], scale: number, sweep = 0): THREE.Object3D {
  const hinge = new THREE.Group();
  hinge.position.set(side * at[0], at[1], at[2]);
  root.add(hinge);
  const wing = new THREE.Mesh(geo, m);
  wing.rotation.set(-Math.PI / 2, 0, side * -sweep);
  wing.scale.set(side * scale, scale, scale);
  hinge.add(wing);
  return hinge;
}

function buildFly(): InsectModel {
  const root = new THREE.Group();
  const put = builder(root);
  const thoraxMat = mat('fly-thorax', () => new THREE.MeshPhysicalMaterial({ color: 0x3a3f44, roughness: 0.55, metalness: 0.25, clearcoat: 0.3 }));
  const stripe = mat('fly-stripe', () => new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.7 }));
  const abdomen = mat('fly-abdomen', () => new THREE.MeshPhysicalMaterial({ color: 0x2f6b3c, metalness: 0.75, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.15, iridescence: 0.4 }));
  const eye = mat('fly-eye', () => new THREE.MeshPhysicalMaterial({ color: 0x9b111e, roughness: 0.25, clearcoat: 1, flatShading: true }));
  const hair = mat('fly-hair', () => new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 0.8 }));
  put(root, GEO.sphere, thoraxMat, [0.46, 0.42, 0.52], [0, 0.04, 0.06]);
  for (const x of [-0.1, 0, 0.1]) put(root, GEO.sphere, stripe, [0.05, 0.05, 0.4], [x, 0.24, 0.06]);
  put(root, GEO.sphere, abdomen, [0.5, 0.38, 0.64], [0, 0, -0.42]);
  put(root, GEO.ring, stripe, [0.42, 0.36, 0.42], [0, 0, -0.34], [0, 0, 0]);
  put(root, GEO.ring, stripe, [0.4, 0.33, 0.4], [0, 0, -0.52]);
  put(root, GEO.sphere, thoraxMat, [0.36, 0.33, 0.3], [0, 0.02, 0.42]);
  for (const s of [-1, 1]) put(root, GEO.facets, eye, [0.24, 0.27, 0.24], [s * 0.17, 0.06, 0.5]);
  put(root, GEO.stick, hair, [0.03, 0.12, 0.03], [0, -0.12, 0.52], [0.4, 0, 0]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    put(root, GEO.cone, hair, [0.018, 0.08, 0.018], [Math.cos(a) * 0.17, 0.2 + Math.sin(a) * 0.04, 0.06 + Math.sin(a) * 0.2], [-0.3, 0, Math.cos(a) * 0.5]);
  }
  for (const s of [-1, 1]) for (const z of [0.22, 0.05, -0.12]) addLeg(root, hair, s, z, -0.08, 0.5, 0.035);
  const wing = wingGeometry('fly', [[0, 0.02], [0.3, -0.06], [0.75, -0.05], [1, 0.1], [0.92, 0.32], [0.55, 0.42], [0.2, 0.3], [0, 0.12]]);
  const wm = wingMaterial('fly');
  return { root, wingL: addWing(root, wing, wm, -1, [0.12, 0.22, 0.08], 0.95, 0.35), wingR: addWing(root, wing, wm, 1, [0.12, 0.22, 0.08], 0.95, 0.35) };
}

function buildMoth(): InsectModel {
  const root = new THREE.Group();
  const put = builder(root);
  const fur = mat('moth-fur', () => new THREE.MeshStandardMaterial({ color: 0x9c8466, roughness: 1 }));
  const ring = mat('moth-ring', () => new THREE.MeshStandardMaterial({ color: 0x6e5a42, roughness: 1 }));
  const eye = mat('moth-eye', () => new THREE.MeshPhysicalMaterial({ color: 0x14110e, roughness: 0.3, clearcoat: 0.8 }));
  put(root, GEO.sphere, fur, [0.44, 0.42, 0.46], [0, 0.03, 0.1]);
  for (let i = 0; i < 4; i++) {
    const r = 0.4 - i * 0.06;
    put(root, GEO.sphere, i % 2 ? ring : fur, [r, r * 0.92, 0.24], [0, -0.01, -0.18 - i * 0.17]);
  }
  put(root, GEO.sphere, fur, [0.3, 0.3, 0.26], [0, 0.03, 0.42]);
  for (const s of [-1, 1]) {
    put(root, GEO.sphere, eye, [0.13, 0.15, 0.13], [s * 0.12, 0.06, 0.5]);
    // Feathery antenna: a stalk with little side barbs.
    const ant = new THREE.Group();
    ant.position.set(s * 0.07, 0.16, 0.5);
    ant.rotation.set(0.9, 0, s * -0.45);
    root.add(ant);
    put(ant, GEO.stick, ring, [0.012, 0.5, 0.012], [0, 0.25, 0]);
    for (let i = 1; i <= 6; i++) {
      put(ant, GEO.stick, ring, [0.006, 0.1, 0.006], [0.03, i * 0.07, 0], [0, 0, -1]);
      put(ant, GEO.stick, ring, [0.006, 0.1, 0.006], [-0.03, i * 0.07, 0], [0, 0, 1]);
    }
    for (const z of [0.25, 0.08, -0.08]) addLeg(root, ring, s, z, -0.1, 0.42, 0.025);
  }
  const fore = wingGeometry('moth-fore', [[0, 0], [0.45, -0.18], [1.05, -0.12], [1.25, 0.12], [1.05, 0.5], [0.5, 0.6], [0.1, 0.35]]);
  const hind = wingGeometry('moth-hind', [[0, 0.1], [0.5, 0.25], [0.8, 0.45], [0.7, 0.85], [0.35, 0.9], [0.05, 0.55]]);
  const left = addWing(root, fore, wingMaterial('moth', 'fore'), -1, [0.14, 0.2, 0.12], 0.95, 0.1);
  const right = addWing(root, fore, wingMaterial('moth', 'fore'), 1, [0.14, 0.2, 0.12], 0.95, 0.1);
  // Hindwings ride under the forewings on the same hinge.
  for (const [hinge, side] of [[left, -1], [right, 1]] as const) {
    const h = new THREE.Mesh(hind, wingMaterial('moth', 'hind'));
    h.rotation.set(-Math.PI / 2, 0, side * -0.2);
    h.scale.set(side * 0.9, 0.9, 0.9);
    h.position.y = -0.01;
    hinge.add(h);
  }
  return { root, wingL: left, wingR: right };
}

const antennae = new Map<number, THREE.TubeGeometry>();
/** Long curved cockroach antenna for one side, built once and shared. */
function antennaGeometry(side: number): THREE.TubeGeometry {
  let g = antennae.get(side);
  if (!g) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.08, 0.02, 0.86),
      new THREE.Vector3(side * 0.3, 0.2, 1.3),
      new THREE.Vector3(side * 0.65, 0.12, 1.7),
      new THREE.Vector3(side * 0.95, -0.05, 1.9),
    ]);
    g = new THREE.TubeGeometry(curve, 16, 0.012, 5, false);
    antennae.set(side, g);
  }
  return g;
}

function buildCockroach(): InsectModel {
  const root = new THREE.Group();
  const put = builder(root);
  const shell = mat('roach-shell', () => new THREE.MeshPhysicalMaterial({ color: 0x5b2a12, roughness: 0.22, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 }));
  const rim = mat('roach-rim', () => new THREE.MeshPhysicalMaterial({ color: 0xb37a3e, roughness: 0.3, clearcoat: 0.8 }));
  const dark = mat('roach-dark', () => new THREE.MeshStandardMaterial({ color: 0x24110a, roughness: 0.55 }));
  // Pronotum shield with a pale rim over the head.
  put(root, GEO.sphere, rim, [0.62, 0.16, 0.46], [0, 0.04, 0.56]);
  put(root, GEO.sphere, shell, [0.54, 0.2, 0.4], [0, 0.07, 0.55]);
  put(root, GEO.sphere, dark, [0.26, 0.2, 0.22], [0, -0.03, 0.8]);
  // Segmented body.
  for (let i = 0; i < 6; i++) {
    const w = 0.62 - i * 0.05;
    put(root, GEO.sphere, i % 2 ? dark : shell, [w, 0.2 - i * 0.012, 0.3], [0, 0, 0.3 - i * 0.2]);
  }
  for (const s of [-1, 1]) {
    // Long curved antennae.
    root.add(new THREE.Mesh(antennaGeometry(s), dark));
    // Cerci (tail spikes).
    put(root, GEO.cone, dark, [0.05, 0.22, 0.05], [s * 0.12, 0, -0.92], [-Math.PI / 2 - 0.2, 0, s * 0.3]);
    for (const z of [0.4, 0.1, -0.25]) addLeg(root, dark, s, z, -0.08, 0.62, 0.04, dark);
  }
  // Wing covers lie back along the body and spread outward as they beat.
  const cover = wingGeometry('roach', [[0, 0], [0.24, 0.05], [0.3, 0.6], [0.22, 1.15], [0.06, 1.2], [-0.02, 0.6]]);
  const wm = wingMaterial('cockroach');
  return {
    root,
    wingL: addWing(root, cover, wm, -1, [0.04, 0.22, 0.42], 1, 0),
    wingR: addWing(root, cover, wm, 1, [0.04, 0.22, 0.42], 1, 0),
  };
}

export function buildDetailedInsect(kind: DetailedInsectKind): InsectModel {
  const model = kind === 'fly' ? buildFly() : kind === 'moth' ? buildMoth() : buildCockroach();
  model.root.traverse((o) => {
    o.userData.arShared = true;
  });
  return model;
}
