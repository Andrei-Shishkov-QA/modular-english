import { describe, expect, it } from 'vitest';
import {
  CARD_MECHANIC,
  CARDS_REVIEW,
  cardStageOf,
  cardsOverview,
  pathShare,
} from './cards-progress.ts';
import { answer, deck, pass } from './cards-test-kit.ts';
import { cx, V } from './test-kit.ts';

const A = deck('a');
/** Повторения «на слух» (направление этапа 1), пока идёт этап 3. */
const reviews = (oks: boolean[]) =>
  oks.map((ok, i) => answer(A[i]?.id as string, CARDS_REVIEW, ok, { dir: 'listen' }));
const atStage3 = [...pass(A, 1), ...pass(A, 2)];

describe('откат этапа (ADR-0025)', () => {
  it('в повторениях пройденного этапа «не знаю» больше 30% — возврат на этот этап', () => {
    const h = [...atStage3, ...reviews([true, false, true, false, true, false])];
    expect(cardStageOf(A, h)).toMatchObject({
      stage: 1,
      refresh: { resume: 3, answered: 0, known: 0 },
    });
  });

  it('мало ответов или ошибок немного — этап остаётся', () => {
    expect(cardStageOf(A, [...atStage3, ...reviews([false, false, true, true, true])]).stage).toBe(
      3,
    );
    const fine = reviews([true, true, false, true, true, true, true, false, true, true]);
    expect(cardStageOf(A, [...atStage3, ...fine])).toMatchObject({ stage: 3, refresh: null });
  });

  it('этап подтверждён (8 из последних 10) — конструкция возвращается туда, где была', () => {
    const back = [...atStage3, ...reviews([false, false, false, false, true, true])];
    const redo = (oks: boolean[]) =>
      oks.map((ok, i) => answer(A[i]?.id as string, CARD_MECHANIC[1], ok, { dir: 'listen' }));
    const half = cardStageOf(A, [...back, ...redo([true, true, true, false, true])]);
    expect(half).toMatchObject({ stage: 1, refresh: { resume: 3, answered: 5, known: 4 } });
    const done = cardStageOf(A, [
      ...back,
      ...redo([true, true, false, true, true, true, true, true, false, true]),
    ]);
    expect(done).toMatchObject({ stage: 3, refresh: null });
  });

  it('прогресс этапа, на котором откатились, не теряется', () => {
    const mid = [...atStage3, ...pass(A, 3, 20)];
    const back = [...mid, ...reviews([false, false, false, false, false, false])];
    const redo = A.slice(0, 10).map((c) => answer(c.id, CARD_MECHANIC[1], true, { dir: 'listen' }));
    expect(cardStageOf(A, [...back, ...redo])).toMatchObject({ stage: 3, known: 20 });
  });

  it('выученная конструкция тоже откатывается; доля пути — как до отката', () => {
    const learned = [...pass(A, 1), ...pass(A, 2), ...pass(A, 3), ...pass(A, 4)];
    expect(cardStageOf(A, learned).stage).toBe(5);
    const forgot = A.slice(0, 6).map((c) =>
      answer(c.id, CARD_MECHANIC[4], false, { dir: 'en-ru' }),
    );
    const info = cardStageOf(A, [...learned, ...forgot]);
    expect(info).toMatchObject({ stage: 2, refresh: { resume: 5 } });
    const [p] = cardsOverview([cx('cx.a', [V.wantTo])], new Map([['cx.a', A]]), [
      ...learned,
      ...forgot,
    ]);
    expect(p && pathShare(p)).toBe(1);
  });
});
