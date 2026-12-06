import { seededRandom, type Random } from '@ports/random';

/**
 * Случайность в браузере (C-72): генератор с зерном; само зерно при запуске
 * берётся из криптографического источника, чтобы на разных устройствах оно было разным.
 */
export function createWebRandom(seed?: number): Random {
  if (seed !== undefined) return seededRandom(seed);
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return seededRandom(buf[0] ?? 0);
}
