import type { Card } from '../content-schema.ts';
import { CARD_MECHANIC, cardRef, stageDirection, type Direction } from './cards-progress.ts';
import type { AttemptLike } from './stages.ts';

/** Помощники тестов карточек (только для тестов). */

export const deck = (prefix: string, n = 40): Card[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}.${String(i + 1).padStart(2, '0')}`,
    en: `Phrase ${prefix} ${i + 1}.`,
    ru: `Фраза ${prefix} ${i + 1}.`,
    tags: ['i'],
  }));

let t = 0;
export function answer(
  card: string,
  mechanicId: string,
  ok: boolean,
  o: { dir?: Direction; ms?: number; session?: string } = {},
): AttemptLike {
  t += 1000;
  return {
    itemRef: cardRef(card, o.dir ?? 'listen'),
    mechanicId,
    sessionId: o.session ?? 's1',
    modifiers: [],
    lexiconRefs: [],
    result: ok ? 'correct' : 'wrong',
    responseMs: o.ms ?? 2000,
    answeredAt: t,
  };
}

/** Ответить «знаю» на первые k карточек этапа. */
export const pass = (cards: readonly Card[], stage: 1 | 2 | 3 | 4, k = 32, ms = 2000) =>
  cards.slice(0, k).map((c) =>
    answer(c.id, CARD_MECHANIC[stage], true, {
      dir: stageDirection(stage) ?? 'ru-en',
      ms,
    }),
  );
