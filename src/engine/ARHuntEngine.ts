import * as THREE from 'three';
import { assetKit, createKitMosquito } from './AssetKit';
import { computeComboMultiplier } from './GameRules';
import { RunnerHeroRig } from './RunnerHeroRig';
import { buildZapperRifle } from './arRifle';
import { applyNightEnvironment } from './PostFX';
import { INSECT_POINTS, seededRandom, type InsectKind } from './swarmParty';
import {
  AR_BOSS_AT_SEC,
  AR_MAX_HEARTS,
  AR_ROUND_SEC,
  arWaveAt,
  deviceOrientationToQuaternion,
  edgeIndicator,
  isShotHit,
  type ArWave,
  type EdgeArrow,
} from './arMath';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';

/**
 * AR Mosquito Hunt: mosquitoes fly around the player's real room, drawn over the live camera.
 *
 * The player stands still at the origin; the phone's gyro (or a drag, when there is no gyro)
 * turns the camera. Mosquitoes spawn on a sphere around the player, drift closer and dive when
 * near; a dive that reaches the player is a bite. Shots go through the centre crosshair.
 * One round is AR_ROUND_SEC long, with AR_MAX_HEARTS hearts and a King mosquito near the end.
 */

/** Mosquitoes use the Blender kit model; the other insects are built here. */
type MosquitoKind = 'normal' | 'singer' | 'tank' | 'boss';
type ArKind = InsectKind;

interface ArBug {
  root: THREE.Group;
  wingL: THREE.Object3D;
  wingR: THREE.Object3D;
  kind: ArKind;
  hp: number;
  /** Position around the player: heading (radians, 0 = -Z), elevation (radians) and distance (m). */
  yaw: number;
  elev: number;
  baseElev: number;
  dist: number;
  yawDrift: number;
  bobPhase: number;
  diving: boolean;
  /** The King bites from where he hovers; counts up to the next bite. */
  biteTimerSec: number;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  lifeSec: number;
}

const KIND_INFO: Record<ArKind, { scale: number; hp: number; points: number; radius: number; speedMul: number }> = {
  normal: { scale: 0.42, hp: 1, points: INSECT_POINTS.normal, radius: 0.3, speedMul: 1 },
  singer: { scale: 0.45, hp: 1, points: INSECT_POINTS.singer, radius: 0.32, speedMul: 1.15 },
  tank: { scale: 0.52, hp: 2, points: INSECT_POINTS.tank, radius: 0.36, speedMul: 0.8 },
  boss: { scale: 1.0, hp: 6, points: INSECT_POINTS.boss, radius: 0.62, speedMul: 0.55 },
  // Housefly: small and fast, changes direction all the time.
  fly: { scale: 0.32, hp: 1, points: INSECT_POINTS.fly, radius: 0.26, speedMul: 1.55 },
  // Moth: big, slow and floaty: easy points.
  moth: { scale: 0.55, hp: 1, points: INSECT_POINTS.moth, radius: 0.4, speedMul: 0.6 },
  // Flying cockroach: tough shell (two hits), worth the most of the regular insects.
  cockroach: { scale: 0.5, hp: 2, points: INSECT_POINTS.cockroach, radius: 0.36, speedMul: 0.9 },
};

const BITE_DISTANCE = 0.32;
const DIVE_DISTANCE = 1.0;
const BOSS_HOVER_DISTANCE = 1.7;
/** Shots per magazine, and how long a reload takes. */
export const AR_CLIP_SIZE = 10;
export const AR_RELOAD_SEC = 1.1;
/** Zap Bomb: one charge per this many kills (max AR_MAX_BOMBS); hits every insect in front of you. */
export const AR_KILLS_PER_BOMB = 8;
export const AR_MAX_BOMBS = 2;
const BOMB_RANGE = 4;
const BOMB_CONE = THREE.MathUtils.degToRad(38);
const HIP_FOV = 62;
const AIM_FOV = 40;
/** Guard Dadaji: each missed shot adds this much noise (0..100); noise fades at NOISE_FADE per second. */
export const GUARD_MISS_NOISE = 24;
const NOISE_FADE = 7;
/** Where the charpai stands: metres ahead of the player, and the floor height below the phone. */
const GUARD_BED_DISTANCE = 2.6;
const GUARD_FLOOR_Y = -1.1;

/** 'hunt': mosquitoes come for you. 'guard': protect sleeping Dadaji (camera version of Sleep Watch). */
export type ArMode = 'hunt' | 'guard';

export interface ArHud {
  timeLeftSec: number;
  score: number;
  kills: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  multiplier: number;
  arrows: EdgeArrow[];
  lookMode: 'gyro' | 'drag';
  /** Boss health 0..1 while the King is in the room, otherwise null. */
  bossHealth: number | null;
  mode: ArMode;
  /** Guard Dadaji: how close he is to waking up (0..100); null in hunt mode. */
  noise: number | null;
  clip: number;
  clipMax: number;
  reloading: boolean;
  bombs: number;
  /** Progress to the next Zap Bomb, 0..1. */
  bombCharge: number;
  aiming: boolean;
}

export interface ArPopup {
  text: string;
  /** Screen position in normalised device coordinates (-1..1, y up). */
  x: number;
  y: number;
  tone: 'hit' | 'bonus' | 'armour' | 'bite';
}

export interface ArSummary {
  score: number;
  kills: number;
  shots: number;
  hits: number;
  bitesTaken: number;
  survived: boolean;
  bossDefeated: boolean;
  mode: ArMode;
  /** Guard Dadaji: the round ended because the noise woke him. */
  wokeUp: boolean;
}

