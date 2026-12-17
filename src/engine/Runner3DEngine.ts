import * as THREE from 'three';
import { POWER_UP_META, getRunnerLevelConfig, type LevelConfig } from '../config/levels';
import { getStrings } from '../config/i18n';
import type { RunnerCharacterId } from '../config/profile';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { storage } from '../services/Storage';
import { telemetry } from '../services/Telemetry';
import type { EngineCallbacks, GamePhase, StartRunOptions } from './GameEngine';
import {
  RANK_META,
  computeCampaignCoins,
  computeComboMultiplier,
  computeWinningRank,
} from './GameRules';
import { RunnerHeroRig } from './RunnerHeroRig';
import { PostFX, applyNightEnvironment, qualityPixelRatio } from './PostFX';
import { RUNNER_CAM, shoulderCameraPose, smoothFactor } from './chaseCamera';
import { createRunnerWorldTextures, type RunnerWorldTextureSet } from './RunnerWorldTextures';
import { assetKit, createKitMosquito } from './AssetKit';
import { buildSkyDome, disposeSkyDome } from './SkyDome';
import { getRunnerWorldPreset, type RunnerWorldPreset } from '../config/runnerWorlds';

interface RunnerBug {
  mesh: THREE.Group;
  wingL: THREE.Object3D;
  wingR: THREE.Object3D;
  shieldRing?: THREE.Mesh;
  kind: 'normal' | 'tank' | 'singer' | 'boss';
  isChaser: boolean;
  hp: number;
  maxHp: number;
  hitRadius: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  bobPhase: number;
  attackTimer: number;
  knockedOut: boolean;
  koVelY: number;
  koVelZ: number;
  koLife: number;
}

interface PlasmaBolt {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface SonicRingHazard {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vz: number;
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
  /** Half the obstacle's length along the road (cows and autos are long). */
  halfD: number;
  jumpClearY: number;
  /** What the player hit, for the hint text. */
  kind?: 'cow' | 'auto_rickshaw' | 'barricade' | 'open_manhole';
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const MAX_CLIP_AMMO = 12;
const RELOAD_SEC = 0.28;

/**
 * Three.js Third-Person Runner, Plasma Blaster & Electric Bat Engine.
 * Features a 16-joint articulated hero rig, raycast 3D mosquito shooting,
 * jumpable road obstacles, electric bat chaser defense, boss fights, and procedural PBR night streets.
 */
export class Runner3DEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(RUNNER_CAM.fov, 16 / 9, 0.1, 160);
  /** Next run frame places the shoulder camera directly (after the menu showcase or a new run). */
  private camSnap = true;
  /** Bloom + film grade; switches itself off on slow phones. */
  private postFx: PostFX | null = null;
  private prewarmed = false;
  private raycaster = new THREE.Raycaster();
  private textures: RunnerWorldTextureSet | null = null;

  private rafId = 0;
  private suspended = true;
  private lastFrameAt = 0;
  private elapsedSec = 0;
  private hudSyncTimer = 0;
  private phase: GamePhase = 'menu';
  private mode: 'campaign' | 'endless' = 'campaign';
  private level: LevelConfig = getRunnerLevelConfig(1);
  private heroId: RunnerCharacterId = 'grandpa';
  private heroRig!: RunnerHeroRig;

  // Player kinematics & weapons state
  private playerX = 0;
  private targetX = 0;
  private jumpY = 0;
  private jumpVelY = 0;
  private runSpeed = 14.5;
  private swingTimer = 0;
  private swingCooldown = 0;
  private shootRecoil = 0;
  private shootCooldown = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private blasterAmmo = MAX_CLIP_AMMO;
  private bulletsRemaining = 23;
  private reloadTimer = 0;
  private shockwaveCharge = 35;
  private shockwaveExpand = 0;
  private hurtFlashTimer = 0;

  // Run progression stats
  private hearts = 4;
  private maxHearts = 4;
  private kills = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private totalAttacks = 0;
  private hitAttacks = 0;
  private scoreMultiplier = 1;
  private revivedUsed = false;
  private bossSpawned = false;
  private bossBug: RunnerBug | null = null;

  // Entities & pools
  private spawnBugTimer = 0.5;
  private spawnPropTimer = 1.2;
  private bugs: RunnerBug[] = [];
  private bolts: PlasmaBolt[] = [];
  private ringHazards: SonicRingHazard[] = [];
  private pickups: RunnerPickup[] = [];
  private obstacles: RunnerObstacle[] = [];
  private sparks: SparkParticle[] = [];
  private pillars: THREE.Group[] = [];
  private buildings: THREE.Group[] = [];
  private buildingMats: THREE.MeshStandardMaterial[] = [];
  private neonSigns: THREE.Mesh[] = [];
  private overheadArches: THREE.Group[] = [];
  private trees: THREE.Group[] = [];
  private roadsideProps: THREE.Object3D[] = [];
  private worldPreset: RunnerWorldPreset = getRunnerWorldPreset(1);
  private skyGroup: THREE.Group | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private curbstones: THREE.Mesh[] = [];
  private trackStripes: THREE.Mesh[] = [];
  private roadMat!: THREE.MeshStandardMaterial;
  private railMat!: THREE.MeshStandardMaterial;
  private weatherPoints!: THREE.Points;
  private weatherMode: 'none' | 'rain' | 'embers' = 'none';
  private lockRingMesh!: THREE.Mesh;
  private batStrikeRingMesh!: THREE.Mesh;
  private aimLaserLine!: THREE.Line;
  private lockedBug: RunnerBug | null = null;
  private batInRange = false;

  // Controls
  private keysHeld = { left: false, right: false };
  private pointerDown = false;
  private activePointerId: number | null = null;
  private downScreenX = 0;
  private downScreenY = 0;
  private downPlayerX = 0;
  private downTime = 0;
  private didDrag = false;
  private didSwipeJump = false;
  private mouseAimActive = false;
  private hoverNdc = new THREE.Vector2(0, 0.08);

