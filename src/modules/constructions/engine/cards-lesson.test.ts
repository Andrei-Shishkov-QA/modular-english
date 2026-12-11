import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createCardsLesson, type CardItem } from './cards-lesson.ts';
import { CARD_MECHANIC, CARDS_REVIEW, cardRef } from './cards-progress.ts';
import { answer, deck, pass } from './cards-test-kit.ts';
import type { LessonMode } from './lesson.ts';
import type { ConstructionsPack } from './pack.ts';
import type { AttemptLike } from './stages.ts';
import { cx, GRAMMAR, V } from './test-kit.ts';

const A = deck('a');
const B = deck('b');
const C = deck('c');
const pack: ConstructionsPack = {
  constructions: [
    cx('cx.a', [V.wantTo], { title: 'A' }),
    cx('cx.b', [V.need], { title: 'B', priority: 2 }),
    cx('cx.c', [V.need], { title: 'C', priority: 3 }),
  ],
  collocations: [],
  subjects: [],
  grammar: GRAMMAR,
  understand: new Map(),
  cards: new Map([
    ['cx.a', A],
    ['cx.b', B],
    ['cx.c', C],
  ]),
};

function lesson(
  o: {
    history?: AttemptLike[];
    due?: string[];
    mode?: LessonMode;
    focus?: string;
  } = {},
) {
  return createCardsLesson({
    pack,
    history: o.history ?? [],
    due: new Set(o.due ?? []),
    mode: o.mode ?? 'normal',
    random: seededRandom(7),
    ...(o.focus ? { focus: o.focus } : {}),
  });
}

/** Ответить на карточку так, как это сделал бы журнал. */
const reply = (item: CardItem, ok: boolean) =>
  answer(item.card.id, item.mechanic, ok, { dir: item.direction });

function run(l: ReturnType<typeof lesson>, n: number, ok: (i: CardItem) => boolean = () => true) {
  const out: CardItem[] = [];
  for (let k = 0; k < n; k++) {
    const item = l.next();
    if (!item) break;
    out.push(item);
    l.record(item, reply(item, ok(item)));
  }
  return out;
}

describe('занятие на карточках', () => {
  it('новичок: первая конструкция, этап 1 — на слух, карточки без повторов', () => {
    const items = run(lesson(), 40);
    expect(items).toHaveLength(40);
    // первые 32 — только первая конструкция; прошла этап 1 — открылась вторая
    expect(new Set(items.slice(0, 32).map((i) => i.construction.id))).toEqual(new Set(['cx.a']));
    expect(items.slice(32).some((i) => i.construction.id === 'cx.b')).toBe(true);
    expect(new Set(items.slice(0, 32).map((i) => i.card.id)).size).toBe(32);
    expect(items[0]).toMatchObject({ direction: 'listen', mechanic: 'cards-listen', stage: 1 });
  });

  it('этап сменяется прямо в занятии: record возвращает смену; дальше — новое направление', () => {
    const l = lesson();
    const changes = [];
    for (let k = 0; k < 32; k++) {
      const item = l.next() as CardItem;
      const c = l.record(item, reply(item, true));
      if (c) changes.push(c);
    }
    expect(changes).toEqual([expect.objectContaining({ from: 1, to: 2 })]);
    const next = run(l, 4);
    expect(next.some((i) => i.construction.id === 'cx.b' && i.direction === 'listen')).toBe(true);
    expect(next.some((i) => i.construction.id === 'cx.a' && i.direction === 'en-ru')).toBe(true);
    expect(l.count).toBe(36);
  });

  it('две конструкции в работе — по очереди; третья ждёт', () => {
    const history = [...pass(A, 1), ...pass(B, 1)];
    const items = run(lesson({ history }), 10);
    const ids = items.map((i) => i.construction.id);
    expect(new Set(ids)).toEqual(new Set(['cx.a', 'cx.b']));
    expect(ids.every((id, i) => i === 0 || id !== ids[i - 1])).toBe(true);
  });

  it('«не знаю» → та же карточка через 3–5 карточек, с пометкой «ещё раз»', () => {
    const l = lesson();
    const first = l.next() as CardItem;
    l.record(first, reply(first, false));
    const after = run(l, 7);
    const again = after.findIndex((i) => i.card.id === first.card.id);
    expect(again).toBeGreaterThanOrEqual(3);
    expect(again).toBeLessThanOrEqual(5);
    expect(after[again]).toMatchObject({ retry: true, direction: 'listen' });
  });

  it('сначала — «не знаю» с прошлых раз, потом новые', () => {
    const history = [answer('a.07', 'cards-listen', false), answer('a.09', 'cards-listen', true)];
    const items = run(lesson({ history }), 3);
    expect(items[0]?.card.id).not.toBe('a.09');
    expect(items.map((i) => i.card.id)).not.toContain('a.09');
  });

  it('разогрев: «пора повторить» — первыми, не больше 5; чужое направление — повтор', () => {
    const history = pass(A, 1);
    const due = [
      ...A.slice(0, 7).map((c) => cardRef(c.id, 'listen')),
      'constructions:cx.a.base',
      cardRef('zz.01', 'listen'),
    ];
    const items = run(lesson({ history, due }), 8);
    expect(items.slice(0, 5).every((i) => i.mechanic === CARDS_REVIEW)).toBe(true);
    expect(items.slice(5).some((i) => i.mechanic === CARDS_REVIEW)).toBe(false);
  });

  it('«Только повторение»: только то, что пора; нечего — сразу итог', () => {
    expect(lesson({ mode: 'review' }).next()).toBeNull();
    const due = A.slice(0, 7).map((c) => cardRef(c.id, 'listen'));
    const items = run(lesson({ mode: 'review', due }), 20);
    expect(items).toHaveLength(7);
    expect(items[0]?.mechanic).toBe(CARD_MECHANIC[1]);
  });

  it('одна конструкция (из карточки): только она; выученная — вперемешку', () => {
    const items = run(lesson({ focus: 'cx.c' }), 5);
    expect(items).toHaveLength(0); // закрыта — заниматься нельзя
    const all = [1, 2, 3, 4].flatMap((s) => pass(A, s as 1));
    const mixed = run(lesson({ history: all, focus: 'cx.a' }), 30);
    expect(mixed.every((i) => i.construction.id === 'cx.a' && i.mechanic === 'cards-mix')).toBe(
      true,
    );
    expect(new Set(mixed.map((i) => i.direction)).size).toBe(3);
  });

  it('всё выучено — обычное занятие повторяет выученные вперемешку', () => {
    const done = (d: typeof A) => [1, 2, 3, 4].flatMap((s) => pass(d, s as 1));
    const items = run(lesson({ history: [...done(A), ...done(B), ...done(C)] }), 4);
    expect(items).toHaveLength(4);
    expect(items.every((i) => i.stage === 5 && i.mechanic === 'cards-mix')).toBe(true);
  });
});