export interface ArCallbacks {
  onHud(hud: ArHud): void;
  onPopup(popup: ArPopup): void;
  onBite(): void;
  onShot(hit: boolean): void;
  onEnd(summary: ArSummary): void;
  /** Swarm Party: each kill is reported so the room scoreboard can count it. */
  onKill?(insect: InsectKind, points: number): void;
}

let haloTexture: THREE.Texture | null | undefined;

/** Soft light disc drawn behind each mosquito so a dark mosquito still stands out in a real room. */
function getHaloTexture(): THREE.Texture | null {
  if (haloTexture !== undefined) return haloTexture;
  if (typeof document === 'undefined') return (haloTexture = null);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return (haloTexture = null);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
  grad.addColorStop(0.55, 'rgba(255, 236, 200, 0.22)');
  grad.addColorStop(1, 'rgba(255, 236, 200, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTexture = new THREE.CanvasTexture(c);
  return haloTexture;
}

let fallbackParts: {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  wing: THREE.BufferGeometry;
  bodyMat: Record<MosquitoKind, THREE.Material>;
  eyeMat: THREE.Material;
  wingMat: THREE.Material;
} | null = null;

type InsectModel = { root: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D };
const insectMats = new Map<string, THREE.Material>();
function insectMat(key: string, make: () => THREE.Material): THREE.Material {
  let m = insectMats.get(key);
  if (!m) {
    m = make();
    insectMats.set(key, m);
  }
  return m;
}
const insectGeo = {
  sphere: new THREE.SphereGeometry(0.5, 14, 10),
  wing: new THREE.CircleGeometry(0.5, 16),
  stick: new THREE.CylinderGeometry(0.012, 0.012, 1, 4),
};

/** Housefly, moth or flying cockroach. Head points along +Z; wings lie over the back. Shared geometry and materials. */
function buildInsect(kind: 'fly' | 'moth' | 'cockroach'): InsectModel {
  const root = new THREE.Group();
  const add = (mat: THREE.Material, geo: THREE.BufferGeometry, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  const wingMat = (color: number, opacity: number) =>
    insectMat(`wing-${color}-${opacity}`, () => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, roughness: 0.4 }));
  let wingL: THREE.Mesh;
  let wingR: THREE.Mesh;
  if (kind === 'fly') {
    const body = insectMat('fly-body', () => new THREE.MeshStandardMaterial({ color: 0x1f3d2b, metalness: 0.6, roughness: 0.35 }));
    const eye = insectMat('fly-eye', () => new THREE.MeshStandardMaterial({ color: 0xb0122b, emissive: 0x5a0010, roughness: 0.3 }));
    add(body, insectGeo.sphere, 0.6, 0.5, 1.0, 0, 0, -0.1);
    add(body, insectGeo.sphere, 0.5, 0.45, 0.45, 0, 0.05, 0.45);
    add(eye, insectGeo.sphere, 0.28, 0.32, 0.28, -0.18, 0.12, 0.55);
    add(eye, insectGeo.sphere, 0.28, 0.32, 0.28, 0.18, 0.12, 0.55);
    wingL = add(wingMat(0xdbeafe, 0.45), insectGeo.wing, 0.5, 1.0, 1, -0.38, 0.3, -0.15);
    wingR = add(wingMat(0xdbeafe, 0.45), insectGeo.wing, 0.5, 1.0, 1, 0.38, 0.3, -0.15);
  } else if (kind === 'moth') {
    const body = insectMat('moth-body', () => new THREE.MeshStandardMaterial({ color: 0xa48a6a, roughness: 0.95 }));
    const eye = insectMat('moth-eye', () => new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.4 }));
    add(body, insectGeo.sphere, 0.42, 0.42, 1.1, 0, 0, 0);
    add(eye, insectGeo.sphere, 0.16, 0.16, 0.16, -0.12, 0.08, 0.55);
    add(eye, insectGeo.sphere, 0.16, 0.16, 0.16, 0.12, 0.08, 0.55);
    for (const x of [-1, 1]) {
      const antenna = add(body, insectGeo.stick, 1, 0.5, 1, x * 0.12, 0.28, 0.65);
      antenna.rotation.set(0.7, 0, x * -0.4);
    }
    wingL = add(wingMat(0xd8c3a5, 0.95), insectGeo.wing, 1.25, 0.95, 1, -0.6, 0.18, 0);
    wingR = add(wingMat(0xd8c3a5, 0.95), insectGeo.wing, 1.25, 0.95, 1, 0.6, 0.18, 0);
  } else {
    const shell = insectMat('roach-shell', () => new THREE.MeshStandardMaterial({ color: 0x5b2a12, roughness: 0.25, metalness: 0.2 }));
    const leg = insectMat('roach-leg', () => new THREE.MeshStandardMaterial({ color: 0x2a140a, roughness: 0.6 }));
    add(shell, insectGeo.sphere, 0.62, 0.32, 1.25, 0, 0, -0.05);
    add(shell, insectGeo.sphere, 0.4, 0.28, 0.32, 0, 0.02, 0.62);
    for (const x of [-1, 1]) {
      const antenna = add(leg, insectGeo.stick, 1, 1.1, 1, x * 0.12, 0.18, 1.05);
      antenna.rotation.set(1.25, 0, x * -0.35);
      for (const z of [-0.3, 0.05, 0.35]) {
        const l = add(leg, insectGeo.stick, 1.4, 0.45, 1.4, x * 0.38, -0.12, z);
        l.rotation.z = x * 1.0;
      }
    }
    wingL = add(wingMat(0x7c3a17, 0.75), insectGeo.wing, 0.55, 1.15, 1, -0.32, 0.22, -0.2);
    wingR = add(wingMat(0x7c3a17, 0.75), insectGeo.wing, 0.55, 1.15, 1, 0.32, 0.22, -0.2);
  }
  wingL.rotation.x = -Math.PI / 2;
  wingR.rotation.x = -Math.PI / 2;
  root.traverse((o) => {
    o.userData.arShared = true;
  });
  return { root, wingL, wingR };
}

