import { deriveSeed, mulberry32 } from '@shared/prng';

/**
 * Порт случайности с зерном (C-72, ADR-0005): одно зерно — одна и та же
 * последовательность, поэтому любое занятие можно воспроизвести.
 */
export interface Random {
  readonly seed: number;
  /** [0, 1) */
  next(): number;
  /** Целое в [min, max] включительно. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  /** Новый массив в случайном порядке; исходный не меняется. */
  shuffle<T>(items: readonly T[]): T[];
  /** Независимый поток с производным зерном. */
  fork(label: string): Random;
}

/** Общая реализация поверх mulberry32 — её используют и web, и fake. Отличаются они только зерном. */
export function seededRandom(seed: number): Random {
  const s = seed >>> 0;
  const next = mulberry32(s);
  const int = (min: number, max: number) => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new RangeError(`Random.int: неверный диапазон [${min}, ${max}]`);
    }
    return min + Math.floor(next() * (max - min + 1));
  };
  return {
    seed: s,
    next,
    int,
    pick(items) {
      if (items.length === 0) throw new RangeError('Random.pick: пустой список');
      return items[int(0, items.length - 1)] as (typeof items)[number];
    },
    shuffle(items) {
      const a = [...items];
      for (let i = a.length - 1; i > 0; i--) {
        const j = int(0, i);
        [a[i], a[j]] = [a[j] as (typeof a)[number], a[i] as (typeof a)[number]];
      }
      return a;
    },
    fork: (label) => seededRandom(deriveSeed(s, label)),
  };
}
