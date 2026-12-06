import type { Clock } from '@ports/clock';

/** Часы браузера (ADR-0005). */
export function createWebClock(): Clock {
  return {
    now: () => Date.now(),
    monotonic: () => performance.now(),
    after(ms, cb) {
      const id = setTimeout(cb, ms);
      return () => clearTimeout(id);
    },
  };
}
