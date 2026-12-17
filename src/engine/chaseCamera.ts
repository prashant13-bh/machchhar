import type { WorldAABB } from './World3DBuilder';

/**
 * Over-the-shoulder ("PUBG-style") chase camera maths, shared by Mosquito Hunt and Night Run.
 *
 * The camera sits behind and to the LEFT of the hero: the hero's blaster is in the left hand, so a
 * left-shoulder view shows the gun beside the hero and keeps the hero right of centre, clear of
 * the crosshair. Pure functions, no three.js objects, so all of it is unit-tested.
 *
 * Heading convention (as in the engines): yaw 0 looks along -Z; forward = (-sin yaw, -cos yaw),
 * right = (cos yaw, -sin yaw).
 */

export interface ShoulderCamConfig {
  /** Metres behind the hero. */
  distance: number;
  /** Metres to the side; negative = over the left shoulder. */
  side: number;
  /** Camera height above the hero's feet. */
  height: number;
  /** How far ahead the camera looks (sets how much pitch moves the view). */
  lookAhead: number;
  /** Height the camera looks at, above the hero's feet. */
  lookHeight: number;
  fov: number;
}

/** Hunt, walking around. */
export const HUNT_CAM: ShoulderCamConfig = { distance: 3.0, side: -0.85, height: 1.82, lookAhead: 18, lookHeight: 1.5, fov: 62 };
/** Hunt, aiming (the Aim button): closer, tighter, zoomed. */
export const HUNT_CAM_ADS: ShoulderCamConfig = { distance: 1.55, side: -0.62, height: 1.7, lookAhead: 18, lookHeight: 1.55, fov: 40 };
/** Night Run: a little higher and further so the lanes and obstacles ahead stay readable. */
export const RUNNER_CAM: ShoulderCamConfig = { distance: 3.3, side: -0.95, height: 2.25, lookAhead: 18, lookHeight: 1.45, fov: 64 };

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CamPose {
  position: Vec3;
  target: Vec3;
}

/** Camera position and look target for a hero at (x, y, z) facing `yaw`, looking up/down by `pitch` (radians-ish slope). */
export function shoulderCameraPose(hero: Vec3, yaw: number, pitch: number, cfg: ShoulderCamConfig): CamPose {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  return {
    position: {
      x: hero.x - fx * cfg.distance + rx * cfg.side,
      y: hero.y + cfg.height - pitch * 0.9,
      z: hero.z - fz * cfg.distance + rz * cfg.side,
    },
    // Look straight ahead from the shoulder (parallel to the hero's facing), so the hero stays off-centre.
    target: {
      x: hero.x + fx * cfg.lookAhead + rx * cfg.side,
      y: hero.y + cfg.lookHeight + pitch * cfg.lookAhead * 0.55,
      z: hero.z + fz * cfg.lookAhead + rz * cfg.side,
    },
  };
}

function insideBox(x: number, y: number, z: number, b: WorldAABB, pad: number): boolean {
  return (
    x > b.minX - pad &&
    x < b.maxX + pad &&
    z > b.minZ - pad &&
    z < b.maxZ + pad &&
    y > (b.minY ?? 0) - pad &&
    y < (b.maxY ?? 4) + pad
  );
}

/**
 * How far along the boom (0..1, from `pivot` at the hero's head to `desired`) the camera can go
 * before it would enter a wall. Returns at least `minFraction` so the camera never sits inside
 * the hero's head.
 */
export function boomFractionClear(
  pivot: Vec3,
  desired: Vec3,
  colliders: readonly WorldAABB[],
  pad = 0.22,
  minFraction = 0.2,
  steps = 14
): number {
  let lastClear = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = pivot.x + (desired.x - pivot.x) * t;
    const y = pivot.y + (desired.y - pivot.y) * t;
    const z = pivot.z + (desired.z - pivot.z) * t;
    if (colliders.some((b) => insideBox(x, y, z, b, pad))) {
      return Math.max(minFraction, lastClear);
    }
    lastClear = t;
  }
  return 1;
}

/** Frame-rate independent smoothing factor: use as lerp(current, target, smoothFactor(dt, sharpness)). */
export function smoothFactor(dt: number, sharpness: number): number {
  return 1 - Math.exp(-Math.max(0, sharpness) * Math.max(0, dt));
}
