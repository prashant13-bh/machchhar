import type { MosquitoKind, PowerUpKind } from '../config/levels';
import type { BlasterSkinId } from '../config/profile';

export const WORLD_WIDTH = 480;
export const WORLD_HEIGHT = 800;

export interface Mosquito {
  id: number;
  kind: MosquitoKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hitRadius: number;
  hp: number;
  maxHp: number;
  speed: number;
  wingPhase: number;
  wobblePhase: number;
  wobbleFreq: number;
  state: 'flying' | 'diving' | 'stunned';
  stateTimer: number;
  flashTimer: number;
  points: number;
  targetX: number;
  targetY: number;
  songIndex?: number;
  dodgeCooldownMs?: number;
  orbitAngle?: number;
  orbitParentId?: number;
  soundWaveTimerMs?: number;
  isDecoy?: boolean;
  decoyLifeMs?: number;
  chargeTimerMs?: number;
  comedyRole?: 'neta' | 'barati' | 'chor';
}

export interface SoundWaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lifeMs: number;
  maxLifeMs: number;
  fromBass?: boolean;
}

export interface GeckoHelper {
  active: boolean;
  x: number;
  y: number;
  dir: 1 | -1;
  speed: number;
  snackCooldownMs: number;
  scaredTimerMs: number;
  snacksEaten: number;
}

export interface InteractivePropsState {
  fanAngle: number;
  fanTurboMs: number;
  alarmCooldownMs: number;
  alarmRingingMs: number;
  alarmCycleMs: number;
  alarmFrenzyMs: number;
  lampOff: boolean;
  emergencyLightMs: number;
  windX: number;
  windCycleMs: number;
  discoBeatMs: number;
}

export interface FloatingPowerUp {
  id: number;
  kind: PowerUpKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  radius: number;
  lifeMs: number;
}

export interface ImpactEffect {
  x: number;
  y: number;
  radius: number;
  lifeMs: number;
  maxLifeMs: number;
  label: string;
  color: string;
  isZap: boolean;
}

export interface BulletTracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lifeMs: number;
  maxLifeMs: number;
  isZap: boolean;
  skinId?: BlasterSkinId;
}

export interface ShellCasing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  lifeMs: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  lifeMs: number;
  maxLifeMs: number;
}

export interface ZzzBubble {
  x: number;
  y: number;
  size: number;
  alpha: number;
  driftPhase: number;
}

export interface SleeperState {
  hearts: number;
  maxHearts: number;
  mood: 'sleeping' | 'annoyed' | 'bitten' | 'awake';
  moodTimerMs: number;
  shakeTimerMs: number;
  breathPhase: number;
  targetX: number;
  targetY: number;
  gunPivotX: number;
  gunPivotY: number;
  gunAngle: number;
  aimX: number;
  aimY: number;
  rayEndX: number;
  rayEndY: number;
  isAiming: boolean;
  aimLockedOn: boolean;
  recoilTimerMs: number;
  muzzleFlashMs: number;
  speechBubble: { text: string; lifeMs: number } | null;
}

export interface HudSnapshot {
  mode: 'campaign' | 'endless';
  playStyle?: 'sniper' | 'runner3d' | 'hunt3d';
  shockwavePct?: number;
  chaserAlert?: boolean;
  batInRange?: boolean;
  blasterAmmo?: number;
  blasterMaxAmmo?: number;
  timeLeftSec?: number;
  radarText?: string;
  bitesCount?: number;
  maxBites?: number;
  levelId: number;
  levelName: string;
  score: number;
  combo: number;
  hearts: number;
  maxHearts: number;
  kills: number;
  targetKills: number;
  ammo: number;
  maxAmmo: number;
  bulletsRemaining: number;
  totalBullets: number;
  reloadMs: number;
  bossActive: boolean;
  bossHpRatio: number;
  racketMs: number;
  coilMs: number;
  scoreMultiplier: number;
  mechanicHint?: string;
  weaponKind?: 'blaster' | 'shotgun' | 'carbine';
  adsZoom?: boolean;
  zoneRadius?: number;
  zoneOutside?: boolean;
  floorNum?: 1 | 2;
  killFeed?: string;
  yawDeg?: number;
  miniMap?: {
    px: number;
    pz: number;
    yaw: number;
    zoneR: number;
    blocks: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; kind: string }>;
    bugs: Array<{ x: number; z: number }>;
    crates: Array<{ x: number; z: number; kind: string }>;
  };
}
