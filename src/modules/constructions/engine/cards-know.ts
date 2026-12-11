import type { Random } from '@ports/random';
import type { Card, Construction } from '../content-schema.ts';
import { median, type AttemptLike } from './stages.ts';
import { CARDS } from './thresholds.ts';
import type { CardItem } from './cards-lesson.ts';
import { CARDS_KNOW, cardKnowBoosts } from './cards-progress.ts';

/**
 * «Я это знаю» на карточках (ADR-0023): KNOW_TEST случайных карточек «по-английски»
 * (самое трудное направление). ≥ PASS_SHARE «знаю» и быстро → сразу этап 4 «вперемешку».
 */
export function knowTestCards(
  construction: Construction,
  cards: readonly Card[],
  random: Random,
): CardItem[] {
  return random
    .fork('cards-know')
    .shuffle(cards)
    .slice(0, CARDS.KNOW_TEST)
    .map((card, n) => ({
      n,
      construction,
      card,
      direction: 'ru-en',
      stage: 3,
      mechanic: CARDS_KNOW,
      retry: false,
    }));
}

export const knowTestPassed = (answers: readonly AttemptLike[]) =>
  cardKnowBoosts(answers).length > 0;

/** Итог занятия на карточках: сколько, «знаю», медиана времени до «Показать». */
export function cardsResult(answers: readonly AttemptLike[]) {
  const known = answers.filter((a) => a.result === 'correct').length;
  return {
    total: answers.length,
    known,
    unknown: answers.length - known,
    medianMs: median(answers.map((a) => a.responseMs)),
  };
}
