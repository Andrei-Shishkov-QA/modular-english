import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { cardsResult, knowTestCards, knowTestPassed } from './cards-know.ts';
import { CARDS_KNOW } from './cards-progress.ts';
import { answer, deck } from './cards-test-kit.ts';
import { cx, V } from './test-kit.ts';

describe('«Я это знаю» на карточках', () => {
  const c = cx('cx.a', [V.wantTo]);
  const cards = deck('a');

  it('10 случайных карточек по-английски, без повторов, механика cards-know', () => {
    const items = knowTestCards(c, cards, seededRandom(1));
    expect(items).toHaveLength(10);
    expect(new Set(items.map((i) => i.card.id)).size).toBe(10);
    expect(items.every((i) => i.direction === 'ru-en' && i.mechanic === CARDS_KNOW)).toBe(true);
    expect(knowTestCards(c, cards, seededRandom(1))).toEqual(items);
  });

  it('засчитано: 8 «знаю» из 10 и быстро', () => {
    const run = (ok: number, ms: number) =>
      cards.slice(0, 10).map((x, i) => answer(x.id, CARDS_KNOW, i < ok, { dir: 'ru-en', ms }));
    expect(knowTestPassed(run(8, 2500))).toBe(true);
    expect(knowTestPassed(run(7, 2500))).toBe(false);
    expect(knowTestPassed(run(10, 9000))).toBe(false);
  });

  it('итог занятия: сколько, знаю / не знаю, медиана', () => {
    const xs = [
      answer('a.01', 'cards-listen', true, { ms: 1000 }),
      answer('a.02', 'cards-listen', false, { ms: 3000 }),
      answer('a.03', 'cards-listen', true, { ms: 2000 }),
    ];
    expect(cardsResult(xs)).toEqual({ total: 3, known: 2, unknown: 1, medianMs: 2000 });
    expect(cardsResult([]).medianMs).toBeNull();
  });
});
