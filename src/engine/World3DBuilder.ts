import * as THREE from 'three';
import type { CityBlueprint } from '../config/cityBlueprints';
import type { RunnerWorldTextureSet } from './RunnerWorldTextures';
import { assetKit, type KitAssetName } from './AssetKit';
import { createWorldMaterialPalette, type WorldMaterialPalette } from './WorldMaterials';

export interface WorldAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  label?: string;
}

export interface StairRamp {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  lowCoord: number;
  highCoord: number;
  lowY: number;
  highY: number;
}

export interface ElevatedDeck {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export interface MiniMapBlock {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'house' | 'city' | 'park' | 'wall';
}

export interface WorldSpawnPoint {
  x: number;
  y: number;
  z: number;
  label: string;
}

export interface BuiltWorldData {
  root: THREE.Group;
  colliders: WorldAABB[];
  stairs: StairRamp[];
  decks: ElevatedDeck[];
  miniMapBlocks: MiniMapBlock[];
  spawnPoints: WorldSpawnPoint[];
  beaconRings: THREE.Mesh[];
  animatedFan: THREE.Object3D | null;
  playerStart: { x: number; y: number; z: number; yaw: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  skyHex: number;
}

/**
 * Resolves smooth ground / staircase / 2nd-floor rooftop elevation for any (x, z, curY).
 */
export function resolveFloorElevation(
  x: number,
  z: number,
  curY: number,
  world: Pick<BuiltWorldData, 'stairs' | 'decks'>
): number {
  let highest = 0;

  for (const s of world.stairs) {
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && curY <= s.highY + 1.2) {
      const coord = s.axis === 'x' ? x : z;
      const t = THREE.MathUtils.clamp((coord - s.lowCoord) / (s.highCoord - s.lowCoord), 0, 1);
      const stairY = s.lowY + t * (s.highY - s.lowY);
      if (stairY > highest && curY >= stairY - 1.15) {
        highest = stairY;
      }
    }
  }

  for (const d of world.decks) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      if (curY >= d.y - 0.85 && d.y > highest) {
        highest = d.y;
      }
    }
  }

  return highest;
}

function addBoxCollider(
  colliders: WorldAABB[],
  cx: number,
  cz: number,
  w: number,
  d: number,
  minY = 0,
  maxY = 4.0,
  label?: string
): void {
  colliders.push({
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    minY,
    maxY,
    label,
  });
}

function addMesh(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  options?: { castShadow?: boolean; receiveShadow?: boolean; rotY?: number; rotX?: number }
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (options?.rotY) m.rotation.y = options.rotY;
  if (options?.rotX) m.rotation.x = options.rotX;
  m.castShadow = Boolean(options?.castShadow);
  m.receiveShadow = options?.receiveShadow ?? true;
  parent.add(m);
  return m;
}

/**
 * Places a Blender-made prop from the Mohalla kit, with a box collider.
 * Returns false (placing nothing) when the kit is not loaded, so callers can fall back.
 */
function placeKitProp(
  parent: THREE.Group,
  colliders: WorldAABB[],
  name: KitAssetName,
  x: number,
  y: number,
  z: number,
  rotY: number,
  collider: { w: number; d: number; h: number; label: string } | null
): boolean {
  const prop = assetKit.clone(name);
  if (!prop) return false;
  prop.position.set(x, y, z);
  prop.rotation.y = rotY;
  prop.traverse((o) => {
    o.userData.kitShared = true; // geometry is shared with the kit template: never dispose it
  });
  parent.add(prop);
  if (collider) {
    const turned = Math.abs(Math.sin(rotY)) > 0.7;
    addBoxCollider(
      colliders,
      x,
      z,
      turned ? collider.d : collider.w,
      turned ? collider.w : collider.d,
      y,
      y + collider.h,
      collider.label
    );
  }
  return true;
}

function makeSolidBox(
  parent: THREE.Group,
  colliders: WorldAABB[] | null,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  label?: string,
  castShadow = true,
  floorBaseY?: number
): THREE.Mesh {
  const mesh = addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, {
    castShadow,
    receiveShadow: true,
  });
  if (colliders) {
    const base = floorBaseY ?? Math.max(0, y - h / 2);
    addBoxCollider(colliders, x, z, w, d, base, base + h, label);
  }
  return mesh;
}

function makeTrimmedWall(
  parent: THREE.Group,
  colliders: WorldAABB[] | null,
  w: number,
  h: number,
  d: number,
  x: number,
  baseY: number,
  z: number,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  label?: string
): void {
  makeSolidBox(parent, colliders, w, h, d, x, baseY + h / 2, z, wallMat, label, true, baseY);
  const padW = w > d ? w : w + 0.05;
  const padD = d > w ? d : d + 0.05;
  addMesh(parent, new THREE.BoxGeometry(padW, 0.14, padD), trimMat, x, baseY + 0.07, z, { receiveShadow: true });
  addMesh(parent, new THREE.BoxGeometry(padW, 0.12, padD), trimMat, x, baseY + h - 0.06, z, { receiveShadow: true });
}

function addFramedDoor(
  parent: THREE.Group,
  w: number,
  h: number,
  x: number,
  baseY: number,
  z: number,
  axis: 'x' | 'z',
  trimMat: THREE.Material,
  doorMat: THREE.Material,
  metalMat: THREE.Material,
  openDir: 1 | -1 = 1
): void {
  const doorH = 2.55;
  const jambT = 0.1;
  if (axis === 'x') {
    addMesh(parent, new THREE.BoxGeometry(w, h - doorH, 0.34), trimMat, x, baseY + doorH + (h - doorH) / 2, z);
    addMesh(parent, new THREE.BoxGeometry(jambT, doorH, 0.38), trimMat, x - w / 2, baseY + doorH / 2, z);
    addMesh(parent, new THREE.BoxGeometry(jambT, doorH, 0.38), trimMat, x + w / 2, baseY + doorH / 2, z);
    const leafGroup = new THREE.Group();
    leafGroup.position.set(x - w / 2 + 0.08, baseY, z);
    leafGroup.rotation.y = openDir * 1.28;
    addMesh(leafGroup, new THREE.BoxGeometry(0.08, doorH - 0.06, 1.2), doorMat, 0, (doorH - 0.06) / 2, 0.62, {
      castShadow: true,
    });
    addMesh(leafGroup, new THREE.SphereGeometry(0.055, 8, 8), metalMat, 0.07, 1.08, 1.06);
    parent.add(leafGroup);
  } else {
    addMesh(parent, new THREE.BoxGeometry(0.34, h - doorH, w), trimMat, x, baseY + doorH + (h - doorH) / 2, z);
    addMesh(parent, new THREE.BoxGeometry(0.38, doorH, jambT), trimMat, x, baseY + doorH / 2, z - w / 2);
    addMesh(parent, new THREE.BoxGeometry(0.38, doorH, jambT), trimMat, x, baseY + doorH / 2, z + w / 2);
    const leafGroup = new THREE.Group();
    leafGroup.position.set(x, baseY, z - w / 2 + 0.08);
    leafGroup.rotation.y = openDir * 1.28;
    addMesh(leafGroup, new THREE.BoxGeometry(1.2, doorH - 0.06, 0.08), doorMat, 0.62, (doorH - 0.06) / 2, 0, {
      castShadow: true,
    });
    addMesh(leafGroup, new THREE.SphereGeometry(0.055, 8, 8), metalMat, 1.06, 1.08, 0.07);
    parent.add(leafGroup);
  }
}

