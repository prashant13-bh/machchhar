/** Typed signal, like Godot's `signal`: decouples emitters (engines) from listeners (UI, audio). */
export class Signal<T = void> {
  private listeners = new Set<(payload: T) => void>();

  /** Connects a listener. Returns a function that disconnects it. */
  connect(fn: (payload: T) => void): () => void {
    this.listeners.add(fn);
    return () => this.disconnect(fn);
  }

  disconnect(fn: (payload: T) => void): void {
    this.listeners.delete(fn);
  }

  emit(payload: T): void {
    for (const fn of [...this.listeners]) fn(payload);
  }

  clear(): void {
    this.listeners.clear();
  }

  get size(): number {
    return this.listeners.size;
  }
}
