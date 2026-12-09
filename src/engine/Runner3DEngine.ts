import * as THREE from 'three';
import { POWER_UP_META, getRunnerLevelConfig, type LevelConfig } from '../config/levels';
import { getStrings } from '../config/i18n';
import { getRunnerCharacter, type RunnerCharacterId } from '../config/profile';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { storage } from '../services/Storage';
import type { EngineCallbacks, GamePhase, StartRunOptions } from './GameEngine';
import {
  RANK_META,
  computeCampaignCoins,
  computeComboMultiplier,
  computeWinningRank,
} from './GameRules';

interface RunnerBug {
  mesh: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  kind: 'normal' | 'tank' | 'singer';
  isChaser: boolean;
  hp: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  bobPhase: number;
  knockedOut: boolean;
  koVelY: number;
  koVelZ: number;
  koLife: number;
}

interface RunnerPickup {
  mesh: THREE.Mesh;
  kind: 'coin' | 'battery';
  x: number;
  z: number;
}

interface RunnerObstacle {
  mesh: THREE.Group;
  x: number;
  z: number;
  halfW: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

/**
 * Three.js Third-Person Runner + Electric Bat Combat Engine.
 * Uncle sprints through midnight environments dodging hazards while chasing & swatting
 * incoming and back-chasing mosquitoes with an electrified neon racket.
 */
export class Runner3DEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 140);

  private rafId = 0;
  private suspended = true;
  private lastFrameAt = 0;
  private elapsedSec = 0;
  private hudSyncTimer = 0;
  private phase: GamePhase = 'menu';
  private mode: 'campaign' | 'endless' = 'campaign';
  private level: LevelConfig = getRunnerLevelConfig(1);
  private heroId: RunnerCharacterId = 'grandpa';

  // Player state
  private runnerGroup = new THREE.Group();
  private legL!: THREE.Mesh;
  private legR!: THREE.Mesh;
  private armL!: THREE.Mesh;
  private capeMesh: THREE.Mesh | null = null;
  private batPivot = new THREE.Group();
  private batGlowLight!: THREE.PointLight;
  private slashArcMesh!: THREE.Mesh;
  private targetRingMesh!: THREE.Mesh;

  private playerX = 0;
  private targetX = 0;
  private runSpeed = 14.5;
  private swingTimer = 0;
  private swingCooldown = 0;
  private shockwaveCharge = 35;
  private shockwaveExpand = 0;
  private hurtFlashTimer = 0;

  // Run stats
  private hearts = 4;
  private maxHearts = 4;
  private kills = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private totalSwings = 0;
  private hitSwings = 0;
  private scoreMultiplier = 1;
  private revivedUsed = false;

  // Spawners & entities
  private spawnBugTimer = 0.6;
  private spawnPropTimer = 1.4;
  private bugs: RunnerBug[] = [];
  private pickups: RunnerPickup[] = [];
  private obstacles: RunnerObstacle[] = [];
  private sparks: SparkParticle[] = [];
  private pillars: THREE.Group[] = [];
  private trackStripes: THREE.Mesh[] = [];
  private roadMesh!: THREE.Mesh;

  // Controls
  private keysHeld = { left: false, right: false };
  private pointerDown = false;
  private activePointerId: number | null = null;
  private downScreenX = 0;
  private downPlayerX = 0;
  private downTime = 0;
  private didDrag = false;

  // Shared materials/geometries for zero-leak 60fps pooling
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12);
  private batOrbGeo = new THREE.OctahedronGeometry(0.32, 1);
  private bugBodyGeo = new THREE.SphereGeometry(0.32, 12, 12);
  private bugEyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
  private bugWingGeo = new THREE.PlaneGeometry(0.55, 0.22);
  private stoolSeatGeo = new THREE.BoxGeometry(1.1, 0.22, 0.9);
  private stoolBaseGeo = new THREE.BoxGeometry(0.9, 0.6, 0.7);

  private bugMatNormal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });
  private bugMatSinger = new THREE.MeshStandardMaterial({ color: 0xd946ef, roughness: 0.45 });
  private bugMatTank = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  private bugEyeRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
  private bugEyeCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  private bugWingMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  private coinMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xb45309,
    emissiveIntensity: 0.9,
  });
  private batteryMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.9,
  });
  private stoolSeatMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 });
  private stoolBaseMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  private sparkMatBlue = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private sparkMatPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  private sparkMatGold = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.initRendererSafely();
    this.buildEnvironment();
    this.heroId = storage.getSelectedCharacter();
    this.buildRunnerHero(this.heroId);
    this.bindEvents();
    this.resize();
    this.lastFrameAt = performance.now();
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.pointerDown = false;
      this.activePointerId = null;
      this.keysHeld = { left: false, right: false };
    } else {
      this.resize();
      if (!this.rafId) {
        this.lastFrameAt = performance.now();
        this.rafId = requestAnimationFrame(this.loop);
      }
    }
  }

  private initRendererSafely(): void {
    try {
      const r = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: (window.devicePixelRatio || 1) <= 1.5,
        powerPreference: 'high-performance',
      });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer = r;
    } catch {
      this.renderer = null;
    }
  }

  private buildEnvironment(): void {
    this.scene.background = new THREE.Color(0x091024);
    this.scene.fog = new THREE.FogExp2(0x091024, 0.022);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.15);
    const dir = new THREE.DirectionalLight(0xfef3c7, 2.0);
    dir.position.set(6, 14, 8);
    this.scene.add(hemi, dir);

    // Moon in distance sky
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xffe58f })
    );
    moon.position.set(-14, 18, -75);
    this.scene.add(moon);

    // Corridor / Rooftop Floor
    this.roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 110),
      new THREE.MeshStandardMaterial({ color: 0x16203d, roughness: 0.85, metalness: 0.1 })
    );
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.set(0, 0, -40);
    this.scene.add(this.roadMesh);

    // Neon glowing side rails
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
    });
    for (const side of [-4.5, 4.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 110), railMat);
      rail.position.set(side, 0.08, -40);
      this.scene.add(rail);
    }

    // Repeating floor speed stripes
    const stripeGeo = new THREE.PlaneGeometry(0.26, 2.4);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(stripeGeo, stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.015, 6 - i * 8);
      this.trackStripes.push(s);
      this.scene.add(s);
    }

    // Repeating lamp / hostel pillars
    const postGeo = new THREE.BoxGeometry(0.34, 4.4, 0.34);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const bulbGeo = new THREE.SphereGeometry(0.24, 10, 10);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (let i = 0; i < 10; i++) {
      const z = -i * 10;
      for (const sx of [-4.8, 4.8]) {
        const g = new THREE.Group();
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 2.2;
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(sx < 0 ? 0.4 : -0.4, 4.2, 0);
        g.add(post, bulb);
        g.position.set(sx, 0, z);
        this.pillars.push(g);
        this.scene.add(g);
      }
    }
  }

  private buildRunnerHero(charId: RunnerCharacterId): void {
    this.scene.remove(this.runnerGroup);
    this.runnerGroup = new THREE.Group();
    this.capeMesh = null;

    const char = getRunnerCharacter(charId);
    const skinMat = new THREE.MeshStandardMaterial({ color: char.skinColor, roughness: 0.7 });
    const outfitMat = new THREE.MeshStandardMaterial({ color: char.outfitColor, roughness: 0.65 });
    const accentMat = new THREE.MeshStandardMaterial({ color: char.accentColor, roughness: 0.72 });
    const hairMat = new THREE.MeshStandardMaterial({ color: char.hairColor, roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });

    // Torso (wider skirt/kurti flare for lady, slightly shorter athletic scale for kid)
    const isKid = char.style === 'kid';
    if (isKid) {
      this.runnerGroup.scale.setScalar(0.86);
    } else {
      this.runnerGroup.scale.setScalar(1);
    }
    const torsoW = char.style === 'lady' ? 0.7 : 0.74;
    const torsoH = char.style === 'lady' ? 0.92 : 0.85;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(torsoW, torsoH, 0.44), outfitMat);
    torso.position.y = 1.15;
    this.runnerGroup.add(torso);

    if (char.style === 'lady') {
      const flare = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.5, 10), outfitMat);
      flare.position.y = 0.82;
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.48), accentMat);
      sash.position.y = 1.05;
      sash.rotation.z = 0.18;
      this.runnerGroup.add(flare, sash);
    } else if (char.style === 'hero' || char.style === 'ninja') {
      const cloak = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, char.style === 'hero' ? 1.02 : 0.78, 0.08),
        new THREE.MeshStandardMaterial({ color: char.accentColor, roughness: 0.55 })
      );
      cloak.position.set(0, 1.08, 0.28);
      cloak.rotation.x = 0.25;
      this.capeMesh = cloak;
      this.runnerGroup.add(cloak);
    }

    // Head + distinctive hair / cap / visor / mask
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), skinMat);
    head.position.y = 1.88;
    this.runnerGroup.add(head);

    if (char.style === 'grandpa') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
      hair.position.y = 1.94;
      const specs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.12), darkMat);
      specs.position.set(0, 1.9, -0.27);
      const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.08), hairMat);
      mustache.position.set(0, 1.77, -0.3);
      this.runnerGroup.add(hair, specs, mustache);
    } else if (char.style === 'kid') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), accentMat);
      dome.position.y = 1.94;
      // Backwards gamer cap brim facing camera (+Z)
      const backBrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.32), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      backBrim.position.set(0, 1.98, 0.24);
      this.runnerGroup.add(dome, backBrim);
    } else if (char.style === 'young') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hair.position.y = 1.95;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.34), accentMat);
      cap.position.set(0, 2.04, -0.18);
      this.runnerGroup.add(hair, cap);
    } else if (char.style === 'lady') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
      hair.position.y = 1.93;
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), hairMat);
      bun.position.set(0, 2.05, 0.28);
      const bindi = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2a55 }));
      bindi.position.set(0, 1.93, -0.32);
      this.runnerGroup.add(hair, bun, bindi);
    } else if (char.style === 'cyber') {
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 14, 12),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.7 })
      );
      helmet.position.y = 1.9;
      const neonVisor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.15, 0.16), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      neonVisor.position.set(0, 1.9, -0.28);
      this.runnerGroup.add(helmet, neonVisor);
    } else if (char.style === 'ninja') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 12), outfitMat);
      hood.position.y = 1.9;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.56), accentMat);
      band.position.y = 2.01;
      const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.12), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
      eyes.position.set(0, 1.91, -0.29);
      this.runnerGroup.add(hood, band, eyes);
    } else if (char.style === 'disco') {
      const afro = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), hairMat);
      afro.position.set(0, 2.04, 0.02);
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.13, 0.12),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      shades.position.set(0, 1.9, -0.28);
      this.runnerGroup.add(afro, shades);
    } else {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
      hair.position.y = 1.94;
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.13, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      visor.position.set(0, 1.91, -0.28);
      this.runnerGroup.add(hair, visor);
    }

    // Legs
    const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.24);
    this.legL = new THREE.Mesh(legGeo, accentMat);
    this.legL.position.set(-0.19, 0.36, 0);
    this.legR = new THREE.Mesh(legGeo, accentMat);
    this.legR.position.set(0.19, 0.36, 0);
    this.runnerGroup.add(this.legL, this.legR);

    // Left Arm
    this.armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), outfitMat);
    this.armL.position.set(-0.5, 1.2, 0);
    this.runnerGroup.add(this.armL);

    // Right Arm + Electric Mosquito Bat themed to hero!
    this.batPivot = new THREE.Group();
    this.batPivot.position.set(0.52, 1.25, -0.1);

    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.2), outfitMat);
    armR.position.set(0, -0.1, -0.18);
    armR.rotation.x = Math.PI * 0.35;
    this.batPivot.add(armR);

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.62, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0.05, -0.68);
    this.batPivot.add(handle);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.055, 8, 20),
      new THREE.MeshStandardMaterial({
        color: char.batColor,
        emissive: char.batColor,
        emissiveIntensity: 1.5,
      })
    );
    rim.scale.set(0.85, 1.15, 1);
    rim.rotation.x = Math.PI * 0.42;
    rim.position.set(0, 0.14, -1.25);
    this.batPivot.add(rim);

    const meshCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.38, 16),
      new THREE.MeshBasicMaterial({
        color: char.batColor,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    meshCore.scale.set(0.85, 1.15, 1);
    meshCore.rotation.x = Math.PI * 0.42;
    meshCore.position.set(0, 0.14, -1.25);
    this.batPivot.add(meshCore);

    this.batGlowLight = new THREE.PointLight(char.batColor, 1.6, 7);
    this.batGlowLight.position.set(0, 0.4, -1.2);
    this.batPivot.add(this.batGlowLight);

    this.runnerGroup.add(this.batPivot);

    // 360-degree Electric Swing Slash Ring attached to runner
    this.slashArcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.09, 8, 28, Math.PI * 1.45),
      new THREE.MeshBasicMaterial({ color: char.batColor, transparent: true, opacity: 0 })
    );
    this.slashArcMesh.rotation.x = Math.PI / 2;
    this.slashArcMesh.position.y = 1.25;
    this.runnerGroup.add(this.slashArcMesh);

    // Expanding Mega Shockwave Ring
    this.targetRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.15, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this.targetRingMesh.rotation.x = -Math.PI / 2;
    this.targetRingMesh.position.y = 0.06;
    this.runnerGroup.add(this.targetRingMesh);

    this.scene.add(this.runnerGroup);
  }

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || !this.pointerDown) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.pointerDown = false;
    this.activePointerId = null;
    if (this.phase !== 'playing' || this.suspended) return;
    if (!this.didDrag || performance.now() - this.downTime < 220) {
      this.swingElectricBat();
    }
  };

  private handlePointerCancel = (): void => {
    this.pointerDown = false;
    this.activePointerId = null;
  };

  private handleBlur = (): void => {
    this.pointerDown = false;
    this.activePointerId = null;
    this.keysHeld = { left: false, right: false };
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase !== 'playing' || this.suspended) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysHeld.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysHeld.right = true;
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      audioEngine.unlock();
      this.swingElectricBat();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysHeld.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysHeld.right = false;
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      audioEngine.unlock();
      this.pointerDown = true;
      this.activePointerId = e.pointerId;
      this.downScreenX = e.clientX;
      this.downPlayerX = this.targetX;
      this.downTime = performance.now();
      this.didDrag = false;
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.swingElectricBat();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      if (e.pointerType === 'mouse') {
        const rect = this.canvas.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        this.targetX = Math.max(-3.1, Math.min(3.1, nx * 3.2));
        return;
      }
      if (!this.pointerDown || (this.activePointerId !== null && e.pointerId !== this.activePointerId)) return;
      const dx = e.clientX - this.downScreenX;
      if (Math.abs(dx) > 10) this.didDrag = true;
      const rect = this.canvas.getBoundingClientRect();
      const deltaWorld = (dx / Math.max(1, rect.width)) * 7.2;
      this.targetX = Math.max(-3.1, Math.min(3.1, this.downPlayerX + deltaWorld));
    });

    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.renderer) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
  }

  startCampaignLevel(levelId: number, options?: StartRunOptions): void {
    this.mode = 'campaign';
    this.level = getRunnerLevelConfig(levelId);
    this.resetRun(options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  startEndlessMode(options?: StartRunOptions): void {
    this.mode = 'endless';
    this.level = {
      ...getRunnerLevelConfig(2),
      id: 99,
      name: '3D Endless Bat Blitz',
      playStyle: 'runner3d',
      targetKills: 999,
      speedMultiplier: 1.08,
    };
    this.resetRun(options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    audioEngine.stopBuzz();
    this.callbacks.onPhaseChange('paused');
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    this.callbacks.onPhaseChange('playing');
  }

  returnToMenu(): void {
    this.phase = 'menu';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    this.runnerGroup.visible = true;
    this.clearEntities();
    audioEngine.stopBuzz();
    this.callbacks.onPhaseChange('menu');
  }

  revive(extraHearts = 2): void {
    if (this.phase !== 'game_over') return;
    this.revivedUsed = true;
    this.hearts = Math.min(this.maxHearts, extraHearts);
    this.shockwaveCharge = 100;
    this.clearEntities();
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    audioEngine.playPowerUp('racket');
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  swingElectricBat(): void {
    if (this.phase !== 'playing' || this.swingCooldown > 0) return;
    this.swingCooldown = 0.25;
    this.swingTimer = 0.26;
    this.totalSwings += 1;
    this.batGlowLight.intensity = 6;
    nativeBridge.haptic('shot');

    const isMega = this.shockwaveCharge >= 100;
    if (isMega) {
      this.shockwaveCharge = 0;
      this.shockwaveExpand = 0.01;
      audioEngine.playElectricBatZap(this.combo, true);
    } else {
      audioEngine.playElectricBatZap(this.combo, false);
    }

    const hitRangeZMin = isMega ? -12 : -4.2;
    const hitRangeZMax = isMega ? 7 : 3.2;
    const hitRangeX = isMega ? 9 : 2.35;

    let hitAny = false;
    for (const b of this.bugs) {
      if (b.knockedOut) continue;
      if (b.z >= hitRangeZMin && b.z <= hitRangeZMax && Math.abs(b.x - this.playerX) <= hitRangeX) {
        hitAny = true;
        b.hp -= isMega ? 3 : 1;
        this.spawnSparks(b.x, b.y, b.z, b.kind === 'singer' ? 0xf472b6 : 0x38bdf8, 12);
        if (b.hp <= 0) {
          b.knockedOut = true;
          b.koVelY = 6.5;
          b.koVelZ = b.isChaser ? 9 : -14;
          b.koLife = 0.45;
          this.kills += 1;
          this.combo += 1;
          this.maxCombo = Math.max(this.maxCombo, this.combo);
          const mult = computeComboMultiplier(this.combo);
          const pts = (b.kind === 'singer' ? 250 : b.kind === 'tank' ? 200 : 120) * mult * this.scoreMultiplier;
          this.score += pts;
          if (!isMega) {
            this.shockwaveCharge = Math.min(100, this.shockwaveCharge + 16);
          }
          if (b.kind === 'singer') {
            storage.recordSpecialKill('singer');
            if (storage.getData().singersSilenced >= 5) {
              this.unlockBadge('singer_5');
            }
          }
          this.unlockBadge('first_swat');
          if (this.combo >= 8) {
            this.unlockBadge('combo_8');
          }
          if (this.combo % 5 === 0) {
            storage.addCoins(5);
            audioEngine.playMeme('memeYeLe', false, 4500, this.kills / Math.max(1, this.level.targetKills), 0);
          }
        }
      }
    }

    if (hitAny) {
      this.hitSwings += 1;
      nativeBridge.haptic('hit');
      this.emitHud();
      if (this.mode === 'campaign' && this.kills >= this.level.targetKills) {
        this.triggerWin();
      }
    } else {
      this.combo = 0;
    }
  }

  private resetRun(options?: StartRunOptions): void {
    this.clearEntities();
    const desiredHero = storage.getSelectedCharacter();
    if (desiredHero !== this.heroId) {
      this.heroId = desiredHero;
      this.buildRunnerHero(desiredHero);
    }
    this.maxHearts = this.level.maxHearts + (options?.extraHeart ? 1 : 0);
    this.hearts = this.maxHearts;
    this.kills = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalSwings = 0;
    this.hitSwings = 0;
    this.scoreMultiplier = options?.scoreMultiplier ?? 1;
    this.revivedUsed = false;
    this.playerX = 0;
    this.targetX = 0;
    this.keysHeld = { left: false, right: false };
    this.pointerDown = false;
    this.hurtFlashTimer = 0;
    this.swingCooldown = 0;
    this.swingTimer = 0;
    this.shockwaveExpand = 0;
    this.runnerGroup.visible = true;
    (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    (this.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    this.runSpeed = 14 + (this.level.speedMultiplier - 1) * 7;
    this.shockwaveCharge = options?.starterPowerUp === 'racket' ? 100 : 35;
    this.spawnBugTimer = 0.35;
    this.spawnPropTimer = 1.2;
    this.applyBiomeColors();

    // Seed initial ahead mosquitoes + 1 chaser right away so gameplay hooks instantly!
    this.spawnBug(false);
    this.spawnBug(false);
    this.spawnBug(true);
  }

  private applyBiomeColors(): void {
    const palette = [
      0x091024, 0x081a2c, 0x160a2e, 0x0b1f29, 0x220c1e, 0x0d1b36, 0x1e0e38, 0x0a1c26, 0x1d1130, 0x290c1a,
    ];
    const bgHex = palette[(Math.max(1, this.level.id) - 1) % palette.length];
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(bgHex);
    } else {
      this.scene.background = new THREE.Color(bgHex);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(bgHex);
    } else {
      this.scene.fog = new THREE.FogExp2(bgHex, 0.022);
    }
  }

  private clearEntities(): void {
    for (const b of this.bugs) this.scene.remove(b.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const o of this.obstacles) this.scene.remove(o.mesh);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.bugs = [];
    this.pickups = [];
    this.obstacles = [];
    this.sparks = [];
  }

  private spawnBug(isChaser: boolean): void {
    const g = new THREE.Group();
    const roll = Math.random();
    const kind: RunnerBug['kind'] = roll < 0.22 ? 'singer' : roll < 0.42 ? 'tank' : 'normal';
    const scale = kind === 'tank' ? 1.32 : kind === 'singer' ? 1.15 : 1.0;

    const body = new THREE.Mesh(
      this.bugBodyGeo,
      kind === 'singer' ? this.bugMatSinger : kind === 'tank' ? this.bugMatTank : this.bugMatNormal
    );
    body.scale.set(0.85 * scale, 0.85 * scale, 1.4 * scale);
    g.add(body);

    const eyeMat = kind === 'singer' ? this.bugEyeCyanMat : this.bugEyeRedMat;
    const eL = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eL.scale.setScalar(scale);
    eL.position.set(-0.14 * scale, 0.08 * scale, 0.34 * scale);
    const eR = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eR.scale.setScalar(scale);
    eR.position.set(0.14 * scale, 0.08 * scale, 0.34 * scale);
    g.add(eL, eR);

    const wingL = new THREE.Mesh(this.bugWingGeo, this.bugWingMat);
    wingL.scale.setScalar(scale);
    wingL.position.set(-0.36 * scale, 0.22 * scale, 0);
    const wingR = new THREE.Mesh(this.bugWingGeo, this.bugWingMat);
    wingR.scale.setScalar(scale);
    wingR.position.set(0.36 * scale, 0.22 * scale, 0);
    g.add(wingL, wingR);

    const x = (Math.random() - 0.5) * 5.6;
    const y = 1.25 + Math.random() * 0.55;
    const z = isChaser ? 4.2 + Math.random() * 1.4 : -38 - Math.random() * 10;
    g.position.set(x, y, z);
    if (isChaser) {
      g.rotation.y = Math.PI; // Facing Uncle from behind
    }
    this.scene.add(g);

    this.bugs.push({
      mesh: g,
      wingL,
      wingR,
      kind,
      isChaser,
      hp: kind === 'tank' ? 2 : 1,
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * 1.8,
      vz: isChaser ? -1.45 - Math.random() * 0.5 : this.runSpeed * (0.85 + Math.random() * 0.25),
      bobPhase: Math.random() * Math.PI * 2,
      knockedOut: false,
      koVelY: 0,
      koVelZ: 0,
      koLife: 0,
    });
  }

  private spawnProp(): void {
    const laneX = (Math.floor(Math.random() * 5) - 2) * 1.25;
    const roll = Math.random();
    if (roll < 0.48) {
      // Coin or Battery Orb
      const isBattery = Math.random() < 0.34;
      const mesh = new THREE.Mesh(
        isBattery ? this.batOrbGeo : this.coinGeo,
        isBattery ? this.batteryMat : this.coinMat
      );
      if (!isBattery) mesh.rotation.x = Math.PI / 2;
      mesh.position.set(laneX, 0.9, -46);
      this.scene.add(mesh);
      this.pickups.push({ mesh, kind: isBattery ? 'battery' : 'coin', x: laneX, z: -46 });
    } else {
      // Wooden Hostel Stool obstacle to steer around
      const g = new THREE.Group();
      const seat = new THREE.Mesh(this.stoolSeatGeo, this.stoolSeatMat);
      seat.position.y = 0.65;
      const base = new THREE.Mesh(this.stoolBaseGeo, this.stoolBaseMat);
      base.position.y = 0.3;
      g.add(seat, base);
      g.position.set(laneX, 0, -46);
      this.scene.add(g);
      this.obstacles.push({ mesh: g, x: laneX, z: -46, halfW: 0.62 });
    }
  }

  private spawnSparks(x: number, y: number, z: number, color: number, count: number): void {
    const mat =
      color === 0xf472b6 ? this.sparkMatPink : color === 0xfbbf24 ? this.sparkMatGold : this.sparkMatBlue;
    for (let i = 0; i < count; i++) {
      if (this.sparks.length > 60) {
        const old = this.sparks.shift();
        if (old) this.scene.remove(old.mesh);
      }
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 8,
        vy: 2 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 8,
        life: 0.42,
        maxLife: 0.42,
      });
    }
  }

  private loop = (now: number): void => {
    if (this.suspended) {
      this.rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameAt) / 1000));
    this.lastFrameAt = now;
    this.elapsedSec += dt;

    if (this.phase === 'playing') {
      this.updateSimulation(dt);
    }

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateSimulation(dt: number): void {
    // Steering & runner stride animation
    const keyDir = (this.keysHeld.right ? 1 : 0) - (this.keysHeld.left ? 1 : 0);
    if (keyDir !== 0) {
      this.targetX = Math.max(-3.1, Math.min(3.1, this.targetX + keyDir * 7.5 * dt));
    }
    const prevX = this.playerX;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 12);
    const lean = Math.max(-0.28, Math.min(0.28, -(this.playerX - prevX) * 2.5));

    this.runnerGroup.position.x = this.playerX;
    this.runnerGroup.rotation.z = lean;

    const stride = this.elapsedSec * 12;
    this.legL.rotation.x = Math.sin(stride) * 0.72;
    this.legR.rotation.x = -Math.sin(stride) * 0.72;
    this.armL.rotation.x = -Math.sin(stride) * 0.55;
    if (this.capeMesh) {
      this.capeMesh.rotation.x = 0.25 + Math.sin(stride * 1.4) * 0.14;
    }

    // Electric Bat swing & slash ring animation
    if (this.swingCooldown > 0) this.swingCooldown = Math.max(0, this.swingCooldown - dt);
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const p = 1 - this.swingTimer / 0.26;
      this.batPivot.rotation.y = -Math.PI * 0.65 + p * Math.PI * 1.45;
      this.batPivot.rotation.x = Math.sin(p * Math.PI) * 0.4;
      (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.9;
      this.slashArcMesh.rotation.z = p * Math.PI * 2;
    } else {
      this.batPivot.rotation.y = Math.sin(stride) * 0.12;
      this.batPivot.rotation.x = 0;
      this.batGlowLight.intensity = this.shockwaveCharge >= 100 ? 3.5 : 1.5;
      (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    if (this.shockwaveExpand > 0) {
      this.shockwaveExpand += dt * 18;
      this.targetRingMesh.scale.setScalar(this.shockwaveExpand);
      (this.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - this.shockwaveExpand / 11);
      if (this.shockwaveExpand > 11) {
        this.shockwaveExpand = 0;
        (this.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
      this.runnerGroup.visible = Math.floor(this.hurtFlashTimer * 18) % 2 === 0;
    } else {
      this.runnerGroup.visible = true;
    }

    // Camera chase
    const bob = Math.abs(Math.sin(stride)) * 0.08;
    this.camera.position.set(this.playerX * 0.55, 3.6 + bob, 5.9);
    this.camera.lookAt(this.playerX * 0.35, 1.35, -9);

    // Scroll floor stripes & pillars
    for (const s of this.trackStripes) {
      s.position.z += this.runSpeed * dt;
      if (s.position.z > 8) s.position.z -= 96;
    }
    for (const p of this.pillars) {
      p.position.z += this.runSpeed * dt;
      if (p.position.z > 10) p.position.z -= 100;
    }

    // Spawners
    this.spawnBugTimer -= dt;
    if (this.spawnBugTimer <= 0 && this.bugs.length < this.level.maxConcurrent) {
      this.spawnBugTimer = Math.max(0.45, (this.level.spawnIntervalMs / 1000) * 0.85);
      this.spawnBug(Math.random() < 0.32);
    }

    this.spawnPropTimer -= dt;
    if (this.spawnPropTimer <= 0) {
      this.spawnPropTimer = 1.05 + Math.random() * 0.85;
      this.spawnProp();
    }

    // Update Mosquitoes
    let chaserDanger = false;
    let singersActive = false;
    for (let i = this.bugs.length - 1; i >= 0; i--) {
      const b = this.bugs[i];
      b.bobPhase += dt * 10;
      b.wingL.rotation.z = Math.sin(this.elapsedSec * 48 + i) * 0.7;
      b.wingR.rotation.z = -Math.sin(this.elapsedSec * 48 + i) * 0.7;

      if (b.knockedOut) {
        b.koLife -= dt;
        b.mesh.position.y += b.koVelY * dt;
        b.mesh.position.z += b.koVelZ * dt;
        b.mesh.rotation.z += 16 * dt;
        if (b.koLife <= 0) {
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
        }
        continue;
      }

      if (b.kind === 'singer') singersActive = true;

      if (b.isChaser) {
        b.x += (this.playerX - b.x) * Math.min(1, dt * 1.4);
        b.z += b.vz * dt;
        if (b.z < 2.2 && b.z >= -0.2) chaserDanger = true;
        if (b.z <= 0.35 && b.z >= -0.4 && Math.abs(b.x - this.playerX) < 1.1) {
          this.takeDamage();
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
          continue;
        }
        if (b.z < -8) {
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
          continue;
        }
      } else {
        b.x += Math.sin(b.bobPhase * 0.6) * 2.2 * dt;
        b.z += b.vz * dt;
        if (b.z >= 0 && b.z <= 0.9 && Math.abs(b.x - this.playerX) < 0.95) {
          this.takeDamage();
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
          continue;
        }
        if (b.z > 7) {
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
          continue;
        }
      }

      b.mesh.position.set(b.x, b.y + Math.sin(b.bobPhase) * 0.16, b.z);
    }

    // Update Pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.z += this.runSpeed * dt;
      p.mesh.position.z = p.z;
      p.mesh.rotation.y += 4 * dt;
      if (Math.abs(p.z) < 0.95 && Math.abs(p.x - this.playerX) < 1.05) {
        if (p.kind === 'battery') {
          this.shockwaveCharge = Math.min(100, this.shockwaveCharge + 35);
          audioEngine.playPowerUp('racket');
          this.spawnSparks(p.x, 1.0, 0, 0x38bdf8, 8);
        } else {
          storage.addCoins(2);
          this.score += 50;
          audioEngine.playPowerUp('pillow');
          this.spawnSparks(p.x, 1.0, 0, 0xfbbf24, 6);
        }
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      if (p.z > 7) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // Update Obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.z += this.runSpeed * dt;
      o.mesh.position.z = o.z;
      if (Math.abs(o.z) < 0.7 && Math.abs(o.x - this.playerX) < o.halfW + 0.35 && this.hurtFlashTimer <= 0) {
        this.takeDamage();
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
        continue;
      }
      if (o.z > 7) {
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    // Update Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.vy -= 14 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.scale.setScalar(Math.max(0.01, s.life / s.maxLife));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }

    audioEngine.updateBuzz(this.bugs.length, chaserDanger ? 0.9 : 0.35, this.level.id >= 4);
    audioEngine.updateSinging(singersActive ? [0] : []);

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHud(chaserDanger);
    }
  }

  private takeDamage(): void {
    if (this.hurtFlashTimer > 0) return;
    this.hurtFlashTimer = 0.85;
    this.hearts = Math.max(0, this.hearts - 1);
    this.combo = 0;
    nativeBridge.haptic('hurt');
    audioEngine.playSleeperOuch();
    if (this.hearts <= 0) {
      this.triggerLose();
    } else if (this.hearts === 1) {
      audioEngine.playMeme('memeBachaLo', true);
    } else {
      audioEngine.playMeme('memeBaapRe', false, 4500, this.kills / Math.max(1, this.level.targetKills), 0);
    }
    this.emitHud();
  }

  private triggerWin(): void {
    this.phase = 'level_clear';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    this.runnerGroup.visible = true;
    audioEngine.stopBuzz();
    audioEngine.playLevelClear();
    nativeBridge.haptic('clear');
    const acc = this.totalSwings > 0 ? Math.min(100, Math.round((this.hitSwings / this.totalSwings) * 100)) : 100;
    if (acc >= 85) {
      this.unlockBadge('sharpshooter');
    }
    const heartRatio = this.hearts / this.maxHearts;
    const stars = heartRatio >= 0.75 ? 3 : heartRatio >= 0.45 ? 2 : 1;
    const rank = computeWinningRank(acc, Math.max(0, this.level.bulletBudget - this.totalSwings), this.level.bulletBudget, this.hearts, this.maxHearts);
    const coins = computeCampaignCoins(this.kills, stars, RANK_META[rank].bonusCoins);
    storage.recordRunnerWin(this.level.id, this.score, stars, this.kills, acc, rank);

    this.callbacks.onPhaseChange('level_clear', {
      mode: 'campaign',
      playStyle: 'runner3d',
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      kills: this.kills,
      remainingToWin: 0,
      maxCombo: this.maxCombo,
      accuracy: acc,
      stars,
      rank,
      rankTitle: RANK_META[rank].title,
      bulletsLeft: Math.max(0, this.level.bulletBudget - this.totalSwings),
      totalBullets: this.level.bulletBudget,
      coinsEarned: coins,
      revivedUsed: this.revivedUsed,
    });
  }

  private triggerLose(): void {
    this.phase = 'game_over';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    this.runnerGroup.visible = true;
    audioEngine.stopBuzz();
    audioEngine.playGameOverAlarm();
    const acc = this.totalSwings > 0 ? Math.min(100, Math.round((this.hitSwings / this.totalSwings) * 100)) : 0;
    const remaining = this.mode === 'campaign' ? Math.max(1, this.level.targetKills - this.kills) : 0;
    if (this.mode === 'endless') {
      storage.recordRunnerEndless(this.score, this.kills, acc);
    } else {
      storage.consumeStaminaOnLoss(this.level.id, acc);
    }
    this.callbacks.onPhaseChange('game_over', {
      mode: this.mode,
      playStyle: 'runner3d',
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      kills: this.kills,
      remainingToWin: remaining,
      maxCombo: this.maxCombo,
      accuracy: acc,
      stars: 0,
      loseReason: 'bites',
      coinsEarned: Math.max(5, Math.round(this.kills * 1.2)),
      revivedUsed: this.revivedUsed,
    });
  }

  private emitHud(chaserDanger = false): void {
    const t = getStrings(storage.getLang());
    const hint = chaserDanger
      ? '⚠️ CHASERS BEHIND YOU — TAP SWING BAT!'
      : this.shockwaveCharge >= 100
        ? '⚡ SHOCKWAVE READY! TAP TO BLAST ALL!'
        : t.nightTwists[this.level.id] ?? this.level.twistLabel;
    this.callbacks.onHudUpdate({
      mode: this.mode,
      playStyle: 'runner3d',
      shockwavePct: Math.round(this.shockwaveCharge),
      chaserAlert: chaserDanger,
      levelId: this.level.id,
      levelName: t.nightNames[this.level.id] ?? this.level.name,
      score: this.score,
      combo: this.combo,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      kills: this.kills,
      targetKills: this.level.targetKills,
      ammo: Math.round(this.shockwaveCharge / 17),
      maxAmmo: 6,
      bulletsRemaining: Math.max(0, this.level.bulletBudget - this.totalSwings),
      totalBullets: this.level.bulletBudget,
      reloadMs: 0,
      bossActive: false,
      bossHpRatio: 0,
      racketMs: this.shockwaveCharge >= 100 ? POWER_UP_META.racket.durationMs : 0,
      coilMs: 0,
      scoreMultiplier: this.scoreMultiplier,
      mechanicHint: hint,
    });
  }

  private unlockBadge(id: string): void {
    const unlocked = storage.unlockAchievement(id);
    if (unlocked) {
      this.callbacks.onAchievementUnlock?.(unlocked);
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    audioEngine.stopBuzz();
    this.clearEntities();
    this.renderer?.dispose();
  }
}