function buildWindowWallBay(
  parent: THREE.Group,
  colliders: WorldAABB[],
  x: number,
  baseY: number,
  z: number,
  winW: number,
  wallH: number,
  wallMat: THREE.Material,
  mats: WorldMaterialPalette,
  label: string
): void {
  const sillH = 1.0;
  const winH = 1.65;
  const topH = wallH - (sillH + winH);
  makeSolidBox(parent, colliders, winW, sillH, 0.38, x, baseY + sillH / 2, z, wallMat, label, true, baseY);
  addMesh(parent, new THREE.BoxGeometry(winW, topH, 0.38), wallMat, x, baseY + sillH + winH + topH / 2, z, {
    castShadow: true,
  });
  addMesh(parent, new THREE.BoxGeometry(winW + 0.2, 0.09, 0.52), mats.darkTeakWood, x, baseY + sillH + 0.045, z);
  addMesh(parent, new THREE.BoxGeometry(winW + 0.14, 0.08, 0.44), mats.darkTeakWood, x, baseY + sillH + winH, z);
  addMesh(parent, new THREE.BoxGeometry(0.08, winH, 0.44), mats.darkTeakWood, x - winW / 2 + 0.04, baseY + sillH + winH / 2, z);
  addMesh(parent, new THREE.BoxGeometry(0.08, winH, 0.44), mats.darkTeakWood, x + winW / 2 - 0.04, baseY + sillH + winH / 2, z);
  addMesh(parent, new THREE.BoxGeometry(0.06, winH, 0.36), mats.darkTeakWood, x, baseY + sillH + winH / 2, z);

  for (let i = -2; i <= 2; i++) {
    addMesh(
      parent,
      new THREE.CylinderGeometry(0.018, 0.018, winH, 6),
      mats.brushedSteel,
      x + i * (winW * 0.16),
      baseY + sillH + winH / 2,
      z
    );
  }
  addMesh(parent, new THREE.PlaneGeometry(winW - 0.16, winH - 0.1), mats.glassWindow, x, baseY + sillH + winH / 2, z);
  addMesh(parent, new THREE.CylinderGeometry(0.16, 0.2, winH + 0.35, 8), mats.curtainFabric, x - winW / 2 - 0.14, baseY + sillH + winH / 2, z + 0.26);
  addMesh(parent, new THREE.CylinderGeometry(0.16, 0.2, winH + 0.35, 8), mats.curtainFabric, x + winW / 2 + 0.14, baseY + sillH + winH / 2, z + 0.26);
}

/** Pitched terracotta gable roof + eaves + chimney over a rectangular room. */
function addPitchedGableRoof(
  parent: THREE.Group,
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  d: number,
  ridgeH: number,
  mats: WorldMaterialPalette
): void {
  const halfW = w / 2 + 0.55;
  const halfD = d / 2 + 0.55;
  // Build triangular prism extruded along Z
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(0, ridgeH);
  shape.lineTo(halfW, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: halfD * 2, bevelEnabled: false });
  geo.translate(0, 0, -halfD);
  const mesh = new THREE.Mesh(geo, [mats.weatheredWall, mats.roofTerracotta]);
  mesh.position.set(cx, baseY, cz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);

  // Ridge cap timber beam
  addMesh(parent, new THREE.BoxGeometry(0.32, 0.22, halfD * 2 + 0.2), mats.darkTeakWood, cx, baseY + ridgeH + 0.04, cz);
  // Brick Chimney
  addMesh(parent, new THREE.BoxGeometry(0.9, 1.4, 0.9), mats.wallExterior, cx - w * 0.24, baseY + ridgeH * 0.65 + 0.55, cz - d * 0.2, {
    castShadow: true,
  });
}

/** Parks an auto-rickshaw (Blender kit), or a simple boxy vehicle when the kit is not loaded. */
function addAutoRickshaw(
  parent: THREE.Group,
  colliders: WorldAABB[],
  x: number,
  z: number,
  rotY: number,
  mats: WorldMaterialPalette
): void {
  if (placeKitProp(parent, colliders, 'auto_rickshaw', x, 0, z, rotY, { w: 1.5, d: 2.7, h: 2.0, label: 'auto_rickshaw' })) {
    return;
  }
  const jeep = new THREE.Group();
  jeep.position.set(x, 0, z);
  jeep.rotation.y = rotY;
  // Lower chassis + hood
  addMesh(jeep, new THREE.BoxGeometry(1.95, 0.72, 4.1), mats.militaryOlive, 0, 0.64, 0, { castShadow: true });
  // Windshield + canvas cabin roof
  addMesh(jeep, new THREE.BoxGeometry(1.82, 0.78, 2.25), mats.militaryOlive, 0, 1.36, 0.38, { castShadow: true });
  addMesh(jeep, new THREE.BoxGeometry(1.62, 0.48, 0.08), mats.glassWindow, 0, 1.24, -0.75);
  // 4 chunky off-road tires + spare wheel
  for (const [wx, wz] of [[-0.96, -1.3], [0.96, -1.3], [-0.96, 1.25], [0.96, 1.25]]) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14), mats.graniteCounter);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.42, wz);
    tire.castShadow = true;
    jeep.add(tire);
  }
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 12), mats.graniteCounter);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, 0.85, 2.15);
  jeep.add(spare);
  // Headlights
  for (const hx of [-0.66, 0.66]) {
    addMesh(jeep, new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }), hx, 0.78, -2.06);
  }
  parent.add(jeep);
  const isRotated = Math.abs(Math.sin(rotY)) > 0.7;
  addBoxCollider(colliders, x, z, isRotated ? 4.2 : 2.1, isRotated ? 2.1 : 4.2, 0, 2.2, 'auto_rickshaw');
}

