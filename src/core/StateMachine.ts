import { Signal } from './Signal';

export interface State<K extends string, C> {
  enter?(ctx: C, from: K | null): void;
  exit?(ctx: C, to: K): void;
  /** Return a state key to transition, or nothing to stay. */
  update?(ctx: C, dtSec: number, timeInState: number): K | void | undefined;
}

/** Finite state machine for AI and character states (Grandpa, mosquitoes, game phases). */
export class StateMachine<K extends string, C> {
  readonly changed = new Signal<{ from: K; to: K }>();
  private currentKey: K;
  private time = 0;

  constructor(
    private readonly ctx: C,
    private readonly states: Record<K, State<K, C>>,
    initial: K,
  ) {
    this.currentKey = initial;
    this.states[initial].enter?.(ctx, null);
  }

  get current(): K {
    return this.currentKey;
  }

  get timeInState(): number {
    return this.time;
  }

  transition(next: K): void {
    if (next === this.currentKey) return;
    const from = this.currentKey;
    this.states[from].exit?.(this.ctx, next);
    this.currentKey = next;
    this.time = 0;
    this.states[next].enter?.(this.ctx, from);
    this.changed.emit({ from, to: next });
  }

  update(dtSec: number): void {
    this.time += dtSec;
    const next = this.states[this.currentKey].update?.(this.ctx, dtSec, this.time);
    if (next && next !== this.currentKey) this.transition(next);
  }
}
