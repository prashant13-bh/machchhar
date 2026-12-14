/** Object pool: reuse short-lived objects (particles, popups) to avoid GC stutter on low-end phones. */
export class Pool<T> {
  private freeList: T[] = [];
  private createdCount = 0;

  constructor(
    private readonly create: () => T,
    private readonly resetFn?: (obj: T) => void,
    prewarm = 0,
  ) {
    for (let i = 0; i < prewarm; i++) {
      this.freeList.push(this.create());
      this.createdCount += 1;
    }
  }

  acquire(): T {
    const obj = this.freeList.pop();
    if (obj !== undefined) return obj;
    this.createdCount += 1;
    return this.create();
  }

  release(obj: T): void {
    this.resetFn?.(obj);
    this.freeList.push(obj);
  }

  get free(): number {
    return this.freeList.length;
  }

  get created(): number {
    return this.createdCount;
  }
}
