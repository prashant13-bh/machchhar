import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUNT_CAM,
  HUNT_CAM_ADS,
  boomFractionClear,
  shoulderCameraPose,
  smoothFactor,
} from '../src/engine/chaseCamera';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

test('Shoulder camera: behind and left of the hero, looking straight ahead from the shoulder', () => {
  const hero = { x: 0, y: 0, z: 0 };
  const pose = shoulderCameraPose(hero, 0, 0, HUNT_CAM);
  assert.ok(near(pose.position.z, HUNT_CAM.distance), 'behind the hero (yaw 0 faces -Z)');
  assert.ok(pose.position.x < 0, 'over the left shoulder');
  assert.ok(near(pose.position.y, HUNT_CAM.height));
  assert.ok(pose.target.z < 0, 'looks ahead');
  assert.ok(near(pose.target.x, pose.position.x), 'looks parallel to the hero, so the hero stays right of centre');

  // Turned to face +X (yaw -90 degrees): camera is behind (-X side) and to the hero's left (-Z side).
  const turned = shoulderCameraPose(hero, -Math.PI / 2, 0, HUNT_CAM);
  assert.ok(turned.position.x < -2, 'behind when facing +X');
  assert.ok(turned.position.z < 0, "on the hero's left when facing +X");
  assert.ok(turned.target.x > 10, 'looks along +X');

  const up = shoulderCameraPose(hero, 0, 0.3, HUNT_CAM);
  assert.ok(up.target.y > pose.target.y, 'pitching up raises the view');

  const ads = shoulderCameraPose(hero, 0, 0, HUNT_CAM_ADS);
  assert.ok(ads.position.z < pose.position.z, 'aiming pulls the camera in');
  assert.ok(HUNT_CAM_ADS.fov < HUNT_CAM.fov, 'aiming zooms in');
});

test('Shoulder camera: a wall between the hero and the camera pulls the camera in front of it', () => {
  const pivot = { x: 0, y: 1.6, z: 0 };
  const desired = { x: 0, y: 1.6, z: 3 };
  assert.equal(boomFractionClear(pivot, desired, []), 1, 'open space: full distance');
  const wall = { minX: -5, maxX: 5, minZ: 1.5, maxZ: 1.7, minY: 0, maxY: 3 };
  const t = boomFractionClear(pivot, desired, [wall]);
  assert.ok(t < 0.5 && t >= 0.2, `stops before the wall, got ${t}`);
  const low = { minX: -5, maxX: 5, minZ: 1.5, maxZ: 1.7, minY: 0, maxY: 0.8 };
  assert.equal(boomFractionClear(pivot, desired, [low]), 1, 'a low wall under the camera does not block it');
  const hugging = { minX: -5, maxX: 5, minZ: 0.05, maxZ: 0.1, minY: 0, maxY: 3 };
  assert.equal(boomFractionClear(pivot, desired, [hugging]), 0.2, 'never closer than the minimum');
});

test('Shoulder camera: smoothing does not depend on frame rate', () => {
  // Two 1/60 s steps must land where one 1/30 s step lands.
  const one = smoothFactor(1 / 30, 12);
  const a = smoothFactor(1 / 60, 12);
  const two = 1 - (1 - a) * (1 - a);
  assert.ok(near(one, two, 1e-9));
  assert.equal(smoothFactor(0, 12), 0);
  assert.ok(smoothFactor(10, 12) > 0.999);
});

test('Real-look effects: switch off on phones that cannot hold the frame rate, ignore pauses', async () => {
  const { shouldDowngrade, MIN_FPS_FOR_EFFECTS } = await import('../src/engine/PostFX');
  const fast = Array.from({ length: 150 }, () => 1 / 60);
  const slow = Array.from({ length: 150 }, () => 1 / 30);
  assert.equal(shouldDowngrade(fast), false, '60 fps keeps the effects');
  assert.equal(shouldDowngrade(slow), true, '30 fps turns them off');
  const withPauses = [...fast, 2.5, 4.0, 1.2];
  assert.equal(shouldDowngrade(withPauses), false, 'a pause or tab switch is not counted as slow');
  assert.equal(shouldDowngrade(Array.from({ length: 20 }, () => 1 / 20)), false, 'too few frames to judge');
  assert.ok(MIN_FPS_FOR_EFFECTS >= 30 && MIN_FPS_FOR_EFFECTS <= 50);
});
