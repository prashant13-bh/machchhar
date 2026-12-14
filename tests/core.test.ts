import test from 'node:test';
import assert from 'node:assert/strict';
import { Signal } from '../src/core/Signal';
import { StateMachine } from '../src/core/StateMachine';
import { GameLoop } from '../src/core/GameLoop';
import { Ease, TweenManager } from '../src/core/Tween';
import { Pool } from '../src/core/Pool';
import { Camera2D } from '../src/core/Camera2D';

test('Signal: connect, emit, disconnect via returned handle', () => {
  const sig = new Signal<number>();
  const got: number[] = [];
  const off = sig.connect((n) => got.push(n));
  sig.emit(1);
  off();
  sig.emit(2);
  assert.deepEqual(got, [1]);
  assert.equal(sig.size, 0);
});

test('StateMachine: enter/exit order, update-driven transition, time in state', () => {
  const log: string[] = [];
  const ctx = { noise: 0 };
  type S = 'asleep' | 'stirring' | 'awake';
  const fsm = new StateMachine<S, typeof ctx>(
    ctx,
    {
      asleep: { enter: () => log.push('enter:asleep'), exit: () => log.push('exit:asleep'), update: (c) => (c.noise >= 55 ? 'stirring' : undefined) },
      stirring: { enter: () => log.push('enter:stirring'), update: (c) => (c.noise >= 100 ? 'awake' : c.noise < 40 ? 'asleep' : undefined) },
      awake: { enter: () => log.push('enter:awake') },
    },
    'asleep',
  );
  const changes: string[] = [];
  fsm.changed.connect(({ from, to }) => changes.push(`${from}->${to}`));
  fsm.update(0.5);
  assert.equal(fsm.current, 'asleep');
  assert.equal(fsm.timeInState, 0.5);
  ctx.noise = 60;
  fsm.update(0.1);
  assert.equal(fsm.current, 'stirring');
  assert.equal(fsm.timeInState, 0);
  ctx.noise = 100;
  fsm.update(0.1);
  assert.equal(fsm.current, 'awake');
  assert.deepEqual(log, ['enter:asleep', 'exit:asleep', 'enter:stirring', 'enter:awake']);
  assert.deepEqual(changes, ['asleep->stirring', 'stirring->awake']);
});

test('GameLoop: fixed steps, interpolation alpha, spiral-of-death clamp, hit-stop, time scale', () => {
  const steps: number[] = [];
  let lastAlpha = -1;
  const loop = new GameLoop({ fixedUpdate: (dt) => steps.push(dt), render: (alpha) => (lastAlpha = alpha) }, 60);
  assert.equal(loop.advance(1000 / 60), 1);
  assert.ok(Math.abs(steps[0] - 1 / 60) < 1e-9);
  // Half a step: no update, alpha ~0.5
  assert.equal(loop.advance(1000 / 120), 0);
  assert.ok(Math.abs(lastAlpha - 0.5) < 1e-6);
  // Huge frame is clamped (no runaway catch-up)
  assert.ok(loop.advance(5000) <= loop.maxSteps);
  // Hit-stop freezes the simulation but still renders
  steps.length = 0;
  loop.hitStop(50);
  assert.equal(loop.advance(40), 0);
  assert.equal(loop.isFrozen, true);
  loop.advance(10 + 1000 / 60);
  assert.equal(steps.length, 1);
  // Slow-mo halves simulated time
  steps.length = 0;
  loop.reset();
  loop.timeScale = 0.5;
  loop.advance(1000 / 30);
  assert.equal(steps.length, 1);
});

test('Tween: eases properties, fires onComplete, can be killed', () => {
  const tm = new TweenManager();
  const obj = { x: 0, scale: 1 };
  let done = false;
  tm.to(obj, { x: 100, scale: 2 }, 200, Ease.linear).onComplete(() => (done = true));
  tm.update(100);
  assert.ok(Math.abs(obj.x - 50) < 1e-6);
  tm.update(100);
  assert.equal(obj.x, 100);
  assert.equal(obj.scale, 2);
  assert.equal(done, true);
  assert.equal(tm.active, 0);

  const h = tm.to(obj, { x: 0 }, 100, Ease.outQuad, 50);
  tm.update(50);
  assert.equal(obj.x, 100, 'delay respected');
  h.kill();
  tm.update(100);
  assert.equal(obj.x, 100);
  assert.ok(Ease.outBack(1) > 0.999 && Ease.outBack(1) < 1.001);
});

test('Pool: reuses released objects and resets them', () => {
  let created = 0;
  const pool = new Pool(() => ({ id: ++created, life: 0 }), (o) => (o.life = 0), 2);
  assert.equal(pool.created, 2);
  const a = pool.acquire();
  a.life = 5;
  pool.release(a);
  const b = pool.acquire();
  assert.equal(b, a);
  assert.equal(b.life, 0);
  pool.acquire();
  pool.acquire();
  assert.equal(pool.created, 3);
});

test('Camera2D: trauma shakes then decays to rest', () => {
  const cam = new Camera2D({ maxOffset: 12, decayPerSec: 2 });
  cam.addTrauma(0.6);
  cam.update(1 / 60, 0.3);
  assert.ok(Math.abs(cam.offsetX) > 0 || Math.abs(cam.offsetY) > 0);
  assert.ok(Math.abs(cam.offsetX) <= 12 && Math.abs(cam.offsetY) <= 12);
  for (let i = 0; i < 120; i++) cam.update(1 / 60, i / 60);
  assert.equal(cam.trauma, 0);
  assert.equal(cam.offsetX, 0);
  assert.equal(cam.offsetY, 0);
  cam.addTrauma(5);
  assert.equal(cam.trauma, 1, 'trauma is clamped');
});
