import type { Clock } from '@ports/clock';

/** Управляемые часы для тестов: время двигается только через `advance` / `set`. */
export interface FakeClock extends Clock {
  /** Сдвинуть время и вызвать таймеры, чей срок наступил (по порядку). */
  advance(ms: number): void;
  /** Поставить «настенные» часы (как перевод часов на устройстве); monotonic не меняется. */
  setNow(ms: number): void;
}

/** 2026-12-06 12:00 UTC — середина дня, чтобы дата одинакова в любом часовом поясе ±11 ч. */
export const FAKE_EPOCH = Date.UTC(2026, 11, 6, 12, 0, 0);

export function createFakeClock(start = FAKE_EPOCH): FakeClock {
  let wall = start;
  let mono = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; cb: () => void }>();

  return {
    now: () => wall,
    monotonic: () => mono,
    after(ms, cb) {
      const id = nextId++;
      timers.set(id, { at: mono + Math.max(0, ms), cb });
      return () => void timers.delete(id);
    },
    advance(ms) {
      const target = mono + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        const [id, t] = due;
        wall += t.at - mono;
        mono = t.at;
        timers.delete(id);
        t.cb();
      }
      wall += target - mono;
      mono = target;
    },
    setNow(ms) {
      wall = ms;
    },
  };
}
