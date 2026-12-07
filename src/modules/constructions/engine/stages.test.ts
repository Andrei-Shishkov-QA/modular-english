import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Modifier } from '../content-schema.ts';
import {
  dayKey,
  formSteps,
  KNOW_TEST,
  knowTestBoosts,
  median,
  modifierSetsFor,
  stageOf,
  type AttemptLike,
  type Stage,
} from './stages.ts';
import { T } from './thresholds.ts';

const ALL: Modifier[] = ['neg', 'q', 'past'];
const DAY = 86_400_000;
let clock = 0;

function att(over: Partial<AttemptLike> = {}): AttemptLike {
  clock += 60_000;
  return {
    itemRef: 'constructions:cx.want-to.base',
    mechanicId: 'slot',
    sessionId: 's1',
    modifiers: [],
    lexiconRefs: [],
    result: 'correct',
    responseMs: 2000,
    answeredAt: clock,
    ...over,
  };
}
const times = (n: number, over: Partial<AttemptLike> = {}) =>
  Array.from({ length: n }, () => att(over));

/** Пройти этап «Форма»: по WINDOW верных на каждый шаг. */
const form = (over: Partial<AttemptLike> = {}) =>
  formSteps(ALL).flatMap((s) => times(T.WINDOW, { ...over, modifiers: s ? [s] : [] }));
const stage = (xs: AttemptLike[], mods = ALL, boosts: number[] = []) =>
  stageOf(xs, { modifiers: mods, boosts }).stage;

describe('этапы разновидности (ADR-0014 §2)', () => {
  it('нет попыток — 0 (знакомство); первая попытка — 1, шаг «утверждение»', () => {
    expect(stageOf([], { modifiers: ALL })).toMatchObject({ stage: 0, step: null, medianMs: null });
    expect(stageOf([att()], { modifiers: ALL })).toMatchObject({ stage: 1, step: '' });
  });

  it('«Форма»: модификаторы по одному: −, ?, прошедшее — только допустимые', () => {
    expect(formSteps(['past', 'neg'])).toEqual(['', 'neg', 'past']);
    const aff = times(T.WINDOW);
    expect(stageOf(aff, { modifiers: ALL }).step).toBe('neg');
    const neg = times(T.WINDOW, { modifiers: ['neg'] });
    expect(stageOf([...aff, ...neg], { modifiers: ALL }).step).toBe('q');
  });

  it('ниже 80% на шаге — шаг не пройден', () => {
    const xs = [...times(3), att({ result: 'wrong' }), att({ result: 'wrong' })];
    expect(stageOf(xs, { modifiers: ALL })).toMatchObject({ stage: 1, step: '' });
  });

  it('все шаги ≥80% → 2; без модификаторов хватает одного шага', () => {
    expect(stage(form())).toBe(2);
    expect(stage(times(T.WINDOW), [])).toBe(2);
  });

  it('2 → 3: ещё EXPAND_RECENT попыток, ≥80% и медиана ≤5 с; медленно — остаёмся', () => {
    const base = form();
    expect(stage([...base, ...times(T.EXPAND_RECENT - 1)])).toBe(2);
    expect(stage([...base, ...times(T.EXPAND_RECENT)])).toBe(3);
    expect(stage([...base, ...times(T.EXPAND_RECENT, { responseMs: 6000 })])).toBe(2);
  });

  it('3 → 4: хорошие дни (≥4 попыток, ≥80%, медиана ≤3 с) в двух разных днях', () => {
    const toThree = [...form(), ...times(T.EXPAND_RECENT)];
    const sameDay = times(8, { responseMs: 1500 });
    expect(stageOf([...toThree, ...sameDay], { modifiers: ALL })).toMatchObject({
      stage: 3,
      goodDays: 1,
    });
    clock += DAY;
    const nextDay = times(T.DAY_MIN_ATTEMPTS, { responseMs: 1500 });
    expect(stage([...toThree, ...sameDay, ...nextDay])).toBe(4);
    clock += DAY;
    const slowDay = times(T.DAY_MIN_ATTEMPTS, { responseMs: 4000 });
    expect(stage([...toThree, ...sameDay, ...slowDay])).toBe(3);
  });

  it('4 → 2 при ошибках или падении скорости', () => {
    const toFour = [...form(), ...times(T.EXPAND_RECENT)];
    toFour.push(...times(T.DAY_MIN_ATTEMPTS, { responseMs: 1000 }));
    clock += DAY;
    toFour.push(...times(T.DAY_MIN_ATTEMPTS, { responseMs: 1000 }));
    expect(stage(toFour)).toBe(4);
    expect(stage([...toFour, ...times(T.WINDOW, { responseMs: 2500 })])).toBe(4);
    expect(stage([...toFour, ...times(T.WINDOW, { result: 'wrong' })])).toBe(2);
    expect(stage([...toFour, ...times(T.WINDOW, { responseMs: 7000 })])).toBe(2);
  });

  it('«Я это знаю» → сразу этап 3, в том числе без попыток', () => {
    expect(stage([], ALL, [clock])).toBe(3);
    const early = att();
    expect(stage([early, att()], ALL, [early.answeredAt])).toBe(3);
  });

  it('наборы модификаторов: этапы 0–1 — только текущий шаг; дальше — все', () => {
    const one = stageOf(times(T.WINDOW), { modifiers: ALL });
    expect(modifierSetsFor(one, ALL)).toEqual([['neg']]);
    expect(modifierSetsFor(stageOf([], { modifiers: ALL }), ALL)).toEqual([[]]);
    expect(modifierSetsFor({ ...one, stage: 2, step: null }, ALL)).toHaveLength(6);
  });
});

