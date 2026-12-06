import { describe, expect, it } from 'vitest';
import type { Clock } from '@ports/clock';
import type { Random } from '@ports/random';
import { createFakeClock, FAKE_EPOCH } from '@services/fake/clock';
import { createFakeRandom } from '@services/fake/random';
import { createWebClock } from '@services/web/clock';
import { createWebRandom } from '@services/web/random';

const clocks: [string, () => Clock, (c: Clock, ms: number) => Promise<void>][] = [
  [
    'fake',
    () => createFakeClock(),
    async (c, ms) => (c as ReturnType<typeof createFakeClock>).advance(ms),
  ],
  ['web', () => createWebClock(), (_c, ms) => new Promise((r) => setTimeout(r, ms))],
];

describe.each(clocks)('Clock contract: %s', (_name, make, wait) => {
  it('now — мс с 1970, monotonic не убывает', async () => {
    const c = make();
    expect(c.now()).toBeGreaterThan(Date.UTC(2020, 0, 1));
    const a = c.monotonic();
    await wait(c, 5);
    expect(c.monotonic()).toBeGreaterThanOrEqual(a);
  });

  it('after срабатывает по сроку, отмена работает', async () => {
    const c = make();
    const fired: string[] = [];
    c.after(1, () => fired.push('a'));
    const cancel = c.after(1, () => fired.push('b'));
    cancel();
    await wait(c, 20);
    expect(fired).toEqual(['a']);
  });
});

describe('fake clock', () => {
  it('таймеры по порядку, время внутри колбэка — время срабатывания', () => {
    const c = createFakeClock();
    const seen: [string, number][] = [];
    c.after(300, () => seen.push(['c', c.monotonic()]));
    c.after(100, () => {
      seen.push(['a', c.monotonic()]);
      c.after(50, () => seen.push(['b', c.monotonic()]));
    });
    c.advance(1000);
    expect(seen).toEqual([
      ['a', 100],
      ['b', 150],
      ['c', 300],
    ]);
    expect(c.now()).toBe(FAKE_EPOCH + 1000);
  });

  it('перевод часов не влияет на monotonic', () => {
    const c = createFakeClock();
    c.setNow(5);
    expect(c.now()).toBe(5);
    expect(c.monotonic()).toBe(0);
  });
});

const randoms: [string, (seed: number) => Random][] = [
  ['fake', (s) => createFakeRandom(s)],
  ['web', (s) => createWebRandom(s)],
];

describe.each(randoms)('Random contract: %s', (_name, make) => {
  it('одно зерно — одна последовательность', () => {
    const a = make(7);
    const b = make(7);
    expect(a.seed).toBe(7);
    expect(Array.from({ length: 20 }, () => a.next())).toEqual(
      Array.from({ length: 20 }, () => b.next()),
    );
  });

  it('int в границах включительно, обе границы достижимы', () => {
    const r = make(1);
    const seen = new Set(Array.from({ length: 500 }, () => r.int(1, 3)));
    expect([...seen].sort()).toEqual([1, 2, 3]);
    expect(() => r.int(3, 1)).toThrow(RangeError);
    expect(() => r.int(0.5, 2)).toThrow(RangeError);
  });

  it('pick и shuffle', () => {
    const r = make(2);
    const items = [1, 2, 3, 4, 5];
    expect(items).toContain(r.pick(items));
    expect(() => r.pick([])).toThrow(RangeError);
    const s = r.shuffle(items);
    expect([...s].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5]);
  });

  it('fork — свой воспроизводимый поток', () => {
    const a = make(3).fork('ids');
    const b = make(3).fork('ids');
    expect(a.seed).toBe(b.seed);
    expect(a.seed).not.toBe(3);
    expect(a.next()).toBe(b.next());
  });
});

describe('web random', () => {
  it('без зерна — зерно из криптоисточника, разное', () => {
    const seeds = new Set(Array.from({ length: 5 }, () => createWebRandom().seed));
    expect(seeds.size).toBeGreaterThan(1);
  });
});
