import {
  getLevelConfig,
  getNightTheme,
  POWER_UP_META,
  type LevelConfig,
  type MosquitoKind,
  type PowerUpKind,
} from '../config/levels';
import { getStrings } from '../config/i18n';
import { getBlasterSkin } from '../config/profile';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { storage, type AchievementDef, type DdaModifiers } from '../services/Storage';
import { telemetry } from '../services/Telemetry';
import {
  LAYOUT,
  NOISE_MAX,
  RIFLE_MUZZLE_DIST,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BulletTracer,
  type CoinTarget,
  type FloatingPowerUp,
  type FloatingText,
  type GeckoHelper,
  type HudSnapshot,
  type ImpactEffect,
  type InteractivePropsState,
  type Mosquito,
  type Particle,
  type ShellCasing,
  type SleeperState,
  type SoundWaveRing,
  type ZzzBubble,
} from './Entities';
import {
  CLUTCH_SAVE_BONUS,
  RANK_META,
  computeCampaignCoins,
  computeComboMultiplier,
  computeWinningRank,
  isClutchSave,
  isFeverCombo,
  type RankGrade,
} from './GameRules';
import { CartoonRenderer } from './Renderer';
import { Coach } from './Coach';
import { Camera2D } from '../core/Camera2D';
import { GameLoop } from '../core/GameLoop';
import { Pool } from '../core/Pool';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'level_clear' | 'game_over';

export interface StartRunOptions {
  scoreMultiplier?: number;
  starterPowerUp?: PowerUpKind;
  extraHeart?: boolean;
  /** First-run night: show coach hints and soften noise. */
  tutorial?: boolean;
}

export interface RunSummary {
  mode: 'campaign' | 'endless';
  playStyle?: 'sniper' | 'runner3d' | 'hunt3d';
  levelId: number;
  levelName: string;
  score: number;
  kills: number;
  remainingToWin: number;
  maxCombo: number;
  accuracy: number;
  stars: number;
  rank?: RankGrade;
  rankTitle?: string;
  bulletsLeft?: number;
  totalBullets?: number;
  bitesTaken?: number;
  maxBites?: number;
  loseReason?: 'bites' | 'ammo' | 'time' | 'woke';
  coinsEarned: number;
  revivedUsed: boolean;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase, summary?: RunSummary) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onAchievementUnlock?: (badge: AchievementDef) => void;
  onReticleUpdate?: (reticle: { xPct: number; yPct: number; locked: boolean; visible: boolean }) => void;
}