describe('тест «Я это знаю»', () => {
  const test = (n: number, over: Partial<AttemptLike> = {}) =>
    times(n, { mechanicId: KNOW_TEST, ...over });

  it('5 заданий, ≥80%, медиана ≤5 с → проходит в момент последнего ответа', () => {
    const xs = test(T.KNOW_TEST_TASKS);
    expect(knowTestBoosts(xs)).toEqual([xs.at(-1)?.answeredAt]);
  });

  it('мало заданий, ошибки, медленно или другая механика — не проходит', () => {
    expect(knowTestBoosts(test(T.KNOW_TEST_TASKS - 1))).toEqual([]);
    expect(knowTestBoosts([...test(3), ...test(2, { result: 'wrong' })])).toEqual([]);
    expect(knowTestBoosts(test(T.KNOW_TEST_TASKS, { responseMs: 9000 }))).toEqual([]);
    expect(knowTestBoosts(times(T.KNOW_TEST_TASKS))).toEqual([]);
  });

  it('попытки разных занятий не складываются', () => {
    expect(
      knowTestBoosts([...test(3, { sessionId: 'a' }), ...test(3, { sessionId: 'b' })]),
    ).toEqual([]);
  });
});

describe('мелочи', () => {
  it('медиана', () => {
    expect([median([]), median([3, 1, 2]), median([4, 1, 2, 3])]).toEqual([null, 2, 2.5]);
  });
  it('день — по местному времени', () => {
    const lateUtc = Date.UTC(2026, 11, 6, 21, 0);
    expect(dayKey(lateUtc, 240)).toBe(dayKey(lateUtc, 0) + 1);
  });
});

const arbAttempt = fc.record({
  result: fc.constantFrom<AttemptLike['result']>('correct', 'correct', 'correct', 'wrong'),
  responseMs: fc.integer({ min: 300, max: 9000 }),
  mods: fc.constantFrom<Modifier[]>([], ['neg'], ['q'], ['past'], ['past', 'neg']),
  gapMs: fc.integer({ min: 1000, max: DAY }),
});

type Raw = typeof arbAttempt extends fc.Arbitrary<infer R> ? R : never;

function build(xs: Raw[]): AttemptLike[] {
  let at = 0;
  return xs.map((x) => {
    at += x.gapMs;
    return att({ result: x.result, responseMs: x.responseMs, modifiers: x.mods, answeredAt: at });
  });
}

describe('свойства этапов', () => {
  it('этап только растёт; откат бывает один — из 4 в 2', () => {
    fc.assert(
      fc.property(fc.array(arbAttempt, { maxLength: 80 }), (raw) => {
        const xs = build(raw);
        let prev: Stage = 0;
        for (let k = 1; k <= xs.length; k++) {
          const s = stage(xs.slice(0, k));
          if (s < prev && !(prev === 4 && s === 2)) return false;
          prev = s;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('одни ошибки — дальше «Формы» не уйти', () => {
    fc.assert(
      fc.property(fc.array(arbAttempt, { minLength: 1, maxLength: 60 }), (raw) => {
        const xs = build(raw.map((r) => ({ ...r, result: 'wrong' as const })));
        return stage(xs) === 1;
      }),
    );
  });

  it('после любой истории: идеальная тренировка в двух разных днях доводит до 4', () => {
    fc.assert(
      fc.property(fc.array(arbAttempt, { maxLength: 60 }), (raw) => {
        const xs = build(raw);
        // начало следующего дня: занятие не должно переходить через полночь
        clock = (Math.floor((xs.at(-1)?.answeredAt ?? 0) / DAY) + 1) * DAY;
        const fast = { responseMs: 1000 };
        const day1 = [...form(fast), ...times(T.EXPAND_RECENT + T.DAY_MIN_ATTEMPTS, fast)];
        clock += DAY;
        const day2 = times(T.DAY_MIN_ATTEMPTS, fast);
        return stage([...xs, ...day1, ...day2]) === 4;
      }),
      { numRuns: 200 },
    );
  });
});
