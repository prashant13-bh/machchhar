import { Signal } from '../core/Signal';
import { StateMachine } from '../core/StateMachine';

export type CoachStep = 'aim' | 'fire' | 'coin' | 'meter' | 'done';

/** One short hint per step, shown inside the game only when it's needed. */
export const COACH_TEXT: Record<CoachStep, string> = {
  aim: '👆 Drag to aim at a mosquito',
  fire: '🤫 Let go to fire, silent shot!',
  coin: '🪙 Shoot the coin for more bullets',
  meter: "😴 Misses are loud! Keep Dadaji's sleep meter low",
  done: '',
};

const METER_HINT_SEC = 4.5;

/** First-session coach: aim -> fire -> coin -> meter -> done. Ignores out-of-order events. */
export class Coach {
  readonly stepChanged = new Signal<CoachStep>();
  private readonly fsm: StateMachine<CoachStep, Coach>;
  private flags = { aimed: false, shot: false, coin: false };

  constructor(active: boolean) {
    this.fsm = new StateMachine<CoachStep, Coach>(
      this,
      {
        aim: { update: (c) => (c.flags.aimed ? 'fire' : undefined) },
        fire: { update: (c) => (c.flags.shot ? 'coin' : undefined) },
        coin: { update: (c) => (c.flags.coin ? 'meter' : undefined) },
        meter: { update: (_c, _dt, t) => (t >= METER_HINT_SEC ? 'done' : undefined) },
        done: {},
      },
      active ? 'aim' : 'done',
    );
    this.fsm.changed.connect(({ to }) => this.stepChanged.emit(to));
  }

  get step(): CoachStep {
    return this.fsm.current;
  }

  get active(): boolean {
    return this.fsm.current !== 'done';
  }

  get text(): string {
    return COACH_TEXT[this.fsm.current];
  }

  onAim(): void {
    if (this.step !== 'aim') return;
    this.flags.aimed = true;
    this.fsm.update(0);
  }

  onShot(): void {
    if (this.step !== 'fire') return;
    this.flags.shot = true;
    this.fsm.update(0);
  }

  onCoin(): void {
    if (this.step !== 'coin') return;
    this.flags.coin = true;
    this.fsm.update(0);
  }

  update(dtSec: number): void {
    this.fsm.update(dtSec);
  }
}