const CLIP_SIZE = 6;
const RELOAD_DURATION_MS = 450;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new CartoonRenderer();
  private callbacks: EngineCallbacks;

  private phase: GamePhase = 'menu';
  private mode: 'campaign' | 'endless' = 'campaign';
  private level: LevelConfig = getLevelConfig(1);
  private dda: DdaModifiers = storage.computeDdaModifiers(1);

  private rafId = 0;
  /** Fixed 60 Hz simulation + hit-stop (core/GameLoop). */
  private readonly gameLoop = new GameLoop(
    { fixedUpdate: (dt) => this.tick(dt), render: () => this.renderFrame() },
    60,
  );
  /** Trauma-based screen shake (core/Camera2D). */
  private readonly camera = new Camera2D({ maxOffset: 9, maxAngle: 0.022, decayPerSec: 1.9 });
  private readonly particlePool = new Pool<Particle>(
    () => ({ x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '', lifeMs: 0, maxLifeMs: 0 }),
    undefined,
    64,
  );
  private suspended = false;
  private activePointerId: number | null = null;
  private lastFrameAt = 0;
  private elapsedSec = 0;
  private hudSyncTimer = 0;

  private viewScale = 1;
  private viewOffsetX = 0;
  private viewOffsetY = 0;
  private pointerDownActive = false;
  private touchFiredOnDown = false;
  private keysHeld = { left: false, right: false };
  private dangerLevel = 0;

  // Run state
  private nextId = 1;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private maxCombo = 0;
  private totalShots = 0;
  private hitShots = 0;
  private scoreMultiplier = 1;
  private revivedUsed = false;

  // 6-shot clip backed by finite per-night bullet budget
  private ammo = CLIP_SIZE;
  private bulletsRemaining = 13;
  private totalBullets = 13;
  private consecutiveMisses = 0;
  private reloadMs = 0;

  // Silent-sniper systems: Grandpa's wake meter + shootable ammo coins
  private noise = 0;
  private noiseQuietMs = 0;
  private noiseWarned = 0;
  private coins: CoinTarget[] = [];
  private coinSpawnMs = 4000;
  private outOfAmmoMs = 0;
  private coach = new Coach(false);

  private spawnTimerMs = 0;
  private midWaveTriggered = false;
  private bossSpawned = false;
  private emperorPhase2Triggered = false;
  private emperorPhase3Triggered = false;
  private zzzTimerMs = 0;

  private racketMs = 0;
  private coilMs = 0;
  private screenFlashMs = 0;
  private screenFlashColor = '#ff4d6d';

  private mosquitoes: Mosquito[] = [];
  private powerUps: FloatingPowerUp[] = [];
  private impacts: ImpactEffect[] = [];
  private tracers: BulletTracer[] = [];
  private casings: ShellCasing[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private zzzs: ZzzBubble[] = [];
  private soundWaves: SoundWaveRing[] = [];
  private gecko: GeckoHelper = {
    active: false,
    x: 80,
    y: 170,
    dir: 1,
    speed: 54,
    snackCooldownMs: 3200,
    scaredTimerMs: 0,
    snacksEaten: 0,
  };
  private props: InteractivePropsState = {
    fanAngle: 0,
    fanTurboMs: 0,
    alarmCooldownMs: 0,
    alarmRingingMs: 0,
    alarmCycleMs: 6500,
    alarmFrenzyMs: 0,
    lampOff: false,
    emergencyLightMs: 0,
    windX: 0,
    windCycleMs: 3200,
    discoBeatMs: 3200,
  };

  private sleeper: SleeperState = {
    hearts: 4,
    maxHearts: 4,
    mood: 'sleeping',
    moodTimerMs: 0,
    shakeTimerMs: 0,
    breathPhase: 0,
    targetX: LAYOUT.grandpa.x,
    targetY: LAYOUT.grandpa.y,
    gunPivotX: LAYOUT.gunPivot.x,
    gunPivotY: LAYOUT.gunPivot.y,
    gunAngle: -Math.PI / 2.2,
    aimX: 480,
    aimY: 180,
    rayEndX: 480,
    rayEndY: 40,
    isAiming: false,
    aimLockedOn: false,
    recoilTimerMs: 0,
    muzzleFlashMs: 0,
    speechBubble: null,
  };

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context =
      canvas.getContext('2d', { alpha: false, desynchronized: true }) ?? canvas.getContext('2d');
    if (!context) {
      throw new Error('2D Canvas context unavailable');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.bindEvents();
    this.resize();
    this.lastFrameAt = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    audioEngine.stopBuzz();
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.pointerDownActive = false;
      this.activePointerId = null;
      this.keysHeld = { left: false, right: false };
    } else if (!this.rafId) {
      this.lastFrameAt = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  startCampaignLevel(levelId: number, options?: StartRunOptions): void {
    this.mode = 'campaign';
    this.level = getLevelConfig(levelId);
    this.dda = storage.computeDdaModifiers(levelId);
    this.resetRunState(options);
    this.phase = 'playing';

    audioEngine.playMeme('memeChalo', true);
    const theme = getNightTheme(levelId);
    const prefix = this.level.isBossLevel
      ? '👑 BOSS: '
      : this.level.role === 'spike'
        ? '🔥 HARD: '
        : '🌙 ';
    this.addFloatingText(WORLD_WIDTH / 2, 195, `${prefix}${this.level.name.toUpperCase()}`, '#ffd166', 1.15);
    this.addFloatingText(WORLD_WIDTH / 2, 228, `${theme.label} · ${this.level.twistLabel}`, '#38bdf8', 0.86);
    if (this.dda.statusLabel === 'Spicy!') {
      this.addFloatingText(WORLD_WIDTH / 2, 258, '🌶️ WIN STREAK! EXTRA CHALLENGE!', '#fb7185', 0.95);
    } else if (this.dda.statusLabel === 'Mercy') {
      this.addFloatingText(WORLD_WIDTH / 2, 258, '🍀 EXTRA POWER-UPS ACTIVE!', '#4ade80', 0.95);
    }

    telemetry.log('level_start', { game: 'sleeper', mode: 'campaign', levelId: this.level.id });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  startEndlessMode(options?: StartRunOptions): void {
    this.mode = 'endless';
    this.level = getLevelConfig(1);
    this.dda = { speedScale: 1, spawnScale: 1, dodgeBonus: 0.08, powerUpBonus: 0.04, statusLabel: 'Flow' };
    this.resetRunState(options);
    this.phase = 'playing';
    audioEngine.playMeme('memeChalo', true);
    this.addFloatingText(WORLD_WIDTH / 2, 210, '♾️ ENDLESS NIGHT LOOP!', '#38bdf8', 1.25);
    telemetry.log('level_start', { game: 'sleeper', mode: 'endless', levelId: 1 });
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.pointerDownActive = false;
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
    this.pointerDownActive = false;
    this.mosquitoes = [];
    this.powerUps = [];
    this.impacts = [];
    this.tracers = [];
    this.casings = [];
    this.texts = [];
    this.sleeper.mood = 'sleeping';
    this.sleeper.isAiming = false;
    this.sleeper.speechBubble = null;
    audioEngine.stopBuzz();
    this.callbacks.onPhaseChange('menu');
  }

  revive(extraHearts = 2): void {
    if (this.phase !== 'game_over') return;
    this.revivedUsed = true;
    // Refund the stamina spent on this run when player watches the Revive Ad
    if (this.mode === 'campaign') {
      const info = storage.getStaminaInfo();
      if (info.stamina < info.max) {
        storage.getData().stamina = Math.min(info.max, info.stamina + 1);
      }
    }
    this.sleeper.hearts = Math.max(this.sleeper.hearts, Math.min(this.sleeper.maxHearts, extraHearts));
    this.sleeper.mood = 'sleeping';
    this.sleeper.moodTimerMs = 0;
    this.mosquitoes = [];
    this.noise = 0;
    this.noiseWarned = 0;
    this.outOfAmmoMs = 0;
    this.bulletsRemaining = Math.max(this.bulletsRemaining, 10);
    this.totalBullets = Math.max(this.totalBullets, this.bulletsRemaining);
    this.ammo = Math.min(CLIP_SIZE, this.bulletsRemaining);
    this.reloadMs = 0;
    this.racketMs = 5000;
    this.phase = 'playing';
    this.lastFrameAt = performance.now();
    audioEngine.playPowerUp('pillow');
    audioEngine.playMeme('memeYeLe', true);
    this.addFloatingText(WORLD_WIDTH / 2, 420, 'SECOND WIND! +10 BULLETS & ZAP!', '#4ade80', 1.12);
    this.callbacks.onPhaseChange('playing');
    this.emitHud();
  }

  private resetRunState(options?: StartRunOptions): void {
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalShots = 0;
    this.hitShots = 0;
    this.consecutiveMisses = 0;
    this.scoreMultiplier = options?.scoreMultiplier ?? 1;
    this.revivedUsed = false;
    this.pointerDownActive = false;
    this.keysHeld = { left: false, right: false };
    this.dangerLevel = 0;

    this.totalBullets = this.mode === 'campaign' ? this.level.bulletBudget : 22;
    this.bulletsRemaining = this.totalBullets;
    this.ammo = Math.min(CLIP_SIZE, this.bulletsRemaining);
    this.reloadMs = 0;
    this.noise = 0;
    this.noiseQuietMs = 0;
    this.noiseWarned = 0;
    this.camera.reset();
    this.gameLoop.reset();
    this.coach = new Coach(Boolean(options?.tutorial));
    this.coach.stepChanged.connect((step) => {
      telemetry.log('tutorial_step', { step });
      if (step === 'coin') this.spawnTutorialCoin();
    });
    this.coins = [];
    this.coinSpawnMs = 3500;
    this.outOfAmmoMs = 0;
    this.spawnTimerMs = 220;
    this.midWaveTriggered = false;
    this.bossSpawned = false;
    this.emperorPhase2Triggered = false;
    this.emperorPhase3Triggered = false;
    this.racketMs = options?.starterPowerUp === 'racket' ? POWER_UP_META.racket.durationMs : 0;
    this.coilMs = options?.starterPowerUp === 'coil' ? POWER_UP_META.coil.durationMs : 0;
    this.screenFlashMs = 0;

    this.mosquitoes = [];
    this.powerUps = [];
    this.impacts = [];
    this.tracers = [];
    this.casings = [];
    this.particles = [];
    this.texts = [];
    this.zzzs = [];
    this.soundWaves = [];
    this.props = {
      fanAngle: 0,
      fanTurboMs: 0,
      alarmCooldownMs: 0,
      alarmRingingMs: 0,
      alarmCycleMs: 6500,
      alarmFrenzyMs: 0,
      lampOff: false,
      emergencyLightMs: 0,
      windX: this.level.mechanic === 'fan_wind' ? 88 : 0,
      windCycleMs: 3600,
      discoBeatMs: 3200,
    };
    this.gecko = {
      active: this.level.mechanic === 'gecko',
      x: 80,
      y: LAYOUT.gecko.y,
      dir: 1,
      speed: 54,
      snackCooldownMs: 3200,
      scaredTimerMs: 0,
      snacksEaten: 0,
    };

    const maxH = this.level.maxHearts + (options?.extraHeart ? 1 : 0);
    this.sleeper.maxHearts = maxH;
    this.sleeper.hearts = maxH;
    this.sleeper.mood = 'sleeping';
    this.sleeper.moodTimerMs = 0;
    this.sleeper.shakeTimerMs = 0;
    this.sleeper.isAiming = true;
    this.sleeper.aimLockedOn = false;
    // Chhotu starts aiming into the middle of the room, not straight up through his own face.
    const startAimX = WORLD_WIDTH / 2;
    const startAimY = 170;
    this.sleeper.gunAngle = Math.atan2(startAimY - this.sleeper.gunPivotY, startAimX - this.sleeper.gunPivotX);
    this.sleeper.aimX = startAimX;
    this.sleeper.aimY = startAimY;
    this.sleeper.rayEndX = startAimX;
    this.sleeper.rayEndY = startAimY;
    this.sleeper.recoilTimerMs = 0;
    this.sleeper.muzzleFlashMs = 0;
    this.sleeper.speechBubble = null;
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(this.canvas);
    }
    this.canvas.addEventListener('pointerdown', (e) => this.handlePointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    window.addEventListener('pointerup', (e) => this.handlePointerUp(e));
    window.addEventListener('pointercancel', () => {
      this.pointerDownActive = false;
      this.activePointerId = null;
      this.sleeper.isAiming = false;
    });
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.pointerDownActive) {
        this.sleeper.isAiming = false;
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'playing') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keysHeld.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keysHeld.right = true;
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        audioEngine.unlock();
        this.sleeper.isAiming = true;
        this.refreshAimLock();
        this.fireShot(this.sleeper.aimX, this.sleeper.aimY, this.sleeper.rayEndX, this.sleeper.rayEndY);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        this.manualReload();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keysHeld.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keysHeld.right = false;
    });

    window.addEventListener('blur', () => {
      this.pointerDownActive = false;
      this.activePointerId = null;
      this.keysHeld.left = false;
      this.keysHeld.right = false;
    });
  }

  manualReload(): void {
    if (
      this.phase !== 'playing' ||
      this.racketMs > 0 ||
      this.reloadMs > 0 ||
      this.ammo >= Math.min(CLIP_SIZE, this.bulletsRemaining)
    ) {
      return;
    }
    this.ammo = 0;
    this.reloadMs = RELOAD_DURATION_MS;
    audioEngine.playReloadClick(false);
    nativeBridge.haptic('ui');
    this.addFloatingText(this.sleeper.gunPivotX, this.sleeper.gunPivotY - 26, '🔄 RELOADING...', '#38bdf8', 0.95);
    this.emitHud();
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
  }

  private toWorldCoords(event: PointerEvent): { wx: number; wy: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, rect.width);
    const canvasX = (event.clientX - rect.left) * dpr;
    const canvasY = (event.clientY - rect.top) * dpr;

    const wx = Math.max(0, Math.min(WORLD_WIDTH, (canvasX - this.viewOffsetX) / this.viewScale));
    const wy = Math.max(0, Math.min(WORLD_HEIGHT, (canvasY - this.viewOffsetY) / this.viewScale));
    return { wx, wy };
  }

  private updateAimTarget(wx: number, wy: number): void {
    // Allow aiming from anywhere on screen (even near bottom edge on mobile)
    const refY = wy > this.sleeper.gunPivotY - 32 ? this.sleeper.gunPivotY - 140 : wy;
    let angle = Math.atan2(refY - this.sleeper.gunPivotY, wx - this.sleeper.gunPivotX);
    // Clamp upward aiming arc (-165 deg to -15 deg) so gun always shoots into the room
    angle = Math.max(-Math.PI * 0.92, Math.min(-Math.PI * 0.08, angle));

    this.sleeper.aimX = wx;
    this.sleeper.aimY = Math.min(wy, this.sleeper.gunPivotY - 24);
    this.sleeper.isAiming = true;
    this.sleeper.gunAngle = angle;
    this.refreshAimLock();
    this.coach.onAim();
  }

  private computeRayRoomEnd(startX: number, startY: number, angle: number): { x: number; y: number } {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let tMax = 1200;

    if (cos > 0.001) tMax = Math.min(tMax, (WORLD_WIDTH - startX) / cos);
    else if (cos < -0.001) tMax = Math.min(tMax, (0 - startX) / cos);

    if (sin < -0.001) tMax = Math.min(tMax, (0 - startY) / sin);
    else if (sin > 0.001) tMax = Math.min(tMax, (WORLD_HEIGHT - startY) / sin);

    tMax = Math.max(20, tMax);
    return {
      x: startX + cos * tMax,
      y: startY + sin * tMax,
    };
  }

  private getRayTolerance(isZap: boolean): number {
    if (isZap) return 8;
    const skinId = storage.getData().equippedSkin;
    return skinId === 'chappal' ? 6 : 3;
  }

  private hasTargetNear(wx: number, wy: number, pad = 1): boolean {
    for (const m of this.mosquitoes) {
      if (Math.hypot(wx - m.x, wy - m.y) <= m.hitRadius + pad) return true;
    }
    for (const p of this.powerUps) {
      if (Math.hypot(wx - p.x, wy - p.y) <= p.radius + pad) return true;
    }
    return false;
  }

  private findRayHitIndices(
    muzzleX: number,
    muzzleY: number,
    roomEndX: number,
    roomEndY: number,
    isZap: boolean
  ): number[] {
    const rayTol = this.getRayTolerance(isZap);
    const hits: Array<{ idx: number; dist: number }> = [];
    for (let i = 0; i < this.mosquitoes.length; i++) {
      const m = this.mosquitoes[i];
      if (this.distPointToSegment(m.x, m.y, muzzleX, muzzleY, roomEndX, roomEndY) <= m.hitRadius + rayTol) {
        hits.push({ idx: i, dist: Math.hypot(m.x - muzzleX, m.y - muzzleY) });
      }
    }
    hits.sort((a, b) => a.dist - b.dist);
    const skinId = storage.getData().equippedSkin;
    if (!isZap) {
      const pierceCap = skinId === 'belan' ? 2 : 1;
      return hits
        .slice(0, pierceCap)
        .map((h) => h.idx)
        .sort((a, b) => b - a);
    }
    // Descending order for safe splice during Zap multi-hit kills
    return hits.map((h) => h.idx).sort((a, b) => b - a);
  }

  private refreshAimLock(): void {
    if (!this.sleeper.isAiming) {
      this.sleeper.aimLockedOn = false;
      return;
    }

    const muzzleDist = RIFLE_MUZZLE_DIST;
    const muzzleX = this.sleeper.gunPivotX + Math.cos(this.sleeper.gunAngle) * muzzleDist;
    const muzzleY = this.sleeper.gunPivotY + Math.sin(this.sleeper.gunAngle) * muzzleDist;
    const roomEnd = this.computeRayRoomEnd(muzzleX, muzzleY, this.sleeper.gunAngle);

    const isZap = this.racketMs > 0;
    const rayTol = this.getRayTolerance(isZap);

    // Find closest target strictly intersected by the thin aim beam!
    let bestDist = Infinity;
    let lockedX = roomEnd.x;
    let lockedY = roomEnd.y;
    let found = false;

    for (const p of this.powerUps) {
      const hitRay = this.distPointToSegment(p.x, p.y, muzzleX, muzzleY, roomEnd.x, roomEnd.y) <= p.radius + 4;
      if (hitRay) {
        const d = Math.hypot(p.x - muzzleX, p.y - muzzleY);
        if (d < bestDist) {
          bestDist = d;
          lockedX = p.x;
          lockedY = p.y;
          found = true;
        }
      }
    }

    for (const m of this.mosquitoes) {
      const hitRay = this.distPointToSegment(m.x, m.y, muzzleX, muzzleY, roomEnd.x, roomEnd.y) <= m.hitRadius + rayTol;
      if (hitRay) {
        const d = Math.hypot(m.x - muzzleX, m.y - muzzleY);
        if (d < bestDist) {
          bestDist = d;
          lockedX = m.x;
          lockedY = m.y;
          found = true;
        }
      }
    }

    this.sleeper.aimLockedOn = found;
    this.sleeper.rayEndX = lockedX;
    this.sleeper.rayEndY = lockedY;
  }

  private handlePointerDown(event: PointerEvent): void {
    audioEngine.unlock();
    if (this.phase !== 'playing' || this.suspended) return;

    const coords = this.toWorldCoords(event);
    if (!coords) return;

    this.updateAimTarget(coords.wx, coords.wy);

    if (event.pointerType === 'mouse') {
      if (event.button === 0) {
        this.fireShot(this.sleeper.aimX, this.sleeper.aimY, this.sleeper.rayEndX, this.sleeper.rayEndY);
      }
      return;
    }

    if (this.sleeper.aimLockedOn || this.hasTargetNear(coords.wx, coords.wy, 1)) {
      this.touchFiredOnDown = true;
      this.pointerDownActive = false;
      this.activePointerId = null;
      this.fireShot(coords.wx, coords.wy, this.sleeper.rayEndX, this.sleeper.rayEndY);
      return;
    }

    this.touchFiredOnDown = false;
    this.pointerDownActive = true;
    this.activePointerId = event.pointerId;
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.phase !== 'playing' || this.suspended) return;
    if (event.pointerType !== 'mouse') {
      if (!this.pointerDownActive) return;
      if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
    }

    const coords = this.toWorldCoords(event);
    if (!coords) return;
    this.updateAimTarget(coords.wx, coords.wy);
  }

  private handlePointerUp(event: PointerEvent): void {
    if (event.pointerType === 'mouse') return;
    if (this.touchFiredOnDown) {
      this.touchFiredOnDown = false;
      return;
    }
    if (!this.pointerDownActive) return;
    if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
    this.pointerDownActive = false;
    this.activePointerId = null;
    if (this.phase !== 'playing' || this.suspended) return;

    const coords = this.toWorldCoords(event);
    if (coords) {
      this.updateAimTarget(coords.wx, coords.wy);
    }
    this.fireShot(this.sleeper.aimX, this.sleeper.aimY, this.sleeper.rayEndX, this.sleeper.rayEndY);
  }

  private fireShot(cursorX: number, cursorY: number, rayEndX: number, rayEndY: number): void {
    const isZap = this.racketMs > 0;

    // Truly limited bullets: with an empty rifle Chhotu can still grab a coin by tapping it.
    if (!isZap && this.bulletsRemaining <= 0) {
      const grabbed = this.coins.findIndex((c) => Math.hypot(c.x - cursorX, c.y - cursorY) <= c.radius + 16);
      if (grabbed >= 0) {
        this.collectCoin(grabbed, true);
      } else {
        audioEngine.playReloadClick(false);
        this.addFloatingText(this.sleeper.gunPivotX - 60, this.sleeper.gunPivotY - 48, 'NO BULLETS! TAP A COIN', '#fbbf24', 0.95);
      }
      return;
    }

    // 6-shot reload gate (bypassed when Zap Ammo is active!)
    if (!isZap && this.reloadMs > 0) {
      audioEngine.playReloadClick(false);
      this.addFloatingText(this.sleeper.gunPivotX, this.sleeper.gunPivotY - 30, 'RELOADING!', '#fb923c', 1.05);
      return;
    }

    if (!isZap) {
      this.bulletsRemaining = Math.max(0, this.bulletsRemaining - 1);
      this.ammo = Math.max(0, this.ammo - 1);
      this.coach.onShot();
      if (this.ammo <= 0 && this.bulletsRemaining > 0) {
        this.reloadMs = RELOAD_DURATION_MS;
        audioEngine.playReloadClick(false);
        this.addFloatingText(this.sleeper.gunPivotX, this.sleeper.gunPivotY - 26, '🔄 RELOADING...', '#38bdf8', 0.95);
      }
    }

    const muzzleDist = RIFLE_MUZZLE_DIST;
    const muzzleX = this.sleeper.gunPivotX + Math.cos(this.sleeper.gunAngle) * muzzleDist;
    const muzzleY = this.sleeper.gunPivotY + Math.sin(this.sleeper.gunAngle) * muzzleDist;
    const roomEnd = this.computeRayRoomEnd(muzzleX, muzzleY, this.sleeper.gunAngle);

    this.sleeper.recoilTimerMs = 130;
    this.sleeper.muzzleFlashMs = 100;
    nativeBridge.haptic('shot');

    this.casings.push({
      x: this.sleeper.gunPivotX + Math.cos(this.sleeper.gunAngle) * 18,
      y: this.sleeper.gunPivotY + Math.sin(this.sleeper.gunAngle) * 18,
      vx: (Math.cos(this.sleeper.gunAngle) >= 0 ? -1 : 1) * (45 + Math.random() * 45),
      vy: -130 - Math.random() * 50,
      rot: Math.random() * Math.PI,
      vRot: (Math.random() - 0.5) * 18,
      lifeMs: 750,
    });

    const skinId = storage.getData().equippedSkin;
    // 0. Ammo coins along the aim ray (quiet clink, refunds bullets)
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      if (this.distPointToSegment(c.x, c.y, muzzleX, muzzleY, roomEnd.x, roomEnd.y) <= c.radius + 4) {
        this.tracers.push({ x1: muzzleX, y1: muzzleY, x2: c.x, y2: c.y, lifeMs: 130, maxLifeMs: 130, isZap, skinId });
        audioEngine.playSilencedShot(0);
        this.addNoise(1);
        this.collectCoin(i, false);
        return;
      }
    }

    // 1. Check floating power-ups along the tight aim ray
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const p = this.powerUps[i];
      const hitRay = this.distPointToSegment(p.x, p.y, muzzleX, muzzleY, roomEnd.x, roomEnd.y) <= p.radius + 4;
      if (hitRay) {
        this.tracers.push({
          x1: muzzleX,
          y1: muzzleY,
          x2: p.x,
          y2: p.y,
          lifeMs: 130,
          maxLifeMs: 130,
          isZap,
          skinId,
        });
        audioEngine.playSilencedShot(0);
        this.collectPowerUp(i);
        return;
      }
    }

    this.totalShots += 1;

    // 2. Hit only targets strictly intersected by the gun's thin aim ray (zero side-hit magnet)
    const hitIndices = this.findRayHitIndices(muzzleX, muzzleY, roomEnd.x, roomEnd.y, isZap);

    if (hitIndices.length > 0) {
      const firstHit = this.mosquitoes[hitIndices[0]];
      const impactX = firstHit ? firstHit.x : rayEndX;
      const impactY = firstHit ? firstHit.y : rayEndY;

      this.tracers.push({
        x1: muzzleX,
        y1: muzzleY,
        x2: impactX,
        y2: impactY,
        lifeMs: 130,
        maxLifeMs: 130,
        isZap,
        skinId,
      });

      const bossProtected = this.mosquitoes.some((g) => g.kind === 'guard');
      let killedAny = false;
      let killedBoss = false;
      let killedSinger = false;
      let survivedArmor = false;
      let hitRealTarget = false;
      for (const idx of hitIndices) {
        const m = this.mosquitoes[idx];
        if (!m) continue;
        if (m.isDecoy) {
          this.mosquitoes.splice(idx, 1);
          this.combo = 0;
          audioEngine.playArmorBonk();
          this.addFloatingText(m.x, m.y - 16, '🎭 DECOY! MISSED!', '#c084fc', 0.95);
          continue;
        }
        hitRealTarget = true;
        if (m.kind === 'boss' && bossProtected) {
          m.flashTimer = 90;
          audioEngine.playArmorBonk();
          this.addFloatingText(m.x, m.y - 34, '🛡️ CLEAR GUARDS FIRST!', '#38bdf8', 0.95);
          continue;
        }
        const wasGuard = m.kind === 'guard';
        m.hp -= isZap ? 2 : 1;
        m.flashTimer = 110;
        if (m.hp <= 0) {
          killedAny = true;
          if (m.kind === 'boss') killedBoss = true;
          if (m.kind === 'singer') killedSinger = true;
          this.onMosquitoKilled(idx, isZap);
          if (wasGuard && this.level.mechanic === 'boss_guard') {
            const escort = this.spawnMosquito(Math.random() < 0.5 ? 'ninja' : 'normal');
            escort.state = 'diving';
            escort.targetX = this.sleeper.targetX;
            escort.targetY = this.sleeper.targetY;
            this.addFloatingText(escort.x, Math.max(110, escort.y), '⚔️ GUARD REVENGE!', '#fb7185', 0.95);
          }
        } else {
          survivedArmor = true;
          m.state = 'stunned';
          m.stateTimer = 650;
          if (m.kind === 'boss' && this.level.mechanic === 'emperor_boss') {
            this.handleEmperorBossPhase(m);
          }
          audioEngine.playArmorBonk();
          this.impacts.push({
            x: m.x,
            y: m.y,
            radius: 36,
            lifeMs: 260,
            maxLifeMs: 260,
            label: m.kind === 'tank' ? '🪖 TONK!' : 'BONK!',
            color: '#fb923c',
            isZap,
          });
        }
      }

      if (hitRealTarget) {
        this.hitShots += 1;
        this.consecutiveMisses = 0;
      } else {
        this.consecutiveMisses += 1;
      }

      if (survivedArmor && !killedAny && this.level.id >= 3) {
        const line = audioEngine.playMeme('memeEkSecond', false, 8500, this.getProgressRatio(), this.consecutiveMisses);
        if (line) this.sleeper.speechBubble = { text: line, lifeMs: 1200 };
      }

      this.addNoise(killedAny ? 3 : 4);
      audioEngine.playSilencedShot(killedAny ? this.combo : 0);
      if (killedAny) {
        if (killedSinger) audioEngine.playSingerStopScratch();
        if (killedBoss || (this.combo >= 6 && this.combo % 6 === 0)) {
          const yeLe = audioEngine.playMeme('memeYeLe', killedBoss, 8500, this.getProgressRatio(), this.consecutiveMisses);
          if (yeLe) this.sleeper.speechBubble = { text: yeLe, lifeMs: 1100 };
        }
      }
      this.emitHud();
      this.checkLevelCompletion();
      return;
    }

    // 2b. Check friendly Chhipkali / Balli (Wall Gecko) slapstick hit on Night 6
    if (this.gecko.active && Math.hypot(cursorX - this.gecko.x, cursorY - this.gecko.y) <= 24) {
      const t = getStrings(storage.getLang());
      this.combo = 0;
      this.consecutiveMisses += 1;
      this.score = Math.max(0, this.score - 100);
      this.gecko.scaredTimerMs = 3000;
      this.tracers.push({ x1: muzzleX, y1: muzzleY, x2: this.gecko.x, y2: this.gecko.y, lifeMs: 120, maxLifeMs: 120, isZap, skinId });
      audioEngine.playMissVoice(true, 1, 3);
      this.addNoise(8);
      this.sleeper.speechBubble = { text: t.geckoSpeechText, lifeMs: 1400 };
      this.addFloatingText(this.gecko.x, this.gecko.y - 24, t.geckoFriendlyFireText, '#fb7185', 1.05);
      this.emitHud();
      return;
    }

    // 2c. Interactive Bedroom Props (Fan / Alarm Clock / Lamp Easter Eggs)
    if (this.tryTriggerInteractiveProp(cursorX, cursorY, muzzleX, muzzleY, roomEnd.x, roomEnd.y, isZap, skinId)) {
      this.addNoise(4);
      this.emitHud();
      return;
    }

    // 3. Missed shot
    this.combo = 0;
    this.consecutiveMisses += 1;
    this.tracers.push({
      x1: muzzleX,
      y1: muzzleY,
      x2: roomEnd.x,
      y2: roomEnd.y,
      lifeMs: 110,
      maxLifeMs: 110,
      isZap,
      skinId,
    });
    // A missed silenced round still thuds into the wall: the loudest thing Chhotu can do.
    audioEngine.playSilencedShot(0);
    audioEngine.playWallThud();
    this.addNoise(8);
    const missBubble = audioEngine.playMissVoice(this.level.id >= 2, this.getProgressRatio(), this.consecutiveMisses);
    if (missBubble) {
      this.sleeper.speechBubble = { text: missBubble, lifeMs: 1250 };
    }
    this.impacts.push({
      x: cursorX,
      y: cursorY,
      radius: isZap ? 48 : 22,
      lifeMs: 210,
      maxLifeMs: 210,
      label: 'MISS!',
      color: '#94a3b8',
      isZap,
    });
    this.emitHud();
  }

  private pointHitsCircle(
    cx: number,
    cy: number,
    r: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): boolean {
    return (
      Math.hypot(x2 - cx, y2 - cy) <= r ||
      this.distPointToSegment(cx, cy, x1, y1, x2, y2) <= r
    );
  }

  private distPointToSegment(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private onMosquitoKilled(index: number, isZap: boolean): void {
    const m = this.mosquitoes[index];
    this.mosquitoes.splice(index, 1);

    this.kills += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    const clutch = isClutchSave(m.state, m.x, m.y, this.sleeper.targetX, this.sleeper.targetY);
    // Impact feel: brief freeze-frame + camera kick scaled to the target's weight.
    const heavy = m.kind === 'boss' ? 2 : m.kind === 'tank' || m.kind === 'guard' || clutch ? 1 : 0;
    this.gameLoop.hitStop(heavy === 2 ? 140 : heavy === 1 ? 65 : 38);
    this.camera.addTrauma(heavy === 2 ? 0.75 : heavy === 1 ? 0.3 : 0.14);
    const comboMult = computeComboMultiplier(this.combo);
    const earned = m.points * comboMult * this.scoreMultiplier + (clutch ? CLUTCH_SAVE_BONUS : 0);
    this.score += earned;

    const skin = getBlasterSkin(storage.getData().equippedSkin);
    const t = getStrings(storage.getLang());
    const labels = skin.id === 'classic' ? t.hitCallouts : skin.impactLabels;
    const label = clutch
      ? 'CLUTCH SAVE!'
      : isZap
        ? 'ZAP!'
        : m.kind === 'singer'
          ? 'MIC DROP!'
          : labels[this.kills % labels.length];

    if (clutch) {
      storage.recordClutchSave();
    }

    if (m.kind === 'splitter' && !isZap) {
      this.spawnMiniSplitters(m.x, m.y);
      this.addFloatingText(m.x, m.y + 18, '🦠 SPLIT!', '#4ade80', 0.95);
    }

    if (m.comedyRole === 'neta') {
      this.score += 180;
      this.addFloatingText(m.x, m.y - 26, '🕶️ NETA BUSTED! +180', '#fde047', 1.05);
    } else if (m.comedyRole === 'chor') {
      this.score += 150;
      this.bulletsRemaining += 3;
      this.addFloatingText(m.x, m.y - 26, '🥷 CHOR PAKDA! +3 🔫', '#4ade80', 1.05);
    }

    if (skin.id === 'diya') {
      for (const ally of this.mosquitoes) {
        if (ally.kind !== 'boss' && Math.hypot(ally.x - m.x, ally.y - m.y) <= 85) {
          ally.state = 'stunned';
          ally.stateTimer = Math.max(ally.stateTimer, 550);
        }
      }
    }

    this.impacts.push({
      x: m.x,
      y: m.y,
      radius: isZap ? 56 : clutch ? 48 : 38,
      lifeMs: 300,
      maxLifeMs: 300,
      label,
      color: clutch ? '#4ade80' : isZap ? '#38bdf8' : m.kind === 'singer' ? '#f472b6' : '#ffd166',
      isZap,
    });

    this.spawnSplatParticles(
      m.x,
      m.y,
      m.kind === 'boss' ? '#ffd166' : m.kind === 'singer' ? '#f472b6' : '#f43f5e',
      m.kind === 'boss' ? 24 : m.kind === 'singer' ? 16 : 12
    );
    const comboSuffix = comboMult > 1 ? ` x${comboMult}` : '';
    this.addFloatingText(
      m.x,
      m.y - 10,
      clutch ? `+${earned} CLUTCH!` : `+${earned}${comboSuffix}`,
      clutch ? '#4ade80' : '#fde047',
      comboMult > 1 || clutch ? 1.18 : 1
    );

    if (this.combo === 5) {
      this.addFloatingText(WORLD_WIDTH / 2, 168, '🔥 FEVER MODE ACTIVE!', '#fbbf24', 1.2);
    }

    if (this.combo >= 5 && this.combo % 5 === 0) {
      storage.addCoins(5);
      this.addFloatingText(WORLD_WIDTH / 2, 140, `🔥 ${this.combo} STREAK! +5 🪙`, '#4ade80', 1.22);
    }

    nativeBridge.haptic('hit');
    this.unlockBadge('first_swat');
    if (this.combo >= 8) this.unlockBadge('combo_8');
    if (m.kind === 'singer') {
      storage.recordSpecialKill('singer');
      if (storage.getData().singersSilenced >= 5) this.unlockBadge('singer_5');
    }
    if (m.kind === 'boss') {
      storage.recordSpecialKill('boss');
      this.unlockBadge('king_slayer');
    }
    if (this.mode === 'endless' && this.kills >= 25) {
      this.unlockBadge('endless_25');
    }

    const dropChance = Math.max(0.08, this.level.powerUpChance + this.dda.powerUpBonus);
    if (Math.random() < dropChance && this.powerUps.length < 2) {
      this.spawnPowerUp(m.x, Math.min(m.y, LAYOUT.fly.bottom - 10));
    }

    if (this.mode === 'endless' && this.kills % 10 === 0) {
      const waveLevel = Math.floor(this.kills / 10) + 1;
      this.level = getLevelConfig(waveLevel);
      this.bulletsRemaining += 14;
      this.totalBullets += 14;
      this.addFloatingText(WORLD_WIDTH / 2, 240, `WAVE ${waveLevel}! +14 BULLETS`, '#38bdf8', 1.3);
    }
  }

  private collectPowerUp(index: number): void {
    const p = this.powerUps[index];
    this.powerUps.splice(index, 1);
    audioEngine.playPowerUp(p.kind);

    if (p.kind === 'racket') {
      this.racketMs = POWER_UP_META.racket.durationMs;
      this.ammo = CLIP_SIZE;
      this.reloadMs = 0;
      this.addFloatingText(p.x, p.y, '⚡ INFINITE ZAP AMMO!', '#38bdf8', 1.18);
    } else if (p.kind === 'coil') {
      this.coilMs = POWER_UP_META.coil.durationMs;
      this.addFloatingText(p.x, p.y, '🌀 SLEEP COIL!', '#a78bfa', 1.2);
    } else {
      this.sleeper.hearts = Math.min(this.sleeper.maxHearts, this.sleeper.hearts + 1);
      this.addFloatingText(p.x, p.y, '+1 HEART ❤️', '#fb7185', 1.2);
    }
    this.spawnSplatParticles(p.x, p.y, POWER_UP_META[p.kind].color, 12);
    this.emitHud();
  }

  private hurtSleeper(): void {
    this.addNoise(18);
    if (this.phase !== 'playing') return;
    this.sleeper.hearts = Math.max(0, this.sleeper.hearts - 1);
    this.sleeper.mood = 'bitten';
    this.sleeper.moodTimerMs = 1100;
    this.sleeper.shakeTimerMs = 320;
    this.camera.addTrauma(0.55);
    this.screenFlashMs = 260;
    this.screenFlashColor = '#ff4d6d';
    this.combo = 0;
    nativeBridge.haptic('hurt');

    if (this.sleeper.hearts <= 0) {
      this.triggerGameOver();
    } else if (this.sleeper.hearts === 1) {
      audioEngine.playSleeperOuch();
      const panic = audioEngine.playMeme('memeBachaLo', true);
      this.sleeper.speechBubble = { text: panic ?? 'Amma! Bacha lo!', lifeMs: 1800 };
      this.addFloatingText(this.sleeper.targetX, this.sleeper.targetY - 56, '⚠️ LAST HEART!', '#ff4d6d', 1.2);
    } else {
      audioEngine.playSleeperOuch();
      const shocked = audioEngine.playMeme('memeBaapRe', false, 1400);
      if (shocked) this.sleeper.speechBubble = { text: shocked, lifeMs: 1200 };
      this.addFloatingText(this.sleeper.targetX, this.sleeper.targetY - 56, 'BITTEN! -1 ❤️', '#ff4d6d', 1.1);
    }
  }

  private checkLevelCompletion(): void {
    if (this.mode !== 'campaign' || this.phase !== 'playing') return;
    const bossAlive = this.mosquitoes.some((m) => m.kind === 'boss');
    if (this.kills >= this.level.targetKills && (!this.level.isBossLevel || (this.bossSpawned && !bossAlive))) {
      this.triggerLevelClear();
    }
  }

  private triggerLevelClear(): void {
    if (this.coach.active || !storage.isOnboardingDone()) {
      storage.markOnboardingDone();
      telemetry.log('first_win', { levelId: this.level.id });
    }
    this.phase = 'level_clear';
    this.pointerDownActive = false;
    this.keysHeld = { left: false, right: false };
    this.sleeper.isAiming = false;
    this.mosquitoes = [];
    this.powerUps = [];
    audioEngine.stopBuzz();
    audioEngine.playLevelClear();
    nativeBridge.haptic('clear');

    const accuracy = this.totalShots > 0 ? Math.round((this.hitShots / this.totalShots) * 100) : 100;
    if (accuracy >= 85) {
      this.unlockBadge('sharpshooter');
    }
    const heartRatio = this.sleeper.hearts / this.sleeper.maxHearts;
    const stars = heartRatio >= 0.75 ? 3 : heartRatio >= 0.45 ? 2 : 1;
    const rank = computeWinningRank(
      accuracy,
      this.bulletsRemaining,
      this.totalBullets,
      this.sleeper.hearts,
      this.sleeper.maxHearts
    );
    const coinsEarned = computeCampaignCoins(this.kills, stars, RANK_META[rank].bonusCoins);

    storage.recordLevelWin(this.level.id, this.score, stars, this.kills, accuracy, rank);
    telemetry.log('level_clear', { game: 'sleeper', levelId: this.level.id, score: this.score, rank });

    this.callbacks.onPhaseChange('level_clear', {
      mode: 'campaign',
      playStyle: 'sniper',
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      kills: this.kills,
      remainingToWin: 0,
      maxCombo: this.maxCombo,
      accuracy,
      stars,
      rank,
      rankTitle: RANK_META[rank].title,
      bulletsLeft: this.bulletsRemaining,
      totalBullets: this.totalBullets,
      coinsEarned,
      revivedUsed: this.revivedUsed,
    });
  }

  private triggerGameOver(loseReason: 'bites' | 'ammo' | 'woke' = 'bites'): void {
    this.phase = 'game_over';
    this.pointerDownActive = false;
    this.keysHeld = { left: false, right: false };
    this.sleeper.isAiming = false;
    this.sleeper.mood = 'awake';
    audioEngine.stopBuzz();
    audioEngine.playGameOverAlarm();
    const panic = audioEngine.playMeme('memeBachaLo', true);
    if (panic) this.sleeper.speechBubble = { text: panic, lifeMs: 1600 };

    const accuracy = this.totalShots > 0 ? Math.round((this.hitShots / this.totalShots) * 100) : 0;
    const coinsEarned = Math.max(4, Math.round(this.kills * 1.2));
    const remaining =
      this.mode === 'campaign' ? Math.max(1, this.level.targetKills - this.kills) : 0;

    if (this.mode === 'endless') {
      storage.recordEndlessRun(this.score, this.kills, accuracy);
    } else {
      storage.consumeStaminaOnLoss(this.level.id, accuracy);
    }
    telemetry.log('level_fail', { game: 'sleeper', levelId: this.level.id, reason: loseReason, remaining });

    this.callbacks.onPhaseChange('game_over', {
      mode: this.mode,
      playStyle: 'sniper',
      levelId: this.level.id,
      levelName: this.mode === 'endless' ? 'Endless Night' : this.level.name,
      score: this.score,
      kills: this.kills,
      remainingToWin: remaining,
      maxCombo: this.maxCombo,
      accuracy,
      stars: 0,
      bulletsLeft: this.bulletsRemaining,
      totalBullets: this.totalBullets,
      loseReason,
      coinsEarned,
      revivedUsed: this.revivedUsed,
    });
  }

  private loop = (now: number): void => {
    if (this.suspended) {
      this.rafId = 0;
      return;
    }
    const frameMs = now - this.lastFrameAt;
    this.lastFrameAt = now;
    this.gameLoop.advance(frameMs);
    this.rafId = requestAnimationFrame(this.loop);
  };

  /** One fixed simulation step (Godot `_physics_process`). */
  private tick(dtSec: number): void {
    const dtMs = dtSec * 1000;
    this.elapsedSec += dtSec;

    this.updateSleeperAndAmbience(dtMs, dtSec, performance.now());

    if (this.phase === 'playing') {
      if (this.keysHeld.left || this.keysHeld.right) {
        const dir = (this.keysHeld.right ? 1 : 0) - (this.keysHeld.left ? 1 : 0);
        const nextAngle = Math.max(
          -Math.PI * 0.92,
          Math.min(-Math.PI * 0.08, this.sleeper.gunAngle + dir * 2.2 * dtSec)
        );
        this.sleeper.gunAngle = nextAngle;
        this.sleeper.aimX = this.sleeper.gunPivotX + Math.cos(nextAngle) * 260;
        this.sleeper.aimY = this.sleeper.gunPivotY + Math.sin(nextAngle) * 260;
        this.sleeper.isAiming = true;
      }
      this.updateGameplay(dtMs, dtSec);
      this.refreshAimLock();
    } else {
      this.dangerLevel = 0;
    }
    this.camera.update(dtSec, this.elapsedSec);
  }

  /** Draw once per display frame (Godot `_process` + `_draw`). */
  private renderFrame(): void {
    const activeLevelId =
      this.mode === 'campaign' ? this.level.id : Math.max(1, Math.floor(this.kills / 10) + 1);
    const transform = this.renderer.render(this.ctx, this.canvas.width, this.canvas.height, {
      timeSec: this.elapsedSec,
      levelId: activeLevelId,
      mechanic: this.level.mechanic,
      reloadProgress: this.reloadMs > 0 ? 1 - this.reloadMs / RELOAD_DURATION_MS : 0,
      sleeper: this.sleeper,
      mosquitoes: this.mosquitoes,
      powerUps: this.powerUps,
      coins: this.coins,
      noisePct: this.noise / NOISE_MAX,
      impacts: this.impacts,
      tracers: this.tracers,
      casings: this.casings,
      particles: this.particles,
      texts: this.texts,
      zzzs: this.zzzs,
      soundWaves: this.soundWaves,
      gecko: this.gecko,
      props: this.props,
      bossShielded: this.mosquitoes.some((g) => g.kind === 'guard'),
      racketActive: this.racketMs > 0,
      coilActive: this.coilMs > 0,
      feverActive: this.phase === 'playing' && isFeverCombo(this.combo),
      dangerLevel: this.dangerLevel,
      screenFlashMs: this.screenFlashMs,
      screenFlashColor: this.screenFlashColor,
      camera: { x: this.camera.offsetX, y: this.camera.offsetY, angle: this.camera.angle },
      coachText: this.phase === 'playing' ? this.coach.text : '',
    });

    this.viewScale = transform.scale;
    this.viewOffsetX = transform.offsetX;
    this.viewOffsetY = transform.offsetY;

  }


  private updateSleeperAndAmbience(dtMs: number, dtSec: number, _nowMs: number): void {
    this.sleeper.breathPhase += dtSec * 2.1;
    if (this.sleeper.shakeTimerMs > 0) {
      this.sleeper.shakeTimerMs = Math.max(0, this.sleeper.shakeTimerMs - dtMs);
    }
    if (this.sleeper.recoilTimerMs > 0) {
      this.sleeper.recoilTimerMs = Math.max(0, this.sleeper.recoilTimerMs - dtMs);
    }
    if (this.sleeper.muzzleFlashMs > 0) {
      this.sleeper.muzzleFlashMs = Math.max(0, this.sleeper.muzzleFlashMs - dtMs);
    }
    if (this.sleeper.speechBubble) {
      this.sleeper.speechBubble.lifeMs -= dtMs;
      if (this.sleeper.speechBubble.lifeMs <= 0) {
        this.sleeper.speechBubble = null;
      }
    }
    if (this.screenFlashMs > 0) {
      this.screenFlashMs = Math.max(0, this.screenFlashMs - dtMs);
    }
    if (this.sleeper.mood !== 'sleeping' && this.sleeper.mood !== 'awake') {
      this.sleeper.moodTimerMs -= dtMs;
      if (this.sleeper.moodTimerMs <= 0) {
        this.sleeper.mood = 'sleeping';
      }
    }

    if (this.sleeper.mood === 'sleeping' && this.phase !== 'game_over') {
      this.zzzTimerMs -= dtMs;
      if (this.zzzTimerMs <= 0) {
        this.zzzTimerMs = 1150;
        this.zzzs.push({
          x: this.sleeper.targetX + 18,
          y: this.sleeper.targetY - 12,
          size: 15,
          alpha: 0.9,
          driftPhase: Math.random() * Math.PI * 2,
        });
      }
      if (this.phase === 'playing' && !this.sleeper.speechBubble && Math.random() < 0.08) {
        const lines =
          storage.getLang() === 'kn'
            ? ['Ayyo fan haako guru...', 'Nidde maadbeku...', 'Biryani mugisbeda...']
            : ['Fan 5 pe kar re...', 'Biryani kidhar hai...', 'Light band kar yaar...'];
        this.sleeper.speechBubble = {
          text: lines[Math.floor(Math.random() * lines.length)],
          lifeMs: 1400,
        };
      }
    }

    for (let i = this.zzzs.length - 1; i >= 0; i--) {
      const z = this.zzzs[i];
      z.y -= 28 * dtSec;
      z.x += Math.sin(this.elapsedSec * 2.4 + z.driftPhase) * 14 * dtSec;
      z.size += 5 * dtSec;
      z.alpha -= 0.34 * dtSec;
      if (z.alpha <= 0) this.zzzs.splice(i, 1);
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].lifeMs -= dtMs;
      if (this.tracers[i].lifeMs <= 0) this.tracers.splice(i, 1);
    }
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.lifeMs -= dtMs;
      c.x += c.vx * dtSec;
      c.y += c.vy * dtSec;
      c.vy += 460 * dtSec;
      c.rot += c.vRot * dtSec;
      if (c.lifeMs <= 0) this.casings.splice(i, 1);
    }
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      this.impacts[i].lifeMs -= dtMs;
      if (this.impacts[i].lifeMs <= 0) this.impacts.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.lifeMs -= dtMs;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vy += 180 * dtSec;
      if (p.lifeMs <= 0) {
        this.particles.splice(i, 1);
        this.particlePool.release(p);
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].lifeMs -= dtMs;
      if (this.texts[i].lifeMs <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.soundWaves.length - 1; i >= 0; i--) {
      const w = this.soundWaves[i];
      w.lifeMs -= dtMs;
      w.radius += (w.maxRadius / w.maxLifeMs) * dtMs;
      if (w.lifeMs <= 0) this.soundWaves.splice(i, 1);
    }
  }

  private updateGameplay(dtMs: number, dtSec: number): void {
    if (this.racketMs > 0) this.racketMs = Math.max(0, this.racketMs - dtMs);
    if (this.coilMs > 0) this.coilMs = Math.max(0, this.coilMs - dtMs);

    if (this.reloadMs > 0) {
      this.reloadMs = Math.max(0, this.reloadMs - dtMs);
      if (this.reloadMs === 0) {
        this.ammo = Math.min(CLIP_SIZE, this.bulletsRemaining);
        audioEngine.playReloadClick(true);
      }
    }

    this.updateNoise(dtMs, dtSec);
    this.coach.update(dtSec);
    if (this.phase !== 'playing') return;
    this.updateCoins(dtMs, dtSec);
    if (this.phase !== 'playing') return;

    if (
      this.mode === 'campaign' &&
      !this.midWaveTriggered &&
      this.level.targetKills >= 8 &&
      this.kills >= Math.floor(this.level.targetKills * 0.5)
    ) {
      this.midWaveTriggered = true;
      this.addFloatingText(WORLD_WIDTH / 2, 185, '⚡ MID-NIGHT SWARM!', '#38bdf8', 1.2);
      this.spawnMosquito(this.pickMosquitoKind());
      this.spawnMosquito(this.pickMosquitoKind());
      if (this.powerUps.length < 2) {
        this.spawnPowerUp(WORLD_WIDTH / 2 + (Math.random() - 0.5) * 120, 270);
      }
    }

    if (
      this.mode === 'campaign' &&
      this.level.isBossLevel &&
      !this.bossSpawned &&
      this.kills >= Math.floor(this.level.targetKills * 0.65)
    ) {
      this.bossSpawned = true;
      const boss = this.spawnMosquito('boss');
      if (this.level.mechanic === 'boss_guard' || this.level.mechanic === 'emperor_boss') {
        this.spawnBossGuards(boss.id, 2);
      }
      audioEngine.playMeme('memeYehKyaHai', true);
      const t = getStrings(storage.getLang());
      this.addFloatingText(
        WORLD_WIDTH / 2,
        180,
        this.level.mechanic === 'emperor_boss' ? t.bossNameEmperor : t.bossNameKing,
        '#ffd166',
        1.35
      );
    }

    // Update Interactive Props (Fan Turbo, Wind Gusts, Clock Frenzy, Lamp Emergency Light & Disco Beat)
    if (this.props.fanTurboMs > 0) this.props.fanTurboMs = Math.max(0, this.props.fanTurboMs - dtMs);
    if (this.props.alarmCooldownMs > 0) {
      this.props.alarmCooldownMs = Math.max(0, this.props.alarmCooldownMs - dtMs);
    }
    if (this.props.emergencyLightMs > 0) {
      this.props.emergencyLightMs = Math.max(0, this.props.emergencyLightMs - dtMs);
      if (this.props.emergencyLightMs === 0) {
        this.addFloatingText(LAYOUT.lamp.x - 10, LAYOUT.lamp.y - 30, '🔦 LIGHT TRIPPED!', '#fb7185', 0.95);
      }
    }
    this.props.fanAngle += dtSec * (this.props.fanTurboMs > 0 ? 18 : 2.2);

    // Night 4: Active Monsoon Crosswind alternating gusts
    if (this.level.mechanic === 'fan_wind') {
      this.props.windCycleMs -= dtMs;
      if (this.props.windCycleMs <= 0) {
        this.props.windCycleMs = 4200;
        const nextDir = this.props.windX >= 0 ? -1 : 1;
        this.props.windX = nextDir * 92;
        this.addFloatingText(
          WORLD_WIDTH / 2,
          132,
          nextDir > 0 ? '💨 MONSOON WIND →' : '💨 MONSOON WIND ←',
          '#38bdf8',
          1.0
        );
      }
    } else {
      this.props.windX = 0;
    }

    // Night 8: Ticking Doom Alarm Clock (Shoot while ringing or swarm goes Frenzy!)
    if (this.level.mechanic === 'alarm_clock') {
      if (this.props.alarmFrenzyMs > 0) {
        this.props.alarmFrenzyMs = Math.max(0, this.props.alarmFrenzyMs - dtMs);
      }
      if (this.props.alarmRingingMs > 0) {
        this.addNoise(4.5 * dtSec);
        this.props.alarmRingingMs = Math.max(0, this.props.alarmRingingMs - dtMs);
        if (this.props.alarmRingingMs === 0) {
          this.props.alarmFrenzyMs = 3800;
          this.sleeper.shakeTimerMs = Math.max(this.sleeper.shakeTimerMs, 220);
          this.camera.addTrauma(0.35);
          audioEngine.playMeme('memeKyaRe', true);
          this.addFloatingText(WORLD_WIDTH / 2, 160, '🚨 ALARM MISSED! SWARM FRENZY!', '#ff4d6d', 1.12);
        }
      } else {
        this.props.alarmCycleMs -= dtMs;
        if (this.props.alarmCycleMs <= 0) {
          this.props.alarmCycleMs = 7000;
          this.props.alarmRingingMs = 3500;
          audioEngine.playArmorBonk();
          this.addFloatingText(LAYOUT.clock.x - 40, LAYOUT.clock.y - 50, '⏰ RINGING! SHOOT CLOCK!', '#ff4d6d', 1.05);
        }
      }
    }

    // Night 9: Shaadi Disco Beat Dash teleport!
    if (this.level.mechanic === 'disco_swarm') {
      this.props.discoBeatMs -= dtMs;
      if (this.props.discoBeatMs <= 0) {
        this.props.discoBeatMs = 3100;
        this.screenFlashMs = Math.max(this.screenFlashMs, 95);
        this.screenFlashColor = '#f472b6';
        for (const m of this.mosquitoes) {
          if (m.state === 'flying' && m.kind !== 'boss' && m.kind !== 'guard' && !m.isDecoy) {
            m.x = Math.max(40, Math.min(WORLD_WIDTH - 40, m.x + (Math.random() < 0.5 ? -56 : 56)));
            m.y = Math.max(80, Math.min(390, m.y + (Math.random() - 0.5) * 30));
          }
        }
        this.addFloatingText(WORLD_WIDTH / 2, 148, '🪩 BEAT SHIFT!', '#f472b6', 1.05);
      }
    }

    // Update Friendly Chhipkali (Wall Gecko) helper
    if (this.gecko.active) {
      if (this.gecko.scaredTimerMs > 0) {
        this.gecko.scaredTimerMs = Math.max(0, this.gecko.scaredTimerMs - dtMs);
      } else {
        this.gecko.x += this.gecko.dir * this.gecko.speed * dtSec;
        if (this.gecko.x > WORLD_WIDTH - 52) {
          this.gecko.x = WORLD_WIDTH - 52;
          this.gecko.dir = -1;
        } else if (this.gecko.x < 52) {
          this.gecko.x = 52;
          this.gecko.dir = 1;
        }
        this.gecko.y = LAYOUT.gecko.y + Math.sin(this.elapsedSec * 1.4) * 18;
        this.gecko.snackCooldownMs -= dtMs;
        if (this.gecko.snackCooldownMs <= 0) {
          const preyIdx = this.mosquitoes.findIndex(
            (m) => m.kind !== 'boss' && !m.isDecoy && Math.hypot(m.x - this.gecko.x, m.y - this.gecko.y) <= 82
          );
          if (preyIdx >= 0) {
            const prey = this.mosquitoes[preyIdx];
            this.mosquitoes.splice(preyIdx, 1);
            this.kills += 1;
            this.score += 75;
            this.gecko.snacksEaten += 1;
            this.gecko.snackCooldownMs = 3400;
            this.addFloatingText(this.gecko.x, this.gecko.y - 20, getStrings(storage.getLang()).geckoSnackText, '#4ade80', 1.0);
            this.spawnSplatParticles(prey.x, prey.y, '#4ade80', 8);
            if (this.gecko.snacksEaten % 3 === 0 && this.powerUps.length < 2) {
              this.spawnPowerUp(this.gecko.x, this.gecko.y - 28);
              this.addFloatingText(this.gecko.x, this.gecko.y - 44, '🎁 GECKO GIFT!', '#ffd166', 1.0);
            }
            this.checkLevelCompletion();
          }
        }
      }
    }

    this.spawnTimerMs -= dtMs;
    const moreKillsNeeded =
      this.mode === 'endless' || this.kills + this.mosquitoes.length < this.level.targetKills + 2;
    if (this.spawnTimerMs <= 0 && this.mosquitoes.length < this.level.maxConcurrent && moreKillsNeeded) {
      this.spawnTimerMs =
        this.level.spawnIntervalMs * this.dda.spawnScale * (0.8 + Math.random() * 0.4);
      this.spawnMosquito(this.pickMosquitoKind());
    }

    const speedSlowFactor = this.coilMs > 0 ? 0.48 : this.props.alarmFrenzyMs > 0 ? 1.45 : 1;
    const effectiveDodge = Math.max(0, this.level.dodgeChance + this.dda.dodgeBonus);
    let closestProximity = 0;
    let divingDanger = 0;
    let hasFastOrBoss = false;

    for (let i = this.mosquitoes.length - 1; i >= 0; i--) {
      const m = this.mosquitoes[i];
      if (m.isDecoy && typeof m.decoyLifeMs === 'number') {
        m.decoyLifeMs -= dtMs;
        if (m.decoyLifeMs <= 0) {
          this.mosquitoes.splice(i, 1);
          continue;
        }
      }
      m.wingPhase += dtSec * (m.kind === 'ninja' ? 68 : 48);
      m.wobblePhase += dtSec * m.wobbleFreq;
      if (m.flashTimer > 0) m.flashTimer = Math.max(0, m.flashTimer - dtMs);
      if (m.dodgeCooldownMs && m.dodgeCooldownMs > 0) {
        m.dodgeCooldownMs = Math.max(0, m.dodgeCooldownMs - dtMs);
      }

      if (m.kind === 'ninja' || m.kind === 'boss') hasFastOrBoss = true;

      if (this.props.fanTurboMs > 0 && m.kind !== 'boss' && m.kind !== 'guard') {
        m.y = Math.max(LAYOUT.fly.top + 20, m.y - 78 * dtSec);
        if (m.state === 'diving' && m.y < LAYOUT.fly.bottom - 50) m.state = 'flying';
      }

      // Real DJ Sonic Bass Jam mechanic on Nights 3, 9, and 10
      if (
        m.kind === 'singer' &&
        m.state !== 'stunned' &&
        (this.level.mechanic === 'soundwave' ||
          this.level.mechanic === 'disco_swarm' ||
          this.level.mechanic === 'emperor_boss')
      ) {
        m.soundWaveTimerMs = (m.soundWaveTimerMs ?? 2400) - dtMs;
        m.chargeTimerMs = Math.max(0, 2400 - m.soundWaveTimerMs);
        if (m.soundWaveTimerMs <= 0) {
          m.soundWaveTimerMs = 2700;
          m.chargeTimerMs = 0;
          this.soundWaves.push({
            x: m.x,
            y: m.y,
            radius: 18,
            maxRadius: 210,
            lifeMs: 950,
            maxLifeMs: 950,
            fromBass: true,
          });
          this.sleeper.shakeTimerMs = Math.max(this.sleeper.shakeTimerMs, 140);
          this.camera.addTrauma(0.22);
          this.addNoise(6);
          let enraged = 0;
          for (const ally of this.mosquitoes) {
            if (ally.id !== m.id && ally.state === 'flying' && ally.kind !== 'boss' && ally.kind !== 'guard' && !ally.isDecoy && enraged < 2) {
              ally.state = 'diving';
              ally.targetX = this.sleeper.targetX + (Math.random() - 0.5) * 44;
              ally.targetY = this.sleeper.targetY;
              enraged++;
            }
          }
          this.addFloatingText(m.x, Math.max(95, m.y - 26), '🔊 MIC CHECK! +300 BONUS', '#f472b6', 0.96);
        }
      }

      if (m.kind === 'guard' && m.orbitParentId) {
        const parent = this.mosquitoes.find((b) => b.id === m.orbitParentId);
        if (parent) {
          m.orbitAngle = (m.orbitAngle ?? 0) + dtSec * 2.5;
          m.x = parent.x + Math.cos(m.orbitAngle) * 68;
          m.y = parent.y + Math.sin(m.orbitAngle) * 54;
          continue;
        }
      }

      if (m.state === 'stunned') {
        m.stateTimer -= dtMs;
        if (m.stateTimer <= 0) m.state = 'flying';
        continue;
      }

      // Active Monsoon Crosswind drift on Night 4
      if (this.props.windX !== 0 && m.kind !== 'boss' && m.kind !== 'guard' && m.state === 'flying') {
        m.x = Math.max(28, Math.min(WORLD_WIDTH - 28, m.x + this.props.windX * dtSec));
      }

      // Evasive Ninja juke when aimed at!
      if (
        m.kind === 'ninja' &&
        !m.isDecoy &&
        m.state === 'flying' &&
        this.sleeper.isAiming &&
        (!m.dodgeCooldownMs || m.dodgeCooldownMs <= 0) &&
        Math.hypot(this.sleeper.aimX - m.x, this.sleeper.aimY - m.y) < 34 &&
        Math.random() < effectiveDodge
      ) {
        m.dodgeCooldownMs = 1900;
        m.targetX = 55 + Math.random() * (WORLD_WIDTH - 110);
        m.targetY = LAYOUT.fly.top + 30 + Math.random() * 180;
        m.x += (Math.random() < 0.5 ? -1 : 1) * 44;
        m.x = Math.max(36, Math.min(WORLD_WIDTH - 36, m.x));
        const aayein = audioEngine.playMeme('memeAayein', false, 1800);
        if (aayein) this.addFloatingText(m.x, m.y - 18, aayein, '#38bdf8', 0.95);
      }

      if (m.state === 'flying') {
        m.stateTimer -= dtMs;
        const dx = m.targetX - m.x;
        const dy = m.targetY - m.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 28 || m.stateTimer <= 0) {
          if (!m.isDecoy && Math.random() < (m.kind === 'boss' ? 0.35 : 0.45)) {
            m.state = 'diving';
            m.targetX = this.sleeper.targetX + (Math.random() - 0.5) * 44;
            m.targetY = this.sleeper.targetY + (Math.random() - 0.5) * 26;
            if (this.level.id >= 2 && Math.random() < 0.45) {
              const kyaRe = audioEngine.playMeme('memeKyaRe', false, 2400);
              if (kyaRe) this.addFloatingText(m.x, m.y - 16, kyaRe, '#fb7185', 0.9);
            }
          } else {
            m.targetX = 48 + Math.random() * (WORLD_WIDTH - 96);
            m.targetY = LAYOUT.fly.top + 40 + Math.random() * 210;
            m.stateTimer = 1400 + Math.random() * 1400;
          }
        } else {
          const wobX = Math.cos(m.wobblePhase) * 32;
          const wobY = Math.sin(m.wobblePhase * 1.3) * 28;
          m.vx = ((dx / dist) * m.speed + wobX) * speedSlowFactor;
          m.vy = ((dy / dist) * m.speed + wobY) * speedSlowFactor;
          m.x += m.vx * dtSec;
          m.y += m.vy * dtSec;
        }
      } else if (m.state === 'diving') {
        const dx = m.targetX - m.x;
        const dy = m.targetY - m.y;
        const dist = Math.hypot(dx, dy);
        const diveSpeed = m.speed * 1.18 * speedSlowFactor;

        if (dist <= 22) {
          if (m.isDecoy) {
            this.mosquitoes.splice(i, 1);
            continue;
          }
          if (m.comedyRole === 'chor' && this.mode === 'campaign' && this.bulletsRemaining > 2) {
            this.bulletsRemaining -= 1;
            this.addFloatingText(m.x, m.y - 24, '🥷 CHOR STOLE -1 🔫!', '#fb923c', 1.0);
          }
          this.hurtSleeper();
          if (m.kind === 'boss') {
            m.state = 'flying';
            m.targetX = WORLD_WIDTH / 2;
            m.targetY = 140;
            m.stateTimer = 2200;
          } else {
            this.mosquitoes.splice(i, 1);
          }
          continue;
        }

        m.vx = (dx / dist) * diveSpeed;
        m.vy = (dy / dist) * diveSpeed;
        m.x += m.vx * dtSec;
        m.y += m.vy * dtSec;
      }

      if (m.isDecoy) continue;
      const distToSleeper = Math.hypot(m.x - this.sleeper.targetX, m.y - this.sleeper.targetY);
      const prox = Math.max(0, 1 - distToSleeper / 560);
      closestProximity = Math.max(closestProximity, prox);
      if (m.state === 'diving') {
        divingDanger = Math.max(divingDanger, Math.max(0, 1 - distToSleeper / 260));
      }
    }
    this.dangerLevel = divingDanger;

    audioEngine.updateBuzz(this.mosquitoes.length, closestProximity, hasFastOrBoss);
    const activeSongs = this.mosquitoes
      .filter((m) => m.kind === 'singer' && m.songIndex !== undefined)
      .map((m) => m.songIndex as number);
    audioEngine.updateSinging(activeSongs);

    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const p = this.powerUps[i];
      p.lifeMs -= dtMs;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      if (p.x < 40 || p.x > WORLD_WIDTH - 40) p.vx *= -1;
      if (p.lifeMs <= 0) this.powerUps.splice(i, 1);
    }

    this.hudSyncTimer += dtMs;
    if (this.hudSyncTimer >= 100) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private pickMosquitoKind(): MosquitoKind {
    const w = this.level.weights;
    const sp = w.splitter ?? 0;
    const total = w.normal + w.ninja + w.tank + w.singer + sp;
    const roll = Math.random() * total;
    if (roll < w.normal) return 'normal';
    if (roll < w.normal + w.ninja) return 'ninja';
    if (roll < w.normal + w.ninja + w.tank) return 'tank';
    if (roll < w.normal + w.ninja + w.tank + w.singer) return 'singer';
    return 'splitter';
  }

  private tryTriggerInteractiveProp(
    cx: number,
    cy: number,
    mx: number,
    my: number,
    rx: number,
    ry: number,
    isZap: boolean,
    skinId: ReturnType<typeof storage.getData>['equippedSkin']
  ): boolean {
    if (Math.hypot(cx - LAYOUT.fan.x, cy - LAYOUT.fan.y) <= 38 || this.pointHitsCircle(LAYOUT.fan.x, LAYOUT.fan.y, 22, mx, my, rx, ry)) {
      this.props.fanTurboMs = 5000;
      this.tracers.push({ x1: mx, y1: my, x2: 240, y2: 26, lifeMs: 120, maxLifeMs: 120, isZap, skinId });
      audioEngine.playPowerUp('coil');
      this.addFloatingText(LAYOUT.fan.x, LAYOUT.fan.y + 46, '🌀 HAWA KHAA! TURBO FAN!', '#38bdf8', 1.1);
      return true;
    }
    if (Math.hypot(cx - LAYOUT.clock.x, cy - LAYOUT.clock.y) <= 28) {
      this.tracers.push({ x1: mx, y1: my, x2: 392, y2: 496, lifeMs: 120, maxLifeMs: 120, isZap, skinId });
      if (this.props.alarmRingingMs > 0 || this.props.alarmCooldownMs <= 0) {
        const wasRinging = this.props.alarmRingingMs > 0;
        this.props.alarmRingingMs = 0;
        this.props.alarmFrenzyMs = 0;
        this.props.alarmCooldownMs = 10000;
        for (const m of this.mosquitoes) {
          if (m.kind !== 'boss') {
            m.state = 'stunned';
            m.stateTimer = wasRinging ? 2400 : 1500;
          }
        }
        audioEngine.playPowerUp('racket');
        this.addFloatingText(
          LAYOUT.clock.x - 40,
          LAYOUT.clock.y - 50,
          wasRinging ? '⏰ SNOOZE FREEZE! 2.4s!' : '⏰ SNOOZE! SWARM STUNNED!',
          '#ffd166',
          1.05
        );
      } else {
        this.addFloatingText(LAYOUT.clock.x - 40, LAYOUT.clock.y - 40, '⏰ CLOCK RECHARGING!', '#94a3b8', 0.9);
      }
      return true;
    }
    if (Math.hypot(cx - LAYOUT.lamp.x, cy - LAYOUT.lamp.y) <= 26) {
      this.tracers.push({ x1: mx, y1: my, x2: 418, y2: 454, lifeMs: 120, maxLifeMs: 120, isZap, skinId });
      audioEngine.playUiClick();
      if (this.level.mechanic === 'flashlight') {
        this.props.emergencyLightMs = 4500;
        this.addFloatingText(LAYOUT.lamp.x - 20, LAYOUT.lamp.y - 36, '💡 EMERGENCY LIGHT 4.5s!', '#fde047', 0.95);
      } else {
        this.props.lampOff = !this.props.lampOff;
        this.addFloatingText(LAYOUT.lamp.x - 10, LAYOUT.lamp.y - 36, this.props.lampOff ? '💡 LAMP OFF!' : '💡 LAMP ON!', '#fde047', 0.95);
      }
      return true;
    }
    return false;
  }

  private handleEmperorBossPhase(boss: Mosquito): void {
    if (boss.hp <= 5 && !this.emperorPhase2Triggered) {
      this.emperorPhase2Triggered = true;
      boss.x = boss.x < WORLD_WIDTH / 2 ? WORLD_WIDTH - 95 : 95;
      boss.y = 130;
      this.spawnBossGuards(boss.id, 1);
      this.spawnMosquito('splitter');
      if (this.racketMs <= 0) {
        this.reloadMs = Math.max(this.reloadMs, 700);
      }
      this.soundWaves.push({ x: boss.x, y: boss.y, radius: 22, maxRadius: 230, lifeMs: 900, maxLifeMs: 900, fromBass: true });
      this.addFloatingText(WORLD_WIDTH / 2, 165, '🦇 DRACULA TELEPORT + CURSE!', '#f472b6', 1.15);
    } else if (boss.hp <= 2 && !this.emperorPhase3Triggered) {
      this.emperorPhase3Triggered = true;
      boss.speed *= 1.4;
      boss.state = 'diving';
      boss.targetX = this.sleeper.targetX;
      boss.targetY = this.sleeper.targetY;
      this.addFloatingText(WORLD_WIDTH / 2, 165, '🔥 EMPEROR RAGE CHARGE!', '#ff4d6d', 1.2);
    }
  }

  private spawnBossGuards(bossId: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const g = this.spawnMosquito('guard');
      g.orbitParentId = bossId;
      g.orbitAngle = i * Math.PI;
    }
  }

  private spawnMiniSplitters(x: number, y: number): void {
    for (const dx of [-24, 24]) {
      const m = this.spawnMosquito('mini');
      m.x = Math.max(36, Math.min(WORLD_WIDTH - 36, x + dx));
      m.y = Math.max(LAYOUT.fly.top + 20, y);
    }
  }

  private spawnMosquito(kind: MosquitoKind): Mosquito {
    const edge = Math.random();
    let x = 0;
    let y = 0;
    if (edge < 0.4) {
      x = -24;
      y = LAYOUT.fly.top + 30 + Math.random() * 200;
    } else if (edge < 0.8) {
      x = WORLD_WIDTH + 24;
      y = LAYOUT.fly.top + 30 + Math.random() * 200;
    } else {
      x = 40 + Math.random() * (WORLD_WIDTH - 80);
      y = LAYOUT.fly.top;
    }

    const sm = this.level.speedMultiplier * this.dda.speedScale;
    const specs: Record<
      MosquitoKind,
      { radius: number; hitRadius: number; hp: number; speed: number; points: number; wobbleFreq: number }
    > = {
      normal: { radius: 18, hitRadius: 21, hp: 1, speed: 120 * sm, points: 100, wobbleFreq: 5.5 },
      ninja: { radius: 14, hitRadius: 17, hp: 1, speed: 185 * sm, points: 150, wobbleFreq: 9.5 },
      tank: { radius: 24, hitRadius: 26, hp: 2, speed: 92 * sm, points: 250, wobbleFreq: 3.5 },
      singer: { radius: 20, hitRadius: 22, hp: 1, speed: 112 * sm, points: 300, wobbleFreq: 6.5 },
      splitter: { radius: 21, hitRadius: 23, hp: 1, speed: 108 * sm, points: 220, wobbleFreq: 6 },
      mini: { radius: 11, hitRadius: 15, hp: 1, speed: 170 * sm, points: 90, wobbleFreq: 10 },
      guard: { radius: 16, hitRadius: 18, hp: 1, speed: 120 * sm, points: 160, wobbleFreq: 4 },
      boss: {
        radius: 36,
        hitRadius: 38,
        hp: this.level.mechanic === 'emperor_boss' ? 8 : 6,
        speed: 108 * sm,
        points: 1000,
        wobbleFreq: 4.5,
      },
    };

    if (kind === 'tank' && this.level.id >= 3) {
      audioEngine.playMeme('memeYehKyaHai', false, 2800);
    }

    const s = specs[kind];
    const songPool = this.level.singerSongs;
    const songIndex =
      kind === 'singer' ? songPool[Math.floor(Math.random() * songPool.length)] : undefined;
    let comedyRole: Mosquito['comedyRole'];
    if (this.level.id >= 2 && kind === 'ninja' && Math.random() < 0.35) {
      comedyRole = 'chor';
    } else if (this.level.id >= 3 && (kind === 'tank' || kind === 'guard') && Math.random() < 0.45) {
      comedyRole = 'neta';
    }
    const mosquito: Mosquito = {
      id: this.nextId++,
      kind,
      comedyRole,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: s.radius,
      hitRadius: s.hitRadius,
      hp: s.hp,
      maxHp: s.hp,
      speed: s.speed,
      wingPhase: Math.random() * Math.PI * 2,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleFreq: s.wobbleFreq,
      state: 'flying',
      stateTimer: 1600 + Math.random() * 1400,
      flashTimer: 0,
      points: s.points,
      targetX: 70 + Math.random() * (WORLD_WIDTH - 140),
      targetY: LAYOUT.fly.top + 50 + Math.random() * 180,
      songIndex,
      dodgeCooldownMs: 600,
    };
    this.mosquitoes.push(mosquito);
    if (
      kind === 'ninja' &&
      this.level.mechanic === 'alarm_clock' &&
      this.mosquitoes.filter((d) => d.isDecoy).length < 2
    ) {
      this.mosquitoes.push({
        ...mosquito,
        id: this.nextId++,
        x: Math.max(36, Math.min(WORLD_WIDTH - 36, x + (x < WORLD_WIDTH / 2 ? 48 : -48))),
        targetX: WORLD_WIDTH - mosquito.targetX,
        points: 0,
        isDecoy: true,
        decoyLifeMs: 3600,
      });
    }
    return mosquito;
  }

  private spawnPowerUp(x: number, y: number): void {
    const kinds: PowerUpKind[] =
      this.sleeper.hearts < this.sleeper.maxHearts ? ['racket', 'coil', 'pillow'] : ['racket', 'coil'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    this.powerUps.push({
      id: this.nextId++,
      kind,
      x: Math.max(48, Math.min(WORLD_WIDTH - 48, x)),
      y: Math.max(LAYOUT.fly.top + 50, Math.min(LAYOUT.fly.bottom - 10, y)),
      vx: (Math.random() < 0.5 ? -1 : 1) * 42,
      vy: (Math.random() - 0.5) * 20,
      bobPhase: Math.random() * Math.PI * 2,
      radius: 24,
      lifeMs: 7500,
    });
  }

  private spawnSplatParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 60) {
        const oldest = this.particles.shift();
        if (oldest) this.particlePool.release(oldest);
      }
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 170;
      const p = this.particlePool.acquire();
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd - 40;
      p.size = 3 + Math.random() * 4;
      p.color = color;
      p.lifeMs = 420 + Math.random() * 200;
      p.maxLifeMs = 620;
      this.particles.push(p);
    }
  }

  private unlockBadge(id: string): void {
    const unlocked = storage.unlockAchievement(id);
    if (unlocked) {
      this.addFloatingText(
        WORLD_WIDTH / 2,
        105,
        `🏆 ${unlocked.title}! +10 🪙`,
        '#ffd166',
        1.15
      );
      this.callbacks.onAchievementUnlock?.(unlocked);
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.texts.push({
      x: Math.max(60, Math.min(WORLD_WIDTH - 60, x)),
      y,
      text,
      color,
      scale,
      lifeMs: 900,
      maxLifeMs: 900,
    });
  }

  private getProgressRatio(): number {
    if (this.mode === 'endless') {
      return Math.min(1, (this.kills % 10) / 10);
    }
    return Math.min(1, this.kills / Math.max(1, this.level.targetKills));
  }

  private getMechanicHint(): string {
    if (this.props.alarmRingingMs > 0) return 'The alarm clock is ringing: shoot it';
    if (this.props.alarmFrenzyMs > 0) return 'Frenzy: mosquitoes are faster';
    if (this.props.fanTurboMs > 0) return 'Turbo fan: mosquitoes are blown upward';
    if (this.props.windX > 0) return 'Wind blowing right: aim ahead of them';
    if (this.props.windX < 0) return 'Wind blowing left: aim ahead of them';
    if (this.props.emergencyLightMs > 0) return 'Emergency light on';
    const t = getStrings(storage.getLang());
    return t.nightTwists[this.level.id] ?? this.level.twistLabel;
  }

  /** Adds room noise. Sleep Coil halves it. Grandpa wakes at NOISE_MAX. */
  private addNoise(amount: number): void {
    if (this.phase !== 'playing' || amount <= 0) return;
    const scaled = this.coilMs > 0 || this.coach.active ? amount * 0.5 : amount;
    this.noise = Math.min(NOISE_MAX, this.noise + scaled);
    this.noiseQuietMs = 0;
    if (this.noise >= NOISE_MAX) {
      this.addFloatingText(this.sleeper.targetX, this.sleeper.targetY - 70, 'GRANDPA WOKE UP!', '#ff4d6d', 1.25);
      this.triggerGameOver('woke');
    }
  }

  private updateNoise(dtMs: number, dtSec: number): void {
    this.noiseQuietMs += dtMs;
    // The room settles once Chhotu stays quiet for a moment.
    if (this.noiseQuietMs > 900 && this.noise > 0) {
      this.noise = Math.max(0, this.noise - 7 * dtSec);
    }
    const pct = this.noise / NOISE_MAX;
    if (pct >= 0.55 && this.sleeper.mood === 'sleeping') {
      this.sleeper.mood = 'annoyed';
      this.sleeper.moodTimerMs = 700;
    }
    if (pct >= 0.55 && this.noiseWarned < 1) {
      this.noiseWarned = 1;
      this.sleeper.speechBubble = { text: 'Hmm... kaun hai?', lifeMs: 1300 };
    } else if (pct >= 0.85 && this.noiseWarned < 2) {
      this.noiseWarned = 2;
      this.sleeper.speechBubble = { text: 'Chhotu...?!', lifeMs: 1300 };
      this.addFloatingText(WORLD_WIDTH / 2, 200, 'SHHH! GRANDPA IS WAKING!', '#fb923c', 1.15);
      nativeBridge.haptic('hurt');
    } else if (pct < 0.4 && this.noiseWarned > 0) {
      this.noiseWarned = 0;
    }
  }

  private spawnCoin(forceGold = false): void {
    const fromLeft = Math.random() < 0.5;
    const gold = forceGold || Math.random() < 0.28;
    const lifeMs = gold ? 5200 : 6500;
    this.coins.push({
      id: this.nextId++,
      kind: gold ? 'gold' : 'silver',
      x: fromLeft ? -16 : WORLD_WIDTH + 16,
      y: LAYOUT.fly.top + 40 + Math.random() * 190,
      vx: (fromLeft ? 1 : -1) * (gold ? 78 : 58),
      vy: 0,
      bobPhase: Math.random() * Math.PI * 2,
      radius: gold ? 13 : 15,
      lifeMs,
      maxLifeMs: lifeMs,
    });
  }

  /** Slow, central coin so the first-run player can't miss the lesson. */
  private spawnTutorialCoin(): void {
    this.spawnCoin(false);
    const c = this.coins[this.coins.length - 1];
    c.y = 190;
    c.vx *= 0.4;
    c.lifeMs = 12000;
    c.maxLifeMs = 12000;
  }

  private updateCoins(dtMs: number, dtSec: number): void {
    if (this.coach.step === 'coin' && this.coins.length === 0) this.spawnTutorialCoin();
    const lowAmmo = this.bulletsRemaining <= 4;
    this.coinSpawnMs -= dtMs;
    if (this.coinSpawnMs <= 0 && this.coins.length < 3) {
      this.spawnCoin();
      // Low on bullets? Coins come faster so a careful player is never stranded.
      this.coinSpawnMs = lowAmmo ? 2200 : 6500 + Math.random() * 3500;
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.bobPhase += dtSec * 4;
      c.x += c.vx * dtSec;
      c.y += Math.sin(c.bobPhase) * 18 * dtSec;
      c.lifeMs -= dtMs;
      if (c.lifeMs <= 0 || c.x < -30 || c.x > WORLD_WIDTH + 30) {
        this.coins.splice(i, 1);
      }
    }

    // Empty rifle: guarantee a grabbable coin, then lose if none is grabbed in time.
    if (this.racketMs <= 0 && this.bulletsRemaining <= 0) {
      if (this.coins.length === 0) {
        this.spawnCoin(true);
        const c = this.coins[this.coins.length - 1];
        c.vx *= 0.55;
      }
      this.outOfAmmoMs += dtMs;
      if (this.outOfAmmoMs >= 9000) {
        this.triggerGameOver('ammo');
      }
    } else {
      this.outOfAmmoMs = 0;
    }
  }

  private collectCoin(index: number, grabbedByHand: boolean): void {
    const c = this.coins[index];
    this.coins.splice(index, 1);
    const bullets = c.kind === 'gold' ? 3 : 2;
    this.bulletsRemaining += bullets;
    this.totalBullets += bullets;
    if (this.reloadMs <= 0 && this.ammo < CLIP_SIZE) {
      this.ammo = Math.min(CLIP_SIZE, this.ammo + bullets);
    }
    if (c.kind === 'gold') storage.addCoins(2);
    this.outOfAmmoMs = 0;
    this.coach.onCoin();
    audioEngine.playCoinClink(c.kind === 'gold');
    nativeBridge.haptic('ui');
    this.spawnSplatParticles(c.x, c.y, c.kind === 'gold' ? '#fde047' : '#e2e8f0', 10);
    this.addFloatingText(
      c.x,
      c.y - 16,
      `${grabbedByHand ? 'GRABBED! ' : ''}+${bullets} BULLETS${c.kind === 'gold' ? ' +2 🪙' : ''}`,
      c.kind === 'gold' ? '#fde047' : '#e2e8f0',
      1.05
    );
    this.emitHud();
  }

  private emitHud(): void {
    const boss = this.mosquitoes.find((m) => m.kind === 'boss');
    const t = getStrings(storage.getLang());
    this.callbacks.onHudUpdate({
      mode: this.mode,
      levelId: this.level.id,
      levelName: this.mode === 'endless' ? 'Endless Night' : (t.nightNames[this.level.id] ?? this.level.name),
      score: this.score,
      combo: this.combo,
      hearts: this.sleeper.hearts,
      maxHearts: this.sleeper.maxHearts,
      kills: this.kills,
      targetKills: this.level.targetKills,
      ammo: this.ammo,
      maxAmmo: CLIP_SIZE,
      bulletsRemaining: this.bulletsRemaining,
      totalBullets: this.totalBullets,
      reloadMs: this.reloadMs,
      bossActive: Boolean(boss),
      bossHpRatio: boss ? boss.hp / boss.maxHp : 0,
      racketMs: this.racketMs,
      coilMs: this.coilMs,
      scoreMultiplier: this.scoreMultiplier,
      mechanicHint: this.getMechanicHint(),
      noisePct: Math.round((this.noise / NOISE_MAX) * 100),
    });
  }
}