/** Built-in mosquito for when the Blender kit is not loaded yet. Head points along +Z. */
function buildFallbackMosquito(kind: MosquitoKind): InsectModel {
  if (!fallbackParts) {
    fallbackParts = {
      body: new THREE.SphereGeometry(0.5, 12, 10),
      head: new THREE.SphereGeometry(0.28, 10, 8),
      wing: new THREE.PlaneGeometry(0.9, 0.36),
      bodyMat: {
        normal: new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 }),
        singer: new THREE.MeshStandardMaterial({ color: 0x9d2bb5, roughness: 0.5 }),
        tank: new THREE.MeshStandardMaterial({ color: 0xb5541f, roughness: 0.35, metalness: 0.5 }),
        boss: new THREE.MeshStandardMaterial({ color: 0x7a0f1f, roughness: 0.4 }),
      },
      eyeMat: new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2222, emissiveIntensity: 0.8 }),
      wingMat: new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    };
  }
  const p = fallbackParts;
  const root = new THREE.Group();
  const body = new THREE.Mesh(p.body, p.bodyMat[kind]);
  body.scale.set(0.55, 0.5, 1.2);
  const head = new THREE.Mesh(p.head, p.bodyMat[kind]);
  head.position.set(0, 0.06, 0.62);
  const eyeL = new THREE.Mesh(p.head, p.eyeMat);
  eyeL.scale.setScalar(0.35);
  eyeL.position.set(-0.13, 0.14, 0.78);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.13;
  const wingL = new THREE.Mesh(p.wing, p.wingMat);
  wingL.position.set(-0.45, 0.32, 0);
  wingL.rotation.x = -Math.PI / 2;
  const wingR = new THREE.Mesh(p.wing, p.wingMat);
  wingR.position.set(0.45, 0.32, 0);
  wingR.rotation.x = -Math.PI / 2;
  root.add(body, head, eyeL, eyeR, wingL, wingR);
  root.traverse((o) => {
    o.userData.arShared = true;
  });
  return { root, wingL, wingR };
}

