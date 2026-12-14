import * as THREE from 'three';
import { getHuntLevelConfig, type LevelConfig } from '../config/levels';
import { getHuntWorldPreset, type HuntWorldPreset } from '../config/huntWorlds';
import { assetKit } from './AssetKit';
import type { RunnerCharacterId } from '../config/profile';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { realCityMapService } from '../services/RealCityMapService';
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
import { createRunnerWorldTextures, type RunnerWorldTextureSet } from './RunnerWorldTextures';
import {
  buildRealCityWorld,
  buildRealHomeWorld,
  resolveFloorElevation,
  type BuiltWorldData,
  type WorldSpawnPoint,
} from './World3DBuilder';
import { createWorldMaterialPalette, type WorldMaterialPalette } from './WorldMaterials';

interface HuntBug {
  mesh: THREE.Group;
  wingL: THREE.Object3D;
  wingR: THREE.Object3D;
  shieldRing?: THREE.Mesh;
  kind: 'normal' | 'tank' | 'singer' | 'boss';
  roomLabel: string;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  hitRadius: number;
  bobPhase: number;
  knockedOut: boolean;
  koLife: number;
}

interface HuntBolt {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface HuntPickup {
  mesh: THREE.Group;
  kind: 'ammo' | 'time' | 'battery' | 'medkit' | 'shotgun' | 'carbine' | 'adrenaline';
  x: number;
  y: number;
  z: number;
  bobPhase: number;
}

interface HuntSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const MAX_CLIP_AMMO = 12;
const RELOAD_SEC = 0.28;
const PLAYER_RADIUS = 0.44;

/**
 * Three.js Free-Roam 3D Home & Real City Hunt Engine.
 * Supports full 360° navigation in multi-room homes & OpenStreetMap real city blocks,
 * finite bullets & countdown timer, 3 or 5 mosquito bite death limit, and Electric Bat Charge!
 */
export class Hunt3DEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.12, 180);
  private raycaster = new THREE.Raycaster();
  private textures: RunnerWorldTextureSet | null = null;
  private materials: WorldMaterialPalette | null = null;

  private worldData: BuiltWorldData | null = null;
  private heroRig!: RunnerHeroRig;
  private heroId: RunnerCharacterId = 'grandpa';

  private rafId = 0;
  private suspended = true;
  private lastFrameAt = 0;
  private elapsedSec = 0;
  private hudSyncTimer = 0;
  private phase: GamePhase = 'menu';
  private mode: 'campaign' | 'endless' = 'campaign';
  private level: LevelConfig = getHuntLevelConfig(1);

  // Player kinematics & look
  private playerX = 0;
  private playerY = 0;
  private playerZ = 0;
  private yaw = 0; // radians, 0 = looking along -Z
  private pitch = -0.06;
  private jumpVelY = 0;
  private isMoving = false;
  private biteCooldown = 0;

  // Combat, Weapons, ADS Scope & PUBG Safe Zone
  private weaponKind: 'blaster' | 'shotgun' | 'carbine' = 'blaster';
  private adsZoom = false;
  private swingTimer = 0;
  private swingCooldown = 0;
  private shootRecoil = 0;
  private shootCooldown = 0;
  private blasterAmmo = MAX_CLIP_AMMO;
  private bulletsRemaining = 18;
  private reloadTimer = 0;
  private batChargePct = 0; // +25%..40% every Bat hit!
  private shockwaveExpand = 0;
  private zoneRadius = 40;
  private zoneOutside = false;
  private zoneOutsideSec = 0;
  private killFeedText = '';
  private killFeedTimer = 0;

  // Stats
  private timeLeftSec = 95;
  private hearts = 3;
  private maxHearts = 3;
  private bitesTaken = 0;
  private kills = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private totalAttacks = 0;
  private hitAttacks = 0;
  private scoreMultiplier = 1;
  private revivedUsed = false;
  private bossSpawned = false;
  private bossBug: HuntBug | null = null;

  // Entities & indicators
  private bugs: HuntBug[] = [];
  private bolts: HuntBolt[] = [];
  private pickups: HuntPickup[] = [];
  private sparks: HuntSpark[] = [];
  private spawnTimer = 0.6;
  private pickupTimer = 2.0;
  private lockRingMesh!: THREE.Mesh;
  private aimLaserLine!: THREE.Line;
  private zoneRingMesh!: THREE.Mesh;
  private lockedBug: HuntBug | null = null;
  private batInRange = false;

  // Controls
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private lookDown = false;
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private lookDragged = false;
  private hoverNdc = new THREE.Vector2(0, 0);
  private mouseMoved = false;

  // Shared geometries & materials
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private boltCoreGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.9, 8);
  private boltHaloGeo = new THREE.CylinderGeometry(0.12, 0.12, 1.0, 8);
  private bugBodyGeo = new THREE.SphereGeometry(0.28, 10, 10);
  private bugHeadGeo = new THREE.SphereGeometry(0.16, 8, 8);
  private bugEyeGeo = new THREE.SphereGeometry(0.065, 6, 6);
  private bugWingGeo = new THREE.PlaneGeometry(0.56, 0.22);

  private bugMatNormal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });
  private bugMatSinger = new THREE.MeshStandardMaterial({ color: 0xd946ef, roughness: 0.4 });
  private bugMatTank = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.36, metalness: 0.35 });
  private bugMatBoss = new THREE.MeshStandardMaterial({
    color: 0xbe123c,
    emissive: 0x881337,
    emissiveIntensity: 0.7,
    roughness: 0.32,
  });
  private wingMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
  });
  private eyeRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
  private eyeGoldMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  // Tinted body materials for Blender-kit mosquitoes, created on first use per kind.
  private kitBodyMats = new Map<string, THREE.Material>();

  // World look for the current stage (sky, fog, weather, torch).
  private loadedStageId = 1;
  private preset: HuntWorldPreset = getHuntWorldPreset(1);
  private weatherFx: THREE.Object3D[] = [];
  private rain: THREE.LineSegments | null = null;
  private torch: THREE.SpotLight | null = null;
  private lightningTimer = 4;
  private lightningFlash = 0;
  private baseHemiIntensity = 1;
  private worldHemi: THREE.HemisphereLight | null = null;
  private skyGroup: THREE.Group | null = null;
  private boltCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private boltHaloMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.52 });
  private sparkBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private sparkGoldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  private sparkRedMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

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
    try {
      this.materials = createWorldMaterialPalette(maxAniso);
    } catch {
      this.materials = null;
    }

    this.initSharedIndicators();
    this.heroId = storage.getSelectedCharacter();
    this.setHeroCharacter(this.heroId);
    this.loadWorldForStage(1);
    void assetKit.load().then((ok) => {
      if (ok && this.phase !== 'playing') this.loadWorldForStage(this.loadedStageId);
    });
    this.bindEvents();
    this.resize();
    this.lastFrameAt = performance.now();
  }

  private initRendererSafely(): void {
    try {
      const r = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: (window.devicePixelRatio || 1) <= 1.5,
        powerPreference: 'high-performance',
      });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.15;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      try {
        const pmrem = new THREE.PMREMGenerator(r);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x283548);
        const topDome = new THREE.Mesh(
          new THREE.SphereGeometry(8, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.BackSide })
        );
        envScene.add(topDome);
        this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
        this.scene.environmentIntensity = 0.45;
        pmrem.dispose();
      } catch {
        // Safe fallback if PMREM isn't supported in headless renderer
      }
      this.renderer = r;
    } catch {
      this.renderer = null;
    }
  }

  private initSharedIndicators(): void {
    this.lockRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.lockRingMesh.visible = false;
    this.scene.add(this.lockRingMesh);

    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1.3, 0),
      new THREE.Vector3(0, 1.4, -12),
    ]);
    this.aimLaserLine = new THREE.Line(
      laserGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    this.aimLaserLine.visible = false;
    this.aimLaserLine.frustumCulled = false;
    this.scene.add(this.aimLaserLine);

    this.zoneRingMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 16, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.zoneRingMesh.position.y = 7.5;
    this.zoneRingMesh.visible = false;
    this.scene.add(this.zoneRingMesh);
  }

  toggleScopeZoom(force?: boolean): void {
    this.adsZoom = force !== undefined ? force : !this.adsZoom;
    audioEngine.playUiClick();
    this.emitHud();
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.lookDown = false;
    } else {
      this.resize();
      if (!this.rafId) {
        this.lastFrameAt = performance.now();
        this.rafId = requestAnimationFrame(this.loop);
      }
    }
  }

  setHeroCharacter(charId: RunnerCharacterId): void {
    if (this.heroId !== charId || !this.heroRig) {
      this.heroId = charId;
      if (this.heroRig) {
        this.scene.remove(this.heroRig.group);
      }
      this.heroRig = new RunnerHeroRig(charId);
      this.heroRig.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.scene.add(this.heroRig.group);
    }
  }

  /** Rebuilds current city/home preview live when the user switches city or syncs OSM data. */
  refreshWorldPreview(stageId = 2): void {
    if (this.phase === 'menu') {
      this.loadWorldForStage(stageId);
    }
  }

  setJoystickInput(x: number, y: number): void {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  rotateCameraBy(deltaYaw: number, deltaPitch = 0): void {
    this.yaw += deltaYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + deltaPitch, -0.55, 0.55);
  }

  private loadWorldForStage(stageId: number): void {
    if (this.worldData) {
      this.scene.remove(this.worldData.root);
      this.worldData.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !mesh.userData.kitShared && typeof mesh.geometry.dispose === 'function') {
          mesh.geometry.dispose();
        }
      });
    }
    const cfg = getHuntLevelConfig(stageId, storage.getHuntBiteLimit());
    if (cfg.huntZone === 'city') {
      const bp = realCityMapService.getCityBlueprint(storage.getCity());
      this.worldData = buildRealCityWorld(this.textures, bp, this.materials ?? undefined);
    } else {
      const variant = stageId === 1 ? 'bedroom' : stageId === 3 ? 'terrace' : 'full_home';
      this.worldData = buildRealHomeWorld(this.textures, variant, this.materials ?? undefined);
    }

    this.scene.add(this.worldData.root);
    this.loadedStageId = stageId;
    this.applyWorldPreset(getHuntWorldPreset(stageId), cfg.huntZone === 'city');

    this.playerX = this.worldData.playerStart.x;
    this.playerY = this.worldData.playerStart.y;
    this.playerZ = this.worldData.playerStart.z;
    this.yaw = this.worldData.playerStart.yaw;
    this.pitch = -0.06;
  }

  /** Dresses the freshly built world for tonight: sky, fog, light colours, weather, torch. */
  private applyWorldPreset(preset: HuntWorldPreset, isCity: boolean): void {
    this.preset = preset;
    this.clearWeatherFx();
    this.scene.background = new THREE.Color(preset.skyHex);
    this.scene.fog = new THREE.FogExp2(preset.fogHex, preset.fogDensity);
    if (this.renderer) this.renderer.toneMappingExposure = preset.exposure;
    this.rebuildSkyGlow(preset);
    this.addSkyDome(preset);

    this.worldHemi = null;
    let keySet = false;
    this.worldData?.root.traverse((o) => {
      const hemi = o as THREE.HemisphereLight;
      if (hemi.isHemisphereLight && !this.worldHemi) {
        hemi.color.setHex(preset.hemiSkyHex);
        hemi.groundColor.setHex(preset.hemiGroundHex);
        hemi.intensity = preset.hemiIntensity;
        this.worldHemi = hemi;
        return;
      }
      const dir = o as THREE.DirectionalLight;
      if (dir.isDirectionalLight && !keySet) {
        dir.color.setHex(preset.keyHex);
        dir.intensity = preset.keyIntensity;
        keySet = true;
        return;
      }
      // Power cut: every lamp and bulb in the world goes dark.
      const pt = o as THREE.PointLight;
      if (preset.torch && pt.isPointLight) pt.intensity *= 0.08;
    });
    this.baseHemiIntensity = preset.hemiIntensity;

    if (preset.weather === 'rain' || preset.weather === 'storm') this.addRain();
    if (preset.stringLights?.length) this.addStringLights(preset.stringLights, isCity);
    if (preset.torch) this.addTorch();
    this.lightningTimer = 3 + Math.random() * 4;
    this.lightningFlash = 0;
  }

  /** Re-bakes the image-based fill light in tonight's colours (it was a fixed cream glow before). */
  private rebuildSkyGlow(preset: HuntWorldPreset): void {
    this.scene.environmentIntensity = preset.envIntensity;
    if (!this.renderer) return;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(preset.hemiGroundHex);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: preset.hemiSkyHex, side: THREE.BackSide })
      );
      envScene.add(dome);
      const old = this.scene.environment;
      this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      old?.dispose();
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
      pmrem.dispose();
    } catch {
      // keep the previous environment if PMREM is unavailable
    }
  }

  /** Gradient sky dome (zenith = sky colour, horizon = fog colour) plus the moon. */
  private addSkyDome(preset: HuntWorldPreset): void {
    const geo = new THREE.SphereGeometry(160, 24, 12);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const top = new THREE.Color(preset.skyHex);
    const horizon = new THREE.Color(preset.fogHex);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp(pos.getY(i) / 160, 0, 1);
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
    if (preset.moonHex !== undefined) {
      const elev = (preset.moonHeight ?? 0.35) * (Math.PI / 2);
      const moon = new THREE.Mesh(
        new THREE.CircleGeometry(preset.moonSize ?? 6, 32),
        new THREE.MeshBasicMaterial({ color: preset.moonHex, fog: false, depthWrite: false })
      );
      const dist = 150;
      moon.position.set(Math.cos(elev) * dist * 0.6, Math.sin(elev) * dist, -Math.cos(elev) * dist * 0.8);
      moon.lookAt(0, 0, 0);
      moon.renderOrder = -9;
      const halo = new THREE.Mesh(
        new THREE.CircleGeometry((preset.moonSize ?? 6) * 2.2, 32),
        new THREE.MeshBasicMaterial({ color: preset.moonHex, transparent: true, opacity: 0.12, fog: false, depthWrite: false })
      );
      halo.position.copy(moon.position).multiplyScalar(1.01);
      halo.lookAt(0, 0, 0);
      halo.renderOrder = -9;
      group.add(halo, moon);
    }
    this.scene.add(group);
    this.weatherFx.push(group);
    this.skyGroup = group;
  }

  private clearWeatherFx(): void {
    for (const o of this.weatherFx) {
      o.parent?.remove(o);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.geometry && !m.userData.kitShared) m.geometry.dispose();
      });
    }
    this.weatherFx = [];
    this.skyGroup = null;
    this.rain = null;
    this.torch = null;
  }

  /** Rain: short falling streaks in a box that follows the player. */
  private addRain(): void {
    const count = 1400;
    const pos = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 40;
      const y = Math.random() * 18;
      const z = (Math.random() - 0.5) * 40;
      pos.set([x, y, z, x + 0.04, y - 0.55, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xa9c7d8, transparent: true, opacity: 0.42, fog: true });
    this.rain = new THREE.LineSegments(geo, mat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
    this.weatherFx.push(this.rain);
  }

  /** Festival string lights: strands of coloured bulbs sagging between poles, plus two coloured glows. */
  private addStringLights(colors: number[], isCity: boolean): void {
    const group = new THREE.Group();
    const strands: Array<[THREE.Vector3, THREE.Vector3]> = isCity
      ? [
        [new THREE.Vector3(-9, 4.6, -3), new THREE.Vector3(9, 4.6, -3)],
        [new THREE.Vector3(-9, 4.6, 3), new THREE.Vector3(9, 4.6, 3)],
        [new THREE.Vector3(-9, 4.6, 9), new THREE.Vector3(9, 4.6, 9)],
        [new THREE.Vector3(-4.5, 4.8, -9), new THREE.Vector3(-4.5, 4.8, 12)],
        [new THREE.Vector3(4.5, 4.8, -9), new THREE.Vector3(4.5, 4.8, 12)],
      ]
      : [
        [new THREE.Vector3(-20, 2.6, 17.6), new THREE.Vector3(20, 2.6, 17.6)],
        [new THREE.Vector3(-12, 4.4, 5.2), new THREE.Vector3(12, 4.4, 5.2)],
        [new THREE.Vector3(-12, 4.4, 5.2), new THREE.Vector3(-20, 2.6, 17.6)],
        [new THREE.Vector3(12, 4.4, 5.2), new THREE.Vector3(20, 2.6, 17.6)],
      ];
    const bulbGeo = new THREE.SphereGeometry(0.075, 6, 4);
    const perStrand = 44;
    const wirePts: number[] = [];
    const bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), strands.length * perStrand);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let n = 0;
    for (const [a, b] of strands) {
      for (let i = 0; i < perStrand; i++) {
        const t = i / (perStrand - 1);
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.9; // sag
        if (i > 0) {
          const q = a.clone().lerp(b, (i - 1) / (perStrand - 1));
          q.y -= Math.sin(((i - 1) / (perStrand - 1)) * Math.PI) * 0.9;
          wirePts.push(q.x, q.y + 0.08, q.z, p.x, p.y + 0.08, p.z);
        }
        m.makeTranslation(p.x, p.y, p.z);
        bulbs.setMatrixAt(n, m);
        bulbs.setColorAt(n, c.setHex(colors[n % colors.length]));
        n++;
      }
    }
    group.add(bulbs);
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    group.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
    for (let i = 0; i < 2; i++) {
      const glow = new THREE.PointLight(colors[i % colors.length], 30, 26, 1.6);
      glow.position.set(isCity ? (i ? 6 : -6) : (i ? 8 : -8), 4.2, isCity ? 0 : 10);
      group.add(glow);
    }
    this.scene.add(group);
    this.weatherFx.push(group);
  }

  /** Power-cut torch: a spotlight carried by the camera. */
  private addTorch(): void {
    const torch = new THREE.SpotLight(0xfff1c9, 60, 26, Math.PI / 7, 0.45, 1.4);
    torch.castShadow = false;
    this.scene.add(torch, torch.target);
    this.torch = torch;
    this.weatherFx.push(torch, torch.target);
  }

  private updateWeather(dt: number): void {
    if (this.skyGroup) this.skyGroup.position.copy(this.camera.position);
    if (this.rain) {
      const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const fall = dt * (this.preset.weather === 'storm' ? 26 : 20);
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= fall;
        arr[i + 4] -= fall;
        if (arr[i + 4] < 0) {
          const y = 16 + Math.random() * 3;
          arr[i + 1] = y;
          arr[i + 4] = y - 0.55;
        }
      }
      pos.needsUpdate = true;
      this.rain.position.set(this.camera.position.x, 0, this.camera.position.z);
    }
    if (this.preset.weather === 'storm' && this.worldHemi) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.35;
        this.lightningTimer = 4 + Math.random() * 6;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt);
      const flicker = this.lightningFlash > 0 ? (Math.sin(this.lightningFlash * 60) > 0 ? 3.2 : 1.4) : 1;
      this.worldHemi.intensity = this.baseHemiIntensity * flicker;
    }
    if (this.torch) {
      this.torch.position.copy(this.camera.position);
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.torch.target.position.copy(this.camera.position).addScaledVector(dir, 8);
      this.torch.target.updateMatrixWorld();
    }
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

  startCampaignLevel(stageId: number, options?: StartRunOptions): void {
    this.mode = 'campaign';
    const biteLimit = storage.getHuntBiteLimit();
    this.level = getHuntLevelConfig(stageId, biteLimit);
    this.resetRun(stageId, options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    telemetry.log('level_start', { game: 'hunt', mode: 'campaign', levelId: this.level.id, city: storage.getCity() });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 48, locked: false, visible: true });
  }

  startEndlessMode(options?: StartRunOptions): void {
    this.mode = 'endless';
    const biteLimit = storage.getHuntBiteLimit();
    const baseCityStage = 2;
    this.level = {
      ...getHuntLevelConfig(baseCityStage, biteLimit),
      id: 99,
      name: `3D Endless ${storage.getCity()} Hunt`,
      targetKills: 999,
      bulletBudget: 999,
      timeLimitSec: 180,
    };
    this.resetRun(baseCityStage, options);
    this.phase = 'playing';
    this.setSuspended(false);
    audioEngine.playMeme('memeChalo', true);
    telemetry.log('level_start', { game: 'hunt', mode: 'endless', city: storage.getCity() });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 48, locked: false, visible: true });
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.lookDown = false;
    this.lockRingMesh.visible = false;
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
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.lookDown = false;
    this.lockRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    this.clearEntities();
    audioEngine.stopBuzz();
    this.callbacks.onPhaseChange('menu');
  }

  revive(extraHearts = 2): void {
    if (this.phase !== 'game_over') return;
    this.revivedUsed = true;
    this.hearts = Math.min(this.maxHearts, Math.max(1, extraHearts));
    this.bitesTaken = Math.max(0, this.maxHearts - this.hearts);
    this.timeLeftSec = Math.max(40, this.timeLeftSec + 35);
    this.bulletsRemaining += 10;
    this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
    this.batChargePct = 100;
    this.reloadTimer = 0;
    this.biteCooldown = 1.6;
    this.zoneOutsideSec = 0;
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    audioEngine.playPowerUp('racket');
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  jump(): void {
    if (this.phase !== 'playing' || !this.worldData) return;
    const floorY = resolveFloorElevation(this.playerX, this.playerZ, this.playerY, this.worldData);
    if (this.playerY > floorY + 0.08) return;
    this.jumpVelY = 10.2;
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

    this.shootCooldown = this.weaponKind === 'carbine' ? 0.085 : this.weaponKind === 'shotgun' ? 0.34 : 0.16;
    this.shootRecoil = this.weaponKind === 'shotgun' ? 1.35 : 1.0;
    this.totalAttacks += 1;
    this.blasterAmmo -= 1;
    if (this.mode === 'campaign') {
      this.bulletsRemaining = Math.max(0, this.bulletsRemaining - 1);
    }
    if (this.blasterAmmo <= 0 && (this.mode === 'endless' || this.bulletsRemaining > 0)) {
      this.reloadTimer = RELOAD_SEC;
    }

    const aimNdc = new THREE.Vector2(
      ndcX !== undefined ? ndcX : this.mouseMoved ? this.hoverNdc.x : 0,
      ndcY !== undefined ? ndcY : this.mouseMoved ? this.hoverNdc.y : 0.04
    );

    const target = this.pickMosquitoAtNdc(aimNdc.x, aimNdc.y);
    nativeBridge.haptic('shot');
    audioEngine.playGunshot(Boolean(target), this.combo, this.batChargePct >= 100);

    const muzzleWorld = new THREE.Vector3();
    this.heroRig.getMuzzleWorldPosition(muzzleWorld);

    const baseDir = new THREE.Vector3();
    if (target) {
      const bobY = target.y + Math.sin(target.bobPhase) * 0.12;
      const aimPt = new THREE.Vector3(target.x, bobY, target.z);
      baseDir.subVectors(aimPt, muzzleWorld).normalize();
    } else {
      this.raycaster.setFromCamera(aimNdc, this.camera);
      const farPt = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 36);
      farPt.y = Math.max(this.playerY + 0.45, farPt.y);
      baseDir.subVectors(farPt, muzzleWorld).normalize();
    }

    const pelletOffsets =
      this.weaponKind === 'shotgun'
        ? [
            [0, 0],
            [-0.075, 0.025],
            [0.075, 0.025],
            [-0.045, -0.045],
            [0.045, -0.045],
          ]
        : [[0, 0]];
    const boltSpeed = this.weaponKind === 'carbine' ? 98 : 82;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    for (const [ox, oy] of pelletOffsets) {
      const dir = baseDir.clone();
      if (ox !== 0 || oy !== 0) {
        dir.x += rightX * ox;
        dir.z += rightZ * ox;
        dir.y += oy;
        dir.normalize();
      }
      const boltGroup = new THREE.Group();
      const core = new THREE.Mesh(this.boltCoreGeo, this.boltCoreMat);
      const halo = new THREE.Mesh(
        this.boltHaloGeo,
        this.weaponKind === 'shotgun' ? this.sparkGoldMat : this.boltHaloMat
      );
      boltGroup.add(core, halo);
      boltGroup.position.copy(muzzleWorld);
      boltGroup.lookAt(muzzleWorld.clone().add(dir));
      this.scene.add(boltGroup);

      this.bolts.push({
        mesh: boltGroup,
        pos: muzzleWorld.clone(),
        vel: dir.multiplyScalar(boltSpeed),
        life: this.weaponKind === 'shotgun' ? 0.55 : 0.85,
      });
    }
    this.emitHud();
  }

  /**
   * Swings the Electric Bat in a 360°/forward close-quarters arc!
   * Hitting mosquitoes charges the Bat Battery (+25%..+40% per hit); at 100%, triggers Mega Zap + +4 Bullets!
   */
  swingElectricBat(): void {
    if (this.phase !== 'playing' || this.swingCooldown > 0) return;
    this.swingCooldown = 0.28;
    this.swingTimer = 0.36;
    this.totalAttacks += 1;
    nativeBridge.haptic('shot');
    this.spawnSparks(
      this.playerX - Math.sin(this.yaw) * 1.0,
      this.playerY + 1.3,
      this.playerZ - Math.cos(this.yaw) * 1.0,
      0x38bdf8,
      7
    );

    const isMega = this.batChargePct >= 100;
    if (isMega) {
      this.batChargePct = 0;
      this.shockwaveExpand = 0.01;
      // Reward full Bat Charge Mega Zap with +4 emergency bullets!
      if (this.mode === 'campaign') {
        this.bulletsRemaining += 4;
      }
      this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.blasterAmmo + 4);
      audioEngine.playElectricBatZap(this.combo, true);
    } else {
      audioEngine.playElectricBatZap(this.combo, false);
    }

    const hitRange = isMega ? 11.5 : 3.9;
    let hitAny = false;

    for (const b of this.bugs) {
      if (b.knockedOut) continue;
      const dist = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
      const dy = Math.abs(b.y - (this.playerY + 1.3));
      if (dist <= hitRange && (isMega || dy <= 3.1)) {
        hitAny = true;
        const dmg = isMega ? 5 : 2;
        this.damageBug(b, dmg, true, !isMega);
      }
    }

    if (hitAny) {
      this.hitAttacks += 1;
      nativeBridge.haptic('hit');
      this.emitHud();
      this.checkWinCondition();
    } else if (!isMega) {
      this.combo = 0;
    }
  }

  private pickMosquitoAtNdc(ndcX: number, ndcY: number): HuntBug | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;
    let best: HuntBug | null = null;
    let bestDist = Infinity;
    const center = new THREE.Vector3();
    const toBug = new THREE.Vector3();
    const proj = new THREE.Vector3();

    for (const b of this.bugs) {
      if (b.knockedOut) continue;
      const bobY = b.y + Math.sin(b.bobPhase) * 0.12;
      center.set(b.x, bobY, b.z);
      toBug.subVectors(center, ray.origin);
      const camDist = toBug.length();
      if (camDist > 42 || toBug.dot(ray.direction) <= 0) continue;

      const hitR = b.kind === 'boss' ? b.hitRadius * 1.05 : b.hitRadius * 0.92;
      if (ray.distanceSqToPoint(center) > hitR * hitR) continue;

      proj.copy(center).project(this.camera);
      if (proj.z < -1 || proj.z > 1) continue;
      const screenDist = Math.hypot(proj.x - ndcX, proj.y - ndcY);
      if (screenDist > (b.kind === 'boss' ? 0.16 : 0.11)) continue;

      if (camDist < bestDist) {
        bestDist = camDist;
        best = b;
      }
    }
    return best;
  }

  private damageBug(b: HuntBug, dmg: number, fromBat: boolean, grantBatCharge: boolean): void {
    b.hp -= dmg;
    this.spawnSparks(b.x, b.y, b.z, fromBat ? 0x38bdf8 : 0xfacc15, b.kind === 'boss' ? 14 : 9);

    // Every Bat hit directly charges the Bat battery even if a Tank survives the first slap!
    if (fromBat && grantBatCharge) {
      const gain = b.kind === 'boss' || b.kind === 'tank' ? 40 : 25;
      this.batChargePct = Math.min(100, this.batChargePct + gain);
    }

    if (b.hp > 0) {
      if (b.shieldRing && b.hp <= 1) {
        b.shieldRing.visible = false;
      }
      audioEngine.playUiClick();
      return;
    }

    b.knockedOut = true;
    b.koLife = 0.22;
    this.kills += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    const mult = computeComboMultiplier(this.combo);
    const pts = b.kind === 'boss' ? 900 : b.kind === 'singer' ? 280 : b.kind === 'tank' ? 220 : 140;
    this.score += pts * mult * this.scoreMultiplier;
    const weaponTag = fromBat ? '⚡ Bat' : this.weaponKind === 'shotgun' ? '💥 Shotgun' : this.weaponKind === 'carbine' ? '🔥 Carbine' : '🔫 Blaster';
    this.killFeedText = `${weaponTag} eliminated ${b.kind.toUpperCase()} (${b.roomLabel})`;
    this.killFeedTimer = 2.6;

    if (b.kind === 'boss') {
      this.bossBug = null;
      storage.recordSpecialKill('boss');
      this.unlockBadge('king_slayer');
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
    }
  }

  private unlockBadge(id: string): void {
    const unlocked = storage.unlockAchievement(id);
    if (unlocked) {
      audioEngine.playPowerUp('pillow');
      this.callbacks.onAchievementUnlock?.(unlocked);
    }
  }

  private resetRun(stageId: number, options?: StartRunOptions): void {
    this.clearEntities();
    this.setHeroCharacter(storage.getSelectedCharacter());
    this.loadWorldForStage(stageId);

    this.maxHearts = this.level.maxHearts + (options?.extraHeart ? 1 : 0);
    this.hearts = this.maxHearts;
    this.bitesTaken = 0;
    this.timeLeftSec = this.level.timeLimitSec ?? 100;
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
    this.jumpVelY = 0;
    this.biteCooldown = 1.0;
    this.weaponKind = 'blaster';
    this.adsZoom = false;
    this.camera.fov = 64;
    this.camera.updateProjectionMatrix();
    this.zoneRadius = this.level.huntZone === 'city' ? 46 : 32;
    this.zoneOutside = false;
    this.zoneOutsideSec = 0;
    this.zoneRingMesh.visible = Boolean(this.level.hasShrinkZone);
    this.killFeedText = `${this.preset.label}. ${this.level.hasShrinkZone ? 'The net zone is closing, stay inside it.' : 'Find the swarm and clear it.'}`;
    this.killFeedTimer = 3.2;
    this.shootCooldown = 0;
    this.shootRecoil = 0;
    this.swingCooldown = 0;
    this.swingTimer = 0;
    this.bulletsRemaining = this.mode === 'endless' ? 999 : this.level.bulletBudget;
    this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.bulletsRemaining);
    this.reloadTimer = 0;
    this.batChargePct = options?.starterPowerUp === 'racket' ? 100 : 25;
    this.shockwaveExpand = 0;
    this.spawnTimer = 0.5;
    this.pickupTimer = 1.6;
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;

    // Seed initial room/street targets and 4 supply crates
    const spots = this.worldData?.spawnPoints ?? [];
    for (let i = 0; i < Math.min(4, Math.max(3, spots.length)); i++) {
      this.spawnBugAtSpot(spots[i % spots.length]);
    }
    this.spawnPickup('ammo');
    this.spawnPickup('medkit');
    this.spawnPickup(this.level.id >= 2 ? 'shotgun' : 'adrenaline');
    this.spawnPickup(this.level.id >= 4 ? 'carbine' : 'battery');
  }

  private spawnBugAtSpot(spot?: WorldSpawnPoint, forceBoss = false): void {
    const spots = this.worldData?.spawnPoints ?? [{ x: 0, y: 1.7, z: -8, label: 'Center' }];
    const sp = spot ?? spots[Math.floor(Math.random() * spots.length)];

    const g = new THREE.Group();
    const kind: HuntBug['kind'] = forceBoss
      ? 'boss'
      : (() => {
        const r = Math.random();
        return r < 0.22 ? 'singer' : r < 0.44 ? 'tank' : 'normal';
      })();
    const sc = kind === 'boss' ? 2.1 : kind === 'tank' ? 1.32 : kind === 'singer' ? 1.15 : 1.0;
    const mat =
      kind === 'boss'
        ? this.bugMatBoss
        : kind === 'singer'
          ? this.bugMatSinger
          : kind === 'tank'
            ? this.bugMatTank
            : this.bugMatNormal;

    const kitBug = this.buildKitMosquito(kind, sc);
    if (kitBug) {
      g.add(kitBug.root);
    }
    const body = new THREE.Mesh(this.bugBodyGeo, mat);
    body.scale.set(0.8 * sc, 0.75 * sc, 1.5 * sc);
    const head = new THREE.Mesh(this.bugHeadGeo, mat);
    head.scale.setScalar(sc);
    head.position.set(0, 0.06 * sc, 0.36 * sc);

    const eyeMat = kind === 'boss' ? this.eyeGoldMat : this.eyeRedMat;
    const eyeL = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eyeL.scale.setScalar(sc);
    eyeL.position.set(-0.09 * sc, 0.09 * sc, 0.45 * sc);
    const eyeR = new THREE.Mesh(this.bugEyeGeo, eyeMat);
    eyeR.scale.setScalar(sc);
    eyeR.position.set(0.09 * sc, 0.09 * sc, 0.45 * sc);

    const wingL = new THREE.Mesh(this.bugWingGeo, this.wingMat);
    wingL.scale.setScalar(sc);
    wingL.position.set(-0.36 * sc, 0.22 * sc, 0);
    const wingR = new THREE.Mesh(this.bugWingGeo, this.wingMat);
    wingR.scale.setScalar(sc);
    wingR.position.set(0.36 * sc, 0.22 * sc, 0);

    let shieldRing: THREE.Mesh | undefined;
    if (kind === 'tank' || kind === 'boss') {
      shieldRing = new THREE.Mesh(
        new THREE.TorusGeometry(kind === 'boss' ? 1.05 : 0.62, 0.055, 6, 16),
        this.eyeGoldMat
      );
      g.add(shieldRing);
    }

    if (!kitBug) g.add(body, head, eyeL, eyeR, wingL, wingR);

    const ox = (Math.random() - 0.5) * 2.2;
    const oz = (Math.random() - 0.5) * 2.2;
    const x = sp.x + ox;
    const z = sp.z + oz;
    const y = kind === 'boss' ? 2.1 : sp.y;
    g.position.set(x, y, z);
    this.scene.add(g);

    const hp = kind === 'boss' ? 7 : kind === 'tank' ? 2 : 1;
    const bug: HuntBug = {
      mesh: g,
      wingL: kitBug?.wingL ?? wingL,
      wingR: kitBug?.wingR ?? wingR,
      shieldRing,
      kind,
      roomLabel: sp.label,
      homeX: sp.x,
      homeZ: sp.z,
      x,
      y,
      z,
      vx: 0,
      vz: 0,
      hp,
      maxHp: hp,
      hitRadius: kind === 'boss' ? 1.4 : 0.78 * sc,
      bobPhase: Math.random() * Math.PI * 2,
      knockedOut: false,
      koLife: 0,
    };
    this.bugs.push(bug);
    if (kind === 'boss') {
      this.bossBug = bug;
    }
  }

  /**
   * Blender-kit mosquito: striped body, glowing eyes, translucent wings that the
   * simulation flaps through wingL/wingR. Returns null until the kit has loaded.
   */
  private buildKitMosquito(
    kind: HuntBug['kind'],
    sc: number
  ): { root: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D } | null {
    const body = assetKit.clone('mosq_body');
    const eyes = assetKit.clone('mosq_eyes');
    const wingL = assetKit.clone('mosq_wing');
    const wingR = assetKit.clone('mosq_wing');
    if (!body || !eyes || !wingL || !wingR) return null;

    const tint: Record<string, number> = { singer: 0x9d2bb5, tank: 0xb5541f, boss: 0x7a0f1f };
    if (tint[kind]) {
      let bodyMat = this.kitBodyMats.get(kind);
      body.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const m = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (!mesh.isMesh || !m || m.name !== 'mosq_body') return;
        if (!bodyMat) {
          const tinted = m.clone();
          tinted.color.setHex(tint[kind]);
          if (kind === 'tank') tinted.metalness = 0.55;
          bodyMat = tinted;
          this.kitBodyMats.set(kind, tinted);
        }
        mesh.material = bodyMat;
      });
    }
    if (kind === 'boss') {
      eyes.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.material = this.eyeGoldMat;
      });
    }

    const root = new THREE.Group();
    const s = sc * 1.15;
    root.scale.setScalar(s);
    wingL.position.set(0.05, 0.14, -0.04);
    wingR.position.set(-0.05, 0.14, -0.04);
    wingR.scale.x = -1;
    root.add(body, eyes, wingL, wingR);
    root.traverse((o) => {
      o.userData.kitShared = true;
    });
    return { root, wingL, wingR };
  }

  private spawnPickup(forceKind?: HuntPickup['kind']): void {
    const spots = this.worldData?.spawnPoints ?? [];
    if (!spots.length || this.pickups.length >= 6) return;
    const sp = spots[Math.floor(Math.random() * spots.length)];
    const kind: HuntPickup['kind'] =
      forceKind ??
      (() => {
        const r = Math.random();
        if (r < 0.34) return 'ammo';
        if (r < 0.54) return 'medkit';
        if (r < 0.72) return 'shotgun';
        if (r < 0.86) return 'carbine';
        return 'adrenaline';
      })();

    const isAirdrop = kind === 'shotgun' || kind === 'carbine' || kind === 'medkit';
    const g = new THREE.Group();
    const color =
      kind === 'ammo'
        ? 0x4ade80
        : kind === 'medkit'
          ? 0xf43f5e
          : kind === 'shotgun'
            ? 0xf97316
            : kind === 'carbine'
              ? 0xa855f7
              : 0x38bdf8;
    const crate = new THREE.Mesh(
      isAirdrop ? new THREE.BoxGeometry(0.72, 0.54, 0.58) : new THREE.BoxGeometry(0.55, 0.42, 0.45),
      new THREE.MeshStandardMaterial({
        color: isAirdrop ? 0x991b1b : 0x57534e,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(isAirdrop ? 0.75 : 0.58, 0.12, isAirdrop ? 0.61 : 0.48),
      new THREE.MeshBasicMaterial({ color })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.62, 18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.58;
    g.add(crate, band, ring);

    if (isAirdrop) {
      const flare = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.14, 4.2, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28 })
      );
      flare.position.y = 2.1;
      g.add(flare);
    }

    const baseFloor = sp.y > 3.8 ? 4.2 : 0;
    const px = sp.x + (Math.random() - 0.5) * 1.6;
    const pz = sp.z + (Math.random() - 0.5) * 1.6;
    const py = baseFloor + 0.7;
    g.position.set(px, py, pz);
    this.scene.add(g);
    this.pickups.push({ mesh: g, kind, x: px, y: py, z: pz, bobPhase: Math.random() * 6 });
  }

  private spawnSparks(x: number, y: number, z: number, color: number, count: number): void {
    const mat = color === 0xfacc15 ? this.sparkGoldMat : color === 0xfb7185 ? this.sparkRedMat : this.sparkBlueMat;
    for (let i = 0; i < count; i++) {
      if (this.sparks.length > 55) {
        const old = this.sparks.shift();
        if (old) this.scene.remove(old.mesh);
      }
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 7.5,
        vy: 1.5 + Math.random() * 5.2,
        vz: (Math.random() - 0.5) * 7.5,
        life: 0.38,
      });
    }
  }

  private clearEntities(): void {
    for (const b of this.bugs) this.scene.remove(b.mesh);
    for (const p of this.bolts) this.scene.remove(p.mesh);
    for (const pk of this.pickups) this.scene.remove(pk.mesh);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.bugs = [];
    this.bolts = [];
    this.pickups = [];
    this.sparks = [];
    this.bossBug = null;
    this.lockedBug = null;
  }

  private resolveCollision(nx: number, nz: number, playerFloorY = this.playerY): [number, number] {
    const wd = this.worldData;
    if (!wd) return [nx, nz];
    let x = THREE.MathUtils.clamp(nx, wd.bounds.minX, wd.bounds.maxX);
    let z = THREE.MathUtils.clamp(nz, wd.bounds.minZ, wd.bounds.maxZ);

    for (const c of wd.colliders) {
      const cMinY = c.minY ?? 0;
      const cMaxY = c.maxY ?? 4.0;
      if (playerFloorY + 0.25 > cMaxY || playerFloorY + 1.55 < cMinY) {
        continue;
      }
      const closestX = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - closestX;
      const dz = z - closestZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        const d = Math.sqrt(dSq);
        if (d > 0.0001) {
          const push = PLAYER_RADIUS - d;
          x += (dx / d) * push;
          z += (dz / d) * push;
        } else {
          z += PLAYER_RADIUS;
        }
      }
    }
    return [x, z];
  }

  private loop = (now: number): void => {
    if (this.suspended) {
      this.rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameAt) / 1000));
    this.lastFrameAt = now;
    this.elapsedSec += dt;

    if (this.worldData?.animatedFan) {
      this.worldData.animatedFan.rotation.y += dt * 7.5;
    }
    if (this.worldData) {
      const pulse = 0.85 + Math.sin(this.elapsedSec * 4) * 0.2;
      for (const r of this.worldData.beaconRings) {
        r.scale.setScalar(pulse);
      }
    }

    if (this.phase === 'playing') {
      this.updateSimulation(dt);
    } else if (this.phase === 'menu') {
      this.updateMenuShowcase(dt);
    }

    this.updateWeather(dt);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateMenuShowcase(dt: number): void {
    const start = this.worldData?.playerStart ?? { x: 0, y: 0, z: 3, yaw: 0 };
    this.heroRig.group.position.set(start.x, start.y, start.z);
    this.heroRig.group.rotation.set(0, start.yaw + Math.sin(this.elapsedSec * 0.45) * 0.25, 0);
    this.lockRingMesh.visible = false;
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

    const orbitAngle = start.yaw + Math.sin(this.elapsedSec * 0.35) * 0.16;
    const camX = start.x + Math.sin(orbitAngle) * 3.35;
    const camZ = start.z + Math.cos(orbitAngle) * 3.35;
    this.camera.position.set(camX, start.y + 2.15, camZ);
    this.camera.lookAt(start.x - Math.sin(orbitAngle) * 2.5, start.y + 1.38, start.z - Math.cos(orbitAngle) * 2.5);
  }

  private updateSimulation(dt: number): void {
    // 1. Timer countdown
    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    if (this.timeLeftSec <= 0) {
      this.triggerGameOver('time');
      return;
    }

    // 2. Keyboard & Joystick Free-Roam Movement + Camera Turn
    const turnIn =
      (this.keys.has('ArrowLeft') || this.keys.has('KeyQ') ? 1 : 0) -
      (this.keys.has('ArrowRight') || this.keys.has('KeyC') ? 1 : 0);
    if (turnIn !== 0) {
      this.yaw += turnIn * 2.25 * dt;
    }

    const kbFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const kbStrafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);

    const moveFwd = THREE.MathUtils.clamp(kbFwd - this.joyY, -1, 1);
    const moveStrafe = THREE.MathUtils.clamp(kbStrafe + this.joyX, -1, 1);
    const mag = Math.hypot(moveFwd, moveStrafe);
    this.isMoving = mag > 0.08;

    if (this.isMoving) {
      const norm = mag > 1 ? 1 / mag : 1;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const moveSpeed = this.adsZoom ? 5.1 : 7.6;
      const stepX = (fwdX * moveFwd + rightX * moveStrafe) * norm * moveSpeed * dt;
      const stepZ = (fwdZ * moveFwd + rightZ * moveStrafe) * norm * moveSpeed * dt;

      // Slide cleanly per axis against active floor walls & city buildings!
      const [rx] = this.resolveCollision(this.playerX + stepX, this.playerZ, this.playerY);
      this.playerX = rx;
      const [, rz] = this.resolveCollision(this.playerX, this.playerZ + stepZ, this.playerY);
      this.playerZ = rz;
    }

    // Multi-floor Staircase & 2F Rooftop Elevation + Jump physics
    const baseFloorY = this.worldData
      ? resolveFloorElevation(this.playerX, this.playerZ, this.playerY, this.worldData)
      : 0;
    if (this.jumpVelY > 0 || this.playerY > baseFloorY + 0.01) {
      this.playerY += this.jumpVelY * dt;
      this.jumpVelY -= 26 * dt;
      if (this.playerY <= baseFloorY) {
        this.playerY = baseFloorY;
        this.jumpVelY = 0;
      }
    } else {
      this.playerY = THREE.MathUtils.lerp(this.playerY, baseFloorY, Math.min(1, dt * 16));
    }
    const airHeight = Math.max(0, this.playerY - baseFloorY);

    // Smooth ADS Scope FOV transition
    const desiredFov = this.adsZoom ? 42 : 64;
    if (Math.abs(this.camera.fov - desiredFov) > 0.25) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, desiredFov, Math.min(1, dt * 12));
      this.camera.updateProjectionMatrix();
    }

    // Shrinking mosquito-net zone
    if (this.level.hasShrinkZone) {
      const minZone = this.level.huntZone === 'city' ? 16 : 11;
      const maxZone = this.level.huntZone === 'city' ? 46 : 32;
      const progress = THREE.MathUtils.clamp(
        1 - this.timeLeftSec / Math.max(20, this.level.timeLimitSec ?? 120),
        0,
        1
      );
      this.zoneRadius = THREE.MathUtils.lerp(maxZone, minZone, progress);
      this.zoneRingMesh.visible = true;
      this.zoneRingMesh.scale.set(this.zoneRadius, 1, this.zoneRadius);
      const distCenter = Math.hypot(this.playerX, this.playerZ);
      this.zoneOutside = distCenter > this.zoneRadius;
      if (this.zoneOutside) {
        this.zoneOutsideSec += dt;
        if (this.zoneOutsideSec >= 2.6) {
          this.zoneOutsideSec = 0;
          this.hearts = Math.max(0, this.hearts - 1);
          this.bitesTaken += 1;
          this.killFeedText = '🔵 SWARM ZONE DAMAGE! Run inside the Blue Circle!';
          this.killFeedTimer = 2.4;
          nativeBridge.haptic('hit');
          if (this.hearts <= 0) {
            this.triggerGameOver('bites');
            return;
          }
        }
      } else {
        this.zoneOutsideSec = Math.max(0, this.zoneOutsideSec - dt * 0.8);
      }
    } else {
      this.zoneOutside = false;
      this.zoneRingMesh.visible = false;
    }

    if (this.killFeedTimer > 0) {
      this.killFeedTimer = Math.max(0, this.killFeedTimer - dt);
      if (this.killFeedTimer === 0) {
        this.killFeedText = '';
      }
    }

    // Cooldowns & reload
    if (this.biteCooldown > 0) this.biteCooldown = Math.max(0, this.biteCooldown - dt);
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
      this.shockwaveExpand += dt * 18;
      this.heroRig.targetRingMesh.scale.setScalar(this.shockwaveExpand);
      (this.heroRig.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0,
        1 - this.shockwaveExpand / 11
      );
      if (this.shockwaveExpand > 11) {
        this.shockwaveExpand = 0;
        (this.heroRig.targetRingMesh.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    // Hero Transform & Pose
    this.heroRig.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.heroRig.group.rotation.set(0, this.yaw, 0);
    this.heroRig.updatePose(dt, {
      mode: airHeight > 0.08 ? 'jump' : this.isMoving ? 'sprint' : 'idle',
      elapsedSec: this.elapsedSec,
      jumpY: airHeight,
      jumpVelY: this.jumpVelY,
      lateralLean: -moveStrafe * 0.14,
      swingProgress,
      shootRecoil: this.shootRecoil,
      aimYaw: 0,
      aimPitch: this.pitch,
      shockwaveReady: this.batChargePct >= 100,
    });

    // Third-person over-shoulder Camera with 2F height support & wall clamping
    const camPull = this.adsZoom ? 2.25 : 3.4;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    let desiredCamX = this.playerX + sinY * camPull + cosY * 0.72;
    let desiredCamZ = this.playerZ + cosY * camPull - sinY * 0.72;
    const desiredCamY = 2.08 + this.playerY - this.pitch * 1.6;
    if (this.worldData) {
      desiredCamX = THREE.MathUtils.clamp(desiredCamX, this.worldData.bounds.minX - 0.1, this.worldData.bounds.maxX + 0.1);
      desiredCamZ = THREE.MathUtils.clamp(desiredCamZ, this.worldData.bounds.minZ - 0.1, this.worldData.bounds.maxZ + 0.1);
    }
    this.camera.position.set(desiredCamX, Math.max(baseFloorY + 1.2, desiredCamY), desiredCamZ);
    const lookX = this.playerX - sinY * 18;
    const lookZ = this.playerZ - cosY * 18;
    const lookY = 1.55 + this.playerY + this.pitch * 10;
    this.camera.lookAt(lookX, lookY, lookZ);

    // Spawn bugs up to stage concurrency
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.bugs.length < this.level.maxConcurrent) {
      this.spawnTimer = 1.35;
      const nearBoss = this.level.isBossLevel && !this.bossSpawned && this.kills >= Math.floor(this.level.targetKills * 0.55);
      if (nearBoss) {
        this.bossSpawned = true;
        this.spawnBugAtSpot(undefined, true);
      } else if (this.mode === 'endless' || this.kills + this.bugs.length < this.level.targetKills + 2) {
        this.spawnBugAtSpot();
      }
    }

    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.pickupTimer = 7.5;
      this.spawnPickup();
    }

    // Update Mosquitoes: Room/Street Patrol, Alert Chase, & 3/5 Bite Damage!
    let inBatRange = false;
    let nearestBug: HuntBug | null = null;
    let nearestDist = Infinity;

    for (let i = this.bugs.length - 1; i >= 0; i--) {
      const b = this.bugs[i];
      if (b.knockedOut) {
        b.koLife -= dt;
        b.y -= 5.2 * dt;
        b.mesh.position.set(b.x, Math.max(0.2, b.y), b.z);
        b.mesh.rotation.z += dt * 10;
        if (b.koLife <= 0) {
          this.scene.remove(b.mesh);
          this.bugs.splice(i, 1);
        }
        continue;
      }

      const dx = this.playerX - b.x;
      const dz = this.playerZ - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestBug = b;
      }
      if (dist <= 3.9) {
        inBatRange = true;
      }

      b.bobPhase += dt * 7;
      const flap = Math.sin(this.elapsedSec * 44 + i) * 0.65;
      b.wingL.rotation.z = flap;
      b.wingR.rotation.z = -flap;

      if (dist < 18 || b.kind === 'boss') {
        // Chase gamer with light evasive wobble & vertical tracking across floors!
        const speed = (b.kind === 'boss' ? 3.5 : b.kind === 'singer' ? 4.3 : 3.7) * this.level.speedMultiplier;
        const inv = 1 / Math.max(0.1, dist);
        const weave = Math.sin(this.elapsedSec * 3.5 + i) * 1.1;
        b.x += (dx * inv * speed - dz * inv * weave) * dt;
        b.z += (dz * inv * speed + dx * inv * weave) * dt;
        b.y += (this.playerY + 1.5 - b.y) * Math.min(1, dt * 1.35);
      } else {
        // Hover/patrol around room/street breeding spot waiting to be found!
        const orbA = this.elapsedSec * 1.1 + i * 1.9;
        const tx = b.homeX + Math.cos(orbA) * 2.1;
        const tz = b.homeZ + Math.sin(orbA) * 2.1;
        b.x += (tx - b.x) * Math.min(1, dt * 2.2);
        b.z += (tz - b.z) * Math.min(1, dt * 2.2);
      }

      const bobY = b.y + Math.sin(b.bobPhase) * 0.14;
      b.mesh.position.set(b.x, bobY, b.z);
      b.mesh.lookAt(this.playerX, this.playerY + 1.45, this.playerZ);

      // Bite Check! (Respects vertical floor height so 1F bugs don't bite through 2F slab)
      if (dist <= 1.25 && Math.abs(b.y - (this.playerY + 1.2)) <= 2.3 && this.biteCooldown <= 0) {
        this.biteCooldown = 1.15;
        this.hearts = Math.max(0, this.hearts - 1);
        this.bitesTaken += 1;
        this.combo = 0;
        this.killFeedText = `🦟 BITTEN by ${b.kind.toUpperCase()}! (${this.hearts}/${this.maxHearts} HP)`;
        this.killFeedTimer = 2.2;
        nativeBridge.haptic('hit');
        audioEngine.playMeme('memeBaapRe', true);

        // Knock mosquito slightly back so player can retaliate with Bat/Gun
        const pushInv = 1 / Math.max(0.2, dist);
        b.x -= dx * pushInv * 2.6;
        b.z -= dz * pushInv * 2.6;
        this.spawnSparks(this.playerX, this.playerY + 1.5, this.playerZ, 0xfb7185, 10);
        this.emitHud(nearestBug, nearestDist);

        if (this.hearts <= 0) {
          this.triggerGameOver('bites');
          return;
        }
      }
    }
    this.batInRange = inBatRange;

    // Update Plasma Bolts
    let boltHit = false;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const p = this.bolts[i];
      p.life -= dt;
      const seg = new THREE.Line3(p.pos.clone(), p.pos.clone().addScaledVector(p.vel, dt));
      p.pos.copy(seg.end);
      p.mesh.position.copy(p.pos);

      let hit = false;
      const closePt = new THREE.Vector3();
      const bCenter = new THREE.Vector3();
      for (const b of this.bugs) {
        if (b.knockedOut) continue;
        bCenter.set(b.x, b.y + Math.sin(b.bobPhase) * 0.14, b.z);
        seg.closestPointToPoint(bCenter, true, closePt);
        if (closePt.distanceTo(bCenter) <= b.hitRadius + 0.3) {
          this.damageBug(b, 1, false, false);
          this.hitAttacks += 1;
          boltHit = true;
          hit = true;
          break;
        }
      }

      if (hit || p.life <= 0) {
        this.scene.remove(p.mesh);
        this.bolts.splice(i, 1);
      }
    }
    if (boltHit) {
      nativeBridge.haptic('hit');
      this.emitHud(nearestBug, nearestDist);
    }

    // Collect supply crates (Ammo, Medkit, Shotgun, Carbine, Adrenaline/Battery)
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.bobPhase += dt * 3.5;
      pk.mesh.position.y = pk.y + Math.sin(pk.bobPhase) * 0.15;
      pk.mesh.rotation.y += dt * 2.2;

      if (Math.hypot(pk.x - this.playerX, pk.z - this.playerZ) <= 1.65 && Math.abs(pk.y - (this.playerY + 0.7)) <= 1.9) {
        if (pk.kind === 'ammo') {
          this.bulletsRemaining += 8;
          this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.blasterAmmo + 8);
          this.killFeedText = '📦 LOOTED +8 AMMO CRATE!';
        } else if (pk.kind === 'medkit') {
          if (this.hearts < this.maxHearts) {
            this.hearts += 1;
            this.bitesTaken = Math.max(0, this.maxHearts - this.hearts);
          } else {
            this.timeLeftSec += 15;
          }
          this.killFeedText = '🩹 MEDKIT APPLIED! (+1 HP / +15s)';
        } else if (pk.kind === 'shotgun') {
          this.weaponKind = 'shotgun';
          this.bulletsRemaining += 6;
          this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.blasterAmmo + 6);
          this.killFeedText = '💥 EQUIPPED SPREAD SHOTGUN (5-Pellet Blast)!';
        } else if (pk.kind === 'carbine') {
          this.weaponKind = 'carbine';
          this.bulletsRemaining += 10;
          this.blasterAmmo = Math.min(MAX_CLIP_AMMO, this.blasterAmmo + 10);
          this.killFeedText = '🔥 EQUIPPED RAPID CARBINE (+10 Ammo)!';
        } else if (pk.kind === 'adrenaline' || pk.kind === 'time') {
          this.timeLeftSec += 12;
          this.batChargePct = Math.min(100, this.batChargePct + 45);
          this.killFeedText = '💉 ADRENALINE SHOT! (+12s & +45% Bat Zap)';
        } else {
          this.batChargePct = Math.min(100, this.batChargePct + 35);
          this.killFeedText = '⚡ BAT BATTERY CHARGED (+35%)!';
        }
        this.killFeedTimer = 2.6;
        audioEngine.playPowerUp('coil');
        nativeBridge.haptic('hit');
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.vy -= 14 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.scale.setScalar(Math.max(0.05, s.life / 0.38));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }

    // Lock-on ring + laser reticle update
    const aimNdc = new THREE.Vector2(this.mouseMoved ? this.hoverNdc.x : 0, this.mouseMoved ? this.hoverNdc.y : 0.04);
    this.lockedBug = this.pickMosquitoAtNdc(aimNdc.x, aimNdc.y);
    const muzzleWorld = new THREE.Vector3();
    this.heroRig.getMuzzleWorldPosition(muzzleWorld);
    const posAttr = this.aimLaserLine.geometry.attributes.position as THREE.BufferAttribute;

    if (this.lockedBug) {
      const ly = this.lockedBug.y + Math.sin(this.lockedBug.bobPhase) * 0.12;
      this.lockRingMesh.visible = true;
      this.lockRingMesh.position.set(this.lockedBug.x, ly, this.lockedBug.z);
      this.lockRingMesh.lookAt(this.camera.position);
      this.lockRingMesh.scale.setScalar(this.lockedBug.kind === 'boss' ? 1.85 : 1.0);
      posAttr.setXYZ(0, muzzleWorld.x, muzzleWorld.y, muzzleWorld.z);
      posAttr.setXYZ(1, this.lockedBug.x, ly, this.lockedBug.z);
      posAttr.needsUpdate = true;
      this.aimLaserLine.visible = true;
    } else {
      this.lockRingMesh.visible = false;
      this.aimLaserLine.visible = false;
    }

    const rNdc = this.mouseMoved
      ? aimNdc
      : new THREE.Vector2(0, 0.04);
    this.callbacks.onReticleUpdate?.({
      xPct: ((rNdc.x + 1) * 0.5) * 100,
      yPct: ((1 - rNdc.y) * 0.5) * 100,
      locked: Boolean(this.lockedBug),
      visible: true,
    });

    const nearThreat = nearestDist < 5.5 ? Math.max(0.2, 1 - nearestDist / 5.5) : 0.25;
    audioEngine.updateBuzz(this.bugs.length, nearThreat, this.level.id >= 4);
    const hasSinger = this.bugs.some((b) => !b.knockedOut && b.kind === 'singer');
    audioEngine.updateSinging(hasSinger ? [0] : []);

    if (this.checkWinCondition()) return;

    this.hudSyncTimer -= dt;
    if (this.hudSyncTimer <= 0) {
      this.hudSyncTimer = 0.12;
      this.emitHud(nearestBug, nearestDist);
    }
  }

  private formatRadarHint(bug: HuntBug | null, dist: number): string {
    if (!bug) return 'Scanning Area...';
    const ddx = bug.x - this.playerX;
    const ddz = bug.z - this.playerZ;
    const angleToBug = Math.atan2(-ddx, -ddz);
    let rel = angleToBug - this.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const dir =
      Math.abs(rel) < 0.55
        ? '⬆️ Ahead'
        : Math.abs(rel) > 2.45
          ? '⬇️ Behind'
          : rel > 0
            ? '⬅️ Left'
            : '➡️ Right';
    return `📍 ${Math.max(1, Math.round(dist))}m ${dir} · ${bug.roomLabel}`;
  }

  private checkWinCondition(): boolean {
    if (this.mode === 'campaign' && this.kills >= this.level.targetKills && !this.bossBug) {
      this.triggerWin();
      return true;
    }
    return false;
  }

  private emitHud(nearestBug: HuntBug | null = null, nearestDist = 0): void {
    const cityLabel = this.level.huntZone === 'city' ? `${storage.getCity()} OSM` : 'Dadaji\'s Haveli';
    const yawDeg = ((Math.round((-this.yaw * 180) / Math.PI) % 360) + 360) % 360;
    this.callbacks.onHudUpdate({
      mode: this.mode,
      playStyle: 'hunt3d',
      levelId: this.level.id,
      levelName: `${cityLabel} · ${this.level.name.replace(/^(Home|City) \d+:\s*/, '')}`,
      score: this.score,
      combo: this.combo,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      bitesCount: this.bitesTaken,
      maxBites: this.maxHearts,
      kills: this.kills,
      targetKills: this.level.targetKills,
      ammo: this.blasterAmmo,
      maxAmmo: MAX_CLIP_AMMO,
      blasterAmmo: this.blasterAmmo,
      blasterMaxAmmo: MAX_CLIP_AMMO,
      bulletsRemaining: this.bulletsRemaining,
      totalBullets: this.level.bulletBudget,
      reloadMs: Math.round(this.reloadTimer * 1000),
      bossActive: Boolean(this.bossBug),
      bossHpRatio: this.bossBug ? Math.max(0, this.bossBug.hp / this.bossBug.maxHp) : 0,
      racketMs: 0,
      coilMs: 0,
      scoreMultiplier: this.scoreMultiplier,
      shockwavePct: Math.round(this.batChargePct),
      batInRange: this.batInRange,
      timeLeftSec: Math.ceil(this.timeLeftSec),
      radarText: this.formatRadarHint(nearestBug, nearestDist),
      weaponKind: this.weaponKind,
      adsZoom: this.adsZoom,
      zoneRadius: this.level.hasShrinkZone ? Math.round(this.zoneRadius) : undefined,
      zoneOutside: this.zoneOutside,
      floorNum: this.playerY >= 3.2 ? 2 : 1,
      killFeed: this.killFeedText || undefined,
      yawDeg,
      miniMap: {
        px: this.playerX,
        pz: this.playerZ,
        yaw: this.yaw,
        zoneR: this.level.hasShrinkZone ? this.zoneRadius : 0,
        blocks: this.worldData?.miniMapBlocks ?? [],
        bugs: this.bugs.filter((b) => !b.knockedOut).map((b) => ({ x: b.x, z: b.z })),
        crates: this.pickups.map((p) => ({ x: p.x, z: p.z, kind: p.kind })),
      },
    });
  }

  private triggerWin(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'level_clear';
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.lockRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    audioEngine.stopBuzz();

    const acc = this.totalAttacks > 0 ? Math.min(100, Math.round((this.hitAttacks / this.totalAttacks) * 100)) : 85;
    if (acc >= 85) {
      this.unlockBadge('sharpshooter');
    }
    const stars = this.hearts >= this.maxHearts && this.timeLeftSec > 25 ? 3 : this.hearts >= 2 ? 2 : 1;
    const rank = computeWinningRank(
      acc,
      this.bulletsRemaining,
      this.level.bulletBudget,
      this.hearts,
      this.maxHearts
    );
    const coins = computeCampaignCoins(this.kills, stars, RANK_META[rank].bonusCoins);
    storage.recordHuntWin(this.level.id, this.score, stars, this.kills, acc, rank);
    audioEngine.playLevelClear();
    telemetry.log('level_clear', { game: 'hunt', levelId: this.level.id, score: this.score, rank });
    this.callbacks.onPhaseChange('level_clear', {
      mode: this.mode,
      playStyle: 'hunt3d',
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
      bulletsLeft: this.bulletsRemaining,
      totalBullets: this.level.bulletBudget,
      bitesTaken: this.bitesTaken,
      maxBites: this.maxHearts,
      coinsEarned: coins,
      revivedUsed: this.revivedUsed,
    });
  }

  private triggerGameOver(loseReason: 'bites' | 'time'): void {
    if (this.phase !== 'playing') return;
    this.phase = 'game_over';
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.lockRingMesh.visible = false;
    this.aimLaserLine.visible = false;
    this.callbacks.onReticleUpdate?.({ xPct: 50, yPct: 50, locked: false, visible: false });
    audioEngine.stopBuzz();

    const acc = this.totalAttacks > 0 ? Math.min(100, Math.round((this.hitAttacks / this.totalAttacks) * 100)) : 65;
    if (this.mode === 'campaign') {
      storage.consumeStaminaOnLoss(this.level.id, acc);
    } else {
      storage.recordHuntEndless(this.score, this.kills, acc);
    }
    audioEngine.playGameOverAlarm();
    telemetry.log('level_fail', { game: 'hunt', levelId: this.level.id, loseReason });
    this.callbacks.onPhaseChange('game_over', {
      mode: this.mode,
      playStyle: 'hunt3d',
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      kills: this.kills,
      remainingToWin: Math.max(0, this.level.targetKills - this.kills),
      maxCombo: this.maxCombo,
      accuracy: acc,
      stars: 0,
      bulletsLeft: this.bulletsRemaining,
      totalBullets: this.level.bulletBudget,
      bitesTaken: this.bitesTaken,
      maxBites: this.maxHearts,
      loseReason,
      coinsEarned: 0,
      revivedUsed: this.revivedUsed,
    });
  }

  private clientToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase !== 'playing' || this.suspended) return;
    this.keys.add(e.code);
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyB') && !e.repeat) {
      this.jump();
    }
    if ((e.code === 'KeyJ' || e.code === 'Enter') && !e.repeat) {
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
    if ((e.code === 'KeyV' || e.code === 'KeyF') && !e.repeat) {
      this.toggleScopeZoom();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.lookDown || (this.lookPointerId !== null && e.pointerId !== this.lookPointerId)) return;
    this.lookDown = false;
    this.lookPointerId = null;
    if (this.phase !== 'playing' || this.suspended) return;
    if (!this.lookDragged && e.button === 0) {
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.shootBlasterAt(ndc.x, ndc.y);
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.lookDown = false;
    this.lookPointerId = null;
  };

  private bindEvents(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.swingElectricBat();
      }
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.mouseMoved = false;
      this.hoverNdc.set(0, 0.04);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      audioEngine.unlock();
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.swingElectricBat();
        return;
      }
      this.lookDown = true;
      this.lookPointerId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.lookDragged = false;
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.hoverNdc.copy(ndc);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.phase !== 'playing' || this.suspended) return;
      const ndc = this.clientToNdc(e.clientX, e.clientY);
      this.hoverNdc.copy(ndc);
      if (e.pointerType === 'mouse') {
        this.mouseMoved = true;
      }
      if (!this.lookDown || (this.lookPointerId !== null && e.pointerId !== this.lookPointerId)) return;
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      if (Math.hypot(dx, dy) > 4) this.lookDragged = true;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.yaw -= dx * 0.0065;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, -0.55, 0.55);
    });

    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointercancel', this.handleBlur);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }
}
