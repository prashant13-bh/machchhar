export interface GameLoopHooks {
  /** Deterministic simulation step (Godot `_physics_process`). */
  fixedUpdate(dtSec: number): void;
  /** Draw once per display frame; alpha = progress toward the next fixed step (0..1). */
  render(alpha: number, frameDtSec: number): void;
}

/**
 * Fixed-timestep loop with an accumulator. Simulation runs at a constant rate regardless of
 * display refresh (60/90/120 Hz phones behave the same). Supports hit-stop and time scale.
 */
export class GameLoop {
  readonly stepMs: number;
  /** 1 = normal, 0.5 = slow motion. */
  timeScale = 1;
  /** Longest frame we accept (tab switches, GC pauses) before clamping. */
  maxFrameMs = 100;
  /** Max simulation steps per frame, prevents the spiral of death on slow phones. */
  maxSteps = 5;

  private acc = 0;
  private hitStopMs = 0;
  private rafId = 0;
  private lastAt = 0;

  constructor(private readonly hooks: GameLoopHooks, stepHz = 60) {
    this.stepMs = 1000 / stepHz;
  }

  get isFrozen(): boolean {
    return this.hitStopMs > 0;
  }

  /** Freeze the simulation for a few ms (impact feel); rendering continues. */
  hitStop(ms: number): void {
    this.hitStopMs = Math.max(this.hitStopMs, ms);
  }

  reset(): void {
    this.acc = 0;
    this.hitStopMs = 0;
    this.timeScale = 1;
  }

  /** Advance by one display frame. Returns how many fixed steps ran. */
  advance(frameMs: number): number {
    let ms = Math.min(Math.max(0, frameMs), this.maxFrameMs);
    if (this.hitStopMs > 0) {
      const frozen = Math.min(this.hitStopMs, ms);
      this.hitStopMs -= frozen;
      ms -= frozen;
    }
    this.acc += ms * this.timeScale;
    let steps = 0;
    while (this.acc >= this.stepMs && steps < this.maxSteps) {
      this.hooks.fixedUpdate(this.stepMs / 1000);
      this.acc -= this.stepMs;
      steps += 1;
    }
    if (steps === this.maxSteps && this.acc >= this.stepMs) {
      this.acc = 0; // drop the backlog instead of slowing to a crawl
    }
    this.hooks.render(this.acc / this.stepMs, frameMs / 1000);
    return steps;
  }

  start(): void {
    if (this.rafId || typeof requestAnimationFrame === 'undefined') return;
    this.lastAt = performance.now();
    const tick = (now: number): void => {
      const dt = now - this.lastAt;
      this.lastAt = now;
      this.advance(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }
}
