import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createCardsLesson, type CardsLessonInput } from './cards-lesson.ts';
import { cardRef } from './cards-progress.ts';
import { answer, deck, pass } from './cards-test-kit.ts';
import type { ConstructionsPack } from './pack.ts';
import { cx, GRAMMAR, V } from './test-kit.ts';

const A = deck('a');
const B = deck('b');
const pack: ConstructionsPack = {
  constructions: [
    cx('cx.a', [V.wantTo], { title: 'A' }),
    cx('cx.b', [V.need], { title: 'B', priority: 2 }),
  ],
  collocations: [],
  subjects: [],
  grammar: GRAMMAR,
  understand: new Map(),
  cards: new Map([
    ['cx.a', A],
    ['cx.b', B],
  ]),
};
const DAY = 24 * 3600_000;

const make = (o: Partial<CardsLessonInput> = {}) =>
  createCardsLesson({
    pack,
    history: [],
    due: new Set(),
    mode: 'short',
    random: seededRandom(3),
    ...o,
  });

function drain(l: ReturnType<typeof make>, max = 100) {
  const out = [];
  for (let i = 0; i < max; i++) {
    const it = l.next();
    if (!it) break;
    out.push(it);
    l.record(it, answer(it.card.id, it.mechanic, true, { dir: it.direction }));
  }
  return out;
}

describe('порция, продолжение, разогрев после перерыва (ADR-0025)', () => {
  it('порция: ровно столько карточек, потом итог', () => {
    expect(drain(make({ portion: 15, focus: 'cx.a' }))).toHaveLength(15);
  });

  it('продолжение: первая карточка — та, на которой вышли', () => {
    const first = make({ focus: 'cx.a', resume: { cardId: 'a.17', dir: 'listen' } }).next();
    expect(first?.card.id).toBe('a.17');
  });

  it('после перерыва дольше 3 дней разогрев — до 10 «пора повторить», иначе до 5', () => {
    const history = pass(A, 1);
    const last = history.at(-1)?.answeredAt ?? 0;
    const due = new Set(A.slice(0, 20).map((c) => cardRef(c.id, 'listen')));
    const warm = (now: number) =>
      drain(make({ history, due, now, portion: 20, focus: 'cx.a' })).filter(
        (i) => i.direction === 'listen',
      ).length;
    expect(warm(last + DAY)).toBe(5);
    expect(warm(last + 4 * DAY)).toBe(10);
  });

  it('«Повторение» с выбором: только выбранные конструкции, и после «пора» — уже начатые', () => {
    const history = [...pass(A, 1), ...pass(B, 1)];
    const items = drain(make({ history, mode: 'review', portion: 12, scope: new Set(['cx.b']) }));
    expect(items).toHaveLength(12);
    expect(items.every((i) => i.construction.id === 'cx.b')).toBe(true);
  });

  it('«Повторение» без начатых конструкций — сразу итог', () => {
    expect(make({ mode: 'review', portion: 10 }).next()).toBeNull();
  });
});