/** Courtyard cover: market crates plus a charpai and cooler (kit), or crates and sandbags as a fallback. */
function addCompoundCratesAndSandbags(
  parent: THREE.Group,
  colliders: WorldAABB[],
  mats: WorldMaterialPalette,
  cx: number,
  cz: number
): void {
  // Stacked supply crates
  makeSolidBox(parent, colliders, 1.4, 1.25, 1.4, cx, 0.625, cz, mats.crateWood, 'crate_a', true, 0);
  makeSolidBox(parent, colliders, 1.3, 1.15, 1.3, cx + 1.55, 0.575, cz + 0.25, mats.crateWood, 'crate_b', true, 0);
  addMesh(parent, new THREE.BoxGeometry(1.1, 0.95, 1.1), mats.crateWood, cx + 0.4, 1.72, cz, { castShadow: true, rotY: 0.35 });

  // A charpai and a desert cooler make homelier cover than sandbags.
  const cot = placeKitProp(parent, colliders, 'charpai', cx - 1.4, 0, cz + 2.4, Math.PI / 2, { w: 1.0, d: 2.0, h: 0.6, label: 'charpai_cover' });
  const cooler = placeKitProp(parent, colliders, 'desert_cooler', cx - 3.3, 0, cz + 2.2, 0.3, { w: 0.7, d: 0.6, h: 1.2, label: 'cooler_cover' });
  if (cot && cooler) return;

  // Staggered sandbag wall bunker
  for (let i = 0; i < 4; i++) {
    addMesh(parent, new THREE.CapsuleGeometry(0.24, 0.65, 4, 8), mats.sandbagMat, cx - 2.6 + i * 0.82, 0.24, cz + 2.4, {
      castShadow: true,
      rotY: Math.PI / 2,
    });
    if (i < 3) {
      addMesh(parent, new THREE.CapsuleGeometry(0.24, 0.65, 4, 8), mats.sandbagMat, cx - 2.2 + i * 0.82, 0.56, cz + 2.4, {
        castShadow: true,
        rotY: Math.PI / 2,
      });
    }
  }
  addBoxCollider(colliders, cx - 1.35, cz + 2.4, 3.6, 0.75, 0, 1.1, 'sandbag_bunker');
}

function makeHotspotMarker(
  parent: THREE.Group,
  beaconRings: THREE.Mesh[],
  x: number,
  y: number,
  z: number,
  colorHex: number
): void {
  const puddle = new THREE.Mesh(
    new THREE.CircleGeometry(1.05, 22),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(x, y + 0.03, z);
  parent.add(puddle);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.88, 1.08, 24),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, y + 0.05, z);
  parent.add(ring);
  beaconRings.push(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.28, 3.4, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.set(x, y + 1.7, z);
  parent.add(beam);
}

function addWallPainting(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  rotY: number,
  mats: WorldMaterialPalette
): void {
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  frame.rotation.y = rotY;
  addMesh(frame, new THREE.BoxGeometry(1.7, 1.15, 0.06), mats.darkTeakWood, 0, 0, 0, { castShadow: true });
  addMesh(frame, new THREE.PlaneGeometry(1.48, 0.94), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 }), 0, 0, 0.036);
  addMesh(frame, new THREE.CircleGeometry(0.22, 14), new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.25 }), -0.32, 0.15, 0.042);
  addMesh(frame, new THREE.ConeGeometry(0.45, 0.52, 4), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 }), 0.22, -0.15, 0.042);
  parent.add(frame);
}

function addChair(parent: THREE.Group, x: number, y: number, z: number, rotY: number, mats: WorldMaterialPalette): void {
  const ch = new THREE.Group();
  ch.position.set(x, y, z);
  ch.rotation.y = rotY;
  addMesh(ch, new THREE.BoxGeometry(0.46, 0.06, 0.46), mats.warmOakWood, 0, 0.46, 0, { castShadow: true });
  addMesh(ch, new THREE.BoxGeometry(0.46, 0.52, 0.06), mats.warmOakWood, 0, 0.74, -0.2, { castShadow: true });
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    addMesh(ch, new THREE.CylinderGeometry(0.025, 0.02, 0.46, 6), mats.darkTeakWood, lx, 0.23, lz);
  }
  parent.add(ch);
}

/**
 * Builds Dadaji's two-storey haveli and courtyard with:
 * - Walkable Interior Staircase to 2nd Floor Watchroom & Open Rooftop Terrace
 * - Terracotta Sloped Gable Roof, Chimney, Covered Veranda Porch & Outdoor Compound Yard
 * - Enterable yard shed + auto-rickshaw + crates + charpai cover
 */
