/**
 * Детерминированный генератор случайных чисел с зерном (C-72, ADR-0005).
 * Чистые функции: одно зерно — одна и та же последовательность на любом устройстве.
 */

/** Хэш строки FNV-1a (32 бита) — чтобы получать производные зёрна по метке. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: маленький быстрый генератор, состояние — одно 32-битное число. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Производное зерно: независимый поток для метки ('ids', 'session'…). */
export function deriveSeed(seed: number, label: string): number {
  return (hash32(label) ^ Math.imul(seed >>> 0, 0x9e3779b1)) >>> 0;
}
