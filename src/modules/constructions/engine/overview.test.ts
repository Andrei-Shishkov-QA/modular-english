import { describe, expect, it } from 'vitest';
import { FREQUENCY_LABEL, inProgress, nextToIntroduce, overview } from './overview.ts';
import { readPack, studyOrder, variantRef } from './pack.ts';
import { KNOW_TEST, type AttemptLike } from './stages.ts';
import { cx, V } from './test-kit.ts';
import { T } from './thresholds.ts';

let at = 0;
const att = (variantId: string, over: Partial<AttemptLike> = {}): AttemptLike => ({
  itemRef: variantRef(variantId),
  mechanicId: 'slot',
  sessionId: 's',
  modifiers: [],
  lexiconRefs: [],
  result: 'correct',
  responseMs: 2000,
  answeredAt: (at += 1000),
  ...over,
});
const many = (n: number, id: string, over: Partial<AttemptLike> = {}) =>
  Array.from({ length: n }, () => att(id, over));

const A = cx('cx.thank-you', [V.thanks]);
const B = cx('cx.be-adj', [V.beReady]);
const C = cx('cx.can', [V.can]);
const D = cx('cx.want-to', [V.wantTo, { ...V.simple, retired: true }]);

describe('сводка по конструкциям', () => {
  it('ничего не начато: открыта только первая', () => {
    const o = overview([A, B, C], []);
    expect(o.map((p) => [p.stage, p.locked])).toEqual([
      [0, false],
      [0, true],
      [0, true],
    ]);
    expect(nextToIntroduce(o)?.construction.id).toBe('cx.thank-you');
  });

  it('следующая открывается, когда предыдущая дошла до этапа 2', () => {
    const o = overview([A, B, C], many(T.WINDOW, V.thanks.id));
    expect(o.map((p) => [p.stage, p.locked])).toEqual([
      [2, false],
      [0, false],
      [0, true],
    ]);
  });

  it('«Я это знаю» открывает закрытую конструкцию сразу на этапе 3', () => {
    const test = many(T.KNOW_TEST_TASKS, V.can.id, { mechanicId: KNOW_TEST });
    const o = overview([A, B, C], test);
    expect(o[2]).toMatchObject({ stage: 3, locked: false });
  });

  it('удалённые разновидности не считаются; этап конструкции — наибольший', () => {
    const o = overview([D], [...many(3, V.wantTo.id), ...many(9, V.simple.id)]);
    expect(o[0]?.variants.map((v) => v.variantId)).toEqual([V.wantTo.id]);
    expect(o[0]?.stage).toBe(1);
  });

  it('новое — только если «в работе» меньше трёх', () => {
    const started = [A, B, C].flatMap((c) => many(1, c.variants[0]?.id ?? ''));
    const o = overview([A, B, C, D], started);
    expect(inProgress(o)).toHaveLength(3);
    expect(nextToIntroduce(o)).toBeNull();
  });

  it('метки частоты', () => {
    expect(FREQUENCY_LABEL.core).toBe('Ядро — учить первым');
  });
});

describe('порядок изучения и чтение пакета', () => {
  it('уровень → частота → приоритет → id', () => {
    const list = [
      cx('z', [V.thanks], { cefr: 'A2' }),
      cx('y', [V.thanks], { frequency: 'later' }),
      cx('x', [V.thanks], { priority: 20 }),
      cx('w', [V.thanks]),
      cx('v', [V.thanks]),
    ];
    expect(list.sort(studyOrder).map((c) => c.id)).toEqual(['v', 'w', 'x', 'y', 'z']);
  });

  it('readPack: справочники по путям, ошибки схемы с путём, чужие файлы игнорируются', () => {
    const { pack, errors } = readPack([
      { path: 'pack.json', data: {} },
      { path: 'a1/b.json', data: B },
      { path: 'a1/a.json', data: { ...A, priority: 1 } },
      { path: 'a1/bad.json', data: { id: 'x' } },
      {
        path: 'grammar/subjects.json',
        data: [{ id: 'i', en: 'I', ru: 'я', ruForm: 'm', ruDat: 'мне', person: 1, number: 'sg' }],
      },
    ]);
    expect(pack.constructions.map((c) => c.id)).toEqual(['cx.thank-you', 'cx.be-adj']);
    expect(pack.subjects).toHaveLength(1);
    expect(errors[0]).toMatch(/^a1\/bad\.json:/);
  });
});
