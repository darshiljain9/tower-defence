/** Small per-sound-class rate limiter for WebAudio SFX. */
export class AudioThrottle {
  private readonly last = new Map<string, number>();

  tryAcquire(key: string, now: number, intervalMs: number): boolean {
    const previous = this.last.get(key);
    if (previous !== undefined && now - previous < intervalMs) return false;
    this.last.set(key, now);
    return true;
  }

  reset(): void {
    this.last.clear();
  }
}
