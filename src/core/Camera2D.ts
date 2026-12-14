export interface Camera2DOptions {
  /** Max shake offset in world units at full trauma. */
  maxOffset?: number;
  /** Max shake rotation in radians at full trauma. */
  maxAngle?: number;
  /** Trauma lost per second. */
  decayPerSec?: number;
}

/**
 * Trauma-based camera shake (shake = trauma²), the standard technique from GDC "Juicing your
 * cameras". Small hits add a little trauma, big events add a lot; it decays smoothly.
 */
export class Camera2D {
  trauma = 0;
  offsetX = 0;
  offsetY = 0;
  angle = 0;
  zoom = 1;
  private readonly maxOffset: number;
  private readonly maxAngle: number;
  private readonly decay: number;

  constructor(opts: Camera2DOptions = {}) {
    this.maxOffset = opts.maxOffset ?? 10;
    this.maxAngle = opts.maxAngle ?? 0.04;
    this.decay = opts.decayPerSec ?? 1.6;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, Math.max(0, this.trauma + amount));
  }

  update(dtSec: number, timeSec: number): void {
    if (this.trauma <= 0) {
      this.offsetX = 0;
      this.offsetY = 0;
      this.angle = 0;
      return;
    }
    const shake = this.trauma * this.trauma;
    // Smooth pseudo-noise from layered sines (no per-frame random jitter).
    const n = (seed: number) =>
      (Math.sin(timeSec * 41.3 + seed) + Math.sin(timeSec * 27.7 + seed * 2.1) * 0.6) / 1.6;
    this.offsetX = this.maxOffset * shake * n(1.3);
    this.offsetY = this.maxOffset * shake * n(7.9);
    this.angle = this.maxAngle * shake * n(4.2);
    this.trauma = Math.max(0, this.trauma - this.decay * dtSec);
    if (this.trauma === 0) {
      this.offsetX = 0;
      this.offsetY = 0;
      this.angle = 0;
    }
  }

  reset(): void {
    this.trauma = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.angle = 0;
    this.zoom = 1;
  }
}