export function buildRealHomeWorld(
  textures: RunnerWorldTextureSet | null,
  variant: 'bedroom' | 'full_home' | 'terrace' = 'full_home',
  palette?: WorldMaterialPalette
): BuiltWorldData {
  const mats = palette ?? createWorldMaterialPalette(4);
  const root = new THREE.Group();
  const colliders: WorldAABB[] = [];
  const stairs: StairRamp[] = [];
  const decks: ElevatedDeck[] = [];
  const miniMapBlocks: MiniMapBlock[] = [];
  const spawnPoints: WorldSpawnPoint[] = [];
  const beaconRings: THREE.Mesh[] = [];

  const houseW = 12; // House footprint: x [-12..+12], z [-9..+5] (Yard extends to z +17, x -21..+21!)
  const wallH = 4.1;
  const floor2Y = 4.2;

  // 1. COMPOUND YARD TERRAIN (Dirt Yard + Grass Lawn Perimeter)
  addMesh(root, new THREE.PlaneGeometry(88, 88), mats.compoundDirt, 0, -0.02, 2, {
    rotX: -Math.PI / 2,
    receiveShadow: true,
  });

  // House Ground Floor Slabs
  addMesh(root, new THREE.PlaneGeometry(24, 14), mats.floorWood, 0, 0, -2, {
    rotX: -Math.PI / 2,
    receiveShadow: true,
  });
  addMesh(root, new THREE.BoxGeometry(5.0, 0.02, 3.6), mats.rugBedroom, -7.2, 0.015, -5.2, { receiveShadow: true });
  addMesh(root, new THREE.BoxGeometry(5.2, 0.02, 3.8), mats.rugHall, 4.2, 0.015, -4.4, { receiveShadow: true });

  // Covered Front Porch Veranda (South Front: x [-6..+6], z [5..8.2])
  addMesh(root, new THREE.BoxGeometry(12.4, 0.24, 3.4), mats.floorBalcony, 0, 0.12, 6.7, { receiveShadow: true });
  for (const px of [-5.8, -1.8, 1.8, 5.8]) {
    addMesh(root, new THREE.BoxGeometry(0.42, wallH, 0.42), mats.weatheredWall, px, wallH / 2, 8.1, { castShadow: true });
  }
  addMesh(root, new THREE.BoxGeometry(12.6, 0.34, 3.6), mats.rooftopConcrete, 0, wallH + 0.15, 6.7, { castShadow: true });

  miniMapBlocks.push({ minX: -12, maxX: 12, minZ: -9, maxZ: 5, kind: 'house' });

  // 2. GROUND FLOOR EXTERIOR WALLS (BaseY = 0, height = 4.1)
  // North Wall (-12..-7.2 wall, -7.2..-3.6 Window, -3.6..4.2 wall, 4.2..7.8 Window, 7.8..12 wall)
  makeTrimmedWall(root, colliders, 4.8, wallH, 0.38, -9.6, 0, -9, mats.wallBedroom, mats.wallPlasterTrim, 'nw_wall');
  buildWindowWallBay(root, colliders, -5.4, 0, -9, 3.6, wallH, mats.wallBedroom, mats, 'bed_window');
  makeTrimmedWall(root, colliders, 7.8, wallH, 0.38, 0.3, 0, -9, mats.wallHall, mats.wallPlasterTrim, 'n_mid_wall');
  buildWindowWallBay(root, colliders, 6.0, 0, -9, 3.6, wallH, mats.wallHall, mats, 'hall_window');
  makeTrimmedWall(root, colliders, 4.2, wallH, 0.38, 9.9, 0, -9, mats.wallHall, mats.wallPlasterTrim, 'ne_wall');

  // South Front Wall (z = +5): Open Porch Doorway at x [-1.4..+1.4] + Windows!
  makeTrimmedWall(root, colliders, 5.4, wallH, 0.38, -9.3, 0, 5, mats.weatheredWall, mats.wallPlasterTrim, 's_left_wall');
  buildWindowWallBay(root, colliders, -4.0, 0, 5, 3.4, wallH, mats.weatheredWall, mats, 's_left_win');
  addFramedDoor(root, 2.8, wallH, 0, 0, 5, 'x', mats.darkTeakWood, mats.warmOakWood, mats.brushedSteel, -1);
  buildWindowWallBay(root, colliders, 3.8, 0, 5, 3.4, wallH, mats.weatheredWall, mats, 's_right_win');
  makeTrimmedWall(root, colliders, 6.4, wallH, 0.38, 8.8, 0, 5, mats.weatheredWall, mats.wallPlasterTrim, 's_right_wall');

  // West Wall & East Wall (West side exit door at z [-1.4..+1.4] for compound flanking!)
  makeTrimmedWall(root, colliders, 0.38, wallH, 7.6, -houseW, 0, -5.2, mats.weatheredWall, mats.wallPlasterTrim, 'west_n');
  makeTrimmedWall(root, colliders, 0.38, wallH, 3.6, -houseW, 0, 3.2, mats.weatheredWall, mats.wallPlasterTrim, 'west_s');
  addFramedDoor(root, 2.8, wallH, -houseW, 0, 0, 'z', mats.darkTeakWood, mats.warmOakWood, mats.brushedSteel, 1);
  makeTrimmedWall(root, colliders, 0.38, wallH, 14, houseW, 0, -2, mats.weatheredWall, mats.wallPlasterTrim, 'east_wall');

  // Interior Ground Partition (x = -1.5, Bedroom West vs Hall & Stairwell East; Door at z [-2..+1])
  makeTrimmedWall(root, colliders, 0.32, wallH, 7.0, -1.5, 0, -5.5, mats.wallBedroom, mats.wallPlasterTrim, 'ns_bed_top');
  makeTrimmedWall(root, colliders, 0.32, wallH, 4.0, -1.5, 0, 3.0, mats.wallHall, mats.wallPlasterTrim, 'ns_bed_bot');
  addFramedDoor(root, 3.0, wallH, -1.5, 0, -0.5, 'z', mats.darkTeakWood, mats.warmOakWood, mats.brushedSteel, 1);

  // 3. WALKABLE CONCRETE STAIRCASE (East Hallway x: 8.6..11.6, ascending North->South or South->North)
  // Let's run stairs from South z=+3.2 (y=0) up to North z=-4.8 (y=4.2) along East wall x:[8.8..11.6]!
  const stepsCount = 14;
  const stairMinZ = -4.8;
  const stairMaxZ = 3.2;
  for (let s = 0; s < stepsCount; s++) {
    const t = (s + 0.5) / stepsCount;
    const sz = stairMaxZ - t * (stairMaxZ - stairMinZ);
    const sy = t * floor2Y;
    addMesh(root, new THREE.BoxGeometry(2.7, 0.32, 0.65), mats.concreteCurb, 10.2, sy - 0.14, sz, {
      castShadow: true,
      receiveShadow: true,
    });
  }
  // Staircase inner handrail wall (1F + 2F stairwell opening safety guard)
  makeSolidBox(root, colliders, 0.24, 1.6, 8.0, 8.75, 0.8, -0.8, mats.wallPlasterTrim, 'stair_rail_low', true, 0);
  makeSolidBox(root, colliders, 0.24, 0.95, 7.6, 8.75, floor2Y + 0.48, -0.7, mats.concreteCurb, 'stair_rail_up', true, floor2Y);
  stairs.push({
    minX: 8.85,
    maxX: 11.75,
    minZ: stairMinZ - 0.6,
    maxZ: stairMaxZ + 0.6,
    axis: 'z',
    lowCoord: stairMaxZ,
    highCoord: stairMinZ,
    lowY: 0,
    highY: floor2Y,
  });

  // 4. SECOND FLOOR DECK & OPEN ROOFTOP BALCONY TERRACE (y = 4.2m!)
  // Ceiling slab leaves stairwell cutout x:[8.8..11.8], z:[-4.8..4.8] open!
  addMesh(root, new THREE.BoxGeometry(20.6, 0.28, 14.2), mats.floorBalcony, -1.7, floor2Y - 0.14, -2, {
    receiveShadow: true,
    castShadow: true,
  });
  addMesh(root, new THREE.BoxGeometry(3.2, 0.28, 4.2), mats.floorBalcony, 10.3, floor2Y - 0.14, -6.9, {
    receiveShadow: true,
    castShadow: true,
  });
  decks.push({ minX: -12, maxX: 8.9, minZ: -9, maxZ: 5, y: floor2Y });
  decks.push({ minX: 8.8, maxX: 12, minZ: -9, maxZ: -4.7, y: floor2Y });
  decks.push({ minX: 8.8, maxX: 12, minZ: 3.1, maxZ: 5, y: floor2Y });

  // 2nd Floor West Covered Watchroom (x: -11.8..-1.5, z: -8.8..4.8) with Pitched Terracotta Gable Roof!
  const upWallH = 3.2;
  makeTrimmedWall(root, colliders, 10.5, upWallH, 0.34, -6.65, floor2Y, -8.8, mats.weatheredWall, mats.wallPlasterTrim, 'up_n');
  makeTrimmedWall(root, colliders, 10.5, upWallH, 0.34, -6.65, floor2Y, 4.8, mats.weatheredWall, mats.wallPlasterTrim, 'up_s');
  makeTrimmedWall(root, colliders, 0.34, upWallH, 13.6, -11.8, floor2Y, -2, mats.weatheredWall, mats.wallPlasterTrim, 'up_w');
  // East door from Watchroom out onto Open 2nd Floor Terrace
  makeTrimmedWall(root, colliders, 0.34, upWallH, 5.2, -1.5, floor2Y, -6.2, mats.weatheredWall, mats.wallPlasterTrim, 'up_e1');
  makeTrimmedWall(root, colliders, 0.34, upWallH, 5.2, -1.5, floor2Y, 2.2, mats.weatheredWall, mats.wallPlasterTrim, 'up_e2');
  addFramedDoor(root, 3.2, upWallH, -1.5, floor2Y, -2.0, 'z', mats.darkTeakWood, mats.warmOakWood, mats.brushedSteel, 1);

  // Sloped terracotta roof over the 2nd-floor watchroom
  addPitchedGableRoof(root, -6.65, floor2Y + upWallH, -2.0, 10.6, 13.8, 2.65, mats);

  // Open 2nd-Floor Terrace Waist-High Battlement Parapets (lets you shoot down over yard!)
  makeSolidBox(root, colliders, 13.5, 0.95, 0.28, 5.2, floor2Y + 0.48, -8.85, mats.concreteCurb, 'roof_para_n', true, floor2Y);
  makeSolidBox(root, colliders, 13.5, 0.95, 0.28, 5.2, floor2Y + 0.48, 4.85, mats.concreteCurb, 'roof_para_s', true, floor2Y);
  makeSolidBox(root, colliders, 0.28, 0.95, 13.8, 11.85, floor2Y + 0.48, -2.0, mats.concreteCurb, 'roof_para_e', true, floor2Y);
  // Rooftop Water Tank & Crate on 2nd Floor Terrace
  makeSolidBox(root, colliders, 1.35, 1.1, 1.35, 4.2, floor2Y + 0.55, -6.5, mats.crateWood, 'roof_crate', true, floor2Y);
  addMesh(root, new THREE.CylinderGeometry(0.85, 0.85, 1.3, 12), mats.graniteCounter, -9.8, floor2Y + upWallH + 0.65, 2.5);

  // 5. GROUND FLOOR FURNITURE (Floor 1: 0..3.5m)
  // Master Bed + Nightstand + Almirah + Painting + Spinning Fan
  makeSolidBox(root, colliders, 2.7, 0.44, 3.5, -8.8, 0.22, -6.1, mats.darkTeakWood, 'bed', true, 0);
  addMesh(root, new THREE.BoxGeometry(2.75, 1.25, 0.2), mats.darkTeakWood, -8.8, 0.65, -7.82, { castShadow: true });
  addMesh(root, new THREE.BoxGeometry(2.45, 0.26, 3.25), mats.wallCeiling, -8.8, 0.56, -6.05, { castShadow: true });
  addMesh(root, new THREE.BoxGeometry(2.5, 0.18, 2.2), mats.bedsheetPattern, -8.8, 0.63, -5.5, { castShadow: true });
  makeSolidBox(root, colliders, 0.85, 0.64, 0.85, -6.8, 0.32, -7.5, mats.darkTeakWood, 'nightstand', true, 0);
  addMesh(
    root,
    new THREE.CylinderGeometry(0.18, 0.3, 0.32, 14),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 1.4 }),
    -6.8,
    1.04,
    -7.5
  );
  makeSolidBox(root, colliders, 1.15, 2.55, 2.4, -11.0, 1.28, -4.0, mats.darkTeakWood, 'almirah', true, 0);
  addWallPainting(root, -11.75, 2.05, -6.4, Math.PI / 2, mats);

  const fanHub = new THREE.Group();
  addMesh(fanHub, new THREE.CylinderGeometry(0.06, 0.06, 0.72, 8), mats.brushedSteel, 0, 0.36, 0);
  addMesh(fanHub, new THREE.CylinderGeometry(0.24, 0.28, 0.18, 14), mats.darkTeakWood, 0, 0, 0);
  for (let b = 0; b < 3; b++) {
    const a = (b * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.04, 0.24), mats.warmOakWood);
    blade.position.set(Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85);
    blade.rotation.y = -a;
    blade.castShadow = true;
    fanHub.add(blade);
  }
  fanHub.position.set(-6.4, 3.42, -4.6);
  root.add(fanHub);

  // Hall Sofa + Glass Table + Dining Table + Cooler
  makeSolidBox(root, colliders, 3.6, 0.46, 1.15, 4.2, 0.23, -7.4, mats.sofaFabric, 'sofa', true, 0);
  addMesh(root, new THREE.BoxGeometry(3.6, 0.85, 0.26), mats.sofaFabric, 4.2, 0.65, -7.9, { castShadow: true });
  makeSolidBox(root, colliders, 2.0, 0.44, 1.15, 4.2, 0.22, -4.6, mats.darkTeakWood, 'coffee_table', true, 0);
  addMesh(root, new THREE.BoxGeometry(2.1, 0.05, 1.25), mats.glassTable, 4.2, 0.47, -4.6);
  makeSolidBox(root, colliders, 2.4, 0.78, 1.4, -7.5, 0.39, 2.6, mats.darkTeakWood, 'dining_table', true, 0);
  addChair(root, -8.1, 0, 1.6, 0, mats);
  addChair(root, -6.9, 0, 1.6, 0, mats);

  // Blender-kit home details (skipped silently when the kit is not loaded)
  placeKitProp(root, colliders, 'water_tank', -10.7, floor2Y, -7.7, 0, { w: 1.1, d: 1.1, h: 2.1, label: 'roof_tank' });
  placeKitProp(root, colliders, 'charpai', 6.7, floor2Y, 3.4, Math.PI / 2, { w: 1.0, d: 2.0, h: 0.5, label: 'terrace_charpai' });
  placeKitProp(root, colliders, 'desert_cooler', 6.9, 0, -8.3, 0, { w: 0.7, d: 0.6, h: 1.2, label: 'hall_cooler' });
  placeKitProp(root, colliders, 'tulsi_planter', -3.6, 0, 8.6, 0, { w: 0.75, d: 0.75, h: 1.2, label: 'tulsi' });

  // 2nd Floor Watchroom Sniper Crate Desk
  makeSolidBox(root, colliders, 1.4, 1.0, 1.2, -5.2, floor2Y + 0.5, -3.5, mats.crateWood, 'up_crate', true, floor2Y);

  // 6. COURTYARD: AUTO-RICKSHAW, CRATES, CHARPAI, SHED & PERIMETER WALL
  addCompoundCratesAndSandbags(root, colliders, mats, 4.5, 12.2);
  addAutoRickshaw(root, colliders, -8.5, 12.8, 0.38, mats);

  // Enterable Yard Guardhouse Shed (East Yard x: 14.5..19.5, z: 6..12)
  const shedX = 17.0;
  const shedZ = 9.0;
  makeTrimmedWall(root, colliders, 5.2, 3.1, 0.32, shedX, 0, shedZ + 3.0, mats.weatheredWall, mats.wallPlasterTrim, 'shed_s');
  makeTrimmedWall(root, colliders, 0.32, 3.1, 6.0, shedX + 2.5, 0, shedZ, mats.weatheredWall, mats.wallPlasterTrim, 'shed_e');
  makeTrimmedWall(root, colliders, 5.2, 3.1, 0.32, shedX, 0, shedZ - 3.0, mats.weatheredWall, mats.wallPlasterTrim, 'shed_n');
  addPitchedGableRoof(root, shedX, 3.1, shedZ, 5.4, 6.2, 1.45, mats);
  miniMapBlocks.push({ minX: shedX - 2.6, maxX: shedX + 2.6, minZ: shedZ - 3.0, maxZ: shedZ + 3.0, kind: 'house' });

  // Perimeter Compound Brick Wall (x -21..21, z -15..18)
  makeSolidBox(root, colliders, 43, 2.2, 0.45, 0, 1.1, -15, mats.wallExterior, 'comp_n', false, 0);
  makeSolidBox(root, colliders, 0.45, 2.2, 33, -21, 1.1, 1.5, mats.wallExterior, 'comp_w', false, 0);
  makeSolidBox(root, colliders, 0.45, 2.2, 33, 21, 1.1, 1.5, mats.wallExterior, 'comp_e', false, 0);
  makeSolidBox(root, colliders, 18, 2.2, 0.45, -12, 1.1, 18, mats.wallExterior, 'comp_s1', false, 0);
  makeSolidBox(root, colliders, 18, 2.2, 0.45, 12, 1.1, 18, mats.wallExterior, 'comp_s2', false, 0);

  // Neighbouring houses outside the compound wall
  for (const [vx, vz] of [[-32, -12], [32, -10], [-30, 18], [31, 18]]) {
    addMesh(root, new THREE.BoxGeometry(9, 4.4, 7.5), mats.weatheredWall, vx, 2.2, vz);
    addPitchedGableRoof(root, vx, 4.4, vz, 9.2, 7.7, 2.2, mats);
  }

  // Streetlamps casting outdoor golden pools
  for (const [lx, lz] of [[-5.2, 11.2], [7.8, 11.2], [-15, 2]]) {
    addMesh(root, new THREE.CylinderGeometry(0.09, 0.13, 4.8, 8), mats.graniteCounter, lx, 2.4, lz);
    addMesh(root, new THREE.SphereGeometry(0.24, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }), lx, 4.85, lz);
  }

  // Hotspots across Ground Floor, Yard & 2nd Floor Rooftop Terrace!
  makeHotspotMarker(root, beaconRings, 4.2, 0.01, -4.4, 0x38bdf8);
  makeHotspotMarker(root, beaconRings, 4.5, floor2Y + 0.01, -2.0, 0xfbbf24);
  makeHotspotMarker(root, beaconRings, -2.5, 0.01, 11.8, 0xf43f5e);

  spawnPoints.push(
    { x: -6.2, y: 1.75, z: -4.4, label: 'Bedroom (1F)' },
    { x: 4.2, y: 1.75, z: -4.4, label: 'Hall Sofa (1F)' },
    { x: -6.2, y: 1.75, z: 2.2, label: 'Kitchen Area (1F)' },
    { x: 4.5, y: floor2Y + 1.75, z: -2.0, label: '2nd Floor Terrace' },
    { x: -5.5, y: floor2Y + 1.75, z: -2.0, label: '2nd Floor Watchroom' },
    { x: -3.2, y: 1.75, z: 11.2, label: 'Front Yard Auto' },
    { x: 5.5, y: 1.75, z: 11.5, label: 'Courtyard Charpai' },
    { x: 16.5, y: 1.75, z: 9.0, label: 'Yard Shed' }
  );

  // Calibrated Lighting
  const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x334155, 1.35);
  const moonSun = new THREE.DirectionalLight(0xdbeafe, 1.95);
  moonSun.position.set(18, 28, -14);
  moonSun.castShadow = true;
  moonSun.shadow.mapSize.set(512, 512);
  moonSun.shadow.camera.near = 2;
  moonSun.shadow.camera.far = 75;
  moonSun.shadow.camera.left = -24;
  moonSun.shadow.camera.right = 24;
  moonSun.shadow.camera.top = 24;
  moonSun.shadow.camera.bottom = -24;
  moonSun.shadow.bias = -0.001;

  for (const [lx, ly, lz, col, intensity] of [
    [-6.4, 3.85, -4.6, 0xffe4b5, 45],
    [4.2, 3.85, -4.4, 0xf8fafc, 48],
    [0, 3.6, 6.7, 0xfef08a, 34],
    [4.5, floor2Y + 3.2, -2.0, 0x93c5fd, 38],
    [-5.5, floor2Y + 2.8, -2.0, 0xfde68a, 34],
    [-2.5, 4.8, 12.2, 0xfef08a, 42],
  ] as Array<[number, number, number, number, number]>) {
    const pt = new THREE.PointLight(col, intensity, 22, 1.55);
    pt.position.set(lx, ly, lz);
    root.add(pt);
  }
  root.add(hemi, moonSun);

  // Mark wall floor textures safely from unused textures warning
  void textures;

  return {
    root,
    colliders,
    stairs,
    decks,
    miniMapBlocks,
    spawnPoints,
    beaconRings,
    animatedFan: fanHub,
    playerStart:
      variant === 'terrace'
        ? { x: 4.5, y: floor2Y, z: 2.2, yaw: 0.45 }
        : variant === 'bedroom'
          ? { x: -4.2, y: 0, z: -2.2, yaw: 0.72 }
          : { x: 0, y: 0, z: 9.8, yaw: 0 },
    bounds: { minX: -20.2, maxX: 20.2, minZ: -14.2, maxZ: 17.2 },
    skyHex: 0x0b1326,
  };
}

