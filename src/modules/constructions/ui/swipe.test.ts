import { describe, expect, it } from 'vitest';
import { atEdge, EDGE_PX, swipeOf } from './swipe.ts';

describe('смахивание', () => {
  it('далеко — ответ по направлению; чуть-чуть — обратно на место', () => {
    expect(swipeOf(120, 600)).toBe('know');
    expect(swipeOf(-120, 600)).toBe('dunno');
    expect(swipeOf(60, 600)).toBeNull();
    expect(swipeOf(0, 0)).toBeNull();
  });

  it('резкий короткий взмах тоже считается', () => {
    expect(swipeOf(50, 60)).toBe('know');
    expect(swipeOf(-50, 60)).toBe('dunno');
    expect(swipeOf(30, 10)).toBeNull();
  });

  it('у края экрана — жест iPhone «назад», не наш', () => {
    expect(atEdge(5, 430)).toBe(true);
    expect(atEdge(EDGE_PX + 1, 430)).toBe(false);
    expect(atEdge(420, 430)).toBe(true);
    expect(atEdge(200, 430)).toBe(false);
  });
});
