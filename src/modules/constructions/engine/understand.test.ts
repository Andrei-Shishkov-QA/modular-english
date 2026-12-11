import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import type { UnderstandFile } from '../understand-schema.ts';
import type { AttemptLike } from './stages.ts';
import {
  buildCorrect,
  itemsOf,
  latestResults,
  multiCorrect,
  optionLabel,
  quizPlan,
  stepOf,
  stepSummary,
  understandRef,
} from './understand.ts';
import { checkUnderstand } from './understand-validate.ts';

const q = (n: number) => ({
  id: `quiz.${String(n).padStart(2, '0')}`,
  type: 'choice' as const,
  ask: `Вопрос ${n}`,
  options: ['верно', 'нет', 'тоже нет'],
  tag: 'rule' as const,
  why: 'потому что',
});

const file: UnderstandFile = {
  construction: 'cx.be-adj',
  info: ['тезис'],
  steps: [
    {
      id: 'pick',
      title: 'Выбери шаблон',
      groups: [
        {
          id: 'pick',
          do: 'Какой шаблон?',
          why: 'зачем',
          tasks: [{ ...q(1), id: 'pick.1', options: ['cx.be-adj', 'cx.need'] }],
        },
      ],
    },
    {
      id: 'quiz',
      title: 'Вопросник',
      groups: [
        { id: 'a', title: 'А', do: 'Выбери', why: 'зачем', tasks: [1, 2, 3, 4, 5, 6].map(q) },
      ],
    },
  ],
};

let t = 0;
const answer = (taskId: string, ok: boolean): AttemptLike => ({
  itemRef: understandRef('cx.be-adj', taskId),
  mechanicId: 'understand-quiz',
  sessionId: 's',
  modifiers: [],
  lexiconRefs: [],
  result: ok ? 'correct' : 'wrong',
  responseMs: 1000,
  answeredAt: (t += 1000),
});

describe('«Понять»: расчёты', () => {
  it('задания с «что сделать» и «зачем» группы; последний ответ решает', () => {
    const quiz = stepOf(file, 'quiz');
    expect(quiz && itemsOf(quiz)[0]).toMatchObject({ do: 'Выбери', why: 'зачем', groupTitle: 'А' });
    const latest = latestResults(file, [answer('quiz.01', false), answer('quiz.01', true)]);
    expect(latest.get('quiz.01')?.ok).toBe(true);
    expect(quiz && stepSummary(quiz, latest)).toEqual({ total: 6, done: 1, ok: 1 });
  });

  it('вопросник: сначала ошибки, потом новые по порядку, потом «пора», потом давние', () => {
    const history = [
      answer('quiz.01', true),
      answer('quiz.02', true),
      answer('quiz.03', false),
      answer('quiz.04', true),
    ];
    const due = new Set([understandRef('cx.be-adj', 'quiz.04')]);
    const plan = quizPlan({ file, history, due, random: seededRandom(1), size: 5 });
    expect(plan.map((i) => i.task.id)).toEqual([
      'quiz.03',
      'quiz.05',
      'quiz.06',
      'quiz.04',
      'quiz.01',
    ]);
    expect(
      quizPlan({ file: { ...file, steps: [] }, history, due, random: seededRandom(1) }),
    ).toEqual([]);
  });

  it('проверка ответов и подписи вариантов', () => {
    expect(buildCorrect(['She', 'is', 'busy'], ['She', 'is', 'busy'])).toBe(true);
    expect(buildCorrect(['She', 'busy', 'is'], ['She', 'is', 'busy'])).toBe(false);
    expect(multiCorrect(new Set([0, 2]), [true, false, true])).toBe(true);
    expect(multiCorrect(new Set([0]), [true, false, true])).toBe(false);
    const titles = new Map([['cx.need', 'Что тебе нужно']]);
    expect(optionLabel('cx.need', titles)).toBe('Что тебе нужно');
    expect(optionLabel('I am', titles)).toBe('I am');
  });

  it('проверка контента: повторы, неизвестные конструкции, плашки, «отметь»', () => {
    expect(checkUnderstand(file, new Set(['cx.be-adj', 'cx.need']))).toEqual([]);
    const bad: UnderstandFile = {
      construction: 'cx.nope',
      info: ['x'],
      steps: [
        {
          id: 'parts',
          title: 'У',
          groups: [
            {
              id: 'g',
              do: 'д',
              why: 'з',
              tasks: [
                { ...q(1), id: 'parts.a', options: ['cx.zzz', 'a', 'a'] },
                {
                  id: 'parts.a',
                  type: 'build',
                  ask: 'Она занята',
                  chips: ['She', 'is', 'is'],
                  answer: ['She', 'busy'],
                  why: 'w',
                },
                {
                  id: 'parts.m',
                  type: 'multi',
                  ask: '?',
                  items: [
                    { text: 'a', ok: true },
                    { text: 'b', ok: true },
                  ],
                },
              ],
            },
          ],
        },
        { id: 'parts', title: 'again', groups: [] },
      ],
    };
    const errors = checkUnderstand(bad, new Set(['cx.be-adj']));
    for (const part of [
      'нет в пакете',
      'шаг повторяется',
      'варианты повторяются',
      'нет конструкции cx.zzz',
      'id повторяется',
      '«busy» нет среди плашек',
      'плашки повторяются',
      'и подходящие, и неподходящие',
    ]) {
      expect(errors.some((e) => e.includes(part))).toBe(true);
    }
  });
});