function buildLandmarkMesh(blueprint: CityBlueprint, mats: WorldMaterialPalette): THREE.Group {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: blueprint.accentHex,
    emissive: blueprint.accentHex,
    emissiveIntensity: 0.35,
    roughness: 0.38,
    metalness: 0.25,
  });

  if (blueprint.landmarkType === 'arch' || blueprint.landmarkType === 'gate') {
    addMesh(g, new THREE.BoxGeometry(1.15, 6.2, 1.25), mats.wallHall, -2.3, 3.1, 0, { castShadow: true });
    addMesh(g, new THREE.BoxGeometry(1.15, 6.2, 1.25), mats.wallHall, 2.3, 3.1, 0, { castShadow: true });
    addMesh(g, new THREE.BoxGeometry(6.2, 1.4, 1.5), accentMat, 0, 6.5, 0, { castShadow: true });
  } else if (blueprint.landmarkType === 'dome') {
    addMesh(g, new THREE.CylinderGeometry(2.6, 2.9, 3.6, 14), mats.wallHall, 0, 1.8, 0, { castShadow: true });
    addMesh(g, new THREE.SphereGeometry(2.35, 18, 12), accentMat, 0, 4.1, 0, { castShadow: true });
  } else if (blueprint.landmarkType === 'hawa_facade') {
    const pink = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.65 });
    addMesh(g, new THREE.BoxGeometry(6.4, 7.2, 1.2), pink, 0, 3.6, 0, { castShadow: true });
  } else {
    addMesh(g, new THREE.BoxGeometry(2.2, 8.8, 2.2), mats.facadeRepeats[2] ?? mats.wallHall, 0, 4.4, 0, {
      castShadow: true,
    });
    addMesh(g, new THREE.OctahedronGeometry(1.3, 0), accentMat, 0, 9.7, 0);
  }
  return g;
}

