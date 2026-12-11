import { describe, expect, it } from 'vitest';
import {
  CARDS_KNOW,
  CARDS_REVIEW,
  cardRef,
  cardStageOf,
  cardsOverview,
  needToPass,
  parseCardRef,
  pathShare,
  stageDirection,
} from './cards-progress.ts';
import { answer, deck, pass } from './cards-test-kit.ts';
import { cx, V } from './test-kit.ts';

const A = deck('a');

describe('карточки: ссылки и направления', () => {
  it('itemRef — карточка × направление; разбирается обратно', () => {
    expect(cardRef('be-adj.01', 'ru-en')).toBe('constructions:card:be-adj.01:ru-en');
    expect(parseCardRef('constructions:card:be-adj.01:ru-en')).toEqual({
      cardId: 'be-adj.01',
      dir: 'ru-en',
    });
    expect(parseCardRef('constructions:cx.want-to.base')).toBeNull();
    expect([1, 2, 3, 4, 5].map((s) => stageDirection(s as 1))).toEqual([
      'listen',
      'en-ru',
      'ru-en',
      null,
      null,
    ]);
  });
});

describe('карточки: этап по журналу', () => {
  it('без ответов — этап 1, не начата', () => {
    expect(cardStageOf(A, [])).toMatchObject({ stage: 1, known: 0, started: false });
  });

  it('32 «знаю» из 40 — этап 2; 31 — ещё этап 1', () => {
    expect(needToPass(40)).toBe(32);
    expect(cardStageOf(A, pass(A, 1, 31))).toMatchObject({ stage: 1, known: 31, started: true });
    expect(cardStageOf(A, pass(A, 1, 32)).stage).toBe(2);
  });

  it('считается последний ответ: «не знаю» после «знаю» снимает карточку', () => {
    const xs = [
      ...pass(A, 1, 31),
      answer('a.01', 'cards-listen', false),
      answer('a.32', 'cards-listen', true),
    ];
    expect(cardStageOf(A, xs)).toMatchObject({ stage: 1, known: 31 });
  });

  it('ответы другой механики и чужие карточки этап не двигают', () => {
    const other = deck('b');
    const xs = [...A.map((c) => answer(c.id, CARDS_REVIEW, true)), ...pass(other, 1, 40)];
    expect(cardStageOf(A, xs).stage).toBe(1);
  });

  it('этапы по порядку до «выучена»; этап 4 — ещё и быстро', () => {
    const upTo3 = [...pass(A, 1), ...pass(A, 2), ...pass(A, 3)];
    expect(cardStageOf(A, upTo3).stage).toBe(4);
    expect(cardStageOf(A, [...upTo3, ...pass(A, 4, 32, 6000)]).stage).toBe(4);
    expect(cardStageOf(A, [...upTo3, ...pass(A, 4, 32, 2000)]).stage).toBe(5);
    expect(cardStageOf(A, [...upTo3, ...pass(A, 4, 32, 2000), ...pass(A, 1)]).stage).toBe(5);
  });

  it('«Я это знаю»: 8 из 10 быстро — сразу этап 4; медленно или мало — нет', () => {
    const know = (ok: number, ms: number, session = 'k1') =>
      A.slice(0, 10).map((c, i) => answer(c.id, CARDS_KNOW, i < ok, { dir: 'ru-en', ms, session }));
    expect(cardStageOf(A, know(8, 3000)).stage).toBe(4);
    expect(cardStageOf(A, know(7, 3000)).stage).toBe(1);
    expect(cardStageOf(A, know(10, 7000)).stage).toBe(1);
    // после проверки — ответы этапа 4 считаются с чистого листа
    expect(cardStageOf(A, [...know(8, 3000), ...pass(A, 4)]).stage).toBe(5);
    // проверка в середине: ответы до неё — на своём этапе
    expect(cardStageOf(A, [...pass(A, 1, 10), ...know(9, 2000, 'k2')]).stage).toBe(4);
  });
});

describe('карточки: сводка по конструкциям', () => {
  const list = [
    cx('cx.a', [V.wantTo], { title: 'A' }),
    cx('cx.none', [V.need], { title: 'Без карточек', priority: 2 }),
    cx('cx.b', [V.need], { title: 'B', priority: 3 }),
  ];
  const B = deck('b');
  const cards = new Map([
    ['cx.a', A],
    ['cx.b', B],
  ]);

  it('следующая с карточками закрыта, пока предыдущая не прошла этап 1; без карточек не мешает', () => {
    const o = cardsOverview(list, cards, []);
    expect(o.map((p) => p.locked)).toEqual([false, false, true]);
    expect(o[1]?.cards).toHaveLength(0);
    const after = cardsOverview(list, cards, pass(A, 1));
    expect(after.map((p) => p.locked)).toEqual([false, false, false]);
    expect(after[0]?.info.stage).toBe(2);
  });

  it('доля пути: этапы по 25%, внутри — по «знаю»', () => {
    const [a] = cardsOverview(list, cards, [...pass(A, 1), ...pass(A, 2, 16)]);
    expect(a && pathShare(a)).toBeCloseTo(0.375);
    const [, none] = cardsOverview(list, cards, []);
    expect(none && pathShare(none)).toBe(0);
    const all = [1, 2, 3, 4].flatMap((s) => pass(A, s as 1));
    const [done] = cardsOverview(list, cards, all);
    expect(done && pathShare(done)).toBe(1);
  });
});
