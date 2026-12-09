import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@ports/random';
import { createGenerator, iQuestionOk, type Pools, type Task } from './generate.ts';
import { checkAnswer, normalizeAnswer } from './normalize.ts';
import { GRAMMAR, np, SUBJECTS, V, vp } from './test-kit.ts';

const VERBS = [
  'check the logs',
  'fix the bug',
  'write a report',
  'go home',
  'call the team',
  'read the docs',
  'test the app',
  'open the ticket',
  'stop the build',
  'study English',
].map((s) => {
  const [verb = '', ...rest] = s.split(' ');
  return vp(verb, rest.join(' '));
});
const NOUNS = [
  'report',
  'update',
  'deadline',
  'laptop',
  'guidelines',
  'answer',
  'ticket',
  'hour',
  'meeting',
  'idea',
].map((w) => np(w));
const POOLS: Pools = { subjects: SUBJECTS, nouns: NOUNS, verbs: VERBS };
const VARIANTS = [V.wantTo, V.can, V.simple, V.need, V.beReady];

function session(seed: number, count: number, seenBefore?: (k: string) => boolean): Task[] {
  const g = createGenerator({
    grammar: GRAMMAR,
    pools: POOLS,
    random: seededRandom(seed),
    ...(seenBefore ? { seenBefore } : {}),
  });
  const out: Task[] = [];
  for (let i = 0; i < count; i++) {
    const t = g.next(VARIANTS[i % VARIANTS.length] as (typeof VARIANTS)[number]);
    if (t) out.push(t);
  }
  return out;
}

describe('генератор заданий', () => {
  it('вопрос от «I» — только где звучит естественно: Can I…? да, Am I ready? нет', () => {
    expect(iQuestionOk(V.can)).toBe(true);
    expect(iQuestionOk(V.need)).toBe(true);
    expect(iQuestionOk(V.beReady)).toBe(false);
    expect(iQuestionOk(V.wantTo)).toBe(false);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        for (const t of session(seed, 20)) {
          if (
            t.modifiers.includes('q') &&
            !['cx.can.base', 'cx.need-noun.base'].includes(t.variantId)
          ) {
            expect(t.en.startsWith('Am I') || / I /.test(t.en)).toBe(false);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('C-41: за занятие ни одна фраза не повторяется — на тысяче зёрен', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        const tasks = session(seed, 40);
        const keys = tasks.map((t) => t.promptKey);
        expect(new Set(keys).size).toBe(keys.length);
      }),
      { numRuns: 1000 },
    );
  });

  it('эталон, введённый как ответ, всегда принимается — и в полной форме без сокращений', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        for (const t of session(seed, 10)) {
          expect(checkAnswer(t.en, t.en).correct).toBe(true);
          expect(checkAnswer(normalizeAnswer(t.en).toUpperCase(), t.en).correct).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('C-72: одно зерно — то же занятие', () => {
    expect(session(7, 20)).toEqual(session(7, 20));
    expect(session(7, 20)).not.toEqual(session(8, 20));
  });

  it('сначала новые фразы (C-47); если новых нет — уже виденные, но не повторы в занятии', () => {
    const first = session(3, 15);
    const known = new Set(first.map((t) => t.promptKey));
    const again = session(3, 15, (k) => known.has(k));
    expect(again.filter((t) => !t.isNew).length).toBeLessThan(again.length);
    const all = session(3, 15, () => true);
    expect(all.every((t) => !t.isNew)).toBe(true);
    expect(new Set(all.map((t) => t.promptKey)).size).toBe(all.length);
  });

  it('в задании — модификаторы, разновидность, подставленные слова', () => {
    const [t] = session(1, 1);
    expect(t).toMatchObject({ variantId: 'cx.want-to.base', isNew: true });
    expect(t?.lexiconRefs).toHaveLength(1);
    expect(t?.hint).toMatch(/хоч|хотел/);
  });

  it('нечем заполнить слот — null; комбинации кончились — null, без бесконечного цикла', () => {
    const empty = createGenerator({
      grammar: GRAMMAR,
      pools: { subjects: SUBJECTS, nouns: [], verbs: [] },
      random: seededRandom(1),
    });
    expect(empty.next(V.need)).toBeNull();
    const onlyI = createGenerator({
      grammar: GRAMMAR,
      pools: { subjects: SUBJECTS, nouns: [np('report')], verbs: [] },
      random: seededRandom(1),
      tries: 30,
    });
    const tiny = {
      ...V.need,
      slots: { ...V.need.slots, SUBJ: { type: 'subject' as const, only: ['i'] } },
    };
    const got = [onlyI.next(tiny), onlyI.next(tiny), onlyI.next(tiny), onlyI.next(tiny)];
    expect(got.filter(Boolean)).toHaveLength(3); // aff, neg, q — и всё
    expect(onlyI.used).toBe(3);
    const nobody = {
      ...V.need,
      slots: { ...V.need.slots, SUBJ: { type: 'subject' as const, only: ['x'] } },
    };
    expect(onlyI.next(nobody)).toBeNull();
  });
});