/**
 * Builds a city block from real OSM footprints, with a climbable watchtower, crates and an auto-rickshaw.
 */
export function buildRealCityWorld(
  textures: RunnerWorldTextureSet | null,
  blueprint: CityBlueprint,
  palette?: WorldMaterialPalette
): BuiltWorldData {
  const mats = palette ?? createWorldMaterialPalette(4);
  const root = new THREE.Group();
  const colliders: WorldAABB[] = [];
  const stairs: StairRamp[] = [];
  const decks: ElevatedDeck[] = [];
  const miniMapBlocks: MiniMapBlock[] = [];
  const spawnPoints: WorldSpawnPoint[] = [];
  const beaconRings: THREE.Mesh[] = [];

  const arenaHalf = 48;

  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    map: textures?.sidewalkMap ?? null,
    roughness: 0.85,
  });
  addMesh(root, new THREE.PlaneGeometry(arenaHalf * 2.4, arenaHalf * 2.4), groundMat, 0, 0, 0, {
    rotX: -Math.PI / 2,
    receiveShadow: true,
  });

  if (blueprint.hasCoastline) {
    addMesh(
      root,
      new THREE.PlaneGeometry(46, arenaHalf * 2.4),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.35, roughness: 0.16, metalness: 0.55 }),
      -arenaHalf - 20,
      -0.08,
      0,
      { rotX: -Math.PI / 2 }
    );
  }

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures?.roadMap ?? null,
    roughness: 0.48,
    metalness: 0.14,
  });
  for (const road of blueprint.roads) {
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x1, z1] = road.points[i];
      const [x2, z2] = road.points[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.8) continue;
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(road.width, len + road.width * 0.3), roadMat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = -Math.atan2(x2 - x1, z2 - z1);
      seg.position.set((x1 + x2) / 2, 0.03, (z1 + z2) / 2);
      seg.receiveShadow = true;
      root.add(seg);
    }
  }

  const parkMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 });
  const leafGeo = new THREE.DodecahedronGeometry(1.35, 1);
  for (const park of blueprint.parks) {
    addMesh(root, new THREE.PlaneGeometry(park.w, park.d), parkMat, park.x, 0.035, park.z, {
      rotX: -Math.PI / 2,
      receiveShadow: true,
    });
    miniMapBlocks.push({ minX: park.x - park.w / 2, maxX: park.x + park.w / 2, minZ: park.z - park.d / 2, maxZ: park.z + park.d / 2, kind: 'park' });
    for (const [ox, oz] of [[-3.4, -3.4], [3.4, -3.4], [0, 3.4]]) {
      const tGroup = new THREE.Group();
      addMesh(tGroup, new THREE.CylinderGeometry(0.18, 0.24, 2.4, 8), mats.darkTeakWood, 0, 1.2, 0, { castShadow: true });
      addMesh(tGroup, leafGeo, parkMat, 0, 3.05, 0, { castShadow: true });
      tGroup.position.set(park.x + ox, 0, park.z + oz);
      root.add(tGroup);
      addBoxCollider(colliders, park.x + ox, park.z + oz, 0.85, 0.85, 0, 3, 'tree');
    }
  }

  // Extrude Real Polygon Buildings + pitched roofs on smaller houses!
  for (let idx = 0; idx < blueprint.buildings.length; idx++) {
    const poly = blueprint.buildings[idx];
    if (poly.points.length < 3) continue;

    const shape = new THREE.Shape();
    shape.moveTo(poly.points[0][0], -poly.points[0][1]);
    let minX = poly.points[0][0];
    let maxX = poly.points[0][0];
    let minZ = poly.points[0][1];
    let maxZ = poly.points[0][1];

    for (let i = 1; i < poly.points.length; i++) {
      const [px, pz] = poly.points[i];
      shape.lineTo(px, -pz);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: poly.height, bevelEnabled: false });
    const facadeMat = mats.facadeRepeats[idx % mats.facadeRepeats.length] ?? mats.wallExterior;
    const mesh = new THREE.Mesh(geo, [mats.rooftopConcrete, facadeMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    addMesh(root, new THREE.CylinderGeometry(0.65, 0.65, 1.15, 10), mats.brushedSteel, cx, poly.height + 0.58, cz);

    colliders.push({ minX: minX + 0.15, maxX: maxX - 0.15, minZ: minZ + 0.15, maxZ: maxZ - 0.15, minY: 0, maxY: poly.height + 2, label: `building_${idx}` });
    miniMapBlocks.push({ minX, maxX, minZ, maxZ, kind: 'city' });
  }

  // Signature Landmark + Climbable Street Sniper Watchtower Platform on Central West Plaza!
  const landmark = buildLandmarkMesh(blueprint, mats);
  landmark.position.set(0, 0, -9.5);
  root.add(landmark);
  addBoxCollider(colliders, 0, -9.5, 5.2, 2.2, 0, 9, blueprint.landmarkLabel);

  // Climbable watchtower overlooking the plaza (x: -10.5..-5.5, z: -6..-1, height 3.4m)
  const wtY = 3.4;
  addMesh(root, new THREE.BoxGeometry(5.0, 0.25, 5.0), mats.rooftopConcrete, -8.0, wtY - 0.12, -3.5, { castShadow: true, receiveShadow: true });
  for (const [px, pz] of [[-10.2, -5.7], [-5.8, -5.7], [-10.2, -1.3], [-5.8, -1.3]]) {
    addMesh(root, new THREE.BoxGeometry(0.32, wtY, 0.32), mats.graniteCounter, px, wtY / 2, pz, { castShadow: true });
  }
  makeSolidBox(root, colliders, 5.0, 0.9, 0.25, -8.0, wtY + 0.45, -5.85, mats.concreteCurb, 'wt_n', true, wtY);
  makeSolidBox(root, colliders, 0.25, 0.9, 5.0, -10.35, wtY + 0.45, -3.5, mats.concreteCurb, 'wt_w', true, wtY);
  decks.push({ minX: -10.5, maxX: -5.5, minZ: -6.0, maxZ: -1.0, y: wtY });
  for (let s = 0; s < 10; s++) {
    const t = (s + 0.5) / 10;
    addMesh(root, new THREE.BoxGeometry(1.8, 0.28, 0.55), mats.crateWood, -8.0, t * wtY - 0.14, 2.2 - t * 3.4);
  }
  stairs.push({ minX: -9.1, maxX: -6.9, minZ: -1.3, maxZ: 2.5, axis: 'z', lowCoord: 2.2, highCoord: -1.2, lowY: 0, highY: wtY });
  miniMapBlocks.push({ minX: -10.5, maxX: -5.5, minZ: -6.0, maxZ: -1.0, kind: 'house' });

  // Crates, charpai cover, parked auto-rickshaw and chai tapri
  addCompoundCratesAndSandbags(root, colliders, mats, 7.2, -2.5);
  addAutoRickshaw(root, colliders, -6.5, 6.2, 0.42, mats);

  if (!placeKitProp(root, colliders, 'chai_tapri', 6.2, 0, 6.5, Math.PI, { w: 1.9, d: 1.2, h: 2.2, label: 'chai_tapri' })) {
    makeSolidBox(root, colliders, 2.8, 1.35, 1.6, 6.2, 0.68, 6.5, mats.warmOakWood, 'chai_tapri', true, 0);
    addMesh(root, new THREE.BoxGeometry(3.1, 0.16, 2.0), new THREE.MeshStandardMaterial({ color: blueprint.accentHex, roughness: 0.55 }), 6.2, 2.45, 6.5, { castShadow: true });
  }
  const tapriLight = new THREE.PointLight(0xfbbf24, 26, 14, 1.6);
  tapriLight.position.set(6.2, 2.1, 5.4);
  root.add(tapriLight);

  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (const [lx, lz] of [[-5.5, -24], [5.5, -24], [-5.5, 24], [5.5, 24], [-24, -5.5], [24, 5.5]]) {
    addMesh(root, new THREE.CylinderGeometry(0.1, 0.14, 5.4, 8), mats.graniteCounter, lx, 2.7, lz, { castShadow: true });
    addMesh(root, new THREE.SphereGeometry(0.28, 10, 10), bulbMat, lx, 5.5, lz);
  }
  const plazaLamp = new THREE.PointLight(0xfef3c7, 55, 38, 1.5);
  plazaLamp.position.set(0, 7.5, 2);
  root.add(plazaLamp);

  const candidateSpots: WorldSpawnPoint[] = [
    { x: 0, y: 1.75, z: -20, label: 'Main Chowk North' },
    { x: -20, y: 1.75, z: 0, label: 'West Market Road' },
    { x: 20, y: 1.75, z: 0, label: 'East Market Road' },
    { x: 0, y: 1.75, z: 22, label: 'South Avenue' },
    { x: 14, y: 1.85, z: 14, label: 'Mohalla Park Puddle' },
    { x: -26, y: 1.8, z: -26, label: 'Corner Streetlamp' },
    { x: 26, y: 1.8, z: -26, label: 'NE Alley Dustbin' },
    { x: -8.0, y: wtY + 1.65, z: -3.5, label: 'Watchtower Roof' },
  ];

  for (const sp of candidateSpots) {
    const insideBuilding = colliders.some(
      (c) => (c.minY ?? 0) <= sp.y && (c.maxY ?? 9) >= sp.y && sp.x >= c.minX - 1.1 && sp.x <= c.maxX + 1.1 && sp.z >= c.minZ - 1.1 && sp.z <= c.maxZ + 1.1
    );
    if (!insideBuilding) {
      spawnPoints.push(sp);
    }
  }
  if (spawnPoints.length < 3) {
    spawnPoints.push({ x: -5.5, y: 1.7, z: -3.5, label: 'Plaza West' }, { x: 5.5, y: 1.7, z: -3.5, label: 'Plaza East' });
  }

  for (let i = 0; i < Math.min(3, spawnPoints.length); i++) {
    makeHotspotMarker(root, beaconRings, spawnPoints[i].x, 0.01, spawnPoints[i].z, blueprint.accentHex);
  }

  const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.4);
  const sun = new THREE.DirectionalLight(0xfef3c7, 2.1);
  sun.position.set(22, 36, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 110;
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.bias = -0.001;

  const accentLight = new THREE.DirectionalLight(blueprint.accentHex, 0.9);
  accentLight.position.set(-22, 16, -20);
  root.add(hemi, sun, accentLight);

  return {
    root,
    colliders,
    stairs,
    decks,
    miniMapBlocks,
    spawnPoints,
    beaconRings,
    animatedFan: null,
    playerStart: { x: 0, y: 0, z: 5.2, yaw: 0 },
    bounds: { minX: -arenaHalf + 1.2, maxX: arenaHalf - 1.2, minZ: -arenaHalf + 1.2, maxZ: arenaHalf - 1.2 },
    skyHex: blueprint.skyHex,
  };
}
