import { seededRandom, type Random } from '@ports/random';

/** Случайность для тестов: всегда с известным зерном (по умолчанию 42). */
export function createFakeRandom(seed = 42): Random {
  return seededRandom(seed);
}
