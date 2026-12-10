/**
 * Fixed-window counter keyed by source address or hashed account name.
 * Memory is bounded: the oldest keys are dropped when the map is full.
 */
export class Throttle {
  private readonly windows = new Map<
    string,
    { count: number; resetAt: number }
  >();
  private readonly now: () => number;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 50_000,
    now?: () => number,
  ) {
    this.now = now ?? Date.now;
  }

  /** Seconds until the key may proceed, or 0 when it is not limited. */
  retryAfter(key: string): number {
    const window = this.current(key);
    if (!window || window.count < this.limit) return 0;
    return Math.max(1, Math.ceil((window.resetAt - this.now()) / 1000));
  }

  /** Records one event and returns the resulting retry-after (0 = allowed). */
  hit(key: string): number {
    const now = this.now();
    let window = this.current(key);
    if (!window) {
      if (this.windows.size >= this.maxKeys) this.evict(now);
      window = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(key, window);
    }
    window.count += 1;
    return window.count > this.limit ? this.retryAfter(key) : 0;
  }

  reset(key: string) {
    this.windows.delete(key);
  }

  private current(key: string) {
    const window = this.windows.get(key);
    if (window && window.resetAt <= this.now()) {
      this.windows.delete(key);
      return undefined;
    }
    return window;
  }

  private evict(now: number) {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
    for (const key of this.windows.keys()) {
      if (this.windows.size < this.maxKeys) break;
      this.windows.delete(key);
    }
  }
}