export class ARHuntEngine {
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 40);
  private bugs: ArBug[] = [];
  private sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.SphereGeometry(0.025, 6, 4);
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: 0xd62839 });
  private tracer: THREE.Line | null = null;
  private tracerSec = 0;
  private haloMat: THREE.SpriteMaterial | null = null;
  /** First-person blaster held at the lower right of the view. */
  private readonly viewGun = new THREE.Group();
  private gunMuzzle = new THREE.Object3D();
  private gunFlash = new THREE.Group();
  /** Where the sight's red dot sits on the rifle (model space). */
  private sightDot = new THREE.Vector3();
  private reticle: THREE.Object3D | null = null;
  /** 0 = rifle at the hip, 1 = aimed down the sight. */
  private aimBlend = 0;
  private aiming = false;
  private clip = AR_CLIP_SIZE;
  private reloadSec = 0;
  private bombs = 0;
  private killsTowardBomb = 0;
  private gunKick = 0;
  private gunClock = 0;
  private readonly gunParts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];

  private phase: 'idle' | 'playing' | 'paused' | 'ended' = 'idle';
  private elapsed = 0;
  private spawnTimerMs = 0;
  private spawnedCount = 0;
  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private combo = 0;
  private hearts = AR_MAX_HEARTS;
  private bitesTaken = 0;
  private bossSpawned = false;
  private bossDefeated = false;
  private mode: ArMode = 'hunt';
  /** Mosquitoes circle and bite this point: the player (origin) or Dadaji's face. */
  private readonly center = new THREE.Vector3();
  private guardGroup: THREE.Group | null = null;
  private dadaji: RunnerHeroRig | null = null;
  private readonly guardParts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
  private noise = 0;
  /** Swarm decisions (which insect, where, how it drifts) use this; seeded in a party. */
  private rand: () => number = Math.random;
  private wokeUp = false;
  private hudTimerSec = 0;
  private wingClock = 0;

  private rafId: number | null = null;
  private lastFrameAt = 0;

  private gyro = { alpha: 0, beta: 90, gamma: 0, has: false };
  private dragYaw = 0;
  private dragPitch = 0.1;
  private pointer: { id: number; x: number; y: number; moved: boolean } | null = null;

  private readonly onOrientation = (e: DeviceOrientationEvent): void => {
    if (e.alpha === null && e.beta === null && e.gamma === null) return;
    this.gyro.alpha = e.alpha ?? 0;
    this.gyro.beta = e.beta ?? 90;
    this.gyro.gamma = e.gamma ?? 0;
    this.gyro.has = true;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    audioEngine.unlock();
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const dx = e.clientX - this.pointer.x;
    const dy = e.clientY - this.pointer.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) this.pointer.moved = true;
    if (!this.gyro.has && this.pointer.moved) {
      const h = Math.max(1, this.canvas.clientHeight || 400);
      this.dragYaw += (dx / h) * 1.6;
      this.dragPitch = THREE.MathUtils.clamp(this.dragPitch + (dy / h) * 1.6, -1.1, 1.2);
    }
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const tapped = !this.pointer.moved;
    this.pointer = null;
    if (tapped) this.fire();
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: ArCallbacks
  ) {
    try {
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: dpr <= 1.5,
        powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      // Cool neutral reflections so the rifle reads as dark gunmetal in any room.
      applyNightEnvironment(this.renderer, this.scene, 0.7, 0xdde6f2);
      this.renderer.setPixelRatio(Math.min(dpr, 2));
    } catch {
      this.renderer = null; // No WebGL (tests, very old phones): the simulation still runs.
    }

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3b4252, 1.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(1, 2, 1.5);
    this.scene.add(key);
    this.scene.add(this.camera);
    this.buildViewGun();

    void assetKit.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('deviceorientation', this.onOrientation);
      window.addEventListener('pointerup', this.onPointerUp);
    }
    canvas.addEventListener?.('pointerdown', this.onPointerDown);
    canvas.addEventListener?.('pointermove', this.onPointerMove);
    this.resize();
  }

  /** The detailed Zapper Rifle (src/engine/arRifle.ts), held in camera space. */
  private buildViewGun(): void {
    const rifle = buildZapperRifle();
    this.gunParts.push(...rifle.parts);
    this.gunMuzzle = rifle.muzzle;
    this.gunFlash = rifle.flash;
    this.sightDot = rifle.sightDot;
    this.reticle = rifle.reticle;
    this.viewGun.add(rifle.group);
    // A soft fill light that travels with the rifle so its metal always reads, in any room.
    const fill = new THREE.PointLight(0xffffff, 0.55, 1.4);
    fill.position.set(-0.15, 0.2, 0.2);
    this.viewGun.add(fill);
    this.camera.add(this.viewGun);
    this.poseViewGun();
  }

  /**
   * Hip pose (lower right, angled in) blended with the aim pose (sight dot on the screen centre),
   * plus a gentle idle sway, the kick after a shot and a dip while reloading.
   */
  private poseViewGun(): void {
    const a = this.aimBlend;
    const sway = Math.sin(this.gunClock * 1.6) * 0.004 * (1 - a * 0.8);
    const reloadDip = this.reloadSec > 0 ? Math.sin((1 - this.reloadSec / AR_RELOAD_SEC) * Math.PI) : 0;
    const hip = { x: 0.13, y: -0.118, z: -0.29, rx: 0.05, ry: 0.16, rz: 0.03 };
    // Aimed: the red dot sits on the view axis, a little in front of the eye.
    const aim = { x: -this.sightDot.x, y: -this.sightDot.y, z: -0.2 - this.sightDot.z, rx: 0, ry: 0, rz: 0 };
    const mix = (p: number, q: number) => p + (q - p) * a;
    this.viewGun.position.set(
      mix(hip.x, aim.x),
      mix(hip.y, aim.y) + sway + this.gunKick * 0.012 - reloadDip * 0.06,
      mix(hip.z, aim.z) + this.gunKick * (0.035 - a * 0.02)
    );
    this.viewGun.rotation.set(mix(hip.rx, aim.rx) + this.gunKick * (0.16 - a * 0.1) + reloadDip * 0.5, mix(hip.ry, aim.ry), mix(hip.rz, aim.rz) - reloadDip * 0.4);
    if (this.reticle) this.reticle.visible = a > 0.6;
    this.gunFlash.visible = this.gunKick > 0.45;
    if (this.gunFlash.visible) {
      this.gunFlash.scale.setScalar(0.6 + this.gunKick * 0.7);
      this.gunFlash.rotation.z = Math.random() * Math.PI * 2;
    }
  }

  /** Hold to aim down the sight: zooms in and brings the rifle up to the eye. */
  setAiming(on: boolean): void {
    this.aiming = on && this.phase === 'playing';
  }

  /** Reload now (also happens by itself when the magazine runs dry). */
  reload(): void {
    if (this.phase !== 'playing' || this.reloadSec > 0 || this.clip >= AR_CLIP_SIZE) return;
    this.reloadSec = AR_RELOAD_SEC;
    audioEngine.playReloadClick(false);
    this.emitHud();
  }

  /** Zap Bomb: an electric burst that hits every insect in front of you, up to BOMB_RANGE metres. */
  useBomb(): void {
    if (this.phase !== 'playing' || this.bombs <= 0) return;
    this.bombs -= 1;
    this.camera.updateMatrixWorld();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const pos = new THREE.Vector3();
    audioEngine.playElectricBatZap(3, true);
    nativeBridge.haptic('hit');
    this.callbacks.onPopup({ text: 'Zap bomb!', x: 0, y: 0.3, tone: 'bonus' });
    for (const b of [...this.bugs]) {
      b.root.getWorldPosition(pos);
      const d = pos.length();
      if (d > BOMB_RANGE || pos.clone().normalize().angleTo(forward) > BOMB_CONE) continue;
      this.burst(pos.clone(), this.sparkMat, 10);
      b.hp -= 2;
      if (b.hp <= 0) this.scoreKill(b, pos.clone().project(this.camera));
    }
    this.emitHud();
  }

  /** Scores a kill (combo, points, bomb charge, party report, popup) and removes the insect. */
  private scoreKill(target: ArBug, ndc: THREE.Vector3): void {
    this.combo += 1;
    const mult = computeComboMultiplier(this.combo);
    const points = KIND_INFO[target.kind].points * mult;
    this.score += points;
    this.kills += 1;
    this.killsTowardBomb += 1;
    if (this.killsTowardBomb >= AR_KILLS_PER_BOMB) {
      this.killsTowardBomb = 0;
      if (this.bombs < AR_MAX_BOMBS) {
        this.bombs += 1;
        this.callbacks.onPopup({ text: 'Zap bomb ready!', x: 0, y: -0.35, tone: 'bonus' });
      }
    }
    if (target.kind === 'boss') this.bossDefeated = true;
    const label =
      target.kind === 'boss'
        ? `King down! +${points}`
        : target.kind === 'singer'
          ? `Mic drop! +${points}`
          : target.kind === 'cockroach'
            ? `Cockroach! +${points}`
            : `+${points}`;
    this.callbacks.onKill?.(target.kind, points);
    this.callbacks.onPopup({ text: label, x: ndc.x, y: ndc.y, tone: target.kind === 'normal' ? 'hit' : 'bonus' });
    this.removeBug(target);
  }

  getPhase(): 'idle' | 'playing' | 'paused' | 'ended' {
    return this.phase;
  }

  usesGyro(): boolean {
    return this.gyro.has;
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || this.canvas.width || 960);
    const h = Math.max(1, this.canvas.clientHeight || this.canvas.height || 540);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(w, h, false);
  }

  /**
   * Starts a round. With `seed` (Swarm Party) the swarm comes from a seeded random sequence, so
   * every phone in the room gets the same insects at the same moments.
   */
  start(mode: ArMode = this.mode, seed?: number): void {
    this.clearBugs();
    this.mode = mode;
    this.rand = seed === undefined ? Math.random : seededRandom(seed);
    this.noise = 0;
    this.wokeUp = false;
    if (mode === 'guard') {
      // Drag-to-look (no gyro) starts tilted down at the bed; with a gyro the player tilts the phone.
      if (!this.gyro.has) this.dragPitch = -0.22;
      this.updateCamera();
      this.placeGuardScene(this.viewYaw());
    } else {
      this.removeGuardScene();
      this.center.set(0, 0, 0);
    }
    this.phase = 'playing';
    this.elapsed = 0;
    this.spawnTimerMs = 600;
    this.spawnedCount = 0;
    this.score = 0;
    this.kills = 0;
    this.shots = 0;
    this.hits = 0;
    this.clip = AR_CLIP_SIZE;
    this.reloadSec = 0;
    this.bombs = 0;
    this.killsTowardBomb = 0;
    this.aiming = false;
    this.aimBlend = 0;
    this.combo = 0;
    this.hearts = AR_MAX_HEARTS;
    this.bitesTaken = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.hudTimerSec = 0;
    this.lastFrameAt = performance.now();
    this.emitHud();
    this.loop();
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    audioEngine.stopBuzz();
    this.stopLoop();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    this.loop();
  }

  /** Fires one shot through the centre of the screen. */
  fire(): void {
    if (this.phase !== 'playing') return;
    if (this.reloadSec > 0) {
      audioEngine.playReloadClick(false);
      return;
    }
    if (this.clip <= 0) {
      this.reload();
      return;
    }
    this.clip -= 1;
    if (this.clip === 0) this.reloadSec = AR_RELOAD_SEC; // auto reload on the last round
    this.shots += 1;
    this.camera.updateMatrixWorld();
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    let target: ArBug | null = null;
    let targetDist = Infinity;
    const pos = new THREE.Vector3();
    for (const b of this.bugs) {
      b.root.getWorldPosition(pos);
      const fromPlayer = pos.length();
      if (isShotHit(origin, dir, pos, KIND_INFO[b.kind].radius) && fromPlayer < targetDist) {
        target = b;
        targetDist = fromPlayer;
      }
    }

    const end = target ? target.root.getWorldPosition(new THREE.Vector3()) : dir.clone().multiplyScalar(8);
    this.showTracer(end);
    nativeBridge.haptic('shot');

    if (!target) {
      this.combo = 0;
      audioEngine.playGunshot(false, 0);
      this.callbacks.onShot(false);
      if (this.mode === 'guard') {
        this.noise = Math.min(100, this.noise + GUARD_MISS_NOISE);
        if (this.noise >= 100) {
          this.wokeUp = true;
          this.callbacks.onPopup({ text: 'Dadaji woke up!', x: 0, y: 0.2, tone: 'bite' });
          this.finish(false);
          return;
        }
        if (this.noise >= 60) this.callbacks.onPopup({ text: 'Too loud! Dadaji is stirring', x: 0, y: 0.25, tone: 'armour' });
      }
      this.emitHud();
      return;
    }

    this.hits += 1;
    target.hp -= 1;
    this.burst(end, target.hp > 0 ? this.sparkMat : this.bloodMat, target.hp > 0 ? 6 : 14);
    const ndc = end.clone().project(this.camera);
    this.callbacks.onShot(true);

    if (target.hp > 0) {
      audioEngine.playArmorBonk();
      this.callbacks.onPopup({ text: target.kind === 'boss' ? 'King hit!' : target.kind === 'cockroach' ? 'Tough shell!' : 'Armour!', x: ndc.x, y: ndc.y, tone: 'armour' });
      this.emitHud();
      return;
    }

    audioEngine.playGunshot(true, this.combo + 1);
    nativeBridge.haptic('hit');
    this.scoreKill(target, ndc);
    this.emitHud();
  }

  /** One simulation step (seconds). Public so tests can drive a round without a screen. */
  updateSimulation(dt: number): void {
    if (this.phase !== 'playing') return;
    this.elapsed += dt;
    this.wingClock += dt;
    if (this.noise > 0) this.noise = Math.max(0, this.noise - NOISE_FADE * dt);

    const wave = arWaveAt(this.elapsed);
    this.spawnTimerMs -= dt * 1000;
    const regular = this.bugs.filter((b) => b.kind !== 'boss').length;
    if (this.spawnTimerMs <= 0 && regular < wave.maxAlive) {
      this.spawnBug(this.pickKind(wave));
      this.spawnTimerMs = wave.spawnEveryMs;
    }
    if (!this.bossSpawned && this.elapsed >= AR_BOSS_AT_SEC) {
      this.bossSpawned = true;
      this.spawnBug('boss');
      this.callbacks.onPopup({ text: 'The King mosquito is here!', x: 0, y: 0.35, tone: 'bonus' });
    }

    for (const b of [...this.bugs]) {
      const info = KIND_INFO[b.kind];
      b.bobPhase += dt * 2.2;
      if (b.kind === 'boss') {
        b.dist = Math.max(BOSS_HOVER_DISTANCE, b.dist - wave.approachSpeed * info.speedMul * dt);
        b.yaw += b.yawDrift * dt;
        // The King bites from where he hovers, every few seconds.
        if (b.dist <= BOSS_HOVER_DISTANCE) {
          b.biteTimerSec += dt;
          if (b.biteTimerSec >= 3.2) {
            b.biteTimerSec = 0;
            this.bite(b, false);
            if (this.phase !== 'playing') return;
          }
        }
      } else if (!b.diving) {
        b.dist -= wave.approachSpeed * info.speedMul * dt;
        b.yaw += b.yawDrift * dt;
        // Flies twitch: their drift changes every frame. Plain Math.random on purpose: the shared
        // seeded sequence is only for spawns, which happen in the same order on every phone.
        if (b.kind === 'fly') b.yawDrift = Math.max(-1.3, Math.min(1.3, b.yawDrift + (Math.random() - 0.5) * dt * 9));
        if (b.dist <= DIVE_DISTANCE) b.diving = true;
      } else {
        b.dist -= wave.approachSpeed * 3.4 * dt;
        b.baseElev *= 1 - Math.min(1, dt * 1.5);
        if (b.dist <= BITE_DISTANCE) {
          this.bite(b, true);
          if (this.phase !== 'playing') return;
          continue;
        }
      }
      b.elev = b.baseElev + Math.sin(b.bobPhase) * 0.06;
      this.placeBug(b);
    }

    if (this.elapsed >= AR_ROUND_SEC) {
      this.finish(true);
      return;
    }

    this.hudTimerSec -= dt;
    if (this.hudTimerSec <= 0) {
      this.hudTimerSec = 0.1;
      this.emitHud();
      this.updateBuzz();
    }
  }

  destroy(): void {
    this.stopLoop();
    this.phase = 'ended';
    audioEngine.stopBuzz();
    if (typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.onOrientation);
      window.removeEventListener('pointerup', this.onPointerUp);
    }
    this.canvas.removeEventListener?.('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener?.('pointermove', this.onPointerMove);
    this.clearBugs();
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.sparks = [];
    if (this.tracer) {
      this.scene.remove(this.tracer);
      this.tracer.geometry.dispose();
      (this.tracer.material as THREE.Material).dispose();
      this.tracer = null;
    }
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.bloodMat.dispose();
    this.haloMat?.dispose();
    this.haloMat = null;
    for (const p of this.gunParts) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.gunParts.length = 0;
    this.removeGuardScene();
    for (const p of this.guardParts) {
      p.geometry.dispose();
      p.material.dispose();
    }
    this.guardParts.length = 0;
    this.guardGroup = null;
    this.dadaji = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
  }

  private loop = (): void => {
    this.stopLoop();
    const step = (): void => {
      if (this.phase !== 'playing') {
        this.rafId = null;
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      this.updateCamera();
      this.updateSimulation(dt);
      this.updateEffects(dt);
      this.renderer?.render(this.scene, this.camera);
      if (this.phase === 'playing') this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  };

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private screenAngle(): number {
    if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
      return screen.orientation.angle;
    }
    const legacy = typeof window !== 'undefined' ? (window as unknown as { orientation?: number }).orientation : 0;
    return typeof legacy === 'number' ? legacy : 0;
  }

  private updateCamera(): void {
    if (this.gyro.has) {
      deviceOrientationToQuaternion(this.gyro.alpha, this.gyro.beta, this.gyro.gamma, this.screenAngle(), this.camera.quaternion);
    } else {
      this.camera.quaternion.setFromEuler(new THREE.Euler(this.dragPitch, this.dragYaw, 0, 'YXZ'));
    }
    this.camera.updateMatrixWorld();
  }

  /** Heading the camera is looking at (radians, 0 = -Z). */
  private viewYaw(): number {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return Math.atan2(-f.x, -f.z);
  }

  /** Charpai with sleeping Dadaji on the floor in front of where the player faces; mosquitoes aim for his face. */
  private placeGuardScene(headingYaw: number): void {
    if (!this.guardGroup) this.buildGuardScene();
    const g = this.guardGroup!;
    g.position.set(-Math.sin(headingYaw) * GUARD_BED_DISTANCE, GUARD_FLOOR_Y, -Math.cos(headingYaw) * GUARD_BED_DISTANCE);
    // Long side towards the player, head on the player's left.
    g.rotation.set(0, headingYaw - Math.PI / 2, 0);
    if (!g.parent) this.scene.add(g);
    g.updateMatrixWorld(true);
    this.center.copy(g.localToWorld(new THREE.Vector3(0, 0.78, 0.72)));
  }

  private removeGuardScene(): void {
    if (this.guardGroup?.parent) this.scene.remove(this.guardGroup);
  }

  private buildGuardScene(): void {
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      this.guardParts.push({ geometry, material });
      return new THREE.Mesh(geometry, material);
    };
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.75 });
    const rope = new THREE.MeshStandardMaterial({ color: 0xd9c38f, roughness: 0.9 });
    const sheet = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });
    const blanket = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.8 });
    const g = new THREE.Group();
    // Charpai: four legs, wooden frame, woven rope bed (long axis along local Z, head end at +Z).
    for (const [x, z] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]]) {
      const leg = part(new THREE.CylinderGeometry(0.04, 0.045, 0.42, 8), wood);
      leg.position.set(x, 0.21, z);
      g.add(leg);
    }
    for (const x of [-0.45, 0.45]) {
      const rail = part(new THREE.BoxGeometry(0.06, 0.08, 2.0), wood);
      rail.position.set(x, 0.44, 0);
      g.add(rail);
    }
    for (const z of [-1.0, 1.0]) {
      const end = part(new THREE.BoxGeometry(0.96, 0.08, 0.06), wood);
      end.position.set(0, 0.44, z);
      g.add(end);
    }
    const weave = part(new THREE.BoxGeometry(0.86, 0.04, 1.94), rope);
    weave.position.set(0, 0.44, 0);
    const mattress = part(new THREE.BoxGeometry(0.82, 0.08, 1.9), sheet);
    mattress.position.set(0, 0.5, 0);
    const pillow = part(new THREE.BoxGeometry(0.5, 0.1, 0.3), sheet);
    pillow.position.set(0, 0.58, 0.78);
    const cover = part(new THREE.BoxGeometry(0.84, 0.16, 1.05), blanket);
    cover.position.set(0, 0.64, -0.38);
    g.add(weave, mattress, pillow, cover);

    // Dadaji: the grandpa hero lying on his back, head on the pillow, no blaster or bat.
    const rig = new RunnerHeroRig('grandpa');
    rig.setPropsVisible(false);
    rig.group.rotation.x = Math.PI / 2;
    rig.group.position.set(0, 0.66, -0.98);
    g.add(rig.group);
    this.dadaji = rig;
    this.guardGroup = g;
  }

  private pickKind(w: ArWave): ArKind {
    const r = this.rand();
    let edge = w.tankChance;
    if (r < edge) return 'tank';
    if (r < (edge += w.singerChance)) return 'singer';
    if (r < (edge += w.flyChance)) return 'fly';
    if (r < (edge += w.mothChance)) return 'moth';
    if (r < (edge += w.cockroachChance)) return 'cockroach';
    return 'normal';
  }

  private spawnBug(kind: ArKind): void {
    const info = KIND_INFO[kind];
    const isMosquito = kind === 'normal' || kind === 'singer' || kind === 'tank' || kind === 'boss';
    const kit = isMosquito ? createKitMosquito(kind, info.scale) : null;
    const model = kit ?? (isMosquito ? buildFallbackMosquito(kind) : buildInsect(kind));
    if (!kit) model.root.scale.setScalar(info.scale * 1.15);
    const halo = getHaloTexture();
    if (halo) {
      this.haloMat ??= new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false });
      const sprite = new THREE.Sprite(this.haloMat);
      const rootScale = model.root.scale.x || 1;
      sprite.scale.setScalar((info.radius * 3) / rootScale);
      // Mosquitoes always face the player (+Z), so -Z puts the glow behind the body.
      sprite.position.set(0, 0, -0.35 / rootScale);
      model.root.add(sprite);
    }

    // Hunt: the first few, and the King, start in view; later ones come from all around the room.
    // Guard: they come at Dadaji from all sides, from above the bed.
    const guard = this.mode === 'guard';
    const inView = this.spawnedCount < 3 || kind === 'boss' || this.rand() < 0.45;
    const spread = guard ? Math.PI : inView ? THREE.MathUtils.degToRad(32) : Math.PI;
    const yaw = (guard ? this.viewYaw() + Math.PI : this.viewYaw()) + (this.rand() * 2 - 1) * spread;
    const baseElev = guard ? 0.25 + this.rand() * 0.45 : kind === 'boss' ? 0.22 : -0.12 + this.rand() * 0.5;
    const bug: ArBug = {
      root: model.root,
      wingL: model.wingL,
      wingR: model.wingR,
      kind,
      hp: info.hp,
      yaw,
      elev: baseElev,
      baseElev,
      dist: kind === 'boss' ? 3.1 : 1.9 + this.rand() * 1.0,
      yawDrift: (this.rand() * 2 - 1) * (kind === 'boss' ? 0.18 : kind === 'fly' ? 0.8 : 0.35),
      bobPhase: this.rand() * Math.PI * 2,
      diving: false,
      biteTimerSec: 0,
    };
    this.spawnedCount += 1;
    this.bugs.push(bug);
    this.scene.add(bug.root);
    this.placeBug(bug);
  }

  private placeBug(b: ArBug): void {
    const c = Math.cos(b.elev);
    b.root.position.set(
      this.center.x - Math.sin(b.yaw) * c * b.dist,
      this.center.y + Math.sin(b.elev) * b.dist,
      this.center.z - Math.cos(b.yaw) * c * b.dist
    );
    b.root.lookAt(this.center);
    // While buzzing around, turn partly sideways so the body and wings show; face the player on a dive.
    if (!b.diving) b.root.rotateY(0.75 + Math.sin(b.bobPhase * 0.5) * 0.45);
    // Wing beats: moths flutter slowly and wide, flies buzz fast.
    const beat = b.kind === 'moth' ? 16 : b.kind === 'fly' ? 80 : 55;
    const flap = Math.sin(this.wingClock * beat + b.bobPhase) * (b.kind === 'moth' ? 0.9 : 0.6);
    b.wingL.rotation.z = flap;
    b.wingR.rotation.z = -flap;
  }

  private bite(b: ArBug, removeBug: boolean): void {
    this.hearts = Math.max(0, this.hearts - 1);
    this.bitesTaken += 1;
    this.combo = 0;
    audioEngine.playSleeperOuch();
    nativeBridge.haptic('hurt');
    this.callbacks.onBite();
    this.callbacks.onPopup({ text: this.mode === 'guard' ? 'Dadaji got bitten!' : 'Bitten!', x: 0, y: -0.2, tone: 'bite' });
    if (removeBug) this.removeBug(b);
    if (this.hearts <= 0) {
      this.finish(false);
      return;
    }
    this.emitHud();
  }

  private removeBug(b: ArBug): void {
    this.scene.remove(b.root);
    this.bugs = this.bugs.filter((x) => x !== b);
  }

  private clearBugs(): void {
    for (const b of this.bugs) this.scene.remove(b.root);
    this.bugs = [];
  }

  private finish(survived: boolean): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.stopLoop();
    audioEngine.stopBuzz();
    if (survived) audioEngine.playLevelClear();
    else audioEngine.playGameOverAlarm();
    this.emitHud();
    this.callbacks.onEnd({
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      bitesTaken: this.bitesTaken,
      survived,
      bossDefeated: this.bossDefeated,
      mode: this.mode,
      wokeUp: this.wokeUp,
    });
  }

  private showTracer(end: THREE.Vector3): void {
    this.gunKick = 1;
    this.poseViewGun();
    this.camera.updateMatrixWorld(true);
    const start = this.gunMuzzle.getWorldPosition(new THREE.Vector3());
    if (!this.tracer) {
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      this.tracer = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfff3b0, transparent: true }));
      this.scene.add(this.tracer);
    } else {
      this.tracer.geometry.setFromPoints([start, end]);
      this.tracer.visible = true;
    }
    this.tracerSec = 0.08;
  }

  private burst(at: THREE.Vector3, mat: THREE.Material, count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(at);
      const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(1.6);
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel, lifeSec: 0.45 });
    }
  }

  private updateEffects(dt: number): void {
    this.gunClock += dt;
    if (this.reloadSec > 0) {
      this.reloadSec = Math.max(0, this.reloadSec - dt);
      if (this.reloadSec === 0) {
        this.clip = AR_CLIP_SIZE;
        audioEngine.playReloadClick(true);
        this.emitHud();
      }
    }
    const aimTarget = this.aiming ? 1 : 0;
    this.aimBlend += (aimTarget - this.aimBlend) * Math.min(1, dt * 12);
    const fov = HIP_FOV + (AIM_FOV - HIP_FOV) * this.aimBlend;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (this.dadaji && this.guardGroup?.parent) {
      this.dadaji.updatePose(dt, {
        mode: 'sleep',
        elapsedSec: this.gunClock,
        jumpY: 0,
        jumpVelY: 0,
        lateralLean: this.noise / 100,
        swingProgress: 0,
        shootRecoil: 0,
        aimYaw: 0,
        aimPitch: 0,
        shockwaveReady: false,
      });
    }
    this.gunKick = Math.max(0, this.gunKick - dt * 7);
    this.poseViewGun();
    if (this.tracer && this.tracerSec > 0) {
      this.tracerSec -= dt;
      if (this.tracerSec <= 0) this.tracer.visible = false;
    }
    for (const s of this.sparks) {
      s.lifeSec -= dt;
      s.vel.y -= 2.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.setScalar(Math.max(0.01, s.lifeSec / 0.45));
    }
    const dead = this.sparks.filter((s) => s.lifeSec <= 0);
    for (const s of dead) this.scene.remove(s.mesh);
    if (dead.length) this.sparks = this.sparks.filter((s) => s.lifeSec > 0);
  }

  private updateBuzz(): void {
    if (!this.bugs.length) {
      audioEngine.updateBuzz(0, 0, false);
      return;
    }
    const closest = Math.min(...this.bugs.map((b) => b.dist));
    const proximity = THREE.MathUtils.clamp(1 - (closest - BITE_DISTANCE) / 3, 0, 1);
    audioEngine.updateBuzz(this.bugs.length, proximity, this.bugs.some((b) => b.kind === 'boss' || b.kind === 'tank'));
  }

  private emitHud(): void {
    this.camera.updateMatrixWorld();
    const arrows: EdgeArrow[] = [];
    const pos = new THREE.Vector3();
    const local = new THREE.Vector3();
    const sorted = [...this.bugs].sort((a, b) => a.dist - b.dist);
    for (const b of sorted) {
      b.root.getWorldPosition(pos);
      local.copy(pos).applyMatrix4(this.camera.matrixWorldInverse);
      const behind = local.z > 0;
      const ndc = pos.clone().project(this.camera);
      const arrow = edgeIndicator(ndc.x, ndc.y, behind);
      if (arrow) arrows.push(arrow);
      if (arrows.length >= 6) break;
    }
    const boss = this.bugs.find((b) => b.kind === 'boss');
    this.callbacks.onHud({
      timeLeftSec: Math.max(0, AR_ROUND_SEC - this.elapsed),
      score: this.score,
      kills: this.kills,
      hearts: this.hearts,
      maxHearts: AR_MAX_HEARTS,
      combo: this.combo,
      multiplier: computeComboMultiplier(this.combo),
      arrows,
      lookMode: this.gyro.has ? 'gyro' : 'drag',
      clip: this.clip,
      clipMax: AR_CLIP_SIZE,
      reloading: this.reloadSec > 0,
      bombs: this.bombs,
      bombCharge: this.bombs >= AR_MAX_BOMBS ? 1 : this.killsTowardBomb / AR_KILLS_PER_BOMB,
      aiming: this.aiming,
      mode: this.mode,
      noise: this.mode === 'guard' ? Math.round(this.noise) : null,
      bossHealth: boss ? boss.hp / KIND_INFO.boss.hp : null,
    });
  }
}
