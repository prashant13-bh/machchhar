import * as THREE from 'three';

/**
 * Pure helpers for the AR Mosquito Hunt (camera mode): gyro to camera direction, shot hits,
 * off-screen arrows and round difficulty. No DOM here, so all of it is unit-tested.
 */

export const AR_ROUND_SEC = 60;
export const AR_MAX_HEARTS = 3;
/** The King mosquito arrives this many seconds into the round. */
export const AR_BOSS_AT_SEC = 38;

const DEG = Math.PI / 180;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
/** -90 degrees around X: the device's "looking out of the back" frame to three.js's camera frame. */
const SCREEN_TO_CAMERA = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const scratchEuler = new THREE.Euler();
const scratchQuat = new THREE.Quaternion();

/**
 * Turns a `deviceorientation` reading (alpha, beta, gamma in degrees) and the screen rotation
 * (`screen.orientation.angle`, degrees) into the camera rotation that looks out of the back
 * of the phone. Same maths as three.js's former DeviceOrientationControls.
 */
export function deviceOrientationToQuaternion(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg: number,
  out = new THREE.Quaternion()
): THREE.Quaternion {
  scratchEuler.set(betaDeg * DEG, alphaDeg * DEG, -gammaDeg * DEG, 'YXZ');
  out.setFromEuler(scratchEuler);
  out.multiply(SCREEN_TO_CAMERA);
  out.multiply(scratchQuat.setFromAxisAngle(Z_AXIS, -screenAngleDeg * DEG));
  return out;
}

/** True when the aim line (origin + t * dir, t > 0, dir normalised) passes within `radius` of `point`. */
export function isShotHit(origin: THREE.Vector3, dir: THREE.Vector3, point: THREE.Vector3, radius: number): boolean {
  const toPoint = point.clone().sub(origin);
  const along = toPoint.dot(dir);
  if (along <= 0) return false;
  const closest = origin.clone().addScaledVector(dir, along);
  return closest.distanceTo(point) <= radius;
}

export interface EdgeArrow {
  /** Position on screen in normalised device coordinates (-1..1, y up). */
  x: number;
  y: number;
  /** Direction the arrow points, radians (0 = right, PI/2 = up). */
  angle: number;
}

/**
 * Where to draw an arrow for a mosquito that is off screen. `ndcX/ndcY` is its projected
 * position; `behind` is true when it is behind the camera (projection is then mirrored).
 * Returns null when it is on screen.
 */
export function edgeIndicator(ndcX: number, ndcY: number, behind: boolean, margin = 0.86): EdgeArrow | null {
  if (!behind && Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1) return null;
  let x = behind ? -ndcX : ndcX;
  let y = behind ? -ndcY : ndcY;
  if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) {
    // Straight behind: point down, meaning "turn around".
    x = 0;
    y = -1;
  }
  const scale = margin / Math.max(Math.abs(x), Math.abs(y));
  x *= scale;
  y *= scale;
  return { x, y, angle: Math.atan2(y, x) };
}

export interface ArWave {
  spawnEveryMs: number;
  maxAlive: number;
  /** How fast mosquitoes close in on the player, metres per second. */
  approachSpeed: number;
  tankChance: number;
  singerChance: number;
  /** Other insects that join the swarm as the round goes on. */
  flyChance: number;
  mothChance: number;
  cockroachChance: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Difficulty at a moment of the round: starts gentle, ends busy. */
export function arWaveAt(elapsedSec: number): ArWave {
  const t = Math.min(1, Math.max(0, elapsedSec / AR_ROUND_SEC));
  return {
    spawnEveryMs: Math.round(lerp(1700, 720, t)),
    maxAlive: Math.round(lerp(3, 7, t)),
    approachSpeed: Number(lerp(0.12, 0.3, t).toFixed(3)),
    tankChance: Number(lerp(0, 0.24, t).toFixed(3)),
    singerChance: Number(lerp(0.12, 0.2, t).toFixed(3)),
    flyChance: Number(lerp(0.1, 0.16, t).toFixed(3)),
    mothChance: Number(lerp(0.14, 0.08, t).toFixed(3)),
    cockroachChance: Number(lerp(0, 0.12, t).toFixed(3)),
  };
}

/** Coins for a finished AR round: something for trying, more per mosquito, a bonus for surviving. */
export function computeArCoins(kills: number, survived: boolean): number {
  return Math.max(5, Math.round(kills * 1.5) + (survived ? 15 : 0));
}
