import * as THREE from 'three';
import { assetKit, createKitMosquito } from './AssetKit';
import { computeComboMultiplier } from './GameRules';
import {
  AR_BOSS_AT_SEC,
  AR_MAX_HEARTS,
  AR_ROUND_SEC,
  arWaveAt,
  deviceOrientationToQuaternion,
  edgeIndicator,
  isShotHit,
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

type ArKind = 'normal' | 'singer' | 'tank' | 'boss';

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
  normal: { scale: 0.42, hp: 1, points: 100, radius: 0.3, speedMul: 1 },
  singer: { scale: 0.45, hp: 1, points: 150, radius: 0.32, speedMul: 1.15 },
  tank: { scale: 0.52, hp: 2, points: 200, radius: 0.36, speedMul: 0.8 },
  boss: { scale: 1.0, hp: 6, points: 600, radius: 0.62, speedMul: 0.55 },
};

const BITE_DISTANCE = 0.32;
const DIVE_DISTANCE = 1.0;
const BOSS_HOVER_DISTANCE = 1.7;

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
}

export interface ArCallbacks {
  onHud(hud: ArHud): void;
  onPopup(popup: ArPopup): void;
  onBite(): void;
  onShot(hit: boolean): void;
  onEnd(summary: ArSummary): void;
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
  bodyMat: Record<ArKind, THREE.Material>;
  eyeMat: THREE.Material;
  wingMat: THREE.Material;
} | null = null;