  // Shared geometries & materials for 60 FPS zero-allocation pools
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 14);
  private batOrbGeo = new THREE.OctahedronGeometry(0.32, 1);
  private boltCoreGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8);
  private boltHaloGeo = new THREE.CylinderGeometry(0.14, 0.14, 1.05, 8);
  private sonicRingGeo = new THREE.TorusGeometry(0.55, 0.08, 8, 20);
  private bugBodyGeo = new THREE.SphereGeometry(0.32, 12, 12);
  private bugHeadGeo = new THREE.SphereGeometry(0.18, 10, 10);
  private bugProboscisGeo = new THREE.ConeGeometry(0.032, 0.36, 6);
  private bugEyeGeo = new THREE.SphereGeometry(0.075, 8, 8);
  private bugWingGeo = new THREE.PlaneGeometry(0.62, 0.24);
  private coneGeo = new THREE.ConeGeometry(0.36, 0.85, 12);
  private coneBaseGeo = new THREE.BoxGeometry(0.76, 0.1, 0.76);
  private stoolSeatGeo = new THREE.BoxGeometry(1.08, 0.18, 0.78);
  private stoolLegGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.62, 8);
  private crateGeo = new THREE.BoxGeometry(0.88, 0.78, 0.88);

  private bugMatNormal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42 });
  private bugMatSinger = new THREE.MeshStandardMaterial({ color: 0xd946ef, roughness: 0.38 });
  private bugMatTank = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.36, metalness: 0.35 });
  private bugMatBoss = new THREE.MeshStandardMaterial({
    color: 0xbe123c,
    emissive: 0x881337,
    emissiveIntensity: 0.65,
    roughness: 0.32,
  });
  private bugEyeRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
  private bugEyeCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  private bugEyeGoldMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  private bugWingMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.74,
    side: THREE.DoubleSide,
  });
  private boltCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private boltHaloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
  });
  private sonicRingMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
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
  private coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  private coneStripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  private darkSlateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
  private woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
  private crateMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.78 });
  private sparkMatBlue = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private sparkMatPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  private sparkMatGold = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  private sparkMatRed = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.boltCoreGeo.rotateX(Math.PI / 2);
    this.boltHaloGeo.rotateX(Math.PI / 2);

    this.initRendererSafely();
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
    try {
      this.textures = createRunnerWorldTextures(maxAniso);
    } catch {
      this.textures = null;
    }

    this.buildEnvironment();
    this.heroId = storage.getSelectedCharacter();
    this.buildRunnerHero(this.heroId);
    this.applyBiomeColors();
    void assetKit.load().then((ok) => {
      if (ok) this.applyBiomeColors(); // swap in Blender props once loaded
    });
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

  /** Syncs the 3D hero mesh live (even while browsing the menu showcase). */
  setHeroCharacter(charId: RunnerCharacterId): void {
    if (this.heroId !== charId || !this.heroRig) {
      this.heroId = charId;
      this.buildRunnerHero(charId);
    }
  }

  private initRendererSafely(): void {
    try {
      const r = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: (window.devicePixelRatio || 1) <= 1.5,
        powerPreference: 'high-performance',
      });
      r.setPixelRatio(qualityPixelRatio());
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.08;
      // Real-look lighting: the hero casts a shadow on the road, and metal/glass pick up night reflections.
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      applyNightEnvironment(r, this.scene, 0.4);
      this.renderer = r;
      this.postFx = new PostFX(r, this.scene, this.camera, 0.6);
    } catch {
      this.renderer = null;
    }
  }

  private buildEnvironment(): void {
    this.scene.background = new THREE.Color(0x091024);
    this.scene.fog = new THREE.FogExp2(0x091024, 0.017);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.25);
    const dir = new THREE.DirectionalLight(0xfef3c7, 2.2);
    dir.position.set(7, 16, 9);
    // Shadow only around the hero (who stays near x 0, z 0), so one small shadow map is enough.
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -6;
    dir.shadow.camera.right = 6;
    dir.shadow.camera.top = 6;
    dir.shadow.camera.bottom = -6;
    dir.shadow.camera.near = 4;
    dir.shadow.camera.far = 40;
    dir.shadow.bias = -0.0008;
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rim.position.set(-8, 6, -12);
    this.scene.add(hemi, dir, rim);
    this.hemiLight = hemi;
    this.keyLight = dir;
    this.rimLight = rim;

    // Night Starfield
    const starPositions = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 140;
      starPositions[i * 3 + 1] = 12 + Math.random() * 38;
      starPositions[i * 3 + 2] = -25 - Math.random() * 90;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.28, transparent: true, opacity: 0.78 })
    );
    this.scene.add(stars);

    // Halo Moon in Sky
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(4.4, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffeba8 })
    );
    moon.position.set(-16, 20, -82);
    this.scene.add(moon);
    if (this.textures?.glowMap) {
      const moonHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.textures.glowMap,
          color: 0xfef08a,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      moonHalo.scale.set(22, 22, 1);
      moonHalo.position.copy(moon.position);
      this.scene.add(moonHalo);
    }

    // Detailed Procedural Asphalt Road (8.6m wide, 120m deep)
    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures?.roadMap ?? null,
      roughness: 0.72,
      metalness: 0.08,
    });
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 120), this.roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -45);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Left & Right Raised Sidewalks
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures?.sidewalkMap ?? null,
      roughness: 0.85,
      metalness: 0.04,
    });
    for (const sx of [-6.35, 6.35]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.22, 120), sidewalkMat);
      walk.position.set(sx, 0.06, -45);
      this.scene.add(walk);
    }

    // Neon road guide strips + Alternating Painted Curbstones
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
    });
    for (const side of [-4.32, 4.32]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 120), this.railMat);
      rail.position.set(side, 0.04, -45);
      this.scene.add(rail);
    }

    const curbGeo = new THREE.BoxGeometry(0.28, 0.2, 2.6);
    const curbGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.6 });
    const curbDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
    for (let i = 0; i < 24; i++) {
      const z = 8 - i * 4.8;
      const mat = i % 2 === 0 ? curbGold : curbDark;
      for (const sx of [-4.48, 4.48]) {
        const c = new THREE.Mesh(curbGeo, mat);
        c.position.set(sx, 0.1, z);
        this.curbstones.push(c);
        this.scene.add(c);
      }
    }

    // Auxiliary ground center glow dashes for crisp speed perception
    const stripeGeo = new THREE.PlaneGeometry(0.2, 2.2);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(stripeGeo, stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.015, 6 - i * 9);
      this.trackStripes.push(s);
      this.scene.add(s);
    }

    // Curved Streetlamps with glowing heads & warm light pools on the asphalt
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.1, 8);
    const armGeo = new THREE.BoxGeometry(1.15, 0.1, 0.1);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 });
    const bulbGeo = new THREE.SphereGeometry(0.22, 10, 10);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe596 });
    const poolGeo = new THREE.PlaneGeometry(4.2, 4.2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: this.textures?.glowMap ?? null,
      color: 0xffd166,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const z = 2 - i * 14;
      for (const sx of [-4.9, 4.9]) {
        const g = new THREE.Group();
        const post = new THREE.Mesh(poleGeo, poleMat);
        post.position.y = 2.55;
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(sx < 0 ? 0.5 : -0.5, 5.05, 0);
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(sx < 0 ? 0.95 : -0.95, 4.92, 0);
        const pool = new THREE.Mesh(poolGeo, poolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(sx < 0 ? 1.45 : -1.45, 0.02, 0);
        g.add(post, arm, bulb, pool);
        g.position.set(sx, 0, z);
        this.pillars.push(g);
        this.scene.add(g);
      }
    }

    // Neighborhood Lit Buildings + Optional Neon Bazaar Billboards along Left & Right Edges
    const bMaps = this.textures?.buildingMaps ?? [];
    const neonColors = [0xf472b6, 0x22d3ee, 0xfacc15, 0xa78bfa];
    for (let i = 0; i < 10; i++) {
      const z = -i * 11;
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const sx = sideIdx === 0 ? -10.8 : 10.8;
        const bGroup = new THREE.Group();
        const bh = 9.5 + ((i * 7 + sideIdx * 3) % 5) * 1.4;
        const map = bMaps[(i + sideIdx) % Math.max(1, bMaps.length)] ?? null;
        const bMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.82 });
        this.buildingMats.push(bMat);
        const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, bh, 8.6), bMat);
        body.position.y = bh / 2;
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 10), this.darkSlateMat);
        tank.position.set(sx < 0 ? 0.9 : -0.9, bh + 0.65, 0);

        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 1.15, 3.6),
          new THREE.MeshBasicMaterial({ color: neonColors[(i + sideIdx) % neonColors.length] })
        );
        sign.position.set(sx < 0 ? 2.72 : -2.72, 3.3, 0);
        sign.visible = false;
        this.neonSigns.push(sign);

        bGroup.add(body, tank, sign);
        bGroup.position.set(sx, 0, z);
        this.buildings.push(bGroup);
        this.scene.add(bGroup);
      }
    }

    // Overhead Highway / Skybridge Arches (visible on Flyover, Voltage & Boss Finale levels)
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.55 });
    const archStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Group();
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 7.2, 0.55), archMat);
      postL.position.set(-5.1, 3.6, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 7.2, 0.55), archMat);
      postR.position.set(5.1, 3.6, 0);
      const span = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.55, 0.7), archMat);
      span.position.set(0, 7.1, 0);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.14, 0.76), archStripMat);
      glow.position.set(0, 6.78, 0);
      arch.add(postL, postR, span, glow);
      arch.position.set(0, 0, -14 - i * 36);
      arch.visible = false;
      this.overheadArches.push(arch);
      this.scene.add(arch);
    }

    // Dynamic Monsoon Rain / Boss Ember Particle Field
    const weatherCount = 200;
    const wPositions = new Float32Array(weatherCount * 3);
    for (let i = 0; i < weatherCount; i++) {
      wPositions[i * 3] = (Math.random() - 0.5) * 16;
      wPositions[i * 3 + 1] = 0.4 + Math.random() * 11;
      wPositions[i * 3 + 2] = 6 - Math.random() * 52;
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPositions, 3));
    this.weatherPoints = new THREE.Points(
      wGeo,
      new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.16, transparent: true, opacity: 0.72 })
    );
    this.weatherPoints.visible = false;
    this.scene.add(this.weatherPoints);

    // Roadside Street Trees between lamp posts
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 2.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const leafGeo = new THREE.DodecahedronGeometry(1.15, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.82 });
    for (let i = 0; i < 7; i++) {
      const z = -5 - i * 16;
      for (const sx of [-6.9, 6.9]) {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.1;
        const crownA = new THREE.Mesh(leafGeo, leafMat);
        crownA.position.y = 2.75;
        const crownB = new THREE.Mesh(leafGeo, leafMat);
        crownB.scale.setScalar(0.72);
        crownB.position.set(0.25, 3.65, 0.15);
        tree.add(trunk, crownA, crownB);
        tree.position.set(sx, 0, z);
        this.trees.push(tree);
        this.scene.add(tree);
      }
    }

    // 3D Target Lock Hologram Ring hovering on currently targeted mosquito
    this.lockRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.58, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.lockRingMesh.visible = false;
    this.scene.add(this.lockRingMesh);

    // Subtle ground ring showing close-range Electric Bat Strike Zone around hero
    this.batStrikeRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(2.35, 2.52, 36),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.2, side: THREE.DoubleSide })
    );
    this.batStrikeRingMesh.rotation.x = -Math.PI / 2;
    this.batStrikeRingMesh.position.y = 0.04;
    this.batStrikeRingMesh.visible = false;
    this.scene.add(this.batStrikeRingMesh);

    // Real-time Laser Sight Line from Hero Blaster Muzzle to Target
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1.3, 0),
      new THREE.Vector3(0, 1.4, -22),
    ]);
    this.aimLaserLine = new THREE.Line(
      laserGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    this.aimLaserLine.visible = false;
    this.aimLaserLine.frustumCulled = false;
    this.scene.add(this.aimLaserLine);
  }

  private buildRunnerHero(charId: RunnerCharacterId): void {
    if (this.heroRig) {
      this.scene.remove(this.heroRig.group);
    }
    this.heroRig = new RunnerHeroRig(charId);
    this.heroRig.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.castShadow = true;
    });
    this.scene.add(this.heroRig.group);
  }

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || !this.pointerDown) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.pointerDown = false;
    this.activePointerId = null;
    if (this.phase !== 'playing' || this.suspended) return;

    // Quick tap without drag or jump swipe fires the 3D Plasma Blaster right where tapped!
    if (!this.didDrag && !this.didSwipeJump && performance.now() - this.downTime < 260) {
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.shootBlasterAt(ndc.x, ndc.y);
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
    if ((e.code === 'ArrowUp' || e.code === 'KeyW') && !e.repeat) {
      e.preventDefault();
      audioEngine.unlock();
      this.jump();
    }
    if ((e.code === 'KeyJ' || e.code === 'KeyQ' || e.code === 'Enter') && !e.repeat) {
      e.preventDefault();
      audioEngine.unlock();
      this.shootBlasterAt();
    }
    if ((e.code === 'Space' || e.code === 'KeyE') && !e.repeat) {
      e.preventDefault();
      audioEngine.unlock();
      this.swingElectricBat();
    }
    if (e.code === 'KeyR' && !e.repeat) {
      this.manualReload();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysHeld.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysHeld.right = false;
  };

  private clientToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
  }

  private bindEvents(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.swingElectricBat();
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      audioEngine.unlock();
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.hoverNdc.copy(ndc);

      if (e.pointerType === 'mouse') {
        this.mouseAimActive = true;
        if (e.button === 0) {
          this.shootBlasterAt(ndc.x, ndc.y);
        } else if (e.button === 2) {
          this.swingElectricBat();
        }
        return;
      }

      this.mouseAimActive = false;
      this.pointerDown = true;
      this.activePointerId = e.pointerId;
      this.downScreenX = e.clientX;
      this.downScreenY = e.clientY;
      this.downPlayerX = this.targetX;
      this.downTime = performance.now();
      this.didDrag = false;
      this.didSwipeJump = false;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.hoverNdc.copy(ndc);

      // Mouse movement strictly aims the blaster cursor without pulling lanes sideways!
      if (e.pointerType === 'mouse') {
        this.mouseAimActive = true;
        return;
      }
      if (!this.pointerDown || (this.activePointerId !== null && e.pointerId !== this.activePointerId)) return;

      const dx = e.clientX - this.downScreenX;
      const dy = e.clientY - this.downScreenY;
      if (dy < -36 && !this.didSwipeJump && Math.abs(dy) > Math.abs(dx)) {
        this.didSwipeJump = true;
        this.jump();
      }
      if (Math.abs(dx) > 10) this.didDrag = true;
      const rect = this.canvas.getBoundingClientRect();
      const deltaWorld = (dx / Math.max(1, rect.width)) * 7.4;
      this.targetX = THREE.MathUtils.clamp(this.downPlayerX + deltaWorld, -3.2, 3.2);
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

  /**
   * Compiles this game's shaders (scene materials and the bloom/grade passes) ahead of time, while
   * the player is still on the menus, so the first seconds of the first level don't stutter.
   */
  prewarm(): void {
    if (!this.renderer || this.prewarmed) return;
    this.prewarmed = true;
    try {
      this.renderer.compile(this.scene, this.camera);
      if (this.postFx) this.postFx.render();
      else this.renderer.render(this.scene, this.camera);
    } catch {
      // Warm-up is only an optimisation.
    }
  }

  resize(): void {
    const dpr = qualityPixelRatio();
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.renderer) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.postFx?.setSize(w, h, dpr);
    }
  }

  startCampaignLevel(levelId: number, options?: StartRunOptions): void {
    this.mode = 'campaign';
    this.level = getRunnerLevelConfig(levelId);
    this.resetRun(options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    telemetry.log('level_start', { game: 'runner', mode: 'campaign', levelId: this.level.id });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 48, locked: false, visible: true });
  }

  startEndlessMode(options?: StartRunOptions): void {
    this.mode = 'endless';
    this.level = {
      ...getRunnerLevelConfig(2),
      id: 99,
      name: '3D Endless Run & Shoot',
      playStyle: 'runner3d',
      targetKills: 999,
      speedMultiplier: 1.08,
    };
    this.resetRun(options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    telemetry.log('level_start', { game: 'runner', mode: 'endless', levelId: 99 });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 48, locked: false, visible: true });
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    this.lockRingMesh.visible = false;
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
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
    this.heroRig.group.visible = true;
    this.lockRingMesh.visible = false;
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    this.clearEntities();
    audioEngine.stopBuzz();
    this.callbacks.onPhaseChange('menu');
  }

  revive(extraHearts = 2): void {
    if (this.phase !== 'game_over') return;
    this.revivedUsed = true;
    // Refund the stamina spent on this run when player watches the Revive Ad
    if (this.mode === 'campaign') storage.refundStaminaBolt();
    this.hearts = Math.min(this.maxHearts, extraHearts);
    this.shockwaveCharge = 100;
    this.bulletsRemaining += 10;
    this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
    this.reloadTimer = 0;
    this.clearEntities();
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    audioEngine.playPowerUp('racket');
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  jump(): void {
    if (this.phase !== 'playing' || this.jumpY > 0.04) return;
    this.jumpVelY = 11.4;
    nativeBridge.haptic('ui');
    audioEngine.playUiClick();
  }

  manualReload(): void {
    if (this.phase !== 'playing' || this.reloadTimer > 0) return;
    if (this.mode === 'campaign' && this.bulletsRemaining <= this.blasterAmmo) return;
    if (this.blasterAmmo >= MAX_CLIP_AMMO) return;
    this.reloadTimer = RELOAD_SEC;
    audioEngine.playReloadClick(false);
    this.emitHud();
  }

  /**
   * Fires a 3D Plasma Bolt toward a specific screen NDC point (tap/click)
   * or auto-locks the highest-priority mosquito ahead when called without coordinates (keyboard/HUD button).
   */
  shootBlasterAt(ndcX?: number, ndcY?: number): void {
    if (this.phase !== 'playing' || this.shootCooldown > 0) return;

    if (this.mode === 'campaign' && this.bulletsRemaining <= 0) {
      audioEngine.playReloadClick(false);
      this.emitHud();
      return;
    }

    if (this.reloadTimer > 0) {
      audioEngine.playReloadClick(false);
      return;
    }
    if (this.blasterAmmo <= 0) {
      this.reloadTimer = RELOAD_SEC;
      audioEngine.playReloadClick(false);
      this.emitHud();
      return;
    }

    this.shootCooldown = 0.14;
    this.shootRecoil = 1.0;
    this.totalAttacks += 1;
    this.blasterAmmo -= 1;
    if (this.mode === 'campaign') {
      this.bulletsRemaining = Math.max(0, this.bulletsRemaining - 1);
    }
    if (this.blasterAmmo <= 0 && (this.mode === 'endless' || this.bulletsRemaining > 0)) {
      this.reloadTimer = RELOAD_SEC;
    }

    const aimNdc = new THREE.Vector2();
    if (ndcX !== undefined && ndcY !== undefined) {
      aimNdc.set(ndcX, ndcY);
    } else {
      this.getActiveAimNdc(aimNdc);
    }
    const target = this.pickMosquitoAtNdc(aimNdc.x, aimNdc.y);
    nativeBridge.haptic('shot');
    audioEngine.playGunshot(Boolean(target), this.combo, this.shockwaveCharge >= 100);

    const muzzleWorld = new THREE.Vector3();
    this.heroRig.getMuzzleWorldPosition(muzzleWorld);

    const dir = new THREE.Vector3();
    if (target) {
      const bobY = target.y + Math.sin(target.bobPhase) * 0.14;
      const aimPt = new THREE.Vector3(target.x, bobY, target.z);
      dir.subVectors(aimPt, muzzleWorld).normalize();
    } else {
      this.raycaster.setFromCamera(aimNdc, this.camera);
      const farPt = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 42);
      farPt.y = Math.max(0.65, farPt.y);
      dir.subVectors(farPt, muzzleWorld).normalize();
    }

    // Update hero upper-left arm aim angles cleanly toward the shot direction
    this.aimYaw = THREE.MathUtils.clamp(-Math.atan2(dir.x, -dir.z), -0.75, 0.75);
    this.aimPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -0.5, 0.7)) * 0.85, -0.35, 0.65);

    const boltGroup = new THREE.Group();
    const skinId = storage.getData().equippedSkin;
    const core = new THREE.Mesh(this.boltCoreGeo, this.boltCoreMat);
    const halo = new THREE.Mesh(this.boltHaloGeo, this.boltHaloMat);
    if (skinId === 'chappal') {
      core.scale.set(2.4, 0.72, 1.35);
      halo.scale.set(2.2, 0.78, 1.4);
      (this.boltCoreMat as THREE.MeshBasicMaterial).color.setHex(0xfb7185);
    } else if (skinId === 'belan') {
      core.scale.set(1.85, 1.15, 1.85);
      halo.scale.set(1.65, 1.2, 1.65);
      (this.boltCoreMat as THREE.MeshBasicMaterial).color.setHex(0xd97706);
    } else if (skinId === 'diya') {
      (this.boltCoreMat as THREE.MeshBasicMaterial).color.setHex(0xc084fc);
    } else {
      (this.boltCoreMat as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
    }
    boltGroup.add(core, halo);
    boltGroup.position.copy(muzzleWorld);
    boltGroup.lookAt(muzzleWorld.clone().add(dir));
    this.scene.add(boltGroup);

    this.bolts.push({
      mesh: boltGroup,
      pos: muzzleWorld.clone(),
      vel: dir.multiplyScalar(95),
      life: 0.95,
    });
    this.emitHud();
  }

  private getActiveAimNdc(out: THREE.Vector2): THREE.Vector2 {
    if (this.mouseAimActive) {
      return out.copy(this.hoverNdc);
    }
    // On touch / keyboard without mouse hover, aim strictly straight ahead along the runner's lane
    const forwardSight = new THREE.Vector3(this.playerX, 1.5 + this.jumpY, -24).project(this.camera);
    return out.set(
      THREE.MathUtils.clamp(forwardSight.x, -0.85, 0.85),
      THREE.MathUtils.clamp(forwardSight.y, -0.5, 0.6)
    );
  }

  private pickMosquitoAtNdc(ndcX: number, ndcY: number): RunnerBug | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;
    let best: RunnerBug | null = null;
    let bestDistCam = Infinity;
    const bugCenter = new THREE.Vector3();
    const toBug = new THREE.Vector3();
    const proj = new THREE.Vector3();

    for (const b of this.bugs) {
      if (b.knockedOut || b.z > 3.5) continue;
      const bobY = b.y + Math.sin(b.bobPhase) * 0.14;
      bugCenter.set(b.x, bobY, b.z);
      toBug.subVectors(bugCenter, ray.origin);
      if (toBug.dot(ray.direction) <= 0) continue;

      // Exact 3D ray-to-sphere intersection around the mosquito's real body & wings (no auto-magnet!)
      const exactRadius = b.kind === 'boss' ? b.hitRadius * 0.92 : b.hitRadius * 0.86;
      const perpDistSq = ray.distanceSqToPoint(bugCenter);
      if (perpDistSq > exactRadius * exactRadius) continue;

      proj.copy(bugCenter).project(this.camera);
      if (proj.z < -1 || proj.z > 1) continue;
      const distScreen = Math.hypot(proj.x - ndcX, proj.y - ndcY);
      const maxNdc = b.kind === 'boss' ? 0.14 : 0.085;
      if (distScreen > maxNdc) continue;

      const camDist = toBug.length();
      if (camDist < bestDistCam) {
        bestDistCam = camDist;
        best = b;
      }
    }
    return best;
  }

  swingElectricBat(): void {
    if (this.phase !== 'playing' || this.swingCooldown > 0) return;
    this.swingCooldown = 0.25;
    this.swingTimer = 0.36;
    this.totalAttacks += 1;
    nativeBridge.haptic('shot');
    this.spawnSparks(this.playerX, 1.3 + this.jumpY, -1.0, 0x38bdf8, 7);

    const isMega = this.shockwaveCharge >= 100;
    if (isMega) {
      this.shockwaveCharge = 0;
      this.blasterAmmo = MAX_CLIP_AMMO;
      this.reloadTimer = 0;
      this.shockwaveExpand = 0.01;
      audioEngine.playElectricBatZap(this.combo, true);
    } else {
      audioEngine.playElectricBatZap(this.combo, false);
    }

    const hitRangeZMin = isMega ? -26 : -6.5;
    const hitRangeZMax = isMega ? 6 : 2.6;
    const hitRangeX = isMega ? 10 : 3.35;

    let hitAny = false;
    for (const b of this.bugs) {
      if (b.knockedOut) continue;
      if (b.z >= hitRangeZMin && b.z <= hitRangeZMax && Math.abs(b.x - this.playerX) <= hitRangeX) {
        hitAny = true;
        this.damageBug(b, isMega ? 5 : 2, !isMega, 28);
      }
    }

    // Tactical Electric Bat Parry: Smash incoming Boss Sonic Rings cleanly!
    for (let i = this.ringHazards.length - 1; i >= 0; i--) {
      const r = this.ringHazards[i];
      if (r.z >= hitRangeZMin && r.z <= hitRangeZMax && Math.abs(r.x - this.playerX) <= hitRangeX) {
        hitAny = true;
        this.score += 120 * this.scoreMultiplier;
        if (!isMega) {
          this.shockwaveCharge = Math.min(100, this.shockwaveCharge + 25);
        }
        this.spawnSparks(r.x, r.y, r.z, 0xfde047, 10);
        this.scene.remove(r.mesh);
        this.ringHazards.splice(i, 1);
      }
    }

    if (hitAny) {
      this.hitAttacks += 1;
      nativeBridge.haptic('hit');
      this.emitHud();
      if (this.mode === 'campaign' && this.kills >= this.level.targetKills && !this.bossBug) {
        this.triggerWin();
      }
    } else if (!isMega) {
      this.combo = 0;
    }
  }

  private damageBug(b: RunnerBug, dmg: number, grantCharge: boolean, killChargeGain = 12): void {
    b.hp -= dmg;
    const sparkColor =
      b.kind === 'boss' ? 0xfb7185 : b.kind === 'singer' ? 0xf472b6 : b.kind === 'tank' ? 0xfbbf24 : 0x38bdf8;
    this.spawnSparks(b.x, b.y, b.z, sparkColor, b.kind === 'boss' ? 16 : 11);

    if (b.hp > 0) {
      // Cracking tank armor ring gives unmistakable hit feedback!
      if (b.shieldRing && b.hp <= 1) {
        b.shieldRing.visible = false;
      }
      audioEngine.playUiClick();
      return;
    }

    b.knockedOut = true;
    b.koVelY = -6.5;
    b.koVelZ = 0;
    b.koLife = 0.22;
    this.kills += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    const mult = computeComboMultiplier(this.combo);
    const basePts =
      b.kind === 'boss' ? 800 : b.kind === 'singer' ? 280 : b.kind === 'tank' ? 210 : 130;
    this.score += basePts * mult * this.scoreMultiplier;

    if (grantCharge) {
      const bonusCharge = storage.getData().equippedSkin === 'diya' ? 16 : killChargeGain;
      this.shockwaveCharge = Math.min(100, this.shockwaveCharge + (b.kind === 'boss' ? 40 : bonusCharge));
    }

    if (b.kind === 'boss') {
      this.bossBug = null;
      storage.recordSpecialKill('boss');
      this.unlockBadge('night_king');
      audioEngine.playMeme('memeYeLe', true);
    } else if (b.kind === 'singer') {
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

  private resetRun(options?: StartRunOptions): void {
    this.camSnap = true;
    this.postFx?.rewatch();
    this.clearEntities();
    this.setHeroCharacter(storage.getSelectedCharacter());
    this.maxHearts = this.level.maxHearts + (options?.extraHeart ? 1 : 0);
    this.hearts = this.maxHearts;
    this.kills = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalAttacks = 0;
    this.hitAttacks = 0;
    this.scoreMultiplier = options?.scoreMultiplier ?? 1;
    this.revivedUsed = false;
    this.bossSpawned = false;
    this.bossBug = null;
    this.playerX = 0;
    this.targetX = 0;
    this.jumpY = 0;
    this.jumpVelY = 0;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.shootRecoil = 0;
    this.shootCooldown = 0;
    this.bulletsRemaining = this.mode === 'endless' ? 999 : this.level.bulletBudget;
    this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
    this.reloadTimer = 0;
    this.keysHeld = { left: false, right: false };
    this.pointerDown = false;
    this.hurtFlashTimer = 0;
    this.swingCooldown = 0;
    this.swingTimer = 0;
    this.shockwaveExpand = 0;
    this.heroRig.group.visible = true;
    (this.heroRig.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    this.runSpeed = 14 + (this.level.speedMultiplier - 1) * 7;
    this.shockwaveCharge = options?.starterPowerUp === 'racket' ? 100 : 35;
    this.spawnBugTimer = 0.35;
    this.spawnPropTimer = 1.25;
    this.applyBiomeColors();

    // Seed initial downrange targets ahead on the road so shooting begins right away!
    this.spawnBug();
    this.spawnBug();
    this.spawnBug();
  }

  /** Shows the world for a run level in the menu (no-op during a run). */
  previewLevel(levelId: number): void {
    if (this.phase !== 'menu') return;
    this.level = getRunnerLevelConfig(levelId);
    this.applyBiomeColors();
  }

  /** Dresses the street for the current level's setting (gully, monsoon, bazaar, blood moon). */
  private applyBiomeColors(): void {
    const preset = getRunnerWorldPreset(Math.max(1, this.level.id));
    this.worldPreset = preset;

    this.scene.background = new THREE.Color(preset.skyHex);
    this.scene.fog = new THREE.FogExp2(preset.fogHex, preset.fogDensity);
    if (this.hemiLight) {
      this.hemiLight.color.setHex(preset.hemiSkyHex);
      this.hemiLight.groundColor.setHex(preset.hemiGroundHex);
      this.hemiLight.intensity = preset.hemiIntensity;
    }
    if (this.keyLight) {
      this.keyLight.color.setHex(preset.keyHex);
      this.keyLight.intensity = preset.keyIntensity;
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(preset.rimHex);
      this.rimLight.intensity = preset.rimIntensity;
    }

    if (this.skyGroup) {
      this.scene.remove(this.skyGroup);
      disposeSkyDome(this.skyGroup);
    }
    this.skyGroup = buildSkyDome({
      skyHex: preset.skyHex,
      fogHex: preset.fogHex,
      radius: 140,
      moonHex: preset.moonHex,
      moonSize: preset.moonSize,
      moonHeight: preset.moonHeight,
    });
    this.scene.add(this.skyGroup);

    // 1. Road surface: glossy wet asphalt in the monsoon, dry tarmac otherwise
    this.roadMat.roughness = preset.wetRoad ? 0.24 : 0.72;
    this.roadMat.metalness = preset.wetRoad ? 0.36 : 0.08;

    // 2. Kerb guide strips in the setting's colour
    this.railMat.color.setHex(preset.railHex);
    this.railMat.emissive.setHex(preset.railHex);

    // 3. Building facades and skyline height
    const bMaps = this.textures?.buildingMaps ?? [];
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].scale.y = preset.skylineScale;
      const mat = this.buildingMats[i];
      if (mat && bMaps[preset.facade]) {
        mat.map = bMaps[preset.facade];
        mat.needsUpdate = true;
      }
    }

    // 4. Neon shop signs and overhead flyover arches
    for (const sign of this.neonSigns) sign.visible = preset.neonSigns;
    for (const arch of this.overheadArches) arch.visible = preset.overheadArches;

    // 5. Weather particles
    this.weatherMode = preset.weather;
    this.weatherPoints.visible = this.weatherMode !== 'none';
    const wMat = this.weatherPoints.material as THREE.PointsMaterial;
    if (this.weatherMode === 'rain') {
      wMat.color.setHex(0x7dd3fc);
      wMat.size = 0.16;
      wMat.opacity = 0.72;
    } else if (this.weatherMode === 'embers') {
      wMat.color.setHex(0xfbbf24);
      wMat.size = 0.22;
      wMat.opacity = 0.85;
    }

    // 6. Roadside props from the Blender kit along both pavements
    this.buildRoadsideProps(preset);
  }

  private buildRoadsideProps(preset: RunnerWorldPreset): void {
    for (const p of this.roadsideProps) this.scene.remove(p);
    this.roadsideProps = [];
    if (!assetKit.isReady()) return;
    for (let i = 0; i < 7; i++) {
      const z = -13 - i * 16;
      for (const side of [-1, 1]) {
        const name = preset.roadside[(i * 2 + (side > 0 ? 1 : 0)) % preset.roadside.length];
        const prop = assetKit.clone(name);
        if (!prop) continue;
        // Autos park along the kerb; everything else faces the road.
        prop.rotation.y = name === 'auto_rickshaw' ? (side > 0 ? 0 : Math.PI) : side > 0 ? -Math.PI / 2 : Math.PI / 2;
        prop.position.set(side * (name === 'auto_rickshaw' ? 5.3 : 5.6), 0.17, z);
        this.scene.add(prop);
        this.roadsideProps.push(prop);
      }
    }
  }

  private clearEntities(): void {
    for (const b of this.bugs) this.scene.remove(b.mesh);
    for (const p of this.bolts) this.scene.remove(p.mesh);
    for (const r of this.ringHazards) this.scene.remove(r.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const o of this.obstacles) this.scene.remove(o.mesh);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.bugs = [];
    this.bolts = [];
    this.ringHazards = [];
    this.pickups = [];
    this.obstacles = [];
    this.sparks = [];
    this.bossBug = null;
    this.lockedBug = null;
  }

  private spawnBug(forceBoss = false): void {
    const g = new THREE.Group();
    const kind: RunnerBug['kind'] = forceBoss
      ? 'boss'
      : (() => {
        const roll = Math.random();
        return roll < 0.22 ? 'singer' : roll < 0.42 ? 'tank' : 'normal';
      })();
    const scale = kind === 'boss' ? 2.25 : kind === 'tank' ? 1.35 : kind === 'singer' ? 1.15 : 1.0;

    const bodyMat =
      kind === 'boss'
        ? this.bugMatBoss
        : kind === 'singer'
          ? this.bugMatSinger
          : kind === 'tank'
            ? this.bugMatTank
            : this.bugMatNormal;

    const kitBug = createKitMosquito(kind, scale, this.bugEyeGoldMat);
    if (kitBug) g.add(kitBug.root);
    const abdomen = new THREE.Mesh(this.bugBodyGeo, bodyMat);
    abdomen.scale.set(0.75 * scale, 0.72 * scale, 1.55 * scale);
    g.add(abdomen);

    const head = new THREE.Mesh(this.bugHeadGeo, bodyMat);
    head.scale.setScalar(scale);
    head.position.set(0, 0.06 * scale, 0.42 * scale);
    const proboscis = new THREE.Mesh(this.bugProboscisGeo, this.darkSlateMat);
    proboscis.scale.setScalar(scale);
    proboscis.rotation.x = Math.PI * 0.56;
    proboscis.position.set(0, -0.02 * scale, 0.68 * scale);
    g.add(head, proboscis);

    const eyeMat =
      kind === 'boss' ? this.bugEyeGoldMat : kind === 'singer' ? this.bugEyeCyanMat : this.bugEyeRedMat;
    const eL = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eL.scale.setScalar(scale);
    eL.position.set(-0.11 * scale, 0.11 * scale, 0.52 * scale);
    const eR = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eR.scale.setScalar(scale);
    eR.position.set(0.11 * scale, 0.11 * scale, 0.52 * scale);
    g.add(eL, eR);

    let shieldRing: THREE.Mesh | undefined;
    if (kind === 'boss') {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 6, 14), this.bugEyeGoldMat);
      crown.rotation.x = Math.PI / 2;
      crown.position.set(0, 0.48, 0.42);
      g.add(crown);
    } else if (kind === 'tank') {
      shieldRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 6, 18), this.bugEyeGoldMat);
      g.add(shieldRing);
    }

    const wingL = new THREE.Mesh(this.bugWingGeo, this.bugWingMat);
    wingL.scale.setScalar(scale);
    wingL.position.set(-0.4 * scale, 0.24 * scale, 0);
    const wingR = new THREE.Mesh(this.bugWingGeo, this.bugWingMat);
    wingR.scale.setScalar(scale);
    wingR.position.set(0.4 * scale, 0.24 * scale, 0);
    g.add(wingL, wingR);
    if (kitBug) {
      g.remove(abdomen, head, proboscis, eL, eR, wingL, wingR); // Blender mosquito replaces the built-in one
    }

    const x = kind === 'boss' ? 0 : (Math.random() - 0.5) * 5.6;
    const y = kind === 'boss' ? 2.15 : 1.25 + Math.random() * 0.7;
    const z = kind === 'boss' ? -18 : -36 - Math.random() * 14;
    g.position.set(x, y, z);
    this.scene.add(g);

    const hp = kind === 'boss' ? 8 : kind === 'tank' ? 2 : 1;
    const bug: RunnerBug = {
      mesh: g,
      wingL: kitBug?.wingL ?? wingL,
      wingR: kitBug?.wingR ?? wingR,
      shieldRing,
      kind,
      isChaser: false,
      hp,
      maxHp: hp,
      hitRadius: kind === 'boss' ? 1.55 : 0.82 * scale,
      x,
      y,
      z,
      vx: kind === 'boss' ? 2.6 : (Math.random() - 0.5) * 1.6,
      vz: kind === 'boss' ? 0 : this.runSpeed * (0.76 + Math.random() * 0.22),
      bobPhase: Math.random() * Math.PI * 2,
      attackTimer: 1.6,
      knockedOut: false,
      koVelY: 0,
      koVelZ: 0,
      koLife: 0,
    };
    this.bugs.push(bug);
    if (kind === 'boss') {
      this.bossBug = bug;
    }
  }

  private spawnProp(): void {
    const laneX = (Math.floor(Math.random() * 5) - 2) * 1.3;
    const roll = Math.random();
    if (roll < 0.45) {
      const isBattery = Math.random() < 0.36;
      const mesh = new THREE.Mesh(
        isBattery ? this.batOrbGeo : this.coinGeo,
        isBattery ? this.batteryMat : this.coinMat
      );
      if (!isBattery) mesh.rotation.x = Math.PI / 2;
      mesh.position.set(laneX, 0.95, -52);
      this.scene.add(mesh);
      this.pickups.push({ mesh, kind: isBattery ? 'battery' : 'coin', x: laneX, z: -52 });
      return;
    }

    // Street obstacles from the Blender kit: jump barricades and open drains, switch lanes around cows and autos.
    if (assetKit.isReady()) {
      const pool = this.worldPreset.obstacles;
      const kind = pool[Math.floor(Math.random() * pool.length)];
      const spec = {
        cow: { halfW: 0.42, halfD: 1.05, jumpClearY: 99 },
        auto_rickshaw: { halfW: 0.72, halfD: 1.35, jumpClearY: 99 },
        barricade: { halfW: 0.62, halfD: 0.4, jumpClearY: 0.7 },
        open_manhole: { halfW: 0.5, halfD: 0.55, jumpClearY: 0.3 },
      }[kind];
      const prop = assetKit.clone(kind);
      if (prop) {
        // Cows wander either way; autos come at you head-on.
        prop.rotation.y = kind === 'cow' ? (Math.random() < 0.5 ? 0 : Math.PI) : kind === 'auto_rickshaw' ? Math.PI : 0;
        const holder = new THREE.Group();
        holder.add(prop);
        holder.position.set(laneX, 0, -52);
        this.scene.add(holder);
        this.obstacles.push({ mesh: holder, x: laneX, z: -52, kind, ...spec });
        return;
      }
    }

    // Built-in obstacles (all jumpable when jumpY >= 0.72!)
    const g = new THREE.Group();
    const variant = Math.random();
    let halfW = 0.52;
    let jumpClearY = 0.72;
    if (variant < 0.38) {
      // Street Traffic Cone
      const base = new THREE.Mesh(this.coneBaseGeo, this.darkSlateMat);
      base.position.y = 0.05;
      const cone = new THREE.Mesh(this.coneGeo, this.coneMat);
      cone.position.y = 0.48;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.16, 12), this.coneStripeMat);
      stripe.position.y = 0.5;
      g.add(base, cone, stripe);
      halfW = 0.42;
      jumpClearY = 0.68;
    } else if (variant < 0.72) {
      // Wooden Hostel Bench / Stool
      const seat = new THREE.Mesh(this.stoolSeatGeo, this.woodMat);
      seat.position.y = 0.68;
      for (const lx of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(this.stoolLegGeo, this.darkSlateMat);
        leg.position.set(lx, 0.32, 0);
        g.add(leg);
      }
      g.add(seat);
      halfW = 0.58;
      jumpClearY = 0.66;
    } else {
      // Wooden Supply Crate
      const crate = new THREE.Mesh(this.crateGeo, this.crateMat);
      crate.position.y = 0.39;
      g.add(crate);
      halfW = 0.48;
      jumpClearY = 0.7;
    }

    g.position.set(laneX, 0, -52);
    this.scene.add(g);
    this.obstacles.push({ mesh: g, x: laneX, z: -52, halfW, halfD: 0.72, jumpClearY });
  }

  private spawnSparks(x: number, y: number, z: number, color: number, count: number): void {
    const mat =
      color === 0xf472b6
        ? this.sparkMatPink
        : color === 0xfbbf24
          ? this.sparkMatGold
          : color === 0xfb7185
            ? this.sparkMatRed
            : this.sparkMatBlue;
    for (let i = 0; i < count; i++) {
      if (this.sparks.length > 65) {
        const old = this.sparks.shift();
        if (old) this.scene.remove(old.mesh);
      }
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 8.5,
        vy: 2 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 8.5,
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
    } else if (this.phase === 'menu') {
      this.updateMenuShowcase(dt);
    }

    if (this.renderer) {
      if (this.skyGroup) this.skyGroup.position.copy(this.camera.position);
      if (this.postFx) this.postFx.render();
      else this.renderer.render(this.scene, this.camera);
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  /** Renders live calm 3/4 showcase on the Menu when the 3D game tab is active! */
  private updateMenuShowcase(dt: number): void {
    this.scrollEnvironment(dt, 4.2);
    this.heroRig.group.position.set(0, 0, 0.2);
    this.heroRig.group.rotation.set(0, 0.28 + Math.sin(this.elapsedSec * 0.45) * 0.14, 0);
    this.heroRig.group.visible = true;
    this.lockRingMesh.visible = false;
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });

    this.heroRig.updatePose(dt, {
      mode: 'idle',
      elapsedSec: this.elapsedSec,
      jumpY: 0,
      jumpVelY: 0,
      lateralLean: 0,
      swingProgress: 0,
      shootRecoil: 0,
      aimYaw: 0,
      aimPitch: 0,
      shockwaveReady: false,
    });

    const camDrift = Math.sin(this.elapsedSec * 0.5) * 0.35;
    this.camera.position.set(1.5 + camDrift, 2.05, 4.65);
    this.camera.lookAt(0, 1.32, -1.8);
    this.camSnap = true;
  }

  private scrollEnvironment(dt: number, speed: number): void {
    if (this.textures?.roadMap) {
      this.textures.roadMap.offset.y -= (speed * dt * 14) / 120;
    }
    if (this.textures?.sidewalkMap) {
      this.textures.sidewalkMap.offset.y -= (speed * dt * 22) / 120;
    }
    for (const s of this.trackStripes) {
      s.position.z += speed * dt;
      if (s.position.z > 8) s.position.z -= 108;
    }
    for (const c of this.curbstones) {
      c.position.z += speed * dt;
      if (c.position.z > 10) c.position.z -= 115.2;
    }
    for (const p of this.pillars) {
      p.position.z += speed * dt;
      if (p.position.z > 12) p.position.z -= 112;
    }
    for (const b of this.buildings) {
      b.position.z += speed * dt;
      if (b.position.z > 14) b.position.z -= 110;
    }
    for (const a of this.overheadArches) {
      a.position.z += speed * dt;
      if (a.position.z > 12) a.position.z -= 108;
    }
    for (const t of this.trees) {
      t.position.z += speed * dt;
      if (t.position.z > 12) t.position.z -= 112;
    }
    for (const p of this.roadsideProps) {
      p.position.z += speed * dt;
      if (p.position.z > 12) p.position.z -= 112;
    }
    if (this.weatherPoints.visible) {
      const posAttr = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const dy = this.weatherMode === 'rain' ? -24 * dt : 2.6 * dt;
      const dz = speed * 0.85 * dt;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dy;
        arr[i + 2] += dz;
        if (this.weatherMode === 'rain' && arr[i + 1] < 0) arr[i + 1] = 11.5;
        if (this.weatherMode === 'embers' && arr[i + 1] > 11.5) arr[i + 1] = 0.4;
        if (arr[i + 2] > 7) arr[i + 2] = -46;
      }
      posAttr.needsUpdate = true;
    }
  }

  private updateSimulation(dt: number): void {
    // Steering & jump physics
    const keyDir = (this.keysHeld.right ? 1 : 0) - (this.keysHeld.left ? 1 : 0);
    if (keyDir !== 0) {
      this.targetX = THREE.MathUtils.clamp(this.targetX + keyDir * 7.8 * dt, -3.2, 3.2);
    }
    const prevX = this.playerX;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 12);
    const lean = THREE.MathUtils.clamp(-(this.playerX - prevX) * 2.4, -0.28, 0.28);

    if (this.jumpY > 0 || this.jumpVelY > 0) {
      this.jumpY += this.jumpVelY * dt;
      this.jumpVelY -= 29 * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.jumpVelY = 0;
      }
    }

    // Weapons cooldowns & reload
    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    if (this.shootRecoil > 0) this.shootRecoil = Math.max(0, this.shootRecoil - dt * 6.5);
    if (this.swingCooldown > 0) this.swingCooldown = Math.max(0, this.swingCooldown - dt);

    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (this.reloadTimer === 0) {
        this.blasterAmmo =
          this.mode === 'endless' ? MAX_CLIP_AMMO : Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
        audioEngine.playReloadClick(true);
      }
    }

    let swingProgress = 0;
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      swingProgress = 1 - this.swingTimer / 0.36;
    }

    if (this.shockwaveExpand > 0) {
      this.shockwaveExpand += dt * 19;
      this.heroRig.targetRingMesh.scale.setScalar(this.shockwaveExpand);
      (this.heroRig.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0,
        1 - this.shockwaveExpand / 12
      );
      if (this.shockwaveExpand > 12) {
        this.shockwaveExpand = 0;
        (this.heroRig.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
      this.heroRig.group.visible = Math.floor(this.hurtFlashTimer * 18) % 2 === 0;
    } else {
      this.heroRig.group.visible = true;
    }

    // Apply Transform & Articulated Skeletal Pose
    this.heroRig.group.position.set(this.playerX, 0, 0);
    this.heroRig.group.rotation.set(0, 0, lean);
    this.heroRig.updatePose(dt, {
      mode: this.jumpY > 0.05 ? 'jump' : 'sprint',
      elapsedSec: this.elapsedSec,
      jumpY: this.jumpY,
      jumpVelY: this.jumpVelY,
      lateralLean: lean,
      swingProgress,
      shootRecoil: this.shootRecoil,
      aimYaw: this.aimYaw,
      aimPitch: this.aimPitch,
      shockwaveReady: this.shockwaveCharge >= 100,
    });

    // PUBG-style chase camera over the hero's left shoulder (src/engine/chaseCamera.ts),
    // following lane changes smoothly, with a light running bob and a lift on jumps.
    const strideBob = this.jumpY > 0.05 ? 0 : Math.abs(Math.sin(this.elapsedSec * 13.5)) * 0.05;
    const pose = shoulderCameraPose({ x: this.playerX, y: 0, z: 0 }, 0, 0, RUNNER_CAM);
    const follow = this.camSnap ? 1 : smoothFactor(dt, 9);
    this.camSnap = false;
    this.camera.position.x += (pose.position.x - this.camera.position.x) * follow;
    this.camera.position.y = pose.position.y + strideBob + this.jumpY * 0.42;
    this.camera.position.z = pose.position.z;
    this.camera.lookAt(this.camera.position.x - pose.position.x + pose.target.x, pose.target.y + this.jumpY * 0.22, pose.target.z);

    this.scrollEnvironment(dt, this.runSpeed);

    // Boss Spawn Gate for Milestone Runs (Run 5 & Run 10)
    if (
      this.mode === 'campaign' &&
      this.level.isBossLevel &&
      !this.bossSpawned &&
      this.kills >= Math.floor(this.level.targetKills * 0.65)
    ) {
      this.bossSpawned = true;
      this.spawnBug(true);
      audioEngine.playMeme('memeYehKyaHai', true);
    }

    // Regular Mosquitoes & Props Spawners (all approach cleanly downrange!)
    this.spawnBugTimer -= dt;
    if (this.spawnBugTimer <= 0 && this.bugs.length < this.level.maxConcurrent) {
      this.spawnBugTimer = Math.max(0.42, (this.level.spawnIntervalMs / 1000) * 0.82);
      this.spawnBug();
    }

    this.spawnPropTimer -= dt;
    if (this.spawnPropTimer <= 0) {
      this.spawnPropTimer = 1.05 + Math.random() * 0.85;
      this.spawnProp();
    }

    // Update Plasma Bolts & Strict Straight-Line 3D Collision (no magnet curving)
    const prevBoltPos = new THREE.Vector3();
    const boltSegment = new THREE.Line3();
    const bugCenter = new THREE.Vector3();
    const closestPt = new THREE.Vector3();
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      bolt.life -= dt;
      prevBoltPos.copy(bolt.pos);
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.mesh.position.copy(bolt.pos);
      boltSegment.set(prevBoltPos, bolt.pos);

      let consumed = false;
      for (const b of this.bugs) {
        if (b.knockedOut) continue;
        const bobY = b.y + Math.sin(b.bobPhase) * 0.14;
        bugCenter.set(b.x, bobY, b.z);
        boltSegment.closestPointToPoint(bugCenter, true, closestPt);
        const hitSq = (b.hitRadius * 0.92) ** 2;
        if (closestPt.distanceToSquared(bugCenter) <= hitSq) {
          consumed = true;
          this.hitAttacks += 1;
          this.damageBug(b, 1, true);
          nativeBridge.haptic('hit');
          this.emitHud();
          if (this.mode === 'campaign' && this.kills >= this.level.targetKills && !this.bossBug) {
            this.triggerWin();
            return;
          }
          break;
        }
      }

      if (consumed || bolt.life <= 0 || bolt.pos.z < -68) {
        this.scene.remove(bolt.mesh);
        this.bolts.splice(i, 1);
      }
    }

    // Update Mosquitoes
    const chaserDanger = false;
    let singersActive = false;
    for (let i = this.bugs.length - 1; i >= 0; i--) {
      const b = this.bugs[i];
      b.bobPhase += dt * 10;
      b.wingL.rotation.z = Math.sin(this.elapsedSec * 48 + i) * 0.7;
      b.wingR.rotation.z = -Math.sin(this.elapsedSec * 48 + i) * 0.7;

      if (b.knockedOut) {
        b.koLife -= dt;
        b.mesh.position.y += b.koVelY * dt;
        b.mesh.rotation.z += 18 * dt;
        const shrink = Math.max(0.05, b.koLife / 0.22);
        b.mesh.scale.setScalar(shrink);
        if (b.koLife <= 0) {
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
        }
        continue;
      }

      if (b.kind === 'singer') singersActive = true;

      if (b.kind === 'boss') {
        b.x = Math.sin(this.elapsedSec * 1.45) * 2.85;
        b.z = THREE.MathUtils.lerp(b.z, -14.5, dt * 1.6);
        b.y = 2.0 + Math.sin(this.elapsedSec * 2.4) * 0.35;
        b.attackTimer -= dt;
        if (b.attackTimer <= 0) {
          b.attackTimer = 1.85;
          const ring = new THREE.Mesh(this.sonicRingGeo, this.sonicRingMat);
          ring.position.set(b.x, 1.05, b.z + 0.8);
          this.scene.add(ring);
          this.ringHazards.push({ mesh: ring, x: b.x, y: 1.05, z: b.z + 0.8, vz: this.runSpeed * 1.08 });
        }
      } else {
        b.x += Math.sin(b.bobPhase * 0.6) * 2.2 * dt;
        b.z += b.vz * dt;
        if (b.z >= 0 && b.z <= 0.9 && Math.abs(b.x - this.playerX) < 0.9 && this.jumpY < 0.85) {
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

      b.mesh.position.set(b.x, b.y + Math.sin(b.bobPhase) * 0.14, b.z);
    }

    // Update Boss Sonic Rings
    for (let i = this.ringHazards.length - 1; i >= 0; i--) {
      const r = this.ringHazards[i];
      r.z += r.vz * dt;
      r.mesh.position.z = r.z;
      r.mesh.rotation.z += 5 * dt;
      if (Math.abs(r.z) < 0.65 && Math.abs(r.x - this.playerX) < 0.85 && this.jumpY < 0.72) {
        this.takeDamage();
        this.scene.remove(r.mesh);
        this.ringHazards.splice(i, 1);
        continue;
      }
      if (r.z > 7) {
        this.scene.remove(r.mesh);
        this.ringHazards.splice(i, 1);
      }
    }

    // Update Pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.z += this.runSpeed * dt;
      p.mesh.position.z = p.z;
      p.mesh.rotation.y += 4 * dt;
      if (Math.abs(p.z) < 0.95 && Math.abs(p.x - this.playerX) < 1.1) {
        if (p.kind === 'battery') {
          this.shockwaveCharge = Math.min(100, this.shockwaveCharge + 35);
          if (this.mode === 'campaign') {
            this.bulletsRemaining = Math.min(this.level.bulletBudget + 6, this.bulletsRemaining + 5);
          }
          this.blasterAmmo =
            this.mode === 'endless' ? MAX_CLIP_AMMO : Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
          this.reloadTimer = 0;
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

    // Update Obstacles (Jump height cleanly clears them!)
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.z += this.runSpeed * dt;
      o.mesh.position.z = o.z;
      if (
        Math.abs(o.z) < o.halfD &&
        Math.abs(o.x - this.playerX) < o.halfW + 0.34 &&
        this.jumpY < o.jumpClearY &&
        this.hurtFlashTimer <= 0
      ) {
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

    // Check Bat Strike Zone & update yellow range indicator around Hero
    let hasBatTarget = false;
    for (const b of this.bugs) {
      if (!b.knockedOut && b.z >= -6.5 && b.z <= 2.6 && Math.abs(b.x - this.playerX) <= 3.35) {
        hasBatTarget = true;
        break;
      }
    }
    if (!hasBatTarget) {
      for (const r of this.ringHazards) {
        if (r.z >= -6.5 && r.z <= 2.6 && Math.abs(r.x - this.playerX) <= 3.35) {
          hasBatTarget = true;
          break;
        }
      }
    }
    this.batInRange = hasBatTarget;
    this.batStrikeRingMesh.visible = true;
    this.batStrikeRingMesh.position.set(this.playerX, 0.04, 0);
    (this.batStrikeRingMesh.material as THREE.MeshBasicMaterial).opacity =
      hasBatTarget || this.shockwaveCharge >= 100 ? 0.55 + Math.sin(this.elapsedSec * 14) * 0.2 : 0.14;

    // Strict Aiming: crosshair stays anchored to mouse cursor (or runner lane forward sight) and ONLY locks when directly over a mosquito!
    const aimNdc = new THREE.Vector2();
    this.getActiveAimNdc(aimNdc);
    this.lockedBug = this.pickMosquitoAtNdc(aimNdc.x, aimNdc.y);

    const muzzlePos = new THREE.Vector3();
    this.heroRig.getMuzzleWorldPosition(muzzlePos);
    const aimEnd = new THREE.Vector3();

    if (this.lockedBug && !this.lockedBug.knockedOut) {
      const bobY = this.lockedBug.y + Math.sin(this.lockedBug.bobPhase) * 0.14;
      aimEnd.set(this.lockedBug.x, bobY, this.lockedBug.z);
      this.lockRingMesh.visible = true;
      this.lockRingMesh.position.copy(aimEnd);
      this.lockRingMesh.scale.setScalar(
        (this.lockedBug.kind === 'boss' ? 2.1 : 0.96) * (1 + Math.sin(this.elapsedSec * 12) * 0.08)
      );
      (this.lockRingMesh.material as THREE.MeshBasicMaterial).color.setHex(
        this.lockedBug.z >= -6.5 ? 0xfacc15 : 0x38bdf8
      );
      this.callbacks.onReticleUpdate?.({
        xPct: (aimNdc.x * 0.5 + 0.5) * 100,
        yPct: (-aimNdc.y * 0.5 + 0.5) * 100,
        locked: true,
        visible: true,
      });
    } else {
      this.lockRingMesh.visible = false;
      this.raycaster.setFromCamera(aimNdc, this.camera);
      aimEnd.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 26);
      aimEnd.y = Math.max(0.65, aimEnd.y);
      this.callbacks.onReticleUpdate?.({
        xPct: (aimNdc.x * 0.5 + 0.5) * 100,
        yPct: (-aimNdc.y * 0.5 + 0.5) * 100,
        locked: false,
        visible: true,
      });
    }

    // Update Hero Blaster Arm Aim + 3D Laser Sight Line in real time
    const aimDir = aimEnd.clone().sub(muzzlePos).normalize();
    this.aimYaw = THREE.MathUtils.clamp(-Math.atan2(aimDir.x, -aimDir.z), -0.75, 0.75);
    this.aimPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(aimDir.y, -0.5, 0.7)) * 0.85, -0.35, 0.65);

    this.aimLaserLine.visible = true;
    const posAttr = this.aimLaserLine.geometry.attributes.position as THREE.BufferAttribute;
    posAttr.setXYZ(0, muzzlePos.x, muzzlePos.y, muzzlePos.z);
    posAttr.setXYZ(1, aimEnd.x, aimEnd.y, aimEnd.z);
    posAttr.needsUpdate = true;
    const laserMat = this.aimLaserLine.material as THREE.LineBasicMaterial;
    laserMat.color.setHex(this.shockwaveCharge >= 100 ? 0xfde047 : this.lockedBug ? 0x38bdf8 : 0x7dd3fc);
    laserMat.opacity = this.lockedBug ? 0.72 : 0.32;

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
    this.heroRig.group.visible = true;
    this.lockRingMesh.visible = false;
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    audioEngine.stopBuzz();
    audioEngine.playLevelClear();
    nativeBridge.haptic('clear');
    const acc = this.totalAttacks > 0 ? Math.min(100, Math.round((this.hitAttacks / this.totalAttacks) * 100)) : 100;
    if (acc >= 85) {
      this.unlockBadge('sharpshooter');
    }
    const heartRatio = this.hearts / this.maxHearts;
    const stars = heartRatio >= 0.75 ? 3 : heartRatio >= 0.45 ? 2 : 1;
    const bulletsLeft = this.mode === 'campaign' ? this.bulletsRemaining : this.level.bulletBudget;
    const rank = computeWinningRank(
      acc,
      bulletsLeft,
      this.level.bulletBudget,
      this.hearts,
      this.maxHearts
    );
    const coins = computeCampaignCoins(this.kills, stars, RANK_META[rank].bonusCoins);
    storage.recordRunnerWin(this.level.id, this.score, stars, this.kills, acc, rank);
    telemetry.log('level_clear', { game: 'runner', levelId: this.level.id, score: this.score, rank });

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
      bulletsLeft,
      totalBullets: this.level.bulletBudget,
      coinsEarned: coins,
      revivedUsed: this.revivedUsed,
    });
  }

  private triggerLose(): void {
    this.phase = 'game_over';
    this.pointerDown = false;
    this.keysHeld = { left: false, right: false };
    this.heroRig.group.visible = true;
    this.lockRingMesh.visible = false;
    this.batStrikeRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    audioEngine.stopBuzz();
    audioEngine.playGameOverAlarm();
    const acc = this.totalAttacks > 0 ? Math.min(100, Math.round((this.hitAttacks / this.totalAttacks) * 100)) : 0;
    const remaining = this.mode === 'campaign' ? Math.max(1, this.level.targetKills - this.kills) : 0;
    if (this.mode === 'endless') {
      storage.recordRunnerEndless(this.score, this.kills, acc);
    } else {
      storage.consumeStaminaOnLoss(this.level.id, acc);
    }
    telemetry.log('level_fail', { game: 'runner', levelId: this.level.id, remaining });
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
    const hint = this.bossBug
      ? 'Boss ahead: shoot it, then swing the bat'
      : this.mode === 'campaign' && this.bulletsRemaining <= 0
        ? 'Out of bullets: use the bat or grab orbs'
        : this.shockwaveCharge >= 100
          ? 'Bat fully charged: swing it now'
          : this.batInRange
            ? 'Swarm close: swing the bat for double charge'
            : '';
    this.callbacks.onHudUpdate({
      mode: this.mode,
      playStyle: 'runner3d',
      shockwavePct: Math.round(this.shockwaveCharge),
      chaserAlert: chaserDanger || Boolean(this.bossBug) || (this.mode === 'campaign' && this.bulletsRemaining <= 0),
      batInRange: this.batInRange,
      blasterAmmo: this.blasterAmmo,
      blasterMaxAmmo: MAX_CLIP_AMMO,
      levelId: this.level.id,
      levelName: t.nightNames[this.level.id] ?? this.level.name,
      score: this.score,
      combo: this.combo,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      kills: this.kills,
      targetKills: this.level.targetKills,
      ammo: this.blasterAmmo,
      maxAmmo: MAX_CLIP_AMMO,
      bulletsRemaining: this.bulletsRemaining,
      totalBullets: this.level.bulletBudget,
      reloadMs: Math.round(this.reloadTimer * 1000),
      bossActive: Boolean(this.bossBug),
      bossHpRatio: this.bossBug ? Math.max(0, this.bossBug.hp / this.bossBug.maxHp) : 0,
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
    this.postFx?.dispose();
    this.renderer?.dispose();
  }
}
