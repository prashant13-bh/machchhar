import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  AR_ROUND_SEC,
  arWaveAt,
  computeArCoins,
  deviceOrientationToQuaternion,
  edgeIndicator,
  isShotHit,
} from '../src/engine/arMath';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const forwardOf = (q: THREE.Quaternion) => new THREE.Vector3(0, 0, -1).applyQuaternion(q);
const upOf = (q: THREE.Quaternion) => new THREE.Vector3(0, 1, 0).applyQuaternion(q);

test('AR gyro: phone flat looks down, upright portrait and upright landscape look ahead with up pointing up', () => {
  const flat = deviceOrientationToQuaternion(0, 0, 0, 0);
  const fwdFlat = forwardOf(flat);
  assert.ok(near(fwdFlat.y, -1), `flat phone looks down, got ${fwdFlat.toArray()}`);

  const portrait = deviceOrientationToQuaternion(0, 90, 0, 0);
  const fwdP = forwardOf(portrait);
  assert.ok(near(fwdP.z, -1) && near(fwdP.y, 0), `upright portrait looks ahead, got ${fwdP.toArray()}`);
  assert.ok(near(upOf(portrait).y, 1), 'portrait: camera up is world up');

  // Landscape, rotated counter-clockwise (screen angle 90): beta 0, gamma -90.
  const landscape = deviceOrientationToQuaternion(0, 0, -90, 90);
  const fwdL = forwardOf(landscape);
  assert.ok(near(fwdL.y, 0), `upright landscape looks level, got ${fwdL.toArray()}`);
  assert.ok(near(fwdL.length(), 1));
  assert.ok(near(upOf(landscape).y, 1), `landscape: camera up is world up, got ${upOf(landscape).toArray()}`);

  // Turning on the spot (alpha) turns the view around the vertical axis and keeps it level.
  const turned = deviceOrientationToQuaternion(90, 90, 0, 0);
  const fwdT = forwardOf(turned);
  assert.ok(near(fwdT.y, 0) && near(Math.abs(fwdT.x), 1), `turned 90 degrees looks sideways, got ${fwdT.toArray()}`);
});

test('AR shot: hits a mosquito on the aim line within its radius, never one behind', () => {
  const origin = new THREE.Vector3(0, 0, 0);
  const dir = new THREE.Vector3(0, 0, -1);
  assert.equal(isShotHit(origin, dir, new THREE.Vector3(0.1, 0, -2.5), 0.2), true, 'slightly off centre still hits');
  assert.equal(isShotHit(origin, dir, new THREE.Vector3(0.5, 0, -2.5), 0.2), false, 'too far off the line misses');
  assert.equal(isShotHit(origin, dir, new THREE.Vector3(0, 0, 2.5), 0.2), false, 'behind the player never hits');
});

test('AR edge arrows: none for on-screen mosquitoes, edge-clamped arrows for off-screen and behind ones', () => {
  assert.equal(edgeIndicator(0.2, -0.3, false), null, 'on screen: no arrow');

  const right = edgeIndicator(3, 0, false)!;
  assert.ok(right.x > 0.8 && near(right.y, 0), 'off to the right: arrow on the right edge');
  assert.ok(near(right.angle, 0));

  const up = edgeIndicator(0.5, 4, false)!;
  assert.ok(near(Math.max(Math.abs(up.x), Math.abs(up.y)), 0.86), 'arrow sits on the edge margin');
  assert.ok(up.y > 0);

  // Behind the camera the projected point is mirrored: an arrow must point the other way.
  const behind = edgeIndicator(0.3, 0.1, true)!;
  assert.ok(behind.x < 0, 'behind and projected right means turn left');

  const straightBehind = edgeIndicator(0, 0, true)!;
  assert.ok(straightBehind.y < 0, 'straight behind points down (turn around)');
});

test('AR round: difficulty ramps up over the round and coins reward kills and survival', () => {
  const start = arWaveAt(0);
  const end = arWaveAt(AR_ROUND_SEC);
  assert.ok(end.spawnEveryMs < start.spawnEveryMs, 'spawns get faster');
  assert.ok(end.maxAlive > start.maxAlive, 'more mosquitoes at once');
  assert.ok(end.approachSpeed > start.approachSpeed, 'mosquitoes close in faster');
  assert.deepEqual(arWaveAt(-5), start, 'clamped before the start');
  assert.deepEqual(arWaveAt(AR_ROUND_SEC + 30), end, 'clamped after the end');

  assert.equal(computeArCoins(0, false), 5, 'always a small reward for trying');
  assert.equal(computeArCoins(20, false), 30);
  assert.equal(computeArCoins(20, true), 45, 'surviving the round adds a bonus');
});