/** Built-in mosquito for when the Blender kit is not loaded yet. Head points along +Z. */
function buildFallbackMosquito(kind: ArKind): { root: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D } {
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
  private readonly gunMuzzle = new THREE.Object3D();
  private readonly gunFlash = new THREE.Group();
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
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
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

  /** Cartoon blaster in camera space: right of centre, in the lower third, pointing at the crosshair. */
  private buildViewGun(): void {
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
      this.gunParts.push({ geometry, material });
      return new THREE.Mesh(geometry, material);
    };
    const metal = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.4 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xff8a65, roughness: 0.45, metalness: 0.15 });
    const glow = new THREE.MeshBasicMaterial({ color: 0x5eead4 });

    const body = part(new THREE.BoxGeometry(0.07, 0.085, 0.3), metal);
    const stripe = part(new THREE.BoxGeometry(0.074, 0.024, 0.2), accent);
    stripe.position.set(0, 0.05, -0.02);
    const barrel = part(new THREE.CylinderGeometry(0.022, 0.026, 0.2, 12), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.24);
    const tip = part(new THREE.TorusGeometry(0.028, 0.009, 8, 16), glow);
    tip.position.set(0, 0.01, -0.34);
    const grip = part(new THREE.BoxGeometry(0.055, 0.13, 0.07), accent);
    grip.position.set(0, -0.085, 0.07);
    grip.rotation.x = -0.32;
    const scope = part(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 12), dark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.085, -0.02);
    const lens = part(new THREE.CircleGeometry(0.018, 12), glow);
    lens.position.set(0, 0.085, 0.041);

    this.gunMuzzle.position.set(0, 0.01, -0.36);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfff1a8,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashCone = part(new THREE.ConeGeometry(0.05, 0.2, 7, 1, true), flashMat);
    flashCone.rotation.x = -Math.PI / 2;
    flashCone.position.z = -0.1;
    const flashCore = part(new THREE.SphereGeometry(0.04, 8, 6), flashMat);
    this.gunFlash.add(flashCone, flashCore);
    this.gunFlash.position.copy(this.gunMuzzle.position);
    this.gunFlash.visible = false;

    this.viewGun.add(body, stripe, barrel, tip, grip, scope, lens, this.gunMuzzle, this.gunFlash);
    this.viewGun.add(new THREE.PointLight(0xffffff, 0.6, 1.2));
    this.camera.add(this.viewGun);
    this.poseViewGun();
  }

  /** Rest pose plus a gentle idle sway and the kick after a shot. */
  private poseViewGun(): void {
    const sway = Math.sin(this.gunClock * 1.6) * 0.004;
    this.viewGun.position.set(0.2, -0.17 + sway + this.gunKick * 0.02, -0.44 + this.gunKick * 0.05);
    this.viewGun.rotation.set(0.04 + this.gunKick * 0.22, 0.14, 0);
    this.gunFlash.visible = this.gunKick > 0.45;
    if (this.gunFlash.visible) {
      this.gunFlash.scale.setScalar(0.6 + this.gunKick * 0.7);
      this.gunFlash.rotation.z = Math.random() * Math.PI * 2;
    }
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

  start(): void {
    this.clearBugs();
    this.phase = 'playing';
    this.elapsed = 0;
    this.spawnTimerMs = 600;
    this.spawnedCount = 0;
    this.score = 0;
    this.kills = 0;
    this.shots = 0;
    this.hits = 0;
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
    this.shots += 1;
    this.camera.updateMatrixWorld();
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    let target: ArBug | null = null;
    let targetDist = Infinity;
    const pos = new THREE.Vector3();
    for (const b of this.bugs) {
      b.root.getWorldPosition(pos);
      if (isShotHit(origin, dir, pos, KIND_INFO[b.kind].radius) && b.dist < targetDist) {
        target = b;
        targetDist = b.dist;
      }
    }

    const end = target ? target.root.getWorldPosition(new THREE.Vector3()) : dir.clone().multiplyScalar(8);
    this.showTracer(end);
    nativeBridge.haptic('shot');

    if (!target) {
      this.combo = 0;
      audioEngine.playGunshot(false, 0);
      this.callbacks.onShot(false);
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
      this.callbacks.onPopup({ text: target.kind === 'boss' ? 'King hit!' : 'Armour!', x: ndc.x, y: ndc.y, tone: 'armour' });
      this.emitHud();
      return;
    }

    this.combo += 1;
    const mult = computeComboMultiplier(this.combo);
    const points = KIND_INFO[target.kind].points * mult;
    this.score += points;
    this.kills += 1;
    if (target.kind === 'boss') this.bossDefeated = true;
    audioEngine.playGunshot(true, this.combo);
    nativeBridge.haptic('hit');
    const label =
      target.kind === 'boss' ? `King down! +${points}` : target.kind === 'singer' ? `Mic drop! +${points}` : `+${points}`;
    this.callbacks.onPopup({ text: label, x: ndc.x, y: ndc.y, tone: target.kind === 'normal' ? 'hit' : 'bonus' });
    this.removeBug(target);
    this.emitHud();
  }

  /** One simulation step (seconds). Public so tests can drive a round without a screen. */
  updateSimulation(dt: number): void {
    if (this.phase !== 'playing') return;
    this.elapsed += dt;
    this.wingClock += dt;

    const wave = arWaveAt(this.elapsed);
    this.spawnTimerMs -= dt * 1000;
    const regular = this.bugs.filter((b) => b.kind !== 'boss').length;
    if (this.spawnTimerMs <= 0 && regular < wave.maxAlive) {
      this.spawnBug(this.pickKind(wave.tankChance, wave.singerChance));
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

  private pickKind(tankChance: number, singerChance: number): ArKind {
    const r = Math.random();
    if (r < tankChance) return 'tank';
    if (r < tankChance + singerChance) return 'singer';
    return 'normal';
  }

  private spawnBug(kind: ArKind): void {
    const info = KIND_INFO[kind];
    const kit = createKitMosquito(kind, info.scale);
    const model = kit ?? buildFallbackMosquito(kind);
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

    // The first few, and the King, start in view; later ones come from all around the room.
    const inView = this.spawnedCount < 3 || kind === 'boss' || Math.random() < 0.45;
    const spread = inView ? THREE.MathUtils.degToRad(32) : Math.PI;
    const yaw = this.viewYaw() + (Math.random() * 2 - 1) * spread;
    const baseElev = kind === 'boss' ? 0.22 : -0.12 + Math.random() * 0.5;
    const bug: ArBug = {
      root: model.root,
      wingL: model.wingL,
      wingR: model.wingR,
      kind,
      hp: info.hp,
      yaw,
      elev: baseElev,
      baseElev,
      dist: kind === 'boss' ? 3.1 : 1.9 + Math.random() * 1.0,
      yawDrift: (Math.random() * 2 - 1) * (kind === 'boss' ? 0.18 : 0.35),
      bobPhase: Math.random() * Math.PI * 2,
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
    b.root.position.set(-Math.sin(b.yaw) * c * b.dist, Math.sin(b.elev) * b.dist, -Math.cos(b.yaw) * c * b.dist);
    b.root.lookAt(0, 0, 0);
    // While buzzing around, turn partly sideways so the body and wings show; face the player on a dive.
    if (!b.diving) b.root.rotateY(0.75 + Math.sin(b.bobPhase * 0.5) * 0.45);
    const flap = Math.sin(this.wingClock * 55 + b.bobPhase) * 0.6;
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
    this.callbacks.onPopup({ text: 'Bitten!', x: 0, y: -0.2, tone: 'bite' });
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
      bossHealth: boss ? boss.hp / KIND_INFO.boss.hp : null,
    });
  }
}
