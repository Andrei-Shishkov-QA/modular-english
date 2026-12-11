import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { knowTestTasks } from './know-test.ts';
import type { ConstructionsPack } from './pack.ts';
import { lessonResult, seconds, type DoneLike } from './summary.ts';
import { COLLOCATIONS, cx, GRAMMAR, SUBJECTS, V } from './test-kit.ts';
import { T } from './thresholds.ts';

const d = (id: string, result: 'correct' | 'wrong', ms: number, isNew = true): DoneLike => ({
  constructionId: id,
  title: id.toUpperCase(),
  isNew,
  attempt: { result, responseMs: ms },
});

describe('итог занятия (C-47)', () => {
  it('по конструкциям: верно, медиана верных; новые фразы', () => {
    const r = lessonResult([
      d('a', 'correct', 2000),
      d('a', 'correct', 4000, false),
      d('a', 'wrong', 500),
      d('b', 'wrong', 900),
    ]);
    expect(r).toMatchObject({ tasks: 4, correct: 2, medianMs: 3000, newPhrases: 3 });
    expect(r.byConstruction).toEqual([
      { constructionId: 'a', title: 'A', tasks: 3, correct: 2, medianMs: 3000 },
      { constructionId: 'b', title: 'B', tasks: 1, correct: 0, medianMs: null },
    ]);
  });

  it('пустое занятие и формат секунд', () => {
    expect(lessonResult([])).toMatchObject({ tasks: 0, medianMs: null, byConstruction: [] });
    expect([seconds(null), seconds(2450)]).toEqual(['—', '2,5 с']);
  });
});

describe('«Я это знаю»: задания теста', () => {
  const pack: ConstructionsPack = {
    cards: new Map(),
    understand: new Map(),
    constructions: [],
    collocations: COLLOCATIONS,
    subjects: SUBJECTS,
    grammar: GRAMMAR,
  };

  it('5 разных заданий перевода по всем разновидностям, как на этапе 3', () => {
    const c = cx('cx.be-adj', [V.beReady, V.need]);
    const tasks = knowTestTasks({
      pack,
      construction: c,
      userWords: [],
      random: seededRandom(3),
      seen: new Set(),
    });
    expect(tasks).toHaveLength(T.KNOW_TEST_TASKS);
    expect(new Set(tasks.map((t) => t.task.promptKey)).size).toBe(T.KNOW_TEST_TASKS);
    expect(new Set(tasks.map((t) => t.variant.id))).toEqual(new Set([V.beReady.id, V.need.id]));
    expect(tasks.every((t) => t.mechanic === 'prompt' && t.stage.stage === 3)).toBe(true);
  });

  it('у фразы без слотов вариантов мало — тест короче, но не зависает', () => {
    const c = cx('cx.thank-you', [V.thanks]);
    const tasks = knowTestTasks({
      pack,
      construction: c,
      userWords: [],
      random: seededRandom(1),
      seen: new Set(),
    });
    expect(tasks).toHaveLength(1);
    expect(
      knowTestTasks({
        pack,
        construction: cx('x', []),
        userWords: [],
        random: seededRandom(1),
        seen: new Set(),
      }),
    ).toEqual([]);
  });
});
