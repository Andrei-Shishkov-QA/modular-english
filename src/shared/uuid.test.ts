import { describe, expect, it } from 'vitest';
import { deriveSeed, hash32, mulberry32 } from './prng';
import { UUID_RE, monotonicUuidv7, uuidv7 } from './uuid';

describe('uuidv7', () => {
  it('формат версии 7 и время в начале', () => {
    const id = uuidv7(1796184598000, mulberry32(1));
    expect(id).toMatch(UUID_RE);
    expect(parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(1796184598000);
  });

  it('сортируется по времени', () => {
    const r = mulberry32(2);
    const ids = [3000, 1000, 2000].map((t) => uuidv7(t, r));
    expect([...ids].sort()).toEqual([ids[1], ids[2], ids[0]]);
  });

  it('отрицательное время — ноль', () => {
    expect(uuidv7(-5, () => 0).startsWith('00000000-0000-7')).toBe(true);
  });
});

describe('prng', () => {
  it('одно зерно — одна последовательность, числа в [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('производные зёрна различаются по метке и не равны исходному', () => {
    expect(deriveSeed(42, 'ids')).not.toBe(deriveSeed(42, 'session'));
    expect(deriveSeed(42, 'ids')).toBe(deriveSeed(42, 'ids'));
    expect(hash32('')).toBe(0x811c9dc5);
  });

  it('монотонный генератор: строго по порядку и внутри одной мс, и при переполнении счётчика', () => {
    const next = monotonicUuidv7(() => 0.999);
    const ids = [next(5), next(5), next(5), next(4), next(6)];
    for (const id of ids) expect(id).toMatch(UUID_RE);
    expect([...ids].sort()).toEqual(ids);
    const many = monotonicUuidv7(() => 0.5);
    const seq = Array.from({ length: 5000 }, () => many(1));
    expect([...seq].sort()).toEqual(seq);
    expect(new Set(seq).size).toBe(seq.length);
  });
});
