export type EaseFn = (t: number) => number;

export const Ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
} satisfies Record<string, EaseFn>;

export interface TweenHandle {
  onComplete(fn: () => void): TweenHandle;
  kill(): void;
}

interface TweenRecord {
  target: Record<string, number>;
  from: Record<string, number>;
  to: Record<string, number>;
  durationMs: number;
  delayMs: number;
  elapsedMs: number;
  ease: EaseFn;
  started: boolean;
  dead: boolean;
  done?: () => void;
}

/** Property tweens with easing, like Godot's Tween. Drive with update(dtMs) from the game loop. */
export class TweenManager {
  private tweens: TweenRecord[] = [];

  to<T extends object>(
    target: T,
    props: Partial<Record<keyof T, number>>,
    durationMs: number,
    ease: EaseFn = Ease.outQuad,
    delayMs = 0,
  ): TweenHandle {
    const rec: TweenRecord = {
      target: target as unknown as Record<string, number>,
      from: {},
      to: props as Record<string, number>,
      durationMs: Math.max(1, durationMs),
      delayMs,
      elapsedMs: 0,
      ease,
      started: false,
      dead: false,
    };
    this.tweens.push(rec);
    const handle: TweenHandle = {
      onComplete: (fn) => {
        rec.done = fn;
        return handle;
      },
      kill: () => {
        rec.dead = true;
      },
    };
    return handle;
  }

  killTweensOf(target: object): void {
    for (const t of this.tweens) if (t.target === target) t.dead = true;
  }

  update(dtMs: number): void {
    for (const t of this.tweens) {
      if (t.dead) continue;
      let dt = dtMs;
      if (t.delayMs > 0) {
        const used = Math.min(t.delayMs, dt);
        t.delayMs -= used;
        dt -= used;
        if (t.delayMs > 0) continue;
      }
      if (!t.started) {
        t.started = true;
        for (const k of Object.keys(t.to)) t.from[k] = t.target[k];
      }
      t.elapsedMs = Math.min(t.durationMs, t.elapsedMs + dt);
      const p = t.elapsedMs / t.durationMs;
      const e = t.ease(p);
      for (const k of Object.keys(t.to)) {
        t.target[k] = p >= 1 ? t.to[k] : t.from[k] + (t.to[k] - t.from[k]) * e;
      }
      if (p >= 1) {
        t.dead = true;
        t.done?.();
      }
    }
    this.tweens = this.tweens.filter((t) => !t.dead);
  }

  clear(): void {
    this.tweens = [];
  }

  get active(): number {
    return this.tweens.length;
  }
}
