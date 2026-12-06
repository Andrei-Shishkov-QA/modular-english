import { describe, expect, it } from 'vitest';
import { routeFromHash } from './router';

describe('routeFromHash', () => {
  it('пустой hash — главный экран', () => {
    expect(routeFromHash('')).toBe('/');
    expect(routeFromHash('#')).toBe('/');
  });
  it('берёт путь после #', () => {
    expect(routeFromHash('#/spike/tts')).toBe('/spike/tts');
  });
});
